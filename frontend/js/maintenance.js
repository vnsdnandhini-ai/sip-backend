// Spectroscopic Intelligence Platform - Maintenance Scheduler Controller
let equipmentCache = [];
let schedulesCache = [];
let historyCache = [];
let specialistsCache = [];
let activeTab = 'schedules';

document.addEventListener('DOMContentLoaded', () => {
  loadMaintenanceData();
  window.addEventListener('focus', () => {
    const modal = document.getElementById('modalPanel');
    if (!modal || modal.classList.contains('hidden')) loadMaintenanceData();
  });
  setInterval(() => {
    const modal = document.getElementById('modalPanel');
    if (!modal || modal.classList.contains('hidden')) loadMaintenanceData();
  }, 15000);
});

async function loadMaintenanceData() {
  try {
    const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL)
      ? BACKEND_URL
      : ((typeof window !== 'undefined' && window.BACKEND_URL) ? window.BACKEND_URL : 'http://localhost:3001');

    const [overviewRes, eqRes, schedRes, histRes, specRes] = await Promise.all([
      fetch(`${backend}/api/maintenance/overview`).then(r => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`${backend}/api/maintenance/equipment`).then(r => (r.ok ? r.json() : { equipment: [] })).catch(() => ({ equipment: [] })),
      fetch(`${backend}/api/maintenance/schedules`).then(r => (r.ok ? r.json() : { schedules: [] })).catch(() => ({ schedules: [] })),
      fetch(`${backend}/api/maintenance/history`).then(r => (r.ok ? r.json() : { history: [] })).catch(() => ({ history: [] })),
      fetch(`${backend}/api/maintenance/specialists`).then(r => (r.ok ? r.json() : { specialists: [] })).catch(() => ({ specialists: [] }))
    ]);

    equipmentCache = Array.isArray(eqRes?.equipment) ? eqRes.equipment : [];
    schedulesCache = Array.isArray(schedRes?.schedules) ? schedRes.schedules : [];
    historyCache = Array.isArray(histRes?.history) ? histRes.history : [];
    specialistsCache = Array.isArray(specRes?.specialists) ? specRes.specialists : [];

    // Automatic fallback sync from /api/sensor-master & /api/process-flows if equipment list is empty
    if (equipmentCache.length === 0) {
      const [sensors, flows] = await Promise.all([
        fetch(`${backend}/api/sensor-master`).then(r => (r.ok ? r.json() : [])).catch(() => []),
        fetch(`${backend}/api/process-flows`).then(r => (r.ok ? r.json() : [])).catch(() => [])
      ]);
      if (Array.isArray(sensors) && sensors.length > 0) {
        const allSteps = [];
        (Array.isArray(flows) ? flows : []).forEach(f => (f.steps || []).forEach(st => allSteps.push(st)));
        equipmentCache = sensors.map(s => {
          const st = allSteps.find(step => Array.isArray(step.integratedSensorIds) && step.integratedSensorIds.includes(s.id));
          return {
            id: s.id,
            equipment_tag: s.sensorCode || s.deviceId || s.id,
            equipment_name: s.sensorName || s.sensorCode || s.id,
            category: s.sensorType || 'In-Line Sensor',
            model: s.protocol || 'HTTP REST',
            location: s.location || 'Production Floor',
            stage_assigned: (st && st.stepName) || 'Production Line',
            operational_status: 'OPERATIONAL',
            next_maintenance_due: null,
            fromSensorMaster: true
          };
        });
      }
    }

    // Automatic fallback sync from /api/state users if specialists list is empty
    if (specialistsCache.length === 0) {
      const st = await fetch(`${backend}/api/state`).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
      const users = Array.isArray(st?.users) ? st.users : [];
      specialistsCache = users
        .filter(u => (u.email && String(u.email).trim()) || (u.username && String(u.username).includes('@')))
        .map(u => ({
          id: u.id,
          email: u.email || u.username,
          name: u.fullName || u.name || u.username,
          role: u.role || 'operator'
        }));
    }

    // Update KPI Metric Cards
    renderKPIs(overviewRes);

    // Render active table
    applyFilters();
  } catch (err) {
    console.error('Failed to load maintenance data:', err);
  }
}

function renderKPIs(overview) {
  const overdueCount = schedulesCache.filter(s => s.dueInfo && s.dueInfo.isOverdue && s.status !== 'PAUSED').length;
  const dueSoonCount = schedulesCache.filter(s => s.dueInfo && (s.dueInfo.dueStatus === 'CRITICAL_DUE' || s.dueInfo.dueStatus === 'DUE_SOON') && s.status !== 'PAUSED').length;

  const totalEqEl = document.getElementById('kpiTotalEquipment');
  const overdueEl = document.getElementById('kpiOverdueCount');
  const dueSoonEl = document.getElementById('kpiDueSoonCount');
  const completedEl = document.getElementById('kpiCompletedCount');

  if (totalEqEl) totalEqEl.textContent = equipmentCache.length;
  if (overdueEl) overdueEl.textContent = overdueCount;
  if (dueSoonEl) dueSoonEl.textContent = dueSoonCount;
  if (completedEl) completedEl.textContent = historyCache.length;
}

