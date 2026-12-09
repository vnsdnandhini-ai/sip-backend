import re

# 1. Clean frontend/live-camera.html
html_path = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\live-camera.html"
with open(html_path, "r", encoding="utf-8") as f:
    html = f.read()

# Remove ytConveyorDropdownWrapper
html = re.sub(r'<div style="position:relative; display:inline-block;" id="ytConveyorDropdownWrapper">[\s\S]*?</div>\s*</div>', '', html)

# Remove iframe youtubeConveyorPlayer
html = re.sub(r'<iframe id="youtubeConveyorPlayer"[\s\S]*?</iframe>', '', html)

# Remove Real YouTube Conveyor button in fallback
html = re.sub(r'<button class="button" onclick="loadYoutubeConveyor[\s\S]*?</button>', '', html)

# Bump version to v=5.1
html = html.replace('js/liveCamera.js?v=5.0', 'js/liveCamera.js?v=5.1')

with open(html_path, "w", encoding="utf-8") as f:
    f.write(html)
print("Cleaned frontend/live-camera.html")

# 2. Clean frontend/js/liveCamera.js
js_path = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\js\liveCamera.js"
with open(js_path, "r", encoding="utf-8") as f:
    js = f.read()

# Remove YouTube code in applyStreamUrl
js = re.sub(
    r'  const ytPlayer = document\.getElementById\(\'youtubeConveyorPlayer\'\);[\s\S]*?loadYoutubeConveyor\(ytMatch\[1\], \'Custom YouTube Conveyor Stream\'\);\s*return;\s*}',
    '',
    js
)

# Remove YouTube code in launchSyntheticDemo
js = re.sub(
    r'  const ytPlayer = document\.getElementById\(\'youtubeConveyorPlayer\'\);[\s\S]*?window\.currentActiveYoutubeLabel = null;',
    '',
    js
)

# Remove YouTube frame grab in grabFrameFromLiveView
js = re.sub(
    r'  if \(window\.currentActiveYoutubeId\) {[\s\S]*?return c\.toDataURL\(\'image/jpeg\', 0\.85\);\s*}\s*}',
    '',
    js
)

# Remove trailing YouTube integration functions block
js = re.sub(
    r'// -{10,}\s*// YouTube Industrial Conveyor Stream Integration[\s\S]*?window\.loadYoutubeConveyor = loadYoutubeConveyor;\s*',
    '',
    js
)

with open(js_path, "w", encoding="utf-8") as f:
    f.write(js)
print("Cleaned frontend/js/liveCamera.js")
