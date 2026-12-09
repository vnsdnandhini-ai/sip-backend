/*
  ESP32-CAM Screen Vision Firmware
  ---------------------------------
  1. Points physically at your laptop screen displaying the conveyor simulation.
  2. Captures screen frames from the OV2640 sensor.
  3. Detects dark/rotted defect pixels on the blue conveyor belt.
  4. Calculates screen (X, Y) coordinates and sends them to your laptop:
     POST http://<YOUR_LAPTOP_IP>:5000/detect
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include "esp_camera.h"

// ---------------------------------------------------------------------------
// 1. Wi-Fi & Laptop Network Configuration (CHANGE THESE TO MATCH YOUR NETWORK)
// ---------------------------------------------------------------------------
const char* ssid = "YOUR_WIFI_NAME";
const char* password = "YOUR_WIFI_PASSWORD";

// Your laptop's local IP address (printed when you run bridge.py)
const char* laptopIp = "192.168.1.15"; 
const int serverPort = 5000;

// ---------------------------------------------------------------------------
// 2. AI-Thinker ESP32-CAM Pin Definitions
// ---------------------------------------------------------------------------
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

void initCamera() {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sscb_sda = SIOD_GPIO_NUM;
  config.pin_sscb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_RGB565; // RGB format for fast color processing
  config.frame_size = FRAMESIZE_QVGA;     // 320x240 for high-speed edge processing
  config.jpeg_quality = 12;
  config.fb_count = 1;

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera initialization failed with error 0x%x\n", err);
    return;
  }
  Serial.println("✓ OV2640 Camera initialized!");
}

void sendDetectionToLaptop(int screenX, int screenY, const char* defectType) {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    String url = "http://" + String(laptopIp) + ":" + String(serverPort) + "/detect";
    http.begin(url);
    http.addHeader("Content-Type", "application/json");

    String json = "{\"deviceId\":\"ESP32-CAM-01\","
                  "\"x\":" + String(screenX) + ","
                  "\"y\":" + String(screenY) + ","
                  "\"width\":90,"
                  "\"height\":70,"
                  "\"type\":\"" + String(defectType) + "\"}";

    int httpResponseCode = http.POST(json);
    if (httpResponseCode > 0) {
      Serial.printf("-> Sent to Laptop (X: %d, Y: %d): HTTP %d\n", screenX, screenY, httpResponseCode);
    } else {
      Serial.printf("-> Error sending HTTP: %s\n", http.errorToString(httpResponseCode).c_str());
    }
    http.end();
  }
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println("\nConnecting to Wi-Fi...");
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n✓ Connected to Wi-Fi! ESP32 IP: %s\n", WiFi.localIP().toString().c_str());

  initCamera();
}

void loop() {
  camera_fb_t * fb = esp_camera_fb_get();
  if (!fb) {
    Serial.println("Frame buffer failed");
    delay(100);
    return;
  }

  // Fast pixel scan across QVGA frame (320 x 240)
  // Screen blue belt background is mostly blue/cyan.
  // Defects appear as dark clusters (black/brown rot or dark green).
  int detectedPixels = 0;
  long sumX = 0;
  long sumY = 0;

  uint16_t* pixels = (uint16_t*)fb->buf;
  int w = fb->width;
  int h = fb->height;

  // Scan center inspection zone of camera
  for (int y = 40; y < h - 40; y += 4) {
    for (int x = 40; x < w - 40; x += 4) {
      uint16_t color = pixels[y * w + x];
      // RGB565 extraction
      uint8_t r = (color >> 11) & 0x1F;
      uint8_t g = (color >> 5) & 0x3F;
      uint8_t b = color & 0x1F;

      // Dark defect condition (low overall brightness compared to blue belt)
      if (r < 6 && g < 10 && b < 8) {
        sumX += x;
        sumY += y;
        detectedPixels++;
      }
    }
  }

  esp_camera_fb_return(fb);

  // If a cluster of defect pixels was found
  if (detectedPixels > 15) {
    int avgCamX = sumX / detectedPixels;
    int avgCamY = sumY / detectedPixels;

    // Map camera QVGA coordinate (320x240) to screen coordinate (1000x540)
    int screenX = map(avgCamX, 40, w - 40, 360, 640);
    int screenY = map(avgCamY, 40, h - 40, 200, 340);

    const char* defectType = (detectedPixels > 35) ? "major" : "minor";
    sendDetectionToLaptop(screenX, screenY, defectType);

    // Debounce to prevent flooding
    delay(200);
  } else {
    delay(50);
  }
}