let activeCardFilter = null;

function filterByCard(type) {
  // If clicking the currently active card, toggle it off
  if (activeCardFilter === type) {
    clearCardFilter();
    return;
  }

  activeCardFilter = type;

  // Subtle active highlight
  const cardMap = {
    total_equipment: { id: 'kpiCardTotalEquipment', cls: 'card--active-all' },
    overdue: { id: 'kpiCardOverdue', cls: 'card--active-overdue' },
    due_soon: { id: 'kpiCardDueSoon', cls: 'card--active-due_soon' },
    completed: { id: 'kpiCardCompleted', cls: 'card--active-completed' }
  };

  Object.values(cardMap).forEach(({ id, cls }) => {
    const el = document.getElementById(id);
    if (el) el.classList.remove(cls, 'card--active-all', 'card--active-overdue', 'card--active-due_soon', 'card--active-completed');
  });

  const activeEntry = cardMap[type];
  if (activeEntry) {
    const el = document.getElementById(activeEntry.id);
    if (el) el.classList.add(activeEntry.cls);
  }

  if (type === 'total_equipment') {
    switchMaintTab('equipment', false);
  } else if (type === 'overdue' || type === 'due_soon') {
    switchMaintTab('schedules', false);
  } else if (type === 'completed') {
    switchMaintTab('history', false);
  }

  applyFilters();
}

function clearCardFilter() {
  activeCardFilter = null;
  ['kpiCardTotalEquipment', 'kpiCardOverdue', 'kpiCardDueSoon', 'kpiCardCompleted'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('card--active-all', 'card--active-overdue', 'card--active-due_soon', 'card--active-completed');
  });
  applyFilters();
}

function switchMaintTab(tab, resetCard = true) {
  activeTab = tab;

  if (resetCard) {
    activeCardFilter = null;
    ['kpiCardTotalEquipment', 'kpiCardOverdue', 'kpiCardDueSoon', 'kpiCardCompleted'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('card--active-all', 'card--active-overdue', 'card--active-due_soon', 'card--active-completed');
    });
  }

  // Toggle tab buttons active states
  const schedBtn = document.getElementById('tabSchedulesBtn');
  const eqBtn = document.getElementById('tabEquipmentBtn');
  const histBtn = document.getElementById('tabHistoryBtn');

  if (schedBtn) schedBtn.classList.toggle('active', tab === 'schedules');
  if (eqBtn) eqBtn.classList.toggle('active', tab === 'equipment');
  if (histBtn) histBtn.classList.toggle('active', tab === 'history');

  // Toggle table views
  const viewSched = document.getElementById('viewSchedules');
  const viewEq = document.getElementById('viewEquipment');
  const viewHist = document.getElementById('viewHistory');

  if (viewSched) viewSched.classList.toggle('hidden', tab !== 'schedules');
  if (viewEq) viewEq.classList.toggle('hidden', tab !== 'equipment');
  if (viewHist) viewHist.classList.toggle('hidden', tab !== 'history');

  applyFilters();
}

function applyFilters() {
  if (activeTab === 'schedules') {
    renderSchedules();
  } else if (activeTab === 'equipment') {
    renderEquipment();
  } else if (activeTab === 'history') {
    renderHistory();
  }
}

