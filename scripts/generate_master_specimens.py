import cv2
import numpy as np
import os
import math

out_dir = r'c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\assets\specimens'
os.makedirs(out_dir, exist_ok=True)

def create_potato(is_defect=False):
    w, h = 160, 110
    img = np.zeros((h, w, 4), dtype=np.uint8)
    cx, cy = w // 2, h // 2
    
    # Organic potato contour
    pts = []
    n_pts = 40
    np.random.seed(42 if not is_defect else 99)
    for i in range(n_pts):
        angle = 2 * math.pi * i / n_pts
        rx = 62 + 6 * math.sin(2 * angle) + 4 * math.cos(3 * angle) + np.random.uniform(-2, 2)
        ry = 42 + 4 * math.cos(2 * angle) + 3 * math.sin(3 * angle) + np.random.uniform(-2, 2)
        x = int(cx + rx * math.cos(angle))
        y = int(cy + ry * math.sin(angle))
        pts.append([x, y])
    pts = np.array(pts, dtype=np.int32)
    
    # Fill mask
    mask = np.zeros((h, w), dtype=np.uint8)
    cv2.fillPoly(mask, [pts], 255)
    
    # Base skin texture
    base = np.zeros((h, w, 3), dtype=np.uint8)
    for y in range(h):
        for x in range(w):
            if mask[y, x]:
                # Radial gradient for 3D spherical volume
                dx = (x - (cx - 10)) / 60.0
                dy = (y - (cy - 8)) / 40.0
                dist = math.sqrt(dx*dx + dy*dy)
                shade = max(0.4, 1.0 - 0.5 * dist)
                # Golden buff potato skin: BGR ~ (95, 150, 195)
                b = int(np.clip(75 * shade + np.random.normal(0, 3), 40, 110))
                g = int(np.clip(135 * shade + np.random.normal(0, 4), 80, 180))
                r = int(np.clip(185 * shade + np.random.normal(0, 5), 110, 230))
                base[y, x] = (b, g, r)
                
    # Potato eyes / dimples
    eyes = [(cx - 30, cy - 10), (cx + 25, cy + 8), (cx - 5, cy + 18), (cx + 10, cy - 18)]
    for ex, ey in eyes:
        cv2.circle(base, (ex, ey), 3, (40, 75, 110), -1)
        cv2.ellipse(base, (ex+1, ey), (5, 2), 20, 0, 360, (60, 100, 140), 1)
        
    if is_defect:
        # Green solanine blight patch
        cv2.circle(base, (cx - 15, cy), 20, (30, 130, 70), -1)
        cv2.circle(base, (cx - 10, cy + 5), 15, (20, 110, 50), -1)
        # Dark fungal scab
        cv2.circle(base, (cx + 20, cy - 5), 10, (15, 25, 40), -1)
        cv2.circle(base, (cx + 28, cy - 2), 6, (10, 20, 30), -1)
        
    # Soft anti-aliased edge
    mask = cv2.GaussianBlur(mask, (3, 3), 0)
    img[:, :, :3] = base
    img[:, :, 3] = mask
    return img

def create_peanut(is_defect=False):
    w, h = 170, 100
    img = np.zeros((h, w, 4), dtype=np.uint8)
    cx, cy = w // 2, h // 2
    
    # Double-lobed peanut shell
    mask = np.zeros((h, w), dtype=np.uint8)
    cv2.circle(mask, (cx - 30, cy), 32, 255, -1)
    cv2.circle(mask, (cx + 30, cy), 28, 255, -1)
    # Bridge waist
    pts = np.array([[cx - 20, cy - 26], [cx + 20, cy - 23], [cx + 20, cy + 23], [cx - 20, cy + 26]], dtype=np.int32)
    cv2.fillPoly(mask, [pts], 255)
    
    # Texture
    base = np.zeros((h, w, 3), dtype=np.uint8)
    for y in range(h):
        for x in range(w):
            if mask[y, x]:
                # Light tan / husk: BGR ~ (115, 175, 215)
                dx = (x - (cx - 5)) / 65.0
                dy = (y - (cy - 5)) / 30.0
                shade = max(0.45, 1.0 - 0.45 * math.sqrt(dx*dx + dy*dy))
                b = int(np.clip(100 * shade + np.random.normal(0, 4), 60, 140))
                g = int(np.clip(160 * shade + np.random.normal(0, 5), 110, 200))
                r = int(np.clip(205 * shade + np.random.normal(0, 5), 140, 240))
                base[y, x] = (b, g, r)
                
    # Husk reticulated ridges
    for lx in range(cx - 55, cx + 55, 8):
        cv2.line(base, (lx, cy - 25), (lx + 4, cy + 25), (70, 120, 160), 1)
    for ly in range(cy - 20, cy + 21, 8):
        cv2.line(base, (cx - 50, ly), (cx + 50, ly), (80, 130, 170), 1)
        
    if is_defect:
        # Aflatoxin black mold / puncture
        cv2.circle(base, (cx - 15, cy - 5), 12, (15, 20, 25), -1)
        cv2.circle(base, (cx + 20, cy + 8), 9, (20, 30, 45), -1)
        
    mask = cv2.GaussianBlur(mask, (3, 3), 0)
    img[:, :, :3] = base
    img[:, :, 3] = mask
    return img

