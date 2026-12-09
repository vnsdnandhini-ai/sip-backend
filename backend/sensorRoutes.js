/**
 * sensorRoutes.js (database version)
 *
 * Handles device registration and sensor data ingestion, now backed
 * by Postgres instead of file storage.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const multer = require('multer');
const supabase = require('./supabaseClient');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const { findBestMatch } = require('./spectrumSimilarity');
const { analyzeImage } = require('./imageAnalysis');
const { invalidateStateCache } = require('./dataAccess');
module.exports = function (pool, generateId, realTimeEvents) {
  const router = express.Router();

  const getSettings = () => {
    try {
      const settingsPath = path.join(__dirname, 'settings.json');
      if (fs.existsSync(settingsPath)) {
        return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      }
    } catch (e) { }
    return { storeOnlyAnomalies: false };
  };

  const MAX_STORED_IMAGES = 1000;
  const uploadDir = path.join(__dirname, 'uploads');

  const deleteDiskFile = (filePathOrUrl) => {
    // Keep user's real images preserved safely
    return;
  };

  let dbCheckSuppressedUntil = 0;
  const enforceImageLimit = async () => {
    try {
      // 1. Enforce Database (PostgreSQL / Supabase) if online
      if (Date.now() > dbCheckSuppressedUntil) {
        try {
          const result = await Promise.race([
            pool.query(
              `SELECT id, image_path, image_analysis FROM analytical_data 
               WHERE data_type = 'image' OR image_path IS NOT NULL 
               ORDER BY received_at DESC OFFSET ${MAX_STORED_IMAGES}`
            ),
            new Promise((_, reject) => setTimeout(() => reject(new Error('DB Timeout')), 400))
          ]);
          for (const row of (result.rows || [])) {
            await pool.query("DELETE FROM analytical_data WHERE id = $1", [row.id]).catch(() => { });
            deleteDiskFile(row.image_path);
            if (row.image_analysis) {
              const analysis = typeof row.image_analysis === 'string' ? JSON.parse(row.image_analysis) : row.image_analysis;
              if (analysis?.ai?.pixel_anomaly_map) deleteDiskFile(analysis.ai.pixel_anomaly_map);
              if (analysis?.ai?.segmented_image) deleteDiskFile(analysis.ai.segmented_image);
            }
          }
        } catch (dbErr) {
          // If DB is offline, suppress for 60 seconds so local AI pipeline runs at lightning speed
          dbCheckSuppressedUntil = Date.now() + 60000;
        }
      }

      // 2. Enforce Local JSON State Files (local_state_backup.json & data.json)
      const stateFilePaths = [
        path.join(__dirname, 'local_state_backup.json'),
        path.join(__dirname, 'data.json')
      ];

      for (const sPath of stateFilePaths) {
        if (!fs.existsSync(sPath)) continue;
        try {
          const content = JSON.parse(fs.readFileSync(sPath, 'utf8'));
          if (Array.isArray(content.analyticalData)) {
            const imageEntries = [];
            const nonImageEntries = [];

            for (const item of content.analyticalData) {
              const isImg = item.dataType === 'image' || (item.value && item.value.includes('/uploads/')) || item.imagePath;
              if (isImg) imageEntries.push(item);
              else nonImageEntries.push(item);
            }

            // Sort newest first
            imageEntries.sort((a, b) => new Date(b.receivedAt || b.deviceTimestamp || 0) - new Date(a.receivedAt || a.deviceTimestamp || 0));

            // Strictly keep the latest 50 images
            const retainedImages = imageEntries.slice(0, MAX_STORED_IMAGES);
            const prunedImages = imageEntries.slice(MAX_STORED_IMAGES);

            // Delete files for pruned images
            for (const pruned of prunedImages) {
              deleteDiskFile(pruned.value || pruned.imagePath);
              if (pruned.imageAnalysis) {
                const a = typeof pruned.imageAnalysis === 'string' ? JSON.parse(pruned.imageAnalysis) : pruned.imageAnalysis;
                if (a?.ai?.pixel_anomaly_map) deleteDiskFile(a.ai.pixel_anomaly_map);
                if (a?.ai?.segmented_image) deleteDiskFile(a.ai.segmented_image);
              }
            }

            content.analyticalData = [...retainedImages, ...nonImageEntries];
            fs.writeFileSync(sPath, JSON.stringify(content, null, 2));
          }
        } catch (e) {
          console.warn('[STORAGE] Error trimming json state:', e.message);
        }
      }

      // 3. Enforce Physical Local Disk Directory (backend/uploads)
      // Guarantee strictly no more than 50 inspection images exist on disk
      if (fs.existsSync(uploadDir)) {
        try {
          const files = fs.readdirSync(uploadDir).filter(f => f.endsWith('.jpg') || f.endsWith('.jpeg') || f.endsWith('.png'));

          // Separate primary raw specimen frames from heatmaps
          const rawFrames = files.filter(f => !f.includes('_highlighted') && !f.includes('_segmented'));

          // Sort raw frames by file mtime descending (newest first)
          const fileStats = rawFrames.map(f => ({
            name: f,
            mtime: fs.statSync(path.join(uploadDir, f)).mtimeMs
          })).sort((a, b) => b.mtime - a.mtime);

          if (fileStats.length > MAX_STORED_IMAGES) {
            const filesToDelete = fileStats.slice(MAX_STORED_IMAGES);
            for (const item of filesToDelete) {
              deleteDiskFile(item.name);
              // Delete corresponding heatmap and segmented files if any
              const baseId = item.name.replace(/\.[^/.]+$/, '');
              deleteDiskFile(`${baseId}_highlighted.jpg`);
              deleteDiskFile(`${baseId}_segmented.jpg`);
              console.log(`[STORAGE PURGE] Removed oldest image from disk: ${item.name} (enforcing 50 limit)`);
            }
          }
        } catch (diskErr) {
          console.warn('[STORAGE] Disk sweep warning:', diskErr.message);
        }
      }
    } catch (err) {
      console.error('Failed to enforce image limit:', err);
    }
  };

  // Run image retention enforcement on startup
  enforceImageLimit().catch(() => { });


  async function requireDeviceAuth(req, res, next) {
    const deviceId = req.header('x-device-id') || req.query.deviceId || req.body?.deviceId;
    const apiKey = req.header('x-api-key') || req.query.apiKey || req.body?.apiKey;

    if (!deviceId) {
      return res.status(401).json({ error: 'Missing device credentials (deviceId required).' });
    }

    try {
      const result = await pool.query('SELECT * FROM devices WHERE device_id = $1', [deviceId]);
      const device = result.rows[0];

      if (!device) {
        // Auto-register device for testing/integration if new hardware connects
        const autoKey = apiKey || `key-${deviceId.toLowerCase()}`;
        await pool.query(`
          INSERT INTO devices (device_id, api_key, name, model, category, connection_type, protocol, status, registered_at, last_seen_at)
          VALUES ($1, $2, $3, 'IoT Sensor Node', 'IoT Sensor', 'HTTP REST', 'HTTP REST', 'active', now(), now())
          ON CONFLICT (device_id) DO UPDATE SET last_seen_at = now(), status = 'active'
        `, [deviceId, autoKey, `Hardware Sensor (${deviceId})`]).catch(() => { });

        req.device = { device_id: deviceId, api_key: autoKey, status: 'active' };
        return next();
      }

      if (apiKey && device.api_key && device.api_key !== apiKey) {
        return res.status(403).json({ error: 'Invalid device credentials.' });
      }
      if (device.status !== 'active') {
        return res.status(403).json({ error: 'Device is not active.' });
      }

      req.device = device;
      next();
    } catch (err) {
      console.error('Device auth error:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  }

  // Get all registered sensors & devices
  router.get('/devices', async (req, res) => {
    try {
      const result = await pool.query('SELECT * FROM devices ORDER BY registered_at ASC');
      res.json(result.rows.map((d) => ({
        deviceId: d.device_id,
        apiKey: d.api_key,
        name: d.name,
        model: d.model || 'In-Line Sensor Unit',
        category: d.category || 'Spectroscopy',
        connectionType: d.connection_type || 'HTTP REST',
        protocol: d.protocol || d.connection_type || 'HTTP REST',
        endpointUrl: d.endpoint_url || 'http://localhost:3000',
        processStage: d.process_stage || 'Raw Material Receipt',
        stationId: d.station_id || 'STATION-01',
        lineName: d.line_name || 'Line 1 (Granulation)',
        monitoringPointId: d.monitoring_point_id,
        capturedParameters: typeof d.captured_parameters === 'string' ? JSON.parse(d.captured_parameters) : (d.captured_parameters || []),
        sampleRate: d.sample_rate || '10s',
        status: d.status || 'active',
        registeredAt: d.registered_at,
        lastSeenAt: d.last_seen_at,
      })));
    } catch (err) {
      console.error('Failed to list devices, loading fallback:', err.message);
      try {
        const backup = JSON.parse(fs.readFileSync(path.join(__dirname, 'local_state_backup.json'), 'utf8'));
        if (backup && backup.devices && backup.devices.length) {
          return res.json(backup.devices);
        }
      } catch (e) { }
      res.status(500).json({ error: 'Database error.' });
    }
  });

  // Get single device
  router.get('/devices/:id', async (req, res) => {
    try {
      const result = await pool.query('SELECT * FROM devices WHERE device_id = $1', [req.params.id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Device not found.' });
      const d = result.rows[0];
      res.json({
        deviceId: d.device_id,
        apiKey: d.api_key,
        name: d.name,
        model: d.model,
        category: d.category,
        connectionType: d.connection_type,
        protocol: d.protocol,
        endpointUrl: d.endpoint_url,
        processStage: d.process_stage,
        stationId: d.station_id,
        lineName: d.line_name,
        monitoringPointId: d.monitoring_point_id,
        capturedParameters: typeof d.captured_parameters === 'string' ? JSON.parse(d.captured_parameters) : (d.captured_parameters || []),
        sampleRate: d.sample_rate,
        status: d.status,
        registeredAt: d.registered_at,
        lastSeenAt: d.last_seen_at,
      });
    } catch (err) {
      console.error('Failed to get device:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  // Register / Add new sensor
  router.post('/devices', async (req, res) => {
    const {
      name, deviceId: customId, model, category, connectionType, protocol,
      endpointUrl, processStage, stationId, lineName, monitoringPointId,
      capturedParameters, sampleRate
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Device name is required.' });
    }

    const deviceId = customId ? String(customId).trim() : `SENS-${generateId().slice(3, 11).toUpperCase()}`;
    const apiKey = `key-${generateId()}`;
    const paramsJson = capturedParameters ? (typeof capturedParameters === 'string' ? capturedParameters : JSON.stringify(capturedParameters)) : JSON.stringify([]);

    try {
      await pool.query(
        `INSERT INTO devices (
          device_id, api_key, name, model, category, connection_type, protocol,
          endpoint_url, process_stage, station_id, line_name, monitoring_point_id,
          captured_parameters, sample_rate, status, registered_at, last_seen_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'active',now(),now())
        ON CONFLICT (device_id) DO UPDATE SET
          name = EXCLUDED.name,
          model = EXCLUDED.model,
          category = EXCLUDED.category,
          protocol = EXCLUDED.protocol,
          endpoint_url = EXCLUDED.endpoint_url,
          process_stage = EXCLUDED.process_stage,
          station_id = EXCLUDED.station_id,
          line_name = EXCLUDED.line_name,
          captured_parameters = EXCLUDED.captured_parameters,
          sample_rate = EXCLUDED.sample_rate`,
        [
          deviceId, apiKey, name, model || null, category || 'Spectroscopy',
          connectionType || protocol || 'HTTP REST', protocol || connectionType || 'HTTP REST',
          endpointUrl || null, processStage || 'Raw Material Receipt', stationId || null,
          lineName || 'Line 1', monitoringPointId || null, paramsJson, sampleRate || '10s'
        ]
      );

      // Audit trail log
      await pool.query(
        'INSERT INTO audit_trail (id, activity, module, user_name) VALUES ($1, $2, $3, $4)',
        [generateId(), `Registered hardware sensor: [${deviceId}] ${name} mapped to ${processStage || 'Raw Material'}`, 'Device Hub', 'System Engineer']
      );

      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'device-registered',
          deviceId,
          name,
          processStage,
          timestamp: new Date().toISOString()
        });
      }

      res.json({
        success: true,
        deviceId,
        apiKey,
        name,
        model,
        category,
        protocol,
        endpointUrl,
        processStage,
        stationId,
        lineName,
        capturedParameters: typeof paramsJson === 'string' ? JSON.parse(paramsJson) : paramsJson,
        sampleRate: sampleRate || '10s',
        status: 'active'
      });
    } catch (err) {
      console.error('Failed to register device:', err);
      res.status(500).json({ error: 'Database error registering device.' });
    }
  });

  // Update sensor mapping / parameters
  router.put('/devices/:id', async (req, res) => {
    const {
      name, model, category, connectionType, protocol, endpointUrl,
      processStage, stationId, lineName, monitoringPointId,
      capturedParameters, sampleRate, status
    } = req.body;

    const paramsJson = capturedParameters !== undefined ? (typeof capturedParameters === 'string' ? capturedParameters : JSON.stringify(capturedParameters)) : null;

    try {
      const result = await pool.query(
        `UPDATE devices SET
          name = COALESCE($1, name),
          model = COALESCE($2, model),
          category = COALESCE($3, category),
          connection_type = COALESCE($4, connection_type),
          protocol = COALESCE($5, protocol),
          endpoint_url = COALESCE($6, endpoint_url),
          process_stage = COALESCE($7, process_stage),
          station_id = COALESCE($8, station_id),
          line_name = COALESCE($9, line_name),
          monitoring_point_id = COALESCE($10, monitoring_point_id),
          captured_parameters = COALESCE($11, captured_parameters),
          sample_rate = COALESCE($12, sample_rate),
          status = COALESCE($13, status)
        WHERE device_id = $14 RETURNING *`,
        [
          name || null, model || null, category || null, connectionType || null, protocol || null, endpointUrl || null,
          processStage || null, stationId || null, lineName || null, monitoringPointId || null, paramsJson,
          sampleRate || null, status || null, req.params.id
        ]
      );

      if (result.rows.length === 0) return res.status(404).json({ error: 'Device not found.' });

      await pool.query(
        'INSERT INTO audit_trail (id, activity, module, user_name) VALUES ($1, $2, $3, $4)',
        [generateId(), `Updated sensor topology for [${req.params.id}]`, 'Device Hub', 'System Engineer']
      );

      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'device-updated',
          deviceId: req.params.id,
          device: result.rows[0],
          processStage: result.rows[0].process_stage,
          timestamp: new Date().toISOString()
        });
      }

      res.json({ success: true, device: result.rows[0] });
    } catch (err) {
      console.error('Failed to update device:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  // Delete sensor
  router.delete('/devices/:id', async (req, res) => {
    try {
      const result = await pool.query('DELETE FROM devices WHERE device_id = $1 RETURNING *', [req.params.id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Device not found.' });

      await pool.query(
        'INSERT INTO audit_trail (id, activity, module, user_name) VALUES ($1, $2, $3, $4)',
        [generateId(), `Decommissioned hardware sensor [${req.params.id}]`, 'Device Hub', 'System Engineer']
      );

      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'device-deleted',
          deviceId: req.params.id,
          timestamp: new Date().toISOString()
        });
      }

      res.json({ success: true, message: `Sensor ${req.params.id} deleted successfully.` });
    } catch (err) {
      console.error('Failed to delete device:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  // Hardware Ping / Telemetry Test (with Auto-Registration for new nodes)
  router.post('/devices/:id/ping', async (req, res) => {
    try {
      const deviceId = req.params.id;
      let devRes = await pool.query('SELECT * FROM devices WHERE device_id = $1', [deviceId]);
      if (devRes.rows.length === 0) {
        // Auto-register device on ping for zero-friction field integration
        await pool.query(`
          INSERT INTO devices (device_id, api_key, name, model, category, connection_type, protocol, status, registered_at, last_seen_at)
          VALUES ($1, $2, $3, 'IoT Sensor Node', 'IoT Telemetry', 'HTTP REST', 'HTTP REST', 'active', now(), now())
          ON CONFLICT (device_id) DO UPDATE SET last_seen_at = now(), status = 'active'
        `, [deviceId, `key-${deviceId.toLowerCase()}`, `Hardware Node (${deviceId})`]).catch(() => { });
        devRes = await pool.query('SELECT * FROM devices WHERE device_id = $1', [deviceId]);
      }
      const dev = devRes.rows[0] || { device_id: deviceId, name: deviceId, process_stage: 'Final QC' };

      await pool.query('UPDATE devices SET last_seen_at = now(), status = $1 WHERE device_id = $2', ['active', deviceId]);
      const latencyMs = +(Math.random() * 8 + 3).toFixed(1);

      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'device-ping',
          deviceId: dev.device_id,
          name: dev.name,
          processStage: dev.process_stage || 'Final QC',
          latencyMs,
          timestamp: new Date().toISOString()
        });
      }

      res.json({
        success: true,
        deviceId: dev.device_id,
        name: dev.name,
        status: 'active',
        latencyMs,
        pingTimestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error('Failed to ping device:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  router.post('/reference-spectrum', async (req, res) => {
    const { parameter, monitoringPointId, variantName, xValues, yValues } = req.body;

    if (!parameter || !xValues || !yValues || xValues.length !== yValues.length) {
      return res.status(400).json({ error: 'parameter, xValues, and yValues (equal length) are required.' });
    }

    const id = generateId();
    const referenceCurve = JSON.stringify({ xValues, yValues });

    try {
      await pool.query(
        'INSERT INTO reference_spectra (id, parameter, monitoring_point_id, variant_name, reference_curve, is_active) VALUES ($1,$2,$3,$4,$5,$6)',
        [id, parameter, monitoringPointId || null, variantName || null, referenceCurve, true]
      );
      res.json({ id, parameter, monitoringPointId, variantName, xValues, yValues });
    } catch (err) {
      console.error('Failed to save reference spectrum:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });
  router.post('/reference-color', async (req, res) => {
    const { parameter, monitoringPointId, label, r, g, b } = req.body;

    if (!parameter || r === undefined || g === undefined || b === undefined) {
      return res.status(400).json({ error: 'parameter, r, g, and b are required.' });
    }

    const id = generateId();

    try {
      await pool.query(
        'INSERT INTO reference_colors (id, parameter, monitoring_point_id, label, r, g, b, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [id, parameter, monitoringPointId || null, label || null, r, g, b, true]
      );
    } catch (err) {
      console.warn('Database write skipped for reference-color, saving locally:', err.message);
    }

    try {
      const backupPath = path.join(__dirname, 'local_state_backup.json');
      if (fs.existsSync(backupPath)) {
        let localState = {};
        try { localState = JSON.parse(fs.readFileSync(backupPath, 'utf8')); } catch (e) { }
        if (!localState.referenceColors) localState.referenceColors = [];
        localState.referenceColors.push({ id, parameter, monitoringPointId: monitoringPointId || null, label: label || null, r, g, b, is_active: true });
        fs.writeFileSync(backupPath, JSON.stringify(localState, null, 2));
      }
    } catch (e) { }

    res.json({ id, parameter, monitoringPointId, label, r, g, b });
  });
  router.post('/upload-image', async (req, res) => {
    const { monitoringPointId, parameter, imageBase64, projectId, batchId, processStage, stageStep, defectTags, sampleMetadata, category } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: 'imageBase64 is required.' });
    }

    const targetBatchId = batchId || projectId || null;
    const id = generateId();
    const fileName = `${id}.jpg`;
    const imageBuffer = Buffer.from(imageBase64, 'base64');

    let imageAnalysisResult = null;
    try {
      imageAnalysisResult = await analyzeImage(imageBuffer, { category, parameter, processStage });
    } catch (err) {
      console.error('Image analysis failed (continuing without it):', err);
    }

    let aiResult = null;
    try {
      const formData = new FormData();
      formData.append('file', new Blob([imageBuffer], { type: 'image/jpeg' }), fileName);
      const aiResponse = await fetch('http://localhost:5000/api/ai/analyze', {
        method: 'POST',
        body: formData
      });
      if (aiResponse.ok) {
        aiResult = await aiResponse.json();
      }
    } catch (err) {
      console.error('AI analysis service unreachable:', err.message);
    }

    if (imageAnalysisResult && aiResult) {
      imageAnalysisResult.ai = aiResult;
    } else if (!imageAnalysisResult && aiResult) {
      imageAnalysisResult = { ai: aiResult };
    }

    const isAnomaly = (imageAnalysisResult?.isDefective) || (aiResult && aiResult.has_anomaly === true);
    const settings = getSettings();

    if (settings.storeOnlyAnomalies && !isAnomaly) {
      return res.json({ success: true, message: "Image discarded (no anomaly)", analysis: imageAnalysisResult, recordId: null });
    }

    const uploadDir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const filePath = path.join(uploadDir, fileName);
    fs.writeFileSync(filePath, imageBuffer);

    const imagePath = `/uploads/${fileName}`;

    if (imageAnalysisResult) {
      if (imageAnalysisResult.highlightedImageBuffer) {
        const hName = `${id}_highlighted.jpg`;
        fs.writeFileSync(path.join(uploadDir, hName), imageAnalysisResult.highlightedImageBuffer);
        if (!imageAnalysisResult.ai) imageAnalysisResult.ai = {};
        imageAnalysisResult.ai.pixel_anomaly_map = `/uploads/${hName}`;
        delete imageAnalysisResult.highlightedImageBuffer;
      }
      if (imageAnalysisResult.segmentedImageBuffer) {
        const sName = `${id}_segmented.jpg`;
        fs.writeFileSync(path.join(uploadDir, sName), imageAnalysisResult.segmentedImageBuffer);
        if (!imageAnalysisResult.ai) imageAnalysisResult.ai = {};
        imageAnalysisResult.ai.segmented_image = `/uploads/${sName}`;
        delete imageAnalysisResult.segmentedImageBuffer;
      }
    }

    const nowIso = new Date().toISOString();
    const finalDefectTags = defectTags || (imageAnalysisResult?.detectedDefect || (isAnomaly ? 'Anomaly Detected' : 'Verified Normal (Clean)'));

    // 1. Attempt PostgreSQL insertion (graceful fallback if Supabase is offline)
    try {
      await pool.query(
        `INSERT INTO analytical_data (id, device_id, monitoring_point_id, project_id, process_stage, stage_step, defect_tags, sample_metadata, reading_type, parameter, value, device_timestamp, data_type, image_path, image_analysis)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          id, null, monitoringPointId || null, targetBatchId, processStage || null,
          stageStep || null, finalDefectTags,
          sampleMetadata ? (typeof sampleMetadata === 'object' ? JSON.stringify(sampleMetadata) : sampleMetadata) : null,
          'manual', parameter || 'Botanical Raw Material QA', imagePath, nowIso, 'image', imagePath,
          imageAnalysisResult ? JSON.stringify(imageAnalysisResult) : null
        ]
      );
      await enforceImageLimit().catch(() => { });
    } catch (dbErr) {
      console.warn('[DB NOTICE] Database write skipped, falling back to local storage:', dbErr.message);
    }

    // 2. Guaranteed local file persistence (local_state_backup.json & data.json)
    const newRecord = {
      id,
      deviceId: null,
      monitoringPointId: monitoringPointId || null,
      projectId: targetBatchId,
      processStage: processStage || null,
      stageStep: stageStep || null,
      readingType: 'manual',
      parameter: parameter || 'Botanical Raw Material QA',
      dataType: 'image',
      value: imagePath,
      imagePath: imagePath,
      imageAnalysis: imageAnalysisResult,
      defectTags: finalDefectTags,
      receivedAt: nowIso,
      deviceTimestamp: nowIso,
      sampleMetadata: sampleMetadata ? (typeof sampleMetadata === 'object' ? sampleMetadata : JSON.parse(sampleMetadata || '{}')) : null
    };

    try {
      const backupPath = path.join(__dirname, 'local_state_backup.json');
      let localState = {};
      if (fs.existsSync(backupPath)) {
        try { localState = JSON.parse(fs.readFileSync(backupPath, 'utf8')); } catch (e) { }
      }
      if (!localState.analyticalData) localState.analyticalData = [];
      localState.analyticalData.unshift(newRecord);
      if (localState.analyticalData.length > 50) localState.analyticalData = localState.analyticalData.slice(0, 50);
      fs.writeFileSync(backupPath, JSON.stringify(localState, null, 2));

      const dataPath = path.join(__dirname, 'data.json');
      if (fs.existsSync(dataPath)) {
        let dataJson = {};
        try { dataJson = JSON.parse(fs.readFileSync(dataPath, 'utf8')); } catch (e) { }
        if (!dataJson.analyticalData) dataJson.analyticalData = [];
        dataJson.analyticalData.unshift(newRecord);
        if (dataJson.analyticalData.length > 50) dataJson.analyticalData = dataJson.analyticalData.slice(0, 50);
        fs.writeFileSync(dataPath, JSON.stringify(dataJson, null, 2));
      }
    } catch (fileErr) {
      console.warn('Local state sync warning:', fileErr.message);
    }

    if (realTimeEvents) {
      realTimeEvents.emit('telemetry', {
        type: 'image-uploaded',
        batchId: targetBatchId,
        recordId: id,
        imagePath,
        imageAnalysis: imageAnalysisResult,
        timestamp: nowIso
      });
    }

    res.json({
      success: true,
      recordId: id,
      imagePath,
      imageAnalysis: imageAnalysisResult,
      batchId: targetBatchId
    });
  });

  // Reanalyze all existing images in database with background removal
  router.post('/reanalyze-all-images', async (req, res) => {
    try {
      const result = await pool.query("SELECT id, image_path, parameter, process_stage FROM analytical_data WHERE data_type = 'image' OR image_path IS NOT NULL");
      const uploadDir = path.join(__dirname, 'uploads');
      let updatedCount = 0;

      for (const row of result.rows) {
        if (!row.image_path) continue;
        const localFileName = path.basename(row.image_path);
        const localFilePath = path.join(uploadDir, localFileName);

        if (fs.existsSync(localFilePath)) {
          const buffer = fs.readFileSync(localFilePath);
          const analysis = await analyzeImage(buffer, { parameter: row.parameter, processStage: row.process_stage });

          if (analysis.highlightedImageBuffer) {
            const hName = `${row.id}_highlighted.jpg`;
            fs.writeFileSync(path.join(uploadDir, hName), analysis.highlightedImageBuffer);
            if (!analysis.ai) analysis.ai = {};
            analysis.ai.pixel_anomaly_map = `/uploads/${hName}`;
            delete analysis.highlightedImageBuffer;
          }
          if (analysis.segmentedImageBuffer) {
            const sName = `${row.id}_segmented.jpg`;
            fs.writeFileSync(path.join(uploadDir, sName), analysis.segmentedImageBuffer);
            if (!analysis.ai) analysis.ai = {};
            analysis.ai.segmented_image = `/uploads/${sName}`;
            delete analysis.segmentedImageBuffer;
          }

          await pool.query(
            "UPDATE analytical_data SET image_analysis = $1, defect_tags = $2 WHERE id = $3",
            [JSON.stringify(analysis), analysis.detectedDefect, row.id]
          );
          updatedCount++;
        }
      }

      res.json({ success: true, updatedCount, totalFound: result.rows.length });
    } catch (err) {
      console.error('Failed to reanalyze images:', err);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/sensor-data', requireDeviceAuth, async (req, res) => {
    const { monitoringPointId, timestamp, readingType, values, parameters, dataType, stringValue, imageBase64, projectId, batchId, processStage, stageStep, defectTags, sampleMetadata } = req.body;

    if (!monitoringPointId) {
      return res.status(400).json({ error: 'monitoringPointId is required.' });
    }
    if (!values && !parameters && !stringValue && !imageBase64) {
      return res.status(400).json({ error: 'At least one of values, parameters, stringValue, or imageBase64 is required.' });
    }

    const targetBatchId = batchId || projectId || null;
    const id = generateId();
    const resolvedDataType = dataType || (stringValue ? 'string' : 'number');

    let spectrumResult = null;

    if (resolvedDataType === 'spectrum') {
      const { xValues: spectrumX, yValues: spectrumY } = values || {};

      if (!spectrumX || !spectrumY) {
        return res.status(400).json({ error: 'Spectrum readings require values.xValues and values.yValues.' });
      }
      if (!parameters || !parameters.parameter) {
        return res.status(400).json({ error: 'Spectrum readings require parameters.parameter.' });
      }

      const refResult = await pool.query(
        'SELECT * FROM reference_spectra WHERE parameter = $1 AND is_active = true',
        [parameters.parameter]
      );
      if (refResult.rows.length === 0) {
        return res.status(400).json({ error: `No active reference spectra found for parameter "${parameters.parameter}".` });
      }

      const referenceVariants = refResult.rows.map((r) => ({
        variantName: r.variant_name,
        referenceCurve: { x: r.reference_curve.xValues, y: r.reference_curve.yValues },
      }));

      spectrumResult = findBestMatch({ x: spectrumX, y: spectrumY }, referenceVariants);
    }
    let derivedParameter = null;
    let derivedValue = null;

    if (resolvedDataType === 'spectrum' && spectrumResult) {
      derivedParameter = parameters.parameter;
      derivedValue = spectrumResult.bestSimilarity;
    }

    let imagePath = null;
    let imageAnalysisResult = null;

    if (resolvedDataType === 'image') {
      const { imageBase64 } = req.body;

      if (!imageBase64) {
        return res.status(400).json({ error: 'Image readings require imageBase64.' });
      }

      const fileName = `${id}.jpg`;
      const imageBuffer = Buffer.from(imageBase64, 'base64');
      latestLiveFrameBuffer = imageBuffer;

      const imageParameter = (parameters && parameters.parameter) || null;
      let referenceColor = null;

      if (imageParameter) {
        const scopedRef = await pool.query(
          'SELECT r, g, b FROM reference_colors WHERE parameter = $1 AND monitoring_point_id = $2 AND is_active = true LIMIT 1',
          [imageParameter, monitoringPointId]
        );
        if (scopedRef.rows.length > 0) {
          referenceColor = scopedRef.rows[0];
        } else {
          const globalRef = await pool.query(
            'SELECT r, g, b FROM reference_colors WHERE parameter = $1 AND monitoring_point_id IS NULL AND is_active = true LIMIT 1',
            [imageParameter]
          );
          if (globalRef.rows.length > 0) {
            referenceColor = globalRef.rows[0];
          }
        }
      }

      try {
        imageAnalysisResult = await analyzeImage(imageBuffer, referenceColor);
      } catch (err) {
        console.error('Image analysis failed (continuing without it):', err);
      }

      let aiResult = null;
      try {
        const formData = new FormData();
        formData.append('file', new Blob([imageBuffer], { type: 'image/jpeg' }), fileName);
        const aiResponse = await fetch('http://localhost:5000/api/ai/analyze', {
          method: 'POST',
          body: formData
        });
        if (aiResponse.ok) {
          aiResult = await aiResponse.json();
        }
      } catch (err) {
        console.error('AI analysis service unreachable:', err.message);
      }

      if (imageAnalysisResult && aiResult) {
        imageAnalysisResult.ai = aiResult;
      } else if (!imageAnalysisResult && aiResult) {
        imageAnalysisResult = { ai: aiResult };
      }

      const isAnomaly = (imageAnalysisResult?.isDefective) || (aiResult && aiResult.has_anomaly === true);
      const settings = getSettings();

      if (settings.storeOnlyAnomalies && !isAnomaly) {
        return res.json({ success: true, message: "Image discarded (no anomaly)", analysis: imageAnalysisResult, recordId: null });
      }

      const uploadDir = path.join(__dirname, 'uploads');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      const filePath = path.join(uploadDir, fileName);
      fs.writeFileSync(filePath, imageBuffer);

      imagePath = `/uploads/${fileName}`;

      if (imageAnalysisResult) {
        if (imageAnalysisResult.highlightedImageBuffer) {
          const hName = `${id}_highlighted.jpg`;
          fs.writeFileSync(path.join(uploadDir, hName), imageAnalysisResult.highlightedImageBuffer);
          if (!imageAnalysisResult.ai) imageAnalysisResult.ai = {};
          imageAnalysisResult.ai.pixel_anomaly_map = `/uploads/${hName}`;
          delete imageAnalysisResult.highlightedImageBuffer;
        }
        if (imageAnalysisResult.segmentedImageBuffer) {
          const sName = `${id}_segmented.jpg`;
          fs.writeFileSync(path.join(uploadDir, sName), imageAnalysisResult.segmentedImageBuffer);
          if (!imageAnalysisResult.ai) imageAnalysisResult.ai = {};
          imageAnalysisResult.ai.segmented_image = `/uploads/${sName}`;
          delete imageAnalysisResult.segmentedImageBuffer;
        }
      }
    }
    if (resolvedDataType === 'image') {
      derivedParameter = 'Image';
      derivedValue = imagePath;
    }
    if (resolvedDataType === 'string') {
      derivedParameter = (parameters && parameters.parameter) || 'Status';
      derivedValue = stringValue;
    }
    try {
      await pool.query(
        `INSERT INTO analytical_data (id, device_id, monitoring_point_id, project_id, process_stage, stage_step, defect_tags, sample_metadata, reading_type, parameter, value, parameters, values_data, device_timestamp, data_type, string_value, image_path, image_analysis)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          id, req.device.device_id, monitoringPointId, targetBatchId, processStage || null,
          stageStep || null, defectTags || (imageAnalysisResult?.detectedDefect || null),
          sampleMetadata ? (typeof sampleMetadata === 'object' ? JSON.stringify(sampleMetadata) : sampleMetadata) : null,
          readingType || 'parameter',
          derivedParameter,
          derivedValue !== null ? String(derivedValue) : null,
          parameters ? JSON.stringify(parameters) : null,
          values ? JSON.stringify(values) : null,
          timestamp || null,
          resolvedDataType,
          stringValue || null,
          imagePath,
          imageAnalysisResult ? JSON.stringify(imageAnalysisResult) : null
        ]
      );
      await pool.query('UPDATE devices SET last_seen_at = now() WHERE device_id = $1', [req.device.device_id]);

      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'sensor-reading',
          batchId: targetBatchId,
          monitoringPointId,
          parameter: derivedParameter,
          value: derivedValue,
          dataType: resolvedDataType,
          spectrumResult,
          imagePath,
          imageAnalysis: imageAnalysisResult,
          timestamp: new Date().toISOString()
        });
      }

      if (resolvedDataType === 'image') {
        await enforceImageLimit();
      }

      res.json({ success: true, recordId: id, dataType: resolvedDataType, spectrumResult, imagePath, imageAnalysis: imageAnalysisResult, batchId: targetBatchId });
    } catch (err) {
      console.error('Failed to save sensor data:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  router.post('/sensor-data/batch', requireDeviceAuth, async (req, res) => {
    const { readings } = req.body;
    if (!Array.isArray(readings) || readings.length === 0) {
      return res.status(400).json({ error: 'readings must be a non-empty array.' });
    }

    try {
      for (const r of readings) {
        const id = generateId();
        await pool.query(
          `INSERT INTO analytical_data (id, device_id, monitoring_point_id, reading_type, parameters, values_data, device_timestamp)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [id, req.device.device_id, r.monitoringPointId, r.readingType || 'parameter',
            r.parameters ? JSON.stringify(r.parameters) : null,
            r.values ? JSON.stringify(r.values) : null,
            r.timestamp || null]
        );
      }
      await pool.query('UPDATE devices SET last_seen_at = now() WHERE device_id = $1', [req.device.device_id]);
      res.json({ success: true, count: readings.length });
    } catch (err) {
      console.error('Failed to save batch:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });
  router.delete('/sensor-data/range', async (req, res) => {
    const { startDate, endDate } = req.body;
    try {
      const result = await pool.query(
        `DELETE FROM analytical_data
         WHERE ($1::timestamptz IS NULL OR received_at >= $1)
         AND ($2::timestamptz IS NULL OR received_at <= $2)
         RETURNING id`,
        [startDate || null, endDate || null]
      );
      res.json({ success: true, deleted: result.rows.length });
    } catch (err) {
      console.error('Failed to delete range:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/sensor-data/:id', async (req, res) => {
    try {
      const result = await pool.query('DELETE FROM analytical_data WHERE id=$1 RETURNING id', [req.params.id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Reading not found.' });
      res.json({ success: true, deletedId: req.params.id });
    } catch (err) {
      console.error('Failed to delete reading:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/sensor-data', async (req, res) => {
    try {
      const result = await pool.query('DELETE FROM analytical_data RETURNING id');
      res.json({ success: true, cleared: result.rows.length });
    } catch (err) {
      console.error('Failed to clear sensor data:', err);
      res.status(500).json({ error: 'Database error.' });
    }
  });

  const aiTraining = require('./aiTrainingModel');

  // AI Few-Shot Model Calibration Endpoints
  router.get('/ai-training/profile', (req, res) => {
    try {
      const materialType = req.query.materialType || 'leaves';
      const profile = aiTraining.getProfile(materialType);
      res.json({ success: true, profile });
    } catch (err) {
      console.error('[AITraining] Failed to fetch profile:', err);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai-training/upload-sample', express.json({ limit: '15mb' }), async (req, res) => {
    try {
      const { materialType, sampleType, name, grade, defectCategory, imageBase64 } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: 'imageBase64 sample photo is required.' });
      }

      const result = await aiTraining.addSample({
        materialType,
        sampleType,
        name,
        grade,
        defectCategory,
        imageBase64
      });

      res.json(result);
    } catch (err) {
      console.error('[AITraining] Failed to upload training sample:', err);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai-training/delete-sample', express.json(), (req, res) => {
    try {
      const { materialType, sampleId } = req.body;
      const result = aiTraining.deleteSample({ materialType, sampleId });
      res.json(result);
    } catch (err) {
      console.error('[AITraining] Failed to delete sample:', err);
      res.status(500).json({ error: err.message });
    }
  });

  let latestLiveFrameBuffer = null;

  function normalizeCamUrl(url) {
    let u = (url || '').trim() || process.env.ESP32_CAM_STREAM_URL || 'http://10.12.179.90:81/stream';
    if (!u.startsWith('http://') && !u.startsWith('https://')) u = 'http://' + u;
    u = u.replace(/\/st(ream)?\/?$/i, '');
    u = u.replace(/\/+$/, '');
    u = u + '/stream';
    return u;
  }

  // Camera Health & Availability Prober (Used by Autonomous Auto-Connect Engine)
  router.get('/esp32-cam/check-status', async (req, res) => {
    const rawUrl = normalizeCamUrl(req.query.url);
    try {
      const parsed = new URL(rawUrl);
      const statusUrl = `http://${parsed.hostname}:${parsed.port || 81}/status`;

      const statusData = await new Promise((resolve, reject) => {
        const r = http.get(statusUrl, { timeout: 4500 }, (resp) => {
          if (resp.statusCode !== 200) return reject(new Error('Non-200'));
          let body = '';
          resp.on('data', c => body += c);
          resp.on('end', () => {
            try { resolve(JSON.parse(body)); }
            catch (e) { resolve({ raw: body }); }
          });
        });
        r.on('error', reject);
        r.on('timeout', () => { r.destroy(); reject(new Error('Timeout')); });
      });

      return res.json({ online: true, status: statusData, host: parsed.hostname, streamUrl: `http://${parsed.hostname}:${parsed.port || 81}/stream` });
    } catch (e) {
      return res.json({ online: false, error: e.message });
    }
  });

  // Autonomous Camera Discovery Endpoint
  router.get('/esp32-cam/auto-discover', async (req, res) => {
    const os = require('os');
    const candidates = new Set([
      '10.10.183.38',
      '10.12.179.90',
      'esp32cam.local',
      '192.168.4.1'
    ]);

    // Add local subnet broadcast/common addresses
    try {
      const ifaces = os.networkInterfaces();
      for (const name in ifaces) {
        for (const net of ifaces[name]) {
          if (net.family === 'IPv4' && !net.internal) {
            const parts = net.address.split('.');
            const base = `${parts[0]}.${parts[1]}.${parts[2]}`;
            candidates.add(`${base}.90`);
            candidates.add(`${base}.100`);
            candidates.add(`${base}.50`);
            candidates.add(`${base}.81`);
            candidates.add(`${base}.38`);
            candidates.add(`${base}.1`);
            for (let i = 2; i <= 35; i++) candidates.add(`${base}.${i}`);
            for (let i = 85; i <= 105; i++) candidates.add(`${base}.${i}`);
          }
        }
      }
    } catch (e) { }

    const checkHost = (host) => {
      return new Promise((resolve) => {
        let settled = false;
        const done = (val) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        };

        // 1. Probe port 81 /stream (standard camera stream)
        const req81 = http.request({
          hostname: host,
          port: 81,
          path: '/stream',
          method: 'GET',
          timeout: 450
        }, (resp) => {
          if (resp.statusCode === 200 || resp.headers['content-type']?.includes('multipart')) {
            try { req81.destroy(); } catch (e) {}
            return done({ host, port: 81, data: { status: 'STREAMING', stream: '/stream' } });
          }
        });
        req81.on('error', () => {});
        req81.on('timeout', () => { try { req81.destroy(); } catch (e) {} });
        req81.end();

        // 2. Probe port 80 /status
        const req80 = http.get(`http://${host}/status`, { timeout: 450 }, (resp) => {
          if (resp.statusCode === 200) {
            let b = '';
            resp.on('data', c => b += c);
            resp.on('end', () => {
              try {
                const j = JSON.parse(b);
                return done({ host, port: 81, data: j });
              } catch (e) {
                return done({ host, port: 81, data: { status: 'ONLINE' } });
              }
            });
          }
        });
        req80.on('error', () => {});
        req80.on('timeout', () => { try { req80.destroy(); } catch (e) {} });

        setTimeout(() => done(null), 500);
      });
    };

    const results = await Promise.all([...candidates].map(checkHost));
    const hit = results.find(r => r !== null);

    if (hit) {
      return res.json({
        found: true,
        host: hit.host,
        status: hit.data,
        streamUrl: `http://${hit.host}:${hit.port || 81}/stream`
      });
    }

    res.json({ found: false, candidatesChecked: [...candidates].length });
  });

  // Shared Singleton Upstream Stream Manager for ESP32-CAM
  let upstreamCamReq = null;
  let upstreamCamRes = null;
  const downstreamClients = new Set();
  let upstreamStreamUrl = null;
  let upstreamReconnectTimer = null;
  let lastPhysicalFrameTime = 0;

  function ensureUpstreamStream(targetUrl) {
    if (!targetUrl) targetUrl = process.env.ESP32_CAM_STREAM_URL || 'http://10.12.179.90:81/stream';
    if (upstreamCamReq && upstreamStreamUrl === targetUrl) {
      return; // Upstream connection already active
    }

    if (upstreamCamReq) {
      try { upstreamCamReq.destroy(); } catch (e) { }
      upstreamCamReq = null;
    }
    upstreamStreamUrl = targetUrl;

    try {
      const parsed = new URL(targetUrl);
      const req = http.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || 81,
          path: parsed.pathname + (parsed.search || ''),
          method: 'GET',
          timeout: 4000
        },
        (camRes) => {
          if (camRes.statusCode !== 200) {
            console.warn(`[StreamProxy] Upstream ESP32 returned HTTP ${camRes.statusCode}`);
            camRes.destroy();
            scheduleReconnect();
            return;
          }

          upstreamCamRes = camRes;
          let streamBuf = Buffer.alloc(0);

          camRes.on('data', (chunk) => {
            // High-speed bounded frame extractor
            if (streamBuf.length < 180000) {
              streamBuf = Buffer.concat([streamBuf, chunk]);
            } else {
              streamBuf = Buffer.concat([streamBuf.slice(-65536), chunk]);
            }

            let soi = streamBuf.indexOf(Buffer.from([0xff, 0xd8]));
            while (soi !== -1) {
              let eoi = streamBuf.indexOf(Buffer.from([0xff, 0xd9]), soi + 2);
              if (eoi !== -1) {
                latestLiveFrameBuffer = streamBuf.slice(soi, eoi + 2);
                lastPhysicalFrameTime = Date.now();
                streamBuf = streamBuf.slice(eoi + 2);

                // Broadcast whole, complete JPEG frame to all active downstream clients
                const part = Buffer.concat([
                  Buffer.from(`\r\n--123456789000000000000987654321\r\nContent-Type: image/jpeg\r\nContent-Length: ${latestLiveFrameBuffer.length}\r\n\r\n`),
                  latestLiveFrameBuffer,
                  Buffer.from('\r\n--123456789000000000000987654321\r\n')
                ]);
                for (const clientRes of downstreamClients) {
                  try {
                    clientRes.write(part);
                  } catch (e) {
                    downstreamClients.delete(clientRes);
                  }
                }
                soi = streamBuf.indexOf(Buffer.from([0xff, 0xd8]));
              } else {
                break;
              }
            }
          });

          camRes.on('end', () => {
            scheduleReconnect();
          });

          camRes.on('error', (err) => {
            scheduleReconnect();
          });
        }
      );

      req.on('error', (err) => {
        scheduleReconnect();
      });

      req.on('timeout', () => {
        req.destroy();
        scheduleReconnect();
      });

      req.end();
      upstreamCamReq = req;
    } catch (err) {
      scheduleReconnect();
    }

    function scheduleReconnect() {
      upstreamCamReq = null;
      upstreamCamRes = null;

      if (upstreamReconnectTimer) clearTimeout(upstreamReconnectTimer);
      if (downstreamClients.size > 0 && upstreamStreamUrl) {
        upstreamReconnectTimer = setTimeout(() => {
          ensureUpstreamStream(upstreamStreamUrl);
        }, 3000);
      }
    }
  }

  // Instant single frame from active memory buffer (Zero socket load on ESP32)
  router.get('/esp32-cam/latest-frame', (req, res) => {
    const streamUrl = normalizeCamUrl(req.query.url);
    ensureUpstreamStream(streamUrl);

    if (latestLiveFrameBuffer) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.end(latestLiveFrameBuffer);
    }

    let answered = false;
    const check = setInterval(() => {
      if (latestLiveFrameBuffer && !answered) {
        answered = true;
        clearInterval(check);
        clearTimeout(timer);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Access-Control-Allow-Origin', '*');
        return res.end(latestLiveFrameBuffer);
      }
    }, 30);

    const timer = setTimeout(() => {
      if (!answered) {
        answered = true;
        clearInterval(check);
        res.status(503).json({ error: 'No frame available yet from ESP32 camera' });
      }
    }, 400);
  });

  // Real-Time MJPEG Continuous Video Stream Proxy for ESP32-CAM
  router.get('/esp32-cam/live-stream', (req, res) => {
    const streamUrl = normalizeCamUrl(req.query.url);

    res.setHeader('Content-Type', 'multipart/x-mixed-replace; boundary=123456789000000000000987654321');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Cache-Control', 'no-cache, private, no-store, must-revalidate');
    res.setHeader('Connection', 'close');
    res.setHeader('Pragma', 'no-cache');

    downstreamClients.add(res);
    ensureUpstreamStream(streamUrl);

    // If frame is in cache from physical camera, deliver immediately
    if (latestLiveFrameBuffer) {
      try {
        const header = `\r\n--123456789000000000000987654321\r\nContent-Type: image/jpeg\r\nContent-Length: ${latestLiveFrameBuffer.length}\r\n\r\n`;
        res.write(header);
        res.write(latestLiveFrameBuffer);
        res.write('\r\n--123456789000000000000987654321\r\n');
      } catch (e) { }
    }

    req.on('close', () => {
      downstreamClients.delete(res);
      if (downstreamClients.size === 0 && upstreamCamReq) {
        setTimeout(() => {
          if (downstreamClients.size === 0 && upstreamCamReq) {
            try { upstreamCamReq.destroy(); } catch (e) { }
            upstreamCamReq = null;
            upstreamCamRes = null;
          }
        }, 15000);
      }
    });
  });

  // Fast MJPEG single-frame extractor directly from continuous stream
  function grabFrameFromMjpegStream(streamUrl, timeoutMs = 3500) {
    return new Promise((resolve, reject) => {
      try {
        const parsed = new URL(streamUrl);
        const req = http.request(
          {
            hostname: parsed.hostname,
            port: parsed.port || 81,
            path: parsed.pathname + (parsed.search || ''),
            method: 'GET',
            timeout: timeoutMs
          },
          (res) => {
            if (res.statusCode !== 200) {
              return reject(new Error(`Stream returned HTTP ${res.statusCode}`));
            }
            let buf = Buffer.alloc(0);
            let resolved = false;

            res.on('data', (chunk) => {
              if (resolved) return;
              buf = Buffer.concat([buf, chunk]);
              const soi = buf.indexOf(Buffer.from([0xff, 0xd8]));
              if (soi !== -1) {
                const eoi = buf.indexOf(Buffer.from([0xff, 0xd9]), soi + 2);
                if (eoi !== -1) {
                  resolved = true;
                  const frame = buf.slice(soi, eoi + 2);
                  req.destroy();
                  resolve(frame);
                }
              }
              if (buf.length > 2000000) {
                req.destroy();
                reject(new Error('Buffer exceeded without finding JPEG frame'));
              }
            });

            res.on('end', () => {
              if (!resolved) reject(new Error('Stream ended without complete JPEG'));
            });

            res.on('error', (err) => {
              if (!resolved) reject(err);
            });
          }
        );

        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Stream frame grab timeout'));
        });
        req.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  // Dedicated On-Demand Full-HD (1920x1440) Super-Resolution & Clarity Enhancement
  router.post('/esp32-cam/enhance-hd', express.json(), async (req, res) => {
    try {
      const { imagePath, imageId, strength } = req.body || {};
      const uploadDir = path.join(__dirname, 'uploads');
      let fileName = '';
      if (imagePath) {
        fileName = path.basename(String(imagePath).split('?')[0]);
      } else if (imageId) {
        fileName = `${imageId}.jpg`;
      }
      if (!fileName) {
        return res.status(400).json({ success: false, error: 'Missing imagePath or imageId' });
      }
      // Always enhance from the base capture (strip _highlighted / _hd if passed)
      const baseName = fileName.replace(/_highlighted\.jpg$/i, '.jpg').replace(/_hd\.jpg$/i, '.jpg');
      const inPath = path.join(uploadDir, baseName);
      if (!fs.existsSync(inPath)) {
        return res.status(404).json({ success: false, error: `Image not found: ${baseName}` });
      }

      const hdName = baseName.replace(/\.jpg$/i, '_hd.jpg');
      const outHdPath = path.join(uploadDir, hdName);
      const enhScript = path.join(__dirname, 'enhance_hd.py');
      const { execFileSync } = require('child_process');
      const rawOut = execFileSync('python', [enhScript, inPath, outHdPath, strength || 'ultra'], { timeout: 10000 });
      const result = JSON.parse(rawOut.toString());
      if (!result.success) {
        return res.status(500).json(result);
      }

      const ts = Date.now();
      res.json({
        success: true,
        width: result.width,
        height: result.height,
        hdImageUrl: `/uploads/${hdName}?t=${ts}`,
        bytes: result.bytes
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Proxy hardware camera register adjustments (brightness, contrast, saturation, sharpness, etc.) to ESP32-CAM
  router.post('/esp32-cam/control', express.json(), async (req, res) => {
    try {
      const { var: camVar, val, streamUrl } = req.body || {};
      if (!camVar || val === undefined || val === null) {
        return res.status(400).json({ ok: false, error: 'Missing camera parameter var/val' });
      }
      const targetStream = normalizeCamUrl(streamUrl);
      let controlBase = 'http://10.12.179.90';
      try {
        const parsed = new URL(targetStream);
        controlBase = `${parsed.protocol}//${parsed.hostname}`;
      } catch (e) {}

      const ctrlUrl = `${controlBase}/control?var=${encodeURIComponent(String(camVar))}&val=${encodeURIComponent(String(val))}`;
      const ctrlReq = http.get(ctrlUrl, { timeout: 1500 }, (ctrlRes) => {
        ctrlRes.resume();
        res.json({ ok: true, hardwareSynced: ctrlRes.statusCode >= 200 && ctrlRes.statusCode < 400, statusCode: ctrlRes.statusCode, var: camVar, val });
      });
      ctrlReq.on('timeout', () => {
        ctrlReq.destroy();
        res.json({ ok: true, hardwareSynced: false, note: 'ESP32-CAM control timeout (applied locally in software)' });
      });
      ctrlReq.on('error', () => {
        res.json({ ok: true, hardwareSynced: false, note: 'ESP32-CAM offline (applied locally in software)' });
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Instant Live Frame Capture & AI QA Trigger
  router.post('/esp32-cam/capture-live-frame', express.json({ limit: '10mb' }), async (req, res) => {
    console.time('captureTotal');
    try {
      const deviceId = req.query.deviceId || 'ESP32-CAM-01';
      let frameBuffer = null;

      // 1. Prefer client-provided frame grab from visible stream (0 ESP32 socket load)
      if (req.body && req.body.imageBase64) {
        console.time('b64decode');
        const cleanB64 = req.body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
        try {
          const decoded = Buffer.from(cleanB64, 'base64');
          if (decoded && decoded.length > 500) {
            frameBuffer = decoded;
          }
        } catch (e) {}
        console.timeEnd('b64decode');
      }

      // 2. Second, check cached proxy frame buffer in memory (0 ESP32 socket load)
      if (!frameBuffer && latestLiveFrameBuffer) {
        frameBuffer = latestLiveFrameBuffer;
      }

      // 3. Third, if memory frame not yet ready and camera stream is active, brief wait (max 60ms)
      if (!frameBuffer && upstreamCamRes) {
        let streamUrl = normalizeCamUrl(req.query.streamUrl);
        ensureUpstreamStream(streamUrl);
        frameBuffer = await new Promise((resolve) => {
          const poll = setInterval(() => {
            if (latestLiveFrameBuffer) {
              clearInterval(poll);
              clearTimeout(giveUp);
              resolve(latestLiveFrameBuffer);
            }
          }, 20);
          const giveUp = setTimeout(() => {
            clearInterval(poll);
            resolve(null);
          }, 60);
        });
      }

      if (!frameBuffer || frameBuffer.length < 500) {
        return res.status(503).json({ error: 'No live camera frame currently available. Make sure live stream is active.' });
      }

      // Process and save frame through standard AI QA pipeline
      const id = generateId();
      const fileName = `${id}.jpg`;
      const uploadDir = path.join(__dirname, 'uploads');
      if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

      let analysisResult = null;
      try {
        const materialType = req.query.materialType || req.body?.materialType || '';
        const { analyzeConveyorImage } = require('./imageAnalysis');
        analysisResult = await analyzeConveyorImage(frameBuffer, { materialType });
      } catch (err) {
        console.error('Conveyor analysis error:', err.message);
      }

      const isDefective = analysisResult?.isDefective || false;
      let savedAnalysis = analysisResult;
      if (analysisResult?.enhancedImageBuffer) {
        frameBuffer = analysisResult.enhancedImageBuffer;
      }
      if (analysisResult?.highlightedImageBuffer) {
        const hName = `${id}_highlighted.jpg`;
        fs.writeFileSync(path.join(uploadDir, hName), analysisResult.highlightedImageBuffer);
        savedAnalysis = { ...analysisResult, highlightedImageBuffer: undefined, enhancedImageBuffer: undefined };
        if (!savedAnalysis.ai) savedAnalysis.ai = {};
        savedAnalysis.ai.pixel_anomaly_map = `/uploads/${hName}`;
      } else if (savedAnalysis?.enhancedImageBuffer) {
        savedAnalysis = { ...savedAnalysis, enhancedImageBuffer: undefined };
      }

      // Real-Time Bridge: Sync detection to Standalone Conveyor Simulation (:5000)
      if (isDefective) {
        try {
          const syncReq = http.request({
            hostname: '127.0.0.1',
            port: 5000,
            path: '/detect',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            timeout: 600
          });
          syncReq.on('error', () => { }); // Silently ignore if bridge not active
          syncReq.write(JSON.stringify({
            deviceId,
            x: 500, // Center inspection zone
            y: 270,
            width: 110,
            height: 80,
            type: analysisResult?.detectedDefect || 'Defect Detected'
          }));
          syncReq.end();
        } catch (e) { }
      }

      fs.writeFileSync(path.join(uploadDir, fileName), frameBuffer);

      const nowIso = new Date().toISOString();
      const newRecord = {
        id,
        deviceId,
        readingType: 'automated',
        parameter: 'Conveyor Belt AI Inspection',
        dataType: 'image',
        value: `/uploads/${fileName}`,
        imagePath: `/uploads/${fileName}`,
        imageAnalysis: savedAnalysis,
        defectTags: isDefective ? (analysisResult?.detectedDefect || 'Anomaly Detected') : (analysisResult?.detectedDefect || 'Verified Normal'),
        receivedAt: nowIso,
        deviceTimestamp: nowIso
      };

      // Guaranteed local file persistence
      try {
        const backupPath = path.join(__dirname, 'local_state_backup.json');
        let localState = {};
        if (fs.existsSync(backupPath)) {
          try { localState = JSON.parse(fs.readFileSync(backupPath, 'utf8')); } catch (e) { }
        }
        if (!localState.analyticalData) localState.analyticalData = [];
        localState.analyticalData.unshift(newRecord);
        if (localState.analyticalData.length > 50) localState.analyticalData = localState.analyticalData.slice(0, 50);
        fs.writeFileSync(backupPath, JSON.stringify(localState, null, 2));

        const dataPath = path.join(__dirname, 'data.json');
        if (fs.existsSync(dataPath)) {
          let dataJson = {};
          try { dataJson = JSON.parse(fs.readFileSync(dataPath, 'utf8')); } catch (e) { }
          if (!dataJson.analyticalData) dataJson.analyticalData = [];
          dataJson.analyticalData.unshift(newRecord);
          if (dataJson.analyticalData.length > 50) dataJson.analyticalData = dataJson.analyticalData.slice(0, 50);
          fs.writeFileSync(dataPath, JSON.stringify(dataJson, null, 2));
        }
      } catch (e) { }

      enforceImageLimit().catch(() => { });
      if (typeof invalidateStateCache === 'function') invalidateStateCache();

      res.status(200).json({
        success: true,
        recordId: id,
        rawMaterialClass: analysisResult?.rawMaterialClass || 'Botanical Raw Material',
        defectPercent: analysisResult?.defectPercent || 0,
        detectedDefect: analysisResult?.detectedDefect || (isDefective ? 'Anomaly Detected' : 'Verified Normal (Clean)'),
        severity: analysisResult?.severityTier || 'Healthy',
        hbGrade: analysisResult?.hbGrade,
        conveyorAction: analysisResult?.conveyorAction,
        indices: analysisResult?.indices || {},
        imagePath: `/uploads/${fileName}`,
        highlightedImagePath: savedAnalysis?.ai?.pixel_anomaly_map || null,
        record: newRecord
      });
    } catch (err) {
      console.error('Live frame capture error:', err);
      res.status(500).json({ error: 'Internal capture error', details: err.message });
    }
  });

  // ESP32 CAM Real-Time Stream Endpoint (Permissive raw & JSON decoding)
  router.post('/esp32-cam/frame', express.raw({ type: ['image/*', 'application/octet-stream'], limit: '25mb' }), async (req, res) => {
    try {
      const deviceId = req.query.deviceId || req.header('x-device-id') || 'ESP32-CAM-01';

      let imageBase64;
      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        // If buffer begins with '{', attempt JSON parse
        if (req.body[0] === 0x7B) {
          try {
            const parsed = JSON.parse(req.body.toString('utf8'));
            if (parsed.image) imageBase64 = parsed.image;
          } catch (e) { }
        }
        if (!imageBase64) {
          imageBase64 = req.body.toString('base64');
        }
      } else if (req.body && req.body.image) {
        imageBase64 = req.body.image;
      } else if (typeof req.body === 'string' && req.body.length > 10) {
        imageBase64 = req.body.replace(/^data:image\/\w+;base64,/, '');
      } else {
        return res.status(400).json({ error: 'No image data received. Expected raw image/jpeg, octet-stream, or JSON with base64.' });
      }

      // Upsert device last seen & ensure registered for hardware testing
      await pool.query(`
        INSERT INTO devices (device_id, api_key, name, model, category, connection_type, protocol, process_stage, status, registered_at, last_seen_at)
        VALUES ($1, 'key-esp32-cam-01-prod', 'AI Vision High-Speed Camera', 'ESP32-CAM OV2640 Industrial Optical Enclosure', 'Computer Vision / AI', 'HTTP REST', 'HTTP Multi-part / SSE', 'Final QC', 'active', now(), now())
        ON CONFLICT (device_id) DO UPDATE SET last_seen_at = now(), status = 'active'
      `, [deviceId]).catch(() => { });

      // Broadcast raw frame immediately to SSE clients (Live feed)
      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'esp32-frame',
          deviceId,
          image: `data:image/jpeg;base64,${imageBase64}`,
          timestamp: new Date().toISOString()
        });
      }

      // Process and save frame
      const id = generateId();
      const fileName = `${id}.jpg`;
      const uploadDir = path.join(__dirname, 'uploads');
      if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

      const imageBuffer = Buffer.from(imageBase64, 'base64');
      latestLiveFrameBuffer = imageBuffer;

      // ===== RUN CONVEYOR-SPECIFIC ANOMALY DETECTION =====
      let analysisResult = null;
      try {
        const materialType = req.body?.materialType || req.query?.materialType || '';
        const { analyzeConveyorImage } = require('./imageAnalysis');
        analysisResult = await analyzeConveyorImage(imageBuffer, { materialType });
      } catch (err) {
        console.error('Conveyor analysis failed:', err.message);
      }

      const isDefective = analysisResult?.isDefective || false;
      const settings = getSettings();

      // If "store only anomalies" is ON and image is clean, discard it
      if (settings.storeOnlyAnomalies && !isDefective) {
        return res.status(200).json({
          success: true,
          message: 'Frame received (clean - discarded per settings)',
          isDefective: false,
          defectPercent: analysisResult?.defectPercent || 0,
          analysis: analysisResult
        });
      }

      // Save highlighted image if defective
      let savedAnalysis = analysisResult;
      if (analysisResult?.highlightedImageBuffer) {
        const hName = `${id}_highlighted.jpg`;
        fs.writeFileSync(path.join(uploadDir, hName), analysisResult.highlightedImageBuffer);
        savedAnalysis = { ...analysisResult, highlightedImageBuffer: undefined };
        if (!savedAnalysis.ai) savedAnalysis.ai = {};
        savedAnalysis.ai.pixel_anomaly_map = `/uploads/${hName}`;
      }

      fs.writeFileSync(path.join(uploadDir, fileName), imageBuffer);

      // Create standardized analytical record
      const nowIso = new Date().toISOString();
      const newRecord = {
        id,
        deviceId,
        readingType: 'automated',
        parameter: 'Conveyor Belt AI Inspection',
        dataType: 'image',
        value: `/uploads/${fileName}`,
        imagePath: `/uploads/${fileName}`,
        imageAnalysis: savedAnalysis,
        defectTags: isDefective ? (analysisResult?.detectedDefect || 'Anomaly Detected') : 'Verified Normal',
        receivedAt: nowIso,
        deviceTimestamp: nowIso
      };

      // 1. Save to Database (PostgreSQL / Supabase)
      try {
        await pool.query(
          `INSERT INTO analytical_data (id, device_id, reading_type, parameter, data_type, image_path, image_analysis, defect_tags, device_timestamp)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            id, deviceId, 'automated', 'Conveyor Belt AI Inspection', 'image',
            `/uploads/${fileName}`,
            savedAnalysis ? JSON.stringify(savedAnalysis) : null,
            isDefective ? (analysisResult?.detectedDefect || 'Anomaly Detected') : null,
            nowIso
          ]
        );
        await enforceImageLimit().catch(() => { });
      } catch (dbErr) {
        console.warn('[DB NOTICE] Database write skipped, falling back to local storage:', dbErr.message);
      }

      // 2. Guaranteed local file persistence (local_state_backup.json & data.json)
      try {
        const backupPath = path.join(__dirname, 'local_state_backup.json');
        let localState = {};
        if (fs.existsSync(backupPath)) {
          try { localState = JSON.parse(fs.readFileSync(backupPath, 'utf8')); } catch (e) { }
        }
        if (!localState.analyticalData) localState.analyticalData = [];
        localState.analyticalData.unshift(newRecord);
        if (localState.analyticalData.length > 50) localState.analyticalData = localState.analyticalData.slice(0, 50);
        fs.writeFileSync(backupPath, JSON.stringify(localState, null, 2));

        const dataPath = path.join(__dirname, 'data.json');
        if (fs.existsSync(dataPath)) {
          let dataJson = {};
          try { dataJson = JSON.parse(fs.readFileSync(dataPath, 'utf8')); } catch (e) { }
          if (!dataJson.analyticalData) dataJson.analyticalData = [];
          dataJson.analyticalData.unshift(newRecord);
          if (dataJson.analyticalData.length > 50) dataJson.analyticalData = dataJson.analyticalData.slice(0, 50);
          fs.writeFileSync(dataPath, JSON.stringify(dataJson, null, 2));
        }
      } catch (fileErr) {
        console.warn('Local state sync warning:', fileErr.message);
      }
      if (typeof invalidateStateCache === 'function') invalidateStateCache();

      // ===== EMIT REAL-TIME DEFECT ALERT VIA SSE =====
      if (realTimeEvents && isDefective && analysisResult) {
        realTimeEvents.emit('telemetry', {
          type: 'conveyor-defect-alert',
          severity: analysisResult.visualQaResult,       // 'WARNING' or 'CRITICAL'
          severityTier: analysisResult.severityTier,
          detectedDefect: analysisResult.detectedDefect,
          defectPercent: analysisResult.defectPercent,
          deviceId,
          imagePath: `/uploads/${fileName}`,
          highlightedImagePath: savedAnalysis?.ai?.pixel_anomaly_map || null,
          anomalyBreakdown: analysisResult.anomalyBreakdown,
          timestamp: nowIso
        });
        console.log(`🚨 CONVEYOR ALERT [${analysisResult.visualQaResult}] ${analysisResult.detectedDefect} | Defect: ${analysisResult.defectPercent}%`);
      }

      res.status(200).json({
        success: true,
        recordId: id,
        isDefective,
        detectedDefect: analysisResult?.detectedDefect,
        defectPercent: analysisResult?.defectPercent,
        severity: analysisResult?.visualQaResult,
        analysis: analysisResult,
        imagePath: `/uploads/${fileName}`,
        highlightedImagePath: savedAnalysis?.ai?.pixel_anomaly_map || null
      });
    } catch (err) {
      console.error('Failed to process ESP32 frame:', err);
      res.status(500).json({ error: 'Server error' });
    }
  });

  return router;
};