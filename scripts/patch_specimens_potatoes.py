import re

# 1. Patch frontend/js/liveCamera.js
with open('frontend/js/liveCamera.js', 'r', encoding='utf-8') as f:
    js = f.read()

# Replace simItems definition
old_items = """  const travelDist = 880;
  const simItems = [
    { initialX: 0,   trackY: 225, rotSpeed: 0.008, itemType: 'peanut', seed: 101 },
    { initialX: 220, trackY: 255, rotSpeed: -0.012, itemType: 'leaf',   seed: 202 },
    { initialX: 440, trackY: 230, rotSpeed: 0.015, itemType: 'nut',    seed: 303 },
    { initialX: 660, trackY: 260, rotSpeed: -0.009, itemType: 'plant',  seed: 404 }
  ];"""

new_items = """  const travelDist = 1100;
  const simItems = [
    { initialX: 0,   trackY: 225, rotSpeed: 0.008, itemType: 'peanut', seed: 101 },
    { initialX: 220, trackY: 250, rotSpeed: -0.010, itemType: 'potato', seed: 151 },
    { initialX: 440, trackY: 230, rotSpeed: -0.012, itemType: 'leaf',   seed: 202 },
    { initialX: 660, trackY: 255, rotSpeed: 0.015, itemType: 'nut',    seed: 303 },
    { initialX: 880, trackY: 235, rotSpeed: -0.009, itemType: 'plant',  seed: 404 }
  ];"""

if old_items in js:
    js = js.replace(old_items, new_items, 1)
    print("Replaced simItems!")
else:
    # Try CRLF
    old_items_crlf = old_items.replace("\n", "\r\n")
    if old_items_crlf in js:
        js = js.replace(old_items_crlf, new_items, 1)
        print("Replaced simItems (CRLF)!")
    else:
        print("Warning: old_items not found directly")

# Replace material selector and sprite resolution
old_selection = """      let effectiveType = it.itemType;
      if (selMat === 'leaves') effectiveType = 'leaf';
      else if (selMat === 'nuts') effectiveType = (i % 2 === 0 ? 'peanut' : 'nut');
      else if (selMat === 'plants') effectiveType = 'plant';
      else if (selMat === 'seeds') effectiveType = 'seed';

      if (effectiveType === 'leaf') {
        sprite = isDefect ? assets.leavesDefect : assets.leavesHealthy;
        specimenTitle = isDefect ? 'Cercospora Leaf (Defect)' : 'Prime Tulsi Leaf (Clean)';
      } else if (effectiveType === 'peanut') {
        sprite = isDefect ? assets.peanutsDefect : assets.peanutsHealthy;
        specimenTitle = isDefect ? 'Damaged Peanut Pod' : 'Prime Peanut Pod';
      } else if (effectiveType === 'nut') {
        sprite = isDefect ? assets.nutsDefect : assets.nutsHealthy;
        specimenTitle = isDefect ? 'Discolored Nut Kernel' : 'Golden Almond Kernel';
      } else if (effectiveType === 'plant') {
        sprite = isDefect ? assets.plantsDefect : assets.plantsHealthy;
        specimenTitle = isDefect ? 'Wilted Herbal Stem' : 'Fresh Herbal Sprig';
      } else {
        sprite = isDefect ? assets.seedsDefect : assets.seedsHealthy;
        specimenTitle = isDefect ? 'Foreign Weed Seeds' : 'Golden Flax Seed Cluster';
      }"""

new_selection = """      let effectiveType = it.itemType;
      if (selMat === 'leaves') effectiveType = 'leaf';
      else if (selMat === 'potatoes') effectiveType = 'potato';
      else if (selMat === 'peanuts') effectiveType = 'peanut';
      else if (selMat === 'nuts') effectiveType = (i % 2 === 0 ? 'peanut' : 'nut');
      else if (selMat === 'plants') effectiveType = 'plant';
      else if (selMat === 'seeds') effectiveType = 'seed';

      if (effectiveType === 'leaf') {
        sprite = isDefect ? assets.leavesDefect : assets.leavesHealthy;
        specimenTitle = isDefect ? 'Cercospora Leaf (Defect)' : 'Prime Tulsi Leaf (Clean)';
      } else if (effectiveType === 'potato') {
        sprite = isDefect ? assets.potatoesDefect : assets.potatoesHealthy;
        specimenTitle = isDefect ? 'Blighted Tuber (Reject)' : 'Grade-A Potato Tuber';
      } else if (effectiveType === 'peanut') {
        sprite = isDefect ? assets.peanutsDefect : assets.peanutsHealthy;
        specimenTitle = isDefect ? 'Damaged Peanut Pod' : 'Prime Peanut Pod';
      } else if (effectiveType === 'nut') {
        sprite = isDefect ? assets.nutsDefect : assets.nutsHealthy;
        specimenTitle = isDefect ? 'Discolored Nut Kernel' : 'Golden Almond Kernel';
      } else if (effectiveType === 'plant') {
        sprite = isDefect ? assets.plantsDefect : assets.plantsHealthy;
        specimenTitle = isDefect ? 'Wilted Herbal Stem' : 'Fresh Herbal Sprig';
      } else {
        sprite = isDefect ? assets.seedsDefect : assets.seedsHealthy;
        specimenTitle = isDefect ? 'Foreign Weed Seeds' : 'Golden Flax Seed Cluster';
      }"""

