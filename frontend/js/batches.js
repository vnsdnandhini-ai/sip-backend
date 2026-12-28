// Spectroscopic Intelligence Platform - Batch Management Controller
let batchesCache = [];

async function loadBatches() {
  try {
    let state = null;
    if (typeof window !== 'undefined' && typeof window.getOrFetchState === 'function') {
      state = await window.getOrFetchState();
    } else {
      const response = await fetch(`${BACKEND_URL}/api/state`);
      state = await response.json();
    }
    batchesCache = (state && (state.batches || state.projects)) || [];
    appState.batches = batchesCache;
    appState.projects = batchesCache;
    return batchesCache;
  } catch (err) {
    console.error('Failed to load batches:', err);
    return [];
  }
}

function openBatchForm(id = null) {
  const batch = batchesCache.find((item) => item.id === id) || {
    name: '',
    product: '',
    batchNumber: '',
    materialId: '',
    materialName: '',
    supplier: '',
    targetQuantity: '',
    actualQuantity: '',
    department: 'Solid Dosage Formulation',
    line: 'Line-1 (High Shear Granulation)',
    currentStage: 'Raw Material Receipt',
    status: 'Active',
    notes: '',
  };

  const stages = [
    'Raw Material Receipt',
    'Dispensing',
    'Blending',
    'Granulation',
    'Drying',
    'Final Blending',
    'Compression',
    'Final QC'
  ];

  const stageOptions = stages.map(s => 
    `<option value="${s}" ${batch.currentStage === s ? 'selected' : ''}>${s}</option>`
  ).join('');

  openModal(
    id ? 'Edit Pharmaceutical Batch' : 'Register New Manufacturing Batch',
    `<form id="batchForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Batch Name *</label>
        <input id="batchName" type="text" placeholder="e.g. Paracetamol 500mg - Batch Alpha" value="${batch.name || ''}" required />
      </div>
      <div class="form-group">
        <label>Product Name / Formulation *</label>
        <input id="productName" type="text" placeholder="e.g. Paracetamol Tablet USP 500mg" value="${batch.product || ''}" required />
      </div>
      <div class="form-group">
        <label>Batch / Lot Number *</label>
        <input id="batchNumber" type="text" placeholder="e.g. BATCH-2026-0908" value="${batch.batchNumber || ''}" required />
      </div>
      <div class="form-group">
        <label>Raw Material ID</label>
        <input id="materialId" type="text" placeholder="e.g. RM-API-0042" value="${batch.materialId || ''}" />
      </div>
      <div class="form-group">
        <label>Raw Material Name / API</label>
        <input id="materialName" type="text" placeholder="e.g. Tulsi / Acetaminophen Pure" value="${batch.materialName || ''}" />
      </div>
      <div class="form-group">
        <label>Approved Supplier</label>
        <input id="supplier" type="text" placeholder="e.g. Apex Pharma Botanicals Inc." value="${batch.supplier || ''}" />
      </div>
      <div class="form-group">
        <label>Target Quantity (kg)</label>
        <input id="targetQuantity" type="number" step="0.01" placeholder="e.g. 50.00" value="${batch.targetQuantity !== null && batch.targetQuantity !== undefined ? batch.targetQuantity : ''}" />
      </div>
      <div class="form-group">
        <label>Department</label>
        <input id="department" type="text" value="${batch.department || 'Solid Oral Dosage'}" />
      </div>
      <div class="form-group">
        <label>Manufacturing Line</label>
        <input id="line" type="text" value="${batch.line || 'Line 1 - Granulation & Tablet Press'}" />
      </div>
      <div class="form-group">
        <label>Current Process Stage</label>
        <select id="currentStage">${stageOptions}</select>
      </div>
      <div class="form-group">
        <label>Batch Lifecycle Status</label>
        <select id="status">
          <option value="Active" ${batch.status === 'Active' ? 'selected' : ''}>Active</option>
          <option value="Completed" ${batch.status === 'Completed' ? 'selected' : ''}>Completed</option>
          <option value="Paused" ${batch.status === 'Paused' ? 'selected' : ''}>Paused</option>
        </select>
      </div>
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Batch Notes / QC Protocol</label>
        <textarea id="notes" rows="2" placeholder="e.g. Executing under SOP-QA-401 for NIR spectroscopic release.">${batch.notes || ''}</textarea>
      </div>
    </form>`,
    id ? 'Save Changes' : 'Register Batch',
    () => submitBatchForm(id)
  );
}