def create_almond_nut(is_defect=False):
    w, h = 150, 95
    img = np.zeros((h, w, 4), dtype=np.uint8)
    cx, cy = w // 2, h // 2
    
    # Teardrop almond
    pts = []
    n_pts = 40
    for i in range(n_pts):
        ang = 2 * math.pi * i / n_pts
        # Asymmetric teardrop
        rx = 50 * (1.0 + 0.3 * math.cos(ang))
        ry = 32 * math.sin(ang)
        x = int(cx + rx * math.cos(ang))
        y = int(cy + ry)
        pts.append([x, y])
    pts = np.array(pts, dtype=np.int32)
    mask = np.zeros((h, w), dtype=np.uint8)
    cv2.fillPoly(mask, [pts], 255)
    
    base = np.zeros((h, w, 3), dtype=np.uint8)
    for y in range(h):
        for x in range(w):
            if mask[y, x]:
                # Amber brown: BGR ~ (35, 75, 160)
                dy = (y - cy) / 30.0
                shade = max(0.5, 1.0 - 0.4 * abs(dy))
                b = int(np.clip(30 * shade + np.random.normal(0, 3), 15, 60))
                g = int(np.clip(70 * shade + np.random.normal(0, 4), 40, 110))
                r = int(np.clip(160 * shade + np.random.normal(0, 5), 100, 210))
                base[y, x] = (b, g, r)
    # Nut grooves
    for gy in range(cy - 20, cy + 21, 6):
        cv2.line(base, (cx - 40, gy), (cx + 40, gy), (20, 50, 110), 1)
        
    if is_defect:
        cv2.circle(base, (cx, cy), 10, (10, 15, 20), -1) # Borehole
        cv2.circle(base, (cx + 15, cy - 8), 8, (15, 25, 40), -1)
        
    mask = cv2.GaussianBlur(mask, (3, 3), 0)
    img[:, :, :3] = base
    img[:, :, 3] = mask
    return img

# Save all specimens
pot_h = create_potato(False)
pot_d = create_potato(True)
pnt_h = create_peanut(False)
pnt_d = create_peanut(True)
nut_h = create_almond_nut(False)
nut_d = create_almond_nut(True)

# Use real leaf from previous extraction
leaf_h = cv2.imread(os.path.join(out_dir, 'leaf_clean_healthy.png'), cv2.IMREAD_UNCHANGED)
leaf_d = cv2.imread(os.path.join(out_dir, 'leaf_clean_defect.png'), cv2.IMREAD_UNCHANGED)

cv2.imwrite(os.path.join(out_dir, 'master_potato_healthy.png'), pot_h)
cv2.imwrite(os.path.join(out_dir, 'master_potato_defect.png'), pot_d)
cv2.imwrite(os.path.join(out_dir, 'master_peanut_healthy.png'), pnt_h)
cv2.imwrite(os.path.join(out_dir, 'master_peanut_defect.png'), pnt_d)
cv2.imwrite(os.path.join(out_dir, 'master_nut_healthy.png'), nut_h)
cv2.imwrite(os.path.join(out_dir, 'master_nut_defect.png'), nut_d)

print("Master specimens created!")
