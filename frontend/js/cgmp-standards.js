/**
 * cgmp-standards.js (v2.0 — Real Deviations & Compliance Protocols Hub)
 * Wired directly to Medicines, Process Flows, Process Steps, Sensors, and Regulatory Rules.
 */

(function () {
  let dpState = {
    medicines: [],
    flows: [],
    sensors: [],
    rules: [],
    deviations: [],
  };

  function dpEsc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getApiBase() {
    if (typeof window !== 'undefined' && window.BACKEND_URL) return window.BACKEND_URL;
    if (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) return BACKEND_URL;
    return '';
  }

  window.switchDpTab = function switchDpTab(tab) {
    const devPanel = document.getElementById('dpTabDeviations');
    const protoPanel = document.getElementById('dpTabProtocols');
    const devBtn = document.getElementById('dpTabBtnDeviations');
    const protoBtn = document.getElementById('dpTabBtnProtocols');
    if (tab === 'protocols') {
      devPanel?.classList.add('hidden');
      protoPanel?.classList.remove('hidden');
      devBtn?.classList.remove('active');
      protoBtn?.classList.add('active');
    } else {
      protoPanel?.classList.add('hidden');
      devPanel?.classList.remove('hidden');
      protoBtn?.classList.remove('active');
      devBtn?.classList.add('active');
    }
  };

  window.loadRealDeviationsHub = async function loadRealDeviationsHub() {
    const base = getApiBase();
    const [meds, flows, sensors, state, devs] = await Promise.all([
      fetch(`${base}/api/medicines`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${base}/api/process-flows`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${base}/api/sensor-master`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      typeof window.getOrFetchState === 'function'
        ? window.getOrFetchState()
        : fetch(`${base}/api/state`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`${base}/api/cgmp/deviations`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);

    dpState.medicines = Array.isArray(meds) ? meds : [];
    dpState.flows = Array.isArray(flows) ? flows : [];
    dpState.sensors = Array.isArray(sensors) ? sensors : [];
    dpState.rules = Array.isArray(state?.regulatoryRules) ? state.regulatoryRules : [];
    dpState.deviations = Array.isArray(devs) ? devs : [];

    renderDpDashboard();
  };

  function renderDpDashboard() {
    const activeProtocols = dpState.rules.filter((r) => r.status !== 'Inactive');
    const rows = [];
    let stepIssues = 0;
    let sensorAlerts = 0;

    // 1. Auto-detect discrepancies from real Process Flows & Steps
    dpState.flows.forEach((flow) => {
      const med = dpState.medicines.find((m) => m.id === flow.medicinePk);
      const medLabel = med ? `${med.medicineName} (${med.medicineId})` : 'Medicine';
      (flow.steps || []).forEach((st) => {
        const loc = [st.manufacturingLine, st.stationLocation].filter(Boolean).join(' • ') || '—';
        if (st.qualityResult === 'Fail') {
          stepIssues++;
          rows.push({
            source: `${medLabel} — ${flow.flowName}`,
            stepLoc: `Step ${st.stepOrder}: ${st.stepName} (${loc})`,
            issue: 'Quality Check marked Fail',
            severity: 'Critical',
            status: 'Open',
            actionHtml: `<button type="button" class="button button--secondary btn-xs" onclick="window.location.href='manufacturing-process.html'">Inspect</button>`,
          });
        } else if (!st.manualApproved && (st.integratedSensorIds || []).length > 0) {
          stepIssues++;
          rows.push({
            source: `${medLabel} — ${flow.flowName}`,
            stepLoc: `Step ${st.stepOrder}: ${st.stepName} (${loc})`,
            issue: 'Sensors attached — awaiting Manual Approval',
            severity: 'Minor',
            status: 'Pending',
            actionHtml: `<button type="button" class="button button--secondary btn-xs" onclick="window.location.href='manufacturing-process.html'">Approve</button>`,
          });
        }
      });
    });

    // 2. Auto-detect sensor connection errors or out-of-limit readings
    dpState.sensors.forEach((s) => {
      const val = s.lastReadingValue !== null && s.lastReadingValue !== undefined && s.lastReadingValue !== '' ? Number(s.lastReadingValue) : null;
      const p0 = (s.parameters || [])[0];
      const outMin = val !== null && p0?.minLimit !== null && p0?.minLimit !== undefined && val < Number(p0.minLimit);
      const outMax = val !== null && p0?.maxLimit !== null && p0?.maxLimit !== undefined && val > Number(p0.maxLimit);

      if (s.connectionStatus === 'Error' || s.connectionStatus === 'Disconnected') {
        sensorAlerts++;
        rows.push({
          source: `Sensor: ${s.sensorName} (${s.sensorCode})`,
          stepLoc: [s.manufacturingLine, s.processStage].filter(Boolean).join(' • ') || '—',
          issue: s.lastError || `Connection ${s.connectionStatus}`,
          severity: 'Major',
          status: 'Open',
          actionHtml: `<button type="button" class="button button--secondary btn-xs" onclick="window.location.href='sensors.html'">Check</button>`,
        });
      } else if (outMin || outMax) {
        sensorAlerts++;
        rows.push({
          source: `Sensor: ${s.sensorName} (${s.sensorCode})`,
          stepLoc: [s.manufacturingLine, s.processStage].filter(Boolean).join(' • ') || '—',
          issue: `Reading ${val} out of limit [${p0?.minLimit ?? '–'}..${p0?.maxLimit ?? '–'}]`,
          severity: 'Critical',
          status: 'Open',
          actionHtml: `<button type="button" class="button button--secondary btn-xs" onclick="window.location.href='compliance.html'">Review</button>`,
        });
      }
    });

    // 3. Logged deviations from database
    let openManualDevs = 0;
    dpState.deviations.forEach((d) => {
      if (d.status !== 'CLOSED' && d.status !== 'Closed') openManualDevs++;
      rows.push({
        source: d.batchId || d.title || 'Logged Deviation',
        stepLoc: d.processStage || d.parameter || '—',
        issue: d.title || d.description || 'Deviation',
        severity: d.severity || 'Major',
        status: d.status || 'OPEN',
        actionHtml: d.status === 'CLOSED'
          ? `<span style="color:#16a34a;font-size:0.8rem;font-weight:600;">Closed</span>`
          : `<button type="button" class="button button--primary btn-xs" onclick="closeDpDeviation('${dpEsc(d.id)}')">Close</button>`,
      });
    });

    document.getElementById('dpActiveProtocols').textContent = String(activeProtocols.length);
    document.getElementById('dpOpenDeviations').textContent = String(openManualDevs + sensorAlerts);
    document.getElementById('dpStepIssues').textContent = String(stepIssues);
    document.getElementById('dpSensorAlerts').textContent = String(sensorAlerts);

    const devBody = document.getElementById('dpDeviationsBody');
    if (devBody) {
      devBody.innerHTML = rows.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:20px;">No process or sensor deviations detected.</td></tr>`
        : rows.map((r) => {
            const sevColor = r.severity === 'Critical' || r.severity === 'CRITICAL' ? '#dc2626' : r.severity === 'Major' || r.severity === 'MAJOR' ? '#d97706' : '#2563eb';
            return `
              <tr>
                <td><strong>${dpEsc(r.source)}</strong></td>
                <td>${dpEsc(r.stepLoc)}</td>
                <td>${dpEsc(r.issue)}</td>
                <td><span style="color:${sevColor};font-weight:600;font-size:0.82rem;">${dpEsc(r.severity)}</span></td>
                <td>${dpEsc(r.status)}</td>
                <td>${r.actionHtml}</td>
              </tr>`;
          }).join('');
    }

    const protoBody = document.getElementById('dpProtocolsBody');
    if (protoBody) {
      protoBody.innerHTML = dpState.rules.length === 0
        ? `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:20px;">No compliance protocols configured yet.</td></tr>`
        : dpState.rules.map((r) => {
            const flow = dpState.flows.find((f) => f.id === r.flowId);
            const stColor = r.status === 'Inactive' ? '#64748b' : '#16a34a';
            return `
              <tr>
                <td><strong>${dpEsc(r.name)}</strong>${r.protocolCode ? ` <span style="color:#64748b;font-size:0.8rem;">(${dpEsc(r.protocolCode)})</span>` : ''}</td>
                <td>${dpEsc(r.applicableLocations || 'All Locations')}</td>
                <td>${flow ? dpEsc(flow.flowName) : 'All Flows'}</td>
                <td>${dpEsc(r.severity || 'Major')}</td>
                <td><span style="color:${stColor};font-weight:600;">${dpEsc(r.status || 'Active')}</span></td>
              </tr>`;
          }).join('');
    }
  }

  window.openLogDeviationModal = function openLogDeviationModal() {
    const backdrop = document.getElementById('cgmpModalBackdrop');
    const panel = document.getElementById('cgmpModalPanel');
    if (!backdrop || !panel) return;

    const flowOpts = [`<option value="">-- Select Process Flow --</option>`]
      .concat(dpState.flows.map((f) => `<option value="${dpEsc(f.flowName)}">${dpEsc(f.flowName)}</option>`))
      .join('');

    panel.innerHTML = `
      <div class="modal-header">
        <h3>Log Deviation</h3>
        <button type="button" class="modal-close" onclick="closeDpModal()">&times;</button>
      </div>
      <div class="modal-body">
        <form id="dpDevForm" class="panel-form" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="form-group">
            <label>Medicine / Batch *</label>
            <input id="dpDevBatch" type="text" placeholder="e.g. DOLO-500" required />
          </div>
          <div class="form-group">
            <label>Process Flow / Stage</label>
            <select id="dpDevStage">${flowOpts}</select>
          </div>
          <div class="form-group" style="grid-column:1/-1;">
            <label>Deviation Title *</label>
            <input id="dpDevTitle" type="text" placeholder="e.g. Granulation temperature exceeded limit" required />
          </div>
          <div class="form-group">
            <label>Severity</label>
            <select id="dpDevSeverity">
              <option value="MINOR">Minor</option>
              <option value="MAJOR" selected>Major</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>
          <div class="form-group">
            <label>CAPA Action</label>
            <input id="dpDevCapa" type="text" placeholder="e.g. Recalibrate sensor & retest" />
          </div>
        </form>
      </div>
      <div class="modal-footer">
        <button type="button" class="button button--secondary" onclick="closeDpModal()">Cancel</button>
        <button type="button" class="button button--primary" onclick="submitDpDeviation()">Save Deviation</button>
      </div>
    `;
    backdrop.classList.remove('hidden');
    panel.classList.remove('hidden');
  };

  window.closeDpModal = function closeDpModal() {
    document.getElementById('cgmpModalBackdrop')?.classList.add('hidden');
    document.getElementById('cgmpModalPanel')?.classList.add('hidden');
  };

  window.submitDpDeviation = async function submitDpDeviation() {
    const batchId = document.getElementById('dpDevBatch')?.value.trim();
    const processStage = document.getElementById('dpDevStage')?.value || '';
    const title = document.getElementById('dpDevTitle')?.value.trim();
    const severity = document.getElementById('dpDevSeverity')?.value || 'MAJOR';
    const capaPlan = document.getElementById('dpDevCapa')?.value.trim() || '';
    if (!batchId || !title) {
      alert('Medicine/Batch and Deviation Title are required.');
      return;
    }
    const base = getApiBase();
    await fetch(`${base}/api/cgmp/deviations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId, processStage, title, severity, capaPlan }),
    }).catch(() => null);
    closeDpModal();
    await loadRealDeviationsHub();
  };

  window.closeDpDeviation = async function closeDpDeviation(id) {
    const base = getApiBase();
    await fetch(`${base}/api/cgmp/deviations/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CLOSED' }),
    }).catch(() => null);
    await loadRealDeviationsHub();
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', loadRealDeviationsHub);
    } else {
      loadRealDeviationsHub();
    }
  }
})();