async function submitBatchForm(id) {
  const name = document.getElementById('batchName').value.trim();
  const product = document.getElementById('productName').value.trim();
  const batchNumber = document.getElementById('batchNumber').value.trim();
  const materialId = document.getElementById('materialId').value.trim();
  const materialName = document.getElementById('materialName').value.trim();
  const supplier = document.getElementById('supplier').value.trim();
  const targetQuantity = document.getElementById('targetQuantity').value.trim();
  const department = document.getElementById('department').value.trim();
  const line = document.getElementById('line').value.trim();
  const currentStage = document.getElementById('currentStage').value;
  const status = document.getElementById('status').value;
  const notes = document.getElementById('notes').value.trim();

  if (!name || !product || !batchNumber) {
    alert('Batch Name, Product Name, and Batch Number are required.');
    return;
  }

  const payload = {
    name, product, batchNumber, materialId, materialName, supplier,
    targetQuantity: targetQuantity ? parseFloat(targetQuantity) : null,
    department, line, currentStage, status, notes
  };

  try {
    let res;
    if (id) {
      res = await fetch(`${BACKEND_URL}/api/batches/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } else {
      res = await fetch(`${BACKEND_URL}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }

    if (!res.ok) {
      throw new Error(`Failed to save: HTTP ${res.status}`);
    }

    recordAudit(id ? `Batch Updated: ${batchNumber}` : `Batch Registered: ${batchNumber}`, 'Batch Management');
    closeModal();
    await refreshBatchTable();

    const continueBtn = document.getElementById("continueMonitoringBtn");
    if (continueBtn) {
      continueBtn.disabled = false;
    }
  } catch (err) {
    console.error('Failed to save batch:', err);
    alert('Failed to save batch record. Check console for details.');
  }
}

async function deleteBatch(id) {
  if (!confirm('Are you sure you want to delete this batch record? All linked quality logs will be affected.')) return;
  try {
    const res = await fetch(`${BACKEND_URL}/api/batches/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    recordAudit('Batch Deleted', 'Batch Management');
    await refreshBatchTable();
  } catch (err) {
    console.error('Failed to delete batch:', err);
    alert('Failed to delete batch. Check console.');
  }
}

function statusBadge(status) {
  const colors = { Active: '#16a34a', Completed: '#2563eb', Paused: '#d97706' };
  const color = colors[status] || '#64748b';
  return `<span style="background:${color}1a;color:${color};border:1px solid ${color}40;padding:3px 10px;border-radius:999px;font-weight:600;font-size:0.8rem;">${status}</span>`;
}

function stageBadge(stage) {
  return `<span style="background:rgba(99,102,241,0.12);color:#4f46e5;border:1px solid rgba(99,102,241,0.25);padding:3px 10px;border-radius:999px;font-weight:600;font-size:0.8rem;white-space:nowrap;">${stage || 'Raw Material Receipt'}</span>`;
}

function renderBatchRows(batches) {
  const tbody = document.querySelector('#batchesTable tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (batches.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:30px;">No pharmaceutical batches found. Click "Create Batch" to start.</td></tr>`;
    return;
  }

  batches.forEach((batch) => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>
        <strong>${batch.name}</strong>
        ${batch.materialName ? `<div style="font-size:0.75rem;color:#64748b;">Material: ${batch.materialName} (${batch.materialId || '-'})</div>` : ''}
      </td>
      <td>${batch.product}</td>
      <td><span style="font-family:monospace;font-weight:600;color:#0f172a;">${batch.batchNumber}</span></td>
      <td>${stageBadge(batch.currentStage)}</td>
      <td>${batch.department || '-'} / ${batch.line || '-'}</td>
      <td>${statusBadge(batch.status)}</td>
      <td style="white-space:nowrap;">
        <button class="button button--primary" style="padding:4px 10px;font-size:0.8rem;margin-right:6px;" onclick="localStorage.setItem('sipActiveBatchId', '${batch.id}'); window.location.href='manufacturing-process.html?id=${batch.id}'">
          8-Step Studio ➔
        </button>
        <button class="button button--secondary" style="padding:4px 10px;font-size:0.8rem;margin-right:6px;" onclick="localStorage.setItem('sipActiveBatchId', '${batch.id}'); window.location.href='batch-details.html?id=${batch.id}'">
          Passport
        </button>
        <button class="table-action-button" onclick="openBatchForm('${batch.id}')" title="Edit Batch">&#9998;</button>
        <button class="table-action-button danger" onclick="deleteBatch('${batch.id}')" title="Delete Batch">&#128465;</button>
      </td>

    `;
    tbody.appendChild(row);
  });

  const countEl = document.getElementById('batchesResultCount');
  if (countEl) countEl.textContent = `${batches.length} batch${batches.length !== 1 ? 's' : ''}`;
}

function applyBatchesFilterAndSort() {
  const filterInput = document.getElementById('batchesFilterInput');
  const statusFilter = document.getElementById('batchesStatusFilter');
  const sortSelect = document.getElementById('batchesSortSelect');

  let filtered = [...batchesCache];

  if (filterInput && filterInput.value.trim()) {
    const query = filterInput.value.trim().toLowerCase();
    filtered = filtered.filter((p) =>
      (p.name && p.name.toLowerCase().includes(query)) ||
      (p.product && p.product.toLowerCase().includes(query)) ||
      (p.batchNumber && p.batchNumber.toLowerCase().includes(query)) ||
      (p.materialName && p.materialName.toLowerCase().includes(query)) ||
      (p.materialId && p.materialId.toLowerCase().includes(query))
    );
  }

  if (statusFilter && statusFilter.value) {
    filtered = filtered.filter((p) => p.status === statusFilter.value);
  }

  if (sortSelect) {
    const [field, direction] = sortSelect.value.split('-');
    filtered.sort((a, b) => {
      const valA = String(a[field] || '').toLowerCase();
      const valB = String(b[field] || '').toLowerCase();
      if (valA < valB) return direction === 'asc' ? -1 : 1;
      if (valA > valB) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  }

  renderBatchRows(filtered);
}

async function refreshBatchTable() {
  const tbody = document.querySelector('#batchesTable tbody');
  if (!tbody) return;

  await loadBatches();
  applyBatchesFilterAndSort();

  const filterInput = document.getElementById('batchesFilterInput');
  const statusFilter = document.getElementById('batchesStatusFilter');
  const sortSelect = document.getElementById('batchesSortSelect');
  if (filterInput && !filterInput.dataset.bound) {
    filterInput.addEventListener('input', applyBatchesFilterAndSort);
    filterInput.dataset.bound = 'true';
  }
  if (statusFilter && !statusFilter.dataset.bound) {
    statusFilter.addEventListener('change', applyBatchesFilterAndSort);
    statusFilter.dataset.bound = 'true';
  }
  if (sortSelect && !sortSelect.dataset.bound) {
    sortSelect.addEventListener('change', applyBatchesFilterAndSort);
    sortSelect.dataset.bound = 'true';
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    refreshMedicineHierarchy();
    refreshBatchTable();
  });
} else {
  refreshMedicineHierarchy();
  refreshBatchTable();
}

// ============================================================================
// Hierarchical Medicine Registration:
// Medicine -> Raw Materials -> Raw Material Batches -> Medicine Production Batch
// ============================================================================

let medicinesCache = [];

function escapeHtml(val) {
  return String(val === null || val === undefined ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadMedicines() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/medicines`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    medicinesCache = await res.json();
    if (!Array.isArray(medicinesCache)) medicinesCache = [];
    return medicinesCache;
  } catch (err) {
    console.error('Failed to load medicines hierarchy:', err);
    return [];
  }
}

function findMedicineById(medicinePk) {
  return medicinesCache.find((m) => m.id === medicinePk) || null;
}

function findRawMaterialById(medicinePk, rawMaterialId) {
  const med = findMedicineById(medicinePk);
  if (!med || !Array.isArray(med.rawMaterials)) return null;
  return med.rawMaterials.find((rm) => rm.id === rawMaterialId) || null;
}

function populateMedicineCategoryFilter() {
  const select = document.getElementById('medicineCategoryFilter');
  if (!select) return;
  const current = select.value;
  const categories = Array.from(
    new Set(medicinesCache.map((m) => (m.category || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  select.innerHTML =
    '<option value="">All Categories</option>' +
    categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  if (categories.includes(current)) {
    select.value = current;
  }
}

function renderMedicineHierarchy() {
  const container = document.getElementById('medicineHierarchyContainer');
  const quickNav = document.getElementById('medicineQuickNav');
  const summaryBadge = document.getElementById('medicineSummaryBadge');
  if (!container) return;

  const query = (document.getElementById('medicineFilterInput')?.value || '').trim().toLowerCase();
  const categoryFilter = (document.getElementById('medicineCategoryFilter')?.value || '').trim();

  const filtered = medicinesCache.filter((med) => {
    if (categoryFilter && (med.category || '').trim() !== categoryFilter) return false;
    if (!query) return true;

    const medMatch =
      (med.medicineName || '').toLowerCase().includes(query) ||
      (med.medicineId || '').toLowerCase().includes(query) ||
      (med.category || '').toLowerCase().includes(query) ||
      (med.strength || '').toLowerCase().includes(query);
    if (medMatch) return true;

    const rmMatch = (med.rawMaterials || []).some((rm) => {
      if (
        (rm.materialName || '').toLowerCase().includes(query) ||
        (rm.specification || '').toLowerCase().includes(query)
      ) {
        return true;
      }
      return (rm.batches || []).some(
        (b) =>
          (b.batchNumber || '').toLowerCase().includes(query) ||
          (b.supplierName || '').toLowerCase().includes(query)
      );
    });
    if (rmMatch) return true;

    return (med.productionBatches || []).some((pb) =>
      (pb.productionBatchNumber || '').toLowerCase().includes(query)
    );
  });

  const totalRm = filtered.reduce((sum, m) => sum + (m.rawMaterials || []).length, 0);
  const totalRmBatches = filtered.reduce(
    (sum, m) =>
      sum + (m.rawMaterials || []).reduce((s2, rm) => s2 + (rm.batches || []).length, 0),
    0
  );
  const totalProdBatches = filtered.reduce(
    (sum, m) => sum + (m.productionBatches || []).length,
    0
  );

  if (summaryBadge) {
    summaryBadge.textContent = `${filtered.length} Medicine${filtered.length !== 1 ? 's' : ''} • ${totalRm} Raw Material${totalRm !== 1 ? 's' : ''} • ${totalRmBatches} RM Batch${totalRmBatches !== 1 ? 'es' : ''} • ${totalProdBatches} Production Batch${totalProdBatches !== 1 ? 'es' : ''}`;
  }

  if (quickNav) {
    quickNav.innerHTML = '';
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="hierarchy-empty-note" style="grid-column:1/-1;text-align:center;padding:30px 20px;">
        <div style="font-size:1rem;font-weight:700;color:#0f172a;margin-bottom:6px;">No medicines registered yet</div>
        <div style="margin-bottom:14px;">Click <strong>+ Add New Medicine</strong> to register a medicine.</div>
        <button class="button button--primary" onclick="openMedicineModal()">+ Add New Medicine</button>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered
    .map((med) => {
      const rawMaterials = med.rawMaterials || [];
      const prodBatches = med.productionBatches || [];
      return `
        <div class="medicine-compact-box" id="med-card-${escapeHtml(med.id)}" onclick="openMedicineDetailPopup('${escapeHtml(med.id)}')">
          <div>
            <div class="medicine-compact-name">${escapeHtml(med.medicineName)}</div>
            <div class="medicine-compact-sub">${escapeHtml(med.medicineId)}${med.strength ? ` • ${escapeHtml(med.strength)}` : ''}</div>
          </div>
          <div class="medicine-compact-counts">
            ${rawMaterials.length} Raw Material${rawMaterials.length !== 1 ? 's' : ''} • ${prodBatches.length} Prod. Batch${prodBatches.length !== 1 ? 'es' : ''}
          </div>
        </div>
      `;
    })
    .join('');

  renderBatchSummaryTable(filtered);
}

function renderBatchSummaryTable(medicinesList) {
  const host = document.getElementById('batchSummaryTableContainer');
  if (!host) return;
  const list = Array.isArray(medicinesList) ? medicinesList : medicinesCache;

  const rows = [];
  let totalRmBatches = 0;
  list.forEach((med) => {
    const medLabel = `${med.medicineName || 'Medicine'}${med.medicineId ? ` (${med.medicineId})` : ''}`;
    (med.rawMaterials || []).forEach((rm) => {
      const rmBatches = sortBatchesNewestFirst(rm.batches || [], `rmb:${rm.id}`);
      totalRmBatches += rmBatches.length;
      const latest = rmBatches[0] || null;
      const latestKey = latest ? `rmb:${latest.id || latest.batchNumber}` : '';
      const latestTsRaw = latest ? getBatchTimestampRaw(latest, latestKey) : '';
      rows.push({
        medicinePk: med.id,
        medicineLabel: medLabel,
        materialName: rm.materialName || 'Raw Material',
        materialCode: rm.materialCode || rm.code || '',
        spec: rm.specification || rm.grade || '-',
        batchCount: rmBatches.length,
        latestBatchNo: latest ? (latest.batchNumber || '-') : '—',
        supplier: latest ? (latest.supplierName || '') : '',
        status: latest ? (latest.qcStatus || latest.status || 'Pending') : 'No Batches',
        tsRaw: latestTsRaw,
        tsLabel: latest ? formatBatchTimestamp(latest, latestKey) : '—',
      });
    });
  });

  host.innerHTML = `
    <div class="data-table-wrapper" style="padding:18px 20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
        <div>
          <h3 style="margin:0;font-size:1.05rem;">Raw Material Summary</h3>
          <div style="font-size:0.8rem;color:#64748b;margin-top:2px;">${rows.length} Raw Material${rows.length !== 1 ? 's' : ''} • ${totalRmBatches} Batch${totalRmBatches !== 1 ? 'es' : ''} Recorded</div>
        </div>
      </div>
      ${rows.length === 0 ? `
        <div style="text-align:center;padding:24px;color:#64748b;font-size:0.86rem;border:1px dashed #cbd5e1;border-radius:10px;">
          No raw materials registered yet. Click a medicine card above to add raw materials.
        </div>
      ` : `
        <div style="overflow-x:auto;">
          <table class="data-table" style="width:100%;border-collapse:collapse;">
            <thead>
              <tr>
                <th>Raw Material</th>
                <th>Medicine</th>
                <th>Specification / Grade</th>
                <th>Batches</th>
                <th>Latest Batch</th>
                <th>Status</th>
                <th>Last Updated</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td style="font-weight:700;">
                    ${escapeHtml(r.materialName)}
                    ${r.materialCode ? `<span style="font-family:monospace;font-size:0.75rem;color:#64748b;margin-left:6px;">(${escapeHtml(r.materialCode)})</span>` : ''}
                  </td>
                  <td style="font-weight:600;">${escapeHtml(r.medicineLabel)}</td>
                  <td>${escapeHtml(r.spec)}</td>
                  <td>
                    <span class="badge" style="background:#e0f2fe;color:#0369a1;font-weight:700;">${r.batchCount}</span>
                  </td>
                  <td style="font-family:monospace;font-size:0.82rem;">
                    ${escapeHtml(r.latestBatchNo)}${r.supplier ? `<div style="font-family:inherit;font-size:0.74rem;color:#64748b;">${escapeHtml(r.supplier)}</div>` : ''}
                  </td>
                  <td>${r.batchCount > 0 ? statusBadge(r.status) : '<span class="badge" style="background:#f1f5f9;color:#64748b;">No Batches</span>'}</td>
                  <td style="font-size:0.8rem;color:#64748b;white-space:nowrap;">${escapeHtml(r.tsLabel)}</td>
                  <td>
                    <button type="button" class="button button--secondary" onclick="openMedicineDetailPopup('${escapeHtml(r.medicinePk)}')" style="padding:4px 10px;font-size:0.76rem;">View</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

let activeDetailMedicineId = null;

function getBatchTimestampMap() {
  try { return JSON.parse(localStorage.getItem('sipBatchTimestamps') || '{}') || {}; } catch (e) { return {}; }
}

function saveBatchTimestamp(key) {
  if (!key) return;
  const map = getBatchTimestampMap();
  map[String(key)] = new Date().toISOString();
  try { localStorage.setItem('sipBatchTimestamps', JSON.stringify(map)); } catch (e) {}
}

function getBatchTimestampRaw(b, fallbackKey) {
  const map = getBatchTimestampMap();
  return (b && (b.updatedAt || b.createdAt || b.created_at)) || (b && b.id && map[String(b.id)]) || (fallbackKey && map[String(fallbackKey)]) || '';
}

function formatBatchTimestamp(b, fallbackKey) {
  const raw = getBatchTimestampRaw(b, fallbackKey);
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function sortBatchesNewestFirst(list, keyPrefix) {
  return (list || []).slice().sort((a, b) => {
    const ta = new Date(getBatchTimestampRaw(a, `${keyPrefix}:${a.batchNumber || a.productionBatchNumber || ''}`) || a.manufacturingDate || 0).getTime() || 0;
    const tb = new Date(getBatchTimestampRaw(b, `${keyPrefix}:${b.batchNumber || b.productionBatchNumber || ''}`) || b.manufacturingDate || 0).getTime() || 0;
    return tb - ta;
  });
}

function buildMedicineDetailHtml(med) {
  const rawMaterials = med.rawMaterials || [];
  const prodBatches = med.productionBatches || [];

  const rawMaterialsHtml =
    rawMaterials.length === 0
      ? `<div class="hierarchy-empty-note">No raw materials added yet.</div>`
      : rawMaterials
          .map((rm) => {
            const allBatches = sortBatchesNewestFirst(rm.batches || [], `rm:${rm.id}`);
            const recentBatches = allBatches.slice(0, 3);
            const olderCount = allBatches.length - recentBatches.length;
            const batchesHtml =
              allBatches.length === 0
                ? `<div class="hierarchy-empty-note">No batches recorded for ${escapeHtml(rm.materialName)}.</div>`
                : `
                  <div class="data-table-wrapper" style="margin-top:8px;">
                    <table class="data-table" style="font-size:0.84rem;">
                      <thead>
                        <tr>
                          <th>Batch #</th>
                          <th>Supplier</th>
                          <th>Quantity</th>
                          <th>Mfg Date</th>
                          <th>Expiry Date</th>
                          <th>Timestamp</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${recentBatches
                          .map(
                            (b) => `
                              <tr>
                                <td style="font-family:monospace;font-weight:600;">${escapeHtml(b.batchNumber)}</td>
                                <td>${escapeHtml(b.supplierName || '-')}</td>
                                <td>${escapeHtml(b.batchQuantity || '-')}</td>
                                <td>${escapeHtml(b.manufacturingDate || '-')}</td>
                                <td>${escapeHtml(b.expiryDate || '-')}</td>
                                <td style="font-size:0.78rem;color:#475569;white-space:nowrap;">${escapeHtml(formatBatchTimestamp(b, `rm:${rm.id}:${b.batchNumber}`))}</td>
                                <td style="white-space:nowrap;">
                                  <button type="button" class="table-action-button" title="Edit Batch" onclick="openRmBatchModal('${escapeHtml(med.id)}','${escapeHtml(rm.id)}','${escapeHtml(b.id)}')">&#9998;</button>
                                  <button type="button" class="table-action-button danger" title="Delete Batch" onclick="deleteRmBatch('${escapeHtml(b.id)}')">&#128465;</button>
                                </td>
                              </tr>
                            `
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                  <div style="display:flex;justify-content:flex-end;margin-top:6px;">
                    <button type="button" onclick="openRmBatchHistoryModal('${escapeHtml(med.id)}','${escapeHtml(rm.id)}')" style="background:none;border:none;color:var(--primary,#2563eb);font-size:0.78rem;font-weight:600;cursor:pointer;padding:2px 4px;text-decoration:underline;text-underline-offset:3px;">${olderCount > 0 ? `Show Old History (${allBatches.length} total • +${olderCount} older)` : 'Show Old History'}</button>
                  </div>
                `;

            return `
              <div class="raw-material-node">
                <div class="raw-material-header">
                  <div>
                    <div class="raw-material-title">${escapeHtml(rm.materialName)}</div>
                    <div class="raw-material-meta">
                      <span><strong>Grade / Spec:</strong> ${escapeHtml(rm.specification || '-')}</span>
                      <span><strong>Qty / Batch:</strong> ${escapeHtml(rm.quantityPerBatch || '-')}</span>
                    </div>
                  </div>
                  <div class="medicine-actions">
                    <button type="button" class="button button--primary btn-xs" onclick="openRmBatchModal('${escapeHtml(med.id)}','${escapeHtml(rm.id)}')">+ Add Batch</button>
                    <button type="button" class="table-action-button" title="Edit Raw Material" onclick="openRawMaterialModal('${escapeHtml(med.id)}','${escapeHtml(rm.id)}')">&#9998;</button>
                    <button type="button" class="table-action-button danger" title="Delete Raw Material" onclick="deleteRawMaterial('${escapeHtml(rm.id)}')">&#128465;</button>
                  </div>
                </div>
                <div class="rm-batch-branch">
                  ${batchesHtml}
                </div>
              </div>
            `;
          })
          .join('');

  const sortedProdBatches = sortBatchesNewestFirst(prodBatches, `pb:${med.id}`);
  const recentProdBatches = sortedProdBatches.slice(0, 3);
  const olderProdCount = sortedProdBatches.length - recentProdBatches.length;

  const prodBatchesHtml =
    sortedProdBatches.length === 0
      ? `<div class="hierarchy-empty-note">No production batches registered yet.</div>`
      : `
        <div class="data-table-wrapper">
          <table class="data-table" style="font-size:0.85rem;">
            <thead>
              <tr>
                <th>Production Batch #</th>
                <th>Target Qty</th>
                <th>Mfg Date</th>
                <th>Expiry Date</th>
                <th>Timestamp</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${recentProdBatches
                .map(
                  (pb) => `
                    <tr>
                      <td style="font-family:monospace;font-weight:700;">${escapeHtml(pb.productionBatchNumber)}</td>
                      <td>${escapeHtml(pb.targetQuantity || '-')}</td>
                      <td>${escapeHtml(pb.manufacturingDate || '-')}</td>
                      <td>${escapeHtml(pb.expiryDate || '-')}</td>
                      <td style="font-size:0.78rem;color:#475569;white-space:nowrap;">${escapeHtml(formatBatchTimestamp(pb, `pb:${med.id}:${pb.productionBatchNumber}`))}</td>
                      <td style="white-space:nowrap;">
                        ${
                          pb.linkedProjectId
                            ? `<button type="button" class="button button--primary btn-xs" style="margin-right:4px;" onclick="localStorage.setItem('sipActiveBatchId', '${escapeHtml(pb.linkedProjectId)}'); window.location.href='manufacturing-process.html?id=${escapeHtml(pb.linkedProjectId)}'">8-Step Studio ➔</button>
                               <button type="button" class="button button--secondary btn-xs" style="margin-right:4px;" onclick="localStorage.setItem('sipActiveBatchId', '${escapeHtml(pb.linkedProjectId)}'); window.location.href='batch-details.html?id=${escapeHtml(pb.linkedProjectId)}'">Passport</button>`
                            : ''
                        }
                        <button type="button" class="table-action-button" title="Edit Production Batch" onclick="openProductionBatchModal('${escapeHtml(med.id)}','${escapeHtml(pb.id)}')">&#9998;</button>
                        <button type="button" class="table-action-button danger" title="Delete Production Batch" onclick="deleteProductionBatch('${escapeHtml(pb.id)}')">&#128465;</button>
                      </td>
                    </tr>
                  `
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:6px;">
          <button type="button" onclick="openProdBatchHistoryModal('${escapeHtml(med.id)}')" style="background:none;border:none;color:var(--primary,#2563eb);font-size:0.78rem;font-weight:600;cursor:pointer;padding:2px 4px;text-decoration:underline;text-underline-offset:3px;">${olderProdCount > 0 ? `Show Old History (${sortedProdBatches.length} total • +${olderProdCount} older)` : 'Show Old History'}</button>
        </div>
      `;

  return `
    <div class="medicine-card-header">
      <div>
        <div class="medicine-title-row">
          <span class="medicine-id-pill">${escapeHtml(med.medicineId)}</span>
          ${med.category ? `<span class="medicine-id-pill">${escapeHtml(med.category)}</span>` : ''}
          ${med.strength ? `<span class="medicine-id-pill">${escapeHtml(med.strength)}</span>` : ''}
        </div>
      </div>
      <div class="medicine-actions">
        <button type="button" class="table-action-button" title="Edit Medicine" onclick="openMedicineModal('${escapeHtml(med.id)}')">&#9998;</button>
        <button type="button" class="table-action-button danger" title="Delete Medicine" onclick="deleteMedicine('${escapeHtml(med.id)}')">&#128465;</button>
      </div>
    </div>

    <div class="hierarchy-branch">
      <div class="hierarchy-section-header">
        <span class="hierarchy-section-title">Raw Materials (${rawMaterials.length})</span>
        <button type="button" class="button button--primary btn-xs" onclick="openRawMaterialModal('${escapeHtml(med.id)}')">+ Add Raw Material</button>
      </div>
      ${rawMaterialsHtml}
    </div>

    <div class="production-branch">
      <div class="hierarchy-section-header">
        <span class="hierarchy-section-title">Production Batches (${prodBatches.length})</span>
        <button type="button" class="button button--secondary btn-xs" onclick="openProductionBatchModal('${escapeHtml(med.id)}')">+ Add Production Batch</button>
      </div>
      ${prodBatchesHtml}
    </div>

    <div class="form-actions" style="margin-top:18px;">
      <button type="button" class="button button--secondary" onclick="activeDetailMedicineId=null; closeModal()">Close</button>
    </div>
  `;
}

function openMedicineDetailPopup(medicinePk) {
  const med = findMedicineById(medicinePk);
  if (!med) return;
  activeDetailMedicineId = medicinePk;
  const panel = document.getElementById('modalPanel');
  if (panel) panel.classList.add('modal--wide');
  openModal(escapeHtml(med.medicineName), buildMedicineDetailHtml(med));
}

async function refreshMedicineHierarchy() {
  if (!document.getElementById('medicineHierarchyContainer')) return;
  await loadMedicines();
  populateMedicineCategoryFilter();
  renderMedicineHierarchy();

  const filterInput = document.getElementById('medicineFilterInput');
  const categoryFilter = document.getElementById('medicineCategoryFilter');
  if (filterInput && !filterInput.dataset.bound) {
    filterInput.addEventListener('input', renderMedicineHierarchy);
    filterInput.dataset.bound = 'true';
  }
  if (categoryFilter && !categoryFilter.dataset.bound) {
    categoryFilter.addEventListener('change', renderMedicineHierarchy);
    categoryFilter.dataset.bound = 'true';
  }
}

// --- Level 1: Medicine Modal & Actions ---
function openMedicineModal(id = null) {
  document.getElementById('modalPanel')?.classList.remove('modal--wide');
  const med = id ? findMedicineById(id) : null;
  const data = med || { medicineName: '', medicineId: '', category: '', strength: '' };

  openModal(
    id ? 'Edit Medicine Details' : 'Add New Medicine',
    `<form id="medicineForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      <div class="form-group">
        <label>Medicine Name *</label>
        <input id="medNameInput" type="text" placeholder="e.g. Paracetamol" value="${escapeHtml(data.medicineName)}" required />
      </div>
      <div class="form-group">
        <label>Medicine ID *</label>
        <input id="medIdInput" type="text" placeholder="e.g. MED-PARA-500" value="${escapeHtml(data.medicineId)}" required />
      </div>
      <div class="form-group">
        <label>Medicine Category</label>
        <input id="medCategoryInput" type="text" placeholder="e.g. Solid Oral Tablet / Analgesic" value="${escapeHtml(data.category)}" />
      </div>
      <div class="form-group">
        <label>Strength / Dosage</label>
        <input id="medStrengthInput" type="text" placeholder="e.g. 500 mg" value="${escapeHtml(data.strength)}" />
      </div>
    </form>`,
    id ? 'Save Medicine' : 'Add Medicine',
    () => submitMedicineForm(id)
  );
}

async function submitMedicineForm(id) {
  const medicineName = document.getElementById('medNameInput').value.trim();
  const medicineId = document.getElementById('medIdInput').value.trim();
  const category = document.getElementById('medCategoryInput').value.trim();
  const strength = document.getElementById('medStrengthInput').value.trim();

  if (!medicineName || !medicineId) {
    alert('Medicine Name and Medicine ID are required.');
    return;
  }

  try {
    const res = await fetch(
      id ? `${BACKEND_URL}/api/medicines/${encodeURIComponent(id)}` : `${BACKEND_URL}/api/medicines`,
      {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ medicineName, medicineId, category, strength }),
      }
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || `Failed to save medicine (HTTP ${res.status}).`);
      return;
    }
    recordAudit(
      id ? `Medicine Updated: ${medicineName} (${medicineId})` : `Medicine Registered: ${medicineName} (${medicineId})`,
      'Medicine Registration'
    );
    closeModal();
    await refreshMedicineHierarchy();
    if (!id && body && body.id) {
      openRawMaterialModal(body.id, null, true);
    }
  } catch (err) {
    console.error('Failed to save medicine:', err);
    alert('Failed to save medicine. Please check backend connection.');
  }
}

async function deleteMedicine(id) {
  const med = findMedicineById(id);
  const label = med ? `${med.medicineName} (${med.medicineId})` : 'this medicine';
  if (!confirm(`Delete ${label} and all its linked raw materials, raw material batches, and production batches?`)) {
    return;
  }
  try {
    const res = await fetch(`${BACKEND_URL}/api/medicines/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    recordAudit(`Medicine Deleted: ${label}`, 'Medicine Registration');
    activeDetailMedicineId = null;
    closeModal();
    await refreshMedicineHierarchy();
  } catch (err) {
    console.error('Failed to delete medicine:', err);
    alert('Failed to delete medicine.');
  }
}

// --- Level 2: Raw Material Modal & Actions ---
function openRawMaterialModal(medicinePk, rawMaterialId = null, guided = false) {
  document.getElementById('modalPanel')?.classList.remove('modal--wide');
  const med = findMedicineById(medicinePk);
  const rm = rawMaterialId ? findRawMaterialById(medicinePk, rawMaterialId) : null;
  const data = rm || { materialName: '', specification: '', quantityPerBatch: '' };
  const guidedHint = guided
    ? `<div style="grid-column:1/-1;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;font-size:0.84rem;color:#334155;">
         <strong>Next Step (Optional):</strong> Add a raw material for <strong>${escapeHtml(med ? med.medicineName : '')}</strong>, or click <strong>Cancel</strong> to skip and add raw materials anytime later.
       </div>`
    : '';

  openModal(
    rawMaterialId
      ? `Edit Raw Material (${med ? med.medicineName : ''})`
      : `Add Raw Material to ${med ? med.medicineName : 'Medicine'}`,
    `<form id="rawMaterialForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      ${guidedHint}
      <div class="form-group" style="grid-column: 1/-1;">
        <label>Raw Material Name *</label>
        <input id="rmNameInput" type="text" placeholder="e.g. Paracetamol API / Maize Starch / Povidone K30" value="${escapeHtml(data.materialName)}" required />
      </div>
      <div class="form-group">
        <label>Material Specification / Grade</label>
        <input id="rmSpecInput" type="text" placeholder="e.g. USP / IP / BP Ph. Eur. Grade" value="${escapeHtml(data.specification)}" />
      </div>
      <div class="form-group">
        <label>Quantity per Medicine Batch</label>
        <input id="rmQtyInput" type="text" placeholder="e.g. 25.0 kg" value="${escapeHtml(data.quantityPerBatch)}" />
      </div>
    </form>`,
    rawMaterialId ? 'Save Raw Material' : 'Add Raw Material',
    () => submitRawMaterialForm(medicinePk, rawMaterialId, guided)
  );
}

async function submitRawMaterialForm(medicinePk, rawMaterialId, guided = false) {
  const materialName = document.getElementById('rmNameInput').value.trim();
  const specification = document.getElementById('rmSpecInput').value.trim();
  const quantityPerBatch = document.getElementById('rmQtyInput').value.trim();

  if (!materialName) {
    alert('Raw Material Name is required.');
    return;
  }

  try {
    const url = rawMaterialId
      ? `${BACKEND_URL}/api/raw-materials/${encodeURIComponent(rawMaterialId)}`
      : `${BACKEND_URL}/api/medicines/${encodeURIComponent(medicinePk)}/raw-materials`;
    const res = await fetch(url, {
      method: rawMaterialId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ materialName, specification, quantityPerBatch }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || `Failed to save raw material (HTTP ${res.status}).`);
      return;
    }
    recordAudit(
      rawMaterialId ? `Raw Material Updated: ${materialName}` : `Raw Material Added: ${materialName}`,
      'Medicine Registration'
    );
    closeModal();
    await refreshMedicineHierarchy();
    if (!rawMaterialId && body && body.id) {
      openRmBatchModal(medicinePk, body.id, null, guided);
    }
  } catch (err) {
    console.error('Failed to save raw material:', err);
    alert('Failed to save raw material.');
  }
}

async function deleteRawMaterial(rawMaterialId) {
  if (!confirm('Delete this raw material and all of its incoming batch records?')) return;
  try {
    const res = await fetch(`${BACKEND_URL}/api/raw-materials/${encodeURIComponent(rawMaterialId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    recordAudit('Raw Material Deleted', 'Medicine Registration');
    await refreshMedicineHierarchy();
    if (activeDetailMedicineId) openMedicineDetailPopup(activeDetailMedicineId);
  } catch (err) {
    console.error('Failed to delete raw material:', err);
    alert('Failed to delete raw material.');
  }
}

// --- Level 3: Individual Raw Material Batch Modal & Actions ---
function openRmBatchModal(medicinePk, rawMaterialId, batchId = null, guided = false) {
  document.getElementById('modalPanel')?.classList.remove('modal--wide');
  const med = findMedicineById(medicinePk);
  const rm = findRawMaterialById(medicinePk, rawMaterialId);
  const existing = batchId && rm ? (rm.batches || []).find((b) => b.id === batchId) : null;
  const data = existing || {
    batchNumber: '',
    supplierName: '',
    batchQuantity: '',
    manufacturingDate: '',
    expiryDate: '',
  };
  const guidedHint = !batchId
    ? `<div style="grid-column:1/-1;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;font-size:0.84rem;color:#334155;">
         <strong>Batch Details (Optional):</strong> Enter incoming batch details for <strong>${escapeHtml(rm ? rm.materialName : '')}</strong>, or click <strong>Cancel</strong> to skip and add batches anytime later.
       </div>`
    : '';

  openModal(
    batchId
      ? `Edit Raw Material Batch (${rm ? rm.materialName : ''})`
      : `Add Raw Material Batch — ${rm ? rm.materialName : ''} (${med ? med.medicineName : ''})`,
    `<form id="rmBatchForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      ${guidedHint}
      <div class="form-group">
        <label>Raw Material Batch Number *</label>
        <input id="rmbNumberInput" type="text" placeholder="e.g. RM-LOT-2026-001" value="${escapeHtml(data.batchNumber)}" required />
      </div>
      <div class="form-group">
        <label>Supplier Name *</label>
        <input id="rmbSupplierInput" type="text" placeholder="e.g. Apex Chemopharma Ltd." value="${escapeHtml(data.supplierName)}" required />
      </div>
      <div class="form-group">
        <label>Batch Quantity *</label>
        <input id="rmbQtyInput" type="text" placeholder="e.g. 100 kg" value="${escapeHtml(data.batchQuantity)}" required />
      </div>
      <div class="form-group">
        <label>Manufacturing Date</label>
        <input id="rmbMfgInput" type="date" value="${escapeHtml(data.manufacturingDate)}" />
      </div>
      <div class="form-group">
        <label>Expiry Date</label>
        <input id="rmbExpInput" type="date" value="${escapeHtml(data.expiryDate)}" />
      </div>
    </form>`,
    batchId ? 'Save Batch' : 'Add Batch',
    () => submitRmBatchForm(medicinePk, rawMaterialId, batchId, guided)
  );
}

async function submitRmBatchForm(medicinePk, rawMaterialId, batchId, guided = false) {
  const batchNumber = document.getElementById('rmbNumberInput').value.trim();
  const supplierName = document.getElementById('rmbSupplierInput').value.trim();
  const batchQuantity = document.getElementById('rmbQtyInput').value.trim();
  const manufacturingDate = document.getElementById('rmbMfgInput').value;
  const expiryDate = document.getElementById('rmbExpInput').value;

  if (!batchNumber || !supplierName || !batchQuantity) {
    alert('Raw Material Batch Number, Supplier Name, and Batch Quantity are required.');
    return;
  }
  if (manufacturingDate && expiryDate && new Date(expiryDate) < new Date(manufacturingDate)) {
    alert('Expiry Date cannot be earlier than Manufacturing Date.');
    return;
  }

  try {
    const url = batchId
      ? `${BACKEND_URL}/api/raw-material-batches/${encodeURIComponent(batchId)}`
      : `${BACKEND_URL}/api/raw-materials/${encodeURIComponent(rawMaterialId)}/batches`;
    const res = await fetch(url, {
      method: batchId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        batchNumber,
        supplierName,
        batchQuantity,
        manufacturingDate,
        expiryDate,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || `Failed to save raw material batch (HTTP ${res.status}).`);
      return;
    }
    saveBatchTimestamp(batchId || `rm:${rawMaterialId}:${batchNumber}`);
    if (body && body.id) saveBatchTimestamp(body.id);
    recordAudit(
      batchId ? `Raw Material Batch Updated: ${batchNumber}` : `Raw Material Batch Added: ${batchNumber}`,
      'Medicine Registration'
    );
    closeModal();
    await refreshMedicineHierarchy();
    if (!batchId && guided) {
      openProductionBatchModal(medicinePk, null, true);
    }
  } catch (err) {
    console.error('Failed to save raw material batch:', err);
    alert('Failed to save raw material batch.');
  }
}

async function deleteRmBatch(batchId) {
  if (!confirm('Delete this raw material batch record?')) return;
  try {
    const res = await fetch(`${BACKEND_URL}/api/raw-material-batches/${encodeURIComponent(batchId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    recordAudit('Raw Material Batch Deleted', 'Medicine Registration');
    await refreshMedicineHierarchy();
    if (activeDetailMedicineId) openMedicineDetailPopup(activeDetailMedicineId);
  } catch (err) {
    console.error('Failed to delete raw material batch:', err);
    alert('Failed to delete raw material batch.');
  }
}

// --- Level 4: Medicine Production Batch Modal & Actions ---
function openProductionBatchModal(medicinePk, prodBatchId = null, guided = false) {
  document.getElementById('modalPanel')?.classList.remove('modal--wide');
  const med = findMedicineById(medicinePk);
  const existing =
    prodBatchId && med ? (med.productionBatches || []).find((pb) => pb.id === prodBatchId) : null;
  const data = existing || {
    productionBatchNumber: '',
    manufacturingDate: '',
    targetQuantity: '',
    expiryDate: '',
  };
  const guidedHint = guided
    ? `<div style="grid-column:1/-1;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;font-size:0.84rem;color:#334155;">
         <strong>Final Step (Optional):</strong> Register the production batch for <strong>${escapeHtml(med ? med.medicineName : '')}</strong>, or click <strong>Cancel</strong> to skip and add it later.
       </div>`
    : '';

  openModal(
    prodBatchId
      ? `Edit Production Batch (${med ? med.medicineName : ''})`
      : `Register Production Batch — ${med ? med.medicineName : ''}`,
    `<form id="prodBatchForm" class="panel-form" style="display:grid; grid-template-columns: 1fr 1fr; gap: 14px;">
      ${guidedHint}
      <div class="form-group">
        <label>Production Batch Number *</label>
        <input id="pbNumberInput" type="text" placeholder="e.g. PROD-2026-0101" value="${escapeHtml(data.productionBatchNumber)}" required />
      </div>
      <div class="form-group">
        <label>Target Production Quantity *</label>
        <input id="pbTargetQtyInput" type="text" placeholder="e.g. 50000 tablets / 25 kg" value="${escapeHtml(data.targetQuantity)}" required />
      </div>
      <div class="form-group">
        <label>Manufacturing Date *</label>
        <input id="pbMfgInput" type="date" value="${escapeHtml(data.manufacturingDate)}" required />
      </div>
      <div class="form-group">
        <label>Expiry Date *</label>
        <input id="pbExpInput" type="date" value="${escapeHtml(data.expiryDate)}" required />
      </div>
    </form>`,
    prodBatchId ? 'Save Production Batch' : 'Register Production Batch',
    () => submitProductionBatchForm(medicinePk, prodBatchId)
  );
}

async function submitProductionBatchForm(medicinePk, prodBatchId) {
  const productionBatchNumber = document.getElementById('pbNumberInput').value.trim();
  const targetQuantity = document.getElementById('pbTargetQtyInput').value.trim();
  const manufacturingDate = document.getElementById('pbMfgInput').value;
  const expiryDate = document.getElementById('pbExpInput').value;

  if (!productionBatchNumber || !targetQuantity || !manufacturingDate || !expiryDate) {
    alert('Production Batch Number, Target Production Quantity, Manufacturing Date, and Expiry Date are required.');
    return;
  }
  if (new Date(expiryDate) < new Date(manufacturingDate)) {
    alert('Expiry Date cannot be earlier than Manufacturing Date.');
    return;
  }

  try {
    const url = prodBatchId
      ? `${BACKEND_URL}/api/production-batches/${encodeURIComponent(prodBatchId)}`
      : `${BACKEND_URL}/api/medicines/${encodeURIComponent(medicinePk)}/production-batches`;
    const res = await fetch(url, {
      method: prodBatchId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productionBatchNumber,
        targetQuantity,
        manufacturingDate,
        expiryDate,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(body.error || `Failed to save production batch (HTTP ${res.status}).`);
      return;
    }
    saveBatchTimestamp(prodBatchId || `pb:${medicinePk}:${productionBatchNumber}`);
    if (body && body.id) saveBatchTimestamp(body.id);
    recordAudit(
      prodBatchId
        ? `Production Batch Updated: ${productionBatchNumber}`
        : `Production Batch Registered: ${productionBatchNumber}`,
      'Medicine Registration'
    );
    closeModal();
    if (typeof window.invalidateStateCache === 'function') {
      window.invalidateStateCache();
    }
    await refreshMedicineHierarchy();
    await refreshBatchTable();
  } catch (err) {
    console.error('Failed to save production batch:', err);
    alert('Failed to save production batch.');
  }
}

async function deleteProductionBatch(prodBatchId) {
  if (!confirm('Delete this production batch record?')) return;
  try {
    const res = await fetch(`${BACKEND_URL}/api/production-batches/${encodeURIComponent(prodBatchId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    recordAudit('Production Batch Deleted', 'Medicine Registration');
    if (typeof window.invalidateStateCache === 'function') {
      window.invalidateStateCache();
    }
    await refreshMedicineHierarchy();
    await refreshBatchTable();
    if (activeDetailMedicineId) openMedicineDetailPopup(activeDetailMedicineId);
  } catch (err) {
    console.error('Failed to delete production batch:', err);
    alert('Failed to delete production batch.');
  }
}

window.openRmBatchHistoryModal = function openRmBatchHistoryModal(medicinePk, rawMaterialId) {
  const med = (medicinesCache || []).find((m) => m.id === medicinePk);
  const rm = med && (med.rawMaterials || []).find((r) => r.id === rawMaterialId);
  if (!med || !rm) return;
  const allBatches = sortBatchesNewestFirst(rm.batches || [], `rm:${rm.id}`);

  const rowsHtml = allBatches
    .map(
      (b) => `
        <tr class="batch-history-row">
          <td style="font-family:monospace;font-weight:600;">${escapeHtml(b.batchNumber)}</td>
          <td>${escapeHtml(b.supplierName || '-')}</td>
          <td>${escapeHtml(b.batchQuantity || '-')}</td>
          <td>${escapeHtml(b.manufacturingDate || '-')}</td>
          <td>${escapeHtml(b.expiryDate || '-')}</td>
          <td style="font-size:0.78rem;color:#475569;white-space:nowrap;">${escapeHtml(formatBatchTimestamp(b, `rm:${rm.id}:${b.batchNumber}`))}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="table-action-button" title="Edit Batch" onclick="openRmBatchModal('${escapeHtml(med.id)}','${escapeHtml(rm.id)}','${escapeHtml(b.id)}')">&#9998;</button>
            <button type="button" class="table-action-button danger" title="Delete Batch" onclick="deleteRmBatch('${escapeHtml(b.id)}')">&#128465;</button>
          </td>
        </tr>
      `
    )
    .join('');

  document.getElementById('modalPanel')?.classList.add('modal--wide');
  openModal(
    `Batch History — ${escapeHtml(rm.materialName)} (${allBatches.length})`,
    `<div style="margin-bottom:10px;">
       <input type="search" placeholder="Search batch #, supplier, date..." oninput="window.filterBatchHistoryPopup(this.value)" style="width:100%;padding:7px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.84rem;" />
     </div>
     <div class="data-table-wrapper" style="max-height:380px;overflow-y:auto;">
       <table class="data-table" style="font-size:0.84rem;">
         <thead>
           <tr>
             <th>Batch #</th>
             <th>Supplier</th>
             <th>Quantity</th>
             <th>Mfg Date</th>
             <th>Expiry Date</th>
             <th>Timestamp</th>
             <th>Actions</th>
           </tr>
         </thead>
         <tbody id="batchHistoryTbody">
           ${rowsHtml || '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:16px;">No batch history recorded.</td></tr>'}
         </tbody>
       </table>
     </div>
     <div class="form-actions" style="margin-top:14px;justify-content:space-between;">
       <button type="button" class="button button--secondary" onclick="openMedicineDetailPopup('${escapeHtml(med.id)}')">← Back to ${escapeHtml(med.medicineName)}</button>
       <button type="button" class="button button--primary" onclick="closeModal()">Close</button>
     </div>`
  );
};

window.openProdBatchHistoryModal = function openProdBatchHistoryModal(medicinePk) {
  const med = (medicinesCache || []).find((m) => m.id === medicinePk);
  if (!med) return;
  const allBatches = sortBatchesNewestFirst(med.productionBatches || [], `pb:${med.id}`);

  const rowsHtml = allBatches
    .map(
      (pb) => `
        <tr class="batch-history-row">
          <td style="font-family:monospace;font-weight:700;">${escapeHtml(pb.productionBatchNumber)}</td>
          <td>${escapeHtml(pb.targetQuantity || '-')}</td>
          <td>${escapeHtml(pb.manufacturingDate || '-')}</td>
          <td>${escapeHtml(pb.expiryDate || '-')}</td>
          <td style="font-size:0.78rem;color:#475569;white-space:nowrap;">${escapeHtml(formatBatchTimestamp(pb, `pb:${med.id}:${pb.productionBatchNumber}`))}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="table-action-button" title="Edit Production Batch" onclick="openProductionBatchModal('${escapeHtml(med.id)}','${escapeHtml(pb.id)}')">&#9998;</button>
            <button type="button" class="table-action-button danger" title="Delete Production Batch" onclick="deleteProductionBatch('${escapeHtml(pb.id)}')">&#128465;</button>
          </td>
        </tr>
      `
    )
    .join('');

  document.getElementById('modalPanel')?.classList.add('modal--wide');
  openModal(
    `Production Batch History — ${escapeHtml(med.medicineName)} (${allBatches.length})`,
    `<div style="margin-bottom:10px;">
       <input type="search" placeholder="Search production batch #, date..." oninput="window.filterBatchHistoryPopup(this.value)" style="width:100%;padding:7px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.84rem;" />
     </div>
     <div class="data-table-wrapper" style="max-height:380px;overflow-y:auto;">
       <table class="data-table" style="font-size:0.84rem;">
         <thead>
           <tr>
             <th>Production Batch #</th>
             <th>Target Qty</th>
             <th>Mfg Date</th>
             <th>Expiry Date</th>
             <th>Timestamp</th>
             <th>Actions</th>
           </tr>
         </thead>
         <tbody id="batchHistoryTbody">
           ${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:16px;">No production batch history recorded.</td></tr>'}
         </tbody>
       </table>
     </div>
     <div class="form-actions" style="margin-top:14px;justify-content:space-between;">
       <button type="button" class="button button--secondary" onclick="openMedicineDetailPopup('${escapeHtml(med.id)}')">← Back to ${escapeHtml(med.medicineName)}</button>
       <button type="button" class="button button--primary" onclick="closeModal()">Close</button>
     </div>`
  );
};

window.filterBatchHistoryPopup = function filterBatchHistoryPopup(query) {
  const tbody = document.getElementById('batchHistoryTbody');
  if (!tbody) return;
  const q = String(query || '').trim().toLowerCase();
  tbody.querySelectorAll('.batch-history-row').forEach((row) => {
    const match = !q || (row.textContent || '').toLowerCase().includes(q);
    row.style.display = match ? '' : 'none';
  });
};
