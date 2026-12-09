# Version Management Guide: SIP Platform (Version 1 vs Version 2)

This document explains how the project has been backed up into **Version 1 (v1.0.0)** and how to run, develop, and maintain both **Version 1** and **Version 2** simultaneously without conflicts.

---

## 1. Summary of Actions Taken

### Version 1 (Baseline Release)
1. **Git Commit & Tag**:
   - Commit: `5118a8f release: Version 1.0.0 - Baseline platform with QA, 8-step workflow, CGMP compliance, and maintenance module`
   - Tag: `v1.0.0` (immutable snapshot pointer)
   - Maintenance Branch: `release/v1.0`
2. **Offline Archive**:
   - `backup_v1.0.0_snapshot.zip` (44.8 MB standalone zip archive in the root folder, gitignored).
3. **Location**:
   - `C:\Users\sri kanisha engineer\Desktop\html practice`

### Version 2 (New Generation Platform)
1. **Dedicated Cloned Directory**:
   - `C:\Users\sri kanisha engineer\Desktop\sip-platform-v2`
2. **Dedicated Branch**:
   - `v2`
3. **Port Isolation**:
   - Backend configured to **Port 3001** (`PORT=3001` in `backend/.env`)
   - Frontend configured to **Port 8001** (`port = 8001` in `start-server.py`)
4. **Independent Environment & Dependencies**:
   - Fresh `node_modules` installed and ready to run.
   - Initialized Git repository linked to remote GitHub (`origin`) and local V1 (`v1-local`).

---

## 2. Side-by-Side Comparison

| Feature / Setting | Version 1 (Stable Baseline) | Version 2 (Active Evolution) |
| :--- | :--- | :--- |
| **Folder Path** | `Desktop\html practice` | `Desktop\sip-platform-v2` |
| **Git Branch** | `release/v1.0` (Tagged `v1.0.0`) | `v2` |
| **Backend Port** | `http://localhost:3000` | `http://localhost:3001` |
| **Frontend Port** | `http://localhost:8000` | `http://localhost:8001` |
| **Launcher** | Double-click `start-all.bat` in v1 | Double-click `start-all.bat` in v2 |
| **Status** | Production-ready / Demo baseline | Next-gen features & experimental updates |

---

## 3. How to Run Both Versions Concurrently

Because the ports are completely isolated, you can run both Version 1 and Version 2 at the exact same time on your computer!

### Running Version 1:
1. Open folder `Desktop\html practice`.
2. Double-click `start-all.bat`.
3. Open browser:
   - Frontend: `http://localhost:8000`
   - Backend API: `http://localhost:3000`

### Running Version 2:
1. Open folder `Desktop\sip-platform-v2`.
2. Double-click `start-all.bat`.
3. Open browser:
   - Frontend: `http://localhost:8001`
   - Backend API: `http://localhost:3001`

---

## 4. How to Manage Code Changes Between V1 and V2

### Scenario A: Developing New Features for Version 2
- Make all your changes, edits, and additions inside `Desktop\sip-platform-v2`.
- You can commit changes normally using Git:
  ```bash
  cd "C:\Users\sri kanisha engineer\Desktop\sip-platform-v2"
  git add -A
  git commit -m "feat: your new feature"
  ```
- Version 1 in `Desktop\html practice` remains 100% untouched and protected.

### Scenario B: Fixing a Bug in Version 1
- If you discover a critical bug in Version 1 that must be fixed for client demos or audits:
  ```bash
  cd "C:\Users\sri kanisha engineer\Desktop\html practice"
  # Edit the files to fix the bug
  git add -A
  git commit -m "fix(v1): resolve bug description"
  git tag -a v1.0.1 -m "Patch release v1.0.1"
  ```

### Scenario C: Bringing a V1 Bugfix into Version 2
- If you fixed a bug in V1 and want the same fix in V2:
  ```bash
  cd "C:\Users\sri kanisha engineer\Desktop\sip-platform-v2"
  git fetch v1-local release/v1.0
  git cherry-pick <commit-hash-from-v1>
  ```

---

## 5. Database & Instance Isolation (Dedicated Supabase Project for Version 2)

- **Dedicated Supabase Project**: Version 2 connects to its own independent Supabase instance:
  - **Project Ref**: `pkkybrufkepilpprcvph`
  - **Project URL**: `https://pkkybrufkepilpprcvph.supabase.co`
  - **Schema**: Standard `public` schema in the dedicated instance
- **Complete Physical & Logical Isolation**:
  - Version 1 (`Desktop\html practice`) remains connected to `givlialqbpjlfmmnnugx` with all its baseline data.
  - Version 2 (`Desktop\sip-platform-v2`) connects exclusively to `pkkybrufkepilpprcvph`.
  - Zero cross-contamination, separate API keys, and independent storage buckets.
- **Initialized Master Records in Version 2**:
  - `users` (Admin & QC operator accounts)
  - `devices` (12 PAT spectrometers, high-speed vision camera, conveyor telemetry)
  - `process_workflows` (Active 8-stage manufacturing pipelines)
  - `regulatory_rules` (FDA 21 CFR Part 11, ICH Q8/Q9/Q10, cGMP rules)
  - `maintenance_equipment` & `maintenance_schedules` (Active calibration & preventive tracking)
- **Clean Slate for Telemetry & QC**:
  - `analytical_data` (0 sensor readings — ready for fresh runs)
  - `compliance_results` (0 logs — fresh evaluation pipeline)
  - `reports` (0 reports)
  - `dispensing_logs` (0 logs)
- **Storage Bucket**:
  - Dedicated public bucket `images` created on the new Supabase project for vision inspection captures and AI foliar defect analysis.

