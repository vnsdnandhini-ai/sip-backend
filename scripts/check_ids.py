import re

with open('frontend/live-camera.html', 'r', encoding='utf-8') as f:
    html = f.read()

with open('frontend/js/liveCamera.js', 'r', encoding='utf-8') as f:
    js = f.read()

ids = set(re.findall(r"document\.getElementById\(['\"]([^'\"]+)['\"]\)", js))
print(f'Total element IDs in JS: {len(ids)}')

missing = []
for el_id in sorted(ids):
    if f'id="{el_id}"' not in html and f"id='{el_id}'" not in html:
        missing.append(el_id)

print(f'Missing IDs in HTML ({len(missing)}):', missing)
