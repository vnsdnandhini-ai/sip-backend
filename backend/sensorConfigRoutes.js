const express = require('express');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { invalidateStateCache } = require('./dataAccess');

/**
 * Sensor & Data Configuration Routes
 * - Sensor Master + Sensor Parameters
 * - Sensor-to-Process-Step Assignments (linked to medicine_process_flows & medicine_process_steps)
 * - Manual Data Entry Parameter Configuration
 * - Real Connectivity Verification (no fabricated readings)
 */
module.exports = function sensorConfigRoutes(pool, generateId, realTimeEvents) {
  const router = express.Router();
  pool.query('ALTER TABLE sensor_master ADD COLUMN IF NOT EXISTS api_settings JSONB').catch(() => {});

  const BACKUP_PATH = path.join(__dirname, 'local_state_backup.json');
  const DATA_PATH = path.join(__dirname, 'data.json');

  function isLocalFallbackError(err) {
    if (!err) return false;
    const msg = String(err.message || '');
    return (
      msg.includes('V2_LOCAL_MODE_ISOLATED') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('relation') ||
      err.code === 'ECONNREFUSED' ||
      err.code === '42P01'
    );
  }

  function readLocalStore() {
    let store = null;
    for (const p of [BACKUP_PATH, DATA_PATH]) {
      if (fs.existsSync(p)) {
        try {
          store = JSON.parse(fs.readFileSync(p, 'utf8'));
          break;
        } catch (e) {
          // try next
        }
      }
    }
    if (!store || typeof store !== 'object') store = {};
    if (!Array.isArray(store.sensorMaster)) store.sensorMaster = [];
    if (!Array.isArray(store.sensorParameters)) store.sensorParameters = [];
    if (!Array.isArray(store.processStepSensors)) store.processStepSensors = [];
    if (!Array.isArray(store.manualEntryParameters)) store.manualEntryParameters = [];
    if (!Array.isArray(store.medicineProcessFlows)) store.medicineProcessFlows = [];
    if (!Array.isArray(store.medicineProcessSteps)) store.medicineProcessSteps = [];
    if (!Array.isArray(store.analyticalData)) store.analyticalData = [];
    return store;
  }

  function writeLocalStore(store) {
    const json = JSON.stringify(store, null, 2);
    for (const p of [BACKUP_PATH, DATA_PATH]) {
      try {
        fs.writeFileSync(p, json, 'utf8');
      } catch (e) {
        console.warn('[SensorConfigRoutes] Failed writing local store:', p, e.message);
      }
    }
    invalidateStateCache();
  }

  function mapPgSensor(r) {
    return {
      id: r.id,
      sensorName: r.sensor_name,
      sensorType: r.sensor_type,
      sensorCode: r.sensor_code,
      deviceId: r.device_id,
      manufacturer: r.manufacturer || '',
      measurementParameter: r.measurement_parameter,
      measurementUnit: r.measurement_unit || '',
      protocol: r.protocol,
      addressPort: r.address_port || '',
      description: r.description || '',
      processStage: r.process_stage || '',
      manufacturingLine: r.manufacturing_line || '',
      stationLocation: r.station_location || '',
      connectionStatus: r.connection_status || 'Not Tested',
      lastTestedAt: r.last_tested_at || null,
      lastReadingValue: r.last_reading_value !== undefined ? r.last_reading_value : null,
      lastReadingUnit: r.last_reading_unit || '',
      lastReadingAt: r.last_reading_at || null,
      lastError: r.last_error || '',
      apiSettings: r.api_settings || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function mapPgParam(r) {
    return {
      id: r.id,
      sensorId: r.sensor_id,
      parameterName: r.parameter_name,
      unit: r.unit || '',
      minLimit: r.min_limit !== null && r.min_limit !== undefined ? Number(r.min_limit) : null,
      maxLimit: r.max_limit !== null && r.max_limit !== undefined ? Number(r.max_limit) : null,
      createdAt: r.created_at,
    };
  }

  function mapPgManualParam(r) {
    return {
      id: r.id,
      medicinePk: r.medicine_pk,
      flowId: r.flow_id,
      stepId: r.step_id,
      parameterName: r.parameter_name,
      description: r.description || '',
      unit: r.unit || '',
      inputType: r.input_type || 'Number',
      entryFrequency: r.entry_frequency || 'Per Batch',
      isRequired: r.is_required !== false,
      minLimit: r.min_limit !== null && r.min_limit !== undefined ? Number(r.min_limit) : null,
      maxLimit: r.max_limit !== null && r.max_limit !== undefined ? Number(r.max_limit) : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function attachSensorParameters(sensors, params) {
    return sensors.map((s) => ({
      ...s,
      parameters: params.filter((p) => p.sensorId === s.id),
    }));
  }

  function probeTcp(host, port, timeoutMs = 3000) {
    return new Promise((resolve) => {
      const socket = new net.Socket();
      let settled = false;
      const done = (ok, errMsg = '') => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({ ok, errMsg });
      };
      socket.setTimeout(timeoutMs);
      socket.on('connect', () => done(true));
      socket.on('timeout', () => done(false, `TCP connection timed out (${host}:${port})`));
      socket.on('error', (e) => done(false, e.message || 'TCP connection error'));
      try {
        socket.connect(port, host);
      } catch (e) {
        done(false, e.message || 'Invalid host/port');
      }
    });
  }

  function parseHostPort(addressPort, protocol) {
    const raw = String(addressPort || '').trim();
    if (!raw) return null;
    try {
      if (raw.startsWith('http://') || raw.startsWith('https://') || raw.includes('://')) {
        const u = new URL(raw);
        const defaultPort =
          u.port ||
          (u.protocol === 'https:'
            ? 443
            : u.protocol === 'http:'
            ? 80
            : protocol === 'MQTT'
            ? 1883
            : protocol === 'OPC-UA'
            ? 4840
            : 502);
        return { host: u.hostname, port: Number(defaultPort) };
      }
    } catch (e) {
      // fall through
    }
    const parts = raw.split(':');
    if (parts.length === 2 && /^\d+$/.test(parts[1])) {
      return { host: parts[0], port: Number(parts[1]) };
    }
    // Plain IP / hostname without port -> use protocol default port
    if (!raw.includes(' ') && !raw.includes('/')) {
      const defaultPort =
        protocol === 'Modbus TCP' ? 502 : protocol === 'MQTT' ? 1883 : protocol === 'OPC-UA' ? 4840 : 80;
      return { host: raw, port: defaultPort };
    }
    return null;
  }

  // =========================================================================
  // 1. Sensor Master & Parameters
  // =========================================================================

  router.get('/sensor-config', async (req, res) => {
    try {
      const [sRes, aRes] = await Promise.all([
        pool.query('SELECT * FROM sensor_master ORDER BY created_at DESC'),
        pool.query('SELECT * FROM process_step_sensors ORDER BY assigned_at ASC'),
      ]);
      return res.json({ sensors: sRes.rows, assignments: aRes.rows });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        return res.json({ sensors: store.sensorMaster, assignments: store.processStepSensors });
      }
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.get('/sensor-master', async (req, res) => {
    try {
      const [sRes, pRes] = await Promise.all([
        pool.query('SELECT * FROM sensor_master ORDER BY created_at ASC'),
        pool.query('SELECT * FROM sensor_parameters ORDER BY created_at ASC'),
      ]);
      return res.json(attachSensorParameters(sRes.rows.map(mapPgSensor), pRes.rows.map(mapPgParam)));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        return res.json(attachSensorParameters(store.sensorMaster, store.sensorParameters));
      }
      console.error('Failed to list sensor_master:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.post('/sensor-master', async (req, res) => {
    const sensorName = String(req.body.sensorName || '').trim();
    const sensorType = String(req.body.sensorType || '').trim();
    const sensorCode = String(req.body.sensorCode || '').trim();
    const deviceId = String(req.body.deviceId || '').trim();
    const manufacturer = String(req.body.manufacturer || '').trim();
    const measurementParameter = String(req.body.measurementParameter || '').trim();
    const measurementUnit = String(req.body.measurementUnit || '').trim();
    const protocol = String(req.body.protocol || '').trim();
    const addressPort = String(req.body.addressPort || '').trim();
    const description = String(req.body.description || '').trim();
    const processStage = String(req.body.processStage || '').trim();
    const manufacturingLine = String(req.body.manufacturingLine || '').trim();
    const stationLocation = String(req.body.stationLocation || '').trim();
    const minLimit = req.body.minLimit !== '' && req.body.minLimit !== undefined && req.body.minLimit !== null ? Number(req.body.minLimit) : null;
    const maxLimit = req.body.maxLimit !== '' && req.body.maxLimit !== undefined && req.body.maxLimit !== null ? Number(req.body.maxLimit) : null;

    if (!sensorName || !sensorType || !sensorCode || !deviceId || !measurementParameter || !protocol) {
      return res.status(400).json({
        error:
          'Sensor Name, Sensor Type/Model, Sensor ID, Device ID, Measurement Parameter, and Communication Protocol are required.',
      });
    }

    const id = `sm-${generateId()}`;
    const paramId = `sp-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const dupCheck = await pool.query(
        'SELECT sensor_code, device_id FROM sensor_master WHERE LOWER(sensor_code) = LOWER($1) OR LOWER(device_id) = LOWER($2)',
        [sensorCode, deviceId]
      );
      if (dupCheck.rows.length > 0) {
        return res.status(409).json({
          error: 'Duplicate Sensor ID or Device ID. Each sensor must have unique identifiers.',
        });
      }

      const sRes = await pool.query(
        `INSERT INTO sensor_master
         (id, sensor_name, sensor_type, sensor_code, device_id, manufacturer, measurement_parameter, measurement_unit, protocol, address_port, description, process_stage, manufacturing_line, station_location, connection_status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'Not Tested',$15,$15) RETURNING *`,
        [
          id,
          sensorName,
          sensorType,
          sensorCode,
          deviceId,
          manufacturer,
          measurementParameter,
          measurementUnit,
          protocol,
          addressPort,
          description,
          processStage,
          manufacturingLine,
          stationLocation,
          now,
        ]
      );
      const pRes = await pool.query(
        `INSERT INTO sensor_parameters (id, sensor_id, parameter_name, unit, min_limit, max_limit, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [paramId, id, measurementParameter, measurementUnit, minLimit, maxLimit, now]
      );
      invalidateStateCache();
      return res.status(201).json({
        ...mapPgSensor(sRes.rows[0]),
        parameters: [mapPgParam(pRes.rows[0])],
      });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const dup = store.sensorMaster.find(
          (s) =>
            s.sensorCode.toLowerCase() === sensorCode.toLowerCase() ||
            s.deviceId.toLowerCase() === deviceId.toLowerCase()
        );
        if (dup) {
          return res.status(409).json({
            error: 'Duplicate Sensor ID or Device ID. Each sensor must have unique identifiers.',
          });
        }
        const sensor = {
          id,
          sensorName,
          sensorType,
          sensorCode,
          deviceId,
          manufacturer,
          measurementParameter,
          measurementUnit,
          protocol,
          addressPort,
          description,
          processStage,
          manufacturingLine,
          stationLocation,
          connectionStatus: 'Not Tested',
          lastTestedAt: null,
          lastReadingValue: null,
          lastReadingUnit: '',
          lastReadingAt: null,
          lastError: '',
          createdAt: now,
          updatedAt: now,
        };
        const param = {
          id: paramId,
          sensorId: id,
          parameterName: measurementParameter,
          unit: measurementUnit,
          minLimit,
          maxLimit,
          createdAt: now,
        };
        store.sensorMaster.push(sensor);
        store.sensorParameters.push(param);
        writeLocalStore(store);
        return res.status(201).json({ ...sensor, parameters: [param] });
      }
      console.error('Failed to create sensor:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/sensor-master/:id', async (req, res) => {
    const { id } = req.params;
    const sensorName = String(req.body.sensorName || '').trim();
    const sensorType = String(req.body.sensorType || '').trim();
    const sensorCode = String(req.body.sensorCode || '').trim();
    const deviceId = String(req.body.deviceId || '').trim();
    const manufacturer = String(req.body.manufacturer || '').trim();
    const measurementParameter = String(req.body.measurementParameter || '').trim();
    const measurementUnit = String(req.body.measurementUnit || '').trim();
    const protocol = String(req.body.protocol || '').trim();
    const addressPort = String(req.body.addressPort || '').trim();
    const description = String(req.body.description || '').trim();
    const processStage = String(req.body.processStage || '').trim();
    const manufacturingLine = String(req.body.manufacturingLine || '').trim();
    const stationLocation = String(req.body.stationLocation || '').trim();
    const minLimit = req.body.minLimit !== '' && req.body.minLimit !== undefined && req.body.minLimit !== null ? Number(req.body.minLimit) : null;
    const maxLimit = req.body.maxLimit !== '' && req.body.maxLimit !== undefined && req.body.maxLimit !== null ? Number(req.body.maxLimit) : null;

    if (!sensorName || !sensorType || !sensorCode || !deviceId || !measurementParameter || !protocol) {
      return res.status(400).json({
        error:
          'Sensor Name, Sensor Type/Model, Sensor ID, Device ID, Measurement Parameter, and Communication Protocol are required.',
      });
    }

    const now = new Date().toISOString();

    try {
      const dupCheck = await pool.query(
        'SELECT id FROM sensor_master WHERE id <> $1 AND (LOWER(sensor_code) = LOWER($2) OR LOWER(device_id) = LOWER($3))',
        [id, sensorCode, deviceId]
      );
      if (dupCheck.rows.length > 0) {
        return res.status(409).json({
          error: 'Duplicate Sensor ID or Device ID. Each sensor must have unique identifiers.',
        });
      }

      const result = await pool.query(
        `UPDATE sensor_master
         SET sensor_name=$1, sensor_type=$2, sensor_code=$3, device_id=$4, manufacturer=$5,
             measurement_parameter=$6, measurement_unit=$7, protocol=$8, address_port=$9, description=$10,
             process_stage=$11, manufacturing_line=$12, station_location=$13, updated_at=$14
         WHERE id=$15 RETURNING *`,
        [
          sensorName,
          sensorType,
          sensorCode,
          deviceId,
          manufacturer,
          measurementParameter,
          measurementUnit,
          protocol,
          addressPort,
          description,
          processStage,
          manufacturingLine,
          stationLocation,
          now,
          id,
        ]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Sensor not found.' });
      const pRes = await pool.query(
        'SELECT * FROM sensor_parameters WHERE sensor_id = $1 ORDER BY created_at ASC',
        [id]
      );
      invalidateStateCache();
      return res.json({
        ...mapPgSensor(result.rows[0]),
        parameters: pRes.rows.map(mapPgParam),
      });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.sensorMaster.findIndex((s) => s.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Sensor not found.' });
        const dup = store.sensorMaster.find(
          (s) =>
            s.id !== id &&
            (s.sensorCode.toLowerCase() === sensorCode.toLowerCase() ||
              s.deviceId.toLowerCase() === deviceId.toLowerCase())
        );
        if (dup) {
          return res.status(409).json({
            error: 'Duplicate Sensor ID or Device ID. Each sensor must have unique identifiers.',
          });
        }
        store.sensorMaster[idx] = {
          ...store.sensorMaster[idx],
          sensorName,
          sensorType,
          sensorCode,
          deviceId,
          manufacturer,
          measurementParameter,
          measurementUnit,
          protocol,
          addressPort,
          description,
          processStage,
          manufacturingLine,
          stationLocation,
          updatedAt: now,
        };
        writeLocalStore(store);
        return res.json({
          ...store.sensorMaster[idx],
          parameters: store.sensorParameters.filter((p) => p.sensorId === id),
        });
      }
      console.error('Failed to update sensor:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/sensor-master/:id/api-settings', async (req, res) => {
    const { id } = req.params;
    const body = req.body || {};
    const apiSettings = {
      enabled: body.enabled !== false,
      mode: body.mode === 'pull' ? 'pull' : 'push',
      apiKey: String(body.apiKey || '').trim(),
      requireApiKey: body.requireApiKey === true,
      endpointUrl: String(body.endpointUrl || '').trim(),
      pollIntervalSec: Math.max(1, parseInt(body.pollIntervalSec, 10) || 5),
      authHeaderName: String(body.authHeaderName || '').trim(),
      authHeaderValue: String(body.authHeaderValue || '').trim(),
      cloudSyncEnabled: body.cloudSyncEnabled !== false,
      cloudUrl: String(body.cloudUrl || '').trim(),
      cloudApiKey: String(body.cloudApiKey || '').trim(),
      cloudTableName: String(body.cloudTableName || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        'UPDATE sensor_master SET api_settings = $1, updated_at = $2 WHERE id = $3 RETURNING *',
        [JSON.stringify(apiSettings), now, id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Sensor not found.' });
      invalidateStateCache();
      return res.json({ success: true, sensor: mapPgSensor(result.rows[0]), apiSettings });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.sensorMaster.findIndex((s) => s.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Sensor not found.' });
        store.sensorMaster[idx] = {
          ...store.sensorMaster[idx],
          apiSettings,
          updatedAt: now,
        };
        writeLocalStore(store);
        return res.json({ success: true, sensor: store.sensorMaster[idx], apiSettings });
      }
      console.error('Failed to save sensor API settings:', err);
      return res.status(500).json({ error: 'Database error saving sensor API settings.' });
    }
  });

  router.delete('/sensor-master/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query('DELETE FROM sensor_master WHERE id = $1 RETURNING id', [id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Sensor not found.' });
      invalidateStateCache();
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.sensorMaster.some((s) => s.id === id)) {
          return res.status(404).json({ error: 'Sensor not found.' });
        }
        store.sensorMaster = store.sensorMaster.filter((s) => s.id !== id);
        store.sensorParameters = store.sensorParameters.filter((p) => p.sensorId !== id);
        store.processStepSensors = store.processStepSensors.filter((a) => a.sensorId !== id);
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete sensor:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // Add / Remove additional parameters on a sensor
  router.post('/sensor-master/:id/parameters', async (req, res) => {
    const sensorId = req.params.id;
    const parameterName = String(req.body.parameterName || '').trim();
    const unit = String(req.body.unit || '').trim();
    const minLimit = req.body.minLimit !== '' && req.body.minLimit !== undefined && req.body.minLimit !== null ? Number(req.body.minLimit) : null;
    const maxLimit = req.body.maxLimit !== '' && req.body.maxLimit !== undefined && req.body.maxLimit !== null ? Number(req.body.maxLimit) : null;

    if (!parameterName) return res.status(400).json({ error: 'Parameter Name is required.' });
    const id = `sp-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const sRes = await pool.query('SELECT id FROM sensor_master WHERE id = $1', [sensorId]);
      if (sRes.rows.length === 0) return res.status(404).json({ error: 'Sensor not found.' });
      const result = await pool.query(
        `INSERT INTO sensor_parameters (id, sensor_id, parameter_name, unit, min_limit, max_limit, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [id, sensorId, parameterName, unit, minLimit, maxLimit, now]
      );
      return res.status(201).json(mapPgParam(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.sensorMaster.some((s) => s.id === sensorId)) {
          return res.status(404).json({ error: 'Sensor not found.' });
        }
        const record = { id, sensorId, parameterName, unit, minLimit, maxLimit, createdAt: now };
        store.sensorParameters.push(record);
        writeLocalStore(store);
        return res.status(201).json(record);
      }
      console.error('Failed to add sensor parameter:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/sensor-parameters/:paramId', async (req, res) => {
    const { paramId } = req.params;
    try {
      const result = await pool.query('DELETE FROM sensor_parameters WHERE id = $1 RETURNING id', [
        paramId,
      ]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Parameter not found.' });
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.sensorParameters.some((p) => p.id === paramId)) {
          return res.status(404).json({ error: 'Parameter not found.' });
        }
        store.sensorParameters = store.sensorParameters.filter((p) => p.id !== paramId);
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete sensor parameter:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // Real Connectivity Test (never fabricates readings)
  router.post('/sensor-master/:id/test-connection', async (req, res) => {
    const { id } = req.params;
    const now = new Date().toISOString();

    async function runConnectivityProbe(sensor, latestTelemetry) {
      let connectionStatus = 'Not Tested';
      let lastReadingValue = sensor.lastReadingValue ?? null;
      let lastReadingUnit = sensor.lastReadingUnit || sensor.measurementUnit || '';
      let lastReadingAt = sensor.lastReadingAt || null;
      let lastError = '';

      if (latestTelemetry) {
        lastReadingValue = String(latestTelemetry.value);
        lastReadingUnit = latestTelemetry.unit || lastReadingUnit;
        lastReadingAt = latestTelemetry.timestamp || now;
      }

      const addr = String(sensor.addressPort || '').trim();
      const proto = String(sensor.protocol || '').trim();
      const lastPushMs = (latestTelemetry && (latestTelemetry.timestamp || latestTelemetry.receivedAt))
        ? new Date(latestTelemetry.timestamp || latestTelemetry.receivedAt).getTime()
        : (sensor.lastSeenAt ? new Date(sensor.lastSeenAt).getTime() : 0);
      const isRecentlyPushing = lastPushMs > 0 && (Date.now() - lastPushMs) <= 60000;

      if (isRecentlyPushing) {
        connectionStatus = 'Connected';
        lastError = '';
      } else if ((proto === 'HTTP REST' || proto === 'SSE Stream') && addr) {
        const normalizedUrl =
          addr.startsWith('http://') || addr.startsWith('https://') ? addr : `http://${addr}`;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          let r = await fetch(normalizedUrl, { method: 'GET', signal: controller.signal });
          clearTimeout(timer);

          // If bare IP/host returned 404 on '/', also check common ESP/sensor paths (/status, /health)
          if (!r.ok && r.status === 404) {
            try {
              const u = new URL(normalizedUrl);
              if (u.pathname === '/' || u.pathname === '') {
                for (const probePath of ['/status', '/health', '/api/health']) {
                  const c2 = new AbortController();
                  const t2 = setTimeout(() => c2.abort(), 2000);
                  const r2 = await fetch(`${u.origin}${probePath}`, { method: 'GET', signal: c2.signal }).catch(() => null);
                  clearTimeout(t2);
                  if (r2 && r2.ok) {
                    r = r2;
                    break;
                  }
                }
              }
            } catch (_) {
              // ignore URL parse issues
            }
          }

          if (r.ok) {
            connectionStatus = 'Connected';
            try {
              const json = await r.json();
              const val = json?.value ?? json?.reading ?? json?.temperature ?? json?.moisture;
              if (val !== undefined && val !== null) {
                lastReadingValue = String(val);
                lastReadingUnit = String(json?.unit || lastReadingUnit || '');
                lastReadingAt = json?.timestamp || now;
              }
            } catch (_) {
              // Non-JSON health/HTML/stream endpoint is still Connected
            }
          } else {
            connectionStatus = 'Error';
            lastError = `Endpoint (${normalizedUrl}) returned HTTP ${r.status}`;
          }
        } catch (fetchErr) {
          // If sensor pushes telemetry to /api/telemetry/ingest (no HTTP server on sensor IP), check recent live heartbeat (< 60s)
          const recentTs = sensor.lastSeenAt || (latestTelemetry && (latestTelemetry.timestamp || latestTelemetry.receivedAt)) || null;
          const ageMs = recentTs ? (Date.now() - new Date(recentTs).getTime()) : Infinity;
          if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= 60000) {
            connectionStatus = 'Connected';
            lastError = '';
          } else {
            connectionStatus = 'Disconnected';
            lastError = fetchErr.name === 'AbortError' ? `Connection timed out (${normalizedUrl})` : fetchErr.message;
          }
        }
      } else if (proto === 'Modbus TCP' || proto === 'MQTT' || proto === 'OPC-UA') {
        const parsed = parseHostPort(addr, proto);
        if (!parsed) {
          connectionStatus = 'Not Tested';
          lastError = `No valid host:port configured for ${proto} probe.`;
        } else {
          const tcp = await probeTcp(parsed.host, parsed.port, 3000);
          if (tcp.ok) {
            connectionStatus = 'Connected';
          } else {
            connectionStatus = 'Disconnected';
            lastError = tcp.errMsg;
          }
        }
      } else {
        if (latestTelemetry) {
          connectionStatus = 'Connected';
        } else {
          connectionStatus = 'Not Tested';
          lastError = addr
            ? `Direct ${proto} polling is not available without a local hardware bridge or incoming telemetry.`
            : 'No communication address/port configured.';
        }
      }

      return { connectionStatus, lastTestedAt: now, lastReadingValue, lastReadingUnit, lastReadingAt, lastError };
    }

    try {
      const sRes = await pool.query('SELECT * FROM sensor_master WHERE id = $1', [id]);
      if (sRes.rows.length === 0) return res.status(404).json({ error: 'Sensor not found.' });
      const sensor = mapPgSensor(sRes.rows[0]);

      const telRes = await pool
        .query(
          'SELECT value, unit, timestamp FROM analytical_data WHERE instrument = $1 OR instrument = $2 ORDER BY timestamp DESC LIMIT 1',
          [sensor.deviceId, sensor.sensorName]
        )
        .catch(() => ({ rows: [] }));

      const probe = await runConnectivityProbe(sensor, telRes.rows[0] || null);
      const upd = await pool.query(
        `UPDATE sensor_master
         SET connection_status=$1, last_tested_at=$2, last_reading_value=$3, last_reading_unit=$4, last_reading_at=$5, last_error=$6, updated_at=$2
         WHERE id=$7 RETURNING *`,
        [
          probe.connectionStatus,
          probe.lastTestedAt,
          probe.lastReadingValue,
          probe.lastReadingUnit,
          probe.lastReadingAt,
          probe.lastError,
          id,
        ]
      );
      return res.json(mapPgSensor(upd.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.sensorMaster.findIndex((s) => s.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Sensor not found.' });
        const sensor = store.sensorMaster[idx];
        const latestTel = store.analyticalData
          .filter((d) => d.instrument === sensor.deviceId || d.instrument === sensor.sensorName)
          .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))[0];

        const probe = await runConnectivityProbe(sensor, latestTel || null);
        store.sensorMaster[idx] = { ...sensor, ...probe, updatedAt: now };
        writeLocalStore(store);
        return res.json(store.sensorMaster[idx]);
      }
      console.error('Failed to test sensor connection:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // =========================================================================
  // 2. Flow Sensor-to-Step Assignments & Manual Parameters
  // =========================================================================

  router.get('/process-flows/:flowId/sensor-config', async (req, res) => {
    const { flowId } = req.params;
    try {
      const [aRes, mRes] = await Promise.all([
        pool.query(
          `SELECT pss.id AS assignment_id, pss.flow_id, pss.step_id, pss.sensor_id, pss.assigned_at,
                  sm.*, COALESCE(json_agg(sp.*) FILTER (WHERE sp.id IS NOT NULL), '[]') AS params
           FROM process_step_sensors pss
           JOIN sensor_master sm ON sm.id = pss.sensor_id
           LEFT JOIN sensor_parameters sp ON sp.sensor_id = sm.id
           WHERE pss.flow_id = $1
           GROUP BY pss.id, sm.id
           ORDER BY pss.assigned_at ASC`,
          [flowId]
        ),
        pool.query(
          'SELECT * FROM manual_entry_parameters WHERE flow_id = $1 ORDER BY created_at ASC',
          [flowId]
        ),
      ]);

      const assignments = aRes.rows.map((r) => ({
        id: r.assignment_id,
        flowId: r.flow_id,
        stepId: r.step_id,
        sensorId: r.sensor_id,
        assignedAt: r.assigned_at,
        sensor: {
          ...mapPgSensor(r),
          id: r.sensor_id,
          parameters: Array.isArray(r.params) ? r.params.map(mapPgParam) : [],
        },
      }));

      return res.json({
        assignments,
        manualParameters: mRes.rows.map(mapPgManualParam),
      });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const assignments = store.processStepSensors
          .filter((a) => a.flowId === flowId)
          .map((a) => {
            const sensor = store.sensorMaster.find((s) => s.id === a.sensorId);
            if (!sensor) return null;
            return {
              ...a,
              sensor: {
                ...sensor,
                parameters: store.sensorParameters.filter((p) => p.sensorId === sensor.id),
              },
            };
          })
          .filter(Boolean);
        const manualParameters = store.manualEntryParameters.filter((m) => m.flowId === flowId);
        return res.json({ assignments, manualParameters });
      }
      console.error('Failed to get flow sensor config:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.post('/process-steps/:stepId/sensors', async (req, res) => {
    const { stepId } = req.params;
    const sensorId = String(req.body.sensorId || '').trim();
    if (!sensorId) return res.status(400).json({ error: 'sensorId is required.' });

    const id = `pss-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const stepRes = await pool.query(
        'SELECT id, flow_id FROM medicine_process_steps WHERE id = $1',
        [stepId]
      );
      if (stepRes.rows.length === 0) return res.status(404).json({ error: 'Process step not found.' });
      const flowId = stepRes.rows[0].flow_id;

      const sRes = await pool.query('SELECT id FROM sensor_master WHERE id = $1', [sensorId]);
      if (sRes.rows.length === 0) return res.status(404).json({ error: 'Sensor not found.' });

      const dup = await pool.query(
        'SELECT id, step_id FROM process_step_sensors WHERE sensor_id = $1 LIMIT 1',
        [sensorId]
      );
      if (dup.rows.length > 0) {
        const sameStep = dup.rows[0].step_id === stepId;
        return res.status(409).json({
          error: sameStep
            ? 'This sensor is already assigned to the selected process step.'
            : 'This sensor is already assigned to another process stage. A sensor can only be linked to one process stage.',
        });
      }

      await pool.query(
        `INSERT INTO process_step_sensors (id, flow_id, step_id, sensor_id, assigned_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [id, flowId, stepId, sensorId, now]
      );
      return res.status(201).json({ id, flowId, stepId, sensorId, assignedAt: now });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const step = store.medicineProcessSteps.find((s) => s.id === stepId);
        if (!step) return res.status(404).json({ error: 'Process step not found.' });
        if (!store.sensorMaster.some((s) => s.id === sensorId)) {
          return res.status(404).json({ error: 'Sensor not found.' });
        }
        const existingAssign = store.processStepSensors.find((a) => a.sensorId === sensorId);
        if (existingAssign) {
          const sameStep = existingAssign.stepId === stepId;
          return res.status(409).json({
            error: sameStep
              ? 'This sensor is already assigned to the selected process step.'
              : 'This sensor is already assigned to another process stage. A sensor can only be linked to one process stage.',
          });
        }
        const record = { id, flowId: step.flowId, stepId, sensorId, assignedAt: now };
        store.processStepSensors.push(record);
        writeLocalStore(store);
        return res.status(201).json(record);
      }
      console.error('Failed to assign sensor to step:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/process-step-sensors/:assignmentId', async (req, res) => {
    const { assignmentId } = req.params;
    const newStepId = req.body.stepId ? String(req.body.stepId).trim() : null;
    const newSensorId = req.body.sensorId ? String(req.body.sensorId).trim() : null;
    if (!newStepId && !newSensorId) {
      return res.status(400).json({ error: 'stepId or sensorId is required.' });
    }
    try {
      const curRes = await pool.query('SELECT * FROM process_step_sensors WHERE id = $1', [assignmentId]);
      if (curRes.rows.length === 0) return res.status(404).json({ error: 'Assignment not found.' });
      const cur = curRes.rows[0];
      const targetStepId = newStepId || cur.step_id;
      const targetSensorId = newSensorId || cur.sensor_id;

      const dup = await pool.query(
        'SELECT id FROM process_step_sensors WHERE id <> $1 AND step_id = $2 AND sensor_id = $3',
        [assignmentId, targetStepId, targetSensorId]
      );
      if (dup.rows.length > 0) {
        return res.status(409).json({ error: 'This sensor is already assigned to the selected process step.' });
      }

      await pool.query(
        'UPDATE process_step_sensors SET step_id = $1, sensor_id = $2 WHERE id = $3',
        [targetStepId, targetSensorId, assignmentId]
      );
      return res.json({ id: assignmentId, flowId: cur.flow_id, stepId: targetStepId, sensorId: targetSensorId });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.processStepSensors.findIndex((a) => a.id === assignmentId);
        if (idx === -1) return res.status(404).json({ error: 'Assignment not found.' });
        const cur = store.processStepSensors[idx];
        const targetStepId = newStepId || cur.stepId;
        const targetSensorId = newSensorId || cur.sensorId;
        if (
          store.processStepSensors.some(
            (a) => a.id !== assignmentId && a.stepId === targetStepId && a.sensorId === targetSensorId
          )
        ) {
          return res.status(409).json({ error: 'This sensor is already assigned to the selected process step.' });
        }
        store.processStepSensors[idx] = { ...cur, stepId: targetStepId, sensorId: targetSensorId };
        writeLocalStore(store);
        return res.json(store.processStepSensors[idx]);
      }
      console.error('Failed to update assignment:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/process-step-sensors/:assignmentId', async (req, res) => {
    const { assignmentId } = req.params;
    try {
      const result = await pool.query(
        'DELETE FROM process_step_sensors WHERE id = $1 RETURNING id',
        [assignmentId]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Assignment not found.' });
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.processStepSensors.some((a) => a.id === assignmentId)) {
          return res.status(404).json({ error: 'Assignment not found.' });
        }
        store.processStepSensors = store.processStepSensors.filter((a) => a.id !== assignmentId);
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to remove sensor assignment:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // =========================================================================
  // 3. Manual Data Entry Parameters
  // =========================================================================

  router.post('/process-steps/:stepId/manual-parameters', async (req, res) => {
    const { stepId } = req.params;
    const parameterName = String(req.body.parameterName || '').trim();
    const description = String(req.body.description || '').trim();
    const unit = String(req.body.unit || '').trim();
    const inputType = String(req.body.inputType || 'Number').trim();
    const entryFrequency = String(req.body.entryFrequency || 'Per Batch').trim();
    const isRequired = req.body.isRequired !== false;
    const minLimit = req.body.minLimit !== '' && req.body.minLimit !== undefined && req.body.minLimit !== null ? Number(req.body.minLimit) : null;
    const maxLimit = req.body.maxLimit !== '' && req.body.maxLimit !== undefined && req.body.maxLimit !== null ? Number(req.body.maxLimit) : null;

    if (!parameterName) return res.status(400).json({ error: 'Parameter Name is required.' });

    const id = `mep-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const stepRes = await pool.query(
        `SELECT s.id, s.flow_id, f.medicine_pk
         FROM medicine_process_steps s
         JOIN medicine_process_flows f ON f.id = s.flow_id
         WHERE s.id = $1`,
        [stepId]
      );
      if (stepRes.rows.length === 0) return res.status(404).json({ error: 'Process step not found.' });
      const { flow_id: flowId, medicine_pk: medicinePk } = stepRes.rows[0];

      const result = await pool.query(
        `INSERT INTO manual_entry_parameters
         (id, medicine_pk, flow_id, step_id, parameter_name, description, unit, input_type, entry_frequency, is_required, min_limit, max_limit, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING *`,
        [
          id,
          medicinePk,
          flowId,
          stepId,
          parameterName,
          description,
          unit,
          inputType,
          entryFrequency,
          isRequired,
          Number.isFinite(minLimit) ? minLimit : null,
          Number.isFinite(maxLimit) ? maxLimit : null,
          now,
        ]
      );
      return res.status(201).json(mapPgManualParam(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const step = store.medicineProcessSteps.find((s) => s.id === stepId);
        if (!step) return res.status(404).json({ error: 'Process step not found.' });
        const flow = store.medicineProcessFlows.find((f) => f.id === step.flowId);
        if (!flow) return res.status(404).json({ error: 'Parent process flow not found.' });

        const record = {
          id,
          medicinePk: flow.medicinePk,
          flowId: flow.id,
          stepId,
          parameterName,
          description,
          unit,
          inputType,
          entryFrequency,
          isRequired,
          minLimit: Number.isFinite(minLimit) ? minLimit : null,
          maxLimit: Number.isFinite(maxLimit) ? maxLimit : null,
          createdAt: now,
          updatedAt: now,
        };
        store.manualEntryParameters.push(record);
        writeLocalStore(store);
        return res.status(201).json(record);
      }
      console.error('Failed to create manual parameter:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/manual-parameters/:id', async (req, res) => {
    const { id } = req.params;
    const parameterName = String(req.body.parameterName || '').trim();
    const description = String(req.body.description || '').trim();
    const unit = String(req.body.unit || '').trim();
    const inputType = String(req.body.inputType || 'Number').trim();
    const entryFrequency = String(req.body.entryFrequency || 'Per Batch').trim();
    const isRequired = req.body.isRequired !== false;
    const stepId = req.body.stepId ? String(req.body.stepId).trim() : null;
    const minLimit = req.body.minLimit !== '' && req.body.minLimit !== undefined && req.body.minLimit !== null ? Number(req.body.minLimit) : null;
    const maxLimit = req.body.maxLimit !== '' && req.body.maxLimit !== undefined && req.body.maxLimit !== null ? Number(req.body.maxLimit) : null;

    if (!parameterName) return res.status(400).json({ error: 'Parameter Name is required.' });
    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        `UPDATE manual_entry_parameters
         SET parameter_name=$1, description=$2, unit=$3, input_type=$4, entry_frequency=$5, is_required=$6,
             step_id=COALESCE($7, step_id), min_limit=$8, max_limit=$9, updated_at=$10
         WHERE id=$11 RETURNING *`,
        [
          parameterName,
          description,
          unit,
          inputType,
          entryFrequency,
          isRequired,
          stepId,
          Number.isFinite(minLimit) ? minLimit : null,
          Number.isFinite(maxLimit) ? maxLimit : null,
          now,
          id,
        ]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Manual parameter not found.' });
      return res.json(mapPgManualParam(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.manualEntryParameters.findIndex((m) => m.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Manual parameter not found.' });
        store.manualEntryParameters[idx] = {
          ...store.manualEntryParameters[idx],
          parameterName,
          description,
          unit,
          inputType,
          entryFrequency,
          isRequired,
          stepId: stepId || store.manualEntryParameters[idx].stepId,
          minLimit: Number.isFinite(minLimit) ? minLimit : null,
          maxLimit: Number.isFinite(maxLimit) ? maxLimit : null,
          updatedAt: now,
        };
        writeLocalStore(store);
        return res.json(store.manualEntryParameters[idx]);
      }
      console.error('Failed to update manual parameter:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/manual-parameters/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query(
        'DELETE FROM manual_entry_parameters WHERE id = $1 RETURNING id',
        [id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Manual parameter not found.' });
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.manualEntryParameters.some((m) => m.id === id)) {
          return res.status(404).json({ error: 'Manual parameter not found.' });
        }
        store.manualEntryParameters = store.manualEntryParameters.filter((m) => m.id !== id);
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete manual parameter:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  return router;
};
