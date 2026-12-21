let complianceResultsCache = [];
let monitoringPointsCache = [];
let complianceFilter = 'all';

async function executeComplianceEvaluation() {
  const statusEl = document.getElementById('complianceStatus');
  const passRateEl = document.getElementById('compliancePassRate');
  const deviationsEl = document.getElementById('complianceDeviations');
  const statusCard = statusEl.closest('.card--metric');
  const passRateCard = passRateEl.closest('.card--metric');
  const deviationsCard = deviationsEl.closest('.card--metric');

  statusEl.textContent = 'Running...';
  try {
    let state = null;
    const evalRes = await fetch(`${BACKEND_URL}/api/compliance/evaluate-all`, { method: 'POST' }).catch(() => null);
    if (evalRes && evalRes.ok) {
      const response = await fetch(`${BACKEND_URL}/api/state`).catch(() => null);
      if (response && response.ok) state = await response.json().catch(() => null);
    }
    if (!state && typeof window.getOrFetchState === 'function') {
      state = await window.getOrFetchState(true);
    }
    if (!state) throw new Error('No state available');

    complianceResultsCache = state.complianceResults || [];
    monitoringPointsCache = state.monitoringPoints || [];

    // If running on static Netlify with no backend complianceResults, derive from V2 analyticalData image QA
    if (complianceResultsCache.length === 0 && Array.isArray(state.analyticalData) && state.analyticalData.length > 0) {
      complianceResultsCache = state.analyticalData.map((a) => {
        const ia = a.imageAnalysis || {};
        const isDef = Boolean(ia.isDefective);
        const res = isDef ? (ia.defectPercent > 12 ? 'CRITICAL' : 'WARNING') : 'PASS';
        return {
          parameter: ia.rawMaterialClass || a.parameter || 'Optical QA',
          monitoringPointName: a.deviceId || 'ESP32-CAM-01',
          measuredValue: `${ia.defectPercent ?? 0}% Defect`,
          limitStatus: isDef ? 'OUT_OF_SPEC' : 'WITHIN_LIMIT',
          result: res,
          correctiveAction: ia.conveyorAction || (isDef ? 'Divert to Reject Bin' : 'Cleared (Pass)')
        };
      });
    }

    const total = complianceResultsCache.length;
    const passCount = complianceResultsCache.filter((r) => r.result === 'PASS').length;
    const deviationCount = complianceResultsCache.filter((r) => r.result === 'WARNING' || r.result === 'CRITICAL').length;
    const criticalCount = complianceResultsCache.filter((r) => r.result === 'CRITICAL').length;
    const passRate = total > 0 ? ((passCount / total) * 100) : 0;

    statusEl.textContent = 'Completed';
    passRateEl.textContent = `${passRate.toFixed(1)}%`;
    deviationsEl.textContent = deviationCount;

    statusCard.classList.remove('status-good', 'status-warn', 'status-bad');
    statusCard.classList.add('status-good');

    passRateCard.classList.remove('status-good', 'status-warn', 'status-bad');
    passRateCard.classList.add(passRate >= 90 ? 'status-good' : passRate >= 70 ? 'status-warn' : 'status-bad');

    deviationsCard.classList.remove('status-good', 'status-warn', 'status-bad');
    deviationsCard.classList.add(criticalCount > 0 ? 'status-bad' : deviationCount > 0 ? 'status-warn' : 'status-good');

    renderComplianceTable();
  } catch (err) {
    console.error('Compliance evaluation failed:', err);
    statusEl.textContent = 'Error';
  }
}

function setComplianceFilter(filter) {
  complianceFilter = filter;
  document.querySelectorAll('#complianceTable').forEach(() => {});
  document.querySelectorAll('.filter-buttons .filter-button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === filter);
  });
  renderComplianceTable();
}

