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
  const customThemeFont = document.getElementById('customThemeFont');
  const customThemeBgInput = document.getElementById('customThemeBgColor');
  const customThemeSidebarInput = document.getElementById('customThemeSidebarColor');
  const customThemeAccentInput = document.getElementById('customThemeAccentColor');
  const customThemeBorderInput = document.getElementById('customThemeBorderColor');

  function loadCustomThemeInputs() {
    try {
      const ct = JSON.parse(localStorage.getItem('sipCustomTheme') || '{}');
      if (customThemePattern && ct.pattern) customThemePattern.value = ct.pattern;
      if (customThemeFont && ct.font) customThemeFont.value = ct.font;
      if (customThemeBgInput && ct.bg) customThemeBgInput.value = ct.bg;
      if (customThemeSidebarInput && ct.sidebar) customThemeSidebarInput.value = ct.sidebar;
      if (customThemeAccentInput && ct.accent) customThemeAccentInput.value = ct.accent;
      if (customThemeBorderInput && ct.border) customThemeBorderInput.value = ct.border;
    } catch (e) {}
  }

  function applyCustomThemeFromInputs() {
    const ct = {
      pattern: (customThemePattern && customThemePattern.value) || 'waves',
      font: (customThemeFont && customThemeFont.value) || 'sans',
      bg: (customThemeBgInput && customThemeBgInput.value) || '#F4F2EE',
      sidebar: (customThemeSidebarInput && customThemeSidebarInput.value) || '#1E293B',
      accent: (customThemeAccentInput && customThemeAccentInput.value) || '#0F766E',
      border: (customThemeBorderInput && customThemeBorderInput.value) || '#64748B',
    };
    localStorage.setItem('sipCustomTheme', JSON.stringify(ct));
    document.body.setAttribute('data-custom-pattern', ct.pattern);
    document.body.setAttribute('data-custom-font', ct.font);
    document.body.style.setProperty('--bg', ct.bg);
    document.body.style.setProperty('--sidebar-bg', ct.sidebar);
    document.body.style.setProperty('--primary', ct.accent);
    document.body.style.setProperty('--primary-dark', ct.accent);
    document.body.style.setProperty('--accent', ct.accent);
    document.body.style.setProperty('--text', '#0F172A');
    document.body.style.setProperty('--border', ct.border);
    document.body.style.setProperty('--surface', '#FFFFFF');
    const dotBg = document.getElementById('customThemeDotBg');
    const dotAcc = document.getElementById('customThemeDotAccent');
    const dotSide = document.getElementById('customThemeDotSidebar');
    if (dotBg) dotBg.style.background = ct.bg;
    if (dotAcc) dotAcc.style.background = ct.accent;
    if (dotSide) dotSide.style.background = ct.sidebar;
  }

  function clearCustomPaletteVars() {
    ['--bg', '--sidebar-bg', '--primary', '--primary-dark', '--accent', '--text', '--border', '--surface'].forEach((v) => {
      document.body.style.removeProperty(v);
    });
    document.body.removeAttribute('data-custom-pattern');
    document.body.removeAttribute('data-custom-font');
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
  [customThemePattern, customThemeFont, customThemeBgInput, customThemeSidebarInput, customThemeAccentInput, customThemeBorderInput].forEach((inp) => {
    if (inp) {
      const evt = inp.tagName === 'SELECT' ? 'change' : 'input';
      inp.addEventListener(evt, () => {
        if ((localStorage.getItem('sipPalette') || '') !== 'custom-theme') {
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
      localStorage.setItem('sipPalette', val);
    } else {
      document.body.removeAttribute('data-palette');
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
      applyCustomThemeFromInputs();
    } else {
      if (customPanel) customPanel.style.display = 'none';
      if (customThemePanel) customThemePanel.style.display = 'none';
      clearCustomPaletteVars();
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
      localStorage.setItem('sipTheme', themeModeSelect.value);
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
  fetch('http://localhost:3001/api/settings')
    .then(res => res.json())
    .then(data => {
      if (storeOnlyAnomaliesSelect && data.storeOnlyAnomalies !== undefined) {
        storeOnlyAnomaliesSelect.checked = data.storeOnlyAnomalies === true;
      }
    })
    .catch(err => console.log('Backend settings API optional/offline:', err.message));

  // Handle Save Settings
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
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

      // Persist to localStorage
      try {
        localStorage.setItem('sipGeneralSettings', JSON.stringify(updatedSettings));
        localStorage.setItem('sipTheme', updatedSettings.theme);
        if (updatedSettings.palette) localStorage.setItem('sipPalette', updatedSettings.palette);
        
        // Also update sipSettings for any backward compatibility
        const currentSip = JSON.parse(localStorage.getItem('sipSettings') || '{}');
        currentSip.refreshInterval = updatedSettings.refreshRate;
        currentSip.storeOnlyAnomalies = updatedSettings.storeOnlyAnomalies;
        localStorage.setItem('sipSettings', JSON.stringify(currentSip));
      } catch (e) {
        console.error('Error saving settings to localStorage:', e);
      }

      // Sync backend settings if server is available
      if (storeOnlyAnomaliesSelect) {
        fetch('http://localhost:3001/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeOnlyAnomalies: storeOnlyAnomaliesSelect.checked })
        }).catch(err => console.warn('Backend sync error:', err.message));
      }

      // Audit trail record if available
      if (typeof recordAudit === 'function') {
        recordAudit('General system & storage settings updated', 'System Settings');
      }

      // Show clean non-blocking notification banner
      if (notifBanner) {
        if (notifMsg) notifMsg.textContent = '✓ General system and storage settings have been successfully saved and applied.';
        notifBanner.classList.remove('hidden');
        setTimeout(() => {
          notifBanner.classList.add('hidden');
        }, 4000);
      }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSettingsPage);
} else {
  initSettingsPage();
}
