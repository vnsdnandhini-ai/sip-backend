const express = require('express');
const fs = require('fs');
const path = require('path');
const { invalidateStateCache } = require('./dataAccess');

/**
 * Process Flow Management & Process Step Configuration Routes
 * Hierarchy:
 * Medicine -> Raw Material Combination -> Process Flow -> Sequential Process Steps -> Raw Materials Assigned to Each Step
 *
 * Supports both PostgreSQL (when V2 DATABASE_URL is configured) and isolated local JSON
 * storage (local_state_backup.json & data.json) when running in local V2 mode.
 */
module.exports = function processFlowRoutes(pool, generateId, realTimeEvents) {
  const router = express.Router();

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
    if (!Array.isArray(store.medicines)) store.medicines = [];
    if (!Array.isArray(store.rawMaterials)) store.rawMaterials = [];
    if (!Array.isArray(store.medicineProcessFlows)) store.medicineProcessFlows = [];
    if (!Array.isArray(store.medicineProcessSteps)) store.medicineProcessSteps = [];
    if (!Array.isArray(store.processStepSensors)) store.processStepSensors = [];
    return store;
  }

  function writeLocalStore(store) {
    const json = JSON.stringify(store, null, 2);
    for (const p of [BACKUP_PATH, DATA_PATH]) {
      try {
        fs.writeFileSync(p, json, 'utf8');
      } catch (e) {
        console.warn('[ProcessFlowRoutes] Failed writing local store:', p, e.message);
      }
    }
    invalidateStateCache();
  }

  function parseJsonArray(val) {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  }

  function mapPgFlow(r) {
    return {
      id: r.id,
      medicinePk: r.medicine_pk,
      flowName: r.flow_name,
      flowCode: r.flow_code || r.id,
      description: r.description || '',
      dosageForm: r.dosage_form || '',
      versionTag: r.version_tag || 'v1.0',
      selectedRawMaterialIds: parseJsonArray(r.selected_raw_material_ids),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function mapPgStep(r) {
    return {
      id: r.id,
      flowId: r.flow_id,
      stepOrder: Number(r.step_order) || 1,
      stepName: r.step_name,
      description: r.description || '',
      qualityChecks: r.quality_checks || '',
      qualityCheckedBy: r.quality_checked_by || '',
      qualityResult: r.quality_result || 'Pending',
      manualApproved: r.manual_approved === true,
      approvedAt: r.approved_at || '',
      manufacturingLine: r.manufacturing_line || '',
      stationLocation: r.station_location || '',
      integratedSensorIds: parseJsonArray(r.integrated_sensor_ids),
      assignedRawMaterialIds: parseJsonArray(r.assigned_raw_material_ids),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function attachStepsAndValidateIds(flows, steps, rawMaterials) {
    return flows.map((flow) => {
      const medRmIds = new Set(
        rawMaterials.filter((rm) => rm.medicinePk === flow.medicinePk).map((rm) => rm.id)
      );
      const validSelectedIds = (flow.selectedRawMaterialIds || []).filter((id) => medRmIds.has(id));
      const flowRmSet = new Set(validSelectedIds);

      const flowSteps = steps
        .filter((s) => s.flowId === flow.id)
        .sort((a, b) => (a.stepOrder || 0) - (b.stepOrder || 0))
        .map((s, idx) => ({
          ...s,
          stepOrder: idx + 1,
          assignedRawMaterialIds: (s.assignedRawMaterialIds || []).filter((id) =>
            flowRmSet.has(id)
          ),
        }));

      return {
        ...flow,
        selectedRawMaterialIds: validSelectedIds,
        steps: flowSteps,
      };
    });
  }

  function emitUpdate(type, payload) {
    if (realTimeEvents && typeof realTimeEvents.emit === 'function') {
      realTimeEvents.emit('telemetry', { type, payload, timestamp: new Date().toISOString() });
    }
  }

  // --- GET /api/process-flows?medicinePk=... ---
  router.get('/process-flows', async (req, res) => {
    const medicinePk = req.query.medicinePk ? String(req.query.medicinePk).trim() : null;
    try {
      const [flowRes, stepRes, rmRes] = await Promise.all([
        medicinePk
          ? pool.query(
              'SELECT * FROM medicine_process_flows WHERE medicine_pk = $1 ORDER BY created_at ASC',
              [medicinePk]
            )
          : pool.query('SELECT * FROM medicine_process_flows ORDER BY created_at ASC'),
        pool.query('SELECT * FROM medicine_process_steps ORDER BY step_order ASC, created_at ASC'),
        pool.query('SELECT id, medicine_pk FROM raw_materials'),
      ]);

      const flows = flowRes.rows.map(mapPgFlow);
      const steps = stepRes.rows.map(mapPgStep);
      const rms = rmRes.rows.map((r) => ({ id: r.id, medicinePk: r.medicine_pk }));
      return res.json(attachStepsAndValidateIds(flows, steps, rms));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const flows = medicinePk
          ? store.medicineProcessFlows.filter((f) => f.medicinePk === medicinePk)
          : store.medicineProcessFlows;
        return res.json(
          attachStepsAndValidateIds(flows, store.medicineProcessSteps, store.rawMaterials)
        );
      }
      console.error('Failed to list process flows:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- POST /api/process-flows ---
  router.post('/process-flows', async (req, res) => {
    const medicinePk = String(req.body.medicinePk || '').trim();
    const flowName = String(req.body.flowName || '').trim();
    const rawFlowCode = String(req.body.flowCode || '').trim();
    const description = String(req.body.description || '').trim();
    const dosageForm = String(req.body.dosageForm || '').trim();
    const versionTag = String(req.body.versionTag || 'v1.0').trim() || 'v1.0';
    const rawSelectedIds = Array.isArray(req.body.selectedRawMaterialIds)
      ? req.body.selectedRawMaterialIds.map((x) => String(x).trim()).filter(Boolean)
      : [];

    if (!medicinePk || !flowName) {
      return res.status(400).json({ error: 'Medicine and Process Flow Name are required.' });
    }
    if (rawSelectedIds.length === 0) {
      return res.status(400).json({
        error: 'Select at least one raw material for this process flow combination.',
      });
    }

    const id = `mpf-${generateId()}`;
    const flowCode = rawFlowCode || `PF-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();

    try {
      const medCheck = await pool.query('SELECT id FROM medicines WHERE id = $1', [medicinePk]);
      if (medCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Selected medicine not found.' });
      }
      if (rawFlowCode) {
        const dupCode = await pool.query(
          'SELECT id FROM medicine_process_flows WHERE LOWER(flow_code) = LOWER($1)',
          [rawFlowCode]
        );
        if (dupCode.rows.length > 0) {
          return res.status(409).json({ error: `Process Flow Code "${rawFlowCode}" already exists.` });
        }
      }
      const rmRes = await pool.query('SELECT id FROM raw_materials WHERE medicine_pk = $1', [
        medicinePk,
      ]);
      const allowedRmIds = new Set(rmRes.rows.map((r) => r.id));
      const validSelectedIds = Array.from(new Set(rawSelectedIds.filter((x) => allowedRmIds.has(x))));

      if (validSelectedIds.length !== rawSelectedIds.length || validSelectedIds.length === 0) {
        return res.status(400).json({
          error: 'Selected raw materials must belong strictly to the chosen medicine.',
        });
      }

      const result = await pool.query(
        `INSERT INTO medicine_process_flows
         (id, medicine_pk, flow_name, flow_code, description, dosage_form, version_tag, selected_raw_material_ids, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING *`,
        [
          id,
          medicinePk,
          flowName,
          flowCode,
          description,
          dosageForm,
          versionTag,
          JSON.stringify(validSelectedIds),
          now,
        ]
      );
      invalidateStateCache();
      const created = { ...mapPgFlow(result.rows[0]), steps: [] };
      emitUpdate('process_flow_created', created);
      return res.status(201).json(created);
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.medicines.some((m) => m.id === medicinePk)) {
          return res.status(404).json({ error: 'Selected medicine not found.' });
        }
        if (
          rawFlowCode &&
          store.medicineProcessFlows.some(
            (f) => (f.flowCode || '').toLowerCase() === rawFlowCode.toLowerCase()
          )
        ) {
          return res.status(409).json({ error: `Process Flow Code "${rawFlowCode}" already exists.` });
        }
        const allowedRmIds = new Set(
          store.rawMaterials.filter((rm) => rm.medicinePk === medicinePk).map((rm) => rm.id)
        );
        const validSelectedIds = Array.from(
          new Set(rawSelectedIds.filter((x) => allowedRmIds.has(x)))
        );
        if (validSelectedIds.length !== rawSelectedIds.length || validSelectedIds.length === 0) {
          return res.status(400).json({
            error: 'Selected raw materials must belong strictly to the chosen medicine.',
          });
        }
        const record = {
          id,
          medicinePk,
          flowName,
          flowCode,
          description,
          dosageForm,
          versionTag,
          selectedRawMaterialIds: validSelectedIds,
          createdAt: now,
          updatedAt: now,
        };
        store.medicineProcessFlows.push(record);
        writeLocalStore(store);
        const created = { ...record, steps: [] };
        emitUpdate('process_flow_created', created);
        return res.status(201).json(created);
      }
      console.error('Failed to create process flow:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- PUT /api/process-flows/:id (Edit metadata, raw material combination, and/or full step sequence) ---
  router.put('/process-flows/:id', async (req, res) => {
    const { id } = req.params;
    const flowName = String(req.body.flowName || '').trim();
    const rawFlowCode = req.body.flowCode !== undefined ? String(req.body.flowCode || '').trim() : undefined;
    const description = String(req.body.description || '').trim();
    const dosageForm = String(req.body.dosageForm || '').trim();
    const versionTag = String(req.body.versionTag || 'v1.0').trim() || 'v1.0';
    const hasSelectedIds = Array.isArray(req.body.selectedRawMaterialIds);
    const rawSelectedIds = hasSelectedIds
      ? req.body.selectedRawMaterialIds.map((x) => String(x).trim()).filter(Boolean)
      : null;
    const hasStepsPayload = Array.isArray(req.body.steps);

    if (!flowName) {
      return res.status(400).json({ error: 'Process Flow Name is required.' });
    }
    if (hasSelectedIds && rawSelectedIds.length === 0) {
      return res.status(400).json({
        error: 'Select at least one raw material for this process flow combination.',
      });
    }

    const now = new Date().toISOString();

    try {
      const existingRes = await pool.query('SELECT * FROM medicine_process_flows WHERE id = $1', [id]);
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ error: 'Process flow not found.' });
      }
      const existing = mapPgFlow(existingRes.rows[0]);

      const rmRes = await pool.query('SELECT id FROM raw_materials WHERE medicine_pk = $1', [
        existing.medicinePk,
      ]);
      const allowedRmIds = new Set(rmRes.rows.map((r) => r.id));

      let validSelectedIds = existing.selectedRawMaterialIds;
      if (hasSelectedIds) {
        validSelectedIds = Array.from(new Set(rawSelectedIds.filter((x) => allowedRmIds.has(x))));
        if (validSelectedIds.length !== rawSelectedIds.length || validSelectedIds.length === 0) {
          return res.status(400).json({
            error: 'Selected raw materials must belong strictly to the chosen medicine.',
          });
        }
      }
      const flowRmSet = new Set(validSelectedIds);

      const flowCodeToSave = rawFlowCode !== undefined ? (rawFlowCode || existing.flowCode) : existing.flowCode;
      if (rawFlowCode) {
        const dupCode = await pool.query(
          'SELECT id FROM medicine_process_flows WHERE id <> $1 AND LOWER(flow_code) = LOWER($2)',
          [id, rawFlowCode]
        );
        if (dupCode.rows.length > 0) {
          return res.status(409).json({ error: `Process Flow Code "${rawFlowCode}" already exists.` });
        }
      }

      await pool.query(
        `UPDATE medicine_process_flows
         SET flow_name = $1, flow_code = $2, description = $3, dosage_form = $4, version_tag = $5, selected_raw_material_ids = $6, updated_at = $7
         WHERE id = $8`,
        [
          flowName,
          flowCodeToSave,
          description,
          dosageForm,
          versionTag,
          JSON.stringify(validSelectedIds),
          now,
          id,
        ]
      );

      if (hasStepsPayload) {
        for (let i = 0; i < req.body.steps.length; i++) {
          if (!String(req.body.steps[i].stepName || '').trim()) {
            return res.status(400).json({ error: `Step ${i + 1} must have a Step Name.` });
          }
        }
        await pool.query('DELETE FROM medicine_process_steps WHERE flow_id = $1', [id]);
        for (let i = 0; i < req.body.steps.length; i++) {
          const st = req.body.steps[i];
          const stepId = st.id && String(st.id).startsWith('mps-') ? String(st.id) : `mps-${generateId()}`;
          const stepName = String(st.stepName || '').trim();
          const stepDesc = String(st.description || '').trim();
          const qualityChecks = String(st.qualityChecks || '').trim();
          const qualityCheckedBy = String(st.qualityCheckedBy || '').trim();
          const qualityResult = String(st.qualityResult || 'Pending').trim() || 'Pending';
          const manualApproved = st.manualApproved === true;
          const approvedAt = manualApproved ? (st.approvedAt || now) : null;
          const manufacturingLine = String(st.manufacturingLine || '').trim();
          const stationLocation = String(st.stationLocation || '').trim();
          const integratedSensorIds = Array.isArray(st.integratedSensorIds)
            ? Array.from(new Set(st.integratedSensorIds.map((x) => String(x).trim()).filter(Boolean)))
            : [];
          const assignedIds = Array.isArray(st.assignedRawMaterialIds)
            ? Array.from(
                new Set(st.assignedRawMaterialIds.map((x) => String(x).trim()).filter((x) => flowRmSet.has(x)))
              )
            : [];
          await pool.query(
            `INSERT INTO medicine_process_steps
             (id, flow_id, step_order, step_name, description, quality_checks, quality_checked_by, quality_result, manual_approved, approved_at, manufacturing_line, station_location, integrated_sensor_ids, assigned_raw_material_ids, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15)`,
            [
              stepId,
              id,
              i + 1,
              stepName,
              stepDesc,
              qualityChecks,
              qualityCheckedBy,
              qualityResult,
              manualApproved,
              approvedAt,
              manufacturingLine,
              stationLocation,
              JSON.stringify(integratedSensorIds),
              JSON.stringify(assignedIds),
              now,
            ]
          );
          for (const sid of integratedSensorIds) {
            await pool
              .query(
                `INSERT INTO process_step_sensors (id, flow_id, step_id, sensor_id, assigned_at)
                 VALUES ($1, $2, $3, $4, $5) ON CONFLICT (step_id, sensor_id) DO NOTHING`,
                [`pss-${generateId()}`, id, stepId, sid, now]
              )
              .catch(() => {});
          }
        }
      } else if (hasSelectedIds) {
        // Prune removed raw material IDs from existing steps of this flow
        const curSteps = await pool.query('SELECT * FROM medicine_process_steps WHERE flow_id = $1', [
          id,
        ]);
        for (const row of curSteps.rows) {
          const filtered = parseJsonArray(row.assigned_raw_material_ids).filter((x) =>
            flowRmSet.has(x)
          );
          await pool.query(
            'UPDATE medicine_process_steps SET assigned_raw_material_ids = $1, updated_at = $2 WHERE id = $3',
            [JSON.stringify(filtered), now, row.id]
          );
        }
      }

      const [updatedFlowRes, updatedStepsRes] = await Promise.all([
        pool.query('SELECT * FROM medicine_process_flows WHERE id = $1', [id]),
        pool.query(
          'SELECT * FROM medicine_process_steps WHERE flow_id = $1 ORDER BY step_order ASC',
          [id]
        ),
      ]);
      invalidateStateCache();
      const updated = {
        ...mapPgFlow(updatedFlowRes.rows[0]),
        steps: updatedStepsRes.rows.map(mapPgStep),
      };
      emitUpdate('process_flow_updated', updated);
      return res.json(updated);
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.medicineProcessFlows.findIndex((f) => f.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Process flow not found.' });
        const existing = store.medicineProcessFlows[idx];

        const allowedRmIds = new Set(
          store.rawMaterials.filter((rm) => rm.medicinePk === existing.medicinePk).map((rm) => rm.id)
        );
        let validSelectedIds = existing.selectedRawMaterialIds || [];
        if (hasSelectedIds) {
          validSelectedIds = Array.from(new Set(rawSelectedIds.filter((x) => allowedRmIds.has(x))));
          if (validSelectedIds.length !== rawSelectedIds.length || validSelectedIds.length === 0) {
            return res.status(400).json({
              error: 'Selected raw materials must belong strictly to the chosen medicine.',
            });
          }
        }
        const flowRmSet = new Set(validSelectedIds);

        if (hasStepsPayload) {
          for (let i = 0; i < req.body.steps.length; i++) {
            if (!String(req.body.steps[i].stepName || '').trim()) {
              return res.status(400).json({ error: `Step ${i + 1} must have a Step Name.` });
            }
          }
          store.medicineProcessSteps = store.medicineProcessSteps.filter((s) => s.flowId !== id);
          store.processStepSensors = store.processStepSensors.filter((a) => a.flowId !== id);
          req.body.steps.forEach((st, i) => {
            const stepId =
              st.id && String(st.id).startsWith('mps-') ? String(st.id) : `mps-${generateId()}`;
            const integratedSensorIds = Array.isArray(st.integratedSensorIds)
              ? Array.from(new Set(st.integratedSensorIds.map((x) => String(x).trim()).filter(Boolean)))
              : [];
            const assignedIds = Array.isArray(st.assignedRawMaterialIds)
              ? Array.from(
                  new Set(
                    st.assignedRawMaterialIds.map((x) => String(x).trim()).filter((x) => flowRmSet.has(x))
                  )
                )
              : [];
            store.medicineProcessSteps.push({
              id: stepId,
              flowId: id,
              stepOrder: i + 1,
              stepName: String(st.stepName || '').trim(),
              description: String(st.description || '').trim(),
              qualityChecks: String(st.qualityChecks || '').trim(),
              qualityCheckedBy: String(st.qualityCheckedBy || '').trim(),
              qualityResult: String(st.qualityResult || 'Pending').trim() || 'Pending',
              manualApproved: st.manualApproved === true,
              approvedAt: st.manualApproved === true ? (st.approvedAt || now) : '',
              manufacturingLine: String(st.manufacturingLine || '').trim(),
              stationLocation: String(st.stationLocation || '').trim(),
              integratedSensorIds,
              assignedRawMaterialIds: assignedIds,
              createdAt: st.createdAt || now,
              updatedAt: now,
            });
            integratedSensorIds.forEach((sid) => {
              store.processStepSensors.push({
                id: `pss-${generateId()}`,
                flowId: id,
                stepId,
                sensorId: sid,
                assignedAt: now,
              });
            });
          });
        } else if (hasSelectedIds) {
          store.medicineProcessSteps = store.medicineProcessSteps.map((s) =>
            s.flowId === id
              ? {
                  ...s,
                  assignedRawMaterialIds: (s.assignedRawMaterialIds || []).filter((x) =>
                    flowRmSet.has(x)
                  ),
                  updatedAt: now,
                }
              : s
          );
        }

        const flowCodeToSave = rawFlowCode !== undefined ? (rawFlowCode || existing.flowCode) : existing.flowCode;
        if (
          rawFlowCode &&
          store.medicineProcessFlows.some(
            (f) => f.id !== id && (f.flowCode || '').toLowerCase() === rawFlowCode.toLowerCase()
          )
        ) {
          return res.status(409).json({ error: `Process Flow Code "${rawFlowCode}" already exists.` });
        }

        store.medicineProcessFlows[idx] = {
          ...existing,
          flowName,
          flowCode: flowCodeToSave,
          description,
          dosageForm,
          versionTag,
          selectedRawMaterialIds: validSelectedIds,
          updatedAt: now,
        };
        writeLocalStore(store);
        const updatedSteps = store.medicineProcessSteps
          .filter((s) => s.flowId === id)
          .sort((a, b) => a.stepOrder - b.stepOrder);
        const updated = { ...store.medicineProcessFlows[idx], steps: updatedSteps };
        emitUpdate('process_flow_updated', updated);
        return res.json(updated);
      }
      console.error('Failed to update process flow:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- DELETE /api/process-flows/:id ---
  router.delete('/process-flows/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query(
        'DELETE FROM medicine_process_flows WHERE id = $1 RETURNING id',
        [id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Process flow not found.' });
      invalidateStateCache();
      emitUpdate('process_flow_deleted', { id });
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.medicineProcessFlows.some((f) => f.id === id)) {
          return res.status(404).json({ error: 'Process flow not found.' });
        }
        store.medicineProcessFlows = store.medicineProcessFlows.filter((f) => f.id !== id);
        store.medicineProcessSteps = store.medicineProcessSteps.filter((s) => s.flowId !== id);
        writeLocalStore(store);
        emitUpdate('process_flow_deleted', { id });
        return res.json({ success: true });
      }
      console.error('Failed to delete process flow:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- POST /api/process-flows/:flowId/steps (Add a single step to a flow) ---
  router.post('/process-flows/:flowId/steps', async (req, res) => {
    const { flowId } = req.params;
    const stepName = String(req.body.stepName || '').trim();
    const description = String(req.body.description || '').trim();
    const rawAssigned = Array.isArray(req.body.assignedRawMaterialIds)
      ? req.body.assignedRawMaterialIds.map((x) => String(x).trim()).filter(Boolean)
      : [];

    if (!stepName) {
      return res.status(400).json({ error: 'Step Name is required.' });
    }

    const id = `mps-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const flowRes = await pool.query('SELECT * FROM medicine_process_flows WHERE id = $1', [
        flowId,
      ]);
      if (flowRes.rows.length === 0) return res.status(404).json({ error: 'Process flow not found.' });
      const flow = mapPgFlow(flowRes.rows[0]);
      const allowedSet = new Set(flow.selectedRawMaterialIds);
      const assignedIds = Array.from(new Set(rawAssigned.filter((x) => allowedSet.has(x))));

      const countRes = await pool.query(
        'SELECT COALESCE(MAX(step_order), 0) AS max_order FROM medicine_process_steps WHERE flow_id = $1',
        [flowId]
      );
      const nextOrder = Number(countRes.rows[0].max_order || 0) + 1;

      const result = await pool.query(
        `INSERT INTO medicine_process_steps
         (id, flow_id, step_order, step_name, description, assigned_raw_material_ids, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING *`,
        [id, flowId, nextOrder, stepName, description, JSON.stringify(assignedIds), now]
      );
      invalidateStateCache();
      return res.status(201).json(mapPgStep(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const flow = store.medicineProcessFlows.find((f) => f.id === flowId);
        if (!flow) return res.status(404).json({ error: 'Process flow not found.' });
        const allowedSet = new Set(flow.selectedRawMaterialIds || []);
        const assignedIds = Array.from(new Set(rawAssigned.filter((x) => allowedSet.has(x))));
        const existingSteps = store.medicineProcessSteps.filter((s) => s.flowId === flowId);
        const nextOrder =
          existingSteps.reduce((max, s) => Math.max(max, Number(s.stepOrder) || 0), 0) + 1;

        const record = {
          id,
          flowId,
          stepOrder: nextOrder,
          stepName,
          description,
          assignedRawMaterialIds: assignedIds,
          createdAt: now,
          updatedAt: now,
        };
        store.medicineProcessSteps.push(record);
        writeLocalStore(store);
        return res.status(201).json(record);
      }
      console.error('Failed to add process step:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- DELETE /api/process-steps/:stepId ---
  router.delete('/process-steps/:stepId', async (req, res) => {
    const { stepId } = req.params;
    try {
      const delRes = await pool.query(
        'DELETE FROM medicine_process_steps WHERE id = $1 RETURNING flow_id',
        [stepId]
      );
      if (delRes.rows.length === 0) return res.status(404).json({ error: 'Process step not found.' });
      const flowId = delRes.rows[0].flow_id;
      const remRes = await pool.query(
        'SELECT id FROM medicine_process_steps WHERE flow_id = $1 ORDER BY step_order ASC',
        [flowId]
      );
      for (let i = 0; i < remRes.rows.length; i++) {
        await pool.query('UPDATE medicine_process_steps SET step_order = $1 WHERE id = $2', [
          i + 1,
          remRes.rows[i].id,
        ]);
      }
      invalidateStateCache();
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const target = store.medicineProcessSteps.find((s) => s.id === stepId);
        if (!target) return res.status(404).json({ error: 'Process step not found.' });
        store.medicineProcessSteps = store.medicineProcessSteps.filter((s) => s.id !== stepId);
        let order = 1;
        store.medicineProcessSteps
          .filter((s) => s.flowId === target.flowId)
          .sort((a, b) => a.stepOrder - b.stepOrder)
          .forEach((s) => {
            s.stepOrder = order++;
          });
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete process step:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  return router;
};
