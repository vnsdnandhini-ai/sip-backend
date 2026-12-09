#!/usr/bin/env python3
"""
Zero-Dependency Standalone Bridge Server for ESP32-CAM & Conveyor Simulation.
Uses only Python Standard Library (no pip installs needed).

1. Serves index.html & assets at http://127.0.0.1:5000/
2. Receives defect coordinates from ESP32 at POST /detect
3. Forwards coordinates to the simulation UI
"""

import http.server
import json
import os
import socket
import threading
import webbrowser
import time

PORT = 5000
latest_detection = {"detected": False, "x": 0, "y": 0, "type": "none", "timestamp": 0}

def get_laptop_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

class RobustStandaloneHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        super().end_headers()

    def do_OPTIONS(self):
        try:
            self.send_response(200)
            self.end_headers()
        except (ConnectionError, BrokenPipeError):
            pass

    def do_GET(self):
        global latest_detection
        try:
            if self.path == '/latest-detect':
                body = json.dumps(latest_detection).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.send_header('Connection', 'close')
                self.end_headers()
                self.wfile.write(body)
                return
            elif self.path == '/' or self.path.startswith('/?'):
                self.path = '/index.html'
            super().do_GET()
        except (ConnectionError, BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_POST(self):
        global latest_detection
        try:
            if self.path == '/detect':
                content_length = int(self.headers.get('Content-Length', 0))
                body = self.rfile.read(content_length).decode('utf-8')
                data = json.loads(body)
                latest_detection = {
                    "detected": True,
                    "x": float(data.get("x", 0)),
                    "y": float(data.get("y", 0)),
                    "width": float(data.get("width", 90)),
                    "height": float(data.get("height", 70)),
                    "type": str(data.get("type", "major")),
                    "timestamp": int(time.time() * 1000)
                }
                print(f"[ESP32 DETECTED] X: {latest_detection['x']}, Y: {latest_detection['y']} ({latest_detection['type']})")
                resp = json.dumps({"status": "ok", "synced": True}).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(resp)))
                self.send_header('Connection', 'close')
                self.end_headers()
                self.wfile.write(resp)
                return
            self.send_error(404, "Endpoint not found")
        except (ConnectionError, BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except Exception as e:
            try:
                err_resp = json.dumps({"error": str(e)}).encode('utf-8')
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(err_resp)))
                self.send_header('Connection', 'close')
                self.end_headers()
                self.wfile.write(err_resp)
            except Exception:
                pass

    def log_message(self, format, *args):
        # Silent clean logging to avoid console spam
        pass

class ThreadingServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

if __name__ == '__main__':
    cur_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(cur_dir)

    laptop_ip = get_laptop_ip()

    print("=" * 65)
    print("  STANDALONE CONVEYOR SIMULATION & ESP32-CAM BRIDGE SERVER")
    print("=" * 65)
    print(f" [1] Web Simulation URL:   http://127.0.0.1:{PORT}")
    print(f" [2] Your Laptop Local IP: http://{laptop_ip}:{PORT}")
    print(f" [3] ESP32 POST Endpoint:  http://{laptop_ip}:{PORT}/detect")
    print("=" * 65)
    print(" -> Press Ctrl+C in this terminal to stop the server.\n")

    httpd = ThreadingServer(("0.0.0.0", PORT), RobustStandaloneHandler)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        httpd.server_close()
