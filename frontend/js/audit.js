async function refreshAuditTable() {
  const tbody = document.querySelector('#auditTable tbody');
  if (!tbody) return;

  try {
    const response = await fetch(`${BACKEND_URL}/api/state`);
    const state = await response.json();
    const entries = state.auditTrail || [];

    tbody.innerHTML = '';

    if (entries.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:20px;">No audit entries recorded yet.</td></tr>`;
      return;
    }

    const displayEntries = entries.slice(0, 100);
    displayEntries.forEach((entry) => {
      const row = document.createElement('tr');

      // Format timestamp spaciously into clean YYYY-MM-DD | HH:mm:ss
      let formattedTimestamp = '-';
      if (entry.timestamp) {
        try {
          const d = new Date(entry.timestamp);
          if (!isNaN(d.getTime())) {
            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            const hours = String(d.getHours()).padStart(2, '0');
            const mins = String(d.getMinutes()).padStart(2, '0');
            const secs = String(d.getSeconds()).padStart(2, '0');
            formattedTimestamp = `
              <div class="audit-time-container">
                <span class="audit-date-badge">${year}-${month}-${day}</span>
                <span style="opacity:0.35;">|</span>
                <span class="audit-time-badge">${hours}:${mins}:${secs}</span>
              </div>
            `;
          } else {
            formattedTimestamp = `<span class="audit-time-container">${entry.timestamp}</span>`;
          }
        } catch (e) {
          formattedTimestamp = `<span class="audit-time-container">${entry.timestamp}</span>`;
        }
      }

      row.innerHTML = `
        <td class="audit-col-timestamp">${formattedTimestamp}</td>
        <td style="font-weight: 500; color: var(--text); line-height: 1.5; padding: 0.95rem 1rem;">${entry.activity || '-'}</td>
        <td style="white-space: nowrap; padding: 0.95rem 1rem;"><span class="badge" style="background: rgba(99, 102, 241, 0.12); color: #4f46e5; font-size: 0.8rem; padding: 4px 10px; border-radius: 6px; font-weight: 600;">${entry.module || 'QMS Core'}</span></td>
        <td style="white-space: nowrap; padding: 0.95rem 1rem;"><strong style="color: var(--text); font-size: 0.88rem;">${entry.user || 'System'}</strong></td>
      `;
      tbody.appendChild(row);
    });
  } catch (err) {
    console.error('Failed to load audit trail:', err);
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#dc2626;">Failed to load audit trail.</td></tr>`;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    refreshAuditTable();

  });
}


