var BACKEND_URL = (typeof window !== 'undefined' && window.BACKEND_URL)
  ? window.BACKEND_URL
  : (typeof getBackendUrl === 'function' ? getBackendUrl() : 'http://localhost:3001');
if (typeof window !== 'undefined') {
  window.BACKEND_URL = BACKEND_URL;
}

function setHtmlIfChanged(el, nextHtml) {
  if (!el) return false;
  if (el.__lastHtml === nextHtml) return false;
  el.__lastHtml = nextHtml;
  el.innerHTML = nextHtml;
  return true;
}

let refreshDashboardBusy = false;
let lastDashRefreshSig = '';

async function refreshDashboard() {
  const metricsElement = document.getElementById('metricProjects');
  if (!metricsElement || refreshDashboardBusy) return;
  refreshDashboardBusy = true;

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

    const hasOverviewScope = typeof window.__isOverviewMedSelected === 'function' && window.__isOverviewMedSelected();

    if (!hasOverviewScope) {
      const batches = state.projects || state.batches || [];
      metricsElement.textContent = safeMedicines.length > 0 ? safeMedicines.length : batches.length;

      const connectedSensors = safeSensors.filter(s => s.connectionStatus === 'Connected').length;
      const sessionsEl = document.getElementById('metricSessions');
      if (sessionsEl) {
        sessionsEl.textContent = safeSensors.length;
        sessionsEl.title = `${connectedSensors} Connected`;
      }

      const totalSteps = safeFlows.reduce((sum, f) => sum + ((f.steps && f.steps.length) || 0), 0);
      const complianceEl = document.getElementById('metricCompliance');
      if (complianceEl) {
        complianceEl.textContent = safeFlows.length;
        complianceEl.title = `${totalSteps} configured step(s)`;
      }
    }

    const connectedSensors = safeSensors.filter(s => s.connectionStatus === 'Connected').length;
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
      const nextSensorHtml = safeSensors.length === 0
        ? `<div style="font-size:0.85rem;color:#64748b;padding:10px 0;">No sensors registered yet.</div>`
        : safeSensors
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
      setHtmlIfChanged(sensorListEl, nextSensorHtml);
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
    if (devEl && !hasOverviewScope) devEl.textContent = criticalCount;

    const alertsEl = document.getElementById('criticalAlerts');
    if (alertsEl && !hasOverviewScope) {
      const nextAlertHtml = criticalCount > 0
        ? `<span style="color:#ef4444; font-weight:600;">${criticalCount} Deviation${criticalCount === 1 ? '' : 's'}</span>`
        : (analytical.length === 0 && compResults.length === 0)
          ? `<span style="color:#64748b; font-weight:500;">No evaluations yet</span>`
          : `<span style="color:#16a34a; font-weight:600;">Optimal • 0 Deviations</span>`;
      setHtmlIfChanged(alertsEl, nextAlertHtml);
    }

    const reportsList = document.getElementById('dashboardReports');
    if (reportsList) {
      const recentAudits = (state.auditTrail || []).slice(0, 4);
      let nextReportsHtml = '';
      if (recentAudits.length === 0) {
        nextReportsHtml = '<li style="color:#64748b; font-size:0.9rem;">No audit logs recorded yet.</li>';
      } else {
        const escAud = (v) => String(v === null || v === undefined ? '' : v)
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        nextReportsHtml = recentAudits.map((entry) => {
          let timeStr = '-';
          if (entry.timestamp) {
            timeStr = (typeof window.formatSipDateTime === 'function')
              ? window.formatSipDateTime(entry.timestamp, true)
              : String(entry.timestamp);
          }
          return `
            <li style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; padding:8px 0; border-bottom:1px solid rgba(148,163,184,0.2);">
              <div style="min-width:0; flex:1;">
                <div style="font-size:0.86rem; font-weight:600; color:var(--text, #0f172a); line-height:1.35;">${escAud(entry.activity || '-')}</div>
                <div style="font-size:0.74rem; color:#64748b; margin-top:2px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <span class="badge" style="background:rgba(99,102,241,0.12); color:#4f46e5; padding:1px 7px; border-radius:5px; font-weight:600;">${escAud(entry.module || 'QMS Core')}</span>
                  <span>${escAud(entry.user || 'System')}</span>
                </div>
              </div>
              <span style="font-size:0.74rem; color:#64748b; white-space:nowrap; font-family:monospace;">${escAud(timeStr)}</span>
            </li>
          `;
        }).join('');
      }
      setHtmlIfChanged(reportsList, nextReportsHtml);
    }

    // Maintenance & PM Scheduler summary (prefer live /api/maintenance/overview, fallback to state.maintenanceSchedules)
    const maintOverview = await fetch(`${BACKEND_URL}/api/maintenance/overview`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let overdueMaint = 0;
    let dueSoonMaint = 0;

    if (maintOverview && typeof maintOverview.overdueCount === 'number') {
      overdueMaint = maintOverview.overdueCount;
      dueSoonMaint = (maintOverview.criticalDueCount || 0) + (maintOverview.dueSoonCount || 0);
    } else {
      const maintSchedules = state.maintenanceSchedules || [];
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      maintSchedules.forEach(s => {
        const dueStr = s.next_due_date || s.nextDueDate;
        if (s.status !== 'PAUSED' && s.status !== 'COMPLETED' && dueStr) {
          const d = new Date(dueStr);
          d.setHours(0, 0, 0, 0);
          const diffDays = Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          if (diffDays < 0) overdueMaint++;
          else if (diffDays <= 7) dueSoonMaint++;
        }
      });
    }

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
    const nextRefreshSig = `${safeMedicines.length}|${safeFlows.length}|${safeSensors.map(s => `${s.id}:${s.connectionStatus}`).join(',')}|${analytical.length}|${criticalCount}|${overdueMaint}|${dueSoonMaint}`;
    if (nextRefreshSig !== lastDashRefreshSig) {
      lastDashRefreshSig = nextRefreshSig;
      if (typeof window.__applyOverviewMedicineScope === 'function') {
        window.__applyOverviewMedicineScope();
      }
    }
  } catch (err) {
    console.error('Failed to load dashboard data:', err);
  } finally {
    refreshDashboardBusy = false;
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
    const nextChecklistHtml = steps
      .map((s) => `<div class="setup-checklist-item ${s.done ? 'done' : ''}" style="cursor:pointer;" onclick="window.location.href='${s.href}'">${s.done ? '✓' : '○'} ${s.label}</div>`)
      .join('');
    setHtmlIfChanged(checklistEl, nextChecklistHtml);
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

// Periodic poll using configured Refresh Rate setting
  let dashRefreshTimer = null;
  function scheduleDashboardRefresh() {
    if (dashRefreshTimer) clearInterval(dashRefreshTimer);
    const ms = (typeof window.getSipSettings === 'function' && Number(window.getSipSettings().refreshRate)) || 10000;
    dashRefreshTimer = setInterval(refreshDashboard, Math.max(3000, ms));
  }
  scheduleDashboardRefresh();
  window.addEventListener('sip-settings-updated', scheduleDashboardRefresh);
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
      let pct = 0;
      let barColor = '#cbd5e1';
      if (val !== null && min !== null && max !== null && max > min) {
        pct = Math.max(4, Math.min(96, ((val - min) / (max - min)) * 100));
        if (val < min || val > max) barColor = '#ef4444';
        else barColor = '#16a34a';
      } else if (val !== null) {
        pct = 65;
        barColor = '#0284c7';
      }
      gaugeRows.push({
        label: `${p.parameterName} (${sens.sensorName})`,
        valText: val !== null ? `${val}${p.unit ? ' ' + p.unit : ''}` : 'No live reading',
        limText: (min !== null || max !== null) ? `${min ?? '–'}..${max ?? '–'}` : 'No Limit',
        pct,
        barColor,
        href: `process-monitoring.html`,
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
      pct: 0,
      barColor: '#cbd5e1',
      href: 'analytical.html',
      min,
      max,
    });
  });

  const gaugesHtml = gaugeRows.length === 0
    ? `<div style="font-size:0.84rem;color:#64748b;padding:12px 0;">No sensors or manual checks assigned to this step yet.</div>`
    : gaugeRows.map((g) => `
      <div onclick="window.location.href='${g.href}'" style="margin-bottom:10px;cursor:pointer;padding:10px 14px;border-radius:10px;background:#ffffff;border:1.5px solid #94a3b8;transition:border-color 0.15s ease;">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.84rem;gap:10px;">
          <strong style="color:#0f172a;">${dashEsc(g.label)}</strong>
          <span style="color:#334155;font-weight:600;">${dashEsc(g.valText)} <span style="color:#64748b;">[${dashEsc(g.limText)}]</span> <span style="color:#2563eb;font-size:0.76rem;font-weight:700;margin-left:8px;">Open →</span></span>
        </div>
      </div>`).join('');

  inspEl.innerHTML = `
    <div style="background:#f8fafc;border:1.5px solid #94a3b8;border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:10px;flex-wrap:wrap;">
          <strong style="font-size:0.95rem;color:#0f172a;">Step ${dashEsc(step.stepOrder)}: ${dashEsc(step.stepName)}</strong>
          <span style="font-size:0.8rem;color:#334155;font-weight:600;">${dashEsc(snap.locText)}</span>
        </div>
        ${gaugesHtml}
      </div>
      <div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:10px;padding-top:10px;border-top:1.5px solid #cbd5e1;">
        <button type="button" class="button button--secondary btn-xs" onclick="window.location.href='sensors.html'">Sensors</button>
        <button type="button" class="button button--primary btn-xs" onclick="window.location.href='compliance.html'">Check Limits</button>
      </div>
    </div>
  `;
}

