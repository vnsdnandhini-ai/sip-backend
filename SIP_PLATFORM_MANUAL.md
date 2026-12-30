# Spectroscopic Intelligence Platform (SIP) V2 — Setup & User Manual

**Version:** 2.0  
**Platform:** Cloud-Connected Pharmaceutical QMS & PAT Telemetry Platform  

---

## 1. System Requirements & Local Setup

### Prerequisites
- **Node.js** (v18+ recommended)
- **Python 3.x** (used by `start-server.py` for the frontend static server)
- Modern web browser (Chrome / Edge)

### Quick Start (Windows)
1. Open the project folder (`sip-platform-v2` or `sip final version`).
2. Double-click **`start-all.bat`**.
   - **Backend Server** starts on `http://localhost:3001` (`backend/server.js`)
   - **Frontend Server** starts on `http://localhost:8001` (`python start-server.py`)
3. Open your browser and go to **`http://localhost:8001`**.

### Environment Configuration (`backend/.env`)
Configure optional integrations in `backend/.env`:
- **Email Alerts & OTP (Brevo SMTP)**:
  - `BREVO_LOGIN`, `BREVO_SENDER`, `BREVO_KEY`
  - *(Alternative)* `EMAIL_USER` & `EMAIL_PASS` (Gmail App Password) or `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS`
- **DeepSpectrum Cloud Sync**:
  - `DEEPSPECTRUM_CLOUD_URL=https://deepspectrum.cloud/deepspectrum/public/api/samples`
  - `DEEPSPECTRUM_API_KEY=<your-dsk-key>`
  - `DEEPSPECTRUM_TABLE_NAME=sip_platform`
- **Database Mode**:
  - **Default (Local Isolated Mode)**: Stores app state in `backend/local_state_backup.json` (Supabase URLs are blocked by default in `backend/db.js`).
  - **Private PostgreSQL**: Set `DATABASE_URL=postgresql://user:pass@host:5432/dbname` in `backend/.env` and restart — `backend/runMigrations.js` creates all tables automatically.

---

## 2. Authentication & Startup Page

- **Sign Up / Sign In** (`index.html`):
  - Supports **Email OTP verification** (dispatched via Brevo SMTP) and **Admin password login**.
  - **Startup Page**: Configurable in **Settings → Startup Page** (`Dashboard`, `Medicine & Batch Entry`, `Process Workflow`, or `Audit Log`). After login, you are redirected to your chosen startup page.

---

## 3. Platform Modules & Functions

### 3.1 Dashboard (`dashboard.html`)
- **Interactive 2D/3D Plant View**: Visualize each medicine's process workflow steps, sensor status (`Active` / `Inactive`), and live telemetry. Includes Light/Dark toggle, 360° drag/zoom, and Full-Screen mode.
- **Sensor Analytical Data Popup**: Click any sensor to view Total Readings, Pass, Deviations, per-parameter limits, latest 50 readings, **`📈 View Compliance Graph`**, and **`☁️ Cloud Data View`**.
- **Critical Line Alerts**: Displays active Critical & Warning deviations with **`Show List →`** (includes minimal Date Filter & day-wise grouping).
- **Equipment Maintenance & PM Card**: Syncs live Overdue and Due ≤ 7 Days maintenance counts.
- **Recent Audit Logs**: Displays the latest audit trail entries with `View All →`.

### 3.2 Hardware Setup (`1. Medicine & Batch Entry`, `2. Sensor Data Entry`, `3. Process Workflow`)

#### 1. Medicine & Batch Entry (`batches.html`)
- Register **Medicines** (Name, ID, Category, Strength), **Raw Materials** (with supplier & batch numbers), and **Production Batches** (Batch Number, Mfg Date, Target Quantity, Expiry Date).

#### 2. Sensor Data Entry (`sensors.html`)
- **Register Sensors**: Add hardware sensors (ESP32, Spectrometers, IP Cameras, PLCs) with Sensor ID, Device ID, Protocol (`HTTP REST`, `Modbus TCP`, etc.), and Address/Port.
- **Parameters & Limits (`Params`)**: Define multiple parameters per sensor (e.g., `ChipTemp`, `Moisture`, `BlendRSD`) with individual `Unit`, `Min Limit`, and `Max Limit`.
- **Per-Sensor API Settings (`API Settings`)**:
  - **Tab 1 — `1. API & Gateway Config`**:
    - Enable/Disable Sensor API.
    - **Mode**: **Push** (`Sensor → SIP API`) or **Pull** (`SIP → External Sensor API` with URL, Poll Interval, and optional Auth Header).
    - **Per-Sensor API Key (`x-api-key`)**: Generate/Copy unique key and optionally enforce `401` rejection on unauthorized requests.
    - **Sample JSON Payload**: Auto-generated template for the sensor's `deviceId` and parameters.
    - **Per-Sensor Cloud Gateway (Write & Fetch)**: Assign a dedicated `Cloud API Key (dsk_...)`, `Cloud Table Name`, and `Cloud Samples Endpoint URL` per sensor.
  - **Tab 2 — `2. Cloud Data View`**:
    - **`From` / `To` Date Range** + **`All`** filter.
    - **`Table` / `Graph` Toggle**: Day-wise grouped readings (Latest 50 + `Show List` for older) or per-parameter SVG trend curves.

