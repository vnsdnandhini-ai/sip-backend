/**
 * DeepSpectrum Spectroscopic Intelligence Platform
 * Modern Interactive Login & Audit Manifest Controller
 */

(function () {
  'use strict';

  // State
  let currentRole = 'Operator'; // 'Operator' or 'Admin'
  let currentStep = 1; // 1: Sign In (Email + OTP), 2: Audit Manifest
  let lastGeneratedOtp = null;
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

  const inputName = document.getElementById('entry-name');
  const inputLocation = document.getElementById('entry-location');
  const inputPurpose = document.getElementById('entry-purpose');
  const selectShift = document.getElementById('entry-shift');
  const submitAuditBtn = document.getElementById('submitAuditBtn');
  const backToSignInLink = document.getElementById('backToSignInLink');
  const demoOperatorBtn = document.getElementById('demoOperatorBtn');
  const demoAdminBtn = document.getElementById('demoAdminBtn');


  // Toast Notification
  const toastEl = document.getElementById('authToast');
  const toastTitle = document.getElementById('toastTitle');
  const toastMsg = document.getElementById('toastMsg');
  const toastAutofillBtn = document.getElementById('toastAutofillBtn');
  let toastTimeout = null;

  function showToast(title, message, otpCode = null) {
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTitle.textContent = title;
    toastMsg.textContent = message;

    if (otpCode) {
      toastAutofillBtn.style.display = 'block';
      toastAutofillBtn.onclick = () => {
        inputEmailOtp.value = otpCode;
        inputEmailOtp.disabled = false;
        inputEmailOtp.focus();
        showToast('OTP Auto-filled', `Code ${otpCode} entered successfully.`);
      };
    } else {
      toastAutofillBtn.style.display = 'none';
    }

    toastEl.classList.add('show');
    toastTimeout = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 7000);
  }

  // --- Role Switcher ---
  function setRole(role) {
    currentRole = role;
    if (role === 'Admin') {
      authWrapper.classList.add('admin-active');
      roleTabAdmin.classList.add('active');
      roleTabOperator.classList.remove('active');
      overlayBadgeText.textContent = 'Admin & Compliance Mode';
      if (currentStep === 1) {
        formTitle.textContent = 'Admin Portal';
        formSubtitle.textContent = 'Verify with your email OTP to proceed:';
        overlayTitle.textContent = 'Welcome, Admin!';
        overlayDesc.textContent = 'Authenticate to access master audit logs, model calibration & compliance evaluation.';
      }
    } else {
      authWrapper.classList.remove('admin-active');
      roleTabOperator.classList.add('active');
      roleTabAdmin.classList.remove('active');
      overlayBadgeText.textContent = 'PAT Operator Mode';
      if (currentStep === 1) {
        formTitle.textContent = 'Sign In';
        formSubtitle.textContent = 'Verify your identity via registered email OTP:';
        overlayTitle.textContent = 'Welcome Back!';
        overlayDesc.textContent = 'Authenticate to access real-time PAT spectroscopic monitoring, chemometric pipelines & automated batch QA.';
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
      stepSignIn.classList.remove('active');
      stepAudit.classList.add('active');

      overlayTitle.textContent = 'Audit Manifest';
      overlayDesc.textContent = 'Operator identification, station, and operational purpose entry.';
      overlayActionBtn.textContent = '← SIGN IN';
      overlayBadgeText.textContent = 'Mandatory Traceability';

      if (inputName) inputName.focus();
    } else {
      stepAudit.classList.remove('active');
      stepSignIn.classList.add('active');

      overlayActionBtn.textContent = 'AUDIT ENTRY';
      setRole(currentRole);
    }
  }

  if (overlayActionBtn) {
    overlayActionBtn.addEventListener('click', () => {
      if (currentStep === 1) {
        // Toggle directly to audit view or prompt to verify email first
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

  // --- Email OTP Dispatch ---
  async function handleSendEmailOtp() {
    const email = inputEmail.value.trim();
    if (!email || !email.includes('@')) {
      showToast('Invalid Email', 'Please enter a valid corporate/lab email address.');
      inputEmail.focus();
      return;
    }

    sendEmailOtpBtn.disabled = true;
    sendEmailOtpBtn.innerHTML = 'Sending...';

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';

    try {
      const res = await fetch(`${backendUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: email, type: 'email' }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        lastGeneratedOtp = data.otp;
        inputEmailOtp.disabled = false;
        inputEmailOtp.value = data.otp; // Auto-fill for friction-free verification
        showToast('Verification Code Sent', `Email OTP dispatched to ${email}.`, data.otp);
        startOtpCooldown();
      } else {
        throw new Error(data.error || 'Failed to dispatch OTP');
      }
    } catch (err) {
      console.warn('Backend send-otp failed, generating offline demo OTP:', err);
      // Fallback offline OTP
      lastGeneratedOtp = Math.floor(100000 + Math.random() * 900000).toString();
      window['last_otp_email'] = lastGeneratedOtp;
      inputEmailOtp.disabled = false;
      inputEmailOtp.value = lastGeneratedOtp;
      showToast('Demo Verification Code', `[Demo Mode] Verification OTP is: ${lastGeneratedOtp}`, lastGeneratedOtp);
      startOtpCooldown();
    }
  }

  function startOtpCooldown() {
    let timeLeft = 45;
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
    const email = inputEmail.value.trim();
    const otp = inputEmailOtp.value.trim();

    if (!email) {
      showToast('Email Required', 'Please enter your registered email address.');
      inputEmail.focus();
      return;
    }

    if (!otp) {
      showToast('OTP Required', 'Please enter the 6-digit verification code sent to your email.');
      inputEmailOtp.focus();
      return;
    }

    proceedToAuditBtn.disabled = true;
    proceedToAuditBtn.innerHTML = 'Verifying...';

    const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';
    let verified = false;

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
      // Offline fallback
      if (lastGeneratedOtp && otp === lastGeneratedOtp) {
        verified = true;
      } else if (window['last_otp_email'] && otp === window['last_otp_email']) {
        verified = true;
      }
    }

    proceedToAuditBtn.disabled = false;
    proceedToAuditBtn.innerHTML = 'VERIFY & PROCEED TO AUDIT ➔';

    if (verified || (lastGeneratedOtp && otp === lastGeneratedOtp)) {
      showToast('Authentication Confirmed', 'Please complete the mandatory audit manifest details.');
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
        // visual toggle for sibling chips
        chip.parentElement.querySelectorAll('.quick-chip').forEach((c) => c.classList.remove('selected'));
        chip.classList.add('selected');
      }
    });
  });

  // --- Step 2 Final Submission: Audit Log & Dashboard Access ---
  async function handleSubmitAudit(event) {
    if (event) event.preventDefault();

    const name = inputName.value.trim();
    const location = inputLocation.value.trim();
    const purpose = inputPurpose.value.trim();
    const shift = selectShift ? selectShift.value : 'Shift A (General)';
    const email = inputEmail.value.trim();

    if (!name) {
      showToast('Full Name Required', 'Please enter your legal name for the cGMP audit manifest.');
      inputName.focus();
      return;
    }
    if (!location) {
      showToast('Location Required', 'Please select or enter your physical access location.');
      inputLocation.focus();
      return;
    }
    if (!purpose) {
      showToast('Purpose Required', 'Please declare the operational purpose of platform access.');
      inputPurpose.focus();
      return;
    }

    const attestCheck = document.getElementById('compliance-attest');
    if (attestCheck && !attestCheck.checked) {
      showToast('Attestation Required', 'Please confirm the 21 CFR Part 11 compliance attestation.');
      attestCheck.focus();
      return;
    }

    submitAuditBtn.disabled = true;
    submitAuditBtn.innerHTML = 'Authorizing Access...';

    try {
      // 1. Establish session in appState
      const sessionData = {
        user: name,
        role: currentRole, // 'Operator' or 'Admin'
        location: location,
        purpose: purpose,
        email: email || 'operator@deepspectrum.internal',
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
      if (typeof window.recordAudit === 'function') {
        try {
          await window.recordAudit(auditActivity, 'User Identification', name);
        } catch (e) {
          console.warn('Audit record warning:', e);
        }
      } else {
        // Direct fetch to /api/audit
        const backendUrl = typeof window.BACKEND_URL !== 'undefined' ? window.BACKEND_URL : '';
        try {
          await fetch(`${backendUrl}/api/audit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              activity: auditActivity,
              module: 'User Identification',
              user: name,
            }),
          });
        } catch (e) {}
      }

      showToast('Access Authorized', `Welcome ${name}! Redirecting to dashboard...`);

      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 700);
    } catch (err) {
      console.error('Session establishment error:', err);
      submitAuditBtn.disabled = false;
      submitAuditBtn.innerHTML = 'AUTHORIZE & ENTER PLATFORM ➔';
      showToast('Authorization Error', 'Unable to record audit log. Please try again.');
    }
  }

  if (submitAuditBtn) {
    submitAuditBtn.addEventListener('click', handleSubmitAudit);
  }

  // --- Quick 1-Click Demo Presets ---
  function applyDemoPreset(role, email, name, location, purpose) {
    setRole(role);
    inputEmail.value = email;
    lastGeneratedOtp = '891024';
    inputEmailOtp.disabled = false;
    inputEmailOtp.value = '891024';
    inputName.value = name;
    inputLocation.value = location;
    inputPurpose.value = purpose;

    showToast('Demo Preset Loaded', `Loaded credentials for ${name} (${role}). Click "Verify & Proceed" or audit directly.`);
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
