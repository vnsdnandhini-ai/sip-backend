let complianceResultsCache = [];
let ceAnalyticalDataCache = [];
let ceCheckoutConditions = [];
let monitoringPointsCache = [];
let ceAssignsByFlow = new Map();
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
    ceAnalyticalDataCache = Array.isArray(state.analyticalData) ? state.analyticalData : [];
    ceCheckoutConditions = Array.isArray(state.checkoutConditions) ? state.checkoutConditions : [];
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

    refreshComplianceView();
  } catch (err) {
    console.error('Compliance evaluation failed:', err);
    statusEl.textContent = 'Error';
  }
}

function getScopedComplianceResults() {
  const medId = document.getElementById('ceMedicineSelect')?.value || '';
  const flowId = document.getElementById('ceFlowSelect')?.value || '';
  const stepId = document.getElementById('ceStepSelect')?.value || '';
  const sensBadge = document.getElementById('ceStepSensorsBadge');

  if (!medId || !flowId || !stepId) {
    if (sensBadge) sensBadge.innerHTML = '';
    return [];
  }

  const flow = ceFlows.find((f) => f.id === flowId);
  const step = flow && Array.isArray(flow.steps) ? flow.steps.find((st) => st.id === stepId) : null;
  if (!flow || !step) {
    if (sensBadge) sensBadge.innerHTML = '';
    return [];
  }

  const sensorMap = new Map(ceSensors.map((s) => [s.id, s]));
  const assigns = ceAssignsByFlow.get(flow.id) || [];
  const sIds = new Set(Array.isArray(step.integratedSensorIds) ? step.integratedSensorIds : []);
  assigns.forEach((a) => {
    const sid = a.sensorId || (a.sensor && a.sensor.id);
    if (a.stepId === step.id && sid) {
      sIds.add(sid);
      if (a.sensor && !sensorMap.has(sid)) sensorMap.set(sid, a.sensor);
    }
  });
  const targetSensors = Array.from(sIds).map((sid) => sensorMap.get(sid)).filter(Boolean);

  if (sensBadge) {
    sensBadge.innerHTML = targetSensors.length > 0
      ? `Sensors: <span style="color:#0369a1;">${targetSensors.map((s) => s.sensorName).join(', ')}</span>`
      : `<span style="color:#b45309;">No sensors integrated in this step</span>`;
  }

  if (targetSensors.length === 0) return [];

  const matchedSensorForReading = (r) => targetSensors.find((s) => {
    if (r.sensorId && r.sensorId === s.id) return true;
    const dev = String(r.deviceId || '').toLowerCase();
    const inst = String(r.instrument || r.monitoringPointName || '').toLowerCase();
    const sDev = String(s.deviceId || '').toLowerCase();
    const sName = String(s.sensorName || '').toLowerCase();
    const sCode = String(s.sensorCode || '').toLowerCase();
    return (
      (dev && sDev && dev === sDev) ||
      (inst && ((sName && inst.includes(sName)) || (sCode && inst.includes(sCode)) || (sDev && inst === sDev)))
    );
  });

  // 1. Evaluate directly from live analytical readings belonging to this step's sensors
  const liveMatches = (ceAnalyticalDataCache || [])
    .map((r) => ({ r, sens: matchedSensorForReading(r) }))
    .filter((x) => Boolean(x.sens));

  if (liveMatches.length > 0) {
    return liveMatches.map(({ r, sens }) => {
      const paramList = Array.isArray(sens.parameters) ? sens.parameters : [];
      const rParamLow = String(r.parameter || '').trim().toLowerCase();
      const matchedParam =
        paramList.find((p) => String(p.parameterName || '').trim().toLowerCase() === rParamLow) ||
        paramList.find((p) => {
          const pl = String(p.parameterName || '').trim().toLowerCase();
          return pl.length >= 3 && (rParamLow.includes(pl) || pl.includes(rParamLow));
        }) ||
        null;
      const rawMin = matchedParam ? (matchedParam.minLimit !== undefined && matchedParam.minLimit !== '' && matchedParam.minLimit !== null ? matchedParam.minLimit : matchedParam.minThreshold) : null;
      const rawMax = matchedParam ? (matchedParam.maxLimit !== undefined && matchedParam.maxLimit !== '' && matchedParam.maxLimit !== null ? matchedParam.maxLimit : matchedParam.maxThreshold) : null;
      const minLim = rawMin !== '' && rawMin !== null && rawMin !== undefined ? Number(rawMin) : null;
      const maxLim = rawMax !== '' && rawMax !== null && rawMax !== undefined ? Number(rawMax) : null;

      const numVal = parseFloat(r.value);
      let outcome = 'PASS';
      const rawRes = String(r.result || '').toLowerCase();
      if (rawRes.includes('critical') || rawRes.includes('fail') || rawRes.includes('defect')) {
        outcome = 'CRITICAL';
      } else if (rawRes.includes('warn')) {
        outcome = 'WARNING';
      } else if (Number.isFinite(numVal) && (minLim !== null || maxLim !== null)) {
        if ((minLim !== null && numVal < minLim) || (maxLim !== null && numVal > maxLim)) {
          outcome = 'CRITICAL';
        }
      }

      const ia = r.imageAnalysis || {};
      const valDisplay = r.value !== undefined && r.value !== null && r.value !== ''
        ? `${r.value}${r.unit ? ' ' + r.unit : ''}`
        : (ia.defectPercent !== undefined ? `${ia.defectPercent}% Defect` : '-');
      const limText = (minLim !== null || maxLim !== null)
        ? `Accept: ${minLim ?? '–'} .. ${maxLim ?? '–'}${matchedParam && matchedParam.unit ? ' ' + matchedParam.unit : ''}`
        : 'Configured Sensor Limit';

      return {
        parameter: r.parameter || (matchedParam && matchedParam.parameterName) || sens.measurementParameter || 'Parameter',
        monitoringPointName: `${sens.sensorName} (${sens.sensorCode})`,
        measuredValue: valDisplay,
        reason: limText,
        result: outcome,
        timestamp: r.timestamp || r.receivedAt || r.createdAt || '',
        recommendedAction: outcome === 'PASS' ? 'Within Spec' : (ia.conveyorAction || 'Inspect & Verify Step'),
      };
    });
  }

  // 2. Fallback to backend complianceResults strictly scoped to this stepId or its sensors
  return (complianceResultsCache || []).filter((r) => {
    if (r.stepId && r.stepId === stepId) return true;
    return Boolean(matchedSensorForReading(r));
  });
}

