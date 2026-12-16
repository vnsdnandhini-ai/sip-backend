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

    const [state, medicines, flows, sensors] = await Promise.all([
      (typeof window !== 'undefined' && typeof window.getOrFetchState === 'function')
        ? window.getOrFetchState()
        : fetch(`${backend}/api/state`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`${backend}/api/medicines`).then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/process-flows`).then(r => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/sensor-master`).then(r => (r.ok ? r.json() : [])).catch(() => []),
    ]);

    const safeMedicines = Array.isArray(medicines) ? medicines : [];
    const safeFlows = Array.isArray(flows) ? flows : [];
    const safeSensors = Array.isArray(sensors) ? sensors : [];

    renderSetupProgress(state, safeMedicines, safeFlows, safeSensors);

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
        alertsEl.innerHTML = `<span style="color:#ef4444; font-weight:600;">[WARNING] ${criticalCount} parameter deviation(s) logged</span> — Review compliance &amp; IPQC telemetry.`;
      } else if (analytical.length === 0 && compResults.length === 0) {
        alertsEl.innerHTML = `<span style="color:#64748b; font-weight:500;">No telemetry or compliance evaluations recorded yet.</span>`;
      } else {
        alertsEl.innerHTML = `<span style="color:#16a34a; font-weight:600;">[OPTIMAL] All evaluated parameters operating within validated tolerances (0 Critical Deviations).</span>`;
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
      .map((s) => `<div class="setup-checklist-item ${s.done ? 'done' : ''}">${s.done ? '✓' : '○'} ${s.label}</div>`)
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
  // Periodic poll to keep live metrics always up-to-date
  setInterval(refreshDashboard, 10000);
}
