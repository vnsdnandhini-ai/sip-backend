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

## 5. Database & Schema Isolation (Active in Version 2)

- **Isolated Schema `v2`**: Version 2 connects to a dedicated `v2` schema in Supabase (`DB_SCHEMA=v2` configured in `backend/.env`).
- **Clean Slate for Version 2 (0 Predefined Readings)**:
  - `v2.analytical_data` (0 sensor readings)
  - `v2.compliance_results` (0 compliance logs)
  - `v2.reports` (0 reports)
  - `v2.dispensing_logs` (0 dispensing records)
- **Automatic Fallback to Core Master Data**: Common configurations (users, devices, parameters, checkout conditions, regulatory rules, and workflows) automatically resolve to `public` schema via `search_path=v2,public`.
- **Version 1 Protection**: All 401 historical readings and 468 compliance evaluations in `public` schema remain 100% intact and untouched for Version 1 demo runs.

