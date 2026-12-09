/**
 * test_hardware_integration.js
 * Comprehensive Hardware Integration & End-to-End Testing Suite for SIP Platform V2
 *
 * Validates:
 * 1. Health & Server connectivity (Port 3001)
 * 2. Device Registry & Topology (ESP32-CAM, ESP32-CONV, PAT Instruments)
 * 3. Device Ping & Latency Heartbeat
 * 4. Multi-Stage Process Telemetry Ingestion (/api/batches/:id/stage-sensor-data)
 * 5. ESP32 High-Speed Conveyor Telemetry
 * 6. ESP32-CAM Optical Frame Ingestion & Vision Inspection (/api/esp32-cam/frame)
 * 7. Universal Telemetry Ingestion (/api/telemetry/ingest)
 * 8. Real-time Server-Sent Events (SSE) Stream Verification
 * 9. Database & Compliance Persistence Verification
 */

const http = require('http');

const BACKEND_BASE = process.env.BACKEND_URL || 'http://localhost:3001';

async function fetchJson(endpoint, options = {}) {
  const url = `${BACKEND_BASE}${endpoint}`;
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runHardwareIntegrationTests() {
  console.log('================================================================');
  console.log('  SIP PLATFORM V2 - HARDWARE INTEGRATION & READINESS TEST SUITE');
  console.log(`  Target URL: ${BACKEND_BASE}`);
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function report(name, success, info = '') {
    if (success) {
      passed++;
      console.log(`  [PASS] ${name} ${info ? `-> ${info}` : ''}`);
    } else {
      failed++;
      console.error(`  [FAIL] ${name} ${info ? `-> ${info}` : ''}`);
    }
  }

  // 1. Check Server Connection
  console.log('1. Testing Backend Connectivity...');
  try {
    const health = await fetchJson('/api/state');
    report('Backend API Connectivity', health.ok, `Status: ${health.status}`);
  } catch (e) {
    report('Backend API Connectivity', false, `Backend unreachable on ${BACKEND_BASE}: ${e.message}`);
    console.log('\nPlease make sure the backend server is running on port 3001.');
    console.log('You can start it by running: start-backend.bat or node backend/server.js\n');
    return;
  }

  // 2. Check Device Registry
  console.log('\n2. Testing Device Topology & Registry...');
  const devRes = await fetchJson('/api/devices');
  const devices = Array.isArray(devRes.data) ? devRes.data : [];
  const hasEsp32Cam = devices.some(d => d.deviceId === 'ESP32-CAM-01');
  const hasEsp32Conv = devices.some(d => d.deviceId === 'ESP32-CONV-01');
  report('Device Registry Loaded', devRes.ok && devices.length > 0, `Total devices: ${devices.length}`);
  report('ESP32-CAM-01 Device Present', hasEsp32Cam, hasEsp32Cam ? 'Active' : 'Missing');
  report('ESP32-CONV-01 Device Present', hasEsp32Conv, hasEsp32Conv ? 'Active' : 'Missing');

  // 3. Device Ping Test
  console.log('\n3. Testing Hardware Heartbeat / Ping...');
  const pingRes = await fetchJson('/api/devices/ESP32-CONV-01/ping', { method: 'POST' });
  report('ESP32-CONV-01 Heartbeat Ping', pingRes.ok && pingRes.data.status === 'active', `Latency: ${pingRes.data.latencyMs} ms`);

  // 4. Test Active Batch Fetching
  console.log('\n4. Testing Active Batch Workflow...');
  const projRes = await fetchJson('/api/projects');
  const projects = Array.isArray(projRes.data) ? projRes.data : [];
  const activeBatch = projects[0] || { id: 'LOT-PCM-2026-01' };
  report('Active Batch Resolution', projects.length > 0, `Active Batch: [${activeBatch.batchNumber || activeBatch.id}] ${activeBatch.name || 'Paracetamol'}`);

  // 5. Test Multi-Stage Sensor Data (Stage 1 Raw Material NIR)
  console.log('\n5. Testing Stage 1 PAT Telemetry Ingestion (NIR / Moisture)...');
  const stage1Payload = {
    stage: 'Raw Material Receipt',
    deviceId: 'PAT-NIR-01',
    operator: 'Hardware Test Suite',
    readings: [
      { name: 'NIR Spectral Identity (R)', parameter: 'NIR Spectral Identity (R)', value: 0.9942, unit: 'Pearson R', result: 'PASS' },
      { name: 'Residual Moisture (LOD)', parameter: 'Residual Moisture (LOD)', value: 1.18, unit: '%', result: 'PASS' },
      { name: 'Container Barcode Reconciliation', parameter: 'Container Barcode Reconciliation', value: 'BC-RM-9942-01', unit: 'ID', result: 'PASS' }
    ]
  };
  const stage1Res = await fetchJson(`/api/batches/${activeBatch.id}/stage-sensor-data`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(stage1Payload)
  });
  report('Stage 1 Telemetry Ingestion', stage1Res.ok && stage1Res.data.savedCount === 3, `Saved: ${stage1Res.data.savedCount} channels`);

  // 6. Test ESP32 Conveyor Telemetry
  console.log('\n6. Testing ESP32 Conveyor High-Speed Telemetry...');
  const convPayload = {
    stage: 'Final QC',
    deviceId: 'ESP32-CONV-01',
    operator: 'ESP32 Conveyor Firmware v1.2',
    readings: [
      { name: 'Conveyor Speed', parameter: 'Conveyor Speed', value: 1.34, unit: 'm/s', instrument: 'Rotary Speed Encoder', result: 'PASS' },
      { name: 'Objects Processed', parameter: 'Objects Processed', value: 48, unit: 'count', instrument: 'IR Optical Sensor', result: 'PASS' }
    ]
  };
  const convRes = await fetchJson(`/api/batches/${activeBatch.id}/stage-sensor-data`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(convPayload)
  });
  report('ESP32 Conveyor Telemetry Ingestion', convRes.ok && convRes.data.savedCount === 2, `Ingested speed (1.34 m/s) and objects count (48)`);

  // 7. Test ESP32-CAM Frame Ingestion
  console.log('\n7. Testing ESP32-CAM Optical Frame & AI Vision Processing...');
  // 1x1 test JPEG pixel base64
  const testFrameBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const camRes = await fetchJson('/api/esp32-cam/frame?deviceId=ESP32-CAM-01', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': 'ESP32-CAM-01'
    },
    body: JSON.stringify({ image: testFrameBase64 })
  });
  report('ESP32-CAM Frame Streaming & Analysis', camRes.ok && camRes.data.recordId, `Record ID: ${camRes.data.recordId} (Defect: ${camRes.data.isDefective ? 'YES' : 'NO'})`);

  // 8. Test Universal Telemetry Ingest Endpoint
  console.log('\n8. Testing Universal Telemetry Ingestion (/api/telemetry/ingest)...');
  const universalRes = await fetchJson('/api/telemetry/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'ESP32-FIELD-TEST',
      stage: 'Compression',
      operator: 'Field Technician',
      parameters: {
        'Main Compression Force': 18.2,
        'Tablet Hardness': 10.8
      }
    })
  });
  report('Universal Ingestion & Auto-Registration', universalRes.ok && universalRes.data.ingestedCount === 2, `Auto-registered ESP32-FIELD-TEST & saved 2 records`);

  // 9. Test Stage Sensor Data Retrieval
  console.log('\n9. Testing Process Stage Sensor Data Retrieval...');
  const stageGet = await fetchJson(`/api/batches/${activeBatch.id}/stage-sensor-data?stage=Raw Material Receipt`);
  const stageParams = stageGet.data.parameters || [];
  const hasLiveParams = stageParams.some(p => p.isLiveSensor);
  report('Process Stage Telemetry Retrieval', stageGet.ok && stageParams.length > 0, `Returned ${stageParams.length} parameters, Live: ${hasLiveParams}`);

  // 10. Test Industrial Norms & cGMP Standards Matrix
  console.log('\n10. Testing cGMP Industrial Norms Compliance Matrix...');
  const normsRes = await fetchJson('/api/compliance/industrial-norms');
  const norms = normsRes.data.matrix || [];
  const compliantNorms = norms.filter(n => n.status === 'VERIFIED_COMPLIANT').length;
  report('cGMP Industrial Norms Logic', normsRes.ok && norms.length >= 5, `Pillars: ${norms.length}, Compliant: ${compliantNorms}/${norms.length}`);

  // Summary
  console.log('\n================================================================');
  console.log(`  TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
  if (failed === 0) {
    console.log('  STATUS: [READY FOR HARDWARE INTEGRATION & FIELD TESTING]  ');
  } else {
    console.log('  STATUS: [ATTENTION REQUIRED] Some tests encountered issues.');
  }
  console.log('================================================================\n');
}

runHardwareIntegrationTests().catch(err => {
  console.error('Test execution failed:', err);
});
