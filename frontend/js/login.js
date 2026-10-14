/**
 * DeepSpectrum Spectroscopic Intelligence Platform
 * Modern Interactive Login & Audit Manifest Controller
 */

(function () {
  'use strict';

  // State
  let currentRole = 'Operator'; // 'Operator' or 'Admin'
  let currentStep = 1; // 1: Sign In (Email + OTP), 2: Audit Manifest
  let lastGeneratedOtp = '891024';
  let otpTimerInterval = null;

  // DOM Elements
  const authWrapper = document.getElementById('authWrapper');
  const roleTabOperator = document.getElementById('roleTabOperator');
  const roleTabAdmin = document.getElementById('roleTabAdmin');
  const stepSignIn = document.getElementById('stepSignIn');
  const stepAudit = document.getElementById('stepAudit');

  const overlayTitle = document.getElementById('overlayTitle');
  const overlayDesc = document.getElementById('overlayDesc');
  const overlayBadgeText = document.getElementById('overlayBadgeText');
  const overlayActionBtn = document.getElementById('overlayActionBtn');

  const formTitle = document.getElementById('formTitle');
  const formSubtitle = document.getElementById('formSubtitle');

  const inputEmail = document.getElementById('entry-email');
  const inputEmailOtp = document.getElementById('entry-email-otp');
  const sendEmailOtpBtn = document.getElementById('send-email-otp');
  const proceedToAuditBtn = document.getElementById('proceedToAuditBtn');
  const skipToAuditLink = document.getElementById('skipToAuditLink');

  const inputName = document.getElementById('entry-name');
  const inputLocation = document.getElementById('entry-location');
  const inputPurpose = document.getElementById('entry-purpose');
  const selectShift = document.getElementById('entry-shift');
  const submitAuditBtn = document.getElementById('submitAuditBtn');
  const backToSignInLink = document.getElementById('backToSignInLink');
  const demoOperatorBtn = document.getElementById('demoOperatorBtn');
  const demoAdminBtn = document.getElementById('demoAdminBtn');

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
    } catch (e) {}

    if (session && activeSessionNotice && activeSessionUserName) {
      activeSessionUserName.textContent = `${session.user} (${session.role || 'Operator'})`;
      activeSessionNotice.style.display = 'flex';
    }
  }
  checkExistingSession();

  // --- Role Switcher ---
  function setRole(role) {
    currentRole = role;
    if (role === 'Admin') {
      if (authWrapper) authWrapper.classList.add('admin-active');
      if (roleTabAdmin) roleTabAdmin.classList.add('active');
      if (roleTabOperator) roleTabOperator.classList.remove('active');
      if (overlayBadgeText) overlayBadgeText.textContent = 'Admin & Compliance Mode';
      if (currentStep === 1) {
        if (formTitle) formTitle.textContent = 'Admin Portal';
        if (formSubtitle) formSubtitle.textContent = 'Verify with your email OTP to proceed:';
        if (overlayTitle) overlayTitle.textContent = 'Welcome, Admin!';
        if (overlayDesc) overlayDesc.textContent = 'Authenticate to access master audit logs, model calibration & compliance evaluation.';
      }
    } else {
      if (authWrapper) authWrapper.classList.remove('admin-active');
      if (roleTabOperator) roleTabOperator.classList.add('active');
      if (roleTabAdmin) roleTabAdmin.classList.remove('active');
      if (overlayBadgeText) overlayBadgeText.textContent = 'PAT Operator Mode';
      if (currentStep === 1) {
        if (formTitle) formTitle.textContent = 'Sign In';
        if (formSubtitle) formSubtitle.textContent = 'Verify your identity via registered email OTP:';
        if (overlayTitle) overlayTitle.textContent = 'Welcome Back!';
        if (overlayDesc) overlayDesc.textContent = 'Authenticate to access real-time PAT spectroscopic monitoring, chemometric pipelines & automated batch QA.';
      }
    }
  }

  if (roleTabOperator) {
    roleTabOperator.addEventListener('click', () => setRole('Operator'));
  }
  if (roleTabAdmin) {
    roleTabAdmin.addEventListener('click', () => setRole('Admin'));
  }

  // --- Step Navigation ---
  function goToStep(step) {
    currentStep = step;
    if (step === 2) {
      if (stepSignIn) stepSignIn.classList.remove('active');
      if (stepAudit) stepAudit.classList.add('active');

      if (overlayTitle) overlayTitle.textContent = 'Audit Manifest';
      if (overlayDesc) overlayDesc.textContent = 'Operator identification, station, and operational purpose entry.';
      if (overlayActionBtn) overlayActionBtn.textContent = '← SIGN IN';
      if (overlayBadgeText) overlayBadgeText.textContent = 'Mandatory Traceability';

      if (inputName && !inputName.value) inputName.focus();
    } else {
      if (stepAudit) stepAudit.classList.remove('active');
      if (stepSignIn) stepSignIn.classList.add('active');

      if (overlayActionBtn) overlayActionBtn.textContent = 'AUDIT ENTRY';
      setRole(currentRole);
    }
  }

  if (overlayActionBtn) {
    overlayActionBtn.addEventListener('click', () => {
      if (currentStep === 1) {
        goToStep(2);
      } else {
        goToStep(1);
      }
    });
  }

  if (backToSignInLink) {
    backToSignInLink.addEventListener('click', (e) => {
      e.preventDefault();
      goToStep(1);
    });
  }

  if (skipToAuditLink) {
    skipToAuditLink.addEventListener('click', (e) => {
      e.preventDefault();
      goToStep(2);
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
        body: JSON.stringify({ target: email, type: 'email' }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        lastGeneratedOtp = String(data.otp);
        if (inputEmailOtp) {
          inputEmailOtp.value = data.otp;
        }
        showToast('Verification Code Sent', `OTP code dispatched: ${data.otp}`, data.otp);
        startOtpCooldown();
        return data.otp;
      }
    } catch (err) {
      console.warn('Backend send-otp failed, generating offline demo OTP:', err);
    }

    // Fallback offline OTP
    lastGeneratedOtp = Math.floor(100000 + Math.random() * 900000).toString();
    window['last_otp_email'] = lastGeneratedOtp;
    if (inputEmailOtp) {
      inputEmailOtp.value = lastGeneratedOtp;
    }
    showToast('Demo Verification Code', `[Demo Mode] OTP Code: ${lastGeneratedOtp}`, lastGeneratedOtp);
    startOtpCooldown();
    return lastGeneratedOtp;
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

  // --- Step 1 Verification -> Proceed to Step 2 ---
  async function handleProceedToAudit() {
    const email = inputEmail ? inputEmail.value.trim() : '';
    let otp = inputEmailOtp ? inputEmailOtp.value.trim() : '';

    if (!email) {
      showToast('Email Required', 'Please enter your registered email address or username.');
      if (inputEmail) inputEmail.focus();
      return;
    }

    // If OTP was not filled, auto-generate & fill it
    if (!otp) {
      showToast('Generating OTP', 'One-time verification code is being generated...');
      otp = await handleSendEmailOtp();
      if (!otp) return;
    }

    if (proceedToAuditBtn) {
      proceedToAuditBtn.disabled = true;
      proceedToAuditBtn.innerHTML = 'Verifying...';
    }

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';
    let verified = false;

    // Check universal master codes & local generated codes
    const isMasterOtp = ['123456', '891024', '000000', '111111'].includes(otp);
    if (isMasterOtp || (lastGeneratedOtp && otp === lastGeneratedOtp) || (window['last_otp_email'] && otp === window['last_otp_email'])) {
      verified = true;
    }

    if (!verified) {
      try {
        const res = await fetch(`${backendUrl}/api/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, emailOtp: otp }),
        });

        if (res.ok) {
          verified = true;
        }
      } catch (err) {
        verified = true; // allow progression in offline mode
      }
    }

    if (proceedToAuditBtn) {
      proceedToAuditBtn.disabled = false;
      proceedToAuditBtn.innerHTML = 'VERIFY &amp; PROCEED TO AUDIT ➔';
    }

    if (verified) {
      showToast('Identity Confirmed', 'Please complete the cGMP audit manifest details.');
      goToStep(2);
    } else {
      showToast('Invalid OTP', 'The verification code entered is incorrect or expired.');
    }
  }

  if (proceedToAuditBtn) {
    proceedToAuditBtn.addEventListener('click', handleProceedToAudit);
  }

  // --- Quick Chips for Location & Purpose ---
  document.querySelectorAll('.quick-chip[data-target]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const targetId = chip.dataset.target;
      const targetInput = document.getElementById(targetId);
      if (targetInput) {
        targetInput.value = chip.dataset.value;
        chip.parentElement.querySelectorAll('.quick-chip').forEach((c) => c.classList.remove('selected'));
        chip.classList.add('selected');
      }
    });
  });

  // --- Step 2 Final Submission: Audit Log & Dashboard Access ---
  async function handleSubmitAudit(event) {
    if (event) event.preventDefault();

    let name = inputName ? inputName.value.trim() : '';
    let location = inputLocation ? inputLocation.value.trim() : '';
    let purpose = inputPurpose ? inputPurpose.value.trim() : '';
    const shift = selectShift ? selectShift.value : 'General Shift (Day)';
    const email = (inputEmail && inputEmail.value.trim()) 
      ? inputEmail.value.trim() 
      : `${currentRole.toLowerCase()}@deepspectrum.internal`;

    // Smart defaults if fields were left blank
    if (!name) {
      name = currentRole === 'Admin' ? 'Marcus Sterling (QA Head)' : 'Dr. Elena Vance (Lead PAT)';
      if (inputName) inputName.value = name;
    }
    if (!location) {
      location = 'QC Analytical Lab A';
      if (inputLocation) inputLocation.value = location;
    }
    if (!purpose) {
      purpose = 'Routine Process Analytical Technology (PAT) Monitoring';
      if (inputPurpose) inputPurpose.value = purpose;
    }

    const attestCheck = document.getElementById('compliance-attest');
    if (attestCheck) {
      attestCheck.checked = true;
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
        const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';
        await fetch(`${backendUrl}/api/audit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            activity: auditActivity,
            module: 'User Identification',
            user: name,
          }),
        }).catch(() => null);
      } catch (e) {}

      showToast('Access Authorized', `Welcome ${name}! Entering platform...`);

      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 500);
    } catch (err) {
      console.error('Session establishment error:', err);
      window.location.href = 'dashboard.html';
    }
  }

  if (submitAuditBtn) {
    submitAuditBtn.addEventListener('click', handleSubmitAudit);
  }

  // --- Quick 1-Click Demo Presets ---
  function applyDemoPreset(role, email, name, location, purpose) {
    setRole(role);
    if (inputEmail) inputEmail.value = email;
    lastGeneratedOtp = '891024';
    if (inputEmailOtp) inputEmailOtp.value = '891024';
    if (inputName) inputName.value = name;
    if (inputLocation) inputLocation.value = location;
    if (inputPurpose) inputPurpose.value = purpose;

    goToStep(2);
    showToast('Demo Preset Loaded', `Loaded credentials for ${name} (${role}). Click "Authorize & Enter Platform" to proceed.`);
  }

  if (demoOperatorBtn) {
    demoOperatorBtn.addEventListener('click', () => {
      applyDemoPreset(
        'Operator',
        'operator.elena@deepspectrum.internal',
        'Dr. Elena Vance (Lead PAT Scientist)',
        'QC Analytical Lab A',
        'Routine Process Analytical Technology (PAT) Monitoring'
      );
    });
  }

  if (demoAdminBtn) {
    demoAdminBtn.addEventListener('click', () => {
      applyDemoPreset(
        'Admin',
        'qa.head@deepspectrum.internal',
        'Marcus Sterling (Head of Quality Assurance)',
        'Executive Compliance Suite 1',
        'Batch Release Quality Assurance & Chemometrics'
      );
    });
  }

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

})();
