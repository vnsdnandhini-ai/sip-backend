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
    if (status === 'Configured' || status === 'Not Configured') {
      const cls = status === 'Configured' ? 'sc-status--connected' : 'sc-status--untested';
      return `<span class="sc-status-badge ${cls}">${esc(status)}</span>`;
    }
    const isActive = status === 'Connected' || status === 'Active';
    const label = isActive ? 'Active' : 'Inactive';
    const cls = isActive ? 'sc-status--connected' : 'sc-status--untested';
    return `<span class="sc-status-badge ${cls}">${label}</span>`;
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

    // Keep selectedStepId only if it still exists in the active flow; otherwise stay collapsed until user clicks a step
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
      container.innerHTML = `<div class="pf-empty-card" style="width:100%;">No process flow selected. Create one on <a href="manufacturing-process.html">Process Workflow</a>.</div>`;
      return;
    }
    if (steps.length === 0) {
      container.innerHTML = `<div class="pf-empty-card" style="width:100%;">No process steps configured for <strong>${esc(flow.flowName)}</strong> yet. Add steps on <a href="manufacturing-process.html">Process Workflow</a>.</div>`;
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
    selectedStepId = selectedStepId === stepId ? '' : stepId;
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
        ? `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:16px;">No sensors assigned yet.</td></tr>`
        : stepAssigns
            .map((a) => {
              const s = a.sensor || {};
              const paramsList =
                (s.parameters || [])
                  .map((p) => {
                    const hasLimits = (p.minLimit !== null && p.minLimit !== undefined) || (p.maxLimit !== null && p.maxLimit !== undefined);
                    const limStr = hasLimits ? ` [${p.minLimit ?? '–'}..${p.maxLimit ?? '–'}]` : '';
                    return `${p.parameterName}${p.unit ? ` (${p.unit})` : ''}${limStr}`;
                  })
                  .join(', ') || s.measurementParameter;
              const readingBadge =
                s.lastReadingValue !== null && s.lastReadingValue !== undefined && s.lastReadingValue !== ''
                  ? ` <span style="font-size:0.78rem;color:#475569;">• ${esc(s.lastReadingValue)} ${esc(s.lastReadingUnit || s.measurementUnit || '')}</span>`
                  : '';

              return `
                <tr>
                  <td><strong>${esc(s.sensorName)}</strong><div style="font-size:0.78rem;color:#64748b;">${esc(s.sensorCode)} • ${esc(s.protocol)}</div></td>
                  <td>${esc(paramsList)}</td>
                  <td>${statusBadgeHtml(s.connectionStatus)}${readingBadge}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="button button--secondary btn-xs sc-btn-test" onclick="testSensorConnection('${esc(s.id)}')">Test</button>
                    <button type="button" class="button button--secondary btn-xs sc-btn-params" onclick="openSensorParametersModal('${esc(s.id)}')">Params</button>
                    <button type="button" class="table-action-button" title="Edit Assignment" onclick="openEditAssignmentModal('${esc(a.id)}')">&#9998;</button>
                    <button type="button" class="table-action-button danger" title="Remove Assignment" onclick="removeStepSensorAssignment('${esc(a.id)}')">&#128465;</button>
                  </td>
                </tr>
              `;
            })
            .join('');

    const manualRows =
      stepManuals.length === 0
        ? `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:16px;">No manual parameters configured yet.</td></tr>`
        : stepManuals
            .map(
              (m) => {
                const hasLimits = (m.minLimit !== null && m.minLimit !== undefined) || (m.maxLimit !== null && m.maxLimit !== undefined);
                const limBadge = hasLimits ? ` <span style="color:#0369a1;font-weight:600;">[${esc(m.minLimit ?? '–')}..${esc(m.maxLimit ?? '–')}]</span>` : '';
                return `
                <tr>
                  <td><strong>${esc(m.parameterName)}</strong></td>
                  <td>${esc(m.unit || '-')} <span style="color:#64748b;">• ${esc(m.inputType)}</span>${limBadge}</td>
                  <td>${esc(m.entryFrequency)} <span style="color:#64748b;">• ${m.isRequired ? 'Required' : 'Optional'}</span></td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="table-action-button" title="Edit Parameter" onclick="openManualParamModal('${esc(m.id)}')">&#9998;</button>
                    <button type="button" class="table-action-button danger" title="Remove Parameter" onclick="deleteManualParam('${esc(m.id)}')">&#128465;</button>
                  </td>
                </tr>
              `;
              }
            )
            .join('');

    ws.innerHTML = `
      <div class="pf-workspace-header">
        <div>
          <h4 style="margin:0 0 6px;font-size:1.08rem;color:#0f172a;">Step ${esc(step.stepOrder)}: ${esc(step.stepName)}</h4>
          ${stepRmNames ? `<div class="pf-rm-chips">${stepRmNames}</div>` : ''}
        </div>
      </div>

      <div class="sc-subsection">
        <div class="pf-block-header">
          <h4 class="sc-subsection-title">Assigned Sensors <span class="pf-count-pill">${stepAssigns.length}</span></h4>
          <button type="button" class="button button--primary btn-xs" onclick="openAssignSensorModal()">+ Assign Sensor</button>
        </div>
        <div class="data-table-wrapper">
          <table class="data-table" style="font-size:0.86rem;">
            <thead>
              <tr>
                <th>Sensor</th>
                <th>Parameters</th>
                <th>Status</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>${assignedRows}</tbody>
          </table>
        </div>
      </div>

      <div class="sc-subsection" style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;">
        <div class="pf-block-header">
          <h4 class="sc-subsection-title">Manual Parameters <span class="pf-count-pill">${stepManuals.length}</span></h4>
          <button type="button" class="button button--secondary btn-xs sc-btn-add-param" onclick="openManualParamModal()">+ Add Parameter</button>
        </div>
        <div class="data-table-wrapper">
          <table class="data-table" style="font-size:0.86rem;">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Unit &amp; Type</th>
                <th>Frequency</th>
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

  let scSensorSearchQuery = '';
  window.filterRegisteredSensors = function filterRegisteredSensors(query) {
    scSensorSearchQuery = String(query || '').trim().toLowerCase();
    renderSensorMasterTable();
  };

  function getOrderedSensorsDesc(list) {
    return (list || []).slice().sort((a, b) => {
      const ta = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
      const tb = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
      if (tb !== ta) return tb - ta;
      return 0;
    });
  }

  function renderSensorMasterTable() {
    const grid = document.getElementById('scSensorMasterGrid');
    const countEl = document.getElementById('scSensorMasterCount');
    if (!grid) return;

    const ordered = getOrderedSensorsDesc(scSensors);
    const filtered = !scSensorSearchQuery
      ? ordered
      : ordered.filter((s) => {
          const hay = `${s.sensorName || ''} ${s.sensorCode || ''} ${s.measurementParameter || ''}`.toLowerCase();
          const words = hay.split(/[\s•\-_,/()]+/).filter(Boolean);
          return words.some((w) => w.startsWith(scSensorSearchQuery)) || hay.includes(scSensorSearchQuery);
        });

    if (countEl) countEl.textContent = String(filtered.length);

    if (filtered.length === 0) {
      grid.innerHTML = scSensors.length === 0
        ? `<div class="hierarchy-empty-note" style="grid-column:1/-1;text-align:center;padding:24px;">No sensors registered yet. Click <strong>+ Add Sensor</strong> to register a sensor.</div>`
        : `<div class="hierarchy-empty-note" style="grid-column:1/-1;text-align:center;padding:24px;">No sensors match "${esc(scSensorSearchQuery)}".</div>`;
      return;
    }

    const showLimited = !scSensorSearchQuery && filtered.length > 10;
    const visibleSensors = showLimited ? filtered.slice(0, 10) : filtered;
    const remainingCount = filtered.length - visibleSensors.length;

    const cardsHtml = visibleSensors
      .map(
        (s) => `
          <div class="medicine-compact-box sc-sensor-card" onclick="openSensorDetailPopup('${esc(s.id)}')">
            <div>
              <div class="medicine-compact-name">${esc(s.sensorName)}</div>
              <div class="medicine-compact-sub">${esc(s.sensorCode)} • ${esc(s.measurementParameter)}${s.measurementUnit ? ` (${esc(s.measurementUnit)})` : ''}</div>
            </div>
          </div>
        `
      )
      .join('');

    const showMoreHtml = `<div style="grid-column:1/-1;display:flex;justify-content:flex-end;margin-top:4px;">
      <button type="button" onclick="openAllSensorsListModal()" style="background:none;border:none;color:var(--primary,#2563eb);font-size:0.78rem;font-weight:600;cursor:pointer;padding:2px 4px;text-decoration:underline;text-underline-offset:3px;">${showLimited ? `Show List (${filtered.length} total • +${remainingCount} more)` : 'Show List'}</button>
    </div>`;

    grid.innerHTML = cardsHtml + showMoreHtml;
  }

  window.openAllSensorsListModal = function openAllSensorsListModal() {
    const ordered = getOrderedSensorsDesc(scSensors);
    const listItems = ordered;

    const rowsHtml = listItems
      .map(
        (s) => `
          <div class="sc-simple-sensor-row" onclick="openSensorDetailPopup('${esc(s.id)}')" style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;cursor:pointer;background:#fff;">
            <div>
              <div style="font-weight:700;font-size:0.9rem;color:#0f172a;">${esc(s.sensorName)}</div>
              <div style="font-size:0.78rem;color:#64748b;">${esc(s.sensorCode)} • ${esc(s.measurementParameter || '-')}${s.measurementUnit ? ` (${esc(s.measurementUnit)})` : ''} • ${esc(s.protocol || '-')}</div>
            </div>
            ${statusBadgeHtml(s.connectionStatus)}
          </div>
        `
      )
      .join('');

    openModal(
      `Registered Sensors (${listItems.length})`,
      `<div style="margin-bottom:10px;">
         <input type="search" placeholder="Search sensors..." oninput="window.filterAllSensorsPopupList(this.value)" style="width:100%;padding:7px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.84rem;" />
       </div>
       <div id="scRemainingSensorsList" style="display:flex;flex-direction:column;gap:8px;max-height:380px;overflow-y:auto;">
         ${rowsHtml || '<div style="color:#64748b;text-align:center;padding:16px;">No additional sensors.</div>'}
       </div>
       <div class="form-actions" style="margin-top:14px;justify-content:flex-end;">
         <button type="button" class="button button--secondary" onclick="closeModal()">Close</button>
       </div>`
    );
  };

  window.filterAllSensorsPopupList = function filterAllSensorsPopupList(query) {
    const list = document.getElementById('scRemainingSensorsList');
    if (!list) return;
    const q = String(query || '').trim().toLowerCase();
    list.querySelectorAll('.sc-simple-sensor-row').forEach((row) => {
      const match = !q || (row.textContent || '').toLowerCase().includes(q);
      row.style.display = match ? 'flex' : 'none';
    });
  };

  function getLinkedStepInfo(sensorId) {
    const assignStepIds = new Set(
      (scAssignments || []).filter((a) => a.sensorId === sensorId).map((a) => a.stepId)
    );
    let fallbackStage = '';
    for (const flow of scFlows || []) {
      for (const st of flow.steps || []) {
        const isLinked =
          assignStepIds.has(st.id) ||
          (Array.isArray(st.integratedSensorIds) && st.integratedSensorIds.includes(sensorId));
        if (isLinked) {
          if (!fallbackStage && st.stepName) fallbackStage = st.stepName;
          if (st.manufacturingLine || st.stationLocation) {
            return {
              processStage: st.stepName || fallbackStage || '',
              manufacturingLine: st.manufacturingLine || '',
              stationLocation: st.stationLocation || '',
            };
          }
        }
      }
    }
    return { processStage: fallbackStage, manufacturingLine: '', stationLocation: '' };
  }

  let activeSensorPopupId = null;

  window.openSensorDetailPopup = function openSensorDetailPopup(sensorId) {
    activeSensorPopupId = sensorId;
    document.getElementById('modalPanel')?.classList.remove('modal--wide');
    const s = scSensors.find((x) => x.id === sensorId);
    if (!s) return;
    const linked = getLinkedStepInfo(s.id);
    const dispStage = linked.processStage || s.processStage || '-';
    const dispLine = linked.manufacturingLine || s.manufacturingLine || '-';
    const dispLoc = linked.stationLocation || s.stationLocation || '-';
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
        <div><strong>Process Stage:</strong> ${esc(dispStage)}</div>
        <div><strong>Manufacturing Line:</strong> ${esc(dispLine)}</div>
        <div><strong>Station / Location:</strong> ${esc(dispLoc)}</div>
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
          <button type="button" class="button button--secondary btn-xs" onclick="openSensorApiSettingsModal('${esc(s.id)}')">API Settings</button>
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
                    <button type="button" class="button button--secondary btn-xs" onclick="openSensorApiSettingsModal('${esc(s.id)}')">API</button>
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

    const assignedIds = new Set(scAssignments.map((a) => a.sensorId));
    const available = scSensors.filter((s) => !assignedIds.has(s.id));

    if (available.length === 0) {
      openModal(
        `Assign Sensor — Step ${step.stepOrder}: ${esc(step.stepName)}`,
        `<div style="color:#475569;font-size:0.9rem;margin-bottom:14px;">
           ${scSensors.length === 0 ? 'No sensors are registered in Sensor Master yet.' : 'All registered sensors are already assigned to a process stage (1 sensor can only be linked to 1 stage).'}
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
          medicinePk: '',
          flowId: '',
          stepId: '',
          processStage: existing.processStage || '',
          manufacturingLine: existing.manufacturingLine || '',
          stationLocation: existing.stationLocation || '',
          minLimit: firstParam.minLimit ?? '',
          maxLimit: firstParam.maxLimit ?? '',
        }
      : {
          medicinePk: '',
          flowId: '',
          stepId: '',
          processStage: '',
          manufacturingLine: '',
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
    renderSensorWizardStep(sensorId, 3);
  };

  function renderSensorWizardStep(sensorId, stepNum) {
    const d = sensorWizardDraft;
    const isEdit = Boolean(sensorId);
    const titlePrefix = isEdit ? `Edit Sensor (${esc(d.sensorName || 'Sensor')})` : 'Sensor Registration';
    const stepLabels = [
      '1. Sensor Details',
      '2. Monitoring Points',
      '3. Register',
    ];
    const visualIndex = stepNum - 2; // 3->1, 4->2, 5->3
    const stepIndicator = `
      <div style="display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap;">
        ${stepLabels
          .map((lbl, i) => {
            const active = visualIndex === i + 1;
            const done = visualIndex > i + 1;
            const bg = active ? '#0f172a' : done ? '#cbd5e1' : '#f1f5f9';
            const fg = active ? '#ffffff' : '#334155';
            return `<span class="pf-step-num" style="background:${bg};color:${fg};font-size:0.72rem;">${lbl}</span>`;
          })
          .join('')}
      </div>
    `;

    // STEP 1 (internal 3): Enter Sensor Details
    if (stepNum <= 3) {
      const protocols = ['HTTP REST', 'Modbus TCP', 'MQTT', 'OPC-UA', 'RS-485', 'SSE Stream', 'Serial / USB'];
      const protoOpts = protocols
        .map((p) => `<option value="${p}" ${d.protocol === p ? 'selected' : ''}>${p}</option>`)
        .join('');

      openModal(
        `${titlePrefix} — Step 1: Enter Sensor Details`,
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
          <button type="button" class="button button--secondary" onclick="closeModal()">Cancel</button>
          <button type="button" class="button button--primary" onclick="advanceSensorWizardStep(${sensorId ? `'${esc(sensorId)}'` : 'null'}, 3, 4)">Next: Monitoring Points →</button>
        </div>`
      );
      return;
    }

    // STEP 2 (internal 4): Configure Monitoring Points (Parameters, Units, Limits)
    if (stepNum === 4) {
      openModal(
        `${titlePrefix} — Step 2: Configure Monitoring Points`,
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

    // STEP 3 (internal 5): Register Sensor (Confirmation & Optional Custom Name/Notes)
    openModal(
      `${titlePrefix} — Step 3: Register Sensor`,
      `${stepIndicator}
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:0.86rem;margin-bottom:12px;display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        <div><strong>Sensor:</strong> ${esc(d.sensorName)} (${esc(d.sensorCode)})</div>
        <div><strong>Type / Model:</strong> ${esc(d.sensorType)}</div>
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

    const linked = getLinkedStepInfo(s.id);
    const dispStage = linked.processStage || s.processStage || '-';
    const dispLine = linked.manufacturingLine || s.manufacturingLine || '-';
    const dispLoc = linked.stationLocation || s.stationLocation || '-';

    openModal(
      `Sensor Details — ${esc(s.sensorName)}`,
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:0.88rem;">
        <div><strong>Sensor ID:</strong> ${esc(s.sensorCode)}</div>
        <div><strong>Device ID:</strong> ${esc(s.deviceId)}</div>
        <div><strong>Type / Model:</strong> ${esc(s.sensorType)}</div>
        <div><strong>Manufacturer:</strong> ${esc(s.manufacturer || '-')}</div>
        <div><strong>Protocol:</strong> ${esc(s.protocol)}</div>
        <div><strong>Address / Port:</strong> ${esc(s.addressPort || '-')}</div>
        <div><strong>Process Stage:</strong> ${esc(dispStage)}</div>
        <div><strong>Manufacturing Line:</strong> ${esc(dispLine)}</div>
        <div><strong>Station / Location:</strong> ${esc(dispLoc)}</div>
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
    const prevSensor = scSensors.find((x) => x.id === sensorId) || {};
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
      const sInfo = { ...prevSensor, ...updated };
      const isActive = sInfo.connectionStatus === 'Connected' || sInfo.connectionStatus === 'Active';
      const hasSample = sInfo.lastReadingValue !== null && sInfo.lastReadingValue !== undefined && sInfo.lastReadingValue !== '';
      const sampleText = hasSample
        ? `${sInfo.lastReadingValue} ${sInfo.lastReadingUnit || sInfo.measurementUnit || ''}`.trim()
        : 'No sample data received';

      openModal(
        `Connection & Sample Data Test — ${esc(sInfo.sensorName || 'Sensor')}`,
        `<div style="display:flex;flex-direction:column;gap:10px;font-size:0.88rem;">
          <div style="padding:12px 14px;border-radius:10px;border:1.5px solid ${isActive ? '#86efac' : '#fca5a5'};background:${isActive ? '#f0fdf4' : '#fef2f2'};">
            <div style="font-weight:700;color:${isActive ? '#15803d' : '#b91c1c'};margin-bottom:4px;">
              ${isActive ? '✓ Sensor Active — Communication & Sample Data Verified' : '✕ Sensor Inactive — Unable to Fetch Sample Data'}
            </div>
            <div style="font-size:0.82rem;color:#334155;">Tested by connecting to the sensor's configured communication address and checking for live sample data.</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
            <div><strong>Sensor:</strong> ${esc(sInfo.sensorName)} (${esc(sInfo.sensorCode)})</div>
            <div><strong>Status:</strong> ${statusBadgeHtml(sInfo.connectionStatus)}</div>
            <div><strong>Protocol:</strong> ${esc(sInfo.protocol || '-')}</div>
            <div><strong>Address / Port:</strong> <code>${esc(sInfo.addressPort || 'Not configured')}</code></div>
            <div style="grid-column:1/-1;"><strong>Sample Data Received:</strong> ${esc(sampleText)}</div>
            ${!isActive && sInfo.lastError ? `<div style="grid-column:1/-1;color:#b91c1c;"><strong>Error:</strong> ${esc(sInfo.lastError)}</div>` : ''}
          </div>
        </div>
        <div class="form-actions" style="margin-top:14px;justify-content:flex-end;">
          <button type="button" class="button button--primary" onclick="closeModal()">Close</button>
        </div>`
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

  window.openSensorApiSettingsModal = function openSensorApiSettingsModal(sensorId) {
    document.getElementById('modalPanel')?.classList.add('modal--wide');
    const s = scSensors.find((x) => x.id === sensorId);
    if (!s) return;

    const base = getApiBase();
    const ingestUrl = `${base}/api/telemetry/ingest`;
    const cfg = s.apiSettings || {};
    const defaultKey = cfg.apiKey || `sip_${String(s.sensorCode || s.deviceId || 'sensor').toLowerCase().replace(/[^a-z0-9]/g, '')}_${Math.random().toString(36).slice(2, 8)}`;
    const mode = cfg.mode === 'pull' ? 'pull' : 'push';
    const enabled = cfg.enabled !== false;
    const requireApiKey = cfg.requireApiKey === true;
    const pollIntervalSec = cfg.pollIntervalSec || 5;

    const sampleParams = (Array.isArray(s.parameters) && s.parameters.length > 0 ? s.parameters : [{ parameterName: s.measurementParameter || 'Value' }])
      .map((p) => ({ parameter: p.parameterName, value: 0 }));
    const sampleJson = JSON.stringify({
      deviceId: s.deviceId || s.sensorCode || s.id,
      stage: s.processStage || 'Blending',
      parameters: sampleParams,
    }, null, 2);

    openModal(
      `API Settings — ${esc(s.sensorName)} (${esc(s.sensorCode)})`,
      `<div style="display:flex;gap:8px;border-bottom:1px solid #e2e8f0;padding-bottom:10px;margin-bottom:12px;">
        <button type="button" id="scApiTabConfigBtn" class="button button--primary btn-xs" onclick="switchScApiModalTab('config')">1. API &amp; Gateway Config</button>
        <button type="button" id="scApiTabCloudBtn" class="button button--secondary btn-xs" onclick="switchScApiModalTab('cloud', '${esc(s.id)}')">2. Cloud Data View</button>
      </div>
      <div id="scApiTabConfigPane">
      <form id="scSensorApiForm" class="panel-form" style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;flex-wrap:wrap;gap:10px;">
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;cursor:pointer;margin:0;">
            <input type="checkbox" id="scApiEnabled" ${enabled ? 'checked' : ''} />
            Enable Sensor API
          </label>
          <div style="display:flex;align-items:center;gap:8px;">
            <label style="font-size:0.82rem;font-weight:600;margin:0;">Mode:</label>
            <select id="scApiMode" onchange="toggleSensorApiModeFields(this.value)" style="padding:5px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.82rem;">
              <option value="push" ${mode === 'push' ? 'selected' : ''}>Push (Sensor → SIP API)</option>
              <option value="pull" ${mode === 'pull' ? 'selected' : ''}>Pull (SIP → Sensor API)</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label>Per-Sensor API Key (x-api-key)</label>
          <div style="display:flex;gap:6px;align-items:center;">
            <input id="scApiKey" type="text" value="${esc(defaultKey)}" style="flex:1;font-family:monospace;" />
            <button type="button" class="button button--secondary btn-xs" onclick="copySensorApiText('scApiKey')">Copy</button>
            <button type="button" class="button button--secondary btn-xs" onclick="regenerateSensorApiKey('${esc(s.sensorCode || s.deviceId || 'sensor')}')">New Key</button>
          </div>
          <label style="display:flex;align-items:center;gap:8px;margin-top:6px;font-size:0.8rem;color:#334155;cursor:pointer;">
            <input type="checkbox" id="scRequireApiKey" ${requireApiKey ? 'checked' : ''} />
            Require this API Key on telemetry ingest (rejects unauthorized requests with 401)
          </label>
        </div>

        <div id="scApiPushBox" style="display:${mode === 'push' ? 'flex' : 'none'};flex-direction:column;gap:8px;">
          <div class="form-group">
            <label>Push Endpoint URL (POST)</label>
            <div style="display:flex;gap:6px;align-items:center;">
              <input id="scApiPushUrl" type="text" value="${esc(ingestUrl)}" readonly style="flex:1;font-family:monospace;background:#f8fafc;" />
              <button type="button" class="button button--secondary btn-xs" onclick="copySensorApiText('scApiPushUrl')">Copy</button>
            </div>
          </div>
          <div class="form-group">
            <label>Sample JSON Payload for ${esc(s.sensorName)}</label>
            <div style="position:relative;">
              <textarea id="scApiSampleJson" rows="6" readonly style="width:100%;font-family:monospace;font-size:0.78rem;background:#0f172a;color:#e2e8f0;padding:10px;border-radius:8px;border:1px solid #334155;">${esc(sampleJson)}</textarea>
              <button type="button" class="button button--secondary btn-xs" onclick="copySensorApiText('scApiSampleJson')" style="position:absolute;top:8px;right:8px;">Copy JSON</button>
            </div>
          </div>
        </div>

        <div id="scApiPullBox" style="display:${mode === 'pull' ? 'grid' : 'none'};grid-template-columns:2fr 1fr;gap:10px;">
          <div class="form-group">
            <label>External Sensor API URL (GET)</label>
            <input id="scApiEndpointUrl" type="text" placeholder="http://192.168.1.50/api/readings" value="${esc(cfg.endpointUrl || '')}" />
          </div>
          <div class="form-group">
            <label>Poll Interval (sec)</label>
            <input id="scApiPollInterval" type="number" min="1" value="${esc(pollIntervalSec)}" />
          </div>
          <div class="form-group">
            <label>Auth Header Name (Optional)</label>
            <input id="scApiAuthHeaderName" type="text" placeholder="Authorization or x-api-key" value="${esc(cfg.authHeaderName || '')}" />
          </div>
          <div class="form-group">
            <label>Auth Header Value (Optional)</label>
            <input id="scApiAuthHeaderValue" type="text" placeholder="Bearer ..." value="${esc(cfg.authHeaderValue || '')}" />
          </div>
        </div>

        <div style="border-top:1px solid #e2e8f0;padding-top:10px;margin-top:4px;display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.84rem;cursor:pointer;margin:0;">
              <input type="checkbox" id="scCloudSyncEnabled" ${cfg.cloudSyncEnabled !== false ? 'checked' : ''} />
              Per-Sensor Cloud Gateway (Write &amp; Fetch)
            </label>
            <button type="button" class="button button--secondary btn-xs" onclick="syncSensorCloudNow('${esc(s.id)}')">Sync Cloud Now</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div class="form-group">
              <label>Cloud API Key (dsk_...)</label>
              <input id="scCloudApiKey" type="text" placeholder="dsk_... (unique key for this sensor)" value="${esc(cfg.cloudApiKey || '')}" style="font-family:monospace;font-size:0.8rem;" />
            </div>
            <div class="form-group">
              <label>Cloud Table Name</label>
              <input id="scCloudTableName" type="text" placeholder="sip_platform or sensor_table" value="${esc(cfg.cloudTableName || '')}" style="font-family:monospace;font-size:0.8rem;" />
            </div>
          </div>
          <div class="form-group">
            <label>Cloud Samples Endpoint URL</label>
            <input id="scCloudUrl" type="text" placeholder="https://deepspectrum.cloud/deepspectrum/public/api/samples" value="${esc(cfg.cloudUrl || 'https://deepspectrum.cloud/deepspectrum/public/api/samples')}" style="font-family:monospace;font-size:0.8rem;" />
          </div>
        </div>
      </form>
      </div>
      <div id="scApiTabCloudPane" style="display:none;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong style="font-size:0.9rem;color:#0f172a;">Fetched Cloud Data — ${esc(s.sensorName)}</strong>
          <button type="button" class="button button--primary btn-xs" onclick="syncSensorCloudNow('${esc(s.id)}')">Refresh Cloud Data</button>
        </div>
        <div id="scCloudSyncResult" style="font-size:0.8rem;color:#475569;">Click <strong>Refresh Cloud Data</strong> to load readings from this sensor's cloud gateway.</div>
      </div>`,
      'Save API Settings',
      () => saveSensorApiSettings(sensorId)
    );
  };

  window.switchScApiModalTab = function switchScApiModalTab(tab, sensorId) {
    const cfgPane = document.getElementById('scApiTabConfigPane');
    const cldPane = document.getElementById('scApiTabCloudPane');
    const cfgBtn = document.getElementById('scApiTabConfigBtn');
    const cldBtn = document.getElementById('scApiTabCloudBtn');
    const isCloud = tab === 'cloud';
    if (cfgPane) cfgPane.style.display = isCloud ? 'none' : 'block';
    if (cldPane) cldPane.style.display = isCloud ? 'flex' : 'none';
    if (cfgBtn) cfgBtn.className = `button ${isCloud ? 'button--secondary' : 'button--primary'} btn-xs`;
    if (cldBtn) cldBtn.className = `button ${isCloud ? 'button--primary' : 'button--secondary'} btn-xs`;
    if (isCloud && sensorId && scCloudSyncedSamples.length === 0) {
      syncSensorCloudNow(sensorId);
    }
  };

  window.toggleSensorApiModeFields = function toggleSensorApiModeFields(mode) {
    const pushBox = document.getElementById('scApiPushBox');
    const pullBox = document.getElementById('scApiPullBox');
    if (pushBox) pushBox.style.display = mode === 'push' ? 'flex' : 'none';
    if (pullBox) pullBox.style.display = mode === 'pull' ? 'grid' : 'none';
  };

  window.regenerateSensorApiKey = function regenerateSensorApiKey(prefix) {
    const inp = document.getElementById('scApiKey');
    if (!inp) return;
    const clean = String(prefix || 'sensor').toLowerCase().replace(/[^a-z0-9]/g, '');
    inp.value = `sip_${clean}_${Math.random().toString(36).slice(2, 10)}`;
  };

  window.copySensorApiText = function copySensorApiText(elId) {
    const el = document.getElementById(elId);
    if (!el) return;
    navigator.clipboard?.writeText(el.value || '').catch(() => {});
  };

  let scCloudSyncedSamples = [];
  let scCloudViewMode = 'table';

  window.setScCloudViewMode = function setScCloudViewMode(mode) {
    scCloudViewMode = mode === 'graph' ? 'graph' : 'table';
    const tBtn = document.getElementById('scCloudModeTableBtn');
    const gBtn = document.getElementById('scCloudModeGraphBtn');
    if (tBtn) tBtn.className = `button ${scCloudViewMode === 'table' ? 'button--primary' : 'button--secondary'} btn-xs`;
    if (gBtn) gBtn.className = `button ${scCloudViewMode === 'graph' ? 'button--primary' : 'button--secondary'} btn-xs`;
    renderScCloudSamplesTable();
  };

  function getFilteredScCloudSamples() {
    const fromVal = (document.getElementById('scCloudDateFrom')?.value || '').trim();
    const toVal = (document.getElementById('scCloudDateTo')?.value || '').trim();
    const getDayKey = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    return scCloudSyncedSamples.filter((sp) => {
      const dk = getDayKey(sp);
      if (fromVal && (dk === 'Undated' || dk < fromVal)) return false;
      if (toVal && (dk === 'Undated' || dk > toVal)) return false;
      return true;
    });
  }

  window.renderScCloudSamplesTable = function renderScCloudSamplesTable() {
    const tableBox = document.getElementById('scCloudSyncTableBox');
    if (!tableBox) return;
    const getDayKey = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };

    const filtered = getFilteredScCloudSamples();
    if (filtered.length === 0) {
      tableBox.innerHTML = '<div style="color:#64748b;font-size:0.8rem;padding:14px;text-align:center;border:1px dashed #cbd5e1;border-radius:8px;">No samples found for this date range.</div>';
      return;
    }

    if (scCloudViewMode === 'graph') {
      const sortedAsc = filtered.slice().reverse();
      const paramSeries = new Map();
      sortedAsc.forEach((sp) => {
        const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
        const tsRaw = sp.captured_at || '';
        const d = tsRaw ? new Date(String(tsRaw).replace(' ', 'T') + (String(tsRaw).includes('Z') ? '' : 'Z')) : null;
        const tsLabel = (d && !isNaN(d.getTime())) ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-';
        Object.entries(vals).forEach(([k, v]) => {
          if (['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) || k.endsWith('_status')) return;
          if (k === 'Temperature' && vals.ChipTemp !== undefined) return;
          const num = Number(v);
          if (!Number.isFinite(num)) return;
          if (!paramSeries.has(k)) paramSeries.set(k, []);
          paramSeries.get(k).push({ v: num, ts: tsLabel, status: vals[`${k}_status`] || 'PASS' });
        });
      });

      const curvesHtml = Array.from(paramSeries.entries()).map(([pName, pts]) => {
        const slicePts = pts.slice(-80);
        const vals = slicePts.map((p) => p.v);
        const minV = Math.min(...vals);
        const maxV = Math.max(...vals);
        const avgV = vals.reduce((a, b) => a + b, 0) / vals.length;
        const pad = Math.max(0.5, (maxV - minV) * 0.15);
        const yMin = Math.floor((minV - pad) * 10) / 10;
        const yMax = Math.ceil((maxV + pad) * 10) / 10;
        const ySpan = Math.max(0.1, yMax - yMin);
        const cw = 580, ch = 140, pL = 44, pR = 14, pT = 12, pB = 26, pw = cw - pL - pR, ph = ch - pT - pB;

        const coords = slicePts.map((p, i) => {
          const x = pL + (slicePts.length === 1 ? pw / 2 : (i / (slicePts.length - 1)) * pw);
          const y = pT + ph - ((p.v - yMin) / ySpan) * ph;
          const col = p.status === 'CRITICAL' ? '#ef4444' : (p.status === 'WARNING' ? '#f59e0b' : '#10b981');
          return { x, y, v: p.v, ts: p.ts, col, status: p.status };
        });
        const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
        const tickIdx = coords.length <= 1 ? [0] : [0, Math.floor((coords.length - 1) / 2), coords.length - 1];
        const xTicks = Array.from(new Set(tickIdx)).map((idx) => {
          const c = coords[idx];
          if (!c) return '';
          const anchor = idx === 0 ? 'start' : (idx === coords.length - 1 ? 'end' : 'middle');
          return `<text x="${c.x.toFixed(1)}" y="${pT + ph + 14}" text-anchor="${anchor}" font-size="8.5" fill="#475569">${esc(c.ts)}</text>`;
        }).join('');

        return `
          <div style="padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
              <strong style="font-size:0.86rem;color:#0f172a;">${esc(pName)}</strong>
              <span style="font-size:0.74rem;color:#475569;">${pts.length} pts &bull; Min: ${minV.toFixed(2)} &bull; Avg: ${avgV.toFixed(2)} &bull; Max: ${maxV.toFixed(2)}</span>
            </div>
            <svg viewBox="0 0 ${cw} ${ch}" style="width:100%;height:130px;display:block;background:#fff;border-radius:6px;border:1px solid #e2e8f0;">
              <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ph}" stroke="#cbd5e1" stroke-width="1"/>
              <line x1="${pL}" y1="${pT + ph}" x2="${cw - pR}" y2="${pT + ph}" stroke="#cbd5e1" stroke-width="1"/>
              <text x="${pL - 5}" y="${pT + 8}" text-anchor="end" font-size="8.5" fill="#64748b">${yMax}</text>
              <text x="${pL - 5}" y="${pT + ph}" text-anchor="end" font-size="8.5" fill="#64748b">${yMin}</text>
              ${xTicks}
              ${pathD ? `<path d="${pathD}" fill="none" stroke="#2563eb" stroke-width="1.8"/>` : ''}
              ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.2" fill="${c.col}" stroke="#fff" stroke-width="0.8"><title>${esc(pName)}: ${c.v} (${esc(c.status)}) at ${esc(c.ts)}</title></circle>`).join('')}
            </svg>
          </div>
        `;
      }).join('');

      tableBox.innerHTML = `
        <div style="max-height:360px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;">
          ${curvesHtml || '<div style="color:#64748b;font-size:0.8rem;">No numeric parameters to graph.</div>'}
        </div>
      `;
      return;
    }

    const latest50 = filtered.slice(0, 50);
    const older = filtered.slice(50);

    const byDay = new Map();
    latest50.forEach((sp) => {
      const k = getDayKey(sp);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(sp);
    });

    const rowsHtml = Array.from(byDay.entries()).map(([dayKey, dayRows]) => {
      const dayHdr = `
        <tr style="background:#f8fafc;">
          <td colspan="4" style="padding:5px 8px;font-weight:700;font-size:0.74rem;color:#334155;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">
            📅 ${esc(dayKey)} (${dayRows.length} reading${dayRows.length === 1 ? '' : 's'})
          </td>
        </tr>
      `;
      const dayBody = dayRows.map((sp) => {
        const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
        const paramText = Object.entries(vals)
          .filter(([k]) => !['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) && !k.endsWith('_status'))
          .map(([k, v]) => `<strong>${esc(k)}</strong>: ${esc(typeof v === 'number' ? Number(v.toFixed(2)) : v)}`)
          .join(' &bull; ');
        return `
          <tr>
            <td style="padding:5px 8px;font-family:monospace;">#${esc(sp.id)}</td>
            <td style="padding:5px 8px;">${esc(sp.sample_name)}</td>
            <td style="padding:5px 8px;">${paramText || '-'}</td>
            <td style="padding:5px 8px;font-family:monospace;">${esc(sp.captured_at)}</td>
          </tr>
        `;
      }).join('');
      return dayHdr + dayBody;
    }).join('');

    tableBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
        <span style="font-size:0.75rem;color:#475569;font-weight:600;">Showing ${latest50.length} of ${filtered.length}</span>
        ${older.length > 0 ? `<button type="button" class="button button--secondary btn-xs" onclick="openScCloudOlderModal()">Show List (${older.length} Older)</button>` : ''}
      </div>
      <div style="max-height:340px;overflow:auto;border:1px solid #cbd5e1;border-radius:8px;background:#fff;">
        <table class="data-table" style="width:100%;font-size:0.75rem;border-collapse:collapse;">
          <thead style="position:sticky;top:0;background:#f1f5f9;">
            <tr>
              <th style="padding:5px 8px;text-align:left;">ID</th>
              <th style="padding:5px 8px;text-align:left;">Sample</th>
              <th style="padding:5px 8px;text-align:left;">Parameters</th>
              <th style="padding:5px 8px;text-align:left;">Captured</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  };

  window.clearScCloudDateFilter = function clearScCloudDateFilter() {
    const f = document.getElementById('scCloudDateFrom');
    const t = document.getElementById('scCloudDateTo');
    if (f) f.value = '';
    if (t) t.value = '';
    renderScCloudSamplesTable();
  };

  window.openScCloudOlderModal = function openScCloudOlderModal() {
    const getDayKey = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    const filtered = getFilteredScCloudSamples();
    const older = filtered.slice(50);
    if (older.length === 0 || typeof openModal !== 'function') return;

    const byDay = new Map();
    older.forEach((sp) => {
      const k = getDayKey(sp);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(sp);
    });
    const rowsHtml = Array.from(byDay.entries()).map(([dayKey, dayRows]) => {
      const hdr = `<tr style="background:#f8fafc;"><td colspan="4" style="padding:6px 10px;font-weight:700;font-size:0.78rem;color:#334155;">📅 ${esc(dayKey)} (${dayRows.length})</td></tr>`;
      const body = dayRows.map((sp) => {
        const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
        const paramText = Object.entries(vals)
          .filter(([k]) => !['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) && !k.endsWith('_status'))
          .map(([k, v]) => `<strong>${esc(k)}</strong>: ${esc(typeof v === 'number' ? Number(v.toFixed(2)) : v)}`)
          .join(' &bull; ');
        return `<tr><td style="padding:6px 10px;font-family:monospace;">#${esc(sp.id)}</td><td style="padding:6px 10px;">${esc(sp.sample_name)}</td><td style="padding:6px 10px;">${paramText || '-'}</td><td style="padding:6px 10px;font-family:monospace;">${esc(sp.captured_at)}</td></tr>`;
      }).join('');
      return hdr + body;
    }).join('');

    openModal(
      `Previous Cloud Readings (${older.length} Older)`,
      `<div style="max-height:60vh;overflow:auto;border:1px solid #cbd5e1;border-radius:8px;">
        <table class="data-table" style="width:100%;font-size:0.8rem;border-collapse:collapse;">
          <thead style="position:sticky;top:0;background:#f1f5f9;">
            <tr><th style="padding:6px 10px;text-align:left;">ID</th><th style="padding:6px 10px;text-align:left;">Sample</th><th style="padding:6px 10px;text-align:left;">Parameters</th><th style="padding:6px 10px;text-align:left;">Captured</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`,
      'Close',
      () => closeModal()
    );
  };

  window.syncSensorCloudNow = async function syncSensorCloudNow(sensorId) {
    switchScApiModalTab('cloud');
    const out = document.getElementById('scCloudSyncResult');
    if (out) out.innerHTML = '<span style="color:#475569;">Syncing from sensor cloud gateway...</span>';
    try {
      const base = getApiBase();
      const cloudApiKey = document.getElementById('scCloudApiKey')?.value.trim() || '';
      const cloudUrl = document.getElementById('scCloudUrl')?.value.trim() || '';
      const cloudTableName = document.getElementById('scCloudTableName')?.value.trim() || '';
      const res = await fetch(`${base}/api/cloud/deepspectrum/sync?sensorId=${encodeURIComponent(sensorId)}&limit=200`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloudApiKey, cloudUrl, cloudTableName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!out) return;
      if (!res.ok) {
        out.innerHTML = `<span style="color:#dc2626;">${esc(data.error || `Sync failed (HTTP ${res.status}). Restart backend if needed.`)}</span>`;
        return;
      }
      scCloudSyncedSamples = Array.isArray(data.previewSamples) ? data.previewSamples : [];
      out.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <span style="color:#059669;font-weight:700;">Synced ${data.synced || 0} new reading(s) (${data.totalCloudSamples || 0} total in cloud).</span>
          <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <label style="font-size:0.74rem;font-weight:600;color:#475569;margin:0;white-space:nowrap;">From</label>
            <input type="date" id="scCloudDateFrom" onchange="renderScCloudSamplesTable()" style="width:130px;display:inline-block;padding:3px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;" />
            <label style="font-size:0.74rem;font-weight:600;color:#475569;margin:0;white-space:nowrap;">To</label>
            <input type="date" id="scCloudDateTo" onchange="renderScCloudSamplesTable()" style="width:130px;display:inline-block;padding:3px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;" />
            <button type="button" class="button button--secondary btn-xs" onclick="clearScCloudDateFilter()">All</button>
            <button type="button" id="scCloudModeTableBtn" class="button ${scCloudViewMode === 'table' ? 'button--primary' : 'button--secondary'} btn-xs" onclick="setScCloudViewMode('table')">Table</button>
            <button type="button" id="scCloudModeGraphBtn" class="button ${scCloudViewMode === 'graph' ? 'button--primary' : 'button--secondary'} btn-xs" onclick="setScCloudViewMode('graph')">Graph</button>
          </div>
        </div>
        <div id="scCloudSyncTableBox"></div>
      `;
      renderScCloudSamplesTable();
    } catch (e) {
      if (out) {
        out.innerHTML = `<span style="color:#dc2626;">Sync failed: ${esc(e.message)}</span>`;
      }
    }
  };

  async function saveSensorApiSettings(sensorId) {
    const base = getApiBase();
    const payload = {
      enabled: Boolean(document.getElementById('scApiEnabled')?.checked),
      mode: document.getElementById('scApiMode')?.value || 'push',
      apiKey: document.getElementById('scApiKey')?.value.trim() || '',
      requireApiKey: Boolean(document.getElementById('scRequireApiKey')?.checked),
      endpointUrl: document.getElementById('scApiEndpointUrl')?.value.trim() || '',
      pollIntervalSec: parseInt(document.getElementById('scApiPollInterval')?.value || '5', 10) || 5,
      authHeaderName: document.getElementById('scApiAuthHeaderName')?.value.trim() || '',
      authHeaderValue: document.getElementById('scApiAuthHeaderValue')?.value.trim() || '',
      cloudSyncEnabled: Boolean(document.getElementById('scCloudSyncEnabled')?.checked),
      cloudApiKey: document.getElementById('scCloudApiKey')?.value.trim() || '',
      cloudTableName: document.getElementById('scCloudTableName')?.value.trim() || '',
      cloudUrl: document.getElementById('scCloudUrl')?.value.trim() || '',
    };

    const res = await fetch(`${base}/api/sensor-master/${encodeURIComponent(sensorId)}/api-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || 'Failed to save API settings.');
      return;
    }
    await loadAllData();
    openSensorDetailPopup(sensorId);
  }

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
      minLimit: '',
      maxLimit: '',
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
        <div class="form-group">
          <label>Min Limit</label>
          <input id="scMMin" type="number" step="any" placeholder="Optional" value="${d.minLimit !== null && d.minLimit !== undefined ? esc(d.minLimit) : ''}" />
        </div>
        <div class="form-group">
          <label>Max Limit</label>
          <input id="scMMax" type="number" step="any" placeholder="Optional" value="${d.maxLimit !== null && d.maxLimit !== undefined ? esc(d.maxLimit) : ''}" />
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
    const minVal = document.getElementById('scMMin')?.value.trim();
    const maxVal = document.getElementById('scMMax')?.value.trim();
    const minLimit = minVal !== '' && minVal !== undefined ? Number(minVal) : null;
    const maxLimit = maxVal !== '' && maxVal !== undefined ? Number(maxVal) : null;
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
      body: JSON.stringify({ parameterName, unit, stepId, inputType, entryFrequency, isRequired, minLimit, maxLimit, description }),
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
