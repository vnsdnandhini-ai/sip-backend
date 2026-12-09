import cv2
import numpy as np

# 1. Create a 640x480 canvas
w, h = 640, 480
img = np.zeros((h, w, 3), dtype=np.uint8)

# Background: dark factory chassis
img[:] = (26, 15, 10) # BGR: #0a0f1d

# Conveyor Rails: top (48..85) and bottom (395..442)
img[48:85, :] = (43, 32, 22)
img[395:442, :] = (43, 32, 22)

# Industrial Blue Belt (y: 85 to 395)
for y in range(85, 395):
    factor = (y - 85) / 310.0
    # Gradient between deep navy and industrial blue
    b = int(140 - 50 * abs(factor - 0.5) * 2)
    g = int(70 - 30 * abs(factor - 0.5) * 2)
    r = int(25 - 15 * abs(factor - 0.5) * 2)
    img[y, :] = (b, g, r)

# Belt slats
for sx in range(0, w, 55):
    cv2.line(img, (sx, 85), (sx, 395), (60, 30, 10), 2)
    cv2.line(img, (sx + 1, 85), (sx + 1, 395), (180, 120, 50), 1)

# Optical zone (x: 230 to 410)
overlay = img.copy()
cv2.rectangle(overlay, (230, 85), (410, 395), (100, 70, 20), -1)
cv2.addWeighted(overlay, 0.25, img, 0.75, 0, img)
cv2.rectangle(img, (230, 88), (410, 392), (248, 189, 56), 2) # Cyan border

# Laser beam
cv2.line(img, (320, 85), (320, 395), (255, 255, 255), 3)

# Function to alpha blend PNG onto canvas
def overlay_png(bg, fg_path, x, y, target_w, target_h):
    fg = cv2.imread(fg_path, cv2.IMREAD_UNCHANGED)
    if fg is None:
        print("Could not load", fg_path)
        return
    fg_resized = cv2.resize(fg, (target_w, target_h), interpolation=cv2.INTER_AREA)
    x1, y1 = max(0, x - target_w // 2), max(0, y - target_h // 2)
    x2, y2 = min(bg.shape[1], x1 + target_w), min(bg.shape[0], y1 + target_h)
    
    crop_fg = fg_resized[0:(y2-y1), 0:(x2-x1)]
    if crop_fg.shape[2] == 4:
        alpha = crop_fg[:, :, 3] / 255.0
        for c in range(3):
            bg[y1:y2, x1:x2, c] = (1 - alpha) * bg[y1:y2, x1:x2, c] + alpha * crop_fg[:, :, c]

# Overlay specimens
overlay_png(img, 'frontend/assets/specimens/real_potato_healthy_1.png', 140, 240, 110, 80)
overlay_png(img, 'frontend/assets/specimens/real_peanut_healthy.png', 320, 240, 115, 75)
overlay_png(img, 'frontend/assets/specimens/real_leaf_healthy.png', 480, 240, 110, 80)

cv2.imwrite('test_render.jpg', img)
print("Rendered test_render.jpg successfully!")
