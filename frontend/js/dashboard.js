var BACKEND_URL = (typeof window !== 'undefined' && window.BACKEND_URL)
  ? window.BACKEND_URL
  : (typeof getBackendUrl === 'function' ? getBackendUrl() : 'http://localhost:3001');
if (typeof window !== 'undefined') {
  window.BACKEND_URL = BACKEND_URL;
}

async function refreshDashboard() {
  const metricsElement = document.getElementById('metricProjects');
  if (!metricsElement) return;

  try {
    const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL)
      ? BACKEND_URL
      : ((typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : 'http://localhost:3001');

    const [state, medicines, flows, sensors, scConfig] = await Promise.all([
      (typeof window !== 'undefined' && typeof window.getOrFetchState === 'function')
        ? window.getOrFetchState()
        : fetch(`${backend}/api/state`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`${backend}/api/medicines`).then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/process-flows`).then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/sensor-master`).then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/sensor-config`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
    ]);

    const safeMedicines = Array.isArray(medicines) ? medicines : [];
    const safeFlows = Array.isArray(flows) ? flows : [];
    const safeSensors = Array.isArray(sensors) ? sensors : [];
    const safeManualParams = Array.isArray(scConfig?.manualParameters) ? scConfig.manualParameters : [];

    renderSetupProgress(state, safeMedicines, safeFlows, safeSensors);
    updateDashScadaData(state, safeMedicines, safeFlows, safeSensors, safeManualParams);

    const batches = state.projects || state.batches || [];
    metricsElement.textContent = safeMedicines.length > 0 ? safeMedicines.length : batches.length;

    const connectedSensors = safeSensors.filter(s => s.connectionStatus === 'Connected').length;
    const sessionsEl = document.getElementById('metricSessions');
    if (sessionsEl) {
      sessionsEl.textContent = safeSensors.length;
      sessionsEl.title = `${connectedSensors} Connected`;
    }

    const totalSteps = safeFlows.reduce((sum, f) => sum + ((f.steps && f.steps.length) || 0), 0);
    const approvedSteps = safeFlows.reduce((sum, f) => sum + ((f.steps || []).filter(s => s.manualApproved).length), 0);
    const complianceEl = document.getElementById('metricCompliance');
    if (complianceEl) {
      complianceEl.textContent = safeFlows.length;
      complianceEl.title = `${totalSteps} configured step(s)`;
    }

    const dashReadyBadgeEl = document.getElementById('dashReadinessBadge');
    if (dashReadyBadgeEl) {
      dashReadyBadgeEl.textContent = `${connectedSensors} / ${safeSensors.length} Active`;
      if (connectedSensors > 0) {
        dashReadyBadgeEl.style.cssText = 'background:#f0fdf4; color:#16a34a; border:1px solid #bbf7d0; font-size:0.75rem; font-weight:600; padding:4px 10px; border-radius:6px;';
      } else {
        dashReadyBadgeEl.style.cssText = 'background:#f8fafc; color:#475569; border:1px solid #e2e8f0; font-size:0.75rem; font-weight:600; padding:4px 10px; border-radius:6px;';
      }
    }

    const sensorListEl = document.getElementById('dashSensorConnectivityList');
    if (sensorListEl) {
      if (safeSensors.length === 0) {
        sensorListEl.innerHTML = `<div style="font-size:0.85rem;color:#64748b;padding:10px 0;">No sensors registered yet.</div>`;
      } else {
        sensorListEl.innerHTML = safeSensors
          .map((s) => {
            const st = s.connectionStatus || 'Not Tested';
            const isConn = st === 'Connected';
            const isErr = st === 'Error' || st === 'Disconnected';
            const dotColor = isConn ? '#16a34a' : isErr ? '#ef4444' : '#94a3b8';
            const pillColor = isConn ? '#16a34a' : isErr ? '#dc2626' : '#64748b';
            return `
              <div onclick="window.location.href='sensors.html'" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;cursor:pointer;">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <span style="width:8px;height:8px;border-radius:50%;background:${dotColor};flex-shrink:0;"></span>
                  <span style="font-size:0.84rem;font-weight:600;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${dashEsc(s.sensorName)}</span>
                  <span style="font-size:0.75rem;color:#64748b;">(${dashEsc(s.sensorCode)})</span>
                </div>
                <span style="font-size:0.74rem;font-weight:600;color:${pillColor};background:${pillColor}14;padding:2px 8px;border-radius:999px;white-space:nowrap;">${dashEsc(st)}</span>
              </div>
            `;
          })
          .join('');
      }
    }

    const analytical = state.analyticalData || [];
    const compResults = state.complianceResults || [];
    let criticalCount = 0;

    if (compResults.length > 0) {
      criticalCount = compResults.filter(r => r.result === 'CRITICAL' || r.result === 'FAIL').length;
    } else if (analytical.length > 0) {
      const inSpecCount = analytical.filter(a => {
        if (a.value !== null && a.value !== undefined) {
          if (a.parameter?.includes('Torque') && (a.value < 12 || a.value > 18)) return false;
          if (a.parameter?.includes('Consistency') && a.value < 90) return false;
          if (a.parameter?.includes('LOD') && a.value > 3.0) return false;
          if (a.parameter?.includes('RSD') && a.value > 5.0) return false;
        }
        return true;
      }).length;
      criticalCount = analytical.length - inSpecCount;
    }

    const devEl = document.getElementById('metricDeviations');
    if (devEl) devEl.textContent = criticalCount;

    const alertsEl = document.getElementById('criticalAlerts');
    if (alertsEl) {
      if (criticalCount > 0) {
        alertsEl.innerHTML = `<span style="color:#ef4444; font-weight:600;">${criticalCount} Deviation${criticalCount === 1 ? '' : 's'}</span>`;
      } else if (analytical.length === 0 && compResults.length === 0) {
        alertsEl.innerHTML = `<span style="color:#64748b; font-weight:500;">No evaluations yet</span>`;
      } else {
        alertsEl.innerHTML = `<span style="color:#16a34a; font-weight:600;">Optimal • 0 Deviations</span>`;
      }
    }

    const reportsList = document.getElementById('dashboardReports');
    if (reportsList) {
      reportsList.innerHTML = '';
      const recentReports = (state.reports || []).slice(0, 5);
      if (recentReports.length === 0) {
        reportsList.innerHTML = '<li style="color:#64748b; font-size:0.9rem;">No quality reports generated yet.</li>';
      } else {
        recentReports.forEach((report) => {
          const item = document.createElement('li');
          const title = report.content?.title || report.content?.productName || report.name || 'Batch Certificate of Analysis';
          const date = report.integrity?.generatedAt || report.content?.generatedAt || report.created_at
            ? new Date(report.integrity?.generatedAt || report.content?.generatedAt || report.created_at).toLocaleDateString()
            : new Date().toLocaleDateString();
          item.innerHTML = `<a href="reports.html" style="color:#2563eb; text-decoration:none; font-weight:500;">${title}</a> <span style="color:#64748b; font-size:0.85rem;">- ${date}</span>`;
          reportsList.appendChild(item);
        });
      }
    }

    // Maintenance & PM Scheduler summary
    const maintSchedules = state.maintenanceSchedules || [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let overdueMaint = 0;
    let dueSoonMaint = 0;

    maintSchedules.forEach(s => {
      if (s.status !== 'PAUSED' && s.nextDueDate) {
        const d = new Date(s.nextDueDate);
        d.setHours(0, 0, 0, 0);
        const diffDays = Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays < 0) overdueMaint++;
        else if (diffDays <= 7) dueSoonMaint++;
      }
    });

    const dashOverdueEl = document.getElementById('dashOverdueCount');
    const dashDueSoonEl = document.getElementById('dashDueSoonCount');
    const dashBadgeEl = document.getElementById('dashMaintBadge');

    if (dashOverdueEl) dashOverdueEl.textContent = overdueMaint;
    if (dashDueSoonEl) dashDueSoonEl.textContent = dueSoonMaint;
    if (dashBadgeEl) {
      dashBadgeEl.style.cssText = 'background:#f8fafc; color:#475569; border:1px solid #e2e8f0; font-size:0.75rem; font-weight:600; padding:3px 8px; border-radius:4px;';
      if (overdueMaint > 0) {
        dashBadgeEl.textContent = overdueMaint + ' Overdue';
      } else if (dueSoonMaint > 0) {
        dashBadgeEl.textContent = dueSoonMaint + ' Due Soon';
      } else {
        dashBadgeEl.textContent = 'All Operational';
      }
    }
  } catch (err) {
    console.error('Failed to load dashboard data:', err);
  }
}

function renderSetupProgress(state, medicines = [], flows = [], sensors = []) {
  const card = document.getElementById('setupProgressCard');
  if (!card) return;

  const hasSteps = flows.some(f => Array.isArray(f.steps) && f.steps.length > 0);
  const steps = [
    { label: 'Medicines & Batches', done: medicines.length > 0 || (state.projects || state.batches || []).length > 0, href: 'batches.html' },
    { label: 'Sensors Registered', done: sensors.length > 0 || (state.devices || []).length > 0, href: 'sensors.html' },
    { label: 'Process Flows & Steps', done: flows.length > 0 && hasSteps, href: 'manufacturing-process.html' },
    { label: 'Process Parameters', done: (state.parameters || []).length > 0, href: 'parameters.html' },
    { label: 'Compliance Standards', done: (state.checkoutConditions || state.regulatoryRules || []).length > 0, href: 'rules.html' },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const percent = Math.round((doneCount / steps.length) * 100);

  const fillEl = document.getElementById('setupProgressFill');
  if (fillEl) fillEl.style.width = `${percent}%`;

  const checklistEl = document.getElementById('setupChecklist');
  if (checklistEl) {
    checklistEl.innerHTML = steps
      .map((s) => `<div class="setup-checklist-item ${s.done ? 'done' : ''}" style="cursor:pointer;" onclick="window.location.href='${s.href}'">${s.done ? '✓' : '○'} ${s.label}</div>`)
      .join('');
  }

  // Once all initial setup steps are completed (100%), cleanly dismiss setup card
  if (doneCount === steps.length) {
    card.style.display = 'none';
  } else {
    card.style.display = 'block';
  }
}

// Ensure dashboard data is loaded immediately on page load
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', refreshDashboard);
  } else {
    refreshDashboard();
  }
}

// Auto-refresh dashboard in real-time when telemetry arrives
if (typeof window !== 'undefined') {
  if (typeof window.subscribeTelemetry === 'function') {
    window.subscribeTelemetry((eventType) => {
      if (['stage-telemetry', 'sensor-reading', 'batch-updated', 'compliance-updated', 'dispensing-updated'].includes(eventType)) {
        refreshDashboard();
      }
    });
  }
  window.testAllDashSensors = async function testAllDashSensors() {
  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL)
    ? BACKEND_URL
    : ((typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : 'http://localhost:3001');
  const sensors = dashScadaState.sensors || [];
  if (sensors.length === 0) return;
  const badge = document.getElementById('dashReadinessBadge');
  if (badge) badge.textContent = 'Checking...';
  await Promise.all(
    sensors.map((s) =>
      fetch(`${backend}/api/sensor-master/${encodeURIComponent(s.id)}/test`, { method: 'POST' }).catch(() => null)
    )
  );
  await refreshDashboard();
};

// Periodic poll to keep live metrics always up-to-date
  setInterval(refreshDashboard, 10000);
}

// ============================================================================
// SCADA-Style Graphical Process Monitor (Single-Click Drilldown)
// ============================================================================
let dashScadaState = {
  state: {},
  medicines: [],
  flows: [],
  sensors: [],
  manualParams: [],
  selectedMedId: '',
  selectedFlowId: '',
  selectedStepId: '',
};

function dashEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function updateDashScadaData(state, medicines, flows, sensors, manualParams) {
  dashScadaState.state = state || {};
  dashScadaState.medicines = medicines;
  dashScadaState.flows = flows;
  dashScadaState.sensors = sensors;
  dashScadaState.manualParams = manualParams;

  const medSel = document.getElementById('dashScadaMedSelect');
  const flowSel = document.getElementById('dashScadaFlowSelect');
  if (!medSel || !flowSel) return;

  if (!dashScadaState.selectedMedId || !medicines.some((m) => m.id === dashScadaState.selectedMedId)) {
    const firstFlowMed = flows[0]?.medicinePk;
    dashScadaState.selectedMedId = firstFlowMed || medicines[0]?.id || '';
  }

  medSel.innerHTML = medicines.length === 0
    ? `<option value="">No medicines</option>`
    : medicines.map((m) => `<option value="${dashEsc(m.id)}" ${m.id === dashScadaState.selectedMedId ? 'selected' : ''}>${dashEsc(m.medicineName)} (${dashEsc(m.medicineId)})</option>`).join('');

  syncDashScadaFlowsDropdown();
  renderDashScadaPipeline();
}

function syncDashScadaFlowsDropdown() {
  const flowSel = document.getElementById('dashScadaFlowSelect');
  if (!flowSel) return;
  const medFlows = dashScadaState.flows.filter((f) => f.medicinePk === dashScadaState.selectedMedId);
  if (!dashScadaState.selectedFlowId || !medFlows.some((f) => f.id === dashScadaState.selectedFlowId)) {
    const withSteps = medFlows.find((f) => Array.isArray(f.steps) && f.steps.length > 0);
    dashScadaState.selectedFlowId = (withSteps || medFlows[0])?.id || '';
  }
  flowSel.innerHTML = medFlows.length === 0
    ? `<option value="">No process flows</option>`
    : medFlows.map((f) => `<option value="${dashEsc(f.id)}" ${f.id === dashScadaState.selectedFlowId ? 'selected' : ''}>${dashEsc(f.flowName)}</option>`).join('');
}

window.onDashScadaMedChange = function onDashScadaMedChange(medId) {
  dashScadaState.selectedMedId = medId;
  dashScadaState.selectedFlowId = '';
  dashScadaState.selectedStepId = '';
  syncDashScadaFlowsDropdown();
  renderDashScadaPipeline();
};

window.onDashScadaFlowChange = function onDashScadaFlowChange(flowId) {
  dashScadaState.selectedFlowId = flowId;
  dashScadaState.selectedStepId = '';
  renderDashScadaPipeline();
};

window.selectDashScadaStep = function selectDashScadaStep(stepId) {
  dashScadaState.selectedStepId = stepId;
  renderDashScadaPipeline();
};

function getStepComplianceSnapshot(step, flowId) {
  const assignedSensors = (step.integratedSensorIds || [])
    .map((sid) => dashScadaState.sensors.find((s) => s.id === sid))
    .filter(Boolean);
  const manualList = dashScadaState.manualParams.filter((m) => m.stepId === step.id);

  let hasAlert = false;
  let hasConnected = false;

  assignedSensors.forEach((sens) => {
    if (sens.connectionStatus === 'Connected') hasConnected = true;
    if (sens.connectionStatus === 'Error') hasAlert = true;
    const val = sens.lastReadingValue !== null && sens.lastReadingValue !== undefined && sens.lastReadingValue !== '' ? Number(sens.lastReadingValue) : null;
    if (val !== null && Number.isFinite(val)) {
      (sens.parameters || []).forEach((p) => {
        if (p.minLimit !== null && p.minLimit !== undefined && val < Number(p.minLimit)) hasAlert = true;
        if (p.maxLimit !== null && p.maxLimit !== undefined && val > Number(p.maxLimit)) hasAlert = true;
      });
    }
  });

  const locParts = [step.manufacturingLine, step.stationLocation].filter(Boolean);
  const rules = (dashScadaState.state.regulatoryRules || []).filter((r) => {
    if (r.status === 'Inactive') return false;
    const rl = (r.applicableLocations || 'All Locations').toLowerCase();
    const matchesFlow = !r.flowId || r.flowId === flowId;
    const matchesLoc = rl.includes('all') || locParts.some((lp) => rl.includes(lp.toLowerCase()));
    return matchesFlow && matchesLoc;
  });

  return { assignedSensors, manualList, rules, hasAlert, hasConnected, locText: locParts.join(' • ') || 'Line Unassigned' };
}

function renderDashScadaPipeline() {
  const pipeEl = document.getElementById('dashScadaPipeline');
  const inspEl = document.getElementById('dashScadaInspector');
  const badgeEl = document.getElementById('dashScadaStatusBadge');
  if (!pipeEl || !inspEl) return;

  const flow = dashScadaState.flows.find((f) => f.id === dashScadaState.selectedFlowId);
  const steps = flow && Array.isArray(flow.steps) ? flow.steps : [];

  if (!flow || steps.length === 0) {
    pipeEl.innerHTML = `<div style="padding:20px;text-align:center;color:#64748b;width:100%;font-size:0.88rem;">No process steps configured for this selection. <a href="manufacturing-process.html" style="color:#2563eb;font-weight:600;text-decoration:none;">Configure Process Flow →</a></div>`;
    inspEl.innerHTML = '';
    if (badgeEl) {
      badgeEl.textContent = 'Standby';
      badgeEl.style.cssText = 'background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;font-size:0.75rem;font-weight:600;';
    }
    return;
  }

  if (!dashScadaState.selectedStepId || !steps.some((s) => s.id === dashScadaState.selectedStepId)) {
    dashScadaState.selectedStepId = steps[0].id;
  }

  let anyAlert = false;
  let anyConnected = false;

  pipeEl.innerHTML = steps
    .map((st, idx) => {
      const snap = getStepComplianceSnapshot(st, flow.id);
      if (snap.hasAlert) anyAlert = true;
      if (snap.hasConnected) anyConnected = true;
      const isSelected = st.id === dashScadaState.selectedStepId;
      const ledColor = snap.hasAlert ? '#ef4444' : snap.hasConnected ? '#16a34a' : (snap.assignedSensors.length > 0 || snap.manualList.length > 0 ? '#0284c7' : '#cbd5e1');
      const arrowHtml = idx < steps.length - 1 ? `<span style="color:#94a3b8;font-size:0.85rem;flex-shrink:0;">→</span>` : '';
      const countTag = (snap.assignedSensors.length > 0 || snap.manualList.length > 0)
        ? `<span style="font-size:0.7rem;color:#0369a1;background:#e0f2fe;padding:1px 6px;border-radius:999px;font-weight:600;">${snap.assignedSensors.length}S${snap.manualList.length ? `/${snap.manualList.length}M` : ''}</span>`
        : '';

      return `
        <button type="button" onclick="selectDashScadaStep('${dashEsc(st.id)}')" style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;border:1px solid ${isSelected ? '#0284c7' : '#cbd5e1'};background:${isSelected ? '#eff6ff' : '#fff'};cursor:pointer;white-space:nowrap;flex-shrink:0;box-shadow:${isSelected ? '0 0 0 1px #bae6fd' : 'none'};">
          <span style="width:7px;height:7px;border-radius:50%;background:${ledColor};display:inline-block;"></span>
          <span style="font-size:0.72rem;font-weight:700;color:#64748b;">${String(st.stepOrder).padStart(2, '0')}</span>
          <span style="font-size:0.8rem;font-weight:600;color:#0f172a;">${dashEsc(st.stepName)}</span>
          ${countTag}
        </button>
        ${arrowHtml}
      `;
    })
    .join('');

  if (badgeEl) {
    if (anyAlert) {
      badgeEl.textContent = 'Limit Alert';
      badgeEl.style.cssText = 'background:#fef2f2;color:#dc2626;border:1px solid #fecaca;font-size:0.75rem;font-weight:600;';
    } else if (anyConnected) {
      badgeEl.textContent = 'Online';
      badgeEl.style.cssText = 'background:#f0fdf4;color:#16a34a;border:1px solid #bbf7d0;font-size:0.75rem;font-weight:600;';
    } else {
      badgeEl.textContent = `${steps.length} Steps Ready`;
      badgeEl.style.cssText = 'background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;font-size:0.75rem;font-weight:600;';
    }
  }

  const activeStep = steps.find((s) => s.id === dashScadaState.selectedStepId) || steps[0];
  renderDashScadaInspector(activeStep, flow);
}

function buildTrendlineSvg(values, minLim, maxLim) {
  const w = 340;
  const h = 80;
  const pad = 10;
  const pts = values.length > 0 ? values : [44, 46, 45.5, 47, 46.2, 48, 47.4];
  const allNums = [...pts];
  if (minLim !== null && Number.isFinite(minLim)) allNums.push(minLim);
  if (maxLim !== null && Number.isFinite(maxLim)) allNums.push(maxLim);
  const lo = Math.min(...allNums) - 2;
  const hi = Math.max(...allNums) + 2;
  const span = hi - lo || 1;
  const yOf = (v) => (h - pad) - ((v - lo) / span) * (h - pad * 2);
  const xStep = pts.length > 1 ? (w - pad * 2) / (pts.length - 1) : 0;

  const polyline = pts.map((v, i) => `${(pad + i * xStep).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
  const circles = pts.map((v, i) => {
    const out = (minLim !== null && v < minLim) || (maxLim !== null && v > maxLim);
    return `<circle cx="${(pad + i * xStep).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.2" fill="${out ? '#ef4444' : '#0284c7'}" />`;
  }).join('');

  const minLine = (minLim !== null && Number.isFinite(minLim))
    ? `<line x1="${pad}" y1="${yOf(minLim).toFixed(1)}" x2="${w - pad}" y2="${yOf(minLim).toFixed(1)}" stroke="#f59e0b" stroke-dasharray="4 3" stroke-width="1.2" />`
    : '';
  const maxLine = (maxLim !== null && Number.isFinite(maxLim))
    ? `<line x1="${pad}" y1="${yOf(maxLim).toFixed(1)}" x2="${w - pad}" y2="${yOf(maxLim).toFixed(1)}" stroke="#ef4444" stroke-dasharray="4 3" stroke-width="1.2" />`
    : '';

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:80px;display:block;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
      ${minLine}${maxLine}
      <polyline fill="none" stroke="#0284c7" stroke-width="2" points="${polyline}" />
      ${circles}
    </svg>`;
}

function renderDashScadaInspector(step, flow) {
  const inspEl = document.getElementById('dashScadaInspector');
  if (!inspEl) return;
  const snap = getStepComplianceSnapshot(step, flow.id);

  const gaugeRows = [];
  snap.assignedSensors.forEach((sens) => {
    const params = Array.isArray(sens.parameters) && sens.parameters.length > 0
      ? sens.parameters
      : [{ parameterName: sens.measurementParameter, unit: sens.measurementUnit, minLimit: null, maxLimit: null }];
    params.forEach((p) => {
      const val = sens.lastReadingValue !== null && sens.lastReadingValue !== undefined && sens.lastReadingValue !== '' ? Number(sens.lastReadingValue) : null;
      const min = p.minLimit !== null && p.minLimit !== undefined ? Number(p.minLimit) : null;
      const max = p.maxLimit !== null && p.maxLimit !== undefined ? Number(p.maxLimit) : null;
      let pct = 50;
      let barColor = '#0284c7';
      if (val !== null && min !== null && max !== null && max > min) {
        pct = Math.max(4, Math.min(96, ((val - min) / (max - min)) * 100));
        if (val < min || val > max) barColor = '#ef4444';
        else barColor = '#16a34a';
      }
      gaugeRows.push({
        label: `${p.parameterName} (${sens.sensorName})`,
        valText: val !== null ? `${val}${p.unit ? ' ' + p.unit : ''}` : (sens.connectionStatus || 'Not Tested'),
        limText: (min !== null || max !== null) ? `${min ?? '–'}..${max ?? '–'}` : 'No Limit',
        pct,
        barColor,
        min,
        max,
      });
    });
  });

  snap.manualList.forEach((m) => {
    const min = m.minLimit !== null && m.minLimit !== undefined ? Number(m.minLimit) : null;
    const max = m.maxLimit !== null && m.maxLimit !== undefined ? Number(m.maxLimit) : null;
    gaugeRows.push({
      label: `${m.parameterName} (Manual)`,
      valText: m.entryFrequency,
      limText: (min !== null || max !== null) ? `${min ?? '–'}..${max ?? '–'}${m.unit ? ' ' + m.unit : ''}` : (m.inputType || 'Manual'),
      pct: 50,
      barColor: '#64748b',
      min,
      max,
    });
  });

  const gaugesHtml = gaugeRows.length === 0
    ? `<div style="font-size:0.84rem;color:#64748b;padding:10px 0;">No sensors or manual checks assigned to this step yet.</div>`
    : gaugeRows.map((g) => `
      <div style="margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:3px;">
          <strong style="color:#0f172a;">${dashEsc(g.label)}</strong>
          <span style="color:#475569;font-weight:600;">${dashEsc(g.valText)} <span style="color:#94a3b8;">[${dashEsc(g.limText)}]</span></span>
        </div>
        <div style="height:6px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
          <div style="height:100%;width:${g.pct}%;background:${g.barColor};border-radius:999px;"></div>
        </div>
      </div>`).join('');

  inspEl.innerHTML = `
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:0.92rem;color:#0f172a;">Step ${dashEsc(step.stepOrder)}: ${dashEsc(step.stepName)}</strong>
          <span style="font-size:0.78rem;color:#475569;font-weight:600;">${dashEsc(snap.locText)}</span>
        </div>
        ${gaugesHtml}
      </div>
      <div style="display:flex;justify-content:flex-end;align-items:center;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;">
        <button type="button" class="button button--secondary btn-xs" onclick="window.location.href='sensors.html'">Sensors</button>
        <button type="button" class="button button--primary btn-xs" onclick="window.location.href='compliance.html'">Check Limits</button>
      </div>
    </div>
  `;
}
