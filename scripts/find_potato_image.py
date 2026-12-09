import os, glob, cv2
import numpy as np

user_dir = r'C:\Users\sri kanisha engineer\.gemini\antigravity\brain\7c20accb-66ed-483a-8047-6f1344cad316\.user_uploaded'
files = glob.glob(os.path.join(user_dir, '*.*'))
print(f'Total user files: {len(files)}')

for f in files:
    img = cv2.imread(f)
    if img is None: continue
    # Check if image has strong blue channel (blue conveyor belt)
    mean_bgr = img.mean(axis=(0, 1))
    # If blue is significantly higher than red
    if mean_bgr[0] > mean_bgr[2] * 1.3 and img.shape[0] > 300:
        print(os.path.basename(f), img.shape, 'BGR:', mean_bgr)