// --------------------------------------------------------------------------
// 1. SCHEDULES TABLE
// --------------------------------------------------------------------------
function renderSchedules() {
  const tbody = document.getElementById('schedulesTableBody');
  if (!tbody) return;

  let list = [...schedulesCache];

  if (activeCardFilter === 'overdue') {
    list = list.filter(s => s.dueInfo && s.dueInfo.isOverdue && s.status !== 'PAUSED');
  } else if (activeCardFilter === 'due_soon') {
    list = list.filter(s => s.dueInfo && (s.dueInfo.dueStatus === 'CRITICAL_DUE' || s.dueInfo.dueStatus === 'DUE_SOON') && s.status !== 'PAUSED');
  }

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748b;">No maintenance schedules found.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(s => {
    let dueStatusBadge = `<span class="badge badge--pass">On Schedule</span>`;
    if (s.status === 'PAUSED') {
      dueStatusBadge = `<span class="badge" style="background:#e2e8f0;color:#475569;">Paused</span>`;
    } else if (s.dueInfo && s.dueInfo.isOverdue) {
      dueStatusBadge = `<span class="badge badge--critical">Overdue (${s.dueInfo.daysOverdue}d)</span>`;
    } else if (s.dueInfo && (s.dueInfo.dueStatus === 'CRITICAL_DUE' || s.dueInfo.dueStatus === 'DUE_SOON')) {
      dueStatusBadge = `<span class="badge badge--warning">Due in ${s.dueInfo.daysRemaining}d</span>`;
    }

    const stageLabel = s.equipment_stage || s.stage_assigned || 'Production';

    return `
      <tr>
        <td>
          <strong style="color:#0f172a;">${escapeHtml(s.equipment_tag)}</strong>
          <div style="font-size:0.75rem;color:#64748b;">${escapeHtml(s.equipment_name || '')}</div>
        </td>
        <td>
          <strong>${escapeHtml(s.title)}</strong>
          <div style="font-size:0.75rem;color:#64748b;">SOP: ${escapeHtml(s.sop_reference || 'SOP-MAINT-STD')}</div>
        </td>
        <td>${escapeHtml(stageLabel)}</td>
        <td>${escapeHtml(s.frequency_type || 'MONTHLY')}</td>
        <td>${formatDate(s.next_due_date)}</td>
        <td>${dueStatusBadge}</td>
        <td>
          <div style="font-weight:600;color:#0f172a;">${escapeHtml(s.assigned_person || 'Assigned Tech')}</div>
          ${s.assigned_email ? `<div style="font-size:0.75rem;color:#0284c7;margin-top:2px;display:flex;align-items:center;gap:4px;"><span>${escapeHtml(s.assigned_email)}</span></div>` : ''}
          ${s.alert_sent_due_date && s.next_due_date && (s.alert_sent_due_date.split('T')[0] === s.next_due_date.split('T')[0]) ? `
            <div style="margin-top:3px;"><span style="display:inline-block;padding:2px 7px;background:#dcfce7;color:#15803d;border:1px solid #bbf7d0;border-radius:10px;font-size:0.68rem;font-weight:700;">3-Day Alert Sent</span></div>
          ` : ''}
        </td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="button button--primary" style="padding:4px 8px;font-size:0.78rem;" onclick="openExecuteForm('${s.id}')">Complete</button>
          <button class="button button--secondary" style="padding:4px 8px;font-size:0.78rem;" onclick="openScheduleForm('${s.id}')">Edit</button>
          <button class="button button--secondary" style="padding:4px 8px;font-size:0.78rem;color:#ef4444;" onclick="deleteSchedule('${s.id}')">Delete</button>
        </td>
      </tr>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 2. EQUIPMENT TABLE
// --------------------------------------------------------------------------
function renderEquipment() {
  const tbody = document.getElementById('equipmentTableBody');
  if (!tbody) return;

  let list = [...equipmentCache];

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748b;">No equipment found.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(e => {
    let statusBadge = `<span class="badge badge--pass">Operational</span>`;
    if (e.operational_status === 'MAINTENANCE_DUE') {
      statusBadge = `<span class="badge badge--warning">Maint Due</span>`;
    } else if (e.operational_status === 'IN_MAINTENANCE') {
      statusBadge = `<span class="badge" style="background:#e0f2fe;color:#0369a1;">In Maint</span>`;
    } else if (e.operational_status === 'OUT_OF_SERVICE') {
      statusBadge = `<span class="badge badge--critical">Out of Service</span>`;
    }

    return `
      <tr>
        <td><strong style="color:#0f172a;">${escapeHtml(e.equipment_tag)}</strong></td>
        <td>
          <strong>${escapeHtml(e.equipment_name)}</strong>
          <div style="font-size:0.75rem;color:#64748b;">${escapeHtml(e.location || '')}</div>
        </td>
        <td>${escapeHtml(e.stage_assigned)}</td>
        <td>${escapeHtml(e.category || '')}</td>
        <td>${escapeHtml(e.model || 'N/A')}</td>
        <td>${statusBadge}</td>
        <td>${formatDate(e.next_maintenance_due)}</td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="button button--primary" style="padding:4px 8px;font-size:0.78rem;" onclick="openScheduleForm(null, '${escapeHtml(e.equipment_tag)}')">Schedule</button>
          ${e.fromSensorMaster ? '' : `
          <button class="button button--secondary" style="padding:4px 8px;font-size:0.78rem;" onclick="openEquipmentForm('${e.id}')">Edit</button>
          <button class="button button--secondary" style="padding:4px 8px;font-size:0.78rem;color:#ef4444;" onclick="deleteEquipment('${e.id}')">Delete</button>
          `}
        </td>
      </tr>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 3. HISTORY TABLE
// --------------------------------------------------------------------------
function renderHistory() {
  const tbody = document.getElementById('historyTableBody');
  if (!tbody) return;

  let list = [...historyCache];

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748b;">No maintenance history records found.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(h => {
    let resultBadge = `<span class="badge badge--pass">PASS</span>`;
    if (h.result_status === 'FAILED') {
      resultBadge = `<span class="badge badge--critical">FAIL</span>`;
    } else if (h.result_status === 'PASSED_WITH_CONDITIONS') {
      resultBadge = `<span class="badge badge--warning">Conditional</span>`;
    }

    return `
      <tr>
        <td><strong style="color:var(--primary);font-family:monospace;">${escapeHtml(h.work_order_number)}</strong></td>
        <td>
          <strong>${escapeHtml(h.equipment_tag)}</strong>
          <div style="font-size:0.75rem;color:#64748b;">${escapeHtml(h.equipment_name || '')}</div>
        </td>
        <td>${escapeHtml(h.task_title)}</td>
        <td>${escapeHtml(h.maintenance_type || 'PM')}</td>
        <td>${escapeHtml(h.performed_by)}</td>
        <td>${formatDate(h.completed_at)}</td>
        <td>${resultBadge}</td>
        <td style="text-align:right;">
          <button class="button button--secondary" style="padding:4px 8px;font-size:0.78rem;" onclick="viewHistoryRecord('${h.id}')">View</button>
        </td>
      </tr>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// MODALS (Standard App Pattern)
// --------------------------------------------------------------------------

// Schedule Modal
function openScheduleForm(id = null, prefilledTag = null) {
  const sched = schedulesCache.find(s => s.id === id) || {
    equipment_tag: prefilledTag || (equipmentCache[0]?.equipment_tag || ''),
    title: '',
    task_type: 'PREVENTIVE',
    frequency_type: 'MONTHLY',
    interval_days: 30,
    next_due_date: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    sop_reference: 'SOP-MAINT-STD',
    priority: 'HIGH',
    assigned_person: specialistsCache[0]?.name || '',
    assigned_email: specialistsCache[0]?.email || ''
  };

  const eqOptions = equipmentCache.map(e => `
    <option value="${e.equipment_tag}" ${sched.equipment_tag === e.equipment_tag ? 'selected' : ''}>
      ${e.equipment_tag} - ${e.equipment_name} (${e.stage_assigned})
    </option>
  `).join('');

  const emailOptions = [
    '<option value="">-- Select Registered Email --</option>',
    ...specialistsCache.map(sp => `
      <option value="${escapeHtml(sp.email)}" data-name="${escapeHtml(sp.name)}" ${sched.assigned_email === sp.email ? 'selected' : ''}>
        ${escapeHtml(sp.email)} (${escapeHtml(sp.name)})
      </option>
    `)
  ].join('');

  const html = `
    <form id="scheduleModalForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Equipment *</label>
        <select id="fSchedEq" required style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">
          ${eqOptions}
        </select>
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Task / Routine Title *</label>
        <input id="fSchedTitle" type="text" value="${escapeHtml(sched.title || '')}" placeholder="e.g. Monthly Lamp & Optical Alignment Calibration" required style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group">
        <label>Task Type</label>
        <select id="fSchedType" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">
          <option value="PREVENTIVE" ${sched.task_type === 'PREVENTIVE' ? 'selected' : ''}>Preventive Maintenance</option>
          <option value="CALIBRATION" ${sched.task_type === 'CALIBRATION' ? 'selected' : ''}>Calibration & Metrology</option>
          <option value="INSPECTION" ${sched.task_type === 'INSPECTION' ? 'selected' : ''}>Inspection</option>
        </select>
      </div>
      <div class="form-group">
        <label>Recurrence Frequency</label>
        <select id="fSchedFreq" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" onchange="updateFreqDays()">
          <option value="WEEKLY" ${sched.frequency_type === 'WEEKLY' ? 'selected' : ''}>Weekly (7 Days)</option>
          <option value="BI_WEEKLY" ${sched.frequency_type === 'BI_WEEKLY' ? 'selected' : ''}>Bi-Weekly (14 Days)</option>
          <option value="MONTHLY" ${sched.frequency_type === 'MONTHLY' ? 'selected' : ''}>Monthly (30 Days)</option>
          <option value="QUARTERLY" ${sched.frequency_type === 'QUARTERLY' ? 'selected' : ''}>Quarterly (90 Days)</option>
          <option value="SEMI_ANNUALLY" ${sched.frequency_type === 'SEMI_ANNUALLY' ? 'selected' : ''}>Semi-Annually (180 Days)</option>
          <option value="ANNUALLY" ${sched.frequency_type === 'ANNUALLY' ? 'selected' : ''}>Annually (365 Days)</option>
        </select>
      </div>
      <div class="form-group">
        <label>Next Due Date *</label>
        <input id="fSchedDueDate" type="date" value="${(sched.next_due_date || '').split('T')[0]}" required style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group">
        <label>SOP Reference</label>
        <input id="fSchedSop" type="text" value="${escapeHtml(sched.sop_reference || 'SOP-MAINT-STD')}" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Assigned Specialist Mail ID *</label>
        <select id="fSchedAssignedEmail" required onchange="onMaintSpecialistEmailChange(this.value)" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">
          ${emailOptions}
        </select>
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Assigned Specialist Name (Auto-filled)</label>
        <input id="fSchedAssigned" type="text" value="${escapeHtml(sched.assigned_person || '')}" readonly placeholder="Select a registered email above" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#334155;" />
      </div>
    </form>
  `;

  openModal(
    id ? 'Edit Maintenance Schedule' : 'Schedule Preventive Maintenance',
    html,
    'Save Schedule',
    () => saveSchedule(id)
  );
}

function onMaintSpecialistEmailChange(selectedEmail) {
  const nameInput = document.getElementById('fSchedAssigned');
  if (!nameInput) return;
  const matched = specialistsCache.find(sp => sp.email === selectedEmail);
  nameInput.value = matched ? matched.name : '';
}

function updateFreqDays() {
  const freq = document.getElementById('fSchedFreq')?.value;
  const dueDateInput = document.getElementById('fSchedDueDate');
  if (!freq || !dueDateInput) return;

  const map = { WEEKLY: 7, BI_WEEKLY: 14, MONTHLY: 30, QUARTERLY: 90, SEMI_ANNUALLY: 180, ANNUALLY: 365 };
  const days = map[freq] || 30;
  const d = new Date();
  d.setDate(d.getDate() + days);
  dueDateInput.value = d.toISOString().split('T')[0];
}

async function saveSchedule(id) {
  const eqTag = document.getElementById('fSchedEq').value;
  const eq = equipmentCache.find(e => e.equipment_tag === eqTag);

  const freq = document.getElementById('fSchedFreq').value;
  const map = { WEEKLY: 7, BI_WEEKLY: 14, MONTHLY: 30, QUARTERLY: 90, SEMI_ANNUALLY: 180, ANNUALLY: 365 };

  const payload = {
    equipmentId: eq ? eq.id : null,
    equipmentTag: eqTag,
    equipmentName: eq ? eq.equipment_name : eqTag,
    title: document.getElementById('fSchedTitle').value.trim(),
    taskType: document.getElementById('fSchedType').value,
    frequencyType: freq,
    intervalDays: map[freq] || 30,
    nextDueDate: document.getElementById('fSchedDueDate').value,
    sopReference: document.getElementById('fSchedSop').value.trim(),
    assignedPerson: document.getElementById('fSchedAssigned').value.trim(),
    assignedEmail: document.getElementById('fSchedAssignedEmail') ? document.getElementById('fSchedAssignedEmail').value.trim() : ''
  };

  if (!payload.title || !payload.nextDueDate) {
    alert('Please enter task title and next due date.');
    return;
  }

  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : 'http://localhost:3001';
  const url = id ? `${backend}/api/maintenance/schedules/${id}` : `${backend}/api/maintenance/schedules`;
  const method = id ? 'PUT' : 'POST';

  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await loadMaintenanceData();
    } else {
      const err = await res.json();
      alert(`Error: ${err.error || 'Failed to save schedule'}`);
    }
  } catch (e) {
    console.error('Failed to save schedule:', e);
    alert('Failed to connect to backend server.');
  }
}

async function deleteSchedule(id) {
  if (!confirm('Are you sure you want to delete this maintenance schedule?')) return;
  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : 'http://localhost:3001';
  try {
    const res = await fetch(`${backend}/api/maintenance/schedules/${id}`, { method: 'DELETE' });
    if (res.ok) await loadMaintenanceData();
  } catch (e) {
    console.error('Delete schedule failed:', e);
  }
}

// Execute Maintenance Modal
function openExecuteForm(scheduleId) {
  const sched = schedulesCache.find(s => s.id === scheduleId);
  if (!sched) return;

  const html = `
    <form id="executeModalForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      <div class="form-group">
        <label>Equipment</label>
        <input type="text" value="${escapeHtml(sched.equipment_tag)} - ${escapeHtml(sched.equipment_name || '')}" readonly style="width:100%;padding:8px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group">
        <label>Maintenance Routine</label>
        <input type="text" value="${escapeHtml(sched.title)}" readonly style="width:100%;padding:8px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Pre-Maintenance Observations / Findings</label>
        <input id="fExecFindings" type="text" placeholder="e.g. Normal wear; baseline verified within tolerance" value="Normal operating baseline confirmed." style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Actions Performed *</label>
        <textarea id="fExecAction" rows="3" required placeholder="e.g. Cleaned optics with isopropanol, aligned reference mirror, completed NIST calibration." style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">Routine preventive maintenance and calibration verified per SOP guidelines.</textarea>
      </div>
      <div class="form-group">
        <label>Post-Maintenance Result</label>
        <select id="fExecResult" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-weight:600;">
          <option value="PASSED" selected>PASSED (Operational Release)</option>
          <option value="PASSED_WITH_CONDITIONS">PASSED WITH CONDITIONS</option>
          <option value="FAILED">FAILED (Out of Service)</option>
        </select>
      </div>
      <div class="form-group">
        <label>Downtime (Minutes)</label>
        <input id="fExecDowntime" type="number" value="${sched.estimated_duration_min || 45}" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Performed &amp; Signed By (Technician Name) *</label>
        <input id="fExecTech" type="text" value="${escapeHtml(sched.assigned_person || 'R. Venkatesh (Senior Instrumentation Tech)')}" required style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
    </form>
  `;

  openModal(
    'Complete Maintenance & Log Record',
    html,
    'Sign & Complete Task',
    () => executeMaintenance(sched)
  );
}

async function executeMaintenance(sched) {
  const actionTaken = document.getElementById('fExecAction').value.trim();
  const performedBy = document.getElementById('fExecTech').value.trim();
  if (!actionTaken || !performedBy) {
    alert('Please enter actions performed and technician name.');
    return;
  }

  const payload = {
    scheduleId: sched.id,
    equipmentId: sched.equipment_id,
    equipmentTag: sched.equipment_tag,
    equipmentName: sched.equipment_name,
    taskTitle: sched.title,
    maintenanceType: sched.task_type || 'PREVENTIVE',
    findings: document.getElementById('fExecFindings').value.trim(),
    actionTaken: actionTaken,
    resultStatus: document.getElementById('fExecResult').value,
    downtimeMinutes: parseInt(document.getElementById('fExecDowntime').value, 10) || 45,
    performedBy: performedBy,
    technicianId: 'EMP-MAINT',
    qaWitness: 'Dr. S. K. Narayanan (QA Head)'
  };

  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : 'http://localhost:3001';

  try {
    const res = await fetch(`${backend}/api/maintenance/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const data = await res.json();
      closeModal();
      alert(`Maintenance Work Order #${data.workOrderNumber} Completed Successfully!\nNext due date updated to: ${data.newNextDueDate}`);
      await loadMaintenanceData();
    } else {
      const err = await res.json();
      alert(`Error: ${err.error || 'Failed to complete task'}`);
    }
  } catch (e) {
    console.error('Execute failed:', e);
    alert('Failed to connect to backend server.');
  }
}

