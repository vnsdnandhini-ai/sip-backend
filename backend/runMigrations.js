const pool = require('./db');

async function runMigrations() {
  try {
    console.log('Checking database schema...');

    const safeAlter = async (query) => {
      try {
        await pool.query(query);
      } catch (e) {
        // ignore already exists or minor schema errors
      }
    };

    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS project_id VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS process_stage VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS stage_step VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS defect_tags VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS sample_metadata TEXT;`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS instrument VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS result VARCHAR(50);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS data_type VARCHAR(50);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS image_path VARCHAR(500);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS image_analysis JSONB;`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS acceptance_criteria TEXT;`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS ai_classification VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS ai_condition VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS ai_confidence NUMERIC(5, 2);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS ai_detected_defect VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS ai_model_version VARCHAR(255);`);
    await safeAlter(`ALTER TABLE analytical_data ADD COLUMN IF NOT EXISTS ai_visual_qa_result VARCHAR(50);`);

    // Add pharmaceutical fields to projects (batches)
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS material_id VARCHAR(255);`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS material_name VARCHAR(255);`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS supplier VARCHAR(255);`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS target_quantity NUMERIC;`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS actual_quantity NUMERIC;`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS weight_deviation NUMERIC;`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS current_stage VARCHAR(255) DEFAULT 'Raw Material Receipt';`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS qc_status VARCHAR(255) DEFAULT 'In Progress';`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS notes TEXT;`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS workflow_id VARCHAR(255);`);
    await safeAlter(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS custom_stages JSONB;`);

    // Ensure active pharmaceutical production batch exists
    const projectCountRes = await pool.query('SELECT count(*) FROM projects');
    if (parseInt(projectCountRes.rows[0].count, 10) === 0) {
      console.log('Seeding initial active pharmaceutical production batch [LOT-PCM-2026-01]...');
      await pool.query(`
        INSERT INTO projects (
          id, name, product, batch_number, department, line, status, qc_status,
          material_id, material_name, supplier, target_quantity, actual_quantity,
          current_stage, workflow_id, created_at
        ) VALUES (
          'LOT-PCM-2026-01', 'Paracetamol 500mg USP Tablet Formulation', 'Paracetamol 500mg Tablets',
          'LOT-PCM-2026-01', 'Manufacturing Suite A', 'Line 1 (Granulation & Compression)',
          'In Progress', 'In Progress', 'MAT-PCM-01', 'Paracetamol Micronized API',
          'Sun Pharma Intermediates', 500.0, 500.0, 'Raw Material Receipt', 'wf-tablet-8step', now()
        ) ON CONFLICT (id) DO NOTHING;
      `);
    }

    // Create dispensing logs table for Stage 2
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS dispensing_logs (
        id VARCHAR(255) PRIMARY KEY,
        batch_id VARCHAR(255),
        material_id VARCHAR(255),
        material_name VARCHAR(255),
        lot_number VARCHAR(255),
        target_quantity NUMERIC,
        actual_quantity NUMERIC,
        deviation_percent NUMERIC,
        operator_name VARCHAR(255),
        status VARCHAR(50) DEFAULT 'PASS',
        timestamp TIMESTAMPTZ DEFAULT now()
      );
    `);

    // Ensure devices table exists and has rich topology & telemetry mapping columns
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS devices (
        device_id VARCHAR(255) PRIMARY KEY,
        api_key VARCHAR(255),
        name VARCHAR(255) NOT NULL,
        model VARCHAR(255),
        category VARCHAR(100) DEFAULT 'Spectroscopy',
        connection_type VARCHAR(100) DEFAULT 'HTTP REST',
        protocol VARCHAR(100) DEFAULT 'HTTP REST',
        endpoint_url VARCHAR(500),
        process_stage VARCHAR(255) DEFAULT 'Raw Material Receipt',
        station_id VARCHAR(255),
        line_name VARCHAR(255),
        monitoring_point_id VARCHAR(255),
        captured_parameters JSONB,
        sample_rate VARCHAR(100) DEFAULT '10s',
        status VARCHAR(50) DEFAULT 'active',
        last_seen_at TIMESTAMPTZ,
        registered_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS model VARCHAR(255);`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS category VARCHAR(100) DEFAULT 'Spectroscopy';`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS protocol VARCHAR(100) DEFAULT 'HTTP REST';`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS endpoint_url VARCHAR(500);`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS process_stage VARCHAR(255);`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS station_id VARCHAR(255);`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS line_name VARCHAR(255);`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS captured_parameters JSONB;`);
    await safeAlter(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS sample_rate VARCHAR(100) DEFAULT '10s';`);

    // Seed standard PAT pharmaceutical sensors
    console.log('Verifying standard PAT pharmaceutical sensors in database...');
    const defaultSensors = [
        {
          device_id: 'PAT-NIR-01',
          api_key: 'key-pat-nir-01-prod',
          name: 'InGaAs FT-NIR Fiber Spectrometer',
          model: 'Brimrose Luminar 5030 InGaAs Core',
          category: 'NIR Spectroscopy',
          connection_type: 'HTTP REST',
          protocol: 'HTTP REST (JSON)',
          endpoint_url: 'http://192.168.1.101:8080/api/nir',
          process_stage: 'Raw Material Receipt',
          station_id: 'STATION-01 (RM Receipt Suite)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '5s',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'NIR Spectral Identity (R)', unit: 'Pearson R', dataType: 'Spectrum', minSpec: 0.98, maxSpec: 1.00, target: 0.995, description: 'FT-NIR Correlation Match vs Reference' },
            { name: 'Residual Moisture (LOD)', unit: '%', dataType: 'Float', minSpec: 0.5, maxSpec: 2.0, target: 1.25, description: 'Halogen In-Situ Moisture LOD' },
            { name: 'Container Barcode Reconciliation', unit: 'ID', dataType: 'Barcode', description: '2D DataMatrix Verification' }
          ])
        },
        {
          device_id: 'SCALE-WT-02',
          api_key: 'key-scale-wt-02-prod',
          name: 'Certified Dual Load Cell Balance',
          model: 'Mettler Toledo PBK989 High-Precision Load Cell',
          category: 'Gravimetric / Load Cell',
          connection_type: 'RS485',
          protocol: 'Modbus TCP / RS485',
          endpoint_url: '192.168.1.102:502 (Node 02)',
          process_stage: 'Dispensing',
          station_id: 'STATION-02 (Dispensing Weighing Booth)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '1s',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Dispense Weight Tolerance', unit: '% Dev', dataType: 'Float', minSpec: -1.0, maxSpec: 1.0, target: 0.0, description: 'Deviation from Formulated Target' },
            { name: 'Actual Weighed Quantity', unit: 'kg', dataType: 'Float', target: 50.0, description: 'Gravimetric Dispensed Weight' },
            { name: 'Cleanroom Relative Humidity', unit: '% RH', dataType: 'Float', minSpec: 35.0, maxSpec: 50.0, target: 45.0, description: 'Vaisala RH Transmitter' },
            { name: 'Cleanroom Temperature', unit: '°C', dataType: 'Float', minSpec: 19.0, maxSpec: 24.0, target: 21.5, description: 'Cleanroom RTD Probe' }
          ])
        },
        {
          device_id: 'PAT-BLEND-03',
          api_key: 'key-pat-blend-03-prod',
          name: 'Stratified NIR Pre-Blending Probe',
          model: 'Viavi MicroNIR PAT-U In-Situ Probe',
          category: 'NIR Spectroscopy',
          connection_type: 'HTTP REST',
          protocol: 'HTTP REST (JSON)',
          endpoint_url: 'http://192.168.1.103:8080/api/blend',
          process_stage: 'Blending',
          station_id: 'STATION-03 (V-Blender Suite)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '2s',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Blend Uniformity RSD', unit: '% RSD', dataType: 'Float', minSpec: 0.0, maxSpec: 5.0, target: 2.1, description: 'Relative Standard Deviation (RSD)' },
            { name: 'Homogeneity Index', unit: '%', dataType: 'Float', minSpec: 95.0, maxSpec: 100.0, target: 99.2, description: 'API Blend Uniformity' },
            { name: 'Blender Speed', unit: 'RPM', dataType: 'Integer', minSpec: 15, maxSpec: 25, target: 20, description: 'Optical Tachometer' },
            { name: 'Mixing Duration', unit: 'min', dataType: 'Float', minSpec: 10.0, maxSpec: 20.0, target: 15.0, description: 'Cumulative Blender Cycle Time' }
          ])
        },
        {
          device_id: 'GRAN-TORQ-04',
          api_key: 'key-gran-torq-04-prod',
          name: 'High-Shear Torque & Rheology Transducer',
          model: 'Glatt VG-65 In-Line Motor Torque Sensor',
          category: 'Torque / Rheology',
          connection_type: 'Modbus TCP',
          protocol: 'Modbus TCP (Port 502)',
          endpoint_url: '192.168.1.104:502',
          process_stage: 'Granulation',
          station_id: 'STATION-04 (High-Shear Granulator)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '500ms',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Impeller Torque Peak', unit: 'Nm', dataType: 'Float', minSpec: 12.0, maxSpec: 18.0, target: 15.2, description: 'End-point Granulation Rheology Curve' },
            { name: 'Wet Mass Consistency', unit: 'mN·m', dataType: 'Float', minSpec: 85.0, maxSpec: 100.0, target: 94.5, description: 'Impeller Power Consumption' },
            { name: 'Binder Spray Rate', unit: 'g/min', dataType: 'Float', minSpec: 45.0, maxSpec: 55.0, target: 50.0, description: 'Peristaltic Pump Flow Rate' },
            { name: 'Atomization Air Pressure', unit: 'bar', dataType: 'Float', minSpec: 1.8, maxSpec: 2.4, target: 2.1, description: 'Spray Nozzle Atomization Air' }
          ])
        },
        {
          device_id: 'FBD-NIR-05',
          api_key: 'key-fbd-nir-05-prod',
          name: 'Fluid Bed In-Situ NIR & Thermal RTD',
          model: 'GEA Multi-Point Fluid Bed Fiber Probe',
          category: 'Thermal & Moisture',
          connection_type: 'HTTP REST',
          protocol: 'HTTP REST (JSON)',
          endpoint_url: 'http://192.168.1.105:8080/api/fbd',
          process_stage: 'Drying',
          station_id: 'STATION-05 (Fluid Bed Dryer FBD-01)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '5s',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Loss on Drying (LOD)', unit: '%', dataType: 'Float', minSpec: 1.0, maxSpec: 2.5, target: 1.8, description: 'Fluid Bed Granule Residual Moisture' },
            { name: 'Inlet Air Temperature', unit: '°C', dataType: 'Float', minSpec: 55.0, maxSpec: 65.0, target: 60.0, description: 'Inlet Heating RTD Pt100' },
            { name: 'Outlet Air Temperature', unit: '°C', dataType: 'Float', minSpec: 38.0, maxSpec: 44.0, target: 41.0, description: 'Exhaust Air Thermocouple' },
            { name: 'Fluidization Airflow Velocity', unit: 'm/s', dataType: 'Float', minSpec: 2.2, maxSpec: 3.2, target: 2.8, description: 'Hot Wire Anemometer' }
          ])
        },
        {
          device_id: 'LUB-SPEC-06',
          api_key: 'key-lub-spec-06-prod',
          name: 'Lubricant Coating Spectrophotometer',
          model: 'FOSS InGaAs Diffuse Reflectance Sensor',
          category: 'NIR Spectroscopy',
          connection_type: 'HTTP REST',
          protocol: 'HTTP REST (JSON)',
          endpoint_url: 'http://192.168.1.106:8080/api/lub',
          process_stage: 'Final Blending',
          station_id: 'STATION-06 (Final Cone Blender)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '5s',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Lubrication Blend RSD', unit: '% RSD', dataType: 'Float', minSpec: 0.0, maxSpec: 4.0, target: 1.8, description: 'Magnesium Stearate Coating Uniformity' },
            { name: 'Lubricant Coating Index', unit: '%', dataType: 'Float', minSpec: 96.0, maxSpec: 100.0, target: 98.6, description: 'Surface Hydrophobic Uniformity' },
            { name: 'Rotational Speed', unit: 'RPM', dataType: 'Integer', minSpec: 10, maxSpec: 18, target: 14, description: 'Blender Tachometer' },
            { name: 'Blending Duration', unit: 'min', dataType: 'Float', minSpec: 4.0, maxSpec: 8.0, target: 5.0, description: 'Lubrication Timing Window' }
          ])
        },
        {
          device_id: 'PRS-PIEZO-07',
          api_key: 'key-prs-piezo-07-prod',
          name: 'Rotary Press Piezoelectric Sensor',
          model: 'Fette Compacting Piezo Load Cell & IPC Multi-Check',
          category: 'Piezoelectric / Force',
          connection_type: 'Modbus TCP',
          protocol: 'Modbus TCP / Ethernet',
          endpoint_url: '192.168.1.107:502',
          process_stage: 'Compression',
          station_id: 'STATION-07 (Rotary Tablet Press Suite)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '100ms',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Main Compression Force', unit: 'kN', dataType: 'Float', minSpec: 15.0, maxSpec: 22.0, target: 18.5, description: 'Punch Compression Force' },
            { name: 'Tablet Hardness', unit: 'kp / N', dataType: 'Float', minSpec: 8.0, maxSpec: 14.0, target: 11.2, description: 'In-Process Tablet Hardness Tester' },
            { name: 'Tablet Individual Weight', unit: 'mg', dataType: 'Float', minSpec: 485.0, maxSpec: 515.0, target: 500.0, description: 'High-Speed Automated Checkweigher' },
            { name: 'Friability', unit: '%', dataType: 'Float', minSpec: 0.0, maxSpec: 0.8, target: 0.22, description: 'USP Tablet Friability Tester' }
          ])
        },
        {
          device_id: 'QC-OPT-08',
          api_key: 'key-qc-opt-08-prod',
          name: '360° AI High-Speed Optical Vision & HPLC',
          model: 'Cognex In-Sight 3D AI Camera & In-Line HPLC',
          category: 'Vision Camera & HPLC',
          connection_type: 'HTTP REST',
          protocol: 'HTTP REST / Vision Stream',
          endpoint_url: 'http://192.168.1.108:8080/api/vision',
          process_stage: 'Final QC',
          station_id: 'STATION-08 (Inspection & Release QA)',
          line_name: 'Line 1 (Granulation)',
          sample_rate: '100ms',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Active Assay', unit: '% Label Claim', dataType: 'Float', minSpec: 98.0, maxSpec: 102.0, target: 99.8, description: 'In-Line HPLC API Concentration' },
            { name: 'Dissolution at 30 min', unit: '% Q', dataType: 'Float', minSpec: 80.0, maxSpec: 100.0, target: 92.4, description: 'Automated UV Dissolution' },
            { name: 'Visual Defect Rate', unit: '% Defective', dataType: 'Float', minSpec: 0.0, maxSpec: 0.1, target: 0.0, description: '360° Vision AI Surface Defect Detection' },
            { name: 'Batch Quality Score', unit: 'Score / 100', dataType: 'Integer', minSpec: 90, maxSpec: 100, target: 98, description: '21 CFR Part 11 Automated Holistic Quality Index' }
          ])
        },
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
          sample_rate: '1s',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Surface Defect Anomaly Score', unit: '%', target: 0.5, maxSpec: 2.0, minSpec: 0 },
            { name: 'Tablet Edge Chipping Count', unit: 'count', target: 0, maxSpec: 0, minSpec: 0 },
            { name: 'Coating Color Uniformity DeltaE', unit: 'ΔE', target: 0.8, maxSpec: 1.5, minSpec: 0 }
          ])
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
          sample_rate: '50ms',
          status: 'active',
          captured_parameters: JSON.stringify([
            { name: 'Conveyor Speed', unit: 'm/s', target: 1.35, maxSpec: 1.8, minSpec: 1.0 },
            { name: 'Objects Processed', unit: 'count', target: 100, maxSpec: 10000, minSpec: 0 }
          ])
        }
      ];

      for (const s of defaultSensors) {
        await pool.query(
          `INSERT INTO devices (device_id, api_key, name, model, category, connection_type, protocol, endpoint_url, process_stage, station_id, line_name, sample_rate, status, captured_parameters, registered_at, last_seen_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now(), now())
           ON CONFLICT (device_id) DO UPDATE SET
             name = EXCLUDED.name,
             model = EXCLUDED.model,
             category = EXCLUDED.category,
             protocol = EXCLUDED.protocol,
             endpoint_url = EXCLUDED.endpoint_url,
             process_stage = EXCLUDED.process_stage,
             station_id = EXCLUDED.station_id,
             line_name = EXCLUDED.line_name,
             captured_parameters = EXCLUDED.captured_parameters`,
          [s.device_id, s.api_key, s.name, s.model, s.category, s.connection_type, s.protocol, s.endpoint_url, s.process_stage, s.station_id, s.line_name, s.sample_rate, s.status, s.captured_parameters]
        );
      }

    // Create process_workflows table for Generic & Configurable process workflows
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS process_workflows (
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'Solid Dosage',
        description TEXT,
        is_default BOOLEAN DEFAULT false,
        stages JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    // Seed default industry workflows if table is empty
    const existingWorkflows = await pool.query('SELECT count(*) FROM process_workflows');
    if (parseInt(existingWorkflows.rows[0].count, 10) === 0) {
      console.log('Seeding pre-configured industrial process workflows...');

      const defaultWorkflows = [
        {
          id: 'wf-tablet-8step',
          name: 'Standard 8-Step Tablet Manufacturing (USP)',
          category: 'Solid Dosage Tablets',
          description: 'Comprehensive 8-stage solid dosage tablet manufacturing with in-line NIR spectroscopy, torque curve monitoring, LOD moisture tracking, and 360° AI tablet vision inspection.',
          is_default: true,
          stages: [
            { id: 1, name: 'Raw Material Receipt', label: '1. Raw Material ID', sub: 'Spectroscopy & AI', icon: '🔬', device: 'InGaAs NIR Fiber Spectrometer (PAT-01)', parameters: ['NIR Spectral Identity (R)', 'Residual Moisture (LOD)', 'Container Barcode Reconciliation'] },
            { id: 2, name: 'Dispensing', label: '2. Dispensing', sub: 'Gravimetric Weighing', icon: '⚖️', device: 'Certified Dual Load Cell Balance (WT-02)', parameters: ['Dispense Weight Tolerance', 'Actual Weighed Quantity', 'Cleanroom Relative Humidity', 'Cleanroom Temperature'] },
            { id: 3, name: 'Blending', label: '3. Pre-Blending', sub: 'Dry Mixing & PAT', icon: '🔄', device: 'NIR Stratified Blend Probe (PAT-03)', parameters: ['Blend Uniformity RSD', 'Homogeneity Index', 'Blender Speed', 'Mixing Duration'] },
            { id: 4, name: 'Granulation', label: '4. Wet Granulation', sub: 'Torque & Binder', icon: '🧪', device: 'High-Shear Torque & Rheology Sensor (GRAN-04)', parameters: ['Impeller Torque Peak', 'Wet Mass Consistency', 'Binder Spray Rate', 'Atomization Air Pressure'] },
            { id: 5, name: 'Drying', label: '5. Fluid Bed Drying', sub: 'Moisture LOD & Temp', icon: '💨', device: 'Fluid Bed In-Situ NIR & Thermal RTD (FBD-05)', parameters: ['Loss on Drying (LOD)', 'Inlet Air Temperature', 'Outlet Air Temperature', 'Fluidization Airflow Velocity'] },
            { id: 6, name: 'Final Blending', label: '6. Final Blending', sub: 'Lubrication & RSD', icon: '🌀', device: 'Lubricant Coating Spectrophotometer (LUB-06)', parameters: ['Lubrication Blend RSD', 'Lubricant Coating Index', 'Rotational Speed', 'Blending Duration'] },
            { id: 7, name: 'Compression', label: '7. Tablet Press', sub: 'Force & Hardness', icon: '💊', device: 'Rotary Press Piezoelectric Sensor (PRS-07)', parameters: ['Main Compression Force', 'Tablet Hardness', 'Tablet Individual Weight', 'Friability'] },
            { id: 8, name: 'Final QC', label: '8. Final Inspection', sub: 'Vision & QA Release', icon: '🏆', device: '360° AI High-Speed Optical Camera & HPLC (QC-08)', parameters: ['Active Assay', 'Dissolution at 30 min', 'Visual Defect Rate', 'Batch Quality Score'] }
          ]
        },
        {
          id: 'wf-liquid-4step',
          name: '4-Step Liquid Oral Suspension (Syrup)',
          category: 'Liquid Dosage',
          description: '4-stage oral liquid syrup production covering raw material spectral assay, automated sugar vehicle dissolution, high-shear homogenization, and sterile in-line filling.',
          is_default: false,
          stages: [
            { id: 1, name: 'Raw Material Verification', label: '1. Material Assay', sub: 'NIR & Refractometer', icon: '🔬', device: 'Portable NIR & Digital Refractometer (LIQ-01)', parameters: ['Active API Assay %', 'Vehicle Specific Gravity', 'Raw Material Barcode Match'] },
            { id: 2, name: 'Sugar Dissolution', label: '2. Vehicle Prep', sub: 'Brix & Heated Agitation', icon: '🍯', device: 'Jacketed Vessel RTD & Digital Brix Meter (LIQ-02)', parameters: ['Brix Sugar Content (°Bx)', 'Vessel Temperature (°C)', 'Agitator Speed (RPM)', 'pH Level'] },
            { id: 3, name: 'Homogenization', label: '3. Homogenization', sub: 'Viscosity & Particle Size', icon: '🌀', device: 'In-Line Rotational Viscometer (LIQ-03)', parameters: ['Dynamic Viscosity (cP)', 'Homogenizer Pressure (bar)', 'Suspension Uniformity %', 'Batch Temperature (°C)'] },
            { id: 4, name: 'Filling & Release', label: '4. Sterile Filling & QC', sub: 'Volume & Optical Check', icon: '🧪', device: 'High-Speed Optical Level & Seal Inspector (LIQ-04)', parameters: ['Fill Volume Accuracy (mL)', 'Particulate Defect Rate %', 'Torque Capper Force (Nm)', 'Microbial Quality Gate'] }
          ]
        },
        {
          id: 'wf-capsule-5step',
          name: '5-Step Hard Gelatin Capsule Filling',
          category: 'Solid Dosage Capsules',
          description: '5-stage hard capsule manufacturing workflow with raw material spectroscopy, micro-dispensing, tumbler powder blending, automatic capsule tamping, and weight variation control.',
          is_default: false,
          stages: [
            { id: 1, name: 'Raw Material Testing', label: '1. Raw Material ID', sub: 'Spectroscopy', icon: '🔬', device: 'FT-NIR InGaAs Spectrometer (CAP-01)', parameters: ['API Spectral Identity (R)', 'Moisture LOD %', 'Container Barcode Status'] },
            { id: 2, name: 'Precision Dispensing', label: '2. Dispensing', sub: 'Micro-Weighing', icon: '⚖️', device: 'Analytical Micro-Balance (CAP-02)', parameters: ['Dispense Target Deviation %', 'Active Powder Weight (kg)', 'Cleanroom Temp (°C)', 'Cleanroom RH %'] },
            { id: 3, name: 'Powder Blending', label: '3. Blending', sub: 'Uniformity Index', icon: '🔄', device: 'V-Blender Optical Tachometer & PAT (CAP-03)', parameters: ['Blend Homogeneity %', 'Blend RSD %', 'Blender Speed (RPM)', 'Cycle Time (min)'] },
            { id: 4, name: 'Encapsulation & Tamping', label: '4. Capsule Tamping', sub: 'Dosing Pin Force', icon: '💊', device: 'Encapsulator Tamping Pin Load Cell (CAP-04)', parameters: ['Tamping Force (N)', 'Filling Speed (caps/hr)', 'Powder Bed Depth (mm)', 'Lock Length (mm)'] },
            { id: 5, name: 'Weight & Polish QC', label: '5. Final Inspection', sub: 'Checkweigher & Vision', icon: '🏆', device: 'Automatic Checkweigher & Vision System (CAP-05)', parameters: ['Individual Weight Deviation %', 'Defective Capsule Rate %', 'Disintegration Time (min)', 'QA Release Disposition'] }
          ]
        },
        {
          id: 'wf-ointment-3step',
          name: '3-Step Semisolid Topical Ointment',
          category: 'Semisolid Dosage',
          description: '3-stage topical cream/ointment formulation covering raw material phase testing, heated vacuum emulsification, and sterile de-aeration & tube packaging.',
          is_default: false,
          stages: [
            { id: 1, name: 'Phase Material ID', label: '1. Phase Testing', sub: 'Spectroscopy & Melting Point', icon: '🔬', device: 'NIR & Digital Melting Point Apparatus (ONT-01)', parameters: ['Oil Phase Purity %', 'Water Phase Conductivity (µS)', 'Active Drug Assay %'] },
            { id: 2, name: 'Emulsification', label: '2. Vacuum Emulsification', sub: 'Shear & Temperature', icon: '🧴', device: 'Vacuum Emulsifier Homogenizer Probe (ONT-02)', parameters: ['Emulsion Viscosity (cP)', 'Batch Core Temp (°C)', 'Vacuum Level (bar)', 'Homogenizer RPM'] },
            { id: 3, name: 'Tube Filling & QC', label: '3. Packaging & Release', sub: 'Weight & Crimp Integrity', icon: '🏆', device: 'Automated Tube Filler & Ultrasonic Sealer (ONT-03)', parameters: ['Net Fill Weight (g)', 'Tube Crimp Integrity %', 'Extrudability Force (N)', 'QA Release Score'] }
          ]
        }
      ];

      for (const wf of defaultWorkflows) {
        await pool.query(
          `INSERT INTO process_workflows (id, name, category, description, is_default, stages)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO NOTHING`,
          [wf.id, wf.name, wf.category, wf.description, wf.is_default, JSON.stringify(wf.stages)]
        );
      }
    }

    // --- cGMP Compliance Tables ---
    // 1. Deviations & CAPA Management (FDA 21 CFR 211.192 / ICH Q10)
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS cgmp_deviations (
        id VARCHAR(255) PRIMARY KEY,
        deviation_number VARCHAR(100) UNIQUE,
        batch_id VARCHAR(255),
        stage_name VARCHAR(255),
        title VARCHAR(255) NOT NULL,
        classification VARCHAR(50) DEFAULT 'MAJOR',
        deviation_type VARCHAR(100) DEFAULT 'OOS',
        parameter_involved VARCHAR(255),
        observed_value VARCHAR(255),
        limit_specified VARCHAR(255),
        root_cause_category VARCHAR(100),
        root_cause_details TEXT,
        capa_action TEXT,
        preventive_action TEXT,
        assigned_qa VARCHAR(255),
        status VARCHAR(50) DEFAULT 'OPEN',
        logged_by VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT now(),
        closed_at TIMESTAMPTZ,
        qa_signature_hash VARCHAR(255)
      );
    `);

    // 2. Equipment Qualification & Calibration (FDA 21 CFR 211.68 / EU GMP Annex 15)
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS equipment_qualification (
        id VARCHAR(255) PRIMARY KEY,
        equipment_tag VARCHAR(100) UNIQUE NOT NULL,
        equipment_name VARCHAR(255) NOT NULL,
        stage_assigned VARCHAR(255),
        cleanroom_location VARCHAR(255),
        qualification_status VARCHAR(50) DEFAULT 'QUALIFIED',
        iq_status VARCHAR(50) DEFAULT 'PASSED',
        oq_status VARCHAR(50) DEFAULT 'PASSED',
        pq_status VARCHAR(50) DEFAULT 'PASSED',
        last_calibration_date DATE,
        next_calibration_date DATE,
        calibration_standard VARCHAR(255),
        calibration_certificate_id VARCHAR(100),
        accuracy_tolerance VARCHAR(100),
        status_interlock BOOLEAN DEFAULT true,
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    // 3. Cleanroom & Environmental HVAC Monitoring (ISO 14644-1 / EU GMP Grade A-D)
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS environmental_monitoring (
        id VARCHAR(255) PRIMARY KEY,
        suite_id VARCHAR(100) NOT NULL,
        suite_name VARCHAR(255) NOT NULL,
        cleanroom_grade VARCHAR(50) NOT NULL,
        differential_pressure_pa NUMERIC NOT NULL,
        particle_count_05um NUMERIC NOT NULL,
        particle_count_50um NUMERIC NOT NULL,
        temperature_c NUMERIC NOT NULL,
        relative_humidity_pct NUMERIC NOT NULL,
        air_changes_per_hr NUMERIC,
        status VARCHAR(50) DEFAULT 'NORMAL',
        recorded_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    // 4. Operator Training & Competency Matrix (FDA 21 CFR 211.25 / WHO GMP)
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS personnel_training (
        id VARCHAR(255) PRIMARY KEY,
        employee_id VARCHAR(100) UNIQUE NOT NULL,
        full_name VARCHAR(255) NOT NULL,
        role VARCHAR(100) NOT NULL,
        gmp_certification_level VARCHAR(50) DEFAULT 'GMP-Level-2',
        sop_compliance_score NUMERIC DEFAULT 98.5,
        qualified_stages JSONB NOT NULL,
        qualification_status VARCHAR(50) DEFAULT 'CERTIFIED',
        last_training_date DATE,
        next_refresher_date DATE,
        supervisor_verification VARCHAR(255)
      );
    `);

    // 5. 21 CFR Part 11 Dual Electronic Signatures (FDA 21 CFR 11.50 / 11.200)
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS electronic_signatures (
        id VARCHAR(255) PRIMARY KEY,
        record_id VARCHAR(255) NOT NULL,
        record_type VARCHAR(100) NOT NULL,
        signer_name VARCHAR(255) NOT NULL,
        signer_role VARCHAR(100) NOT NULL,
        signer_id VARCHAR(100),
        signature_intent VARCHAR(255) NOT NULL,
        timestamp TIMESTAMPTZ DEFAULT now(),
        sha256_hash VARCHAR(255) NOT NULL,
        verification_status VARCHAR(50) DEFAULT 'VALID'
      );
    `);

    // Seed cGMP records if empty
    const existingDeviations = await pool.query('SELECT count(*) FROM cgmp_deviations');
    if (parseInt(existingDeviations.rows[0].count, 10) === 0) {
      console.log('Seeding initial cGMP deviations & CAPAs...');
      await pool.query(`
        INSERT INTO cgmp_deviations 
        (id, deviation_number, batch_id, stage_name, title, classification, deviation_type, parameter_involved, observed_value, limit_specified, root_cause_category, root_cause_details, capa_action, preventive_action, assigned_qa, status, logged_by, created_at)
        VALUES 
        ('dev-001', 'DEV-2026-089', 'LOT-PCM-2026-01', 'Granulation', 'Transient Torque Surge in High-Shear Impeller', 'MINOR', 'OOT', 'Impeller Torque Peak', '19.4 N·m', '12.0 - 18.0 N·m', 'Machine', 'Viscous binder atomization spray nozzle pressure dropped temporarily by 0.3 bar.', 'Cleaned liquid binder delivery nozzle and verified spray pattern reproducibility.', 'Scheduled weekly nozzle ultrasonic cleaning in preventative maintenance SOP-EQ-014.', 'Dr. S. K. Narayanan (QA Head)', 'CLOSED', 'V. Rajesh (Senior Process Chemist)', now() - interval '2 days'),
        ('dev-002', 'DEV-2026-092', 'LOT-PCM-2026-01', 'Final Blending', 'Stratified Lubrication Blend RSD Borderline Warning', 'MAJOR', 'OOS', 'Lubrication Blend RSD', '4.4%', '<= 4.0%', 'Method', 'Extended tumble mixing duration caused mild electrostatic agglomeration at tumble top wall.', 'Extended mixing stopped. Stratified 10-point core blend re-sampled per USP <905> with acceptable uniformity.', 'Added optical PAT blend end-point detection in SOP-MFG-302 to prevent over-lubrication.', 'K. Meenakshi (Lead QA Auditor)', 'OPEN', 'M. Anitha (QA Officer)', now() - interval '4 hours')
        ON CONFLICT DO NOTHING;
      `);
    }

    const existingEquipment = await pool.query('SELECT count(*) FROM equipment_qualification');
    if (parseInt(existingEquipment.rows[0].count, 10) === 0) {
      console.log('Seeding cGMP equipment qualification records...');
      await pool.query(`
        INSERT INTO equipment_qualification 
        (id, equipment_tag, equipment_name, stage_assigned, cleanroom_location, qualification_status, iq_status, oq_status, pq_status, last_calibration_date, next_calibration_date, calibration_standard, calibration_certificate_id, accuracy_tolerance, status_interlock)
        VALUES 
        ('eq-01', 'PAT-NIR-01', 'InGaAs High-Res Fiber NIR Spectrometer', 'Raw Material Receipt', 'Sampling Room ISO 7 / Suite A', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '2026-08-01', '2027-02-01', 'USP <1119> / NIST Polystyrene & Wavelength Traceable Standard', 'CAL-CERT-2026-NIR01', '±0.002 AU Absorbance', true),
        ('eq-02', 'BAL-WT-02', 'Certified Dual-Range Analytical Balance', 'Dispensing', 'Dispensing Suite ISO 7 / Suite B', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '2026-08-15', '2027-02-15', 'NABL / OIML Class E2 Traceable Weight Set (1mg - 50kg)', 'CAL-CERT-2026-WT02', '±0.01% of span', true),
        ('eq-03', 'PAT-BLD-03', 'Stratified NIR Micro-Probe', 'Blending', 'Granulation Suite ISO 8 / Suite C', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '2026-07-20', '2027-01-20', 'Spectralon 99% Diffuse Reflectance Standard', 'CAL-CERT-2026-PAT03', '±0.05% RSD', true),
        ('eq-04', 'FBD-DRY-05', 'Fluidized Bed NIR & RTD Thermal Telemetry', 'Drying', 'Drying Suite ISO 8 / Suite D', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '2026-08-10', '2027-02-10', 'RTD Class A PT100 Calibrator & Karl Fischer Reference', 'CAL-CERT-2026-FBD05', '±0.2 °C Temp / ±0.1% LOD', true),
        ('eq-05', 'PRS-TAB-07', 'Rotary Tablet Press Force Transducer', 'Compression', 'Compression Suite ISO 7 / Suite E', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '2026-08-25', '2027-02-25', 'Piezoelectric Load Cell NIST Traceable Hydraulic Calibrator', 'CAL-CERT-2026-PRS07', '±0.1 kN Force', true),
        ('eq-06', 'VIS-CAM-08', '360° AI High-Speed Optical Vision Inspector', 'Final QC', 'Packaging & QC Lab ISO 8 / Suite F', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '2026-09-01', '2027-03-01', 'USAF 1951 Optical Resolution Target & Color Chart', 'CAL-CERT-2026-VIS08', '0.05 mm Defect Resolution', true)
        ON CONFLICT DO NOTHING;
      `);
    }

    const existingEnv = await pool.query('SELECT count(*) FROM environmental_monitoring');
    if (parseInt(existingEnv.rows[0].count, 10) === 0) {
      console.log('Seeding cleanroom HVAC environmental records...');
      await pool.query(`
        INSERT INTO environmental_monitoring 
        (id, suite_id, suite_name, cleanroom_grade, differential_pressure_pa, particle_count_05um, particle_count_50um, temperature_c, relative_humidity_pct, air_changes_per_hr, status, recorded_at)
        VALUES 
        ('env-01', 'SUITE-A', 'Raw Material Sampling Cleanroom', 'Grade C / ISO 7', 18.5, 124500, 820, 21.2, 44.5, 32.0, 'NORMAL', now() - interval '5 minutes'),
        ('env-02', 'SUITE-B', 'Dispensing & Weighing Suite', 'Grade C / ISO 7', 22.0, 98200, 640, 20.8, 42.1, 35.0, 'NORMAL', now() - interval '4 minutes'),
        ('env-03', 'SUITE-C', 'Wet Granulation & Fluid Bed Suite', 'Grade D / ISO 8', 15.2, 850400, 6200, 22.4, 46.8, 22.5, 'NORMAL', now() - interval '3 minutes'),
        ('env-04', 'SUITE-D', 'Tablet Compression Suite', 'Grade C / ISO 7', 24.8, 142100, 910, 21.0, 43.2, 34.0, 'NORMAL', now() - interval '2 minutes'),
        ('env-05', 'SUITE-E', 'Finished Product QC & Release Lab', 'Grade D / ISO 8', 16.4, 620300, 4800, 21.5, 45.0, 25.0, 'NORMAL', now() - interval '1 minute')
        ON CONFLICT DO NOTHING;
      `);
    }

    const existingPersonnel = await pool.query('SELECT count(*) FROM personnel_training');
    if (parseInt(existingPersonnel.rows[0].count, 10) === 0) {
      console.log('Seeding GMP personnel training records...');
      await pool.query(`
        INSERT INTO personnel_training 
        (id, employee_id, full_name, role, gmp_certification_level, sop_compliance_score, qualified_stages, qualification_status, last_training_date, next_refresher_date, supervisor_verification)
        VALUES 
        ('trn-01', 'EMP-GMP-101', 'V. Rajesh', 'Senior Process Chemist', 'GMP Level 3 (Master)', 99.4, '["Raw Material Receipt", "Dispensing", "Blending", "Granulation", "Drying", "Final Blending", "Compression", "Final QC"]', 'CERTIFIED', '2026-07-15', '2027-01-15', 'Dr. S. K. Narayanan (QA Head)'),
        ('trn-02', 'EMP-GMP-104', 'M. Anitha', 'Quality Control Officer', 'GMP Level 2 (Advanced)', 98.8, '["Raw Material Receipt", "Final Blending", "Final QC"]', 'CERTIFIED', '2026-08-01', '2027-02-01', 'K. Meenakshi (Lead QA Auditor)'),
        ('trn-03', 'EMP-GMP-109', 'S. Dinesh Kumar', 'Line Operator (Granulation & Compression)', 'GMP Level 2 (Advanced)', 97.5, '["Dispensing", "Granulation", "Drying", "Compression"]', 'CERTIFIED', '2026-08-20', '2027-02-20', 'V. Rajesh (Senior Process Chemist)'),
        ('trn-04', 'EMP-GMP-201', 'Dr. S. K. Narayanan', 'Director of Quality Assurance', 'GMP Level 3 (QP / QA Executive)', 100.0, '["ALL_STAGES_QA_RELEASE_AUTHORITY"]', 'CERTIFIED', '2026-06-01', '2027-06-01', 'Executive Board Certification')
        ON CONFLICT DO NOTHING;
      `);
    }

    // 6. Maintenance Scheduler Module (Equipment Management, PM Schedules, Due-Date Tracking & History)
    await safeAlter(`
      CREATE TABLE IF NOT EXISTS maintenance_equipment (
        id VARCHAR(255) PRIMARY KEY,
        equipment_tag VARCHAR(100) UNIQUE NOT NULL,
        equipment_name VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'NIR / PAT Spectroscopy',
        model VARCHAR(255),
        serial_number VARCHAR(100),
        manufacturer VARCHAR(255),
        stage_assigned VARCHAR(255) DEFAULT 'Raw Material Receipt',
        location VARCHAR(255),
        criticality VARCHAR(50) DEFAULT 'CRITICAL',
        operational_status VARCHAR(50) DEFAULT 'OPERATIONAL',
        installation_date DATE,
        runtime_hours NUMERIC DEFAULT 0,
        last_maintenance_date DATE,
        next_maintenance_due DATE,
        maintenance_interval_days INTEGER DEFAULT 30,
        responsible_engineer VARCHAR(255),
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await safeAlter(`
      CREATE TABLE IF NOT EXISTS maintenance_schedules (
        id VARCHAR(255) PRIMARY KEY,
        equipment_id VARCHAR(255),
        equipment_tag VARCHAR(100) NOT NULL,
        equipment_name VARCHAR(255),
        title VARCHAR(255) NOT NULL,
        task_type VARCHAR(50) DEFAULT 'PREVENTIVE',
        frequency_type VARCHAR(50) DEFAULT 'MONTHLY',
        interval_days INTEGER DEFAULT 30,
        sop_reference VARCHAR(100),
        checklist_items JSONB,
        priority VARCHAR(50) DEFAULT 'HIGH',
        estimated_duration_min INTEGER DEFAULT 60,
        assigned_role VARCHAR(100),
        assigned_person VARCHAR(255),
        assigned_email VARCHAR(255),
        alert_sent_due_date DATE,
        alert_sent_at TIMESTAMPTZ,
        last_completed_date DATE,
        next_due_date DATE NOT NULL,
        status VARCHAR(50) DEFAULT 'ACTIVE',
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await safeAlter(`
      ALTER TABLE maintenance_schedules ADD COLUMN IF NOT EXISTS assigned_email VARCHAR(255);
      ALTER TABLE maintenance_schedules ADD COLUMN IF NOT EXISTS alert_sent_due_date DATE;
      ALTER TABLE maintenance_schedules ADD COLUMN IF NOT EXISTS alert_sent_at TIMESTAMPTZ;
    `);

    await safeAlter(`
      CREATE TABLE IF NOT EXISTS maintenance_history (
        id VARCHAR(255) PRIMARY KEY,
        work_order_number VARCHAR(100) UNIQUE NOT NULL,
        schedule_id VARCHAR(255),
        equipment_id VARCHAR(255) NOT NULL,
        equipment_tag VARCHAR(100) NOT NULL,
        equipment_name VARCHAR(255),
        task_title VARCHAR(255) NOT NULL,
        maintenance_type VARCHAR(50) NOT NULL,
        performed_by VARCHAR(255) NOT NULL,
        technician_id VARCHAR(100),
        qa_witness VARCHAR(255),
        start_time TIMESTAMPTZ,
        completed_at TIMESTAMPTZ DEFAULT now(),
        downtime_minutes INTEGER DEFAULT 45,
        findings TEXT,
        action_taken TEXT NOT NULL,
        parts_replaced JSONB,
        result_status VARCHAR(50) DEFAULT 'PASSED',
        recalibration_standard VARCHAR(255),
        next_due_date DATE,
        digital_signature_hash VARCHAR(255),
        signer_identity VARCHAR(255),
        signature_intent VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    // Seed initial Maintenance Equipment
    const existingMaintEq = await pool.query('SELECT count(*) FROM maintenance_equipment');
    if (parseInt(existingMaintEq.rows[0].count, 10) === 0) {
      console.log('Seeding initial maintenance equipment registry...');
      await pool.query(`
        INSERT INTO maintenance_equipment 
        (id, equipment_tag, equipment_name, category, model, serial_number, manufacturer, stage_assigned, location, criticality, operational_status, installation_date, runtime_hours, last_maintenance_date, next_maintenance_due, maintenance_interval_days, responsible_engineer, notes)
        VALUES 
        ('meq-01', 'PAT-NIR-01', 'InGaAs FT-NIR Fiber Spectrometer', 'NIR / PAT Spectroscopy', 'Brimrose Luminar 5030 InGaAs Core', 'SN-NIR-8821', 'Brimrose Corp', 'Raw Material Receipt', 'Sampling Room ISO 7 / Suite A', 'CRITICAL', 'OPERATIONAL', '2024-03-15', 1420, '2026-09-15', '2026-10-15', 30, 'R. Venkatesh (Senior Instrumentation Tech)', 'Primary raw material identification and chemical verification unit.'),
        ('meq-07', 'PRS-TAB-07', 'Rotary Tablet Press Force & Depth Transducer Station', 'Compression & Tableting', 'Korsch XL 100 Pro Rotary', 'SN-PRS-5520', 'Korsch AG', 'Compression', 'Compression Suite ISO 7 / Suite E', 'CRITICAL', 'IN_MAINTENANCE', '2023-09-12', 6420, '2026-10-01', '2026-10-18', 14, 'K. Selvam (Lead Mechanical Specialist)', 'High-speed rotary press with multi-tooling stations and piezoelectric load cells.'),
        ('meq-02', 'BAL-WT-02', 'Certified Dual-Range Analytical Balance', 'Analytical & Weighing', 'Mettler Toledo XPE205', 'SN-BAL-4410', 'Mettler Toledo', 'Dispensing', 'Dispensing Suite ISO 7 / Suite B', 'CRITICAL', 'OPERATIONAL', '2024-01-10', 2180, '2026-10-02', '2026-10-22', 14, 'M. Anitha (QA Officer)', 'High-precision active pharmaceutical ingredient dispensing balance.')
        ON CONFLICT DO NOTHING;
      `);
    }

    // Seed initial Preventive Maintenance Schedules
    const existingMaintSched = await pool.query('SELECT count(*) FROM maintenance_schedules');
    if (parseInt(existingMaintSched.rows[0].count, 10) === 0) {
      console.log('Seeding initial preventive maintenance schedules...');
      await pool.query(`
        INSERT INTO maintenance_schedules 
        (id, equipment_id, equipment_tag, equipment_name, title, task_type, frequency_type, interval_days, sop_reference, checklist_items, priority, estimated_duration_min, assigned_role, assigned_person, assigned_email, last_completed_date, next_due_date, status)
        VALUES 
        (
          'sch-07', 'meq-01', 'PAT-NIR-01', 'InGaAs FT-NIR Fiber Spectrometer', 
          'Monthly Polystyrene Wavelength Standard Calibration & Photometric Drift Verification', 
          'CALIBRATION', 'MONTHLY', 30, 'SOP-PAT-014', 
          '[{"task":"Verify spectrometer detector cooler temperature (-20°C ± 0.5°C)","done":false},{"task":"Acquire NIST traceable Polystyrene SRM 1921b reference spectrum","done":false},{"task":"Verify peak wavelength accuracy within ± 1 nm per USP <1119>","done":false},{"task":"Run 100% reflectance baseline drift test over 15 minutes","done":false}]', 
          'CRITICAL', 45, 'Instrumentation Specialist', 'R. Venkatesh (Senior Instrumentation Tech)', 'vnsdnandhini@gmail.com',
          '2026-09-15', '2026-10-15', 'ACTIVE'
        ),
        (
          'sch-02', 'meq-07', 'PRS-TAB-07', 'Rotary Tablet Press Force & Depth Transducer Station', 
          'Bi-Weekly Punch & Die Clearance, Cam Track Lubrication & Load Cell Verification', 
          'PREVENTIVE', 'BI_WEEKLY', 14, 'SOP-EQ-072', 
          '[{"task":"Inspect upper and lower punch tips for pitting, burrs or wear","done":false},{"task":"Verify die bore diameter with calibrated plug gauge","done":false},{"task":"Lubricate main compression roller bearings with food-grade H1 grease","done":false},{"task":"Perform 10kN static load cell verification against reference transducer","done":false},{"task":"Test emergency stop and safety interlock response (< 0.2s)","done":false}]', 
          'HIGH', 90, 'Lead Mechanical Specialist', 'K. Selvam (Lead Mechanical Specialist)', 'vnsdnandhini@gmail.com',
          '2026-10-01', '2026-10-18', 'ACTIVE'
        ),
        (
          'sch-03', 'meq-02', 'BAL-WT-02', 'Certified Dual-Range Analytical Balance', 
          'Fortnightly Linearity, Repeatability & Corner Load Eccentricity Verification', 
          'CALIBRATION', 'BI_WEEKLY', 14, 'SOP-QC-015', 
          '[{"task":"Verify balance level bubble and adjust leveling feet if needed","done":false},{"task":"Run automatic internal motorized calibration routine","done":false},{"task":"Perform 5-point linearity test using Class E2 certified weights (10g, 50g, 100g, 150g, 200g)","done":false},{"task":"Conduct 4-corner eccentricity test with 100g standard weight","done":false},{"task":"Record environmental temperature and relative humidity in logbook","done":false}]', 
          'HIGH', 30, 'Quality Control Officer', 'M. Anitha (QA Officer)', 'vnsdnandhini@gmail.com',
          '2026-10-02', '2026-10-24', 'ACTIVE'
        )
        ON CONFLICT DO NOTHING;
      `);
    }

    // Seed initial Maintenance Execution History
    const existingMaintHist = await pool.query('SELECT count(*) FROM maintenance_history');
    if (parseInt(existingMaintHist.rows[0].count, 10) === 0) {
      console.log('Seeding initial maintenance history records...');
      await pool.query(`
        INSERT INTO maintenance_history 
        (id, work_order_number, schedule_id, equipment_id, equipment_tag, equipment_name, task_title, maintenance_type, performed_by, technician_id, qa_witness, start_time, completed_at, downtime_minutes, findings, action_taken, parts_replaced, result_status, recalibration_standard, next_due_date, digital_signature_hash, signer_identity, signature_intent)
        VALUES 
        (
          'mhist-01', 'WO-PM-2026-088', 'sch-07', 'meq-01', 'PAT-NIR-01', 'InGaAs FT-NIR Fiber Spectrometer', 
          'Tungsten-Halogen Source Bulb Replacement & Wavelength Linearity Calibration', 
          'PREVENTIVE', 'R. Venkatesh', 'EMP-INS-204', 'Dr. S. K. Narayanan (QA Head)', 
          now() - interval '10 days' - interval '1 hour', now() - interval '10 days', 50, 
          'Primary halogen bulb radiant intensity decreased to 74% of nominal operating rating. Minor baseline noise noted between 1100-1300nm.', 
          'Installed brand-new pre-aligned high-stability tungsten halogen reference bulb. Re-centered fiber launch optics. Ran 100% reflectance baseline and NIST Polystyrene standard test.', 
          '[{"partName": "Pre-Aligned Tungsten Halogen Bulb", "partNumber": "THB-8201-AL", "qty": 1}]', 
          'PASSED', 'NIST SRM 1921b Traceable Polystyrene Standard', '2026-10-15', 
          '8f4a2b1c09938d774e12e76f5b9d214682a884e9c13b288923a10bc302194d2e', 'R. Venkatesh (Senior Instrumentation Tech)', 
          'I certify that preventive maintenance and wavelength calibration have been executed per cGMP SOP-PAT-014 and 21 CFR Part 11 requirements.'
        ),
        (
          'mhist-02', 'WO-PM-2026-081', 'sch-05', 'meq-05', 'FBD-DRY-05', 'Fluidized Bed Dryer Telemetry & Thermal Unit', 
          'Class A RTD Temperature Sensor 3-Point Calibration & Differential Pressure Span Verification', 
          'CALIBRATION', 'V. Rajesh', 'EMP-GMP-101', 'K. Meenakshi (Lead QA Auditor)', 
          now() - interval '22 days' - interval '2 hours', now() - interval '22 days', 75, 
          'Inlet air PT100 RTD sensor showed slight +0.35°C positive deviation at 60°C operating temperature. Differential pressure transmitter zero was stable.', 
          'Re-zeroed RTD loop transmitter and performed 3-point calibration against dry-block NIST traceable reference thermometer at 40°C, 60°C, and 80°C. Residual error < 0.05°C.', 
          '[]', 
          'PASSED', 'Fluke 9142 Field Metrology Well Calibrator (Traceable ID: NIST-FLK-881)', '2026-11-04', 
          '4d91c78e63b4f1025a7719ce40e8992ba871239f156d68b92476d08127394aa5', 'V. Rajesh (Senior Process Chemist)', 
          'I verify that temperature telemetry calibration was performed and validated per SOP-EQ-054 specifications.'
        )
        ON CONFLICT DO NOTHING;
      `);
    }

    console.log('Schema check & workflow seeding complete.');
  } catch (err) {
    console.error('Migration failed:', err);
  }
}

if (require.main === module) {
  runMigrations().then(() => {
    console.log('Migration finished');
    process.exit(0);
  }).catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = runMigrations;
