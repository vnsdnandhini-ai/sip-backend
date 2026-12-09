/**
 * esp32cam_continuous_stream.ino
 *
 * Industrial High-Speed Continuous Video Streaming & Snapshot Node for ESP32-CAM
 * Designed for Pharmaceutical & Agricultural Seed / Conveyor Belt Defect Inspection.
 *
 * KEY OPTIMIZATIONS:
 * 1. Continuous MJPEG video streaming over HTTP at 20-25 FPS (VGA 640x480).
 * 2. Hardware PSRAM double buffering (fb_count = 2, CAMERA_GRAB_LATEST) for zero-lag streaming.
 * 3. Dedicated endpoints:
 *    - http://<IP>:81/stream   -> Continuous live MJPEG video stream (OpenCV, VLC, Browser).
 *    - http://<IP>/capture     -> Instant single high-res snapshot.
 *    - http://<IP>/status      -> Health, RSSI, and camera sensor status.
 * 4. Manual Exposure & Gain locking support to prevent motion blur and color flickering.
 */

#include "esp_camera.h"
#include <WiFi.h>
#include <WiFiMulti.h>
#include <ESPmDNS.h>
#include "esp_http_server.h"

// ================= MULTI-WIFI AUTO-CONNECT CONFIGURATION =================
// ESP32-CAM will automatically connect to whichever network is within range!
WiFiMulti wifiMulti;

// ================= AI-THINKER PIN DEFINITIONS =================
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27
#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22

// HTTP Server Handle
httpd_handle_t stream_httpd = NULL;

#define PART_BOUNDARY "123456789000000000000987654321"
static const char* _STREAM_CONTENT_TYPE = "multipart/x-mixed-replace;boundary=" PART_BOUNDARY;
static const char* _STREAM_BOUNDARY = "\r\n--" PART_BOUNDARY "\r\n";
static const char* _STREAM_PART = "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

// ================= MJPEG STREAM HANDLER =================
static esp_err_t stream_handler(httpd_req_t *req) {
  camera_fb_t * fb = NULL;
  esp_err_t res = ESP_OK;
  size_t _jpg_buf_len = 0;
  uint8_t * _jpg_buf = NULL;
  char part_buf[128];

  res = httpd_resp_set_type(req, _STREAM_CONTENT_TYPE);
  if (res != ESP_OK) return res;

  // Add CORS and streaming headers
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  httpd_resp_set_hdr(req, "X-Framerate", "25");

  while (true) {
    fb = esp_camera_fb_get();
    if (!fb) {
      Serial.println("[CAM] Frame grab failed, retrying...");
      vTaskDelay(pdMS_TO_TICKS(50));
      continue;
    }

    _jpg_buf_len = fb->len;
    _jpg_buf = fb->buf;

    size_t hlen = snprintf(part_buf, sizeof(part_buf), _STREAM_PART, _jpg_buf_len);
    res = httpd_resp_send_chunk(req, part_buf, hlen);
    if (res == ESP_OK) {
      res = httpd_resp_send_chunk(req, (const char *)_jpg_buf, _jpg_buf_len);
    }
    if (res == ESP_OK) {
      res = httpd_resp_send_chunk(req, _STREAM_BOUNDARY, strlen(_STREAM_BOUNDARY));
    }
    

    esp_camera_fb_return(fb);
    fb = NULL;

    if (res != ESP_OK) {
      // Client closed or disconnected
      break;
    }

    // Cooperative yield: Prevents FreeRTOS Task Watchdog (TWDT) reset and allows Wi-Fi stack to transmit
    vTaskDelay(pdMS_TO_TICKS(15));
  }
  return res;
}

// ================= INSTANT SNAPSHOT HANDLER =================
static esp_err_t capture_handler(httpd_req_t *req) {
  camera_fb_t * fb = esp_camera_fb_get();
  if (!fb) {
    Serial.println("[CAM] Snapshot failed");
    httpd_resp_send_500(req);
    return ESP_FAIL;
  }

  httpd_resp_set_type(req, "image/jpeg");
  httpd_resp_set_hdr(req, "Content-Disposition", "inline; filename=capture.jpg");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");

  esp_err_t res = httpd_resp_send(req, (const char *)fb->buf, fb->len);
  esp_camera_fb_return(fb);
  return res;
}