// Equipment Modal
function openEquipmentForm(id = null) {
  const eq = equipmentCache.find(e => e.id === id) || {
    equipment_tag: '',
    equipment_name: '',
    category: 'NIR / PAT Spectroscopy',
    stage_assigned: 'Raw Material Receipt',
    model: '',
    serial_number: '',
    location: '',
    operational_status: 'OPERATIONAL',
    maintenance_interval_days: 30
  };

  const stages = [
    'Raw Material Receipt',
    'Dispensing',
    'Blending',
    'Granulation',
    'Drying',
    'Final Blending',
    'Compression',
    'Final QC',
    'Facility Utility'
  ];

  const stageOptions = stages.map(s => `
    <option value="${s}" ${eq.stage_assigned === s ? 'selected' : ''}>${s}</option>
  `).join('');

  const html = `
    <form id="equipmentModalForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      <div class="form-group">
        <label>Equipment Tag *</label>
        <input id="fEqTag" type="text" value="${escapeHtml(eq.equipment_tag)}" ${id ? 'readonly' : ''} placeholder="e.g. PAT-NIR-02" required style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group">
        <label>Equipment Name *</label>
        <input id="fEqName" type="text" value="${escapeHtml(eq.equipment_name)}" placeholder="e.g. FT-NIR Fiber Spectrometer" required style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group">
        <label>Process Stage</label>
        <select id="fEqStage" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">
          ${stageOptions}
        </select>
      </div>
      <div class="form-group">
        <label>Category</label>
        <select id="fEqCategory" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">
          <option value="NIR / PAT Spectroscopy" ${eq.category === 'NIR / PAT Spectroscopy' ? 'selected' : ''}>NIR / PAT Spectroscopy</option>
          <option value="Compression & Tableting" ${eq.category === 'Compression & Tableting' ? 'selected' : ''}>Compression & Tableting</option>
          <option value="Granulation & Mixing" ${eq.category === 'Granulation & Mixing' ? 'selected' : ''}>Granulation & Mixing</option>
          <option value="Drying & Thermal" ${eq.category === 'Drying & Thermal' ? 'selected' : ''}>Drying & Thermal</option>
          <option value="Analytical & Weighing" ${eq.category === 'Analytical & Weighing' ? 'selected' : ''}>Analytical & Weighing</option>
          <option value="Computer Vision & Optical" ${eq.category === 'Computer Vision & Optical' ? 'selected' : ''}>Computer Vision & Optical</option>
          <option value="Facility & HVAC" ${eq.category === 'Facility & HVAC' ? 'selected' : ''}>Facility & HVAC</option>
        </select>
      </div>
      <div class="form-group">
        <label>Make / Model</label>
        <input id="fEqModel" type="text" value="${escapeHtml(eq.model || '')}" placeholder="e.g. Brimrose Luminar 5030" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
      <div class="form-group">
        <label>Status</label>
        <select id="fEqStatus" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;">
          <option value="OPERATIONAL" ${eq.operational_status === 'OPERATIONAL' ? 'selected' : ''}>Operational</option>
          <option value="MAINTENANCE_DUE" ${eq.operational_status === 'MAINTENANCE_DUE' ? 'selected' : ''}>Maintenance Due</option>
          <option value="IN_MAINTENANCE" ${eq.operational_status === 'IN_MAINTENANCE' ? 'selected' : ''}>In Maintenance</option>
          <option value="OUT_OF_SERVICE" ${eq.operational_status === 'OUT_OF_SERVICE' ? 'selected' : ''}>Out of Service</option>
        </select>
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Cleanroom Location</label>
        <input id="fEqLoc" type="text" value="${escapeHtml(eq.location || '')}" placeholder="e.g. Sampling Room ISO 7 / Suite A" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
      </div>
    </form>
  `;

  openModal(
    id ? 'Edit Equipment' : 'Add New Equipment',
    html,
    'Save Equipment',
    () => saveEquipment(id)
  );
}

