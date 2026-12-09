-- ==============================================================================
-- SIP PLATFORM VERSION 2 - COMPLETE SUPABASE DATABASE INITIALIZATION SCRIPT
-- ==============================================================================
-- Run this in the Supabase SQL Editor of your new project.
-- It creates all 23 tables, primary keys, indexes, and baseline master data.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Table: users
CREATE TABLE IF NOT EXISTS "users" (
  "id" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "role" TEXT DEFAULT 'operator'::text,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: projects
CREATE TABLE IF NOT EXISTS "projects" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "product" TEXT,
  "batch_number" TEXT,
  "department" TEXT,
  "line" TEXT,
  "status" TEXT DEFAULT 'Active'::text,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "material_id" VARCHAR(255),
  "material_name" VARCHAR(255),
  "supplier" VARCHAR(255),
  "target_quantity" NUMERIC,
  "actual_quantity" NUMERIC,
  "weight_deviation" NUMERIC,
  "current_stage" VARCHAR(255) DEFAULT 'Raw Material Receipt'::character varying,
  "qc_status" VARCHAR(255) DEFAULT 'In Progress'::character varying,
  "notes" TEXT,
  "workflow_id" VARCHAR(255),
  "custom_stages" JSONB,
  PRIMARY KEY ("id")
);

-- Table: devices
CREATE TABLE IF NOT EXISTS "devices" (
  "device_id" TEXT NOT NULL,
  "api_key" TEXT NOT NULL,
  "name" TEXT,
  "connection_type" TEXT,
  "monitoring_point_id" TEXT,
  "status" TEXT DEFAULT 'active'::text,
  "registered_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "last_seen_at" TIMESTAMP WITH TIME ZONE,
  "model" VARCHAR(255),
  "category" VARCHAR(100) DEFAULT 'Spectroscopy'::character varying,
  "protocol" VARCHAR(100) DEFAULT 'HTTP REST'::character varying,
  "endpoint_url" VARCHAR(500),
  "process_stage" VARCHAR(255),
  "station_id" VARCHAR(255),
  "line_name" VARCHAR(255),
  "captured_parameters" JSONB,
  "sample_rate" VARCHAR(100) DEFAULT '10s'::character varying,
  PRIMARY KEY ("device_id")
);

-- Table: monitoring_points
CREATE TABLE IF NOT EXISTS "monitoring_points" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "location" TEXT,
  "frequency" TEXT,
  "description" TEXT,
  "status" TEXT DEFAULT 'Active'::text,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "project_id" TEXT,
  PRIMARY KEY ("id")
);

-- Table: parameters
CREATE TABLE IF NOT EXISTS "parameters" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "monitoring_point_id" TEXT,
  "instrument" TEXT,
  "unit" TEXT,
  "frequency" TEXT,
  "description" TEXT,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: checkout_conditions
CREATE TABLE IF NOT EXISTS "checkout_conditions" (
  "id" TEXT NOT NULL,
  "parameter" TEXT NOT NULL,
  "monitoring_point_id" TEXT,
  "acceptance" TEXT,
  "warning" TEXT,
  "critical" TEXT,
  "action" TEXT,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "regulatory_rule_id" TEXT,
  PRIMARY KEY ("id")
);

