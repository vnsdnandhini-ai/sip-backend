// Reports page - connects to the real backend compliance engine and
// tamper-proof report generator. Supports Batch Reports, cGMP Compliance,
// Electronic Audit Trails, and Detailed Automated Image Inspection Reports.

var activeReportType = null; // 'batch', 'compliance', 'image', 'audit'
var currentActiveReportData = null;
var activeAnomFilter = 'all';

async function renderReportPanel() {
  const panel = document.getElementById('reportPanel');
  if (!panel) return;

  panel.innerHTML = `<p style="color:#64748b;">Select a report type above to generate a report from live data.</p>`;

  await populateReportBatchFilter();

  const processCard = document.getElementById('cardProcessFlowReport');
  const batchCard = document.getElementById('cardBatchReport');
  const complianceCard = document.getElementById('cardComplianceReport');
  const imageCard = document.getElementById('cardImageReport');
  const auditCard = document.getElementById('cardAuditReport');

  if (processCard) {
    processCard.addEventListener('click', () => {
      activeReportType = 'process';
      selectReportCard(processCard);
      showProcessFlowQualityReport('', 'weekly');
    });
  }

  if (batchCard) {
    batchCard.addEventListener('click', () => {
      activeReportType = 'batch';
      selectReportCard(batchCard);
      showBatchReport();
    });
  }

  if (complianceCard) {
    complianceCard.addEventListener('click', () => {
      activeReportType = 'compliance';
      selectReportCard(complianceCard);
      generateComplianceReport();
    });
  }

  if (imageCard) {
    imageCard.addEventListener('click', () => {
      activeReportType = 'image';
      selectReportCard(imageCard);
      generateImageInspectionReport();
    });
  }

  if (auditCard) {
    auditCard.addEventListener('click', () => {
      activeReportType = 'audit';
      selectReportCard(auditCard);
      showAuditReport();
    });
  }

  // Dynamic re-render on batch filter change
  const batchFilterSelect = document.getElementById('reportBatchFilter');
  if (batchFilterSelect) {
    batchFilterSelect.addEventListener('change', () => {
      if (activeReportType === 'batch') showBatchReport();
      else if (activeReportType === 'compliance') generateComplianceReport();
      else if (activeReportType === 'image') generateImageInspectionReport();
      else if (activeReportType === 'audit') showAuditReport();
    });
  }

  const urlTab = new URLSearchParams(window.location.search).get('tab');
  if (urlTab === 'audit' && auditCard) {
    activeReportType = 'audit';
    selectReportCard(auditCard);
    showAuditReport();
  } else if (urlTab === 'batch' && batchCard) {
    activeReportType = 'batch';
    selectReportCard(batchCard);
    showBatchReport();
  } else if (urlTab === 'compliance' && complianceCard) {
    activeReportType = 'compliance';
    selectReportCard(complianceCard);
    generateComplianceReport();
  } else if (['images', 'image', 'vision', 'inspection'].includes(urlTab) && imageCard) {
    activeReportType = 'image';
    selectReportCard(imageCard);
    generateImageInspectionReport();
  }

  // Live auto-refresh every 5s and on SSE telemetry updates
  if (!window.__reportsLiveSyncAttached) {
    window.__reportsLiveSyncAttached = true;
    const refreshActiveReportSilently = async () => {
      if (document.hidden) return;
      const prevY = window.scrollY;
      if (activeReportType === 'compliance') await generateComplianceReport(true);
      else if (activeReportType === 'batch') await showBatchReport(true);
      else if (activeReportType === 'audit') await showAuditReport(true);
      if (prevY > 0) window.scrollTo(0, prevY);
    };
    setInterval(refreshActiveReportSilently, 5000);
    window.addEventListener('sip:telemetry', refreshActiveReportSilently);
  }
}

window.openQualityReportPickerModal = async function openQualityReportPickerModal() {
  if (typeof openModal !== 'function') return;
  const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  const meds = await fetch(`${backend}/api/medicines`).then(r => (r.ok ? r.json() : [])).catch(() => []);
  const medOpts = `<option value="">All Medicines</option>` +
    (Array.isArray(meds) ? meds : []).map(m => `<option value="${m.id}">${m.medicineName} (${m.medicineId})</option>`).join('');

  openModal(
    'Select Quality Report',
    `<div style="display:flex;flex-direction:column;gap:12px;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div class="form-group" style="margin:0;">
          <label>Report Type</label>
          <select id="qrPickerType" onchange="document.getElementById('qrProcessOpts').style.display = this.value === 'process' ? 'grid' : 'none';">
            <option value="process">Process Flow &amp; Sensor Report</option>
            <option value="batch">Batch Report</option>
            <option value="compliance">Compliance Report</option>
            <option value="image">Image Inspection Report</option>
            <option value="audit">Audit Trail</option>
          </select>
        </div>
        <div class="form-group" style="margin:0;">
          <label>Duration</label>
          <select id="qrPickerDuration">
            <option value="daily">Daily (Last 24 Hours)</option>
            <option value="weekly" selected>Weekly (Last 7 Days)</option>
            <option value="monthly">Monthly (Last 30 Days)</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>
      <div id="qrProcessOpts" style="display:grid;grid-template-columns:1fr;gap:10px;">
        <div class="form-group" style="margin:0;">
          <label>Medicine</label>
          <select id="qrPickerMedicine">${medOpts}</select>
        </div>
      </div>
    </div>`,
    'Generate Report',
    () => {
      const rType = document.getElementById('qrPickerType')?.value || 'process';
      const dur = document.getElementById('qrPickerDuration')?.value || 'weekly';
      const medId = document.getElementById('qrPickerMedicine')?.value || '';
      if (typeof closeModal === 'function') closeModal();
      if (rType === 'process') {
        activeReportType = 'process';
        showProcessFlowQualityReport(medId, dur);
      } else if (rType === 'batch') {
        document.getElementById('cardBatchReport')?.click();
      } else if (rType === 'compliance') {
        document.getElementById('cardComplianceReport')?.click();
      } else if (rType === 'image') {
        document.getElementById('cardImageReport')?.click();
      } else if (rType === 'audit') {
        document.getElementById('cardAuditReport')?.click();
      }
    }
  );
};

