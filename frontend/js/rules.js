let regulatoryRulesCache = [];
let rulesProcessFlows = [];

async function loadRegulatoryRules() {
  try {
    let state = null;
    if (typeof window !== 'undefined' && typeof window.getOrFetchState === 'function') {
      state = await window.getOrFetchState();
    } else {
      const response = await fetch(`${BACKEND_URL}/api/state`);
      state = await response.json();
    }
    regulatoryRulesCache = (state && state.regulatoryRules) || [];
    appState.regulatoryRules = regulatoryRulesCache;

    const flowRes = await fetch(`${BACKEND_URL}/api/process-flows`).catch(() => null);
    if (flowRes && flowRes.ok) {
      const flows = await flowRes.json().catch(() => []);
      rulesProcessFlows = Array.isArray(flows) ? flows : [];
    }
    populateLocationFilter();
    return regulatoryRulesCache;
  } catch (err) {
    console.error('Failed to load regulatory rules:', err);
    return [];
  }
}

function populateLocationFilter() {
  const sel = document.getElementById('ruleLocationFilter');
  if (!sel) return;
  const current = sel.value;
  const locs = new Set(['All Locations']);
  regulatoryRulesCache.forEach((r) => {
    if (r.applicableLocations) locs.add(r.applicableLocations);
  });
  rulesProcessFlows.forEach((f) => {
    (f.steps || []).forEach((s) => {
      if (s.manufacturingLine) locs.add(s.manufacturingLine);
      if (s.stationLocation) locs.add(s.stationLocation);
    });
  });
  sel.innerHTML = `<option value="">All Locations</option>` +
    Array.from(locs)
      .filter((l) => l && l !== 'All Locations')
      .map((l) => `<option value="${l}" ${l === current ? 'selected' : ''}>${l}</option>`)
      .join('');
}

function openRuleForm(id = null) {
  const rule = regulatoryRulesCache.find((item) => item.id === id) || {
    name: '',
    protocolCode: '',
    applicableLocations: 'All Locations',
    flowId: '',
    severity: 'Major',
    description: '',
    status: 'Active',
  };
  const flowOpts = rulesProcessFlows
    .map((f) => `<option value="${f.id}" ${rule.flowId === f.id ? 'selected' : ''}>${f.flowName}</option>`)
    .join('');

  openModal(
    id ? 'Edit Compliance Protocol' : 'Add Compliance Protocol',
    `<form id="ruleForm" class="panel-form" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      <div class="form-group">
        <label>Protocol Name *</label>
        <input id="ruleName" type="text" placeholder="e.g. Tablet Weight Uniformity" value="${rule.name || ''}" required />
      </div>
      <div class="form-group">
        <label>Protocol Code</label>
        <input id="ruleProtocolCode" type="text" placeholder="e.g. USP &lt;905&gt;" value="${rule.protocolCode || ''}" />
      </div>
      <div class="form-group">
        <label>Applicable Location(s) *</label>
        <input id="ruleLocation" type="text" placeholder="e.g. Line 1 - Granulation, All Locations" value="${rule.applicableLocations || 'All Locations'}" />
      </div>
      <div class="form-group">
        <label>Severity</label>
        <select id="ruleSeverity">
          <option value="Critical">Critical</option>
          <option value="Major">Major</option>
          <option value="Minor">Minor</option>
        </select>
      </div>
      <div class="form-group">
        <label>Process Flow (Optional)</label>
        <select id="ruleFlowId">
          <option value="">All Process Flows</option>
          ${flowOpts}
        </select>
      </div>
      <div class="form-group">
        <label>Status</label>
        <select id="ruleStatus">
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label>Description</label>
        <textarea id="ruleDescription" rows="2" placeholder="Optional compliance notes...">${rule.description || ''}</textarea>
      </div>
    </form>`,
    id ? 'Save Changes' : 'Add Protocol',
    () => submitRuleForm(id)
  );
  document.getElementById('ruleStatus').value = rule.status || 'Active';
  document.getElementById('ruleSeverity').value = rule.severity || 'Major';
}

