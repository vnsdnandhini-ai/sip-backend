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
  function applyCustomBoxColorsStyle(boxColors) {
    let styleEl = document.getElementById('sipCustomBoxColorsStyle');
    if (!Array.isArray(boxColors) || boxColors.length === 0) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'sipCustomBoxColorsStyle';
      document.head.appendChild(styleEl);
    }
    const n = boxColors.length;
    const rules = boxColors.map((c, idx) => {
      const k = `${n}n+${idx + 1}`;
      return `body[data-palette]:not(.dark-mode) .card--metric:nth-child(${k}), body[data-palette]:not(.dark-mode) .sc-summary-card:nth-child(${k}), body[data-palette]:not(.dark-mode) .sc-step-card:nth-child(${k}), body[data-palette]:not(.dark-mode) .sc-sensor-card:nth-child(${k}), body[data-palette]:not(.dark-mode) .content-section > .card:nth-of-type(${k}), body[data-palette]:not(.dark-mode) .grid > .card:nth-of-type(${k}) { border-top: 4px solid ${c} !important; }`;
    });
    styleEl.textContent = rules.join('\n');
  }
  function getContrastInk(hex) {
    const m = String(hex || '').replace('#', '');
    if (m.length !== 6) return '#0F172A';
    const r = parseInt(m.slice(0, 2), 16);
    const g = parseInt(m.slice(2, 4), 16);
    const b = parseInt(m.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 145 ? '#FFFFFF' : '#0F172A';
  }
  function applyCustomPaletteVars(paletteName) {
    CUSTOM_PALETTE_VARS.concat(['--page-text', '--muted-text', '--sidebar-text', '--btn-text', '--custom-radius']).forEach(v => document.body.style.removeProperty(v));
    ['--sb-thumb', '--sb-thumb-hover'].forEach(v => document.documentElement.style.removeProperty(v));
    document.body.removeAttribute('data-custom-pattern');
    document.body.removeAttribute('data-custom-sidebar-pattern');
    document.body.removeAttribute('data-custom-font');
    document.body.removeAttribute('data-custom-radius');
    document.body.removeAttribute('data-custom-shadow');
    document.body.removeAttribute('data-custom-sidebar');
    applyCustomBoxColorsStyle(null);
    const sbEl = document.querySelector('.sidebar');
    if (sbEl) sbEl.style.removeProperty('background');
    if (!paletteName) return;

    try {
      let cp = null;
      if (paletteName === 'custom' || paletteName === 'custom-theme') {
        const storageKey = paletteName === 'custom-theme' ? 'sipCustomTheme' : 'sipCustomPalette';
        cp = JSON.parse(localStorage.getItem(storageKey) || '{}');
      } else {
        const overrides = JSON.parse(localStorage.getItem('sipThemeOverrides') || '{}');
        if (overrides && overrides[paletteName]) cp = overrides[paletteName];
      }
      if (!cp) return;
      const bg = cp.bg || '#F4F2EE';
      const sidebar = cp.sidebar || '#1E293B';
      const primary = cp.primary || cp.accent || '#0F766E';
      const border = cp.border || '#334155';
      document.body.style.setProperty('--bg', bg);
      document.body.style.setProperty('--sidebar-bg', sidebar);
      if (sbEl) sbEl.style.setProperty('background', sidebar, 'important');
      document.body.style.setProperty('--primary', primary);
      document.body.style.setProperty('--primary-dark', primary);
      document.body.style.setProperty('--accent', primary);
      const cardBg = cp.cardBg || '#FFFFFF';
      const cardInk = getContrastInk(cardBg);
      document.body.style.setProperty('--text', cardInk);
      document.body.style.setProperty('--muted-text', cardInk === '#FFFFFF' ? 'rgba(255,255,255,0.82)' : '#334155');
      document.body.style.setProperty('--page-text', getContrastInk(bg));
      document.body.style.setProperty('--sidebar-text', getContrastInk(sidebar));
      document.body.style.setProperty('--btn-text', getContrastInk(primary));
      document.body.style.setProperty('--border', border);
      document.body.style.setProperty('--surface', cardBg);
      if (cp.pattern) document.body.setAttribute('data-custom-pattern', cp.pattern);
      if (cp.sidebarPattern && cp.sidebarPattern !== 'theme') document.body.setAttribute('data-custom-sidebar-pattern', cp.sidebarPattern);
      if (cp.font) document.body.setAttribute('data-custom-font', cp.font);
      if (cp.radius) {
        document.body.setAttribute('data-custom-radius', cp.radius);
        document.body.style.setProperty('--custom-radius', cp.radius);
      }
      if (cp.shadow) document.body.setAttribute('data-custom-shadow', cp.shadow);
      if (cp.sidebarPos) document.body.setAttribute('data-custom-sidebar', cp.sidebarPos);
      if (cp.scrollColor) {
        document.documentElement.style.setProperty('--sb-thumb', cp.scrollColor);
        document.documentElement.style.setProperty('--sb-thumb-hover', cp.scrollColor);
      }
      if (Array.isArray(cp.boxColors) && cp.boxColors.length) {
        applyCustomBoxColorsStyle(cp.boxColors);
      }
    } catch (e) {}
  }

  document.body.classList.toggle('dark-mode', savedTheme === 'dark');
  document.documentElement.classList.toggle('dark-mode', savedTheme === 'dark');
  const isTopNav = localStorage.getItem('sipNavUi') === 'top';
  document.body.classList.toggle('top-nav-ui', isTopNav);
  document.documentElement.classList.toggle('top-nav-ui', isTopNav);
  const noSidebarPattern = localStorage.getItem('sipSidebarPattern') === 'off';
  document.body.classList.toggle('no-sidebar-pattern', noSidebarPattern);
  document.documentElement.classList.toggle('no-sidebar-pattern', noSidebarPattern);
  if (savedPalette) {
    document.body.setAttribute('data-palette', savedPalette);
    document.documentElement.setAttribute('data-palette', savedPalette);
    applyCustomPaletteVars(savedPalette);
  } else {
    document.body.removeAttribute('data-palette');
    document.documentElement.removeAttribute('data-palette');
    applyCustomPaletteVars('');
  }

  // Set fixed brand favicon & sidebar logo (never changes with themes)
  document.querySelectorAll('link[rel="icon"]').forEach((lnk) => {
    lnk.type = 'image/jpeg';
    lnk.href = 'assets/sip-logo.jpg';
  });
  document.querySelectorAll('.sidebar .logo').forEach((el) => {
    el.innerHTML = '<img src="assets/sip-logo.jpg" alt="SIP Logo" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" />';
  });

  // Group Medicine & Batch Entry, Process Workflow, and Sensor Data Entry under "Hardware Setup"
  const navMenu = document.getElementById('navMenu');
  if (navMenu && !document.getElementById('navHardwareSetupGroup')) {
    const batchesBtn = navMenu.querySelector('[data-page="batches"]');
    const processNavBtn = navMenu.querySelector('[data-page="workflow"], [data-page="manufacturing-process"]');
    const sensorNavBtn = navMenu.querySelector('[data-page="sensors"], [data-page="devices"]');
    if (batchesBtn && processNavBtn && sensorNavBtn) {
      const hwGroup = document.createElement('div');
      hwGroup.className = 'nav-collapsible';
      hwGroup.id = 'navHardwareSetupGroup';
      hwGroup.innerHTML = `
        <button type="button" class="nav-link nav-link--parent" id="navHardwareSetupToggle" aria-expanded="false">
          <span>Hardware Setup</span>
          <svg class="chevron-icon" viewBox="0 0 20 20" fill="currentColor">
            <path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd" />
          </svg>
        </button>
        <div class="nav-submenu" id="navHardwareSetupSubmenu"></div>
      `;
      batchesBtn.parentNode.insertBefore(hwGroup, batchesBtn);
      const submenu = hwGroup.querySelector('#navHardwareSetupSubmenu');
      [
        { el: batchesBtn, label: '1. Medicine & Batch Entry' },
        { el: processNavBtn, label: '2. Process Workflow' },
        { el: sensorNavBtn, label: '3. Sensor Data Entry' },
      ].forEach(({ el, label }) => {
        el.classList.add('nav-link--sub');
        el.textContent = label;
        submenu.appendChild(el);
      });
    }

    // Swap Live Monitoring above Parameter & Checkout Conditions
    const liveMonBtn = navMenu.querySelector('[data-page="process-monitoring"]');
    const paramsGroup = document.getElementById('navParametersGroup');
    if (liveMonBtn && paramsGroup && (paramsGroup.compareDocumentPosition(liveMonBtn) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      paramsGroup.parentNode.insertBefore(liveMonBtn, paramsGroup);
    }
  }

  // Check session on page load
  if (!localStorage.getItem('sipState')) {
    window.location.href = 'index.html';
    return;
  }

  // Update active nav link based on current page
  function setActiveNav(pageName) {
    document.querySelectorAll('.nav-collapsible').forEach(g => g.classList.remove('has-active'));
    document.querySelectorAll('.nav-link').forEach(link => {
      link.classList.remove('active');
      if (link.getAttribute('data-page') === pageName) {
        link.classList.add('active');
        const parentCollapsible = link.closest('.nav-collapsible');
        if (parentCollapsible) {
          parentCollapsible.classList.add('has-active');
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

  // Handle collapsible nav toggles (body-portaled flyout outside sidebar / below topbar)
  function getFlyoutPortal() {
    let portal = document.getElementById('navFlyoutPortal');
    if (!portal) {
      portal = document.createElement('div');
      portal.id = 'navFlyoutPortal';
      portal.style.display = 'none';
      document.body.appendChild(portal);
    }
    return portal;
  }

  function closeAllNavFlyouts(exceptGroup) {
    document.querySelectorAll('.nav-collapsible.open').forEach((grp) => {
      if (grp === exceptGroup) return;
      grp.classList.remove('open');
      const btn = grp.querySelector('.nav-link--parent');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
    const portal = document.getElementById('navFlyoutPortal');
    if (portal && !exceptGroup) {
      portal.style.display = 'none';
      portal.innerHTML = '';
    }
  }

  function openNavFlyout(toggleBtn, parentGroup) {
    const submenu = parentGroup.querySelector('.nav-submenu');
    if (!submenu) return;
    const portal = getFlyoutPortal();
    portal.innerHTML = '';

    // Copy exact sidebar background, gradient, and pattern onto the flyout popup
    const sb = document.querySelector('.sidebar');
    if (sb) {
      const cs = window.getComputedStyle(sb);
      portal.style.backgroundColor = cs.backgroundColor;
      portal.style.backgroundImage = cs.backgroundImage;
      portal.style.backgroundSize = cs.backgroundSize;
      portal.style.backgroundPosition = cs.backgroundPosition;
      portal.style.backgroundRepeat = cs.backgroundRepeat;
      portal.style.color = cs.color;
    }

    submenu.querySelectorAll('.nav-link').forEach((origBtn) => {
      const clone = origBtn.cloneNode(true);
      clone.addEventListener('click', () => {
        origBtn.click();
      });
      portal.appendChild(clone);
    });

    portal.style.display = 'flex';
    const isTop = document.body.classList.contains('top-nav-ui');
    const btnRect = toggleBtn.getBoundingClientRect();
    const portalRect = portal.getBoundingClientRect();
    if (isTop) {
      portal.style.top = `${Math.min(window.innerHeight - portalRect.height - 12, btnRect.bottom + 8)}px`;
      portal.style.left = `${Math.max(8, Math.min(window.innerWidth - portalRect.width - 12, btnRect.left))}px`;
      portal.style.right = 'auto';
    } else {
      const sbRect = sb ? sb.getBoundingClientRect() : btnRect;
      const isRightSidebar = document.body.getAttribute('data-custom-sidebar') === 'right';
      portal.style.top = `${Math.max(10, Math.min(window.innerHeight - portalRect.height - 12, btnRect.top))}px`;
      if (isRightSidebar) {
        portal.style.right = `${Math.max(8, window.innerWidth - sbRect.left + 10)}px`;
        portal.style.left = 'auto';
      } else {
        portal.style.left = `${sbRect.right + 10}px`;
        portal.style.right = 'auto';
      }
    }
  }

  document.querySelectorAll('.nav-link--parent').forEach(toggleBtn => {
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const parentGroup = toggleBtn.closest('.nav-collapsible');
      if (!parentGroup) return;
      const wasOpen = parentGroup.classList.contains('open');
      closeAllNavFlyouts(null);
      if (!wasOpen) {
        parentGroup.classList.add('open');
        toggleBtn.setAttribute('aria-expanded', 'true');
        openNavFlyout(toggleBtn, parentGroup);
      }
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-collapsible') && !e.target.closest('#navFlyoutPortal')) {
      closeAllNavFlyouts(null);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllNavFlyouts(null);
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

  // Clean compact placeholder & universal live filter for topbar global search
  if (!document.getElementById('sipSearchHiddenStyle')) {
    const st = document.createElement('style');
    st.id = 'sipSearchHiddenStyle';
    st.textContent = '.sip-search-hidden { display: none !important; }';
    document.head.appendChild(st);
  }
  const gsInput = document.getElementById('globalSearch');
  if (gsInput) gsInput.placeholder = 'Search...';
  const filterPageItems = () => {
    const inp = document.getElementById('globalSearch');
    if (!inp) return;
    const q = (inp.value || '').trim().toLowerCase();
    const selectors = [
      '.medicine-compact-box',
      '.sc-sensor-card',
      '.sc-step-card',
      '.pf-flow-card',
      '.scada-node-wrap',
      '.palette-choice-card',
      '.report-list li',
      '.data-table-wrapper tbody tr',
      'table tbody tr'
    ];
    const itemSel = selectors.join(', ');
    document.querySelectorAll(itemSel).forEach((el) => {
      if (!q) {
        el.classList.remove('sip-search-hidden');
        return;
      }
      const txt = (el.textContent || '').toLowerCase();
      const words = txt.split(/[\s•\-_,/()]+/).filter(Boolean);
      const match = words.some((w) => w.startsWith(q));
      el.classList.toggle('sip-search-hidden', !match);
    });

    const summaryGrid = document.getElementById('scSummaryGrid');
    if (summaryGrid && summaryGrid.closest('.pf-section-block')) {
      summaryGrid.closest('.pf-section-block').classList.toggle('sip-search-hidden', Boolean(q));
    }
    document.querySelectorAll('.pf-section-block').forEach((sec) => {
      if (summaryGrid && sec.contains(summaryGrid)) return;
      const items = sec.querySelectorAll(itemSel);
      if (items.length === 0) return;
      if (!q) {
        sec.classList.remove('sip-search-hidden');
      } else {
        const anyVisible = Array.from(items).some((it) => !it.classList.contains('sip-search-hidden'));
        sec.classList.toggle('sip-search-hidden', !anyVisible);
      }
    });
  };
  const scheduleFilter = () => {
    filterPageItems();
    requestAnimationFrame(filterPageItems);
  };
  if (gsInput) {
    gsInput.placeholder = 'Search...';
    gsInput.addEventListener('input', scheduleFilter);
  }
  document.addEventListener('input', (e) => { if (e.target && e.target.id === 'globalSearch') scheduleFilter(); }, true);
  document.addEventListener('keyup', (e) => { if (e.target && e.target.id === 'globalSearch') scheduleFilter(); }, true);
  document.addEventListener('search', (e) => { if (e.target && e.target.id === 'globalSearch') scheduleFilter(); }, true);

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
      <button type="button" id="sipProfileAvatarBtn" title="${esc(displayName)}${emailText ? ' (' + esc(emailText) + ')' : ''}" style="width:36px;height:36px;border-radius:50%;border:2px solid var(--border,#e2e8f0);background:linear-gradient(135deg,var(--primary,#0f766e),var(--accent,#2563eb));color:var(--btn-text,#ffffff);font-weight:700;font-size:0.84rem;letter-spacing:0.02em;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.14);transition:transform 0.15s,box-shadow 0.15s;">
        ${esc(initials)}
      </button>
      <div id="sipProfilePopover" class="hidden" style="position:absolute;top:44px;right:0;width:265px;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 12px 30px rgba(15,23,42,0.14);padding:14px;z-index:1200;">
        <div style="display:flex;align-items:center;gap:12px;padding-bottom:12px;border-bottom:1px solid #f1f5f9;">
          <div style="width:44px;height:44px;border-radius:50%;background:linear-gradient(135deg,var(--primary,#0f766e),var(--accent,#2563eb));color:var(--btn-text,#ffffff);font-weight:700;font-size:1rem;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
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

  // --- Global Settings Runtime (Date/Time Format, Timezone, Auto-Logout) ---
  window.getSipSettings = function getSipSettings() {
    const defaults = {
      theme: 'light',
      dateFormat: 'DD/MM/YYYY',
      timezone: 'Asia/Kolkata',
      landingPage: 'dashboard.html',
      sessionTimeout: '15',
      refreshRate: 10000,
      confirmStageAdvance: true
    };
    try {
      const saved = localStorage.getItem('sipGeneralSettings');
      return saved ? Object.assign({}, defaults, JSON.parse(saved)) : defaults;
    } catch (e) {
      return defaults;
    }
  };

  window.formatSipDateTime = function formatSipDateTime(rawDate, includeTime = true) {
    if (!rawDate) return '-';
    const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
    if (isNaN(d.getTime())) return String(rawDate);
    const cfg = window.getSipSettings();
    const tz = cfg.timezone || 'Asia/Kolkata';
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).formatToParts(d);
      const map = {};
      parts.forEach((p) => { map[p.type] = p.value; });
      const dd = map.day || '01';
      const mm = map.month || '01';
      const yyyy = map.year || '2026';
      let dateStr = `${dd}/${mm}/${yyyy}`;
      if (cfg.dateFormat === 'YYYY-MM-DD') dateStr = `${yyyy}-${mm}-${dd}`;
      else if (cfg.dateFormat === 'MM/DD/YYYY') dateStr = `${mm}/${dd}/${yyyy}`;
      if (!includeTime) return dateStr;
      const dayPeriod = map.dayPeriod ? ` ${map.dayPeriod.toLowerCase()}` : '';
      return `${dateStr} ${map.hour || '00'}:${map.minute || '00'}${dayPeriod}`;
    } catch (e) {
      return includeTime ? d.toLocaleString() : d.toLocaleDateString();
    }
  };

  window.formatSipDate = function formatSipDate(rawDate) {
    return window.formatSipDateTime(rawDate, false);
  };

  let sipIdleTimer = null;
  function resetSipAutoLogoutTimer() {
    if (sipIdleTimer) {
      clearTimeout(sipIdleTimer);
      sipIdleTimer = null;
    }
    const cfg = window.getSipSettings();
    const mins = parseInt(cfg.sessionTimeout, 10);
    if (!mins || mins <= 0) return;
    sipIdleTimer = setTimeout(() => {
      try {
        const persisted = localStorage.getItem('sipState');
        if (persisted) {
          const st = JSON.parse(persisted);
          delete st.session;
          localStorage.setItem('sipState', JSON.stringify(st));
        }
        localStorage.removeItem('sip_session');
        localStorage.removeItem('app_session');
        localStorage.removeItem('sip_auth_token');
        sessionStorage.clear();
      } catch (e) {}
      window.location.href = 'index.html?login=true&reason=timeout';
    }, mins * 60 * 1000);
  }

  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach((evt) => {
    document.addEventListener(evt, resetSipAutoLogoutTimer, { passive: true });
  });
  window.addEventListener('sip-settings-updated', resetSipAutoLogoutTimer);
  resetSipAutoLogoutTimer();
})();