-- Table: regulatory_rules
CREATE TABLE IF NOT EXISTS "regulatory_rules" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "status" TEXT DEFAULT 'Active'::text,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: process_workflows
CREATE TABLE IF NOT EXISTS "process_workflows" (
  "id" VARCHAR(255) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "category" VARCHAR(100) DEFAULT 'Solid Dosage'::character varying,
  "description" TEXT,
  "is_default" BOOLEAN DEFAULT false,
  "stages" JSONB NOT NULL,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: analytical_data
CREATE TABLE IF NOT EXISTS "analytical_data" (
  "id" TEXT NOT NULL,
  "device_id" TEXT,
  "monitoring_point_id" TEXT,
  "reading_type" TEXT,
  "parameter" TEXT,
  "value" TEXT,
  "unit" TEXT,
  "parameters" JSONB,
  "values_data" JSONB,
  "received_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "device_timestamp" TIMESTAMP WITH TIME ZONE,
  "data_type" TEXT DEFAULT 'number'::text,
  "string_value" TEXT,
  "spectrum_data" JSONB,
  "image_path" TEXT,
  "image_url" TEXT,
  "image_analysis" JSONB,
  "project_id" VARCHAR(255),
  "process_stage" VARCHAR(255),
  "stage_step" VARCHAR(255),
  "defect_tags" VARCHAR(255),
  "sample_metadata" TEXT,
  "instrument" VARCHAR(255),
  "result" VARCHAR(50),
  PRIMARY KEY ("id")
);

-- Table: compliance_results
CREATE TABLE IF NOT EXISTS "compliance_results" (
  "id" TEXT NOT NULL,
  "analytical_data_id" TEXT,
  "device_id" TEXT,
  "monitoring_point_id" TEXT,
  "result" TEXT,
  "matched_band" TEXT,
  "parameter" TEXT,
  "measured_value" NUMERIC,
  "acceptance_criteria" TEXT,
  "warning_criteria" TEXT,
  "critical_criteria" TEXT,
  "deviation" JSONB,
  "recommended_action" TEXT,
  "reason" TEXT,
  "evaluated_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: audit_trail
CREATE TABLE IF NOT EXISTS "audit_trail" (
  "id" TEXT NOT NULL,
  "activity" TEXT,
  "module" TEXT,
  "user_name" TEXT,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: reports
CREATE TABLE IF NOT EXISTS "reports" (
  "id" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "integrity" TEXT NOT NULL,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: dispensing_logs
CREATE TABLE IF NOT EXISTS "dispensing_logs" (
  "id" VARCHAR(255) NOT NULL,
  "batch_id" VARCHAR(255),
  "material_id" VARCHAR(255),
  "material_name" VARCHAR(255),
  "lot_number" VARCHAR(255),
  "target_quantity" NUMERIC,
  "actual_quantity" NUMERIC,
  "deviation_percent" NUMERIC,
  "operator_name" VARCHAR(255),
  "status" VARCHAR(50) DEFAULT 'PASS'::character varying,
  "timestamp" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: reference_spectra
CREATE TABLE IF NOT EXISTS "reference_spectra" (
  "id" TEXT NOT NULL,
  "parameter" TEXT NOT NULL,
  "monitoring_point_id" TEXT,
  "variant_name" TEXT NOT NULL,
  "reference_curve" JSONB NOT NULL,
  "is_active" BOOLEAN DEFAULT true,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "label" TEXT,
  PRIMARY KEY ("id")
);

-- Table: reference_colors
CREATE TABLE IF NOT EXISTS "reference_colors" (
  "id" TEXT NOT NULL,
  "parameter" TEXT NOT NULL,
  "monitoring_point_id" TEXT,
  "label" TEXT,
  "r" INTEGER NOT NULL,
  "g" INTEGER NOT NULL,
  "b" INTEGER NOT NULL,
  "is_active" BOOLEAN DEFAULT true,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: maintenance_equipment
CREATE TABLE IF NOT EXISTS "maintenance_equipment" (
  "id" VARCHAR(255) NOT NULL,
  "equipment_tag" VARCHAR(100) NOT NULL,
  "equipment_name" VARCHAR(255) NOT NULL,
  "category" VARCHAR(100) DEFAULT 'NIR / PAT Spectroscopy'::character varying,
  "model" VARCHAR(255),
  "serial_number" VARCHAR(100),
  "manufacturer" VARCHAR(255),
  "stage_assigned" VARCHAR(255) DEFAULT 'Raw Material Receipt'::character varying,
  "location" VARCHAR(255),
  "criticality" VARCHAR(50) DEFAULT 'CRITICAL'::character varying,
  "operational_status" VARCHAR(50) DEFAULT 'OPERATIONAL'::character varying,
  "installation_date" DATE,
  "runtime_hours" NUMERIC DEFAULT 0,
  "last_maintenance_date" DATE,
  "next_maintenance_due" DATE,
  "maintenance_interval_days" INTEGER DEFAULT 30,
  "responsible_engineer" VARCHAR(255),
  "notes" TEXT,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: maintenance_schedules
CREATE TABLE IF NOT EXISTS "maintenance_schedules" (
  "id" VARCHAR(255) NOT NULL,
  "equipment_id" VARCHAR(255),
  "equipment_tag" VARCHAR(100) NOT NULL,
  "equipment_name" VARCHAR(255),
  "title" VARCHAR(255) NOT NULL,
  "task_type" VARCHAR(50) DEFAULT 'PREVENTIVE'::character varying,
  "frequency_type" VARCHAR(50) DEFAULT 'MONTHLY'::character varying,
  "interval_days" INTEGER DEFAULT 30,
  "sop_reference" VARCHAR(100),
  "checklist_items" JSONB,
  "priority" VARCHAR(50) DEFAULT 'HIGH'::character varying,
  "estimated_duration_min" INTEGER DEFAULT 60,
  "assigned_role" VARCHAR(100),
  "assigned_person" VARCHAR(255),
  "last_completed_date" DATE,
  "next_due_date" DATE NOT NULL,
  "status" VARCHAR(50) DEFAULT 'ACTIVE'::character varying,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "assigned_email" VARCHAR(255),
  "alert_sent_due_date" DATE,
  "alert_sent_at" TIMESTAMP WITH TIME ZONE,
  PRIMARY KEY ("id")
);

-- Table: maintenance_history
CREATE TABLE IF NOT EXISTS "maintenance_history" (
  "id" VARCHAR(255) NOT NULL,
  "work_order_number" VARCHAR(100) NOT NULL,
  "schedule_id" VARCHAR(255),
  "equipment_id" VARCHAR(255) NOT NULL,
  "equipment_tag" VARCHAR(100) NOT NULL,
  "equipment_name" VARCHAR(255),
  "task_title" VARCHAR(255) NOT NULL,
  "maintenance_type" VARCHAR(50) NOT NULL,
  "performed_by" VARCHAR(255) NOT NULL,
  "technician_id" VARCHAR(100),
  "qa_witness" VARCHAR(255),
  "start_time" TIMESTAMP WITH TIME ZONE,
  "completed_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "downtime_minutes" INTEGER DEFAULT 45,
  "findings" TEXT,
  "action_taken" TEXT NOT NULL,
  "parts_replaced" JSONB,
  "result_status" VARCHAR(50) DEFAULT 'PASSED'::character varying,
  "recalibration_standard" VARCHAR(255),
  "next_due_date" DATE,
  "digital_signature_hash" VARCHAR(255),
  "signer_identity" VARCHAR(255),
  "signature_intent" VARCHAR(255),
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: equipment_qualification
CREATE TABLE IF NOT EXISTS "equipment_qualification" (
  "id" VARCHAR(255) NOT NULL,
  "equipment_tag" VARCHAR(100) NOT NULL,
  "equipment_name" VARCHAR(255) NOT NULL,
  "stage_assigned" VARCHAR(255),
  "cleanroom_location" VARCHAR(255),
  "qualification_status" VARCHAR(50) DEFAULT 'QUALIFIED'::character varying,
  "iq_status" VARCHAR(50) DEFAULT 'PASSED'::character varying,
  "oq_status" VARCHAR(50) DEFAULT 'PASSED'::character varying,
  "pq_status" VARCHAR(50) DEFAULT 'PASSED'::character varying,
  "last_calibration_date" DATE,
  "next_calibration_date" DATE,
  "calibration_standard" VARCHAR(255),
  "calibration_certificate_id" VARCHAR(100),
  "accuracy_tolerance" VARCHAR(100),
  "status_interlock" BOOLEAN DEFAULT true,
  "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: environmental_monitoring
CREATE TABLE IF NOT EXISTS "environmental_monitoring" (
  "id" VARCHAR(255) NOT NULL,
  "suite_id" VARCHAR(100) NOT NULL,
  "suite_name" VARCHAR(255) NOT NULL,
  "cleanroom_grade" VARCHAR(50) NOT NULL,
  "differential_pressure_pa" NUMERIC NOT NULL,
  "particle_count_05um" NUMERIC NOT NULL,
  "particle_count_50um" NUMERIC NOT NULL,
  "temperature_c" NUMERIC NOT NULL,
  "relative_humidity_pct" NUMERIC NOT NULL,
  "air_changes_per_hr" NUMERIC,
  "status" VARCHAR(50) DEFAULT 'NORMAL'::character varying,
  "recorded_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  PRIMARY KEY ("id")
);

-- Table: personnel_training
CREATE TABLE IF NOT EXISTS "personnel_training" (
  "id" VARCHAR(255) NOT NULL,
  "employee_id" VARCHAR(100) NOT NULL,
  "full_name" VARCHAR(255) NOT NULL,
  "role" VARCHAR(100) NOT NULL,
  "gmp_certification_level" VARCHAR(50) DEFAULT 'GMP-Level-2'::character varying,
  "sop_compliance_score" NUMERIC DEFAULT 98.5,
  "qualified_stages" JSONB NOT NULL,
  "qualification_status" VARCHAR(50) DEFAULT 'CERTIFIED'::character varying,
  "last_training_date" DATE,
  "next_refresher_date" DATE,
  "supervisor_verification" VARCHAR(255),
  PRIMARY KEY ("id")
);

-- Table: cgmp_deviations
CREATE TABLE IF NOT EXISTS "cgmp_deviations" (
  "id" VARCHAR(255) NOT NULL,
  "deviation_number" VARCHAR(100),
  "batch_id" VARCHAR(255),
  "stage_name" VARCHAR(255),
  "title" VARCHAR(255) NOT NULL,
  "classification" VARCHAR(50) DEFAULT 'MAJOR'::character varying,
  "deviation_type" VARCHAR(100) DEFAULT 'OOS'::character varying,
  "parameter_involved" VARCHAR(255),
  "observed_value" VARCHAR(255),
  "limit_specified" VARCHAR(255),
  "root_cause_category" VARCHAR(100),
  "root_cause_details" TEXT,
  "capa_action" TEXT,
  "preventive_action" TEXT,
  "assigned_qa" VARCHAR(255),
  "status" VARCHAR(50) DEFAULT 'OPEN'::character varying,
  "logged_by" VARCHAR(255),
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "closed_at" TIMESTAMP WITH TIME ZONE,
  "qa_signature_hash" VARCHAR(255),
  PRIMARY KEY ("id")
);

-- Table: electronic_signatures
CREATE TABLE IF NOT EXISTS "electronic_signatures" (
  "id" VARCHAR(255) NOT NULL,
  "record_id" VARCHAR(255) NOT NULL,
  "record_type" VARCHAR(100) NOT NULL,
  "signer_name" VARCHAR(255) NOT NULL,
  "signer_role" VARCHAR(100) NOT NULL,
  "signer_id" VARCHAR(100),
  "signature_intent" VARCHAR(255) NOT NULL,
  "timestamp" TIMESTAMP WITH TIME ZONE DEFAULT now(),
  "sha256_hash" VARCHAR(255) NOT NULL,
  "verification_status" VARCHAR(50) DEFAULT 'VALID'::character varying,
  PRIMARY KEY ("id")
);

-- ==============================================================================
-- SEED BASELINE MASTER DATA (Users, Rules, Workflows, Devices, Maintenance)
-- ==============================================================================

-- Seed data for users (2 records)
INSERT INTO "users" ("id", "username", "password_hash", "role", "created_at") VALUES ('id-6fvqw98q-1784178967785', 'admin', '$2b$10$70OhMXsyyuZXW/tzOaNhVOvS/2pa1n0MCB69gUuAsGLnpJtMi8hWC', 'admin', '"2026-07-16T05:16:07.811Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "users" ("id", "username", "password_hash", "role", "created_at") VALUES ('id-9eyzrsu7-1784179024875', 'Admin', '$2b$10$BojMWtzTFX1/89QqhrlSA.PyreIJgshkJ5G.leSS1OIAsxf8LkcTe', 'admin', '"2026-07-16T05:17:04.898Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for regulatory_rules (6 records)
INSERT INTO "regulatory_rules" ("id", "name", "description", "status", "created_at") VALUES ('rule-fda-21cfr', 'FDA 21 CFR Part 11', 'Electronic records and signatures compliance.', 'Active', '"2026-07-15T05:43:57.334Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "regulatory_rules" ("id", "name", "description", "status", "created_at") VALUES ('rule-gmp', 'GMP', 'Good Manufacturing Practices framework.', 'Active', '"2026-07-15T05:43:57.334Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "regulatory_rules" ("id", "name", "description", "status", "created_at") VALUES ('rule-ich-q8', 'ICH Q8', 'Pharmaceutical development guidelines.', 'Active', '"2026-07-15T05:43:57.334Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "regulatory_rules" ("id", "name", "description", "status", "created_at") VALUES ('rule-ich-q9', 'ICH Q9', 'Quality risk management guidance.', 'Active', '"2026-07-15T05:43:57.334Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "regulatory_rules" ("id", "name", "description", "status", "created_at") VALUES ('rule-ich-q10', 'ICH Q10', 'Pharmaceutical quality system guidance.', 'Active', '"2026-07-15T05:43:57.334Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "regulatory_rules" ("id", "name", "description", "status", "created_at") VALUES ('rule-sop', 'SOP', 'Standard operating procedures.', 'Active', '"2026-07-15T05:43:57.334Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for process_workflows (4 records)
INSERT INTO "process_workflows" ("id", "name", "category", "description", "is_default", "stages", "created_at") VALUES ('wf-tablet-8step', 'Standard 8-Step Tablet Manufacturing (USP)', 'Solid Dosage Tablets', 'Comprehensive 8-stage solid dosage tablet manufacturing with in-line NIR spectroscopy, torque curve monitoring, LOD moisture tracking, and 360° AI tablet vision inspection.', true, '[{"id":1,"sub":"Spectroscopy & AI","icon":"🔬","name":"Raw Material Receipt","label":"1. Raw Material ID","device":"InGaAs NIR Fiber Spectrometer (PAT-01)","parameters":["NIR Spectral Identity (R)","Residual Moisture (LOD)","Container Barcode Reconciliation"]},{"id":2,"sub":"Gravimetric Weighing","icon":"⚖️","name":"Dispensing","label":"2. Dispensing","device":"Certified Dual Load Cell Balance (WT-02)","parameters":["Dispense Weight Tolerance","Actual Weighed Quantity","Cleanroom Relative Humidity","Cleanroom Temperature"]},{"id":3,"sub":"Dry Mixing & PAT","icon":"🔄","name":"Blending","label":"3. Pre-Blending","device":"NIR Stratified Blend Probe (PAT-03)","parameters":["Blend Uniformity RSD","Homogeneity Index","Blender Speed","Mixing Duration"]},{"id":4,"sub":"Torque & Binder","icon":"🧪","name":"Granulation","label":"4. Wet Granulation","device":"High-Shear Torque & Rheology Sensor (GRAN-04)","parameters":["Impeller Torque Peak","Wet Mass Consistency","Binder Spray Rate","Atomization Air Pressure"]},{"id":5,"sub":"Moisture LOD & Temp","icon":"💨","name":"Drying","label":"5. Fluid Bed Drying","device":"Fluid Bed In-Situ NIR & Thermal RTD (FBD-05)","parameters":["Loss on Drying (LOD)","Inlet Air Temperature","Outlet Air Temperature","Fluidization Airflow Velocity"]},{"id":6,"sub":"Lubrication & RSD","icon":"🌀","name":"Final Blending","label":"6. Final Blending","device":"Lubricant Coating Spectrophotometer (LUB-06)","parameters":["Lubrication Blend RSD","Lubricant Coating Index","Rotational Speed","Blending Duration"]},{"id":7,"sub":"Force & Hardness","icon":"💊","name":"Compression","label":"7. Tablet Press","device":"Rotary Press Piezoelectric Sensor (PRS-07)","parameters":["Main Compression Force","Tablet Hardness","Tablet Individual Weight","Friability"]},{"id":8,"sub":"Vision & QA Release","icon":"🏆","name":"Final QC","label":"8. Final Inspection","device":"360° AI High-Speed Optical Camera & HPLC (QC-08)","parameters":["Active Assay","Dissolution at 30 min","Visual Defect Rate","Batch Quality Score"]}]', '"2026-09-16T05:29:58.890Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "process_workflows" ("id", "name", "category", "description", "is_default", "stages", "created_at") VALUES ('wf-liquid-4step', '4-Step Liquid Oral Suspension (Syrup)', 'Liquid Dosage', '4-stage oral liquid syrup production covering raw material spectral assay, automated sugar vehicle dissolution, high-shear homogenization, and sterile in-line filling.', false, '[{"id":1,"sub":"NIR & Refractometer","icon":"🔬","name":"Raw Material Verification","label":"1. Material Assay","device":"Portable NIR & Digital Refractometer (LIQ-01)","parameters":["Active API Assay %","Vehicle Specific Gravity","Raw Material Barcode Match"]},{"id":2,"sub":"Brix & Heated Agitation","icon":"🍯","name":"Sugar Dissolution","label":"2. Vehicle Prep","device":"Jacketed Vessel RTD & Digital Brix Meter (LIQ-02)","parameters":["Brix Sugar Content (°Bx)","Vessel Temperature (°C)","Agitator Speed (RPM)","pH Level"]},{"id":3,"sub":"Viscosity & Particle Size","icon":"🌀","name":"Homogenization","label":"3. Homogenization","device":"In-Line Rotational Viscometer (LIQ-03)","parameters":["Dynamic Viscosity (cP)","Homogenizer Pressure (bar)","Suspension Uniformity %","Batch Temperature (°C)"]},{"id":4,"sub":"Volume & Optical Check","icon":"🧪","name":"Filling & Release","label":"4. Sterile Filling & QC","device":"High-Speed Optical Level & Seal Inspector (LIQ-04)","parameters":["Fill Volume Accuracy (mL)","Particulate Defect Rate %","Torque Capper Force (Nm)","Microbial Quality Gate"]}]', '"2026-09-16T05:29:58.923Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "process_workflows" ("id", "name", "category", "description", "is_default", "stages", "created_at") VALUES ('wf-capsule-5step', '5-Step Hard Gelatin Capsule Filling', 'Solid Dosage Capsules', '5-stage hard capsule manufacturing workflow with raw material spectroscopy, micro-dispensing, tumbler powder blending, automatic capsule tamping, and weight variation control.', false, '[{"id":1,"sub":"Spectroscopy","icon":"🔬","name":"Raw Material Testing","label":"1. Raw Material ID","device":"FT-NIR InGaAs Spectrometer (CAP-01)","parameters":["API Spectral Identity (R)","Moisture LOD %","Container Barcode Status"]},{"id":2,"sub":"Micro-Weighing","icon":"⚖️","name":"Precision Dispensing","label":"2. Dispensing","device":"Analytical Micro-Balance (CAP-02)","parameters":["Dispense Target Deviation %","Active Powder Weight (kg)","Cleanroom Temp (°C)","Cleanroom RH %"]},{"id":3,"sub":"Uniformity Index","icon":"🔄","name":"Powder Blending","label":"3. Blending","device":"V-Blender Optical Tachometer & PAT (CAP-03)","parameters":["Blend Homogeneity %","Blend RSD %","Blender Speed (RPM)","Cycle Time (min)"]},{"id":4,"sub":"Dosing Pin Force","icon":"💊","name":"Encapsulation & Tamping","label":"4. Capsule Tamping","device":"Encapsulator Tamping Pin Load Cell (CAP-04)","parameters":["Tamping Force (N)","Filling Speed (caps/hr)","Powder Bed Depth (mm)","Lock Length (mm)"]},{"id":5,"sub":"Checkweigher & Vision","icon":"🏆","name":"Weight & Polish QC","label":"5. Final Inspection","device":"Automatic Checkweigher & Vision System (CAP-05)","parameters":["Individual Weight Deviation %","Defective Capsule Rate %","Disintegration Time (min)","QA Release Disposition"]}]', '"2026-09-16T05:29:58.951Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "process_workflows" ("id", "name", "category", "description", "is_default", "stages", "created_at") VALUES ('wf-ointment-3step', '3-Step Semisolid Topical Ointment', 'Semisolid Dosage', '3-stage topical cream/ointment formulation covering raw material phase testing, heated vacuum emulsification, and sterile de-aeration & tube packaging.', false, '[{"id":1,"sub":"Spectroscopy & Melting Point","icon":"🔬","name":"Phase Material ID","label":"1. Phase Testing","device":"NIR & Digital Melting Point Apparatus (ONT-01)","parameters":["Oil Phase Purity %","Water Phase Conductivity (µS)","Active Drug Assay %"]},{"id":2,"sub":"Shear & Temperature","icon":"🧴","name":"Emulsification","label":"2. Vacuum Emulsification","device":"Vacuum Emulsifier Homogenizer Probe (ONT-02)","parameters":["Emulsion Viscosity (cP)","Batch Core Temp (°C)","Vacuum Level (bar)","Homogenizer RPM"]},{"id":3,"sub":"Weight & Crimp Integrity","icon":"🏆","name":"Tube Filling & QC","label":"3. Packaging & Release","device":"Automated Tube Filler & Ultrasonic Sealer (ONT-03)","parameters":["Net Fill Weight (g)","Tube Crimp Integrity %","Extrudability Force (N)","QA Release Score"]}]', '"2026-09-16T05:29:58.994Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for devices (12 records)
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('id-11ifdn9h-1784173538536', 'id-hl276jff-1784173538537', 'ESP32-Trial-1', 'HTTP REST', NULL, 'active', '"2026-07-16T03:45:39.448Z"', '"2026-09-17T17:50:46.919Z"', 'In-Line Sensor Unit', 'NIR Spectroscopy', 'HTTP REST', 'http://localhost:3000', 'Raw Material Receipt', 'STATION-01', NULL, '[{"name":"NIR Spectral Identity (R)","spec":"0.98 - 1.00","unit":"Pearson R","dataType":"Float"},{"name":"Residual Moisture (LOD)","spec":"< 2.0%","unit":"%","dataType":"Float"},{"name":"Container Barcode Reconciliation","spec":"Exact Match","unit":"ID","dataType":"Float"}]', '10s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('PAT-NIR-01', 'key-pat-nir-01-prod', 'InGaAs FT-NIR Fiber Spectrometer', 'HTTP REST', NULL, 'active', '"2026-09-17T14:33:54.764Z"', '"2026-10-06T09:40:12.832Z"', 'Brimrose Luminar 5030 InGaAs Core', 'NIR Spectroscopy', 'HTTP REST (JSON)', 'http://192.168.1.101:8080/api/nir', 'Raw Material Receipt', 'STATION-01 (RM Receipt Suite)', 'Line 1 (Granulation)', '[{"name":"NIR Spectral Identity (R)","unit":"Pearson R","target":0.995,"maxSpec":1,"minSpec":0.98,"dataType":"Spectrum","description":"FT-NIR Correlation Match vs Reference"},{"name":"Residual Moisture (LOD)","unit":"%","target":1.25,"maxSpec":2,"minSpec":0.5,"dataType":"Float","description":"Halogen In-Situ Moisture LOD"},{"name":"Container Barcode Reconciliation","unit":"ID","dataType":"Barcode","description":"2D DataMatrix Verification"}]', '5s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('id-p865rw60-1785486918245', 'id-vz2rjtm3-1785486918245', 'ESP32', 'USB', 'id-ww2a1hup-1785486889623', 'active', '"2026-07-31T08:35:18.646Z"', '"2026-09-17T17:50:47.939Z"', NULL, 'Spectroscopy', 'HTTP REST', NULL, NULL, NULL, NULL, NULL, '10s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('TEST-NIR-BLEND-99', 'key-id-8i742q4s-1789663528438', 'Advanced NIR Blender Core', 'HTTP REST', NULL, 'active', '"2026-09-17T16:45:31.511Z"', '"2026-10-06T09:40:32.341Z"', 'Brimrose 5030 Blend Pro', 'NIR Spectroscopy', 'HTTP REST', NULL, 'Blending', 'STATION-03 (V-Blender Suite)', 'Line 1', '[{"name":"API Blend Uniformity %","spec":"98 - 102%","unit":"%"},{"name":"Bulk Density RSD","spec":"< 3.0%","unit":"% RSD"}]', '10s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('PAT-3C26-01', 'key-id-5kz2ukid-1791444123904', 'nir esp', 'HTTP REST', NULL, 'active', '"2026-10-08T07:22:04.664Z"', '"2026-10-08T07:22:04.664Z"', 'doioj', 'NIR Spectroscopy', 'HTTP REST', 'http://localhost:3000', 'Dispensing', 'STATION-01', 'Line 1', '[{"name":"Dispense Weight Tolerance","spec":"±1.0%","unit":"% Dev","dataType":"Float"},{"name":"Actual Weighed Quantity","spec":"50.0 kg Target","unit":"kg","dataType":"Float"},{"name":"Cleanroom Relative Humidity","spec":"40 - 45%","unit":"% RH","dataType":"Float"},{"name":"Cleanroom Temperature","spec":"20 - 24 °C","unit":"°C","dataType":"Float"}]', '10s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('SCALE-WT-02', 'key-scale-wt-02-prod', 'Certified Dual Load Cell Balance', 'RS485', NULL, 'active', '"2026-09-17T14:33:54.845Z"', '"2026-10-06T09:40:22.334Z"', 'Mettler Toledo PBK989 High-Precision Load Cell', 'Gravimetric / Load Cell', 'Modbus TCP / RS485', '192.168.1.102:502 (Node 02)', 'Dispensing', 'STATION-02 (Dispensing Weighing Booth)', 'Line 1 (Granulation)', '[{"name":"Dispense Weight Tolerance","unit":"% Dev","target":0,"maxSpec":1,"minSpec":-1,"dataType":"Float","description":"Deviation from Formulated Target"},{"name":"Actual Weighed Quantity","unit":"kg","target":50,"dataType":"Float","description":"Gravimetric Dispensed Weight"},{"name":"Cleanroom Relative Humidity","unit":"% RH","target":45,"maxSpec":50,"minSpec":35,"dataType":"Float","description":"Vaisala RH Transmitter"},{"name":"Cleanroom Temperature","unit":"°C","target":21.5,"maxSpec":24,"minSpec":19,"dataType":"Float","description":"Cleanroom RTD Probe"}]', '1s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('PAT-BLEND-03', 'key-pat-blend-03-prod', 'Stratified NIR Pre-Blending Probe', 'HTTP REST', NULL, 'active', '"2026-09-17T14:33:54.910Z"', '"2026-10-06T09:40:32.341Z"', 'Viavi MicroNIR PAT-U In-Situ Probe', 'NIR Spectroscopy', 'HTTP REST (JSON)', 'http://192.168.1.103:8080/api/blend', 'Blending', 'STATION-03 (V-Blender Suite)', 'Line 1 (Granulation)', '[{"name":"Blend Uniformity RSD","unit":"% RSD","target":2.1,"maxSpec":5,"minSpec":0,"dataType":"Float","description":"Relative Standard Deviation (RSD)"},{"name":"Homogeneity Index","unit":"%","target":99.2,"maxSpec":100,"minSpec":95,"dataType":"Float","description":"API Blend Uniformity"},{"name":"Blender Speed","unit":"RPM","target":20,"maxSpec":25,"minSpec":15,"dataType":"Integer","description":"Optical Tachometer"},{"name":"Mixing Duration","unit":"min","target":15,"maxSpec":20,"minSpec":10,"dataType":"Float","description":"Cumulative Blender Cycle Time"}]', '2s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('FBD-NIR-05', 'key-fbd-nir-05-prod', 'Fluid Bed In-Situ NIR & Thermal RTD', 'HTTP REST', NULL, 'active', '"2026-09-17T14:33:55.074Z"', '"2026-10-06T09:40:53.915Z"', 'GEA Multi-Point Fluid Bed Fiber Probe', 'Thermal & Moisture', 'HTTP REST (JSON)', 'http://192.168.1.105:8080/api/fbd', 'Drying', 'STATION-05 (Fluid Bed Dryer FBD-01)', 'Line 1 (Granulation)', '[{"name":"Loss on Drying (LOD)","unit":"%","target":1.8,"maxSpec":2.5,"minSpec":1,"dataType":"Float","description":"Fluid Bed Granule Residual Moisture"},{"name":"Inlet Air Temperature","unit":"°C","target":60,"maxSpec":65,"minSpec":55,"dataType":"Float","description":"Inlet Heating RTD Pt100"},{"name":"Outlet Air Temperature","unit":"°C","target":41,"maxSpec":44,"minSpec":38,"dataType":"Float","description":"Exhaust Air Thermocouple"},{"name":"Fluidization Airflow Velocity","unit":"m/s","target":2.8,"maxSpec":3.2,"minSpec":2.2,"dataType":"Float","description":"Hot Wire Anemometer"}]', '5s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('LUB-SPEC-06', 'key-lub-spec-06-prod', 'Lubricant Coating Spectrophotometer', 'HTTP REST', NULL, 'active', '"2026-09-17T14:33:55.144Z"', '"2026-10-06T09:41:02.774Z"', 'FOSS InGaAs Diffuse Reflectance Sensor', 'NIR Spectroscopy', 'HTTP REST (JSON)', 'http://192.168.1.106:8080/api/lub', 'Final Blending', 'STATION-06 (Final Cone Blender)', 'Line 1 (Granulation)', '[{"name":"Lubrication Blend RSD","unit":"% RSD","target":1.8,"maxSpec":4,"minSpec":0,"dataType":"Float","description":"Magnesium Stearate Coating Uniformity"},{"name":"Lubricant Coating Index","unit":"%","target":98.6,"maxSpec":100,"minSpec":96,"dataType":"Float","description":"Surface Hydrophobic Uniformity"},{"name":"Rotational Speed","unit":"RPM","target":14,"maxSpec":18,"minSpec":10,"dataType":"Integer","description":"Blender Tachometer"},{"name":"Blending Duration","unit":"min","target":5,"maxSpec":8,"minSpec":4,"dataType":"Float","description":"Lubrication Timing Window"}]', '5s') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('PRS-PIEZO-07', 'key-prs-piezo-07-prod', 'Rotary Press Piezoelectric Sensor', 'Modbus TCP', NULL, 'active', '"2026-09-17T14:33:55.204Z"', '"2026-10-06T09:39:52.303Z"', 'Fette Compacting Piezo Load Cell & IPC Multi-Check', 'Piezoelectric / Force', 'Modbus TCP / Ethernet', '192.168.1.107:502', 'Compression', 'STATION-07 (Rotary Tablet Press Suite)', 'Line 1 (Granulation)', '[{"name":"Main Compression Force","unit":"kN","target":18.5,"maxSpec":22,"minSpec":15,"dataType":"Float","description":"Punch Compression Force"},{"name":"Tablet Hardness","unit":"kp / N","target":11.2,"maxSpec":14,"minSpec":8,"dataType":"Float","description":"In-Process Tablet Hardness Tester"},{"name":"Tablet Individual Weight","unit":"mg","target":500,"maxSpec":515,"minSpec":485,"dataType":"Float","description":"High-Speed Automated Checkweigher"},{"name":"Friability","unit":"%","target":0.22,"maxSpec":0.8,"minSpec":0,"dataType":"Float","description":"USP Tablet Friability Tester"}]', '100ms') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('QC-OPT-08', 'key-qc-opt-08-prod', '360° AI High-Speed Optical Vision & HPLC', 'HTTP REST', NULL, 'active', '"2026-09-17T14:33:55.274Z"', '"2026-10-06T09:40:02.297Z"', 'Cognex In-Sight 3D AI Camera & In-Line HPLC', 'Vision Camera & HPLC', 'HTTP REST / Vision Stream', 'http://192.168.1.108:8080/api/vision', 'Final QC', 'STATION-08 (Inspection & Release QA)', 'Line 1 (Granulation)', '[{"name":"Active Assay","unit":"% Label Claim","target":99.8,"maxSpec":102,"minSpec":98,"dataType":"Float","description":"In-Line HPLC API Concentration"},{"name":"Dissolution at 30 min","unit":"% Q","target":92.4,"maxSpec":100,"minSpec":80,"dataType":"Float","description":"Automated UV Dissolution"},{"name":"Visual Defect Rate","unit":"% Defective","target":0,"maxSpec":0.1,"minSpec":0,"dataType":"Float","description":"360° Vision AI Surface Defect Detection"},{"name":"Batch Quality Score","unit":"Score / 100","target":98,"maxSpec":100,"minSpec":90,"dataType":"Integer","description":"21 CFR Part 11 Automated Holistic Quality Index"}]', '100ms') ON CONFLICT ("device_id") DO NOTHING;
INSERT INTO "devices" ("device_id", "api_key", "name", "connection_type", "monitoring_point_id", "status", "registered_at", "last_seen_at", "model", "category", "protocol", "endpoint_url", "process_stage", "station_id", "line_name", "captured_parameters", "sample_rate") VALUES ('GRAN-TORQ-04', 'key-gran-torq-04-prod', 'High-Shear Torque & Rheology Transducer', 'Modbus TCP', NULL, 'active', '"2026-09-17T14:33:54.994Z"', '"2026-10-06T09:40:42.349Z"', 'Glatt VG-65 In-Line Motor Torque Sensor', 'Torque / Rheology', 'Modbus TCP (Port 502)', '192.168.1.104:502', 'Granulation', 'STATION-04 (High-Shear Granulator)', 'Line 1 (Granulation)', '[{"name":"Impeller Torque Peak","unit":"Nm","target":15.2,"maxSpec":18,"minSpec":12,"dataType":"Float","description":"End-point Granulation Rheology Curve"},{"name":"Wet Mass Consistency","unit":"mN·m","target":94.5,"maxSpec":100,"minSpec":85,"dataType":"Float","description":"Impeller Power Consumption"},{"name":"Binder Spray Rate","unit":"g/min","target":50,"maxSpec":55,"minSpec":45,"dataType":"Float","description":"Peristaltic Pump Flow Rate"},{"name":"Atomization Air Pressure","unit":"bar","target":2.1,"maxSpec":2.4,"minSpec":1.8,"dataType":"Float","description":"Spray Nozzle Atomization Air"}]', '500ms') ON CONFLICT ("device_id") DO NOTHING;

-- Seed data for monitoring_points (4 records)
INSERT INTO "monitoring_points" ("id", "name", "location", "frequency", "description", "status", "created_at", "project_id") VALUES ('id-iub3pa8y-1784173570079', 'Raw Material Inspection', 'Warehouse A', '30 min', 'Initial material quality check via NIR/Raman before production', 'Active', '"2026-07-16T03:46:11.216Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "monitoring_points" ("id", "name", "location", "frequency", "description", "status", "created_at", "project_id") VALUES ('id-614un6or-1784173587531', 'Compression Stage', 'Line 1', '5 min', 'Tablet hardness, moisture, and particle consistency check', 'Active', '"2026-07-16T03:46:27.627Z"', 'id-lb15d80u-1785249626427') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "monitoring_points" ("id", "name", "location", "frequency", "description", "status", "created_at", "project_id") VALUES ('id-zbssbnk9-1785416512811', 'drying', 'Line 5', '15  min', 'Process: Tablets', 'Active', '"2026-07-30T13:01:53.215Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "monitoring_points" ("id", "name", "location", "frequency", "description", "status", "created_at", "project_id") VALUES ('id-xejo7o5r-1784173579941', 'Blending Stage', 'Line 1', '20 min', 'Blend uniformity verification via spectral similarity', 'Active', '"2026-07-16T03:46:19.985Z"', 'id-21fxmo10-1785486872197') ON CONFLICT ("id") DO NOTHING;

-- Seed data for parameters (5 records)
INSERT INTO "parameters" ("id", "name", "monitoring_point_id", "instrument", "unit", "frequency", "description", "created_at") VALUES ('id-a0pw20xg-1784173677129', 'NIR Absorbance', 'id-iub3pa8y-1784173570079', 'NIR Analyzer', 'AU', '30 sec', 'Near-infrared absorption check on incoming raw material', '"2026-07-16T03:48:01.408Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "parameters" ("id", "name", "monitoring_point_id", "instrument", "unit", "frequency", "description", "created_at") VALUES ('id-4j8y8bjh-1784173689983', 'Raman Spectral Similarity', 'id-xejo7o5r-1784173579941', 'Raman Spectrometer', '%', '20 sec', 'Spectral similarity score for blend uniformity', '"2026-07-16T03:48:10.130Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "parameters" ("id", "name", "monitoring_point_id", "instrument", "unit", "frequency", "description", "created_at") VALUES ('id-zn2j7y4b-1784173698036', 'Moisture Content', 'id-614un6or-1784173587531', 'Karl Fischer Titrator', '%', '60 sec', 'Water content check before tablet compression', '"2026-07-16T03:48:18.089Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "parameters" ("id", "name", "monitoring_point_id", "instrument", "unit", "frequency", "description", "created_at") VALUES ('id-80eljssh-1784173704896', 'Particle Size', 'id-614un6or-1784173587531', 'Laser Diffraction', '�m', '120 sec', 'Mean particle diameter for compression consistency', '"2026-07-16T03:48:24.948Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "parameters" ("id", "name", "monitoring_point_id", "instrument", "unit", "frequency", "description", "created_at") VALUES ('id-bun1yd6c-1785400974339', 'moisture content', NULL, 'NIR', '-', '20 sec', '', '"2026-07-30T08:42:54.762Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for checkout_conditions (6 records)
INSERT INTO "checkout_conditions" ("id", "parameter", "monitoring_point_id", "acceptance", "warning", "critical", "action", "created_at", "regulatory_rule_id") VALUES ('id-ouo1usl1-1784173640186', 'NIR Absorbance', 'id-iub3pa8y-1784173570079', '0.8-1.2', '0.6-0.79', '<0.6', 'Reject incoming raw material batch', '"2026-07-16T03:47:20.869Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "checkout_conditions" ("id", "parameter", "monitoring_point_id", "acceptance", "warning", "critical", "action", "created_at", "regulatory_rule_id") VALUES ('id-oxtm7fnp-1784173649191', 'Raman Spectral Similarity', 'id-xejo7o5r-1784173579941', '85-100', '70-84', '<70', 'Extend blending time, re-sample', '"2026-07-16T03:47:29.237Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "checkout_conditions" ("id", "parameter", "monitoring_point_id", "acceptance", "warning", "critical", "action", "created_at", "regulatory_rule_id") VALUES ('id-t0ua1an4-1784173658077', 'Moisture Content', 'id-614un6or-1784173587531', '2-4', '4-5', '>5', 'Adjust compression force / re-dry granules', '"2026-07-16T03:47:38.132Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "checkout_conditions" ("id", "parameter", "monitoring_point_id", "acceptance", "warning", "critical", "action", "created_at", "regulatory_rule_id") VALUES ('id-dme8ulxr-1784173664822', 'Particle Size', 'id-614un6or-1784173587531', '50-150', '30-49', '<30', 'Adjust granulation/milling before compression', '"2026-07-16T03:47:44.920Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "checkout_conditions" ("id", "parameter", "monitoring_point_id", "acceptance", "warning", "critical", "action", "created_at", "regulatory_rule_id") VALUES ('id-16snjtlf-1785301062032', 'test_parameter', NULL, '>=90', '70-90', '<70', '', '"2026-07-29T04:57:42.438Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "checkout_conditions" ("id", "parameter", "monitoring_point_id", "acceptance", "warning", "critical", "action", "created_at", "regulatory_rule_id") VALUES ('id-j0yh8hl9-1786603669601', 'test_parameter', NULL, '>=90', '70-90', '<70', '', '"2026-08-13T06:47:50.001Z"', 'rule-fda-21cfr') ON CONFLICT ("id") DO NOTHING;

-- Seed data for reference_spectra (2 records)
INSERT INTO "reference_spectra" ("id", "parameter", "monitoring_point_id", "variant_name", "reference_curve", "is_active", "created_at", "label") VALUES ('id-hmutglp4-1784716491646', 'test_parameter', NULL, 'ref_A', '{"xValues":[400,450,500,550,600],"yValues":[0.1,0.3,0.8,0.4,0.1]}', true, '"2026-07-22T10:34:52.254Z"', NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "reference_spectra" ("id", "parameter", "monitoring_point_id", "variant_name", "reference_curve", "is_active", "created_at", "label") VALUES ('id-pm3g35je-1784716496356', 'test_parameter', NULL, 'ref_A', '{"xValues":[400,450,500,550,600],"yValues":[0.1,0.3,0.8,0.4,0.1]}', true, '"2026-07-22T10:34:56.382Z"', NULL) ON CONFLICT ("id") DO NOTHING;

-- Seed data for reference_colors (1 records)
INSERT INTO "reference_colors" ("id", "parameter", "monitoring_point_id", "label", "r", "g", "b", "is_active", "created_at") VALUES ('id-g4ryojsa-1786447987718', 'drone', NULL, NULL, 157, 11, 11, true, '"2026-08-11T11:33:08.123Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for maintenance_equipment (3 records)
INSERT INTO "maintenance_equipment" ("id", "equipment_tag", "equipment_name", "category", "model", "serial_number", "manufacturer", "stage_assigned", "location", "criticality", "operational_status", "installation_date", "runtime_hours", "last_maintenance_date", "next_maintenance_due", "maintenance_interval_days", "responsible_engineer", "notes", "created_at", "updated_at") VALUES ('meq-01', 'PAT-NIR-01', 'InGaAs FT-NIR Fiber Spectrometer', 'NIR / PAT Spectroscopy', 'Brimrose Luminar 5030 InGaAs Core', 'SN-NIR-8821', 'Brimrose Corp', 'Raw Material Receipt', 'Sampling Room ISO 7 / Suite A', 'CRITICAL', 'OPERATIONAL', '"2024-03-14T18:30:00.000Z"', '1420', '"2026-09-14T18:30:00.000Z"', '"2026-10-14T18:30:00.000Z"', 30, 'R. Venkatesh (Senior Instrumentation Tech)', 'Primary raw material identification and chemical verification unit.', '"2026-10-16T06:09:38.157Z"', '"2026-10-16T06:09:38.157Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "maintenance_equipment" ("id", "equipment_tag", "equipment_name", "category", "model", "serial_number", "manufacturer", "stage_assigned", "location", "criticality", "operational_status", "installation_date", "runtime_hours", "last_maintenance_date", "next_maintenance_due", "maintenance_interval_days", "responsible_engineer", "notes", "created_at", "updated_at") VALUES ('meq-02', 'BAL-WT-02', 'Certified Dual-Range Analytical Balance', 'Analytical & Weighing', 'Mettler Toledo XPE205', 'SN-BAL-4410', 'Mettler Toledo', 'Dispensing', 'Dispensing Suite ISO 7 / Suite B', 'CRITICAL', 'OPERATIONAL', '"2024-01-09T18:30:00.000Z"', '2180', '"2026-10-01T18:30:00.000Z"', '"2026-10-21T18:30:00.000Z"', 14, 'M. Anitha (QA Officer)', 'High-precision active pharmaceutical ingredient dispensing balance.', '"2026-10-16T06:09:38.157Z"', '"2026-10-16T06:09:38.157Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "maintenance_equipment" ("id", "equipment_tag", "equipment_name", "category", "model", "serial_number", "manufacturer", "stage_assigned", "location", "criticality", "operational_status", "installation_date", "runtime_hours", "last_maintenance_date", "next_maintenance_due", "maintenance_interval_days", "responsible_engineer", "notes", "created_at", "updated_at") VALUES ('meq-07', 'PRS-TAB-07', 'Rotary Tablet Press Force & Depth Transducer Station', 'Compression & Tableting', 'Korsch XL 100 Pro Rotary', 'SN-PRS-5520', 'Korsch AG', 'Compression', 'Compression Suite ISO 7 / Suite E', 'CRITICAL', 'IN_MAINTENANCE', '"2023-09-11T18:30:00.000Z"', '6420', '"2026-09-30T18:30:00.000Z"', '"2026-10-17T18:30:00.000Z"', 14, 'K. Selvam (Lead Mechanical Specialist)', 'High-speed rotary press with multi-tooling stations and piezoelectric load cells.', '"2026-10-16T06:09:38.157Z"', '"2026-10-16T06:09:38.157Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for maintenance_schedules (3 records)
INSERT INTO "maintenance_schedules" ("id", "equipment_id", "equipment_tag", "equipment_name", "title", "task_type", "frequency_type", "interval_days", "sop_reference", "checklist_items", "priority", "estimated_duration_min", "assigned_role", "assigned_person", "last_completed_date", "next_due_date", "status", "created_at", "updated_at", "assigned_email", "alert_sent_due_date", "alert_sent_at") VALUES ('sch-02', 'meq-07', 'PRS-TAB-07', 'Rotary Tablet Press Force & Depth Transducer Station', 'Bi-Weekly Punch & Die Clearance, Cam Track Lubrication & Load Cell Verification', 'PREVENTIVE', 'BI_WEEKLY', 14, 'SOP-EQ-072', '[{"done":false,"task":"Inspect upper and lower punch tips for pitting, burrs or wear"},{"done":false,"task":"Verify die bore diameter with calibrated plug gauge"},{"done":false,"task":"Lubricate main compression roller bearings with food-grade H1 grease"},{"done":false,"task":"Perform 10kN static load cell verification against reference transducer"},{"done":false,"task":"Test emergency stop and safety interlock response (< 0.2s)"}]', 'HIGH', 90, 'Lead Mechanical Specialist', 'K. Selvam (Lead Mechanical Specialist)', '"2026-09-30T18:30:00.000Z"', '"2026-10-17T18:30:00.000Z"', 'ACTIVE', '"2026-10-16T06:09:38.267Z"', '"2026-10-16T06:09:38.267Z"', 'vnsdnandhini@gmail.com', NULL, NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "maintenance_schedules" ("id", "equipment_id", "equipment_tag", "equipment_name", "title", "task_type", "frequency_type", "interval_days", "sop_reference", "checklist_items", "priority", "estimated_duration_min", "assigned_role", "assigned_person", "last_completed_date", "next_due_date", "status", "created_at", "updated_at", "assigned_email", "alert_sent_due_date", "alert_sent_at") VALUES ('sch-07', 'meq-01', 'PAT-NIR-01', 'InGaAs FT-NIR Fiber Spectrometer', 'Monthly Polystyrene Wavelength Standard Calibration & Photometric Drift Verification', 'CALIBRATION', 'MONTHLY', 30, 'SOP-PAT-014', '[{"done":false,"task":"Verify spectrometer detector cooler temperature (-20°C ± 0.5°C)"},{"done":false,"task":"Acquire NIST traceable Polystyrene SRM 1921b reference spectrum"},{"done":false,"task":"Verify peak wavelength accuracy within ± 1 nm per USP <1119>"},{"done":false,"task":"Run 100% reflectance baseline drift test over 15 minutes"}]', 'CRITICAL', 45, 'Instrumentation Specialist', 'R. Venkatesh (Senior Instrumentation Tech)', '"2026-09-14T18:30:00.000Z"', '"2026-10-14T18:30:00.000Z"', 'ACTIVE', '"2026-10-16T06:09:38.267Z"', '"2026-10-16T06:09:38.267Z"', 'vnsdnandhini@gmail.com', NULL, NULL) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "maintenance_schedules" ("id", "equipment_id", "equipment_tag", "equipment_name", "title", "task_type", "frequency_type", "interval_days", "sop_reference", "checklist_items", "priority", "estimated_duration_min", "assigned_role", "assigned_person", "last_completed_date", "next_due_date", "status", "created_at", "updated_at", "assigned_email", "alert_sent_due_date", "alert_sent_at") VALUES ('sch-03', 'meq-02', 'BAL-WT-02', 'Certified Dual-Range Analytical Balance', 'Fortnightly Linearity, Repeatability & Corner Load Eccentricity Verification', 'CALIBRATION', 'BI_WEEKLY', 14, 'SOP-QC-015', '[{"done":false,"task":"Verify balance level bubble and adjust leveling feet if needed"},{"done":false,"task":"Run automatic internal motorized calibration routine"},{"done":false,"task":"Perform 5-point linearity test using Class E2 certified weights (10g, 50g, 100g, 150g, 200g)"},{"done":false,"task":"Conduct 4-corner eccentricity test with 100g standard weight"},{"done":false,"task":"Record environmental temperature and relative humidity in logbook"}]', 'HIGH', 30, 'Quality Control Officer', 'M. Anitha (QA Officer)', '"2026-10-01T18:30:00.000Z"', '"2026-10-23T18:30:00.000Z"', 'ACTIVE', '"2026-10-16T06:09:38.267Z"', '"2026-10-16T06:09:38.267Z"', 'vnsdnandhini@gmail.com', '"2026-10-23T18:30:00.000Z"', '"2026-10-21T10:31:49.765Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for equipment_qualification (6 records)
INSERT INTO "equipment_qualification" ("id", "equipment_tag", "equipment_name", "stage_assigned", "cleanroom_location", "qualification_status", "iq_status", "oq_status", "pq_status", "last_calibration_date", "next_calibration_date", "calibration_standard", "calibration_certificate_id", "accuracy_tolerance", "status_interlock", "updated_at") VALUES ('eq-01', 'PAT-NIR-01', 'InGaAs High-Res Fiber NIR Spectrometer', 'Raw Material Receipt', 'Sampling Room ISO 7 / Suite A', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '"2026-07-31T18:30:00.000Z"', '"2027-01-31T18:30:00.000Z"', 'USP <1119> / NIST Polystyrene & Wavelength Traceable Standard', 'CAL-CERT-2026-NIR01', '±0.002 AU Absorbance', true, '"2026-09-17T06:41:36.372Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "equipment_qualification" ("id", "equipment_tag", "equipment_name", "stage_assigned", "cleanroom_location", "qualification_status", "iq_status", "oq_status", "pq_status", "last_calibration_date", "next_calibration_date", "calibration_standard", "calibration_certificate_id", "accuracy_tolerance", "status_interlock", "updated_at") VALUES ('eq-02', 'BAL-WT-02', 'Certified Dual-Range Analytical Balance', 'Dispensing', 'Dispensing Suite ISO 7 / Suite B', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '"2026-08-14T18:30:00.000Z"', '"2027-02-14T18:30:00.000Z"', 'NABL / OIML Class E2 Traceable Weight Set (1mg - 50kg)', 'CAL-CERT-2026-WT02', '±0.01% of span', true, '"2026-09-17T06:41:36.372Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "equipment_qualification" ("id", "equipment_tag", "equipment_name", "stage_assigned", "cleanroom_location", "qualification_status", "iq_status", "oq_status", "pq_status", "last_calibration_date", "next_calibration_date", "calibration_standard", "calibration_certificate_id", "accuracy_tolerance", "status_interlock", "updated_at") VALUES ('eq-03', 'PAT-BLD-03', 'Stratified NIR Micro-Probe', 'Blending', 'Granulation Suite ISO 8 / Suite C', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '"2026-07-19T18:30:00.000Z"', '"2027-01-19T18:30:00.000Z"', 'Spectralon 99% Diffuse Reflectance Standard', 'CAL-CERT-2026-PAT03', '±0.05% RSD', true, '"2026-09-17T06:41:36.372Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "equipment_qualification" ("id", "equipment_tag", "equipment_name", "stage_assigned", "cleanroom_location", "qualification_status", "iq_status", "oq_status", "pq_status", "last_calibration_date", "next_calibration_date", "calibration_standard", "calibration_certificate_id", "accuracy_tolerance", "status_interlock", "updated_at") VALUES ('eq-04', 'FBD-DRY-05', 'Fluidized Bed NIR & RTD Thermal Telemetry', 'Drying', 'Drying Suite ISO 8 / Suite D', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '"2026-08-09T18:30:00.000Z"', '"2027-02-09T18:30:00.000Z"', 'RTD Class A PT100 Calibrator & Karl Fischer Reference', 'CAL-CERT-2026-FBD05', '±0.2 °C Temp / ±0.1% LOD', true, '"2026-09-17T06:41:36.372Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "equipment_qualification" ("id", "equipment_tag", "equipment_name", "stage_assigned", "cleanroom_location", "qualification_status", "iq_status", "oq_status", "pq_status", "last_calibration_date", "next_calibration_date", "calibration_standard", "calibration_certificate_id", "accuracy_tolerance", "status_interlock", "updated_at") VALUES ('eq-05', 'PRS-TAB-07', 'Rotary Tablet Press Force Transducer', 'Compression', 'Compression Suite ISO 7 / Suite E', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '"2026-08-24T18:30:00.000Z"', '"2027-02-24T18:30:00.000Z"', 'Piezoelectric Load Cell NIST Traceable Hydraulic Calibrator', 'CAL-CERT-2026-PRS07', '±0.1 kN Force', true, '"2026-09-17T06:41:36.372Z"') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "equipment_qualification" ("id", "equipment_tag", "equipment_name", "stage_assigned", "cleanroom_location", "qualification_status", "iq_status", "oq_status", "pq_status", "last_calibration_date", "next_calibration_date", "calibration_standard", "calibration_certificate_id", "accuracy_tolerance", "status_interlock", "updated_at") VALUES ('eq-06', 'VIS-CAM-08', '360° AI High-Speed Optical Vision Inspector', 'Final QC', 'Packaging & QC Lab ISO 8 / Suite F', 'QUALIFIED', 'PASSED', 'PASSED', 'PASSED', '"2026-08-31T18:30:00.000Z"', '"2027-02-28T18:30:00.000Z"', 'USAF 1951 Optical Resolution Target & Color Chart', 'CAL-CERT-2026-VIS08', '0.05 mm Defect Resolution', true, '"2026-09-17T06:41:36.372Z"') ON CONFLICT ("id") DO NOTHING;

-- Seed data for personnel_training (4 records)
INSERT INTO "personnel_training" ("id", "employee_id", "full_name", "role", "gmp_certification_level", "sop_compliance_score", "qualified_stages", "qualification_status", "last_training_date", "next_refresher_date", "supervisor_verification") VALUES ('trn-01', 'EMP-GMP-101', 'V. Rajesh', 'Senior Process Chemist', 'GMP Level 3 (Master)', '99.4', '["Raw Material Receipt","Dispensing","Blending","Granulation","Drying","Final Blending","Compression","Final QC"]', 'CERTIFIED', '"2026-07-14T18:30:00.000Z"', '"2027-01-14T18:30:00.000Z"', 'Dr. S. K. Narayanan (QA Head)') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "personnel_training" ("id", "employee_id", "full_name", "role", "gmp_certification_level", "sop_compliance_score", "qualified_stages", "qualification_status", "last_training_date", "next_refresher_date", "supervisor_verification") VALUES ('trn-02', 'EMP-GMP-104', 'M. Anitha', 'Quality Control Officer', 'GMP Level 2 (Advanced)', '98.8', '["Raw Material Receipt","Final Blending","Final QC"]', 'CERTIFIED', '"2026-07-31T18:30:00.000Z"', '"2027-01-31T18:30:00.000Z"', 'K. Meenakshi (Lead QA Auditor)') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "personnel_training" ("id", "employee_id", "full_name", "role", "gmp_certification_level", "sop_compliance_score", "qualified_stages", "qualification_status", "last_training_date", "next_refresher_date", "supervisor_verification") VALUES ('trn-03', 'EMP-GMP-109', 'S. Dinesh Kumar', 'Line Operator (Granulation & Compression)', 'GMP Level 2 (Advanced)', '97.5', '["Dispensing","Granulation","Drying","Compression"]', 'CERTIFIED', '"2026-08-19T18:30:00.000Z"', '"2027-02-19T18:30:00.000Z"', 'V. Rajesh (Senior Process Chemist)') ON CONFLICT ("id") DO NOTHING;
INSERT INTO "personnel_training" ("id", "employee_id", "full_name", "role", "gmp_certification_level", "sop_compliance_score", "qualified_stages", "qualification_status", "last_training_date", "next_refresher_date", "supervisor_verification") VALUES ('trn-04', 'EMP-GMP-201', 'Dr. S. K. Narayanan', 'Director of Quality Assurance', 'GMP Level 3 (QP / QA Executive)', '100.0', '["ALL_STAGES_QA_RELEASE_AUTHORITY"]', 'CERTIFIED', '"2026-05-31T18:30:00.000Z"', '"2027-05-31T18:30:00.000Z"', 'Executive Board Certification') ON CONFLICT ("id") DO NOTHING;

