import os
import random
import cv2
import numpy as np
from PIL import Image, ImageEnhance

DATASET_DIR = os.path.abspath('yolo_nut_dataset')
IMG_TRAIN_DIR = os.path.join(DATASET_DIR, 'images', 'train')
IMG_VAL_DIR = os.path.join(DATASET_DIR, 'images', 'val')
LBL_TRAIN_DIR = os.path.join(DATASET_DIR, 'labels', 'train')
LBL_VAL_DIR = os.path.join(DATASET_DIR, 'labels', 'val')

for d in [IMG_TRAIN_DIR, IMG_VAL_DIR, LBL_TRAIN_DIR, LBL_VAL_DIR]:
    os.makedirs(d, exist_ok=True)

user_img_path = 'backend/uploads/id-hgig62ip-1795767738669.jpg'
if os.path.exists(user_img_path):
    base_bg = Image.open(user_img_path).convert('RGB')
else:
    base_bg = Image.new('RGB', (640, 480), color=(140, 195, 220))

W, H = 640, 480

sim_assets = os.path.abspath('standalone-conveyor-sim/assets')
healthy_files = []
defect_files = []

if os.path.exists(sim_assets):
    for f in os.listdir(sim_assets):
        p = os.path.join(sim_assets, f)
        if 'healthy' in f.lower() and f.lower().endswith(('.png', '.jpg')):
            healthy_files.append(p)
        elif 'defect' in f.lower() and f.lower().endswith(('.png', '.jpg')):
            defect_files.append(p)

print(f"Loaded {len(healthy_files)} healthy nut assets, {len(defect_files)} defective nut assets.")

user_np = np.array(base_bg)
real_healthy_crop = Image.fromarray(user_np[275:360, 65:205])
real_defect_crop = Image.fromarray(user_np[290:365, 355:485])

def augment_specimen(pil_img):
    max_dim = random.randint(75, 125)
    pil_img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    angle = random.uniform(-45, 45)
    pil_img = pil_img.rotate(angle, expand=True, resample=Image.BICUBIC)
    
    enhancer = ImageEnhance.Brightness(pil_img)
    pil_img = enhancer.enhance(random.uniform(0.88, 1.15))
    
    if random.random() > 0.5:
        pil_img = pil_img.transpose(Image.FLIP_LEFT_RIGHT)
    if random.random() > 0.5:
        pil_img = pil_img.transpose(Image.FLIP_TOP_BOTTOM)
        
    return pil_img

def generate_sample(index, is_val=False):
    bg = base_bg.copy()
    bg_enhancer = ImageEnhance.Brightness(bg)
    bg = bg_enhancer.enhance(random.uniform(0.92, 1.08))
    
    bboxes = []
    
    if index == 0:
        bg = base_bg.copy()
        bboxes = [
            (0, (70 + 202) / (2.0 * W), (280 + 355) / (2.0 * H), (202 - 70) / float(W), (355 - 280) / float(H)),
            (1, (361 + 478) / (2.0 * W), (298 + 361) / (2.0 * H), (478 - 361) / float(W), (361 - 298) / float(H))
        ]
    else:
        num_items = random.randint(1, 3)
        occupied = []
        
        for _ in range(num_items):
            is_defect = random.random() > 0.5
            class_id = 1 if is_defect else 0
            
            if random.random() < 0.45:
                spec = real_defect_crop.copy() if is_defect else real_healthy_crop.copy()
            else:
                files = defect_files if is_defect else healthy_files
                if files:
                    spec = Image.open(random.choice(files)).convert('RGBA')
                else:
                    spec = real_defect_crop.copy() if is_defect else real_healthy_crop.copy()
                    
            spec = augment_specimen(spec)
            sw, sh = spec.size
            
            min_y = 160
            max_y = max(min_y + 10, H - sh - 30)
            min_x = 40
            max_x = max(min_x + 10, W - sw - 40)
            
            placed = False
            for _ in range(20):
                px = random.randint(min_x, max_x)
                py = random.randint(min_y, max_y)
                
                overlap = False
                for (ox, oy, ow, oh) in occupied:
                    if not (px + sw < ox - 10 or px > ox + ow + 10 or py + sh < oy - 10 or py > oy + oh + 10):
                        overlap = True
                        break
                if not overlap:
                    placed = True
                    break
                    
            if placed:
                occupied.append((px, py, sw, sh))
                if spec.mode == 'RGBA':
                    bg.paste(spec, (px, py), spec)
                else:
                    bg.paste(spec, (px, py))
                    
                xc = (px + sw / 2.0) / W
                yc = (py + sh / 2.0) / H
                norm_w = sw / float(W)
                norm_h = sh / float(H)
                bboxes.append((class_id, xc, yc, norm_w, norm_h))

    prefix = 'val' if is_val else 'train'
    img_dest = os.path.join(IMG_VAL_DIR if is_val else IMG_TRAIN_DIR, f'nut_{prefix}_{index:03d}.jpg')
    lbl_dest = os.path.join(LBL_VAL_DIR if is_val else LBL_TRAIN_DIR, f'nut_{prefix}_{index:03d}.txt')
    
    bg.save(img_dest, quality=95)
    with open(lbl_dest, 'w') as f:
        for b in bboxes:
            f.write(f"{b[0]} {b[1]:.6f} {b[2]:.6f} {b[3]:.6f} {b[4]:.6f}\n")

for i in range(75):
    generate_sample(i, is_val=False)
print("Generated 75 training samples.")

for i in range(18):
    generate_sample(i, is_val=True)
print("Generated 18 validation samples.")

yaml_path = DATASET_DIR.replace('\\', '/')
yaml_content = f"""path: {yaml_path}
train: images/train
val: images/val

names:
  0: healthy_nut
  1: defective_nut
"""

with open(os.path.join(DATASET_DIR, 'data.yaml'), 'w') as f:
    f.write(yaml_content)

print(f"Dataset successfully created at {yaml_path}/data.yaml")