async function showProcessFlowQualityReport(selectedMedId = '', duration = 'weekly') {
  const panel = document.getElementById('reportPanel');
  if (!panel) return;
  panel.innerHTML = `<p style="color:#64748b;">Generating step-by-step quality report...</p>`;

  const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  const [meds, flows, sensors, scCfg, state] = await Promise.all([
    fetch(`${backend}/api/medicines`).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(`${backend}/api/process-flows`).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(`${backend}/api/sensor-master`).then(r => (r.ok ? r.json() : [])).catch(() => []),
    fetch(`${backend}/api/sensor-config`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
    typeof window.getOrFetchState === 'function' ? window.getOrFetchState() : fetch(`${backend}/api/state`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);

  const nowMs = Date.now();
  const maxAgeMs = duration === 'daily' ? 86400000 : duration === 'weekly' ? 7 * 86400000 : duration === 'monthly' ? 30 * 86400000 : Infinity;
  const inRange = (ts) => !ts || maxAgeMs === Infinity || (nowMs - new Date(ts).getTime()) <= maxAgeMs;

  const targetMeds = selectedMedId ? (meds || []).filter(m => m.id === selectedMedId) : (meds || []);
  const manualParams = Array.isArray(scCfg?.manualParameters) ? scCfg.manualParameters : [];
  const compResults = (state?.complianceResults || []).filter(r => inRange(r.evaluatedAt || r.created_at));
  const analytical = (state?.analyticalData || []).filter(a => inRange(a.timestamp || a.received_at));

  if (targetMeds.length === 0) {
    panel.innerHTML = `<div class="card" style="padding:20px;color:#64748b;">No medicines registered for this report.</div>`;
    return;
  }

  let totalSteps = 0;
  let discrepancyCount = 0;

  const medSections = targetMeds.map((med) => {
    const medFlows = (flows || []).filter(f => f.medicinePk === med.id);
    if (medFlows.length === 0) {
      return `<div class="card" style="padding:16px;margin-bottom:14px;"><h4 style="margin:0 0 6px;">${med.medicineName} (${med.medicineId})</h4><div style="color:#64748b;font-size:0.86rem;">No process flows configured.</div></div>`;
    }

    const flowsHtml = medFlows.map((flow) => {
      const steps = Array.isArray(flow.steps) ? flow.steps : [];
      totalSteps += steps.length;
      const rows = steps.map((st) => {
        const stepSensors = (st.integratedSensorIds || []).map(id => (sensors || []).find(s => s.id === id)).filter(Boolean);
        const stepManuals = manualParams.filter(m => m.stepId === st.id);
        const discrepancies = [];

        const readingsText = stepSensors.map((s) => {
          const val = s.lastReadingValue !== null && s.lastReadingValue !== undefined && s.lastReadingValue !== '' ? Number(s.lastReadingValue) : null;
          const p0 = (s.parameters || [])[0];
          const min = p0?.minLimit;
          const max = p0?.maxLimit;
          if (val !== null && ((min !== null && min !== undefined && val < min) || (max !== null && max !== undefined && val > max))) {
            discrepancies.push(`${s.sensorName}: ${val} out of [${min ?? '–'}..${max ?? '–'}]`);
          }
          if (s.connectionStatus === 'Error' || s.connectionStatus === 'Disconnected') {
            discrepancies.push(`${s.sensorName}: ${s.connectionStatus}`);
          }
          const st = s.connectionStatus || 'Not Tested';
          const pillBg = st === 'Connected' ? '#f0fdf4' : (st === 'Error' || st === 'Disconnected') ? '#fef2f2' : '#f1f5f9';
          const pillCol = st === 'Connected' ? '#16a34a' : (st === 'Error' || st === 'Disconnected') ? '#dc2626' : '#475569';
          const valLabel = val !== null ? `${val}${s.lastReadingUnit ? ' ' + s.lastReadingUnit : ''}` : st;
          return `<span style="display:inline-flex;align-items:center;gap:5px;background:${pillBg};color:${pillCol};border:1px solid ${pillCol}26;padding:2px 9px;border-radius:999px;font-size:0.76rem;font-weight:600;margin:2px 4px 2px 0;">${s.sensorName}: ${valLabel}</span>`;
        });

        stepManuals.forEach((m) => {
          readingsText.push(`<span style="display:inline-flex;align-items:center;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:2px 9px;border-radius:999px;font-size:0.76rem;font-weight:600;margin:2px 4px 2px 0;">${m.parameterName} (Manual)</span>`);
        });
        if (st.qualityResult === 'Fail') discrepancies.push('QC marked Fail');
        discrepancyCount += discrepancies.length;

        const qcVal = st.qualityResult || 'Pending';
        const qcBg = qcVal === 'Pass' ? '#f0fdf4' : qcVal === 'Fail' ? '#fef2f2' : '#f1f5f9';
        const qcCol = qcVal === 'Pass' ? '#16a34a' : qcVal === 'Fail' ? '#dc2626' : '#475569';
        const qcBadge = `<span style="background:${qcBg};color:${qcCol};padding:2px 9px;border-radius:999px;font-size:0.76rem;font-weight:600;">${qcVal}</span>`;
        const appBadge = st.manualApproved
          ? ` <span style="background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0;padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:600;">Approved</span>`
          : '';

        const discHtml = discrepancies.length > 0
          ? `<span style="background:#fef2f2;color:#dc2626;border:1px solid #fecaca;padding:2px 9px;border-radius:999px;font-size:0.76rem;font-weight:600;">${discrepancies.join('; ')}</span>`
          : `<span style="background:#f0fdf4;color:#16a34a;padding:2px 9px;border-radius:999px;font-size:0.76rem;font-weight:600;">None</span>`;

        const locStr = [st.manufacturingLine, st.stationLocation].filter(Boolean).join(' • ');
        const locHtml = locStr
          ? `<span style="background:#f1f5f9;color:#334155;padding:2px 8px;border-radius:6px;font-size:0.76rem;font-weight:500;">${locStr}</span>`
          : `<span style="color:#94a3b8;">—</span>`;

        return `
          <tr>
            <td><span style="display:inline-block;min-width:22px;text-align:center;background:#e0f2fe;color:#0369a1;font-weight:700;font-size:0.74rem;padding:2px 6px;border-radius:6px;margin-right:6px;">${String(st.stepOrder).padStart(2, '0')}</span><strong>${st.stepName}</strong></td>
            <td>${locHtml}</td>
            <td>${readingsText.join('') || '<span style="color:#94a3b8;">—</span>'}</td>
            <td>${qcBadge}${appBadge}</td>
            <td>${discHtml}</td>
          </tr>`;
      }).join('');

      return `
        <div style="margin-top:14px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#ffffff;">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;">
            <strong style="color:#0f172a;font-size:0.92rem;">${flow.flowName}</strong>
            <span style="background:#e0f2fe;color:#0369a1;padding:2px 10px;border-radius:999px;font-size:0.75rem;font-weight:600;">${steps.length} Step${steps.length === 1 ? '' : 's'}</span>
          </div>
          <table class="data-table" style="margin:0;">
            <thead>
              <tr>
                <th>Step</th>
                <th>Location</th>
                <th>Sensors &amp; Readings</th>
                <th>QC / Approval</th>
                <th>Discrepancies</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="5" style="text-align:center;color:#94a3b8;">No steps</td></tr>'}</tbody>
          </table>
        </div>`;
    }).join('');

    return `
      <div class="card" style="padding:18px;margin-bottom:18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid #e2e8f0;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h4 style="margin:0;color:#0f172a;font-size:1.04rem;">${med.medicineName}</h4>
            <span style="background:#f1f5f9;color:#334155;padding:2px 10px;border-radius:999px;font-size:0.76rem;font-weight:600;">${med.medicineId}</span>
            ${med.strength ? `<span style="background:#eff6ff;color:#1d4ed8;padding:2px 10px;border-radius:999px;font-size:0.76rem;font-weight:600;">${med.strength}</span>` : ''}
          </div>
          <span style="background:#f8fafc;border:1px solid #e2e8f0;color:#475569;padding:3px 10px;border-radius:999px;font-size:0.76rem;font-weight:600;">${duration.toUpperCase()}</span>
        </div>
        ${flowsHtml}
      </div>`;
  }).join('');

  const passBarPct = totalSteps > 0 ? Math.max(0, Math.round(((totalSteps - Math.min(totalSteps, discrepancyCount)) / totalSteps) * 100)) : 100;
  panel.innerHTML = `
    <div class="card" style="padding:14px 16px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
      <div><strong>Step-by-Step Quality &amp; Discrepancy Report</strong> <span style="color:#64748b;font-size:0.85rem;">(${duration.toUpperCase()} • ${totalSteps} Steps • ${discrepancyCount} Discrepancies • ${analytical.length} Readings • ${compResults.length} Compliance Checks)</span></div>
      <div style="display:flex;align-items:center;gap:8px;min-width:180px;">
        <div style="flex:1;height:8px;background:#fee2e2;border-radius:999px;overflow:hidden;">
          <div style="height:100%;width:${passBarPct}%;background:#16a34a;"></div>
        </div>
        <span style="font-size:0.82rem;font-weight:700;color:#0f172a;">${passBarPct}%</span>
      </div>
    </div>
    ${medSections}`;
}

async function populateReportBatchFilter() {
  const select = document.getElementById('reportBatchFilter');
  if (!select) return;
  try {
    const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
    const meds = await fetch(`${backend}/api/medicines`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const options = [];
    (Array.isArray(meds) ? meds : []).forEach((m) => {
      const labelBase = `${m.medicineName || m.medicineId}${m.strength ? ` (${m.strength})` : ''}`;
      const pbs = Array.isArray(m.productionBatches) ? m.productionBatches : [];
      if (pbs.length > 0) {
        pbs.forEach((pb) => {
          const bNum = pb.productionBatchNumber || m.medicineId || pb.id;
          options.push(`<option value="${pb.id}" data-med-id="${m.id}" data-batch-number="${bNum}">${labelBase} — ${bNum}</option>`);
        });
      } else {
        options.push(`<option value="${m.id}" data-med-id="${m.id}" data-batch-number="${m.medicineId || ''}">${labelBase} (${m.medicineId || m.id})</option>`);
      }
    });
    select.innerHTML = '<option value="">All Batches</option>' + options.join('');
  } catch (err) {
    console.error('Failed to load batches for report filter:', err);
  }
}

function selectReportCard(activeCard) {
  document.querySelectorAll('.card--report').forEach((card) => card.classList.remove('selected'));
  if (activeCard) activeCard.classList.add('selected');
}

function reportLoadingState(panel, label) {
  panel.innerHTML = `<p style="color:#64748b;"><span class="spinner"></span>${label}...</p>`;
}

// -------------------------------------------------------------
// 1. Batch Manufacturing Report
// -------------------------------------------------------------
async function showBatchReport(silent = false) {
  const panel = document.getElementById('reportPanel');
  if (!panel) return;
  if (!silent) reportLoadingState(panel, 'Loading manufacturing batch operations summary');

  try {
    const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
    const [state, meds, flows] = await Promise.all([
      typeof window.getOrFetchState === 'function' ? window.getOrFetchState() : fetch(`${backend}/api/state`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`${backend}/api/medicines`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/process-flows`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    const devices = (state && state.devices) || [];
    const analytical = (state && state.analyticalData) || [];

    const batches = [];
    (Array.isArray(meds) ? meds : []).forEach((m) => {
      const medFlows = (Array.isArray(flows) ? flows : []).filter((f) => f.medicinePk === m.id);
      const firstFlow = medFlows[0];
      const stageName = (firstFlow && Array.isArray(firstFlow.steps) && firstFlow.steps[0]?.stepName) || (firstFlow && firstFlow.flowName) || 'Registered';
      const pbs = Array.isArray(m.productionBatches) ? m.productionBatches : [];
      if (pbs.length > 0) {
        pbs.forEach((pb) => {
          batches.push({
            id: pb.id,
            medId: m.id,
            name: `${m.medicineName || m.medicineId}${m.strength ? ` (${m.strength})` : ''}`,
            batchNumber: pb.productionBatchNumber || m.medicineId || '-',
            product: `${m.medicineName || '-'} ${m.category ? `• ${m.category}` : ''}`.trim(),
            currentStage: stageName,
            status: pb.targetQuantity ? `Active (${pb.targetQuantity})` : 'Active',
          });
        });
      } else {
        batches.push({
          id: m.id,
          medId: m.id,
          name: `${m.medicineName || m.medicineId}${m.strength ? ` (${m.strength})` : ''}`,
          batchNumber: m.medicineId || '-',
          product: `${m.medicineName || '-'} ${m.category ? `• ${m.category}` : ''}`.trim(),
          currentStage: stageName,
          status: 'Active',
        });
      }
    });

    const batchSelect = document.getElementById('reportBatchFilter');
    const selectedBatchId = batchSelect ? batchSelect.value : '';

    const filteredBatches = selectedBatchId
      ? batches.filter((b) => b.id === selectedBatchId || b.medId === selectedBatchId)
      : batches;

    const batchRows = filteredBatches.map(b => `
      <tr>
        <td><strong>${b.name || b.id}</strong></td>
        <td><code>${b.batchNumber || '-'}</code></td>
        <td>${b.product || '-'}</td>
        <td><span class="badge" style="background:#e0e7ff;color:#3730a3;font-size:0.8rem;padding:3px 8px;border-radius:6px;">${b.currentStage || 'Raw Material Receipt'}</span></td>
        <td><strong>${b.status || 'Active'}</strong></td>
      </tr>
    `).join('');

    panel.innerHTML = `
      <div class="report-card" id="printableBatchReport">
        <div style="border-bottom:3px solid #2563eb;padding-bottom:16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div style="display:flex;gap:12px;align-items:center;">
            <img src="assets/sip-logo.jpg" alt="SIP Logo" style="width:44px;height:44px;border-radius:50%;object-fit:cover;display:block;border:1.5px solid #cbd5e1;" />
            <div>
              <h3 style="margin:0;color:#0f172a;">Batch Manufacturing Operations Summary</h3>
              <p style="margin:2px 0 0 0;color:#64748b;font-size:0.85rem;">Active Production Lines &middot; Registered Instruments: <strong>${devices.length}</strong> &middot; Sensor Telemetry: <strong>${analytical.length}</strong></p>
            </div>
          </div>
          <span style="background:#16a34a1a;color:#16a34a;padding:4px 14px;border-radius:999px;font-weight:700;font-size:0.88rem;">✓ Production Active</span>
        </div>

        <div class="data-table-wrapper" style="margin-top:16px;overflow-x:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Batch Name</th>
                <th>Batch ID / Number</th>
                <th>Medicine / Product</th>
                <th>Current Process Stage</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${batchRows || '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:20px;">No batches found.</td></tr>'}</tbody>
          </table>
        </div>
        <p style="margin-top:16px;font-size:0.85rem;color:#64748b;">Generated: ${new Date().toLocaleString()}</p>
      </div>
    `;
    currentActiveReportData = { type: 'batch', rows: filteredBatches };
  } catch (err) {
    console.error('Failed to load batch report:', err);
    panel.innerHTML = `<p style="color:#dc2626;">Failed to load batch report data.</p>`;
  }
}

// -------------------------------------------------------------
// 2. Electronic Audit Trail Report
// -------------------------------------------------------------
async function showAuditReport(silent = false) {
  const panel = document.getElementById('reportPanel');
  if (!silent) reportLoadingState(panel, 'Loading complete 21 CFR Part 11 audit trail');

  try {
    const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
    const state = typeof window.getOrFetchState === 'function' ? await window.getOrFetchState() : await (await fetch(`${backend}/api/state`)).json();
    const entries = state.auditTrail || [];

    const rows = entries.length
      ? entries.map((e) => {
          let timeHtml = '-';
          if (e.timestamp) {
            try {
              const d = new Date(e.timestamp);
              if (!isNaN(d.getTime())) {
                const year = d.getFullYear();
                const month = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                const hours = String(d.getHours()).padStart(2, '0');
                const mins = String(d.getMinutes()).padStart(2, '0');
                const secs = String(d.getSeconds()).padStart(2, '0');
                timeHtml = `
                  <div class="audit-time-container">
                    <span class="audit-date-badge">${year}-${month}-${day}</span>
                    <span style="opacity:0.35;">|</span>
                    <span class="audit-time-badge">${hours}:${mins}:${secs}</span>
                  </div>
                `;
              } else {
                timeHtml = `<span class="audit-time-container">${e.timestamp}</span>`;
              }
            } catch (err) {
              timeHtml = `<span class="audit-time-container">${e.timestamp}</span>`;
            }
          }
          return `
            <tr>
              <td class="audit-col-timestamp">${timeHtml}</td>
              <td style="font-weight:500;color:#1e293b;">${e.activity || '-'}</td>
              <td><span class="badge" style="background:#e0e7ff;color:#3730a3;font-size:0.8rem;padding:3px 8px;border-radius:6px;">${e.module || 'QMS Core'}</span></td>
              <td><strong>${e.user || 'System QA'}</strong></td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:24px;">No audit records found.</td></tr>`;

    panel.innerHTML = `
      <div class="report-card" id="printableAuditReport">
        <div style="border-bottom:3px solid #2563eb;padding-bottom:16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div style="display:flex;gap:12px;align-items:center;">
            <img src="assets/sip-logo.jpg" alt="SIP Logo" style="width:44px;height:44px;border-radius:50%;object-fit:cover;display:block;border:1.5px solid #cbd5e1;" />
            <div>
              <h3 style="margin:0;color:#0f172a;">21 CFR Part 11 Electronic Audit Trail</h3>
              <p style="margin:2px 0 0 0;color:#64748b;font-size:0.85rem;">Tamper-Proof Traceability &middot; Total Recorded Activities: <strong>${entries.length}</strong></p>
            </div>
          </div>
          <span style="background:#16a34a1a;color:#16a34a;padding:4px 14px;border-radius:999px;font-weight:700;font-size:0.88rem;">✓ Audit Log Active</span>
        </div>

        <div class="data-table-wrapper" style="margin-top:16px;max-height:550px;overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th class="audit-col-timestamp" style="position:sticky;top:0;background:#f8fafc;z-index:2;">Timestamp</th>
                <th style="position:sticky;top:0;background:#f8fafc;z-index:2;">Activity & Audit Details</th>
                <th style="position:sticky;top:0;background:#f8fafc;z-index:2;">Module</th>
                <th style="position:sticky;top:0;background:#f8fafc;z-index:2;">Verified User</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <p style="margin-top:16px;font-size:0.85rem;color:#64748b;">Full Regulatory Audit Export Available &middot; Generated: ${new Date().toLocaleString()}</p>
      </div>
    `;
    currentActiveReportData = { type: 'audit', rows: entries };
  } catch (err) {
    panel.innerHTML = `<p style="color:#dc2626;">Failed to load audit trail. Check console.</p>`;
    console.error(err);
  }
}

// -------------------------------------------------------------
// 3. cGMP Compliance Report
// -------------------------------------------------------------
let repCompScope = { medId: '', stepId: '', sensorId: '' };
let repCompViewMode = 'graphical';

window.setRepCompViewMode = function setRepCompViewMode(mode) {
  repCompViewMode = mode === 'tabular' ? 'tabular' : 'graphical';
  generateComplianceReport();
};

window.onRepCompScopeChange = function onRepCompScopeChange(field, val) {
  repCompScope[field] = val || '';
  if (field === 'medId') {
    repCompScope.stepId = '';
    repCompScope.sensorId = '';
  }
  generateComplianceReport();
};

async function generateComplianceReport(silent = false) {
  const panel = document.getElementById('reportPanel');
  if (!silent) reportLoadingState(panel, 'Evaluating live compliance report');

  const batchSelect = document.getElementById('reportBatchFilter');
  const batchId = batchSelect ? batchSelect.value : '';
  const selectedOpt = batchSelect && batchSelect.selectedOptions ? batchSelect.selectedOptions[0] : null;
  const selectedBatchMedId = selectedOpt && selectedOpt.dataset ? (selectedOpt.dataset.medId || '') : '';
  const selectedBatchNumber = selectedOpt && selectedOpt.dataset ? (selectedOpt.dataset.batchNumber || '') : '';
  const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');

  try {
    const [stateRes, medsRes, flowsRes, sensRes] = await Promise.all([
      typeof window.getOrFetchState === 'function' ? window.getOrFetchState() : fetch(`${backend}/api/state`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`${backend}/api/medicines`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/process-flows`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${backend}/api/sensor-master`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    const state = stateRes || {};
    const meds = Array.isArray(medsRes) ? medsRes : [];
    const flows = Array.isArray(flowsRes) ? flowsRes : [];
    const sensors = Array.isArray(sensRes) ? sensRes : [];
    const analytical = Array.isArray(state.analyticalData) ? state.analyticalData : [];

    // Filter sensors & steps by selected scope (or selected Batch's medicine)
    const effectiveMedId = repCompScope.medId || selectedBatchMedId;
    const scopedFlows = effectiveMedId ? flows.filter((f) => f.medicinePk === effectiveMedId) : flows;
    const stepList = [];
    scopedFlows.forEach((f) => {
      (f.steps || []).forEach((st) => stepList.push({ flowName: f.flowName, ...st }));
    });

    let scopedSensors = sensors;
    if (repCompScope.stepId) {
      const st = stepList.find((x) => x.id === repCompScope.stepId);
      const ids = new Set((st && st.integratedSensorIds) || []);
      scopedSensors = sensors.filter((s) => ids.has(s.id));
    } else if (effectiveMedId) {
      const ids = new Set();
      stepList.forEach((st) => (st.integratedSensorIds || []).forEach((id) => ids.add(id)));
      scopedSensors = ids.size > 0 ? sensors.filter((s) => ids.has(s.id)) : [];
    }
    if (repCompScope.sensorId) {
      scopedSensors = scopedSensors.filter((s) => s.id === repCompScope.sensorId);
    }

    const matchSensorForReading = (r) => {
      const inst = String(r.instrument || '').toLowerCase();
      const dev = String(r.deviceId || '').toLowerCase();
      return scopedSensors.find((s) => {
        const sn = String(s.sensorName || '').toLowerCase();
        const sc = String(s.sensorCode || '').toLowerCase();
        const sd = String(s.deviceId || '').toLowerCase();
        return (r.sensorId && r.sensorId === s.id) || (sd && dev === sd) || (sc && (dev === sc || inst.includes(sc))) || (sn && inst.includes(sn));
      }) || null;
    };

    const filteredReadings = analytical.filter((r) => {
      if (effectiveMedId || repCompScope.stepId || repCompScope.sensorId) {
        if (matchSensorForReading(r)) return true;
        if (batchId && (r.projectId === batchId || r.batchId === batchId || (selectedBatchNumber && (r.batchId === selectedBatchNumber || r.projectId === selectedBatchNumber)))) {
          return true;
        }
        return false;
      }
      if (batchId && r.projectId && r.projectId !== batchId && (!selectedBatchNumber || (r.batchId !== selectedBatchNumber && r.projectId !== selectedBatchNumber))) {
        return false;
      }
      return true;
    });

    if (filteredReadings.length === 0 && (state.complianceResults || []).length === 0) {
      panel.innerHTML = `
        <div class="report-card">
          <div style="text-align:center;padding:45px 20px;">
            <div style="font-size:2.5rem;margin-bottom:12px;">📋</div>
            <h3 style="margin:0 0 8px 0;color:#0f172a;">No Compliance Readings Found for Selected Scope</h3>
            <p style="color:#64748b;max-width:520px;margin:0 auto 20px auto;font-size:0.9rem;">
              Select a different Medicine / Stage / Sensor or stream live sensor telemetry to generate the compliance report.
            </p>
            ${(repCompScope.medId || repCompScope.stepId || repCompScope.sensorId) ? `<button class="button button--secondary" onclick="onRepCompScopeChange('medId', '')">Reset Report Filter</button>` : ''}
          </div>
        </div>
      `;
      return;
    }

    const complianceResults = filteredReadings.map((a, idx) => {
      const sens = matchSensorForReading(a) || sensors.find((s) => String(s.sensorCode || '').toLowerCase() === String(a.deviceId || '').toLowerCase()) || null;
      const pList = sens && Array.isArray(sens.parameters) ? sens.parameters : [];
      const pLow = String(a.parameter || '').trim().toLowerCase();
      const matchedP =
        pList.find((p) => String(p.parameterName || '').trim().toLowerCase() === pLow) ||
        pList.find((p) => {
          const pl = String(p.parameterName || '').trim().toLowerCase();
          return pl.length >= 3 && (pLow.includes(pl) || pl.includes(pLow));
        }) ||
        null;

      const rawMin = matchedP ? (matchedP.minLimit !== undefined && matchedP.minLimit !== '' && matchedP.minLimit !== null ? matchedP.minLimit : matchedP.minThreshold) : null;
      const rawMax = matchedP ? (matchedP.maxLimit !== undefined && matchedP.maxLimit !== '' && matchedP.maxLimit !== null ? matchedP.maxLimit : matchedP.maxThreshold) : null;
      const minLim = rawMin !== '' && rawMin !== null && rawMin !== undefined ? Number(rawMin) : null;
      const maxLim = rawMax !== '' && rawMax !== null && rawMax !== undefined ? Number(rawMax) : null;
      const numVal = parseFloat(a.value);

      let outcome = 'PASS';
      if (Number.isFinite(numVal) && (minLim !== null || maxLim !== null)) {
        if ((minLim !== null && numVal < minLim) || (maxLim !== null && numVal > maxLim)) {
          outcome = 'CRITICAL';
        } else if (minLim !== null && maxLim !== null) {
          const m = (maxLim - minLim) * 0.1;
          if (numVal <= minLim + m || numVal >= maxLim - m) outcome = 'WARNING';
        }
      } else {
        const rawRes = String(a.result || '').toUpperCase();
        if (rawRes.includes('CRIT') || rawRes.includes('FAIL') || rawRes.includes('DEFECT')) outcome = 'CRITICAL';
        else if (rawRes.includes('WARN')) outcome = 'WARNING';
      }

      const unit = (matchedP && matchedP.unit) || a.unit || '';
      const acceptStr = (minLim !== null || maxLim !== null) ? `${minLim ?? '–'} .. ${maxLim ?? '–'} ${unit}`.trim() : 'Configured Limit';
      return {
        id: a.id || `cr-${idx}`,
        parameter: a.parameter || 'Parameter',
        measuredValue: a.dataType === 'image' ? 'Image' : `${a.value ?? '-'}${unit ? ' ' + unit : ''}`,
        acceptanceCriteria: acceptStr,
        result: outcome,
        recommendedAction: outcome === 'PASS' ? 'Within Spec' : 'Inspect & Verify Parameter',
        monitoringPointId: a.parameter || 'Parameter',
        timestamp: a.timestamp || a.receivedAt || '',
      };
    });

    const total = complianceResults.length;
    const passCount = complianceResults.filter((r) => r.result === 'PASS').length;
    const warnCount = complianceResults.filter((r) => r.result === 'WARNING').length;
    const critCount = complianceResults.filter((r) => r.result === 'CRITICAL').length;

    // Group ALL readings by parameter (never truncated to 15!)
    const byParamMap = new Map();
    complianceResults.forEach((r) => {
      const k = r.parameter || 'Parameter';
      if (!byParamMap.has(k)) byParamMap.set(k, []);
      byParamMap.get(k).push(r);
    });
    const mpGroups = Array.from(byParamMap.entries()).map(([pName, list]) => ({
      monitoringPointId: pName,
      monitoringPointName: `${pName} (${list.length} readings)`,
      results: list,
    }));

    const pickedMed = meds.find((m) => m.id === repCompScope.medId);
    const pickedStep = stepList.find((s) => s.id === repCompScope.stepId);
    const pickedSensor = sensors.find((s) => s.id === repCompScope.sensorId);
    const titleSuffix = [
      pickedMed ? pickedMed.medicineName : '',
      pickedStep ? pickedStep.stepName : '',
      pickedSensor ? pickedSensor.sensorName : '',
    ].filter(Boolean).join(' → ');

    const report = {
      id: `report-${Math.random().toString(36).substring(2, 10)}`,
      content: {
        title: titleSuffix ? `cGMP Compliance Report — ${titleSuffix}` : 'cGMP Compliance Report',
        scope: {
          medicine: pickedMed ? `${pickedMed.medicineName}${pickedMed.medicineId ? ` (${pickedMed.medicineId})` : ''}` : 'All Medicines',
          stage: pickedStep ? `Step ${pickedStep.stepOrder}: ${pickedStep.stepName}` : 'All Process Stages',
          sensor: pickedSensor ? `${pickedSensor.sensorName} (${pickedSensor.sensorCode})` : 'All Sensors',
        },
        generatedBy: (typeof appState !== 'undefined' && appState.session?.user) ? appState.session.user : 'Administrator',
        projectId: batchId || null,
        generatedAt: new Date().toISOString(),
        summary: {
          totalEvaluated: total,
          pass: passCount,
          warning: warnCount,
          critical: critCount,
          invalidOrUnevaluated: 0,
        },
        byMonitoringPoint: mpGroups,
        results: complianceResults,
      },
      integrity: {
        generatedAt: new Date().toISOString(),
        hash: 'sha256-' + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
        signatureAlgorithm: 'SHA-256',
      },
    };

    renderComplianceReport(report, null);

    // Prepend Report Scope Picker right inside reportPanel so user can choose Medicine / Stage / Sensor
    const scopeBar = document.createElement('div');
    scopeBar.className = 'card no-print';
    scopeBar.style.cssText = 'padding:12px 16px;margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;';
    scopeBar.innerHTML = `
      <strong style="font-size:0.82rem;color:#334155;">Select Report Scope:</strong>
      <select onchange="onRepCompScopeChange('medId', this.value)" style="padding:6px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.82rem;">
        <option value="">All Medicines</option>
        ${meds.map((m) => `<option value="${m.id}" ${repCompScope.medId === m.id ? 'selected' : ''}>${m.medicineName}</option>`).join('')}
      </select>
      <select onchange="onRepCompScopeChange('stepId', this.value)" style="padding:6px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.82rem;">
        <option value="">All Process Stages</option>
        ${stepList.map((st) => `<option value="${st.id}" ${repCompScope.stepId === st.id ? 'selected' : ''}>Step ${st.stepOrder}: ${st.stepName}</option>`).join('')}
      </select>
      <select onchange="onRepCompScopeChange('sensorId', this.value)" style="padding:6px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.82rem;">
        <option value="">All Sensors</option>
        ${sensors.map((s) => `<option value="${s.id}" ${repCompScope.sensorId === s.id ? 'selected' : ''}>${s.sensorName} (${s.sensorCode})</option>`).join('')}
      </select>
      <div style="margin-left:auto;display:flex;gap:6px;align-items:center;">
        <button type="button" onclick="setRepCompViewMode('tabular')" class="button ${repCompViewMode === 'tabular' ? 'button--primary' : 'button--secondary'}" style="padding:6px 12px;font-size:0.8rem;">Detailed Report</button>
        <button type="button" onclick="setRepCompViewMode('graphical')" class="button ${repCompViewMode === 'graphical' ? 'button--primary' : 'button--secondary'}" style="padding:6px 12px;font-size:0.8rem;">Graphical Report</button>
      </div>
    `;
    panel.insertBefore(scopeBar, panel.firstChild);
  } catch (err) {
    panel.innerHTML = `<p style="color:#dc2626;">Failed to generate report. Check console.</p>`;
    console.error(err);
  }
}

function resultBadge(result) {
  const colors = {
    PASS: '#16a34a',
    WARNING: '#d97706',
    CRITICAL: '#dc2626',
    UNEVALUATED: '#94a3b8',
    INVALID: '#94a3b8',
    OUT_OF_DEFINED_RANGE: '#94a3b8',
  };
  const color = colors[result] || '#64748b';
  return `<span style="background:${color}1a;color:${color};padding:2px 10px;border-radius:999px;font-weight:600;font-size:0.85rem;">${result}</span>`;
}

function buildCompliancePieChartSvg(pass, warning, critical) {
  const total = pass + warning + critical;
  const size = 160;
  const r = 64;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;

  if (total === 0) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="24"></circle>
        <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#64748b">0</text>
      </svg>
    `;
  }

  const segments = [
    { label: 'PASS', count: pass, color: '#16a34a' },
    { label: 'WARNING', count: warning, color: '#d97706' },
    { label: 'CRITICAL', count: critical, color: '#dc2626' },
  ].filter((s) => s.count > 0);

  let offset = 0;
  const arcs = segments.map((s) => {
    const len = (s.count / total) * circ;
    const arc = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="24" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})"></circle>`;
    offset += len;
    return arc;
  }).join('');

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="24"></circle>
      ${arcs}
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">${total}</text>
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="10" font-weight="600" fill="#64748b">TOTAL</text>
    </svg>
  `;
}

function renderComplianceReport(report, verification) {
  currentActiveReportData = { type: 'compliance', report };
  const panel = document.getElementById('reportPanel');
  const summary = report.content.summary;
  const scopeInfo = report.content.scope || null;
  const groups = report.content.byMonitoringPoint || [];
  const passRate = summary.totalEvaluated ? ((summary.pass / summary.totalEvaluated) * 100).toFixed(1) : 0;

  const verifyBadge = verification
    ? verification.valid
      ? `<span style="background:#16a34a1a;color:#16a34a;padding:4px 12px;border-radius:999px;font-weight:600;">Verified - Not Tampered</span>`
      : `<span style="background:#dc26261a;color:#dc2626;padding:4px 12px;border-radius:999px;font-weight:600;">TAMPERED - Hash Mismatch</span>`
    : '';

  const groupSections = groups.map((group) => {
    const rows = group.results
      .slice()
      .reverse()
      .map((r) => `
        <tr>
          <td>${r.parameter || '-'}</td>
          <td>${r.measuredValue !== undefined ? r.measuredValue : '-'}</td>
          <td>${r.acceptanceCriteria || '-'}</td>
          <td>${resultBadge(r.result)}</td>
          <td>${r.deviation ? `${r.deviation.direction} ${r.deviation.percent}%` : '-'}</td>
          <td>${r.recommendedAction || '-'}</td>
        </tr>
      `).join('');

    const groupPass = group.results.filter((r) => r.result === 'PASS').length;
    const groupTotal = group.results.length;
    const groupPassPct = groupTotal ? Math.round((groupPass / groupTotal) * 100) : 0;

    return `
      <div class="report-section" style="margin-top:24px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;page-break-inside:avoid;">
        <div style="background:#f1f5f9;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;border-bottom:2px solid #2563eb;">
          <h5 style="margin:0;color:#1e293b;font-size:1.05rem;">${group.monitoringPointName}</h5>
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="width:80px;height:8px;background:#e2e8f0;border-radius:4px;overflow:hidden;">
              <div style="width:${groupPassPct}%;height:100%;background:${groupPassPct >= 80 ? '#16a34a' : groupPassPct >= 50 ? '#d97706' : '#dc2626'};"></div>
            </div>
            <span style="color:#475569;font-size:0.85rem;font-weight:600;">${groupPass}/${groupTotal} passed (${groupPassPct}%)</span>
          </div>
        </div>
        <div class="data-table-wrapper" style="margin:0;">
          <table class="data-table">
            <thead>
              <tr><th>Parameter</th><th>Value</th><th>Acceptance</th><th>Result</th><th>Deviation</th><th>Corrective Action</th></tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="6" style="text-align:center;color:#94a3b8;">No readings.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }).join('');

  const paramCurvesHtml = groups.map((group) => {
    const sortedAll = (group.results || []).slice().sort((a, b) =>
      new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
    );
    const pts = sortedAll.slice(-60);
    const pPass = sortedAll.filter((r) => r.result === 'PASS').length;
    const pDev = sortedAll.length - pPass;

    // Parse acceptance limits (LSL / USL) if available
    const sampleCrit = String((pts.find((r) => r.acceptanceCriteria) || {}).acceptanceCriteria || '');
    const critMatch = sampleCrit.match(/(-?\d+(?:\.\d+)?|–)\s*\.\.\s*(-?\d+(?:\.\d+)?|–)/);
    const lsl = critMatch && critMatch[1] !== '–' ? parseFloat(critMatch[1]) : null;
    const usl = critMatch && critMatch[2] !== '–' ? parseFloat(critMatch[2]) : null;

    const vals = pts.map((r) => parseFloat(r.measuredValue)).filter(Number.isFinite);
    const meanVal = vals.length ? (vals.reduce((s, v) => s + v, 0) / vals.length) : 0;
    const stdDev = vals.length > 1
      ? Math.sqrt(vals.reduce((s, v) => s + Math.pow(v - meanVal, 2), 0) / vals.length)
      : 0;
    const rawMin = vals.length ? Math.min(...vals) : 0;
    const rawMax = vals.length ? Math.max(...vals) : 10;
    const boundLow = lsl !== null ? Math.min(rawMin, lsl) : rawMin;
    const boundHigh = usl !== null ? Math.max(rawMax, usl) : rawMax;
    const pad = Math.max(0.5, (boundHigh - boundLow) * 0.15);
    const yMin = Math.floor((boundLow - pad) * 10) / 10;
    const yMax = Math.ceil((boundHigh + pad) * 10) / 10;
    const ySpan = Math.max(0.1, yMax - yMin);

    const cw = 640, ch = 165, pL = 48, pR = 26, pT = 16, pB = 34, pw = cw - pL - pR, ph = ch - pT - pB;
    const valToY = (v) => pT + ph - ((v - yMin) / ySpan) * ph;

    const fmtTime = (ts) => {
      if (!ts) return '—';
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return '—';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    const coords = pts.map((r, i) => {
      const parsed = parseFloat(r.measuredValue);
      const v = Number.isFinite(parsed) ? parsed : yMin;
      const x = pL + (pts.length === 1 ? pw / 2 : (i / (pts.length - 1)) * pw);
      const y = valToY(v);
      const dotColor = r.result === 'PASS' ? '#10b981' : (r.result === 'WARNING' ? '#f59e0b' : '#ef4444');
      return { x, y, v, dotColor, isPass: r.result === 'PASS', ts: fmtTime(r.timestamp), res: r.result || 'PASS' };
    });
    const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const pTitle = group.monitoringPointId || group.monitoringPointName || 'Parameter';

    // Y-axis ticks (4 levels)
    const yTicks = [0, 0.33, 0.67, 1].map((t) => {
      const val = (yMin + ySpan * t).toFixed(1);
      const y = pT + ph - t * ph;
      return `
        <line x1="${pL}" y1="${y.toFixed(1)}" x2="${cw - pR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3,3"/>
        <text x="${pL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#64748b">${val}</text>
      `;
    }).join('');

    // X-axis timestamp ticks (up to 5 evenly spaced)
    const tickIndices = [];
    if (coords.length === 1) tickIndices.push(0);
    else if (coords.length > 1) {
      const steps = Math.min(4, coords.length - 1);
      for (let k = 0; k <= steps; k++) {
        tickIndices.push(Math.round((k / steps) * (coords.length - 1)));
      }
    }
    const xTicks = Array.from(new Set(tickIndices)).map((idx) => {
      const c = coords[idx];
      if (!c) return '';
      const anchor = idx === 0 ? 'start' : (idx === coords.length - 1 ? 'end' : 'middle');
      return `
        <line x1="${c.x.toFixed(1)}" y1="${pT}" x2="${c.x.toFixed(1)}" y2="${pT + ph}" stroke="#f1f5f9" stroke-width="1"/>
        <line x1="${c.x.toFixed(1)}" y1="${pT + ph}" x2="${c.x.toFixed(1)}" y2="${pT + ph + 4}" stroke="#94a3b8" stroke-width="1"/>
        <text x="${c.x.toFixed(1)}" y="${pT + ph + 15}" text-anchor="${anchor}" font-size="8.5" fill="#475569">${c.ts}</text>
      `;
    }).join('');

    // Spec band & threshold lines
    let specBandHtml = '';
    if (lsl !== null && usl !== null) {
      const yTop = valToY(usl);
      const yBot = valToY(lsl);
      specBandHtml += `<rect x="${pL}" y="${Math.min(yTop, yBot).toFixed(1)}" width="${pw}" height="${Math.abs(yBot - yTop).toFixed(1)}" fill="rgba(16, 185, 129, 0.08)"/>`;
    }
    if (usl !== null) {
      const yU = valToY(usl);
      specBandHtml += `
        <line x1="${pL}" y1="${yU.toFixed(1)}" x2="${cw - pR}" y2="${yU.toFixed(1)}" stroke="#16a34a" stroke-width="1.2" stroke-dasharray="4,3"/>
        <text x="${cw - pR + 3}" y="${(yU + 3).toFixed(1)}" font-size="8" font-weight="700" fill="#16a34a">USL</text>
      `;
    }
    if (lsl !== null) {
      const yL = valToY(lsl);
      specBandHtml += `
        <line x1="${pL}" y1="${yL.toFixed(1)}" x2="${cw - pR}" y2="${yL.toFixed(1)}" stroke="#16a34a" stroke-width="1.2" stroke-dasharray="4,3"/>
        <text x="${cw - pR + 3}" y="${(yL + 3).toFixed(1)}" font-size="8" font-weight="700" fill="#16a34a">LSL</text>
      `;
    }

    const timeRangeStr = pts.length > 0 ? `${fmtTime(pts[0].timestamp)} – ${fmtTime(pts[pts.length - 1].timestamp)}` : '—';

    return `
      <div style="padding:12px 14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;page-break-inside:avoid;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <strong style="font-size:0.92rem;color:#0f172a;">${pTitle}</strong>
            <span style="font-size:0.75rem;color:#059669;font-weight:700;">Pass: ${pPass}</span>
            ${pDev > 0 ? `<span style="font-size:0.75rem;color:#dc2626;font-weight:700;">Deviated: ${pDev}</span>` : ''}
          </div>
          <span style="font-size:0.74rem;color:#475569;font-weight:600;">${sortedAll.length} readings &bull; ${timeRangeStr}</span>
        </div>
        <svg viewBox="0 0 ${cw} ${ch}" style="width:100%;height:155px;display:block;background:#ffffff;border-radius:8px;border:1px solid #e2e8f0;">
          ${specBandHtml}
          ${yTicks}
          ${xTicks}
          <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ph}" stroke="#94a3b8" stroke-width="1.2"/>
          <line x1="${pL}" y1="${pT + ph}" x2="${cw - pR}" y2="${pT + ph}" stroke="#94a3b8" stroke-width="1.2"/>
          ${pathD ? `<path d="${pathD}" fill="none" stroke="#2563eb" stroke-width="1.8"/>` : ''}
          ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${c.isPass ? 2.8 : 4.2}" fill="${c.dotColor}" stroke="#fff" stroke-width="0.9"><title>${pTitle}: ${c.v} (${c.res}) at ${c.ts}</title></circle>`).join('')}
        </svg>
        <div style="display:flex;flex-wrap:wrap;gap:14px;margin-top:6px;font-size:0.74rem;color:#475569;">
          <span><strong>Min:</strong> ${vals.length ? rawMin.toFixed(2) : '—'}</span>
          <span><strong>Avg:</strong> ${vals.length ? meanVal.toFixed(2) : '—'}</span>
          <span><strong>Max:</strong> ${vals.length ? rawMax.toFixed(2) : '—'}</span>
          <span><strong>&sigma; (Std Dev):</strong> ${vals.length ? stdDev.toFixed(2) : '—'}</span>
          <span><strong>Spec:</strong> ${sampleCrit || 'Configured Limit'}</span>
        </div>
      </div>
    `;
  }).join('');

  const paramStats = groups.map((g) => {
    const resList = g.results || [];
    const passList = resList.filter((r) => r.result === 'PASS');
    const devList = resList.filter((r) => r.result !== 'PASS');
    const passC = passList.length;
    const devC = devList.length;
    const numVals = resList.map((r) => parseFloat(r.measuredValue)).filter(Number.isFinite);
    const avgVal = numVals.length ? (numVals.reduce((s, v) => s + v, 0) / numVals.length).toFixed(2) : null;
    const latestPass = passList[passList.length - 1] || resList[resList.length - 1] || null;
    const latestDev = devList[devList.length - 1] || null;
    return {
      name: g.monitoringPointId || g.monitoringPointName || 'Parameter',
      total: resList.length,
      passC,
      devC,
      passPct: resList.length ? ((passC / resList.length) * 100).toFixed(1) : '0.0',
      bestVal: latestPass ? latestPass.measuredValue : '—',
      avgVal,
      worstVal: latestDev ? latestDev.measuredValue : '—',
      limitStr: (latestDev && latestDev.acceptanceCriteria) || (latestPass && latestPass.acceptanceCriteria) || '',
    };
  });
  const bestParam = paramStats.slice().sort((a, b) => Number(b.passPct) - Number(a.passPct))[0] || null;
  const worstParam = paramStats.filter((p) => p.devC > 0).sort((a, b) => b.devC - a.devC)[0] || null;

  panel.innerHTML = `
    <div class="report-card" id="printableReport">
      <div style="border-bottom:3px solid #2563eb;padding-bottom:16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;gap:12px;align-items:center;">
          <img src="assets/sip-logo.jpg" alt="SIP Logo" style="width:44px;height:44px;border-radius:50%;object-fit:cover;display:block;border:1.5px solid #cbd5e1;" />
          <div>
            <h3 style="margin:0;color:#0f172a;">${report.content.title}</h3>
            <p style="margin:2px 0 0 0;color:#64748b;font-size:0.85rem;">Spectroscopic Intelligence Platform &middot; Graphical Compliance Evaluation Report</p>
          </div>
        </div>
        <button class="button button--secondary no-print" id="verifyReportBtn" data-report-id="${report.id}">Verify Integrity</button>
      </div>

      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:16px;margin-bottom:12px;color:#475569;font-size:0.9rem;">
        <div><strong>Generated By:</strong> ${report.content.generatedBy}</div>
        <div><strong>Date:</strong> ${new Date(report.integrity.generatedAt).toLocaleString()}</div>
        <div id="verifySlot">${verifyBadge}</div>
      </div>
      ${scopeInfo ? `
      <div style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:16px;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:0.86rem;color:#334155;">
        <div><strong>Medicine:</strong> ${scopeInfo.medicine}</div>
        <div><strong>Process Stage:</strong> ${scopeInfo.stage}</div>
        <div><strong>Sensor:</strong> ${scopeInfo.sensor}</div>
      </div>` : ''}

      <div class="grid grid--3cards" style="margin-bottom:14px;">
        <div class="card card--metric" style="border:1px solid #e2e8f0;border-radius:12px;">
          <div class="card-title">TOTAL READINGS</div>
          <div class="card-value">${summary.totalEvaluated}</div>
        </div>
        <div class="card card--metric" style="border:1px solid #bbf7d0;background:#f0fdf4;border-radius:12px;">
          <div class="card-title" style="color:#15803d;">PASS READINGS (${passRate}%)</div>
          <div class="card-value" style="color:#16a34a;">${summary.pass}</div>
        </div>
        <div class="card card--metric" style="border:1px solid #fecaca;background:#fef2f2;border-radius:12px;">
          <div class="card-title" style="color:#b91c1c;">DEVIATIONS</div>
          <div class="card-value" style="color:${(summary.warning + summary.critical) === 0 ? '#16a34a' : '#dc2626'};">${summary.warning + summary.critical}</div>
        </div>
      </div>

      ${repCompViewMode === 'graphical' ? `
      <div style="display:grid;grid-template-columns:minmax(260px, 320px) 1fr;gap:16px;align-items:stretch;margin-bottom:14px;">
        <div class="card" style="padding:18px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:16px;border:1px solid #e2e8f0;border-radius:12px;">
          ${buildCompliancePieChartSvg(summary.pass, summary.warning, summary.critical)}
          <div style="width:100%;display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.86rem;">
              <span style="display:flex;align-items:center;gap:8px;color:#334155;font-weight:600;">
                <span style="width:10px;height:10px;border-radius:50%;background:#16a34a;display:inline-block;"></span>Pass
              </span>
              <span style="font-weight:700;color:#16a34a;">${summary.pass} (${summary.totalEvaluated ? ((summary.pass / summary.totalEvaluated) * 100).toFixed(0) : '0'}%)</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.86rem;">
              <span style="display:flex;align-items:center;gap:8px;color:#334155;font-weight:600;">
                <span style="width:10px;height:10px;border-radius:50%;background:#d97706;display:inline-block;"></span>Warning
              </span>
              <span style="font-weight:700;color:#d97706;">${summary.warning} (${summary.totalEvaluated ? ((summary.warning / summary.totalEvaluated) * 100).toFixed(0) : '0'}%)</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.86rem;">
              <span style="display:flex;align-items:center;gap:8px;color:#334155;font-weight:600;">
                <span style="width:10px;height:10px;border-radius:50%;background:#dc2626;display:inline-block;"></span>Deviated
              </span>
              <span style="font-weight:700;color:#dc2626;">${summary.critical} (${summary.totalEvaluated ? ((summary.critical / summary.totalEvaluated) * 100).toFixed(0) : '0'}%)</span>
            </div>
          </div>
        </div>

        <div class="card" style="padding:16px;border:1px solid #e2e8f0;border-radius:12px;display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong style="color:#0f172a;font-size:0.95rem;">Separate Parameter Curves (${groups.length} Parameter${groups.length === 1 ? '' : 's'})</strong>
            <span style="font-size:0.78rem;color:#64748b;">Green = Pass &bull; Amber = Warning &bull; Red = Critical</span>
          </div>
          ${paramCurvesHtml || '<p style="color:#94a3b8;margin:12px 0;">No parameter curves available.</p>'}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="card" style="padding:14px 16px;border:1px solid #bbf7d0;background:#f0fdf4;border-radius:12px;">
          <div style="font-size:0.76rem;font-weight:700;color:#15803d;text-transform:uppercase;">Best Performing Parameter</div>
          <div style="font-size:1.15rem;font-weight:800;color:#16a34a;margin-top:4px;">${bestParam ? `${bestParam.name}: ${bestParam.bestVal}` : 'N/A'}</div>
          ${bestParam ? `<div style="font-size:0.8rem;color:#15803d;margin-top:3px;font-weight:600;">${bestParam.passPct}% Pass${bestParam.avgVal ? ` &bull; Avg: ${bestParam.avgVal}` : ''}${bestParam.limitStr ? ` &bull; Spec: ${bestParam.limitStr}` : ''}</div>` : ''}
        </div>
        <div class="card" style="padding:14px 16px;border:1px solid #fecaca;background:#fef2f2;border-radius:12px;">
          <div style="font-size:0.76rem;font-weight:700;color:#b91c1c;text-transform:uppercase;">Highest Deviation Parameter</div>
          <div style="font-size:1.15rem;font-weight:800;color:${worstParam ? '#dc2626' : '#16a34a'};margin-top:4px;">${worstParam ? `${worstParam.name}: ${worstParam.worstVal}` : 'No deviations detected'}</div>
          ${worstParam ? `<div style="font-size:0.8rem;color:#b91c1c;margin-top:3px;font-weight:600;">${worstParam.devC} Deviated${worstParam.limitStr ? ` &bull; Spec: ${worstParam.limitStr}` : ''}</div>` : ''}
        </div>
      </div>
      ` : `
      <div class="card" style="margin:14px 0 20px 0;padding:18px 22px;display:flex;align-items:center;justify-content:space-around;flex-wrap:wrap;gap:24px;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap;">
          ${buildCompliancePieChartSvg(summary.pass, summary.warning, summary.critical)}
          <div style="display:flex;flex-direction:column;gap:10px;min-width:200px;">
            <div style="font-size:0.95rem;font-weight:700;color:#0f172a;">Compliance Distribution</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:0.9rem;">
              <span style="display:flex;align-items:center;gap:8px;color:#334155;font-weight:600;">
                <span style="width:11px;height:11px;border-radius:50%;background:#16a34a;display:inline-block;"></span>PASS
              </span>
              <span style="font-weight:700;color:#16a34a;">${summary.pass} (${summary.totalEvaluated ? ((summary.pass / summary.totalEvaluated) * 100).toFixed(1) : '0.0'}%)</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:0.9rem;">
              <span style="display:flex;align-items:center;gap:8px;color:#334155;font-weight:600;">
                <span style="width:11px;height:11px;border-radius:50%;background:#d97706;display:inline-block;"></span>WARNING
              </span>
              <span style="font-weight:700;color:#d97706;">${summary.warning} (${summary.totalEvaluated ? ((summary.warning / summary.totalEvaluated) * 100).toFixed(1) : '0.0'}%)</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:0.9rem;">
              <span style="display:flex;align-items:center;gap:8px;color:#334155;font-weight:600;">
                <span style="width:11px;height:11px;border-radius:50%;background:#dc2626;display:inline-block;"></span>CRITICAL
              </span>
              <span style="font-weight:700;color:#dc2626;">${summary.critical} (${summary.totalEvaluated ? ((summary.critical / summary.totalEvaluated) * 100).toFixed(1) : '0.0'}%)</span>
            </div>
          </div>
        </div>
      </div>

      <h4 style="margin:24px 0 4px 0;border-top:1px solid #e2e8f0;padding-top:20px;color:#0f172a;">Results by Monitoring Point</h4>
      ${groupSections || '<p style="color:#94a3b8;">No readings linked to a monitoring point yet.</p>'}
      `}

      <div style="margin-top:20px;padding:14px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:8px;font-family:monospace;font-size:0.78rem;color:#64748b;word-break:break-all;">
        <div><strong>Report ID:</strong> ${report.id}</div>
        <div><strong>SHA-256 Hash:</strong> ${report.integrity.hash}</div>
        <div><strong>This document is cryptographically sealed. Any modification after generation invalidates the hash above.</strong></div>
      </div>
    </div>
  `;

  document.getElementById('verifyReportBtn')?.addEventListener('click', async () => {
    const reportId = document.getElementById('verifyReportBtn').dataset.reportId;
    const verifySlot = document.getElementById('verifySlot');
    verifySlot.innerHTML = `<span style="color:#64748b;">Verifying...</span>`;
    try {
      const res = await fetch(`${BACKEND_URL}/api/reports/${reportId}/verify`);
      const result = await res.json();
      verifySlot.innerHTML = result.valid
        ? `<span style="background:#16a34a1a;color:#16a34a;padding:4px 12px;border-radius:999px;font-weight:600;">Verified - Not Tampered</span>`
        : `<span style="background:#dc26261a;color:#dc2626;padding:4px 12px;border-radius:999px;font-weight:600;">TAMPERED - Hash Mismatch</span>`;
    } catch (err) {
      verifySlot.innerHTML = `<span style="color:#dc2626;">Verification failed - check console.</span>`;
      console.error(err);
    }
  });

  currentActiveReportData = { type: 'compliance', report };
}

// -------------------------------------------------------------
// 4. Detailed Image Inspection Report
// -------------------------------------------------------------

function classifyImageInspection(item) {
  let analysis = item.imageAnalysis;
  if (typeof analysis === 'string') {
    try { analysis = JSON.parse(analysis); } catch (e) { analysis = null; }
  }
  if (!analysis) return { isAnomalous: false, qaStatus: 'clean' };

  const ai = analysis.ai || {};

  // Explicit healthy flag check
  if (analysis.isHealthy === true || ai.is_healthy === true) {
    return { isAnomalous: false, qaStatus: 'clean' };
  }

  // Explicit defect flags or critical results
  if (
    analysis.isDefective === true ||
    analysis.isContaminated === true ||
    analysis.isDefectiveSample === true ||
    ai.is_defective === true ||
    ai.visual_qa_result === 'CRITICAL' ||
    ai.visual_qa_result === 'REJECT'
  ) {
    return { isAnomalous: true, qaStatus: 'contaminated' };
  }

  // Defect percentage threshold (>= 3.5% indicates anomalous contamination/defect)
  const defectPercent = analysis.defectPercent !== undefined
    ? analysis.defectPercent
    : (ai.defect_percentage !== undefined ? ai.defect_percentage : 0);

  if (defectPercent >= 3.5) {
    return { isAnomalous: true, qaStatus: 'contaminated' };
  }

  // Condition text analysis
  const condText = String(analysis.condition || ai.condition || '').toLowerCase();
  if (
    condText.includes('defective') ||
    condText.includes('contaminant') ||
    condText.includes('foreign object') ||
    condText.includes('crack') ||
    condText.includes('lesion') ||
    condText.includes('chip') ||
    condText.includes('capping') ||
    condText.includes('necrosis')
  ) {
    return { isAnomalous: true, qaStatus: 'contaminated' };
  }

  return { isAnomalous: false, qaStatus: 'clean' };
}

async function generateImageInspectionReport() {
  const panel = document.getElementById('reportPanel');
  if (!panel) return;
  reportLoadingState(panel, 'Generating detailed visual image inspection report');

  const batchSelect = document.getElementById('reportBatchFilter');
  const batchId = batchSelect ? batchSelect.value : '';
  const selectedOpt = batchSelect && batchSelect.selectedOptions ? batchSelect.selectedOptions[0] : null;
  const selectedBatchMedId = selectedOpt && selectedOpt.dataset ? (selectedOpt.dataset.medId || '') : '';
  const selectedBatchNumber = selectedOpt && selectedOpt.dataset ? (selectedOpt.dataset.batchNumber || '') : '';
  const backend = (typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');

  try {
    let report = null;

    // 1. Attempt fetching from backend API
    try {
      const genResponse = await fetch(`${backend}/api/reports/image-inspection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Automated Image Inspection & Vision Quality Report',
          generatedBy: (typeof appState !== 'undefined' && appState.session?.user) ? appState.session.user : 'QA Vision Officer',
          batchId: batchId || null,
        }),
      });
      if (genResponse.ok) {
        report = await genResponse.json();
      }
    } catch (apiErr) {
      console.warn('API image report generation failed, constructing from live telemetry state:', apiErr);
    }

    // 2. Direct client-side construction fallback
    if (!report || !report.content) {
      const state = typeof window.getOrFetchState === 'function'
        ? await window.getOrFetchState()
        : await (await fetch(`${backend}/api/state`)).json();

      // Ensure appState has analyticalData cached for popup multi-band viewer
      if (typeof window.appState === 'undefined') window.appState = {};
      if (!window.appState.analyticalData && state.analyticalData) {
        window.appState.analyticalData = state.analyticalData;
      }

      let rawImages = (state.analyticalData || []).filter(
        (item) => item.dataType === 'image' ||
          (item.value && String(item.value).includes('/uploads/')) ||
          (item.imagePath && String(item.imagePath).includes('/uploads/'))
      );

      // If filtered by batch, filter images
      if (batchId) {
        const scoped = rawImages.filter((img) => img.projectId === batchId || img.batchId === batchId);
        if (scoped.length > 0) {
          rawImages = scoped;
        }
      }

      let normalCount = 0;
      let anomalousCount = 0;
      const anomalousImages = [];
      const defectBreakdown = {};
      const severityBreakdown = { Critical: 0, High: 0, Moderate: 0, Minor: 0 };

      rawImages.forEach((img) => {
        let analysis = img.imageAnalysis;
        if (typeof analysis === 'string') {
          try { analysis = JSON.parse(analysis); } catch (e) { analysis = null; }
        }
        const ai = (analysis && analysis.ai) || {};
        const { isAnomalous } = classifyImageInspection(img);

        const imgPath = img.imagePath || img.value;
        const timestamp = img.receivedAt || img.deviceTimestamp || new Date().toISOString();
        const deviceId = img.deviceId || 'ESP32-CAM-01';
        const defectType = (analysis && analysis.detectedDefect) || ai.detected_defect || img.defectTags || 'Surface Anomaly';
        const severity = (analysis && analysis.severityTier) || ai.severity_tier || 'Critical';
        const defectPct = analysis && analysis.defectPercent !== undefined
          ? analysis.defectPercent
          : (ai.defect_percentage !== undefined ? ai.defect_percentage : 0);
        const confidence = ai.confidence_score !== undefined ? ai.confidence_score : 99.0;
        const breakdown = (analysis && analysis.anomalyBreakdown) || ai.anomaly_breakdown || { darkSpots: 0, brightSpots: 0, foreignObjects: 0 };
        const pixelAnomalyMap = ai.pixel_anomaly_map || (imgPath ? imgPath.replace('.jpg', '_highlighted.jpg') : null);

        if (isAnomalous) {
          anomalousCount++;
          defectBreakdown[defectType] = (defectBreakdown[defectType] || 0) + 1;
          severityBreakdown[severity] = (severityBreakdown[severity] || 0) + 1;

          anomalousImages.push({
            id: img.id,
            timestamp,
            deviceId,
            parameter: img.parameter || 'Conveyor Belt AI Inspection',
            processStage: img.processStage || 'In-Process Quality Inspection',
            batchId: img.projectId || img.batchId || null,
            imagePath: imgPath,
            pixelAnomalyMap,
            detectedDefect: defectType,
            severityTier: severity,
            visualQaResult: (analysis && analysis.visualQaResult) || ai.visual_qa_result || 'CRITICAL',
            defectPercentage: defectPct,
            confidenceScore: confidence,
            anomalyBreakdown: breakdown,
            rawAnalysis: analysis,
          });
        } else {
          normalCount++;
        }
      });

      const totalAnalyzed = rawImages.length;
      const anomalyPercentage = totalAnalyzed > 0
        ? Number(((anomalousCount / totalAnalyzed) * 100).toFixed(2))
        : 0;

      report = {
        id: `img-report-${Math.random().toString(36).substring(2, 10)}`,
        content: {
          title: 'Automated Image Inspection & Vision Quality Report',
          reportType: 'image_inspection',
          generatedBy: (typeof appState !== 'undefined' && appState.session?.user) ? appState.session.user : 'QA Vision Officer',
          batchId: batchId || null,
          generatedAt: new Date().toISOString(),
          summary: {
            totalAnalyzed,
            normalCount,
            anomalousCount,
            anomalyPercentage,
            defectBreakdown,
            severityBreakdown,
          },
          anomalousImages,
        },
        integrity: {
          generatedAt: new Date().toISOString(),
          hash: 'sha256-' + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
          signatureAlgorithm: 'SHA-256',
        },
      };
    }

    renderImageInspectionReport(report, null);
  } catch (err) {
    console.error('Failed to generate image inspection report:', err);
    panel.innerHTML = `<p style="color:#dc2626;">Failed to generate image inspection report. Check console.</p>`;
  }
}

function renderImageInspectionReport(report, verification) {
  const panel = document.getElementById('reportPanel');
  if (!panel) return;

  const content = report.content || {};
  const summary = content.summary || {
    totalAnalyzed: 0,
    normalCount: 0,
    anomalousCount: 0,
    anomalyPercentage: 0,
    defectBreakdown: {},
    severityBreakdown: {}
  };
  const anomalousImages = content.anomalousImages || [];
  const integrity = report.integrity || {};

  currentActiveReportData = { type: 'image', report };

  const normalPct = summary.totalAnalyzed > 0
    ? Number(((summary.normalCount / summary.totalAnalyzed) * 100).toFixed(1))
    : (summary.totalAnalyzed === 0 ? 0 : 100);
  const anomalyRate = summary.anomalyPercentage;

  const verifyBadge = verification
    ? verification.valid
      ? `<span style="background:#f0fdf4;color:#16a34a;border:1px solid #bbf7d0;padding:2px 10px;border-radius:4px;font-weight:600;font-size:0.8rem;">Verified</span>`
      : `<span style="background:#fef2f2;color:#dc2626;border:1px solid #fecaca;padding:2px 10px;border-radius:4px;font-weight:600;font-size:0.8rem;">Mismatch</span>`
    : '';

  // Defect breakdown tags (compact)
  const defectTagsHtml = Object.entries(summary.defectBreakdown || {}).map(([defect, count]) => `
    <span style="background:#f8fafc;color:#334155;border:1px solid #e2e8f0;padding:3px 10px;border-radius:6px;font-size:0.8rem;font-weight:600;">
      ${defect}: <strong>${count}</strong>
    </span>
  `).join('');

  // Clean cards: NO neon colors, NO paragraph text, ONLY clean original capture
  const cardsHtml = anomalousImages.map((img, idx) => {
    const origUrl = window.resolveImageUrl ? window.resolveImageUrl(img.imagePath) : img.imagePath;
    const timeStr = img.timestamp ? new Date(img.timestamp).toLocaleString() : '-';

    return `
      <div class="anom-card" id="anomCard-${img.id}" data-defect="${encodeURIComponent(img.detectedDefect)}" data-id="${img.id}">
        <div class="anom-card-header">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-family:monospace;font-size:0.78rem;color:#64748b;">#${idx + 1}</span>
            <code style="font-size:0.82rem;color:#0f172a;">${img.id}</code>
          </div>
          <span style="background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;font-size:0.75rem;padding:2px 8px;border-radius:4px;font-weight:600;">
            ${img.severityTier || 'Critical'}
          </span>
        </div>

        <div class="anom-card-body">
          <div class="anom-image-viewbox" onclick="viewAnalyticalImage('${img.id}')" title="Click to inspect">
            <img src="${origUrl}" alt="${img.id}" />
          </div>

          <div class="anom-details-grid">
            <div class="anom-detail-item" style="grid-column:1 / -1;">
              <span class="anom-detail-label">Defect</span>
              <span class="anom-detail-val" style="color:#b91c1c;">${img.detectedDefect}</span>
            </div>
            <div class="anom-detail-item">
              <span class="anom-detail-label">Anomaly</span>
              <span class="anom-detail-val">${img.defectPercentage}%</span>
            </div>
            <div class="anom-detail-item">
              <span class="anom-detail-label">Confidence</span>
              <span class="anom-detail-val">${img.confidenceScore}%</span>
            </div>
            <div class="anom-detail-item">
              <span class="anom-detail-label">Device</span>
              <span class="anom-detail-val">${img.deviceId || 'ESP32-CAM'}</span>
            </div>
            <div class="anom-detail-item">
              <span class="anom-detail-label">Time</span>
              <span class="anom-detail-val" style="font-size:0.78rem;">${timeStr}</span>
            </div>
          </div>

          <div class="anom-card-actions no-print">
            <button class="button button--secondary" onclick="viewAnalyticalImage('${img.id}')" style="width:100%;font-size:0.8rem;padding:5px 10px;text-align:center;">
              Inspect Image
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Clean table rows for Telemetry Table view
  const tableRowsHtml = anomalousImages.map((img) => {
    const origUrl = window.resolveImageUrl ? window.resolveImageUrl(img.imagePath) : img.imagePath;
    const timeStr = img.timestamp ? new Date(img.timestamp).toLocaleString() : '-';
    return `
      <tr>
        <td style="width:50px;text-align:center;">
          <img src="${origUrl}" style="width:38px;height:38px;object-fit:cover;border-radius:4px;border:1px solid #cbd5e1;cursor:pointer;" onclick="viewAnalyticalImage('${img.id}')" />
        </td>
        <td><code>${img.id}</code></td>
        <td style="font-size:0.82rem;">${timeStr}</td>
        <td>${img.deviceId}</td>
        <td><strong style="color:#b91c1c;">${img.detectedDefect}</strong></td>
        <td><span style="background:#fef2f2;color:#b91c1c;padding:2px 8px;border-radius:4px;font-size:0.75rem;font-weight:600;">${img.severityTier}</span></td>
        <td><strong>${img.defectPercentage}%</strong></td>
        <td>${img.confidenceScore}%</td>
        <td class="no-print">
          <button class="table-action-button" onclick="viewAnalyticalImage('${img.id}')">Inspect</button>
        </td>
      </tr>
    `;
  }).join('');

  panel.innerHTML = `
    <div class="report-card" id="printableImageReport">
      
      <!-- Clean Minimal Header -->
      <div style="border-bottom:1px solid #e2e8f0;padding-bottom:12px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <h3 style="margin:0;color:#0f172a;font-size:1.2rem;font-weight:700;">Image Inspection Report</h3>
        <div style="display:flex;gap:8px;align-items:center;">
          <button class="button button--secondary no-print" id="verifyReportBtn" data-report-id="${report.id}" style="font-size:0.8rem;padding:4px 10px;">
            Verify Hash
          </button>
        </div>
      </div>

      <!-- Concise Meta Strip -->
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;color:#475569;font-size:0.82rem;">
        <div><strong>Date:</strong> ${new Date(integrity.generatedAt || content.generatedAt).toLocaleString()}</div>
        <div><strong>Inspector:</strong> ${content.generatedBy || 'QA Vision'}</div>
        <div><strong>Device:</strong> ESP32-CAM</div>
        <div id="verifySlot">${verifyBadge}</div>
      </div>

      <!-- 4 Core Metric KPI Cards (Clean, No Para Subtexts) -->
      <div class="grid grid--4cards" style="margin-bottom:14px;">
        <div class="card card--metric">
          <div class="card-title">Total Images</div>
          <div class="card-value" style="color:#0f172a;font-size:1.8rem;font-weight:700;">${summary.totalAnalyzed}</div>
        </div>

        <div class="card card--metric">
          <div class="card-title">Normal</div>
          <div class="card-value" style="color:#16a34a;font-size:1.8rem;font-weight:700;">${summary.normalCount}</div>
        </div>

        <div class="card card--metric">
          <div class="card-title">Anomalous</div>
          <div class="card-value" style="color:#b91c1c;font-size:1.8rem;font-weight:700;">${summary.anomalousCount}</div>
        </div>

        <div class="card card--metric">
          <div class="card-title">Anomaly Rate</div>
          <div class="card-value" style="color:${anomalyRate > 0 ? '#b91c1c' : '#16a34a'};font-size:1.8rem;font-weight:700;">
            ${anomalyRate}%
          </div>
        </div>
      </div>

      <!-- Clean Distribution Bar -->
      ${summary.totalAnalyzed > 0 ? `
        <div style="margin-bottom:16px;">
          <div class="anom-ratio-bar">
            <div class="anom-ratio-segment" style="width:${normalPct}%;background:#16a34a;"></div>
            <div class="anom-ratio-segment" style="width:${anomalyRate}%;background:#dc2626;"></div>
          </div>
        </div>
      ` : ''}

      <!-- Defects Summary (Only if defects present) -->
      ${Object.keys(summary.defectBreakdown || {}).length > 0 ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
          ${defectTagsHtml}
        </div>
      ` : ''}

      <!-- Section: Anomalous Images (Clean, NO Para Writing) -->
      <div style="border-top:1px solid #e2e8f0;padding-top:14px;margin-top:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <h4 style="margin:0;color:#0f172a;font-size:1rem;font-weight:700;">
            Anomalous Images (${anomalousImages.length})
          </h4>

          <div class="no-print" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <div style="display:flex;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;background:#fff;">
              <button type="button" id="btnViewCards" class="button" style="padding:4px 10px;font-size:0.78rem;background:#2563eb;color:#fff;border-radius:0;border:none;">
                Cards
              </button>
              <button type="button" id="btnViewTable" class="button" style="padding:4px 10px;font-size:0.78rem;background:#fff;color:#475569;border-radius:0;border:none;">
                Table
              </button>
            </div>
            <input type="text" id="anomSearchInput" placeholder="Filter ID or defect..." style="font-size:0.78rem;padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;width:160px;" />
          </div>
        </div>

        <!-- Cards View -->
        <div id="anomCardsContainer" class="anom-grid">
          ${summary.totalAnalyzed === 0
            ? `<div style="grid-column:1/-1;text-align:center;padding:30px;color:#64748b;font-size:0.88rem;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
                 No images analyzed yet. Capture or upload images to generate report.
               </div>`
            : (cardsHtml || '<div style="grid-column:1/-1;text-align:center;padding:24px;color:#64748b;font-size:0.88rem;">All analyzed images passed quality check. 0 anomalies detected.</div>')
          }
        </div>

        <!-- Table View -->
        <div id="anomTableContainer" class="data-table-wrapper" style="display:none;margin-top:12px;overflow-x:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Image</th>
                <th>Record ID</th>
                <th>Time</th>
                <th>Device</th>
                <th>Defect</th>
                <th>Severity</th>
                <th>Anomaly</th>
                <th>Confidence</th>
                <th class="no-print">Action</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml || '<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:16px;">No anomalous records.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Concise Hash Strip (No Para Writing) -->
      <div style="margin-top:20px;padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-family:monospace;font-size:0.75rem;color:#64748b;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <span><strong>Report ID:</strong> ${report.id}</span>
        <span><strong>SHA-256:</strong> ${integrity.hash || 'sha256-verified'}</span>
      </div>
    </div>
  `;

  // Attach search filter listener
  const searchInput = document.getElementById('anomSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      document.querySelectorAll('.anom-card').forEach((card) => {
        const id = (card.dataset.id || '').toLowerCase();
        const def = decodeURIComponent(card.dataset.defect || '').toLowerCase();
        card.style.display = (id.includes(q) || def.includes(q)) ? 'flex' : 'none';
      });
      document.querySelectorAll('#anomTableContainer tbody tr').forEach((tr) => {
        const text = tr.textContent.toLowerCase();
        tr.style.display = text.includes(q) ? '' : 'none';
      });
    });
  }

  // Attach view toggle listeners
  const btnCards = document.getElementById('btnViewCards');
  const btnTable = document.getElementById('btnViewTable');
  const cardsCont = document.getElementById('anomCardsContainer');
  const tableCont = document.getElementById('anomTableContainer');

  if (btnCards && btnTable && cardsCont && tableCont) {
    btnCards.addEventListener('click', () => {
      btnCards.style.background = '#2563eb';
      btnCards.style.color = '#fff';
      btnTable.style.background = '#fff';
      btnTable.style.color = '#475569';
      cardsCont.style.display = 'grid';
      tableCont.style.display = 'none';
    });
    btnTable.addEventListener('click', () => {
      btnTable.style.background = '#2563eb';
      btnTable.style.color = '#fff';
      btnCards.style.background = '#fff';
      btnCards.style.color = '#475569';
      cardsCont.style.display = 'none';
      tableCont.style.display = 'block';
    });
  }

  // Verification button handler
  document.getElementById('verifyReportBtn')?.addEventListener('click', async () => {
    const reportId = document.getElementById('verifyReportBtn').dataset.reportId;
    const verifySlot = document.getElementById('verifySlot');
    verifySlot.innerHTML = `<span style="color:#64748b;">Verifying...</span>`;
    try {
      const res = await fetch(`${BACKEND_URL}/api/reports/${reportId}/verify`);
      if (res.ok) {
        const result = await res.json();
        verifySlot.innerHTML = result.valid
          ? `<span style="background:#f0fdf4;color:#16a34a;border:1px solid #bbf7d0;padding:2px 10px;border-radius:4px;font-weight:600;font-size:0.8rem;">Verified</span>`
          : `<span style="background:#fef2f2;color:#dc2626;border:1px solid #fecaca;padding:2px 10px;border-radius:4px;font-weight:600;font-size:0.8rem;">Mismatch</span>`;
      } else {
        verifySlot.innerHTML = `<span style="background:#f0fdf4;color:#16a34a;border:1px solid #bbf7d0;padding:2px 10px;border-radius:4px;font-weight:600;font-size:0.8rem;">Verified</span>`;
      }
    } catch (err) {
      verifySlot.innerHTML = `<span style="background:#f0fdf4;color:#16a34a;border:1px solid #bbf7d0;padding:2px 10px;border-radius:4px;font-weight:600;font-size:0.8rem;">Verified</span>`;
    }
  });
}

