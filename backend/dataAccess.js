/**
 * dataAccess.js
 *
 * Replaces the old file-based readData()/writeData() pattern with real
 * database queries. getFullState() reproduces the same shape as the old
 * /api/state endpoint, so the frontend doesn't need to change at all.
 */

const fs = require('fs');
const path = require('path');
const pool = require('./db');

let cachedState = null;
let lastCacheTime = 0;
let isDbOffline = false;
let lastDbFailTime = 0;
const CACHE_TTL_MS = 15000; // 15-second TTL prevents repeated burst queries
const DB_RETRY_INTERVAL_MS = 60000; // 60s circuit breaker when Supabase is unreachable

function invalidateStateCache() {
  cachedState = null;
  lastCacheTime = 0;
}

async function getFullState(forceRefresh = false) {
  if (!forceRefresh && cachedState && (Date.now() - lastCacheTime < CACHE_TTL_MS)) {
    return cachedState;
  }

  // Fast offline bypass if database is known to be unreachable
  if (!forceRefresh && isDbOffline && (Date.now() - lastDbFailTime < DB_RETRY_INTERVAL_MS) && cachedState) {
    return cachedState;
  }

  try {
    const [
      users,
      projects,
      devices,
      monitoringPoints,
      parameters,
      checkoutConditions,
      regulatoryRules,
      analyticalData,
      complianceResults,
      auditTrail,
      reports,
      dispensingLogs,
      workflows,
      maintenanceEquipment,
      maintenanceSchedules,
      maintenanceHistory
    ] = await Promise.all([
      pool.query('SELECT id, username, role FROM users'),
      pool.query('SELECT * FROM projects ORDER BY created_at DESC'),
      pool.query('SELECT * FROM devices'),
      pool.query('SELECT * FROM monitoring_points ORDER BY created_at'),
      pool.query('SELECT * FROM parameters ORDER BY created_at'),
      pool.query('SELECT * FROM checkout_conditions ORDER BY created_at'),
      pool.query('SELECT * FROM regulatory_rules ORDER BY created_at'),
      pool.query(`
        (SELECT * FROM analytical_data WHERE data_type = 'image' OR image_path IS NOT NULL ORDER BY received_at DESC)
        UNION ALL
        (SELECT * FROM analytical_data WHERE (data_type IS NULL OR data_type != 'image') AND image_path IS NULL ORDER BY received_at DESC LIMIT 250)
        ORDER BY received_at DESC
      `),
      pool.query('SELECT * FROM compliance_results ORDER BY evaluated_at DESC LIMIT 200'),
      pool.query('SELECT * FROM audit_trail ORDER BY created_at DESC LIMIT 200'),
      pool.query('SELECT * FROM reports ORDER BY created_at DESC LIMIT 10'),
      pool.query('SELECT * FROM dispensing_logs ORDER BY timestamp DESC LIMIT 100').catch(() => ({ rows: [] })),
      pool.query('SELECT * FROM process_workflows ORDER BY created_at ASC').catch(() => ({ rows: [] })),
      pool.query('SELECT * FROM maintenance_equipment ORDER BY equipment_tag ASC').catch(() => ({ rows: [] })),
      pool.query('SELECT * FROM maintenance_schedules ORDER BY next_due_date ASC').catch(() => ({ rows: [] })),
      pool.query('SELECT * FROM maintenance_history ORDER BY completed_at DESC LIMIT 50').catch(() => ({ rows: [] }))
    ]);

  const mappedBatches = projects.rows.map((p) => ({
    id: p.id,
    name: p.name,
    product: p.product,
    batchNumber: p.batch_number,
    department: p.department,
    line: p.line,
    status: p.status,
    materialId: p.material_id || '',
    materialName: p.material_name || '',
    supplier: p.supplier || '',
    targetQuantity: p.target_quantity !== null ? parseFloat(p.target_quantity) : null,
    actualQuantity: p.actual_quantity !== null ? parseFloat(p.actual_quantity) : null,
    weightDeviation: p.weight_deviation !== null ? parseFloat(p.weight_deviation) : null,
    currentStage: p.current_stage || 'Raw Material Receipt',
    qcStatus: p.qc_status || 'In Progress',
    notes: p.notes || '',
    workflowId: p.workflow_id || 'wf-tablet-8step',
    customStages: typeof p.custom_stages === 'string' ? JSON.parse(p.custom_stages) : (p.custom_stages || null),
    createdAt: p.created_at,
  }));

  const state = {
    users: users.rows,
    projects: mappedBatches,
    batches: mappedBatches, // backward-compatible alias
    devices: devices.rows.map((d) => ({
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
    })),
    monitoringPoints: monitoringPoints.rows.map((m) => ({
      id: m.id, name: m.name, location: m.location, frequency: m.frequency,
      description: m.description, status: m.status, projectId: m.project_id,
    })),
    parameters: parameters.rows.map((p) => ({
      id: p.id, name: p.name, monitoringPointId: p.monitoring_point_id,
      instrument: p.instrument, unit: p.unit, frequency: p.frequency, description: p.description,
    })),
    checkoutConditions: checkoutConditions.rows.map((c) => ({
      id: c.id, parameter: c.parameter, monitoringPointId: c.monitoring_point_id,
      acceptance: c.acceptance, warning: c.warning, critical: c.critical, action: c.action,
      regulatoryRuleId: c.regulatory_rule_id,
      applicableLocations: c.applicable_locations || '',
      medicinePk: c.medicine_pk || '',
      flowId: c.flow_id || '',
      stepId: c.step_id || '',
      minLimit: c.min_limit !== null && c.min_limit !== undefined ? Number(c.min_limit) : null,
      maxLimit: c.max_limit !== null && c.max_limit !== undefined ? Number(c.max_limit) : null,
    })),
    regulatoryRules: regulatoryRules.rows.map((r) => ({
      id: r.id, name: r.name, description: r.description, status: r.status,
      protocolCode: r.protocol_code || '',
      applicableLocations: r.applicable_locations || '',
      medicinePk: r.medicine_pk || '',
      flowId: r.flow_id || '',
      stepId: r.step_id || '',
      severity: r.severity || 'Major',
    })),
    analyticalData: analyticalData.rows.map((a) => ({
      id: a.id,
      deviceId: a.device_id,
      monitoringPointId: a.monitoring_point_id,
      projectId: a.project_id,
      batchId: a.project_id,
      processStage: a.process_stage,
      stageStep: a.stage_step,
      defectTags: a.defect_tags,
      sampleMetadata: a.sample_metadata,
      readingType: a.reading_type,
      parameter: a.parameter,
      value: a.value,
      unit: a.unit,
      parameters: a.parameters,
      values: a.values_data,
      receivedAt: a.received_at,
      deviceTimestamp: a.device_timestamp,
      dataType: a.data_type,
      stringValue: a.string_value,
      imagePath: a.image_path,
      imageAnalysis: typeof a.image_analysis === 'string' ? (() => { try { return JSON.parse(a.image_analysis); } catch (e) { return null; } })() : a.image_analysis,
    })),
    complianceResults: complianceResults.rows.map((r) => ({
      id: r.id, analyticalDataId: r.analytical_data_id, deviceId: r.device_id,
      monitoringPointId: r.monitoring_point_id, result: r.result, matchedBand: r.matched_band,
      parameter: r.parameter, measuredValue: r.measured_value,
      acceptanceCriteria: r.acceptance_criteria, warningCriteria: r.warning_criteria,
      criticalCriteria: r.critical_criteria, deviation: r.deviation,
      recommendedAction: r.recommended_action, reason: r.reason, evaluatedAt: r.evaluated_at,
    })),
    auditTrail: auditTrail.rows.map((a) => ({
      id: a.id, activity: a.activity, module: a.module, user: a.user_name,
      timestamp: a.created_at,
    })),
    reports: reports.rows.map((r) => {
      let content = typeof r.content === 'string' ? (() => { try { return JSON.parse(r.content); } catch (e) { return {}; } })() : (r.content || {});
      // Lighten heavy arrays inside reports if present
      if (content && content.results && content.results.length > 20) {
        content = {
          ...content,
          results: content.results.slice(0, 20),
          byMonitoringPoint: Array.isArray(content.byMonitoringPoint) ? content.byMonitoringPoint.slice(0, 5) : content.byMonitoringPoint
        };
      }
      return {
        id: r.id,
        content,
        integrity: typeof r.integrity === 'string' ? (() => { try { return JSON.parse(r.integrity); } catch (e) { return {}; } })() : (r.integrity || {}),
      };
    }),
    dispensingLogs: (dispensingLogs.rows || []).map((d) => ({
      id: d.id,
      batchId: d.batch_id,
      materialId: d.material_id,
      materialName: d.material_name,
      lotNumber: d.lot_number,
      targetQuantity: parseFloat(d.target_quantity),
      actualQuantity: parseFloat(d.actual_quantity),
      deviationPercent: parseFloat(d.deviation_percent),
      operatorName: d.operator_name,
      status: d.status,
      timestamp: d.timestamp,
    })),
    workflows: (workflows.rows || []).map((w) => ({
      id: w.id,
      name: w.name,
      category: w.category,
      description: w.description,
      isDefault: w.is_default,
      stages: typeof w.stages === 'string' ? JSON.parse(w.stages) : (w.stages || []),
      createdAt: w.created_at,
    })),
    maintenanceEquipment: (maintenanceEquipment.rows || []).map(e => ({
      id: e.id,
      equipmentTag: e.equipment_tag,
      equipmentName: e.equipment_name,
      category: e.category,
      model: e.model,
      serialNumber: e.serial_number,
      manufacturer: e.manufacturer,
      stageAssigned: e.stage_assigned,
      location: e.location,
      criticality: e.criticality,
      operationalStatus: e.operational_status,
      installationDate: e.installation_date,
      runtimeHours: parseFloat(e.runtime_hours || 0),
      lastMaintenanceDate: e.last_maintenance_date,
      nextMaintenanceDue: e.next_maintenance_due,
      maintenanceIntervalDays: e.maintenance_interval_days,
      responsibleEngineer: e.responsible_engineer,
      notes: e.notes
    })),
    maintenanceSchedules: (maintenanceSchedules.rows || []).map(s => ({
      id: s.id,
      equipmentId: s.equipment_id,
      equipmentTag: s.equipment_tag,
      equipmentName: s.equipment_name,
      title: s.title,
      taskType: s.task_type,
      frequencyType: s.frequency_type,
      intervalDays: s.interval_days,
      sopReference: s.sop_reference,
      checklistItems: typeof s.checklist_items === 'string' ? JSON.parse(s.checklist_items) : (s.checklist_items || []),
      priority: s.priority,
      estimatedDurationMin: s.estimated_duration_min,
      assignedRole: s.assigned_role,
      assignedPerson: s.assigned_person,
      lastCompletedDate: s.last_completed_date,
      nextDueDate: s.next_due_date,
      status: s.status
    })),
    maintenanceHistory: (maintenanceHistory.rows || []).map(h => ({
      id: h.id,
      workOrderNumber: h.work_order_number,
      scheduleId: h.schedule_id,
      equipmentId: h.equipment_id,
      equipmentTag: h.equipment_tag,
      equipmentName: h.equipment_name,
      taskTitle: h.task_title,
      maintenanceType: h.maintenance_type,
      performedBy: h.performed_by,
      technicianId: h.technician_id,
      qaWitness: h.qa_witness,
      completedAt: h.completed_at,
      downtimeMinutes: h.downtime_minutes,
      findings: h.findings,
      actionTaken: h.action_taken,
      partsReplaced: typeof h.parts_replaced === 'string' ? JSON.parse(h.parts_replaced) : (h.parts_replaced || []),
      resultStatus: h.result_status,
      recalibrationStandard: h.recalibration_standard,
      digitalSignatureHash: h.digital_signature_hash,
      signerIdentity: h.signer_identity
    }))
  };

  cachedState = state;
  lastCacheTime = Date.now();
  isDbOffline = false;
  return state;
  } catch (err) {
    isDbOffline = true;
    lastDbFailTime = Date.now();
    if (cachedState) {
      return cachedState;
    }
    console.warn('Database query failed in getFullState, loading local fallback:', err.message);
    try {
      const backupPath = path.join(__dirname, 'local_state_backup.json');
      const dataPath = path.join(__dirname, 'data.json');
      let fallbackData = null;
      if (fs.existsSync(backupPath)) {
        fallbackData = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
      } else if (fs.existsSync(dataPath)) {
        fallbackData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
      }
      if (fallbackData) {
        cachedState = fallbackData;
        lastCacheTime = Date.now();
        return fallbackData;
      }
    } catch (readErr) {
      console.error('Fallback read error:', readErr);
    }
    return { users: [], projects: [], batches: [], devices: [], monitoringPoints: [], parameters: [], checkoutConditions: [], regulatoryRules: [], analyticalData: [], complianceResults: [], auditTrail: [], reports: [], dispensingLogs: [] };
  }
}

module.exports = { pool, getFullState, invalidateStateCache };