if old_selection in js:
    js = js.replace(old_selection, new_selection, 1)
    print("Replaced selection logic!")
else:
    old_selection_crlf = old_selection.replace("\n", "\r\n")
    if old_selection_crlf in js:
        js = js.replace(old_selection_crlf, new_selection, 1)
        print("Replaced selection logic (CRLF)!")
    else:
        print("Warning: old_selection not found directly")

# Replace fallback drawing logic to eliminate plain colored ellipses
old_fallback = """        if (sprite && sprite.complete && sprite.naturalWidth > 0) {
          ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
        } else {
          // Fallback realistic organic oval if image not yet loaded
          ctx.fillStyle = isDefect ? '#854d0e' : '#15803d';
          ctx.beginPath();
          ctx.ellipse(0, 0, drawW * 0.4, drawH * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
        }"""

new_fallback = """        if (sprite && sprite.complete && sprite.naturalWidth > 0) {
          ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
        } else if (sprite && sprite.src) {
          try {
            ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
          } catch(e) {}
        }"""

if old_fallback in js:
    js = js.replace(old_fallback, new_fallback, 1)
    print("Replaced fallback drawing logic!")
else:
    old_fallback_crlf = old_fallback.replace("\n", "\r\n")
    if old_fallback_crlf in js:
        js = js.replace(old_fallback_crlf, new_fallback, 1)
        print("Replaced fallback drawing logic (CRLF)!")
    else:
        print("Warning: old_fallback not found directly")

with open('frontend/js/liveCamera.js', 'w', encoding='utf-8') as f:
    f.write(js)
print("Updated frontend/js/liveCamera.js")

# 2. Patch frontend/live-camera.html
with open('frontend/live-camera.html', 'r', encoding='utf-8') as f:
    html = f.read()

# Update selector options
old_select = """                <select id="rawMaterialSelector"
                  style="border:none; background:transparent; font-size:0.82rem; font-weight:600; outline:none; color:#0f172a; cursor:pointer;">
                  <option value="auto">Auto-Detect Specimen</option>
                  <option value="leaves">🌿 Leaves / Foliage (Tulsi, Senna, Mint)</option>
                  <option value="nuts">🌰 Nuts & Kernels (Peanuts, Almonds, Cashews)</option>
                  <option value="seeds">🌾 Seeds & Grains (Flax, Mustard, Cumin)</option>
                  <option value="plants">🪴 Medicinal Plants & Herbal Stems</option>
                </select>"""

new_select = """                <select id="rawMaterialSelector"
                  style="border:none; background:transparent; font-size:0.82rem; font-weight:600; outline:none; color:#0f172a; cursor:pointer;">
                  <option value="auto">Auto-Detect Specimen (Peanuts, Potatoes, Leaves, Nuts)</option>
                  <option value="potatoes">🥔 Potatoes (Agricultural Sorter)</option>
                  <option value="peanuts">🥜 Peanuts & Groundnuts (Pod QA)</option>
                  <option value="leaves">🌿 Leaves / Foliage (Tulsi, Senna, Mint)</option>
                  <option value="nuts">🌰 Nuts & Kernels (Almonds, Cashews)</option>
                  <option value="seeds">🌾 Seeds & Grains (Flax, Mustard, Cumin)</option>
                  <option value="plants">🪴 Medicinal Plants & Herbal Stems</option>
                </select>"""

if old_select in html:
    html = html.replace(old_select, new_select, 1)
    print("Replaced select options!")
else:
    old_select_crlf = old_select.replace("\n", "\r\n")
    if old_select_crlf in html:
        html = html.replace(old_select_crlf, new_select, 1)
        print("Replaced select options (CRLF)!")

# Bump script versions
html = html.replace('js/specimenAssets.js?v=9.0', 'js/specimenAssets.js?v=9.1')
html = html.replace('js/liveCamera.js?v=9.0', 'js/liveCamera.js?v=9.1')

with open('frontend/live-camera.html', 'w', encoding='utf-8') as f:
    f.write(html)
with open('frontend/live camera.html', 'w', encoding='utf-8') as f:
    f.write(html)
print("Updated frontend/live-camera.html and frontend/live camera.html")
