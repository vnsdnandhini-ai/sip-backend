#!/usr/bin/env python3
"""
Test ESP32-CAM Simulator.
Sends mock detection coordinates to http://localhost:5000/detect
so you can test the entire simulation workflow on your laptop before connecting the physical ESP32!
"""

import urllib.request
import json
import time
import random

SERVER_URL = "http://localhost:5000/detect"

print("=" * 60)
print("  TEST ESP32-CAM COORDINATE TRANSMITTER")
print("=" * 60)
print("Sending mock screen defect coordinates to:", SERVER_URL)
print("Look at your simulation browser window to see the cyan target box snap!\n")

while True:
    try:
        # Mock screen coordinates inside inspection zone across nut lanes
        mock_x = random.randint(390, 580)
        lanes = [165, 230, 295, 360, 415]
        mock_y = random.choice(lanes) + random.randint(-8, 8)
        mock_type = random.choice(["major", "minor"])

        payload = {
            "deviceId": "ESP32-CAM-TEST",
            "x": mock_x,
            "y": mock_y,
            "width": 80,
            "height": 55,
            "type": mock_type
        }

        req = urllib.request.Request(
            SERVER_URL,
            data=json.dumps(payload).encode('utf-8'),
            headers={'Content-Type': 'application/json'}
        )
        with urllib.request.urlopen(req, timeout=2) as resp:
            print(f"[SENT] Detected Defect at (X: {mock_x}, Y: {mock_y}) [{mock_type}] -> Response: {resp.status}")

        time.sleep(2.5)
    except KeyboardInterrupt:
        print("\nSimulator stopped.")
        break
    except Exception as e:
        print(f"[WAITING] Could not reach server: {e}. (Make sure bridge.py is running!)")
        time.sleep(2)
