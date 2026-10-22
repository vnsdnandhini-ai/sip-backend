const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config();
const nodemailer = require('nodemailer');

const recipient = process.argv[2] || process.env.BREVO_SENDER || 'vnsdnandhini@gmail.com';
const brevoKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
const brevoLogin = process.env.BREVO_LOGIN || 'be1f5a001@smtp-brevo.com';
const sender = process.env.BREVO_SENDER || process.env.BREVO_USER || 'vnsdnandhini@gmail.com';

console.log('====================================================');
console.log('🧪 DeepSpectrum Brevo Email OTP Diagnostic Test');
console.log('====================================================');
console.log(`SMTP Login: ${brevoLogin}`);
console.log(`Sender:     ${sender}`);
console.log(`Recipient:  ${recipient}`);
console.log(`Key:        ${brevoKey ? (brevoKey.substring(0, 10) + '...' + brevoKey.slice(-4)) : 'NOT SET'}`);
console.log('----------------------------------------------------');

if (!brevoKey || brevoKey === 'your_brevo_api_key_here') {
  console.error('❌ Error: BREVO_KEY is still a placeholder in backend/.env!');
  console.log('Please paste the actual key string into backend/.env:');
  console.log('BREVO_KEY=<your_actual_key>');
  process.exit(1);
}

const testOtp = Math.floor(100000 + Math.random() * 900000).toString();

const htmlBody = `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.06);">
    <div style="background: linear-gradient(135deg, #0d9488 0%, #14b8a6 50%, #0f766e 100%); padding: 26px 30px; color: #ffffff;">
      <h2 style="margin: 0; font-size: 22px; font-weight: 700;">DeepSpectrum</h2>
      <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.92;">Spectroscopic Intelligence Platform &bull; Security Verification</p>
    </div>
    <div style="padding: 32px 30px; background: #ffffff;">
      <p style="font-size: 15px; color: #1e293b; margin: 0 0 12px; font-weight: 600;">Secure Sign-In Authentication</p>
      <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 24px;">
        Use the one-time verification code below to authorize your session under <strong>21 CFR Part 11 &amp; ALCOA+</strong> governance:
      </p>
      <div style="text-align: center; margin: 28px 0; padding: 24px 20px; background: #f0fdf4; border-radius: 12px; border: 2px dashed #0d9488;">
        <div style="font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #0f766e; font-family: monospace;">${testOtp}</div>
        <p style="margin: 8px 0 0; font-size: 12px; color: #059669; font-weight: 600;">Valid for 10 minutes &bull; Single-use only</p>
      </div>
      <p style="font-size: 13px; color: #64748b; line-height: 1.5; margin: 0 0 16px;">
        If you did not request this code, please contact your Quality Assurance administrator immediately.
      </p>
    </div>
  </div>
`;

async function testApi() {
  try {
    console.log(`\n[1/2] Testing Brevo REST API (api.brevo.com)...`);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': brevoKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'DeepSpectrum Intelligence', email: sender },
        to: [{ email: recipient }],
        subject: 'DeepSpectrum Verification OTP Test',
        htmlContent: htmlBody,
        textContent: `Your DeepSpectrum Verification Code is: ${testOtp}`
      })
    });

    const body = await res.text();
    if (res.ok) {
      console.log(`✅ SUCCESS via Brevo REST API! OTP: ${testOtp}`);
      console.log(`Check inbox of: ${recipient}`);
      return true;
    } else {
      console.warn(`⚠️ Brevo REST API note (${res.status}): ${body}`);
      return false;
    }
  } catch (err) {
    console.warn(`⚠️ Brevo REST API connection note: ${err.message}`);
    return false;
  }
}

async function testSmtp() {
  try {
    console.log(`\n[2/2] Testing Brevo SMTP Relay (smtp-relay.brevo.com:587)...`);
    const transporter = nodemailer.createTransport({
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      auth: {
        user: brevoLogin,
        pass: brevoKey
      }
    });

    const info = await transporter.sendMail({
      from: `"DeepSpectrum Intelligence" <${sender}>`,
      to: recipient,
      subject: 'DeepSpectrum Verification OTP Test (SMTP)',
      text: `Your DeepSpectrum Verification Code is: ${testOtp}`,
      html: htmlBody
    });

    console.log(`✅ SUCCESS via Brevo SMTP Relay! Message ID: ${info.messageId}`);
    console.log(`Check inbox of: ${recipient}`);
    return true;
  } catch (err) {
    console.error(`❌ Brevo SMTP Relay Error: ${err.message}`);
    if (err.message.includes('Unauthorized IP') || err.message.includes('454')) {
      console.error('👉 Tip: Brevo blocked this IP address. In Brevo dashboard, click "Add authorized IP address" or use an API Key.');
    }
    return false;
  }
}

async function run() {
  const apiSuccess = await testApi();
  if (!apiSuccess) {
    await testSmtp();
  }
}

run();