async function saveEquipment(id) {
  const payload = {
    equipmentTag: document.getElementById('fEqTag').value.trim(),
    equipmentName: document.getElementById('fEqName').value.trim(),
    stageAssigned: document.getElementById('fEqStage').value,
    category: document.getElementById('fEqCategory').value,
    model: document.getElementById('fEqModel').value.trim(),
    operationalStatus: document.getElementById('fEqStatus').value,
    location: document.getElementById('fEqLoc').value.trim()
  };

  if (!payload.equipmentTag || !payload.equipmentName) {
    alert('Please enter equipment tag and name.');
    return;
  }

  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : 'http://localhost:3001';
  const url = id ? `${backend}/api/maintenance/equipment/${id}` : `${backend}/api/maintenance/equipment`;
  const method = id ? 'PUT' : 'POST';

  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await loadMaintenanceData();
    } else {
      const err = await res.json();
      alert(`Error: ${err.error || 'Failed to save equipment'}`);
    }
  } catch (e) {
    console.error('Failed to save equipment:', e);
    alert('Failed to connect to backend server.');
  }
}

async function deleteEquipment(id) {
  if (!confirm('Are you sure you want to delete this equipment? All linked maintenance schedules will also be removed.')) return;
  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : 'http://localhost:3001';
  try {
    const res = await fetch(`${backend}/api/maintenance/equipment/${id}`, { method: 'DELETE' });
    if (res.ok) await loadMaintenanceData();
  } catch (e) {
    console.error('Delete equipment failed:', e);
  }
}