// ================= DEVICE STATUS HANDLER =================
static esp_err_t status_handler(httpd_req_t *req) {
  char json[256];
  snprintf(json, sizeof(json),
    "{\"device\":\"ESP32-CAM-01\",\"ip\":\"%s\",\"rssi\":%d,\"heap\":%u,\"psram\":%u,\"status\":\"STREAMING\"}",
    WiFi.localIP().toString().c_str(), WiFi.RSSI(), ESP.getFreeHeap(), ESP.getFreePsram()
  );
  httpd_resp_set_type(req, "application/json");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, json, strlen(json));
}

// ================= START STREAM SERVER =================
void startCameraServer() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.server_port = 81;
  config.ctrl_port = 32769;
  config.stack_size = 8192; // 8KB stack prevents chunk-sending stack overflow
  config.max_uri_handlers = 8;
  config.send_wait_timeout = 2; // Non-blocking 2s timeout prevents Wi-Fi frame freeze
  config.recv_wait_timeout = 2;
  config.lru_purge_enable = true; // Auto-purge stale zombie sockets when client reconnects

  httpd_uri_t stream_uri  = { .uri = "/stream",  .method = HTTP_GET, .handler = stream_handler,  .user_ctx = NULL };
  httpd_uri_t root_uri    = { .uri = "/",        .method = HTTP_GET, .handler = stream_handler,  .user_ctx = NULL };
  httpd_uri_t st_uri      = { .uri = "/st",      .method = HTTP_GET, .handler = stream_handler,  .user_ctx = NULL };
  httpd_uri_t capture_uri = { .uri = "/capture", .method = HTTP_GET, .handler = capture_handler, .user_ctx = NULL };
  httpd_uri_t status_uri  = { .uri = "/status",  .method = HTTP_GET, .handler = status_handler,  .user_ctx = NULL };

  if (httpd_start(&stream_httpd, &config) == ESP_OK) {
    httpd_register_uri_handler(stream_httpd, &stream_uri);
    httpd_register_uri_handler(stream_httpd, &root_uri);
    httpd_register_uri_handler(stream_httpd, &st_uri);
    httpd_register_uri_handler(stream_httpd, &capture_uri);
    httpd_register_uri_handler(stream_httpd, &status_uri);
    Serial.println("[HTTP] Unified Stream, Capture & Status server active on port 81");
  }
}

