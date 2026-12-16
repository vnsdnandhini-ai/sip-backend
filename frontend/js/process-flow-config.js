// ============================================================================
// Process Flow Management & Process Step Configuration Controller
// Hierarchy: Medicine -> Raw Material Combination -> Process Flow -> Sequential Steps -> Assigned Raw Materials
// ============================================================================

(function () {
  let pfMedicines = [];
  let pfFlows = [];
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
      const [medRes, flowRes] = await Promise.all([
        fetch(`${base}/api/medicines`),
        fetch(`${base}/api/process-flows`),
      ]);
      pfMedicines = medRes.ok ? await medRes.json() : [];
      pfFlows = flowRes.ok ? await flowRes.json() : [];
      if (!Array.isArray(pfMedicines)) pfMedicines = [];
      if (!Array.isArray(pfFlows)) pfFlows = [];
    } catch (err) {
      console.error('Failed loading medicines/process flows:', err);
      pfMedicines = [];
      pfFlows = [];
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
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <div class="pf-rm-label" style="margin:0;">Select Raw Material Combination (${selectedComboRmIds.length} / ${rms.length} selected):</div>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.82rem;color:#475569;cursor:pointer;">
          <input type="checkbox" id="pfFilterByComboToggle" ${filterByCombo ? 'checked' : ''} onchange="onPfFilterComboToggle(this.checked)" />
          <span>Show only flows matching this exact combination</span>
        </label>
      </div>
      <div class="pf-rm-chips">
        ${rms
          .map(
            (rm) => `
              <label class="pf-rm-chip" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
                <input type="checkbox" value="${esc(rm.id)}" ${selectedSet.has(rm.id) ? 'checked' : ''} onchange="onPfSectionComboChange(this)" />
                <span><strong>${esc(rm.materialName)}</strong>${rm.specification ? ` (${esc(rm.specification)})` : ''}${rm.quantityPerBatch ? ` • ${esc(rm.quantityPerBatch)}` : ''}</span>
              </label>
            `
          )
          .join('')}
      </div>
    `;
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

        return `
          <article class="pf-flow-card ${isActive ? 'pf-flow-card--active' : ''}">
            <div class="pf-flow-card-top">
              <div>
                <div class="pf-flow-title-row">
                  <h5 class="pf-flow-title">${esc(flow.flowName)}</h5>
                  <span class="medicine-id-pill">${esc(flow.flowCode || flow.id)}</span>
                  <span class="medicine-id-pill">${esc(flow.versionTag || 'v1.0')}</span>
                  <span class="sc-status-badge ${statusCls}">${statusLabel}</span>
                </div>
                ${flow.description ? `<p class="pf-flow-desc">${esc(flow.description)}</p>` : ''}
                <div style="font-size:0.8rem;color:#64748b;margin-top:6px;">
                  <strong>Medicine:</strong> ${esc(med.medicineName)} • <strong>Steps:</strong> ${stepCount} • <strong>Created:</strong> ${esc(createdText)}
                </div>
              </div>
              <div class="medicine-actions">
                <button type="button" class="button ${isActive ? 'button--primary' : 'button--secondary'} btn-xs" onclick="selectProcessFlow('${esc(flow.id)}')">
                  ${isActive ? 'Viewing Flow' : `View / Configure Steps (${stepCount})`}
                </button>
                <button type="button" class="table-action-button" title="Edit Process Flow" onclick="openCreateProcessFlowModal('${esc(flow.id)}')">&#9998;</button>
                <button type="button" class="table-action-button danger" title="Delete Process Flow" onclick="deleteProcessFlow('${esc(flow.id)}')">&#128465;</button>
              </div>
            </div>
            <div class="pf-flow-rm-row">
              <span class="pf-rm-row-label">Raw Material Combination:</span>
              <div class="pf-rm-chips">${rmNames || '<span style="color:#94a3b8;">None selected</span>'}</div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  window.selectProcessFlow = function selectProcessFlow(flowId) {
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
        ? `<div class="pf-empty-card" style="margin-top:12px;">No manufacturing steps configured yet. Click <strong>+ Add Process Step</strong> to build the sequence for <strong>${esc(flow.flowName)}</strong>.</div>`
        : `<div class="pf-steps-sequence">
            ${draftSteps
              .map((step, idx) => {
                const assignedList = (step.assignedRawMaterialIds || [])
                  .map((id) => rmMap.get(id))
                  .filter(Boolean);
                const assignedBadges = assignedList
                  .map((rm) => `<span class="pf-rm-chip pf-rm-chip--small">${esc(rm.materialName)}</span>`)
                  .join('');
                const stepStatus = assignedList.length > 0 ? 'Configured' : 'Pending Materials';
                const stepStatusCls = assignedList.length > 0 ? 'sc-status--connected' : 'sc-status--untested';

                return `
                  <div class="pf-step-row">
                    <div class="pf-step-card" style="cursor:pointer;" onclick="openStepConfigModal(${idx})">
                      <div class="pf-step-card-header">
                        <div class="pf-step-title-wrap">
                          <span class="pf-step-num">Step ${idx + 1}</span>
                          <div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                              <div class="pf-step-name">${esc(step.stepName)}</div>
                              <span class="sc-status-badge ${stepStatusCls}">${stepStatus}</span>
                            </div>
                            ${step.description ? `<div class="pf-step-desc">${esc(step.description)}</div>` : ''}
                          </div>
                        </div>
                        <div class="medicine-actions" onclick="event.stopPropagation()">
                          <button type="button" class="table-action-button" title="Move Up" ${idx === 0 ? 'disabled' : ''} onclick="movePfStep(${idx}, -1)">&#8593;</button>
                          <button type="button" class="table-action-button" title="Move Down" ${idx === draftSteps.length - 1 ? 'disabled' : ''} onclick="movePfStep(${idx}, 1)">&#8595;</button>
                          <button type="button" class="table-action-button" title="Edit Step" onclick="openStepConfigModal(${idx})">&#9998;</button>
                          <button type="button" class="table-action-button danger" title="Remove Step" onclick="removePfStep(${idx})">&#128465;</button>
                        </div>
                      </div>
                      <div class="pf-step-rms">
                        <span class="pf-rm-row-label">Assigned Raw Materials:</span>
                        <div class="pf-rm-chips">${assignedBadges || '<span style="color:#94a3b8;font-size:0.82rem;">No raw materials assigned to this step</span>'}</div>
                      </div>
                    </div>
                    ${idx < draftSteps.length - 1 ? '<div class="pf-step-connector">&#8595;</div>' : ''}
                  </div>
                `;
              })
              .join('')}
          </div>`;

    ws.innerHTML = `
      <!-- SECTION 5: Process Flow Overview -->
      <div class="pf-workspace-header">
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap;">
            <button type="button" class="button button--secondary btn-xs" onclick="closeProcessFlowWorkspace()">← Back to Process Flow List</button>
            <span class="sc-section-label" style="margin:0;">Sections 3–5 • Process Flow Overview &amp; Sequential Steps</span>
          </div>
          <h4 style="margin:4px 0 6px;font-size:1.1rem;color:#0f172a;">
            ${esc(flow.flowName)} <span class="medicine-id-pill">${esc(flow.flowCode || flow.id)}</span>
          </h4>
          <div class="pf-flow-rm-row">
            <span class="pf-rm-row-label">Medicine:</span> <strong>${esc(med.medicineName)}</strong>
            <span class="pf-rm-row-label" style="margin-left:8px;">Combination:</span>
            <div class="pf-rm-chips">${flowRmChips}</div>
          </div>
        </div>
        <div class="medicine-actions">
          <button type="button" class="button button--secondary" onclick="openStepConfigModal(null)">+ Add Process Step</button>
          ${hasUnsavedStepChanges ? '<button type="button" class="button button--secondary" onclick="discardPfStepChanges()">Cancel Changes</button>' : ''}
          <button type="button" class="button button--primary" onclick="saveCompleteProcessWorkflow()">Save Complete Process Workflow</button>
        </div>
      </div>

      <div class="sc-summary-grid" style="margin-top:14px;margin-bottom:4px;">
        <div class="sc-summary-card"><div class="sc-summary-label">Total Steps</div><div class="sc-summary-val">${draftSteps.length}</div></div>
        <div class="sc-summary-card"><div class="sc-summary-label">Assigned Raw Materials</div><div class="sc-summary-val">${uniqueAssignedRmIds.size}</div></div>
        <div class="sc-summary-card"><div class="sc-summary-label">Completion Status</div><div class="sc-summary-val" style="font-size:1rem;padding-top:4px;">${esc(completionStatus)}</div></div>
      </div>

      ${hasUnsavedStepChanges ? '<div class="pf-unsaved-bar">You have unsaved step changes. Click <strong>Save Complete Process Workflow</strong> to persist them.</div>' : ''}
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

    openModal(
      existing ? `Edit Process Step ${stepIndex + 1} — ${esc(flow.flowName)}` : `Add Process Step — ${esc(flow.flowName)}`,
      `<form id="pfStepForm" class="panel-form" style="display:grid; grid-template-columns: 2fr 1fr; gap: 14px;">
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
        <div class="form-group" style="grid-column:1/-1;">
          <label>Step Description</label>
          <textarea id="pfStepDescInput" rows="2" placeholder="Describe process actions, equipment, or controls for this step...">${esc(existing ? existing.description : '')}</textarea>
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Raw Materials Used in This Step</label>
          <div class="pf-checkbox-list">${rmCheckboxes}</div>
        </div>
      </form>`,
      existing ? 'Update Step' : 'Add Step',
      () => submitStepForm(stepIndex)
    );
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

  function submitStepForm(stepIndex) {
    const stepName = document.getElementById('pfStepNameInput').value.trim();
    const seqVal = parseInt(document.getElementById('pfStepSeqInput').value, 10);
    const description = document.getElementById('pfStepDescInput').value.trim();
    const assignedRawMaterialIds = Array.from(
      document.querySelectorAll('input[name="pfStepRm"]:checked')
    ).map((el) => el.value);

    if (!stepName) {
      alert('Step Name is required.');
      return;
    }

    const updatedObj =
      stepIndex !== null && draftSteps[stepIndex]
        ? { ...draftSteps[stepIndex], stepName, description, assignedRawMaterialIds }
        : { id: null, stepOrder: draftSteps.length + 1, stepName, description, assignedRawMaterialIds };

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
            assignedRawMaterialIds: s.assignedRawMaterialIds || [],
          })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(body.error || `Failed to save workflow (HTTP ${res.status}).`);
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
