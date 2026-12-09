#!/usr/bin/env python3
"""
Multi-Threaded HTTP Server for SIP Frontend
Serves files from the frontend directory on port 8001, and routes /uploads/ to backend/uploads.
Uses ThreadingHTTPServer to handle concurrent browser requests without blocking or timeouts.
"""

import os
import sys
import mimetypes
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

base_dir = os.path.dirname(os.path.abspath(__file__))
frontend_path = os.path.join(base_dir, 'frontend')
backend_uploads_path = os.path.join(base_dir, 'backend', 'uploads')
os.chdir(frontend_path)

class CORSRequestHandler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Cross-Origin-Resource-Policy', 'cross-origin')
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        super().end_headers()

    def do_GET(self):
        # Auto-correct common typos like space instead of hyphen
        if '/live camera' in self.path or '/live%20camera' in self.path or '/live_camera' in self.path:
            self.path = '/live-camera.html'

        # Serve /uploads/... directly from backend/uploads
        if self.path.startswith('/uploads/'):
            filename = self.path[len('/uploads/'):].split('?')[0].split('#')[0]
            file_path = os.path.join(backend_uploads_path, filename)
            if os.path.isfile(file_path):
                self.send_response(200)
                content_type, _ = mimetypes.guess_type(file_path)
                self.send_header('Content-Type', content_type or 'image/jpeg')
                self.send_header('Content-Length', str(os.path.getsize(file_path)))
                self.end_headers()
                with open(file_path, 'rb') as f:
                    self.wfile.write(f.read())
                return
            else:
                self.send_error(404, "File not found in uploads directory")
                return
        super().do_GET()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def log_message(self, format, *args):
        # Concise logging with flush so output is visible in logs
        sys.stdout.write(f"[HTTP] {format % args}\n")
        sys.stdout.flush()

class NonBlockingThreadingServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == '__main__':
    port = int(os.environ.get("PORT", 8001))
    server_address = ('0.0.0.0', port)
    httpd = NonBlockingThreadingServer(server_address, CORSRequestHandler)
    print(f"[START] Multi-Threaded SIP Frontend running at: http://localhost:{port}")
    print(f"[INFO] Uploads served from: {backend_uploads_path}")
    sys.stdout.flush()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[DONE] Server stopped")
        sys.exit(0)
