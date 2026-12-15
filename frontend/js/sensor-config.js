// ============================================================================
// Sensor & Data Configuration Controller
// Exact Sequence:
//   Medicine -> Raw Material Combination -> Process Flow -> Process Step
//   -> Sensor Configuration (Master + Step Assignment) & Manual Data Entry
// ============================================================================

(function () {
  let scMedicines = [];
  let scFlows = [];
  let scSensors = [];
  let scAssignments = [];
  let scManualParams = [];

  let selectedMedicinePk = '';
  let selectedComboKey = '';
  let selectedFlowId = '';
  let selectedStepId = '';

  const PROTOCOL_HINTS = {
    'HTTP REST': 'e.g. http://192.168.1.50:8080/reading',
    'SSE Stream': 'e.g. http://192.168.1.50:8080/stream',
    'Modbus TCP': 'e.g. 192.168.1.60:502',
    'MQTT': 'e.g. broker.local:1883',
    'OPC-UA': 'e.g. opc.tcp://192.168.1.70:4840',
    'RS-485': 'e.g. COM3 / 9600-8N1 / Addr 1',
    'Serial / USB': 'e.g. COM4 / /dev/ttyUSB0',
  };

  function getApiBase() {
    if (typeof window !== 'undefined' && window.BACKEND_URL) return window.BACKEND_URL;
    if (typeof window !== 'undefined' && window.location) {
      return `${window.location.protocol}//${window.location.hostname}:3001`;
    }
    return 'http://127.0.0.1:3001';
  }

  function esc(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showScNotice(message, isError = false) {
    const existing = document.getElementById('scStatusBanner');
    if (existing) existing.remove();
    const host = document.getElementById('sensorConfigPanel');
    if (!host) return;
    const banner = document.createElement('div');
    banner.id = 'scStatusBanner';
    banner.className = isError ? 'pf-banner pf-banner--error' : 'pf-banner pf-banner--success';
    banner.textContent = message;
    host.prepend(banner);
    setTimeout(() => {
      if (banner.parentNode) banner.remove();
    }, 4500);
  }

  window.switchSensorsPageMode = function switchSensorsPageMode(mode) {
    const configPanel = document.getElementById('sensorConfigPanel');
    const legacyPanel = document.getElementById('legacyDevicesPanel');
    const tabConfig = document.getElementById('tabSensorConfig');
    const tabLegacy = document.getElementById('tabLegacyDevices');
    if (!configPanel || !legacyPanel) return;

    if (mode === 'devices') {
      configPanel.classList.add('hidden');
      legacyPanel.classList.remove('hidden');
      tabConfig?.classList.remove('active');
      tabLegacy?.classList.add('active');
    } else {
      legacyPanel.classList.add('hidden');
      configPanel.classList.remove('hidden');
      tabLegacy?.classList.remove('active');
      tabConfig?.classList.add('active');
    }
  };

  function getSelectedMedicine() {
    return scMedicines.find((m) => m.id === selectedMedicinePk) || null;
  }

  function getComboKeyForFlow(flow) {
    return (flow.selectedRawMaterialIds || []).slice().sort().join('|');
  }

  function getComboLabelForFlow(flow, med) {
    const rmMap = new Map();
    ((med && med.rawMaterials) || []).forEach((rm) => rmMap.set(rm.id, rm.materialName));
    const names = (flow.selectedRawMaterialIds || []).map((id) => rmMap.get(id)).filter(Boolean);
    return names.length > 0 ? names.join(' + ') : 'No Raw Materials';
  }

  function getSelectedFlow() {
    return scFlows.find((f) => f.id === selectedFlowId) || null;
  }

  function getSelectedStep() {
    const flow = getSelectedFlow();
    if (!flow || !Array.isArray(flow.steps)) return null;
    return flow.steps.find((s) => s.id === selectedStepId) || null;
  }

  function statusBadgeHtml(status) {
    const map = {
      Connected: 'sc-status--connected',
      Disconnected: 'sc-status--disconnected',
      Error: 'sc-status--error',
      'Not Tested': 'sc-status--untested',
      Configured: 'sc-status--connected',
      'Not Configured': 'sc-status--untested',
    };
    const cls = map[status] || 'sc-status--untested';
    return `<span class="sc-status-badge ${cls}">${esc(status || 'Not Tested')}</span>`;
  }

  async function loadAllData() {
    const base = getApiBase();
    try {
      const [medRes, flowRes, sensRes] = await Promise.all([
        fetch(`${base}/api/medicines`),
        fetch(`${base}/api/process-flows`),
        fetch(`${base}/api/sensor-master`),
      ]);
      scMedicines = medRes.ok ? await medRes.json() : [];
      scFlows = flowRes.ok ? await flowRes.json() : [];
      scSensors = sensRes.ok ? await sensRes.json() : [];
      if (!Array.isArray(scMedicines)) scMedicines = [];
      if (!Array.isArray(scFlows)) scFlows = [];
      if (!Array.isArray(scSensors)) scSensors = [];
    } catch (err) {
      console.error('Failed loading sensor configuration data:', err);
    }

    if (scMedicines.length > 0 && !scMedicines.some((m) => m.id === selectedMedicinePk)) {
      selectedMedicinePk = scMedicines[0].id;
    } else if (scMedicines.length === 0) {
      selectedMedicinePk = '';
    }

    syncSelectionsFromMedicine();
    await loadFlowSensorConfig();
    renderAll();
  }

  function syncSelectionsFromMedicine() {
    const medFlows = scFlows.filter((f) => f.medicinePk === selectedMedicinePk);
    const combos = Array.from(new Set(medFlows.map(getComboKeyForFlow)));

    if (combos.length > 0 && !combos.includes(selectedComboKey)) {
      selectedComboKey = combos[0];
    } else if (combos.length === 0) {
      selectedComboKey = '';
    }

    const comboFlows = medFlows.filter((f) => getComboKeyForFlow(f) === selectedComboKey);
    if (comboFlows.length > 0 && !comboFlows.some((f) => f.id === selectedFlowId)) {
      selectedFlowId = comboFlows[0].id;
    } else if (comboFlows.length === 0) {
      selectedFlowId = '';
    }

    // Preserve selectedStepId only if it still exists in the active flow; otherwise require user to click a step
    const flow = getSelectedFlow();
    const steps = (flow && flow.steps) || [];
    if (!steps.some((s) => s.id === selectedStepId)) {
      selectedStepId = '';
    }
  }

  async function loadFlowSensorConfig() {
    if (!selectedFlowId) {
      scAssignments = [];
      scManualParams = [];
      return;
    }
    const base = getApiBase();
    try {
      const res = await fetch(`${base}/api/process-flows/${encodeURIComponent(selectedFlowId)}/sensor-config`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      scAssignments = Array.isArray(data.assignments) ? data.assignments : [];
      scManualParams = Array.isArray(data.manualParameters) ? data.manualParameters : [];
    } catch (err) {
      console.error('Failed loading flow sensor config:', err);
      scAssignments = [];
      scManualParams = [];
    }
  }

  function renderAll() {
    const masterCountEl = document.getElementById('scMasterBtnCount');
    if (masterCountEl) masterCountEl.textContent = String(scSensors.length);

    renderSelectionDropdowns();
    renderStepsSequence();
    renderStepWorkspace();
    renderSummary();
    renderSensorMasterTable();
  }

  // =========================================================================
  // SECTION 1: Process Selection
  // =========================================================================

  function renderSelectionDropdowns() {
    const medSel = document.getElementById('scMedicineSelect');
    const comboSel = document.getElementById('scComboSelect');
    const flowSel = document.getElementById('scFlowSelect');
    if (!medSel || !comboSel || !flowSel) return;

    if (scMedicines.length === 0) {
      medSel.innerHTML = '<option value="">No medicines registered</option>';
      comboSel.innerHTML = '<option value="">-</option>';
      flowSel.innerHTML = '<option value="">-</option>';
      return;
    }

    medSel.innerHTML = scMedicines
      .map(
        (m) =>
          `<option value="${esc(m.id)}" ${m.id === selectedMedicinePk ? 'selected' : ''}>${esc(m.medicineName)} (${esc(m.medicineId)})${m.strength ? ` - ${esc(m.strength)}` : ''}</option>`
      )
      .join('');

    const med = getSelectedMedicine();
    const medFlows = scFlows.filter((f) => f.medicinePk === selectedMedicinePk);
    const comboMap = new Map();
    medFlows.forEach((f) => {
      const k = getComboKeyForFlow(f);
      if (!comboMap.has(k)) comboMap.set(k, getComboLabelForFlow(f, med));
    });

    if (comboMap.size === 0) {
      comboSel.innerHTML = '<option value="">No combinations (create a Process Flow first)</option>';
      flowSel.innerHTML = '<option value="">No process flows</option>';
      return;
    }

    comboSel.innerHTML = Array.from(comboMap.entries())
      .map(
        ([k, label]) =>
          `<option value="${esc(k)}" ${k === selectedComboKey ? 'selected' : ''}>${esc(label)}</option>`
      )
      .join('');

    const comboFlows = medFlows.filter((f) => getComboKeyForFlow(f) === selectedComboKey);
    flowSel.innerHTML = comboFlows
      .map(
        (f) =>
          `<option value="${esc(f.id)}" ${f.id === selectedFlowId ? 'selected' : ''}>${esc(f.flowName)} (${esc(f.versionTag || 'v1.0')})</option>`
      )
      .join('');
  }

  window.onScMedicineChange = async function onScMedicineChange(medicinePk) {
    selectedMedicinePk = medicinePk;
    selectedComboKey = '';
    selectedFlowId = '';
    selectedStepId = '';
    syncSelectionsFromMedicine();
    await loadFlowSensorConfig();
    renderAll();
  };

  window.onScComboChange = async function onScComboChange(comboKey) {
    selectedComboKey = comboKey;
    selectedFlowId = '';
    selectedStepId = '';
    syncSelectionsFromMedicine();
    await loadFlowSensorConfig();
    renderAll();
  };

  window.onScFlowChange = async function onScFlowChange(flowId) {
    selectedFlowId = flowId;
    selectedStepId = '';
    syncSelectionsFromMedicine();
    await loadFlowSensorConfig();
    renderAll();
  };

  // =========================================================================
  // SECTION 2: Process Flow Visualization
  // =========================================================================

  function renderStepsSequence() {
    const container = document.getElementById('scStepsContainer');
    const badge = document.getElementById('scStepCountBadge');
    if (!container) return;

    const flow = getSelectedFlow();
    const steps = (flow && flow.steps) || [];
    if (badge) badge.textContent = String(steps.length);

    if (!flow) {
      container.innerHTML = `<div class="pf-empty-card" style="width:100%;">Select a Medicine, Raw Material Combination, and Process Flow above (or create one on <a href="manufacturing-process.html">Process Workflow</a>).</div>`;
      return;
    }
    if (steps.length === 0) {
      container.innerHTML = `<div class="pf-empty-card" style="width:100%;">No process steps configured for <strong>${esc(flow.flowName)}</strong>. Add steps on <a href="manufacturing-process.html">Process Workflow</a>.</div>`;
      return;
    }

    container.innerHTML = steps
      .map((st, idx) => {
        const stepAssigns = scAssignments.filter((a) => a.stepId === st.id);
        const stepManuals = scManualParams.filter((m) => m.stepId === st.id);
        const isConfigured = stepAssigns.length > 0 || stepManuals.length > 0;
        const isActive = st.id === selectedStepId;

        return `
          <div class="sc-flow-node-wrap">
            <div class="sc-step-card ${isActive ? 'sc-step-card--active' : ''}" onclick="selectScStep('${esc(st.id)}')">
              <div class="sc-step-card-top">
                <span class="pf-step-num">Step ${idx + 1}</span>
                ${statusBadgeHtml(isConfigured ? 'Configured' : 'Not Configured')}
              </div>
              <div class="sc-step-card-name">${esc(st.stepName)}</div>
              <div class="sc-step-card-meta">
                <span><strong>${stepAssigns.length}</strong> Sensor${stepAssigns.length !== 1 ? 's' : ''}</span>
                <span><strong>${stepManuals.length}</strong> Manual Param${stepManuals.length !== 1 ? 's' : ''}</span>
              </div>
            </div>
            ${idx < steps.length - 1 ? '<span class="sc-flow-arrow">&#8594;</span>' : ''}
          </div>
        `;
      })
      .join('');
  }

  window.selectScStep = function selectScStep(stepId) {
    selectedStepId = stepId;
    renderStepsSequence();
    renderStepWorkspace();
  };

  // =========================================================================
  // SECTIONS 3, 4, 5: Selected Process Step -> Sensor Config -> Manual Entry
  // =========================================================================

  function renderStepWorkspace() {
    const ws = document.getElementById('scStepWorkspace');
    if (!ws) return;
    const med = getSelectedMedicine();
    const flow = getSelectedFlow();
    const step = getSelectedStep();

    if (!flow || !step) {
      ws.classList.add('hidden');
      ws.innerHTML = '';
      return;
    }
    ws.classList.remove('hidden');

    const rmMap = new Map();
    ((med && med.rawMaterials) || []).forEach((rm) => rmMap.set(rm.id, rm.materialName));
    const stepRmNames = (step.assignedRawMaterialIds || [])
      .map((id) => rmMap.get(id))
      .filter(Boolean)
      .map((name) => `<span class="pf-rm-chip pf-rm-chip--small">${esc(name)}</span>`)
      .join('');

    const stepAssigns = scAssignments.filter((a) => a.stepId === step.id);
    const stepManuals = scManualParams.filter((m) => m.stepId === step.id);

    const assignedRows =
      stepAssigns.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:18px;">No sensors assigned to this step yet. Click <strong>+ Assign Existing Sensor</strong> or <strong>+ Add Sensor to Master</strong>.</td></tr>`
        : stepAssigns
            .map((a) => {
              const s = a.sensor || {};
              const paramsList =
                (s.parameters || [])
                  .map((p) => `${p.parameterName}${p.unit ? ` (${p.unit})` : ''}`)
                  .join(', ') || s.measurementParameter;
              const readingText =
                s.lastReadingValue !== null && s.lastReadingValue !== undefined && s.lastReadingValue !== ''
                  ? `${esc(s.lastReadingValue)} ${esc(s.lastReadingUnit || s.measurementUnit || '')}<div style="font-size:0.75rem;color:#64748b;">${s.lastReadingAt ? new Date(s.lastReadingAt).toLocaleString() : ''}</div>`
                  : `<span style="color:#94a3b8;">Not available</span>`;

              return `
                <tr>
                  <td><strong>${esc(s.sensorName)}</strong><div style="font-size:0.78rem;color:#64748b;">${esc(s.sensorCode)} • ${esc(s.sensorType)}</div></td>
                  <td>${esc(s.protocol)}<div style="font-size:0.78rem;color:#64748b;">${esc(s.addressPort || '-')}</div></td>
                  <td>${esc(paramsList)}</td>
                  <td>${statusBadgeHtml(s.connectionStatus)}${s.lastError ? `<div style="font-size:0.74rem;color:#b91c1c;margin-top:2px;">${esc(s.lastError)}</div>` : ''}</td>
                  <td>${readingText}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="button button--secondary btn-xs" onclick="testSensorConnection('${esc(s.id)}')">Test Connection</button>
                    <button type="button" class="button button--secondary btn-xs" onclick="openSensorParametersModal('${esc(s.id)}')">Params</button>
                    <button type="button" class="table-action-button" title="Edit Assignment" onclick="openEditAssignmentModal('${esc(a.id)}')">&#9998;</button>
                    <button type="button" class="table-action-button danger" title="Remove Assignment" onclick="removeStepSensorAssignment('${esc(a.id)}')">&#128465;</button>
                  </td>
                </tr>
              `;
            })
            .join('');

    const manualRows =
      stepManuals.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:18px;">No manual parameters configured for this step yet. Click <strong>+ Add Parameter</strong>.</td></tr>`
        : stepManuals
            .map(
              (m) => `
                <tr>
                  <td><strong>${esc(m.parameterName)}</strong>${m.description ? `<div style="font-size:0.78rem;color:#64748b;">${esc(m.description)}</div>` : ''}</td>
                  <td>${esc(m.unit || '-')}</td>
                  <td>${esc(m.inputType)}</td>
                  <td>${esc(m.entryFrequency)}</td>
                  <td>${m.isRequired ? 'Required' : 'Optional'}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="table-action-button" title="Edit Parameter" onclick="openManualParamModal('${esc(m.id)}')">&#9998;</button>
                    <button type="button" class="table-action-button danger" title="Remove Parameter" onclick="deleteManualParam('${esc(m.id)}')">&#128465;</button>
                  </td>
                </tr>
              `
            )
            .join('');

    ws.innerHTML = `
      <!-- SECTION 3: Selected Process Step -->
      <div class="pf-workspace-header">
        <div>
          <div class="sc-section-label" style="margin-bottom:4px;">Section 3 • Selected Process Step</div>
          <h4 style="margin:0 0 4px;font-size:1.1rem;color:#0f172a;">Step ${esc(step.stepOrder)}: ${esc(step.stepName)}</h4>
          ${step.description ? `<p style="margin:0 0 6px;font-size:0.86rem;color:#64748b;">${esc(step.description)}</p>` : ''}
          ${stepRmNames ? `<div class="pf-flow-rm-row" style="margin-top:4px;"><span class="pf-rm-row-label">Step Raw Materials:</span><div class="pf-rm-chips">${stepRmNames}</div></div>` : ''}
        </div>
      </div>

      <!-- SECTION 4: Sensor Configuration -->
      <div class="sc-subsection">
        <div class="pf-block-header">
          <h4>Section 4 • Sensor Configuration (${stepAssigns.length})</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="button button--secondary btn-xs" onclick="openSensorMasterModal()">+ Add Sensor to Master</button>
            <button type="button" class="button button--primary btn-xs" onclick="openAssignSensorModal()">+ Assign Existing Sensor</button>
          </div>
        </div>
        <div class="data-table-wrapper">
          <table class="data-table" style="font-size:0.86rem;">
            <thead>
              <tr>
                <th>Sensor</th>
                <th>Protocol &amp; Address</th>
                <th>Parameters</th>
                <th>Connection Status</th>
                <th>Latest Reading</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>${assignedRows}</tbody>
          </table>
        </div>
      </div>

      <!-- SECTION 5: Manual Data Entry -->
      <div class="sc-subsection" style="margin-top:22px;padding-top:18px;border-top:1px solid #e2e8f0;">
        <div class="pf-block-header">
          <h4>Section 5 • Manual Data Entry (${stepManuals.length})</h4>
          <button type="button" class="button button--secondary btn-xs" onclick="openManualParamModal()">+ Add Parameter</button>
        </div>
        <div class="data-table-wrapper">
          <table class="data-table" style="font-size:0.86rem;">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Unit</th>
                <th>Input Type</th>
                <th>Frequency</th>
                <th>Requirement</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>${manualRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // SECTION 6: Configuration Summary
  // =========================================================================

  function renderSummary() {
    const grid = document.getElementById('scSummaryGrid');
    if (!grid) return;
    const flow = getSelectedFlow();
    const steps = (flow && flow.steps) || [];
    const assignedSensorIds = new Set(scAssignments.map((a) => a.sensorId));
    const connectedCount = Array.from(assignedSensorIds).filter((sid) => {
      const s = scSensors.find((x) => x.id === sid);
      return s && s.connectionStatus === 'Connected';
    }).length;
    const connStatusText =
      assignedSensorIds.size === 0 ? 'No Assigned Sensors' : `${connectedCount} / ${assignedSensorIds.size} Connected`;

    grid.innerHTML = `
      <div class="sc-summary-card"><div class="sc-summary-label">Process Steps</div><div class="sc-summary-val">${steps.length}</div></div>
      <div class="sc-summary-card"><div class="sc-summary-label">Registered Sensors</div><div class="sc-summary-val">${scSensors.length}</div></div>
      <div class="sc-summary-card"><div class="sc-summary-label">Assigned Sensors</div><div class="sc-summary-val">${assignedSensorIds.size}</div></div>
      <div class="sc-summary-card"><div class="sc-summary-label">Connection Status</div><div class="sc-summary-val" style="font-size:1rem;padding-top:4px;">${esc(connStatusText)}</div></div>
      <div class="sc-summary-card"><div class="sc-summary-label">Manual Parameters</div><div class="sc-summary-val">${scManualParams.length}</div></div>
    `;
  }

  function renderSensorMasterTable() {
    const grid = document.getElementById('scSensorMasterGrid');
    const countEl = document.getElementById('scSensorMasterCount');
    if (!grid) return;
    if (countEl) countEl.textContent = String(scSensors.length);

    if (scSensors.length === 0) {
      grid.innerHTML = `<div class="hierarchy-empty-note" style="grid-column:1/-1;text-align:center;padding:24px;">No sensors registered yet. Click <strong>+ Add Sensor</strong> to register a sensor.</div>`;
      return;
    }

    grid.innerHTML = scSensors
      .map(
        (s) => `
          <div class="medicine-compact-box" onclick="openSensorDetailPopup('${esc(s.id)}')">
            <div>
              <div class="medicine-compact-name">${esc(s.sensorName)}</div>
              <div class="medicine-compact-sub">${esc(s.sensorCode)} • ${esc(s.measurementParameter)}${s.measurementUnit ? ` (${esc(s.measurementUnit)})` : ''}</div>
            </div>
            <div class="medicine-compact-counts">
              ${esc(s.protocol)}${s.processStage ? ` • ${esc(s.processStage)}` : ''}${s.manufacturingLine ? ` (${esc(s.manufacturingLine)})` : ''} • ${esc(s.connectionStatus || 'Not Tested')}
            </div>
          </div>
        `
      )
      .join('');
  }

  let activeSensorPopupId = null;

  window.openSensorDetailPopup = function openSensorDetailPopup(sensorId) {
    activeSensorPopupId = sensorId;
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const s = scSensors.find((x) => x.id === sensorId);
    if (!s) return;
    const paramsHtml = (s.parameters || [])
      .map((p) => `<li><strong>${esc(p.parameterName)}</strong>${p.unit ? ` (${esc(p.unit)})` : ''}${p.minLimit !== null || p.maxLimit !== null ? ` • Limits: ${p.minLimit ?? '-'} to ${p.maxLimit ?? '-'}` : ''}</li>`)
      .join('');
    const readingText =
      s.lastReadingValue !== null && s.lastReadingValue !== undefined && s.lastReadingValue !== ''
        ? `${esc(s.lastReadingValue)} ${esc(s.lastReadingUnit || s.measurementUnit || '')}`
        : 'Not available';

    openModal(
      esc(s.sensorName),
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:0.88rem;">
        <div><strong>Sensor ID:</strong> ${esc(s.sensorCode)}</div>
        <div><strong>Device ID:</strong> ${esc(s.deviceId)}</div>
        <div><strong>Type / Model:</strong> ${esc(s.sensorType)}</div>
        <div><strong>Manufacturer:</strong> ${esc(s.manufacturer || '-')}</div>
        <div><strong>Protocol:</strong> ${esc(s.protocol)}</div>
        <div><strong>Address / Port:</strong> ${esc(s.addressPort || '-')}</div>
        <div><strong>Process Stage:</strong> ${esc(s.processStage || '-')}</div>
        <div><strong>Manufacturing Line:</strong> ${esc(s.manufacturingLine || '-')}</div>
        <div><strong>Station / Location:</strong> ${esc(s.stationLocation || '-')}</div>
        <div><strong>Status:</strong> ${statusBadgeHtml(s.connectionStatus)}</div>
        <div><strong>Latest Reading:</strong> ${readingText}</div>
        ${s.lastError ? `<div style="grid-column:1/-1;color:#b91c1c;"><strong>Error:</strong> ${esc(s.lastError)}</div>` : ''}
        <div style="grid-column:1/-1;"><strong>Description:</strong> ${esc(s.description || '-')}</div>
        <div style="grid-column:1/-1;"><strong>Parameters:</strong><ul style="margin:6px 0 0 18px;">${paramsHtml}</ul></div>
      </div>
      <div class="form-actions" style="margin-top:16px;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="button button--secondary btn-xs" onclick="testSensorConnection('${esc(s.id)}')">Test Connection</button>
          <button type="button" class="button button--secondary btn-xs" onclick="openSensorParametersModal('${esc(s.id)}')">Params</button>
          <button type="button" class="button button--secondary btn-xs" onclick="openSensorMasterModal('${esc(s.id)}')">Edit</button>
          <button type="button" class="button button--secondary btn-xs" style="color:#b91c1c;" onclick="deleteSensorMaster('${esc(s.id)}')">Remove</button>
        </div>
        <button type="button" class="button button--secondary" onclick="closeModal()">Close</button>
      </div>`
    );
  };

  // =========================================================================
  // Modals: Sensor Master Directory, Add/Edit Sensor, Assign Sensor, Parameters
  // =========================================================================

  window.openSensorMasterDirectoryModal = function openSensorMasterDirectoryModal() {
    const panel = document.getElementById('modalPanel');
    if (panel) panel.classList.add('modal--wide');

    const rows =
      scSensors.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:20px;">No sensors registered in Sensor Master yet.</td></tr>`
        : scSensors
            .map(
              (s) => `
                <tr>
                  <td><strong>${esc(s.sensorName)}</strong><div style="font-size:0.78rem;color:#64748b;">${esc(s.sensorType)}${s.manufacturer ? ` • ${esc(s.manufacturer)}` : ''}</div></td>
                  <td><span style="font-family:monospace;">${esc(s.sensorCode)}</span><div style="font-size:0.78rem;color:#64748b;">Dev: ${esc(s.deviceId)}</div></td>
                  <td>${esc(s.measurementParameter)}${s.measurementUnit ? ` (${esc(s.measurementUnit)})` : ''}</td>
                  <td>${esc(s.protocol)}<div style="font-size:0.78rem;color:#64748b;">${esc(s.addressPort || '-')}</div></td>
                  <td>${statusBadgeHtml(s.connectionStatus)}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="button button--secondary btn-xs" onclick="testSensorConnection('${esc(s.id)}')">Test</button>
                    <button type="button" class="button button--secondary btn-xs" onclick="viewSensorDetails('${esc(s.id)}')">View</button>
                    <button type="button" class="table-action-button" title="Edit Sensor" onclick="openSensorMasterModal('${esc(s.id)}')">&#9998;</button>
                    <button type="button" class="table-action-button danger" title="Remove Sensor" onclick="deleteSensorMaster('${esc(s.id)}')">&#128465;</button>
                  </td>
                </tr>
              `
            )
            .join('');

    openModal(
      `Sensor Master (${scSensors.length})`,
      `<div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
         <button type="button" class="button button--primary btn-xs" onclick="openSensorMasterModal()">+ Add Sensor</button>
       </div>
       <div class="data-table-wrapper">
         <table class="data-table" style="font-size:0.85rem;">
           <thead>
             <tr>
               <th>Sensor Name &amp; Model</th>
               <th>Sensor ID / Device ID</th>
               <th>Parameter</th>
               <th>Protocol &amp; Address</th>
               <th>Status</th>
               <th style="text-align:right;">Actions</th>
             </tr>
           </thead>
           <tbody>${rows}</tbody>
         </table>
       </div>
       <div class="form-actions" style="margin-top:16px;">
         <button type="button" class="button button--secondary" onclick="closeModal()">Close</button>
       </div>`
    );
  };

  window.openAssignSensorModal = function openAssignSensorModal() {
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const step = getSelectedStep();
    if (!step) return;

    const assignedIds = new Set(scAssignments.filter((a) => a.stepId === step.id).map((a) => a.sensorId));
    const available = scSensors.filter((s) => !assignedIds.has(s.id));

    if (available.length === 0) {
      openModal(
        `Assign Sensor — Step ${step.stepOrder}: ${esc(step.stepName)}`,
        `<div style="color:#475569;font-size:0.9rem;margin-bottom:14px;">
           ${scSensors.length === 0 ? 'No sensors are registered in Sensor Master yet.' : 'All registered sensors are already assigned to this step.'}
         </div>
         <div class="form-actions">
           <button type="button" class="button button--secondary" onclick="closeModal()">Cancel</button>
           <button type="button" class="button button--primary" onclick="openSensorMasterModal()">+ Add New Sensor to Master</button>
         </div>`
      );
      return;
    }

    const opts = available
      .map(
        (s) =>
          `<option value="${esc(s.id)}">${esc(s.sensorName)} (${esc(s.sensorCode)} • ${esc(s.measurementParameter)} • ${esc(s.protocol)})</option>`
      )
      .join('');

    openModal(
      `Assign Existing Sensor — Step ${step.stepOrder}: ${esc(step.stepName)}`,
      `<form class="panel-form" style="display:grid;grid-template-columns:1fr;gap:12px;">
        <div class="form-group">
          <label>Select Sensor from Sensor Master *</label>
          <select id="scModalAssignSelect">${opts}</select>
        </div>
      </form>`,
      'Assign Sensor',
      () => submitAssignSensorModal()
    );
  };

  async function submitAssignSensorModal() {
    const step = getSelectedStep();
    const sel = document.getElementById('scModalAssignSelect');
    if (!step || !sel || !sel.value) return;

    const base = getApiBase();
    const res = await fetch(`${base}/api/process-steps/${encodeURIComponent(step.id)}/sensors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sensorId: sel.value }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || 'Failed to assign sensor.');
      return;
    }
    closeModal();
    await loadFlowSensorConfig();
    renderAll();
    showScNotice(`Sensor assigned to Step ${step.stepOrder}: ${step.stepName}.`);
  }

  let sensorWizardDraft = null;

  window.openSensorMasterModal = function openSensorMasterModal(sensorId = null) {
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const existing = sensorId ? scSensors.find((s) => s.id === sensorId) : null;
    const med = getSelectedMedicine();
    const flow = getSelectedFlow();
    const step = getSelectedStep();
    const firstParam = existing && existing.parameters && existing.parameters[0] ? existing.parameters[0] : {};

    sensorWizardDraft = existing
      ? {
          ...existing,
          medicinePk: med ? med.id : '',
          flowId: flow ? flow.id : '',
          stepId: step ? step.id : '',
          processStage: existing.processStage || '',
          manufacturingLine: existing.manufacturingLine || '',
          stationLocation: existing.stationLocation || '',
          minLimit: firstParam.minLimit ?? '',
          maxLimit: firstParam.maxLimit ?? '',
        }
      : {
          medicinePk: med ? med.id : (scMedicines[0] ? scMedicines[0].id : ''),
          flowId: flow ? flow.id : '',
          stepId: step ? step.id : '',
          processStage: step ? step.stepName : '',
          manufacturingLine: 'Line 1 - Granulation',
          stationLocation: '',
          sensorName: '',
          sensorType: '',
          sensorCode: '',
          deviceId: '',
          manufacturer: '',
          protocol: 'HTTP REST',
          addressPort: '',
          measurementParameter: '',
          measurementUnit: '',
          minLimit: '',
          maxLimit: '',
          description: '',
        };
    renderSensorWizardStep(sensorId, existing ? 2 : 1);
  };

  function renderSensorWizardStep(sensorId, stepNum) {
    const d = sensorWizardDraft;
    const isEdit = Boolean(sensorId);
    const titlePrefix = isEdit ? `Edit Sensor (${esc(d.sensorName || 'Sensor')})` : 'Sensor Registration';
    const stepLabels = [
      '1. Medicine & Flow',
      '2. Stage & Location',
      '3. Sensor Details',
      '4. Monitoring Points',
      '5. Register',
    ];
    const stepIndicator = `
      <div style="display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap;">
        ${stepLabels
          .map((lbl, i) => {
            const active = stepNum === i + 1;
            const done = stepNum > i + 1;
            const bg = active ? '#0f172a' : done ? '#cbd5e1' : '#f1f5f9';
            const fg = active ? '#ffffff' : '#334155';
            return `<span class="pf-step-num" style="background:${bg};color:${fg};font-size:0.72rem;">${lbl}</span>`;
          })
          .join('')}
      </div>
    `;

    // STEP 1: Select Medicine & Batch / Process Flow
    if (stepNum === 1) {
      const medOpts =
        scMedicines.length === 0
          ? '<option value="">No registered medicines found</option>'
          : scMedicines
              .map(
                (m) =>
                  `<option value="${esc(m.id)}" ${m.id === d.medicinePk ? 'selected' : ''}>${esc(m.medicineName)} (${esc(m.medicineId)})${m.strength ? ` - ${esc(m.strength)}` : ''}</option>`
              )
              .join('');

      const medFlows = scFlows.filter((f) => f.medicinePk === d.medicinePk);
      if (!d.flowId && medFlows.length > 0) d.flowId = medFlows[0].id;
      const flowOpts =
        medFlows.length === 0
          ? '<option value="">No process flows for this medicine</option>'
          : medFlows
              .map(
                (f) =>
                  `<option value="${esc(f.id)}" ${f.id === d.flowId ? 'selected' : ''}>${esc(f.flowName)} (${esc(f.versionTag || 'v1.0')})</option>`
              )
              .join('');

      openModal(
        `${titlePrefix} — Step 1: Select Medicine & Flow`,
        `${stepIndicator}
        <form class="panel-form" style="display:grid; grid-template-columns: 1fr; gap: 12px;">
          <div class="form-group">
            <label>Registered Medicine *</label>
            <select id="scWizMed" onchange="onWizMedChange(this.value)">${medOpts}</select>
          </div>
          <div class="form-group">
            <label>Process Flow / Batch Route</label>
            <select id="scWizFlow">${flowOpts}</select>
          </div>
        </form>
        <div class="form-actions" style="margin-top:16px;">
          <button type="button" class="button button--secondary" onclick="closeModal()">Cancel</button>
          <button type="button" class="button button--primary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 1, 2)">Next: Stage &amp; Location →</button>
        </div>`
      );
      return;
    }

    // STEP 2: Select Stage & Location
    if (stepNum === 2) {
      const flow = scFlows.find((f) => f.id === d.flowId) || null;
      const steps = (flow && flow.steps) || [];
      if (!d.stepId && steps.length > 0) d.stepId = steps[0].id;
      const stepOpts =
        steps.length === 0
          ? '<option value="">No configured flow steps (use Process Stage below)</option>'
          : steps
              .map(
                (st, idx) =>
                  `<option value="${esc(st.id)}" ${st.id === d.stepId ? 'selected' : ''}>Step ${idx + 1}: ${esc(st.stepName)}</option>`
              )
              .join('');

      const standardStages = [
        'Raw Material Receipt',
        'Dispensing',
        'Blending',
        'Granulation',
        'Drying',
        'Final Blending',
        'Compression',
        'Coating',
        'Packaging',
        'Final QC',
      ];
      const stageOpts = [
        '<option value="">-- Select Process Stage --</option>',
        ...standardStages.map(
          (st) => `<option value="${esc(st)}" ${d.processStage === st ? 'selected' : ''}>${esc(st)}</option>`
        ),
      ].join('');

      const lineOpts = [
        'Line 1 - Granulation',
        'Line 2 - Compression',
        'Line 3 - Coating',
        'Line 4 - Packaging',
        'QC Lab / Analytical',
      ]
        .map((ln) => `<option value="${esc(ln)}" ${d.manufacturingLine === ln ? 'selected' : ''}>${esc(ln)}</option>`)
        .join('');

      openModal(
        `${titlePrefix} — Step 2: Select Stage & Line`,
        `${stepIndicator}
        <form class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group" style="grid-column:1/-1;">
            <label>Flow Step (Optional)</label>
            <select id="scWizStep" onchange="onWizStepChange(this)">${stepOpts}</select>
          </div>
          <div class="form-group">
            <label>Process Stage *</label>
            <select id="scWizStage">${stageOpts}</select>
          </div>
          <div class="form-group">
            <label>Manufacturing Line *</label>
            <select id="scWizLine">${lineOpts}</select>
          </div>
          <div class="form-group" style="grid-column:1/-1;">
            <label>Station / Location</label>
            <input id="scWizLoc" type="text" placeholder="e.g. STATION-01 • Conveyor Belt Zone A" value="${esc(d.stationLocation)}" />
          </div>
        </form>
        <div class="form-actions" style="margin-top:16px;">
          <button type="button" class="button button--secondary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 2, 1)">← Back</button>
          <button type="button" class="button button--primary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 2, 3)">Next: Sensor Details →</button>
        </div>`
      );
      return;
    }

    // STEP 3: Enter Sensor Details
    if (stepNum === 3) {
      const protocols = ['HTTP REST', 'Modbus TCP', 'MQTT', 'OPC-UA', 'RS-485', 'SSE Stream', 'Serial / USB'];
      const protoOpts = protocols
        .map((p) => `<option value="${p}" ${d.protocol === p ? 'selected' : ''}>${p}</option>`)
        .join('');

      openModal(
        `${titlePrefix} — Step 3: Enter Sensor Details`,
        `${stepIndicator}
        <form class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group">
            <label>Sensor Name *</label>
            <input id="scSName" type="text" placeholder="e.g. Granulator Moisture NIR" value="${esc(d.sensorName)}" required />
          </div>
          <div class="form-group">
            <label>Sensor Type / Model *</label>
            <input id="scSType" type="text" placeholder="e.g. Brimrose Luminar 5030" value="${esc(d.sensorType)}" required />
          </div>
          <div class="form-group">
            <label>Sensor ID *</label>
            <input id="scSCode" type="text" placeholder="e.g. SENS-NIR-01" value="${esc(d.sensorCode)}" required />
          </div>
          <div class="form-group">
            <label>Device ID *</label>
            <input id="scSDevId" type="text" placeholder="e.g. DEV-NIR-01" value="${esc(d.deviceId)}" required />
          </div>
          <div class="form-group">
            <label>Communication Protocol *</label>
            <select id="scSProto" onchange="onWizardProtocolChange(this.value)">${protoOpts}</select>
          </div>
          <div class="form-group">
            <label>Communication Address / Port</label>
            <input id="scSAddr" type="text" placeholder="${esc(PROTOCOL_HINTS[d.protocol] || 'Address / Port')}" value="${esc(d.addressPort)}" />
          </div>
        </form>
        <div class="form-actions" style="margin-top:16px;">
          <button type="button" class="button button--secondary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 3, 2)">← Back</button>
          <button type="button" class="button button--primary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 3, 4)">Next: Monitoring Points →</button>
        </div>`
      );
      return;
    }

    // STEP 4: Configure Monitoring Points (Parameters, Units, Limits)
    if (stepNum === 4) {
      openModal(
        `${titlePrefix} — Step 4: Configure Monitoring Points`,
        `${stepIndicator}
        <form class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group">
            <label>Measurement Parameter *</label>
            <input id="scSParam" type="text" placeholder="e.g. Loss on Drying (LOD)" value="${esc(d.measurementParameter)}" required />
          </div>
          <div class="form-group">
            <label>Measurement Unit</label>
            <input id="scSUnit" type="text" placeholder="e.g. % / °C / RPM" value="${esc(d.measurementUnit)}" />
          </div>
          <div class="form-group">
            <label>Min Limit (Optional)</label>
            <input id="scSMin" type="number" step="any" placeholder="e.g. 0.5" value="${esc(d.minLimit)}" />
          </div>
          <div class="form-group">
            <label>Max Limit (Optional)</label>
            <input id="scSMax" type="number" step="any" placeholder="e.g. 5.0" value="${esc(d.maxLimit)}" />
          </div>
        </form>
        <div class="form-actions" style="margin-top:16px;">
          <button type="button" class="button button--secondary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 4, 3)">← Back</button>
          <button type="button" class="button button--primary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 4, 5)">Next: Register Sensor →</button>
        </div>`
      );
      return;
    }

    // STEP 5: Register Sensor (Confirmation & Optional Custom Name/Notes)
    const med = scMedicines.find((m) => m.id === d.medicinePk);
    const flow = scFlows.find((f) => f.id === d.flowId);
    const st = flow && flow.steps ? flow.steps.find((s) => s.id === d.stepId) : null;

    openModal(
      `${titlePrefix} — Step 5: Register Sensor`,
      `${stepIndicator}
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:0.86rem;margin-bottom:12px;display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        <div><strong>Medicine:</strong> ${esc(med ? med.medicineName : '-')}</div>
        <div><strong>Process Flow:</strong> ${esc(flow ? flow.flowName : '-')}</div>
        <div><strong>Stage / Step:</strong> ${esc(st ? `Step ${st.stepOrder}: ${st.stepName}` : 'Sensor Master Only')}</div>
        <div><strong>Sensor:</strong> ${esc(d.sensorName)} (${esc(d.sensorCode)})</div>
        <div><strong>Parameter:</strong> ${esc(d.measurementParameter)} ${d.measurementUnit ? `(${esc(d.measurementUnit)})` : ''}</div>
        <div><strong>Protocol:</strong> ${esc(d.protocol)}</div>
      </div>
      <form class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div class="form-group">
          <label>Custom Sensor Name (Optional)</label>
          <input id="scSCustomName" type="text" value="${esc(d.sensorName)}" />
        </div>
        <div class="form-group">
          <label>Manufacturer (Optional)</label>
          <input id="scSMfg" type="text" placeholder="e.g. Brimrose" value="${esc(d.manufacturer)}" />
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Description / Notes (Optional)</label>
          <textarea id="scSDesc" rows="2" placeholder="Location or calibration notes...">${esc(d.description)}</textarea>
        </div>
      </form>
      <div class="form-actions" style="margin-top:16px;">
        <button type="button" class="button button--secondary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 5, 4)">← Back</button>
        <button type="button" class="button button--primary" onclick="submitSensorMasterForm(${sensorId ? `'${esc(sensorId)}'` : 'null'})">${isEdit ? 'Save Sensor' : 'Register Sensor'}</button>
      </div>`
    );
  }

  window.onWizMedChange = function onWizMedChange(medPk) {
    sensorWizardDraft.medicinePk = medPk;
    const medFlows = scFlows.filter((f) => f.medicinePk === medPk);
    sensorWizardDraft.flowId = medFlows[0] ? medFlows[0].id : '';
    sensorWizardDraft.stepId = '';
    const flowSel = document.getElementById('scWizFlow');
    if (flowSel) {
      flowSel.innerHTML =
        medFlows.length === 0
          ? '<option value="">No process flows for this medicine</option>'
          : medFlows.map((f) => `<option value="${esc(f.id)}">${esc(f.flowName)} (${esc(f.versionTag || 'v1.0')})</option>`).join('');
    }
  };

  window.onWizStepChange = function onWizStepChange(sel) {
    const txt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : '';
    const stageSel = document.getElementById('scWizStage');
    if (stageSel && txt && !txt.startsWith('No configured')) {
      const cleanName = txt.replace(/^Step \d+:\s*/, '').trim();
      for (let i = 0; i < stageSel.options.length; i++) {
        if (stageSel.options[i].value.toLowerCase() === cleanName.toLowerCase()) {
          stageSel.value = stageSel.options[i].value;
          break;
        }
      }
    }
  };

  window.onWizardProtocolChange = function onWizardProtocolChange(proto) {
    const addr = document.getElementById('scSAddr');
    if (addr) addr.placeholder = PROTOCOL_HINTS[proto] || 'Address / Port';
  };

  window.advanceSensorWizardStep = function advanceSensorWizardStep(sensorId, fromStep, toStep) {
    if (fromStep === 1) {
      sensorWizardDraft.medicinePk = document.getElementById('scWizMed')?.value || '';
      sensorWizardDraft.flowId = document.getElementById('scWizFlow')?.value || '';
      if (toStep > 1 && !sensorWizardDraft.medicinePk) {
        alert('Please select a registered medicine.');
        return;
      }
    } else if (fromStep === 2) {
      sensorWizardDraft.stepId = document.getElementById('scWizStep')?.value || '';
      sensorWizardDraft.processStage = document.getElementById('scWizStage')?.value || '';
      sensorWizardDraft.manufacturingLine = document.getElementById('scWizLine')?.value || '';
      sensorWizardDraft.stationLocation = document.getElementById('scWizLoc')?.value.trim() || '';
      if (toStep > 2 && (!sensorWizardDraft.processStage || !sensorWizardDraft.manufacturingLine)) {
        alert('Please select Process Stage and Manufacturing Line.');
        return;
      }
    } else if (fromStep === 3) {
      const sensorName = document.getElementById('scSName').value.trim();
      const sensorType = document.getElementById('scSType').value.trim();
      const sensorCode = document.getElementById('scSCode').value.trim();
      const deviceId = document.getElementById('scSDevId').value.trim();
      const protocol = document.getElementById('scSProto').value;
      const addressPort = document.getElementById('scSAddr').value.trim();
      if (toStep > 3 && (!sensorName || !sensorType || !sensorCode || !deviceId)) {
        alert('Sensor Name, Sensor Type / Model, Sensor ID, and Device ID are required.');
        return;
      }
      Object.assign(sensorWizardDraft, { sensorName, sensorType, sensorCode, deviceId, protocol, addressPort });
    } else if (fromStep === 4) {
      const measurementParameter = document.getElementById('scSParam').value.trim();
      const measurementUnit = document.getElementById('scSUnit').value.trim();
      const minLimit = document.getElementById('scSMin').value;
      const maxLimit = document.getElementById('scSMax').value;
      if (toStep > 4 && !measurementParameter) {
        alert('Measurement Parameter is required.');
        return;
      }
      Object.assign(sensorWizardDraft, { measurementParameter, measurementUnit, minLimit, maxLimit });
    } else if (fromStep === 5) {
      const custom = document.getElementById('scSCustomName')?.value.trim();
      if (custom) sensorWizardDraft.sensorName = custom;
      sensorWizardDraft.manufacturer = document.getElementById('scSMfg')?.value.trim() || '';
      sensorWizardDraft.description = document.getElementById('scSDesc')?.value.trim() || '';
    }
    renderSensorWizardStep(sensorId, toStep);
  };

  window.submitSensorMasterForm = async function submitSensorMasterForm(sensorId) {
    const customName = document.getElementById('scSCustomName')?.value.trim();
    if (customName) sensorWizardDraft.sensorName = customName;
    sensorWizardDraft.manufacturer = document.getElementById('scSMfg')?.value.trim() || '';
    sensorWizardDraft.description = document.getElementById('scSDesc')?.value.trim() || '';

    const payload = {
      sensorName: sensorWizardDraft.sensorName,
      sensorType: sensorWizardDraft.sensorType,
      sensorCode: sensorWizardDraft.sensorCode,
      deviceId: sensorWizardDraft.deviceId,
      manufacturer: sensorWizardDraft.manufacturer,
      measurementParameter: sensorWizardDraft.measurementParameter,
      measurementUnit: sensorWizardDraft.measurementUnit || '',
      minLimit: sensorWizardDraft.minLimit !== undefined ? sensorWizardDraft.minLimit : null,
      maxLimit: sensorWizardDraft.maxLimit !== undefined ? sensorWizardDraft.maxLimit : null,
      protocol: sensorWizardDraft.protocol,
      addressPort: sensorWizardDraft.addressPort || '',
      processStage: sensorWizardDraft.processStage || '',
      manufacturingLine: sensorWizardDraft.manufacturingLine || '',
      stationLocation: sensorWizardDraft.stationLocation || '',
      description: sensorWizardDraft.description || '',
    };

    const base = getApiBase();
    try {
      const res = await fetch(
        sensorId ? `${base}/api/sensor-master/${encodeURIComponent(sensorId)}` : `${base}/api/sensor-master`,
        {
          method: sensorId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(body.error || `Failed to save sensor (HTTP ${res.status}).`);
        return;
      }

      // Auto-assign to selected Process Step on new registration
      if (!sensorId && sensorWizardDraft.stepId && body.id) {
        await fetch(`${base}/api/process-steps/${encodeURIComponent(sensorWizardDraft.stepId)}/sensors`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sensorId: body.id }),
        }).catch(() => {});
      }

      if (typeof recordAudit === 'function') {
        recordAudit(
          sensorId ? `Sensor Updated: ${payload.sensorName} (${payload.sensorCode})` : `Sensor Registered: ${payload.sensorName} (${payload.sensorCode})`,
          'Sensor Configuration'
        );
      }

      if (sensorWizardDraft.medicinePk) selectedMedicinePk = sensorWizardDraft.medicinePk;
      if (sensorWizardDraft.flowId) selectedFlowId = sensorWizardDraft.flowId;
      if (sensorWizardDraft.stepId) selectedStepId = sensorWizardDraft.stepId;

      await loadAllData();

      if (sensorId) {
        closeModal();
        showScNotice(`Updated sensor "${payload.sensorName}".`);
      } else {
        // STEP 6: Add Another Sensor (repeats from Step 3 with same Medicine & Flow/Step)
        openModal(
          'Sensor Registered',
          `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px 14px;font-size:0.9rem;color:#0f172a;margin-bottom:14px;">
             <strong>${esc(payload.sensorName)}</strong> (${esc(payload.sensorCode)}) has been registered${sensorWizardDraft.stepId ? ' and assigned to the selected process step' : ''}.
           </div>
           <div class="form-actions">
             <button type="button" class="button button--secondary" onclick="closeModal()">Done</button>
             <button type="button" class="button button--primary" onclick="repeatAddAnotherSensor()">+ Add Another Sensor</button>
           </div>`
        );
      }
    } catch (err) {
      console.error('Failed to save sensor:', err);
      alert('Failed to save sensor.');
    }
  };

  window.repeatAddAnotherSensor = function repeatAddAnotherSensor() {
    Object.assign(sensorWizardDraft, {
      sensorName: '',
      sensorType: '',
      sensorCode: '',
      deviceId: '',
      manufacturer: '',
      addressPort: '',
      measurementParameter: '',
      measurementUnit: '',
      minLimit: '',
      maxLimit: '',
      description: '',
    });
    renderSensorWizardStep(null, 3);
  };

  window.viewSensorDetails = function viewSensorDetails(sensorId) {
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const s = scSensors.find((x) => x.id === sensorId);
    if (!s) return;
    const paramsHtml = (s.parameters || [])
      .map((p) => `<li><strong>${esc(p.parameterName)}</strong>${p.unit ? ` (${esc(p.unit)})` : ''}</li>`)
      .join('');

    openModal(
      `Sensor Details — ${esc(s.sensorName)}`,
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:0.88rem;">
        <div><strong>Sensor ID:</strong> ${esc(s.sensorCode)}</div>
        <div><strong>Device ID:</strong> ${esc(s.deviceId)}</div>
        <div><strong>Type / Model:</strong> ${esc(s.sensorType)}</div>
        <div><strong>Manufacturer:</strong> ${esc(s.manufacturer || '-')}</div>
        <div><strong>Protocol:</strong> ${esc(s.protocol)}</div>
        <div><strong>Address / Port:</strong> ${esc(s.addressPort || '-')}</div>
        <div><strong>Process Stage:</strong> ${esc(s.processStage || '-')}</div>
        <div><strong>Manufacturing Line:</strong> ${esc(s.manufacturingLine || '-')}</div>
        <div><strong>Station / Location:</strong> ${esc(s.stationLocation || '-')}</div>
        <div><strong>Status:</strong> ${statusBadgeHtml(s.connectionStatus)}</div>
        <div><strong>Last Tested:</strong> ${s.lastTestedAt ? new Date(s.lastTestedAt).toLocaleString() : 'Never'}</div>
        <div style="grid-column:1/-1;"><strong>Description:</strong> ${esc(s.description || '-')}</div>
        <div style="grid-column:1/-1;"><strong>Configured Parameters:</strong><ul style="margin:6px 0 0 18px;">${paramsHtml}</ul></div>
      </div>
      <div class="form-actions" style="margin-top:16px;">
        <button type="button" class="button button--secondary" onclick="closeModal()">Close</button>
      </div>`
    );
  };

  window.deleteSensorMaster = async function deleteSensorMaster(sensorId) {
    const s = scSensors.find((x) => x.id === sensorId);
    if (!confirm(`Remove sensor "${s ? s.sensorName : ''}" and all of its step assignments?`)) return;
    const base = getApiBase();
    try {
      const res = await fetch(`${base}/api/sensor-master/${encodeURIComponent(sensorId)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (typeof recordAudit === 'function') {
        recordAudit(`Sensor Removed: ${s ? s.sensorName : sensorId}`, 'Sensor Configuration');
      }
      closeModal();
      await loadAllData();
      const panel = document.getElementById('modalPanel');
      if (activeSensorPopupId === sensorId && panel && !panel.classList.contains('hidden')) {
        openSensorDetailPopup(sensorId);
      }
      showScNotice('Sensor removed.');
    } catch (err) {
      console.error('Failed to delete sensor:', err);
      alert('Failed to delete sensor.');
    }
  };

  window.testSensorConnection = async function testSensorConnection(sensorId) {
    const base = getApiBase();
    try {
      const res = await fetch(`${base}/api/sensor-master/${encodeURIComponent(sensorId)}/test-connection`, {
        method: 'POST',
      });
      const updated = await res.json().catch(() => ({}));
      if (!res.ok) {
        showScNotice(updated.error || 'Connection test failed.', true);
        return;
      }
      await loadAllData();
      const panel = document.getElementById('modalPanel');
      if (activeSensorPopupId === sensorId && panel && !panel.classList.contains('hidden')) {
        openSensorDetailPopup(sensorId);
      }
      showScNotice(
        `Connection test for "${updated.sensorName}": ${updated.connectionStatus}${updated.lastError ? ` — ${updated.lastError}` : ''}`,
        updated.connectionStatus === 'Error' || updated.connectionStatus === 'Disconnected'
      );
    } catch (err) {
      console.error('Failed to test connection:', err);
      showScNotice('Failed to run connection test.', true);
    }
  };

  window.openSensorParametersModal = function openSensorParametersModal(sensorId) {
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const s = scSensors.find((x) => x.id === sensorId);
    if (!s) return;
    const listHtml = (s.parameters || [])
      .map(
        (p) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;">
            <div>
              <strong>${esc(p.parameterName)}</strong> ${p.unit ? `(${esc(p.unit)})` : ''}
              ${p.minLimit !== null || p.maxLimit !== null ? `<span style="color:#64748b;font-size:0.8rem;"> • Range: ${p.minLimit ?? '-'} to ${p.maxLimit ?? '-'}</span>` : ''}
            </div>
            <button type="button" class="table-action-button danger" onclick="deleteSensorParameter('${esc(sensorId)}','${esc(p.id)}')">&#128465;</button>
          </div>
        `
      )
      .join('');

    openModal(
      `Parameters — ${esc(s.sensorName)}`,
      `<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">${listHtml || '<div style="color:#94a3b8;">No parameters</div>'}</div>
       <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding-top:12px;border-top:1px solid #e2e8f0;">
         <div class="form-group">
           <label>New Parameter Name *</label>
           <input id="scNewParamName" type="text" placeholder="e.g. Core Temperature" />
         </div>
         <div class="form-group">
           <label>Unit</label>
           <input id="scNewParamUnit" type="text" placeholder="e.g. °C" />
         </div>
         <div class="form-group">
           <label>Min Limit (Optional)</label>
           <input id="scNewParamMin" type="number" step="any" />
         </div>
         <div class="form-group">
           <label>Max Limit (Optional)</label>
           <input id="scNewParamMax" type="number" step="any" />
         </div>
       </div>`,
      'Add Parameter',
      () => submitNewSensorParameter(sensorId)
    );
  };

  async function submitNewSensorParameter(sensorId) {
    const parameterName = document.getElementById('scNewParamName').value.trim();
    const unit = document.getElementById('scNewParamUnit').value.trim();
    const minLimit = document.getElementById('scNewParamMin').value;
    const maxLimit = document.getElementById('scNewParamMax').value;
    if (!parameterName) {
      alert('Parameter Name is required.');
      return;
    }
    const base = getApiBase();
    const res = await fetch(`${base}/api/sensor-master/${encodeURIComponent(sensorId)}/parameters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parameterName, unit, minLimit, maxLimit }),
    });
    if (!res.ok) {
      alert('Failed to add parameter.');
      return;
    }
    await loadAllData();
    openSensorParametersModal(sensorId);
  }

  window.deleteSensorParameter = async function deleteSensorParameter(sensorId, paramId) {
    const base = getApiBase();
    const res = await fetch(`${base}/api/sensor-parameters/${encodeURIComponent(paramId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    await loadAllData();
    openSensorParametersModal(sensorId);
  };

  window.openEditAssignmentModal = function openEditAssignmentModal(assignmentId) {
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const flow = getSelectedFlow();
    const assign = scAssignments.find((a) => a.id === assignmentId);
    if (!flow || !assign) return;

    const stepOpts = (flow.steps || [])
      .map(
        (st, idx) =>
          `<option value="${esc(st.id)}" ${st.id === assign.stepId ? 'selected' : ''}>Step ${idx + 1}: ${esc(st.stepName)}</option>`
      )
      .join('');
    const sensorOpts = scSensors
      .map(
        (s) =>
          `<option value="${esc(s.id)}" ${s.id === assign.sensorId ? 'selected' : ''}>${esc(s.sensorName)} (${esc(s.sensorCode)})</option>`
      )
      .join('');

    openModal(
      'Edit Sensor Assignment',
      `<form class="panel-form" style="display:grid;grid-template-columns:1fr;gap:12px;">
        <div class="form-group">
          <label>Assigned Process Step *</label>
          <select id="scEditAssignStep">${stepOpts}</select>
        </div>
        <div class="form-group">
          <label>Assigned Sensor *</label>
          <select id="scEditAssignSensor">${sensorOpts}</select>
        </div>
      </form>`,
      'Save Assignment',
      () => submitEditAssignmentModal(assignmentId)
    );
  };

  async function submitEditAssignmentModal(assignmentId) {
    const stepId = document.getElementById('scEditAssignStep').value;
    const sensorId = document.getElementById('scEditAssignSensor').value;
    const base = getApiBase();
    const res = await fetch(`${base}/api/process-step-sensors/${encodeURIComponent(assignmentId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepId, sensorId }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || 'Failed to update assignment.');
      return;
    }
    closeModal();
    await loadFlowSensorConfig();
    renderAll();
    showScNotice('Sensor assignment updated.');
  }

  window.removeStepSensorAssignment = async function removeStepSensorAssignment(assignmentId) {
    if (!confirm('Remove this sensor assignment from the process step?')) return;
    const base = getApiBase();
    const res = await fetch(`${base}/api/process-step-sensors/${encodeURIComponent(assignmentId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    await loadFlowSensorConfig();
    renderAll();
    showScNotice('Sensor assignment removed.');
  };

  // =========================================================================
  // Manual Data Entry Parameter Modals
  // =========================================================================

  window.openManualParamModal = function openManualParamModal(paramId = null) {
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const flow = getSelectedFlow();
    const step = getSelectedStep();
    if (!flow || !step) return;
    const existing = paramId ? scManualParams.find((m) => m.id === paramId) : null;
    const d = existing || {
      parameterName: '',
      description: '',
      unit: '',
      stepId: step.id,
      inputType: 'Number',
      entryFrequency: 'Per Batch',
      isRequired: true,
    };

    const inputTypes = ['Number', 'Text', 'Boolean / Pass-Fail', 'Select / Grade', 'Date / Time'];
    const freqOpts = ['Per Batch', 'Per Step', 'Hourly', 'Every 30 mins', 'Once Daily', 'On Event'];

    openModal(
      existing ? `Edit Manual Parameter — ${esc(step.stepName)}` : `Add Manual Parameter — ${esc(step.stepName)}`,
      `<form id="scManualForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div class="form-group">
          <label>Parameter Name *</label>
          <input id="scMName" type="text" placeholder="e.g. Visual Tablet Appearance" value="${esc(d.parameterName)}" required />
        </div>
        <div class="form-group">
          <label>Measurement Unit</label>
          <input id="scMUnit" type="text" placeholder="e.g. Pass/Fail / mg / mm" value="${esc(d.unit)}" />
        </div>
        <div class="form-group">
          <label>Input Type</label>
          <select id="scMType">${inputTypes.map((t) => `<option value="${t}" ${d.inputType === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
        <div class="form-group">
          <label>Entry Frequency</label>
          <select id="scMFreq">${freqOpts.map((f) => `<option value="${f}" ${d.entryFrequency === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Requirement</label>
          <select id="scMReq">
            <option value="true" ${d.isRequired ? 'selected' : ''}>Required</option>
            <option value="false" ${!d.isRequired ? 'selected' : ''}>Optional</option>
          </select>
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Description</label>
          <textarea id="scMDesc" rows="2" placeholder="Instructions for operator manual entry...">${esc(d.description)}</textarea>
        </div>
      </form>`,
      existing ? 'Save Parameter' : 'Add Parameter',
      () => submitManualParamForm(paramId, step.id)
    );
  };

  async function submitManualParamForm(paramId, stepId) {
    const parameterName = document.getElementById('scMName').value.trim();
    const unit = document.getElementById('scMUnit').value.trim();
    const inputType = document.getElementById('scMType').value;
    const entryFrequency = document.getElementById('scMFreq').value;
    const isRequired = document.getElementById('scMReq').value === 'true';
    const description = document.getElementById('scMDesc').value.trim();

    if (!parameterName) {
      alert('Parameter Name is required.');
      return;
    }

    const base = getApiBase();
    const url = paramId
      ? `${base}/api/manual-parameters/${encodeURIComponent(paramId)}`
      : `${base}/api/process-steps/${encodeURIComponent(stepId)}/manual-parameters`;
    const res = await fetch(url, {
      method: paramId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parameterName, unit, stepId, inputType, entryFrequency, isRequired, description }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || 'Failed to save manual parameter.');
      return;
    }
    closeModal();
    await loadFlowSensorConfig();
    renderAll();
    showScNotice(paramId ? `Updated manual parameter "${parameterName}".` : `Added manual parameter "${parameterName}".`);
  }

  window.deleteManualParam = async function deleteManualParam(paramId) {
    if (!confirm('Remove this manual data entry parameter?')) return;
    const base = getApiBase();
    const res = await fetch(`${base}/api/manual-parameters/${encodeURIComponent(paramId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    await loadFlowSensorConfig();
    renderAll();
    showScNotice('Manual parameter removed.');
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadAllData);
  } else {
    loadAllData();
  }
})();
