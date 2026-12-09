import os

js_path = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\js\liveCamera.js"
with open(js_path, "r", encoding="utf-8") as f:
    js = f.read()

# 1. Clean up old conveyorAssets preload if present
old_preload_marker = "// Global Preload for Real Industrial Conveyor Assets"
if old_preload_marker in js:
    idx_end = js.find("var BACKEND_URL =")
    if idx_end != -1:
        js = js[idx_end:]
        print("Cleaned up old conveyorAssets preload")

# 2. Update updateStreamModeUi
idx_ui_start = js.find("function updateStreamModeUi(mode)")
idx_ui_end = js.find("function showStreamOfflineNotice(reason)", idx_ui_start)

new_ui = """function updateStreamModeUi(mode) {
  const directBtn = document.getElementById('connectStreamBtn');
  const proxyBtn = document.getElementById('proxyToggleBtn');
  const demoBtn = document.getElementById('demoStreamBtn');

  if (directBtn) {
    if (mode === 'direct') {
      directBtn.style.background = '#2563eb';
      directBtn.style.color = '#ffffff';
      directBtn.style.borderColor = '#1d4ed8';
      directBtn.style.fontWeight = '700';
      directBtn.textContent = '✓ Direct (Active)';
    } else {
      directBtn.style.background = '#ffffff';
      directBtn.style.color = '#0f172a';
      directBtn.style.borderColor = '#cbd5e1';
      directBtn.style.fontWeight = '600';
      directBtn.textContent = 'Direct Connect';
    }
  }

  if (proxyBtn) {
    if (mode === 'proxy') {
      proxyBtn.style.background = '#2563eb';
      proxyBtn.style.color = '#ffffff';
      proxyBtn.style.borderColor = '#1d4ed8';
      proxyBtn.style.fontWeight = '700';
      proxyBtn.textContent = '⚡ Proxy (Active)';
    } else {
      proxyBtn.style.background = '#ffffff';
      proxyBtn.style.color = '#0f172a';
      proxyBtn.style.borderColor = '#cbd5e1';
      proxyBtn.style.fontWeight = '600';
      proxyBtn.textContent = 'Use Proxy';
    }
  }

  if (demoBtn) {
    if (mode === 'synthetic') {
      demoBtn.style.background = '#2563eb';
      demoBtn.style.color = '#ffffff';
      demoBtn.style.borderColor = '#1d4ed8';
      demoBtn.style.fontWeight = '700';
      demoBtn.textContent = '▶ Demo (Active)';
    } else {
      demoBtn.style.background = '#ffffff';
      demoBtn.style.color = '#2563eb';
      demoBtn.style.borderColor = '#93c5fd';
      demoBtn.style.fontWeight = '600';
      demoBtn.textContent = '▶ Demo Stream';
    }
  }
}

"""

if idx_ui_start != -1 and idx_ui_end != -1:
    js = js[:idx_ui_start] + new_ui + js[idx_ui_end:]
    print("Updated updateStreamModeUi")

# 3. Replace launchSyntheticDemo with realistic conveyor simulation
idx_demo_start = js.find("function launchSyntheticDemo(")
idx_demo_end = js.find("async function autoDiscoverCamera()", idx_demo_start)

