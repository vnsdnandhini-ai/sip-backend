/**
 * Spectroscopic Intelligence Platform (SIP)
 * General & Storage Settings Controller
 */

function initSettingsPage() {
  // Theme & Localization
  const themeModeSelect = document.getElementById('themeModeSelect');
  const dateFormatSelect = document.getElementById('dateFormatSelect');
  const timezoneSelect = document.getElementById('timezoneSelect');
  const defaultLandingPage = document.getElementById('defaultLandingPage');

  // Session & Workflow
  const sessionTimeoutSelect = document.getElementById('sessionTimeoutSelect');
  const refreshRateSelect = document.getElementById('refreshRateSelect');
  const confirmStageAdvanceToggle = document.getElementById('confirmStageAdvanceToggle');

  // Notifications
  const toastAlertToggle = document.getElementById('toastAlertToggle');
  const audioAlertToggle = document.getElementById('audioAlertToggle');
  const emailSummaryToggle = document.getElementById('emailSummaryToggle');

  // Storage & Retention
  const storeOnlyAnomaliesSelect = document.getElementById('storeOnlyAnomaliesSelect');
  const imageCacheLimitSelect = document.getElementById('imageCacheLimitSelect');

  // Buttons & Banners
  const saveBtn = document.getElementById('saveSettingsBtn');
  const notifBanner = document.getElementById('settingsNotification');
  const notifMsg = document.getElementById('settingsNotificationMsg');

  // Default values
  const defaultGeneralSettings = {
    theme: 'light',
    palette: localStorage.getItem('sipPalette') || '',
    dateFormat: 'DD/MM/YYYY',
    timezone: 'Asia/Kolkata',
    landingPage: 'dashboard.html',
    sessionTimeout: '15',
    refreshRate: 10000,
    confirmStageAdvance: true,
    toastAlert: true,
    audioAlert: false,
    emailSummary: true,
    storeOnlyAnomalies: false,
    imageCacheLimit: 50
  };

  // Load from localStorage
  let settings = { ...defaultGeneralSettings };
  try {
    const saved = localStorage.getItem('sipGeneralSettings');
    if (saved) {
      settings = { ...settings, ...JSON.parse(saved) };
    }
  } catch (e) {
    console.warn('Could not parse sipGeneralSettings:', e);
  }

  // Also check existing theme & palette
  const savedTheme = localStorage.getItem('sipTheme') || settings.theme;
  if (savedTheme) {
    settings.theme = savedTheme;
    document.body.classList.toggle('dark-mode', savedTheme === 'dark');
    document.documentElement.classList.toggle('dark-mode', savedTheme === 'dark');
  }

  const customPanel = document.getElementById('customPalettePanel');
  const customBgInput = document.getElementById('customBgColor');
  const customSidebarInput = document.getElementById('customSidebarColor');
  const customPrimaryInput = document.getElementById('customPrimaryColor');
  const customBorderInput = document.getElementById('customBorderColor');

  function loadCustomPaletteInputs() {
    try {
      const cp = JSON.parse(localStorage.getItem('sipCustomPalette') || '{}');
      if (customBgInput && cp.bg) customBgInput.value = cp.bg;
      if (customSidebarInput && cp.sidebar) customSidebarInput.value = cp.sidebar;
      if (customPrimaryInput && cp.primary) customPrimaryInput.value = cp.primary;
      if (customBorderInput && cp.border) customBorderInput.value = cp.border;
    } catch (e) {}
  }

  function applyCustomPaletteFromInputs() {
    const cp = {
      bg: (customBgInput && customBgInput.value) || '#EDF2F7',
      sidebar: (customSidebarInput && customSidebarInput.value) || '#1E293B',
      primary: (customPrimaryInput && customPrimaryInput.value) || '#0F766E',
      border: (customBorderInput && customBorderInput.value) || '#64748B',
    };
    localStorage.setItem('sipCustomPalette', JSON.stringify(cp));
    document.body.style.setProperty('--bg', cp.bg);
    document.body.style.setProperty('--sidebar-bg', cp.sidebar);
    const sbEl = document.querySelector('.sidebar');
    if (sbEl) sbEl.style.setProperty('background', cp.sidebar, 'important');
    document.body.style.setProperty('--primary', cp.primary);
    document.body.style.setProperty('--primary-dark', cp.primary);
    document.body.style.setProperty('--accent', cp.primary);
    document.body.style.setProperty('--text', '#0F172A');
    document.body.style.setProperty('--border', cp.border);
    document.body.style.setProperty('--surface', '#FFFFFF');
    const dotBg = document.getElementById('customDotBg');
    const dotPri = document.getElementById('customDotPrimary');
    const dotSide = document.getElementById('customDotSidebar');
    if (dotBg) dotBg.style.background = cp.bg;
    if (dotPri) dotPri.style.background = cp.primary;
    if (dotSide) dotSide.style.background = cp.sidebar;
  }

  const customThemePanel = document.getElementById('customThemePanel');
  const customThemePattern = document.getElementById('customThemePattern');
  const customThemeSidebarPattern = document.getElementById('customThemeSidebarPattern');
  const customThemeFont = document.getElementById('customThemeFont');
  const customThemeRadius = document.getElementById('customThemeRadius');
  const customThemeShadow = document.getElementById('customThemeShadow');
  const customThemeSidebarPos = document.getElementById('customThemeSidebarPos');
  const customThemeBgInput = document.getElementById('customThemeBgColor');
  const customThemeSidebarInput = document.getElementById('customThemeSidebarColor');
  const customThemeCardBgInput = document.getElementById('customThemeCardBgColor');
  const customThemeAccentInput = document.getElementById('customThemeAccentColor');
  const customThemeBorderInput = document.getElementById('customThemeBorderColor');
  const customThemeScrollInput = document.getElementById('customThemeScrollColor');
  const customBoxColorsList = document.getElementById('customBoxColorsList');
  const addCustomBoxColorBtn = document.getElementById('addCustomBoxColorBtn');
  const customizeActiveThemeBtn = document.getElementById('customizeActiveThemeBtn');
  const resetThemePresetBtn = document.getElementById('resetThemePresetBtn');
  let customBoxColors = ['#2563EB', '#EC4899', '#10B981', '#F59E0B'];

  const PREDEFINED_THEMES = {
    'antique-gold': { bg: '#F3ECE1', sidebar: '#2C1F33', accent: '#B9A38B', border: '#B8A184', pattern: 'waves', font: 'serif', boxColors: ['#B9A38B', '#2C1F33'] },
    'emerald-mint': { bg: '#F2F7F4', sidebar: '#073D2B', accent: '#43A06A', border: '#84B89A', pattern: 'waves', font: 'serif', boxColors: ['#43A06A', '#2B9E8F', '#8BA85A', '#073D2B'] },
    'carbon-amber': { bg: '#F1F3F6', sidebar: '#181A20', accent: '#D97706', border: '#9CA3AF', pattern: 'dots', font: 'sans', boxColors: ['#D97706', '#181A20'] },
    'indigo-coral': { bg: '#F3F2FA', sidebar: '#1E1B4B', accent: '#E11D48', border: '#9B98C7', pattern: 'grid', font: 'sans', boxColors: ['#E11D48', '#312E81'] },
    'teal-copper': { bg: '#EDF2F3', sidebar: '#0B2B36', accent: '#C46D3B', border: '#7CA3AD', pattern: 'hex', font: 'sans', boxColors: ['#C46D3B', '#0F4C5C'] },
    'burgundy-champagne': { bg: '#F7F1F2', sidebar: '#3B0D1C', accent: '#B8925A', border: '#C29DA5', pattern: 'pinstripe', font: 'serif', boxColors: ['#B8925A', '#6B1D36'] },
    'canva-studio': { bg: '#EEF6FF', sidebar: '#4B23B5', accent: '#7D2AE8', border: '#7C8DF5', pattern: 'none', font: 'sans', boxColors: ['#00C4CC', '#7D2AE8'] },
    'amazon-prime': { bg: '#EDF6FC', sidebar: '#071426', accent: '#00A8E1', border: '#5EB8E3', pattern: 'waves', font: 'sans', boxColors: ['#00A8E1', '#007EB9'] },
    'netflix-studio': { bg: '#F6F7FB', sidebar: '#141414', cardBg: '#FFFFFF', accent: '#E50914', border: '#64748B', pattern: 'none', font: 'sans', boxColors: ['#E50914', '#141414', '#B20710', '#334155'] },
    'figma-spectrum': { bg: '#F5F6FA', sidebar: '#1E1E24', accent: '#A259FF', border: '#94A3B8', pattern: 'none', font: 'sans', boxColors: ['#F24E1E', '#A259FF', '#1ABCFE', '#0ACF83'] },
    'stripe-aurora': { bg: '#F6F9FC', sidebar: '#0A2540', accent: '#635BFF', border: '#8AA2C0', pattern: 'none', font: 'sans', boxColors: ['#635BFF', '#00D4FF', '#FF5A79', '#FFBC00'] },
    'slack-prism': { bg: '#F8F5FA', sidebar: '#4A154B', accent: '#2EB67D', border: '#A78BFA', pattern: 'waves', font: 'sans', boxColors: ['#36C5F0', '#2EB67D', '#ECB22E', '#E01E5A'] },
    'prism-pop': { bg: '#F7F9FC', sidebar: '#0F172A', accent: '#2563EB', border: '#334155', pattern: 'none', font: 'sans', boxColors: ['#2563EB', '#EC4899', '#10B981', '#F59E0B'] },
    'aurora-studio': { bg: '#F3F8FA', sidebar: '#0B3B49', accent: '#0D9488', border: '#64748B', pattern: 'none', font: 'sans', boxColors: ['#0D9488', '#F43F5E', '#7C3AED', '#F59E0B'] },
    'amazon-store': { bg: '#EAEDED', sidebar: '#131921', accent: '#FFD814', border: '#888C8C', pattern: 'none', font: 'sans', boxColors: ['#FF9900', '#007185'] },
    'executive-precision': { bg: '#EDF1F5', sidebar: '#0B1324', cardBg: '#FFFFFF', accent: '#1D4ED8', border: '#64748B', pattern: 'none', font: 'sans', boxColors: ['#1D4ED8', '#0F766E', '#4338CA', '#0369A1'] },
    'qa-status': { bg: '#F4F6F9', sidebar: '#111827', cardBg: '#FFFFFF', accent: '#15803D', border: '#64748B', pattern: 'none', font: 'sans', boxColors: ['#1D4ED8', '#0E7490', '#15803D', '#DC2626'] },
    'linear-slate': { bg: '#F7F8FA', sidebar: '#111318', cardBg: '#FFFFFF', accent: '#4F46E5', border: '#CBD5E1', pattern: 'none', font: 'sans', boxColors: ['#4F46E5', '#0F172A'] },
    'nordic-forest': { bg: '#F6F7F4', sidebar: '#0F2922', cardBg: '#FFFFFF', accent: '#0D7A5F', border: '#9BB8AB', pattern: 'none', font: 'sans', boxColors: ['#0D7A5F', '#B45309'] },
    'royal-sapphire': { bg: '#F4F7FC', sidebar: '#0A1931', cardBg: '#FFFFFF', accent: '#1D4ED8', border: '#93B4E5', pattern: 'none', font: 'sans', boxColors: ['#1D4ED8', '#0284C7'] },
  };

  function getThemeOverridesMap() {
    try { return JSON.parse(localStorage.getItem('sipThemeOverrides') || '{}') || {}; } catch (e) { return {}; }
  }

  function injectCustomBoxColorsStyle(colors) {
    let styleEl = document.getElementById('sipCustomBoxColorsStyle');
    if (!Array.isArray(colors) || colors.length === 0) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'sipCustomBoxColorsStyle';
      document.head.appendChild(styleEl);
    }
    const n = colors.length;
    styleEl.textContent = colors.map((c, idx) => {
      const k = `${n}n+${idx + 1}`;
      return `body[data-palette]:not(.dark-mode) .card--metric:nth-child(${k}), body[data-palette]:not(.dark-mode) .sc-summary-card:nth-child(${k}), body[data-palette]:not(.dark-mode) .sc-step-card:nth-child(${k}), body[data-palette]:not(.dark-mode) .sc-sensor-card:nth-child(${k}), body[data-palette]:not(.dark-mode) .content-section > .card:nth-of-type(${k}), body[data-palette]:not(.dark-mode) .grid > .card:nth-of-type(${k}) { border-top: 4px solid ${c} !important; }`;
    }).join('\n');
  }

  function renderCustomBoxColorPickers() {
    if (!customBoxColorsList) return;
    customBoxColorsList.innerHTML = '';
    customBoxColors.forEach((col, idx) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:3px 6px;border:1px solid var(--border,#cbd5e1);border-radius:8px;background:#fff;';
      const lbl = document.createElement('span');
      lbl.textContent = `Box ${idx + 1}`;
      lbl.style.cssText = 'font-size:0.72rem;font-weight:600;color:#334155;';
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.value = col;
      inp.style.cssText = 'width:26px;height:22px;padding:0;border:none;background:none;cursor:pointer;';
      inp.addEventListener('input', () => {
        customBoxColors[idx] = inp.value;
        const activePal = localStorage.getItem('sipPalette') || '';
        if (!activePal || !['custom-theme'].includes(activePal) && !PREDEFINED_THEMES[activePal]) {
          window.selectSettingsPalette('custom-theme');
        } else {
          applyCustomThemeFromInputs();
        }
      });
      wrap.appendChild(lbl);
      wrap.appendChild(inp);
      if (customBoxColors.length > 1) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.textContent = '×';
        rm.title = 'Remove color';
        rm.style.cssText = 'border:none;background:none;color:#64748b;cursor:pointer;font-size:0.9rem;line-height:1;padding:0 2px;';
        rm.addEventListener('click', () => {
          customBoxColors.splice(idx, 1);
          renderCustomBoxColorPickers();
          applyCustomThemeFromInputs();
        });
        wrap.appendChild(rm);
      }
      customBoxColorsList.appendChild(wrap);
    });
  }

  if (addCustomBoxColorBtn) {
    addCustomBoxColorBtn.addEventListener('click', () => {
      const presets = ['#06B6D4', '#8B5CF6', '#F43F5E', '#22C55E', '#F97316', '#3B82F6'];
      customBoxColors.push(presets[customBoxColors.length % presets.length]);
      renderCustomBoxColorPickers();
      const activePal = localStorage.getItem('sipPalette') || '';
      if (activePal !== 'custom-theme' && !PREDEFINED_THEMES[activePal]) {
        window.selectSettingsPalette('custom-theme');
      } else {
        applyCustomThemeFromInputs();
      }
    });
  }

  function loadCustomThemeInputs(paletteKey) {
    try {
      const overrides = getThemeOverridesMap();
      const ct = (paletteKey && overrides[paletteKey])
        ? overrides[paletteKey]
        : (paletteKey && PREDEFINED_THEMES[paletteKey])
          ? PREDEFINED_THEMES[paletteKey]
          : JSON.parse(localStorage.getItem('sipCustomTheme') || '{}');
      if (customThemePattern && ct.pattern) customThemePattern.value = ct.pattern;
      if (customThemeSidebarPattern) customThemeSidebarPattern.value = ct.sidebarPattern || 'theme';
      if (customThemeFont && ct.font) customThemeFont.value = ct.font;
      if (customThemeRadius) customThemeRadius.value = ct.radius || '12px';
      if (customThemeShadow) customThemeShadow.value = ct.shadow || 'soft';
      if (customThemeSidebarPos) customThemeSidebarPos.value = ct.sidebarPos || 'left';
      if (customThemeBgInput && ct.bg) customThemeBgInput.value = ct.bg;
      if (customThemeSidebarInput && ct.sidebar) customThemeSidebarInput.value = ct.sidebar;
      if (customThemeCardBgInput) customThemeCardBgInput.value = ct.cardBg || '#FFFFFF';
      if (customThemeAccentInput && ct.accent) customThemeAccentInput.value = ct.accent;
      if (customThemeBorderInput && ct.border) customThemeBorderInput.value = ct.border;
      if (customThemeScrollInput) customThemeScrollInput.value = ct.scrollColor || '#3B82F6';
      if (Array.isArray(ct.boxColors) && ct.boxColors.length > 0) customBoxColors = ct.boxColors.slice();
    } catch (e) {}
    renderCustomBoxColorPickers();
  }

  function applyCustomThemeFromInputs() {
    const activePal = localStorage.getItem('sipPalette') || 'custom-theme';
    const ct = {
      pattern: (customThemePattern && customThemePattern.value) || 'waves',
      sidebarPattern: (customThemeSidebarPattern && customThemeSidebarPattern.value) || 'theme',
      font: (customThemeFont && customThemeFont.value) || 'sans',
      radius: (customThemeRadius && customThemeRadius.value) || '12px',
      shadow: (customThemeShadow && customThemeShadow.value) || 'soft',
      sidebarPos: (customThemeSidebarPos && customThemeSidebarPos.value) || 'left',
      bg: (customThemeBgInput && customThemeBgInput.value) || '#F4F2EE',
      sidebar: (customThemeSidebarInput && customThemeSidebarInput.value) || '#1E293B',
      cardBg: (customThemeCardBgInput && customThemeCardBgInput.value) || '#FFFFFF',
      accent: (customThemeAccentInput && customThemeAccentInput.value) || '#0F766E',
      border: (customThemeBorderInput && customThemeBorderInput.value) || '#334155',
      scrollColor: (customThemeScrollInput && customThemeScrollInput.value) || '#3B82F6',
      boxColors: customBoxColors.slice(),
    };
    if (PREDEFINED_THEMES[activePal]) {
      const overrides = getThemeOverridesMap();
      overrides[activePal] = ct;
      localStorage.setItem('sipThemeOverrides', JSON.stringify(overrides));
    } else {
      localStorage.setItem('sipCustomTheme', JSON.stringify(ct));
    }
    document.body.setAttribute('data-custom-pattern', ct.pattern);
    if (ct.sidebarPattern && ct.sidebarPattern !== 'theme') {
      document.body.setAttribute('data-custom-sidebar-pattern', ct.sidebarPattern);
    } else {
      document.body.removeAttribute('data-custom-sidebar-pattern');
    }
    document.body.setAttribute('data-custom-font', ct.font);
    document.body.setAttribute('data-custom-radius', ct.radius);
    document.body.style.setProperty('--custom-radius', ct.radius);
    document.body.setAttribute('data-custom-shadow', ct.shadow);
    document.body.setAttribute('data-custom-sidebar', ct.sidebarPos);
    document.body.style.setProperty('--bg', ct.bg);
    document.body.style.setProperty('--sidebar-bg', ct.sidebar);
    const sbEl = document.querySelector('.sidebar');
    if (sbEl) sbEl.style.setProperty('background', ct.sidebar, 'important');
    document.body.style.setProperty('--primary', ct.accent);
    document.body.style.setProperty('--primary-dark', ct.accent);
    document.body.style.setProperty('--accent', ct.accent);
    const cardInk = getContrastInk(ct.cardBg);
    document.body.style.setProperty('--text', cardInk);
    document.body.style.setProperty('--muted-text', cardInk === '#FFFFFF' ? 'rgba(255,255,255,0.82)' : '#334155');
    document.body.style.setProperty('--page-text', getContrastInk(ct.bg));
    document.body.style.setProperty('--sidebar-text', getContrastInk(ct.sidebar));
    document.body.style.setProperty('--btn-text', getContrastInk(ct.accent));
    document.body.style.setProperty('--border', ct.border);
    document.body.style.setProperty('--surface', ct.cardBg);
    document.documentElement.style.setProperty('--sb-thumb', ct.scrollColor);
    document.documentElement.style.setProperty('--sb-thumb-hover', ct.scrollColor);
    injectCustomBoxColorsStyle(ct.boxColors);
    if (activePal === 'custom-theme') {
      const dotBg = document.getElementById('customThemeDotBg');
      const dotAcc = document.getElementById('customThemeDotAccent');
      const dotSide = document.getElementById('customThemeDotSidebar');
      if (dotBg) dotBg.style.background = ct.bg;
      if (dotAcc) dotAcc.style.background = ct.accent;
      if (dotSide) dotSide.style.background = ct.sidebar;
    }
  }

  if (customizeActiveThemeBtn) {
    customizeActiveThemeBtn.addEventListener('click', () => {
      const activePal = localStorage.getItem('sipPalette') || 'custom-theme';
      loadCustomThemeInputs(activePal);
      if (customThemePanel) {
        customThemePanel.style.display = customThemePanel.style.display === 'none' ? 'block' : 'none';
      }
    });
  }

  if (resetThemePresetBtn) {
    resetThemePresetBtn.addEventListener('click', () => {
      const activePal = localStorage.getItem('sipPalette') || '';
      const overrides = getThemeOverridesMap();
      if (activePal && overrides[activePal]) {
        delete overrides[activePal];
        localStorage.setItem('sipThemeOverrides', JSON.stringify(overrides));
      }
      if (activePal === 'custom-theme') {
        localStorage.removeItem('sipCustomTheme');
      }
      clearCustomPaletteVars();
      if (activePal) loadCustomThemeInputs(activePal);
      if (customThemePanel) customThemePanel.style.display = 'none';
      showNotification('Reset to predefined theme defaults.');
    });
  }

  // API & Database Integration card initialization
  const backendBase = (typeof window !== 'undefined' && window.BACKEND_URL)
    ? window.BACKEND_URL
    : `${window.location.protocol}//${window.location.hostname}:3001`;
  const ingestInp = document.getElementById('settingsIngestUrl');
  const sseInp = document.getElementById('settingsSseUrl');
  const dbBadge = document.getElementById('settingsDbStatusBadge');
  if (ingestInp) ingestInp.value = `${backendBase}/api/telemetry/ingest`;
  if (sseInp) sseInp.value = `${backendBase}/api/telemetry/stream`;

  if (dbBadge) {
    fetch(`${backendBase}/api/settings/integration`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!info) return;
        if (info.dbConnected) {
          dbBadge.textContent = `PostgreSQL Connected (${info.dbSchema || 'public'})`;
          dbBadge.style.background = '#dcfce7';
          dbBadge.style.color = '#15803d';
        } else {
          dbBadge.textContent = 'Local Isolated Storage Mode';
          dbBadge.style.background = '#fef3c7';
          dbBadge.style.color = '#b45309';
        }
      })
      .catch(() => {
        dbBadge.textContent = 'Backend Offline';
        dbBadge.style.background = '#fee2e2';
        dbBadge.style.color = '#b91c1c';
      });
  }

  window.copySettingsText = function copySettingsText(inputId) {
    const el = document.getElementById(inputId);
    if (!el) return;
    el.select();
    if (navigator.clipboard) navigator.clipboard.writeText(el.value).catch(() => {});
  };

  window.testNewDatabaseConnection = async function testNewDatabaseConnection() {
    const inp = document.getElementById('settingsTestDbUrl');
    const out = document.getElementById('settingsTestDbResult');
    if (!inp || !out) return;
    const url = inp.value.trim();
    if (!url) {
      out.style.color = '#dc2626';
      out.textContent = 'Please enter a PostgreSQL connection URL.';
      return;
    }
    out.style.color = '#0369a1';
    out.textContent = 'Testing connection...';
    try {
      const res = await fetch(`${backendBase}/api/settings/test-db`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ databaseUrl: url }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        out.style.color = '#15803d';
        out.textContent = data.message || 'Connection succeeded!';
      } else {
        out.style.color = '#dc2626';
        out.textContent = data.error || 'Connection failed.';
      }
    } catch (e) {
      out.style.color = '#dc2626';
      out.textContent = 'Could not reach backend server.';
    }
  };

  function getContrastInk(hex) {
    const m = String(hex || '').replace('#', '');
    if (m.length !== 6) return '#0F172A';
    const r = parseInt(m.slice(0, 2), 16);
    const g = parseInt(m.slice(2, 4), 16);
    const b = parseInt(m.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 145 ? '#FFFFFF' : '#0F172A';
  }

  function clearCustomPaletteVars() {
    ['--bg', '--sidebar-bg', '--primary', '--primary-dark', '--accent', '--text', '--muted-text', '--page-text', '--sidebar-text', '--btn-text', '--border', '--surface', '--custom-radius'].forEach((v) => {
      document.body.style.removeProperty(v);
    });
    ['--sb-thumb', '--sb-thumb-hover'].forEach((v) => document.documentElement.style.removeProperty(v));
    document.body.removeAttribute('data-custom-pattern');
    document.body.removeAttribute('data-custom-sidebar-pattern');
    document.body.removeAttribute('data-custom-font');
    document.body.removeAttribute('data-custom-radius');
    document.body.removeAttribute('data-custom-shadow');
    document.body.removeAttribute('data-custom-sidebar');
    const sbEl = document.querySelector('.sidebar');
    if (sbEl) sbEl.style.removeProperty('background');
    injectCustomBoxColorsStyle(null);
  }

  loadCustomPaletteInputs();
  loadCustomThemeInputs();
  [customBgInput, customSidebarInput, customPrimaryInput, customBorderInput].forEach((inp) => {
    if (inp) {
      inp.addEventListener('input', () => {
        if ((localStorage.getItem('sipPalette') || '') !== 'custom') {
          window.selectSettingsPalette('custom');
        } else {
          applyCustomPaletteFromInputs();
        }
      });
    }
  });
  [customThemePattern, customThemeSidebarPattern, customThemeFont, customThemeRadius, customThemeShadow, customThemeSidebarPos, customThemeBgInput, customThemeSidebarInput, customThemeCardBgInput, customThemeAccentInput, customThemeBorderInput, customThemeScrollInput].forEach((inp) => {
    if (inp) {
      const evt = inp.tagName === 'SELECT' ? 'change' : 'input';
      inp.addEventListener(evt, () => {
        const activePal = localStorage.getItem('sipPalette') || '';
        if (activePal !== 'custom-theme' && !PREDEFINED_THEMES[activePal]) {
          window.selectSettingsPalette('custom-theme');
        } else {
          applyCustomThemeFromInputs();
        }
      });
    }
  });

  const savedPalette = localStorage.getItem('sipPalette') || settings.palette || '';
  window.selectSettingsPalette = function selectSettingsPalette(paletteKey) {
    const val = paletteKey || '';
    const hiddenInput = document.getElementById('colorPaletteSelect');
    if (hiddenInput) hiddenInput.value = val;
    if (val) {
      document.body.setAttribute('data-palette', val);
      document.documentElement.setAttribute('data-palette', val);
      localStorage.setItem('sipPalette', val);
    } else {
      document.body.removeAttribute('data-palette');
      document.documentElement.removeAttribute('data-palette');
      localStorage.removeItem('sipPalette');
    }
    if (val === 'custom') {
      if (customPanel) customPanel.style.display = 'block';
      if (customThemePanel) customThemePanel.style.display = 'none';
      clearCustomPaletteVars();
      applyCustomPaletteFromInputs();
    } else if (val === 'custom-theme') {
      if (customPanel) customPanel.style.display = 'none';
      if (customThemePanel) customThemePanel.style.display = 'block';
      clearCustomPaletteVars();
      loadCustomThemeInputs('custom-theme');
      applyCustomThemeFromInputs();
    } else {
      if (customPanel) customPanel.style.display = 'none';
      if (customThemePanel) customThemePanel.style.display = 'none';
      clearCustomPaletteVars();
      const overrides = getThemeOverridesMap();
      if (val && overrides[val]) {
        loadCustomThemeInputs(val);
        applyCustomThemeFromInputs();
      } else if (val && PREDEFINED_THEMES[val]) {
        loadCustomThemeInputs(val);
      }
    }
    document.querySelectorAll('.palette-choice-card').forEach((btn) => {
      const isSelected = btn.dataset.palette === val;
      btn.style.boxShadow = isSelected ? '0 0 0 2px var(--primary, #2563eb)' : 'none';
      btn.style.borderColor = isSelected ? 'var(--primary, #2563eb)' : '#cbd5e1';
    });
  };
  if (savedPalette) {
    window.selectSettingsPalette(savedPalette);
  }

  // Populate inputs
  if (themeModeSelect) {
    themeModeSelect.value = settings.theme || 'light';
    themeModeSelect.addEventListener('change', () => {
      const isDark = themeModeSelect.value === 'dark';
      document.body.classList.toggle('dark-mode', isDark);
      document.documentElement.classList.toggle('dark-mode', isDark);
      localStorage.setItem('sipTheme', themeModeSelect.value);
    });
  }

  const topNavUiToggle = document.getElementById('topNavUiToggle');
  if (topNavUiToggle) {
    const isTopNav = localStorage.getItem('sipNavUi') === 'top';
    topNavUiToggle.checked = isTopNav;
    document.body.classList.toggle('top-nav-ui', isTopNav);
    document.documentElement.classList.toggle('top-nav-ui', isTopNav);
    topNavUiToggle.addEventListener('change', () => {
      const enabled = topNavUiToggle.checked;
      localStorage.setItem('sipNavUi', enabled ? 'top' : 'side');
      document.body.classList.toggle('top-nav-ui', enabled);
      document.documentElement.classList.toggle('top-nav-ui', enabled);
    });
  }

  const sidebarPatternToggle = document.getElementById('sidebarPatternToggle');
  if (sidebarPatternToggle) {
    const patternEnabled = localStorage.getItem('sipSidebarPattern') !== 'off';
    sidebarPatternToggle.checked = patternEnabled;
    document.body.classList.toggle('no-sidebar-pattern', !patternEnabled);
    document.documentElement.classList.toggle('no-sidebar-pattern', !patternEnabled);
    sidebarPatternToggle.addEventListener('change', () => {
      const enabled = sidebarPatternToggle.checked;
      localStorage.setItem('sipSidebarPattern', enabled ? 'on' : 'off');
      document.body.classList.toggle('no-sidebar-pattern', !enabled);
      document.documentElement.classList.toggle('no-sidebar-pattern', !enabled);
    });
  }

  if (dateFormatSelect && settings.dateFormat) dateFormatSelect.value = settings.dateFormat;
  if (timezoneSelect && settings.timezone) timezoneSelect.value = settings.timezone;
  if (defaultLandingPage && settings.landingPage) defaultLandingPage.value = settings.landingPage;

  if (sessionTimeoutSelect && settings.sessionTimeout) sessionTimeoutSelect.value = settings.sessionTimeout;
  if (refreshRateSelect && settings.refreshRate) refreshRateSelect.value = String(settings.refreshRate);
  if (confirmStageAdvanceToggle) confirmStageAdvanceToggle.checked = settings.confirmStageAdvance !== false;

  if (toastAlertToggle) toastAlertToggle.checked = settings.toastAlert !== false;
  if (audioAlertToggle) audioAlertToggle.checked = settings.audioAlert === true;
  if (emailSummaryToggle) emailSummaryToggle.checked = settings.emailSummary !== false;

  if (storeOnlyAnomaliesSelect) storeOnlyAnomaliesSelect.checked = settings.storeOnlyAnomalies === true;
  if (imageCacheLimitSelect && settings.imageCacheLimit) imageCacheLimitSelect.value = String(settings.imageCacheLimit);

  // Sync backend storage settings
  const apiBase = (typeof getBackendUrl === 'function') ? getBackendUrl() : 'http://localhost:3001';
  fetch(`${apiBase}/api/settings`)
    .then(res => res.json())
    .then(data => {
      if (storeOnlyAnomaliesSelect && data.storeOnlyAnomalies !== undefined) {
        storeOnlyAnomaliesSelect.checked = data.storeOnlyAnomalies === true;
      }
    })
    .catch(err => console.log('Backend settings API optional/offline:', err.message));

  function persistGeneralSettings(showBanner = true, withAudit = false) {
    const updatedSettings = {
      theme: themeModeSelect ? themeModeSelect.value : settings.theme,
      palette: document.getElementById('colorPaletteSelect')?.value || localStorage.getItem('sipPalette') || '',
      dateFormat: dateFormatSelect ? dateFormatSelect.value : settings.dateFormat,
      timezone: timezoneSelect ? timezoneSelect.value : settings.timezone,
      landingPage: defaultLandingPage ? defaultLandingPage.value : settings.landingPage,
      sessionTimeout: sessionTimeoutSelect ? sessionTimeoutSelect.value : settings.sessionTimeout,
      refreshRate: refreshRateSelect ? parseInt(refreshRateSelect.value, 10) : settings.refreshRate,
      confirmStageAdvance: confirmStageAdvanceToggle ? confirmStageAdvanceToggle.checked : true,
      toastAlert: toastAlertToggle ? toastAlertToggle.checked : true,
      audioAlert: audioAlertToggle ? audioAlertToggle.checked : false,
      emailSummary: emailSummaryToggle ? emailSummaryToggle.checked : true,
      storeOnlyAnomalies: storeOnlyAnomaliesSelect ? storeOnlyAnomaliesSelect.checked : false,
      imageCacheLimit: imageCacheLimitSelect ? parseInt(imageCacheLimitSelect.value, 10) : 50
    };

    try {
      localStorage.setItem('sipGeneralSettings', JSON.stringify(updatedSettings));
      localStorage.setItem('sipTheme', updatedSettings.theme);
      if (updatedSettings.palette) localStorage.setItem('sipPalette', updatedSettings.palette);

      const currentSip = JSON.parse(localStorage.getItem('sipSettings') || '{}');
      currentSip.refreshInterval = updatedSettings.refreshRate;
      currentSip.storeOnlyAnomalies = updatedSettings.storeOnlyAnomalies;
      localStorage.setItem('sipSettings', JSON.stringify(currentSip));
      window.dispatchEvent(new CustomEvent('sip-settings-updated', { detail: updatedSettings }));
    } catch (e) {
      console.error('Error saving settings to localStorage:', e);
    }

    if (storeOnlyAnomaliesSelect) {
      fetch(`${apiBase}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeOnlyAnomalies: storeOnlyAnomaliesSelect.checked })
      }).catch(err => console.warn('Backend sync error:', err.message));
    }

    if (withAudit && typeof recordAudit === 'function') {
      recordAudit('General system & storage settings updated', 'System Settings');
    }

    if (showBanner && notifBanner) {
      if (notifMsg) notifMsg.textContent = '✓ Settings saved and applied.';
      notifBanner.classList.remove('hidden');
      clearTimeout(window.__sipNotifTimer);
      window.__sipNotifTimer = setTimeout(() => {
        notifBanner.classList.add('hidden');
      }, 3500);
    }
  }

  // Apply Display & Time + Session & Telemetry controls immediately on change
  [
    dateFormatSelect,
    timezoneSelect,
    defaultLandingPage,
    sessionTimeoutSelect,
    refreshRateSelect,
    confirmStageAdvanceToggle
  ].forEach((el) => {
    if (el) el.addEventListener('change', () => persistGeneralSettings(true, false));
  });

  // Handle Save Settings button
  if (saveBtn) {
    saveBtn.addEventListener('click', () => persistGeneralSettings(true, true));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSettingsPage);
} else {
  initSettingsPage();
}
