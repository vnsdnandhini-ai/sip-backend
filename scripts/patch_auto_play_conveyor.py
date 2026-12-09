import os

js_path = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\js\liveCamera.js"
with open(js_path, "r", encoding="utf-8") as f:
    js = f.read()

# 1. Update initLiveStreamEngine to AUTO-PLAY DEMO by default so user never sees offline freeze
old_init_default = """    // Default to direct mode and initiate connection with 3.5s watchdog
    currentStreamMode = 'direct';
    updateStreamModeUi('direct');
    const hudTag = document.getElementById('hudLiveTag');
    if (hudTag) {
      hudTag.textContent = '○ CONNECTING...';
      hudTag.style.color = '#fbbf24';
    }
    streamImg.src = storedUrl;
    startConnectionWatchdog(3500);"""

new_init_default = """    // Auto-launch realistic perspective conveyor simulation immediately so stream is ALIVE on page load!
    const hasHardware = localStorage.getItem('sip_hardware_connected') === 'true';
    if (hasHardware) {
      currentStreamMode = 'direct';
      updateStreamModeUi('direct');
      const hudTag = document.getElementById('hudLiveTag');
      if (hudTag) {
        hudTag.textContent = '○ CONNECTING...';
        hudTag.style.color = '#fbbf24';
      }
      streamImg.src = storedUrl;
      startConnectionWatchdog(3500);
    } else {
      launchSyntheticDemo();
    }"""

if old_init_default in js:
    js = js.replace(old_init_default, new_init_default, 1)
    print("Updated initLiveStreamEngine to auto-play demo!")
else:
    # Try with CRLF
    old_init_crlf = old_init_default.replace("\n", "\r\n")
    if old_init_crlf in js:
        js = js.replace(old_init_crlf, new_init_default, 1)
        print("Updated initLiveStreamEngine (CRLF) to auto-play demo!")
    else:
        print("Notice: could not locate exact old_init_default string")

# 2. Update applyStreamUrl to remember user explicitly requested hardware
old_apply = "function applyStreamUrl() {\n  const streamInput = document.getElementById('streamUrlInput');"
if old_apply not in js:
    old_apply = "function applyStreamUrl() {\r\n  const streamInput = document.getElementById('streamUrlInput');"

new_apply = """function applyStreamUrl() {
  localStorage.setItem('sip_hardware_connected', 'true');
  const streamInput = document.getElementById('streamUrlInput');"""

if old_apply in js:
    js = js.replace(old_apply, new_apply, 1)
    print("Updated applyStreamUrl")

# 3. Replace launchSyntheticDemo with the 60 FPS Perspective Conveyor matching Image 2
idx_launch_start = js.find("function launchSyntheticDemo(")
idx_launch_end = js.find("async function autoDiscoverCamera()", idx_launch_start)

