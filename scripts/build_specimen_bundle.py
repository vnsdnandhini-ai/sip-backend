import base64
import os

spec_dir = r'frontend/assets/specimens'

mapping = {
    'leavesHealthy': 'leaf_clean_healthy.png',
    'leavesDefect': 'leaf_clean_defect.png',
    'potatoesHealthy': 'master_potato_healthy.png',
    'potatoesDefect': 'master_potato_defect.png',
    'peanutsHealthy': 'master_peanut_healthy.png',
    'peanutsDefect': 'master_peanut_defect.png',
    'nutsHealthy': 'master_nut_healthy.png',
    'nutsDefect': 'master_nut_defect.png',
    'plantsHealthy': 'real_plant_healthy.png',
    'plantsDefect': 'real_plant_defect.png',
    'seedsHealthy': 'real_seeds_healthy.png',
    'seedsDefect': 'real_seeds_defect.png'
}

js_lines = [
    '// ---------------------------------------------------------------------------',
    '// Realistic Specimen Photographic Assets (Base64 In-Memory Preload Bundle)',
    '// Potatoes, Peanuts, Leaves, Plants, Nuts & Seeds with clean alpha transparency',
    '// ---------------------------------------------------------------------------',
    'window.specimenAssets = {};',
    ''
]

for key, filename in mapping.items():
    filepath = os.path.join(spec_dir, filename)
    with open(filepath, 'rb') as f:
        b64 = base64.b64encode(f.read()).decode('utf-8')
    data_uri = f'data:image/png;base64,{b64}'
    js_lines.append(f'window.specimenAssets.{key} = new Image();')
    js_lines.append(f'window.specimenAssets.{key}.src = "{data_uri}";')
    js_lines.append('')

out_path = r'frontend/js/specimenAssets.js'
with open(out_path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(js_lines))

print(f'Wrote specimenAssets.js successfully, total size: {os.path.getsize(out_path)} bytes')