new_demo = """function launchSyntheticDemo() {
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

  if (syntheticAnimationId) cancelAnimationFrame(syntheticAnimationId);

  // Preloaded Real Photographic Specimen Assets from window.specimenAssets
  const assets = window.specimenAssets || {};

  const catalog = {
    nuts: [
      {
        healthy: { img: assets.peanutHealthy, name: 'Prime Peanut Pod', w: 124, h: 74, metrics: 'VARI: +0.245 | GLI: +0.180' },
        defect: { img: assets.peanutDefect, name: 'Aflatoxin Mold Peanut', w: 124, h: 74, grade: 3, percent: '8.4%', metrics: 'VARI: -0.195 | ExR: 112' }
      },
      {
        healthy: { img: assets.nutHealthy, name: 'Prime California Almond', w: 118, h: 72, metrics: 'VARI: -0.110 | GLI: +0.020' },
        defect: { img: assets.nutDefect, name: 'Insect Bored Almond', w: 118, h: 72, grade: 4, percent: '19.5%', metrics: 'VARI: -0.285 | ExR: 127' }
      }
    ],
    leaves: [
      {
        healthy: { img: assets.leafHealthy, name: 'Prime Green Tulsi Leaf', w: 126, h: 90, metrics: 'VARI: +0.285 | ExG: 94' },
        defect: { img: assets.leafDefect, name: 'Cercospora Foliar Necrosis', w: 126, h: 90, grade: 3, percent: '9.2%', metrics: 'VARI: -0.185 | GLI: -0.160' }
      }
    ],
    plants: [
      {
        healthy: { img: assets.plantHealthy, name: 'Prime Medicinal Herbal Sprig', w: 136, h: 94, metrics: 'VARI: +0.265 | ExG: 88' },
        defect: { img: assets.plantDefect, name: 'Wilted Fungal Stem Blight', w: 136, h: 94, grade: 4, percent: '18.5%', metrics: 'VARI: -0.285 | ExR: 132' }
      }
    ],
    seeds: [
      {
        healthy: { img: assets.seedsHealthy, name: 'Prime Golden Flaxseed', w: 116, h: 72, metrics: 'VARI: -0.115 | ExG: +12' },
        defect: { img: assets.seedsDefect, name: 'Smut Mold & Weed Seeds', w: 116, h: 72, grade: 3, percent: '11.2%', metrics: 'VARI: -0.225 | ExR: 35' }
      }
    ]
  };

  const autoCategories = ['nuts', 'leaves', 'nuts', 'plants', 'seeds'];

  function drawRealisticConveyor() {
    frame++;
    const w = canvas.width;
    const h = canvas.height;

    // 1. Background Structure & Top Frame (Stainless Steel Chassis)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Top Chassis Rail (y: 0 to 65)
    const topRailGrad = ctx.createLinearGradient(0, 0, 0, 65);
    topRailGrad.addColorStop(0, '#1e293b');
    topRailGrad.addColorStop(0.5, '#334155');
    topRailGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = topRailGrad;
    ctx.fillRect(0, 0, w, 65);

    // Top Rail Metallic Highlight Edge
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 65); ctx.lineTo(w, 65); ctx.stroke();

    // Structural Bolts along Top Frame
    for (let bx = 40; bx < w; bx += 80) {
      ctx.fillStyle = '#64748b';
      ctx.beginPath(); ctx.arc(bx, 20, 3.5, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(bx, 20, 1.8, 0, 2 * Math.PI); ctx.fill();
    }

    // Top Frame Industrial Badging
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 9.5px monospace';
    ctx.fillText('CONVEYOR SORTING LINE #1 · OPTICAL SORTER INTEGRATED', 24, 44);

    // 2. Heavy-Duty Industrial Conveyor Belt (y: 65 to 415, height: 350)
    const beltGrad = ctx.createLinearGradient(0, 65, 0, 415);
    beltGrad.addColorStop(0, '#131822');
    beltGrad.addColorStop(0.5, '#1e2533');
    beltGrad.addColorStop(1, '#111620');
    ctx.fillStyle = beltGrad;
    ctx.fillRect(0, 65, w, 350);

    // Moving Vertical Transverse Belt Ribs (sliding smoothly to the right)
    const ribSpacing = 52;
    const ribOffset = (frame * 3.4) % ribSpacing;
    for (let rx = ribOffset - ribSpacing; rx < w + ribSpacing; rx += ribSpacing) {
      // Dark rib groove
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(rx, 65); ctx.lineTo(rx, 415); ctx.stroke();
      // Metallic specular ridge highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(rx + 1.5, 65); ctx.lineTo(rx + 1.5, 415); ctx.stroke();
    }

    // 3. Bottom Guide Rail & Hazard Striping (y: 415 to 445)
    const btmRailGrad = ctx.createLinearGradient(0, 415, 0, 445);
    btmRailGrad.addColorStop(0, '#0f172a');
    btmRailGrad.addColorStop(0.5, '#1e293b');
    btmRailGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = btmRailGrad;
    ctx.fillRect(0, 415, w, 30);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 415); ctx.lineTo(w, 415); ctx.stroke();

    // Hazard Caution Striping on bottom rail
    for (let hx = 0; hx < w; hx += 32) {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.15)';
      ctx.beginPath();
      ctx.moveTo(hx, 442);
      ctx.lineTo(hx + 14, 418);
      ctx.lineTo(hx + 24, 418);
      ctx.lineTo(hx + 10, 442);
      ctx.fill();
    }

    // 4. Optical Inspection Station (x: 220 to 420)
    // Soft overhead illumination cone
    const spotGlow = ctx.createRadialGradient(320, 240, 25, 320, 240, 180);
    spotGlow.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    spotGlow.addColorStop(0.65, 'rgba(56, 189, 248, 0.04)');
    spotGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spotGlow;
    ctx.fillRect(190, 65, 260, 350);

    // Gantry Framing Bounds (x: 220 and x: 420)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(220, 80, 200, 320);
    ctx.setLineDash([]);

    // Sweeping 532nm Cyan laser beam
    const laserX = 320 + Math.sin(frame * 0.075) * 85;
    const laserGrad = ctx.createLinearGradient(laserX - 8, 0, laserX + 8, 0);
    laserGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    laserGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
    laserGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = laserGrad;
    ctx.fillRect(laserX - 8, 70, 16, 340);

    // Optical Station Gantry OSD Badge
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1;
    ctx.fillRect(235, 88, 170, 20);
    ctx.strokeRect(235, 88, 170, 20);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('⚡ ESP32-CAM OPTICAL ZONE', 242, 102);

    // 5. Mechanical Pneumatic Reject Chute (x: 480 to 590, y: 310 to 410)
    ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.2;
    ctx.fillRect(485, 315, 105, 90);
    ctx.strokeRect(485, 315, 105, 90);
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('▼ REJECT CHUTE', 496, 335);

    // 6. Multi-Specimen Photographic Conveyor Flow (3 Items)
    const selMat = document.getElementById('rawMaterialSelector')?.value || 'auto';
    const spacing = 225;
    const speed = 3.4;
    let anyDefectActive = false;
    let anyDefectAtDiverter = false;

    for (let i = 0; i < 3; i++) {
      const totalDist = w + 240;
      const progress = (frame * speed + i * spacing) % totalDist;
      let posX = progress - 100;
      const cycleIndex = Math.floor((frame * speed + i * spacing) / totalDist);
      const isDefect = ((cycleIndex + i) % 2 === 1);

      // Choose active specimen category
      let chosenCat = selMat;
      if (selMat === 'auto') {
        chosenCat = autoCategories[(i + cycleIndex) % autoCategories.length];
      }
      const catList = catalog[chosenCat] || catalog.nuts;
      const pair = catList[i % catList.length];
      const spec = isDefect ? pair.defect : pair.healthy;

      // Realistic motor micro-vibration
      let posY = 240 + Math.sin(posX * 0.08) * 1.5;
      const rotAngle = Math.sin(posX * 0.018) * 0.15 + (i * 0.35);

      // Pneumatic Diverter Action at x >= 485
      if (isDefect && posX >= 485) {
        anyDefectAtDiverter = true;
        const divertDist = posX - 485;
        posY += Math.min(110, divertDist * 1.85);

        // High-Speed Pneumatic Blast Animation
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath();
        ctx.arc(537, 340 + divertDist * 0.4, 8 + divertDist * 0.25, 0, 2 * Math.PI);
        ctx.fill();

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('⚡ PNEUMATIC PULSE', 490, 360);
      }

      // Specimen Soft Drop Shadow
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate(rotAngle);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.beginPath();
      ctx.ellipse(3, 10, spec.w * 0.42, spec.h * 0.22, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();

      // Render Authentic Photographic Specimen
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate(rotAngle);

      let renderedWithPhoto = false;
      const sImg = spec.img;
      if (sImg && sImg.complete && sImg.naturalWidth > 0) {
        ctx.drawImage(sImg, -spec.w / 2, -spec.h / 2, spec.w, spec.h);
        renderedWithPhoto = true;
      }

      // High-fidelity textured organic fallback if loading
      if (!renderedWithPhoto) {
        ctx.fillStyle = isDefect ? '#85512b' : '#3d7a42';
        ctx.beginPath();
        ctx.ellipse(0, 0, spec.w * 0.45, spec.h * 0.32, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();

      // 7. Machine Vision Inspection Reticle in Optical Zone (x: 210 to 410)
      if (posX >= 210 && posX <= 410) {
        const boxW = Math.max(spec.w + 16, 114);
        const boxH = Math.max(spec.h + 16, 94);
        const bX = posX - boxW / 2;
        const bY = posY - boxH / 2;

        if (isDefect) {
          anyDefectActive = true;
          // Precision Crimson Reticle
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(bX, bY, boxW, boxH);
          ctx.setLineDash([]);

          // Corner brackets
          const cL = 9;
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
          ctx.moveTo(posX - 4, posY); ctx.lineTo(posX + 4, posY);
          ctx.moveTo(posX, posY - 4); ctx.lineTo(posX, posY + 4);
          ctx.stroke();

          // Industrial OSD Target Card
          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1;
          ctx.fillRect(bX - 16, bY - 26, 154, 22);
          ctx.strokeRect(bX - 16, bY - 26, 154, 22);
          ctx.fillStyle = '#f87171';
          ctx.font = 'bold 9px monospace';
          ctx.fillText(`REJECT: G${spec.grade || 3} (${spec.percent || '8.4%'})`, bX - 10, bY - 12);

          // Specimen Name & Metrics
          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.fillRect(bX - 12, bY + boxH + 4, 150, 18);
          ctx.fillStyle = '#ef4444';
          ctx.font = 'bold 8px monospace';
          ctx.fillText(`${spec.name.slice(0, 16)} | ${spec.metrics}`, bX - 8, bY + boxH + 16);
        } else {
          // Precision Emerald Reticle
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(bX, bY, boxW, boxH);
          ctx.setLineDash([]);

          // Corner brackets
          const cL = 9;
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
          ctx.moveTo(posX - 4, posY); ctx.lineTo(posX + 4, posY);
          ctx.moveTo(posX, posY - 4); ctx.lineTo(posX, posY + 4);
          ctx.stroke();

          // Industrial OSD Target Card
          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1;
          ctx.fillRect(bX - 16, bY - 26, 145, 22);
          ctx.strokeRect(bX - 16, bY - 26, 145, 22);
          ctx.fillStyle = '#34d399';
          ctx.font = 'bold 9px monospace';
          ctx.fillText('PASS: G0 · PRIME SPECIMEN', bX - 10, bY - 12);

          // Specimen Name & Metrics
          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.fillRect(bX - 12, bY + boxH + 4, 150, 18);
          ctx.fillStyle = '#34d399';
          ctx.font = 'bold 8px monospace';
          ctx.fillText(`${spec.name.slice(0, 16)} | ${spec.metrics}`, bX - 8, bY + boxH + 16);
        }
      }
    }

    // 8. Cleared Production Hopper Indicator (Right side)
    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('► CLEARED BATCH HOPPER', 485, 88);

    // 9. Real-Time PLC Sorter Bottom Status Bar (y: 445 to 480)
    ctx.fillStyle = 'rgba(10, 15, 26, 0.96)';
    ctx.fillRect(0, 445, w, 35);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 445); ctx.lineTo(w, 445); ctx.stroke();

    if (anyDefectAtDiverter) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('🚨 PLC SORTER: PNEUMATIC ACTUATOR FIRED — DEFECTIVE SPECIMEN REJECTED', 16, 467);
    } else if (anyDefectActive) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('⚠️ PLC SORTER: ANOMALY IDENTIFIED IN OPTICAL ZONE — ARMING ACTUATOR', 16, 467);
    } else {
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('✅ PLC SORTER: CONVEYOR RUNNING — OPTICAL CLEARANCE VERIFIED', 16, 467);
    }

    syntheticAnimationId = requestAnimationFrame(drawRealisticConveyor);
  }

  drawRealisticConveyor();

  const hudTag = document.getElementById('hudLiveTag');
  if (hudTag) {
    hudTag.textContent = '● DEMO STREAM: REAL-TIME CONVEYOR SIMULATION (60 FPS)';
    hudTag.style.color = '#38bdf8';
  }
  const statusBadge = document.getElementById('aiLiveStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'DEMO STREAM ACTIVE: Conveyor optical sorting active. Click "Capture & Run AI QA" to inspect live specimen';
    statusBadge.style.background = '#e0f2fe';
    statusBadge.style.color = '#0369a1';
  }
}
"""