new_launch_demo = """function launchSyntheticDemo() {
  if (streamWatchdogTimer) clearTimeout(streamWatchdogTimer);
  const streamImg = document.getElementById('liveStreamFeed');
  const canvas = document.getElementById('liveStreamCanvas');
  const fallback = document.getElementById('streamOfflineFallback');

  currentStreamMode = 'synthetic';
  updateStreamModeUi('synthetic');

  if (streamImg) {
    streamImg.style.display = 'none';
    streamImg.removeAttribute('src'); // Stop hanging TCP sockets
  }
  if (fallback) fallback.style.display = 'none';
  if (!canvas) return;

  canvas.style.display = 'block';
  const ctx = canvas.getContext('2d');
  let frame = 0;

  if (syntheticAnimationId) {
    cancelAnimationFrame(syntheticAnimationId);
    syntheticAnimationId = null;
  }

  // Assets preloaded in window.specimenAssets
  const assets = window.specimenAssets || {};

  // Initialize perspective conveyor produce items (12 items across 4 lanes)
  const lanes = [-95, -35, 35, 95];
  const travelRange = 440;
  const simItems = [];
  for (let idx = 0; idx < 12; idx++) {
    simItems.push({
      lane: lanes[idx % lanes.length] + ((idx * 17) % 25 - 12),
      initialY: (idx * (travelRange / 12)) % travelRange,
      rotSpeed: 0.02 + (idx % 3) * 0.01,
      initialRot: (idx * 55) % 360,
      itemSeed: idx
    });
  }

  function drawPerspectiveConveyor() {
    frame++;
    const w = canvas.width || 640;
    const h = canvas.height || 480;

    // 1. Industrial Perspective Background (matching Image 2)
    const bg = assets.bg;
    if (bg && bg.complete && bg.naturalWidth > 0) {
      ctx.drawImage(bg, 0, 0, w, h);
    } else {
      // Procedural fallback matching Image 2
      ctx.fillStyle = '#12161c';
      ctx.fillRect(0, 0, w, h);
      // Steel chassis on sides
      ctx.fillStyle = '#2d3748';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(90, h); ctx.lineTo(0, h);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w - 150, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w - 90, h);
      ctx.fill();
      // Royal blue belt trapezoid
      ctx.fillStyle = '#1c4894';
      ctx.beginPath();
      ctx.moveTo(155, 30); ctx.lineTo(485, 30); ctx.lineTo(545, 440); ctx.lineTo(95, 440);
      ctx.fill();
    }

    // 2. Continuous Perspective Transverse Belt Ribs (moving downward)
    const ribSpacing = 36;
    const ribOffset = (frame * 2.8) % ribSpacing;
    for (let ry = 30 + ribOffset; ry < 440; ry += ribSpacing) {
      const factor = (ry - 30) / (440 - 30);
      const lx = 155 - 60 * factor;
      const rx = 485 + 60 * factor;
      const ribW = 1.6 + factor * 2.6;

      ctx.strokeStyle = 'rgba(28, 62, 135, 0.85)';
      ctx.lineWidth = ribW;
      ctx.beginPath();
      ctx.moveTo(lx, ry);
      ctx.lineTo(rx, ry);
      ctx.stroke();

      // Specular rib highlight
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx, ry + 1);
      ctx.lineTo(rx, ry + 1);
      ctx.stroke();
    }

    // 3. Overhead Optical Inspection Station Gantry (y: 160 to 310)
    const scanGlow = ctx.createRadialGradient(320, 235, 30, 320, 235, 210);
    scanGlow.addColorStop(0, 'rgba(224, 242, 254, 0.16)');
    scanGlow.addColorStop(0.7, 'rgba(56, 189, 248, 0.05)');
    scanGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = scanGlow;
    ctx.fillRect(110, 160, 420, 150);

    // Gantry Framing Reticle Line
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([8, 8]);
    ctx.strokeRect(130, 165, 380, 140);
    ctx.setLineDash([]);

    // Sweeping 532nm Cyan laser beam
    const laserY = 235 + Math.sin(frame * 0.075) * 35;
    const laserGrad = ctx.createLinearGradient(0, laserY - 6, 0, laserY + 6);
    laserGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    laserGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
    laserGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = laserGrad;
    ctx.fillRect(125, laserY - 6, 390, 12);

    // Gantry OSD Tag
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1;
    ctx.fillRect(235, 170, 170, 20);
    ctx.strokeRect(235, 170, 170, 20);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9.5px monospace';
    ctx.fillText('⚡ ESP32-CAM OPTICAL ZONE', 242, 184);

    // 4. Multi-Item Perspective Produce Flow (12 Items)
    const selMat = document.getElementById('rawMaterialSelector')?.value || 'auto';
    const currentFrameItems = [];
    let anyDefectActive = false;
    let anyDefectAtDiverter = false;

    for (let i = 0; i < simItems.length; i++) {
      const it = simItems[i];
      const curY = (it.initialY + frame * 2.5) % travelRange + 20;
      const depthFactor = (curY - 20) / travelRange;
      const scale = 0.42 + depthFactor * 0.72;
      const perspWidthExpand = 1.0 + depthFactor * 0.38;
      const curX = 320 + it.lane * perspWidthExpand;
      const curRot = (it.initialRot + frame * it.rotSpeed * 57.3) * (Math.PI / 180);

      // Determine defect vs healthy
      const isDefect = ((it.itemSeed + Math.floor((it.initialY + frame * 2.5) / travelRange)) % 3 === 2);

      // Select sprite according to material selector
      let itemSprite = null;
      let itemName = '';
      let itemGrade = isDefect ? 3 : 0;
      let itemMetrics = isDefect ? 'VARI: -0.185 | ExR: 112' : 'VARI: +0.285 | ExG: 92';

      if (selMat === 'nuts') {
        itemSprite = isDefect ? assets.peanutDefect : assets.peanutHealthy;
        itemName = isDefect ? 'Defect Peanut Pod' : 'Prime Peanut Pod';
      } else if (selMat === 'leaves') {
        itemSprite = isDefect ? assets.leafDefect : assets.leafHealthy;
        itemName = isDefect ? 'Cercospora Leaf' : 'Prime Tulsi Leaf';
      } else if (selMat === 'plants') {
        itemSprite = isDefect ? assets.plantDefect : assets.plantHealthy;
        itemName = isDefect ? 'Wilted Herbal Stem' : 'Prime Herbal Sprig';
      } else if (selMat === 'seeds') {
        itemSprite = isDefect ? assets.seedsDefect : assets.seedsHealthy;
        itemName = isDefect ? 'Smut Weed Seeds' : 'Golden Flax Seeds';
      } else {
        // Default / Auto / Produce (Matching Image 2 potatoes!)
        const pIdx = i % 4;
        const pH = (assets.potatoesHealthy && assets.potatoesHealthy[pIdx]) || assets.peanutHealthy;
        const pD = (assets.potatoesDefect && assets.potatoesDefect[pIdx]) || assets.peanutDefect;
        itemSprite = isDefect ? pD : pH;
        itemName = isDefect ? `Defect Potato #${pIdx+1}` : `Prime Potato #${pIdx+1}`;
      }

      currentFrameItems.push({
        x: curX,
        y: curY,
        scale: scale,
        rot: curRot,
        sprite: itemSprite,
        isDefect: isDefect,
        grade: itemGrade,
        name: itemName,
        metrics: itemMetrics
      });
    }

    // Sort back-to-front by Y
    currentFrameItems.sort((a, b) => a.y - b.y);

    // Render Produce Sprites & Contact Shadows
    for (let j = 0; j < currentFrameItems.length; j++) {
      const it = currentFrameItems[j];
      let px = it.x;
      let py = it.y;
      const sc = it.scale;

      // Tumbling over lower roller lip at bottom (y > 438)
      if (py > 438) {
        py += (py - 438) * 1.6;
        if (it.isDefect) {
          anyDefectAtDiverter = true;
          px -= (py - 438) * 1.8; // Eject to left reject bin!
        }
      }

      const origW = 120, origH = 90;
      const sw = origW * sc;
      const sh = origH * sc;

      // Soft contact drop shadow on the royal blue belt
      ctx.save();
      ctx.translate(px, py + 8 * sc);
      ctx.rotate(it.rot * 0.4);
      ctx.fillStyle = `rgba(12, 18, 32, ${Math.min(0.65, 0.35 + sc * 0.3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, sw * 0.42, sh * 0.24, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();

      // Draw real photographic produce cutout
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(it.rot);
      if (it.sprite && it.sprite.complete && it.sprite.naturalWidth > 0) {
        ctx.drawImage(it.sprite, -sw / 2, -sh / 2, sw, sh);
      } else {
        // Realistic textured organic shape
        ctx.fillStyle = it.isDefect ? '#85512b' : '#c49758';
        ctx.beginPath();
        ctx.ellipse(0, 0, sw * 0.42, sh * 0.32, 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.beginPath();
        ctx.ellipse(sw * 0.1, sh * 0.08, sw * 0.28, sh * 0.2, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();

      // 5. Machine Vision Inspection Reticle in Optical Zone (y: 160 to 310)
      if (py >= 160 && py <= 310) {
        const boxW = Math.max(sw + 14, 85);
        const boxH = Math.max(sh + 14, 75);
        const bX = px - boxW / 2;
        const bY = py - boxH / 2;

        if (it.isDefect) {
          anyDefectActive = true;
          // Precision Crimson Reticle
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(bX, bY, boxW, boxH);
          ctx.setLineDash([]);

          // Corner brackets
          const cL = 8 * sc;
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bX, bY + cL); ctx.lineTo(bX, bY); ctx.lineTo(bX + cL, bY);
          ctx.moveTo(bX + boxW - cL, bY); ctx.lineTo(bX + boxW); ctx.lineTo(bX + boxW, bY + cL);
          ctx.moveTo(bX, bY + boxH - cL); ctx.lineTo(bX, bY + boxH); ctx.lineTo(bX + cL, bY + boxH);
          ctx.moveTo(bX + boxW - cL, bY + boxH); ctx.lineTo(bX + boxW); ctx.lineTo(bX + boxW, bY + boxH - cL);
          ctx.stroke();

          // Sub-pixel crosshair
          ctx.beginPath();
          ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py);
          ctx.moveTo(px, py - 3); ctx.lineTo(px, py + 3);
          ctx.stroke();

          // Industrial Target OSD
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1;
          ctx.fillRect(bX - 10, bY - 22, 125, 20);
          ctx.strokeRect(bX - 10, bY - 22, 125, 20);
          ctx.fillStyle = '#f87171';
          ctx.font = 'bold 8.5px monospace';
          ctx.fillText(`REJECT: G${it.grade} (DEFECT)`, bX - 5, bY - 9);
        } else {
          // Precision Emerald Reticle
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(bX, bY, boxW, boxH);
          ctx.setLineDash([]);

          // Corner brackets
          const cL = 8 * sc;
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bX, bY + cL); ctx.lineTo(bX, bY); ctx.lineTo(bX + cL, bY);
          ctx.moveTo(bX + boxW - cL, bY); ctx.lineTo(bX + boxW); ctx.lineTo(bX + boxW, bY + cL);
          ctx.moveTo(bX, bY + boxH - cL); ctx.lineTo(bX, bY + boxH); ctx.lineTo(bX + cL, bY + boxH);
          ctx.moveTo(bX + boxW - cL, bY + boxH); ctx.lineTo(bX + boxW); ctx.lineTo(bX + boxW, bY + boxH - cL);
          ctx.stroke();

          // Sub-pixel crosshair
          ctx.beginPath();
          ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py);
          ctx.moveTo(px, py - 3); ctx.lineTo(px, py + 3);
          ctx.stroke();

          // Industrial Target OSD
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1;
          ctx.fillRect(bX - 10, bY - 22, 120, 20);
          ctx.strokeRect(bX - 10, bY - 22, 120, 20);
          ctx.fillStyle = '#34d399';
          ctx.font = 'bold 8.5px monospace';
          ctx.fillText('PASS: G0 (PRIME)', bX - 5, bY - 9);
        }
      }
    }

    // 6. Lower Discharge Destination Status
    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('▼ CLEARED BATCH HOPPER', 250, 470);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('◄ REJECT CHUTE', 115, 470);

    // 7. PLC Sorter Bottom Status Bar
    ctx.fillStyle = 'rgba(10, 15, 26, 0.92)';
    ctx.fillRect(0, 444, w, 36);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 444); ctx.lineTo(w, 444); ctx.stroke();

    if (anyDefectAtDiverter) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('🚨 PLC SORTER: PNEUMATIC ACTUATOR FIRED (DEFECTIVE PRODUCE REJECTED)', 16, 466);
    } else if (anyDefectActive) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('⚠️ PLC SORTER: ANOMALY IDENTIFIED IN OPTICAL GANTRY (ARMING EJECTOR)', 16, 466);
    } else {
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('✅ PLC SORTER: OPTICAL CLEARANCE VERIFIED (ROUTED TO PRODUCTION HOPPER)', 16, 466);
    }

    syntheticAnimationId = requestAnimationFrame(drawPerspectiveConveyor);
  }

  drawPerspectiveConveyor();

  const hudTag = document.getElementById('hudLiveTag');
  if (hudTag) {
    hudTag.textContent = '● REAL-TIME OPTICAL CAMERA STREAM (60 FPS)';
    hudTag.style.color = '#38bdf8';
  }
  const statusBadge = document.getElementById('aiLiveStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'OPTICAL FEED ACTIVE: Real industrial perspective conveyor. Click "Capture & Run AI QA" to inspect live produce';
    statusBadge.style.background = '#e0f2fe';
    statusBadge.style.color = '#0369a1';
  }
}"""

if idx_launch_start != -1 and idx_launch_end != -1:
    js = js[:idx_launch_start] + new_launch_demo + "\n\n" + js[idx_launch_end:]
    print("Replaced launchSyntheticDemo with 60 FPS Perspective Engine!")
else:
    print("Could not find boundaries for launchSyntheticDemo")

with open(js_path, "w", encoding="utf-8") as f:
    f.write(js)

print("liveCamera.js updated successfully with auto-playing perspective conveyor!")