#### 3. Process Workflow (`manufacturing-process.html`)
- Create and order **Process Flows & Steps** for each medicine & raw material combination.
- Attach **Sensors** (one active stage per sensor) and **Raw Materials** to each step, set Manufacturing Line & Station/Location, and manage **QC / Manual Approval**.
- **Stage-Gated Auto-Pause**: When a step is marked **`Approved`**, `POST /api/telemetry/ingest` automatically ignores post-stage idle sensor readings (`ignored: true`) until re-opened/unapproved.

### 3.3 Parameter & Checkout Conditions (`parameters.html`, `checkout.html`)
- Configure process parameter limits and checkout acceptance criteria (`PASS`, `WARNING`, `CRITICAL`) per stage/parameter.

### 3.4 Analytical Process Data (`analytical.html`)
- **Live Sensor Connectivity Banner**: Shows **`Sensor Live (Receiving Data)`** when a reading arrived within the last 60 seconds, or **`Sensor Inactive (Offline)`** otherwise.
- **Per-Parameter Cards**: Shows latest reading, configured limits, and live/offline status badge.
- **Date & Type Filters**: Filter by Date, Parameter, or Data Type (`Numbers`, `Strings`, `Spectra`, `Images`); summary cards update dynamically.
- **Day-Wise Segregated Tables**: Latest 50 readings per parameter grouped by date, with **`Show More (Older)`** popup (includes Date Filter & day-wise grouping).

### 3.5 Live Monitoring (`process-monitoring.html`)
- Dedicated live camera/vision inspection and conveyor telemetry monitoring view.

### 3.6 Regulations & Standards (`rules.html`, `cgmp-standards.html`)
- **Regulatory Rules**: Manage cGMP/FDA compliance rules.
- **Deviations & Protocols**: Separate **`Check`** (real IP/heartbeat connectivity probe) and **`Approve`** actions with live auto-refresh.

### 3.7 Compliance Engine (`compliance.html`)
- Scope by **Medicine**, **Process Flow**, and **Process Step**.
- Filter by **Result** (`All`, `Pass`, `Warning`, `Critical`) and **Date** (`#ceDateFilter` + `All Dates`).
- Displays **Compliance Report Distribution Pie Chart**, **Validation Status**, **Pass Rate**, **Deviations**, and **Day-Wise Parameter Tables** (Latest 50 + `Show More` with Date Filter).

### 3.8 Quality Reports (`reports.html`)
- **Filter By Batch**: Synced with registered Medicines & Production Batches (`/api/medicines`).
- **Report Types**: Process Flow & Sensor Report, Batch Report, Compliance Report, Image Inspection Report, and Audit Trail.
- **Compliance Report Options**:
  - **Detailed Report**: KPIs + Compliance Distribution Pie Chart + Results by Monitoring Point tables.
  - **Graphical Report**: KPIs + Pie Chart + Separate Parameter Curves (with X-axis timestamps, LSL/USL spec bands, Min/Avg/Max/σ stats) + Best Performing & Highest Deviation Parameter cards (with values).
- **Export**: **Print / PDF** (clean report header showing Medicine, Process Stage, Sensor) and **Excel / CSV Export**.

### 3.9 Maintenance Scheduler (`maintenance.html`)
- **Auto-Synced Equipment**: Automatically populates Equipment Inventory from registered sensors and their Process Workflow stages (no manual equipment registration required).
- **Preventive Schedules**: Schedule recurring maintenance (`Weekly`, `Bi-Weekly`, `Monthly`, `Quarterly`, `Semi-Annually`, `Annually`) with **Registered Specialist Email Dropdown** and auto-filled specialist name.
- **3-Day Advance Email Alerts**: Automatic hourly scan (and on-demand **`Scan 3-Day Alerts`**) dispatches real email alerts via Brevo SMTP for schedules due within 0–3 days.
- **Execution & History**: Complete tasks to generate Work Order numbers (`WO-PM-...`) and 21 CFR Part 11 Maintenance Certificates.

### 3.10 Audit Log (`audit.html`) & Settings (`settings.html`)
- **Audit Log**: Complete 21 CFR Part 11 / ALCOA+ activity trail.
- **Settings**: Theme & Color Palettes, Dark Mode, **Startup Page**, Refresh Rate, Storage options, and **Platform API & Database Integration** diagnostics.

---

## 4. Sensor & Cloud API Quick Reference

- **Telemetry Ingest (`POST`)**: `http://<HOST>:3001/api/telemetry/ingest` (or `https://<your-site>.netlify.app/api/telemetry/ingest`)
  - Optional Header: `x-api-key: <per-sensor-api-key>`
  - JSON Body:
    ```json
    {
      "deviceId": "ESP32-01",
      "batchId": "LOT-PCM-2026-01",
      "stage": "Blending",
      "parameters": [
        { "parameter": "ChipTemp", "value": 53.33 },
        { "parameter": "Moisture", "value": 1.75 },
        { "parameter": "BlendRSD", "value": 2.42 }
      ]
    }
    ```
- **Live SSE Stream (`GET`)**: `/api/telemetry/stream`
- **Cloud Sync (`POST`)**: `/api/cloud/deepspectrum/sync?sensorId=<id>&limit=200`
