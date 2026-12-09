import os

target_path = os.path.abspath('frontend/js/liveCamera.js')
print("Target path:", target_path)

with open(target_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

print(f"Total lines originally: {len(lines)}")

# Find index of 'function launchSyntheticDemo() {'
# and index of 'function grabFrameFromLiveView() {'
start_idx = -1
end_idx = -1

for i, line in enumerate(lines):
    if line.strip() == 'function launchSyntheticDemo() {':
        start_idx = i
        break

for i, line in enumerate(lines):
    if line.strip() == 'function grabFrameFromLiveView() {':
        end_idx = i
        break

print(f"start_idx (launchSyntheticDemo): {start_idx}")
print(f"end_idx (grabFrameFromLiveView): {end_idx}")

if start_idx != -1 and end_idx != -1 and end_idx > start_idx:
    replacement = [
        "function launchSyntheticDemo() {\n",
        "  // Synthetic demo conveyor permanently removed per operator instruction.\n",
        "  // Live viewport strictly shows real ESP32-CAM stream or webcam hardware.\n",
        "  const fallback = document.getElementById('streamOfflineFallback');\n",
        "  if (fallback) fallback.style.display = 'flex';\n",
        "}\n\n"
    ]
    new_lines = lines[:start_idx] + replacement + lines[end_idx:]
    with open(target_path, 'w', encoding='utf-8') as f:
        f.writelines(new_lines)
    print(f"Replacement successful! New total lines: {len(new_lines)}")
else:
    print("Could not find start or end index!")
