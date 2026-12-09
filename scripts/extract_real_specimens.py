import cv2
import numpy as np
import os

user_ref = r'C:\Users\sri kanisha engineer\.gemini\antigravity\brain\7c20accb-66ed-483a-8047-6f1344cad316\.user_uploaded\media_1795427146800_e1317742.jpg'
out_dir = r'c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\assets\specimens'
os.makedirs(out_dir, exist_ok=True)

img = cv2.imread(user_ref)
if img is not None:
    h, w = img.shape[:2]
    # Crop clean potato specimens from user's blue conveyor reference photo
    # Potato 1: near center
    crops = [
        ("potato_clean_1.png", (int(h*0.48), int(h*0.62), int(w*0.35), int(w*0.48))),
        ("potato_clean_2.png", (int(h*0.58), int(h*0.72), int(w*0.65), int(w*0.78))),
        ("potato_defect_1.png", (int(h*0.65), int(h*0.80), int(w*0.45), int(w*0.60)))
    ]
    for name, (y1, y2, x1, x2) in crops:
        patch = img[y1:y2, x1:x2].copy()
        # Convert to HSV to separate blue conveyor belt from potato
        hsv = cv2.cvtColor(patch, cv2.COLOR_BGR2HSV)
        # Blue belt mask in HSV
        blue_mask = cv2.inRange(hsv, np.array([95, 70, 40]), np.array([135, 255, 255]))
        # Potato mask is inverse of blue
        potato_mask = cv2.bitwise_not(blue_mask)
        # Clean mask with morphological operations
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        potato_mask = cv2.morphologyEx(potato_mask, cv2.MORPH_OPEN, kernel)
        potato_mask = cv2.morphologyEx(potato_mask, cv2.MORPH_CLOSE, kernel)
        potato_mask = cv2.GaussianBlur(potato_mask, (5, 5), 0)
        
        # Build 4-channel BGRA image
        bgra = cv2.cvtColor(patch, cv2.COLOR_BGR2BGRA)
        bgra[:, :, 3] = potato_mask
        
        # Trim transparent borders
        coords = cv2.findNonZero(potato_mask)
        if coords is not None:
            bx, by, bw, bh = cv2.boundingRect(coords)
            if bw > 20 and bh > 20:
                bgra = bgra[by:by+bh, bx:bx+bw]
        
        # Save as clean 140x100 PNG
        bgra_final = cv2.resize(bgra, (140, 100), interpolation=cv2.INTER_AREA)
        cv2.imwrite(os.path.join(out_dir, name), bgra_final)
        print(f"Saved {name} ({bgra_final.shape})")

# 2. Extract clean leaf from real_healthy_leaf.jpg (white background)
leaf_path = r'c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\assets\real_healthy_leaf.jpg'
leaf_img = cv2.imread(leaf_path)
if leaf_img is not None:
    # White background thresholding
    gray = cv2.cvtColor(leaf_img, cv2.COLOR_BGR2GRAY)
    _, mask = cv2.threshold(gray, 240, 255, cv2.THRESH_BINARY_INV)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.GaussianBlur(mask, (3, 3), 0)
    
    bgra_leaf = cv2.cvtColor(leaf_img, cv2.COLOR_BGR2BGRA)
    bgra_leaf[:, :, 3] = mask
    
    coords = cv2.findNonZero(mask)
    if coords is not None:
        bx, by, bw, bh = cv2.boundingRect(coords)
        bgra_leaf = bgra_leaf[by:by+bh, bx:bx+bw]
    
    # Healthy leaf
    leaf_clean = cv2.resize(bgra_leaf, (140, 95), interpolation=cv2.INTER_AREA)
    cv2.imwrite(os.path.join(out_dir, "leaf_clean_healthy.png"), leaf_clean)
    print("Saved leaf_clean_healthy.png")
    
    # Defect leaf: add foliar blight lesion spots (brown/cercospora)
    leaf_defect = leaf_clean.copy()
    cv2.circle(leaf_defect, (50, 45), 14, (20, 40, 100, 255), -1)
    cv2.circle(leaf_defect, (85, 55), 18, (15, 30, 80, 255), -1)
    cv2.circle(leaf_defect, (105, 38), 10, (25, 50, 120, 255), -1)
    cv2.imwrite(os.path.join(out_dir, "leaf_clean_defect.png"), leaf_defect)
    print("Saved leaf_clean_defect.png")

print("All extractions complete!")
