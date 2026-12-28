let parametersCache = [];
let monitoringPointsForDropdown = [];

const DEFAULT_SEEDED_PARAMS = new Set([
  'Surface Blemish / Defect Area',
  'Foliar Chlorophyll Index (ExG)',
  'Visible Atmospherically Resistant Index (VARI)',
  'Green Leaf Index (GLI)',
  'Brownness / Necrosis Index (BNI)',
]);

async function loadParameters() {
  try {
    let state = null;
    if (typeof window !== 'undefined' && typeof window.getOrFetchState === 'function') {
      state = await window.getOrFetchState();
    } else {
      const response = await fetch(`${BACKEND_URL}/api/state`);
      state = await response.json();
    }

    let sensors = [];
    try {
      const sRes = await fetch(`${BACKEND_URL}/api/sensor-master`);
      if (sRes.ok) sensors = await sRes.json();
      if (!Array.isArray(sensors)) sensors = [];
    } catch (e) {
      sensors = [];
    }

    const sensorParams = [];
    sensors.forEach((s) => {
      const list = Array.isArray(s.parameters) && s.parameters.length > 0
        ? s.parameters
        : (s.measurementParameter ? [{ parameterName: s.measurementParameter, unit: s.measurementUnit || '' }] : []);
      list.forEach((p, idx) => {
        const hasMin = p.minLimit !== null && p.minLimit !== undefined && p.minLimit !== '';
        const hasMax = p.maxLimit !== null && p.maxLimit !== undefined && p.maxLimit !== '';
        const limitText = (hasMin || hasMax) ? `Limits: ${hasMin ? p.minLimit : '–'} .. ${hasMax ? p.maxLimit : '–'}` : '';
        sensorParams.push({
          id: `sensor-${s.id}-${p.id || idx}`,
          isSensorParam: true,
          sensorId: s.id,
          name: p.parameterName || s.measurementParameter || 'Sensor Parameter',
          monitoringPointName: s.sensorCode || 'Sensor',
          instrument: `${s.sensorName || 'Sensor'}${s.protocol ? ` (${s.protocol})` : ''}`,
          unit: p.unit || s.measurementUnit || '-',
          frequency: s.pollingInterval || '1s',
          description: limitText || `${s.sensorType || 'Registered Sensor'}${s.deviceId ? ` • ${s.deviceId}` : ''}`,
        });
      });
    });

    const rawStateParams = (state && state.parameters) || [];
    const customStateParams = rawStateParams.filter((p) => !DEFAULT_SEEDED_PARAMS.has(p.name));

    parametersCache = sensorParams.length > 0
      ? [...sensorParams, ...customStateParams]
      : rawStateParams;

    monitoringPointsForDropdown = (state && state.monitoringPoints) || [];
    appState.parameters = parametersCache;
    return parametersCache;
  } catch (err) {
    console.error('Failed to load parameters:', err);
    return [];
  }
}

function openParameterForm(id = null) {
  const parameter = parametersCache.find((item) => item.id === id) || {
    name: '',
    instrument: '',
    unit: '',
    frequency: '',
    description: '',
    monitoringPointId: '',
  };

  const monitoringPointOptions = monitoringPointsForDropdown
    .map((mp) => `<option value="${mp.id}" ${parameter.monitoringPointId === mp.id ? 'selected' : ''}>${mp.name}</option>`)
    .join('');

  openModal(
    id ? 'Edit Process Parameter' : 'Add Process Parameter',
    `<form id="parameterForm" class="panel-form">
      <div class="form-group"><label>Parameter Name</label><input id="parameterName" type="text" value="${parameter.name}" required /></div>
      <div class="form-group">
        <label>Monitoring Point (optional - leave blank to apply globally)</label>
        <select id="parameterMonitoringPoint">
          <option value="">Global (applies to all monitoring points)</option>
          ${monitoringPointOptions}
        </select>
      </div>
      <div class="form-group"><label>Instrument</label><input id="parameterInstrument" type="text" value="${parameter.instrument}" required /></div>
      <div class="form-group"><label>Unit</label><input id="parameterUnit" type="text" value="${parameter.unit}" required /></div>
      <div class="form-group"><label>Sampling Frequency</label><input id="parameterFrequency" type="text" value="${parameter.frequency}" placeholder="e.g. 30 sec" required /></div>
      <div class="form-group"><label>Description</label><textarea id="parameterDescription">${parameter.description || ''}</textarea></div>
    </form>`,
    id ? 'Save Changes' : 'Add Parameter',
    () => submitParameterForm(id)
  );
}

async function submitParameterForm(id) {
  const name = document.getElementById('parameterName').value.trim();
  const monitoringPointId = document.getElementById('parameterMonitoringPoint').value;
  const instrument = document.getElementById('parameterInstrument').value.trim();
  const unit = document.getElementById('parameterUnit').value.trim();
  const frequency = document.getElementById('parameterFrequency').value.trim();
  const description = document.getElementById('parameterDescription').value.trim();

  if (!name || !instrument || !unit || !frequency) {
    alert('Parameter Name, Instrument, Unit, and Sampling Frequency are required.');
    return;
  }

  const payload = { name, instrument, unit, frequency, description, monitoringPointId: monitoringPointId || null };

  try {
    if (id) {
      await fetch(`${BACKEND_URL}/api/parameters/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } else {
      await fetch(`${BACKEND_URL}/api/parameters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    recordAudit(id ? 'Process Parameter Updated' : 'Process Parameter Added', 'Process Parameter Management');
    closeModal();
    await refreshParametersTable();
  } catch (err) {
    console.error('Failed to save parameter:', err);
    alert('Failed to save. Check console.');
  }
}

async function deleteParameter(id) {
  try {
    await fetch(`${BACKEND_URL}/api/parameters/${id}`, { method: 'DELETE' });
    recordAudit('Process Parameter Deleted', 'Process Parameter Management');
    await refreshParametersTable();
  } catch (err) {
    console.error('Failed to delete parameter:', err);
    alert('Failed to delete. Check console.');
  }
}

function renderParametersRows(parameters) {
  const tbody = document.querySelector('#parametersTable tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (parameters.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:20px;">No parameters defined yet.</td></tr>`;
    return;
  }

  parameters.forEach((parameter) => {
    const mpName = parameter.isSensorParam
      ? parameter.monitoringPointName
      : monitoringPointsForDropdown.find((mp) => mp.id === parameter.monitoringPointId)?.name;
    const mpBadge = mpName
      ? `<span style="background:#2563eb1a;color:#2563eb;padding:2px 10px;border-radius:999px;font-size:0.8rem;font-weight:600;">${mpName}</span>`
      : `<span style="color:#94a3b8;font-size:0.8rem;">Global</span>`;

    const actionsHtml = parameter.isSensorParam
      ? `<button type="button" class="table-action-button" onclick="window.location.href='sensors.html'">Configure in Sensors</button>`
      : createRowActions(parameter.id, 'parameter');

    const row = document.createElement('tr');
    row.innerHTML = `<td><strong>${parameter.name}</strong></td><td>${mpBadge}</td><td>${parameter.instrument}</td><td>${parameter.unit}</td><td>${parameter.frequency}</td><td>${parameter.description || '-'}</td><td>${actionsHtml}</td>`;
    tbody.appendChild(row);
  });
}

async function refreshParametersTable() {
  const tbody = document.querySelector('#parametersTable tbody');
  if (!tbody) return;

  await loadParameters();
  renderParametersRows(parametersCache);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => refreshParametersTable());
  } else {
    refreshParametersTable();
  }
}
