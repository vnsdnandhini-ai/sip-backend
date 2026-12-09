import os
import glob
import random
import cv2
import numpy as np
from PIL import Image, ImageEnhance

MODEL_PATH = os.path.abspath("backend/models/region_classifier.npz")
os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)

# Classes:
# 0: glare_light (overhead bar, right-side specular reflection, bottom corner glow, belt noise)
# 1: healthy_nut
# 2: defective_nut
# 3: healthy_leaf
# 4: defective_leaf

def extract_region_features(img_bgr, x1, y1, x2, y2):
    """Extract 22 invariant chromatic, edge, gradient, and geometric features for a bounding box."""
    h_img, w_img, _ = img_bgr.shape
    x1c, y1c = max(0, int(x1)), max(0, int(y1))
    x2c, y2c = min(w_img, int(x2)), min(h_img, int(y2))
    bw = max(1, x2c - x1c)
    bh = max(1, y2c - y1c)

    roi_bgr = img_bgr[y1c:y2c, x1c:x2c]
    roi_rgb = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2RGB)
    roi_hsv = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2HSV)
    roi_gray = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2GRAY)

    r = roi_rgb[:, :, 0].astype(np.float32)
    g = roi_rgb[:, :, 1].astype(np.float32)
    b = roi_rgb[:, :, 2].astype(np.float32)
    hh = roi_hsv[:, :, 0].astype(np.float32)
    ss = roi_hsv[:, :, 1].astype(np.float32)
    vv = roi_hsv[:, :, 2].astype(np.float32)

    # Edge sharpness (Sobel magnitude)
    gx = cv2.Sobel(roi_gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(roi_gray, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.sqrt(gx * gx + gy * gy)
    lap = np.abs(cv2.Laplacian(roi_gray, cv2.CV_32F))

    # Core vs border saturation (glare has desaturated bright core)
    ch1, ch2 = bh // 4, max(bh // 4 + 1, 3 * bh // 4)
    cw1, cw2 = bw // 4, max(bw // 4 + 1, 3 * bw // 4)
    core_s = float(np.mean(ss[ch1:ch2, cw1:cw2]))
    core_v = float(np.mean(vv[ch1:ch2, cw1:cw2]))

    exg = 2.0 * g - r - b
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Fraction of dark/necrotic pixels vs bright/desaturated pixels
    dark_frac = float(np.mean(lum < 120))
    desat_bright_frac = float(np.mean((ss < 70) & (vv > 140)))
    green_frac = float(np.mean((g > b + 20) & (hh >= 22) & (hh <= 85)))
    warm_nut_frac = float(np.mean((r > g + 10) & (r - b > 35) & (ss >= 100)))

    aspect = float(max(bw, bh)) / float(max(1, min(bw, bh)))
    touches_top_bar = 1.0 if y1c < 145 else 0.0

    # Pure position-invariant intrinsic features (works at ANY x, y in ANY image)
    feats = np.array([
        float(np.mean(r)), float(np.mean(g)), float(np.mean(b)),
        float(np.mean(hh)), float(np.mean(ss)), float(np.mean(vv)),
        float(np.percentile(ss, 10)), float(np.percentile(ss, 90)),
        core_s, core_v,
        float(np.mean(exg)), float(np.mean(r - b)), float(np.mean(g - b)),
        float(np.mean(grad)), float(np.percentile(grad, 90)), float(np.mean(lap)),
        dark_frac, desat_bright_frac, green_frac, warm_nut_frac,
        aspect, touches_top_bar
    ], dtype=np.float32)
    return feats

def build_dataset():
    X, y = [], []

    img_f0 = cv2.imread("backend/uploads/id-f0bawirt-1795776008132.jpg")
    img_dg = cv2.imread("backend/uploads/id-dg73dm6r-1795776304776.jpg")
    img_hg = cv2.imread("backend/uploads/id-hgig62ip-1795767738669.jpg")
    img_y0 = cv2.imread("backend/uploads/id-y0s3wdi8-1788344055466.jpg")
    img_yl = cv2.imread("backend/uploads/id-ylt32418-1790262769009.jpg")
    img_v16 = cv2.imread("backend/uploads/id-v16guon1-1796123093052.jpg")

    # Ground-truth real boxes from captures
    real_boxes = [
        # Glare lights & background reflections (Class 0)
        (img_f0, (70, 45, 290, 125), 0),    # Top-left LED light bar
        (img_f0, (350, 45, 450, 120), 0),   # Top-middle LED spot
        (img_f0, (510, 145, 635, 225), 0),  # Right-side horizontal glare light
        (img_f0, (535, 165, 610, 240), 0),  # Right-side cropped glare
        (img_f0, (160, 130, 260, 195), 0),  # White belt hotspot
        (img_dg, (30, 15, 190, 105), 0),    # Top-left LED bar
        (img_dg, (310, 15, 410, 95), 0),    # Top-mid LED spot
        (img_dg, (485, 125, 635, 225), 0),  # Right-side horizontal glare light
        (img_dg, (505, 165, 610, 220), 0),  # Right-side cropped glare
        (img_dg, (0, 365, 115, 475), 0),    # Bottom-left table/finger glare
        (img_dg, (180, 220, 310, 320), 0),  # Empty blue belt
        (img_dg, (250, 140, 380, 240), 0),  # Empty blue belt
        (img_dg, (400, 370, 520, 440), 0),  # Shaded empty greenish belt
        (img_hg, (355, 340, 615, 435), 0),  # Shaded empty greenish belt in hgig62ip

        # Healthy Nuts (Class 1)
        (img_f0, (32, 162, 178, 274), 1),   # Left healthy nut
        (img_f0, (480, 236, 582, 306), 1),  # Right smooth healthy/clean nut
        (img_v16, (177, 699, 270, 750), 1), # Pale ivory cashew #1
        (img_v16, (400, 592, 526, 672), 1), # Pale ivory cashew #2

        # Defective Nuts (Class 2)
        (img_f0, (258, 188, 388, 287), 2),  # Center blemished nut

        # Healthy Leaves (Class 3)
        (img_dg, (50, 178, 180, 300), 3),   # Left monstera leaf
        (img_dg, (314, 355, 392, 414), 3),  # Center small yellow-green leaf
        (img_dg, (478, 302, 635, 386), 3),  # Right dark green leaf
        (img_y0, (50, 50, 220, 220), 3),    # Real healthy leaf crop
        # Defective Leaves (Class 4)
        (img_yl, (25, 130, 238, 240), 4),   # Real diseased leaf crop
    ]

    for img, box, cls in real_boxes:
        if img is None:
            continue
        x1, y1, x2, y2 = box
        # Add jittered variations of every real box
        for _ in range(35):
            dx1 = random.randint(-8, 8)
            dy1 = random.randint(-8, 8)
            dx2 = random.randint(-8, 8)
            dy2 = random.randint(-8, 8)
            aug = img.copy()
            alpha = random.uniform(0.85, 1.15)
            aug = np.clip(aug.astype(np.float32) * alpha, 0, 255).astype(np.uint8)
            X.append(extract_region_features(aug, x1 + dx1, y1 + dy1, x2 + dx2, y2 + dy2))
            y.append(cls)

    # Composite standalone-conveyor-sim assets onto real glare backgrounds for generalization
    sim_dir = os.path.abspath("standalone-conveyor-sim/assets")
    bg_choices = [b for b in [img_f0, img_dg] if b is not None]
    asset_groups = [
        (1, glob.glob(os.path.join(sim_dir, "*nut_healthy*.png")) + glob.glob(os.path.join(sim_dir, "*cashew_healthy*.png"))),
        (2, glob.glob(os.path.join(sim_dir, "*nut_defect*.png")) + glob.glob(os.path.join(sim_dir, "*cashew_defect*.png"))),
        (3, glob.glob(os.path.join(sim_dir, "*leaf_healthy*.png"))),
        (4, glob.glob(os.path.join(sim_dir, "*leaf_defect*.png"))),
    ]

    for cls, files in asset_groups:
        for fpath in files:
            pil_obj = Image.open(fpath).convert("RGBA")
            for _ in range(25):
                bg_bgr = random.choice(bg_choices).copy()
                bg_pil = Image.fromarray(cv2.cvtColor(bg_bgr, cv2.COLOR_BGR2RGB))
                obj = pil_obj.copy()
                sz = random.randint(60, 125)
                obj.thumbnail((sz, sz), Image.Resampling.LANCZOS)
                obj = obj.rotate(random.uniform(-45, 45), expand=True)
                obj = ImageEnhance.Brightness(obj).enhance(random.uniform(0.85, 1.15))
                ow, oh = obj.size
                px = random.randint(40, max(45, 600 - ow))
                py = random.randint(165, max(170, 425 - oh))
                bg_pil.paste(obj, (px, py), obj)
                comp_bgr = cv2.cvtColor(np.array(bg_pil), cv2.COLOR_RGB2BGR)
                # Simulate ESP32-CAM motion/focus blur on 50% of synthetic samples
                if random.random() < 0.5:
                    k = random.choice([3, 5])
                    comp_bgr = cv2.GaussianBlur(comp_bgr, (k, k), 0)
                X.append(extract_region_features(comp_bgr, px, py, px + ow, py + oh))
                y.append(cls)

    return np.array(X, dtype=np.float32), np.array(y, dtype=np.int32)

def main():
    X, y = build_dataset()
    print(f"Dataset built: {X.shape[0]} samples, {X.shape[1]} features")
    for cls_id, name in [(0, "glare_light"), (1, "healthy_nut"), (2, "defective_nut"), (3, "healthy_leaf"), (4, "defective_leaf")]:
        print(f"  Class {cls_id} ({name}): {int(np.sum(y == cls_id))} samples")

    # Shuffle & split 85/15
    idx = np.arange(len(y))
    np.random.seed(42)
    np.random.shuffle(idx)
    X, y = X[idx], y[idx]
    split = int(0.85 * len(y))
    X_tr, y_tr = X[:split], y[:split]
    X_va, y_va = X[split:], y[split:]

    # Standardize features
    mean = X_tr.mean(axis=0)
    std = X_tr.std(axis=0) + 1e-6
    X_tr_n = (X_tr - mean) / std
    X_va_n = (X_va - mean) / std

    # 2-layer MLP (25 -> 64 -> 5) trained with Adam
    rng = np.random.default_rng(42)
    D, H, C = X_tr_n.shape[1], 64, 5
    W1 = rng.normal(0, np.sqrt(2.0 / D), (D, H)).astype(np.float32)
    b1 = np.zeros(H, dtype=np.float32)
    W2 = rng.normal(0, np.sqrt(2.0 / H), (H, C)).astype(np.float32)
    b2 = np.zeros(C, dtype=np.float32)

    lr = 0.01
    reg = 1e-3
    N = len(y_tr)
    Y_oh = np.eye(C, dtype=np.float32)[y_tr]

    mW1, vW1 = np.zeros_like(W1), np.zeros_like(W1)
    mb1, vb1 = np.zeros_like(b1), np.zeros_like(b1)
    mW2, vW2 = np.zeros_like(W2), np.zeros_like(W2)
    mb2, vb2 = np.zeros_like(b2), np.zeros_like(b2)

    for epoch in range(1, 501):
        z1 = X_tr_n @ W1 + b1
        a1 = np.maximum(0, z1)
        logits = a1 @ W2 + b2
        logits -= logits.max(axis=1, keepdims=True)
        exp_l = np.exp(logits)
        probs = exp_l / exp_l.sum(axis=1, keepdims=True)

        dlog = (probs - Y_oh) / N
        dW2 = a1.T @ dlog + reg * W2
        db2 = dlog.sum(axis=0)
        da1 = dlog @ W2.T
        dz1 = da1 * (z1 > 0)
        dW1 = X_tr_n.T @ dz1 + reg * W1
        db1 = dz1.sum(axis=0)

        for p, dp, m, v in [(W1, dW1, mW1, vW1), (b1, db1, mb1, vb1), (W2, dW2, mW2, vW2), (b2, db2, mb2, vb2)]:
            m[:] = 0.9 * m + 0.1 * dp
            v[:] = 0.999 * v + 0.001 * (dp * dp)
            m_hat = m / (1.0 - 0.9 ** epoch)
            v_hat = v / (1.0 - 0.999 ** epoch)
            p -= lr * m_hat / (np.sqrt(v_hat) + 1e-8)

    # Evaluate validation accuracy
    z1_v = np.maximum(0, X_va_n @ W1 + b1)
    logits_v = z1_v @ W2 + b2
    pred_va = np.argmax(logits_v, axis=1)
    acc = float(np.mean(pred_va == y_va) * 100.0)
    print(f"Validation Accuracy: {acc:.2f}% ({int(np.sum(pred_va == y_va))}/{len(y_va)})")

    # Per-class accuracy
    for cls_id, name in [(0, "glare_light"), (1, "healthy_nut"), (2, "defective_nut"), (3, "healthy_leaf"), (4, "defective_leaf")]:
        m_c = (y_va == cls_id)
        if np.any(m_c):
            c_acc = float(np.mean(pred_va[m_c] == cls_id) * 100.0)
            print(f"  Val Class {cls_id} ({name}): {c_acc:.1f}% ({int(np.sum(pred_va[m_c] == cls_id))}/{int(np.sum(m_c))})")

    np.savez(MODEL_PATH, mean=mean, std=std, W1=W1, b1=b1, W2=W2, b2=b2)
    print(f"Saved trained bounded-region classifier to: {MODEL_PATH}")

if __name__ == "__main__":
    main()