// ============================================================================
// Dashboard Medicine Explorer:
// Registered Medicines -> Process Flows & Combinations -> Raw Materials & Sensors
// ============================================================================
(function () {
  let exMeds = [];
  let exFlows = [];
  let exSensors = [];
  let exAnalyticalData = [];
  let exDeviations = [];
  let exConditions = [];
  let exAssignsByFlow = new Map();
  let selectedMedId = '';
  let overviewMedId = ''; // med.id or 'ALL'
  let overviewStageKey = ''; // `${flowId}::${stepId}`
  let overviewComplianceOpen = false;
  let overviewChartType = 'all'; // 'all' | 'graph'
  let explodedMedId = ''; // med.id or 'ALL'
  let scadaExplodedMode = false;
  let scadaTreeDir = 'vertical'; // 'vertical' | 'horizontal'
  let scadaExplodedSensorFilter = 'all'; // 'all' | 'with' | 'without'
  const expandedFlowsMap = new Map(); // flowId -> 'all' | 'rm' | 'sensors'
  const expandedStagesSet = new Set(); // `${flowId}::${stepId}`

  function getBase() {
    if (typeof window !== 'undefined' && window.BACKEND_URL) return window.BACKEND_URL;
    if (typeof window !== 'undefined' && window.location) {
      return `${window.location.protocol}//${window.location.hostname}:3001`;
    }
    return 'http://127.0.0.1:3001';
  }

  function exEsc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getFlowComboRms(flow, med) {
    const rmMap = new Map(((med && med.rawMaterials) || []).map((r) => [r.id, r]));
    return (flow.selectedRawMaterialIds || []).map((id) => rmMap.get(id)).filter(Boolean);
  }

  function getFlowSensorsWithSteps(flow) {
    const sensorMap = new Map(exSensors.map((s) => [s.id, s]));
    const assigns = exAssignsByFlow.get(flow.id) || [];
    const results = [];
    const seen = new Set();

    (flow.steps || []).forEach((st) => {
      const sIds = new Set(Array.isArray(st.integratedSensorIds) ? st.integratedSensorIds : []);
      assigns.forEach((a) => {
        const sid = a.sensorId || (a.sensor && a.sensor.id);
        if (a.stepId === st.id && sid) {
          sIds.add(sid);
          if (a.sensor && !sensorMap.has(sid)) sensorMap.set(sid, a.sensor);
        }
      });
      sIds.forEach((sid) => {
        const sensor = sensorMap.get(sid);
        if (!sensor) return;
        const key = `${st.id}||${sid}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push({ stepName: st.stepName || `Step ${st.stepOrder || ''}`, sensor });
      });
    });

    return results;
  }

  function renderMedicinesRow() {
    const grid = document.getElementById('dashMedExplorerGrid');
    if (!grid) return;

    if (exMeds.length === 0) {
      grid.innerHTML = `<div style="color:#64748b;font-size:0.86rem;padding:8px 0;">No medicines registered yet. <a href="batches.html">Register a medicine →</a></div>`;
      return;
    }

    grid.innerHTML = exMeds
      .map((m) => {
        const medFlows = exFlows.filter((f) => f.medicinePk === m.id);
        const isActive = m.id === selectedMedId;
        return `
          <div class="medicine-compact-box ${isActive ? 'sc-step-card--active' : ''}" onclick="selectDashExplorerMed('${exEsc(m.id)}')" style="border:${isActive ? '2.5px solid var(--primary,#2563eb)' : '1.5px solid #475569'};background:${isActive ? 'color-mix(in srgb,var(--primary,#2563eb) 8%,#fff)' : '#ffffff'};box-shadow:0 2px 8px rgba(15,23,42,0.06);">
            <div>
              <div class="medicine-compact-name" style="color:#0f172a;font-weight:800;">${exEsc(m.medicineName)}</div>
              <div class="medicine-compact-sub" style="color:#334155;font-weight:600;">${exEsc(m.medicineId || '')}${m.strength ? ` • ${exEsc(m.strength)}` : ''}</div>
            </div>
            <div class="medicine-compact-counts" style="color:#1e293b;font-weight:700;">
              ${medFlows.length} Process Flow${medFlows.length !== 1 ? 's' : ''} • ${(m.rawMaterials || []).length} Raw Material${(m.rawMaterials || []).length !== 1 ? 's' : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function getStageSensors(flow, stepId) {
    const sensorMap = new Map(exSensors.map((s) => [s.id, s]));
    const assigns = exAssignsByFlow.get(flow.id) || [];
    const st = (flow.steps || []).find((x) => x.id === stepId);
    const sIds = new Set(st && Array.isArray(st.integratedSensorIds) ? st.integratedSensorIds : []);
    assigns.forEach((a) => {
      const sid = a.sensorId || (a.sensor && a.sensor.id);
      if (a.stepId === stepId && sid) {
        sIds.add(sid);
        if (a.sensor && !sensorMap.has(sid)) sensorMap.set(sid, a.sensor);
      }
    });
    return Array.from(sIds).map((sid) => sensorMap.get(sid)).filter(Boolean);
  }

  function buildSensorLeafHtml(f, stepName, sensor) {
    const isOn = sensor.connectionStatus === 'Connected' || sensor.connectionStatus === 'Active';
    const badgeBg = isOn ? '#dcfce7' : '#f1f5f9';
    const badgeFg = isOn ? '#166534' : '#475569';
    return `
      <div title="${exEsc(sensor.sensorCode)} • ${exEsc(stepName)} • ${exEsc(sensor.protocol || '-')}" style="display:inline-flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;border-radius:10px;background:#ffffff;border:1.5px solid #0284c7;border-left:5px solid #0369a1;box-shadow:0 2px 6px rgba(2,132,199,0.1);width:fit-content;max-width:100%;">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;">
          <span class="scada-led ${isOn ? 'scada-led--on' : 'scada-led--off'}"></span>
          <strong style="color:#0f172a;font-size:0.82rem;white-space:nowrap;">${exEsc(sensor.sensorName)}</strong>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <span style="background:${badgeBg};color:${badgeFg};padding:2px 7px;border-radius:999px;font-size:0.68rem;font-weight:700;white-space:nowrap;">${isOn ? 'Active' : 'Inactive'}</span>
          <button type="button" onclick="event.stopPropagation(); openFlowTelemetryPopup('${exEsc(f.id)}', '${exEsc(sensor.id)}')" title="Compliance Graph — ${exEsc(sensor.sensorName)}" style="display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:6px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid #c7d2fe;background:linear-gradient(135deg,#eef2ff,#f5f3ff);color:#4338ca;box-shadow:0 1px 2px rgba(67,56,202,0.08);">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>
            <span>Graph</span>
          </button>
        </div>
      </div>
    `;
  }

  function buildRmLeafHtml(rm) {
    const batches = rm.batches || [];
    const latestBatch = batches[batches.length - 1];
    return `
      <div title="${exEsc(rm.specification || 'Standard')} • ${exEsc(rm.quantityPerBatch || '-')}" style="display:inline-flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;border-radius:10px;background:#ffffff;border:1.5px solid #059669;border-left:5px solid #047857;box-shadow:0 2px 6px rgba(5,150,105,0.1);width:fit-content;max-width:100%;">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;">
          <span class="scada-led scada-led--on"></span>
          <strong style="color:#0f172a;font-size:0.82rem;white-space:nowrap;">${exEsc(rm.materialName)}</strong>
          ${rm.quantityPerBatch ? `<span style="color:#334155;font-size:0.76rem;font-weight:600;white-space:nowrap;">• ${exEsc(rm.quantityPerBatch)}</span>` : ''}
        </div>
        <span style="font-size:0.7rem;color:#064e3b;background:#d1fae5;border:1px solid #10b981;padding:2px 8px;border-radius:999px;font-family:monospace;font-weight:800;white-space:nowrap;">${latestBatch ? exEsc(latestBatch.batchNumber) : 'No batch'}</span>
      </div>
    `;
  }

  const BRANCH_COLORS = ['#4f46e5', '#0d9488', '#0284c7', '#9333ea', '#d97706'];

  function buildParentStem(color) {
    return `<div style="width:2.5px;height:20px;background:${color};margin:0 auto;"></div>`;
  }

  function buildHorizParentStem(color) {
    return `<div style="width:22px;height:2.5px;background:${color};flex-shrink:0;"></div>`;
  }

  function buildHorizBranchConnector(idx, total, color) {
    const topBg = idx > 0 ? `background:${color};` : '';
    const botBg = idx < total - 1 ? `background:${color};` : '';
    return `
      <div style="position:relative;width:24px;align-self:stretch;flex-shrink:0;">
        ${total > 1 ? `<div style="position:absolute;left:0;top:0;height:50%;width:2.5px;${topBg}"></div>` : ''}
        ${total > 1 ? `<div style="position:absolute;left:0;bottom:0;height:50%;width:2.5px;${botBg}"></div>` : ''}
        <div style="position:absolute;left:0;top:50%;transform:translateY(-50%);height:2.5px;width:24px;background:${color};"></div>
        <span style="position:absolute;right:-3px;top:50%;transform:translateY(-50%);width:7px;height:7px;border-radius:50%;background:${color};"></span>
      </div>
    `;
  }

  function buildBranchConnector(idx, total, color) {
    const leftBg = idx > 0 ? `background:${color};` : '';
    const rightBg = idx < total - 1 ? `background:${color};` : '';
    return `
      <div style="position:relative;height:22px;width:100%;">
        ${total > 1 ? `<div style="position:absolute;top:0;left:0;width:50%;height:2.5px;${leftBg}"></div>` : ''}
        ${total > 1 ? `<div style="position:absolute;top:0;right:0;width:50%;height:2.5px;${rightBg}"></div>` : ''}
        <div style="position:absolute;top:0;left:50%;transform:translateX(-50%);width:2.5px;height:22px;background:${color};"></div>
        <span style="position:absolute;bottom:-3px;left:50%;transform:translateX(-50%);width:7px;height:7px;border-radius:50%;background:${color};"></span>
      </div>
    `;
  }

  window.openStageSensorsPopup = function openStageSensorsPopup(flowId, stepId) {
    const flow = exFlows.find((f) => f.id === flowId);
    if (!flow) return;
    const st = (flow.steps || []).find((x) => x.id === stepId);
    const stName = (st && st.stepName) || 'Stage';
    const stSensors = getStageSensors(flow, stepId);
    const listHtml = stSensors.length === 0
      ? '<div style="color:#64748b;font-size:0.86rem;">No sensors assigned to this stage.</div>'
      : `<div style="display:flex;flex-direction:column;gap:8px;max-height:55vh;overflow-y:auto;">
          ${stSensors.map((sensor) => {
            const isOn = sensor.connectionStatus === 'Connected' || sensor.connectionStatus === 'Active';
            const badgeBg = isOn ? '#dcfce7' : '#f1f5f9';
            const badgeFg = isOn ? '#166534' : '#475569';
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <span class="scada-led ${isOn ? 'scada-led--on' : 'scada-led--off'}"></span>
                  <div>
                    <div style="font-weight:700;color:#0c4a6e;font-size:0.86rem;">${exEsc(sensor.sensorName)}</div>
                    <div style="font-size:0.74rem;color:#64748b;">${exEsc(sensor.sensorCode || '')}${sensor.protocol ? ` • ${exEsc(sensor.protocol)}` : ''}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                  <span style="background:${badgeBg};color:${badgeFg};padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;">${isOn ? 'Active' : 'Inactive'}</span>
                  <button type="button" onclick="openFlowTelemetryPopup('${exEsc(flow.id)}', '${exEsc(sensor.id)}')" style="display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 10px;border-radius:7px;font-size:0.74rem;font-weight:700;cursor:pointer;border:1px solid #c7d2fe;background:linear-gradient(135deg,#eef2ff,#f5f3ff);color:#4338ca;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>
                    <span>Graph</span>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
         </div>`;
    if (typeof openModal === 'function') {
      openModal(`Sensors — ${exEsc(stName)} (${stSensors.length})`, listHtml);
    }
  };

  function buildStageChildrenBranchHtml(f, stName, stageRms, stSensors, flowColor, stepId = '') {
    const branches = [];
    if (stageRms.length > 0) {
      branches.push({
        color: '#059669',
        fg: '#064e3b',
        bg: '#d1fae5',
        border: '#059669',
        title: `🧪 Raw Materials (${stageRms.length})`,
        items: stageRms.map(buildRmLeafHtml),
      });
    }
    if (stSensors.length > 0) {
      const shownSensors = stSensors.length > 5 ? stSensors.slice(0, 5) : stSensors;
      const extraCount = stSensors.length - shownSensors.length;
      const items = shownSensors.map((s) => buildSensorLeafHtml(f, stName, s));
      if (extraCount > 0) {
        items.push(`<button type="button" onclick="event.stopPropagation(); openStageSensorsPopup('${exEsc(f.id)}', '${exEsc(stepId)}')" style="padding:5px 12px;border-radius:999px;font-size:0.72rem;font-weight:800;cursor:pointer;border:1.5px dashed #0284c7;background:#e0f2fe;color:#0c4a6e;white-space:nowrap;">Show More (+${extraCount} sensors)</button>`);
      }
      branches.push({
        color: '#0284c7',
        fg: '#0c4a6e',
        bg: '#e0f2fe',
        border: '#0284c7',
        title: `📡 Sensors (${stSensors.length})`,
        items,
      });
    }
    if (branches.length === 0) {
      return scadaTreeDir === 'horizontal'
        ? `<div style="margin-left:10px;font-size:0.71rem;color:#94a3b8;font-style:italic;white-space:nowrap;">No materials or sensors</div>`
        : `<div style="margin-top:8px;font-size:0.71rem;color:#94a3b8;font-style:italic;text-align:center;">No materials or sensors</div>`;
    }
    if (scadaTreeDir === 'horizontal') {
      return `
        ${buildHorizParentStem(flowColor)}
        <div style="display:flex;flex-direction:column;justify-content:center;gap:0;">
          ${branches.map((b, bIdx) => `
            <div style="display:flex;align-items:center;">
              ${buildHorizBranchConnector(bIdx, branches.length, b.color)}
              <div style="padding:4px 10px;margin:6px 0 6px 6px;border-radius:999px;background:${b.bg};border:1.5px solid ${b.border};font-size:0.68rem;font-weight:800;color:${b.fg || b.color};text-transform:uppercase;letter-spacing:0.04em;white-space:nowrap;">${b.title}</div>
              ${buildHorizParentStem(b.color)}
              <div style="display:flex;flex-direction:column;justify-content:center;gap:0;">
                ${b.items.map((itemHtml, iIdx) => `
                  <div style="display:flex;align-items:center;padding:4px 0;">
                    ${buildHorizBranchConnector(iIdx, b.items.length, b.color)}
                    <div style="margin-left:6px;">${itemHtml}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }
    return `
      ${buildParentStem(flowColor)}
      <div style="display:flex;justify-content:center;align-items:flex-start;">
        ${branches.map((b, bIdx) => `
          <div style="display:flex;flex-direction:column;align-items:center;">
            ${buildBranchConnector(bIdx, branches.length, b.color)}
            <div style="display:flex;flex-direction:column;align-items:center;padding:0 10px;">
              <div style="padding:3px 10px;margin-top:4px;border-radius:999px;background:${b.bg};border:1.5px solid ${b.border};font-size:0.67rem;font-weight:800;color:${b.fg || b.color};text-transform:uppercase;letter-spacing:0.04em;white-space:nowrap;">${b.title}</div>
              <div style="width:2px;height:10px;background:${b.color};margin:0 auto;"></div>
              <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">${b.items.join('')}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function buildExplodedFlowHtml(f, med, fIdx = 0, totalFlows = 1) {
    const flowColor = BRANCH_COLORS[fIdx % BRANCH_COLORS.length];
    const rms = getFlowComboRms(f, med);
    const sensors = getFlowSensorsWithSteps(f);
    const allSteps = (f.steps || []).slice().sort((a, b) => (a.stepOrder || 0) - (b.stepOrder || 0));
    const steps = allSteps.filter((st) => {
      if (scadaExplodedSensorFilter === 'with') return getStageSensors(f, st.id).length > 0;
      return true;
    });
    const comboChips = rms.length > 0
      ? rms.map((r) => `<span class="pf-rm-chip pf-rm-chip--small">${exEsc(r.materialName)}</span>`).join('')
      : '<span style="font-size:0.72rem;color:#64748b;">No raw materials</span>';

    if (scadaTreeDir === 'horizontal') {
      const hStagesHtml = steps.length === 0
        ? `<div class="scada-tree-leaf" style="color:#64748b;margin-left:8px;">No matching stages</div>`
        : `
          ${buildHorizParentStem(flowColor)}
          <div style="display:flex;flex-direction:column;justify-content:center;gap:0;">
            ${steps.map((st, idx) => {
              const stName = st.stepName || `Stage ${st.stepOrder || idx + 1}`;
              const stSensors = scadaExplodedSensorFilter === 'without' ? [] : getStageSensors(f, st.id);
              const isFirstOrRmStage = (st.stepOrder === 1) || String(stName).toLowerCase().includes('raw material');
              const stageRms = Array.isArray(st.rawMaterialIds) && st.rawMaterialIds.length > 0
                ? rms.filter((r) => st.rawMaterialIds.includes(r.id))
                : (isFirstOrRmStage ? rms : []);
              return `
                <div style="display:flex;align-items:center;padding:6px 0;">
                  ${buildHorizBranchConnector(idx, steps.length, flowColor)}
                  <div style="display:inline-flex;align-items:center;gap:7px;padding:7px 12px;margin-left:6px;border-radius:999px;background:#ffffff;border:1.5px solid ${flowColor};box-shadow:0 2px 6px rgba(15,23,42,0.05);white-space:nowrap;">
                    <span style="font-size:0.65rem;font-weight:800;color:#ffffff;background:${flowColor};padding:2px 7px;border-radius:999px;">S${st.stepOrder || idx + 1}</span>
                    <strong style="font-size:0.8rem;color:#0f172a;">${exEsc(stName)}</strong>
                  </div>
                  ${buildStageChildrenBranchHtml(f, stName, stageRms, stSensors, flowColor, st.id)}
                </div>
              `;
            }).join('')}
          </div>
        `;
      return `
        <div style="display:flex;align-items:center;padding:10px 0;">
          ${buildHorizBranchConnector(fIdx, totalFlows, flowColor)}
          <div style="width:fit-content;min-width:230px;max-width:280px;padding:10px 14px;margin-left:6px;border-radius:12px;background:#ffffff;border:1.5px solid ${flowColor};border-left:4px solid ${flowColor};box-shadow:0 2px 8px rgba(15,23,42,0.06);">
            <div style="display:flex;align-items:center;gap:7px;margin-bottom:5px;">
              <span class="scada-led ${sensors.some((x) => x.sensor.connectionStatus === 'Connected' || x.sensor.connectionStatus === 'Active') ? 'scada-led--on' : 'scada-led--off'}"></span>
              <strong style="font-size:0.85rem;color:#1e1b4b;">${exEsc(f.flowName)}</strong>
            </div>
            <div class="pf-rm-chips" style="gap:4px;margin-bottom:4px;">${comboChips}</div>
            <div style="font-size:0.68rem;color:${flowColor};font-weight:700;font-family:monospace;">${steps.length} Stages${scadaExplodedSensorFilter === 'without' ? '' : ` • ${sensors.length} Sensors`}</div>
          </div>
          ${hStagesHtml}
        </div>
      `;
    }

    const stagesHtml = steps.length === 0
      ? `<div class="scada-tree-leaf" style="color:#64748b;margin-top:8px;">No matching stages</div>`
      : `
        ${buildParentStem(flowColor)}
        <div style="display:flex;justify-content:center;align-items:flex-start;">
          ${steps.map((st, idx) => {
            const stName = st.stepName || `Stage ${st.stepOrder || idx + 1}`;
            const stSensors = scadaExplodedSensorFilter === 'without' ? [] : getStageSensors(f, st.id);
            const isFirstOrRmStage = (st.stepOrder === 1) || String(stName).toLowerCase().includes('raw material');
            const stageRms = Array.isArray(st.rawMaterialIds) && st.rawMaterialIds.length > 0
              ? rms.filter((r) => st.rawMaterialIds.includes(r.id))
              : (isFirstOrRmStage ? rms : []);

            return `
              <div style="display:flex;flex-direction:column;align-items:center;">
                ${buildBranchConnector(idx, steps.length, flowColor)}
                <div style="display:flex;flex-direction:column;align-items:center;padding:0 10px;">
                  <div style="display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;background:#ffffff;border:1.5px solid ${flowColor};box-shadow:0 2px 6px rgba(15,23,42,0.05);white-space:nowrap;">
                    <span style="font-size:0.65rem;font-weight:800;color:#ffffff;background:${flowColor};padding:2px 7px;border-radius:999px;">S${st.stepOrder || idx + 1}</span>
                    <strong style="font-size:0.8rem;color:#0f172a;">${exEsc(stName)}</strong>
                  </div>
                  ${buildStageChildrenBranchHtml(f, stName, stageRms, stSensors, flowColor, st.id)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

    return `
      <div style="display:flex;flex-direction:column;align-items:center;">
        ${buildBranchConnector(fIdx, totalFlows, flowColor)}
        <div style="display:flex;flex-direction:column;align-items:center;padding:0 16px;">
          <div style="width:fit-content;min-width:240px;max-width:300px;padding:12px 16px;border-radius:14px;background:#ffffff;border:2px solid ${flowColor};border-top:4px solid ${flowColor};box-shadow:0 4px 12px rgba(15,23,42,0.08);text-align:center;">
            <div style="display:flex;justify-content:center;align-items:center;gap:7px;margin-bottom:5px;">
              <span class="scada-led ${sensors.some((x) => x.sensor.connectionStatus === 'Connected' || x.sensor.connectionStatus === 'Active') ? 'scada-led--on' : 'scada-led--off'}"></span>
              <strong style="font-size:0.86rem;color:#1e1b4b;">${exEsc(f.flowName)}</strong>
            </div>
            <div class="pf-rm-chips" style="justify-content:center;gap:4px;margin-bottom:4px;">${comboChips}</div>
            <div style="font-size:0.68rem;color:${flowColor};font-weight:700;font-family:monospace;">${steps.length} Stages • ${sensors.length} Sensors</div>
          </div>
          ${stagesHtml}
        </div>
      </div>
    `;
  }

  function buildFlowTreeRowHtml(f, med, flowMode, fIdx = 0, totalFlows = 1) {
    const flowColor = BRANCH_COLORS[fIdx % BRANCH_COLORS.length];
    const isActive = Boolean(flowMode);
    const rms = getFlowComboRms(f, med);
    const sensors = getFlowSensorsWithSteps(f);
    const steps = (f.steps || []).slice().sort((a, b) => (a.stepOrder || 0) - (b.stepOrder || 0));
    const comboChips = rms.length > 0
      ? rms.map((r) => `<span class="pf-rm-chip pf-rm-chip--small">${exEsc(r.materialName)}</span>`).join('')
      : '<span style="font-size:0.72rem;color:#64748b;">No raw materials</span>';

    const rmActive = flowMode === 'rm';
    const sensActive = flowMode === 'sensors';

    if (scadaTreeDir === 'horizontal') {
      const hBranchStagesHtml = !isActive ? '' : (filteredStepsList => filteredStepsList.length === 0
        ? `<div class="scada-tree-leaf" style="color:#64748b;margin-left:8px;">No matching stages</div>`
        : `
          ${buildHorizParentStem(flowColor)}
          <div style="display:flex;flex-direction:column;justify-content:center;gap:0;">
            ${filteredStepsList.map(({ st, idx, stName, stageRms, stSensors, visibleRms, visibleSensors }, vIdx) => {
              const stageKey = `${f.id}::${st.id}`;
              const isStageOpen = rmActive || sensActive || expandedStagesSet.has(stageKey);
              return `
                <div style="display:flex;align-items:center;padding:5px 0;">
                  ${buildHorizBranchConnector(vIdx, filteredStepsList.length, flowColor)}
                  <div onclick="event.stopPropagation(); toggleDashExplorerStage('${exEsc(f.id)}', '${exEsc(st.id)}')" style="display:inline-flex;align-items:center;gap:7px;padding:7px 12px;margin-left:6px;border-radius:999px;background:${isStageOpen ? '#eef2ff' : '#ffffff'};border:1.5px solid ${isStageOpen ? flowColor : '#cbd5e1'};cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,0.05);white-space:nowrap;transition:all 0.15s ease;">
                    <span style="font-size:0.65rem;font-weight:800;color:#ffffff;background:${isStageOpen ? flowColor : '#64748b'};padding:2px 7px;border-radius:999px;">S${st.stepOrder || idx + 1}</span>
                    <strong style="font-size:0.8rem;color:#0f172a;">${exEsc(stName)}</strong>
                    ${stageRms.length > 0 ? `<span style="font-size:0.65rem;font-weight:700;padding:1px 5px;border-radius:999px;background:#ecfdf5;color:#059669;">🧪${stageRms.length}</span>` : ''}
                    ${stSensors.length > 0 ? `<span style="font-size:0.65rem;font-weight:700;padding:1px 5px;border-radius:999px;background:#ecfeff;color:#0284c7;">📡${stSensors.length}</span>` : ''}
                  </div>
                  ${isStageOpen ? buildStageChildrenBranchHtml(f, stName, visibleRms, visibleSensors, flowColor, st.id) : ''}
                </div>
              `;
            }).join('')}
          </div>
        `)(steps.map((st, idx) => {
          const stName = st.stepName || `Stage ${st.stepOrder || idx + 1}`;
          const stSensors = getStageSensors(f, st.id);
          const isFirstOrRmStage = idx === 0 || String(stName).toLowerCase().includes('raw material');
          const stageRms = Array.isArray(st.rawMaterialIds) && st.rawMaterialIds.length > 0
            ? rms.filter((r) => st.rawMaterialIds.includes(r.id))
            : (isFirstOrRmStage ? rms : []);
          const visibleRms = (flowMode === 'all' || flowMode === 'rm') ? stageRms : [];
          const visibleSensors = (flowMode === 'all' || flowMode === 'sensors') ? stSensors : [];
          if ((rmActive && visibleRms.length === 0) || (sensActive && visibleSensors.length === 0)) return null;
          return { st, idx, stName, stageRms, stSensors, visibleRms, visibleSensors };
        }).filter(Boolean));

      return `
        <div style="display:flex;align-items:center;padding:10px 0;">
          ${buildHorizBranchConnector(fIdx, totalFlows, flowColor)}
          <div onclick="selectDashExplorerFlow('${exEsc(f.id)}', 'all')" style="width:fit-content;min-width:230px;max-width:280px;padding:10px 14px;margin-left:6px;border-radius:12px;background:#ffffff;border:1.5px solid ${isActive ? flowColor : '#cbd5e1'};border-left:4px solid ${flowColor};cursor:pointer;box-shadow:0 2px 8px rgba(15,23,42,0.06);">
            <div style="display:flex;align-items:center;gap:7px;margin-bottom:5px;">
              <span class="scada-led ${sensors.some((x) => x.sensor.connectionStatus === 'Connected' || x.sensor.connectionStatus === 'Active') ? 'scada-led--on' : 'scada-led--off'}"></span>
              <strong style="font-size:0.85rem;color:#1e1b4b;">${exEsc(f.flowName)}</strong>
            </div>
            <div class="pf-rm-chips" style="gap:4px;margin-bottom:6px;">${comboChips}</div>
            <div style="display:flex;align-items:center;gap:6px;padding-top:5px;border-top:1px dashed #c7d2fe;">
              <button type="button" onclick="event.stopPropagation(); selectDashExplorerFlow('${exEsc(f.id)}', 'rm')" title="Raw Materials (${rms.length})" style="display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 7px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${rmActive ? '#059669' : '#6ee7b7'};background:${rmActive ? '#d1fae5' : '#ecfdf5'};color:#065f46;">
                <span>🧪</span><span>${rms.length}</span>
              </button>
              <button type="button" onclick="event.stopPropagation(); selectDashExplorerFlow('${exEsc(f.id)}', 'sensors')" title="Integrated Sensors (${sensors.length})" style="display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 7px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${sensActive ? '#0284c7' : '#7dd3fc'};background:${sensActive ? '#bae6fd' : '#ecfeff'};color:#0c4a6e;">
                <span>📡</span><span>${sensors.length}</span>
              </button>
            </div>
          </div>
          ${hBranchStagesHtml}
        </div>
      `;
    }

    let branchStagesHtml = '';
    if (isActive) {
      const showRm = flowMode === 'all' || flowMode === 'rm';
      const showSensors = flowMode === 'all' || flowMode === 'sensors';

      const filteredSteps = steps.map((st, idx) => {
        const stName = st.stepName || `Stage ${st.stepOrder || idx + 1}`;
        const stSensors = getStageSensors(f, st.id);
        const isFirstOrRmStage = idx === 0 || String(stName).toLowerCase().includes('raw material');
        const stageRms = Array.isArray(st.rawMaterialIds) && st.rawMaterialIds.length > 0
          ? rms.filter((r) => st.rawMaterialIds.includes(r.id))
          : (isFirstOrRmStage ? rms : []);
        const visibleRms = showRm ? stageRms : [];
        const visibleSensors = showSensors ? stSensors : [];
        if ((rmActive && visibleRms.length === 0) || (sensActive && visibleSensors.length === 0)) return null;
        return { st, idx, stName, stageRms, stSensors, visibleRms, visibleSensors };
      }).filter(Boolean);

      branchStagesHtml = filteredSteps.length === 0
        ? `<div class="scada-tree-leaf" style="color:#64748b;margin-top:8px;">No matching stages</div>`
        : `
          ${buildParentStem(flowColor)}
          <div style="display:flex;justify-content:center;align-items:flex-start;">
            ${filteredSteps.map(({ st, idx, stName, stageRms, stSensors, visibleRms, visibleSensors }, vIdx) => {
              const stageKey = `${f.id}::${st.id}`;
              const isStageOpen = rmActive || sensActive || expandedStagesSet.has(stageKey);
              return `
                <div style="display:flex;flex-direction:column;align-items:center;">
                  ${buildBranchConnector(vIdx, filteredSteps.length, flowColor)}
                  <div style="display:flex;flex-direction:column;align-items:center;padding:0 10px;">
                    <div onclick="event.stopPropagation(); toggleDashExplorerStage('${exEsc(f.id)}', '${exEsc(st.id)}')" style="display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;background:${isStageOpen ? '#eef2ff' : '#ffffff'};border:1.5px solid ${isStageOpen ? flowColor : '#cbd5e1'};cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,0.05);white-space:nowrap;transition:all 0.15s ease;">
                      <span style="font-size:0.65rem;font-weight:800;color:#ffffff;background:${isStageOpen ? flowColor : '#64748b'};padding:2px 7px;border-radius:999px;">S${st.stepOrder || idx + 1}</span>
                      <strong style="font-size:0.8rem;color:#0f172a;">${exEsc(stName)}</strong>
                      ${stageRms.length > 0 ? `<span style="font-size:0.65rem;font-weight:700;padding:1px 5px;border-radius:999px;background:#ecfdf5;color:#059669;">🧪${stageRms.length}</span>` : ''}
                      ${stSensors.length > 0 ? `<span style="font-size:0.65rem;font-weight:700;padding:1px 5px;border-radius:999px;background:#ecfeff;color:#0284c7;">📡${stSensors.length}</span>` : ''}
                    </div>
                    ${isStageOpen ? buildStageChildrenBranchHtml(f, stName, visibleRms, visibleSensors, flowColor, st.id) : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
    }

    return `
      <div style="display:flex;flex-direction:column;align-items:center;">
        ${buildBranchConnector(fIdx, totalFlows, flowColor)}
        <div style="display:flex;flex-direction:column;align-items:center;padding:0 16px;">
          <div onclick="selectDashExplorerFlow('${exEsc(f.id)}', 'all')" style="width:fit-content;min-width:240px;max-width:300px;padding:12px 16px;border-radius:14px;background:#ffffff;border:${isActive ? `2px solid ${flowColor}` : '1.5px solid #475569'};border-top:4px solid ${flowColor};cursor:pointer;box-shadow:0 4px 12px rgba(15,23,42,0.08);text-align:center;">
            <div style="display:flex;justify-content:center;align-items:center;gap:7px;margin-bottom:5px;">
              <span class="scada-led ${sensors.some((x) => x.sensor.connectionStatus === 'Connected' || x.sensor.connectionStatus === 'Active') ? 'scada-led--on' : 'scada-led--off'}"></span>
              <strong style="font-size:0.86rem;color:#1e1b4b;">${exEsc(f.flowName)}</strong>
            </div>
            <div class="pf-rm-chips" style="justify-content:center;gap:4px;margin-bottom:6px;">${comboChips}</div>
            <div style="display:flex;justify-content:center;align-items:center;gap:6px;padding-top:5px;border-top:1px dashed #c7d2fe;">
              <button type="button" onclick="event.stopPropagation(); selectDashExplorerFlow('${exEsc(f.id)}', 'rm')" title="Raw Materials (${rms.length})" style="display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 7px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${rmActive ? '#059669' : '#6ee7b7'};background:${rmActive ? '#d1fae5' : '#ecfdf5'};color:#065f46;">
                <span>🧪</span><span>${rms.length}</span>
              </button>
              <button type="button" onclick="event.stopPropagation(); selectDashExplorerFlow('${exEsc(f.id)}', 'sensors')" title="Integrated Sensors (${sensors.length})" style="display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 7px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${sensActive ? '#0284c7' : '#7dd3fc'};background:${sensActive ? '#bae6fd' : '#ecfeff'};color:#0c4a6e;">
                <span>📡</span><span>${sensors.length}</span>
              </button>
            </div>
          </div>
          ${branchStagesHtml}
        </div>
      </div>
    `;
  }

  window.toggleDashExplorerStage = function toggleDashExplorerStage(flowId, stepId) {
    const key = `${flowId}::${stepId}`;
    if (expandedStagesSet.has(key)) {
      expandedStagesSet.delete(key);
    } else {
      expandedStagesSet.add(key);
    }
    renderFlowsAndSidePanel();
  };

  function renderFlowsAndSidePanel() {
    const wrap = document.getElementById('dashMedExplorerFlowsWrap');
    const titleEl = document.getElementById('dashMedFlowsTitle');
    const listEl = document.getElementById('dashMedFlowsList');
    const gridEl = document.getElementById('dashMedExplorerGrid');
    if (!wrap || !listEl) return;

    if (scadaExplodedMode) {
      if (gridEl) gridEl.style.display = 'none';
      wrap.style.display = 'block';
      const targetMeds = explodedMedId && explodedMedId !== 'ALL'
        ? exMeds.filter((m) => m.id === explodedMedId)
        : exMeds;
      if (titleEl) {
        const scopeLabel = targetMeds.length === 1 && explodedMedId !== 'ALL'
          ? targetMeds[0].medicineName
          : `All Registered Medicines (${targetMeds.length})`;
        titleEl.innerHTML = `<span>Exploded SCADA Hierarchy — ${exEsc(scopeLabel)}</span> <button type="button" class="button button--secondary btn-xs" onclick="openExplodedMedPickerPopup()" style="margin-left:8px;padding:2px 9px;font-size:0.72rem;">Change Medicine</button>`;
      }
      if (targetMeds.length === 0) {
        listEl.className = '';
        listEl.innerHTML = `<div style="padding:12px;border:1px dashed #cbd5e1;border-radius:8px;color:#64748b;font-size:0.84rem;">No medicines registered yet. <a href="batches.html">Register a medicine →</a></div>`;
        return;
      }
      listEl.className = '';
      listEl.style.display = 'flex';
      listEl.style.flexDirection = 'column';
      listEl.style.gap = '28px';
      listEl.innerHTML = targetMeds
        .map((med) => {
          const medFlows = exFlows.filter((f) => f.medicinePk === med.id);
          const totalSensors = medFlows.reduce((sum, f) => sum + getFlowSensorsWithSteps(f).length, 0);
          const flowsHtml = medFlows.length === 0
            ? `<div style="padding:12px 16px;border:1px dashed #cbd5e1;border-radius:8px;color:#64748b;font-size:0.82rem;">No process flows created for ${exEsc(med.medicineName)}.</div>`
            : scadaTreeDir === 'horizontal'
              ? `<div style="overflow-x:auto;padding:12px 6px;">
                   <div style="display:flex;align-items:center;min-width:max-content;">
                     <div style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;background:#1e1b4b;color:#ffffff;font-weight:800;font-size:0.9rem;box-shadow:0 4px 12px rgba(30,27,75,0.18);white-space:nowrap;">
                       <span>${exEsc(med.medicineName)}</span>
                       <span style="font-size:0.72rem;font-weight:500;opacity:0.8;">${exEsc(med.medicineId || '')}</span>
                     </div>
                     ${buildHorizParentStem('#4f46e5')}
                     <div style="display:flex;flex-direction:column;justify-content:center;gap:0;">
                       ${medFlows.map((f, fIdx) => buildExplodedFlowHtml(f, med, fIdx, medFlows.length)).join('')}
                     </div>
                   </div>
                 </div>`
              : `<div class="scada-tree-scroll-center" style="overflow-x:auto;padding:8px 4px;">
                 <div style="display:flex;flex-direction:column;align-items:center;min-width:max-content;margin:0 auto;">
                   <div style="display:inline-flex;align-items:center;gap:8px;padding:9px 20px;border-radius:999px;background:#1e1b4b;color:#ffffff;font-weight:800;font-size:0.92rem;box-shadow:0 4px 12px rgba(30,27,75,0.18);">
                     <span>${exEsc(med.medicineName)}</span>
                     <span style="font-size:0.72rem;font-weight:500;opacity:0.8;">${exEsc(med.medicineId || '')}</span>
                   </div>
                   ${buildParentStem('#4f46e5')}
                   <div style="display:flex;justify-content:center;align-items:flex-start;">
                     ${medFlows.map((f, fIdx) => buildExplodedFlowHtml(f, med, fIdx, medFlows.length)).join('')}
                   </div>
                 </div>
               </div>`;
          return `
            <div style="padding:22px 24px;border:1.5px solid #cbd5e1;border-radius:16px;background:linear-gradient(180deg,#f8fafc 0%,#ffffff 100%);">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding-bottom:14px;margin-bottom:18px;border-bottom:1.5px dashed #cbd5e1;">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="width:10px;height:10px;border-radius:50%;background:var(--primary,#2563eb);display:inline-block;"></span>
                  <strong style="font-size:0.98rem;color:#0f172a;">${exEsc(med.medicineName)}</strong>
                  <span style="font-size:0.76rem;color:#64748b;font-family:monospace;">${exEsc(med.medicineId || '')}${med.strength ? ` • ${exEsc(med.strength)}` : ''}</span>
                </div>
                <div style="display:flex;gap:8px;font-size:0.74rem;font-weight:700;">
                  <span style="padding:2px 9px;border-radius:999px;background:#eef2ff;color:#4338ca;border:1px solid #c7d2fe;">${medFlows.length} Process Flow${medFlows.length !== 1 ? 's' : ''}</span>
                  <span style="padding:2px 9px;border-radius:999px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;">${(med.rawMaterials || []).length} Raw Material${(med.rawMaterials || []).length !== 1 ? 's' : ''}</span>
                  <span style="padding:2px 9px;border-radius:999px;background:#ecfeff;color:#0c4a6e;border:1px solid #a5f3fc;">${totalSensors} Sensor${totalSensors !== 1 ? 's' : ''}</span>
                </div>
              </div>
              ${flowsHtml}
            </div>
          `;
        })
        .join('');
      if (scadaTreeDir === 'vertical') {
        requestAnimationFrame(() => {
          listEl.querySelectorAll('.scada-tree-scroll-center').forEach((sc) => {
            if (sc.scrollWidth > sc.clientWidth) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2;
          });
        });
      }
      return;
    }

    if (gridEl) gridEl.style.display = '';
    const med = exMeds.find((m) => m.id === selectedMedId);
    if (!med) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    if (titleEl) {
      titleEl.textContent = `Process Flows & Raw Material Combinations — ${med.medicineName}`;
    }

    const medFlows = exFlows.filter((f) => f.medicinePk === med.id);
    if (medFlows.length === 0) {
      listEl.className = '';
      listEl.innerHTML = `<div style="padding:12px;border:1px dashed #cbd5e1;border-radius:8px;color:#64748b;font-size:0.84rem;">No process flows created for <strong>${exEsc(med.medicineName)}</strong> yet. <a href="manufacturing-process.html">Create Process Flow →</a></div>`;
      return;
    }

    listEl.className = '';
    listEl.style.display = 'block';
    listEl.style.overflowX = 'auto';
    listEl.innerHTML = scadaTreeDir === 'horizontal'
      ? `<div style="display:flex;align-items:center;min-width:max-content;padding:12px 6px;">
           <div style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;background:#1e1b4b;color:#ffffff;font-weight:800;font-size:0.9rem;box-shadow:0 4px 12px rgba(30,27,75,0.18);white-space:nowrap;">
             <span>${exEsc(med.medicineName)}</span>
             <span style="font-size:0.72rem;font-weight:500;opacity:0.8;">${exEsc(med.medicineId || '')}</span>
           </div>
           ${buildHorizParentStem('#4f46e5')}
           <div style="display:flex;flex-direction:column;justify-content:center;gap:0;">
             ${medFlows.map((f, fIdx) => buildFlowTreeRowHtml(f, med, expandedFlowsMap.get(f.id) || '', fIdx, medFlows.length)).join('')}
           </div>
         </div>`
      : `
      <div style="display:flex;flex-direction:column;align-items:center;min-width:max-content;margin:0 auto;padding:8px 4px;">
        <div style="display:inline-flex;align-items:center;gap:8px;padding:9px 20px;border-radius:999px;background:#1e1b4b;color:#ffffff;font-weight:800;font-size:0.92rem;box-shadow:0 4px 12px rgba(30,27,75,0.18);">
          <span>${exEsc(med.medicineName)}</span>
          <span style="font-size:0.72rem;font-weight:500;opacity:0.8;">${exEsc(med.medicineId || '')}</span>
        </div>
        ${buildParentStem('#4f46e5')}
        <div style="display:flex;justify-content:center;align-items:flex-start;">
          ${medFlows.map((f, fIdx) => buildFlowTreeRowHtml(f, med, expandedFlowsMap.get(f.id) || '', fIdx, medFlows.length)).join('')}
        </div>
      </div>
    `;
    if (scadaTreeDir === 'vertical') {
      requestAnimationFrame(() => {
        if (listEl.scrollWidth > listEl.clientWidth) listEl.scrollLeft = (listEl.scrollWidth - listEl.clientWidth) / 2;
      });
    }
  }

  window.setScadaTreeDirection = function setScadaTreeDirection(dir) {
    scadaTreeDir = dir === 'horizontal' ? 'horizontal' : 'vertical';
    const btnV = document.getElementById('scadaDirVertBtn');
    const btnH = document.getElementById('scadaDirHorizBtn');
    if (btnV) {
      btnV.classList.toggle('button--primary', scadaTreeDir === 'vertical');
      btnV.classList.toggle('button--secondary', scadaTreeDir === 'horizontal');
    }
    if (btnH) {
      btnH.classList.toggle('button--primary', scadaTreeDir === 'horizontal');
      btnH.classList.toggle('button--secondary', scadaTreeDir === 'vertical');
    }
    renderFlowsAndSidePanel();
  };

  window.setScadaExplodedSensorFilter = function setScadaExplodedSensorFilter(filterVal) {
    scadaExplodedSensorFilter = filterVal === 'with' || filterVal === 'without' ? filterVal : 'all';
    const bAll = document.getElementById('scadaFilterAllBtn');
    const bWith = document.getElementById('scadaFilterWithBtn');
    const bWithout = document.getElementById('scadaFilterWithoutBtn');
    if (bAll) {
      bAll.classList.toggle('button--primary', scadaExplodedSensorFilter === 'all');
      bAll.classList.toggle('button--secondary', scadaExplodedSensorFilter !== 'all');
    }
    if (bWith) {
      bWith.classList.toggle('button--primary', scadaExplodedSensorFilter === 'with');
      bWith.classList.toggle('button--secondary', scadaExplodedSensorFilter !== 'with');
    }
    if (bWithout) {
      bWithout.classList.toggle('button--primary', scadaExplodedSensorFilter === 'without');
      bWithout.classList.toggle('button--secondary', scadaExplodedSensorFilter !== 'without');
    }
    renderFlowsAndSidePanel();
  };

  window.confirmExplodedMedicine = function confirmExplodedMedicine(medId) {
    explodedMedId = medId || 'ALL';
    scadaExplodedMode = true;
    if (typeof closeModal === 'function') closeModal();
    const filterGroup = document.getElementById('scadaExplodedFilterGroup');
    if (filterGroup) filterGroup.style.display = 'inline-flex';
    const btnTree = document.getElementById('scadaModeTreeBtn');
    const btnExploded = document.getElementById('scadaModeExplodedBtn');
    if (btnTree) {
      btnTree.classList.remove('button--primary');
      btnTree.classList.add('button--secondary');
    }
    if (btnExploded) {
      btnExploded.classList.add('button--primary');
      btnExploded.classList.remove('button--secondary');
    }
    renderFlowsAndSidePanel();
  };

  window.openExplodedMedPickerPopup = function openExplodedMedPickerPopup() {
    ensurePickerMotionStyles();
    if (exMeds.length === 0) {
      window.confirmExplodedMedicine('ALL');
      return;
    }
    const itemsHtml = exMeds.map((m, idx) => {
      const medFlows = exFlows.filter((f) => f.medicinePk === m.id);
      const totalSensors = medFlows.reduce((sum, f) => sum + getFlowSensorsWithSteps(f).length, 0);
      return `
        <button type="button" class="sip-picker-card" onclick="confirmExplodedMedicine('${exEsc(m.id)}')" style="animation-delay:${idx * 55}ms;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:0.66rem;font-weight:800;opacity:0.8;text-transform:uppercase;letter-spacing:0.05em;">Exploded SCADA</span>
              <span style="font-size:0.7rem;opacity:0.72;font-family:monospace;">${exEsc(m.medicineId || '')}</span>
            </div>
            <div style="font-weight:800;font-size:1.12rem;margin-top:6px;">${exEsc(m.medicineName)}</div>
            ${m.strength ? `<div style="font-size:0.78rem;opacity:0.75;margin-top:3px;">Strength: ${exEsc(m.strength)}</div>` : ''}
          </div>
          <div style="display:flex;justify-content:flex-end;align-items:center;padding-top:8px;border-top:1px dashed rgba(255,255,255,0.18);">
            <span style="font-size:0.75rem;font-weight:700;white-space:nowrap;">Expand Tree →</span>
          </div>
        </button>
      `;
    }).join('');

    const allBtnHtml = exMeds.length > 1
      ? `<button type="button" class="sip-picker-card sip-picker-card--all" onclick="confirmExplodedMedicine('ALL')" style="animation-delay:${exMeds.length * 55}ms;">
           <div style="font-weight:800;color:#4338ca;font-size:0.95rem;">All Registered Medicines</div>
           <div style="font-size:0.76rem;color:#6366f1;">Expand all (${exMeds.length} medicines) →</div>
         </button>`
      : '';

    if (typeof openModal === 'function') {
      document.getElementById('modalPanel')?.classList.add('modal--wide');
      openModal(
        'Select Medicine for Exploded View',
        `<div style="font-size:0.82rem;color:#475569;margin-bottom:12px;">Choose a medicine card to expand its SCADA hierarchy in Exploded View:</div>
         <div class="sip-picker-grid">
           ${itemsHtml}
           ${allBtnHtml}
         </div>`
      );
    }
  };

  window.setScadaExplorerMode = function setScadaExplorerMode(mode) {
    if (mode === 'exploded') {
      openExplodedMedPickerPopup();
      return;
    }
    scadaExplodedMode = false;
    const filterGroup = document.getElementById('scadaExplodedFilterGroup');
    if (filterGroup) filterGroup.style.display = 'none';
    const btnTree = document.getElementById('scadaModeTreeBtn');
    const btnExploded = document.getElementById('scadaModeExplodedBtn');
    if (btnTree) {
      btnTree.classList.add('button--primary');
      btnTree.classList.remove('button--secondary');
    }
    if (btnExploded) {
      btnExploded.classList.remove('button--primary');
      btnExploded.classList.add('button--secondary');
    }
    renderFlowsAndSidePanel();
  };

  window.switchDashboardTab = function switchDashboardTab(tab) {
    const overviewPane = document.getElementById('dashOverviewPane');
    const scadaPane = document.getElementById('dashScadaTreePane');
    const btnOver = document.getElementById('dashTabOverview');
    const btnScada = document.getElementById('dashTabScadaTree');
    if (!overviewPane || !scadaPane) return;

    const isScada = tab === 'scada-tree';
    overviewPane.style.display = isScada ? 'none' : 'block';
    scadaPane.style.display = isScada ? 'block' : 'none';

    if (btnOver) {
      btnOver.classList.toggle('button--primary', !isScada);
      btnOver.classList.toggle('button--secondary', isScada);
    }
    if (btnScada) {
      btnScada.classList.toggle('button--primary', isScada);
      btnScada.classList.toggle('button--secondary', !isScada);
    }
    try { sessionStorage.setItem('sipDashTab', isScada ? 'scada-tree' : 'overview'); } catch (e) {}
    if (isScada && !selectedMedId && !scadaExplodedMode && exMeds.length > 0) {
      window.openScadaMedPickerPopup();
    }
    if (!isScada && typeof window.renderPlantCad === 'function') {
      window.renderPlantCad();
    }
  };

  window.confirmScadaMedicine = function confirmScadaMedicine(medId) {
    closeFloatingPickerOverlay();
    selectedMedId = medId || '';
    expandedFlowsMap.clear();
    renderMedicinesRow();
    renderFlowsAndSidePanel();
  };

  window.openScadaMedPickerPopup = function openScadaMedPickerPopup() {
    ensurePickerMotionStyles();
    if (exMeds.length === 0) return;
    const itemsHtml = exMeds.map((m, idx) => `
      <button type="button" class="sip-picker-card" onclick="confirmScadaMedicine('${exEsc(m.id)}')" style="animation-delay:${idx * 55}ms;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span style="font-size:0.66rem;font-weight:800;opacity:0.8;text-transform:uppercase;letter-spacing:0.05em;">SCADA Hierarchy</span>
            <span style="font-size:0.7rem;opacity:0.72;font-family:monospace;">${exEsc(m.medicineId || '')}</span>
          </div>
          <div style="font-weight:800;font-size:1.12rem;margin-top:6px;">${exEsc(m.medicineName)}</div>
          ${m.strength ? `<div style="font-size:0.78rem;opacity:0.75;margin-top:3px;">Strength: ${exEsc(m.strength)}</div>` : ''}
        </div>
        <div style="display:flex;justify-content:flex-end;align-items:center;padding-top:8px;border-top:1px dashed rgba(255,255,255,0.18);">
          <span style="font-size:0.75rem;font-weight:700;white-space:nowrap;">Open SCADA Tree →</span>
        </div>
      </button>
    `).join('');
    openFloatingPickerCards(itemsHtml, true, 'Select Medicine');
  };

  window.selectDashExplorerMed = function selectDashExplorerMed(medId) {
    selectedMedId = selectedMedId === medId ? '' : medId;
    expandedFlowsMap.clear();
    renderMedicinesRow();
    renderFlowsAndSidePanel();
  };

  window.selectDashExplorerFlow = function selectDashExplorerFlow(flowId, mode = 'all') {
    const current = expandedFlowsMap.get(flowId);
    if (current === mode) {
      expandedFlowsMap.delete(flowId);
    } else {
      expandedFlowsMap.set(flowId, mode);
    }
    renderFlowsAndSidePanel();
  };

  window.openFlowTelemetryPopup = function openFlowTelemetryPopup(flowId, targetSensorId = '', targetParam = '') {
    window.__activePlantSensorPopup = null;
    const modalEl = document.getElementById('modalPanel');
    if (modalEl) {
      modalEl.style.width = '';
      modalEl.style.maxWidth = '';
      modalEl.style.maxHeight = '';
    }
    const flow = exFlows.find((f) => f.id === flowId);
    if (!flow) return;
    const flowSensors = getFlowSensorsWithSteps(flow);
    const activeSensors = targetSensorId
      ? flowSensors.filter((x) => x.sensor.id === targetSensorId)
      : flowSensors;
    const sensorIds = new Set(activeSensors.map((x) => x.sensor.id));
    const sensorNames = activeSensors.map((x) => String(x.sensor.sensorName || '').toLowerCase()).filter(Boolean);
    const sensorCodes = activeSensors.map((x) => String(x.sensor.sensorCode || '').toLowerCase()).filter(Boolean);
    const sensorDevIds = activeSensors.map((x) => String(x.sensor.deviceId || '').toLowerCase()).filter(Boolean);

    let matchingReadings = (exAnalyticalData || []).filter((r) => {
      if (r.sensorId && sensorIds.has(r.sensorId)) return true;
      const inst = String(r.instrument || '').toLowerCase();
      const dev = String(r.deviceId || '').toLowerCase();
      return (
        (dev && sensorDevIds.includes(dev)) ||
        sensorNames.some((n) => inst.includes(n)) ||
        sensorCodes.some((c) => inst.includes(c))
      );
    });

    // Resolve configured limits from sensor.parameters or checkoutConditions
    const firstSensor = activeSensors[0] ? activeSensors[0].sensor : (flowSensors[0] ? flowSensors[0].sensor : null);
    const firstParamObj = firstSensor && Array.isArray(firstSensor.parameters) && firstSensor.parameters[0] ? firstSensor.parameters[0] : null;
    const sensorMinLim = firstParamObj && firstParamObj.minLimit !== null && firstParamObj.minLimit !== undefined && firstParamObj.minLimit !== '' ? Number(firstParamObj.minLimit) : null;
    const sensorMaxLim = firstParamObj && firstParamObj.maxLimit !== null && firstParamObj.maxLimit !== undefined && firstParamObj.maxLimit !== '' ? Number(firstParamObj.maxLimit) : null;
    const matchedCond = (exConditions || []).find((c) => {
      const pLow = String(c.parameter || '').toLowerCase();
      const locLow = String(c.applicableLocations || '').toLowerCase();
      return (firstSensor && (locLow.includes(String(firstSensor.sensorName || '').toLowerCase()) || locLow.includes(String(firstSensor.sensorCode || '').toLowerCase()))) ||
        (firstParamObj && pLow === String(firstParamObj.parameterName || '').toLowerCase());
    });

    function parseRangeBounds(str) {
      if (!str) return null;
      const m = String(str).match(/(-?\d+\.?\d*)\s*[-–]\s*(-?\d+\.?\d*)/);
      if (m) return { min: Number(m[1]), max: Number(m[2]) };
      const gt = String(str).match(/>=?\s*(-?\d+\.?\d*)/);
      if (gt) return { min: Number(gt[1]), max: null };
      const lt = String(str).match(/<=?\s*(-?\d+\.?\d*)/);
      if (lt) return { min: null, max: Number(lt[1]) };
      return null;
    }

    const condAccept = matchedCond ? parseRangeBounds(matchedCond.acceptance) : null;
    const acceptMin = sensorMinLim !== null ? sensorMinLim : (condAccept ? condAccept.min : null);
    const acceptMax = sensorMaxLim !== null ? sensorMaxLim : (condAccept ? condAccept.max : null);

    // Build per-parameter threshold lookup across all activeSensors so each parameter uses its own limit
    const paramThresholdMap = new Map();
    activeSensors.forEach((x) => {
      const s = x && x.sensor;
      if (!s) return;
      (Array.isArray(s.parameters) ? s.parameters : []).forEach((p) => {
        const k = String(p.parameterName || '').trim().toLowerCase();
        if (!k || paramThresholdMap.has(k)) return;
        const rMin = p.minLimit !== undefined && p.minLimit !== '' && p.minLimit !== null ? p.minLimit : p.minThreshold;
        const rMax = p.maxLimit !== undefined && p.maxLimit !== '' && p.maxLimit !== null ? p.maxLimit : p.maxThreshold;
        paramThresholdMap.set(k, {
          min: rMin !== '' && rMin !== null && rMin !== undefined ? Number(rMin) : null,
          max: rMax !== '' && rMax !== null && rMax !== undefined ? Number(rMax) : null,
          unit: p.unit || '',
        });
      });
    });

    function getParamCfgForName(name) {
      const pKey = String(name || '').trim().toLowerCase();
      if (!pKey) return null;
      if (paramThresholdMap.has(pKey)) return paramThresholdMap.get(pKey);
      for (const [k, v] of paramThresholdMap.entries()) {
        if (k.length >= 3 && (pKey.includes(k) || k.includes(pKey))) return v;
      }
      return null;
    }

    function evaluateCompliance(r) {
      const num = parseFloat(r.value);
      const pCfg = getParamCfgForName(r.parameter);
      const minLim = pCfg ? pCfg.min : null;
      const maxLim = pCfg ? pCfg.max : null;
      if (Number.isFinite(num) && (minLim !== null || maxLim !== null)) {
        if ((minLim !== null && num < minLim) || (maxLim !== null && num > maxLim)) {
          return { isPass: false, label: 'Deviated (Out of Limit)' };
        }
        return { isPass: true, label: 'Pass' };
      }
      const resText = String(r.result || '').toLowerCase();
      if (resText.includes('critical') || resText.includes('fail') || resText.includes('defect') || resText.includes('deviat')) {
        return { isPass: false, label: r.result || 'Deviated' };
      }
      if (resText.includes('warn')) {
        return { isPass: false, label: r.result || 'Warning (Deviated)' };
      }
      return { isPass: true, label: r.result || 'Pass' };
    }

    let isSamplePreview = false;
    if (matchingReadings.length === 0) {
      isSamplePreview = true;
      const rawParam = (firstParamObj && firstParamObj.parameterName) || (firstSensor && firstSensor.measurementParameter) || 'Spectroscopy Purity';
      const isCam = String(rawParam).toLowerCase() === 'image' || String((firstSensor && firstSensor.sensorName) || '').toLowerCase().includes('cam') || String((firstSensor && firstSensor.sensorName) || '').toLowerCase().includes('esp');
      const pName = isCam ? 'Spectral / Surface Inspection' : rawParam;
      const pUnit = (firstParamObj && firstParamObj.unit) || (firstSensor && firstSensor.measurementUnit) || '%';
      const inst = (firstSensor && firstSensor.sensorName) || 'Spectrometer / Cam';
      const now = Date.now();
      const lo = acceptMin !== null ? acceptMin : 0;
      const hi = acceptMax !== null ? acceptMax : (isCam ? 15 : 65);
      const mid = acceptMin !== null && acceptMax !== null ? (acceptMin + acceptMax) / 2 : (isCam ? 4.5 : 34);

      const sampleCount = 250;
      const span = Math.max(10, hi - lo);
      // 8 extra sudden warning & critical spikes scattered across 24h, 1h, 1m, and seconds windows
      const suddenSpikes = [
        { idx: 24, amp: 0.68, width: 1.2 },  // Critical
        { idx: 47, amp: 0.42, width: 1.1 },  // Warning
        { idx: 86, amp: 0.74, width: 1.3 },  // Critical
        { idx: 114, amp: 0.39, width: 1.1 }, // Warning
        { idx: 168, amp: 0.66, width: 1.2 }, // Critical (1h window)
        { idx: 189, amp: 0.41, width: 1.1 }, // Warning (1h window)
        { idx: 218, amp: 0.71, width: 1.1 }, // Critical (1m window)
        { idx: 241, amp: 0.44, width: 1.0 }, // Warning (seconds window)
      ];
      matchingReadings = [];
      for (let i = 0; i < sampleCount; i++) {
        // Smooth organic process drift + 3 gradual excursion humps + 8 sudden warning/critical spikes
        const baseWave = Math.sin(i * 0.08) * (span * 0.24) + Math.cos(i * 0.035) * (span * 0.14);
        const hump1 = Math.exp(-Math.pow((i - 58) / 7, 2)) * (span * 0.62);
        const hump2 = Math.exp(-Math.pow((i - 142) / 6, 2)) * (span * 0.78);
        const hump3 = Math.exp(-Math.pow((i - 224) / 7, 2)) * (span * 0.52);
        let spikeSum = 0;
        for (let s = 0; s < suddenSpikes.length; s++) {
          const sp = suddenSpikes[s];
          spikeSum += Math.exp(-Math.pow((i - sp.idx) / sp.width, 2)) * (span * sp.amp);
        }
        const rawV = mid + baseWave + hump1 + hump2 + hump3 + spikeSum;
        const val = Math.round(rawV * 10) / 10;
        let resLabel = 'Pass';
        if (val > hi) {
          resLabel = val > hi + span * 0.25 ? 'Critical Deviation' : 'Warning';
        } else if (acceptMin !== null && val < lo) {
          resLabel = 'Critical Deviation';
        }
        // Spread earlier points across 24h, and pack recent points into 1h -> 1m -> seconds so every zoom level has rich data
        let offsetMs = 0;
        if (i < 160) {
          offsetMs = (24 * 3600000) - i * (23 * 3600000 / 160);
        } else if (i < 210) {
          offsetMs = (3600000) - (i - 160) * (3540000 / 50);
        } else if (i < 235) {
          offsetMs = 60000 - (i - 210) * (45000 / 25);
        } else {
          offsetMs = (sampleCount - 1 - i) * 1000;
        }
        const tsIso = new Date(now - offsetMs).toISOString();
        const frameTag = isCam ? `IMG_${String(i + 1).padStart(3, '0')}.jpg` : `SPEC_${String(i + 1).padStart(3, '0')}`;
        matchingReadings.push({
          parameter: pName,
          instrument: inst,
          imageName: frameTag,
          value: String(val),
          unit: pUnit,
          result: resLabel,
          timestamp: tsIso,
        });
      }
    }

    // Collect distinct parameters for this sensor/flow and apply optional targetParam filter
    const popupParamCounts = new Map();
    matchingReadings.forEach((r) => {
      const pn = String(r.parameter || 'Parameter').trim() || 'Parameter';
      popupParamCounts.set(pn, (popupParamCounts.get(pn) || 0) + 1);
    });
    if (targetParam && popupParamCounts.has(targetParam)) {
      matchingReadings = matchingReadings.filter((r) => String(r.parameter || 'Parameter').trim() === targetParam);
    }

    let passCount = 0;
    let devTotalCount = 0;
    matchingReadings.forEach((r) => {
      const ev = evaluateCompliance(r);
      r._eval = ev;
      if (ev.isPass) passCount += 1;
      else devTotalCount += 1;
    });

    const totalCount = Math.max(1, passCount + devTotalCount);
    const passPct = Math.round((passCount / totalCount) * 100);
    const devPct = Math.max(0, 100 - passPct);

    // 1. SVG Pie / Donut Chart (Total vs Pass vs Deviation)
    const rPie = 52;
    const cx = 75;
    const cy = 75;
    const circ = 2 * Math.PI * rPie;
    const segPass = (passCount / totalCount) * circ;
    const segDev = (devTotalCount / totalCount) * circ;

    const pieSvgHtml = `
      <div style="display:flex;align-items:center;gap:16px;padding:12px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
        <svg width="150" height="150" viewBox="0 0 150 150" style="flex-shrink:0;">
          <circle cx="${cx}" cy="${cy}" r="${rPie}" fill="none" stroke="#f1f5f9" stroke-width="20"></circle>
          <circle cx="${cx}" cy="${cy}" r="${rPie}" fill="none" stroke="#10b981" stroke-width="20"
            stroke-dasharray="${segPass} ${circ}" stroke-dashoffset="0" transform="rotate(-90 ${cx} ${cy})"></circle>
          <circle cx="${cx}" cy="${cy}" r="${rPie}" fill="none" stroke="#ef4444" stroke-width="20"
            stroke-dasharray="${segDev} ${circ}" stroke-dashoffset="${-segPass}" transform="rotate(-90 ${cx} ${cy})"></circle>
          <text x="${cx}" y="${cy - 3}" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">${totalCount}</text>
          <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="9" font-weight="700" fill="#64748b">TOTAL</text>
        </svg>
        <div style="display:flex;flex-direction:column;gap:10px;font-size:0.82rem;flex:1;">
          <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:6px;border-bottom:1px solid #f1f5f9;">
            <span style="color:#475569;font-weight:600;">Total Collected</span>
            <strong>${totalCount}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="display:flex;align-items:center;gap:6px;"><i style="width:10px;height:10px;border-radius:50%;background:#10b981;display:inline-block;"></i>Pass</span>
            <strong style="color:#059669;">${passCount} (${passPct}%)</strong>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="display:flex;align-items:center;gap:6px;"><i style="width:10px;height:10px;border-radius:50%;background:#ef4444;display:inline-block;"></i>Deviated</span>
            <strong style="color:#dc2626;">${devTotalCount} (${devPct}%)</strong>
          </div>
        </div>
      </div>
    `;

    // 2. Clean Industrial SCADA Line Graph (Actual Value vs Timestamp + Pass/Deviated Dots + Day->Hour->Min->Sec Zoom)
    const allPts = matchingReadings.map((r, idx) => {
      const rawTs = r.timestamp || r.receivedAt || r.deviceTimestamp;
      const d = rawTs ? new Date(rawTs) : new Date(Date.now() - (matchingReadings.length - idx) * 60000);
      const tsMs = Number.isNaN(d.getTime()) ? Date.now() - (matchingReadings.length - idx) * 60000 : d.getTime();
      const fullTs = Number.isNaN(d.getTime()) ? `Reading #${idx + 1}` : d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const num = parseFloat(r.value);
      const val = Number.isFinite(num) ? num : 50;
      const ev = r._eval || { isPass: true, label: 'Pass' };
      const imgOrId = r.imageName || (r.imagePath ? String(r.imagePath).split('/').pop() : '') || `Sample #${idx + 1}`;
      const devDelta = (!ev.isPass && acceptMax !== null && val > acceptMax)
        ? ` (+${(val - acceptMax).toFixed(1)}${r.unit || ''} over limit)`
        : (!ev.isPass && acceptMin !== null && val < acceptMin)
          ? ` (-${(acceptMin - val).toFixed(1)}${r.unit || ''} below limit)`
          : '';
      return {
        tsMs,
        fullTs,
        val,
        rawVal: r.value,
        unit: r.unit || '',
        parameter: r.parameter || 'Parameter',
        instrument: r.instrument || 'Sensor',
        imageOrId: imgOrId,
        devDelta,
        isPass: ev.isPass,
        statusKind: ev.label,
        dotColor: ev.isPass ? '#10b981' : '#ef4444',
      };
    }).sort((a, b) => a.tsMs - b.tsMs);

    const minTsAll = allPts.length > 0 ? allPts[0].tsMs : Date.now() - 86400000;
    const maxTsAll = allPts.length > 0 ? allPts[allPts.length - 1].tsMs : Date.now();
    let viewStartMs = minTsAll;
    let viewEndMs = maxTsAll;
    let activeFromDate = '';
    let activeToDate = '';

    function buildSmoothCurvePath(cList) {
      if (cList.length === 0) return '';
      if (cList.length === 1) return `M ${cList[0].x.toFixed(1)} ${cList[0].y.toFixed(1)}`;
      let d = `M ${cList[0].x.toFixed(1)} ${cList[0].y.toFixed(1)}`;
      for (let i = 0; i < cList.length - 1; i++) {
        const p0 = cList[i];
        const p1 = cList[i + 1];
        const mx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${mx} ${p0.y.toFixed(1)}, ${mx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
      return d;
    }

    const activeParamName = targetParam || (popupParamCounts.size === 1 ? Array.from(popupParamCounts.keys())[0] : '');
    const activeParamCfg = activeParamName ? getParamCfgForName(activeParamName) : null;
    const curveAcceptMin = activeParamCfg ? activeParamCfg.min : (!activeParamName ? acceptMin : null);
    const curveAcceptMax = activeParamCfg ? activeParamCfg.max : (!activeParamName ? acceptMax : null);

    const acceptLabel = (curveAcceptMin !== null && curveAcceptMax !== null)
      ? `${curveAcceptMin} – ${curveAcceptMax}`
      : (curveAcceptMax !== null ? `<= ${curveAcceptMax}` : (curveAcceptMin !== null ? `>= ${curveAcceptMin}` : 'Configured Limit'));
    const warnLabel = (matchedCond && matchedCond.warning) ? matchedCond.warning : 'Near Limit';
    const critLabel = (matchedCond && matchedCond.critical) ? matchedCond.critical : 'Out of Limit';

    function getBaseFilteredPts() {
      if (!activeFromDate && !activeToDate) return allPts;
      return allPts.filter((p) => {
        const d = new Date(p.tsMs);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const dayKey = `${y}-${m}-${day}`;
        if (activeFromDate && dayKey < activeFromDate) return false;
        if (activeToDate && dayKey > activeToDate) return false;
        return true;
      });
    }

    function formatSpanBadge(spanMs) {
      if (spanMs >= 18 * 3600000) return `${Math.round(spanMs / 3600000)}h (Day)`;
      if (spanMs >= 3600000) return `${(spanMs / 3600000).toFixed(1)}h`;
      if (spanMs >= 60000) return `${Math.round(spanMs / 60000)}m`;
      return `${Math.max(1, Math.round(spanMs / 1000))}s`;
    }

    function getTimeFmtForSpan(spanMs) {
      if (spanMs >= 6 * 3600000) return { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' };
      if (spanMs >= 5 * 60000) return { hour: '2-digit', minute: '2-digit' };
      return { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    }

    window.renderScadaZoomedChart = function renderScadaZoomedChart() {
      const svg = document.getElementById('scadaComplianceSvg');
      const titleEl = document.getElementById('scadaComplianceTitle');
      const resetBtn = document.getElementById('scadaResetZoomBtn');
      if (!svg) return;

      const basePts = getBaseFilteredPts();
      if (basePts.length === 0) {
        const rangeTxt = (activeFromDate || activeToDate) ? `${activeFromDate || 'Start'} to ${activeToDate || 'Latest'}` : 'selected range';
        if (titleEl) titleEl.textContent = `Compliance Evaluation Curve (0 readings for ${rangeTxt})`;
        if (resetBtn) resetBtn.style.display = (activeFromDate || activeToDate) ? 'inline-flex' : 'none';
        svg.innerHTML = `<text x="340" y="100" text-anchor="middle" font-size="12" fill="#64748b">No readings recorded for ${exEsc(rangeTxt)}.</text>`;
        return;
      }

      const bMin = basePts[0].tsMs;
      const bMax = basePts[basePts.length - 1].tsMs;
      if (viewStartMs < bMin) viewStartMs = bMin;
      if (viewEndMs > bMax || viewEndMs <= viewStartMs) viewEndMs = bMax;
      const spanMs = Math.max(5000, viewEndMs - viewStartMs);
      const isZoomed = spanMs < (bMax - bMin) * 0.96;
      if (resetBtn) resetBtn.style.display = (isZoomed || activeFromDate || activeToDate) ? 'inline-flex' : 'none';

      let viewPts = basePts.filter((p) => p.tsMs >= viewStartMs && p.tsMs <= viewEndMs);
      // Include 1 neighbor before and after the visible window so the curve slides smoothly across edges while dragging
      const firstInIdx = basePts.findIndex((p) => p.tsMs >= viewStartMs);
      const lastInIdx = basePts.reduce((acc, p, idx) => (p.tsMs <= viewEndMs ? idx : acc), -1);
      if (firstInIdx > 0) viewPts = [basePts[firstInIdx - 1], ...viewPts];
      if (lastInIdx >= 0 && lastInIdx < basePts.length - 1) viewPts = [...viewPts, basePts[lastInIdx + 1]];

      if (viewPts.length < 2) {
        const midTs = (viewStartMs + viewEndMs) / 2;
        const nearestIdx = basePts.reduce((best, p, i) => Math.abs(p.tsMs - midTs) < Math.abs(basePts[best].tsMs - midTs) ? i : best, 0);
        const sIdx = Math.max(0, nearestIdx - 2);
        const eIdx = Math.min(basePts.length, nearestIdx + 3);
        viewPts = basePts.slice(sIdx, eIdx);
      }

      const inWindowCount = viewPts.filter((p) => p.tsMs >= viewStartMs && p.tsMs <= viewEndMs).length;
      if (titleEl) {
        titleEl.textContent = `Compliance Evaluation Curve (${inWindowCount} readings • ${formatSpanBadge(spanMs)})`;
      }

      const cw = 680;
      const ch = 200;
      const padL = 42;
      const padR = 20;
      const padT = 18;
      const padB = 30;
      const plotW = cw - padL - padR;
      const plotH = ch - padT - padB;

      const allNums = [...viewPts.map((p) => p.val)];
      if (curveAcceptMin !== null) allNums.push(curveAcceptMin);
      if (curveAcceptMax !== null) allNums.push(curveAcceptMax);
      const rawMin = Math.min(...allNums);
      const rawMax = Math.max(...allNums);
      const spanRaw = Math.max(0.5, rawMax - rawMin);
      const padY = spanRaw < 5 ? Math.max(0.3, spanRaw * 0.25) : 5;
      const yMin = spanRaw < 10 ? Math.max(0, Math.floor((rawMin - padY) * 10) / 10) : Math.max(0, Math.floor((rawMin - 5) / 10) * 10);
      const yMax = spanRaw < 10 ? Math.ceil((rawMax + padY) * 10) / 10 : Math.max(yMin + 20, Math.ceil((rawMax + 5) / 10) * 10);
      const ySpan = Math.max(0.2, yMax - yMin);
      const yMid = Math.round(((yMin + yMax) / 2) * 10) / 10;

      const timeFmt = getTimeFmtForSpan(spanMs);
      const coords = viewPts.map((p) => {
        const timeLabel = new Date(p.tsMs).toLocaleTimeString([], timeFmt);
        return {
          x: padL + ((p.tsMs - viewStartMs) / spanMs) * plotW,
          y: padT + plotH - ((p.val - yMin) / ySpan) * plotH,
          timeLabel,
          ...p,
        };
      });

      const smoothPath = buildSmoothCurvePath(coords);
      const areaPath = coords.length > 1
        ? `${smoothPath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';
      const limitMaxY = curveAcceptMax !== null ? padT + plotH - ((curveAcceptMax - yMin) / ySpan) * plotH : null;
      const limitMinY = curveAcceptMin !== null ? padT + plotH - ((curveAcceptMin - yMin) / ySpan) * plotH : null;
      const bandTop = limitMaxY !== null ? limitMaxY : padT + plotH * 0.35;
      const bandBottom = limitMinY !== null ? limitMinY : padT + plotH;
      const dotRadius = inWindowCount > 60 ? 1.8 : inWindowCount > 25 ? 3.2 : 4.8;
      const devDotRadius = inWindowCount > 60 ? 3.8 : 5.8;
      const xTicks = [0, 1, 2, 3, 4, 5].map((k) => {
        const tMs = viewStartMs + (k / 5) * spanMs;
        return {
          x: padL + (k / 5) * plotW,
          label: new Date(tMs).toLocaleTimeString([], timeFmt),
        };
      });

      svg.innerHTML = `
        <defs>
          <linearGradient id="scadaCompAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2563eb" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#2563eb" stop-opacity="0.02"/>
          </linearGradient>
          <clipPath id="scadaPlotClip">
            <rect x="${padL}" y="${padT - 8}" width="${plotW}" height="${plotH + 16}"/>
          </clipPath>
        </defs>
        <rect x="${padL}" y="${bandTop}" width="${plotW}" height="${Math.max(0, bandBottom - bandTop)}" fill="#ecfdf5" opacity="0.65"/>
        ${limitMaxY !== null ? `<line x1="${padL}" y1="${limitMaxY}" x2="${cw - padR}" y2="${limitMaxY}" stroke="#10b981" stroke-dasharray="4 3" stroke-width="1.2"/>` : ''}
        ${limitMinY !== null ? `<line x1="${padL}" y1="${limitMinY}" x2="${cw - padR}" y2="${limitMinY}" stroke="#10b981" stroke-dasharray="4 3" stroke-width="1.2"/>` : ''}
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.5"/>
        <line x1="${padL}" y1="${padT + plotH}" x2="${cw - padR}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.5"/>
        <line x1="${padL}" y1="${padT + plotH * 0.25}" x2="${cw - padR}" y2="${padT + plotH * 0.25}" stroke="#f1f5f9" stroke-width="1"/>
        <line x1="${padL}" y1="${padT + plotH * 0.5}" x2="${cw - padR}" y2="${padT + plotH * 0.5}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="1"/>
        <line x1="${padL}" y1="${padT + plotH * 0.75}" x2="${cw - padR}" y2="${padT + plotH * 0.75}" stroke="#f1f5f9" stroke-width="1"/>
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="8" fill="#64748b">${yMax}</text>
        <text x="${padL - 5}" y="${padT + plotH * 0.5 + 3}" text-anchor="end" font-size="8" fill="#64748b">${yMid}</text>
        <text x="${padL - 5}" y="${padT + plotH + 2}" text-anchor="end" font-size="8" fill="#64748b">${yMin}</text>
        <g clip-path="url(#scadaPlotClip)">
          ${areaPath ? `<path d="${areaPath}" fill="url(#scadaCompAreaGrad)"/>` : ''}
          ${smoothPath ? `<path d="${smoothPath}" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round"/>` : ''}
          ${coords.map((p) => `
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.isPass ? dotRadius : devDotRadius}" fill="${p.dotColor}" stroke="${p.isPass && inWindowCount > 60 ? 'none' : '#ffffff'}" stroke-width="1" style="cursor:pointer;"
              data-status="${exEsc(p.statusKind)}" data-param="${exEsc(p.parameter)}" data-val="${exEsc(p.rawVal)} ${exEsc(p.unit)}${exEsc(p.devDelta)}" data-img="${exEsc(p.imageOrId)}" data-inst="${exEsc(p.instrument)}" data-ts="${exEsc(p.fullTs)}" data-col="${p.dotColor}"
              onmouseenter="showScadaDotTooltip(this)" onmouseleave="hideScadaDotTooltip()" />`).join('')}
        </g>
        ${xTicks.map((t) => `<text x="${t.x.toFixed(1)}" y="${ch - 6}" text-anchor="middle" font-size="9" fill="#64748b">${exEsc(t.label)}</text>`).join('')}
      `;
    };

    window.onScadaDateSearchChange = function onScadaDateSearchChange() {
      activeFromDate = (document.getElementById('scadaGraphDateFrom')?.value || '').trim();
      activeToDate = (document.getElementById('scadaGraphDateTo')?.value || '').trim();
      const basePts = getBaseFilteredPts();
      if (basePts.length > 0) {
        viewStartMs = basePts[0].tsMs;
        viewEndMs = basePts[basePts.length - 1].tsMs;
      }
      window.renderScadaZoomedChart();
    };

    window.resetScadaZoom = function resetScadaZoom() {
      const fromEl = document.getElementById('scadaGraphDateFrom');
      const toEl = document.getElementById('scadaGraphDateTo');
      activeFromDate = '';
      activeToDate = '';
      if (fromEl) fromEl.value = '';
      if (toEl) toEl.value = '';
      const basePts = getBaseFilteredPts();
      if (basePts.length > 0) {
        viewStartMs = basePts[0].tsMs;
        viewEndMs = basePts[basePts.length - 1].tsMs;
      }
      window.renderScadaZoomedChart();
    };

    // Cursor-centered wheel zoom (Day -> Hour -> Min -> Seconds)
    window.onScadaWheelZoom = function onScadaWheelZoom(ev) {
      ev.preventDefault();
      const svg = document.getElementById('scadaComplianceSvg');
      const basePts = getBaseFilteredPts();
      if (!svg || basePts.length < 2) return;
      const bMin = basePts[0].tsMs;
      const bMax = basePts[basePts.length - 1].tsMs;
      const rect = svg.getBoundingClientRect();
      const plotLeftPx = rect.left + rect.width * (42 / 680);
      const plotWidthPx = Math.max(1, rect.width * (618 / 680));
      const ratio = Math.max(0, Math.min(1, (ev.clientX - plotLeftPx) / plotWidthPx));

      const curSpan = Math.max(5000, viewEndMs - viewStartMs);
      const anchorTs = viewStartMs + curSpan * ratio;
      const step = Math.min(1.5, Math.max(0.15, Math.abs(ev.deltaY) / 120));
      const factor = ev.deltaY < 0 ? Math.pow(0.88, step) : Math.pow(1.14, step);
      const newSpan = Math.max(8000, Math.min(bMax - bMin, curSpan * factor));

      let nextStart = anchorTs - newSpan * ratio;
      let nextEnd = nextStart + newSpan;
      if (nextStart < bMin) {
        nextStart = bMin;
        nextEnd = Math.min(bMax, bMin + newSpan);
      }
      if (nextEnd > bMax) {
        nextEnd = bMax;
        nextStart = Math.max(bMin, bMax - newSpan);
      }
      viewStartMs = nextStart;
      viewEndMs = nextEnd;
      window.renderScadaZoomedChart();
    };

    // Drag horizontally on the graph to scroll/pan through time
    let scadaDragActive = false;
    let scadaDragStartX = 0;
    let scadaDragStartView = 0;
    let scadaDragEndView = 0;

    window.onScadaDragStart = function onScadaDragStart(ev) {
      if (ev.button !== 0) return;
      ev.preventDefault();
      scadaDragActive = true;
      scadaDragStartX = ev.clientX;
      scadaDragStartView = viewStartMs;
      scadaDragEndView = viewEndMs;
      window.hideScadaDotTooltip?.();
      const svg = document.getElementById('scadaComplianceSvg');
      if (svg) svg.style.cursor = 'grabbing';
      window.addEventListener('mousemove', window.onScadaDragMove);
      window.addEventListener('mouseup', window.onScadaDragEnd);
    };

    window.onScadaDragMove = function onScadaDragMove(ev) {
      if (!scadaDragActive) return;
      const svg = document.getElementById('scadaComplianceSvg');
      const basePts = getBaseFilteredPts();
      if (!svg || basePts.length < 2) return;
      const bMin = basePts[0].tsMs;
      const bMax = basePts[basePts.length - 1].tsMs;
      const rect = svg.getBoundingClientRect();
      const plotPixelWidth = Math.max(1, rect.width * (618 / 680));
      const span = scadaDragEndView - scadaDragStartView;
      const dxRatio = ((ev.clientX - scadaDragStartX) / plotPixelWidth) * 0.85;
      let nextStart = scadaDragStartView - dxRatio * span;
      let nextEnd = nextStart + span;
      if (nextStart < bMin) {
        nextStart = bMin;
        nextEnd = bMin + span;
      }
      if (nextEnd > bMax) {
        nextEnd = bMax;
        nextStart = bMax - span;
      }
      viewStartMs = nextStart;
      viewEndMs = nextEnd;
      window.renderScadaZoomedChart();
    };

    window.onScadaDragEnd = function onScadaDragEnd() {
      if (!scadaDragActive) return;
      scadaDragActive = false;
      window.removeEventListener('mousemove', window.onScadaDragMove);
      window.removeEventListener('mouseup', window.onScadaDragEnd);
      const svg = document.getElementById('scadaComplianceSvg');
      if (svg) svg.style.cursor = 'grab';
    };

    window.toggleScadaGraphFullscreen = function toggleScadaGraphFullscreen() {
      const box = document.getElementById('scadaComplianceGraphBox');
      const svg = document.getElementById('scadaComplianceSvg');
      const btn = document.getElementById('scadaExpandGraphBtn');
      const panel = document.getElementById('modalPanel');
      if (!box || !svg) return;
      const isFull = box.dataset.fullscreen === 'true';
      if (!isFull) {
        box.dataset.fullscreen = 'true';
        if (panel) {
          panel.style.maxWidth = '96vw';
          panel.style.width = '96vw';
        }
        box.style.position = 'fixed';
        box.style.inset = '18px';
        box.style.zIndex = '10050';
        box.style.boxShadow = '0 24px 60px rgba(15,23,42,0.45)';
        svg.style.height = 'calc(100vh - 155px)';
        if (btn) btn.textContent = '✕ Exit Full Screen';
      } else {
        box.dataset.fullscreen = 'false';
        if (panel) {
          panel.style.maxWidth = '';
          panel.style.width = '';
        }
        box.style.position = 'relative';
        box.style.inset = '';
        box.style.zIndex = '';
        box.style.boxShadow = '';
        svg.style.height = '200px';
        if (btn) btn.textContent = '⛶ Full Screen';
      }
    };

    window.showScadaDotTooltip = function showScadaDotTooltip(el) {
      const tip = document.getElementById('scadaChartTooltip');
      if (!tip || !el) return;
      const status = el.getAttribute('data-status') || '';
      const param = el.getAttribute('data-param') || '';
      const val = el.getAttribute('data-val') || '';
      const imgId = el.getAttribute('data-img') || '';
      const inst = el.getAttribute('data-inst') || '';
      const ts = el.getAttribute('data-ts') || '';
      const col = el.getAttribute('data-col') || '#10b981';
      tip.innerHTML = `
        <div style="font-weight:800;color:${col};margin-bottom:2px;">${exEsc(status)}</div>
        <div><strong>${exEsc(param)}:</strong> ${exEsc(val)}</div>
        <div style="color:#e2e8f0;">Record / Frame: <strong>${exEsc(imgId)}</strong></div>
        <div style="color:#cbd5e1;">Sensor: ${exEsc(inst)}</div>
        <div style="color:#94a3b8;font-family:monospace;font-size:0.7rem;margin-top:2px;">${exEsc(ts)}</div>
      `;
      tip.style.display = 'block';
    };

    window.hideScadaDotTooltip = function hideScadaDotTooltip() {
      const tip = document.getElementById('scadaChartTooltip');
      if (tip) tip.style.display = 'none';
    };

    const isMultiParamMode = !targetParam && popupParamCounts.size > 1;
    let curveSvgHtml = '';
    if (isMultiParamMode) {
      // Build one separate, clean Trend Curve card per parameter (no zig-zag mixing!)
      const byParamPopup = new Map();
      matchingReadings.forEach((r) => {
        const pn = String(r.parameter || 'Parameter').trim() || 'Parameter';
        if (!byParamPopup.has(pn)) byParamPopup.set(pn, []);
        byParamPopup.get(pn).push(r);
      });
      const multiCardsHtml = Array.from(byParamPopup.entries()).map(([pn, pRows]) => {
        const sortedP = pRows.slice().sort((a, b) =>
          new Date(a.timestamp || a.receivedAt || 0).getTime() - new Date(b.timestamp || b.receivedAt || 0).getTime()
        ).slice(-60);
        const pPass = pRows.filter((r) => r._eval && r._eval.isPass).length;
        const pDev = pRows.length - pPass;
        const pCfg = paramThresholdMap.get(pn.toLowerCase());
        const unit = (pCfg && pCfg.unit) || (sortedP[0] && sortedP[0].unit) || '';
        const vals = sortedP.map((r) => parseFloat(r.value)).filter(Number.isFinite);
        const minV = vals.length ? Math.min(...vals) : 0;
        const maxV = vals.length ? Math.max(...vals) : 10;
        const pad = Math.max(0.5, (maxV - minV) * 0.15);
        const yMin = Math.floor((minV - pad) * 10) / 10;
        const yMax = Math.ceil((maxV + pad) * 10) / 10;
        const ySpan = Math.max(0.1, yMax - yMin);
        const cw = 520, ch = 120, pL = 38, pR = 14, pT = 12, pB = 22, pw = cw - pL - pR, ph = ch - pT - pB;
        const coords = sortedP.map((r, i) => {
          const v = Number.isFinite(parseFloat(r.value)) ? parseFloat(r.value) : yMin;
          const x = pL + (sortedP.length === 1 ? pw / 2 : (i / (sortedP.length - 1)) * pw);
          const y = pT + ph - ((v - yMin) / ySpan) * ph;
          const isPass = r._eval ? r._eval.isPass : true;
          return { x, y, v, isPass };
        });
        const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
        return `
          <div style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:8px;">
                <strong style="font-size:0.84rem;color:#0f172a;">${exEsc(pn)}${unit ? ` (${exEsc(unit)})` : ''}</strong>
                <span style="font-size:0.72rem;color:#059669;font-weight:700;">Pass: ${pPass}</span>
                ${pDev > 0 ? `<span style="font-size:0.72rem;color:#dc2626;font-weight:700;">Deviated: ${pDev}</span>` : ''}
              </div>
              <button type="button" onclick="openFlowTelemetryPopup('${exEsc(flow.id)}', '${exEsc(targetSensorId)}', '${exEsc(pn)}')" style="padding:2px 9px;border-radius:6px;border:1px solid #0284c7;background:#ffffff;color:#0284c7;font-size:0.7rem;font-weight:700;cursor:pointer;">Inspect Curve →</button>
            </div>
            <svg viewBox="0 0 ${cw} ${ch}" style="width:100%;height:115px;display:block;background:#ffffff;border-radius:6px;border:1px solid #e2e8f0;">
              <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ph}" stroke="#cbd5e1" stroke-width="1"/>
              <line x1="${pL}" y1="${pT + ph}" x2="${cw - pR}" y2="${pT + ph}" stroke="#cbd5e1" stroke-width="1"/>
              <text x="${pL - 4}" y="${pT + 8}" text-anchor="end" font-size="8.5" fill="#64748b">${yMax}</text>
              <text x="${pL - 4}" y="${pT + ph}" text-anchor="end" font-size="8.5" fill="#64748b">${yMin}</text>
              ${pathD ? `<path d="${pathD}" fill="none" stroke="#2563eb" stroke-width="1.8"/>` : ''}
              ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${c.isPass ? 2.6 : 4}" fill="${c.isPass ? '#10b981' : '#ef4444'}" stroke="#fff" stroke-width="0.8"><title>${exEsc(pn)}: ${c.v}</title></circle>`).join('')}
            </svg>
          </div>
        `;
      }).join('');

      curveSvgHtml = `
        <div id="scadaComplianceGraphBox" style="padding:14px 16px;background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;display:flex;flex-direction:column;gap:10px;max-height:360px;overflow-y:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="color:#0f172a;font-size:0.86rem;">Separate Parameter Curves (${byParamPopup.size} Parameters)</strong>
            <span style="font-size:0.72rem;color:#64748b;">Click "Inspect Curve" to zoom a single parameter</span>
          </div>
          ${multiCardsHtml}
        </div>
      `;
    } else {
      curveSvgHtml = `
      <div id="scadaComplianceGraphBox" style="position:relative;padding:16px 18px;background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-size:0.78rem;gap:10px;flex-wrap:wrap;">
          <strong id="scadaComplianceTitle" style="color:#0f172a;font-size:0.86rem;">Compliance Evaluation Curve (${allPts.length} readings)</strong>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <label style="font-size:0.72rem;font-weight:600;color:#475569;margin:0;white-space:nowrap;">From</label>
            <input type="date" id="scadaGraphDateFrom" title="From Date" onchange="onScadaDateSearchChange()" style="width:128px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.73rem;background:#f8fafc;color:#0f172a;" />
            <label style="font-size:0.72rem;font-weight:600;color:#475569;margin:0;white-space:nowrap;">To</label>
            <input type="date" id="scadaGraphDateTo" title="To Date" onchange="onScadaDateSearchChange()" style="width:128px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.73rem;background:#f8fafc;color:#0f172a;" />
            <button type="button" id="scadaResetZoomBtn" onclick="resetScadaZoom()" style="display:none;padding:4px 10px;border-radius:7px;font-size:0.72rem;font-weight:700;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#0f172a;">Reset</button>
            <button type="button" id="scadaExpandGraphBtn" class="button button--secondary btn-xs" onclick="toggleScadaGraphFullscreen()" style="padding:4px 10px;font-size:0.72rem;white-space:nowrap;">⛶ Full Screen</button>
          </div>
        </div>
        <div id="scadaChartTooltip" style="display:none;position:absolute;top:48px;right:20px;z-index:20;background:#0f172a;color:#ffffff;padding:8px 11px;border-radius:8px;font-size:0.74rem;box-shadow:0 8px 20px rgba(15,23,42,0.28);pointer-events:none;max-width:260px;"></div>
        <svg id="scadaComplianceSvg" viewBox="0 0 680 200" preserveAspectRatio="xMidYMid meet"
          onwheel="onScadaWheelZoom(event)" onmousedown="onScadaDragStart(event)"
          style="width:100%;height:200px;cursor:grab;user-select:none;touch-action:none;"></svg>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:0.73rem;color:#475569;">
          <div style="display:flex;gap:14px;align-items:center;">
            <span style="display:inline-flex;align-items:center;gap:5px;color:#059669;font-weight:700;"><i style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></i>Pass</span>
            <span style="display:inline-flex;align-items:center;gap:5px;color:#dc2626;font-weight:700;"><i style="width:8px;height:8px;border-radius:50%;background:#ef4444;display:inline-block;"></i>Deviated</span>
          </div>
          <div style="font-size:0.72rem;color:#64748b;">
            Pass: <strong>${exEsc(acceptLabel)}</strong> &nbsp;|&nbsp; Scroll to zoom • Drag to pan
          </div>
        </div>
      </div>
    `;
    }

    const svgChartHtml = `
      <div style="display:grid;grid-template-columns:minmax(250px,285px) 1fr;gap:16px;align-items:stretch;">
        ${pieSvgHtml}
        ${curveSvgHtml}
      </div>
    `;

    const deviationRows = matchingReadings.filter((r) => r._eval && !r._eval.isPass);
    const healthyRows = matchingReadings.filter((r) => !r._eval || r._eval.isPass);

    const highestDeviation = deviationRows.length > 0
      ? deviationRows.slice().sort((a, b) => (parseFloat(b.value) || 0) - (parseFloat(a.value) || 0))[0]
      : null;
    const bestHealthiest = healthyRows.length > 0
      ? healthyRows.slice().sort((a, b) => (parseFloat(a.value) || 0) - (parseFloat(b.value) || 0))[0]
      : null;

    const fmtReadingTime = (r) => {
      const raw = r && (r.timestamp || r.receivedAt || r.deviceTimestamp);
      if (!raw) return '—';
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? String(raw) : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const modalTitle = (targetSensorId && firstSensor)
      ? `Sensor Compliance Report — ${exEsc(firstSensor.sensorName)} (${exEsc(firstSensor.sensorCode)})`
      : `Sensor Compliance Report — ${exEsc(flow.flowName)}`;

    const uniqueSensors = [];
    const seenSensIds = new Set();
    flowSensors.forEach((fs) => {
      if (fs.sensor && !seenSensIds.has(fs.sensor.id)) {
        seenSensIds.add(fs.sensor.id);
        uniqueSensors.push(fs);
      }
    });

    const sensorSwitcherHtml = uniqueSensors.length > 0
      ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
           <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
             <span style="font-size:0.74rem;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.04em;">Sensor</span>
             <select onchange="openFlowTelemetryPopup('${exEsc(flow.id)}', this.value, '')" style="padding:6px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:0.82rem;font-weight:600;min-width:210px;">
               ${uniqueSensors.length > 1 ? `<option value="" ${!targetSensorId ? 'selected' : ''}>All Sensors (${uniqueSensors.length})</option>` : ''}
               ${uniqueSensors.map(({ stepName, sensor }) => {
                 const isSel = targetSensorId ? targetSensorId === sensor.id : uniqueSensors.length === 1;
                 return `<option value="${exEsc(sensor.id)}" ${isSel ? 'selected' : ''}>${exEsc(sensor.sensorName)} — ${exEsc(stepName)}</option>`;
               }).join('')}
             </select>
             ${popupParamCounts.size > 1 ? `
               <select onchange="openFlowTelemetryPopup('${exEsc(flow.id)}', '${exEsc(targetSensorId)}', this.value)" style="padding:6px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:0.82rem;font-weight:600;min-width:190px;">
                 <option value="" ${!targetParam ? 'selected' : ''}>All Parameters (${popupParamCounts.size} Graphs)</option>
                 ${Array.from(popupParamCounts.entries()).map(([pn, cnt]) =>
                   `<option value="${exEsc(pn)}" ${targetParam === pn ? 'selected' : ''}>${exEsc(pn)} (${cnt})</option>`
                 ).join('')}
               </select>
             ` : ''}
           </div>
           <span style="font-size:0.76rem;color:#64748b;font-weight:600;">${exEsc(flow.flowName)}</span>
         </div>`
      : '';

    if (typeof openModal === 'function') {
      document.getElementById('modalPanel')?.classList.add('modal--wide');
      openModal(
        modalTitle,
        `${sensorSwitcherHtml}
         <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px;">
           <div style="padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;">
             <div style="font-size:0.74rem;color:#475569;font-weight:700;">TOTAL READINGS</div>
             <div style="font-size:1.3rem;font-weight:800;color:#0f172a;">${totalCount}</div>
           </div>
           <div style="padding:10px 12px;border-radius:10px;background:#f0fdf4;border:1px solid #86efac;">
             <div style="font-size:0.74rem;color:#166534;font-weight:700;">PASS READINGS</div>
             <div style="font-size:1.3rem;font-weight:800;color:#15803d;">${passCount}</div>
           </div>
           <div style="padding:10px 12px;border-radius:10px;background:#fef2f2;border:1px solid #fca5a5;">
             <div style="font-size:0.74rem;color:#991b1b;font-weight:700;">DEVIATIONS</div>
             <div style="font-size:1.3rem;font-weight:800;color:#b91c1c;">${devTotalCount}</div>
           </div>
         </div>
         <div style="margin-bottom:14px;">
           <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
             <span style="font-size:0.8rem;font-weight:700;color:#0f172a;">Compliance Evaluation Report</span>
             ${isSamplePreview ? '<span style="font-size:0.72rem;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:999px;font-weight:600;">Sample Preview Data</span>' : ''}
           </div>
           ${svgChartHtml}
         </div>
         <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
           <div style="padding:12px 14px;border-radius:12px;background:linear-gradient(135deg,#ecfdf5 0%,#ffffff 100%);border:1.5px solid #6ee7b7;">
             <div style="font-size:0.72rem;font-weight:800;color:#065f46;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">Best Healthiest Value</div>
             ${bestHealthiest
               ? `<div style="font-size:1.25rem;font-weight:800;color:#059669;">${exEsc(bestHealthiest.value)} ${exEsc(bestHealthiest.unit || '')}</div>
                  <div style="font-size:0.78rem;color:#334155;margin-top:2px;"><strong>${exEsc(bestHealthiest.parameter)}</strong> • ${exEsc(bestHealthiest.instrument)} • ${fmtReadingTime(bestHealthiest)}</div>`
               : `<div style="font-size:0.85rem;color:#64748b;">No healthy reading recorded</div>`}
           </div>
           <div style="padding:12px 14px;border-radius:12px;background:linear-gradient(135deg,#fef2f2 0%,#ffffff 100%);border:1.5px solid #fca5a5;">
             <div style="font-size:0.72rem;font-weight:800;color:#991b1b;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">Highest Deviation</div>
             ${highestDeviation
               ? `<div style="font-size:1.25rem;font-weight:800;color:#dc2626;">${exEsc(highestDeviation.value)} ${exEsc(highestDeviation.unit || '')} <span style="font-size:0.75rem;font-weight:700;">(${exEsc(highestDeviation.result)})</span></div>
                  <div style="font-size:0.78rem;color:#334155;margin-top:2px;"><strong>${exEsc(highestDeviation.parameter)}</strong> • ${exEsc(highestDeviation.instrument)} • ${fmtReadingTime(highestDeviation)}</div>`
               : `<div style="font-size:0.85rem;color:#16a34a;font-weight:600;">No deviations detected</div>`}
           </div>
         </div>
         <div class="form-actions" style="margin-top:14px;justify-content:flex-end;">
           <button type="button" class="button button--primary" onclick="closeModal()">Close</button>
         </div>`
      );
      if (typeof window.renderScadaZoomedChart === 'function') window.renderScadaZoomedChart();
    }
  };

  let overviewParamFilter = '';
  window.onOverviewParamFilterChange = function onOverviewParamFilterChange(val) {
    overviewParamFilter = val || '';
    renderOverviewComplianceChart();
  };

  function getOverviewScopeData() {
    const med = overviewMedId && overviewMedId !== 'ALL' ? exMeds.find((m) => m.id === overviewMedId) : null;
    const flows = med ? exFlows.filter((f) => f.medicinePk === med.id) : exFlows;
    const sensorMap = new Map();
    flows.forEach((f) => {
      getFlowSensorsWithSteps(f).forEach(({ sensor }) => {
        if (sensor && sensor.id) sensorMap.set(sensor.id, sensor);
      });
    });
    const sensors = med ? Array.from(sensorMap.values()) : exSensors;
    const activeSensors = sensors.filter((s) => s.connectionStatus === 'Connected' || s.connectionStatus === 'Active');
    const sensorIds = new Set(sensors.map((s) => s.id));

    let stageFlow = null;
    let stageObj = null;
    let targetSensors = sensors;
    if (overviewStageKey) {
      const parts = overviewStageKey.split('::');
      stageFlow = flows.find((f) => String(f.id) === String(parts[0])) || exFlows.find((f) => String(f.id) === String(parts[0])) || null;
      stageObj = stageFlow && Array.isArray(stageFlow.steps) ? stageFlow.steps.find((st) => String(st.id) === String(parts[1])) : null;
      if (stageFlow && stageObj) {
        targetSensors = getStageSensors(stageFlow, stageObj.id);
      }
    }

    const tSensorIds = new Set(targetSensors.map((s) => s.id));
    const tSensorNames = targetSensors.map((s) => String(s.sensorName || '').toLowerCase()).filter(Boolean);
    const tSensorCodes = targetSensors.map((s) => String(s.sensorCode || '').toLowerCase()).filter(Boolean);
    const tSensorDevs = targetSensors.map((s) => String(s.deviceId || '').toLowerCase()).filter(Boolean);

    let readings = (exAnalyticalData || []).filter((r) => {
      if (!med && !overviewStageKey) return true;
      if (r.sensorId && tSensorIds.has(r.sensorId)) return true;
      const inst = String(r.instrument || '').toLowerCase();
      const dev = String(r.deviceId || '').toLowerCase();
      return (
        (dev && tSensorDevs.includes(dev)) ||
        tSensorNames.some((n) => inst.includes(n)) ||
        tSensorCodes.some((c) => inst.includes(c))
      );
    });

    let isPreview = false;
    if (readings.length === 0 && stageObj) {
      isPreview = true;
      const now = Date.now();
      const stLow = String(stageObj.stepName || '').toLowerCase();
      const paramDefs = stLow.includes('raw') || stLow.includes('receipt')
        ? [
            { name: 'NIR ID', base: 94, amp: 8, warn: 84, crit: 76, target: 100 },
            { name: 'Moisture', base: 112, amp: 26, warn: 100, crit: 120, target: 100 },
            { name: 'Defect %', base: 64, amp: 32, warn: 85, crit: 105, target: 100 },
            { name: 'Particle', base: 86, amp: 18, warn: 96, crit: 112, target: 100 },
            { name: 'Foreign', base: 128, amp: 34, warn: 100, crit: 130, target: 100 },
          ]
        : [
            { name: (targetSensors[0] && targetSensors[0].measurementParameter) || 'Purity', base: 88, amp: 18, warn: 98, crit: 112, target: 100 },
            { name: 'Temp', base: 74, amp: 22, warn: 95, crit: 110, target: 100 },
            { name: 'Uniformity', base: 108, amp: 16, warn: 100, crit: 118, target: 100 },
          ];
      readings = [];
      for (let i = 0; i < 45; i++) {
        const pd = paramDefs[i % paramDefs.length];
        const wave = pd.base + Math.sin(i * 0.45) * pd.amp + (i % 11 === 0 ? 22 : 0);
        const val = Math.max(8, Math.min(165, Math.round(wave * 10) / 10));
        const res = val >= pd.crit ? 'Critical Deviation' : (val >= pd.warn ? 'Warning' : 'Pass');
        readings.push({
          value: String(val),
          result: res,
          parameter: pd.name,
          instrument: (targetSensors[0] && targetSensors[0].sensorName) || stageObj.stepName,
          timestamp: new Date(now - (45 - i) * 60000).toISOString(),
        });
      }
    }

    const paramCounts = new Map();
    readings.forEach((r) => {
      const pn = String(r.parameter || 'Parameter').trim() || 'Parameter';
      paramCounts.set(pn, (paramCounts.get(pn) || 0) + 1);
    });
    const paramSelEl = document.getElementById('overviewParamFilter');
    if (paramSelEl) {
      const opts = [`<option value="" ${!overviewParamFilter ? 'selected' : ''}>All Parameters (${readings.length})</option>`]
        .concat(Array.from(paramCounts.entries()).map(([pn, cnt]) =>
          `<option value="${exEsc(pn)}" ${overviewParamFilter === pn ? 'selected' : ''}>${exEsc(pn)} (${cnt})</option>`
        ));
      paramSelEl.innerHTML = opts.join('');
    }
    if (overviewParamFilter && paramCounts.has(overviewParamFilter)) {
      readings = readings.filter((r) => String(r.parameter || 'Parameter').trim() === overviewParamFilter);
    }

    // Sort chronologically (oldest -> newest) and evaluate ALL readings (not capped at 60!)
    const sortedReadings = readings.slice().sort((a, b) =>
      new Date(a.timestamp || a.receivedAt || 0).getTime() - new Date(b.timestamp || b.receivedAt || 0).getTime()
    );

    // Build per-parameter threshold lookup from targetSensors so Overview charts evaluate live limits accurately
    const ovParamThresholdMap = new Map();
    (targetSensors || []).forEach((s) => {
      (Array.isArray(s.parameters) ? s.parameters : []).forEach((p) => {
        const k = String(p.parameterName || '').trim().toLowerCase();
        if (!k || ovParamThresholdMap.has(k)) return;
        const rMin = p.minLimit !== undefined && p.minLimit !== '' && p.minLimit !== null ? p.minLimit : p.minThreshold;
        const rMax = p.maxLimit !== undefined && p.maxLimit !== '' && p.maxLimit !== null ? p.maxLimit : p.maxThreshold;
        ovParamThresholdMap.set(k, {
          min: rMin !== '' && rMin !== null && rMin !== undefined ? Number(rMin) : null,
          max: rMax !== '' && rMax !== null && rMax !== undefined ? Number(rMax) : null,
        });
      });
    });

    let passCount = 0;
    let warnCount = 0;
    let critCount = 0;
    const allPts = sortedReadings.map((r, idx) => {
      const val = Number.isFinite(parseFloat(r.value)) ? parseFloat(r.value) : 0;
      const resLow = String(r.result || '').toLowerCase();
      const pKey = String(r.parameter || '').trim().toLowerCase();
      let pCfg = ovParamThresholdMap.get(pKey) || null;
      if (!pCfg) {
        for (const [k, v] of ovParamThresholdMap.entries()) {
          if (k.length >= 3 && (pKey.includes(k) || k.includes(pKey))) {
            pCfg = v;
            break;
          }
        }
      }

      let kind = 'pass';
      if (pCfg && (Number.isFinite(pCfg.min) || Number.isFinite(pCfg.max))) {
        const minV = Number.isFinite(pCfg.min) ? pCfg.min : -Infinity;
        const maxV = Number.isFinite(pCfg.max) ? pCfg.max : Infinity;
        if (val < minV || val > maxV) {
          kind = 'crit';
        } else if (Number.isFinite(pCfg.min) && Number.isFinite(pCfg.max)) {
          const margin = (pCfg.max - pCfg.min) * 0.1;
          if (val <= pCfg.min + margin || val >= pCfg.max - margin) kind = 'warn';
        }
      } else if (resLow.includes('critical') || resLow.includes('fail') || resLow.includes('defect')) {
        kind = 'crit';
      } else if (resLow.includes('warn') || resLow.includes('deviat')) {
        kind = 'warn';
      }

      if (kind === 'crit') critCount += 1;
      else if (kind === 'warn') warnCount += 1;
      else passCount += 1;

      const d = r.timestamp || r.receivedAt ? new Date(r.timestamp || r.receivedAt) : new Date(Date.now() - (sortedReadings.length - idx) * 60000);
      const tLabel = Number.isNaN(d.getTime()) ? `#${idx + 1}` : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return { val, kind, tLabel, param: r.parameter || 'Parameter', inst: r.instrument || 'Sensor' };
    });
    const pts = allPts.slice(-80);
    window.__ovAllPtsCache = allPts;

    const devsForScope = (exDeviations || []).filter((d) => {
      if (!med) return true;
      const bStr = String(d.batchNumber || d.medicineName || '').toLowerCase();
      return bStr.includes(String(med.medicineName || '').toLowerCase()) || sensorIds.has(d.sensorId);
    });

    return { med, flows, sensors, activeSensors, stageFlow, stageObj, targetSensors, pts, passCount, warnCount, critCount, devsForScope, isPreview };
  }

  window.__isOverviewMedSelected = function () {
    return Boolean(overviewMedId);
  };

  window.__applyOverviewMedicineScope = function () {
    if (overviewMedId) updateOverviewMetrics();
  };

  function updateOverviewMetrics() {
    const { med, flows, sensors, activeSensors, warnCount, critCount, devsForScope } = getOverviewScopeData();
    const labelEl = document.getElementById('overviewMedLabel');
    if (labelEl) {
      labelEl.textContent = med
        ? `${med.medicineName}${med.medicineId ? ` (${med.medicineId})` : ''}`
        : `All Medicines (${exMeds.length})`;
    }

    const mProj = document.getElementById('metricProjects');
    const mSens = document.getElementById('metricSessions');
    const mComp = document.getElementById('metricCompliance');
    const mDevs = document.getElementById('metricDeviations');
    const cards = document.querySelectorAll('#dashOverviewPane .card--metric .card-title');

    if (med) {
      if (cards[0]) cards[0].textContent = 'Raw Materials Linked';
      if (cards[1]) cards[1].textContent = `Sensors (${activeSensors.length} Active)`;
      if (cards[2]) cards[2].textContent = 'Process Flows';
      if (cards[3]) cards[3].textContent = 'Active Deviations';
      if (mProj) mProj.textContent = String((med.rawMaterials || []).length);
      if (mSens) mSens.textContent = `${activeSensors.length} / ${sensors.length}`;
      if (mComp) mComp.textContent = String(flows.length);
      if (mDevs) mDevs.textContent = String((warnCount + critCount) || devsForScope.length);
    } else {
      if (cards[0]) cards[0].textContent = 'Registered Medicines';
      if (cards[1]) cards[1].textContent = `Sensors (${activeSensors.length} Active)`;
      if (cards[2]) cards[2].textContent = 'Configured Process Flows';
      if (cards[3]) cards[3].textContent = 'Active Deviations';
      if (mProj) mProj.textContent = String(exMeds.length);
      if (mSens) mSens.textContent = `${activeSensors.length} / ${sensors.length}`;
      if (mComp) mComp.textContent = String(flows.length);
      if (mDevs) mDevs.textContent = String((warnCount + critCount) || (exDeviations || []).length);
    }

    // Sync Critical Line Alerts card with live deviations
    const alertsEl = document.getElementById('criticalAlerts');
    if (alertsEl) {
      const liveDevTotal = (warnCount + critCount) || (med ? devsForScope.length : (exDeviations || []).length);
      if (liveDevTotal > 0) {
        const allPts = window.__ovAllPtsCache || [];
        const recentDevs = allPts.filter((p) => p.kind === 'crit' || p.kind === 'warn').slice(-4).reverse();
        const itemsHtml = recentDevs.map((d) => {
          const isC = d.kind === 'crit';
          const col = isC ? '#dc2626' : '#d97706';
          const bg = isC ? '#fef2f2' : '#fffbeb';
          return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;border-radius:8px;background:${bg};border:1px solid ${isC ? '#fecaca' : '#fde68a'};font-size:0.82rem;">
            <span><strong style="color:${col};">${isC ? 'CRITICAL' : 'WARNING'}</strong> • ${exEsc(d.param)}: <strong>${exEsc(d.val)}</strong> (${exEsc(d.inst)})</span>
            <span style="font-family:monospace;font-size:0.75rem;color:#64748b;">${exEsc(d.tLabel)}</span>
          </div>`;
        }).join('');
        alertsEl.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="color:#dc2626;font-weight:700;">${liveDevTotal} Active Deviation${liveDevTotal === 1 ? '' : 's'} (${critCount} Critical • ${warnCount} Warning)</div>
            ${itemsHtml}
          </div>
        `;
      } else {
        alertsEl.innerHTML = `<span style="color:#16a34a;font-weight:600;">Optimal • 0 Deviations</span>`;
      }
    }
  }

  function renderOverviewComplianceChart() {
    const body = document.getElementById('overviewComplianceChartBody');
    const titleEl = document.getElementById('overviewComplianceTitle');
    const subEl = document.getElementById('overviewComplianceSub');
    if (!body) return;
    const { med, stageFlow, stageObj, pts, passCount, warnCount, critCount, isPreview } = getOverviewScopeData();
    const totalRaw = passCount + warnCount + critCount;

    const scopeTitle = stageObj
      ? `${stageFlow ? stageFlow.flowName + ' → ' : ''}${stageObj.stepName}`
      : (med ? med.medicineName : 'All Medicines');
    if (titleEl) titleEl.textContent = `Compliance Evaluation — ${scopeTitle}`;
    if (subEl) subEl.textContent = isPreview ? `${totalRaw} sample readings (Preview)` : `${totalRaw} live reading${totalRaw !== 1 ? 's' : ''}`;

    if (totalRaw === 0) {
      body.innerHTML = `<div style="padding:26px 16px;text-align:center;color:#64748b;font-size:0.86rem;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">No live readings recorded yet for <strong>${exEsc(scopeTitle)}</strong>. Live data will appear here automatically as sensors stream readings.</div>`;
      return;
    }

    const total = Math.max(1, totalRaw);
    const passPct = ((passCount / total) * 100).toFixed(1);
    const warnPct = ((warnCount / total) * 100).toFixed(1);
    const critPct = Math.max(0, 100 - parseFloat(passPct) - parseFloat(warnPct)).toFixed(1);

    window.showOvChartTip = function showOvChartTip(el, ev) {
      const tip = document.getElementById('ovChartFloatingTip');
      if (!tip || !el) return;
      const title = el.getAttribute('data-title') || '';
      const detail = el.getAttribute('data-detail') || '';
      const col = el.getAttribute('data-col') || '#0284c7';
      tip.innerHTML = `<div style="font-weight:800;font-size:0.78rem;margin-bottom:3px;">${exEsc(title)}</div><div style="display:flex;align-items:center;gap:6px;font-size:0.74rem;"><span style="width:9px;height:9px;border-radius:2px;background:${col};display:inline-block;flex-shrink:0;"></span><span>${exEsc(detail)}</span></div>`;
      tip.style.display = 'block';
      const parentRect = body.getBoundingClientRect();
      tip.style.left = `${Math.min(parentRect.width - 210, Math.max(8, ev.clientX - parentRect.left + 12))}px`;
      tip.style.top = `${Math.max(8, ev.clientY - parentRect.top - 48)}px`;
    };
    window.hideOvChartTip = function hideOvChartTip() {
      const tip = document.getElementById('ovChartFloatingTip');
      if (tip) tip.style.display = 'none';
    };

    if (overviewChartType !== 'graph') {
      // Group ALL readings by parameter for Card 1 (Pass vs Deviated Count)
      const paramMap = new Map();
      (window.__ovAllPtsCache || pts).forEach((p) => {
        const k = p.param || 'Parameter';
        if (!paramMap.has(k)) paramMap.set(k, { name: k, pass: 0, devs: 0 });
        const entry = paramMap.get(k);
        if (p.kind === 'pass') entry.pass += 1;
        else entry.devs += 1;
      });
      const barGroups = Array.from(paramMap.values()).slice(0, 6);
      const maxBarVal = Math.max(4, ...barGroups.map((g) => Math.max(g.pass, g.devs)));

      // Card 1: Grouped Bar Chart (Pass vs Deviations by Parameter)
      const bw = 310, bh = 220, padL = 34, padB = 46, padT = 16, padR = 12;
      const plotW = bw - padL - padR, plotH = bh - padT - padB;
      const slotW = plotW / Math.max(1, barGroups.length);
      const barW = Math.min(18, Math.max(8, slotW * 0.3));
      const barsSvg = barGroups.map((g, i) => {
        const h1 = Math.max(3, (g.pass / maxBarVal) * plotH);
        const h2 = Math.max(3, (g.devs / maxBarVal) * plotH);
        const gx = padL + i * slotW + slotW / 2;
        const shortLbl = g.name.length > 12 ? `${g.name.slice(0, 11)}..` : g.name;
        return `
          <rect x="${(gx - barW - 2).toFixed(1)}" y="${(padT + plotH - h1).toFixed(1)}" width="${barW}" height="${h1.toFixed(1)}" rx="4" fill="#10b981" style="cursor:pointer;"
            data-title="${exEsc(g.name)}" data-detail="Pass: ${g.pass} readings" data-col="#10b981"
            onmousemove="showOvChartTip(this, event)" onmouseleave="hideOvChartTip()"/>
          <rect x="${(gx + 2).toFixed(1)}" y="${(padT + plotH - h2).toFixed(1)}" width="${barW}" height="${h2.toFixed(1)}" rx="4" fill="#ef4444" style="cursor:pointer;"
            data-title="${exEsc(g.name)}" data-detail="Deviated: ${g.devs} readings" data-col="#ef4444"
            onmousemove="showOvChartTip(this, event)" onmouseleave="hideOvChartTip()"/>
          <text x="${gx.toFixed(1)}" y="${bh - 24}" text-anchor="end" font-size="9" fill="#475569" transform="rotate(-28 ${gx.toFixed(1)} ${bh - 24})">${exEsc(shortLbl)}</text>
        `;
      }).join('');

      // Card 2: Segmented Donut Chart (Compliance Risk Breakdown)
      const donutSlices = [
        { label: 'Pass (Healthy)', val: passCount, pct: passPct, col: '#0284c7' },
        { label: 'Warning', val: warnCount, pct: warnPct, col: '#f59e0b' },
        { label: 'Critical', val: critCount, pct: critPct, col: '#ef4444' },
      ].filter((s) => s.val > 0);
      const rD = 62, cxD = 90, cyD = 88, circD = 2 * Math.PI * rD;
      let offsetD = 0;
      const donutSvg = donutSlices.map((s) => {
        const segLen = Math.max(0, (s.val / total) * circD - 2.5);
        const curOff = -offsetD;
        offsetD += (s.val / total) * circD;
        return `<circle cx="${cxD}" cy="${cyD}" r="${rD}" fill="none" stroke="${s.col}" stroke-width="26" stroke-dasharray="${segLen} ${circD}" stroke-dashoffset="${curOff}" transform="rotate(-90 ${cxD} ${cyD})" style="cursor:pointer;"
          data-title="${exEsc(s.label)}" data-detail="${exEsc(s.label)}: ${s.val} readings (${s.pct}%)" data-col="${s.col}"
          onmousemove="showOvChartTip(this, event)" onmouseleave="hideOvChartTip()"/>`;
      }).join('');

      // Card 3: Filled Pie Chart (Pass vs Deviation Share)
      const pieSlices = [
        { label: 'Pass', val: passCount, pct: passPct, col: '#0d9488' },
        { label: 'Warning', val: warnCount, pct: warnPct, col: '#f59e0b' },
        { label: 'Critical', val: critCount, pct: critPct, col: '#ef4444' },
      ].filter((s) => s.val > 0);
      const rP = 74, cxP = 90, cyP = 88;
      let startAng = -Math.PI / 2;
      const pieSvg = pieSlices.map((s) => {
        const sliceAng = (s.val / total) * Math.PI * 2;
        if (pieSlices.length === 1) {
          return `<circle cx="${cxP}" cy="${cyP}" r="${rP}" fill="${s.col}" stroke="#ffffff" stroke-width="2" style="cursor:pointer;"
            data-title="${exEsc(s.label)}" data-detail="${exEsc(s.label)}: ${s.val} (${s.pct}%)" data-col="${s.col}"
            onmousemove="showOvChartTip(this, event)" onmouseleave="hideOvChartTip()"/>`;
        }
        const endAng = startAng + sliceAng;
        const x1 = cxP + rP * Math.cos(startAng), y1 = cyP + rP * Math.sin(startAng);
        const x2 = cxP + rP * Math.cos(endAng), y2 = cyP + rP * Math.sin(endAng);
        const large = sliceAng > Math.PI ? 1 : 0;
        const d = `M ${cxP} ${cyP} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rP} ${rP} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
        startAng = endAng;
        return `<path d="${d}" fill="${s.col}" stroke="#ffffff" stroke-width="2" style="cursor:pointer;"
          data-title="${exEsc(s.label)}" data-detail="${exEsc(s.label)}: ${s.val} (${s.pct}%)" data-col="${s.col}"
          onmousemove="showOvChartTip(this, event)" onmouseleave="hideOvChartTip()"/>`;
      }).join('');

      body.style.position = 'relative';
      body.innerHTML = `
        <div id="ovChartFloatingTip" style="display:none;position:absolute;z-index:30;background:#0f172a;color:#ffffff;padding:8px 12px;border-radius:8px;box-shadow:0 10px 24px rgba(15,23,42,0.32);pointer-events:none;min-width:170px;"></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(275px,1fr));gap:16px;align-items:stretch;">
          <!-- Card 1: Bar Chart -->
          <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;padding:16px;box-shadow:0 4px 14px rgba(15,23,42,0.05);display:flex;flex-direction:column;justify-content:space-between;">
            <div style="text-align:center;font-weight:800;font-size:0.9rem;color:#334155;margin-bottom:6px;">Pass vs Deviations by Parameter</div>
            <svg viewBox="0 0 ${bw} ${bh}" style="width:100%;height:210px;display:block;">
              ${[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const gy = (padT + plotH * (1 - f)).toFixed(1);
                const gv = Math.round(maxBarVal * f);
                return `<line x1="${padL}" y1="${gy}" x2="${bw - padR}" y2="${gy}" stroke="#e2e8f0" stroke-width="1"/><text x="${padL - 5}" y="${Number(gy) + 3}" text-anchor="end" font-size="8.5" fill="#64748b">${gv}</text>`;
              }).join('')}
              <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.2"/>
              <line x1="${padL}" y1="${padT + plotH}" x2="${bw - padR}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.2"/>
              ${barsSvg}
            </svg>
            <div style="display:flex;justify-content:center;gap:14px;font-size:0.74rem;color:#475569;font-weight:600;margin-top:4px;">
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#10b981;display:inline-block;"></i>Pass (Healthy)</span>
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#ef4444;display:inline-block;"></i>Deviated (Warn/Crit)</span>
            </div>
          </div>

          <!-- Card 2: Donut Chart -->
          <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;padding:16px;box-shadow:0 4px 14px rgba(15,23,42,0.05);display:flex;flex-direction:column;justify-content:space-between;">
            <div style="text-align:center;font-weight:800;font-size:0.9rem;color:#334155;margin-bottom:6px;">Compliance Risk Burden (${100 - Math.round(Number(passPct))}/100)</div>
            <svg viewBox="0 0 180 176" style="width:180px;height:185px;display:block;margin:0 auto;">
              ${donutSvg}
              <text x="${cxD}" y="${cyD - 2}" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">${total}</text>
              <text x="${cxD}" y="${cyD + 13}" text-anchor="middle" font-size="9" font-weight="700" fill="#64748b">READINGS</text>
            </svg>
            <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;font-size:0.74rem;color:#475569;font-weight:600;margin-top:4px;">
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#0284c7;display:inline-block;"></i>Pass (${passCount})</span>
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#f59e0b;display:inline-block;"></i>Warning (${warnCount})</span>
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#ef4444;display:inline-block;"></i>Critical (${critCount})</span>
            </div>
          </div>

          <!-- Card 3: Pie Chart -->
          <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;padding:16px;box-shadow:0 4px 14px rgba(15,23,42,0.05);display:flex;flex-direction:column;justify-content:space-between;">
            <div style="text-align:center;font-weight:800;font-size:0.9rem;color:#334155;margin-bottom:6px;">Pass &amp; Deviation Share (%)</div>
            <svg viewBox="0 0 180 176" style="width:180px;height:185px;display:block;margin:0 auto;">
              ${pieSvg}
            </svg>
            <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;font-size:0.74rem;color:#475569;font-weight:600;margin-top:4px;">
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#0d9488;display:inline-block;"></i>Pass (${passPct}%)</span>
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#f59e0b;display:inline-block;"></i>Warn (${warnPct}%)</span>
              <span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:#ef4444;display:inline-block;"></i>Crit (${critPct}%)</span>
            </div>
          </div>
        </div>
      `;
    } else {
      // Overview Trend Curve: render one separate Trend Curve card per parameter when multiple parameters exist
      const curveSource = window.__ovAllPtsCache || pts;
      const byParamCurve = new Map();
      curveSource.forEach((p) => {
        const pn = p.param || 'Parameter';
        if (!byParamCurve.has(pn)) byParamCurve.set(pn, []);
        byParamCurve.get(pn).push(p);
      });

      const curveCardsHtml = Array.from(byParamCurve.entries()).map(([pn, pList]) => {
        const slicePts = pList.slice(-80);
        const cw = 680, ch = byParamCurve.size > 1 ? 150 : 190;
        const padL = 42, padR = 20, padT = 18, padB = 28;
        const plotW = cw - padL - padR, plotH = ch - padT - padB;
        const vals = slicePts.map((p) => p.val);
        const minV = Math.min(...vals), maxV = Math.max(...vals);
        const pad = Math.max(1, (maxV - minV) * 0.15);
        const yMin = Math.floor((minV - pad) * 10) / 10;
        const yMax = Math.ceil((maxV + pad) * 10) / 10;
        const ySpan = Math.max(0.1, yMax - yMin);
        const coords = slicePts.map((p, i) => ({
          x: padL + (slicePts.length === 1 ? plotW / 2 : (i / (slicePts.length - 1)) * plotW),
          y: padT + plotH - ((p.val - yMin) / ySpan) * plotH,
          ...p,
        }));
        let pathD = coords.length ? `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}` : '';
        for (let i = 0; i < coords.length - 1; i++) {
          const mx = ((coords[i].x + coords[i + 1].x) / 2).toFixed(1);
          pathD += ` C ${mx} ${coords[i].y.toFixed(1)}, ${mx} ${coords[i + 1].y.toFixed(1)}, ${coords[i + 1].x.toFixed(1)} ${coords[i + 1].y.toFixed(1)}`;
        }
        const passCnt = pList.filter((x) => x.kind === 'pass').length;
        const devCnt = pList.length - passCnt;
        return `
          <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:8px;">
              <strong style="font-size:0.86rem;color:#0f172a;">${exEsc(pn)} (${pList.length} readings)</strong>
              <div style="display:flex;gap:10px;font-size:0.74rem;font-weight:700;">
                <span style="color:#059669;">Pass: ${passCnt}</span>
                <span style="color:#dc2626;">Deviated: ${devCnt}</span>
              </div>
            </div>
            <svg viewBox="0 0 ${cw} ${ch}" style="width:100%;height:${ch}px;display:block;">
              <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.4"/>
              <line x1="${padL}" y1="${padT + plotH}" x2="${cw - padR}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.4"/>
              <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" fill="#64748b">${yMax}</text>
              <text x="${padL - 6}" y="${padT + plotH + 2}" text-anchor="end" font-size="9" fill="#64748b">${yMin}</text>
              ${pathD ? `<path d="${pathD}" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round"/>` : ''}
              ${coords.map((c) => {
                const col = c.kind === 'crit' ? '#ef4444' : c.kind === 'warn' ? '#f59e0b' : '#10b981';
                const r = c.kind === 'pass' ? 2.8 : 4.6;
                return `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${r}" fill="${col}" stroke="#ffffff" stroke-width="1"><title>${exEsc(c.param)}: ${c.val} (${c.tLabel})</title></circle>`;
              }).join('')}
              ${[0, 1, 2, 3, 4].map((k) => {
                const idx = Math.round((k * (coords.length - 1)) / 4);
                const pt = coords[idx];
                return pt ? `<text x="${pt.x.toFixed(1)}" y="${ch - 6}" text-anchor="middle" font-size="9" fill="#64748b">${exEsc(pt.tLabel)}</text>` : '';
              }).join('')}
            </svg>
          </div>
        `;
      }).join('');

      body.innerHTML = curveCardsHtml;
    }
  }

  function ensurePickerMotionStyles() {
    if (document.getElementById('sipPickerMotionStyles')) return;
    const st = document.createElement('style');
    st.id = 'sipPickerMotionStyles';
    st.textContent = `
      @keyframes sipPopCardIn {
        0% { opacity: 0; transform: translateY(14px) scale(0.96); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes sipOverviewReveal {
        0% { opacity: 0; transform: translateY(10px); }
        100% { opacity: 1; transform: translateY(0); }
      }
      .sip-floating-overlay {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: var(--bg, #f8fafc);
      }
      .sip-picker-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(255px, 290px));
        justify-content: center;
        gap: 20px;
        width: 100%;
        max-width: 960px;
        max-height: 82vh;
        overflow-y: auto;
        padding: 12px;
      }
      .sip-picker-card {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 14px;
        text-align: left;
        padding: 18px 20px;
        border-radius: 16px;
        border: 1.5px solid rgba(255, 255, 255, 0.16);
        border-top: 4px solid var(--primary, #6366f1);
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.28);
        cursor: pointer;
        opacity: 0;
        animation: sipPopCardIn 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, border-color 0.2s ease;
      }
      .sip-picker-card:hover {
        transform: translateY(-6px) scale(1.02);
        border-color: var(--primary, #6366f1);
        box-shadow: 0 22px 46px rgba(0, 0, 0, 0.38);
      }
      .sip-picker-card:active {
        transform: scale(0.98);
      }
      .sip-picker-stat-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
      }
      .sip-picker-stat-box {
        padding: 9px 6px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.14);
        text-align: center;
      }
      .sip-picker-stat-val {
        font-size: 0.96rem;
        font-weight: 800;
        line-height: 1.1;
      }
      .sip-picker-stat-lbl {
        font-size: 0.63rem;
        font-weight: 700;
        opacity: 0.72;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        margin-top: 3px;
      }
      .sip-picker-card--all {
        border-top-color: var(--accent, #14b8a6);
        border-style: dashed;
        justify-content: center;
        align-items: center;
        text-align: center;
      }
      .sip-overview-reveal {
        animation: sipOverviewReveal 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }
    `;
    document.head.appendChild(st);
  }

  function closeFloatingPickerOverlay() {
    const ov = document.getElementById('sipFloatingPickerOverlay');
    if (ov) ov.remove();
  }

  function getContrastTextForBg(rgbStr, bgImageStr = '') {
    const parseColorLum = (str) => {
      const m = String(str || '').match(/\d+/g);
      if (!m || m.length < 3) return null;
      const [r, g, b] = m.slice(0, 3).map(Number);
      const a = m.length >= 4 ? Number(m[3]) : 1;
      if (a === 0) return null;
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    };

    let lum = parseColorLum(rgbStr);
    if (lum === null && bgImageStr && bgImageStr !== 'none') {
      const rgbMatches = String(bgImageStr).match(/rgba?\([^)]+\)/g) || [];
      const lums = rgbMatches.map(parseColorLum).filter((v) => v !== null);
      if (lums.length > 0) {
        lum = lums.reduce((s, v) => s + v, 0) / lums.length;
      }
    }
    if (lum === null) {
      return { fg: '#ffffff', border: 'rgba(255,255,255,0.26)', isDark: true };
    }
    return lum < 0.58
      ? { fg: '#ffffff', border: 'rgba(255,255,255,0.26)', isDark: true }
      : { fg: '#0f172a', border: 'rgba(15,23,42,0.22)', isDark: false };
  }

  function openFloatingPickerCards(cardsHtml, allowDismiss = true, headingText = 'Select Medicine') {
    ensurePickerMotionStyles();
    closeFloatingPickerOverlay();
    const ov = document.createElement('div');
    ov.id = 'sipFloatingPickerOverlay';
    ov.className = 'sip-floating-overlay';
    ov.style.flexDirection = 'column';
    ov.style.gap = '20px';
    if (allowDismiss) {
      ov.addEventListener('click', (e) => {
        if (e.target === ov) closeFloatingPickerOverlay();
      });
    }
    const bodyCs = getComputedStyle(document.body);
    const bgContrast = getContrastTextForBg(bodyCs.backgroundColor, bodyCs.backgroundImage).fg;
    ov.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;animation:sipOverviewReveal 0.3s ease forwards;">
        <div style="display:inline-flex;align-items:center;gap:10px;">
          <img src="favicon.svg" alt="SIP" style="width:44px;height:44px;border-radius:50%;box-shadow:0 6px 18px rgba(23,37,78,0.28);" />
          <span style="font-size:1.45rem;font-weight:900;letter-spacing:0.06em;color:${bgContrast};">SIP</span>
        </div>
        <h2 style="margin:0;font-size:1.28rem;font-weight:800;color:${bgContrast};letter-spacing:-0.01em;">${exEsc(headingText)}</h2>
      </div>
      <div class="sip-picker-grid">${cardsHtml}</div>
    `;
    document.body.appendChild(ov);

    // Match each separate floating box to the active sidebar theme + guarantee high-contrast text
    const sb = document.querySelector('.sidebar');
    if (sb) {
      const cs = getComputedStyle(sb);
      const { fg, border, isDark } = getContrastTextForBg(cs.backgroundColor, cs.backgroundImage);
      ov.querySelectorAll('.sip-picker-card').forEach((card) => {
        card.style.setProperty('background-color', cs.backgroundColor, 'important');
        if (cs.backgroundImage && cs.backgroundImage !== 'none') {
          card.style.setProperty('background-image', cs.backgroundImage, 'important');
          card.style.setProperty('background-size', cs.backgroundSize, 'important');
        }
        card.style.setProperty('color', fg, 'important');
        card.style.borderColor = border;
        card.querySelectorAll('*').forEach((el) => {
          el.style.setProperty('color', fg, 'important');
        });
        card.querySelectorAll('.sip-picker-stat-box').forEach((bx) => {
          bx.style.background = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.05)';
          bx.style.borderColor = border;
        });
      });
    }
  }
  window.confirmOverviewMedicine = function confirmOverviewMedicine(medId) {
    closeFloatingPickerOverlay();
    overviewMedId = medId || 'ALL';
    overviewStageKey = '';
    overviewComplianceOpen = false;
    const panel = document.getElementById('overviewCompliancePanel');
    const toggleBtn = document.getElementById('overviewComplianceToggleBtn');
    if (panel) panel.style.display = 'none';
    if (toggleBtn) {
      toggleBtn.classList.remove('button--primary');
      toggleBtn.classList.add('button--secondary');
    }
    const contentWrap = document.getElementById('dashOverviewContentWrap');
    const blankMsg = document.getElementById('dashOverviewBlankMsg');
    if (contentWrap) {
      contentWrap.style.display = 'block';
      contentWrap.classList.remove('sip-overview-reveal');
      void contentWrap.offsetWidth;
      contentWrap.classList.add('sip-overview-reveal');
    }
    if (blankMsg) blankMsg.style.display = 'none';
    if (typeof closeModal === 'function') closeModal();
    updateOverviewMetrics();
    plantMedId = overviewMedId !== 'ALL' ? overviewMedId : '';
    const pMedSel = document.getElementById('plantMedSelect');
    if (pMedSel) pMedSel.value = plantMedId;
    populatePlantFlowOptions();
    plantCadLevel = plantMedId ? 1 : 0;
    plantSelectedIdx = 0;
    if (typeof window.renderPlantCad === 'function') window.renderPlantCad();
  };

  window.confirmOverviewStage = function confirmOverviewStage(flowId, stepId) {
    closeFloatingPickerOverlay();
    overviewStageKey = `${flowId}::${stepId}`;
    overviewComplianceOpen = true;
    if (typeof closeModal === 'function') closeModal();
    const panel = document.getElementById('overviewCompliancePanel');
    const btn = document.getElementById('overviewComplianceToggleBtn');
    if (panel) panel.style.display = 'block';
    if (btn) {
      btn.classList.add('button--primary');
      btn.classList.remove('button--secondary');
    }
    renderOverviewComplianceChart();
    // Sync Process SCADA 2D/3D CAD flow dropdown below to the chosen process flow
    const pFlowSel = document.getElementById('plantFlowSelect');
    if (pFlowSel && flowId) {
      plantFlowId = flowId;
      pFlowSel.value = flowId;
      plantCadLevel = 1;
      if (typeof window.renderPlantCad === 'function') window.renderPlantCad();
    }
  };

  window.openOverviewStagePickerPopup = function openOverviewStagePickerPopup() {
    ensurePickerMotionStyles();
    const { med, flows } = getOverviewScopeData();
    const stageRows = [];
    flows.forEach((f) => {
      const steps = (f.steps || []).slice().sort((a, b) => (a.stepOrder || 0) - (b.stepOrder || 0));
      steps.forEach((st, idx) => {
        const stSensors = getStageSensors(f, st.id);
        const sIds = new Set(stSensors.map((s) => s.id));
        const sNames = stSensors.map((s) => String(s.sensorName || '').toLowerCase()).filter(Boolean);
        const liveCount = (exAnalyticalData || []).filter((r) => {
          if (r.sensorId && sIds.has(r.sensorId)) return true;
          const inst = String(r.instrument || '').toLowerCase();
          return sNames.some((n) => inst.includes(n));
        }).length;
        stageRows.push({ f, st, idx, stSensors, liveCount });
      });
    });

    const listHtml = stageRows.length === 0
      ? `<div style="color:#64748b;font-size:0.85rem;">No process stages found for ${med ? exEsc(med.medicineName) : 'selected medicine'}.</div>`
      : stageRows.map(({ f, st, idx, stSensors, liveCount }, cIdx) => `
          <button type="button" class="sip-picker-card" onclick="confirmOverviewStage('${exEsc(f.id)}', '${exEsc(st.id)}')" style="animation-delay:${cIdx * 45}ms;">
            <div>
              <div style="font-size:0.66rem;font-weight:800;opacity:0.8;text-transform:uppercase;letter-spacing:0.05em;">Stage ${st.stepOrder || idx + 1}</div>
              <div style="font-weight:800;font-size:0.95rem;margin-top:3px;">${exEsc(st.stepName)}</div>
              <div style="font-size:0.74rem;opacity:0.75;margin-top:3px;">${exEsc(f.flowName)}</div>
            </div>
            <div class="sip-picker-stat-grid" style="grid-template-columns:repeat(2,1fr);">
              <div class="sip-picker-stat-box">
                <div class="sip-picker-stat-val">${stSensors.length}</div>
                <div class="sip-picker-stat-lbl">Sensors</div>
              </div>
              <div class="sip-picker-stat-box">
                <div class="sip-picker-stat-val">${liveCount}</div>
                <div class="sip-picker-stat-lbl">Live Data</div>
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;align-items:center;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.18);">
              <span style="font-size:0.75rem;font-weight:700;white-space:nowrap;">View Report →</span>
            </div>
          </button>
        `).join('');

    openFloatingPickerCards(listHtml, true, 'Select Process Stage');
  };

  window.openOverviewMedPickerPopup = function openOverviewMedPickerPopup() {
    ensurePickerMotionStyles();
    if (exMeds.length === 0) {
      window.confirmOverviewMedicine('ALL');
      return;
    }
    const itemsHtml = exMeds.map((m, idx) => {
      const medFlows = exFlows.filter((f) => f.medicinePk === m.id);
      const sMap = new Map();
      medFlows.forEach((f) => getFlowSensorsWithSteps(f).forEach(({ sensor }) => { if (sensor && sensor.id) sMap.set(sensor.id, sensor); }));
      const sList = Array.from(sMap.values());
      const activeCnt = sList.filter((s) => s.connectionStatus === 'Connected' || s.connectionStatus === 'Active').length;
      return `
        <button type="button" class="sip-picker-card" onclick="confirmOverviewMedicine('${exEsc(m.id)}')" style="animation-delay:${idx * 55}ms;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:0.66rem;font-weight:800;opacity:0.8;text-transform:uppercase;letter-spacing:0.05em;">Medicine</span>
              <span style="font-size:0.7rem;opacity:0.72;font-family:monospace;">${exEsc(m.medicineId || '')}</span>
            </div>
            <div style="font-weight:800;font-size:1.12rem;margin-top:6px;">${exEsc(m.medicineName)}</div>
            ${m.strength ? `<div style="font-size:0.78rem;opacity:0.75;margin-top:3px;">Strength: ${exEsc(m.strength)}</div>` : ''}
          </div>
          <div style="display:flex;justify-content:flex-end;align-items:center;padding-top:8px;border-top:1px dashed rgba(255,255,255,0.18);">
            <span style="font-size:0.75rem;font-weight:700;white-space:nowrap;">Open Dashboard →</span>
          </div>
        </button>
      `;
    }).join('');

    openFloatingPickerCards(`
      ${itemsHtml}
      <button type="button" class="sip-picker-card sip-picker-card--all" onclick="confirmOverviewMedicine('ALL')" style="animation-delay:${exMeds.length * 55}ms;">
        <div style="font-weight:800;font-size:0.98rem;">All Registered Medicines</div>
        <div style="font-size:0.76rem;opacity:0.78;">Combined view (${exMeds.length} medicines) →</div>
      </button>
    `, Boolean(overviewMedId));
  };

  window.toggleOverviewCompliancePanel = function toggleOverviewCompliancePanel() {
    if (!overviewComplianceOpen) {
      openOverviewStagePickerPopup();
      return;
    }
    overviewComplianceOpen = false;
    const panel = document.getElementById('overviewCompliancePanel');
    const btn = document.getElementById('overviewComplianceToggleBtn');
    if (panel) panel.style.display = 'none';
    if (btn) {
      btn.classList.remove('button--primary');
      btn.classList.add('button--secondary');
    }
  };

  window.setOverviewChartType = function setOverviewChartType(type) {
    overviewChartType = type === 'graph' ? 'graph' : 'all';
    const bAll = document.getElementById('ovChartAllBtn');
    const bGraph = document.getElementById('ovChartGraphBtn');
    if (bAll) { bAll.classList.toggle('button--primary', overviewChartType !== 'graph'); bAll.classList.toggle('button--secondary', overviewChartType === 'graph'); }
    if (bGraph) { bGraph.classList.toggle('button--primary', overviewChartType === 'graph'); bGraph.classList.toggle('button--secondary', overviewChartType !== 'graph'); }
    renderOverviewComplianceChart();
  };

  // ============================================================================
  // Plant 2D / 3D CAD Digital Twin — 3-Level Zoom Drill-Down:
  // Level 0: Medicine & Location Plant Wings -> Level 1: Process Stages -> Level 2: Sensor CAD Models -> Live Monitoring
  // ============================================================================
  let plantMedId = '';
  let plantFlowId = '';
  let plantCadLevel = 0; // 0 = Medicine/Location Wings, 1 = Process Stages, 2 = Sensor Models inside Stage
  let plantCadMode = '2d'; // '2d' | '3d'
  let plantStationOverride = 'auto';
  let plantSelectedIdx = 0;
  let plantIsoAngle = -24;
  let plantIsoTilt = 48;

  function ensureCadAnimStyles() {
    if (document.getElementById('sipCadZoomStyles')) return;
    const st = document.createElement('style');
    st.id = 'sipCadZoomStyles';
    st.textContent = `
      @keyframes sipCadZoomIn {
        0% { opacity: 0; transform: scale(0.86); }
        100% { opacity: 1; transform: scale(1); }
      }
      .sip-cad-zoom-enter {
        animation: sipCadZoomIn 0.36s cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }
    `;
    document.head.appendChild(st);
  }

  function initPlantSelectors() {
    const medSel = document.getElementById('plantMedSelect');
    if (!medSel) return;
    medSel.innerHTML = `<option value="">All Medicines (Plant Campus)</option>` +
      exMeds.map((m) => `<option value="${exEsc(m.id)}">${exEsc(m.medicineName)} (${exEsc(m.medicineId || '')})</option>`).join('');
    medSel.value = plantMedId;
    populatePlantFlowOptions();
  }

  function populatePlantFlowOptions() {
    const flowSel = document.getElementById('plantFlowSelect');
    if (!flowSel) return;
    const flows = plantMedId ? exFlows.filter((f) => f.medicinePk === plantMedId) : exFlows;
    flowSel.innerHTML = `<option value="">Select Process Workflow...</option>` +
      flows.map((f) => `<option value="${exEsc(f.id)}">${exEsc(f.flowName)}</option>`).join('');
    if (!flows.some((f) => f.id === plantFlowId)) {
      plantFlowId = flows[0] ? flows[0].id : '';
    }
    flowSel.value = plantFlowId;
  }

  function getPlantStations() {
    const flow = exFlows.find((f) => f.id === plantFlowId) || null;
    const steps = flow && Array.isArray(flow.steps)
      ? flow.steps.slice().sort((a, b) => (a.stepOrder || 0) - (b.stepOrder || 0))
      : [];
    const targetCount = plantStationOverride === 'auto'
      ? Math.max(1, steps.length || 1)
      : Math.max(1, Math.min(12, Number(plantStationOverride) || 4));

    const stations = [];
    for (let i = 0; i < targetCount; i++) {
      const st = steps[i] || null;
      const stSensors = (flow && st) ? getStageSensors(flow, st.id) : [];
      const activeCnt = stSensors.filter((s) => s.connectionStatus === 'Connected' || s.connectionStatus === 'Active').length;
      stations.push({
        idx: i,
        code: `STN-${String(i + 1).padStart(2, '0')}`,
        stepOrder: st ? (st.stepOrder || i + 1) : (i + 1),
        stepId: st ? st.id : '',
        stepName: st ? (st.stepName || `Stage ${i + 1}`) : `Process Station ${i + 1}`,
        location: (st && st.location) || `Bay ${i + 1}`,
        sensors: stSensors,
        activeCnt,
        flow,
      });
    }
    return { flow, stations };
  }

  window.setPlantCadLevel = function setPlantCadLevel(lvl) {
    plantCadLevel = lvl;
    const insp = document.getElementById('plantStationInspector');
    if (insp) insp.style.display = 'none';
    window.renderPlantCad(true);
  };

  window.zoomIntoPlantMedicine = function zoomIntoPlantMedicine(medId) {
    plantMedId = medId || '';
    const medFlows = exFlows.filter((f) => f.medicinePk === plantMedId);
    plantFlowId = medFlows[0] ? medFlows[0].id : '';
    plantCadLevel = 1;
    plantSelectedIdx = 0;
    window.renderPlantCad(true);
  };

  window.zoomIntoPlantFlow = function zoomIntoPlantFlow(flowId) {
    plantFlowId = flowId || '';
    plantCadLevel = 2;
    plantSelectedIdx = 0;
    window.renderPlantCad(true);
  };

  window.onPlantMedChange = function onPlantMedChange(medId) {
    plantMedId = medId || '';
    plantSelectedIdx = 0;
    populatePlantFlowOptions();
    plantCadLevel = plantMedId ? 1 : 0;
    const insp = document.getElementById('plantStationInspector');
    if (insp) insp.style.display = 'none';
    window.renderPlantCad(true);
  };

  window.onPlantFlowChange = function onPlantFlowChange(flowId) {
    plantFlowId = flowId || '';
    plantSelectedIdx = 0;
    if (plantFlowId) plantCadLevel = 1;
    const insp = document.getElementById('plantStationInspector');
    if (insp) insp.style.display = 'none';
    window.renderPlantCad(true);
  };

  window.onPlantStationCountChange = function onPlantStationCountChange(val) {
    plantStationOverride = val || 'auto';
    plantSelectedIdx = 0;
    if (plantCadLevel === 0 && plantMedId) plantCadLevel = 1;
    window.renderPlantCad(true);
  };

  window.setPlantCadMode = function setPlantCadMode(mode) {
    plantCadMode = mode === '3d' ? '3d' : '2d';
    const b2 = document.getElementById('plantMode2dBtn');
    const b3 = document.getElementById('plantMode3dBtn');
    if (b2) { b2.classList.toggle('button--primary', plantCadMode === '2d'); b2.classList.toggle('button--secondary', plantCadMode !== '2d'); }
    if (b3) { b3.classList.toggle('button--primary', plantCadMode === '3d'); b3.classList.toggle('button--secondary', plantCadMode !== '3d'); }
    window.renderPlantCad(true);
  };

  window.updatePlantIsoAngle = function updatePlantIsoAngle(angleVal, tiltVal) {
    if (angleVal !== null && angleVal !== undefined) plantIsoAngle = Number(angleVal);
    if (tiltVal !== null && tiltVal !== undefined) plantIsoTilt = Number(tiltVal);
    const stage3d = document.getElementById('plant3dIsoFloor');
    if (stage3d) {
      stage3d.style.transform = `perspective(1200px) rotateX(${plantIsoTilt}deg) rotateZ(${plantIsoAngle}deg)`;
    }
  };

  window.openPlantSensorLiveMonitoring = function openPlantSensorLiveMonitoring(flowId, stepId, sensorId) {
    window.__activePlantSensorPopup = { flowId, stepId, sensorId };
    const sens = exSensors.find((s) => s.id === sensorId);
    const flow = exFlows.find((f) => f.id === flowId) || null;
    const medPk = (flow && flow.medicinePk) || plantMedId || '';
    const med = exMeds.find((m) => m.id === medPk) || null;
    const step = flow && Array.isArray(flow.steps) ? flow.steps.find((st) => st.id === stepId) : null;

    if (!sens || typeof openModal !== 'function') return;

    const sName = String(sens.sensorName || '').toLowerCase();
    const sCode = String(sens.sensorCode || '').toLowerCase();
    const sDev = String(sens.deviceId || '').toLowerCase();
    const readings = (exAnalyticalData || []).filter((r) => {
      if (r.sensorId && r.sensorId === sens.id) return true;
      const inst = String(r.instrument || '').toLowerCase();
      const dev = String(r.deviceId || '').toLowerCase();
      return (
        (sDev && dev === sDev) ||
        (sCode && (dev === sCode || inst.includes(sCode))) ||
        (sName && inst.includes(sName))
      );
    }).slice().sort((a, b) =>
      new Date(b.timestamp || b.receivedAt || 0).getTime() - new Date(a.timestamp || a.receivedAt || 0).getTime()
    );

    const paramCfgMap = new Map();
    (Array.isArray(sens.parameters) ? sens.parameters : []).forEach((p) => {
      const k = String(p.parameterName || '').trim().toLowerCase();
      if (!k) return;
      const rMin = p.minLimit !== undefined && p.minLimit !== '' && p.minLimit !== null ? p.minLimit : p.minThreshold;
      const rMax = p.maxLimit !== undefined && p.maxLimit !== '' && p.maxLimit !== null ? p.maxLimit : p.maxThreshold;
      paramCfgMap.set(k, {
        unit: p.unit || '',
        min: rMin !== '' && rMin !== null && rMin !== undefined ? Number(rMin) : null,
        max: rMax !== '' && rMax !== null && rMax !== undefined ? Number(rMax) : null,
      });
    });

    const evalReading = (r) => {
      const pKey = String(r.parameter || '').trim().toLowerCase();
      let cfg = paramCfgMap.get(pKey) || null;
      if (!cfg) {
        for (const [k, v] of paramCfgMap.entries()) {
          if (k.length >= 3 && (pKey.includes(k) || k.includes(pKey))) { cfg = v; break; }
        }
      }
      const num = parseFloat(r.value);
      let res = String(r.result || 'PASS').toUpperCase();
      if (cfg && Number.isFinite(num) && (Number.isFinite(cfg.min) || Number.isFinite(cfg.max))) {
        const minV = Number.isFinite(cfg.min) ? cfg.min : -Infinity;
        const maxV = Number.isFinite(cfg.max) ? cfg.max : Infinity;
        if (num < minV || num > maxV) res = 'CRITICAL';
        else if (Number.isFinite(cfg.min) && Number.isFinite(cfg.max)) {
          const m = (cfg.max - cfg.min) * 0.1;
          res = (num <= cfg.min + m || num >= cfg.max - m) ? 'WARNING' : 'PASS';
        } else {
          res = 'PASS';
        }
      }
      return { res, cfg };
    };

    const byParam = new Map();
    let passCnt = 0;
    let devCnt = 0;
    readings.forEach((r) => {
      const pn = String(r.parameter || 'Reading').trim() || 'Reading';
      const ev = evalReading(r);
      if (ev.res.includes('CRIT') || ev.res.includes('FAIL') || ev.res.includes('WARN')) devCnt += 1;
      else passCnt += 1;
      if (!byParam.has(pn)) byParam.set(pn, []);
      byParam.get(pn).push({ ...r, _evalRes: ev.res, _cfg: ev.cfg });
    });

    const isOn = sens.connectionStatus === 'Connected' || sens.connectionStatus === 'Active';
    const stageLabel = (step && step.stepName) || sens.processStage || 'Process Stage';
    const medLabel = med ? med.medicineName : (flow ? flow.flowName : 'Plant');

    const latestTilesHtml = Array.from(byParam.entries()).map(([pn, list]) => {
      const latest = list[0];
      const unit = (latest._cfg && latest._cfg.unit) || latest.unit || '';
      const minT = latest._cfg && Number.isFinite(latest._cfg.min) ? latest._cfg.min : null;
      const maxT = latest._cfg && Number.isFinite(latest._cfg.max) ? latest._cfg.max : null;
      const limStr = (minT !== null || maxT !== null) ? `Limit: ${minT ?? '—'} – ${maxT ?? '—'} ${unit}` : 'Limit: Default';
      const isCrit = latest._evalRes.includes('CRIT') || latest._evalRes.includes('FAIL');
      const isWarn = latest._evalRes.includes('WARN');
      const bBg = isCrit ? '#fee2e2' : (isWarn ? '#fef3c7' : '#dcfce7');
      const bCol = isCrit ? '#dc2626' : (isWarn ? '#d97706' : '#16a34a');
      return `
        <div style="padding:10px 12px;border-radius:10px;border:1px solid #cbd5e1;background:#ffffff;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span style="font-size:0.78rem;font-weight:700;color:#334155;">${exEsc(pn)}</span>
            <span style="font-size:0.68rem;font-weight:800;padding:2px 8px;border-radius:999px;background:${bBg};color:${bCol};">${exEsc(latest._evalRes)}</span>
          </div>
          <div style="font-size:1.15rem;font-weight:800;color:#0f172a;margin-top:4px;">${latest.dataType === 'image' ? 'Image' : exEsc(latest.value ?? '-')} <span style="font-size:0.78rem;color:#64748b;">${exEsc(unit)}</span></div>
          <div style="font-size:0.72rem;color:#64748b;margin-top:2px;">${exEsc(limStr)}</div>
        </div>
      `;
    }).join('');

    const tablesHtml = byParam.size === 0
      ? `<div style="text-align:center;padding:28px;border:1px dashed #cbd5e1;border-radius:12px;color:#64748b;">No analytical readings received for <strong>${exEsc(sens.sensorName)}</strong> yet.</div>`
      : Array.from(byParam.entries()).map(([pn, list], pIdx) => {
          const rows50 = list.slice(0, 50);
          return `
            <div style="border:1px solid #cbd5e1;border-radius:12px;padding:12px 14px;background:#ffffff;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <strong style="font-size:0.9rem;color:#0f172a;">${exEsc(pn)}</strong>
                <span class="badge" style="background:#e0f2fe;color:#0369a1;font-size:0.72rem;padding:2px 9px;border-radius:999px;">Last ${rows50.length} of ${list.length}</span>
              </div>
              <div id="dashParamScroll_${pIdx}" style="max-height:260px;overflow-y:auto;overflow-x:hidden;border:1px solid #e2e8f0;border-radius:8px;">
                <table class="data-table" style="width:100%;table-layout:auto;border-collapse:collapse;">
                  <thead style="position:sticky;top:0;z-index:2;">
                    <tr>
                      <th style="padding:10px 14px;">Value</th>
                      <th style="padding:10px 14px;">Unit</th>
                      <th style="padding:10px 14px;">Timestamp</th>
                      <th style="padding:10px 14px;text-align:right;">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows50.map((r) => {
                      const isCrit = r._evalRes.includes('CRIT') || r._evalRes.includes('FAIL');
                      const isWarn = r._evalRes.includes('WARN');
                      const bBg = isCrit ? '#fee2e2' : (isWarn ? '#fef3c7' : '#dcfce7');
                      const bCol = isCrit ? '#dc2626' : (isWarn ? '#d97706' : '#16a34a');
                      const valCell = r.dataType === 'image'
                        ? `<a href="${exEsc(r.imageUrl || r.value || '#')}" target="_blank" style="color:#0284c7;font-weight:600;">📷 View Image</a>`
                        : `<strong>${exEsc(r.value ?? '-')}</strong>`;
                      return `<tr><td style="padding:9px 14px;">${valCell}</td><td style="padding:9px 14px;">${exEsc((r._cfg && r._cfg.unit) || r.unit || '')}</td><td style="padding:9px 14px;font-family:monospace;font-size:0.8rem;">${exEsc(r.timestamp || r.receivedAt || '-')}</td><td style="padding:9px 14px;text-align:right;"><span class="badge" style="background:${bBg};color:${bCol};font-weight:700;">${exEsc(r._evalRes)}</span></td></tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        }).join('');

    const modalEl = document.getElementById('modalPanel');
    const isSameSensorOpen = Boolean(
      modalEl && !modalEl.classList.contains('hidden') && document.getElementById('dashSensorModalScroll')
    );
    const savedOuterScroll = isSameSensorOpen ? (document.getElementById('dashSensorModalScroll')?.scrollTop || 0) : 0;
    const savedInnerScrolls = [];
    if (isSameSensorOpen) {
      for (let i = 0; i < byParam.size; i++) {
        savedInnerScrolls.push(document.getElementById(`dashParamScroll_${i}`)?.scrollTop || 0);
      }
    }

    if (modalEl) {
      modalEl.classList.add('modal--wide');
      modalEl.style.width = 'min(1140px, 94vw)';
      modalEl.style.maxWidth = '94vw';
      modalEl.style.maxHeight = '90vh';
    }
    openModal(
      `Sensor Analytical Data — ${exEsc(sens.sensorName)} (${exEsc(sens.sensorCode || '-')})`,
      `
        <div id="dashSensorModalScroll" style="max-height:calc(86vh - 130px);overflow-y:auto;padding-right:4px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:14px;font-size:0.84rem;">
            <div>
              <strong>${exEsc(medLabel)}</strong> • ${exEsc(stageLabel)} • Protocol: <strong>${exEsc(sens.protocol || '-')}</strong>
            </div>
            <span style="padding:4px 12px;border-radius:999px;font-weight:700;font-size:0.76rem;background:${isOn ? '#dcfce7' : '#f1f5f9'};color:${isOn ? '#166534' : '#475569'};">${isOn ? '● Connected' : '○ Inactive'}</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:14px;">
            <div style="padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;"><div style="font-size:0.74rem;color:#475569;font-weight:700;">TOTAL READINGS</div><div style="font-size:1.35rem;font-weight:800;color:#0f172a;">${readings.length}</div></div>
            <div style="padding:12px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #86efac;"><div style="font-size:0.74rem;color:#166534;font-weight:700;">PASS</div><div style="font-size:1.35rem;font-weight:800;color:#15803d;">${passCnt}</div></div>
            <div style="padding:12px 14px;border-radius:10px;background:#fef2f2;border:1px solid #fca5a5;"><div style="font-size:0.74rem;color:#991b1b;font-weight:700;">DEVIATIONS</div><div style="font-size:1.35rem;font-weight:800;color:#b91c1c;">${devCnt}</div></div>
          </div>
          ${latestTilesHtml ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px;">${latestTilesHtml}</div>` : ''}
          <div style="display:flex;flex-direction:column;gap:16px;">${tablesHtml}</div>
        </div>
        <div class="form-actions" style="margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${flow ? `<button type="button" class="button button--sidebar-theme" onclick="openFlowTelemetryPopup('${exEsc(flow.id)}', '${exEsc(sens.id)}')">📈 View Compliance Graph</button>` : ''}
            <button type="button" class="button button--sidebar-theme" onclick="openDashboardSensorCloudModal('${exEsc(sens.id)}', '${exEsc(flow ? flow.id : '')}', '${exEsc(stepId || '')}')">☁️ Cloud Data View</button>
          </div>
          <button type="button" class="button button--primary" onclick="closeModal()">Close</button>
        </div>
      `
    );
    if (isSameSensorOpen) {
      const outerEl = document.getElementById('dashSensorModalScroll');
      if (outerEl) outerEl.scrollTop = savedOuterScroll;
      savedInnerScrolls.forEach((st, i) => {
        const el = document.getElementById(`dashParamScroll_${i}`);
        if (el) el.scrollTop = st;
      });
    }
  };

  let dashCloudSamples = [];
  let dashCloudMode = 'table';
  let dashCloudSensorMeta = { name: '', code: '' };

  window.openDashboardSensorCloudModal = function openDashboardSensorCloudModal(sensorId, flowId = '', stepId = '') {
    window.__activePlantSensorPopup = null;
    const sens = exSensors.find((s) => s.id === sensorId);
    if (!sens || typeof openModal !== 'function') return;
    dashCloudSensorMeta = { name: sens.sensorName || 'Sensor', code: sens.sensorCode || '-' };
    const modalEl = document.getElementById('modalPanel');
    if (modalEl) {
      modalEl.classList.add('modal--wide');
      modalEl.style.width = 'min(1140px, 94vw)';
      modalEl.style.maxWidth = '94vw';
      modalEl.style.maxHeight = '90vh';
    }
    dashCloudSamples = [];
    openModal(
      `Cloud Data View — ${exEsc(sens.sensorName)} (${exEsc(sens.sensorCode || '-')})`,
      `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <label style="font-size:0.76rem;font-weight:600;color:#475569;margin:0;white-space:nowrap;">From</label>
            <input type="date" id="dashCloudDateFrom" onchange="renderDashCloudSamples()" style="width:132px;display:inline-block;padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.76rem;" />
            <label style="font-size:0.76rem;font-weight:600;color:#475569;margin:0;white-space:nowrap;">To</label>
            <input type="date" id="dashCloudDateTo" onchange="renderDashCloudSamples()" style="width:132px;display:inline-block;padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.76rem;" />
            <button type="button" class="button button--secondary btn-xs" onclick="clearDashCloudDateFilter()">All</button>
            <button type="button" id="dashCloudModeTableBtn" class="button ${dashCloudMode === 'table' ? 'button--primary' : 'button--secondary'} btn-xs" onclick="setDashCloudMode('table')">Table</button>
            <button type="button" id="dashCloudModeGraphBtn" class="button ${dashCloudMode === 'graph' ? 'button--primary' : 'button--secondary'} btn-xs" onclick="setDashCloudMode('graph')">Graph</button>
          </div>
          <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <button type="button" class="button button--secondary btn-xs" onclick="downloadDashCloudAs('png')">Download PNG</button>
            <button type="button" class="button button--secondary btn-xs" onclick="downloadDashCloudAs('pdf')">Download PDF</button>
            <button type="button" class="button button--primary btn-xs" onclick="fetchDashSensorCloudNow('${exEsc(sens.id)}')">Refresh Cloud Data</button>
          </div>
        </div>
        <div id="dashCloudStatus" style="font-size:0.8rem;color:#475569;margin-bottom:8px;">Loading cloud data...</div>
        <div id="dashCloudBody"></div>
        <div class="form-actions" style="margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          ${flowId ? `<button type="button" class="button button--secondary" onclick="openPlantSensorLiveMonitoring('${exEsc(flowId)}', '${exEsc(stepId)}', '${exEsc(sens.id)}')">&larr; Back to Analytical Data</button>` : '<span></span>'}
          <button type="button" class="button button--primary" onclick="closeModal()">Close</button>
        </div>
      `
    );
    window.fetchDashSensorCloudNow(sens.id);
  };

  window.setDashCloudMode = function setDashCloudMode(mode) {
    dashCloudMode = mode === 'graph' ? 'graph' : 'table';
    const tBtn = document.getElementById('dashCloudModeTableBtn');
    const gBtn = document.getElementById('dashCloudModeGraphBtn');
    if (tBtn) tBtn.className = `button ${dashCloudMode === 'table' ? 'button--primary' : 'button--secondary'} btn-xs`;
    if (gBtn) gBtn.className = `button ${dashCloudMode === 'graph' ? 'button--primary' : 'button--secondary'} btn-xs`;
    window.renderDashCloudSamples();
  };

  window.clearDashCloudDateFilter = function clearDashCloudDateFilter() {
    const f = document.getElementById('dashCloudDateFrom');
    const t = document.getElementById('dashCloudDateTo');
    if (f) f.value = '';
    if (t) t.value = '';
    window.renderDashCloudSamples();
  };

  function getFilteredDashCloudSamples() {
    const fromVal = (document.getElementById('dashCloudDateFrom')?.value || '').trim();
    const toVal = (document.getElementById('dashCloudDateTo')?.value || '').trim();
    const getDayKey = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    const filtered = dashCloudSamples.filter((sp) => {
      const dk = getDayKey(sp);
      if (fromVal && (dk === 'Undated' || dk < fromVal)) return false;
      if (toVal && (dk === 'Undated' || dk > toVal)) return false;
      return true;
    });
    return { filtered, fromVal, toVal };
  }

  function buildPdfBlobFromCanvases(canvases) {
    const enc = new TextEncoder();
    const parts = [];
    let offset = 0;
    const offsets = [0]; // obj 0

    const pushBytes = (bytes) => {
      parts.push(bytes);
      offset += bytes.length;
    };
    const pushStr = (str) => pushBytes(enc.encode(str));

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    const pageW = 841.89;
    const pageH = 595.28;
    const margin = 20;

    // Obj 1: Catalog, Obj 2: Pages
    const pageCount = canvases.length;
    const pageObjIds = [];
    for (let i = 0; i < pageCount; i++) {
      pageObjIds.push(3 + i * 3);
    }

    offsets[1] = offset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = offset;
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`);

    canvases.forEach((c, idx) => {
      const pageId = 3 + idx * 3;
      const contentId = pageId + 1;
      const imgId = pageId + 2;

      const dataUrl = c.toDataURL('image/jpeg', 0.92);
      const b64 = dataUrl.split(',')[1];
      const bin = atob(b64);
      const jpegBytes = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j++) jpegBytes[j] = bin.charCodeAt(j);

      const scale = Math.min((pageW - margin * 2) / c.width, (pageH - margin * 2) / c.height);
      const drawW = (c.width * scale).toFixed(2);
      const drawH = (c.height * scale).toFixed(2);
      const drawX = ((pageW - c.width * scale) / 2).toFixed(2);
      const drawY = (pageH - margin - c.height * scale).toFixed(2);
      const streamStr = `q ${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm /Im0 Do Q`;

      offsets[pageId] = offset;
      pushStr(`${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`);

      offsets[contentId] = offset;
      pushStr(`${contentId} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream\nendobj\n`);

      offsets[imgId] = offset;
      pushStr(`${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
      pushBytes(jpegBytes);
      pushStr('\nendstream\nendobj\n');
    });

    const xrefStart = offset;
    const totalObjs = 3 + pageCount * 3;
    pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
    for (let id = 1; id < totalObjs; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

    return new Blob(parts, { type: 'application/pdf' });
  }

  function renderTablePageCanvas(rowsSlice, title, subtitle, width = 1200) {
    const pad = 32;
    const rowH = 30;
    const headerH = 116;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = headerH + rowsSlice.length * rowH + pad;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(title, pad, 40);
    ctx.fillStyle = '#475569';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(subtitle, pad, 66);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(pad, 84, width - pad * 2, 32);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('ID', pad + 10, 105);
    ctx.fillText('Sample', pad + 80, 105);
    ctx.fillText('Parameters', pad + 310, 105);
    ctx.fillText('Captured', pad + 940, 105);

    ctx.font = '12px system-ui, sans-serif';
    rowsSlice.forEach((sp, i) => {
      const y = headerH + i * rowH;
      if (i % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(pad, y, width - pad * 2, rowH);
      }
      const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
      const paramText = Object.entries(vals)
        .filter(([k]) => !['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) && !k.endsWith('_status'))
        .map(([k, v]) => `${k}: ${typeof v === 'number' ? Number(v.toFixed(2)) : v}`)
        .join(' • ');
      ctx.fillStyle = '#0f172a';
      ctx.fillText(`#${sp.id || ''}`, pad + 10, y + 20);
      ctx.fillText(String(sp.sample_name || '').slice(0, 28), pad + 80, y + 20);
      ctx.fillText((paramText || '-').slice(0, 82), pad + 310, y + 20);
      ctx.fillText(String(sp.captured_at || '').slice(0, 24), pad + 940, y + 20);
    });
    return canvas;
  }

  function renderGraphPageCanvas(itemsSlice, title, subtitle, width = 1200) {
    const pad = 32;
    const cardH = 310;
    const headerH = 88;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = headerH + itemsSlice.length * cardH + pad;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(title, pad, 40);
    ctx.fillStyle = '#475569';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(subtitle, pad, 66);

    itemsSlice.forEach((item, idx) => {
      const y0 = headerH + idx * cardH;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad, y0, width - pad * 2, cardH - 16);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(item.heading, pad + 16, y0 + 26);
      ctx.fillStyle = '#475569';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText(item.stats, pad + 16, y0 + 46);
      ctx.drawImage(item.img, pad + 14, y0 + 56, width - pad * 2 - 28, cardH - 82);
    });
    return canvas;
  }

  window.downloadDashCloudAs = async function downloadDashCloudAs(format) {
    const { filtered, fromVal, toVal } = getFilteredDashCloudSamples();
    if (!filtered.length) {
      alert('No cloud data available to download for the selected filter.');
      return;
    }
    const title = `Cloud Data View — ${dashCloudSensorMeta.name} (${dashCloudSensorMeta.code})`;
    const rangeLabel = (fromVal || toVal) ? `Date Range: ${fromVal || 'Start'} to ${toVal || 'Latest'}` : 'Date Range: All Dates';
    const safeFileBase = `cloud-data-${(dashCloudSensorMeta.code || dashCloudSensorMeta.name || 'sensor').replace(/[^a-z0-9_-]+/gi, '_')}-${dashCloudMode}`;
    const exportedAt = new Date().toLocaleString();

    let canvases = [];
    if (dashCloudMode === 'graph') {
      const box = document.getElementById('dashCloudBody');
      const svgs = box ? Array.from(box.querySelectorAll('svg')) : [];
      if (!svgs.length) { alert('No graph available to export.'); return; }
      const serializer = new XMLSerializer();
      const loadedImgs = await Promise.all(svgs.map((svg) => new Promise((resolve) => {
        const card = svg.closest('div');
        const heading = card?.querySelector('strong')?.textContent || 'Parameter';
        const stats = card?.querySelector('span')?.textContent || '';
        const svgStr = serializer.serializeToString(svg);
        const img = new Image();
        img.onload = () => resolve({ img, heading, stats });
        img.onerror = () => resolve(null);
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
      })));
      const valid = loadedImgs.filter(Boolean);
      if (!valid.length) { alert('Could not render graph for export.'); return; }
      if (format === 'pdf') {
        for (let i = 0; i < valid.length; i += 2) {
          const slice = valid.slice(i, i + 2);
          const pageNo = Math.floor(i / 2) + 1;
          const totalPages = Math.ceil(valid.length / 2);
          canvases.push(renderGraphPageCanvas(slice, title, `${rangeLabel} • ${filtered.length} reading(s) • Page ${pageNo}/${totalPages} • ${exportedAt}`));
        }
      } else {
        canvases.push(renderGraphPageCanvas(valid, title, `${rangeLabel} • ${filtered.length} reading(s) • Exported ${exportedAt}`));
      }
    } else {
      if (format === 'pdf') {
        const rowsPerPage = 22;
        const totalPages = Math.ceil(filtered.length / rowsPerPage);
        for (let i = 0; i < filtered.length; i += rowsPerPage) {
          const slice = filtered.slice(i, i + rowsPerPage);
          const pageNo = Math.floor(i / rowsPerPage) + 1;
          canvases.push(renderTablePageCanvas(slice, title, `${rangeLabel} • ${filtered.length} reading(s) • Page ${pageNo}/${totalPages} • ${exportedAt}`));
        }
      } else {
        const exportRows = filtered.slice(0, 80);
        canvases.push(renderTablePageCanvas(exportRows, title, `${rangeLabel} • Showing ${exportRows.length} of ${filtered.length} reading(s) • Exported ${exportedAt}`));
      }
    }

    const a = document.createElement('a');
    if (format === 'pdf') {
      const pdfBlob = buildPdfBlobFromCanvases(canvases);
      const url = URL.createObjectURL(pdfBlob);
      a.href = url;
      a.download = `${safeFileBase}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } else {
      a.href = canvases[0].toDataURL('image/png');
      a.download = `${safeFileBase}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  window.fetchDashSensorCloudNow = async function fetchDashSensorCloudNow(sensorId) {
    const stEl = document.getElementById('dashCloudStatus');
    if (stEl) { stEl.style.color = '#475569'; stEl.textContent = 'Syncing from sensor cloud gateway...'; }
    try {
      const sens = exSensors.find((s) => s.id === sensorId) || {};
      const cfg = sens.apiSettings || {};
      const res = await fetch(`${BACKEND_URL}/api/cloud/deepspectrum/sync?sensorId=${encodeURIComponent(sensorId)}&limit=200`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cloudApiKey: cfg.cloudApiKey || '',
          cloudUrl: cfg.cloudUrl || '',
          cloudTableName: cfg.cloudTableName || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (stEl) { stEl.style.color = '#dc2626'; stEl.textContent = data.error || `Sync failed (HTTP ${res.status})`; }
        return;
      }
      dashCloudSamples = Array.isArray(data.previewSamples) ? data.previewSamples : [];
      if (stEl) {
        stEl.style.color = '#059669';
        stEl.style.fontWeight = '700';
        stEl.textContent = `Synced ${data.synced || 0} new reading(s) (${data.totalCloudSamples || 0} total in cloud).`;
      }
      window.renderDashCloudSamples();
    } catch (e) {
      if (stEl) { stEl.style.color = '#dc2626'; stEl.textContent = 'Sync failed: ' + e.message; }
    }
  };

  window.renderDashCloudSamples = function renderDashCloudSamples() {
    const box = document.getElementById('dashCloudBody');
    if (!box) return;
    const fromVal = (document.getElementById('dashCloudDateFrom')?.value || '').trim();
    const toVal = (document.getElementById('dashCloudDateTo')?.value || '').trim();
    const getDayKey = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    const filtered = dashCloudSamples.filter((sp) => {
      const dk = getDayKey(sp);
      if (fromVal && (dk === 'Undated' || dk < fromVal)) return false;
      if (toVal && (dk === 'Undated' || dk > toVal)) return false;
      return true;
    });

    if (filtered.length === 0) {
      box.innerHTML = '<div style="color:#64748b;font-size:0.84rem;padding:24px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;">No cloud samples found for this date range / gateway.</div>';
      return;
    }

    if (dashCloudMode === 'graph') {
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
        const cw = 640, ch = 150, pL = 46, pR = 16, pT = 14, pB = 28, pw = cw - pL - pR, ph = ch - pT - pB;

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
          return `<text x="${c.x.toFixed(1)}" y="${pT + ph + 15}" text-anchor="${anchor}" font-size="9" fill="#475569">${exEsc(c.ts)}</text>`;
        }).join('');

        return `
          <div style="padding:12px 14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
              <strong style="font-size:0.9rem;color:#0f172a;">${exEsc(pName)}</strong>
              <span style="font-size:0.78rem;color:#475569;">${pts.length} pts &bull; Min: ${minV.toFixed(2)} &bull; Avg: ${avgV.toFixed(2)} &bull; Max: ${maxV.toFixed(2)}</span>
            </div>
            <svg viewBox="0 0 ${cw} ${ch}" style="width:100%;height:145px;display:block;background:#fff;border-radius:8px;border:1px solid #e2e8f0;">
              <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ph}" stroke="#cbd5e1" stroke-width="1"/>
              <line x1="${pL}" y1="${pT + ph}" x2="${cw - pR}" y2="${pT + ph}" stroke="#cbd5e1" stroke-width="1"/>
              <text x="${pL - 5}" y="${pT + 8}" text-anchor="end" font-size="9" fill="#64748b">${yMax}</text>
              <text x="${pL - 5}" y="${pT + ph}" text-anchor="end" font-size="9" fill="#64748b">${yMin}</text>
              ${xTicks}
              ${pathD ? `<path d="${pathD}" fill="none" stroke="#2563eb" stroke-width="1.8"/>` : ''}
              ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.4" fill="${c.col}" stroke="#fff" stroke-width="0.8"><title>${exEsc(pName)}: ${c.v} (${exEsc(c.status)}) at ${exEsc(c.ts)}</title></circle>`).join('')}
            </svg>
          </div>
        `;
      }).join('');

      box.innerHTML = `<div style="max-height:52vh;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">${curvesHtml}</div>`;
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
      const hdr = `<tr style="background:#f8fafc;"><td colspan="4" style="padding:7px 12px;font-weight:700;font-size:0.78rem;color:#334155;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">📅 ${exEsc(dayKey)} (${dayRows.length} reading${dayRows.length === 1 ? '' : 's'})</td></tr>`;
      const body = dayRows.map((sp) => {
        const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
        const paramText = Object.entries(vals)
          .filter(([k]) => !['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) && !k.endsWith('_status'))
          .map(([k, v]) => `<strong>${exEsc(k)}</strong>: ${exEsc(typeof v === 'number' ? Number(v.toFixed(2)) : v)}`)
          .join(' &bull; ');
        return `<tr><td style="padding:8px 12px;font-family:monospace;">#${exEsc(sp.id)}</td><td style="padding:8px 12px;">${exEsc(sp.sample_name)}</td><td style="padding:8px 12px;">${paramText || '-'}</td><td style="padding:8px 12px;font-family:monospace;">${exEsc(sp.captured_at)}</td></tr>`;
      }).join('');
      return hdr + body;
    }).join('');

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
        <span style="font-size:0.8rem;color:#475569;font-weight:600;">Showing ${latest50.length} of ${filtered.length}</span>
        ${older.length > 0 ? `<button type="button" class="button button--secondary btn-xs" onclick="openDashCloudOlderModal()">Show List (${older.length} Older)</button>` : ''}
      </div>
      <div style="max-height:48vh;overflow:auto;border:1px solid #cbd5e1;border-radius:10px;background:#fff;">
        <table class="data-table" style="width:100%;font-size:0.8rem;border-collapse:collapse;">
          <thead style="position:sticky;top:0;background:#f1f5f9;">
            <tr><th style="padding:8px 12px;text-align:left;">ID</th><th style="padding:8px 12px;text-align:left;">Sample</th><th style="padding:8px 12px;text-align:left;">Parameters</th><th style="padding:8px 12px;text-align:left;">Captured</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  };

  window.openDashCloudOlderModal = function openDashCloudOlderModal() {
    const fromVal = (document.getElementById('dashCloudDateFrom')?.value || '').trim();
    const toVal = (document.getElementById('dashCloudDateTo')?.value || '').trim();
    const getDayKey = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    const filtered = dashCloudSamples.filter((sp) => {
      const dk = getDayKey(sp);
      if (fromVal && (dk === 'Undated' || dk < fromVal)) return false;
      if (toVal && (dk === 'Undated' || dk > toVal)) return false;
      return true;
    });
    const older = filtered.slice(50);
    if (older.length === 0 || typeof openModal !== 'function') return;
    const rowsHtml = older.map((sp) => {
      const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
      const paramText = Object.entries(vals)
        .filter(([k]) => !['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) && !k.endsWith('_status'))
        .map(([k, v]) => `<strong>${exEsc(k)}</strong>: ${exEsc(typeof v === 'number' ? Number(v.toFixed(2)) : v)}`)
        .join(' &bull; ');
      return `<tr><td style="padding:7px 10px;font-family:monospace;">#${exEsc(sp.id)}</td><td style="padding:7px 10px;">${exEsc(sp.sample_name)}</td><td style="padding:7px 10px;">${paramText || '-'}</td><td style="padding:7px 10px;font-family:monospace;">${exEsc(sp.captured_at)}</td></tr>`;
    }).join('');
    openModal(
      `Previous Cloud Readings (${older.length} Older)`,
      `<div style="display:flex;justify-content:flex-end;align-items:center;gap:6px;margin-bottom:8px;">
         <input type="date" id="dashCloudOlderDate" onchange="filterDashCloudOlderRows(this.value)" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;" />
         <button type="button" class="button button--secondary btn-xs" onclick="document.getElementById('dashCloudOlderDate').value='';filterDashCloudOlderRows('')">All</button>
       </div>
       <div id="dashCloudOlderBox" style="max-height:60vh;overflow:auto;border:1px solid #cbd5e1;border-radius:8px;"></div>`,
      'Close',
      () => closeModal()
    );
    window.__dashCloudOlderList = older;
    window.filterDashCloudOlderRows('');
  };

  window.filterDashCloudOlderRows = function filterDashCloudOlderRows(dayFilter) {
    const box = document.getElementById('dashCloudOlderBox');
    if (!box) return;
    const getDk = (sp) => {
      const raw = sp.captured_at || '';
      const d = raw ? new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z')) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    const list = (window.__dashCloudOlderList || []).filter((sp) => !dayFilter || getDk(sp) === dayFilter);
    const byDay = new Map();
    list.forEach((sp) => {
      const k = getDk(sp);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(sp);
    });
    const html = Array.from(byDay.entries()).map(([dk, rows]) => `
      <tr style="background:#f8fafc;"><td colspan="4" style="padding:6px 10px;font-weight:700;font-size:0.76rem;color:#334155;">📅 ${exEsc(dk)} (${rows.length})</td></tr>
      ${rows.map((sp) => {
        const vals = sp.values && typeof sp.values === 'object' ? sp.values : {};
        const paramText = Object.entries(vals)
          .filter(([k]) => !['device_id', 'stage', 'batch_id', 'sample_name'].includes(k) && !k.endsWith('_status'))
          .map(([k, v]) => `<strong>${exEsc(k)}</strong>: ${exEsc(typeof v === 'number' ? Number(v.toFixed(2)) : v)}`)
          .join(' &bull; ');
        return `<tr><td style="padding:7px 10px;font-family:monospace;">#${exEsc(sp.id)}</td><td style="padding:7px 10px;">${exEsc(sp.sample_name)}</td><td style="padding:7px 10px;">${paramText || '-'}</td><td style="padding:7px 10px;font-family:monospace;">${exEsc(sp.captured_at)}</td></tr>`;
      }).join('')}
    `).join('');
    box.innerHTML = `<table class="data-table" style="width:100%;font-size:0.8rem;border-collapse:collapse;"><thead style="position:sticky;top:0;background:#f1f5f9;"><tr><th style="padding:7px 10px;text-align:left;">ID</th><th style="padding:7px 10px;text-align:left;">Sample</th><th style="padding:7px 10px;text-align:left;">Parameters</th><th style="padding:7px 10px;text-align:left;">Captured</th></tr></thead><tbody>${html || '<tr><td colspan="4" style="text-align:center;padding:16px;color:#64748b;">No records for this date.</td></tr>'}</tbody></table>`;
  };

  window.openCriticalAlertsShowListModal = function openCriticalAlertsShowListModal() {
    if (typeof openModal !== 'function') return;
    const allPts = (window.__ovAllPtsCache || []).filter((p) => p.kind === 'crit' || p.kind === 'warn').slice().reverse();
    window.__dashCritShowList = allPts;
    openModal(
      `Critical Line Alerts (${allPts.length})`,
      `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
         <span style="font-size:0.82rem;color:#64748b;">All active Critical &amp; Warning deviations</span>
         <div style="display:flex;align-items:center;gap:6px;">
           <input type="date" id="dashCritDateFilter" onchange="renderDashCritShowList(this.value)" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;" />
           <button type="button" class="button button--secondary btn-xs" onclick="document.getElementById('dashCritDateFilter').value='';renderDashCritShowList('')">All</button>
         </div>
       </div>
       <div id="dashCritShowListBox" style="max-height:60vh;overflow:auto;border:1px solid #cbd5e1;border-radius:10px;"></div>`,
      'Close',
      () => closeModal()
    );
    window.renderDashCritShowList('');
  };

  window.renderDashCritShowList = function renderDashCritShowList(dayFilter) {
    const box = document.getElementById('dashCritShowListBox');
    if (!box) return;
    const getDk = (p) => {
      const d = p.tsMs ? new Date(p.tsMs) : null;
      return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
    };
    const list = (window.__dashCritShowList || []).filter((p) => !dayFilter || getDk(p) === dayFilter);
    const byDay = new Map();
    list.forEach((p) => {
      const k = getDk(p);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(p);
    });
    const html = Array.from(byDay.entries()).map(([dk, rows]) => `
      <tr style="background:#f8fafc;"><td colspan="4" style="padding:6px 12px;font-weight:700;font-size:0.76rem;color:#334155;">📅 ${exEsc(dk)} (${rows.length})</td></tr>
      ${rows.map((d) => {
        const isC = d.kind === 'crit';
        return `<tr>
          <td style="padding:7px 12px;"><span class="badge" style="background:${isC ? '#fee2e2' : '#fef3c7'};color:${isC ? '#dc2626' : '#d97706'};font-weight:700;">${isC ? 'CRITICAL' : 'WARNING'}</span></td>
          <td style="padding:7px 12px;"><strong>${exEsc(d.param)}</strong>: ${exEsc(d.val)}</td>
          <td style="padding:7px 12px;">${exEsc(d.inst)}</td>
          <td style="padding:7px 12px;font-family:monospace;font-size:0.78rem;">${exEsc(d.tLabel)}</td>
        </tr>`;
      }).join('')}
    `).join('');
    box.innerHTML = `<table class="data-table" style="width:100%;font-size:0.82rem;border-collapse:collapse;"><thead style="position:sticky;top:0;background:#f1f5f9;"><tr><th style="padding:8px 12px;text-align:left;">Severity</th><th style="padding:8px 12px;text-align:left;">Parameter &amp; Value</th><th style="padding:8px 12px;text-align:left;">Sensor</th><th style="padding:8px 12px;text-align:left;">Time</th></tr></thead><tbody>${html || '<tr><td colspan="4" style="text-align:center;padding:20px;color:#64748b;">No deviations for this date.</td></tr>'}</tbody></table>`;
  };

  window.selectPlantStation = function selectPlantStation(idx) {
    plantSelectedIdx = idx;
    plantCadLevel = 3;
    window.renderPlantCad(true);
  };

  function getPlantEquipmentType(stepName) {
    const s = String(stepName || '').toLowerCase();
    if (s.includes('granul')) return 'drum';
    if (s.includes('blend') || s.includes('lubric') || s.includes('homogen')) return 'blender';
    if (s.includes('dry') || s.includes('fbd') || s.includes('fluid') || s.includes('evapor')) return 'dryer';
    if (s.includes('compress') || s.includes('tablet') || s.includes('press') || s.includes('capsul')) return 'press';
    if (s.includes('dispens') || s.includes('weigh') || s.includes('scale') || s.includes('dos')) return 'scale';
    if (s.includes('sift') || s.includes('mill') || s.includes('siev') || s.includes('crush')) return 'sifter';
    if (s.includes('coat') || s.includes('spray') || s.includes('film')) return 'coat';
    if (s.includes('react') || s.includes('ferment') || s.includes('steril') || s.includes('autoclave') || s.includes('mix') || s.includes('heat') || s.includes('cool')) return 'reactor';
    if (s.includes('qc') || s.includes('visual') || s.includes('inspect') || s.includes('pack') || s.includes('blister') || s.includes('label') || s.includes('sort') || s.includes('fill')) return 'qc';
    if (s.includes('raw') || s.includes('receipt') || s.includes('intake') || s.includes('stor') || s.includes('silo') || s.includes('tank')) return 'hopper';
    return 'reactor';
  }

  function build2dEquipmentSvg(type, x, y, strokeCol, accentCol) {
    // Draws crisp 2D CAD engineering symbols centered around (x+90, y+54)
    const cx = x + 90;
    const cy = y + 52;
    if (type === 'drum') {
      return `
        <rect x="${cx - 34}" y="${cy - 18}" width="68" height="36" rx="14" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <ellipse cx="${cx - 22}" cy="${cy}" rx="8" ry="18" fill="none" stroke="${accentCol}" stroke-width="1.4"/>
        <ellipse cx="${cx + 22}" cy="${cy}" rx="8" ry="18" fill="none" stroke="${accentCol}" stroke-width="1.4"/>
        <line x1="${cx - 42}" y1="${cy}" x2="${cx + 42}" y2="${cy}" stroke="${accentCol}" stroke-width="1.2" stroke-dasharray="4 2"/>
        <path d="M ${cx - 10} ${cy - 8} L ${cx + 10} ${cy + 8} M ${cx + 10} ${cy - 8} L ${cx - 10} ${cy + 8}" stroke="#facc15" stroke-width="1.6"/>
        <rect x="${cx - 30}" y="${cy + 18}" width="8" height="7" fill="${strokeCol}"/>
        <rect x="${cx + 22}" y="${cy + 18}" width="8" height="7" fill="${strokeCol}"/>
      `;
    }
    if (type === 'blender') {
      return `
        <path d="M ${cx - 26} ${cy - 18} L ${cx - 6} ${cy - 18} L ${cx} ${cy - 2} L ${cx + 6} ${cy - 18} L ${cx + 26} ${cy - 18} L ${cx + 10} ${cy + 18} L ${cx - 10} ${cy + 18} Z" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <line x1="${cx - 34}" y1="${cy + 22}" x2="${cx - 20}" y2="${cy - 6}" stroke="${accentCol}" stroke-width="2"/>
        <line x1="${cx + 34}" y1="${cy + 22}" x2="${cx + 20}" y2="${cy - 6}" stroke="${accentCol}" stroke-width="2"/>
      `;
    }
    if (type === 'dryer') {
      return `
        <path d="M ${cx - 22} ${cy - 22} L ${cx + 22} ${cy - 22} L ${cx + 16} ${cy + 10} L ${cx - 16} ${cy + 10} Z" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <rect x="${cx - 16}" y="${cy + 10}" width="32" height="12" rx="3" fill="#1e293b" stroke="${accentCol}" stroke-width="1.5"/>
        <path d="M ${cx - 8} ${cy - 22} L ${cx - 8} ${cy - 28} L ${cx + 18} ${cy - 28}" fill="none" stroke="${accentCol}" stroke-width="1.8"/>
        <path d="M ${cx - 8} ${cy + 4} Q ${cx} ${cy - 6} ${cx + 8} ${cy + 4}" fill="none" stroke="#facc15" stroke-width="1.4"/>
      `;
    }
    if (type === 'press') {
      return `
        <rect x="${cx - 22}" y="${cy - 20}" width="44" height="42" rx="4" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <rect x="${cx - 14}" y="${cy - 12}" width="28" height="20" rx="2" fill="#1e293b" stroke="${accentCol}" stroke-width="1.4"/>
        <line x1="${cx - 6}" y1="${cy - 12}" x2="${cx - 6}" y2="${cy + 8}" stroke="#facc15" stroke-width="1.8"/>
        <line x1="${cx + 6}" y1="${cy - 12}" x2="${cx + 6}" y2="${cy + 8}" stroke="#facc15" stroke-width="1.8"/>
        <polygon points="${cx - 10},${cy - 27} ${cx + 10},${cy - 27} ${cx + 4},${cy - 20} ${cx - 4},${cy - 20}" fill="${accentCol}"/>
      `;
    }
    if (type === 'scale') {
      return `
        <rect x="${cx - 28}" y="${cy + 12}" width="56" height="9" rx="3" fill="#1e293b" stroke="${strokeCol}" stroke-width="1.8"/>
        <rect x="${cx - 16}" y="${cy - 12}" width="32" height="24" rx="4" fill="#0f172a" stroke="${accentCol}" stroke-width="1.8"/>
        <line x1="${cx + 22}" y1="${cy + 12}" x2="${cx + 22}" y2="${cy - 18}" stroke="${strokeCol}" stroke-width="2"/>
        <rect x="${cx + 14}" y="${cy - 24}" width="16" height="10" rx="2" fill="#0284c7" stroke="#f8fafc" stroke-width="1"/>
      `;
    }
    if (type === 'sifter') {
      return `
        <ellipse cx="${cx}" cy="${cy - 12}" rx="26" ry="8" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <path d="M ${cx - 26} ${cy - 12} L ${cx - 22} ${cy + 10} Q ${cx} ${cy + 18} ${cx + 22} ${cy + 10} L ${cx + 26} ${cy - 12}" fill="#1e293b" stroke="${strokeCol}" stroke-width="1.8"/>
        <line x1="${cx - 22}" y1="${cy - 2}" x2="${cx + 22}" y2="${cy - 2}" stroke="#facc15" stroke-width="1.4" stroke-dasharray="3 2"/>
        <rect x="${cx - 12}" y="${cy + 14}" width="24" height="8" rx="3" fill="${accentCol}"/>
      `;
    }
    if (type === 'coat') {
      return `
        <circle cx="${cx}" cy="${cy - 2}" r="20" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <ellipse cx="${cx}" cy="${cy - 2}" rx="12" ry="12" fill="#1e293b" stroke="${accentCol}" stroke-width="1.6"/>
        <line x1="${cx - 26}" y1="${cy - 18}" x2="${cx - 4}" y2="${cy - 4}" stroke="#facc15" stroke-width="1.8"/>
        <rect x="${cx - 18}" y="${cy + 16}" width="36" height="8" rx="3" fill="${strokeCol}"/>
      `;
    }
    if (type === 'reactor') {
      return `
        <rect x="${cx - 18}" y="${cy - 16}" width="36" height="32" rx="10" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <line x1="${cx}" y1="${cy - 26}" x2="${cx}" y2="${cy + 10}" stroke="#facc15" stroke-width="1.8"/>
        <line x1="${cx - 10}" y1="${cy + 4}" x2="${cx + 10}" y2="${cy + 4}" stroke="${accentCol}" stroke-width="2"/>
        <rect x="${cx - 8}" y="${cy - 28}" width="16" height="8" rx="2" fill="${accentCol}"/>
      `;
    }
    if (type === 'qc') {
      return `
        <rect x="${cx - 34}" y="${cy + 8}" width="68" height="10" rx="5" fill="#1e293b" stroke="${strokeCol}" stroke-width="1.8"/>
        <path d="M ${cx - 20} ${cy + 8} L ${cx - 20} ${cy - 18} L ${cx + 20} ${cy - 18} L ${cx + 20} ${cy + 8}" fill="none" stroke="${accentCol}" stroke-width="2"/>
        <rect x="${cx - 8}" y="${cy - 22}" width="16" height="10" rx="2" fill="#0284c7" stroke="#f8fafc" stroke-width="1.2"/>
        <path d="M ${cx} ${cy - 12} L ${cx - 12} ${cy + 8} M ${cx} ${cy - 12} L ${cx + 12} ${cy + 8}" stroke="#facc15" stroke-width="1.2" stroke-dasharray="3 2"/>
      `;
    }
    // hopper / conveyor
    return `
      <polygon points="${cx - 26},${cy - 20} ${cx + 26},${cy - 20} ${cx + 10},${cy} ${cx - 10},${cy}" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
      <rect x="${cx - 36}" y="${cy + 6}" width="72" height="12" rx="6" fill="#1e293b" stroke="${accentCol}" stroke-width="1.8"/>
      <circle cx="${cx - 26}" cy="${cy + 12}" r="3.5" fill="#38bdf8"/>
      <circle cx="${cx}" cy="${cy + 12}" r="3.5" fill="#38bdf8"/>
      <circle cx="${cx + 26}" cy="${cy + 12}" r="3.5" fill="#38bdf8"/>
    `;
  }

  function build3dEquipmentSvg(type, accentCol, beaconCol) {
    // 3D-shaded isometric machine illustration standing upright on the 3D plant pad
    if (type === 'drum') {
      return `
        <svg viewBox="0 0 120 84" style="width:112px;height:78px;display:block;filter:drop-shadow(0 8px 10px rgba(0,0,0,0.55));">
          <defs>
            <linearGradient id="drumCyl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#94a3b8"/>
              <stop offset="45%" stop-color="#e2e8f0"/>
              <stop offset="100%" stop-color="#334155"/>
            </linearGradient>
          </defs>
          <rect x="26" y="54" width="10" height="18" rx="2" fill="#1e293b" stroke="${accentCol}" stroke-width="1.2"/>
          <rect x="84" y="54" width="10" height="18" rx="2" fill="#1e293b" stroke="${accentCol}" stroke-width="1.2"/>
          <rect x="22" y="20" width="76" height="40" rx="16" fill="url(#drumCyl)" stroke="${accentCol}" stroke-width="2"/>
          <ellipse cx="32" cy="40" rx="10" ry="20" fill="#475569" stroke="${accentCol}" stroke-width="1.6"/>
          <ellipse cx="60" cy="40" rx="7" ry="20" fill="none" stroke="#1e293b" stroke-width="2"/>
          <ellipse cx="88" cy="40" rx="10" ry="20" fill="#cbd5e1" stroke="${accentCol}" stroke-width="1.6"/>
          <rect x="52" y="10" width="16" height="10" rx="2" fill="#0f172a" stroke="${accentCol}" stroke-width="1.2"/>
          <circle cx="96" cy="18" r="5" fill="${beaconCol}"/>
        </svg>
      `;
    }
    if (type === 'blender') {
      return `
        <svg viewBox="0 0 120 84" style="width:112px;height:78px;display:block;filter:drop-shadow(0 8px 10px rgba(0,0,0,0.55));">
          <line x1="22" y1="74" x2="36" y2="30" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
          <line x1="98" y1="74" x2="84" y2="30" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
          <path d="M 30 18 L 52 18 L 60 38 L 68 18 L 90 18 L 72 62 L 48 62 Z" fill="#cbd5e1" stroke="${accentCol}" stroke-width="2"/>
          <path d="M 60 38 L 68 18 L 90 18 L 72 62 L 60 62 Z" fill="#64748b" opacity="0.45"/>
          <circle cx="92" cy="16" r="5" fill="${beaconCol}"/>
        </svg>
      `;
    }
    if (type === 'dryer') {
      return `
        <svg viewBox="0 0 120 84" style="width:112px;height:78px;display:block;filter:drop-shadow(0 8px 10px rgba(0,0,0,0.55));">
          <path d="M 70 12 L 96 12 L 96 22" fill="none" stroke="#64748b" stroke-width="5" stroke-linecap="round"/>
          <path d="M 36 16 L 84 16 L 76 52 L 44 52 Z" fill="#e2e8f0" stroke="${accentCol}" stroke-width="2"/>
          <path d="M 60 16 L 84 16 L 76 52 L 60 52 Z" fill="#475569" opacity="0.4"/>
          <rect x="42" y="52" width="36" height="20" rx="4" fill="#334155" stroke="${accentCol}" stroke-width="1.8"/>
          <circle cx="88" cy="16" r="5" fill="${beaconCol}"/>
        </svg>
      `;
    }
    if (type === 'press') {
      return `
        <svg viewBox="0 0 120 84" style="width:112px;height:78px;display:block;filter:drop-shadow(0 8px 10px rgba(0,0,0,0.55));">
          <rect x="34" y="18" width="52" height="54" rx="6" fill="#334155" stroke="${accentCol}" stroke-width="2"/>
          <rect x="42" y="26" width="36" height="28" rx="3" fill="#0f172a" stroke="#38bdf8" stroke-width="1.4"/>
          <ellipse cx="60" cy="40" rx="12" ry="6" fill="#cbd5e1"/>
          <polygon points="48,8 72,8 65,18 55,18" fill="#94a3b8" stroke="${accentCol}" stroke-width="1.5"/>
          <circle cx="90" cy="16" r="5" fill="${beaconCol}"/>
        </svg>
      `;
    }
    if (type === 'coat') {
      return `
        <circle cx="${cx}" cy="${cy - 2}" r="20" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <ellipse cx="${cx}" cy="${cy - 2}" rx="12" ry="12" fill="#1e293b" stroke="${accentCol}" stroke-width="1.6"/>
        <line x1="${cx - 26}" y1="${cy - 18}" x2="${cx - 4}" y2="${cy - 4}" stroke="#facc15" stroke-width="1.8"/>
        <rect x="${cx - 18}" y="${cy + 16}" width="36" height="8" rx="3" fill="${strokeCol}"/>
      `;
    }
    if (type === 'reactor') {
      return `
        <rect x="${cx - 18}" y="${cy - 16}" width="36" height="32" rx="10" fill="#0f172a" stroke="${strokeCol}" stroke-width="2"/>
        <line x1="${cx}" y1="${cy - 26}" x2="${cx}" y2="${cy + 10}" stroke="#facc15" stroke-width="1.8"/>
        <line x1="${cx - 10}" y1="${cy + 4}" x2="${cx + 10}" y2="${cy + 4}" stroke="${accentCol}" stroke-width="2"/>
        <rect x="${cx - 8}" y="${cy - 28}" width="16" height="8" rx="2" fill="${accentCol}"/>
      `;
    }
    if (type === 'qc') {
      return `
        <svg viewBox="0 0 120 84" style="width:112px;height:78px;display:block;filter:drop-shadow(0 8px 10px rgba(0,0,0,0.55));">
          <rect x="14" y="56" width="92" height="14" rx="6" fill="#1e293b" stroke="${accentCol}" stroke-width="2"/>
          <path d="M 36 56 L 36 22 L 84 22 L 84 56" fill="none" stroke="#94a3b8" stroke-width="4"/>
          <rect x="48" y="14" width="24" height="14" rx="3" fill="#0284c7" stroke="#f8fafc" stroke-width="1.5"/>
          <polygon points="60,28 44,56 76,56" fill="#38bdf8" opacity="0.28"/>
          <circle cx="92" cy="16" r="5" fill="${beaconCol}"/>
        </svg>
      `;
    }
    // hopper / scale / sifter
    return `
      <svg viewBox="0 0 120 84" style="width:112px;height:78px;display:block;filter:drop-shadow(0 8px 10px rgba(0,0,0,0.55));">
        <polygon points="32,14 88,14 70,44 50,44" fill="#cbd5e1" stroke="${accentCol}" stroke-width="2"/>
        <polygon points="60,14 88,14 70,44 60,44" fill="#475569" opacity="0.45"/>
        <rect x="18" y="50" width="84" height="16" rx="7" fill="#1e293b" stroke="${accentCol}" stroke-width="2"/>
        <circle cx="32" cy="58" r="4" fill="#38bdf8"/>
        <circle cx="60" cy="58" r="4" fill="#38bdf8"/>
        <circle cx="88" cy="58" r="4" fill="#38bdf8"/>
        <circle cx="94" cy="16" r="5" fill="${beaconCol}"/>
      </svg>
    `;
  }

  function buildSensorCadModelSvg(sensor, isCam) {
    const isOn = sensor.connectionStatus === 'Connected' || sensor.connectionStatus === 'Active';
    const led = isOn ? '#10b981' : '#f59e0b';
    if (isCam) {
      return `
        <svg viewBox="0 0 120 72" style="width:110px;height:66px;display:block;">
          <rect x="28" y="12" width="52" height="32" rx="5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8"/>
          <circle cx="54" cy="28" r="10" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
          <circle cx="54" cy="28" r="5" fill="#0284c7"/>
          <polygon points="54,38 30,68 78,68" fill="#38bdf8" opacity="0.2"/>
          <line x1="80" y1="22" x2="104" y2="22" stroke="#facc15" stroke-width="1.5" stroke-dasharray="3 2"/>
          <circle cx="88" cy="14" r="4" fill="${led}"/>
        </svg>
      `;
    }
    return `
      <svg viewBox="0 0 120 72" style="width:110px;height:66px;display:block;">
        <rect x="44" y="8" width="32" height="22" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8"/>
        <rect x="55" y="30" width="10" height="28" rx="3" fill="#64748b" stroke="#38bdf8" stroke-width="1.2"/>
        <circle cx="60" cy="60" r="4" fill="#facc15"/>
        <line x1="76" y1="18" x2="104" y2="18" stroke="#facc15" stroke-width="1.5" stroke-dasharray="3 2"/>
        <circle cx="84" cy="12" r="4" fill="${led}"/>
      </svg>
    `;
  }

  window.renderPlantCad = function renderPlantCad(animateZoom = false) {
    ensureCadAnimStyles();
    const vp = document.getElementById('plantCadViewport');
    if (!vp) return;
    const { flow, stations } = getPlantStations();
    const med = exMeds.find((m) => m.id === plantMedId) || null;
    const animClass = animateZoom ? 'sip-cad-zoom-enter' : '';

    const is3d = plantCadMode === '3d';
    const is3dDark = is3d && plant3dTheme === 'dark';
    const barBg = is3d ? (is3dDark ? '#0b132b' : '#ffffff') : '#070d1f';
    const barBorder = is3d ? (is3dDark ? '#1e3a5f' : '#cbd5e1') : '#1e3a5f';
    const barText = is3d ? (is3dDark ? '#e2e8f0' : '#0f172a') : '#e2e8f0';
    const btnBg = is3d && !is3dDark ? '#f8fafc' : '#0f172a';
    const btnBorder = is3d && !is3dDark ? '#cbd5e1' : '#334155';
    const btnText = is3d && !is3dDark ? '#0f172a' : '#f8fafc';

    const breadcrumbBar = `
      <div style="padding:10px 16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;border-bottom:1px solid ${barBorder};background:${barBg};color:${barText};font-size:0.78rem;flex-shrink:0;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <button type="button" onclick="setPlantCadLevel(0)" style="padding:4px 10px;border-radius:7px;border:1px solid ${plantCadLevel === 0 ? '#0284c7' : btnBorder};background:${plantCadLevel === 0 ? '#0284c7' : btnBg};color:${plantCadLevel === 0 ? '#ffffff' : btnText};font-weight:700;font-size:0.74rem;cursor:pointer;">🏭 Plant Campus</button>
          ${plantCadLevel >= 1 && med ? `<span style="color:#64748b;">›</span><button type="button" onclick="setPlantCadLevel(1)" style="padding:4px 10px;border-radius:7px;border:1px solid ${plantCadLevel === 1 ? '#0284c7' : btnBorder};background:${plantCadLevel === 1 ? '#0284c7' : btnBg};color:${plantCadLevel === 1 ? '#ffffff' : btnText};font-weight:700;font-size:0.74rem;cursor:pointer;">💊 ${exEsc(med.medicineName)}</button>` : ''}
          ${plantCadLevel >= 2 && flow ? `<span style="color:#64748b;">›</span><button type="button" onclick="setPlantCadLevel(2)" style="padding:4px 10px;border-radius:7px;border:1px solid ${plantCadLevel === 2 ? '#0284c7' : btnBorder};background:${plantCadLevel === 2 ? '#0284c7' : btnBg};color:${plantCadLevel === 2 ? '#ffffff' : btnText};font-weight:700;font-size:0.74rem;cursor:pointer;">🔁 ${exEsc(flow.flowName)}</button>` : ''}
          ${plantCadLevel >= 3 && stations[plantSelectedIdx] ? `<span style="color:#64748b;">›</span><span style="padding:4px 10px;border-radius:7px;border:1.5px solid #0284c7;background:${is3dDark || !is3d ? '#1e293b' : '#e0f2fe'};color:${is3dDark || !is3d ? '#facc15' : '#0c4a6e'};font-weight:700;font-size:0.74rem;">⚙️ ${exEsc(stations[plantSelectedIdx].code)}: ${exEsc(stations[plantSelectedIdx].stepName)}</span>` : ''}
        </div>
        ${is3d ? `
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:0.72rem;">
            <button type="button" onclick="setPlant3dCameraPreset('iso')" style="padding:4px 10px;border-radius:7px;border:1px solid #0284c7;background:${is3dDark ? 'rgba(2,132,199,0.22)' : '#e0f2fe'};color:${is3dDark ? '#38bdf8' : '#0369a1'};font-weight:700;cursor:pointer;">Iso</button>
            <button type="button" onclick="setPlant3dCameraPreset('top')" style="padding:4px 10px;border-radius:7px;border:1px solid ${btnBorder};background:${btnBg};color:${btnText};font-weight:700;cursor:pointer;">Top View</button>
            <button type="button" onclick="setPlant3dCameraPreset('front')" style="padding:4px 10px;border-radius:7px;border:1px solid ${btnBorder};background:${btnBg};color:${btnText};font-weight:700;cursor:pointer;">Front View</button>
            <button type="button" onclick="setPlant3dCameraPreset('side')" style="padding:4px 10px;border-radius:7px;border:1px solid ${btnBorder};background:${btnBg};color:${btnText};font-weight:700;cursor:pointer;">Side View</button>
            <button type="button" onclick="setPlant3dCameraPreset('reset')" style="padding:4px 10px;border-radius:7px;border:1px solid ${btnBorder};background:${btnBg};color:${is3dDark ? '#94a3b8' : '#475569'};font-weight:700;cursor:pointer;">Reset</button>
            <span style="width:1px;height:18px;background:${barBorder};margin:0 2px;"></span>
            <button type="button" onclick="togglePlant3dTheme()" title="Toggle 3D Light/Dark Mode" style="padding:4px 9px;border-radius:7px;border:1px solid ${btnBorder};background:${btnBg};color:${btnText};font-weight:700;cursor:pointer;">${is3dDark ? '☀️ Light' : '🌙 Dark'}</button>
            <button type="button" onclick="togglePlant3dFullscreen()" title="Toggle Full Screen 3D Viewer" style="padding:4px 9px;border-radius:7px;border:1px solid #0284c7;background:${plant3dFullscreen ? '#ef4444' : '#0284c7'};color:#ffffff;font-weight:700;cursor:pointer;">${plant3dFullscreen ? '✕ Exit' : '⛶ Full Screen'}</button>
          </div>
        ` : `<span style="font-family:monospace;font-size:0.72rem;color:#38bdf8;">CAD ZOOM LEVEL ${plantCadLevel + 1}/4</span>`}
      </div>
    `;

    // LEVEL 0: Medicine & Location Plant Wings CAD (2D only here; 3D uses start3dPlantCanvas below)
    if (plantCadLevel === 0 && plantCadMode === '2d') {
      const wings = exMeds.map((m) => {
        const mFlows = exFlows.filter((f) => f.medicinePk === m.id);
        const sSet = new Set();
        const locs = new Set();
        mFlows.forEach((f) => {
          (f.steps || []).forEach((st) => {
            if (st.location) locs.add(st.location);
            getStageSensors(f, st.id).forEach((s) => sSet.add(s.id));
          });
        });
        return {
          med: m,
          flowCount: mFlows.length,
          sensorCount: sSet.size,
          locLabel: locs.size > 0 ? Array.from(locs).join(', ') : 'Production Wing',
        };
      });

      const bodyHtml = wings.length === 0
        ? `<div style="padding:50px;text-align:center;color:#94a3b8;">No medicines registered yet.</div>`
        : `<div class="${animClass}" style="padding:32px 24px;display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:28px;min-height:370px;background:#0b132b;background-image:linear-gradient(rgba(56,189,248,0.08) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,0.08) 1px,transparent 1px);background-size:24px 24px;${plantCadMode === '3d' ? `transform-style:preserve-3d;perspective:1200px;` : ''}">
            ${wings.map((w, idx) => `
              <div onclick="zoomIntoPlantMedicine('${exEsc(w.med.id)}')" style="cursor:pointer;width:270px;padding:16px 18px;border-radius:12px;background:rgba(15,23,42,0.92);border:1.5px solid #38bdf8;box-shadow:0 12px 28px rgba(0,0,0,0.45);${plantCadMode === '3d' ? `transform:perspective(900px) rotateX(18deg) rotateY(${idx % 2 === 0 ? -8 : 8}deg);` : ''}transition:transform 0.2s ease;">
                <svg viewBox="0 0 220 82" style="width:100%;height:78px;display:block;margin-bottom:8px;">
                  <polygon points="20,34 110,10 200,34 200,72 20,72" fill="#0f172a" stroke="#38bdf8" stroke-width="1.6"/>
                  <line x1="20" y1="34" x2="200" y2="34" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="4 3"/>
                  <rect x="42" y="42" width="38" height="24" fill="#1e293b" stroke="#38bdf8" stroke-width="1"/>
                  <rect x="92" y="42" width="38" height="24" fill="#1e293b" stroke="#38bdf8" stroke-width="1"/>
                  <rect x="142" y="42" width="38" height="24" fill="#1e293b" stroke="#facc15" stroke-width="1"/>
                  <text x="110" y="27" text-anchor="middle" font-family="monospace" font-size="9" font-weight="800" fill="#38bdf8">WING-0${idx + 1}</text>
                </svg>
                <div style="font-weight:800;color:#f8fafc;font-size:1rem;">${exEsc(w.med.medicineName)}</div>
                <div style="font-size:0.74rem;color:#94a3b8;margin-top:2px;">📍 ${exEsc(w.locLabel)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:1px dashed #334155;font-size:0.72rem;font-weight:700;color:#38bdf8;">
                  <span>${w.flowCount} Workflows • ${w.sensorCount} Sensors</span>
                  <span>Zoom In →</span>
                </div>
              </div>
            `).join('')}
          </div>`;
      vp.innerHTML = `${breadcrumbBar}${bodyHtml}`;
      return;
    }

    // LEVEL 1: Multiple Process Flows of selected Medicine (2D CAD)
    if (plantCadLevel === 1 && plantCadMode === '2d') {
      const medFlows = plantMedId ? exFlows.filter((f) => f.medicinePk === plantMedId) : exFlows;
      const flowsHtml = medFlows.length === 0
        ? `<div style="padding:50px;text-align:center;color:#94a3b8;">No process flows configured for this medicine yet.</div>`
        : `<div class="${animClass}" style="padding:32px 24px;display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:24px;min-height:370px;background:#0b132b;background-image:linear-gradient(rgba(56,189,248,0.08) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,0.08) 1px,transparent 1px);background-size:24px 24px;">
            ${medFlows.map((f, idx) => {
              const stCount = (f.steps || []).length;
              const sensCount = getFlowSensorsWithSteps(f).length;
              return `
                <div onclick="zoomIntoPlantFlow('${exEsc(f.id)}')" style="cursor:pointer;width:280px;padding:16px 18px;border-radius:12px;background:rgba(15,23,42,0.92);border:1.5px solid #38bdf8;box-shadow:0 12px 28px rgba(0,0,0,0.45);transition:transform 0.2s ease;">
                  <svg viewBox="0 0 220 68" style="width:100%;height:64px;display:block;margin-bottom:8px;">
                    <rect x="14" y="16" width="44" height="34" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
                    <line x1="58" y1="33" x2="88" y2="33" stroke="#38bdf8" stroke-width="2" stroke-dasharray="4 2"/>
                    <rect x="88" y="16" width="44" height="34" rx="6" fill="#0f172a" stroke="#facc15" stroke-width="1.5"/>
                    <line x1="132" y1="33" x2="162" y2="33" stroke="#38bdf8" stroke-width="2" stroke-dasharray="4 2"/>
                    <rect x="162" y="16" width="44" height="34" rx="6" fill="#0f172a" stroke="#10b981" stroke-width="1.5"/>
                    <text x="110" y="10" text-anchor="middle" font-family="monospace" font-size="8.5" font-weight="800" fill="#38bdf8">LINE-0${idx + 1}</text>
                  </svg>
                  <div style="font-weight:800;color:#f8fafc;font-size:0.96rem;">${exEsc(f.flowName)}</div>
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:1px dashed #334155;font-size:0.72rem;font-weight:700;color:#38bdf8;">
                    <span>${stCount} Stages • ${sensCount} Sensors</span>
                    <span>Open Line →</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`;
      vp.innerHTML = `${breadcrumbBar}${flowsHtml}`;
      return;
    }

    // LEVEL 3: Zoomed-in Stage Machine + Mounted Sensor CAD Models (2D CAD)
    if (plantCadLevel === 3 && plantCadMode === '2d' && stations[plantSelectedIdx]) {
      const st = stations[plantSelectedIdx];
      const eqType = getPlantEquipmentType(st.stepName);
      const sensorsHtml = st.sensors.length === 0
        ? `<div style="padding:18px;border:1.5px dashed #38bdf8;border-radius:10px;color:#cbd5e1;font-size:0.84rem;text-align:center;">No sensors integrated into <strong>${exEsc(st.stepName)}</strong> yet.</div>`
        : st.sensors.map((s) => {
            const isCam = String(s.sensorName || '').toLowerCase().includes('cam') || String(s.sensorName || '').toLowerCase().includes('esp') || String(s.measurementParameter || '').toLowerCase() === 'image';
            const isOn = s.connectionStatus === 'Connected' || s.connectionStatus === 'Active';
            return `
              <div onclick="openPlantSensorLiveMonitoring('${exEsc(flow ? flow.id : '')}', '${exEsc(st.stepId)}', '${exEsc(s.id)}')" style="cursor:pointer;width:230px;padding:12px 14px;border-radius:12px;background:#0f172a;border:1.5px solid #38bdf8;box-shadow:0 8px 20px rgba(0,0,0,0.45);display:flex;flex-direction:column;align-items:center;gap:6px;transition:transform 0.18s ease;">
                ${buildSensorCadModelSvg(s, isCam)}
                <div style="font-weight:800;color:#f8fafc;font-size:0.86rem;text-align:center;">${exEsc(s.sensorName)}</div>
                <div style="font-size:0.72rem;color:#94a3b8;font-family:monospace;">${exEsc(s.sensorCode || '')} • ${isOn ? '🟢 Active' : '⚪ Inactive'}</div>
                <div style="margin-top:4px;padding:4px 10px;border-radius:999px;background:#0284c7;color:#ffffff;font-size:0.72rem;font-weight:800;">View Analytical Data →</div>
              </div>
            `;
          }).join('');

      vp.innerHTML = `
        ${breadcrumbBar}
        <div class="${animClass}" style="padding:28px 24px;min-height:370px;background:#0b132b;background-image:linear-gradient(rgba(56,189,248,0.08) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,0.08) 1px,transparent 1px);background-size:24px 24px;display:flex;flex-direction:column;align-items:center;gap:22px;">
          <div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap;justify-content:center;padding:16px 24px;border-radius:14px;background:rgba(15,23,42,0.9);border:1.5px solid #facc15;">
            ${build3dEquipmentSvg(eqType, '#facc15', '#38bdf8')}
            <div>
              <div style="font-family:monospace;font-size:0.76rem;color:#facc15;font-weight:800;">${exEsc(st.code)} • CAD DETAIL</div>
              <div style="font-size:1.15rem;font-weight:800;color:#f8fafc;margin-top:2px;">Stage ${st.stepOrder}: ${exEsc(st.stepName)}</div>
              <div style="font-size:0.78rem;color:#94a3b8;margin-top:2px;">📍 ${exEsc(st.location)} • Click any mounted sensor model below for Live Monitoring</div>
            </div>
          </div>
          <div style="display:flex;justify-content:center;align-items:stretch;flex-wrap:wrap;gap:18px;">
            ${sensorsHtml}
          </div>
        </div>
      `;
      return;
    }

    // LEVEL 1: Process Stages CAD (2D Blueprint or 3D Isometric)
    const total = stations.length;
    if (plantCadMode === '2d') {
      const cols = total <= 4 ? total : 4;
      const rows = Math.ceil(total / cols);
      const cellW = 240;
      const cellH = 155;
      const padX = 75;
      const padY = 65;
      const svgW = Math.max(960, cols * cellW + padX * 2);
      const svgH = Math.max(360, rows * cellH + padY * 2);

      const pos = stations.map((st, i) => {
        const r = Math.floor(i / cols);
        const cRaw = i % cols;
        const c = (r % 2 === 1) ? (cols - 1 - cRaw) : cRaw;
        const x = padX + c * cellW + (cellW - 180) / 2;
        const y = padY + r * cellH + (cellH - 105) / 2;
        return { ...st, x, y, cx: x + 90, cy: y + 52 };
      });

      const pipesSvg = pos.map((p, i) => {
        if (i === pos.length - 1) return '';
        const n = pos[i + 1];
        const mx = (p.cx + n.cx) / 2;
        const my = (p.cy + n.cy) / 2;
        return `
          <line x1="${p.cx}" y1="${p.cy}" x2="${n.cx}" y2="${n.cy}" stroke="#38bdf8" stroke-width="4" stroke-dasharray="10 6" opacity="0.75"/>
          <circle cx="${mx}" cy="${my}" r="5" fill="#38bdf8"/>
        `;
      }).join('');

      const stationsSvg = pos.map((p) => {
        const isSel = p.idx === plantSelectedIdx;
        const hasSensors = p.sensors.length > 0;
        const ledCol = p.activeCnt > 0 ? '#10b981' : (hasSensors ? '#f59e0b' : '#64748b');
        const strokeCol = isSel ? '#facc15' : (hasSensors ? '#38bdf8' : '#64748b');
        const accentCol = isSel ? '#facc15' : '#38bdf8';
        const eqType = getPlantEquipmentType(p.stepName);
        const shortName = p.stepName.length > 22 ? `${p.stepName.slice(0, 20)}..` : p.stepName;
        return `
          <g onclick="selectPlantStation(${p.idx})" style="cursor:pointer;">
            <rect x="${p.x - 6}" y="${p.y - 12}" width="192" height="130" rx="14" fill="${isSel ? 'rgba(250,204,21,0.08)' : 'rgba(15,23,42,0.55)'}" stroke="${isSel ? '#facc15' : 'rgba(56,189,248,0.28)'}" stroke-width="${isSel ? 2 : 1}" stroke-dasharray="${isSel ? '5 3' : '3 3'}"/>
            <text x="${p.x + 6}" y="${p.y + 4}" font-family="monospace" font-size="10.5" font-weight="800" fill="${accentCol}">${exEsc(p.code)}</text>
            <circle cx="${p.x + 172}" cy="${p.y}" r="4.5" fill="${ledCol}"/>
            ${build2dEquipmentSvg(eqType, p.x, p.y - 4, strokeCol, accentCol)}
            <text x="${p.x + 90}" y="${p.y + 94}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#f8fafc">${exEsc(shortName)}</text>
            <text x="${p.x + 90}" y="${p.y + 110}" text-anchor="middle" font-size="10" font-weight="700" fill="${hasSensors ? '#38bdf8' : '#94a3b8'}">📡 ${p.sensors.length} Sensor${p.sensors.length !== 1 ? 's' : ''}</text>
          </g>
        `;
      }).join('');

      vp.innerHTML = `
        ${breadcrumbBar}
        <svg class="${animClass}" viewBox="0 0 ${svgW} ${svgH}" style="width:100%;height:auto;min-height:370px;display:block;background:#0b132b;">
          <defs>
            <pattern id="cadMinorGrid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#162447" stroke-width="0.7"/>
            </pattern>
            <pattern id="cadMajorGrid" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" fill="url(#cadMinorGrid)"/>
              <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#1f3a60" stroke-width="1.2"/>
            </pattern>
          </defs>
          <rect width="${svgW}" height="${svgH}" fill="url(#cadMajorGrid)"/>
          <rect x="18" y="18" width="${svgW - 36}" height="${svgH - 36}" fill="none" stroke="#38bdf8" stroke-width="1.5" opacity="0.55"/>
          <text x="32" y="38" font-family="monospace" font-size="11" font-weight="700" fill="#38bdf8">2D CAD FLOOR PLAN • ${exEsc(flow ? flow.flowName : 'PLANT LINE')} • ${total} STATION${total !== 1 ? 'S' : ''}</text>
          <text x="${svgW - 32}" y="38" text-anchor="end" font-family="monospace" font-size="10.5" fill="#94a3b8">SCALE 1:100 • ${cols * 6}m × ${rows * 5}m</text>
          ${pipesSvg}
          ${stationsSvg}
        </svg>
      `;
      return;
    }

    // 3D Interactive Architectural Industrial Plant Diorama (Light/Dark + Body-Portal Fullscreen + Concrete Slab)
    const hintBg = is3dDark ? 'rgba(15,23,42,0.9)' : 'rgba(255,255,255,0.94)';
    const hintBorder = is3dDark ? '#334155' : '#cbd5e1';
    const hintColor = is3dDark ? '#cbd5e1' : '#334155';

    const existingPortal = document.getElementById('plant3dFsPortal');
    if (plant3dFullscreen) {
      vp.innerHTML = `
        <div style="padding:32px;text-align:center;color:#64748b;font-size:0.85rem;">
          3D Plant Viewer is open in Full Screen. <button type="button" onclick="togglePlant3dFullscreen()" style="margin-left:8px;padding:4px 10px;border-radius:6px;border:1px solid #0284c7;background:#0284c7;color:#fff;font-weight:700;cursor:pointer;">Restore Inline</button>
        </div>
      `;
      const portal = existingPortal || document.createElement('div');
      portal.id = 'plant3dFsPortal';
      portal.style.cssText = `position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;width:100vw;height:100vh;background:${is3dDark ? '#070d1f' : '#ffffff'};`;
      portal.innerHTML = `
        ${breadcrumbBar}
        <div style="position:relative;flex:1;width:100%;height:calc(100vh - 50px);background:${is3dDark ? '#070d1f' : '#ffffff'};overflow:hidden;">
          <canvas id="plant3dCanvas" style="width:100%;height:100%;display:block;cursor:grab;touch-action:none;"></canvas>
          <div style="position:absolute;bottom:14px;left:18px;padding:6px 14px;border-radius:8px;background:${hintBg};border:1px solid ${hintBorder};color:${hintColor};font-size:0.75rem;font-weight:600;box-shadow:0 2px 10px rgba(15,23,42,0.14);pointer-events:none;">
            🖱️ Drag to rotate 360° • Scroll to zoom • Click any 3D plant model to drill down • Press Esc to exit
          </div>
        </div>
      `;
      if (!existingPortal) document.body.appendChild(portal);
    } else {
      if (existingPortal) existingPortal.remove();
      vp.innerHTML = `
        <div id="plant3dFsRoot" style="display:flex;flex-direction:column;width:100%;background:${is3dDark ? '#070d1f' : '#ffffff'};">
          ${breadcrumbBar}
          <div class="${animClass}" style="position:relative;width:100%;height:450px;background:${is3dDark ? '#070d1f' : '#ffffff'};overflow:hidden;">
            <canvas id="plant3dCanvas" style="width:100%;height:100%;display:block;cursor:grab;touch-action:none;"></canvas>
            <div style="position:absolute;bottom:12px;left:16px;padding:5px 12px;border-radius:8px;background:${hintBg};border:1px solid ${hintBorder};color:${hintColor};font-size:0.72rem;font-weight:600;box-shadow:0 2px 8px rgba(15,23,42,0.12);pointer-events:none;">
              🖱️ Drag to rotate 360° • Scroll to zoom • Click any 3D plant model to drill down
            </div>
          </div>
        </div>
      `;
    }
    start3dPlantCanvas(flow, stations);
  };

  let p3dYaw = -0.58;
  let p3dPitch = 0.48;
  let p3dZoom = 1.0;
  let plant3dTheme = 'light';
  let plant3dFullscreen = false;

  window.togglePlant3dTheme = function togglePlant3dTheme() {
    plant3dTheme = plant3dTheme === 'light' ? 'dark' : 'light';
    renderPlantCad(false);
  };

  window.togglePlant3dFullscreen = function togglePlant3dFullscreen() {
    plant3dFullscreen = !plant3dFullscreen;
    renderPlantCad(false);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && plant3dFullscreen) {
      plant3dFullscreen = false;
      renderPlantCad(false);
    }
  });

  window.setPlant3dCameraPreset = function setPlant3dCameraPreset(preset) {
    if (preset === 'top') {
      p3dYaw = 0;
      p3dPitch = Math.PI / 2 - 0.01;
    } else if (preset === 'front') {
      p3dYaw = 0;
      p3dPitch = 0.04;
    } else if (preset === 'side') {
      p3dYaw = Math.PI / 2;
      p3dPitch = 0.08;
    } else if (preset === 'reset') {
      p3dYaw = -0.58;
      p3dPitch = 0.48;
      p3dZoom = 1.0;
    } else {
      p3dYaw = -0.58;
      p3dPitch = 0.48;
    }
    if (typeof window.__plant3dRedraw === 'function') window.__plant3dRedraw();
  };

  function start3dPlantCanvas(flow, stations) {
    const canvas = document.getElementById('plant3dCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let hitBoxes = [];
    let hoverKey = '';

    function resize() {
      const r = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(300, Math.floor(r.width * dpr));
      canvas.height = Math.max(300, Math.floor(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    function project(x, y, z, w, h) {
      const cy = Math.cos(p3dYaw), sy = Math.sin(p3dYaw);
      const cp = Math.cos(p3dPitch), sp = Math.sin(p3dPitch);
      const rx = x * cy - z * sy;
      const rz = x * sy + z * cy;
      const ry = y * cp + rz * sp;
      const fz = -y * sp + rz * cp;
      const dist = 760 / p3dZoom;
      const scale = dist / Math.max(120, dist + fz);
      return { sx: w / 2 + rx * scale, sy: h / 2 - ry * scale + 18, depth: fz, scale };
    }

    function shadeHex(hex, factor) {
      const h = hex.replace('#', '');
      const r = Math.min(255, Math.max(0, Math.round(parseInt(h.slice(0, 2), 16) * factor)));
      const g = Math.min(255, Math.max(0, Math.round(parseInt(h.slice(2, 4), 16) * factor)));
      const b = Math.min(255, Math.max(0, Math.round(parseInt(h.slice(4, 6), 16) * factor)));
      return `rgb(${r},${g},${b})`;
    }

    function pushBox(faces, cx, cy, cz, sx, sy, sz, color, stroke = '#0f172a', meta = null) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const pts = [
        [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
        [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
      ];
      const quads = [
        { idx: [4, 5, 6, 7], light: 0.92 }, // front
        { idx: [1, 0, 3, 2], light: 0.62 }, // back
        { idx: [3, 2, 6, 7], light: 1.12 }, // top
        { idx: [0, 1, 5, 4], light: 0.50 }, // bottom
        { idx: [1, 5, 6, 2], light: 0.80 }, // right
        { idx: [4, 0, 3, 7], light: 0.72 }, // left
      ];
      quads.forEach((q) => {
        faces.push({ pts: q.idx.map((i) => pts[i]), fill: shadeHex(color, q.light), stroke, meta });
      });
    }

    function pushCylinder(faces, cx, cy, cz, r, len, axis, color, segs = 12, stroke = '#1e293b', meta = null) {
      const ringA = [], ringB = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const u = Math.cos(a) * r, v = Math.sin(a) * r;
        if (axis === 'x') {
          ringA.push([cx - len / 2, cy + u, cz + v]);
          ringB.push([cx + len / 2, cy + u, cz + v]);
        } else {
          ringA.push([cx + u, cy - len / 2, cz + v]);
          ringB.push([cx + u, cy + len / 2, cz + v]);
        }
      }
      for (let i = 0; i < segs; i++) {
        const n = (i + 1) % segs;
        const light = 0.65 + 0.45 * (0.5 + 0.5 * Math.sin((i / segs) * Math.PI * 2 + 0.8));
        faces.push({ pts: [ringA[i], ringA[n], ringB[n], ringB[i]], fill: shadeHex(color, light), stroke, meta });
      }
      faces.push({ pts: ringA.slice().reverse(), fill: shadeHex(color, 0.75), stroke, meta });
      faces.push({ pts: ringB, fill: shadeHex(color, 1.05), stroke, meta });
    }

    function pushCone(faces, cx, cy, cz, rBottom, rTop, height, color, segs = 12, stroke = 'rgba(30,41,59,0.22)', meta = null) {
      const ringA = [], ringB = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ringA.push([cx + Math.cos(a) * rBottom, cy, cz + Math.sin(a) * rBottom]);
        ringB.push([cx + Math.cos(a) * rTop, cy + height, cz + Math.sin(a) * rTop]);
      }
      for (let i = 0; i < segs; i++) {
        const n = (i + 1) % segs;
        const light = 0.72 + 0.36 * (0.5 + 0.5 * Math.sin((i / segs) * Math.PI * 2 + 0.7));
        faces.push({ pts: [ringA[i], ringA[n], ringB[n], ringB[i]], fill: shadeHex(color, light), stroke, meta });
      }
      if (rTop > 0.5) faces.push({ pts: ringB, fill: shadeHex(color, 1.08), stroke, meta });
    }

    function pushBeam3D(faces, x1, y1, z1, x2, y2, z2, halfW, halfH, color, stroke = 'rgba(30,41,59,0.25)', meta = null) {
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * halfW, nz = (dx / len) * halfW;
      const p = [
        [x1 - nx, y1 - halfH, z1 - nz], [x1 + nx, y1 - halfH, z1 + nz],
        [x1 + nx, y1 + halfH, z1 + nz], [x1 - nx, y1 + halfH, z1 - nz],
        [x2 - nx, y2 - halfH, z2 - nz], [x2 + nx, y2 - halfH, z2 + nz],
        [x2 + nx, y2 + halfH, z2 + nz], [x2 - nx, y2 + halfH, z2 - nz],
      ];
      faces.push({ pts: [p[3], p[2], p[6], p[7]], fill: shadeHex(color, 1.10), stroke, meta }); // top
      faces.push({ pts: [p[0], p[1], p[5], p[4]], fill: shadeHex(color, 0.58), stroke, meta }); // bottom
      faces.push({ pts: [p[1], p[5], p[6], p[2]], fill: shadeHex(color, 0.85), stroke, meta }); // side 1
      faces.push({ pts: [p[4], p[0], p[3], p[7]], fill: shadeHex(color, 0.72), stroke, meta }); // side 2
      faces.push({ pts: [p[0], p[1], p[2], p[3]], fill: shadeHex(color, 0.80), stroke, meta });
      faces.push({ pts: [p[4], p[5], p[6], p[7]], fill: shadeHex(color, 0.92), stroke, meta });
    }

    function pushPlantSlabAndFence(groundFaces, fenceFaces, halfX, halfZ, isDark) {
      // Concrete industrial baseplate goes into groundFaces (drawn BEFORE all buildings so nothing is buried!)
      const slabFill = isDark ? '#111827' : '#cbd5e1';
      const slabStroke = isDark ? 'rgba(56,189,248,0.55)' : 'rgba(51,65,85,0.55)';
      pushBox(groundFaces, 0, -4, 0, halfX * 2, 8, halfZ * 2, slabFill, slabStroke, null);
      // Perimeter safety fence posts & rails go into fenceFaces (drawn with buildings on top of slab)
      const px = halfX - 10, pz = halfZ - 10;
      const corners = [[-px, -pz], [px, -pz], [px, pz], [-px, pz]];
      const postCol = isDark ? '#38bdf8' : '#475569';
      const railCol = isDark ? '#1e3a5f' : '#64748b';
      const fStroke = isDark ? 'rgba(56,189,248,0.4)' : 'rgba(15,23,42,0.35)';
      for (let e = 0; e < 4; e++) {
        const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4];
        const segs = 7;
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const fx = ax + (bx - ax) * t, fz = az + (bz - az) * t;
          pushBox(fenceFaces, fx, 7, fz, 2.2, 14, 2.2, postCol, fStroke, null);
        }
        pushBeam3D(fenceFaces, ax, 12, az, bx, 12, bz, 0.7, 0.7, railCol, fStroke, null);
        pushBeam3D(fenceFaces, ax, 6, az, bx, 6, bz, 0.6, 0.6, railCol, fStroke, null);
      }
    }

    function getStation3dPalette(type, idx) {
      const byType = {
        hopper:  { wall: '#38bdf8', trim: '#0284c7', roof: '#f8fafc', bridge: '#ef4444', dark: '#1e3a8a' },
        scale:   { wall: '#14b8a6', trim: '#0f766e', roof: '#f8fafc', bridge: '#ef4444', dark: '#134e4a' },
        sifter:  { wall: '#f97316', trim: '#c2410c', roof: '#f8fafc', bridge: '#ef4444', dark: '#7c2d12' },
        blender: { wall: '#818cf8', trim: '#4f46e5', roof: '#f8fafc', bridge: '#ef4444', dark: '#312e81' },
        drum:    { wall: '#fbbf24', trim: '#d97706', roof: '#f8fafc', bridge: '#ef4444', dark: '#78350f' },
        dryer:   { wall: '#34d399', trim: '#059669', roof: '#f8fafc', bridge: '#ef4444', dark: '#064e3b' },
        press:   { wall: '#60a5fa', trim: '#2563eb', roof: '#f8fafc', bridge: '#ef4444', dark: '#1e3a8a' },
        coat:    { wall: '#ec4899', trim: '#be185d', roof: '#f8fafc', bridge: '#f59e0b', dark: '#831843' },
        reactor: { wall: '#06b6d4', trim: '#0e7490', roof: '#f8fafc', bridge: '#ef4444', dark: '#164e63' },
        qc:      { wall: '#a78bfa', trim: '#7c3aed', roof: '#f8fafc', bridge: '#ec4899', dark: '#4c1d95' },
      };
      if (byType[type]) return byType[type];
      const cycle = [byType.hopper, byType.scale, byType.blender, byType.drum, byType.dryer, byType.press, byType.coat, byType.qc];
      return cycle[(idx || 0) % cycle.length];
    }

    function pushMachine3D(faces, type, cx, cz, palette, isHov, meta) {
      const pal = palette || getStation3dPalette(type, 0);
      const wall = isHov ? '#0ea5e9' : pal.wall;
      const trim = isHov ? '#0369a1' : pal.trim;
      const roof = pal.roof;
      const bridge = pal.bridge;
      const dark = pal.dark;
      const st = 'rgba(30,41,59,0.22)';

      // Concrete equipment plinth
      pushBox(faces, cx, 1.5, cz, 94, 3, 72, '#cbd5e1', 'rgba(71,85,105,0.3)', meta);

      if (type === 'hopper') {
        // Twin Conical-Roof Silos + Overhead Transfer Pipes
        [-20, 18].forEach((ox) => {
          pushBox(faces, cx + ox - 8, 8, cz - 8, 3, 14, 3, '#475569', st, meta);
          pushBox(faces, cx + ox + 8, 8, cz - 8, 3, 14, 3, '#475569', st, meta);
          pushBox(faces, cx + ox - 8, 8, cz + 8, 3, 14, 3, '#475569', st, meta);
          pushBox(faces, cx + ox + 8, 8, cz + 8, 3, 14, 3, '#475569', st, meta);
          pushCone(faces, cx + ox, 12, cz, 4, 15, 10, trim, 10, st, meta);
          pushCylinder(faces, cx + ox, 37, cz, 15, 30, 'y', wall, 12, st, meta);
          pushCone(faces, cx + ox, 52, cz, 16, 1.5, 10, roof, 12, st, meta);
        });
        pushBeam3D(faces, cx - 20, 56, cz, cx + 18, 56, cz, 2, 2, '#e2e8f0', st, meta);
      } else if (type === 'blender') {
        // Tall Elevator Tower + Twin Mixing Silos + Red Catwalk Bridge
        pushBox(faces, cx - 22, 36, cz - 8, 20, 68, 20, wall, st, meta);
        pushBox(faces, cx - 22, 71, cz - 8, 22, 3, 22, roof, st, meta);
        pushBox(faces, cx - 22, 75, cz - 8, 6, 6, 6, bridge, st, meta);
        [8, 28].forEach((ox) => {
          pushCone(faces, cx + ox, 10, cz + 6, 3, 11, 8, trim, 10, st, meta);
          pushCylinder(faces, cx + ox, 30, cz + 6, 11, 24, 'y', wall, 10, st, meta);
          pushCone(faces, cx + ox, 42, cz + 6, 12, 1.5, 7, roof, 10, st, meta);
        });
        pushBeam3D(faces, cx - 14, 54, cz - 4, cx + 28, 43, cz + 6, 3.2, 2.5, bridge, st, meta);
      } else if (type === 'drum') {
        // Granulation Tower + Rotary Drum + Red Inclined Conveyor + Bullet Tanks
        pushBox(faces, cx - 24, 29, cz - 10, 22, 54, 22, trim, st, meta);
        pushBox(faces, cx - 24, 57, cz - 10, 24, 3, 24, roof, st, meta);
        pushCylinder(faces, cx + 14, 22, cz + 8, 14, 40, 'x', wall, 12, st, meta);
        pushBox(faces, cx + 14, 7, cz + 8, 36, 10, 22, '#475569', st, meta);
        pushBeam3D(faces, cx - 20, 50, cz - 8, cx + 24, 30, cz + 8, 3.5, 3, bridge, st, meta);
        // Horizontal white/silver bullet tanks
        [-14, 4].forEach((oz) => {
          pushCylinder(faces, cx - 20, 8, cz + 18 + oz * 0.4, 5, 16, 'x', '#f1f5f9', 8, st, meta);
        });
      } else if (type === 'dryer') {
        // Fluid Bed Dryer Tower + Cyclone Separator + Exhaust Stack
        pushBox(faces, cx - 14, 26, cz, 32, 48, 30, wall, st, meta);
        pushBox(faces, cx - 14, 51, cz, 34, 3, 32, roof, st, meta);
        pushCylinder(faces, cx + 18, 32, cz, 14, 34, 'y', trim, 12, st, meta);
        pushCone(faces, cx + 18, 49, cz, 15, 2, 9, roof, 12, st, meta);
        pushCylinder(faces, cx - 14, 64, cz - 6, 4, 24, 'y', '#cbd5e1', 8, st, meta);
        pushBeam3D(faces, cx - 14, 44, cz, cx + 18, 46, cz, 2.5, 2.5, bridge, st, meta);
      } else if (type === 'press') {
        // Main Cleanroom Production Hall (Colored Walls, Dark Window Strips, White Roof + HVAC)
        pushBox(faces, cx, 19, cz, 72, 34, 52, wall, st, meta);
        pushBox(faces, cx, 37, cz, 75, 3, 55, roof, st, meta);
        // Dark window bands
        pushBox(faces, cx, 23, cz + 26.4, 58, 6, 0.8, dark, st, meta);
        pushBox(faces, cx, 13, cz + 26.4, 58, 6, 0.8, dark, st, meta);
        pushBox(faces, cx + 36.4, 23, cz, 0.8, 6, 38, dark, st, meta);
        // Rooftop HVAC & red vent units
        pushBox(faces, cx - 14, 41, cz - 8, 18, 6, 14, '#cbd5e1', st, meta);
        pushBox(faces, cx + 16, 41, cz + 8, 14, 6, 12, bridge, st, meta);
      } else if (type === 'scale') {
        // Dispensing & Weighing Cleanroom Booth + Precision Scale Platform + Display Column
        pushBox(faces, cx - 10, 18, cz - 8, 52, 32, 38, wall, st, meta);
        pushBox(faces, cx - 10, 35, cz - 8, 55, 3, 41, roof, st, meta);
        pushBox(faces, cx - 10, 18, cz + 11.4, 38, 18, 0.8, dark, st, meta);
        pushBox(faces, cx + 22, 6, cz + 10, 26, 6, 22, trim, st, meta);
        pushBox(faces, cx + 32, 22, cz + 10, 4, 34, 4, '#475569', st, meta);
        pushBox(faces, cx + 32, 41, cz + 10, 14, 10, 6, bridge, st, meta);
      } else if (type === 'sifter') {
        // Vibrating Rotary Sifter + Feed Hopper + Discharge Chute
        pushBox(faces, cx, 10, cz, 44, 14, 44, '#475569', st, meta);
        pushCylinder(faces, cx, 29, cz, 20, 22, 'y', wall, 12, st, meta);
        pushCone(faces, cx, 40, cz, 21, 6, 12, trim, 12, st, meta);
        pushBox(faces, cx + 24, 24, cz, 16, 8, 12, bridge, st, meta);
      } else if (type === 'coat') {
        // Tablet Coating Pan / Spray Drum + Exhaust Hood
        pushBox(faces, cx, 12, cz, 46, 18, 42, '#475569', st, meta);
        pushCylinder(faces, cx, 33, cz, 18, 34, 'x', wall, 12, st, meta);
        pushBox(faces, cx - 22, 38, cz, 14, 26, 24, trim, st, meta);
        pushBox(faces, cx - 22, 53, cz, 16, 3, 26, roof, st, meta);
      } else if (type === 'reactor') {
        // Jacketed Stainless Process Reactor + Top Agitator Motor + Pipe Bridge
        pushBox(faces, cx - 16, 8, cz - 16, 4, 14, 4, '#475569', st, meta);
        pushBox(faces, cx + 16, 8, cz - 16, 4, 14, 4, '#475569', st, meta);
        pushBox(faces, cx - 16, 8, cz + 16, 4, 14, 4, '#475569', st, meta);
        pushBox(faces, cx + 16, 8, cz + 16, 4, 14, 4, '#475569', st, meta);
        pushCylinder(faces, cx, 34, cz, 20, 38, 'y', wall, 12, st, meta);
        pushCone(faces, cx, 53, cz, 21, 4, 10, roof, 12, st, meta);
        pushCylinder(faces, cx, 67, cz, 6, 12, 'y', trim, 8, st, meta);
      } else {
        // QC Lab & Dispatch Building + Red Pallet/IBC Racks
        pushBox(faces, cx - 10, 17, cz, 52, 30, 44, wall, st, meta);
        pushBox(faces, cx - 10, 33, cz, 55, 3, 47, roof, st, meta);
        pushBox(faces, cx - 10, 20, cz + 22.4, 40, 7, 0.8, dark, st, meta);
        pushBox(faces, cx - 10, 4, cz + 25, 14, 6, 6, trim, st, meta); // entrance canopy
        // Red-framed IBC/storage racks beside QC building
        [-10, 8].forEach((oz) => {
          pushBox(faces, cx + 28, 12, cz + oz, 14, 20, 12, bridge, st, meta);
        });
      }
    }

    function draw() {
      const r = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(300, Math.floor(r.width * dpr));
      const targetH = Math.max(300, Math.floor(r.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const w = r.width, h = r.height;
      ctx.clearRect(0, 0, w, h);

      const isDark = plant3dTheme === 'dark';
      const groundFaces = [];
      const faces = [];
      const labels = [];
      hitBoxes = [];

      // Concrete industrial baseplate (groundFaces) & perimeter fence (faces)
      const slabHalfX = plantCadLevel === 2 ? Math.max(260, (Math.min(4, Math.max(1, stations.length)) * 145) / 2 + 75) : 290;
      const slabHalfZ = plantCadLevel === 2 ? Math.max(180, (Math.ceil(Math.max(1, stations.length) / 4) * 145) / 2 + 75) : 175;
      pushPlantSlabAndFence(groundFaces, faces, slabHalfX, slabHalfZ, isDark);

      if (plantCadLevel === 0) {
        const count = Math.max(1, exMeds.length);
        const spacing = 185;
        const wingColors = ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#f472b6'];
        exMeds.forEach((m, idx) => {
          const cx = (idx - (count - 1) / 2) * spacing;
          const key = `med:${m.id}`;
          const isHov = hoverKey === key;
          const wCol = wingColors[idx % wingColors.length];
          const meta = { key, onClick: () => zoomIntoPlantMedicine(m.id) };
          const st = 'rgba(30,41,59,0.22)';
          // Main factory building with white roof + window strip
          pushBox(faces, cx + 10, 20, 10, 82, 36, 56, isHov ? '#0ea5e9' : wCol, st, meta);
          pushBox(faces, cx + 10, 39, 10, 85, 3, 59, '#f8fafc', st, meta);
          pushBox(faces, cx + 10, 22, 38.4, 66, 7, 0.8, '#1e293b', st, meta);
          // Twin conical-roof storage silos + red bridge
          pushCylinder(faces, cx - 42, 24, -18, 13, 38, 'y', isHov ? '#0284c7' : wCol, 10, st, meta);
          pushCone(faces, cx - 42, 43, -18, 14, 1.5, 9, '#f8fafc', 10, st, meta);
          pushBeam3D(faces, cx - 42, 38, -18, cx + 10, 34, 10, 3, 2.5, '#ef4444', st, meta);
          labels.push({ x: cx, y: 66, z: 0, text: m.medicineName, sub: m.medicineId || 'Plant Wing', key });
        });
      } else if (plantCadLevel === 1) {
        const medFlows = plantMedId ? exFlows.filter((f) => f.medicinePk === plantMedId) : exFlows;
        const fCount = Math.max(1, medFlows.length);
        const spacing = 190;
        const flowColors = ['#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#f472b6'];
        medFlows.forEach((f, idx) => {
          const cx = (idx - (fCount - 1) / 2) * spacing;
          const key = `flow:${f.id}`;
          const isHov = hoverKey === key;
          const fCol = flowColors[idx % flowColors.length];
          const stCount = (f.steps || []).length;
          const sensCount = getFlowSensorsWithSteps(f).length;
          const meta = { key, onClick: () => zoomIntoPlantFlow(f.id) };
          const st = 'rgba(30,41,59,0.22)';
          pushBox(faces, cx - 26, 30, -10, 22, 56, 22, isHov ? '#0284c7' : fCol, st, meta);
          pushBox(faces, cx - 26, 59, -10, 24, 3, 24, '#f8fafc', st, meta);
          pushCylinder(faces, cx + 22, 24, -12, 14, 36, 'y', fCol, 10, st, meta);
          pushCone(faces, cx + 22, 42, -12, 15, 1.5, 9, '#f8fafc', 10, st, meta);
          pushBox(faces, cx + 6, 16, 18, 66, 28, 34, isHov ? '#0ea5e9' : fCol, st, meta);
          pushBox(faces, cx + 6, 31, 18, 69, 3, 37, '#f8fafc', st, meta);
          pushBeam3D(faces, cx - 22, 48, -10, cx + 10, 28, 16, 3, 2.5, '#ef4444', st, meta);
          labels.push({ x: cx, y: 70, z: 0, text: f.flowName, sub: `${stCount} Stages • ${sensCount} Sensors`, key });
        });
      } else if (plantCadLevel === 3 && stations[plantSelectedIdx]) {
        const st = stations[plantSelectedIdx];
        const eqType = getPlantEquipmentType(st.stepName);
        pushMachine3D(faces, eqType, 0, 0, getStation3dPalette(eqType, st.idx), false, null);
        labels.push({ x: 0, y: 92, z: 0, text: `${st.code}: ${st.stepName}`, sub: `${st.sensors.length} Mounted Sensors`, key: '' });

        const sCount = st.sensors.length;
        st.sensors.forEach((s, idx) => {
          const ang = (idx / Math.max(1, sCount)) * Math.PI * 1.4 - Math.PI * 0.7;
          const sx = Math.sin(ang) * 140;
          const sz = Math.cos(ang) * 115;
          const key = `sens:${s.id}`;
          const isHov = hoverKey === key;
          const isOn = s.connectionStatus === 'Connected' || s.connectionStatus === 'Active';
          const meta = { key, onClick: () => openPlantSensorLiveMonitoring(flow ? flow.id : '', st.stepId, s.id) };
          pushBox(faces, sx, 3, sz, 56, 6, 56, '#cbd5e1', isHov ? '#0284c7' : '#64748b', meta);
          pushCylinder(faces, sx, 27, sz, 11, 38, 'y', isHov ? '#0284c7' : '#64748b', 10, '#334155', meta);
          pushBox(faces, sx, 51, sz, 24, 14, 24, isOn ? '#10b981' : '#f59e0b', '#1e293b', meta);
          pushBox(faces, sx / 2, 2, sz / 2, Math.abs(sx) + 8, 3, Math.abs(sz) + 8, '#0284c7', '#0369a1', null);
          labels.push({ x: sx, y: 74, z: sz, text: s.sensorName, sub: 'View Data →', key });
        });
      } else {
        const total = stations.length;
        const cols = total <= 4 ? total : 4;
        const spacingX = 145, spacingZ = 145;
        const coords = stations.map((st, i) => {
          const rIdx = Math.floor(i / cols);
          const cRaw = i % cols;
          const cIdx = (rIdx % 2 === 1) ? (cols - 1 - cRaw) : cRaw;
          const cx = (cIdx - (cols - 1) / 2) * spacingX;
          const cz = (rIdx - (Math.ceil(total / cols) - 1) / 2) * spacingZ;
          return { st, cx, cz };
        });
        // Overhead industrial red conveyor bridges & silver transfer pipes connecting stations
        for (let i = 0; i < coords.length - 1; i++) {
          const a = coords[i], b = coords[i + 1];
          pushBeam3D(faces, a.cx, 32, a.cz, b.cx, 24, b.cz, 3.2, 2.5, '#ef4444', 'rgba(127,29,29,0.3)', null);
          pushBeam3D(faces, a.cx, 18, a.cz + 6, b.cx, 18, b.cz + 6, 1.5, 1.5, '#e2e8f0', 'rgba(51,65,85,0.25)', null);
        }
        coords.forEach(({ st, cx, cz }) => {
          const key = `stn:${st.idx}`;
          const isHov = hoverKey === key;
          const eqType = getPlantEquipmentType(st.stepName);
          const pal = getStation3dPalette(eqType, st.idx);
          const meta = { key, onClick: () => selectPlantStation(st.idx) };
          pushMachine3D(faces, eqType, cx, cz, pal, isHov, meta);
          labels.push({ x: cx, y: 84, z: cz, text: `${st.code} ${st.stepName}`, sub: `${st.sensors.length} Sensors`, key });
        });
      }

      // Project & painter-sort groundFaces FIRST, then all 3D buildings/bridges/fences ON TOP
      const edgeStroke = isDark ? 'rgba(56,189,248,0.45)' : 'rgba(15,23,42,0.42)';
      const projectAndSort = (arr) => arr.map((f) => {
        const p2 = f.pts.map((pt) => project(pt[0], pt[1], pt[2], w, h));
        const avgD = p2.reduce((s, p) => s + p.depth, 0) / p2.length;
        return { p2, fill: f.fill, stroke: f.stroke, avgD, meta: f.meta };
      }).sort((a, b) => b.avgD - a.avgD);

      const boundsByKey = new Map();
      const renderBatch = (sorted, useSharpStroke) => {
        sorted.forEach((f) => {
          ctx.beginPath();
          f.p2.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
          ctx.closePath();
          ctx.fillStyle = f.fill;
          ctx.fill();
          ctx.strokeStyle = useSharpStroke ? edgeStroke : f.stroke;
          ctx.lineWidth = useSharpStroke ? 1.05 : 1;
          ctx.stroke();
          if (f.meta && f.meta.key) {
            let b = boundsByKey.get(f.meta.key);
            if (!b) b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, onClick: f.meta.onClick, key: f.meta.key };
            f.p2.forEach((p) => {
              if (p.sx < b.minX) b.minX = p.sx;
              if (p.sy < b.minY) b.minY = p.sy;
              if (p.sx > b.maxX) b.maxX = p.sx;
              if (p.sy > b.maxY) b.maxY = p.sy;
            });
            boundsByKey.set(f.meta.key, b);
          }
        });
      };

      renderBatch(projectAndSort(groundFaces), false);
      renderBatch(projectAndSort(faces), true);
      hitBoxes = Array.from(boundsByKey.values());

      // Draw crisp Light/Dark callout labels with strong contrast
      labels.forEach((lb) => {
        const p = project(lb.x, lb.y, lb.z, w, h);
        const isHov = lb.key && hoverKey === lb.key;
        const txt = lb.text.length > 24 ? `${lb.text.slice(0, 22)}..` : lb.text;
        ctx.font = '700 11px Inter, sans-serif';
        const tw = Math.max(ctx.measureText(txt).width, ctx.measureText(lb.sub).width) + 18;
        ctx.fillStyle = isHov ? '#0284c7' : (isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)');
        ctx.strokeStyle = isHov ? '#38bdf8' : (isDark ? '#38bdf8' : '#475569');
        ctx.lineWidth = isHov ? 1.8 : 1.3;
        ctx.beginPath();
        ctx.roundRect(p.sx - tw / 2, p.sy - 26, tw, 30, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isHov ? '#ffffff' : (isDark ? '#f8fafc' : '#0f172a');
        ctx.textAlign = 'center';
        ctx.fillText(txt, p.sx, p.sy - 12);
        ctx.font = '700 9.5px monospace';
        ctx.fillStyle = isHov ? '#e0f2fe' : (isDark ? '#38bdf8' : '#0369a1');
        ctx.fillText(lb.sub, p.sx, p.sy - 1);
      });
    }

    window.__plant3dRedraw = draw;
    draw();

    let dragging = false, moved = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.style.cursor = 'grabbing';
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (dragging) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
        p3dYaw += dx * 0.009;
        p3dPitch = Math.max(-0.15, Math.min(1.56, p3dPitch + dy * 0.008));
        lastX = e.clientX; lastY = e.clientY;
        draw();
      } else {
        const r = canvas.getBoundingClientRect();
        const mx = e.clientX - r.left, my = e.clientY - r.top;
        const hit = hitBoxes.find((b) => mx >= b.minX && mx <= b.maxX && my >= b.minY && my <= b.maxY);
        const nextKey = hit ? hit.key : '';
        if (nextKey !== hoverKey) {
          hoverKey = nextKey;
          canvas.style.cursor = hit ? 'pointer' : 'grab';
          draw();
        }
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      canvas.style.cursor = hoverKey ? 'pointer' : 'grab';
      if (canvas.releasePointerCapture) {
        try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      if (!moved) {
        const r = canvas.getBoundingClientRect();
        const mx = e.clientX - r.left, my = e.clientY - r.top;
        const hit = hitBoxes.find((b) => mx >= b.minX && mx <= b.maxX && my >= b.minY && my <= b.maxY);
        if (hit && hit.onClick) hit.onClick();
      }
    });
    canvas.addEventListener('pointercancel', () => { dragging = false; canvas.style.cursor = 'grab'; });
    canvas.onwheel = (e) => {
      e.preventDefault();
      p3dZoom = Math.max(0.55, Math.min(2.2, p3dZoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      draw();
    };
  }

  async function initDashMedicineExplorer() {
    if (!document.getElementById('dashMedExplorerGrid')) return;
    const base = getBase();
    try {
      const [mRes, fRes, sRes, stRes] = await Promise.all([
        fetch(`${base}/api/medicines`),
        fetch(`${base}/api/process-flows`),
        fetch(`${base}/api/sensor-master`),
        fetch(`${base}/api/state`),
      ]);
      exMeds = mRes.ok ? await mRes.json() : [];
      exFlows = fRes.ok ? await fRes.json() : [];
      exSensors = sRes.ok ? await sRes.json() : [];
      const stData = stRes.ok ? await stRes.json() : {};
      exAnalyticalData = Array.isArray(stData && stData.analyticalData) ? stData.analyticalData : [];
      exDeviations = Array.isArray(stData && stData.deviations) ? stData.deviations : [];
      exConditions = Array.isArray(stData && stData.checkoutConditions) ? stData.checkoutConditions : [];
      if (!Array.isArray(exMeds)) exMeds = [];
      if (!Array.isArray(exFlows)) exFlows = [];
      if (!Array.isArray(exSensors)) exSensors = [];

      await Promise.all(
        exFlows.map(async (f) => {
          try {
            const r = await fetch(`${base}/api/process-flows/${encodeURIComponent(f.id)}/sensor-config`);
            if (r.ok) {
              const d = await r.json();
              exAssignsByFlow.set(f.id, Array.isArray(d.assignments) ? d.assignments : []);
            }
          } catch (e) {}
        })
      );
    } catch (err) {
      console.error('Failed loading dashboard medicine explorer:', err);
    }
    renderMedicinesRow();
    renderFlowsAndSidePanel();
    initPlantSelectors();
    if (typeof window.renderPlantCad === 'function') window.renderPlantCad();
    let activeTab = 'overview';
    try {
      const savedTab = sessionStorage.getItem('sipDashTab');
      if (savedTab === 'scada-tree') {
        activeTab = 'scada-tree';
        window.switchDashboardTab('scada-tree');
      }
    } catch (e) {}
    if (activeTab === 'overview' && exMeds.length > 0) {
      const contentWrap = document.getElementById('dashOverviewContentWrap');
      const blankMsg = document.getElementById('dashOverviewBlankMsg');
      if (contentWrap) contentWrap.style.display = 'none';
      if (blankMsg) blankMsg.style.display = 'block';
      window.openOverviewMedPickerPopup();
    } else {
      updateOverviewMetrics();
    }

    // Keep Overview Compliance Graph & Sensor Connectivity synced with live incoming sensor data (zero-flicker diff check)
    let dashLiveSyncBusy = false;
    let lastLiveSig = '';
    function computeLiveSig() {
      const aLen = exAnalyticalData.length;
      const aLast = aLen > 0 ? (exAnalyticalData[0]?.timestamp || exAnalyticalData[aLen - 1]?.timestamp || '') : '';
      const dLen = exDeviations.length;
      const dLast = dLen > 0 ? (exDeviations[0]?.id || exDeviations[dLen - 1]?.id || '') : '';
      const sSig = exSensors.map((s) => `${s.id}:${s.connectionStatus || ''}:${s.lastSeen || ''}`).join(',');
      return `${aLen}|${aLast}|${dLen}|${dLast}|${sSig}`;
    }
    lastLiveSig = computeLiveSig();

    async function syncDashboardLiveState() {
      if (dashLiveSyncBusy) return;
      dashLiveSyncBusy = true;
      try {
        const [stRes, smRes] = await Promise.all([
          fetch(`${base}/api/state`),
          fetch(`${base}/api/sensor-master`),
        ]);
        if (stRes.ok) {
          const stData = await stRes.json();
          exAnalyticalData = Array.isArray(stData && stData.analyticalData) ? stData.analyticalData : exAnalyticalData;
          exDeviations = Array.isArray(stData && stData.deviations) ? stData.deviations : exDeviations;
        }
        if (smRes.ok) {
          const smData = await smRes.json();
          if (Array.isArray(smData)) exSensors = smData;
        }
        const nextSig = computeLiveSig();
        if (nextSig === lastLiveSig) return;
        lastLiveSig = nextSig;

        if (overviewMedId) updateOverviewMetrics();
        if (overviewComplianceOpen) renderOverviewComplianceChart();
        const modalPanelEl = document.getElementById('modalPanel');
        if (window.__activePlantSensorPopup && modalPanelEl && !modalPanelEl.classList.contains('hidden')) {
          const { flowId, stepId, sensorId } = window.__activePlantSensorPopup;
          window.openPlantSensorLiveMonitoring(flowId, stepId, sensorId);
        } else if (modalPanelEl && modalPanelEl.classList.contains('hidden')) {
          window.__activePlantSensorPopup = null;
        }
      } catch (e) {
      } finally {
        dashLiveSyncBusy = false;
      }
    }

    window.addEventListener('sip-analytical-update', syncDashboardLiveState);

    if (typeof EventSource !== 'undefined') {
      try {
        const dashSse = new EventSource(`${base}/api/telemetry/stream`);
        dashSse.addEventListener('telemetry', syncDashboardLiveState);
        dashSse.addEventListener('stage-telemetry', syncDashboardLiveState);
        dashSse.onmessage = syncDashboardLiveState;
      } catch (e) {}
    }

    let dashLiveSyncTimer = null;
    function scheduleDashLiveSync() {
      if (dashLiveSyncTimer) clearInterval(dashLiveSyncTimer);
      const cfgMs = (typeof window.getSipSettings === 'function' && Number(window.getSipSettings().refreshRate)) || 10000;
      const liveMs = Math.max(3000, Math.min(cfgMs, 30000));
      dashLiveSyncTimer = setInterval(syncDashboardLiveState, liveMs);
    }
    scheduleDashLiveSync();
    window.addEventListener('sip-settings-updated', scheduleDashLiveSync);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDashMedicineExplorer);
  } else {
    initDashMedicineExplorer();
  }
})();