// History Details Modal
function viewHistoryRecord(id) {
  const h = historyCache.find(item => item.id === id);
  if (!h) return;

  const html = `
    <div style="font-size:0.9rem;line-height:1.6;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;background:#f8fafc;padding:12px;border-radius:8px;">
        <div><strong>Work Order:</strong> ${escapeHtml(h.work_order_number)}</div>
        <div><strong>Equipment:</strong> ${escapeHtml(h.equipment_tag)} (${escapeHtml(h.equipment_name || '')})</div>
        <div><strong>Type:</strong> ${escapeHtml(h.maintenance_type)}</div>
        <div><strong>Result:</strong> ${escapeHtml(h.result_status || 'PASSED')}</div>
        <div><strong>Performed By:</strong> ${escapeHtml(h.performed_by)}</div>
        <div><strong>Date:</strong> ${formatDate(h.completed_at)}</div>
      </div>
      <div style="margin-bottom:10px;">
        <strong>Actions Performed:</strong>
        <p style="margin:4px 0 0;color:#334155;">${escapeHtml(h.action_taken)}</p>
      </div>
      <div style="margin-bottom:12px;">
        <strong>Observations:</strong>
        <p style="margin:4px 0 0;color:#334155;">${escapeHtml(h.findings || 'None')}</p>
      </div>
      <div style="background:#ecfdf5;border:1px dashed #059669;padding:10px;border-radius:8px;font-size:0.8rem;color:#065f46;">
        <strong>21 CFR Part 11 Digital Signature Hash:</strong><br/>
        <code style="word-break:break-all;">${escapeHtml(h.digital_signature_hash || 'Verified')}</code>
      </div>
    </div>
  `;

  openModal(`Work Order #${h.work_order_number}`, html);
}