function refreshComplianceView() {
  const medId = document.getElementById('ceMedicineSelect')?.value || '';
  const flowId = document.getElementById('ceFlowSelect')?.value || '';
  const stepId = document.getElementById('ceStepSelect')?.value || '';
  const isReady = Boolean(medId && flowId && stepId);

  const pieCard = document.getElementById('cePieChartCard');
  const promptMsg = document.getElementById('ceSelectPromptMsg');
  const reportWrap = document.getElementById('ceReportContentWrap');

  if (!isReady) {
    if (pieCard) pieCard.style.display = 'none';
    if (reportWrap) reportWrap.style.display = 'none';
    if (promptMsg) promptMsg.style.display = 'block';
    const sensBadge = document.getElementById('ceStepSensorsBadge');
    if (sensBadge) sensBadge.innerHTML = '';
    return;
  }

  if (pieCard) pieCard.style.display = 'flex';
  if (reportWrap) reportWrap.style.display = 'block';
  if (promptMsg) promptMsg.style.display = 'none';

  const rawScoped = getScopedComplianceResults();
  const ceDateVal = (document.getElementById('ceDateFilter')?.value || '').trim();
  const ceClearBtn = document.getElementById('ceDateClearBtn');
  if (ceClearBtn) ceClearBtn.style.display = ceDateVal ? 'inline-flex' : 'none';

  const scoped = ceDateVal
    ? rawScoped.filter((r) => {
        const ts = r.timestamp || r.receivedAt || r.createdAt || '';
        const d = ts ? new Date(ts) : null;
        const dayStr = (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : '';
        return dayStr === ceDateVal;
      })
    : rawScoped;
  const statusEl = document.getElementById('complianceStatus');
  const passRateEl = document.getElementById('compliancePassRate');
  const deviationsEl = document.getElementById('complianceDeviations');
  const statusCard = statusEl ? statusEl.closest('.card--metric') : null;
  const passRateCard = passRateEl ? passRateEl.closest('.card--metric') : null;
  const deviationsCard = deviationsEl ? deviationsEl.closest('.card--metric') : null;

  const total = scoped.length;
  const passCount = scoped.filter((r) => r.result === 'PASS').length;
  const deviationCount = scoped.filter((r) => r.result === 'WARNING' || r.result === 'CRITICAL').length;
  const criticalCount = scoped.filter((r) => r.result === 'CRITICAL').length;
  const passRate = total > 0 ? ((passCount / total) * 100) : 0;

  if (statusEl) statusEl.textContent = total > 0 ? 'Completed' : 'No Live Data';
  if (passRateEl) passRateEl.textContent = `${passRate.toFixed(1)}%`;
  if (deviationsEl) deviationsEl.textContent = String(deviationCount);

  if (statusCard) {
    statusCard.classList.remove('status-good', 'status-warn', 'status-bad');
    statusCard.classList.add(total > 0 ? 'status-good' : 'status-warn');
  }
  if (passRateCard) {
    passRateCard.classList.remove('status-good', 'status-warn', 'status-bad');
    passRateCard.classList.add(total === 0 ? 'status-warn' : passRate >= 90 ? 'status-good' : passRate >= 70 ? 'status-warn' : 'status-bad');
  }
  if (deviationsCard) {
    deviationsCard.classList.remove('status-good', 'status-warn', 'status-bad');
    deviationsCard.classList.add(criticalCount > 0 ? 'status-bad' : deviationCount > 0 ? 'status-warn' : 'status-good');
  }

  renderCompliancePieChart(scoped);
  renderComplianceTable(scoped);
}

function renderCompliancePieChart(scopedList) {
  const body = document.getElementById('cePieChartBody');
  const badge = document.getElementById('cePieChartTotalBadge');
  if (!body) return;

  const list = Array.isArray(scopedList) ? scopedList : getScopedComplianceResults();
  const total = list.length;
  if (badge) badge.textContent = `${total} Total`;

  if (total === 0) {
    body.innerHTML = `<div style="font-size:0.84rem;color:#64748b;padding:12px 0;">No compliance evaluation results yet. Click <strong>Run Evaluation</strong> to generate the report.</div>`;
    return;
  }

  const passCount = list.filter((r) => r.result === 'PASS').length;
  const warnCount = list.filter((r) => r.result === 'WARNING').length;
  const critCount = list.filter((r) => r.result === 'CRITICAL').length;
  const passPct = Math.round((passCount / total) * 100);
  const warnPct = Math.round((warnCount / total) * 100);
  const critPct = Math.max(0, 100 - passPct - warnPct);

  const r = 46;
  const cx = 62;
  const cy = 62;
  const circ = 2 * Math.PI * r;
  const sPass = (passCount / total) * circ;
  const sWarn = (warnCount / total) * circ;
  const sCrit = (critCount / total) * circ;

  body.innerHTML = `
    <svg width="124" height="124" viewBox="0 0 124 124" style="flex-shrink:0;">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="18"></circle>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#10b981" stroke-width="18" stroke-dasharray="${sPass} ${circ}" stroke-dashoffset="0" transform="rotate(-90 ${cx} ${cy})"></circle>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f59e0b" stroke-width="18" stroke-dasharray="${sWarn} ${circ}" stroke-dashoffset="${-sPass}" transform="rotate(-90 ${cx} ${cy})"></circle>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#ef4444" stroke-width="18" stroke-dasharray="${sCrit} ${circ}" stroke-dashoffset="${-(sPass + sWarn)}" transform="rotate(-90 ${cx} ${cy})"></circle>
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="16" font-weight="800" fill="#0f172a">${total}</text>
      <text x="${cx}" y="${cy + 12}" text-anchor="middle" font-size="9" font-weight="700" fill="#64748b">TOTAL</text>
    </svg>
    <div style="display:flex;flex-direction:column;gap:6px;min-width:190px;flex:1;max-width:260px;font-size:0.8rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 10px;border-radius:8px;background:#ecfdf5;border:1px solid #a7f3d0;">
        <span style="font-weight:700;color:#065f46;">● Pass</span>
        <strong style="color:#059669;">${passCount} (${passPct}%)</strong>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 10px;border-radius:8px;background:#fffbeb;border:1px solid #fde68a;">
        <span style="font-weight:700;color:#92400e;">● Warning</span>
        <strong style="color:#d97706;">${warnCount} (${warnPct}%)</strong>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 10px;border-radius:8px;background:#fef2f2;border:1px solid #fecaca;">
        <span style="font-weight:700;color:#991b1b;">● Critical</span>
        <strong style="color:#dc2626;">${critCount} (${critPct}%)</strong>
      </div>
    </div>
  `;
}

window.onComplianceDateChange = function onComplianceDateChange() {
  refreshComplianceView();
};

window.clearComplianceDateFilter = function clearComplianceDateFilter() {
  const inp = document.getElementById('ceDateFilter');
  if (inp) inp.value = '';
  refreshComplianceView();
};

function setComplianceFilter(filter) {
  complianceFilter = filter;
  document.querySelectorAll('#complianceTable').forEach(() => {});
  document.querySelectorAll('.filter-buttons .filter-button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === filter);
  });
  renderComplianceTable();
}

