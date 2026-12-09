import cv2
import numpy as np

# Create test rendering of the blue industrial conveyor with both sprite and drawn fallback
w, h = 640, 480
img = np.zeros((h, w, 3), dtype=np.uint8)

# Top & Bottom Rails (Steel Stainless)
for y in range(48, 85):
    val = int(80 + 40 * np.sin((y - 48) / 37.0 * np.pi))
    img[y, :] = (val, val + 5, val + 10)

for y in range(395, 442):
    val = int(70 + 40 * np.sin((y - 395) / 47.0 * np.pi))
    img[y, :] = (val, val + 5, val + 10)

# Food-Grade Blue Conveyor Belt (y: 85 to 395)
for y in range(85, 395):
    factor = (y - 85) / 310.0
    # Vibrant blue matching Image 2
    b = int(195 - 40 * abs(factor - 0.5) * 2)
    g = int(120 - 45 * abs(factor - 0.5) * 2)
    r = int(15 - 10 * abs(factor - 0.5) * 2)
    img[y, :] = (b, g, r)

# Slat grooves
for sx in range(0, w, 52):
    cv2.line(img, (sx, 85), (sx, 395), (140, 70, 5), 2)
    cv2.line(img, (sx + 1, 85), (sx + 1, 395), (250, 220, 180), 1)

# Optical Gantry Zone (x: 220 to 415)
overlay = img.copy()
cv2.rectangle(overlay, (220, 85), (415, 395), (160, 120, 40), -1)
cv2.addWeighted(overlay, 0.25, img, 0.75, 0, img)
cv2.rectangle(img, (220, 88), (415, 392), (248, 189, 56), 2)

# Laser Line at x: 320
for lx in range(315, 326):
    alpha = 1.0 - abs(lx - 320) / 6.0
    col = (int(255 * alpha), int(240 * alpha), int(200 * alpha))
    cv2.line(img, (lx, 85), (lx, 395), col, 1)

# Reject Station at x: 440..560, y: 265..390
cv2.rectangle(img, (440, 265), (560, 390), (60, 60, 239), 2)
cv2.putText(img, "REJECT CHUTE", (450, 380), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (100, 100, 240), 1)

# Overlay PNG specimens
def overlay_png(bg, fg_path, x, y, target_w, target_h):
    fg = cv2.imread(fg_path, cv2.IMREAD_UNCHANGED)
    if fg is None: return
    fg_resized = cv2.resize(fg, (target_w, target_h), interpolation=cv2.INTER_AREA)
    x1, y1 = max(0, x - target_w // 2), max(0, y - target_h // 2)
    x2, y2 = min(bg.shape[1], x1 + target_w), min(bg.shape[0], y1 + target_h)
    crop_fg = fg_resized[0:(y2-y1), 0:(x2-x1)]
    if crop_fg.shape[2] == 4:
        alpha = crop_fg[:, :, 3] / 255.0
        # Drop shadow
        sx1, sy1 = min(bg.shape[1], x1 + 6), min(bg.shape[0], y1 + 8)
        sx2, sy2 = min(bg.shape[1], x2 + 6), min(bg.shape[0], y2 + 8)
        bg[sy1:sy2, sx1:sx2] = (bg[sy1:sy2, sx1:sx2] * 0.45).astype(np.uint8)
        for c in range(3):
            bg[y1:y2, x1:x2, c] = (1 - alpha) * bg[y1:y2, x1:x2, c] + alpha * crop_fg[:, :, c]

overlay_png(img, 'frontend/assets/specimens/real_potato_healthy_1.png', 110, 240, 115, 80)
overlay_png(img, 'frontend/assets/specimens/real_peanut_healthy.png', 320, 240, 120, 75)
overlay_png(img, 'frontend/assets/specimens/real_leaf_healthy.png', 520, 220, 110, 80)

# Reticle on peanut in optical zone
cv2.rectangle(img, (250, 195), (390, 285), (80, 220, 80), 2)
cv2.putText(img, "PASS: PEANUT POD G0", (255, 190), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (80, 240, 80), 1)

cv2.imwrite('blue_conveyor_preview.jpg', img)
print("Generated blue_conveyor_preview.jpg successfully!")
