function getAuditBackend() {
  if (typeof window !== 'undefined' && window.BACKEND_URL) return window.BACKEND_URL;
  if (typeof BACKEND_URL !== 'undefined') return BACKEND_URL;
  if (typeof window !== 'undefined' && window.location) {
    const isNetlify = Boolean(window.location.hostname && window.location.hostname.includes('netlify.app'));
    const isHttps = Boolean(window.location.protocol === 'https:');
    if (isNetlify || isHttps) {
      return (window.location && window.location.origin) ? window.location.origin : '';
    }
  }
  return 'http://localhost:3001';
}

async function refreshAuditTable() {
  const tbody = document.querySelector('#auditTable tbody');
  if (!tbody) return;

  try {
    let state = null;
    if (typeof window !== 'undefined' && typeof window.getOrFetchState === 'function') {
      try {
        state = await window.getOrFetchState();
      } catch (e) {
        console.warn('getOrFetchState fallback in audit.js:', e);
      }
    }

    if (!state) {
      const base = getAuditBackend();
      try {
        const response = await fetch(`${base}/api/state`);
        if (response && response.ok) {
          state = await response.json();
        }
      } catch (fetchErr) {
        console.warn('Direct state fetch fallback in audit.js:', fetchErr);
      }
    }

    if (!state && typeof appState !== 'undefined') {
      state = appState;
    }

    const entries = (state && Array.isArray(state.auditTrail)) ? state.auditTrail : [];

    tbody.innerHTML = '';

    if (entries.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:28px;font-size:0.9rem;">No audit entries recorded yet. Platform Version 2 initialized.</td></tr>';
      return;
    }

    const displayEntries = entries.slice(0, 100);
    displayEntries.forEach((entry) => {
      const row = document.createElement('tr');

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
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:28px;">No audit records found. Platform Version 2 initialized.</td></tr>';
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', refreshAuditTable);
  } else {
    refreshAuditTable();
  }
}