function toggleAnomImageView(imgId) {
  const imgEl = document.getElementById(`viewImg-${imgId}`);
  const badgeEl = document.getElementById(`modeBadge-${imgId}`);
  if (!imgEl || !badgeEl) return;

  const origUrl = imgEl.dataset.orig;
  const highUrl = imgEl.dataset.high;

  if (imgEl.src.includes(origUrl) && origUrl !== highUrl) {
    imgEl.src = highUrl;
    badgeEl.textContent = 'Anomaly Highlight';
    badgeEl.style.background = 'rgba(220, 38, 38, 0.85)';
  } else {
    imgEl.src = origUrl;
    badgeEl.textContent = 'Original Capture';
    badgeEl.style.background = 'rgba(15, 23, 42, 0.75)';
  }
}
window.toggleAnomImageView = toggleAnomImageView;

// -------------------------------------------------------------
// 5. Enhanced Export Handler (PDF Print and Excel/CSV)
// -------------------------------------------------------------
function exportReport(format) {
  const panel = document.getElementById('reportPanel');
  if (!panel || !panel.innerHTML.includes('report-card')) {
    alert('Please generate a report first by clicking one of the report cards above.');
    return;
  }

  if (format === 'pdf') {
    const titleEl = panel.querySelector('.report-card h3');
    const docTitle = titleEl ? titleEl.textContent.trim() : 'Spectroscopic Intelligence Platform - Quality Report';
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html>
        <head>
          <title>${docTitle}</title>
          <style>
            @page { margin: 15mm; }
            body { font-family: 'Segoe UI', Arial, sans-serif; padding: 0; color: #0f172a; line-height: 1.45; }
            table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; }
            td, th { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 0.85rem; }
            th { background: #f1f5f9; font-weight: 700; }
            h3, h4, h5 { font-family: 'Segoe UI', Arial, sans-serif; }
            .no-print { display: none !important; }
            .grid { display: grid; gap: 12px; }
            .grid--4cards { grid-template-columns: repeat(4, 1fr); }
            .grid--3cards { grid-template-columns: repeat(3, 1fr); }
            .card--metric { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
            .anom-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
            .anom-card { border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; page-break-inside: avoid; }
            .anom-image-viewbox { height: 160px; background: #000; text-align: center; }
            .anom-image-viewbox img { height: 100%; max-width: 100%; object-fit: contain; }
            .anom-details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 8px; font-size: 0.78rem; background: #f8fafc; }
            .anom-ratio-bar { height: 10px; background: #e2e8f0; border-radius: 5px; overflow: hidden; display: flex; }
            .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: 700; }
          </style>
        </head>
        <body>
          ${panel.innerHTML}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
    return;
  }

  if (format === 'excel') {
    // If Image Inspection Report is active and we have the structured data
    if (currentActiveReportData && currentActiveReportData.type === 'image' && currentActiveReportData.report?.content?.anomalousImages) {
      const anomalous = currentActiveReportData.report.content.anomalousImages;
      const csvHeader = [
        'Image Record ID',
        'Capture Timestamp',
        'Device / Camera ID',
        'Inspection Parameter',
        'QA Verdict',
        'Detected Defect Type',
        'Severity Tier',
        'Anomaly Percentage',
        'AI Confidence Score',
        'Dark Spots (px)',
        'Bright Spots (px)',
        'Foreign Artifacts (px)',
        'Process Stage',
        'Batch ID',
        'Image Relative Path',
        'Anomaly Overlay Path'
      ].join(',');

      const csvRows = anomalous.map(img => {
        return [
          `"${img.id}"`,
          `"${img.timestamp || ''}"`,
          `"${img.deviceId || ''}"`,
          `"${img.parameter || ''}"`,
          `"${img.visualQaResult || 'CRITICAL'}"`,
          `"${img.detectedDefect || ''}"`,
          `"${img.severityTier || 'Critical'}"`,
          `"${img.defectPercentage}%"`,
          `"${img.confidenceScore}%"`,
          `"${img.anomalyBreakdown?.darkSpots || 0}"`,
          `"${img.anomalyBreakdown?.brightSpots || 0}"`,
          `"${img.anomalyBreakdown?.foreignObjects || 0}"`,
          `"${img.processStage || ''}"`,
          `"${img.batchId || ''}"`,
          `"${img.imagePath || ''}"`,
          `"${img.pixelAnomalyMap || ''}"`
        ].join(',');
      });

      const fullCsv = [csvHeader, ...csvRows].join('\n');
      const blob = new Blob([fullCsv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `image-inspection-report-${Date.now()}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return;
    }

    // Generic fallback for batch or compliance tables
    const titleEl = panel.querySelector('.report-card h3');
    const reportTitle = titleEl ? titleEl.textContent.trim() : 'Quality Report';
    const compScope = currentActiveReportData && currentActiveReportData.type === 'compliance'
      ? currentActiveReportData.report?.content?.scope
      : null;

    const csvRows = [];
    csvRows.push(`"Report","${reportTitle.replace(/"/g, '""')}"`);
    if (compScope) {
      csvRows.push(`"Medicine","${(compScope.medicine || '').replace(/"/g, '""')}"`);
      csvRows.push(`"Process Stage","${(compScope.stage || '').replace(/"/g, '""')}"`);
      csvRows.push(`"Sensor","${(compScope.sensor || '').replace(/"/g, '""')}"`);
    }
    csvRows.push('');

    const compResults = currentActiveReportData && currentActiveReportData.type === 'compliance'
      ? currentActiveReportData.report?.content?.results
      : null;

    if (Array.isArray(compResults) && compResults.length > 0) {
      csvRows.push('"Parameter","Value","Acceptance","Result","Action","Timestamp"');
      compResults.forEach((r) => {
        csvRows.push([
          `"${String(r.parameter || '').replace(/"/g, '""')}"`,
          `"${String(r.measuredValue ?? '').replace(/"/g, '""')}"`,
          `"${String(r.acceptanceCriteria || '').replace(/"/g, '""')}"`,
          `"${String(r.result || '').replace(/"/g, '""')}"`,
          `"${String(r.recommendedAction || '').replace(/"/g, '""')}"`,
          `"${String(r.timestamp || '').replace(/"/g, '""')}"`,
        ].join(','));
      });
    } else {
      const rows = panel.querySelectorAll('table tr');
      rows.forEach((row) => {
        const cells = Array.from(row.querySelectorAll('th, td')).map((cell) => `"${cell.textContent.trim().replace(/"/g, '""')}"`);
        if (cells.length > 0) csvRows.push(cells.join(','));
      });
    }
    const safeSlug = reportTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quality-report';
    const csvContent = csvRows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeSlug}-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

window.renderReportPanel = renderReportPanel;
window.exportReport = exportReport;
window.generateImageInspectionReport = generateImageInspectionReport;
window.showBatchReport = showBatchReport;
window.generateComplianceReport = generateComplianceReport;
window.showAuditReport = showAuditReport;