function renderComplianceTable() {
  const tbody = document.querySelector('#complianceTable tbody');
  const filtered = complianceFilter === 'all'
    ? complianceResultsCache
    : complianceResultsCache.filter((r) => r.result === complianceFilter);

  tbody.innerHTML = '';
  [...filtered].reverse().forEach((r) => {
    const row = document.createElement('tr');
    const limitStatus = r.acceptanceCriteria
      ? `Accept: ${r.acceptanceCriteria} | Warn: ${r.warningCriteria || '-'} | Crit: ${r.criticalCriteria || '-'}`
      : (r.reason || '-');

    const mp = monitoringPointsCache.find((m) => m.id === r.monitoringPointId);
    const mpDisplay = mp
      ? `<span style="background:#2563eb1a;color:#2563eb;padding:2px 10px;border-radius:999px;font-size:0.8rem;">${mp.name}</span>`
      : `<span style="color:#94a3b8;font-size:0.8rem;">Unassigned</span>`;

    const resultBadgeClass = r.result === 'PASS' ? 'badge--pass' : r.result === 'WARNING' ? 'badge--warning' : r.result === 'CRITICAL' ? 'badge--critical' : 'badge--pending';

    row.innerHTML = `
      <td>${r.parameter || '-'}</td>
      <td>${mpDisplay}</td>
      <td>${r.measuredValue !== undefined ? r.measuredValue : '-'}</td>
      <td>${limitStatus}</td>
      <td><span class="badge ${resultBadgeClass}">${r.result}</span></td>
      <td>${r.recommendedAction || '-'}</td>
    `;
    tbody.appendChild(row);
  });
}

async function clearComplianceResults() {
  const confirmed = confirm('This will permanently delete all compliance evaluation results. Continue?');
  if (!confirmed) return;

  try {
    const response = await fetch(`${BACKEND_URL}/api/compliance/results`, { method: 'DELETE' });
    const data = await response.json();
    if (response.ok) {
      alert(`Cleared ${data.cleared} compliance results.`);
      complianceResultsCache = [];
      document.getElementById('complianceStatus').textContent = 'Idle';
      document.getElementById('compliancePassRate').textContent = '0%';
      document.getElementById('complianceDeviations').textContent = '0';
      document.querySelector('#complianceTable tbody').innerHTML = '';
    } else {
      alert('Failed to clear results.');
    }
  } catch (err) {
    console.error('Failed to clear compliance results:', err);
    alert('Error clearing results. Check console.');
  }
}

if (document.getElementById('clearComplianceResults')) {
  document.getElementById('clearComplianceResults').addEventListener('click', clearComplianceResults);
}
async function loadCombinedVerdict() {
  const tbody = document.querySelector('#combinedVerdictTable tbody');
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#94a3b8;">Loading...</td></tr>`;

  try {
    let verdicts = [];
    const response = await fetch(`${BACKEND_URL}/api/compliance/combined-verdict`).catch(() => null);
    if (response && response.ok) {
      const data = await response.json().catch(() => null);
      if (data && Array.isArray(data.verdicts)) verdicts = data.verdicts;
    } else if (typeof window.getOrFetchState === 'function') {
      const st = await window.getOrFetchState();
      const latestImg = (st.analyticalData || []).find((a) => a.dataType === 'image' && a.imageAnalysis);
      if (latestImg) {
        const ia = latestImg.imageAnalysis;
        const isDef = Boolean(ia.isDefective);
        verdicts = [{
          monitoringPointName: latestImg.deviceId || 'ESP32-CAM-01 (Conveyor Vision)',
          spectral: { result: isDef ? 'WARNING' : 'PASS', parameter: ia.rawMaterialClass || 'Optical QA', measuredValue: `ExG ${ia.indices?.exg ?? '--'}` },
          visual: { status: isDef ? 'CONTAMINATED' : 'CLEAN', contaminationPercent: ia.defectPercent ?? 0 },
          overall: isDef ? 'CRITICAL' : 'PASS'
        }];
      }
    }

    if (verdicts.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#94a3b8;">No monitoring points defined yet.</td></tr>`;
      return;
    }

    const overallBadgeClass = {
      PASS: 'badge--pass',
      WARNING: 'badge--warning',
      CRITICAL: 'badge--critical',
      INCOMPLETE: 'badge--pending',
      NO_DATA: 'badge--pending',
    };

    tbody.innerHTML = '';
    verdicts.forEach((v) => {
      const row = document.createElement('tr');

      const spectralCell = v.spectral
        ? `<span class="badge ${v.spectral.result === 'PASS' ? 'badge--pass' : v.spectral.result === 'CRITICAL' ? 'badge--critical' : 'badge--warning'}">${v.spectral.result}</span> ${v.spectral.parameter} (${v.spectral.measuredValue})`
        : '<span style="color:#94a3b8;">No spectral data</span>';

      const visualCell = v.visual
        ? `<span class="badge ${v.visual.status === 'CLEAN' ? 'badge--pass' : v.visual.status === 'CONTAMINATED' ? 'badge--critical' : 'badge--warning'}">${v.visual.status}</span> ${v.visual.contaminationPercent}% contamination`
        : '<span style="color:#94a3b8;">No image data</span>';

      row.innerHTML = `
        <td>${v.monitoringPointName}</td>
        <td>${spectralCell}</td>
        <td>${visualCell}</td>
        <td><span class="badge ${overallBadgeClass[v.overall] || 'badge--pending'}">${v.overall.replace('_', ' ')}</span></td>
      `;
      tbody.appendChild(row);
    });
  } catch (err) {
    console.error('Failed to load combined verdict:', err);
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#dc2626;">Failed to load.</td></tr>`;
  }
}