const ceOlderDataStore = new Map();

window.openCeOlderHistoryModal = function openCeOlderHistoryModal(paramKey) {
  const olderRows = ceOlderDataStore.get(paramKey) || [];
  if (olderRows.length === 0 || typeof openModal !== 'function') return;
  const escC = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  window.__ceOlderModalRows = olderRows;
  openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
      <div>
        <h3 style="margin:0;">${escC(paramKey)} — Older Compliance Evaluations</h3>
        <div style="font-size:0.82rem;color:#64748b;">Showing ${olderRows.length} older record${olderRows.length !== 1 ? 's' : ''}</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <input type="date" id="ceOlderDateFilter" onchange="renderCeOlderRows(this.value)" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;" />
        <button type="button" class="button button--secondary btn-xs" onclick="document.getElementById('ceOlderDateFilter').value='';renderCeOlderRows('')">All</button>
      </div>
    </div>
    <div id="ceOlderModalBox" style="max-height:60vh;overflow:auto;border:1px solid #e2e8f0;border-radius:10px;"></div>
  `);
  window.renderCeOlderRows('');
};

window.renderCeOlderRows = function renderCeOlderRows(dayFilter) {
  const box = document.getElementById('ceOlderModalBox');
  if (!box) return;
  const escC = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const getDk = (r) => {
    const ts = r.timestamp || r.receivedAt || r.createdAt || '';
    const d = ts ? new Date(ts) : null;
    return (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
  };
  const list = (window.__ceOlderModalRows || []).filter((r) => !dayFilter || getDk(r) === dayFilter);
  const byDay = new Map();
  list.forEach((r) => {
    const k = getDk(r);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(r);
  });
  const rowsHtml = Array.from(byDay.entries()).map(([dk, rows]) => `
    <tr style="background:#f8fafc;"><td colspan="5" style="padding:6px 10px;font-weight:700;font-size:0.76rem;color:#334155;">📅 ${escC(dk)} (${rows.length})</td></tr>
    ${rows.map((r) => `
      <tr>
        <td>${escC(r.monitoringPointName || '-')}</td>
        <td><strong>${escC(r.measuredValue ?? '-')}</strong></td>
        <td>${escC(r.reason || '-')}</td>
        <td><span class="badge ${r.result === 'PASS' ? 'badge--pass' : r.result === 'WARNING' ? 'badge--warning' : 'badge--critical'}">${escC(r.result || 'PASS')}</span></td>
        <td>${escC(r.recommendedAction || '-')}</td>
      </tr>
    `).join('')}
  `).join('');
  box.innerHTML = `<table class="data-table" style="width:100%;border-collapse:collapse;"><thead style="position:sticky;top:0;z-index:2;"><tr><th>Monitoring Point</th><th>Value</th><th>Limit Status</th><th>Result</th><th>Corrective Action</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center;padding:16px;color:#64748b;">No records for this date.</td></tr>'}</tbody></table>`;
};