async function submitRuleForm(id) {
  const name = document.getElementById('ruleName').value.trim();
  const protocolCode = document.getElementById('ruleProtocolCode')?.value.trim() || '';
  const applicableLocations = document.getElementById('ruleLocation')?.value.trim() || 'All Locations';
  const severity = document.getElementById('ruleSeverity')?.value || 'Major';
  const flowId = document.getElementById('ruleFlowId')?.value || '';
  const description = document.getElementById('ruleDescription').value.trim();
  const status = document.getElementById('ruleStatus').value;

  if (!name) {
    alert('Protocol Name is required.');
    return;
  }

  const payload = { name, protocolCode, applicableLocations, severity, flowId, description, status };

  try {
    if (id) {
      await fetch(`${BACKEND_URL}/api/rules/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } else {
      await fetch(`${BACKEND_URL}/api/rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    recordAudit(id ? 'Compliance Protocol Updated' : 'Compliance Protocol Added', 'Compliance Protocols');
    closeModal();
    await refreshRulesTable();
  } catch (err) {
    console.error('Failed to save protocol:', err);
    alert('Failed to save. Check console.');
  }
}

async function deleteRegulatoryRule(id) {
  try {
    await fetch(`${BACKEND_URL}/api/rules/${id}`, { method: 'DELETE' });
    recordAudit('Compliance Protocol Deleted', 'Compliance Protocols');
    await refreshRulesTable();
  } catch (err) {
    console.error('Failed to delete protocol:', err);
    alert('Failed to delete. Check console.');
  }
}

function ruleStatusBadge(status) {
  const color = status === 'Active' ? '#16a34a' : '#64748b';
  return `<span style="background:${color}1a;color:${color};padding:2px 10px;border-radius:999px;font-weight:600;font-size:0.82rem;">${status}</span>`;
}

function severityBadge(sev) {
  const map = { Critical: '#dc2626', Major: '#d97706', Minor: '#2563eb' };
  const color = map[sev] || '#475569';
  return `<span style="background:${color}14;color:${color};padding:2px 10px;border-radius:999px;font-weight:600;font-size:0.82rem;">${sev || 'Major'}</span>`;
}

function renderRulesRows(rules) {
  const tbody = document.querySelector('#rulesTable tbody');
  if (!tbody) return;
  const locFilter = document.getElementById('ruleLocationFilter')?.value || '';
  const source = Array.isArray(rules) ? rules : regulatoryRulesCache;
  const filtered = locFilter
    ? source.filter((r) => (r.applicableLocations || '').toLowerCase().includes(locFilter.toLowerCase()))
    : source;

  tbody.innerHTML = '';

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:20px;">No compliance protocols defined yet.</td></tr>`;
    return;
  }

  filtered.forEach((rule) => {
    const flowObj = rulesProcessFlows.find((f) => f.id === rule.flowId);
    const codeTag = rule.protocolCode ? ` <span style="color:#64748b;font-size:0.82rem;">(${rule.protocolCode})</span>` : '';
    const scopeStr = [rule.applicableLocations || 'All Locations', flowObj ? flowObj.flowName : ''].filter(Boolean).join(' • ');
    const row = document.createElement('tr');
    row.innerHTML = `
      <td><strong>${rule.name}</strong>${codeTag}</td>
      <td>${scopeStr}</td>
      <td>${severityBadge(rule.severity)}</td>
      <td>${ruleStatusBadge(rule.status)}</td>
      <td>${createRowActions(rule.id, 'rule')}</td>`;
    tbody.appendChild(row);
  });
}

async function refreshRulesTable() {
  const tbody = document.querySelector('#rulesTable tbody');
  if (!tbody) return;

  await loadRegulatoryRules();
  renderRulesRows(regulatoryRulesCache);
}