if (document.getElementById('refreshCombinedVerdict')) {
  document.getElementById('refreshCombinedVerdict').addEventListener('click', loadCombinedVerdict);
}

async function loadInitialCompliance() {
  const statusEl = document.getElementById('complianceStatus');
  const passRateEl = document.getElementById('compliancePassRate');
  const deviationsEl = document.getElementById('complianceDeviations');

  try {
    const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
    let state = null;
    if (typeof window.getOrFetchState === 'function') {
      state = await window.getOrFetchState();
    } else {
      const res = await fetch(`${backend}/api/state`).catch(() => null);
      if (res && res.ok) state = await res.json();
    }

    if (state) {
      complianceResultsCache = state.complianceResults || [];
      monitoringPointsCache = state.monitoringPoints || [];

      if (complianceResultsCache.length === 0) {
        await executeComplianceEvaluation();
        return;
      }

      const total = complianceResultsCache.length;
      const passCount = complianceResultsCache.filter((r) => r.result === 'PASS').length;
      const deviationCount = complianceResultsCache.filter((r) => r.result === 'WARNING' || r.result === 'CRITICAL').length;
      const criticalCount = complianceResultsCache.filter((r) => r.result === 'CRITICAL').length;
      const passRate = total > 0 ? ((passCount / total) * 100) : 0;

      if (statusEl) statusEl.textContent = 'Active (Evaluated)';
      if (passRateEl) passRateEl.textContent = `${passRate.toFixed(1)}%`;
      if (deviationsEl) deviationsEl.textContent = deviationCount;

      const statusCard = statusEl ? statusEl.closest('.card--metric') : null;
      const passRateCard = passRateEl ? passRateEl.closest('.card--metric') : null;
      const deviationsCard = deviationsEl ? deviationsEl.closest('.card--metric') : null;

      if (statusCard) {
        statusCard.classList.remove('status-good', 'status-warn', 'status-bad');
        statusCard.classList.add('status-good');
      }
      if (passRateCard) {
        passRateCard.classList.remove('status-good', 'status-warn', 'status-bad');
        passRateCard.classList.add(passRate >= 90 ? 'status-good' : passRate >= 70 ? 'status-warn' : 'status-bad');
      }
      if (deviationsCard) {
        deviationsCard.classList.remove('status-good', 'status-warn', 'status-bad');
        deviationsCard.classList.add(criticalCount > 0 ? 'status-bad' : deviationCount > 0 ? 'status-warn' : 'status-good');
      }

      renderComplianceTable();
    }
  } catch (err) {
    console.error('Initial compliance load failed:', err);
  }
}

// Step & Location-Aware Compliance Check Selector
let ceMedicines = [];
let ceFlows = [];
let ceSensors = [];
let ceManualParams = [];
let ceRules = [];

async function initComplianceStepSelectors() {
  const medSel = document.getElementById('ceMedicineSelect');
  if (!medSel) return;
  const base = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : '';
  try {
    const [mRes, fRes, sRes, scRes, stRes] = await Promise.all([
      fetch(`${base}/api/medicines`).catch(() => null),
      fetch(`${base}/api/process-flows`).catch(() => null),
      fetch(`${base}/api/sensor-master`).catch(() => null),
      fetch(`${base}/api/sensor-config`).catch(() => null),
      fetch(`${base}/api/state`).catch(() => null),
    ]);
    ceMedicines = mRes && mRes.ok ? await mRes.json().catch(() => []) : [];
    ceFlows = fRes && fRes.ok ? await fRes.json().catch(() => []) : [];
    ceSensors = sRes && sRes.ok ? await sRes.json().catch(() => []) : [];
    const scData = scRes && scRes.ok ? await scRes.json().catch(() => ({})) : {};
    ceManualParams = Array.isArray(scData.manualParameters) ? scData.manualParameters : [];
    const stData = stRes && stRes.ok ? await stRes.json().catch(() => ({})) : {};
    ceRules = Array.isArray(stData.regulatoryRules) ? stData.regulatoryRules : [];

    medSel.innerHTML = `<option value="">Select Medicine...</option>` +
      ceMedicines.map((m) => `<option value="${m.id}">${m.medicineName} (${m.medicineId})</option>`).join('');
  } catch (e) {
    console.warn('Step selector init notice:', e.message);
  }
}