function renderComplianceTable(scopedList) {
  const tableEl = document.getElementById('complianceTable');
  const tbody = tableEl ? tableEl.querySelector('tbody') : null;
  const baseList = Array.isArray(scopedList) ? scopedList : getScopedComplianceResults();
  const filtered = complianceFilter === 'all'
    ? baseList
    : baseList.filter((r) => r.result === complianceFilter);

  if (tableEl) {
    let groupedHost = document.getElementById('ceGroupedTablesContainer');
    if (!groupedHost) {
      groupedHost = document.createElement('div');
      groupedHost.id = 'ceGroupedTablesContainer';
      groupedHost.style.cssText = 'display:flex;flex-direction:column;gap:18px;margin-top:8px;';
      tableEl.parentNode.insertBefore(groupedHost, tableEl);
    }
    const savedCeScrolls = new Map();
    groupedHost.querySelectorAll('[data-ce-scroll]').forEach((el) => {
      savedCeScrolls.set(el.getAttribute('data-ce-scroll'), el.scrollTop || 0);
    });
    tableEl.style.display = 'none';
    ceOlderDataStore.clear();

    const ordered = [...filtered].reverse();
    if (ordered.length === 0) {
      groupedHost.innerHTML = '<div style="text-align:center;color:#64748b;padding:24px;border:1px dashed #cbd5e1;border-radius:10px;">No compliance records for this filter.</div>';
      return;
    }

    const escC = (v) => String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const byParam = new Map();
    ordered.forEach((r) => {
      const pName = String(r.parameter || 'General').trim() || 'General';
      if (!byParam.has(pName)) byParam.set(pName, []);
      byParam.get(pName).push(r);
    });

    groupedHost.innerHTML = Array.from(byParam.entries()).map(([pName, rows]) => {
      const latest50 = rows.slice(0, 50);
      const older = rows.slice(50);
      if (older.length > 0) ceOlderDataStore.set(pName, older);
      const sampleLim = latest50[0] ? (latest50[0].acceptanceCriteria ? `Accept: ${latest50[0].acceptanceCriteria}` : (latest50[0].reason || '')) : '';

      // Group latest 50 rows by date (day-wise separation)
      const byDay = new Map();
      latest50.forEach((r) => {
        const ts = r.timestamp || r.receivedAt || r.createdAt || '';
        const d = ts ? new Date(ts) : null;
        const dayKey = (d && !isNaN(d.getTime())) ? d.toISOString().slice(0, 10) : 'Undated';
        if (!byDay.has(dayKey)) byDay.set(dayKey, []);
        byDay.get(dayKey).push(r);
      });

      const rowsHtml = Array.from(byDay.entries()).map(([dayKey, dayRows]) => {
        const dayHeader = `
          <tr style="background:#f8fafc;">
            <td colspan="7" style="font-weight:700;font-size:0.78rem;color:#334155;padding:7px 12px;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">
              📅 ${escC(dayKey)} <span style="font-weight:500;color:#64748b;margin-left:6px;">(${dayRows.length} reading${dayRows.length === 1 ? '' : 's'})</span>
            </td>
          </tr>
        `;
        const dayBody = dayRows.map((r) => {
          const limitStatus = r.acceptanceCriteria
            ? `Accept: ${r.acceptanceCriteria} | Warn: ${r.warningCriteria || '-'} | Crit: ${r.criticalCriteria || '-'}`
            : (r.reason || '-');
          const mp = monitoringPointsCache.find((m) => m.id === r.monitoringPointId);
          const mpDisplay = r.monitoringPointName
            ? `<span style="background:#2563eb1a;color:#2563eb;padding:2px 10px;border-radius:999px;font-size:0.8rem;">${escC(r.monitoringPointName)}</span>`
            : (mp
                ? `<span style="background:#2563eb1a;color:#2563eb;padding:2px 10px;border-radius:999px;font-size:0.8rem;">${escC(mp.name)}</span>`
                : `<span style="color:#94a3b8;font-size:0.8rem;">Unassigned</span>`);
          const resultBadgeClass = r.result === 'PASS' ? 'badge--pass' : r.result === 'WARNING' ? 'badge--warning' : r.result === 'CRITICAL' ? 'badge--critical' : 'badge--pending';
          const ts = r.timestamp || r.receivedAt || r.createdAt || '';
          const timeStr = ts && !isNaN(new Date(ts).getTime()) ? new Date(ts).toLocaleTimeString() : '-';
          return `
            <tr>
              <td>${escC(r.parameter || '-')}</td>
              <td>${mpDisplay}</td>
              <td><strong>${escC(r.measuredValue !== undefined ? r.measuredValue : '-')}</strong></td>
              <td>${escC(limitStatus)}</td>
              <td><span class="badge ${resultBadgeClass}">${escC(r.result)}</span></td>
              <td style="font-family:monospace;font-size:0.78rem;color:#475569;">${escC(timeStr)}</td>
              <td>${escC(r.recommendedAction || '-')}</td>
            </tr>
          `;
        }).join('');
        return dayHeader + dayBody;
      }).join('');

      return `
        <div class="card" style="padding:14px 16px;border:1px solid rgba(148,163,184,0.3);border-radius:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:0.98rem;color:#0f172a;">${escC(pName)}</strong>
              <span class="badge" style="background:#e0f2fe;color:#0369a1;font-size:0.74rem;padding:3px 9px;border-radius:999px;">Last ${latest50.length} of ${rows.length}</span>
              ${sampleLim ? `<span style="font-size:0.76rem;color:#64748b;">${escC(sampleLim)}</span>` : ''}
            </div>
            ${older.length > 0 ? `<button type="button" class="button button--secondary" onclick="openCeOlderHistoryModal('${pName.replace(/'/g, "\\'")}')" style="padding:5px 12px;font-size:0.76rem;">Show More (${older.length} Older)</button>` : ''}
          </div>
          <div data-ce-scroll="${escC(pName)}" style="max-height:340px;overflow-y:auto;overflow-x:auto;border:1px solid rgba(148,163,184,0.25);border-radius:10px;">
            <table class="data-table" style="width:100%;border-collapse:collapse;">
              <thead style="position:sticky;top:0;z-index:2;">
                <tr>
                  <th>Parameter</th>
                  <th>Monitoring Point</th>
                  <th>Value</th>
                  <th>Limit Status</th>
                  <th>Result</th>
                  <th>Time</th>
                  <th>Corrective Action</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');
    groupedHost.querySelectorAll('[data-ce-scroll]').forEach((el) => {
      const st = savedCeScrolls.get(el.getAttribute('data-ce-scroll'));
      if (st) el.scrollTop = st;
    });
    return;
  }

  if (!tbody) return;
  tbody.innerHTML = '';
  [...filtered].reverse().forEach((r) => {
    const row = document.createElement('tr');
    const limitStatus = r.acceptanceCriteria
      ? `Accept: ${r.acceptanceCriteria} | Warn: ${r.warningCriteria || '-'} | Crit: ${r.criticalCriteria || '-'}`
      : (r.reason || '-');

    const mp = monitoringPointsCache.find((m) => m.id === r.monitoringPointId);
    const mpDisplay = r.monitoringPointName
      ? `<span style="background:#2563eb1a;color:#2563eb;padding:2px 10px;border-radius:999px;font-size:0.8rem;">${r.monitoringPointName}</span>`
      : (mp
          ? `<span style="background:#2563eb1a;color:#2563eb;padding:2px 10px;border-radius:999px;font-size:0.8rem;">${mp.name}</span>`
          : `<span style="color:#94a3b8;font-size:0.8rem;">Unassigned</span>`);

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
      renderCompliancePieChart();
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
      ceAnalyticalDataCache = Array.isArray(state.analyticalData) ? state.analyticalData : [];
      ceCheckoutConditions = Array.isArray(state.checkoutConditions) ? state.checkoutConditions : [];
      monitoringPointsCache = state.monitoringPoints || [];

      if (complianceResultsCache.length === 0) {
        await executeComplianceEvaluation();
        return;
      }

      refreshComplianceView();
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

    await Promise.all(
      ceFlows.map(async (f) => {
        try {
          const r = await fetch(`${base}/api/process-flows/${encodeURIComponent(f.id)}/sensor-config`).catch(() => null);
          if (r && r.ok) {
            const d = await r.json().catch(() => ({}));
            ceAssignsByFlow.set(f.id, Array.isArray(d.assignments) ? d.assignments : []);
          }
        } catch (e) {}
      })
    );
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
  const pillsEl = document.getElementById('ceStepMetaPills');
  const boxEl = document.getElementById('ceStepLimitsBox');
  if (pillsEl) pillsEl.innerHTML = '';
  if (boxEl) boxEl.innerHTML = '';
  refreshComplianceView();
};

window.onCeFlowChange = function onCeFlowChange(flowId) {
  const stepSel = document.getElementById('ceStepSelect');
  if (!stepSel) return;
  const flow = ceFlows.find((f) => f.id === flowId);
  const steps = flow && Array.isArray(flow.steps) ? flow.steps : [];
  stepSel.innerHTML = `<option value="">Select Step...</option>` +
    steps.map((s) => `<option value="${s.id}">Step ${s.stepOrder}: ${s.stepName}</option>`).join('');
  const pillsEl = document.getElementById('ceStepMetaPills');
  const boxEl = document.getElementById('ceStepLimitsBox');
  if (pillsEl) pillsEl.innerHTML = '';
  if (boxEl) boxEl.innerHTML = '';
  refreshComplianceView();
};

window.onCeStepChange = function onCeStepChange(stepId) {
  const pillsEl = document.getElementById('ceStepMetaPills');
  const boxEl = document.getElementById('ceStepLimitsBox');
  if (pillsEl) pillsEl.innerHTML = '';
  if (boxEl) boxEl.innerHTML = '';
  refreshComplianceView();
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

// Auto-sync live sensor readings & thresholds in Compliance Engine (SSE + 5s polling)
let ceLiveSyncBusy = false;
async function syncComplianceLiveData() {
  if (!document.getElementById('complianceTable') || ceLiveSyncBusy) return;
  ceLiveSyncBusy = true;
  try {
    const base = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : '';
    const [stRes, smRes] = await Promise.all([
      fetch(`${base}/api/state`),
      fetch(`${base}/api/sensor-master`),
    ]);
    if (stRes.ok) {
      const stData = await stRes.json();
      if (stData && Array.isArray(stData.analyticalData)) ceAnalyticalDataCache = stData.analyticalData;
      if (stData && Array.isArray(stData.complianceResults)) complianceResultsCache = stData.complianceResults;
    }
    if (smRes.ok) {
      const smData = await smRes.json();
      if (Array.isArray(smData)) ceSensorsCache = smData;
    }
    refreshComplianceView();
  } catch (e) {
  } finally {
    ceLiveSyncBusy = false;
  }
}

if (typeof window !== 'undefined' && typeof window.subscribeTelemetry === 'function') {
  window.subscribeTelemetry((eventType) => {
    if (['compliance-updated', 'sensor-reading', 'stage-telemetry', 'image-uploaded'].includes(eventType)) {
      if (document.getElementById('complianceTable')) {
        syncComplianceLiveData();
      }
      if (document.getElementById('combinedVerdictTable')) {
        loadCombinedVerdict();
      }
    }
  });
}

if (document.getElementById('complianceTable')) {
  const base = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : '';
  if (typeof EventSource !== 'undefined') {
    try {
      const ceSse = new EventSource(`${base}/api/telemetry/stream`);
      ceSse.addEventListener('telemetry', syncComplianceLiveData);
      ceSse.addEventListener('stage-telemetry', syncComplianceLiveData);
      ceSse.onmessage = syncComplianceLiveData;
    } catch (e) {}
  }
  setInterval(syncComplianceLiveData, 5000);
}