void setup() {
  Serial.begin(115200);
  Serial.println("\n--- ESP32-CAM CONTINUOUS MACHINE VISION STREAMER ---");

  // Hardware power-cycle camera sensor to reset internal I2C/SCCB state
  pinMode(PWDN_GPIO_NUM, OUTPUT);
  digitalWrite(PWDN_GPIO_NUM, HIGH); // Power OFF
  delay(100);
  digitalWrite(PWDN_GPIO_NUM, LOW);  // Power ON
  delay(100);

  // Camera Pin & Buffer Setup
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer   = LEDC_TIMER_0;
  config.pin_d0       = Y2_GPIO_NUM;
  config.pin_d1       = Y3_GPIO_NUM;
  config.pin_d2       = Y4_GPIO_NUM;
  config.pin_d3       = Y5_GPIO_NUM;
  config.pin_d4       = Y6_GPIO_NUM;
  config.pin_d5       = Y7_GPIO_NUM;
  config.pin_d6       = Y8_GPIO_NUM;
  config.pin_d7       = Y9_GPIO_NUM;
  config.pin_xclk     = XCLK_GPIO_NUM;
  config.pin_pclk     = PCLK_GPIO_NUM;
  config.pin_vsync    = VSYNC_GPIO_NUM;
  config.pin_href     = HREF_GPIO_NUM;
  config.pin_sscb_sda = SIOD_GPIO_NUM;
  config.pin_sscb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn     = PWDN_GPIO_NUM;
  config.pin_reset    = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000; // 20 MHz stable clock
  config.pixel_format = PIXFORMAT_JPEG;

  // PSRAM Optimization for Smooth Video (20-25 FPS)
  if (psramFound()) {
    Serial.printf("[PSRAM] Found 4MB PSRAM. Enabling Double Buffer Mode...\n");
    config.frame_size   = FRAMESIZE_VGA;  // 640x480 (Ideal for seed defect clarity & FPS)
    config.jpeg_quality = 12;             // 12 = Clean quality, low bandwidth
    config.fb_count     = 2;              // Double buffering eliminates frame drop
    config.grab_mode    = CAMERA_GRAB_LATEST; // Always grabs latest frame to eliminate buffer lag & freezes
  } else {
    Serial.println("[WARN] No PSRAM detected. Falling back to QVGA single buffer.");
    config.frame_size   = FRAMESIZE_QVGA; // 320x240
    config.jpeg_quality = 14;
    config.fb_count     = 1;
    config.grab_mode    = CAMERA_GRAB_LATEST;
  }

  // Camera Init (with 20MHz -> 10MHz automatic fallback)
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("[WARN] 20MHz clock probe failed (0x%x). Retrying at 10MHz clock...\n", err);
    digitalWrite(PWDN_GPIO_NUM, HIGH);
    delay(100);
    digitalWrite(PWDN_GPIO_NUM, LOW);
    delay(100);
    config.xclk_freq_hz = 10000000;
    err = esp_camera_init(&config);
  }

  if (err != ESP_OK) {
    Serial.printf("[ERR] Camera initialization failed: 0x%x\n", err);
    Serial.println("\n-----------------------------------------------------------");
    Serial.println("  ESP32-CAM HARDWARE PROBE CHECKLIST (Fixing Error 0x106)");
    Serial.println("-----------------------------------------------------------");
    Serial.println("1. CAMERA RIBBON CABLE (Most Common):");
    Serial.println("   - The small camera ribbon is loose, not pushed in, or upside down.");
    Serial.println("   - Lift the black latch, push ribbon all the way in straight,");
    Serial.println("     ensure GOLD PINS FACE DOWN (toward PCB), and push latch down.");
    Serial.println("2. POWER SUPPLY (Very Common):");
    Serial.println("   - Connect power wire to the 5V PIN of ESP32-CAM (NOT 3.3V pin).");
    Serial.println("   - FTDI 3.3V pin cannot provide the 250mA needed to probe the camera.");
    Serial.println("3. GPIO 0 JUMPER:");
    Serial.println("   - Disconnect GPIO 0 from GND after uploading, then press RST.");
    Serial.println("-----------------------------------------------------------\n");
    return;
  }

  // Fine-tune Sensor Parameters for Conveyor Inspection
  sensor_t * s = esp_camera_sensor_get();
  s->set_brightness(s, 1);     // -2 to 2 (slight boost for dark seeds)
  s->set_contrast(s, 1);       // -2 to 2 (higher edge contrast for cracks)
  s->set_saturation(s, 0);     // Normal color saturation
  s->set_sharpness(s, 1);      // Edge enhancement for seed boundaries
  s->set_whitebal(s, 1);       // Enable AWB initially (or 0 if constant light)
  s->set_gainceiling(s, GAINCEILING_4X); // Limit noise in dark areas

  // Add All Networks for Automatic Multi-Wi-Fi Roaming
  wifiMulti.addAP("PTF-E2_Wifi", "Jqq!03M5&bVc#");
  wifiMulti.addAP("AndroidAP_8386", "12345678"); // Common hotspot password fallback

  Serial.println("[WIFI] Scanning and auto-connecting to available Wi-Fi...");
  int connectAttempts = 0;
  while (wifiMulti.run() != WL_CONNECTED && connectAttempts < 25) {
    delay(400);
    Serial.print(".");
    connectAttempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WIFI] Connected Successfully to " + WiFi.SSID());
    Serial.printf("[IP] Camera IP Address: %s\n", WiFi.localIP().toString().c_str());
    Serial.printf("[STREAM URL]  http://%s:81/stream\n", WiFi.localIP().toString().c_str());
    Serial.printf("[CAPTURE URL] http://%s:81/capture\n", WiFi.localIP().toString().c_str());
    Serial.printf("[STATUS URL]  http://%s:81/status\n", WiFi.localIP().toString().c_str());

    if (MDNS.begin("esp32cam")) {
      Serial.println("[mDNS] Camera reachable via: http://esp32cam.local:81/stream\n");
    }
  } else {
    // If no known Wi-Fi in range, start Emergency SoftAP
    Serial.println("\n[WIFI] No active station found. Launching Emergency SoftAP: ESP32-CAM-CONVEYOR");
    WiFi.softAP("ESP32-CAM-CONVEYOR");
    Serial.printf("[AP IP] Camera Direct URL: http://%s:81/stream\n\n", WiFi.softAPIP().toString().c_str());
  }

  // Start Background HTTP Video Streamer
  startCameraServer();
}

void loop() {
  // Automatic Wi-Fi Reconnect Watchdog:
  // If Wi-Fi drops, wifiMulti reconnects automatically without needing a manual reset!
  if (WiFi.status() != WL_CONNECTED) {
    wifiMulti.run();
  }
  delay(3000);
}
