// Navigation helper for multi-page app
(function() {
  // Apply saved theme & color palette across all pages
  let savedTheme = localStorage.getItem('sipTheme') || '';
  let savedPalette = localStorage.getItem('sipPalette') || '';
  if (!savedTheme || !savedPalette) {
    try {
      const gs = JSON.parse(localStorage.getItem('sipGeneralSettings') || '{}');
      if (!savedTheme && gs && gs.theme) savedTheme = gs.theme;
      if (!savedPalette && gs && gs.palette) savedPalette = gs.palette;
    } catch (e) {}
  }
  const CUSTOM_PALETTE_VARS = ['--bg', '--sidebar-bg', '--primary', '--primary-dark', '--accent', '--text', '--border', '--surface'];
  function applyCustomPaletteVars(paletteName) {
    if (paletteName !== 'custom' && paletteName !== 'custom-theme') {
      CUSTOM_PALETTE_VARS.forEach(v => document.body.style.removeProperty(v));
      document.body.removeAttribute('data-custom-pattern');
      document.body.removeAttribute('data-custom-font');
      return;
    }
    try {
      const storageKey = paletteName === 'custom-theme' ? 'sipCustomTheme' : 'sipCustomPalette';
      const cp = JSON.parse(localStorage.getItem(storageKey) || '{}');
      const bg = cp.bg || (paletteName === 'custom-theme' ? '#F4F2EE' : '#EDF2F7');
      const sidebar = cp.sidebar || '#1E293B';
      const primary = cp.primary || cp.accent || '#0F766E';
      const border = cp.border || '#64748B';
      document.body.style.setProperty('--bg', bg);
      document.body.style.setProperty('--sidebar-bg', sidebar);
      document.body.style.setProperty('--primary', primary);
      document.body.style.setProperty('--primary-dark', primary);
      document.body.style.setProperty('--accent', primary);
      document.body.style.setProperty('--text', '#0F172A');
      document.body.style.setProperty('--border', border);
      document.body.style.setProperty('--surface', '#FFFFFF');
      if (paletteName === 'custom-theme') {
        document.body.setAttribute('data-custom-pattern', cp.pattern || 'waves');
        document.body.setAttribute('data-custom-font', cp.font || 'sans');
      } else {
        document.body.removeAttribute('data-custom-pattern');
        document.body.removeAttribute('data-custom-font');
      }
    } catch (e) {}
  }

  document.body.classList.toggle('dark-mode', savedTheme === 'dark');
  if (savedPalette) {
    document.body.setAttribute('data-palette', savedPalette);
    applyCustomPaletteVars(savedPalette);
  } else {
    document.body.removeAttribute('data-palette');
    applyCustomPaletteVars('');
  }

  // Upgrade sidebar .logo with the unique SIP molecular-prism emblem
  const SIP_LOGO_SVG = `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="14,2.8 23.8,8.4 23.8,19.6 14,25.2 4.2,19.6 4.2,8.4" stroke="rgba(255,255,255,0.45)" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M6.2 16.5 H9.8 L12.2 9.6 L14.8 19 L17.3 12.6 L19.1 16.5 H21.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="14,4.8 16,6.8 14,8.8 12,6.8" fill="currentColor" fill-opacity="0.92"/>
    </svg>`;
  document.querySelectorAll('.sidebar .logo').forEach((el) => {
    el.innerHTML = SIP_LOGO_SVG;
  });

  // Check session on page load
  if (!localStorage.getItem('sipState')) {
    window.location.href = 'index.html';
    return;
  }

  // Update active nav link based on current page
  function setActiveNav(pageName) {
    document.querySelectorAll('.nav-link').forEach(link => {
      link.classList.remove('active');
      if (link.getAttribute('data-page') === pageName) {
        link.classList.add('active');
        const parentCollapsible = link.closest('.nav-collapsible');
        if (parentCollapsible) {
          parentCollapsible.classList.add('open');
          const toggle = parentCollapsible.querySelector('.nav-link--parent');
          if (toggle) toggle.setAttribute('aria-expanded', 'true');
        }
      }
    });
  }

  // Update page title
  function updatePageTitle(pageName) {
    const titles = {
      'dashboard': 'Dashboard',
      'batches': 'Medicine & Batch Entry',
      'workflow': 'Process Workflow & Monitoring',
      'sensors': 'Sensor Data Entry',
      'devices': 'Sensor Data Entry',
      'monitoring': 'Monitoring Points',
      'parameters': 'Process Parameters',
      'checkout': 'Checkout Conditions',
      'rules': 'Regulatory Rules',
      'onboarding': 'Project Setup Wizard',
      'data-entry': 'Analytical Data',
      'gallery': 'Image Gallery',
      'compliance': 'Compliance Engine',
      'cgmp': 'Deviations & Protocols',
      'maintenance': 'Maintenance Scheduler',
      'reports': 'Quality Reports',
      'audit': 'Audit Log',
      'settings': 'Settings',
      'process-monitoring': 'Live Monitoring'
    };
    const titleEl = document.getElementById('pageTitle');
    if (titleEl) {
      titleEl.textContent = titles[pageName] || 'Dashboard';
    }
  }

  // Always unlock workflow
  const isAuditComplete = true;
  const currentFileName = window.location.pathname.split('/').pop() || 'dashboard.html';
  const currentPg = currentFileName.replace('.html', '');

  // Handle nav clicks
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      // If it is the parent toggle button, let the toggle handler handle it
      if (link.classList.contains('nav-link--parent')) {
        return;
      }
      const page = link.getAttribute('data-page');
      if (!isAuditComplete && !['audit', 'dashboard', 'settings'].includes(page)) {
        alert('Workflow Locked: Please complete the Audit Log entry first.');
        return;
      }
      const pageMap = {
        'dashboard': 'dashboard.html',
        'batches': 'batches.html',
        'workflow': 'manufacturing-process.html',
        'sensors': 'sensors.html',
        'devices': 'sensors.html',
        'monitoring': 'monitoring.html',
        'parameters': 'parameters.html',
        'checkout': 'checkout.html',
        'rules': 'rules.html',
        'onboarding': 'onboarding.html',
        'data-entry': 'analytical.html',
        'gallery': 'imagegallery.html',
        'compliance': 'compliance.html',
        'cgmp': 'cgmp-standards.html',
        'maintenance': 'maintenance.html',
        'reports': 'reports.html',
        'settings': 'settings.html',
        'audit': 'audit.html',
        'process-monitoring': 'process-monitoring.html'
      };
      if (pageMap[page]) {
        window.location.href = pageMap[page];
      }
    });
  });

  // Handle collapsible nav toggles
  document.querySelectorAll('.nav-link--parent').forEach(toggleBtn => {
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const parentGroup = toggleBtn.closest('.nav-collapsible');
      if (parentGroup) {
        const isOpen = parentGroup.classList.toggle('open');
        toggleBtn.setAttribute('aria-expanded', isOpen);
      }
    });
  });

  // Extract current page from URL
  const currentFile = window.location.pathname.split('/').pop() || 'dashboard.html';
  const currentPage = currentFile.replace('.html', '');
  const pageNameMap = {
    'dashboard': 'dashboard',
    'batches': 'batches',
    'batch-details': 'workflow',
    'manufacturing-process': 'workflow',
    'sensors': 'sensors',
    'devices': 'sensors',
    'monitoring': 'monitoring',
    'parameters': 'parameters',
    'checkout': 'checkout',
    'rules': 'rules',
    'onboarding': 'onboarding',
    'analytical': 'process-monitoring',
    'imagegallery': 'process-monitoring',
    'live-camera': 'process-monitoring',
    'process-monitoring': 'process-monitoring',
    'compliance': 'compliance',
    'cgmp-standards': 'cgmp',
    'maintenance': 'maintenance',
    'reports': 'reports',
    'settings': 'settings',
    'audit': 'audit'
  };

  setActiveNav(pageNameMap[currentPage] || 'dashboard');
  updatePageTitle(pageNameMap[currentPage] || 'Dashboard');

  // Clean compact placeholder for topbar global search
  const gsInput = document.getElementById('globalSearch');
  if (gsInput) gsInput.placeholder = 'Search...';

  // Google-style Top-Right Profile Avatar & Popover
  (function initTopbarProfile() {
    const topbarRight = document.querySelector('.topbar-right');
    if (!topbarRight || document.getElementById('sipProfileMenuWrap')) return;

    let session = null;
    try {
      const sipRaw = localStorage.getItem('sipState');
      if (sipRaw) {
        const parsed = JSON.parse(sipRaw);
        if (parsed && parsed.session && (parsed.session.user || parsed.session.email)) session = parsed.session;
      }
      if (!session) {
        const raw = localStorage.getItem('sip_session') || localStorage.getItem('app_session');
        if (raw) session = JSON.parse(raw);
      }
    } catch (e) {}

    const displayName = (session && (session.user || session.name || session.email)) || 'User';
    const emailText = (session && session.email) || '';
    const roleText = (session && session.role) || 'Operator';
    const locText = (session && session.location) || '';
    const shiftText = (session && session.shift) || '';

    const parts = String(displayName).trim().split(/\s+/).filter(Boolean);
    const initials = parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : String(displayName).trim().slice(0, 2).toUpperCase();

    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const wrap = document.createElement('div');
    wrap.id = 'sipProfileMenuWrap';
    wrap.style.cssText = 'position:relative;display:inline-flex;align-items:center;';
    wrap.innerHTML = `
      <button type="button" id="sipProfileAvatarBtn" title="${esc(displayName)}${emailText ? ' (' + esc(emailText) + ')' : ''}" style="width:36px;height:36px;border-radius:50%;border:2px solid #e2e8f0;background:linear-gradient(135deg,#0f766e,#2563eb);color:#ffffff;font-weight:700;font-size:0.84rem;letter-spacing:0.02em;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.14);transition:transform 0.15s,box-shadow 0.15s;">
        ${esc(initials)}
      </button>
      <div id="sipProfilePopover" class="hidden" style="position:absolute;top:44px;right:0;width:265px;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 12px 30px rgba(15,23,42,0.14);padding:14px;z-index:1200;">
        <div style="display:flex;align-items:center;gap:12px;padding-bottom:12px;border-bottom:1px solid #f1f5f9;">
          <div style="width:44px;height:44px;border-radius:50%;background:linear-gradient(135deg,#0f766e,#2563eb);color:#ffffff;font-weight:700;font-size:1rem;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            ${esc(initials)}
          </div>
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:0.94rem;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(displayName)}</div>
            ${emailText ? `<div style="font-size:0.78rem;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(emailText)}</div>` : ''}
            <span style="display:inline-block;margin-top:4px;font-size:0.7rem;font-weight:600;color:#0f766e;background:#f0fdfa;border:1px solid #ccfbf1;padding:1px 8px;border-radius:999px;">${esc(roleText)}</span>
          </div>
        </div>
        ${(locText || shiftText) ? `
          <div style="padding:10px 0;border-bottom:1px solid #f1f5f9;font-size:0.78rem;color:#475569;display:flex;flex-direction:column;gap:4px;">
            ${locText ? `<div><strong>Location:</strong> ${esc(locText)}</div>` : ''}
            ${shiftText ? `<div><strong>Shift:</strong> ${esc(shiftText)}</div>` : ''}
          </div>
        ` : ''}
        <div style="display:flex;gap:8px;padding-top:10px;">
          <button type="button" onclick="window.location.href='settings.html'" style="flex:1;padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;color:#0f172a;border-radius:8px;font-size:0.8rem;font-weight:600;cursor:pointer;">Settings</button>
          <button type="button" id="sipProfileSignOutBtn" style="flex:1;padding:7px 10px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:8px;font-size:0.8rem;font-weight:600;cursor:pointer;">Sign Out</button>
        </div>
      </div>
    `;

    topbarRight.appendChild(wrap);

    const avatarBtn = document.getElementById('sipProfileAvatarBtn');
    const popover = document.getElementById('sipProfilePopover');
    if (avatarBtn && popover) {
      avatarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.toggle('hidden');
      });
      document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) popover.classList.add('hidden');
      });
    }

    const popSignOut = document.getElementById('sipProfileSignOutBtn');
    if (popSignOut) {
      popSignOut.addEventListener('click', () => {
        const existingBtn = document.getElementById('signOutButton');
        if (existingBtn) existingBtn.click();
        else window.location.href = 'index.html?login=true';
      });
    }
  })();

  // Sign out button
  const signOutBtn = document.getElementById('signOutButton');
  if (signOutBtn) {
    signOutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      try {
        if (typeof window.signOut === 'function') {
          window.signOut();
          return;
        }
        if (window.appState) {
          window.appState.session = null;
        }
        const persisted = localStorage.getItem('sipState');
        if (persisted) {
          try {
            const stateObj = JSON.parse(persisted);
            delete stateObj.session;
            localStorage.setItem('sipState', JSON.stringify(stateObj));
          } catch (err) {}
        }
        localStorage.removeItem('sip_session');
        localStorage.removeItem('app_session');
        sessionStorage.removeItem('auditStepCompleted');
        sessionStorage.clear();
      } catch (err) {
        console.error('Sign out error:', err);
      }
      window.location.href = 'index.html?login=true';
    });
  }
})();
