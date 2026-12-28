(function () {
  let pmSensors = [];
  let pmFlows = [];
  let pmMedicines = [];
  let pmIntegratedLinks = []; // { medicineId, medicineLabel, flowId, flowLabel, location, stage, sensor }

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

  function isCameraSensor(s) {
    const text = `${s.sensorName || ''} ${s.sensorCode || ''} ${s.sensorType || ''} ${s.measurementParameter || ''} ${s.protocol || ''}`.toLowerCase();
    return text.includes('cam') || text.includes('image') || text.includes('vision') || text.includes('mjpeg') || text.includes('rtsp') || text.includes('esp32-cam');
  }

  function buildIntegratedLinks(assignmentsByFlow) {
    const links = [];
    const seen = new Set();
    const sensorMap = new Map(pmSensors.map((s) => [s.id, s]));
    const medMap = new Map(pmMedicines.map((m) => [m.id, m]));

    pmFlows.forEach((flow) => {
      const med = medMap.get(flow.medicinePk);
      const medId = flow.medicinePk || '';
      const medLabel = med
        ? `${med.medicineName}${med.medicineId ? ` (${med.medicineId})` : ''}`
        : (flow.flowName || 'Unassigned Medicine');

      const rmMap = new Map(((med && med.rawMaterials) || []).map((rm) => [rm.id, rm.materialName]));
      const rmNames = (flow.selectedRawMaterialIds || []).map((id) => rmMap.get(id)).filter(Boolean);
      const comboText = rmNames.length > 0 ? ` — ${rmNames.join(' + ')}` : '';

      const flowId = flow.id || '';
      const flowLabel = `${flow.flowName || 'Process Workflow'}${flow.versionTag ? ` (${flow.versionTag})` : ''}${comboText}`;

      const flowAssigns = assignmentsByFlow.get(flow.id) || [];

      (flow.steps || []).forEach((step) => {
        const stepSensorIds = new Set(Array.isArray(step.integratedSensorIds) ? step.integratedSensorIds : []);
        const assignSensorObjMap = new Map();
        flowAssigns.forEach((a) => {
          const sid = a.sensorId || (a.sensor && a.sensor.id);
          if (a.stepId === step.id && sid) {
            stepSensorIds.add(sid);
            if (a.sensor) assignSensorObjMap.set(sid, a.sensor);
          }
        });

        stepSensorIds.forEach((sid) => {
          const sensor = sensorMap.get(sid) || assignSensorObjMap.get(sid);
          if (!sensor) return;
          const location = (step.manufacturingLine || step.stationLocation || sensor.stationLocation || sensor.manufacturingLine || 'Default Line').trim();
          const stage = (step.stepName || sensor.processStage || 'Process Step').trim();
          const uniqKey = `${medId}||${flowId}||${stage}||${sensor.id}`;
          if (seen.has(uniqKey)) return;
          seen.add(uniqKey);
          links.push({
            medicineId: medId,
            medicineLabel: medLabel,
            flowId,
            flowLabel,
            location,
            stage,
            sensor,
          });
        });
      });
    });

    return links;
  }

  function populateMedicineSelect() {
    const medSel = document.getElementById('pmMedicineSelect');
    if (!medSel) return;

    const medEntries = new Map();
    pmIntegratedLinks.forEach((lnk) => {
      if (!medEntries.has(lnk.medicineId)) {
        medEntries.set(lnk.medicineId, lnk.medicineLabel);
      }
    });

    if (medEntries.size === 0) {
      medSel.innerHTML = '<option value="">No medicines with integrated sensors</option>';
      return;
    }

    const prev = medSel.value;
    medSel.innerHTML = Array.from(medEntries.entries())
      .map(([id, label]) => `<option value="${esc(id)}" ${id === prev ? 'selected' : ''}>${esc(label)}</option>`)
      .join('');
  }

  function getLinksForMedicine() {
    const medSel = document.getElementById('pmMedicineSelect');
    const medId = medSel ? medSel.value : '';
    if (!medId && pmIntegratedLinks.length === 0) return [];
    return pmIntegratedLinks.filter((lnk) => lnk.medicineId === medId);
  }

  function populateWorkflowSelect() {
    const wfSel = document.getElementById('pmWorkflowSelect');
    if (!wfSel) return;
    const medLinks = getLinksForMedicine();
    const wfEntries = new Map();
    medLinks.forEach((l) => {
      if (!wfEntries.has(l.flowId)) wfEntries.set(l.flowId, l.flowLabel);
    });

    if (wfEntries.size === 0) {
      wfSel.innerHTML = '<option value="">No workflows with sensors</option>';
      return;
    }

    const prev = wfSel.value;
    wfSel.innerHTML = Array.from(wfEntries.entries())
      .map(([id, label]) => `<option value="${esc(id)}" ${id === prev ? 'selected' : ''}>${esc(label)}</option>`)
      .join('');
  }

  function populateStageSelect() {
    const wfSel = document.getElementById('pmWorkflowSelect');
    const stageSel = document.getElementById('pmStageSelect');
    if (!stageSel) return;
    const medLinks = getLinksForMedicine();
    const selectedFlowId = wfSel ? wfSel.value : '';
    const matching = medLinks.filter((l) => l.flowId === selectedFlowId);
    const stages = Array.from(new Set(matching.map((l) => l.stage)));

    if (stages.length === 0) {
      stageSel.innerHTML = '<option value="">No sensor-connected stages</option>';
      return;
    }

    const prev = stageSel.value;
    stageSel.innerHTML = stages
      .map((st) => `<option value="${esc(st)}" ${st === prev ? 'selected' : ''}>${esc(st)}</option>`)
      .join('');
  }

  function populateSensorSelect() {
    const wfSel = document.getElementById('pmWorkflowSelect');
    const stageSel = document.getElementById('pmStageSelect');
    const sensSel = document.getElementById('pmSensorSelect');
    if (!sensSel) return;

    const medLinks = getLinksForMedicine();
    const selectedFlowId = wfSel ? wfSel.value : '';
    const selectedStage = stageSel ? stageSel.value : '';
    const matching = medLinks.filter((l) => l.flowId === selectedFlowId && l.stage === selectedStage);

    if (matching.length === 0) {
      sensSel.innerHTML = '<option value="">No sensors integrated in this stage</option>';
    } else {
      const prev = sensSel.value;
      sensSel.innerHTML = matching
        .map((l) => {
          const s = l.sensor;
          const isActive = s.connectionStatus === 'Connected' || s.connectionStatus === 'Active';
          const statusLabel = isActive ? 'Active' : 'Inactive';
          return `<option value="${esc(s.id)}" ${s.id === prev ? 'selected' : ''}>${esc(s.sensorName)} (${esc(s.sensorCode)} • ${esc(s.measurementParameter || '-')} • ${statusLabel})</option>`;
        })
        .join('');
    }
    updateSelectedSensorContext();
  }

  function getSelectedLink() {
    const medLinks = getLinksForMedicine();
    const selectedFlowId = document.getElementById('pmWorkflowSelect')?.value || '';
    const selectedStage = document.getElementById('pmStageSelect')?.value || '';
    const selectedSensorId = document.getElementById('pmSensorSelect')?.value || '';
    return medLinks.find(
      (l) => l.flowId === selectedFlowId && l.stage === selectedStage && l.sensor.id === selectedSensorId
    ) || null;
  }

  function buildTargetUrl(basePage, lnk) {
    if (!lnk || !lnk.sensor) return basePage;
    const params = new URLSearchParams({
      sensorId: lnk.sensor.id,
      medicine: lnk.medicineLabel,
      workflow: lnk.flowLabel,
      location: lnk.location,
      stage: lnk.stage,
    });
    return `${basePage}?${params.toString()}`;
  }

  function updateModuleCardsForSensor(lnk) {
    const camCard = document.getElementById('pmCardLiveCamera');
    const galCard = document.getElementById('pmCardGallery');
    const anaCard = document.getElementById('pmCardAnalytical');
    const camBadgeLive = document.getElementById('pmCamBadgeLive');
    const camBadgeGallery = document.getElementById('pmCamBadgeGallery');
    const anaBadge = document.getElementById('pmBadgeAnalytical');

    const s = lnk ? lnk.sensor : null;
    const hasCam = s ? isCameraSensor(s) : true;

    if (camCard) {
      camCard.style.opacity = hasCam && s ? '1' : '0.45';
      camCard.style.pointerEvents = hasCam && s ? 'auto' : 'none';
      camCard.style.borderColor = hasCam && s ? 'var(--primary, #2563eb)' : '#cbd5e1';
      camCard.href = buildTargetUrl('live-camera.html', lnk);
    }
    if (galCard) {
      galCard.style.opacity = hasCam && s ? '1' : '0.45';
      galCard.style.pointerEvents = hasCam && s ? 'auto' : 'none';
      galCard.href = buildTargetUrl('imagegallery.html', lnk);
    }
    if (camBadgeLive) {
      camBadgeLive.textContent = hasCam ? 'LIVE' : 'No Cam';
      camBadgeLive.style.background = hasCam ? '#ef4444' : '#cbd5e1';
      camBadgeLive.style.color = hasCam ? '#ffffff' : '#475569';
    }
    if (camBadgeGallery) {
      camBadgeGallery.style.display = hasCam ? 'none' : 'inline-block';
    }
    if (anaCard) {
      anaCard.style.opacity = s ? '1' : '0.5';
      anaCard.style.pointerEvents = s ? 'auto' : 'none';
      anaCard.style.borderColor = s && !hasCam ? 'var(--primary, #2563eb)' : '#cbd5e1';
      anaCard.style.background = s && !hasCam ? 'color-mix(in srgb, var(--primary, #2563eb) 6%, #ffffff)' : '#ffffff';
      anaCard.href = buildTargetUrl('analytical.html', lnk);
    }
    if (anaBadge) {
      anaBadge.textContent = !hasCam ? 'Live Data Fetching' : 'Telemetry';
    }
  }

  function updateSelectedSensorContext() {
    const infoEl = document.getElementById('pmSelectedSensorInfo');
    const launchBtn = document.getElementById('pmLaunchLiveBtn');
    const lnk = getSelectedLink();

    if (!lnk || !lnk.sensor) {
      if (infoEl) infoEl.innerHTML = '<span style="color:#64748b;">No integrated sensor selected. Integrate sensors with process steps in <strong>Process Workflow</strong> or <strong>Sensor Data Entry</strong>.</span>';
      if (launchBtn) launchBtn.disabled = true;
      updateModuleCardsForSensor(null);
      return;
    }

    const s = lnk.sensor;
    const isActive = s.connectionStatus === 'Connected' || s.connectionStatus === 'Active';
    const badgeColor = isActive ? '#16a34a' : '#64748b';
    const badgeText = isActive ? 'Active' : 'Inactive';
    const hasCam = isCameraSensor(s);
    const modeLabel = hasCam ? 'Live Video / Vision Stream' : 'Live Data Fetching (No Camera Needed)';

    try {
      localStorage.setItem('sipActiveLiveMonitorSensor', JSON.stringify({
        sensorId: s.id,
        sensorName: s.sensorName,
        sensorCode: s.sensorCode,
        deviceId: s.deviceId || '',
        medicine: lnk.medicineLabel,
        workflow: lnk.flowLabel,
        location: lnk.location,
        stage: lnk.stage,
        protocol: s.protocol || '',
        addressPort: s.addressPort || '',
        measurementParameter: s.measurementParameter || '',
      }));
    } catch (e) {}

    if (infoEl) {
      infoEl.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;width:100%;">
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <span style="font-weight:700;color:#0f172a;">${esc(s.sensorName)}</span>
            <span style="font-size:0.8rem;color:#475569;">Medicine: <strong>${esc(lnk.medicineLabel)}</strong></span>
            <span style="font-size:0.8rem;color:#475569;">Workflow: <strong>${esc(lnk.flowLabel)}</strong></span>
            <span style="font-size:0.8rem;color:#475569;">Stage: <strong>${esc(lnk.stage)}</strong></span>
            <span style="font-size:0.8rem;color:#475569;">Line: <strong>${esc(lnk.location)}</strong></span>
            <span style="font-size:0.8rem;color:#475569;">Protocol: <strong>${esc(s.protocol || '-')}</strong></span>
            <span style="background:${badgeColor}1a;color:${badgeColor};padding:2px 10px;border-radius:999px;font-size:0.78rem;font-weight:700;">${badgeText}</span>
          </div>
          <span style="font-size:0.78rem;color:#0284c7;font-weight:600;">${modeLabel}</span>
        </div>
      `;
    }
    if (launchBtn) {
      launchBtn.disabled = false;
      launchBtn.textContent = hasCam ? 'View Live Monitoring →' : 'View Data →';
    }
    updateModuleCardsForSensor(lnk);
  }

  window.launchSelectedSensorMonitoring = function launchSelectedSensorMonitoring() {
    const lnk = getSelectedLink();
    if (!lnk || !lnk.sensor) {
      alert('Please select an integrated sensor to monitor first.');
      return;
    }
    const targetPage = isCameraSensor(lnk.sensor) ? 'live-camera.html' : 'analytical.html';
    window.location.href = buildTargetUrl(targetPage, lnk);
  };

  async function initProcessMonitoring() {
    const base = getApiBase();
    try {
      const [medRes, sensRes, flowRes] = await Promise.all([
        fetch(`${base}/api/medicines`),
        fetch(`${base}/api/sensor-master`),
        fetch(`${base}/api/process-flows`),
      ]);
      pmMedicines = medRes.ok ? await medRes.json() : [];
      pmSensors = sensRes.ok ? await sensRes.json() : [];
      pmFlows = flowRes.ok ? await flowRes.json() : [];
      if (!Array.isArray(pmMedicines)) pmMedicines = [];
      if (!Array.isArray(pmSensors)) pmSensors = [];
      if (!Array.isArray(pmFlows)) pmFlows = [];
    } catch (err) {
      console.error('Failed to load live monitoring connectivity data:', err);
      pmMedicines = [];
      pmSensors = [];
      pmFlows = [];
    }

    const assignmentsByFlow = new Map();
    await Promise.all(
      pmFlows.map(async (f) => {
        try {
          const r = await fetch(`${base}/api/process-flows/${encodeURIComponent(f.id)}/sensor-config`);
          if (r.ok) {
            const d = await r.json();
            assignmentsByFlow.set(f.id, Array.isArray(d.assignments) ? d.assignments : []);
          }
        } catch (e) {}
      })
    );

    pmIntegratedLinks = buildIntegratedLinks(assignmentsByFlow);

    // If navigated with a specific sensor in query params, jump directly to its monitoring page
    const qp = new URLSearchParams(window.location.search);
    const qSensor = qp.get('sensor') || qp.get('sensorId') || '';
    const qFlow = qp.get('flow') || '';
    const qMed = qp.get('medicine') || '';
    if (qSensor) {
      const directLink = pmIntegratedLinks.find((l) =>
        l.sensor && l.sensor.id === qSensor && (!qFlow || l.flowId === qFlow) && (!qMed || l.medicineId === qMed)
      ) || pmIntegratedLinks.find((l) => l.sensor && l.sensor.id === qSensor);
      if (directLink) {
        const targetPage = isCameraSensor(directLink.sensor) ? 'live-camera.html' : 'analytical.html';
        window.location.replace(buildTargetUrl(targetPage, directLink));
        return;
      }
    }

    populateMedicineSelect();
    populateWorkflowSelect();
    populateStageSelect();
    populateSensorSelect();

    document.getElementById('pmMedicineSelect')?.addEventListener('change', () => {
      populateWorkflowSelect();
      populateStageSelect();
      populateSensorSelect();
    });
    document.getElementById('pmWorkflowSelect')?.addEventListener('change', () => {
      populateStageSelect();
      populateSensorSelect();
    });
    document.getElementById('pmStageSelect')?.addEventListener('change', populateSensorSelect);
    document.getElementById('pmSensorSelect')?.addEventListener('change', updateSelectedSensorContext);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProcessMonitoring);
  } else {
    initProcessMonitoring();
  }
})();