// --------------------------------------------------------------------------
// HELPER FUNCTIONS
// --------------------------------------------------------------------------
function formatDate(dateStr) {
  if (!dateStr) return 'N/A';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch (e) {
    return dateStr;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// --------------------------------------------------------------------------
// MODAL CONTROLS (Self-contained & Safe)
// --------------------------------------------------------------------------
function openModal(title, contentHtml, onSubmitLabel, onSubmit) {
  const panel = document.getElementById('modalPanel');
  const backdrop = document.getElementById('modalBackdrop');
  if (!panel || !backdrop) return;

  panel.classList.remove('modal--fullscreen');
  panel.innerHTML = `
    <div class="modal-title-bar">
      <h3 style="margin:0; font-size:1.15rem; color:#0f172a; font-weight:700;">${title}</h3>
      <div class="modal-title-actions">
        <button type="button" class="modal-win-btn" data-modal-fs-btn onclick="toggleModalFullscreen('modalPanel', this)">Full Screen</button>
        <button type="button" class="modal-win-btn" onclick="openModalInNewTab('modalPanel')">Open in Tab</button>
        <button type="button" class="modal-win-btn" onclick="closeModal()" title="Close">&times;</button>
      </div>
    </div>
    <div style="max-height: calc(85vh - 130px); overflow-y: auto; padding-right: 4px;">
      ${contentHtml}
    </div>
  `;

  const actions = document.createElement('div');
  actions.className = 'form-actions';
  actions.style.cssText = 'display:flex; justify-content:flex-end; gap:10px; margin-top:16px; padding-top:14px; border-top:1px solid #e2e8f0;';

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'button button--secondary';
  cancel.textContent = onSubmitLabel ? 'Cancel' : 'Close';
  cancel.addEventListener('click', closeModal);
  actions.appendChild(cancel);

  if (onSubmitLabel && onSubmit) {
    const submit = document.createElement('button');
    submit.type = 'button';
    submit.className = 'button button--primary';
    submit.textContent = onSubmitLabel;
    submit.addEventListener('click', onSubmit);
    actions.appendChild(submit);
  }

  panel.appendChild(actions);

  backdrop.classList.remove('hidden');
  panel.classList.remove('hidden');
}

function closeModal() {
  const panel = document.getElementById('modalPanel');
  const backdrop = document.getElementById('modalBackdrop');
  if (backdrop) backdrop.classList.add('hidden');
  if (panel) {
    panel.classList.add('hidden');
    panel.classList.remove('modal--fullscreen', 'modal--wide');
  }
}

// Manual trigger for 3-Day Due Alert Scan
async function triggerAlertCheck() {
  const btn = document.getElementById('checkAlertsBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = 'Checking...';
  }
  const backend = (typeof BACKEND_URL !== 'undefined' && BACKEND_URL) ? BACKEND_URL : 'http://localhost:3001';
  try {
    const res = await fetch(`${backend}/api/maintenance/check-alerts`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      if (data.count > 0) {
        alert(`Success: Dispatched ${data.count} advance 3-day maintenance alert email(s) to assigned specialist(s)!`);
        await loadMaintenanceData();
      } else {
        alert('Alert Scan Complete: No active maintenance routines due within 3 days requiring new email alerts.');
      }
    } else {
      alert(`Alert scan error: ${data.error || 'Failed'}`);
    }
  } catch (e) {
    console.error('Failed to trigger alert check:', e);
    alert('Failed to connect to backend server for alert check.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = 'Scan 3-Day Alerts';
    }
  }
}

// Bind globally to window
if (typeof window !== 'undefined') {
  window.filterByCard = filterByCard;
  window.clearCardFilter = clearCardFilter;
  window.filterByEquipmentTag = filterByEquipmentTag;
  window.switchMaintTab = switchMaintTab;
  window.applyFilters = applyFilters;
  window.openScheduleForm = openScheduleForm;
  window.openEquipmentForm = openEquipmentForm;
  window.openExecuteForm = openExecuteForm;
  window.deleteSchedule = deleteSchedule;
  window.deleteEquipment = deleteEquipment;
  window.viewHistoryRecord = viewHistoryRecord;
  window.openModal = openModal;
  window.closeModal = closeModal;
  window.triggerAlertCheck = triggerAlertCheck;
}