window.onCeMedicineChange = function onCeMedicineChange(medId) {
  const flowSel = document.getElementById('ceFlowSelect');
  const stepSel = document.getElementById('ceStepSelect');
  if (!flowSel || !stepSel) return;
  const flows = ceFlows.filter((f) => f.medicinePk === medId);
  flowSel.innerHTML = `<option value="">Select Process Flow...</option>` +
    flows.map((f) => `<option value="${f.id}">${f.flowName}</option>`).join('');
  stepSel.innerHTML = `<option value="">Select Step...</option>`;
  document.getElementById('ceStepMetaPills').innerHTML = '';
  document.getElementById('ceStepLimitsBox').innerHTML = '';
};

window.onCeFlowChange = function onCeFlowChange(flowId) {
  const stepSel = document.getElementById('ceStepSelect');
  if (!stepSel) return;
  const flow = ceFlows.find((f) => f.id === flowId);
  const steps = flow && Array.isArray(flow.steps) ? flow.steps : [];
  stepSel.innerHTML = `<option value="">Select Step...</option>` +
    steps.map((s) => `<option value="${s.id}">Step ${s.stepOrder}: ${s.stepName}</option>`).join('');
  document.getElementById('ceStepMetaPills').innerHTML = '';
  document.getElementById('ceStepLimitsBox').innerHTML = '';
};

window.onCeStepChange = function onCeStepChange(stepId) {
  const pillsEl = document.getElementById('ceStepMetaPills');
  const boxEl = document.getElementById('ceStepLimitsBox');
  if (pillsEl) pillsEl.innerHTML = '';
  if (boxEl) boxEl.innerHTML = '';
};

window.evaluateSingleStepParam = async function evaluateSingleStepParam(key, stepId, flowId, parameterName, unit, minLimit, maxLimit, location) {
  const valInput = document.getElementById(`ceVal_${key}`);
  const resSpan = document.getElementById(`ceRes_${key}`);
  if (!valInput || !resSpan) return;
  const val = valInput.value.trim();
  if (val === '') {
    resSpan.innerHTML = `<span style="color:#dc2626;">Enter value</span>`;
    return;
  }
  const base = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : '';
  const res = await fetch(`${base}/api/compliance/evaluate-step`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stepId, flowId, parameterName, measuredValue: Number(val), unit, minLimit, maxLimit, location }),
  }).catch(() => null);
  const data = res && res.ok ? await res.json().catch(() => null) : null;
  const outcome = data ? data.result : ((minLimit !== null && Number(val) < minLimit) || (maxLimit !== null && Number(val) > maxLimit) ? 'CRITICAL' : 'PASS');
  const color = outcome === 'PASS' ? '#16a34a' : '#dc2626';
  resSpan.innerHTML = `<span style="color:${color};">${outcome}</span>`;
  if (data) {
    complianceResultsCache.push(data);
    renderComplianceTable();
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initComplianceStepSelectors();
    if (document.getElementById('complianceTable')) {
      loadInitialCompliance();
    }
    if (document.getElementById('combinedVerdictTable')) {
      loadCombinedVerdict();
    }
  });
} else {
  initComplianceStepSelectors();
  if (document.getElementById('complianceTable')) {
    loadInitialCompliance();
  }
  if (document.getElementById('combinedVerdictTable')) {
    loadCombinedVerdict();
  }
}

// Auto-evaluate compliance when real-time sensor streams arrive
if (typeof window !== 'undefined' && typeof window.subscribeTelemetry === 'function') {
  window.subscribeTelemetry((eventType) => {
    if (['compliance-updated', 'sensor-reading', 'stage-telemetry', 'image-uploaded'].includes(eventType)) {
      if (document.getElementById('complianceTable')) {
        executeComplianceEvaluation();
      }
      if (document.getElementById('combinedVerdictTable')) {
        loadCombinedVerdict();
      }
    }
  });
}
