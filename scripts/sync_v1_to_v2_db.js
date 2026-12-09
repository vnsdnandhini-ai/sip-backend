const pool = require('../backend/db');

async function syncV1ToV2() {
  console.log('--- Syncing Master Data from public (v1) to v2 schema ---');

  const tables = [
    { name: 'users', pk: 'id' },
    { name: 'regulatory_rules', pk: 'id' },
    { name: 'process_workflows', pk: 'id' },
    { name: 'devices', pk: 'device_id' },
    { name: 'monitoring_points', pk: 'id' },
    { name: 'parameters', pk: 'id' },
    { name: 'checkout_conditions', pk: 'id' },
    { name: 'projects', pk: 'id' },
    { name: 'reference_spectra', pk: 'id' },
    { name: 'reference_colors', pk: 'id' },
    { name: 'maintenance_equipment', pk: 'id' },
    { name: 'maintenance_schedules', pk: 'id' },
    { name: 'equipment_qualification', pk: 'id' },
    { name: 'environmental_monitoring', pk: 'id' },
    { name: 'personnel_training', pk: 'id' },
    { name: 'cgmp_deviations', pk: 'id' },
    { name: 'dispensing_logs', pk: 'id' },
    { name: 'electronic_signatures', pk: 'id' }
  ];

  for (const { name, pk } of tables) {
    try {
      // Check column list from public
      const colRes = await pool.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = $1
      `, [name]);

      const cols = colRes.rows.map(r => `"${r.column_name}"`).join(', ');

      const query = `
        INSERT INTO v2."${name}" (${cols})
        SELECT ${cols} FROM public."${name}"
        ON CONFLICT ("${pk}") DO NOTHING
      `;

      const result = await pool.query(query);
      const countRes = await pool.query(`SELECT count(*) FROM v2."${name}"`);
      console.log(`Synced v2.${name}: total ${countRes.rows[0].count} records (inserted: ${result.rowCount})`);
    } catch (err) {
      console.error(`Error syncing ${name}:`, err.message);
    }
  }

  // Register Hardware Devices (ESP32-CAM-01 and ESP32-CONV-01) for testing & integration
  const hardwareDevices = [
    {
      device_id: 'ESP32-CAM-01',
      api_key: 'key-esp32-cam-01-prod',
      name: 'AI Vision High-Speed Camera',
      model: 'ESP32-CAM OV2640 Industrial Optical Enclosure',
      category: 'Computer Vision / AI',
      connection_type: 'HTTP REST',
      protocol: 'HTTP Multi-part / SSE',
      endpoint_url: 'http://192.168.1.108:8080/api/camera',
      process_stage: 'Final QC',
      station_id: 'STATION-08 (Inspection Conveyor)',
      line_name: 'Packaging Line 1',
      captured_parameters: JSON.stringify([
        { name: 'Surface Defect Anomaly Score', unit: '%', target: 0.5, maxSpec: 2.0, minSpec: 0 },
        { name: 'Tablet Edge Chipping Count', unit: 'count', target: 0, maxSpec: 0, minSpec: 0 },
        { name: 'Coating Color Uniformity DeltaE', unit: 'ΔE', target: 0.8, maxSpec: 1.5, minSpec: 0 }
      ]),
      sample_rate: '1s',
      status: 'active'
    },
    {
      device_id: 'ESP32-CONV-01',
      api_key: 'key-esp32-conv-01-prod',
      name: 'IoT Conveyor Belt Telemetry',
      model: 'ESP32 Dual-Core High-Speed Telemetry Unit',
      category: 'Packaging & Conveyor',
      connection_type: 'HTTP REST',
      protocol: 'HTTP REST (JSON)',
      endpoint_url: 'http://192.168.1.115:8080/api/conveyor',
      process_stage: 'Final QC',
      station_id: 'STATION-08 (Packaging Conveyor)',
      line_name: 'Packaging Line 1',
      captured_parameters: JSON.stringify([
        { name: 'Conveyor Speed', unit: 'm/s', target: 1.35, maxSpec: 1.8, minSpec: 1.0 },
        { name: 'Objects Processed', unit: 'count', target: 100, maxSpec: 10000, minSpec: 0 }
      ]),
      sample_rate: '50ms',
      status: 'active'
    }
  ];

  for (const dev of hardwareDevices) {
    try {
      await pool.query(`
        INSERT INTO v2.devices (
          device_id, api_key, name, model, category, connection_type, protocol,
          endpoint_url, process_stage, station_id, line_name, captured_parameters,
          sample_rate, status, registered_at, last_seen_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now(),now())
        ON CONFLICT (device_id) DO UPDATE SET
          name = EXCLUDED.name,
          model = EXCLUDED.model,
          category = EXCLUDED.category,
          status = 'active',
          last_seen_at = now()
      `, [
        dev.device_id, dev.api_key, dev.name, dev.model, dev.category,
        dev.connection_type, dev.protocol, dev.endpoint_url, dev.process_stage,
        dev.station_id, dev.line_name, dev.captured_parameters, dev.sample_rate, dev.status
      ]);
      console.log(`Registered hardware testing device: [${dev.device_id}] ${dev.name}`);
    } catch (err) {
      console.error(`Error registering device ${dev.device_id}:`, err.message);
    }
  }

  console.log('--- Sync Completed Successfully ---');
}

syncV1ToV2()
  .catch(console.error)
  .finally(() => pool.end());
