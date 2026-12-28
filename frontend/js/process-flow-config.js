// ============================================================================
// Process Flow Management & Process Step Configuration Controller
// Hierarchy: Medicine -> Raw Material Combination -> Process Flow -> Sequential Steps -> Assigned Raw Materials
// ============================================================================

(function () {
  let pfMedicines = [];
  let pfFlows = [];
  let pfSensors = [];
  let selectedMedicinePk = '';
  let selectedComboRmIds = [];
  let filterByCombo = false;
  let activeFlowId = '';
  let draftSteps = [];
  let hasUnsavedStepChanges = false;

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

  function showPfNotice(message, isError = false) {
    const existing = document.getElementById('pfStatusBanner');
    if (existing) existing.remove();
    const host = document.getElementById('processFlowConfigPanel');
    if (!host) return;
    const banner = document.createElement('div');
    banner.id = 'pfStatusBanner';
    banner.className = isError ? 'pf-banner pf-banner--error' : 'pf-banner pf-banner--success';
    banner.textContent = message;
    host.prepend(banner);
    setTimeout(() => {
      if (banner.parentNode) banner.remove();
    }, 4000);
  }

  function getSelectedMedicine() {
    return pfMedicines.find((m) => m.id === selectedMedicinePk) || null;
  }

  function getActiveFlow() {
    return pfFlows.find((f) => f.id === activeFlowId) || null;
  }

  function getRawMaterialMap(med) {
    const map = new Map();
    if (med && Array.isArray(med.rawMaterials)) {
      med.rawMaterials.forEach((rm) => map.set(rm.id, rm));
    }
    return map;
  }

  function comboKey(ids) {
    return (ids || []).slice().sort().join('|');
  }

  window.switchWorkflowStudioMode = function switchWorkflowStudioMode(mode) {
    const configPanel = document.getElementById('processFlowConfigPanel');
    const execPanel = document.getElementById('batchExecutionStudioPanel');
    const tabConfig = document.getElementById('tabProcessFlowConfig');
    const tabExec = document.getElementById('tabBatchExecution');
    if (!configPanel || !execPanel) return;

    if (mode === 'execution') {
      configPanel.classList.add('hidden');
      execPanel.classList.remove('hidden');
      tabConfig?.classList.remove('active');
      tabExec?.classList.add('active');
    } else {
      execPanel.classList.add('hidden');
      configPanel.classList.remove('hidden');
      tabExec?.classList.remove('active');
      tabConfig?.classList.add('active');
    }
  };

  async function loadMedicinesAndFlows() {
    const base = getApiBase();
    try {
      const [medRes, flowRes, sensRes] = await Promise.all([
        fetch(`${base}/api/medicines`),
        fetch(`${base}/api/process-flows`),
        fetch(`${base}/api/sensor-master`),
      ]);
      pfMedicines = medRes.ok ? await medRes.json() : [];
      pfFlows = flowRes.ok ? await flowRes.json() : [];
      pfSensors = sensRes.ok ? await sensRes.json() : [];
      if (!Array.isArray(pfMedicines)) pfMedicines = [];
      if (!Array.isArray(pfFlows)) pfFlows = [];
      if (!Array.isArray(pfSensors)) pfSensors = [];
    } catch (err) {
      console.error('Failed loading medicines/process flows:', err);
      pfMedicines = [];
      pfFlows = [];
      pfSensors = [];
    }

    if (pfMedicines.length > 0 && !pfMedicines.some((m) => m.id === selectedMedicinePk)) {
      selectedMedicinePk = pfMedicines[0].id;
      const med = getSelectedMedicine();
      selectedComboRmIds = med && Array.isArray(med.rawMaterials) ? med.rawMaterials.map((r) => r.id) : [];
    } else if (pfMedicines.length === 0) {
      selectedMedicinePk = '';
      selectedComboRmIds = [];
    }

    renderMedicineSelector();
    renderMedicineRawMaterials();
    renderFlowsList();
    syncActiveFlowWorkspace();
  }

  function renderMedicineSelector() {
    const select = document.getElementById('pfMedicineSelect');
    const metaEl = document.getElementById('pfMedicineMeta');
    if (!select) return;

    if (pfMedicines.length === 0) {
      select.innerHTML = '<option value="">No registered medicines found</option>';
      if (metaEl) {
        metaEl.innerHTML = `<span style="color:#64748b;font-size:0.86rem;">Register a medicine first on <a href="batches.html">Medicine &amp; Batch Entry</a>.</span>`;
      }
      return;
    }

    select.innerHTML = pfMedicines
      .map(
        (m) =>
          `<option value="${esc(m.id)}" ${m.id === selectedMedicinePk ? 'selected' : ''}>${esc(m.medicineName)} (${esc(m.medicineId)})${m.strength ? ` - ${esc(m.strength)}` : ''}</option>`
      )
      .join('');

    const med = getSelectedMedicine();
    if (metaEl && med) {
      metaEl.innerHTML = `
        <span class="medicine-id-pill">${esc(med.medicineId)}</span>
        ${med.category ? `<span class="medicine-id-pill">${esc(med.category)}</span>` : ''}
        ${med.strength ? `<span class="medicine-id-pill">${esc(med.strength)}</span>` : ''}
      `;
    }
  }

  function renderMedicineRawMaterials() {
    const box = document.getElementById('pfMedicineRawMaterialsBox');
    if (!box) return;
    const med = getSelectedMedicine();
    if (!med) {
      box.innerHTML = '';
      return;
    }
    const rms = med.rawMaterials || [];
    if (rms.length === 0) {
      box.innerHTML = `<div class="pf-empty-inline">No raw materials registered for <strong>${esc(med.medicineName)}</strong> yet. Add raw materials on <a href="batches.html">Medicine &amp; Batch Entry</a> before creating a process flow.</div>`;
      return;
    }

    const selectedSet = new Set(selectedComboRmIds);
    box.innerHTML = rms
      .map(
        (rm) => `
          <label class="pf-rm-chip" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
            <input type="checkbox" value="${esc(rm.id)}" ${selectedSet.has(rm.id) ? 'checked' : ''} onchange="onPfSectionComboChange(this)" />
            <span>${esc(rm.materialName)}</span>
          </label>
        `
      )
      .join('');
  }

  window.onPfSectionComboChange = function onPfSectionComboChange(checkbox) {
    const id = checkbox.value;
    if (checkbox.checked) {
      if (!selectedComboRmIds.includes(id)) selectedComboRmIds.push(id);
    } else {
      selectedComboRmIds = selectedComboRmIds.filter((x) => x !== id);
    }
    renderMedicineRawMaterials();
    renderFlowsList();
  };

  window.onPfFilterComboToggle = function onPfFilterComboToggle(checked) {
    filterByCombo = Boolean(checked);
    renderFlowsList();
  };

  window.onPfMedicineChange = function onPfMedicineChange(medicinePk) {
    if (
      hasUnsavedStepChanges &&
      !confirm('You have unsaved step changes in the current process flow. Switch medicine anyway?')
    ) {
      const select = document.getElementById('pfMedicineSelect');
      if (select) select.value = selectedMedicinePk;
      return;
    }
    selectedMedicinePk = medicinePk;
    const med = getSelectedMedicine();
    selectedComboRmIds = med && Array.isArray(med.rawMaterials) ? med.rawMaterials.map((r) => r.id) : [];
    filterByCombo = false;
    activeFlowId = '';
    draftSteps = [];
    hasUnsavedStepChanges = false;
    renderMedicineSelector();
    renderMedicineRawMaterials();
    renderFlowsList();
    syncActiveFlowWorkspace();
  };

  function renderFlowsList() {
    const grid = document.getElementById('pfFlowsGrid');
    const badge = document.getElementById('pfFlowCountBadge');
    if (!grid) return;

    const med = getSelectedMedicine();
    let medFlows = pfFlows.filter((f) => f.medicinePk === selectedMedicinePk);
    if (filterByCombo) {
      const targetKey = comboKey(selectedComboRmIds);
      medFlows = medFlows.filter((f) => comboKey(f.selectedRawMaterialIds) === targetKey);
    }
    if (badge) badge.textContent = String(medFlows.length);

    if (!med) {
      grid.innerHTML = '<div class="pf-empty-card">Select or register a medicine to manage its process flows.</div>';
      return;
    }

    if (medFlows.length === 0) {
      grid.innerHTML = `
        <div class="pf-empty-card">
          <div style="font-weight:700;color:#0f172a;margin-bottom:4px;">No process flows found for ${esc(med.medicineName)}${filterByCombo ? ' matching this raw material combination' : ''}</div>
          <div style="color:#64748b;font-size:0.88rem;margin-bottom:12px;">Click <strong>+ Create Process Flow</strong> to create an independent process flow for the selected combination.</div>
          <button type="button" class="button button--primary btn-xs" onclick="openCreateProcessFlowModal()">+ Create Process Flow</button>
        </div>
      `;
      return;
    }

    const rmMap = getRawMaterialMap(med);
    grid.innerHTML = medFlows
      .map((flow) => {
        const isActive = flow.id === activeFlowId;
        const stepCount = (flow.steps || []).length;
        const statusLabel = stepCount > 0 ? 'Configured' : 'Draft';
        const statusCls = stepCount > 0 ? 'sc-status--connected' : 'sc-status--untested';
        const createdText = flow.createdAt ? new Date(flow.createdAt).toLocaleDateString() : '-';
        const rmNames = (flow.selectedRawMaterialIds || [])
          .map((id) => rmMap.get(id))
          .filter(Boolean)
          .map((rm) => `<span class="pf-rm-chip pf-rm-chip--small">${esc(rm.materialName)}</span>`)
          .join('');

        const rmText = (flow.selectedRawMaterialIds || [])
          .map((id) => rmMap.get(id))
          .filter(Boolean)
          .map((rm) => rm.materialName)
          .join(' + ');

        return `
          <div class="medicine-compact-box ${isActive ? 'sc-step-card--active' : ''}" style="cursor:pointer;" onclick="selectProcessFlow('${esc(flow.id)}')">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                <div class="medicine-compact-name">${esc(flow.flowName)}</div>
                <div class="medicine-actions" onclick="event.stopPropagation()">
                  <button type="button" class="table-action-button" title="Edit Flow" onclick="openCreateProcessFlowModal('${esc(flow.id)}')">&#9998;</button>
                  <button type="button" class="table-action-button danger" title="Delete Flow" onclick="deleteProcessFlow('${esc(flow.id)}')">&#128465;</button>
                </div>
              </div>
              <div class="medicine-compact-sub">${flow.flowCode ? `${esc(flow.flowCode)} • ` : ''}${stepCount} Step${stepCount !== 1 ? 's' : ''}</div>
            </div>
            <div class="medicine-compact-counts">
              ${esc(rmText || 'No materials')}
            </div>
          </div>
        `;
      })
      .join('');
  }

  window.selectProcessFlow = function selectProcessFlow(flowId) {
    if (activeFlowId === flowId) {
      closeProcessFlowWorkspace();
      return;
    }
    if (
      activeFlowId &&
      activeFlowId !== flowId &&
      hasUnsavedStepChanges &&
      !confirm('Discard unsaved step changes on the current process flow?')
    ) {
      return;
    }
    activeFlowId = flowId;
    const flow = getActiveFlow();
    draftSteps = flow && Array.isArray(flow.steps) ? JSON.parse(JSON.stringify(flow.steps)) : [];
    hasUnsavedStepChanges = false;
    renderFlowsList();
    syncActiveFlowWorkspace();
  };

  window.closeProcessFlowWorkspace = function closeProcessFlowWorkspace() {
    if (
      hasUnsavedStepChanges &&
      !confirm('Discard unsaved step changes on the current process flow?')
    ) {
      return;
    }
    activeFlowId = '';
    draftSteps = [];
    hasUnsavedStepChanges = false;
    renderFlowsList();
    syncActiveFlowWorkspace();
  };

  function syncActiveFlowWorkspace() {
    const ws = document.getElementById('pfStepConfigWorkspace');
    if (!ws) return;
    const med = getSelectedMedicine();
    const flow = getActiveFlow();

    if (!med || !flow || flow.medicinePk !== med.id) {
      ws.classList.add('hidden');
      ws.innerHTML = '';
      return;
    }

    ws.classList.remove('hidden');
    const rmMap = getRawMaterialMap(med);
    const flowRmChips = (flow.selectedRawMaterialIds || [])
      .map((id) => rmMap.get(id))
      .filter(Boolean)
      .map((rm) => `<span class="pf-rm-chip pf-rm-chip--small">${esc(rm.materialName)}</span>`)
      .join('');

    const uniqueAssignedRmIds = new Set();
    draftSteps.forEach((s) => (s.assignedRawMaterialIds || []).forEach((id) => uniqueAssignedRmIds.add(id)));
    const allStepsHaveMaterials =
      draftSteps.length > 0 && draftSteps.every((s) => (s.assignedRawMaterialIds || []).length > 0);
    const completionStatus =
      draftSteps.length === 0 ? 'No Steps' : allStepsHaveMaterials ? 'Complete' : 'Steps Configured';

    const stepsHtml =
      draftSteps.length === 0
        ? `<div class="pf-empty-card" style="margin-top:12px;">No steps yet. Click <strong>+ Add Step</strong> to build the pipeline.</div>`
        : `<div class="scada-pipeline">
            ${draftSteps
              .map((step, idx) => {
                const assignedList = (step.assignedRawMaterialIds || [])
                  .map((id) => rmMap.get(id))
                  .filter(Boolean);
                const assignedBadges = assignedList
                  .map((rm) => `<span class="pf-rm-chip pf-rm-chip--small">${esc(rm.materialName)}</span>`)
                  .join('');
                const sensorCount = (step.integratedSensorIds || []).length;
                const metaParts = [];
                if (step.manufacturingLine) metaParts.push(step.manufacturingLine);
                if (step.stationLocation) metaParts.push(step.stationLocation);
                if (sensorCount > 0) metaParts.push(`${sensorCount} Sensor${sensorCount !== 1 ? 's' : ''}`);
                if (step.qualityChecks) metaParts.push(step.qualityCheckedBy ? `QC (${step.qualityCheckedBy})` : 'QC');
                const qcRes = step.qualityResult || 'Pending';
                const qcColor = qcRes === 'Pass' ? '#16a34a' : qcRes === 'Fail' ? '#dc2626' : '#64748b';
                const qcPill = `<span style="font-size:0.7rem;font-weight:600;color:${qcColor};background:${qcColor}14;padding:1px 6px;border-radius:999px;">QC: ${esc(qcRes)}</span>`;
                const appPill = step.manualApproved
                  ? `<span style="font-size:0.7rem;font-weight:600;color:#16a34a;background:#f0fdf4;border:1px solid #bbf7d0;padding:1px 6px;border-radius:999px;">Approved</span>`
                  : `<span style="font-size:0.7rem;font-weight:600;color:#b45309;background:#fffbeb;border:1px solid #fde68a;padding:1px 6px;border-radius:999px;">Unapproved</span>`;
                const isReady = assignedList.length > 0 || sensorCount > 0 || Boolean(step.qualityChecks);

                return `
                  <div class="scada-node-wrap">
                    <div class="scada-node ${isReady ? 'scada-node--ready' : ''}" onclick="openStepConfigModal(${idx})">
                      <div class="scada-node-top">
                        <span class="scada-node-num">${String(idx + 1).padStart(2, '0')}</span>
                        <span class="scada-dot ${isReady ? 'scada-dot--ok' : 'scada-dot--idle'}" title="${isReady ? 'Configured' : 'Pending'}"></span>
                        <div class="scada-node-actions" onclick="event.stopPropagation()">
                          <button type="button" class="scada-icon-btn" title="Move Left" ${idx === 0 ? 'disabled' : ''} onclick="movePfStep(${idx}, -1)">&#8592;</button>
                          <button type="button" class="scada-icon-btn" title="Move Right" ${idx === draftSteps.length - 1 ? 'disabled' : ''} onclick="movePfStep(${idx}, 1)">&#8594;</button>
                          <button type="button" class="scada-icon-btn scada-icon-btn--del" title="Remove" onclick="removePfStep(${idx})">&#10005;</button>
                        </div>
                      </div>
                      <div class="scada-node-title">${esc(step.stepName)}</div>
                      ${metaParts.length > 0 ? `<div class="scada-node-meta">${esc(metaParts.join(' • '))}</div>` : ''}
                      <div class="scada-node-footer">
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">${qcPill}${appPill}</div>
                        <div class="scada-node-rms">${assignedBadges || '<span style="color:#64748b;font-size:0.75rem;font-weight:500;">Configure step &rarr;</span>'}</div>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>`;

    ws.innerHTML = `
      <div class="pf-workspace-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="button button--secondary btn-xs" onclick="closeProcessFlowWorkspace()">← Flows</button>
            <h4 style="margin:0;font-size:1.05rem;color:#0f172a;">${esc(flow.flowName)}</h4>
            ${flow.flowCode ? `<span class="medicine-id-pill">${esc(flow.flowCode)}</span>` : ''}
            <span class="sc-status-badge ${draftSteps.length > 0 ? 'sc-status--connected' : 'sc-status--untested'}">${esc(completionStatus)}</span>
          </div>
          <div style="font-size:0.8rem;color:#64748b;margin-top:6px;">
            ${esc(med.medicineName)} • ${draftSteps.length} Steps • ${uniqueAssignedRmIds.size} Assigned RMs
          </div>
        </div>
        <div class="medicine-actions">
          <button type="button" class="button button--secondary btn-xs" onclick="openStepConfigModal(null)">+ Add Step</button>
          ${hasUnsavedStepChanges ? '<button type="button" class="button button--secondary btn-xs" onclick="discardPfStepChanges()">Cancel</button>' : ''}
          <button type="button" class="button button--primary btn-xs" onclick="saveCompleteProcessWorkflow()">Save Workflow</button>
        </div>
      </div>

      ${hasUnsavedStepChanges ? '<div class="pf-unsaved-bar">Unsaved changes — click <strong>Save Workflow</strong> to persist.</div>' : ''}
      ${stepsHtml}
    `;
  }

  function getPredefinedTemplates() {
    if (typeof BUILTIN_WORKFLOW_TEMPLATES !== 'undefined' && Array.isArray(BUILTIN_WORKFLOW_TEMPLATES)) {
      return BUILTIN_WORKFLOW_TEMPLATES;
    }
    return [];
  }

  // --- Create / Edit Process Flow Modal ---
  window.openCreateProcessFlowModal = function openCreateProcessFlowModal(flowId = null) {
    const med = getSelectedMedicine();
    if (!med) {
      alert('Please register or select a medicine first.');
      return;
    }
    const rms = med.rawMaterials || [];
    if (rms.length === 0) {
      alert(`Please add at least one raw material to ${med.medicineName} before creating a process flow.`);
      return;
    }

    const existing = flowId ? pfFlows.find((f) => f.id === flowId) : null;
    const preselectedIds = existing
      ? existing.selectedRawMaterialIds || []
      : selectedComboRmIds.length > 0
      ? selectedComboRmIds
      : rms.map((r) => r.id);
    const selectedSet = new Set(preselectedIds);
    const suggestedCode = existing ? existing.flowCode || '' : `PF-${med.medicineId}-${pfFlows.filter((f) => f.medicinePk === med.id).length + 1}`;

    const rmCheckboxes = rms
      .map(
        (rm) => `
          <label class="pf-checkbox-item">
            <input type="checkbox" name="pfRmCombo" value="${esc(rm.id)}" ${selectedSet.has(rm.id) ? 'checked' : ''} />
            <span><strong>${esc(rm.materialName)}</strong>${rm.specification ? ` (${esc(rm.specification)})` : ''}${rm.quantityPerBatch ? ` — ${esc(rm.quantityPerBatch)}` : ''}</span>
          </label>
        `
      )
      .join('');

    const templates = getPredefinedTemplates();
    const templateOptions = !existing
      ? [
          '<option value="">-- Custom Process Flow (Start Empty) --</option>',
          ...templates.map(
            (t) => `<option value="${esc(t.id)}">${esc(t.name)} (${(t.stages || []).length} steps)</option>`
          ),
        ].join('')
      : '';

    openModal(
      existing ? `Edit Process Flow — ${esc(med.medicineName)}` : `Create Process Flow — ${esc(med.medicineName)}`,
      `<form id="pfFlowForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
        ${
          !existing
            ? `<div class="form-group" style="grid-column: 1/-1;">
                 <label>Predefined Process Template (Optional)</label>
                 <select id="pfTemplateSelect" onchange="onPfTemplateSelect(this.value)">${templateOptions}</select>
               </div>`
            : ''
        }
        <div class="form-group">
          <label>Process Flow Name *</label>
          <input id="pfFlowNameInput" type="text" placeholder="e.g. Wet Granulation Tablet Line" value="${esc(existing ? existing.flowName : '')}" required />
        </div>
        <div class="form-group">
          <label>Process Flow Code / ID *</label>
          <input id="pfFlowCodeInput" type="text" placeholder="e.g. PF-DOLO-01" value="${esc(suggestedCode)}" required />
        </div>
        <div class="form-group">
          <label>Version / Revision</label>
          <input id="pfFlowVersionInput" type="text" placeholder="e.g. v1.0" value="${esc(existing ? existing.versionTag : 'v1.0')}" />
        </div>
        <div class="form-group">
          <label>Dosage Form / Process Type</label>
          <input id="pfFlowDosageInput" type="text" placeholder="e.g. Solid Oral Tablet" value="${esc(existing ? existing.dosageForm : med.category || '')}" />
        </div>
        <div class="form-group" style="grid-column: 1/-1;">
          <label>Description</label>
          <textarea id="pfFlowDescInput" rows="2" placeholder="Describe the manufacturing route and purpose of this flow...">${esc(existing ? existing.description : '')}</textarea>
        </div>
        <div class="form-group" style="grid-column: 1/-1;">
          <label>Raw Material Combination *</label>
          <div class="pf-checkbox-list">${rmCheckboxes}</div>
        </div>
      </form>`,
      existing ? 'Save Process Flow' : 'Create Process Flow',
      () => submitProcessFlowForm(flowId)
    );
  };

  window.onPfTemplateSelect = function onPfTemplateSelect(templateId) {
    const tpl = getPredefinedTemplates().find((t) => t.id === templateId);
    const nameInput = document.getElementById('pfFlowNameInput');
    const dosageInput = document.getElementById('pfFlowDosageInput');
    const descInput = document.getElementById('pfFlowDescInput');
    if (!tpl) return;
    if (nameInput && (!nameInput.value.trim() || nameInput.dataset.autoFilled === 'true')) {
      nameInput.value = tpl.name;
      nameInput.dataset.autoFilled = 'true';
    }
    if (dosageInput && tpl.category) {
      dosageInput.value = tpl.category;
    }
    if (descInput && !descInput.value.trim()) {
      descInput.value = `Configured from ${tpl.name} (${(tpl.stages || []).length} steps)`;
    }
  };

  async function submitProcessFlowForm(flowId) {
    const med = getSelectedMedicine();
    if (!med) return;

    const templateId = !flowId ? (document.getElementById('pfTemplateSelect')?.value || '') : '';
    const flowName = document.getElementById('pfFlowNameInput').value.trim();
    const flowCode = document.getElementById('pfFlowCodeInput').value.trim();
    const versionTag = document.getElementById('pfFlowVersionInput').value.trim() || 'v1.0';
    const dosageForm = document.getElementById('pfFlowDosageInput').value.trim();
    const description = document.getElementById('pfFlowDescInput').value.trim();
    const selectedRawMaterialIds = Array.from(
      document.querySelectorAll('input[name="pfRmCombo"]:checked')
    ).map((el) => el.value);

    if (!flowName || !flowCode) {
      alert('Process Flow Name and Process Flow Code / ID are required.');
      return;
    }
    if (selectedRawMaterialIds.length === 0) {
      alert('Please select at least one raw material for this process flow combination.');
      return;
    }

    const base = getApiBase();
    try {
      const url = flowId
        ? `${base}/api/process-flows/${encodeURIComponent(flowId)}`
        : `${base}/api/process-flows`;
      const res = await fetch(url, {
        method: flowId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medicinePk: med.id,
          flowName,
          flowCode,
          versionTag,
          dosageForm,
          description,
          selectedRawMaterialIds,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(body.error || `Failed to save process flow (HTTP ${res.status}).`);
        return;
      }

      if (!flowId && templateId && body && body.id) {
        const tpl = getPredefinedTemplates().find((t) => t.id === templateId);
        if (tpl && Array.isArray(tpl.stages) && tpl.stages.length > 0) {
          const seededSteps = tpl.stages.map((st, idx) => ({
            stepOrder: idx + 1,
            stepName: st.name,
            description: st.sub ? `${st.sub}${st.device ? ` • ${st.device}` : ''}` : '',
            assignedRawMaterialIds: idx === 0 ? selectedRawMaterialIds : [],
          }));
          await fetch(`${base}/api/process-flows/${encodeURIComponent(body.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              flowName,
              flowCode,
              versionTag,
              dosageForm,
              description,
              selectedRawMaterialIds,
              steps: seededSteps,
            }),
          }).catch(() => {});
        }
      }

      if (typeof recordAudit === 'function') {
        recordAudit(
          flowId ? `Process Flow Updated: ${flowName} (${flowCode})` : `Process Flow Created: ${flowName} (${flowCode})`,
          'Process Workflow'
        );
      }
      closeModal();
      activeFlowId = body.id || flowId;
      await loadMedicinesAndFlows();
      const active = getActiveFlow();
      draftSteps = active && Array.isArray(active.steps) ? JSON.parse(JSON.stringify(active.steps)) : [];
      hasUnsavedStepChanges = false;
      syncActiveFlowWorkspace();
      showPfNotice(flowId ? `Updated process flow "${flowName}".` : `Created process flow "${flowName}". Add manufacturing steps below.`);
    } catch (err) {
      console.error('Failed to save process flow:', err);
      alert('Failed to save process flow.');
    }
  }

  window.deleteProcessFlow = async function deleteProcessFlow(flowId) {
    const flow = pfFlows.find((f) => f.id === flowId);
    if (!confirm(`Delete process flow "${flow ? flow.flowName : ''}" and all its configured steps?`)) {
      return;
    }
    const base = getApiBase();
    try {
      const res = await fetch(`${base}/api/process-flows/${encodeURIComponent(flowId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!flowId && templateId && body && body.id) {
        const tpl = getPredefinedTemplates().find((t) => t.id === templateId);
        if (tpl && Array.isArray(tpl.stages) && tpl.stages.length > 0) {
          const seededSteps = tpl.stages.map((st, idx) => ({
            stepOrder: idx + 1,
            stepName: st.name,
            description: st.sub ? `${st.sub}${st.device ? ` • ${st.device}` : ''}` : '',
            assignedRawMaterialIds: idx === 0 ? selectedRawMaterialIds : [],
          }));
          await fetch(`${base}/api/process-flows/${encodeURIComponent(body.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              flowName,
              flowCode,
              versionTag,
              dosageForm,
              description,
              selectedRawMaterialIds,
              steps: seededSteps,
            }),
          }).catch(() => {});
        }
      }

      if (typeof recordAudit === 'function') {
        recordAudit(`Process Flow Deleted: ${flow ? flow.flowName : flowId}`, 'Process Workflow');
      }
      if (activeFlowId === flowId) {
        activeFlowId = '';
        draftSteps = [];
        hasUnsavedStepChanges = false;
      }
      await loadMedicinesAndFlows();
      showPfNotice('Process flow deleted.');
    } catch (err) {
      console.error('Failed to delete process flow:', err);
      alert('Failed to delete process flow.');
    }
  };

  // --- Step Configuration Modal & Sequence Controls ---
  window.openStepConfigModal = function openStepConfigModal(stepIndex = null) {
    const med = getSelectedMedicine();
    const flow = getActiveFlow();
    if (!med || !flow) return;

    const rmMap = getRawMaterialMap(med);
    const flowRms = (flow.selectedRawMaterialIds || []).map((id) => rmMap.get(id)).filter(Boolean);
    const existing = stepIndex !== null && draftSteps[stepIndex] ? draftSteps[stepIndex] : null;
    const assignedSet = new Set(existing ? existing.assignedRawMaterialIds || [] : []);
    const defaultSeq = existing ? stepIndex + 1 : draftSteps.length + 1;

    const rmCheckboxes =
      flowRms.length === 0
        ? '<div style="color:#94a3b8;font-size:0.86rem;">No raw materials in this flow combination.</div>'
        : flowRms
            .map(
              (rm) => `
                <label class="pf-checkbox-item">
                  <input type="checkbox" name="pfStepRm" value="${esc(rm.id)}" ${assignedSet.has(rm.id) ? 'checked' : ''} />
                  <span><strong>${esc(rm.materialName)}</strong>${rm.specification ? ` (${esc(rm.specification)})` : ''}</span>
                </label>
              `
            )
            .join('');

    const presetSteps = [
      { name: 'Raw Material Receipt', desc: 'Spectroscopy & ID Check' },
      { name: 'Dispensing', desc: 'Gravimetric Weighing' },
      { name: 'Blending', desc: 'Dry Mixing & PAT' },
      { name: 'Wet Granulation', desc: 'Torque & Binder Spray' },
      { name: 'Fluid Bed Drying', desc: 'Moisture LOD & Temp' },
      { name: 'Final Blending', desc: 'Lubrication & RSD' },
      { name: 'Compression', desc: 'Tablet Press Force & Hardness' },
      { name: 'Coating', desc: 'Film / Sugar Coating' },
      { name: 'Filling & Sealing', desc: 'Capsule / Liquid / Vial Filling' },
      { name: 'Packaging', desc: 'Blister / Bottle Packaging' },
      { name: 'Final QC', desc: 'Vision & QA Release' },
    ];
    const presetStepOpts = [
      '<option value="">-- Custom Step --</option>',
      ...presetSteps.map((s) => `<option value="${esc(s.name)}" data-desc="${esc(s.desc)}">${esc(s.name)}</option>`),
    ].join('');

    const sensorSet = new Set(existing ? existing.integratedSensorIds || [] : []);
    const usedInOtherSteps = new Set();
    draftSteps.forEach((st, idx) => {
      if (idx === stepIndex) return;
      (st.integratedSensorIds || []).forEach((sid) => usedInOtherSteps.add(sid));
    });
    const availablePfSensors = pfSensors.filter((s) => !usedInOtherSteps.has(s.id) || sensorSet.has(s.id));

    const sensorCheckboxes =
      pfSensors.length === 0
        ? '<div style="color:#94a3b8;font-size:0.84rem;">No sensors registered yet (add sensors on Sensor Data Entry).</div>'
        : availablePfSensors.length === 0
          ? '<div style="color:#64748b;font-size:0.84rem;">All registered sensors are already integrated into other process stages. Disconnect a sensor from its stage to reassign it.</div>'
          : availablePfSensors
            .map((s) => {
              const isActive = s.connectionStatus === 'Connected' || s.connectionStatus === 'Active';
              const st = isActive ? 'Active' : 'Inactive';
              const stColor = isActive ? '#16a34a' : '#64748b';
              return `
                <div class="pf-checkbox-item" style="justify-content:space-between;width:100%;">
                  <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1;">
                    <input type="checkbox" name="pfStepSensor" value="${esc(s.id)}" ${sensorSet.has(s.id) ? 'checked' : ''} />
                    <span><strong>${esc(s.sensorName)}</strong> (${esc(s.sensorCode)} • ${esc(s.measurementParameter)})</span>
                  </label>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span id="pfSensStatus_${esc(s.id)}" style="font-size:0.74rem;font-weight:600;color:${stColor};background:${stColor}14;padding:2px 8px;border-radius:999px;">${esc(st)}</span>
                    <button type="button" class="button button--secondary btn-xs" onclick="testPfModalSensor('${esc(s.id)}', event)">Test</button>
                  </div>
                </div>
              `;
            })
            .join('');

    const qcResultOpts = ['Pending', 'Pass', 'Fail']
      .map(
        (res) =>
          `<option value="${res}" ${(existing && existing.qualityResult === res) || (!existing && res === 'Pending') ? 'selected' : ''}>${res}</option>`
      )
      .join('');

    const lineOpts = [
      '',
      'Line 1 - Granulation',
      'Line 2 - Compression',
      'Line 3 - Coating',
      'Line 4 - Packaging',
      'QC Lab / Analytical',
    ]
      .map(
        (ln) =>
          `<option value="${esc(ln)}" ${existing && existing.manufacturingLine === ln ? 'selected' : ''}>${ln || '-- Select Line --'}</option>`
      )
      .join('');

    const checkedByOpts = [
      'Automated Sensor',
      'Production Operator (Manual)',
      'QA Inspector',
      'Sensor + QA Sign-off',
    ]
      .map(
        (role) =>
          `<option value="${esc(role)}" ${existing && existing.qualityCheckedBy === role ? 'selected' : ''}>${esc(role)}</option>`
      )
      .join('');

    openModal(
      existing ? `Edit Process Step ${stepIndex + 1} — ${esc(flow.flowName)}` : `Add Process Step — ${esc(flow.flowName)}`,
      `<form id="pfStepForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        ${
          !existing
            ? `<div class="form-group" style="grid-column:1/-1;">
                 <label>Predefined Process Step (Optional)</label>
                 <select id="pfStepPresetSelect" onchange="onPfStepPresetSelect(this)">${presetStepOpts}</select>
               </div>`
            : ''
        }
        <div class="form-group">
          <label>Step Name *</label>
          <input id="pfStepNameInput" type="text" placeholder="e.g. Dry Blending / Wet Granulation / Compression" value="${esc(existing ? existing.stepName : '')}" required />
        </div>
        <div class="form-group">
          <label>Sequence Number *</label>
          <input id="pfStepSeqInput" type="number" min="1" max="${draftSteps.length + (existing ? 0 : 1)}" value="${defaultSeq}" required />
        </div>
        <div class="form-group">
          <label>Manufacturing Line</label>
          <input id="pfStepLineInput" type="text" placeholder="e.g. Line 1 / Granulation Suite" value="${esc(existing ? existing.manufacturingLine || '' : '')}" />
        </div>
        <div class="form-group">
          <label>Station / Location</label>
          <input id="pfStepLocInput" type="text" placeholder="e.g. STATION-01 • Granulator Zone" value="${esc(existing ? existing.stationLocation || '' : '')}" />
        </div>
        <div class="form-group">
          <label>Quality Checks / IPQC Criteria</label>
          <input id="pfStepQcInput" type="text" placeholder="e.g. LOD <= 2.0%, Blend RSD <= 5%" value="${esc(existing ? existing.qualityChecks || '' : '')}" />
        </div>
        <div class="form-group">
          <label>Quality Checked By</label>
          <select id="pfStepCheckedByInput">${checkedByOpts}</select>
        </div>
        <div class="form-group">
          <label>Quality Check Result</label>
          <select id="pfStepQualityResultInput">${qcResultOpts}</select>
        </div>
        <div class="form-group" style="display:flex;align-items:flex-end;">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;width:100%;font-weight:600;font-size:0.85rem;color:#0f172a;">
            <input type="checkbox" id="pfStepManualApprovedInput" ${existing && existing.manualApproved ? 'checked' : ''} />
            <span>Manual Approve Step</span>
          </label>
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Step Description</label>
          <textarea id="pfStepDescInput" rows="2" placeholder="Describe process actions or controls...">${esc(existing ? existing.description : '')}</textarea>
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap;">
            <label style="margin:0;">Integrate Sensors at This Step</label>
            <div class="search-wrapper" style="max-width:210px;margin:0;">
              <input type="search" id="pfStepSensorSearch" placeholder="Search..." oninput="window.filterPfStepCheckboxList('pfStepSensorList', this.value)" style="width:200px;padding:5px 10px 5px 30px;font-size:0.8rem;" />
            </div>
          </div>
          <div id="pfStepSensorList" class="pf-checkbox-list">${sensorCheckboxes}</div>
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap;">
            <label style="margin:0;">Raw Materials Used in This Step</label>
            <div class="search-wrapper" style="max-width:210px;margin:0;">
              <input type="search" id="pfStepRmSearch" placeholder="Search..." oninput="window.filterPfStepCheckboxList('pfStepRmList', this.value)" style="width:200px;padding:5px 10px 5px 30px;font-size:0.8rem;" />
            </div>
          </div>
          <div id="pfStepRmList" class="pf-checkbox-list">${rmCheckboxes}</div>
        </div>
      </form>`,
      existing ? 'Update Step' : 'Add Step',
      () => submitStepForm(stepIndex)
    );
  };

  window.filterPfStepCheckboxList = function filterPfStepCheckboxList(listId, rawQuery) {
    const list = document.getElementById(listId);
    if (!list) return;
    const q = String(rawQuery || '').trim().toLowerCase();
    const items = list.querySelectorAll('.pf-checkbox-item');
    let visibleCount = 0;
    items.forEach((item) => {
      const match = !q || (item.textContent || '').toLowerCase().includes(q);
      item.style.display = match ? '' : 'none';
      if (match) visibleCount += 1;
    });
    let emptyEl = list.querySelector('.pf-search-empty');
    if (visibleCount === 0 && items.length > 0) {
      if (!emptyEl) {
        emptyEl = document.createElement('div');
        emptyEl.className = 'pf-search-empty';
        emptyEl.style.cssText = 'color:#64748b;font-size:0.82rem;padding:4px 2px;';
        emptyEl.textContent = 'No matching items.';
        list.appendChild(emptyEl);
      }
      emptyEl.style.display = '';
    } else if (emptyEl) {
      emptyEl.style.display = 'none';
    }
  };

  window.onPfStepPresetSelect = function onPfStepPresetSelect(sel) {
    if (!sel || !sel.value) return;
    const nameInput = document.getElementById('pfStepNameInput');
    const descInput = document.getElementById('pfStepDescInput');
    const opt = sel.options[sel.selectedIndex];
    if (nameInput) nameInput.value = sel.value;
    if (descInput && opt && opt.dataset.desc && !descInput.value.trim()) {
      descInput.value = opt.dataset.desc;
    }
  };

  window.testPfModalSensor = async function testPfModalSensor(sensorId, ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    const badge = document.getElementById(`pfSensStatus_${sensorId}`);
    if (badge) {
      badge.textContent = 'Testing...';
      badge.style.color = '#0284c7';
    }
    const base = getApiBase();
    const sensorObj = pfSensors.find((s) => s.id === sensorId) || {};
    try {
      const res = await fetch(`${base}/api/sensor-master/${encodeURIComponent(sensorId)}/test-connection`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      const updated = data.sensor || data;
      const rawStatus = updated.connectionStatus || (res.ok ? 'Connected' : 'Error');
      const isActive = rawStatus === 'Connected' || rawStatus === 'Active';
      const idx = pfSensors.findIndex((s) => s.id === sensorId);
      if (idx !== -1 && updated.id) pfSensors[idx] = { ...pfSensors[idx], ...updated };
      if (badge) {
        const stColor = isActive ? '#16a34a' : '#dc2626';
        badge.textContent = isActive ? 'Active' : 'Inactive';
        badge.style.color = stColor;
        badge.style.background = `${stColor}14`;
      }
      const sInfo = { ...sensorObj, ...updated };
      const hasSample = sInfo.lastReadingValue !== null && sInfo.lastReadingValue !== undefined && sInfo.lastReadingValue !== '';
      const sampleText = hasSample
        ? `${sInfo.lastReadingValue} ${sInfo.lastReadingUnit || sInfo.measurementUnit || ''}`.trim()
        : 'No sample data received';
      let resultEl = document.getElementById(`pfSensTestResult_${sensorId}`);
      if (!resultEl && badge && badge.closest('.pf-checkbox-item')) {
        resultEl = document.createElement('div');
        resultEl.id = `pfSensTestResult_${sensorId}`;
        resultEl.style.cssText = 'width:100%;margin-top:6px;padding:8px 10px;border-radius:8px;font-size:0.78rem;background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;';
        badge.closest('.pf-checkbox-item').style.flexWrap = 'wrap';
        badge.closest('.pf-checkbox-item').appendChild(resultEl);
      }
      if (resultEl) {
        resultEl.style.borderColor = isActive ? '#86efac' : '#fca5a5';
        resultEl.style.background = isActive ? '#f0fdf4' : '#fef2f2';
        resultEl.innerHTML = `
          <div><strong>Connection Test:</strong> ${esc(sInfo.protocol || 'HTTP REST')} → <code>${esc(sInfo.addressPort || 'No address configured')}</code></div>
          <div><strong>Status:</strong> <span style="color:${isActive ? '#15803d' : '#b91c1c'};font-weight:700;">${isActive ? 'Active (Connected)' : 'Inactive (Unreachable)'}</span> • <strong>Sample Data:</strong> ${esc(sampleText)}</div>
          ${!isActive && sInfo.lastError ? `<div style="color:#b91c1c;margin-top:2px;"><strong>Reason:</strong> ${esc(sInfo.lastError)}</div>` : ''}
        `;
      }
    } catch (err) {
      if (badge) {
        badge.textContent = 'Inactive';
        badge.style.color = '#dc2626';
      }
    }
  };

  function submitStepForm(stepIndex) {
    const stepName = document.getElementById('pfStepNameInput').value.trim();
    const seqVal = parseInt(document.getElementById('pfStepSeqInput').value, 10);
    const manufacturingLine = document.getElementById('pfStepLineInput').value;
    const stationLocation = document.getElementById('pfStepLocInput').value.trim();
    const qualityChecks = document.getElementById('pfStepQcInput').value.trim();
    const qualityCheckedBy = document.getElementById('pfStepCheckedByInput').value;
    const qualityResult = document.getElementById('pfStepQualityResultInput')?.value || 'Pending';
    const manualApproved = Boolean(document.getElementById('pfStepManualApprovedInput')?.checked);
    const approvedAt = manualApproved ? (draftSteps[stepIndex]?.approvedAt || new Date().toISOString()) : '';
    const description = document.getElementById('pfStepDescInput').value.trim();
    const integratedSensorIds = Array.from(
      document.querySelectorAll('input[name="pfStepSensor"]:checked')
    ).map((el) => el.value);
    const assignedRawMaterialIds = Array.from(
      document.querySelectorAll('input[name="pfStepRm"]:checked')
    ).map((el) => el.value);

    if (!stepName) {
      alert('Step Name is required.');
      return;
    }

    const updatedObj =
      stepIndex !== null && draftSteps[stepIndex]
        ? {
            ...draftSteps[stepIndex],
            stepName,
            manufacturingLine,
            stationLocation,
            qualityChecks,
            qualityCheckedBy,
            qualityResult,
            manualApproved,
            approvedAt,
            description,
            integratedSensorIds,
            assignedRawMaterialIds,
          }
        : {
            id: null,
            stepOrder: draftSteps.length + 1,
            stepName,
            manufacturingLine,
            stationLocation,
            qualityChecks,
            qualityCheckedBy,
            qualityResult,
            manualApproved,
            approvedAt,
            description,
            integratedSensorIds,
            assignedRawMaterialIds,
          };

    if (stepIndex !== null && draftSteps[stepIndex]) {
      draftSteps.splice(stepIndex, 1);
    }

    const maxIdx = draftSteps.length;
    const targetIdx = Number.isFinite(seqVal) ? Math.max(0, Math.min(seqVal - 1, maxIdx)) : maxIdx;
    draftSteps.splice(targetIdx, 0, updatedObj);
    draftSteps.forEach((s, i) => {
      s.stepOrder = i + 1;
    });

    hasUnsavedStepChanges = true;
    closeModal();
    syncActiveFlowWorkspace();
  }

  window.movePfStep = function movePfStep(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= draftSteps.length) return;
    const item = draftSteps.splice(index, 1)[0];
    draftSteps.splice(target, 0, item);
    draftSteps.forEach((s, i) => {
      s.stepOrder = i + 1;
    });
    hasUnsavedStepChanges = true;
    syncActiveFlowWorkspace();
  };

  window.removePfStep = function removePfStep(index) {
    const st = draftSteps[index];
    if (!st) return;
    if (!confirm(`Remove Step ${index + 1} ("${st.stepName}") from this process workflow?`)) return;
    draftSteps.splice(index, 1);
    draftSteps.forEach((s, i) => {
      s.stepOrder = i + 1;
    });
    hasUnsavedStepChanges = true;
    syncActiveFlowWorkspace();
  };

  window.discardPfStepChanges = function discardPfStepChanges() {
    const flow = getActiveFlow();
    draftSteps = flow && Array.isArray(flow.steps) ? JSON.parse(JSON.stringify(flow.steps)) : [];
    hasUnsavedStepChanges = false;
    syncActiveFlowWorkspace();
  };

  window.saveCompleteProcessWorkflow = async function saveCompleteProcessWorkflow() {
    const flow = getActiveFlow();
    if (!flow) return;
    if (draftSteps.length === 0) {
      alert('Add at least one process step before saving the complete process workflow.');
      return;
    }

    const unapprovedSteps = draftSteps.filter((s) => !s.manualApproved);
    if (
      unapprovedSteps.length > 0 &&
      !confirm(`${unapprovedSteps.length} step(s) are not manually approved yet (${unapprovedSteps.map((s) => s.stepName).join(', ')}). Save workflow anyway?`)
    ) {
      return;
    }

    const base = getApiBase();
    try {
      const res = await fetch(`${base}/api/process-flows/${encodeURIComponent(flow.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          flowName: flow.flowName,
          flowCode: flow.flowCode,
          description: flow.description,
          dosageForm: flow.dosageForm,
          versionTag: flow.versionTag,
          selectedRawMaterialIds: flow.selectedRawMaterialIds,
          steps: draftSteps.map((s, idx) => ({
            id: s.id,
            stepOrder: idx + 1,
            stepName: s.stepName,
            description: s.description || '',
            qualityChecks: s.qualityChecks || '',
            qualityCheckedBy: s.qualityCheckedBy || '',
            qualityResult: s.qualityResult || 'Pending',
            manualApproved: Boolean(s.manualApproved),
            approvedAt: s.approvedAt || '',
            manufacturingLine: s.manufacturingLine || '',
            stationLocation: s.stationLocation || '',
            integratedSensorIds: s.integratedSensorIds || [],
            assignedRawMaterialIds: s.assignedRawMaterialIds || [],
          })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(body.error || `Failed to save workflow (HTTP ${res.status}).`);
        return;
      }

      if (typeof recordAudit === 'function') {
        recordAudit(
          `Process Workflow Saved: ${flow.flowName} (${draftSteps.length} steps)`,
          'Process Workflow'
        );
      }
      hasUnsavedStepChanges = false;
      await loadMedicinesAndFlows();
      const updated = getActiveFlow();
      draftSteps = updated && Array.isArray(updated.steps) ? JSON.parse(JSON.stringify(updated.steps)) : [];
      syncActiveFlowWorkspace();
      showPfNotice(`Saved complete process workflow "${flow.flowName}" (${draftSteps.length} sequential steps).`);
    } catch (err) {
      console.error('Failed to save complete process workflow:', err);
      alert('Failed to save complete process workflow.');
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadMedicinesAndFlows);
  } else {
    loadMedicinesAndFlows();
  }
})();
