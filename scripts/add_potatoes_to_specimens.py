import base64

with open('frontend/assets/specimens/real_potato_healthy_1.png', 'rb') as f:
    b64_healthy = base64.b64encode(f.read()).decode('utf-8')

with open('frontend/assets/specimens/real_potato_defect_1.png', 'rb') as f:
    b64_defect = base64.b64encode(f.read()).decode('utf-8')

potatoes_code = f'''
window.specimenAssets.potatoesHealthy = new Image();
window.specimenAssets.potatoesHealthy.src = "data:image/png;base64,{b64_healthy}";

window.specimenAssets.potatoesDefect = new Image();
window.specimenAssets.potatoesDefect.src = "data:image/png;base64,{b64_defect}";
'''

with open('frontend/js/specimenAssets.js', 'a', encoding='utf-8') as f:
    f.write(potatoes_code)

print("Added potatoesHealthy and potatoesDefect to specimenAssets.js!")