if idx_demo_start != -1 and idx_demo_end != -1:
    js = js[:idx_demo_start] + new_demo + "\n\n" + js[idx_demo_end:]
    print("Updated launchSyntheticDemo with realistic conveyor simulation")

# 4. Update grabFrameFromLiveView
idx_grab_start = js.find("function grabFrameFromLiveView()")
idx_grab_end = js.find("function toggleAutoCapture()", idx_grab_start)

new_grab = """function grabFrameFromLiveView() {
  if (currentStreamMode === 'synthetic') {
    const canvas = document.getElementById('liveStreamCanvas');
    if (canvas && canvas.style.display !== 'none') {
      try { return canvas.toDataURL('image/jpeg', 0.85); } catch (e) { return null; }
    }
  }

  const streamImg = document.getElementById('liveStreamFeed');
  if (!streamImg || !streamImg.complete || streamImg.naturalWidth === 0) return null;
  try {
    const c = document.createElement('canvas');
    c.width = streamImg.naturalWidth || 640;
    c.height = streamImg.naturalHeight || 480;
    const ctx = c.getContext('2d');
    ctx.drawImage(streamImg, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } catch (e) {
    return null;
  }
}

"""

if idx_grab_start != -1 and idx_grab_end != -1:
    js = js[:idx_grab_start] + new_grab + js[idx_grab_end:]
    print("Updated grabFrameFromLiveView")

with open(js_path, "w", encoding="utf-8") as f:
    f.write(js)

print("liveCamera.js updated successfully!")
