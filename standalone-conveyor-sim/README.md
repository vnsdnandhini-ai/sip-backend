# Standalone Conveyor Simulation & ESP32-CAM Screen Vision Testbench

This is a **100% standalone, independent setup** (completely separate from the SIP platform).

---

## 📁 What Is in This Folder:

1. **`index.html`**: The standalone full-screen conveyor simulation with:
   - Speed control slider (`0.5x` to `3.5x`)
   - Defect variation switcher (`Minor Spots`, `Major Rot`, `Mixed Random`)
   - Specimen switcher (`Potatoes`, `Peanuts`, `Leaves`, `Almonds`)
   - 4 Corner Calibration Fiducial Crosshairs
   - Real-time ESP32 Detected coordinate reticle and spatial offset tracking.
2. **`bridge.py`**: A zero-dependency Python bridge server.
   - Serves the simulation at `http://localhost:5000/`.
   - Receives ESP32 detections at `POST /detect`.
3. **`simulate_esp32.py`**: A simulator script that sends mock coordinates so you can test without physical hardware.
4. **`esp32_cam_firmware.ino`**: The complete, ready-to-flash Arduino sketch for your physical ESP32-CAM.
5. **`start.bat`**: Double-click to start the server and open the simulation.

---

## 🚀 How to Run (Step-by-Step)

### Step 1: Start the Simulation on your Laptop
Double-click **`start.bat`** (or open a terminal and run `python bridge.py`).
- Your browser will open **`http://localhost:5000`**.
- You will see the blue conveyor belt running smoothly at 60 FPS.
- The terminal will display your laptop's local Wi-Fi IP address (e.g., `192.168.1.15`).

### Step 2: Test Without Physical Hardware (Optional Quick Test)
Open a second terminal in this folder and run:
```bash
python simulate_esp32.py
```
Look at your browser: you will immediately see the **cyan target box `⚡ ESP32 CAM: (X, Y)`** snap onto the screen!

### Step 3: Flash Your Physical ESP32-CAM
1. Open **`esp32_cam_firmware.ino`** in Arduino IDE.
2. Update your Wi-Fi name and password:
   ```cpp
   const char* ssid = "YOUR_WIFI";
   const char* password = "YOUR_PASSWORD";
   const char* laptopIp = "192.168.1.15"; // Put the IP shown in bridge.py terminal
   ```
3. Upload to your ESP32-CAM.
4. Mount your ESP32-CAM on a stand, aimed directly at your laptop display.
5. Align the camera with the 4 corner calibration markers on the simulation screen.
6. As defective samples pass the center zone, the ESP32 detects them and reports coordinates back to your laptop in real time!
