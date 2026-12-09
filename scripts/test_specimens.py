import re
import base64

with open('frontend/js/specimenAssets.js', 'r', encoding='utf-8') as f:
    content = f.read()

pattern = r'window\.specimenAssets\.(\w+)\.src\s*=\s*"data:image/png;base64,([^"]+)"'
matches = re.findall(pattern, content)
print(f"Found {len(matches)} base64 images")
for name, b64 in matches:
    try:
        data = base64.b64decode(b64)
        print(f"{name}: OK ({len(data)} bytes)")
    except Exception as e:
        print(f"{name}: ERROR: {e}")
