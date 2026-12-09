import sys
import os
import json
import cv2
import numpy as np
from PIL import Image

def smart_crystal_clear(bgr, target_w):
    """Noise-free edge-masked HD enhancement: silky-smooth belt + razor-sharp specimen edges."""
    h, w, _ = bgr.shape

    # 1. Strong bilateral denoise melts away sensor grain & JPEG blocks on flat belt while preserving edges
    denoised = cv2.bilateralFilter(bgr, d=11, sigmaColor=52, sigmaSpace=52)

    # 2. Clean Lanczos4 upscale to target resolution
    if w < target_w:
        scale = target_w / float(w)
        target_h = int(round(h * scale))
        hd = cv2.resize(denoised, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)
    else:
        hd = denoised
        target_h, target_w = h, w

    # 3. Compute soft edge-structure mask so sharpening ONLY hits real object edges, never flat belt noise
    gray = cv2.cvtColor(hd, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.sqrt(gx * gx + gy * gy)
    edge_mask = np.clip((grad - 18.0) / 45.0, 0.0, 1.0)
    edge_mask = cv2.GaussianBlur(edge_mask, (9, 9), 0)[:, :, None]

    # Smooth flat background regions to wipe out any dark grain/speckles while keeping edges sharp
    smooth_bg = cv2.GaussianBlur(hd, (9, 9), 0)
    blur = cv2.GaussianBlur(hd, (0, 0), sigmaX=1.6)
    sharpened = cv2.addWeighted(hd, 1.65, blur, -0.65, 0)

    blended = (smooth_bg.astype(np.float32) * (1.0 - edge_mask) + sharpened.astype(np.float32) * edge_mask)
    final_bgr = np.clip(blended, 0, 255).astype(np.uint8)
    return final_bgr, target_w, target_h

def enhance_to_full_hd(image_path, out_hd_path, strength="ultra"):
    image_path = os.path.abspath(image_path)
    out_hd_path = os.path.abspath(out_hd_path)

    if not os.path.exists(image_path):
        return {"success": False, "error": f"File not found: {image_path}"}

    bgr = cv2.imread(image_path)
    if bgr is None:
        return {"success": False, "error": "Failed to decode image"}

    target_w = 1920 if strength == "ultra" else 1280
    final_bgr, out_w, out_h = smart_crystal_clear(bgr, target_w)
    final_rgb = cv2.cvtColor(final_bgr, cv2.COLOR_BGR2RGB)

    Image.fromarray(final_rgb).save(out_hd_path, quality=98, subsampling=0)
    return {
        "success": True,
        "width": int(out_w),
        "height": int(out_h),
        "outPath": out_hd_path,
        "bytes": int(os.path.getsize(out_hd_path))
    }

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(json.dumps({"success": False, "error": "Usage: enhance_hd.py <in_path> <out_hd_path> [strength]"}))
        sys.exit(1)
    in_p = sys.argv[1]
    out_p = sys.argv[2]
    st = sys.argv[3] if len(sys.argv) > 3 else "ultra"
    print(json.dumps(enhance_to_full_hd(in_p, out_p, st)))
