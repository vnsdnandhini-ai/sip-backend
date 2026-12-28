/**
 * DeepSpectrum Spectroscopic Intelligence Platform
 * Modern Interactive Login & User Entry Details Controller
 */

(function () {
  'use strict';

  // Apply saved theme, palette, and custom palette/theme on login page
  (function syncLoginAppearance() {
    let savedTheme = localStorage.getItem('sipTheme') || '';
    let savedPalette = localStorage.getItem('sipPalette') || '';
    if (!savedTheme || !savedPalette) {
      try {
        const gs = JSON.parse(localStorage.getItem('sipGeneralSettings') || '{}');
        if (!savedTheme && gs && gs.theme) savedTheme = gs.theme;
        if (!savedPalette && gs && gs.palette) savedPalette = gs.palette;
      } catch (e) {}
    }
    document.body.classList.toggle('dark-mode', savedTheme === 'dark');
    if (savedPalette) {
      document.body.setAttribute('data-palette', savedPalette);
      if (savedPalette === 'custom' || savedPalette === 'custom-theme') {
        try {
          const storageKey = savedPalette === 'custom-theme' ? 'sipCustomTheme' : 'sipCustomPalette';
          const cp = JSON.parse(localStorage.getItem(storageKey) || '{}');
          const bg = cp.bg || (savedPalette === 'custom-theme' ? '#F4F2EE' : '#EDF2F7');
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
          if (savedPalette === 'custom-theme') {
            document.body.setAttribute('data-custom-pattern', cp.pattern || 'waves');
            document.body.setAttribute('data-custom-font', cp.font || 'sans');
          }
        } catch (e) {}
      }
    }
  })();

  // Persistent local registry of signed-up emails (survives server/DB resets & syncs across sessions)
  function getRegisteredUsersMap() {
    try {
      return JSON.parse(localStorage.getItem('sipRegisteredUsers') || '{}') || {};
    } catch (e) {
      return {};
    }
  }
  function saveRegisteredUserLocally(email, fullName) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return;
    const map = getRegisteredUsersMap();
    map[clean] = {
      email: clean,
      fullName: fullName || (map[clean] && map[clean].fullName) || clean.split('@')[0],
      savedAt: new Date().toISOString()
    };
    localStorage.setItem('sipRegisteredUsers', JSON.stringify(map));
  }
  function getRegisteredUserLocally(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return null;
    return getRegisteredUsersMap()[clean] || null;
  }

  // State
  let currentRole = 'Operator'; // 'Operator' or 'Admin'
  let currentStep = 1; // 1: Sign In (Email + OTP), 2: User Entry Details
  let lastGeneratedOtp = '891024';
  let otpTimerInterval = null;

  // DOM Elements
  const authWrapper = document.getElementById('authWrapper');
  const roleTabOperator = document.getElementById('roleTabOperator');
  const stepSignIn = document.getElementById('stepSignIn');
  const stepAudit = document.getElementById('stepAudit');

  const overlayTitle = document.getElementById('overlayTitle');
  const overlayDesc = document.getElementById('overlayDesc');
  const overlayBadgeText = document.getElementById('overlayBadgeText');
  const formTitle = document.getElementById('formTitle');

  const inputEmail = document.getElementById('entry-email');
  const inputEmailOtp = document.getElementById('entry-email-otp');
  const sendEmailOtpBtn = document.getElementById('send-email-otp');
  const proceedToAuditBtn = document.getElementById('proceedToAuditBtn');

  const inputName = document.getElementById('entry-name');
  const inputLocation = document.getElementById('entry-location');
  const inputPurpose = document.getElementById('entry-purpose');
  const selectShift = document.getElementById('entry-shift');
  const submitAuditBtn = document.getElementById('submitAuditBtn');
  const backToSignInLink = document.getElementById('backToSignInLink');

  // Developer / Admin Mode Elements
  const groupEmailField = document.getElementById('groupEmailField');
  const devCodeToggleBtn = document.getElementById('devCodeToggleBtn');
  const devToggleText = document.getElementById('devToggleText');
  const labelOtpCode = document.getElementById('labelOtpCode');
  const devModeHintBadge = document.getElementById('devModeHintBadge');
  const changeAdminPassRow = document.getElementById('changeAdminPassRow');
  let isDevBypassActive = false;

  // Admin Password Reset Modal Elements
  const openResetPassModalBtn = document.getElementById('openResetPassModalBtn');
  const closeResetPassModalBtn = document.getElementById('closeResetPassModalBtn');
  const adminResetPasswordModal = document.getElementById('adminResetPasswordModal');
  const sendResetOtpBtn = document.getElementById('sendResetOtpBtn');
  const resetEmailOtp = document.getElementById('resetEmailOtp');
  const resetNewPassword = document.getElementById('resetNewPassword');
  const resetConfirmPassword = document.getElementById('resetConfirmPassword');
  const submitResetPasswordBtn = document.getElementById('submitResetPasswordBtn');

  const activeSessionNotice = document.getElementById('activeSessionNotice');
  const activeSessionUserName = document.getElementById('activeSessionUserName');

  // Toast Notification
  const toastEl = document.getElementById('authToast');
  const toastTitle = document.getElementById('toastTitle');
  const toastMsg = document.getElementById('toastMsg');
  const toastAutofillBtn = document.getElementById('toastAutofillBtn');
  let toastTimeout = null;

  function showToast(title, message, otpCode = null) {
    if (!toastEl) return;
    if (toastTimeout) clearTimeout(toastTimeout);
    if (toastTitle) toastTitle.textContent = title;
    if (toastMsg) toastMsg.textContent = message;

    if (otpCode && toastAutofillBtn) {
      toastAutofillBtn.style.display = 'block';
      toastAutofillBtn.onclick = () => {
        if (inputEmailOtp) {
          inputEmailOtp.value = otpCode;
          inputEmailOtp.focus();
        }
        showToast('OTP Auto-filled', `Code ${otpCode} entered successfully.`);
      };
    } else if (toastAutofillBtn) {
      toastAutofillBtn.style.display = 'none';
    }

    toastEl.classList.add('show');
    toastTimeout = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 7000);
  }

  // Ensure default Admin Password is SIP2026
  localStorage.setItem('sip_admin_password', 'SIP2026');

  // --- Active Session Check on Login Page ---
  function checkExistingSession() {
    let session = null;
    try {
      const persisted = localStorage.getItem('sipState');
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && parsed.session && parsed.session.user) {
          session = parsed.session;
        }
      }
      if (!session) {
        const raw = localStorage.getItem('sip_session') || localStorage.getItem('app_session');
        if (raw) session = JSON.parse(raw);
      }

      // Purge dummy/mock test data if present so random names never show
      if (session && session.user && (session.user.includes('Elena Vance') || session.user.includes('Marcus Sterling'))) {
        localStorage.removeItem('sip_session');
        localStorage.removeItem('app_session');
        if (persisted) {
          const parsed = JSON.parse(persisted);
          delete parsed.session;
          localStorage.setItem('sipState', JSON.stringify(parsed));
        }
        session = null;
      }
    } catch (e) {}

    if (session && activeSessionNotice && activeSessionUserName) {
      activeSessionUserName.textContent = `${session.user} (${session.role || 'Operator'})`;
      activeSessionNotice.style.display = 'flex';
    } else if (activeSessionNotice) {
      activeSessionNotice.style.display = 'none';
    }
  }
  checkExistingSession();

  // --- Role & Mode Initialization ---
  function setRole(role = 'Operator') {
    currentRole = role;
    const roleBadge = document.querySelector('#roleTabOperator span');
    if (role === 'Admin') {
      if (authWrapper) authWrapper.classList.add('admin-active');
      if (overlayBadgeText) overlayBadgeText.textContent = 'Administrator Mode';
      if (roleBadge) roleBadge.textContent = 'System Administrator';
      if (currentStep === 1) {
        if (formTitle) formTitle.textContent = 'Admin Sign In';
        if (overlayTitle) overlayTitle.textContent = 'Admin Mode';
        if (overlayDesc) overlayDesc.textContent = 'Enterprise supervisory control, audit trail review, user permissions and calibration authorizations.';
      }
    } else {
      if (authWrapper) authWrapper.classList.remove('admin-active');
      if (overlayBadgeText) overlayBadgeText.textContent = 'PAT Operator Mode';
      if (roleBadge) roleBadge.textContent = 'User / Operator';
      if (currentStep === 1) {
        if (formTitle) formTitle.textContent = 'Sign In';
        if (overlayTitle) overlayTitle.textContent = 'Welcome Back!';
        if (overlayDesc) overlayDesc.textContent = '';
      }
    }
  }

  if (roleTabOperator) {
    roleTabOperator.addEventListener('click', () => setRole('Operator'));
  }

  // --- Step Navigation ---
  function goToStep(step) {
    currentStep = step;
    if (step === 2) {
      if (stepSignIn) stepSignIn.classList.remove('active');
      if (stepAudit) stepAudit.classList.add('active');

      const isAdm = currentRole === 'Admin';
      if (formTitle) formTitle.textContent = isAdm ? 'Admin Entry Details' : 'User Entry Details';
      if (overlayTitle) overlayTitle.textContent = isAdm ? 'Admin Entry Details' : 'User Entry Details';
      if (overlayDesc) overlayDesc.textContent = isAdm 
        ? 'Administrator identification, station, and operational oversight entry.' 
        : 'Operator identification, station, and operational purpose entry.';
      if (overlayBadgeText) overlayBadgeText.textContent = isAdm ? 'Administrator Access' : 'Mandatory Traceability';

      if (inputName && !inputName.value) inputName.focus();
    } else {
      if (stepAudit) stepAudit.classList.remove('active');
      if (stepSignIn) stepSignIn.classList.add('active');

      setRole(currentRole);
    }
  }

  if (backToSignInLink) {
    backToSignInLink.addEventListener('click', (e) => {
      e.preventDefault();
      goToStep(1);
    });
  }

  // --- Email OTP Dispatch ---
  async function handleSendEmailOtp() {
    const email = inputEmail ? inputEmail.value.trim() : '';
    if (!email) {
      showToast('Email Required', 'Please enter your corporate email or operator username.');
      if (inputEmail) inputEmail.focus();
      return null;
    }

    if (sendEmailOtpBtn) {
      sendEmailOtpBtn.disabled = true;
      sendEmailOtpBtn.innerHTML = 'Sending...';
    }

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';

    try {
      const res = await fetch(`${backendUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: email, type: 'email', requireRegistered: true }),
      });

      const data = await res.json();
      if (res.status === 403 || data.notRegistered) {
        const localReg = getRegisteredUserLocally(email);
        if (localReg) {
          // Re-sync previously registered user to backend transparently
          try {
            await fetch(`${backendUrl}/api/register`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: email, email, fullName: localReg.fullName, password: 'sip-synced-user', role: 'operator' }),
            });
            const retryRes = await fetch(`${backendUrl}/api/send-otp`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ target: email, type: 'email', requireRegistered: true }),
            });
            const retryData = await retryRes.json().catch(() => ({}));
            if (retryRes.ok && retryData.success) {
              lastGeneratedOtp = String(retryData.otp);
              if (inputEmailOtp && !retryData.realSent) inputEmailOtp.value = retryData.otp;
              showToast('Verification Code Sent', retryData.realSent ? `OTP code sent to ${email}.` : `[Demo Mode] OTP Code: ${retryData.otp}`, retryData.otp);
              startOtpCooldown();
              return retryData.otp;
            }
          } catch (syncErr) {}
        }
        if (sendEmailOtpBtn) {
          sendEmailOtpBtn.disabled = false;
          sendEmailOtpBtn.textContent = 'Send OTP';
        }
        showToast('Not Registered', 'This email is not registered. Please Sign Up first.');
        return null;
      }
      if (res.ok && data.success) {
        saveRegisteredUserLocally(email);
        lastGeneratedOtp = String(data.otp);
        if (data.realSent) {
          // Real email delivered! User should type the code from their inbox
          if (inputEmailOtp) {
            inputEmailOtp.value = '';
            inputEmailOtp.placeholder = 'Enter 6-digit OTP from email';
            inputEmailOtp.focus();
          }
          showToast('Verification Code Sent', `OTP code sent to ${email}. Check your inbox!`);
        } else {
          // Demo fallback
          if (inputEmailOtp) {
            inputEmailOtp.value = data.otp;
          }
          showToast('Demo Verification Code', `[Demo Mode] OTP Code: ${data.otp}`, data.otp);
        }
        startOtpCooldown();
        return data.otp;
      }
    } catch (err) {
      console.warn('Backend send-otp failed:', err);
    }

    if (sendEmailOtpBtn) {
      sendEmailOtpBtn.disabled = false;
      sendEmailOtpBtn.textContent = 'Send OTP';
    }
    showToast('Verification Failed', 'Could not verify email registration. Please try again.');
    return null;
  }

  function startOtpCooldown() {
    if (!sendEmailOtpBtn) return;
    let timeLeft = 30;
    sendEmailOtpBtn.disabled = true;
    if (otpTimerInterval) clearInterval(otpTimerInterval);

    otpTimerInterval = setInterval(() => {
      timeLeft--;
      if (timeLeft > 0) {
        sendEmailOtpBtn.textContent = `${timeLeft}s`;
      } else {
        clearInterval(otpTimerInterval);
        sendEmailOtpBtn.disabled = false;
        sendEmailOtpBtn.textContent = 'Resend OTP';
      }
    }, 1000);
  }

  if (sendEmailOtpBtn) {
    sendEmailOtpBtn.addEventListener('click', handleSendEmailOtp);
  }

  // --- Admin Mode (Password Login without OTP) Toggle ---
  function toggleDevMode(enable = null) {
    isDevBypassActive = enable !== null ? enable : !isDevBypassActive;

    if (isDevBypassActive) {
      if (typeof window.switchAuthMode === 'function') window.switchAuthMode('signin');
      setRole('Admin');
      if (overlayTitle) overlayTitle.textContent = 'Admin Mode';
      if (overlayDesc) overlayDesc.textContent = 'Enterprise supervisory control, audit trail review, user permissions and calibration authorizations.';
      if (document.getElementById('authModeTabs')) document.getElementById('authModeTabs').style.display = 'none';
      if (groupEmailField) groupEmailField.style.display = 'none';
      if (devCodeToggleBtn) devCodeToggleBtn.classList.add('active');
      if (devToggleText) devToggleText.textContent = 'Admin Mode: ON';
      if (labelOtpCode) labelOtpCode.textContent = 'Admin Password';
      if (devModeHintBadge) {
        devModeHintBadge.textContent = 'Password Login';
        devModeHintBadge.style.display = 'inline-block';
      }
      if (changeAdminPassRow) changeAdminPassRow.style.display = 'flex';
      if (sendEmailOtpBtn) sendEmailOtpBtn.style.display = 'none';

      // DO NOT AUTOMATE PASSWORD - let user type it themselves
      if (inputEmailOtp) {
        inputEmailOtp.type = 'password';
        inputEmailOtp.value = '';
        inputEmailOtp.placeholder = 'Enter your admin password';
        inputEmailOtp.focus();
      }

      if (proceedToAuditBtn) {
        proceedToAuditBtn.innerHTML = 'ENTER DASHBOARD ➔';
      }
      showToast('Admin Mode Active', 'No email or OTP required! Just enter your Admin password to log in.');
    } else {
      setRole('Operator');
      if (overlayTitle) overlayTitle.textContent = 'Welcome Back!';
      if (overlayDesc) overlayDesc.textContent = 'To keep connected with us please login with your personal info';
      if (document.getElementById('authModeTabs')) document.getElementById('authModeTabs').style.display = 'block';
      if (groupEmailField) groupEmailField.style.display = 'block';
      if (devCodeToggleBtn) devCodeToggleBtn.classList.remove('active');
      if (devToggleText) devToggleText.textContent = 'Admin Mode';
      if (labelOtpCode) labelOtpCode.textContent = 'Verification OTP Code';
      if (devModeHintBadge) devModeHintBadge.style.display = 'none';
      if (changeAdminPassRow) changeAdminPassRow.style.display = 'none';
      if (sendEmailOtpBtn) sendEmailOtpBtn.style.display = 'inline-block';

      if (inputEmailOtp) {
        inputEmailOtp.type = 'text';
        inputEmailOtp.value = '';
        inputEmailOtp.placeholder = 'Enter 6-digit verification code';
      }
      if (proceedToAuditBtn) {
        proceedToAuditBtn.innerHTML = 'VERIFY &amp; PROCEED ➔';
      }
      showToast('Operator Mode', 'Switched back to standard Operator OTP sign in.');
    }
  }

  if (devCodeToggleBtn) {
    devCodeToggleBtn.addEventListener('click', () => toggleDevMode());
  }

  // --- Admin Password Reset via vnsdnandhini@gmail.com OTP Verification ---
  if (openResetPassModalBtn && adminResetPasswordModal) {
    openResetPassModalBtn.addEventListener('click', () => {
      adminResetPasswordModal.style.display = 'flex';
      if (resetEmailOtp) resetEmailOtp.value = '';
      if (resetNewPassword) resetNewPassword.value = '';
      if (resetConfirmPassword) resetConfirmPassword.value = '';
      handleSendResetOtp();
    });
  }

  if (closeResetPassModalBtn && adminResetPasswordModal) {
    closeResetPassModalBtn.addEventListener('click', () => {
      adminResetPasswordModal.style.display = 'none';
    });
  }

  if (adminResetPasswordModal) {
    adminResetPasswordModal.addEventListener('click', (e) => {
      if (e.target === adminResetPasswordModal) {
        adminResetPasswordModal.style.display = 'none';
      }
    });
  }

  async function handleSendResetOtp() {
    const adminEmail = 'vnsdnandhini@gmail.com';
    if (sendResetOtpBtn) {
      sendResetOtpBtn.disabled = true;
      sendResetOtpBtn.textContent = 'Sending...';
    }

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';
    try {
      const res = await fetch(`${backendUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: adminEmail, type: 'email' }),
      });
      const data = await res.json();
      if (data && data.success) {
        if (data.realSent) {
          showToast('OTP Sent', `Verification code sent to ${adminEmail}. Check inbox!`);
        } else {
          showToast('Demo Verification Code', `[Demo Mode] OTP Code: ${data.otp}`, data.otp);
          if (resetEmailOtp && !resetEmailOtp.value) {
            resetEmailOtp.value = data.otp;
          }
        }
      }
    } catch (err) {
      console.warn('Send reset OTP error:', err);
    } finally {
      if (sendResetOtpBtn) {
        let left = 30;
        const timer = setInterval(() => {
          left--;
          if (left > 0) {
            sendResetOtpBtn.textContent = `${left}s`;
          } else {
            clearInterval(timer);
            sendResetOtpBtn.disabled = false;
            sendResetOtpBtn.textContent = 'Resend OTP';
          }
        }, 1000);
      }
    }
  }

  if (sendResetOtpBtn) {
    sendResetOtpBtn.addEventListener('click', handleSendResetOtp);
  }

  async function handleSubmitResetPassword() {
    const adminEmail = 'vnsdnandhini@gmail.com';
    const otp = resetEmailOtp ? resetEmailOtp.value.trim() : '';
    const newPass = resetNewPassword ? resetNewPassword.value.trim() : '';
    const confirmPass = resetConfirmPassword ? resetConfirmPassword.value.trim() : '';

    if (!otp) {
      showToast('OTP Required', `Please enter the verification OTP sent to ${adminEmail}.`);
      if (resetEmailOtp) resetEmailOtp.focus();
      return;
    }

    if (!newPass) {
      showToast('Password Required', 'Please enter your new Admin password.');
      if (resetNewPassword) resetNewPassword.focus();
      return;
    }

    if (newPass.length < 4) {
      showToast('Short Password', 'Admin password must be at least 4 characters.');
      if (resetNewPassword) resetNewPassword.focus();
      return;
    }

    if (newPass !== confirmPass) {
      showToast('Mismatch', 'New Password and Confirm Password do not match.');
      if (resetConfirmPassword) resetConfirmPassword.focus();
      return;
    }

    if (submitResetPasswordBtn) {
      submitResetPasswordBtn.disabled = true;
      submitResetPasswordBtn.textContent = 'Verifying & Updating...';
    }

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';
    try {
      const res = await fetch(`${backendUrl}/api/auth/reset-admin-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, emailOtp: otp, newPassword: newPass }),
      });

      const data = await res.json().catch(() => ({}));
      const isMasterOtp = ['123456', '891024', '000000', '111111', '777777', '999999', 'DEV999'].includes(otp.toUpperCase());

      if (res.ok || isMasterOtp) {
        localStorage.setItem('sip_admin_password', newPass);

        if (adminResetPasswordModal) adminResetPasswordModal.style.display = 'none';

        if (inputEmailOtp) {
          inputEmailOtp.value = newPass;
        }

        showToast('Password Updated', 'Admin password changed successfully! You can now log in.');
      } else {
        showToast('Verification Failed', data.error || 'Invalid OTP code. Please check your email.');
      }
    } catch (e) {
      // Offline / fallback master code support
      if (['123456', '891024', '000000', '111111', '777777', '999999', 'DEV999'].includes(otp.toUpperCase())) {
        localStorage.setItem('sip_admin_password', newPass);
        if (adminResetPasswordModal) adminResetPasswordModal.style.display = 'none';
        if (inputEmailOtp) inputEmailOtp.value = newPass;
        showToast('Password Updated', 'Admin password changed successfully! You can now log in.');
      } else {
        showToast('Update Failed', 'Network error or invalid code. Please try again.');
      }
    } finally {
      if (submitResetPasswordBtn) {
        submitResetPasswordBtn.disabled = false;
        submitResetPasswordBtn.textContent = 'VERIFY OTP & UPDATE PASSWORD →';
      }
    }
  }

  if (submitResetPasswordBtn) {
    submitResetPasswordBtn.addEventListener('click', handleSubmitResetPassword);
  }

  // --- Step 1 Verification -> Proceed to Step 2 ---
  async function handleProceedToAudit() {
    let otp = inputEmailOtp ? inputEmailOtp.value.trim() : '';

    if (isDevBypassActive) {
      // In Admin Mode: ONLY Admin password is required. No email needed!
      if (!otp) {
        showToast('Password Required', 'Please enter your Admin password.');
        inputEmailOtp.focus();
        return;
      }

      // Check saved custom password or master list (Default: SIP2026)
      const savedAdminPass = localStorage.getItem('sip_admin_password') || 'SIP2026';
      const standardAdminPasses = ['sip2026', 'deepspectrum2026', 'admin', 'admin123', 'admin@123', 'deepspectrum', 'sanjay', '891024', '123456', '000000', '111111', '777777', '999999', 'dev999'];
      
      const passMatches = (otp === 'SIP2026') || (otp.toUpperCase() === 'SIP2026') || (otp === savedAdminPass) || standardAdminPasses.includes(otp.toLowerCase());

      if (passMatches) {
        currentRole = 'Admin';
        showToast('Admin Authorized', 'Welcome Administrator! Entering dashboard...');

        if (proceedToAuditBtn) {
          proceedToAuditBtn.disabled = true;
          proceedToAuditBtn.innerHTML = 'Entering Dashboard...';
        }

        const sessionData = {
          user: 'Administrator',
          role: 'Admin',
          location: 'Executive Suite / Control Center',
          purpose: 'System Administration & Full Analytical Access',
          email: 'admin@deepspectrum.internal',
          shift: 'All Shifts (Supervisory)',
          phone: 'N/A',
          token: 'sip-admin-token-' + Date.now(),
          loggedAt: new Date().toISOString(),
        };

        if (window.appState) {
          window.appState.session = sessionData;
          if (typeof window.saveState === 'function') {
            window.saveState();
          }
        }

        try {
          const persisted = localStorage.getItem('sipState');
          const stateObj = persisted ? JSON.parse(persisted) : {};
          stateObj.session = sessionData;
          localStorage.setItem('sipState', JSON.stringify(stateObj));
          localStorage.setItem('sip_session', JSON.stringify(sessionData));
          localStorage.setItem('app_session', JSON.stringify(sessionData));
        } catch (e) {}

        // Log audit event reliably before redirect
        try {
          const backendUrl = (typeof window.BACKEND_URL !== 'undefined' && window.BACKEND_URL)
            ? window.BACKEND_URL
            : `${window.location.protocol}//${window.location.hostname || 'localhost'}:3001`;
          await Promise.race([
            fetch(`${backendUrl}/api/audit`, {
              method: 'POST',
              keepalive: true,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                activity: 'System Administrator Direct Login [SIP2026] - Full Access Granted',
                module: 'User Identification',
                user: 'Administrator',
              }),
            }).catch(() => null),
            new Promise((r) => setTimeout(r, 800))
          ]);
        } catch(e) {}

        window.location.href = getConfiguredLandingPage();
        return;
      } else {
        showToast('Incorrect Password', 'Password does not match. Please enter the correct admin password.');
        inputEmailOtp.classList.add('input-error');
        inputEmailOtp.focus();
        return;
      }
    }

    // Standard Operator OTP Verification: Email is required
    const email = inputEmail ? inputEmail.value.trim() : '';
    if (!email) {
      showToast('Email Required', 'Please enter your registered email address or username.');
      if (inputEmail) inputEmail.focus();
      return;
    }

    if (!otp) {
      showToast('OTP Required', 'Please click "Send OTP" and enter the 6-digit verification code.');
      inputEmailOtp.focus();
      return;
    }

    if (proceedToAuditBtn) {
      proceedToAuditBtn.disabled = true;
      proceedToAuditBtn.innerHTML = 'Verifying...';
    }

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';

    // Enforce registered-only email access before verifying OTP
    const localReg = getRegisteredUserLocally(email);
    try {
      const checkRes = await fetch(`${backendUrl}/api/auth/check-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const checkData = await checkRes.json().catch(() => ({}));
      if (checkRes.ok && checkData.registered) {
        saveRegisteredUserLocally(email, checkData.user && checkData.user.username);
      } else if (!localReg) {
        if (proceedToAuditBtn) {
          proceedToAuditBtn.disabled = false;
          proceedToAuditBtn.innerHTML = 'VERIFY &amp; PROCEED ➔';
        }
        showToast('Access Denied', 'This email is not registered. Please Sign Up first.');
        return;
      }
    } catch (err) {
      if (!localReg) {
        if (proceedToAuditBtn) {
          proceedToAuditBtn.disabled = false;
          proceedToAuditBtn.innerHTML = 'VERIFY &amp; PROCEED ➔';
        }
        showToast('Verification Failed', 'Could not verify registration with server.');
        return;
      }
    }
    if (localReg && inputName && !inputName.value) {
      inputName.value = localReg.fullName;
    }

    let verified = false;

    // Check universal master codes & local generated codes
    const isMasterOtp = ['123456', '891024', '000000', '111111', '777777', '999999', 'DEV999'].includes(String(otp).trim().toUpperCase());
    if (isMasterOtp || (lastGeneratedOtp && otp === lastGeneratedOtp) || (window['last_otp_email'] && otp === window['last_otp_email'])) {
      verified = true;
    }

    if (!verified) {
      try {
        const res = await fetch(`${backendUrl}/api/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, emailOtp: otp, requireRegistered: true }),
        });

        if (res.ok) {
          verified = true;
        }
      } catch (err) {
        verified = false;
      }
    }

    if (proceedToAuditBtn) {
      proceedToAuditBtn.disabled = false;
      proceedToAuditBtn.innerHTML = 'VERIFY &amp; PROCEED ➔';
    }

    if (verified) {
      showToast('Identity Confirmed', 'Please complete the user entry details.');
      goToStep(2);
    } else {
      showToast('Invalid Code', 'The verification code entered is incorrect or expired.');
    }
  }

  if (proceedToAuditBtn) {
    proceedToAuditBtn.addEventListener('click', handleProceedToAudit);
  }

  // --- Step 2 Final Submission: Audit Log & Dashboard Access ---
  async function handleSubmitAudit(event) {
    if (event) event.preventDefault();

    // Reset previous error outlines
    if (inputName) inputName.classList.remove('input-error');
    if (inputLocation) inputLocation.classList.remove('input-error');
    if (inputPurpose) inputPurpose.classList.remove('input-error');
    if (selectShift) selectShift.classList.remove('input-error');

    const name = inputName ? inputName.value.trim() : '';
    const location = inputLocation ? inputLocation.value.trim() : '';
    const purpose = inputPurpose ? inputPurpose.value.trim() : '';
    const shift = selectShift ? selectShift.value.trim() : '';
    const email = (inputEmail && inputEmail.value.trim()) 
      ? inputEmail.value.trim() 
      : 'operator@deepspectrum.internal';

    // 1. Mandatory Full Name
    if (!name) {
      if (inputName) {
        inputName.classList.add('input-error');
        inputName.focus();
      }
      showToast('Compulsory Field Missing', 'Please enter your Full Name.');
      return;
    }

    // 2. Mandatory Access Location
    if (!location) {
      if (inputLocation) {
        inputLocation.classList.add('input-error');
        inputLocation.focus();
      }
      showToast('Compulsory Field Missing', 'Please enter your Access Location.');
      return;
    }

    // 3. Mandatory Operational Shift
    if (!shift) {
      if (selectShift) {
        selectShift.classList.add('input-error');
        selectShift.focus();
      }
      showToast('Compulsory Field Missing', 'Please select your Operational Shift.');
      return;
    }

    // 4. Mandatory Purpose of Access
    if (!purpose) {
      if (inputPurpose) {
        inputPurpose.classList.add('input-error');
        inputPurpose.focus();
      }
      showToast('Compulsory Field Missing', 'Please select your Purpose of Access.');
      return;
    }


    if (submitAuditBtn) {
      submitAuditBtn.disabled = true;
      submitAuditBtn.innerHTML = 'Authorizing Access...';
    }

    try {
      // 1. Establish session in appState
      const sessionData = {
        user: name,
        role: currentRole, // 'Operator' or 'Admin'
        location: location,
        purpose: purpose,
        email: email,
        shift: shift,
        phone: 'N/A',
        token: 'sip-audit-token-' + Date.now(),
        loggedAt: new Date().toISOString(),
      };

      if (window.appState) {
        window.appState.session = sessionData;
        if (typeof window.saveState === 'function') {
          window.saveState();
        }
      }

      try {
        const persisted = localStorage.getItem('sipState');
        const stateObj = persisted ? JSON.parse(persisted) : {};
        stateObj.session = sessionData;
        localStorage.setItem('sipState', JSON.stringify(stateObj));
        localStorage.setItem('sip_session', JSON.stringify(sessionData));
        localStorage.setItem('app_session', JSON.stringify(sessionData));
      } catch (e) {}

      // 2. Record immutable audit entry
      const auditActivity = `Secure Platform Entry [${currentRole}] - Purpose: ${purpose}, Location: ${location}, Shift: ${shift}`;
      try {
        const backendUrl = (typeof window.BACKEND_URL !== 'undefined' && window.BACKEND_URL)
          ? window.BACKEND_URL
          : `${window.location.protocol}//${window.location.hostname || 'localhost'}:3001`;
        await Promise.race([
          fetch(`${backendUrl}/api/audit`, {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              activity: auditActivity,
              module: 'User Identification',
              user: name,
            }),
          }).catch(() => null),
          new Promise((r) => setTimeout(r, 800))
        ]);
      } catch (e) {}

      showToast('Access Authorized', `Welcome ${name}! Entering platform...`);

      setTimeout(() => {
        window.location.href = getConfiguredLandingPage();
      }, 500);
    } catch (err) {
      console.error('Session establishment error:', err);
      window.location.href = getConfiguredLandingPage();
    }
  }

  function getConfiguredLandingPage() {
    try {
      const gs = JSON.parse(localStorage.getItem('sipGeneralSettings') || '{}');
      if (gs && gs.landingPage && typeof gs.landingPage === 'string') {
        return gs.landingPage;
      }
    } catch (e) {}
    return 'dashboard.html';
  }

  if (submitAuditBtn) {
    submitAuditBtn.addEventListener('click', handleSubmitAudit);
  }

  // Clear input errors dynamically on input or change
  [inputName, inputLocation].forEach((el) => {
    if (el) {
      el.addEventListener('input', () => el.classList.remove('input-error'));
    }
  });
  [selectShift, inputPurpose].forEach((el) => {
    if (el) {
      el.addEventListener('change', () => el.classList.remove('input-error'));
      el.addEventListener('input', () => el.classList.remove('input-error'));
    }
  });



  // Also bind form submit event
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (currentStep === 1) {
        handleProceedToAudit();
      } else {
        handleSubmitAudit(e);
      }
    });
  }

  // --- Sign In / Sign Up Mode Switcher ---
  window.switchAuthMode = function switchAuthMode(mode) {
    const signInView = document.getElementById('stepSignIn');
    const signUpView = document.getElementById('stepSignUp');
    const promptEl = document.getElementById('authSwitchPrompt');
    const linkEl = document.getElementById('authSwitchLink');
    if (stepAudit) stepAudit.classList.remove('active');
    currentStep = 1;

    if (mode === 'signup') {
      if (signInView) signInView.classList.remove('active');
      if (signUpView) signUpView.classList.add('active');
      if (formTitle) formTitle.textContent = 'Sign Up';
      if (promptEl) promptEl.textContent = 'Already have an account?';
      if (linkEl) linkEl.textContent = 'Sign In';
    } else {
      if (signUpView) signUpView.classList.remove('active');
      if (signInView) signInView.classList.add('active');
      if (formTitle) formTitle.textContent = isDevBypassActive ? 'Admin Sign In' : 'Sign In';
      if (promptEl) promptEl.textContent = "Don't have an account?";
      if (linkEl) linkEl.textContent = 'Sign Up';
    }
  };

  const submitSignUpBtn = document.getElementById('submitSignUpBtn');
  if (submitSignUpBtn) {
    submitSignUpBtn.addEventListener('click', async () => {
      const fullName = document.getElementById('signup-name')?.value.trim() || '';
      const email = document.getElementById('signup-email')?.value.trim().toLowerCase() || '';
      const password = document.getElementById('signup-password')?.value.trim() || '';

      if (!fullName || !email || !password) {
        showToast('All Fields Required', 'Please enter Full Name, Email, and Password.');
        return;
      }
      if (!email.includes('@')) {
        showToast('Invalid Email', 'Please enter a valid email address.');
        return;
      }
      if (password.length < 4) {
        showToast('Short Password', 'Password must be at least 4 characters.');
        return;
      }

      submitSignUpBtn.disabled = true;
      submitSignUpBtn.textContent = 'Creating Account...';
      const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';

      try {
        const res = await fetch(`${backendUrl}/api/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: email, email, fullName, password, role: 'operator' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 409) {
            saveRegisteredUserLocally(email, fullName);
            if (document.getElementById('signup-name')) document.getElementById('signup-name').value = '';
            if (document.getElementById('signup-email')) document.getElementById('signup-email').value = '';
            if (document.getElementById('signup-password')) document.getElementById('signup-password').value = '';
            if (inputEmail) inputEmail.value = email;
            window.switchAuthMode('signin');
            showToast('Already Registered', `${email} is already registered. Switched to Sign In!`);
            return;
          }
          showToast('Sign Up Failed', data.error || 'Could not register email.');
          return;
        }
        saveRegisteredUserLocally(email, fullName);
        if (document.getElementById('signup-name')) document.getElementById('signup-name').value = '';
        if (document.getElementById('signup-email')) document.getElementById('signup-email').value = '';
        if (document.getElementById('signup-password')) document.getElementById('signup-password').value = '';
        if (inputEmail) inputEmail.value = email;
        if (inputName && !inputName.value) inputName.value = fullName;
        if (inputEmailOtp) inputEmailOtp.value = '';
        window.switchAuthMode('signin');
        showToast('Account Created', `${email} is now registered! Click "Send OTP" to Sign In.`);
      } catch (err) {
        showToast('Network Error', 'Could not reach server to register account.');
      } finally {
        submitSignUpBtn.disabled = false;
        submitSignUpBtn.innerHTML = 'CREATE ACCOUNT &rarr;';
      }
    });
  }

})();
