import os

path = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\js\liveCamera.js"
with open(path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Update the specimen flow inside drawSyntheticConveyor
old_flow_start = "    // Determine current material mode\n    const selMat = document.getElementById('rawMaterialSelector')?.value || 'leaves';"
if old_flow_start not in content:
    old_flow_start = "    // Determine current material mode\r\n    const selMat = document.getElementById('rawMaterialSelector')?.value || 'leaves';"

old_flow_end = "    // 7. Conveyor Exit Route Destination"

new_flow_code = """    // Determine current material mode
    const selMat = document.getElementById('rawMaterialSelector')?.value || 'auto';

    // 5. Multi-Specimen Photographic Conveyor Flow (3 Items on belt)
    const spacing = 225;
    const speed = 3.6;
    let anyDefectActive = false;
    let anyDefectAtDiverter = false;

    // Specimen catalog with authentic photographic cutouts and metrics
    const specimenCatalog = {
      peanuts: [
        {
          healthy: { img: photoAssets.peanutHealthy, name: 'Prime Peanut Pod', w: 122, h: 74, metrics: 'VARI: +0.245 | GLI: +0.180' },
          defect: { img: photoAssets.peanutDefect, name: 'Aflatoxin Mold Pod', w: 122, h: 74, grade: 3, percent: '8.4%', metrics: 'VARI: -0.195 | ExR: 112' }
        }
      ],
      leaves: [
        {
          healthy: { img: photoAssets.leafHealthy, name: 'Prime Tulsi Leaf', w: 126, h: 90, metrics: 'VARI: +0.285 | ExG: 94' },
          defect: { img: photoAssets.leafDefect, name: 'Cercospora Necrosis', w: 126, h: 90, grade: 3, percent: '9.2%', metrics: 'VARI: -0.185 | GLI: -0.160' }
        }
      ],
      plants: [
        {
          healthy: { img: photoAssets.plantHealthy, name: 'Medicinal Herbal Sprig', w: 138, h: 96, metrics: 'VARI: +0.265 | ExG: 88' },
          defect: { img: photoAssets.plantDefect, name: 'Wilted Rust Stem Blight', w: 138, h: 96, grade: 4, percent: '18.5%', metrics: 'VARI: -0.285 | ExR: 127' }
        }
      ],
      nuts: [
        {
          healthy: { img: photoAssets.peanutHealthy, name: 'Golden Peanut Cotyledon', w: 120, h: 72, metrics: 'VARI: -0.125 | GLI: -0.015' },
          defect: { img: photoAssets.peanutDefect, name: 'Aspergillus Mold Peanut', w: 120, h: 72, grade: 3, percent: '9.8%', metrics: 'VARI: 0.085 | ExG: 38' }
        },
        {
          healthy: { img: photoAssets.nutHealthy, name: 'Prime California Almond', w: 118, h: 72, metrics: 'VARI: -0.110 | GLI: +0.020' },
          defect: { img: photoAssets.nutDefect, name: 'Insect Bored Almond', w: 118, h: 72, grade: 4, percent: '19.5%', metrics: 'VARI: -0.285 | ExR: 69.6' }
        }
      ],
      seeds: [
        {
          healthy: { img: photoAssets.seedsHealthy, name: 'Clean Flax & Mustard Seeds', w: 114, h: 72, metrics: 'VARI: -0.115 | ExG: +12' },
          defect: { img: photoAssets.seedsDefect, name: 'Smut Mold & Weed Seeds', w: 114, h: 72, grade: 3, percent: '11.2%', metrics: 'VARI: -0.225 | ExR: 34.8' }
        }
      ]
    };

    const autoCategories = ['peanuts', 'leaves', 'plants', 'nuts', 'seeds'];

    for (let i = 0; i < 3; i++) {
      const totalDist = w + 240;
      const progress = ((frame * speed + i * spacing) % totalDist);
      const posX = progress - 100;
      const cycleIndex = Math.floor((frame * speed + i * spacing) / totalDist);
      let isDefect = ((cycleIndex + i) % 2 === 1);

      // Check for live user-captured specimens in rotation
      let userLiveSpec = null;
      if (window.currentCameraEntries && window.currentCameraEntries.length > 0 && ((cycleIndex + i) % 4 === 3)) {
        const uEntry = window.currentCameraEntries[(i + cycleIndex) % window.currentCameraEntries.length];
        if (uEntry && uEntry.image_filename) {
          const uKey = uEntry.image_filename;
          if (!window._cachedUserImgs) window._cachedUserImgs = {};
          if (!window._cachedUserImgs[uKey]) {
            const ui = new Image();
            ui.src = `/api/uploads/${uKey}`;
            window._cachedUserImgs[uKey] = ui;
          }
          const loadedImg = window._cachedUserImgs[uKey];
          if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
            isDefect = !!uEntry.isDefective;
            userLiveSpec = {
              img: loadedImg,
              name: `Live #${(uEntry.id || '').slice(-6)}`,
              w: 120,
              h: 88,
              isUserCapture: true,
              grade: uEntry.grade || (isDefect ? 3 : 0),
              percent: `${uEntry.defectPercent || (isDefect ? '8.5%' : '0.0%')}`,
              metrics: `VARI: ${uEntry.vari || (isDefect ? '-0.14' : '+0.25')} | ExG: ${uEntry.exg || '78'}`
            };
          }
        }
      }

      // Select active category specimen
      let chosenCat = selMat;
      if (selMat === 'auto') {
        chosenCat = autoCategories[(i + cycleIndex) % autoCategories.length];
      }
      const catList = specimenCatalog[chosenCat] || specimenCatalog.leaves;
      const pair = catList[i % catList.length];
      const spec = userLiveSpec || (isDefect ? pair.defect : pair.healthy);

      // Realistic motor micro-vibration
      let posY = 240 + Math.sin(posX * 0.08) * 1.5;
      const rotAngle = Math.sin(posX * 0.018) * 0.15 + (i * 0.35);

      // Mechanical Diverter Action at X >= 485
      if (isDefect && posX >= 485) {
        anyDefectAtDiverter = true;
        const divertDist = posX - 485;
        posY += Math.min(130, divertDist * 1.75);

        // High-Speed Pneumatic Blast Indicator
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath();
        ctx.arc(537, 98 + divertDist * 0.8, 8 + (divertDist * 0.3), 0, 2 * Math.PI);
        ctx.fill();

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('PNEUMATIC PULSE', 492, 125);
      }

      // Specimen Soft Drop Shadow (Realistic diffuse contact shadow on belt)
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate(rotAngle);
      // Ambient occlusion tight contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.beginPath();
      ctx.ellipse(2, 10, spec.w * 0.42, spec.h * 0.22, 0, 0, 2 * Math.PI);
      ctx.fill();
      // Directional diffuse shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.beginPath();
      ctx.ellipse(4, 15, spec.w * 0.48, spec.h * 0.26, 0.08, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();

      // Render Authentic Photographic Specimen (NO rectangular cards!)
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate(rotAngle);

      let renderedWithPhoto = false;
      const sImg = spec.img;
      if (sImg && sImg.complete && sImg.naturalWidth > 0) {
        if (spec.isUserCapture) {
          // Live camera captures: draw with smooth rounded mask so no harsh borders
          ctx.beginPath();
          ctx.roundRect(-spec.w / 2, -spec.h / 2, spec.w, spec.h, 10);
          ctx.clip();
          ctx.drawImage(sImg, -spec.w / 2, -spec.h / 2, spec.w, spec.h);
        } else {
          // Direct transparent organic cutout onto belt surface
          ctx.drawImage(sImg, -spec.w / 2, -spec.h / 2, spec.w, spec.h);
        }
        renderedWithPhoto = true;
      }

      // High-fidelity fallback if photos are loading
      if (!renderedWithPhoto) {
        ctx.beginPath();
        ctx.ellipse(0, 0, spec.w * 0.45, spec.h * 0.32, 0, 0, 2 * Math.PI);
        ctx.fillStyle = isDefect ? '#78350f' : '#15803d';
        ctx.fill();
      }

      ctx.restore();

      // 6. Professional Machine Vision Targeting Reticle & Bounding Box
      if (posX >= 195 && posX <= 425) {
        const boxW = Math.max(spec.w + 16, 114);
        const boxH = Math.max(spec.h + 16, 94);
        const bX = posX - boxW / 2;
        const bY = posY - boxH / 2;

        if (isDefect) {
          anyDefectActive = true;
          // Precision Crimson Machine Vision Box
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 5]);
          ctx.strokeRect(bX, bY, boxW, boxH);
          ctx.setLineDash([]);

          // Solid corner bracket reticles
          const cL = 9;
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bX, bY + cL); ctx.lineTo(bX, bY); ctx.lineTo(bX + cL, bY);
          ctx.moveTo(bX + boxW - cL, bY); ctx.lineTo(bX + boxW); ctx.lineTo(bX + boxW, bY + cL);
          ctx.moveTo(bX, bY + boxH - cL); ctx.lineTo(bX, bY + boxH); ctx.lineTo(bX + cL, bY + boxH);
          ctx.moveTo(bX + boxW - cL, bY + boxH); ctx.lineTo(bX + boxW, bY + boxH); ctx.lineTo(bX + boxW, bY + boxH - cL);
          ctx.stroke();

          // Sub-pixel crosshair tick
          ctx.beginPath();
          ctx.moveTo(posX - 4, posY); ctx.lineTo(posX + 4, posY);
          ctx.moveTo(posX, posY - 4); ctx.lineTo(posX, posY + 4);
          ctx.stroke();

          // Industrial OSD Target Card
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1;
          ctx.fillRect(bX - 16, bY - 26, 154, 22);
          ctx.strokeRect(bX - 16, bY - 26, 154, 22);
          ctx.fillStyle = '#f87171';
          ctx.font = 'bold 9px monospace';
          ctx.fillText(`REJECT: G${spec.grade || 3} (${spec.percent || '8.6%'})`, bX - 10, bY - 12);

          // Specimen Name & Spectral Metrics
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(bX - 12, bY + boxH + 4, 150, 18);
          ctx.fillStyle = '#ef4444';
          ctx.font = 'bold 8px monospace';
          ctx.fillText(`${spec.name.slice(0, 16)} | ${spec.metrics}`, bX - 8, bY + boxH + 16);
        } else {
          // Precision Emerald Machine Vision Box
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 5]);
          ctx.strokeRect(bX, bY, boxW, boxH);
          ctx.setLineDash([]);

          // Solid corner bracket reticles
          const cL = 9;
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bX, bY + cL); ctx.lineTo(bX, bY); ctx.lineTo(bX + cL, bY);
          ctx.moveTo(bX + boxW - cL, bY); ctx.lineTo(bX + boxW); ctx.lineTo(bX + boxW, bY + cL);
          ctx.moveTo(bX, bY + boxH - cL); ctx.lineTo(bX, bY + boxH); ctx.lineTo(bX + cL, bY + boxH);
          ctx.moveTo(bX + boxW - cL, bY + boxH); ctx.lineTo(bX + boxW, bY + boxH); ctx.lineTo(bX + boxW, bY + boxH - cL);
          ctx.stroke();

          // Sub-pixel crosshair tick
          ctx.beginPath();
          ctx.moveTo(posX - 4, posY); ctx.lineTo(posX + 4, posY);
          ctx.moveTo(posX, posY - 4); ctx.lineTo(posX, posY + 4);
          ctx.stroke();

          // Industrial OSD Target Card
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1;
          ctx.fillRect(bX - 14, bY - 26, 148, 22);
          ctx.strokeRect(bX - 14, bY - 26, 148, 22);
          ctx.fillStyle = '#34d399';
          ctx.font = 'bold 9px monospace';
          ctx.fillText('PASS: GRADE 0 (PRIME)', bX - 8, bY - 12);

          // Specimen Name & Spectral Metrics
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(bX - 12, bY + boxH + 4, 150, 18);
          ctx.fillStyle = '#10b981';
          ctx.font = 'bold 8.5px monospace';
          ctx.fillText(`${spec.name.slice(0, 16)} | ${spec.metrics}`, bX - 8, bY + boxH + 16);
        }
      }
    }
\n"""

# Perform replacement of the specimen block
idx_start = content.find(old_flow_start)
idx_end = content.find(old_flow_end)

if idx_start != -1 and idx_end != -1:
    content = content[:idx_start] + new_flow_code + "\n" + content[idx_end:]
    print("Replaced specimen rendering block successfully!")
else:
    print("Could not find indices:", idx_start, idx_end)

# 2. Add YouTube streaming functions and window bindings if not already present
yt_helpers = """
// -------------------------------------------------------------
// YouTube Industrial Conveyor Stream Integration
// -------------------------------------------------------------
window.currentActiveYoutubeId = null;
window.currentActiveYoutubeLabel = null;

function toggleYoutubeDropdown(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('youtubeDropdownMenu');
  if (menu) {
    menu.style.display = (menu.style.display === 'block') ? 'none' : 'block';
  }
}

function closeYoutubeDropdown() {
  const menu = document.getElementById('youtubeDropdownMenu');
  if (menu) menu.style.display = 'none';
}

document.addEventListener('click', (e) => {
  const wrapper = document.getElementById('ytConveyorDropdownWrapper');
  if (wrapper && !wrapper.contains(e.target)) {
    closeYoutubeDropdown();
  }
});

function loadYoutubeConveyor(videoId, label) {
  if (syntheticAnimationId) {
    cancelAnimationFrame(syntheticAnimationId);
    syntheticAnimationId = null;
  }
  const streamImg = document.getElementById('liveStreamFeed');
  const canvas = document.getElementById('liveStreamCanvas');
  const fallback = document.getElementById('streamOfflineFallback');
  const ytPlayer = document.getElementById('youtubeConveyorPlayer');
  const hudTag = document.getElementById('hudLiveTag');
  const statusBadge = document.getElementById('aiLiveStatusBadge');

  if (streamImg) streamImg.style.display = 'none';
  if (canvas) canvas.style.display = 'none';
  if (fallback) fallback.style.display = 'none';

  if (ytPlayer) {
    ytPlayer.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=1&modestbranding=1&rel=0`;
    ytPlayer.style.display = 'block';
  }
  window.currentActiveYoutubeId = videoId;
  window.currentActiveYoutubeLabel = label;
  currentStreamMode = 'youtube';

  if (hudTag) {
    hudTag.textContent = '● INDUSTRIAL CONVEYOR STREAM (YOUTUBE REFERENCE)';
    hudTag.style.color = '#ef4444';
  }
  if (statusBadge) {
    statusBadge.textContent = `YOUTUBE FEED ACTIVE: ${label || 'Industrial Belt Sorter'} — Click "Capture & Run AI QA" to inspect frame`;
    statusBadge.style.background = '#fef2f2';
    statusBadge.style.color = '#991b1b';
  }
  closeYoutubeDropdown();
}

window.toggleYoutubeDropdown = toggleYoutubeDropdown;
window.closeYoutubeDropdown = closeYoutubeDropdown;
window.loadYoutubeConveyor = loadYoutubeConveyor;
"""

if "window.loadYoutubeConveyor" not in content:
    content += "\n" + yt_helpers
    print("Appended YouTube conveyor functions!")

# 3. Update grabFrameFromLiveView to support YouTube reference frames
old_grab = """function grabFrameFromLiveView() {
  if (currentStreamMode === 'synthetic') {"""

new_grab = """function grabFrameFromLiveView() {
  if (window.currentActiveYoutubeId) {
    const ytId = window.currentActiveYoutubeId;
    const refSrc = `/assets/youtube_refs/${ytId}_frame_1.jpg`;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const ctx = c.getContext('2d');
    const refImg = new Image();
    refImg.src = refSrc;
    if (refImg.complete && refImg.naturalWidth > 0) {
      ctx.drawImage(refImg, 0, 0, 640, 480);
      return c.toDataURL('image/jpeg', 0.85);
    }
  }
  if (currentStreamMode === 'synthetic') {"""

if old_grab in content:
    content = content.replace(old_grab, new_grab)
    print("Updated grabFrameFromLiveView!")

# 4. Update applyStreamUrl to hide youtube player if visible
old_apply = """function applyStreamUrl() {
  const streamInput = document.getElementById('streamUrlInput');
  const streamImg = document.getElementById('liveStreamFeed');
  const fallback = document.getElementById('streamOfflineFallback');
  const canvas = document.getElementById('liveStreamCanvas');"""

new_apply = """function applyStreamUrl() {
  const streamInput = document.getElementById('streamUrlInput');
  const streamImg = document.getElementById('liveStreamFeed');
  const fallback = document.getElementById('streamOfflineFallback');
  const canvas = document.getElementById('liveStreamCanvas');
  const ytPlayer = document.getElementById('youtubeConveyorPlayer');

  if (ytPlayer) {
    ytPlayer.style.display = 'none';
    ytPlayer.src = '';
  }
  window.currentActiveYoutubeId = null;

  const inputVal = (streamInput ? streamInput.value : '').trim();
  const ytMatch = inputVal.match(/(?:youtu\\.be\\/|youtube\\.com\\/(?:embed\\/|v\\/|watch\\?v=|watch\\?.+&v=))([\\w-]{11})/);
  if (ytMatch) {
    loadYoutubeConveyor(ytMatch[1], 'Custom YouTube Conveyor Stream');
    return;
  }"""

if old_apply in content:
    content = content.replace(old_apply, new_apply)
    print("Updated applyStreamUrl to support YouTube links!")

with open(path, "w", encoding="utf-8") as f:
    f.write(content)

print("liveCamera.js patched successfully!")
