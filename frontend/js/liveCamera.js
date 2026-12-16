
// -------------------------------------------------------------
// Real Industrial Specimen Assets (Preloaded in specimenAssets.js)
// -------------------------------------------------------------
if (!window.specimenAssets) {
  window.specimenAssets = {};
}

var BACKEND_URL = 'http://localhost:3001';
if (typeof window !== 'undefined') {
  if (window.BACKEND_URL && !window.BACKEND_URL.includes(':3000')) {
    BACKEND_URL = window.BACKEND_URL;
  } else {
    BACKEND_URL = 'http://localhost:3001';
    window.BACKEND_URL = BACKEND_URL;
  }
}

function resolveImageUrl(url) {
  if (!url) {
    return 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"%3E%3Crect width="300" height="200" fill="%23f1f5f9"/%3E%3Ctext x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="14" fill="%2394a3b8"%3ENo Image Available%3C/text%3E%3C/svg%3E';
  }
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const cleanPath = url.startsWith('/') ? url : `/${url}`;
  if (typeof window !== 'undefined' && window.location && window.location.hostname.includes('netlify.app')) {
    const customV2 = window.localStorage && window.localStorage.getItem('sip_v2_backend_url');
    return customV2 ? `${customV2}${cleanPath}` : cleanPath;
  }
  return `${BACKEND_URL || ''}${cleanPath}`;
}

let cameraRefreshInterval = null;
let _lastRenderedHash = '';

async function loadLatestImages() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/state`);
    const state = await response.json();

    const imageReadings = (state.analyticalData || []).filter((item) => item.dataType === 'image' || (item.value && item.value.includes('/uploads/')));
    const monitoringPoints = state.monitoringPoints || [];

    const filterSelect = document.getElementById('cameraMonitoringPointFilter');
    if (filterSelect && filterSelect.options.length === 1) {
      monitoringPoints.forEach((mp) => {
        const opt = document.createElement('option');
        opt.value = mp.id;
        opt.textContent = mp.name;
        filterSelect.appendChild(opt);
      });
    }

    const selectedMp = filterSelect ? filterSelect.value : '';
    const filtered = selectedMp
      ? imageReadings.filter((img) => img.monitoringPointId === selectedMp)
      : imageReadings;

    // Sort newest captures first and retain strictly up to 50 recent captures
    const entries = (filtered || [])
      .sort((a, b) => new Date(b.receivedAt || b.deviceTimestamp || 0) - new Date(a.receivedAt || a.deviceTimestamp || 0))
      .slice(0, 50);

    window.allCameraReadings = imageReadings;
    window.currentCameraEntries = entries;

    const grid = document.getElementById('cameraGrid');
    if (!grid) return;

    const lastUpdatedEl = document.getElementById('cameraLastUpdated');
    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = `Last checked: ${new Date().toLocaleTimeString()}`;
    }

    // High performance optimization: If captures haven't changed, only update elapsed time tags without DOM reflow
    const currentHash = entries.map((e) => e.id).join(',');
    if (currentHash === _lastRenderedHash && grid.children.length === entries.length) {
      const timeTags = grid.querySelectorAll('.camera-time-tag');
      entries.forEach((img, idx) => {
        const el = timeTags[idx];
        if (el) {
          const secondsAgo = Math.max(0, Math.round((Date.now() - new Date(img.receivedAt || img.deviceTimestamp || Date.now()).getTime()) / 1000));
          el.textContent = secondsAgo < 60 ? `T-${secondsAgo}s` : new Date(img.receivedAt || img.deviceTimestamp || Date.now()).toLocaleTimeString();
        }
      });
      return;
    }
    _lastRenderedHash = currentHash;

    if (entries.length === 0) {
      grid.innerHTML = `<p style="color:#94a3b8;grid-column:1/-1;text-align:center;padding:2rem;">No camera images captured yet. Click "📸 Capture & Run AI QA" above or start the ESP32-CAM stream.</p>`;
    } else {
      grid.innerHTML = entries.map((img) => {
        const mpName = monitoringPoints.find((mp) => mp.id === img.monitoringPointId)?.name || img.parameter || 'Conveyor Camera';
        const imageUrl = resolveImageUrl(img.value || img.imagePath);
        const secondsAgo = Math.max(0, Math.round((Date.now() - new Date(img.receivedAt || img.deviceTimestamp || Date.now()).getTime()) / 1000));

        const analysis = img.imageAnalysis || {};
        const ai = analysis.ai || {};
        const rawMatClass = analysis.rawMaterialClass || ai.raw_material_class || img.parameter || 'Raw Material';
        const isForeign = rawMatClass.toLowerCase().includes('foreign') || (img.defectTags && img.defectTags.toLowerCase().includes('foreign')) || (analysis.detectedDefect && analysis.detectedDefect.toLowerCase().includes('foreign'));
        const defectPercent = typeof analysis.defectPercent === 'number' ? analysis.defectPercent : (typeof ai.defect_percentage === 'number' ? ai.defect_percentage : (isForeign ? 100 : 0));
        const isAnomaly = isForeign || (typeof defectPercent === 'number' && defectPercent > 1.0) || analysis.isDefective || (img.defectTags && !img.defectTags.toLowerCase().includes('clean') && !img.defectTags.toLowerCase().includes('verified normal') && !img.defectTags.toLowerCase().includes('approved'));
        const badgeColor = isAnomaly ? '#ef4444' : '#10b981';
        const badgeBg = isAnomaly ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)';

        return `
          <div class="camera-card" style="position:relative; border-radius:12px; overflow:hidden; background:#0f172a; border:1px solid ${isAnomaly ? '#ef4444' : '#334155'}; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05); display:flex; flex-direction:column; transition: transform 0.2s, box-shadow 0.2s;" onmouseover="this.style.transform='scale(1.02)'; this.style.boxShadow='0 20px 25px -5px rgba(0,0,0,0.2)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 10px 15px -3px rgba(0,0,0,0.1)';">
            <div style="position:relative; width:100%; height:240px; overflow:hidden; background:#000; cursor:pointer;" onclick="openLiveView('${img.id}', '${mpName}')">
              
              <img 
                src="${imageUrl}" 
                alt="${mpName}" 
                style="width:100%;height:100%;object-fit:cover; opacity:0.95; filter: contrast(1.08) brightness(1.05);" 
                onerror="this.onerror=null; this.src='data:image/svg+xml,%3Csvg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'300\\' height=\\'240\\' viewBox=\\'0 0 300 240\\'%3E%3Crect width=\\'300\\' height=\\'240\\' fill=\\'%23000\\'/%3E%3Ctext x=\\'50%25\\' y=\\'50%25\\' dominant-baseline=\\'middle\\' text-anchor=\\'middle\\' font-family=\\'monospace\\' font-size=\\'14\\' fill=\\'%23ef4444\\'%3EIMAGE PENDING%3C/text%3E%3C/svg%3E';"
              />
          
              <div style="position:absolute; top:12px; left:12px; display:flex; align-items:center; gap:6px; background:rgba(0,0,0,0.7); padding:4px 10px; border-radius:6px; border: 1px solid rgba(255,255,255,0.1);">
                <div style="width:8px; height:8px; background:${badgeColor}; border-radius:50%; animation: cameraBlink 1.5s infinite;"></div>
                <span style="color:${badgeColor}; font-size:0.75rem; font-weight:700; letter-spacing:1px; font-family:monospace;">${isAnomaly ? 'DEFECT' : 'PASS'}</span>
              </div>
          
              <div style="position:absolute; top:12px; right:12px; background:${badgeBg}; border: 1px solid ${badgeColor}; padding:4px 10px; border-radius:6px; color:${badgeColor}; font-size:0.7rem; font-weight:600; font-family:monospace; display:flex; align-items:center; gap:4px; max-width:65%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10H12V2z"/><path d="M12 12 2.1 12"/></svg>
                ${img.defectTags || (isAnomaly ? 'ANOMALY DETECTED' : 'CLEAN SPECIMEN')}
              </div>
          
              <div style="position:absolute; bottom:12px; left:12px; background:rgba(0,0,0,0.75); padding:4px 10px; border-radius:6px; color:#38bdf8; font-size:0.75rem; font-family:monospace; border: 1px solid rgba(56,189,248,0.3);">
                ${isForeign ? '⚠️ ' : '🌿 '} ${rawMatClass.toUpperCase()}
              </div>
          
              <div class="camera-time-tag" style="position:absolute; bottom:12px; right:12px; background:rgba(0,0,0,0.7); padding:4px 10px; border-radius:6px; color:#94a3b8; font-size:0.75rem; font-family:monospace; border: 1px solid rgba(255,255,255,0.1);">
                ${secondsAgo < 60 ? `T-${secondsAgo}s` : new Date(img.receivedAt || img.deviceTimestamp || Date.now()).toLocaleTimeString()}
              </div>
            </div>
            
            <div style="padding:16px; display:flex; justify-content:space-between; align-items:center; background:#1e293b; border-top:1px solid #334155;">
              <div style="display:flex; flex-direction:column; gap:4px; max-width:65%;">
                <strong style="color:#f8fafc; font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${rawMatClass}</strong>
                <div style="display:flex; align-items:center; gap:6px;">
                  <div style="width:6px; height:6px; border-radius:50%; background:${badgeColor};"></div>
                  <span style="color:#94a3b8; font-size:0.8rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${isAnomaly ? `${img.defectTags || 'Anomaly'} (${defectPercent}%)` : (img.defectTags || 'Pure Specimen')}
                  </span>
                </div>
              </div>
              <button class="button button--primary" style="padding:8px 20px; font-size:0.85rem; border-radius:6px; background:#3b82f6; color:white; border:none; cursor:pointer;" onclick="openLiveView('${img.id}', '${mpName}')">Expand</button>
            </div>
          </div>
        `;
      }).join('');
    }

    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = `Last checked: ${new Date().toLocaleTimeString()}`;
    }
  } catch (err) {
    console.error('Failed to load camera images:', err);
  }
}

// ==========================================
// ==========================================
// ESP32-CAM & INDUSTRIAL LIVE STREAMING ENGINE (ZERO-LAG)
// ==========================================
let currentStreamMode = 'direct'; // 'direct', 'proxy', 'webcam', or 'synthetic'
let autoCaptureTimer = null;
let isCapturingFrame = false;
let syntheticAnimationId = null;
let hudTimer = null;
let streamWatchdogTimer = null;
let reconnectDebounceTimer = null;
let streamAbortController = null;
let activeMediaStream = null;
let _fpsCounter = 0;
let _currentFps = 25;
let _fpsInterval = null;

function normalizeStreamUrl(url) {
  let u = (url || '').trim() || 'http://10.12.179.90:81/stream';
  if (!u.startsWith('http://') && !u.startsWith('https://')) {
    u = 'http://' + u;
  }
  // Strip any trailing partial or full stream route
  u = u.replace(/\/st(ream)?\/?$/i, '');
  u = u.replace(/\/+$/, '');
  // Strictly enforce /stream route
  u = u + '/stream';
  return u;
}

function getStoredStreamUrl() {
  const stored = localStorage.getItem('sip_esp32_stream_url');
  if (stored && !stored.includes('192.168.29.197')) {
    return normalizeStreamUrl(stored);
  }
  return 'http://10.12.179.90:81/stream';
}

function stopAllActiveStreams() {
  if (streamAbortController) {
    try { streamAbortController.abort(); } catch (e) { }
    streamAbortController = null;
  }
  if (activeMediaStream) {
    try {
      activeMediaStream.getTracks().forEach((track) => track.stop());
    } catch (e) { }
    activeMediaStream = null;
  }
  const webcamVideo = document.getElementById('webcamFeed');
  if (webcamVideo) {
    webcamVideo.srcObject = null;
    webcamVideo.style.display = 'none';
  }
  const streamImg = document.getElementById('liveStreamFeed');
  if (streamImg) {
    streamImg.style.display = 'none';
    streamImg.removeAttribute('src');
  }
  if (syntheticAnimationId) {
    cancelAnimationFrame(syntheticAnimationId);
    syntheticAnimationId = null;
  }
  if (streamWatchdogTimer) {
    clearTimeout(streamWatchdogTimer);
    streamWatchdogTimer = null;
  }
  if (reconnectDebounceTimer) {
    clearTimeout(reconnectDebounceTimer);
    reconnectDebounceTimer = null;
  }
}

function updateStreamModeUi(mode) {
  const directBtn = document.getElementById('connectStreamBtn');
  const proxyBtn = document.getElementById('proxyToggleBtn');
  const webcamBtn = document.getElementById('webcamToggleBtn');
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
      proxyBtn.textContent = '⚡ Proxy';
    }
  }

  if (webcamBtn) {
    if (mode === 'webcam') {
      webcamBtn.style.background = '#059669';
      webcamBtn.style.color = '#ffffff';
      webcamBtn.style.borderColor = '#047857';
      webcamBtn.style.fontWeight = '700';
      webcamBtn.textContent = '📷 Cam (Active)';
    } else {
      webcamBtn.style.background = '#ffffff';
      webcamBtn.style.color = '#0f172a';
      webcamBtn.style.borderColor = '#cbd5e1';
      webcamBtn.style.fontWeight = '600';
      webcamBtn.textContent = '📷 Webcam';
    }
  }

  if (demoBtn) {
    if (mode === 'synthetic') {
      demoBtn.style.background = '#2563eb';
      demoBtn.style.color = '#ffffff';
      demoBtn.style.borderColor = '#1d4ed8';
      demoBtn.style.fontWeight = '700';
      demoBtn.textContent = '▶ Sim (Active)';
    } else {
      demoBtn.style.background = '#ffffff';
      demoBtn.style.color = '#2563eb';
      demoBtn.style.borderColor = '#93c5fd';
      demoBtn.style.fontWeight = '600';
      demoBtn.textContent = '▶ Sim Demo';
    }
  }
}

function handleStreamError() {
  if (currentStreamMode === 'webcam') return;
  const hudTag = document.getElementById('hudLiveTag');
  if (hudTag) {
    hudTag.textContent = '○ CAMERA STANDBY - WAITING FOR ESP32 STREAM';
    hudTag.style.color = '#ef4444';
  }
  const fallback = document.getElementById('streamOfflineFallback');
  if (fallback) fallback.style.display = 'flex';
}

function startConnectionWatchdog(timeoutMs = 6000) {
  if (streamWatchdogTimer) clearTimeout(streamWatchdogTimer);
  streamWatchdogTimer = setTimeout(() => {
    if (currentStreamMode === 'direct' || currentStreamMode === 'proxy') {
      const streamImg = document.getElementById('liveStreamFeed');
      if (!streamImg || streamImg.naturalWidth === 0) {
        handleStreamError();
      }
    }
  }, timeoutMs);
}

function initLiveStreamEngine() {
  const streamInput = document.getElementById('streamUrlInput');
  const storedUrl = getStoredStreamUrl();

  if (streamInput) streamInput.value = storedUrl;
  localStorage.setItem('sip_esp32_stream_url', storedUrl);

  // HUD Clock Timer
  if (hudTimer) clearInterval(hudTimer);
  hudTimer = setInterval(() => {
    const timeEl = document.getElementById('hudTimestamp');
    if (timeEl) {
      const now = new Date();
      timeEl.textContent = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0').slice(0, 2);
    }
  }, 100);

  // Live FPS Monitor
  if (_fpsInterval) clearInterval(_fpsInterval);
  _fpsInterval = setInterval(() => {
    _currentFps = _fpsCounter;
    _fpsCounter = 0;
    const hudTag = document.getElementById('hudLiveTag');
    if (hudTag && _currentFps > 0) {
      if (currentStreamMode === 'webcam') {
        hudTag.textContent = `● LIVE WEBCAM (0ms LAG) ${_currentFps} FPS`;
        hudTag.style.color = '#10b981';
      } else if (currentStreamMode === 'direct') {
        hudTag.textContent = `● LIVE (DIRECT) ${_currentFps} FPS`;
        hudTag.style.color = '#10b981';
      } else if (currentStreamMode === 'proxy') {
        hudTag.textContent = `● PROXY (ACTIVE) ${_currentFps} FPS`;
        hudTag.style.color = '#38bdf8';
      }
    }
  }, 1000);

  // Auto-connect with High-Performance Proxy Stream by default (prevents ESP32 camera socket stall)
  toggleProxyStream();
}

async function applyStreamUrl() {
  stopAllActiveStreams();
  currentStreamMode = 'direct';
  updateStreamModeUi('direct');

  const streamInput = document.getElementById('streamUrlInput');
  const streamImg = document.getElementById('liveStreamFeed');
  const canvas = document.getElementById('liveStreamCanvas');
  const webcamVideo = document.getElementById('webcamFeed');
  const fallback = document.getElementById('streamOfflineFallback');
  const hudTag = document.getElementById('hudLiveTag');

  if (fallback) fallback.style.display = 'none';
  if (webcamVideo) webcamVideo.style.display = 'none';
  if (canvas) canvas.style.display = 'none';

  const target = normalizeStreamUrl(streamInput ? streamInput.value : '');
  if (streamInput) streamInput.value = target;
  localStorage.setItem('sip_esp32_stream_url', target);

  if (hudTag) {
    hudTag.textContent = '○ CONNECTING (DIRECT)...';
    hudTag.style.color = '#fbbf24';
  }

  if (streamImg) {
    // Native MJPEG direct display: DO NOT set crossOrigin on raw IP (avoids browser blocking direct stream)
    streamImg.removeAttribute('crossOrigin');
    streamImg.style.display = 'block';

    streamImg.onload = () => {
      if (streamWatchdogTimer) clearTimeout(streamWatchdogTimer);
      if (hudTag) {
        hudTag.textContent = '● LIVE (DIRECT) 25 FPS';
        hudTag.style.color = '#10b981';
      }
    };

    streamImg.onerror = () => {
      if (currentStreamMode === 'direct') {
        if (hudTag) {
          hudTag.textContent = '○ CAMERA OFFLINE - CHECK IP & RST';
          hudTag.style.color = '#ef4444';
        }
        handleStreamError();
      }
    };

    streamImg.src = target;
  }

  startConnectionWatchdog(6000);
}

function toggleProxyStream() {
  stopAllActiveStreams();
  currentStreamMode = 'proxy';
  updateStreamModeUi('proxy');

  const streamInput = document.getElementById('streamUrlInput');
  const streamImg = document.getElementById('liveStreamFeed');
  const canvas = document.getElementById('liveStreamCanvas');
  const webcamVideo = document.getElementById('webcamFeed');
  const fallback = document.getElementById('streamOfflineFallback');
  const hudTag = document.getElementById('hudLiveTag');

  if (fallback) fallback.style.display = 'none';
  if (webcamVideo) webcamVideo.style.display = 'none';
  if (canvas) canvas.style.display = 'none';

  const rawTarget = normalizeStreamUrl(streamInput ? streamInput.value : '');
  if (streamInput) streamInput.value = rawTarget;
  localStorage.setItem('sip_esp32_stream_url', rawTarget);

  if (hudTag) {
    hudTag.textContent = '○ PROXY CONNECTING...';
    hudTag.style.color = '#38bdf8';
  }

  if (streamImg) {
    streamImg.crossOrigin = 'anonymous';
    streamImg.style.display = 'block';

    streamImg.onload = () => {
      if (streamWatchdogTimer) clearTimeout(streamWatchdogTimer);
      if (hudTag) {
        hudTag.textContent = '● PROXY (ACTIVE) 25 FPS';
        hudTag.style.color = '#38bdf8';
      }
    };

    streamImg.onerror = () => {
      if (currentStreamMode === 'proxy') {
        if (hudTag) {
          hudTag.textContent = '○ PROXY OFFLINE - CHECK ESP32';
          hudTag.style.color = '#ef4444';
        }
        handleStreamError();
      }
    };

    const proxyUrl = `${BACKEND_URL}/api/esp32-cam/live-stream?url=${encodeURIComponent(rawTarget)}&t=${Date.now()}`;
    streamImg.src = proxyUrl;
  }

  startConnectionWatchdog(7000);
}

async function toggleWebcamStream() {
  stopAllActiveStreams();
  currentStreamMode = 'webcam';
  updateStreamModeUi('webcam');

  const canvas = document.getElementById('liveStreamCanvas');
  const streamImg = document.getElementById('liveStreamFeed');
  const webcamVideo = document.getElementById('webcamFeed');
  const fallback = document.getElementById('streamOfflineFallback');
  const hudTag = document.getElementById('hudLiveTag');

  if (canvas) canvas.style.display = 'none';
  if (streamImg) streamImg.style.display = 'none';
  if (fallback) fallback.style.display = 'none';
  if (!webcamVideo) return;

  webcamVideo.style.display = 'block';

  if (hudTag) {
    hudTag.textContent = '○ OPENING WEBCAM FEED...';
    hudTag.style.color = '#38bdf8';
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: false
    });
    activeMediaStream = stream;
    webcamVideo.srcObject = stream;
    await webcamVideo.play();

    if (hudTag) {
      hudTag.textContent = '● LIVE WEBCAM (0ms LAG) 30 FPS';
      hudTag.style.color = '#10b981';
    }
  } catch (err) {
    console.error('Webcam initialization failed:', err);
    if (hudTag) {
      hudTag.textContent = '○ WEBCAM UNAVAILABLE';
      hudTag.style.color = '#ef4444';
    }
    alert('Webcam notice: ' + err.message + '\nPlease allow camera access or use Direct Connect.');
  }
}

async function autoDetectEsp32Ip() {
  const btn = document.getElementById('autoDetectIpBtn');
  const streamInput = document.getElementById('streamUrlInput');
  const hudTag = document.getElementById('hudLiveTag');

  if (btn) {
    btn.disabled = true;
    btn.textContent = '🔍 Scanning...';
  }
  if (hudTag) {
    hudTag.textContent = '○ SCANNING LOCAL NETWORK FOR ESP32-CAM...';
    hudTag.style.color = '#38bdf8';
  }

  try {
    const res = await fetch(`${BACKEND_URL}/api/esp32-cam/auto-discover`);
    const data = await res.json();
    if (data.found && data.streamUrl) {
      if (streamInput) streamInput.value = data.streamUrl;
      localStorage.setItem('sip_esp32_stream_url', data.streamUrl);
      if (hudTag) {
        hudTag.textContent = `✓ DETECTED ESP32 AT ${data.host}`;
        hudTag.style.color = '#10b981';
      }
      applyStreamUrl();
    } else {
      alert('Could not auto-detect ESP32 on standard addresses.\n\nTip: Press the small RST button on the ESP32-CAM board once to reconnect to hotspot "AndroidAP_8386". Check its IP on your phone and enter it above.');
      if (hudTag) {
        hudTag.textContent = '○ ESP32 NOT DETECTED - PRESS RST';
        hudTag.style.color = '#ef4444';
      }
    }
  } catch (err) {
    console.warn('Auto-discovery error:', err);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔍 Auto-Detect IP';
    }
  }
}

function launchSyntheticDemo() {
  if (streamWatchdogTimer) {
    clearTimeout(streamWatchdogTimer);
    streamWatchdogTimer = null;
  }
  const streamImg = document.getElementById('liveStreamFeed');
  const canvas = document.getElementById('liveStreamCanvas');
  const videoPlayer = document.getElementById('conveyorVideoPlayer');
  const fallback = document.getElementById('streamOfflineFallback');

  currentStreamMode = 'synthetic';
  updateStreamModeUi('synthetic');

  if (streamImg) {
    streamImg.style.display = 'none';
    streamImg.removeAttribute('src'); // Stop hanging TCP sockets
  }
  if (videoPlayer) {
    videoPlayer.pause();
    videoPlayer.style.display = 'none';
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

  // Multi-specimen produce flow along continuous conveyor belt (Potatoes, Peanuts, Leaves, Nuts, Sprigs)
  const travelDist = 1100;
  const simItems = [
    { initialX: 0, trackY: 220, rotSpeed: 0.006, itemType: 'peanut', seed: 101, w: 105, h: 65 },
    { initialX: 220, trackY: 255, rotSpeed: -0.007, itemType: 'potato', seed: 151, w: 110, h: 75 },
    { initialX: 440, trackY: 215, rotSpeed: -0.009, itemType: 'leaf', seed: 202, w: 100, h: 68 },
    { initialX: 660, trackY: 260, rotSpeed: 0.008, itemType: 'nut', seed: 303, w: 95, h: 60 },
    { initialX: 880, trackY: 230, rotSpeed: -0.006, itemType: 'plant', seed: 404, w: 110, h: 75 }
  ];

  // Procedural organic fallback rendering to guarantee authentic appearance even if image is pending
  function drawOrganicFallback(ctx, type, isDefect, w, h) {
    ctx.save();
    if (type === 'potato') {
      const radG = ctx.createRadialGradient(-w * 0.1, -h * 0.1, 4, 0, 0, w * 0.5);
      if (isDefect) {
        radG.addColorStop(0, '#c49a58');
        radG.addColorStop(0.6, '#8c6833');
        radG.addColorStop(1, '#4a3617');
      } else {
        radG.addColorStop(0, '#f2d08a');
        radG.addColorStop(0.6, '#d4a259');
        radG.addColorStop(1, '#8f6229');
      }
      ctx.fillStyle = radG;
      ctx.beginPath();
      ctx.moveTo(-w * 0.45, 0);
      ctx.bezierCurveTo(-w * 0.48, -h * 0.48, w * 0.42, -h * 0.42, w * 0.46, 0);
      ctx.bezierCurveTo(w * 0.44, h * 0.44, -w * 0.42, h * 0.46, -w * 0.45, 0);
      ctx.fill();
      ctx.fillStyle = '#61401b';
      ctx.beginPath(); ctx.arc(-w * 0.2, -h * 0.1, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(w * 0.15, h * 0.12, 2.5, 0, Math.PI * 2); ctx.fill();
      if (isDefect) {
        ctx.fillStyle = 'rgba(40, 90, 40, 0.75)';
        ctx.beginPath(); ctx.ellipse(-w * 0.1, 0, w * 0.18, h * 0.22, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(25, 20, 15, 0.85)';
        ctx.beginPath(); ctx.ellipse(w * 0.18, -h * 0.08, w * 0.12, h * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      }
    } else if (type === 'peanut') {
      const radG = ctx.createRadialGradient(-w * 0.1, 0, 5, 0, 0, w * 0.55);
      if (isDefect) {
        radG.addColorStop(0, '#b8935c');
        radG.addColorStop(0.7, '#825f32');
        radG.addColorStop(1, '#473117');
      } else {
        radG.addColorStop(0, '#ecd19e');
        radG.addColorStop(0.7, '#cb9f60');
        radG.addColorStop(1, '#855e2d');
      }
      ctx.fillStyle = radG;
      ctx.beginPath();
      ctx.ellipse(-w * 0.22, 0, w * 0.24, h * 0.42, 0, 0, Math.PI * 2);
      ctx.ellipse(w * 0.22, 0, w * 0.22, h * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-w * 0.12, -h * 0.32, w * 0.24, h * 0.64);
      ctx.strokeStyle = 'rgba(110, 75, 30, 0.45)';
      ctx.lineWidth = 1.2;
      for (let rx = -w * 0.35; rx <= w * 0.35; rx += 9) {
        ctx.beginPath(); ctx.moveTo(rx, -h * 0.25); ctx.lineTo(rx + 2, h * 0.25); ctx.stroke();
      }
      if (isDefect) {
        ctx.fillStyle = 'rgba(20, 25, 20, 0.88)';
        ctx.beginPath(); ctx.arc(-w * 0.15, 0, 8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (type === 'leaf') {
      const radG = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.5);
      if (isDefect) {
        radG.addColorStop(0, '#75883a');
        radG.addColorStop(0.7, '#4e6122');
        radG.addColorStop(1, '#293510');
      } else {
        radG.addColorStop(0, '#6ee7b7');
        radG.addColorStop(0.4, '#10b981');
        radG.addColorStop(1, '#064e3b');
      }
      ctx.fillStyle = radG;
      ctx.beginPath();
      ctx.moveTo(-w * 0.48, 0);
      ctx.quadraticCurveTo(0, -h * 0.48, w * 0.48, 0);
      ctx.quadraticCurveTo(0, h * 0.48, -w * 0.48, 0);
      ctx.fill();
      ctx.strokeStyle = isDefect ? '#a38d40' : '#a7f3d0';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-w * 0.45, 0); ctx.lineTo(w * 0.45, 0); ctx.stroke();
      if (isDefect) {
        ctx.fillStyle = 'rgba(160, 40, 20, 0.85)';
        ctx.beginPath(); ctx.arc(-w * 0.1, -h * 0.1, 7, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(w * 0.15, h * 0.1, 6, 0, Math.PI * 2); ctx.fill();
      }
    } else if (type === 'nut') {
      const radG = ctx.createRadialGradient(-w * 0.1, 0, 4, 0, 0, w * 0.48);
      if (isDefect) {
        radG.addColorStop(0, '#9a6136');
        radG.addColorStop(0.8, '#59341b');
        radG.addColorStop(1, '#2d180b');
      } else {
        radG.addColorStop(0, '#f0a868');
        radG.addColorStop(0.6, '#bd6f2d');
        radG.addColorStop(1, '#7a3e14');
      }
      ctx.fillStyle = radG;
      ctx.beginPath();
      ctx.moveTo(w * 0.45, 0);
      ctx.bezierCurveTo(w * 0.2, -h * 0.44, -w * 0.4, -h * 0.38, -w * 0.45, 0);
      ctx.bezierCurveTo(-w * 0.4, h * 0.38, w * 0.2, h * 0.44, w * 0.45, 0);
      ctx.fill();
      if (isDefect) {
        ctx.fillStyle = 'rgba(15, 15, 15, 0.9)';
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = isDefect ? '#78716c' : '#15803d';
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.38, h * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHorizontalConveyor() {
    frame++;
    const w = canvas.width;
    const h = canvas.height;

    // 1. Conveyor Housing Background & Chassis Rails
    ctx.fillStyle = '#0a0f1d';
    ctx.fillRect(0, 0, w, h);

    // Top Steel Chassis Guide Rail (y: 48 to 85)
    const topRailGrad = ctx.createLinearGradient(0, 48, 0, 85);
    topRailGrad.addColorStop(0, '#1e293b');
    topRailGrad.addColorStop(0.5, '#334155');
    topRailGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = topRailGrad;
    ctx.fillRect(0, 48, w, 37);

    // Top rail highlight line
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 85); ctx.lineTo(w, 85);
    ctx.stroke();

    // Bottom Steel Chassis Guide Rail (y: 395 to 442)
    const botRailGrad = ctx.createLinearGradient(0, 395, 0, 442);
    botRailGrad.addColorStop(0, '#0f172a');
    botRailGrad.addColorStop(0.5, '#334155');
    botRailGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = botRailGrad;
    ctx.fillRect(0, 395, w, 47);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 395); ctx.lineTo(w, 395);
    ctx.stroke();

    // Roller bolt heads on chassis rails
    for (let bx = 30; bx < w; bx += 80) {
      // Top bolt
      ctx.fillStyle = '#64748b';
      ctx.beginPath(); ctx.arc(bx, 66, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx - 3, 65, 6, 2);

      // Bottom bolt
      ctx.fillStyle = '#64748b';
      ctx.beginPath(); ctx.arc(bx, 418, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx - 3, 417, 6, 2);
    }

    // 2. Continuous Industrial Food-Grade Blue Rubber Belt (y: 85 to 395, height: 310)
    // Matches the vibrant blue industrial conveyor in the user reference photo
    const beltGrad = ctx.createLinearGradient(0, 85, 0, 395);
    beltGrad.addColorStop(0, '#023859');
    beltGrad.addColorStop(0.12, '#025280');
    beltGrad.addColorStop(0.35, '#0284c7');
    beltGrad.addColorStop(0.65, '#0369a1');
    beltGrad.addColorStop(0.88, '#025280');
    beltGrad.addColorStop(1, '#023859');
    ctx.fillStyle = beltGrad;
    ctx.fillRect(0, 85, w, 310);

    // Longitudinal texture ribs
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let ty = 95; ty <= 385; ty += 20) {
      ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(w, ty); ctx.stroke();
    }

    // Transverse belt slats moving horizontally left-to-right (speed: 3.2 px/frame)
    const slatSpacing = 56;
    const slatOffset = (frame * 3.2) % slatSpacing;
    for (let sx = -slatSpacing + slatOffset; sx < w + slatSpacing; sx += slatSpacing) {
      // Blue seam shadow
      ctx.strokeStyle = 'rgba(1, 28, 52, 0.65)';
      ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(sx, 85); ctx.lineTo(sx, 395); ctx.stroke();

      // Specular slat edge highlight
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 1.0;
      ctx.beginPath(); ctx.moveTo(sx + 1, 85); ctx.lineTo(sx + 1, 395); ctx.stroke();
    }

    // 3. Central Optical Inspection Station (x: 230 to 410, y: 85 to 395)
    // Soft factory inspection illumination cone
    const scanGlow = ctx.createRadialGradient(320, 240, 20, 320, 240, 180);
    scanGlow.addColorStop(0, 'rgba(224, 242, 254, 0.18)');
    scanGlow.addColorStop(0.6, 'rgba(56, 189, 248, 0.05)');
    scanGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = scanGlow;
    ctx.fillRect(210, 85, 220, 310);

    // Gantry Framing Reticle Line (x: 230 to 410)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(230, 88, 180, 304);
    ctx.setLineDash([]);

    // Corner brackets for the optical zone
    const gcL = 12;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(230, 88 + gcL); ctx.lineTo(230, 88); ctx.lineTo(230 + gcL, 88);
    // Top-right
    ctx.moveTo(410 - gcL, 88); ctx.lineTo(410, 88); ctx.lineTo(410, 88 + gcL);
    // Bottom-left
    ctx.moveTo(230, 392 - gcL); ctx.lineTo(230, 392); ctx.lineTo(230 + gcL, 392);
    // Bottom-right
    ctx.moveTo(410 - gcL, 392); ctx.lineTo(410, 392); ctx.lineTo(410, 392 - gcL);
    ctx.stroke();

    // Sweeping 532nm Cyan laser beam
    const laserX = 320 + Math.sin(frame * 0.065) * 45;
    const laserGrad = ctx.createLinearGradient(laserX - 6, 0, laserX + 6, 0);
    laserGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    laserGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
    laserGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = laserGrad;
    ctx.fillRect(laserX - 5, 85, 10, 310);

    // Gantry Station OSD Tag
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.2;
    ctx.fillRect(235, 92, 170, 20);
    ctx.strokeRect(235, 92, 170, 20);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9.5px monospace';
    ctx.fillText('⚡ ESP32-CAM OPTICAL ZONE', 242, 106);

    // 4. Right-Side Reject Station (x: 440 to 565, y: 260 to 390)
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(440, 270, 115, 120);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
    ctx.fillRect(440, 270, 115, 120);
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('▼ REJECT CHUTE', 452, 382);

    // Production exit label
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 8.5px monospace';
    ctx.fillText('► ACCEPT HOPPER', 535, 106);

    // 5. Multi-Specimen Produce Flow (Moving Left to Right)
    const selMat = document.getElementById('rawMaterialSelector')?.value || 'auto';
    const assets = window.specimenAssets || {};
    let anyDefectActive = false;
    let anyDefectAtDiverter = false;

    for (let i = 0; i < simItems.length; i++) {
      const it = simItems[i];
      const curX = (it.initialX + frame * 3.2) % travelDist - 100;
      let curY = it.trackY;
      const curRot = (frame * it.rotSpeed) % (Math.PI * 2);

      // Cycle defect status every loop
      const cycle = Math.floor((it.initialX + frame * 3.2) / travelDist);
      const isDefect = ((it.seed + cycle) % 3 === 2);

      // Select sprite according to selector
      let sprite = null;
      let specimenTitle = '';
      let grade = isDefect ? 3 : 0;
      let metrics = isDefect ? 'VARI: -0.19 • ExR: 114' : 'VARI: +0.28 • ExG: 95';

      let effectiveType = it.itemType;
      if (selMat === 'leaves') effectiveType = 'leaf';
      else if (selMat === 'potatoes') effectiveType = 'potato';
      else if (selMat === 'peanuts') effectiveType = 'peanut';
      else if (selMat === 'nuts') effectiveType = (i % 2 === 0 ? 'peanut' : 'nut');
      else if (selMat === 'plants') effectiveType = 'plant';
      else if (selMat === 'seeds') effectiveType = 'seed';

      if (effectiveType === 'leaf') {
        sprite = isDefect ? (assets.leavesDefect || assets.leaf_clean_defect) : (assets.leavesHealthy || assets.leaf_clean_healthy);
        specimenTitle = isDefect ? 'Cercospora Leaf (Defect)' : 'Prime Botanical Leaf (Clean)';
      } else if (effectiveType === 'potato') {
        sprite = isDefect ? (assets.potatoesDefect || assets.master_potato_defect) : (assets.potatoesHealthy || assets.master_potato_healthy);
        specimenTitle = isDefect ? 'Blighted Potato Tuber (Reject)' : 'Grade-A Golden Potato Tuber';
      } else if (effectiveType === 'peanut') {
        sprite = isDefect ? (assets.peanutsDefect || assets.master_peanut_defect) : (assets.peanutsHealthy || assets.master_peanut_healthy);
        specimenTitle = isDefect ? 'Damaged Peanut Pod (Reject)' : 'Prime Peanut Pod';
      } else if (effectiveType === 'nut') {
        sprite = isDefect ? (assets.nutsDefect || assets.master_nut_defect) : (assets.nutsHealthy || assets.master_nut_healthy);
        specimenTitle = isDefect ? 'Discolored Nut Kernel' : 'Golden Almond Kernel';
      } else if (effectiveType === 'plant') {
        sprite = isDefect ? assets.plantsDefect : assets.plantsHealthy;
        specimenTitle = isDefect ? 'Wilted Herbal Stem' : 'Fresh Herbal Sprig';
      } else {
        sprite = isDefect ? assets.seedsDefect : assets.seedsHealthy;
        specimenTitle = isDefect ? 'Foreign Weed Seeds' : 'Golden Flax Seeds';
      }

      // Specimen dimensions
      const drawW = it.w || 100;
      const drawH = it.h || 70;

      // Defect Divert Action: once past x: 430, plunge downward into reject chute
      if (isDefect && curX >= 430) {
        anyDefectAtDiverter = true;
        curY += Math.min(85, (curX - 430) * 1.3);
      }

      // Only draw if within viewport range
      if (curX >= -drawW && curX <= w + drawW) {
        // Step A: Contact Drop Shadow on blue belt
        ctx.save();
        ctx.translate(curX + 6, curY + 12);
        ctx.rotate(curRot * 0.3);
        ctx.fillStyle = 'rgba(1, 18, 38, 0.52)';
        ctx.beginPath();
        ctx.ellipse(0, 0, drawW * 0.44, drawH * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Step B: Specimen Sprite
        ctx.save();
        ctx.translate(curX, curY);
        ctx.rotate(curRot);
        let drawn = false;
        if (sprite && sprite.complete && sprite.naturalWidth > 0) {
          try {
            ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
            drawn = true;
          } catch (e) { }
        }
        if (!drawn) {
          drawOrganicFallback(ctx, effectiveType, isDefect, drawW, drawH);
        }
        ctx.restore();

        // Step C: Machine Vision Reticle in Optical Zone (x: 230 to 410)
        if (curX >= 220 && curX <= 415) {
          const bW = drawW + 16;
          const bH = drawH + 16;
          const bX = curX - bW / 2;
          const bY = curY - bH / 2;

          if (isDefect) {
            anyDefectActive = true;
            // Crimson machine vision reticle
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(bX, bY, bW, bH);
            ctx.setLineDash([]);

            // Precision corner brackets
            const cL = 9;
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(bX, bY + cL); ctx.lineTo(bX, bY); ctx.lineTo(bX + cL, bY);
            ctx.moveTo(bX + bW - cL, bY); ctx.lineTo(bX + bW, bY); ctx.lineTo(bX + bW, bY + cL);
            ctx.moveTo(bX, bY + bH - cL); ctx.lineTo(bX, bY + bH); ctx.lineTo(bX + cL, bY + bH);
            ctx.moveTo(bX + bW - cL, bY + bH); ctx.lineTo(bX + bW, bY + bH); ctx.lineTo(bX + bW, bY + bH - cL);
            ctx.stroke();

            // Center targeting crosshair
            ctx.beginPath();
            ctx.moveTo(curX - 4, curY); ctx.lineTo(curX + 4, curY);
            ctx.moveTo(curX, curY - 4); ctx.lineTo(curX, curY + 4);
            ctx.stroke();

            // Floating Machine Vision OSD
            ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1;
            ctx.fillRect(bX - 10, bY - 24, 150, 20);
            ctx.strokeRect(bX - 10, bY - 24, 150, 20);
            ctx.fillStyle = '#f87171';
            ctx.font = 'bold 8.5px monospace';
            ctx.fillText(`REJECT: G${grade} (${metrics})`, bX - 5, bY - 11);
          } else {
            // Emerald machine vision reticle
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(bX, bY, bW, bH);
            ctx.setLineDash([]);

            // Precision corner brackets
            const cL = 9;
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(bX, bY + cL); ctx.lineTo(bX, bY); ctx.lineTo(bX + cL, bY);
            ctx.moveTo(bX + bW - cL, bY); ctx.lineTo(bX + bW, bY); ctx.lineTo(bX + bW, bY + cL);
            ctx.moveTo(bX, bY + bH - cL); ctx.lineTo(bX, bY + bH); ctx.lineTo(bX + cL, bY + bH);
            ctx.moveTo(bX + bW - cL, bY + bH); ctx.lineTo(bX + bW, bY + bH); ctx.lineTo(bX + bW, bY + bH - cL);
            ctx.stroke();

            // Center targeting crosshair
            ctx.beginPath();
            ctx.moveTo(curX - 4, curY); ctx.lineTo(curX + 4, curY);
            ctx.moveTo(curX, curY - 4); ctx.lineTo(curX, curY + 4);
            ctx.stroke();

            // Floating Machine Vision OSD
            ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1;
            ctx.fillRect(bX - 10, bY - 24, 145, 20);
            ctx.strokeRect(bX - 10, bY - 24, 145, 20);
            ctx.fillStyle = '#34d399';
            ctx.font = 'bold 8.5px monospace';
            ctx.fillText(`PASS: G0 (${metrics})`, bX - 5, bY - 11);
          }
        }
      }
    }

    // 6. Pneumatic Diverter Actuator Piston Animation at x: 440
    if (anyDefectAtDiverter) {
      // Actuator body
      ctx.fillStyle = '#334155';
      ctx.fillRect(436, 210, 16, 35);
      // Fired pneumatic piston rod
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(442, 245, 4, 30);
      // Divert blast puff
      ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
      ctx.beginPath(); ctx.arc(444, 275, 14, 0, Math.PI * 2); ctx.fill();
    } else {
      // Retracted piston
      ctx.fillStyle = '#334155';
      ctx.fillRect(436, 210, 16, 35);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(442, 245, 4, 8);
    }

    // 7. Bottom PLC Sorter Status Bar (y: 442 to 480)
    ctx.fillStyle = 'rgba(10, 15, 26, 0.95)';
    ctx.fillRect(0, 442, w, 38);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 442); ctx.lineTo(w, 442); ctx.stroke();

    if (anyDefectAtDiverter) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('🚨 PLC SORTER: PNEUMATIC ACTUATOR FIRED — DEFECTIVE SPECIMEN REJECTED TO CHUTE', 16, 465);
    } else if (anyDefectActive) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('⚠️ PLC SORTER: ANOMALY IDENTIFIED IN OPTICAL GANTRY — TARGETING PNEUMATIC EJECTOR', 16, 465);
    } else {
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('✅ PLC SORTER: OPTICAL CLEARANCE VERIFIED — PASSING TO PRODUCTION BATCH', 16, 465);
    }

    syntheticAnimationId = requestAnimationFrame(drawHorizontalConveyor);
  }

  drawHorizontalConveyor();

  const hudTag = document.getElementById('hudLiveTag');
  if (hudTag) {
    hudTag.textContent = '● DEMO STREAM: OPTICAL SORTER (60 FPS)';
    hudTag.style.color = '#38bdf8';
  }
  const statusBadge = document.getElementById('aiLiveStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'OPTICAL FEED ACTIVE: Real industrial conveyor sorting line. Click "Capture & Run AI QA" to inspect live specimens';
    statusBadge.style.background = '#e0f2fe';
    statusBadge.style.color = '#0369a1';
  }
}

function renderAdjustedCanvas(source, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const adj = window.camAdjustments || {};
  const bright = 100 + ((adj.brightness || 0) * 20);
  const cont = 100 + ((adj.contrast || 0) * 20);
  const sat = 100 + ((adj.saturation || 0) * 40);
  const zoom = Math.max(1, Math.min(2.5, adj.zoom || 1));

  ctx.save();
  ctx.filter = `brightness(${bright}%) contrast(${cont}%) saturate(${sat}%)`;
  if (adj.hmirror || adj.vflip) {
    ctx.translate(adj.hmirror ? w : 0, adj.vflip ? h : 0);
    ctx.scale(adj.hmirror ? -1 : 1, adj.vflip ? -1 : 1);
  }
  const sw = w / zoom;
  const sh = h / zoom;
  const sx = (w - sw) / 2;
  const sy = (h - sh) / 2;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  ctx.restore();
  return c.toDataURL('image/jpeg', 0.97);
}

function grabFrameFromLiveView() {
  // 1. Hardware Webcam / USB camera mode
  if (currentStreamMode === 'webcam') {
    const webcamVideo = document.getElementById('webcamFeed');
    if (webcamVideo && webcamVideo.videoWidth > 0) {
      try {
        return renderAdjustedCanvas(webcamVideo, webcamVideo.videoWidth || 640, webcamVideo.videoHeight || 480);
      } catch (e) {
        console.warn('Webcam frame grab notice:', e);
      }
    }
  }

  // 2. Ultra-Low Latency Canvas Streamer or Synthetic Simulation mode
  const canvas = document.getElementById('liveStreamCanvas');
  if (canvas && canvas.style.display !== 'none' && canvas.width > 0) {
    try {
      return renderAdjustedCanvas(canvas, canvas.width, canvas.height);
    } catch (e) {
      console.warn('Canvas frame grab notice:', e);
    }
  }

  // 3. Fallback: Native Image mode (Direct or Proxy Stream)
  const streamImg = document.getElementById('liveStreamFeed');
  // Continuous MJPEG stream in browsers always has complete === false. Check naturalWidth > 0 only.
  if (streamImg && streamImg.style.display !== 'none' && streamImg.naturalWidth > 0) {
    try {
      return renderAdjustedCanvas(streamImg, streamImg.naturalWidth || 640, streamImg.naturalHeight || 480);
    } catch (e) {
      return null;
    }
  }

  return null;
}

function prependImageCardToGallery(img) {
  const grid = document.getElementById('cameraGrid');
  if (!grid || !img) return;

  if (grid.innerHTML.includes('No camera images captured yet')) {
    grid.innerHTML = '';
  }

  if (!window.currentCameraEntries) window.currentCameraEntries = [];
  window.currentCameraEntries.unshift(img);
  if (!window.allCameraReadings) window.allCameraReadings = [];
  window.allCameraReadings.unshift(img);

  const monitoringPoints = (window.monitoringPoints || []);
  const mpName = monitoringPoints.find((mp) => mp.id === img.monitoringPointId)?.name || img.parameter || 'Conveyor Camera';
  const imageUrl = resolveImageUrl(img.value || img.imagePath);
  const analysis = img.imageAnalysis || {};
  const ai = analysis.ai || {};
  const rawMatClass = analysis.rawMaterialClass || ai.raw_material_class || img.parameter || 'Raw Material';
  const isForeign = rawMatClass.toLowerCase().includes('foreign') || (img.defectTags && img.defectTags.toLowerCase().includes('foreign')) || (analysis.detectedDefect && analysis.detectedDefect.toLowerCase().includes('foreign'));
  const defectPercent = typeof analysis.defectPercent === 'number' ? analysis.defectPercent : (typeof ai.defect_percentage === 'number' ? ai.defect_percentage : (isForeign ? 100 : 0));
  const isAnomaly = isForeign || (typeof defectPercent === 'number' && defectPercent > 1.0) || analysis.isDefective || (img.defectTags && !img.defectTags.toLowerCase().includes('clean') && !img.defectTags.toLowerCase().includes('verified normal') && !img.defectTags.toLowerCase().includes('approved'));
  const badgeColor = isAnomaly ? '#ef4444' : '#10b981';
  const badgeBg = isAnomaly ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)';

  const cardHtml = `
    <div class="camera-card" style="position:relative; border-radius:12px; overflow:hidden; background:#0f172a; border:1px solid ${isAnomaly ? '#ef4444' : '#334155'}; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05); display:flex; flex-direction:column; transition: transform 0.2s, box-shadow 0.2s;" onmouseover="this.style.transform='scale(1.02)'; this.style.boxShadow='0 20px 25px -5px rgba(0,0,0,0.2)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 10px 15px -3px rgba(0,0,0,0.1)';">
      <div style="position:relative; width:100%; height:240px; overflow:hidden; background:#000; cursor:pointer;" onclick="openLiveView('${img.id}', '${mpName}')">
        <img 
          src="${imageUrl}" 
          alt="${mpName}" 
          style="width:100%;height:100%;object-fit:cover; opacity:0.95; filter: contrast(1.08) brightness(1.05);" 
          onerror="this.onerror=null; this.src='data:image/svg+xml,%3Csvg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'300\\' height=\\'240\\' viewBox=\\'0 0 300 240\\'%3E%3Crect width=\\'300\\' height=\\'240\\' fill=\\'%23000\\'/%3E%3Ctext x=\\'50%25\\' y=\\'50%25\\' dominant-baseline=\\'middle\\' text-anchor=\\'middle\\' font-family=\\'monospace\\' font-size=\\'14\\' fill=\\'%23ef4444\\'%3EIMAGE PENDING%3C/text%3E%3C/svg%3E';"
        />
        <div style="position:absolute; top:12px; left:12px; display:flex; align-items:center; gap:6px; background:rgba(0,0,0,0.7); padding:4px 10px; border-radius:6px; border: 1px solid rgba(255,255,255,0.1);">
          <div style="width:8px; height:8px; background:${badgeColor}; border-radius:50%; animation: cameraBlink 1.5s infinite;"></div>
          <span style="color:${badgeColor}; font-size:0.75rem; font-weight:700; letter-spacing:1px; font-family:monospace;">${isAnomaly ? 'DEFECT' : 'PASS'}</span>
        </div>
        <div style="position:absolute; top:12px; right:12px; background:${badgeBg}; border: 1px solid ${badgeColor}; padding:4px 10px; border-radius:6px; color:${badgeColor}; font-size:0.7rem; font-weight:600; font-family:monospace; display:flex; align-items:center; gap:4px; max-width:65%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10H12V2z"/><path d="M12 12 2.1 12"/></svg>
          ${img.defectTags || (isAnomaly ? 'ANOMALY DETECTED' : 'CLEAN SPECIMEN')}
        </div>
        <div style="position:absolute; bottom:12px; left:12px; background:rgba(0,0,0,0.75); padding:4px 10px; border-radius:6px; color:#38bdf8; font-size:0.75rem; font-family:monospace; border: 1px solid rgba(56,189,248,0.3);">
          ${isForeign ? '⚠️ ' : '🌿 '} ${rawMatClass.toUpperCase()}
        </div>
        <div class="camera-time-tag" style="position:absolute; bottom:12px; right:12px; background:rgba(0,0,0,0.7); padding:4px 10px; border-radius:6px; color:#94a3b8; font-size:0.75rem; font-family:monospace; border: 1px solid rgba(255,255,255,0.1);">
          T-0s
        </div>
      </div>
      <div style="padding:16px; display:flex; justify-content:space-between; align-items:center; background:#1e293b; border-top:1px solid #334155;">
        <div style="display:flex; flex-direction:column; gap:4px; max-width:65%;">
          <strong style="color:#f8fafc; font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${rawMatClass}</strong>
          <div style="display:flex; align-items:center; gap:6px;">
            <div style="width:6px; height:6px; border-radius:50%; background:${badgeColor};"></div>
            <span style="color:#94a3b8; font-size:0.8rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${isAnomaly ? `${img.defectTags || 'Anomaly'} (${defectPercent}%)` : (img.defectTags || 'Pure Specimen')}
            </span>
          </div>
        </div>
        <button class="button button--primary" style="padding:8px 20px; font-size:0.85rem; border-radius:6px; background:#3b82f6; color:white; border:none; cursor:pointer;" onclick="openLiveView('${img.id}', '${mpName}')">Expand</button>
      </div>
    </div>
  `;

  grid.insertAdjacentHTML('afterbegin', cardHtml);

  while (grid.children.length > 50) {
    grid.removeChild(grid.lastElementChild);
  }

  const lastUpdatedEl = document.getElementById('cameraLastUpdated');
  if (lastUpdatedEl) {
    lastUpdatedEl.textContent = `Last checked: ${new Date().toLocaleTimeString()} (Active 1s Auto-Capture)`;
  }
}

let _lastGalleryRefreshTime = 0;

let isAutoCaptureActive = false;
let autoCaptureTimeoutId = null;

function toggleAutoCapture(forceState) {
  const btn = document.getElementById('btnAutoCapture');
  const shouldStart = (forceState !== undefined) ? forceState : !isAutoCaptureActive;

  if (!shouldStart) {
    isAutoCaptureActive = false;
    if (autoCaptureTimeoutId) {
      clearTimeout(autoCaptureTimeoutId);
      autoCaptureTimeoutId = null;
    }
    if (autoCaptureTimer) {
      clearInterval(autoCaptureTimer);
      autoCaptureTimer = null;
    }
    if (btn) {
      btn.style.background = 'rgba(15,23,42,0.85)';
      btn.style.color = '#38bdf8';
      btn.style.borderColor = '#0284c7';
      btn.innerHTML = '⏱️ Auto-Capture: OFF';
    }
  } else {
    isAutoCaptureActive = true;
    if (autoCaptureTimeoutId) {
      clearTimeout(autoCaptureTimeoutId);
      autoCaptureTimeoutId = null;
    }
    if (autoCaptureTimer) {
      clearInterval(autoCaptureTimer);
      autoCaptureTimer = null;
    }
    if (btn) {
      btn.style.background = '#059669';
      btn.style.color = '#ffffff';
      btn.style.borderColor = '#10b981';
      btn.innerHTML = '⏱️ Auto-Capture: ON (1s) <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#ffffff;animation:cameraBlink 1s infinite;margin-left:4px;"></span>';
    }
    runAutoCaptureLoop();
  }
}

async function runAutoCaptureLoop() {
  if (!isAutoCaptureActive) return;
  const cycleStart = Date.now();
  try {
    await triggerInstantAiInspection();
  } catch (err) {
    console.warn('Auto capture cycle warning:', err);
  }
  if (!isAutoCaptureActive) return;
  const elapsed = Date.now() - cycleStart;
  // Precise 1-second cadence (1000ms minus request duration, min 50ms)
  const nextDelay = Math.max(50, 1000 - elapsed);
  autoCaptureTimeoutId = setTimeout(runAutoCaptureLoop, nextDelay);
}

async function triggerInstantAiInspection() {
  if (isCapturingFrame) return; // Prevent concurrent requests
  isCapturingFrame = true;

  const badge = document.getElementById('aiLiveStatusBadge');
  const detail = document.getElementById('aiLiveAnalysisDetail');
  const btn = document.getElementById('btnInstantCapture');

  if (badge && !isAutoCaptureActive) {
    badge.textContent = 'EXTRACTING LIVE SPECIMEN & RUNNING AI QA...';
    badge.style.background = '#fef3c7';
    badge.style.color = '#b45309';
  }
  if (btn && !isAutoCaptureActive) btn.disabled = true;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const streamInput = document.getElementById('streamUrlInput');
    const streamUrl = normalizeStreamUrl(streamInput ? streamInput.value : '');

    // Grab frame from on-screen view if available (zero hardware socket load)
    let localFrame = grabFrameFromLiveView();

    // If canvas was tainted or empty in direct stream mode, fetch latest frame from proxy
    if (!localFrame && (currentStreamMode === 'direct' || currentStreamMode === 'proxy')) {
      try {
        const fRes = await fetch(`${BACKEND_URL}/api/esp32-cam/latest-frame?url=${encodeURIComponent(streamUrl)}`);
        if (fRes.ok) {
          const blob = await fRes.blob();
          localFrame = await new Promise((res) => {
            const reader = new FileReader();
            reader.onloadend = () => res(reader.result);
            reader.onerror = () => res(null);
            reader.readAsDataURL(blob);
          });
        }
      } catch (e) { }
    }

    const payload = localFrame ? { imageBase64: localFrame } : {};

    const matSel = document.getElementById('rawMaterialSelector');
    const materialType = matSel ? matSel.value : 'auto';

    const response = await fetch(BACKEND_URL + '/api/esp32-cam/capture-live-frame?streamUrl=' + encodeURIComponent(streamUrl) + '&materialType=' + encodeURIComponent(materialType), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    const data = await response.json();

    if (data.success) {
      const isDef = data.severity && data.severity !== 'Normal' && data.severity !== 'Healthy' && !String(data.detectedDefect || '').toLowerCase().includes('clean') && !String(data.detectedDefect || '').toLowerCase().includes('approved') && !String(data.detectedDefect || '').toLowerCase().includes('standby');
      const rawMat = data.rawMaterialClass || 'Raw Material';
      if (badge) {
        badge.textContent = isDef ? (`${rawMat.toUpperCase()} DEFECT: ${data.detectedDefect} (${data.defectPercent}% Area)`) : `QUALITY PASS: ${data.detectedDefect || 'Verified Specimen'}`;
        badge.style.background = isDef ? '#fee2e2' : '#dcfce7';
        badge.style.color = isDef ? '#b91c1c' : '#15803d';
      }
      if (detail) {
        const ind = data.indices || {};
        detail.innerHTML = `<strong>${rawMat}</strong> | ID: <code>${data.recordId}</code> | VARI: <code>${ind.vari ?? '--'}</code> | GLI: <code>${ind.gli ?? '--'}</code> | ExG: <code>${ind.exg ?? '--'}</code> | TGI: <code>${ind.tgi ?? '--'}</code> | <span style="color:${isDef ? '#ef4444' : '#10b981'};font-weight:600;">${data.conveyorAction || 'PLC Synced'}</span>`;
      }

      // Prepend image card directly to gallery so user visually sees capture every 1s
      if (data.record) {
        prependImageCardToGallery(data.record);
      } else {
        loadLatestImages();
      }
    } else {
      throw new Error(data.error || 'Failed to capture live frame');
    }
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn('Capture notice:', err.message || err);
    if (badge && !isAutoCaptureActive) {
      const isTimeout = err.name === 'AbortError';
      badge.textContent = isTimeout ? 'CAMERA STANDBY: Stream busy. Using fallback specimen.' : ('CAPTURE: ' + (err.message || 'Stream syncing'));
      badge.style.background = '#fee2e2';
      badge.style.color = '#b91c1c';
      setTimeout(() => {
        if (badge && !isCapturingFrame) {
          badge.textContent = 'READY (Click "Capture & Run AI QA")';
          badge.style.background = '#e0f2fe';
          badge.style.color = '#0369a1';
        }
      }, 2500);
    }
  } finally {
    isCapturingFrame = false;
    if (btn) btn.disabled = false;
  }
}

function toggleFullscreenStream() {
  const container = document.getElementById('liveStreamFeed')?.parentElement;
  if (!container) return;
  if (!document.fullscreenElement) {
    container.requestFullscreen().catch(() => { });
  } else {
    document.exitFullscreen().catch(() => { });
  }
}

function initLiveCameraPage() {
  // Inject CCTV animations
  if (!document.getElementById('cameraAnimations')) {
    const style = document.createElement('style');
    style.id = 'cameraAnimations';
    style.innerHTML = `
      @keyframes cameraBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
    `;
    document.head.appendChild(style);
  }

  initLiveStreamEngine();
  loadLatestImages();
  loadTrainingProfile('leaves');

  // Auto-start continuous 1-second auto-capture on page load
  setTimeout(() => {
    toggleAutoCapture(true);
  }, 800);

  const rawMatSel = document.getElementById('rawMaterialSelector');
  if (rawMatSel) {
    rawMatSel.addEventListener('change', () => {
      const val = rawMatSel.value;
      if (val && val !== 'auto') loadTrainingProfile(val);
    });
  }

  const filterSelect = document.getElementById('cameraMonitoringPointFilter');
  if (filterSelect) {
    filterSelect.addEventListener('change', loadLatestImages);
  }

  if (cameraRefreshInterval) clearInterval(cameraRefreshInterval);
  cameraRefreshInterval = setInterval(loadLatestImages, 6000);
}

if (document.getElementById('cameraGrid')) {
  initLiveCameraPage();
} else {
  document.addEventListener('DOMContentLoaded', initLiveCameraPage);
}

let currentOriginalUrl = '';
let currentHighlightedUrl = '';

function switchSpecimenView(view) {
  const imgEl = document.getElementById('specimenActiveImage');
  const btnOrig = document.getElementById('specimenTabOriginal');
  const btnHeat = document.getElementById('specimenTabHeatmap');
  const label = document.getElementById('specimenViewLabel');
  const dLink = document.getElementById('specimenDownloadLink');
  const tLink = document.getElementById('specimenTabLink');

  if (view === 'heatmap' && currentHighlightedUrl) {
    if (imgEl) imgEl.src = currentHighlightedUrl;
    if (btnOrig) { btnOrig.style.background = 'transparent'; btnOrig.style.color = '#94a3b8'; }
    if (btnHeat) { btnHeat.style.background = '#2563eb'; btnHeat.style.color = '#fff'; }
    if (label) label.textContent = 'Displaying: AI Anomaly Heatmap (Pixel Anomaly Map)';
    if (dLink) dLink.href = currentHighlightedUrl;
    if (tLink) tLink.href = currentHighlightedUrl;
  } else {
    if (imgEl) imgEl.src = currentOriginalUrl;
    if (btnOrig) { btnOrig.style.background = '#2563eb'; btnOrig.style.color = '#fff'; }
    if (btnHeat) { btnHeat.style.background = 'transparent'; btnHeat.style.color = '#94a3b8'; }
    if (label) label.textContent = 'Displaying: Raw Capture';
    if (dLink) dLink.href = currentOriginalUrl;
    if (tLink) tLink.href = currentOriginalUrl;
  }
}
window.switchSpecimenView = switchSpecimenView;

async function openLiveView(recordId, mpName) {
  closeLiveView();

  let record = (window.currentCameraEntries || []).find((r) => r.id === recordId) ||
    (window.allCameraReadings || []).find((r) => r.id === recordId || r.monitoringPointId === recordId);

  if (!record) {
    try {
      const res = await fetch(`${BACKEND_URL}/api/state`);
      const state = await res.json();
      const readings = (state.analyticalData || []).filter((item) => item.dataType === 'image' || (item.value && item.value.includes('/uploads/')));
      record = readings.find((r) => r.id === recordId || r.monitoringPointId === recordId) || readings[0];
    } catch (e) {
      console.warn('Could not fetch record state:', e);
    }
  }

  if (!record) {
    alert('No inspection image record found.');
    return;
  }

  const analysis = record.imageAnalysis || {};
  const ai = analysis.ai || {};

  const rawMatClass = analysis.rawMaterialClass || ai.raw_material_class || record.parameter || 'Botanical Raw Material';
  const isForeign = rawMatClass.toLowerCase().includes('foreign') || (record.defectTags && record.defectTags.toLowerCase().includes('foreign')) || (analysis.detectedDefect && analysis.detectedDefect.toLowerCase().includes('foreign'));

  let defectPercent = typeof analysis.defectPercent === 'number'
    ? analysis.defectPercent
    : (typeof ai.defect_percentage === 'number' ? ai.defect_percentage : (isForeign ? 100 : 0));

  if (isForeign && defectPercent === 0) defectPercent = 100;

  const isDefective = typeof analysis.isDefective === 'boolean'
    ? analysis.isDefective
    : (isForeign || (defectPercent >= 15.0));

  let detectedDefect = analysis.detectedDefect || ai.detected_defect || record.defectTags || analysis.condition || (isDefective ? 'Anomaly Detected' : 'Verified Normal (Clean)');
  if (isForeign && !detectedDefect.toLowerCase().includes('foreign')) {
    detectedDefect = 'Physical Foreign Contaminant (Extraneous Plastic / Electronic / Metal Object)';
  }

  // Derive Horsfall-Barratt and Severity Tier consistently to prevent contradictions
  let hbGrade = analysis.hbGrade || ai.hb_grade;
  let severityTier = analysis.severityTier || ai.severity_tier;
  let conveyorAction = analysis.conveyorAction || (ai && ai.conveyor_action);

  if (isForeign) {
    hbGrade = 'Grade 5 (> 25.0% · Physical Contaminant Reject)';
    severityTier = 'Critical';
    conveyorAction = '🚨 Divert to Rework/Reject Bin (Reject)';
  } else if (defectPercent > 25.0) {
    hbGrade = hbGrade || 'Grade 5 (> 25.0% · Total Necrosis - Reject)';
    severityTier = 'Critical';
    conveyorAction = conveyorAction || '🚨 Divert to Rework/Reject Bin (Reject)';
  } else if (defectPercent > 12.0) {
    hbGrade = hbGrade || 'Grade 4 (12.0 - 25.0% · Severe Necrosis - Reject)';
    severityTier = 'Severe';
    conveyorAction = conveyorAction || '🚨 Divert to Rework/Reject Bin (Reject)';
  } else if (defectPercent > 6.0) {
    hbGrade = hbGrade || 'Grade 3 (6.0 - 12.0% · Moderate Infection - Alert)';
    severityTier = 'Moderate';
    conveyorAction = conveyorAction || '⚠️ Divert to Inspection Bin';
  } else if (defectPercent > 3.0) {
    hbGrade = hbGrade || 'Grade 2 (3.0 - 6.0% · Light Infection)';
    severityTier = 'Low';
    conveyorAction = conveyorAction || '⚠️ Review at Sorter Station';
  } else if (defectPercent > 1.0) {
    hbGrade = hbGrade || 'Grade 1 (1.0 - 3.0% · Trace Infection)';
    severityTier = 'Trace';
    conveyorAction = conveyorAction || '⚠️ Review at Sorter Station';
  } else {
    hbGrade = hbGrade || 'Grade 0 (< 1% · Prime)';
    severityTier = 'Healthy';
    conveyorAction = conveyorAction || '✅ Cleared for Next Station (Pass)';
  }

  const indices = analysis.indices || {
    vari: analysis.meanVari ?? ai.vari_index,
    gli: analysis.meanGli ?? ai.gli_index,
    exg: analysis.meanExg ?? ai.exg_index,
    tgi: analysis.meanTgi ?? ai.tgi_index,
    cive: analysis.meanCive ?? ai.cive_index,
    bni: analysis.meanBni ?? ai.bni_index
  };
  const breakdown = analysis.anomalyBreakdown || ai.anomaly_breakdown || {};
  const darkSpots = breakdown.darkSpots ?? breakdown.rotSpots ?? breakdown.rotCount ?? 0;
  const foreignObjects = breakdown.foreignObjects ?? 0;
  const brightSpots = breakdown.brightSpots ?? breakdown.brokenCount ?? 0;

  const rawOriginalPath = record.value || record.imagePath;
  currentOriginalUrl = resolveImageUrl(rawOriginalPath);
  const rawHighlightedPath = analysis.highlightedImageUrl || ai.pixel_anomaly_map || (rawOriginalPath ? rawOriginalPath.replace(/\.jpg$/, '_highlighted.jpg') : '');
  currentHighlightedUrl = rawHighlightedPath ? resolveImageUrl(rawHighlightedPath) : '';

  const badgeColor = isDefective ? '#ef4444' : '#10b981';
  const badgeBg = isDefective ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)';
  const badgeBorder = isDefective ? '#ef4444' : '#10b981';

  const modal = document.createElement('div');
  modal.id = 'liveViewModal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.85); backdrop-filter:blur(8px); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; font-family:system-ui, -apple-system, sans-serif;';

  modal.innerHTML = `
    <div style="background:#0f172a; border:1px solid #334155; border-radius:14px; width:100%; max-width:1100px; max-height:94vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 25px 50px -12px rgba(0,0,0,0.7);">
      
      <!-- Modal Header -->
      <div style="padding:16px 22px; background:#1e293b; border-bottom:1px solid #334155; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="width:38px; height:38px; border-radius:8px; background:#334155; display:flex; align-items:center; justify-content:center; font-size:1.3rem;">🔬</div>
          <div>
            <h3 style="margin:0; color:#f8fafc; font-size:1.1rem; font-weight:700;">${rawMatClass} &bull; Anomaly Inspector</h3>
            <p style="margin:2px 0 0; color:#94a3b8; font-size:0.8rem; font-family:monospace;">ID: ${record.id} &bull; ${hbGrade}</p>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:12px;">
          <span style="background:${badgeBg}; color:${badgeColor}; border:1px solid ${badgeBorder}; padding:6px 14px; border-radius:6px; font-size:0.82rem; font-weight:700; font-family:monospace; display:inline-flex; align-items:center; gap:6px;">
            <span style="width:8px; height:8px; border-radius:50%; background:${badgeColor};"></span>
            ${isDefective ? `DEFECT (${defectPercent}% Area)` : 'VERIFIED NORMAL (PASS)'}
          </span>
          <button onclick="closeLiveView()" style="background:#334155; border:none; color:#f8fafc; width:34px; height:34px; border-radius:8px; cursor:pointer; font-size:1.2rem; display:flex; align-items:center; justify-content:center; transition:background 0.2s;" onmouseover="this.style.background='#475569'" onmouseout="this.style.background='#334155'">&times;</button>
        </div>
      </div>

      <!-- Modal Body (Two-Column Layout) -->
      <div style="display:grid; grid-template-columns: minmax(0, 1.3fr) minmax(320px, 1fr); gap:20px; padding:20px; overflow-y:auto; flex:1;">
        
        <!-- Left: Image Viewer & Mode Switcher -->
        <div style="display:flex; flex-direction:column; gap:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            ${currentHighlightedUrl ? `
            <div style="display:flex; gap:6px; background:#1e293b; padding:4px; border-radius:8px; border:1px solid #334155; flex-wrap:wrap;">
              <button id="specimenTabHeatmap" onclick="switchSpecimenView('heatmap')" style="background:#2563eb; color:#fff; border:none; padding:6px 12px; border-radius:6px; font-size:0.8rem; font-weight:600; cursor:pointer; transition:all 0.15s;">
                🎯 AI Region-Bound Analysis
              </button>
              <button id="specimenTabOriginal" onclick="switchSpecimenView('original')" style="background:transparent; color:#94a3b8; border:none; padding:6px 12px; border-radius:6px; font-size:0.8rem; font-weight:600; cursor:pointer; transition:all 0.15s;">
                📸 Original Specimen
              </button>
              <button id="specimenTabHd" onclick="enhanceSpecimenToFullHd('${record.id}', '${rawOriginalPath}')" style="background:linear-gradient(135deg, #059669 0%, #10b981 100%); color:#fff; border:none; padding:6px 12px; border-radius:6px; font-size:0.8rem; font-weight:700; cursor:pointer; transition:all 0.15s; box-shadow:0 2px 8px rgba(16,185,129,0.3);">
                ✨ Enhance to Full HD
              </button>
            </div>
            ` : `
            <div style="display:flex; gap:8px; align-items:center;">
              <div style="color:#cbd5e1; font-size:0.85rem; font-weight:600;">Original Specimen Capture</div>
              <button id="specimenTabHd" onclick="enhanceSpecimenToFullHd('${record.id}', '${rawOriginalPath}')" style="background:linear-gradient(135deg, #059669 0%, #10b981 100%); color:#fff; border:none; padding:5px 12px; border-radius:6px; font-size:0.78rem; font-weight:700; cursor:pointer;">
                ✨ Enhance to Full HD
              </button>
            </div>
            `}
            <span id="specimenViewLabel" style="color:#64748b; font-size:0.78rem; font-family:monospace;">Displaying: ${currentHighlightedUrl ? 'AI Region-Bound Analysis' : 'Raw Capture'}</span>
          </div>

          <!-- Image Display Stage -->
          <div style="position:relative; width:100%; height:440px; background:#020617; border-radius:10px; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid #334155;">
            <img id="specimenActiveImage" src="${currentHighlightedUrl || currentOriginalUrl}" alt="Specimen Inspection" style="max-width:100%; max-height:100%; object-fit:contain;" />
          </div>

          <!-- Quick Actions & Metadata -->
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; color:#64748b; padding-top:4px;">
            <span>Conveyor Vision: ESP32-CAM OV2640</span>
            <div style="display:flex; gap:14px;">
              <a id="specimenDownloadLink" href="${currentHighlightedUrl || currentOriginalUrl}" download="specimen-${record.id}.jpg" target="_blank" style="color:#38bdf8; text-decoration:none; font-weight:600; display:flex; align-items:center; gap:4px;">
                📥 Download
              </a>
              <a id="specimenTabLink" href="${currentHighlightedUrl || currentOriginalUrl}" target="_blank" style="color:#38bdf8; text-decoration:none; font-weight:600; display:flex; align-items:center; gap:4px;">
                ↗ Full View
              </a>
            </div>
          </div>
        </div>

        <!-- Right: AI Inspection Diagnostics Panel -->
        <div style="display:flex; flex-direction:column; gap:12px; background:#1e293b; padding:18px; border-radius:10px; border:1px solid #334155;">
          <h4 style="margin:0; color:#f8fafc; font-size:0.95rem; font-weight:700; border-bottom:1px solid #334155; padding-bottom:8px;">AI Raw Material Diagnostics</h4>
          
          <!-- Defect Classification -->
          <div style="background:#0f172a; padding:12px; border-radius:8px; border:1px solid #334155;">
            <div style="color:#94a3b8; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.5px; font-weight:600;">Defect Diagnosis</div>
            <div style="color:${isDefective ? '#f87171' : '#34d399'}; font-size:1.05rem; font-weight:700; margin-top:4px;">
              ${detectedDefect}
            </div>
            <div style="color:#64748b; font-size:0.75rem; margin-top:4px; font-family:monospace;">
              Material Class: <span style="color:#38bdf8;">${rawMatClass}</span>
            </div>
          </div>

          <!-- Multi-Specimen Inspection Breakdown (if available) -->
          ${analysis.specimens && analysis.specimens.length > 0 ? `
          <div style="background:#0f172a; padding:12px; border-radius:8px; border:1px solid #334155;">
            <div style="color:#94a3b8; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.5px; font-weight:600; margin-bottom:8px;">
              🎯 Multi-Specimen Sorter Breakdown (${analysis.specimens.length} Detected)
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${analysis.specimens.map(s => `
                <div style="display:flex; justify-content:space-between; align-items:center; background:#1e293b; padding:8px 10px; border-radius:6px; border-left:4px solid ${s.is_defective ? '#ef4444' : '#10b981'};">
                  <div>
                    <span style="color:#f8fafc; font-size:0.84rem; font-weight:700;">${s.is_defective ? '🔴' : '🟢'} #${s.id} ${s.class || 'Specimen'}</span>
                    <span style="color:#94a3b8; font-size:0.76rem; margin-left:6px;">${s.defect_type || (s.status === 'DEFECT' ? 'Defect Detected' : 'Verified Clean')}</span>
                  </div>
                  <span style="color:${s.is_defective ? '#f87171' : '#34d399'}; font-size:0.8rem; font-family:monospace; font-weight:700;">
                    ${s.is_defective ? `${s.defect_percent}% (Reject)` : 'Quality Pass'}
                  </span>
                </div>
              `).join('')}
            </div>
          </div>
          ` : ''}

          <!-- Multi-Index Chromatic Formula Matrix -->
          <div style="background:#0f172a; padding:12px; border-radius:8px; border:1px solid #334155;">
            <div style="color:#94a3b8; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.5px; font-weight:600; margin-bottom:8px;">
              📐 Scientific Chromatic Formulas
            </div>
            <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; font-family:monospace;">
              <div style="background:#1e293b; padding:6px 8px; border-radius:6px; border:1px solid #334155;">
                <div style="color:#94a3b8; font-size:0.68rem;">VARI</div>
                <div style="color:#38bdf8; font-weight:700; font-size:0.92rem;">${indices.vari !== undefined ? indices.vari : '--'}</div>
              </div>
              <div style="background:#1e293b; padding:6px 8px; border-radius:6px; border:1px solid #334155;">
                <div style="color:#94a3b8; font-size:0.68rem;">GLI</div>
                <div style="color:#34d399; font-weight:700; font-size:0.92rem;">${indices.gli !== undefined ? indices.gli : '--'}</div>
              </div>
              <div style="background:#1e293b; padding:6px 8px; border-radius:6px; border:1px solid #334155;">
                <div style="color:#94a3b8; font-size:0.68rem;">ExG</div>
                <div style="color:#a78bfa; font-weight:700; font-size:0.92rem;">${indices.exg !== undefined ? indices.exg : '--'}</div>
              </div>
              <div style="background:#1e293b; padding:6px 8px; border-radius:6px; border:1px solid #334155;">
                <div style="color:#94a3b8; font-size:0.68rem;">TGI</div>
                <div style="color:#fbbf24; font-weight:700; font-size:0.92rem;">${indices.tgi !== undefined ? indices.tgi : '--'}</div>
              </div>
              <div style="background:#1e293b; padding:6px 8px; border-radius:6px; border:1px solid #334155;">
                <div style="color:#94a3b8; font-size:0.68rem;">ExR (Rust)</div>
                <div style="color:#f87171; font-weight:700; font-size:0.92rem;">${indices.exr !== undefined ? indices.exr : (analysis.meanExr ?? '--')}</div>
              </div>
              <div style="background:#1e293b; padding:6px 8px; border-radius:6px; border:1px solid #334155;">
                <div style="color:#94a3b8; font-size:0.68rem;">BNI (Brown)</div>
                <div style="color:#fdba74; font-weight:700; font-size:0.92rem;">${indices.bni !== undefined ? indices.bni : (analysis.meanBni ?? '--')}</div>
              </div>
            </div>
          </div>

          <!-- Metrics 2x Grid -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div style="background:#0f172a; padding:10px 12px; border-radius:8px; border:1px solid #334155;">
              <div style="color:#94a3b8; font-size:0.72rem; text-transform:uppercase; font-weight:600;">Defect Area</div>
              <div style="color:#f8fafc; font-size:1.1rem; font-weight:700; margin-top:2px;">${defectPercent}%</div>
            </div>
            <div style="background:#0f172a; padding:10px 12px; border-radius:8px; border:1px solid #334155;">
              <div style="color:#94a3b8; font-size:0.72rem; text-transform:uppercase; font-weight:600;">Severity Tier</div>
              <div style="color:${isDefective ? '#fbbf24' : '#34d399'}; font-size:1.1rem; font-weight:700; margin-top:2px;">${severityTier}</div>
            </div>
          </div>

          <!-- Phytopathological Rating -->
          <div style="background:#0f172a; padding:10px 12px; border-radius:8px; border:1px solid #334155;">
            <div style="color:#94a3b8; font-size:0.72rem; text-transform:uppercase; font-weight:600;">Phytopathological Standard (Horsfall-Barratt)</div>
            <div style="color:#e2e8f0; font-size:0.85rem; font-weight:600; margin-top:2px; font-family:monospace;">${hbGrade}</div>
          </div>

          <!-- Conveyor Sorter Decision -->
          <div style="background:#0f172a; padding:12px; border-radius:8px; border:1px solid #334155;">
            <div style="color:#94a3b8; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.5px; font-weight:600;">Conveyor PLC Sorter Action</div>
            <div style="color:${isDefective ? '#ef4444' : '#10b981'}; font-size:0.88rem; font-weight:600; margin-top:4px; display:flex; align-items:center; gap:6px;">
              ${analysis.conveyorAction || (isDefective ? '🚨 Divert to Rework/Reject Bin (Reject)' : '✅ Cleared for Next Station (Pass)')}
            </div>
          </div>

          <!-- Ingestion Timestamp -->
          <div style="font-size:0.75rem; color:#64748b; font-family:monospace;">
            Captured: ${new Date(record.receivedAt || record.deviceTimestamp || Date.now()).toLocaleString()}
          </div>

          <!-- Bottom Close Button -->
          <div style="margin-top:auto; padding-top:6px;">
            <button onclick="closeLiveView()" style="width:100%; padding:10px; background:#334155; color:#f8fafc; border:none; border-radius:6px; font-weight:600; font-size:0.88rem; cursor:pointer; transition:background 0.2s;" onmouseover="this.style.background='#475569'" onmouseout="this.style.background='#334155'">
              Close Inspector
            </button>
          </div>
        </div>

      </div>
    </div>
  `;

  document.body.appendChild(modal);
}

function closeLiveView() {
  const modal = document.getElementById('liveViewModal');
  if (modal) modal.remove();
}

// ==========================================
// AI MODEL TRAINING & CALIBRATION ENGINE
// ==========================================
let currentTrainingMaterial = 'leaves';
let healthyBase64Data = null;
let defectBase64Data = null;

function openAiTrainingModal() {
  const modal = document.getElementById('aiTrainingModalOverlay');
  if (modal) modal.style.display = 'flex';
  const sel = document.getElementById('rawMaterialSelector');
  if (sel && sel.value && sel.value !== 'auto') {
    currentTrainingMaterial = sel.value;
  }
  switchTrainingMaterial(currentTrainingMaterial);
}

function closeAiTrainingModal() {
  const modal = document.getElementById('aiTrainingModalOverlay');
  if (modal) modal.style.display = 'none';
}

function switchTrainingMaterial(mat) {
  currentTrainingMaterial = mat;
  ['leaves', 'nuts', 'seeds', 'plants'].forEach(m => {
    const id = 'trainTab' + m.charAt(0).toUpperCase() + m.slice(1);
    const btn = document.getElementById(id);
    if (btn) {
      if (m === mat) {
        btn.style.background = '#7c3aed';
        btn.style.color = '#ffffff';
        btn.style.borderColor = '#7c3aed';
        btn.style.fontWeight = '700';
      } else {
        btn.style.background = '#ffffff';
        btn.style.color = '#334155';
        btn.style.borderColor = '#cbd5e1';
        btn.style.fontWeight = '600';
      }
    }
  });
  loadTrainingProfile(mat);
}

async function loadTrainingProfile(mat) {
  try {
    const res = await fetch(`${BACKEND_URL}/api/ai-training/profile?materialType=${mat}`);
    const data = await res.json();
    if (!data || !data.profile) return;

    const profile = data.profile;
    const healthy = profile.healthySamples || [];
    const defects = profile.defectSamples || [];
    const model = profile.trainedModel || {};

    // Update status badge on main screen
    const badge = document.getElementById('aiTrainedModelBadge');
    if (badge) {
      badge.textContent = `🧠 AI Trained: ${healthy.length} Healthy · ${defects.length} Defects`;
    }

    const summary = document.getElementById('trainingProfileStatusSummary');
    if (summary) {
      summary.textContent = `Trained: ${healthy.length} Healthy · ${defects.length} Defects`;
    }

    // Populate Healthy list
    const healthyContainer = document.getElementById('trainedHealthyList');
    if (healthyContainer) {
      if (healthy.length === 0) {
        healthyContainer.innerHTML = '<p style="color:#94a3b8; font-size:0.78rem; text-align:center; padding:10px;">No healthy samples yet.</p>';
      } else {
        healthyContainer.innerHTML = healthy.map(s => {
          const m = s.metrics || {};
          const rgbStyle = `rgb(${Math.round(m.r || 60)}, ${Math.round(m.g || 120)}, ${Math.round(m.b || 45)})`;
          const validThumb = s.thumbnail && (s.thumbnail.startsWith('data:image') || s.thumbnail.startsWith('/assets/') || s.thumbnail.startsWith('http'));
          const thumbHtml = validThumb
            ? `<img src="${s.thumbnail}" onerror="this.onerror=null; this.parentElement.innerHTML='<div style=\\'width:34px;height:34px;border-radius:6px;background:#dcfce7;display:flex;align-items:center;justify-content:center;font-size:1.1rem;\\'>🌿</div>';" style="width:34px; height:34px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1; flex-shrink:0;" />`
            : `<div style="width:34px; height:34px; border-radius:6px; background:#dcfce7; display:flex; align-items:center; justify-content:center; font-size:1.1rem; flex-shrink:0;">🌿</div>`;
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:6px 10px;">
              <div style="display:flex; align-items:center; gap:8px;">
                ${thumbHtml}
                <div>
                  <strong style="font-size:0.8rem; color:#0f172a; display:block;">${s.name}</strong>
                  <div style="display:flex; align-items:center; gap:6px; margin-top:2px;">
                    <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${rgbStyle}; border:1px solid #94a3b8;" title="Mean RGB"></span>
                    <span style="font-size:0.7rem; color:#64748b; font-family:monospace;">VARI: ${m.vari ?? '0.28'}</span>
                  </div>
                </div>
              </div>
              <button onclick="deleteTrainingSample('${s.id}')" style="background:transparent; border:none; color:#94a3b8; font-size:0.85rem; cursor:pointer; padding:2px 6px;" onmouseover="this.style.color='#ef4444'" onmouseout="this.style.color='#94a3b8'" title="Delete sample">✕</button>
            </div>
          `;
        }).join('');
      }
    }

    // Populate Defect list
    const defectContainer = document.getElementById('trainedDefectList');
    if (defectContainer) {
      if (defects.length === 0) {
        defectContainer.innerHTML = '<p style="color:#94a3b8; font-size:0.78rem; text-align:center; padding:10px;">No defect samples yet.</p>';
      } else {
        defectContainer.innerHTML = defects.map(s => {
          const m = s.metrics || {};
          const validThumb = s.thumbnail && (s.thumbnail.startsWith('data:image') || s.thumbnail.startsWith('/assets/') || s.thumbnail.startsWith('http'));
          const thumbHtml = validThumb
            ? `<img src="${s.thumbnail}" onerror="this.onerror=null; this.parentElement.innerHTML='<div style=\\'width:34px;height:34px;border-radius:6px;background:#fee2e2;display:flex;align-items:center;justify-content:center;font-size:1.1rem;\\'>🍂</div>';" style="width:34px; height:34px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1; flex-shrink:0;" />`
            : `<div style="width:34px; height:34px; border-radius:6px; background:#fee2e2; display:flex; align-items:center; justify-content:center; font-size:1.1rem; flex-shrink:0;">🍂</div>`;
          const gradeColor = Number(s.grade) >= 4 ? '#b91c1c' : (Number(s.grade) >= 2 ? '#b45309' : '#0369a1');
          const gradeBg = Number(s.grade) >= 4 ? '#fee2e2' : (Number(s.grade) >= 2 ? '#fef3c7' : '#e0f2fe');
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:6px 10px;">
              <div style="display:flex; align-items:center; gap:8px;">
                ${thumbHtml}
                <div>
                  <strong style="font-size:0.8rem; color:#0f172a; display:block;">${s.name}</strong>
                  <div style="display:flex; align-items:center; gap:6px; margin-top:2px;">
                    <span style="background:${gradeBg}; color:${gradeColor}; font-size:0.68rem; font-weight:700; padding:1px 5px; border-radius:3px; font-family:monospace;">Grade ${s.grade}</span>
                    <span style="font-size:0.7rem; color:#64748b;">${m.defectPercent ?? s.grade * 5}% Area</span>
                  </div>
                </div>
              </div>
              <button onclick="deleteTrainingSample('${s.id}')" style="background:transparent; border:none; color:#94a3b8; font-size:0.85rem; cursor:pointer; padding:2px 6px;" onmouseover="this.style.color='#ef4444'" onmouseout="this.style.color='#94a3b8'" title="Delete sample">✕</button>
            </div>
          `;
        }).join('');
      }
    }

    // Populate Centroid Bar
    const centroidBar = document.getElementById('trainedModelCentroidBar');
    if (centroidBar) {
      centroidBar.innerHTML = `<span style="color:#16a34a; font-weight:700;">✓ Model Calibrated & Active</span>`;
    }
  } catch (err) {
    console.warn('Failed to load training profile:', err);
  }
}

function handleHealthyFileSelected(files) {
  if (!files || files.length === 0) return;
  const file = files[0];
  const reader = new FileReader();
  reader.onload = (e) => {
    healthyBase64Data = e.target.result;
    const prompt = document.getElementById('healthyUploadPrompt');
    if (prompt) prompt.style.display = 'none';
    const preview = document.getElementById('healthyPreviewContainer');
    if (preview) preview.style.display = 'flex';
    const img = document.getElementById('healthyPreviewImg');
    if (img) img.src = healthyBase64Data;
    const nameEl = document.getElementById('healthyPreviewName');
    if (nameEl) nameEl.textContent = file.name;
    const sizeEl = document.getElementById('healthyPreviewSize');
    if (sizeEl) sizeEl.textContent = `${(file.size / 1024).toFixed(1)} KB`;
    const inputName = document.getElementById('healthySampleName');
    if (inputName && !inputName.value) {
      inputName.value = file.name.replace(/\.[^/.]+$/, '');
    }
  };
  reader.readAsDataURL(file);
}

function clearHealthyUpload() {
  healthyBase64Data = null;
  const fileInput = document.getElementById('healthyFileInput');
  if (fileInput) fileInput.value = '';
  const prompt = document.getElementById('healthyUploadPrompt');
  if (prompt) prompt.style.display = 'block';
  const preview = document.getElementById('healthyPreviewContainer');
  if (preview) preview.style.display = 'none';
}

function handleDefectFileSelected(files) {
  if (!files || files.length === 0) return;
  const file = files[0];
  const reader = new FileReader();
  reader.onload = (e) => {
    defectBase64Data = e.target.result;
    const prompt = document.getElementById('defectUploadPrompt');
    if (prompt) prompt.style.display = 'none';
    const preview = document.getElementById('defectPreviewContainer');
    if (preview) preview.style.display = 'flex';
    const img = document.getElementById('defectPreviewImg');
    if (img) img.src = defectBase64Data;
    const nameEl = document.getElementById('defectPreviewName');
    if (nameEl) nameEl.textContent = file.name;
    const sizeEl = document.getElementById('defectPreviewSize');
    if (sizeEl) sizeEl.textContent = `${(file.size / 1024).toFixed(1)} KB`;
    const catInput = document.getElementById('defectCategoryName');
    if (catInput && !catInput.value) {
      catInput.value = file.name.replace(/\.[^/.]+$/, '');
    }
  };
  reader.readAsDataURL(file);
}

function clearDefectUpload() {
  defectBase64Data = null;
  const fileInput = document.getElementById('defectFileInput');
  if (fileInput) fileInput.value = '';
  const prompt = document.getElementById('defectUploadPrompt');
  if (prompt) prompt.style.display = 'block';
  const preview = document.getElementById('defectPreviewContainer');
  if (preview) preview.style.display = 'none';
}

async function uploadHealthySample() {
  if (!healthyBase64Data) {
    alert('Please select or drag a Healthy raw material sample photo first.');
    return;
  }
  const btn = document.getElementById('btnUploadHealthy');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Analyzing & Calibrating Model...';
  }
  try {
    const nameInput = document.getElementById('healthySampleName');
    const name = (nameInput && nameInput.value.trim()) || 'Calibrated Healthy Specimen';

    const res = await fetch(`${BACKEND_URL}/api/ai-training/upload-sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        materialType: currentTrainingMaterial,
        sampleType: 'healthy',
        name,
        imageBase64: healthyBase64Data
      })
    });
    const data = await res.json();
    if (data.success) {
      clearHealthyUpload();
      if (nameInput) nameInput.value = '';
      await loadTrainingProfile(currentTrainingMaterial);
      alert('✅ Healthy sample calibrated successfully! The AI model has updated the baseline centroid.');
    } else {
      throw new Error(data.error || 'Failed to calibrate sample');
    }
  } catch (err) {
    console.error('Calibration error:', err);
    alert('Upload error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '➕ Upload & Calibrate Healthy Baseline';
    }
  }
}

async function uploadDefectSample() {
  if (!defectBase64Data) {
    alert('Please select or drag a Defective specimen photo first.');
    return;
  }
  const btn = document.getElementById('btnUploadDefect');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Training Defect Grade Threshold...';
  }
  try {
    const catInput = document.getElementById('defectCategoryName');
    const gradeSelect = document.getElementById('defectSeverityGrade');
    const name = (catInput && catInput.value.trim()) || 'Calibrated Defect Specimen';
    const grade = gradeSelect ? gradeSelect.value : 3;

    const res = await fetch(`${BACKEND_URL}/api/ai-training/upload-sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        materialType: currentTrainingMaterial,
        sampleType: 'defective',
        name,
        grade,
        defectCategory: name,
        imageBase64: defectBase64Data
      })
    });
    const data = await res.json();
    if (data.success) {
      clearDefectUpload();
      if (catInput) catInput.value = '';
      await loadTrainingProfile(currentTrainingMaterial);
      alert(`✅ Defect sample trained successfully! Grade ${grade} threshold and anomaly profiles have been updated.`);
    } else {
      throw new Error(data.error || 'Failed to train defect sample');
    }
  } catch (err) {
    console.error('Training error:', err);
    alert('Upload error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '➕ Upload & Train Defect Grade Threshold';
    }
  }
}

async function deleteTrainingSample(sampleId) {
  if (!confirm('Are you sure you want to remove this sample from the training set?')) return;
  try {
    const res = await fetch(`${BACKEND_URL}/api/ai-training/delete-sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        materialType: currentTrainingMaterial,
        sampleId
      })
    });
    const data = await res.json();
    if (data.success) {
      await loadTrainingProfile(currentTrainingMaterial);
    }
  } catch (err) {
    console.warn('Failed to delete sample:', err);
  }
}

// =========================================================================
// CAMERA OPTICAL & SENSOR ADJUSTMENTS ENGINE (Single Popup Control)
// =========================================================================
const CAM_ADJUST_STORAGE_KEY = 'sip_cam_adjustments_v1';
const DEFAULT_CAM_ADJUSTMENTS = {
  focus: 0,          // 0..100 software clarity + webcam focusDistance
  saturation: 0,     // -2..+2
  sharpness: 0,      // -2..+2
  brightness: 0,     // -2..+2
  contrast: 0,       // -2..+2
  ae_level: 0,       // -2..+2
  zoom: 1.0,         // 1.0..2.5
  wb_mode: 0,        // 0..4
  framesize: 8,      // 8=VGA..11=HD
  hmirror: 0,        // 0|1
  vflip: 0,          // 0|1
  led_intensity: 0   // 0..255
};

window.camAdjustments = { ...DEFAULT_CAM_ADJUSTMENTS };
let camHardwareSyncTimers = {};

function loadCamAdjustments() {
  try {
    const saved = localStorage.getItem(CAM_ADJUST_STORAGE_KEY);
    if (saved) {
      window.camAdjustments = { ...DEFAULT_CAM_ADJUSTMENTS, ...JSON.parse(saved) };
    }
  } catch (e) {}
  syncCamAdjustmentControlsUI();
  applyCamAdjustmentsToStream();
}

function saveCamAdjustments() {
  try {
    localStorage.setItem(CAM_ADJUST_STORAGE_KEY, JSON.stringify(window.camAdjustments));
  } catch (e) {}
}

function syncCamAdjustmentControlsUI() {
  const a = window.camAdjustments;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  const setChk = (id, b) => { const el = document.getElementById(id); if (el) el.checked = !!b; };

  setVal('camCtrl_focus', a.focus);
  setTxt('camVal_focus', `${a.focus}%`);

  setVal('camCtrl_saturation', a.saturation);
  setTxt('camVal_saturation', `${a.saturation} (${Math.round(100 + a.saturation * 40)}%)`);

  setVal('camCtrl_sharpness', a.sharpness);
  setTxt('camVal_sharpness', `${a.sharpness}`);

  setVal('camCtrl_brightness', a.brightness);
  setTxt('camVal_brightness', `${a.brightness} (${Math.round(100 + a.brightness * 20)}%)`);

  setVal('camCtrl_contrast', a.contrast);
  setTxt('camVal_contrast', `${a.contrast} (${Math.round(100 + a.contrast * 20)}%)`);

  setVal('camCtrl_ae_level', a.ae_level);
  setTxt('camVal_ae_level', `${a.ae_level}`);

  setVal('camCtrl_zoom', a.zoom);
  setTxt('camVal_zoom', `${Number(a.zoom).toFixed(1)}x`);

  setVal('camCtrl_wb_mode', a.wb_mode);
  setVal('camCtrl_framesize', a.framesize);
  setChk('camCtrl_hmirror', a.hmirror);
  setChk('camCtrl_vflip', a.vflip);
  setVal('camCtrl_led_intensity', a.led_intensity);
  setTxt('camVal_led', `${a.led_intensity}`);
}

function applyCamAdjustmentsToStream() {
  const a = window.camAdjustments;
  const bright = 100 + (a.brightness * 20);
  const cont = 100 + (a.contrast * 20);
  const sat = 100 + (a.saturation * 40);

  // Combine Focus (0..100) and Sharpness (-2..+2) into SVG 3x3 sharpening matrix
  const sharpBoost = Math.max(0, (a.focus / 100) * 1.1 + Math.max(0, a.sharpness) * 0.45);
  const matrixEl = document.getElementById('camSharpnessMatrix');
  if (matrixEl) {
    if (sharpBoost > 0.02) {
      const e = -sharpBoost;
      const c = 1 + 4 * sharpBoost;
      matrixEl.setAttribute('kernelMatrix', `0 ${e.toFixed(2)} 0 ${e.toFixed(2)} ${c.toFixed(2)} ${e.toFixed(2)} 0 ${e.toFixed(2)} 0`);
    } else {
      matrixEl.setAttribute('kernelMatrix', '0 0 0 0 1 0 0 0 0');
    }
  }

  const filterCss = `brightness(${bright}%) contrast(${cont}%) saturate(${sat}%)${sharpBoost > 0.02 ? ' url(#camSharpnessFilter)' : ''}`;
  const sx = (a.hmirror ? -1 : 1) * (a.zoom || 1);
  const sy = (a.vflip ? -1 : 1) * (a.zoom || 1);
  const transformCss = `scale(${sx.toFixed(2)}, ${sy.toFixed(2)})`;

  ['liveStreamFeed', 'webcamFeed', 'liveStreamCanvas'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.filter = filterCss;
      el.style.transform = transformCss;
      el.style.transformOrigin = 'center center';
    }
  });

  // Apply hardware focusDistance if in webcam mode & supported by track
  if (currentStreamMode === 'webcam') {
    const vid = document.getElementById('webcamFeed');
    const track = vid && vid.srcObject && vid.srcObject.getVideoTracks ? vid.srcObject.getVideoTracks()[0] : null;
    if (track && track.getCapabilities) {
      try {
        const caps = track.getCapabilities();
        if (caps.focusDistance && a.focus > 0) {
          const minF = caps.focusDistance.min || 0;
          const maxF = caps.focusDistance.max || 1;
          const valF = minF + (a.focus / 100) * (maxF - minF);
          track.applyConstraints({ advanced: [{ focusMode: 'manual', focusDistance: valF }] }).catch(() => {});
        }
      } catch (e) {}
    }
  }
}

function sendHardwareCamControl(camVar, val) {
  clearTimeout(camHardwareSyncTimers[camVar]);
  camHardwareSyncTimers[camVar] = setTimeout(async () => {
    const statusEl = document.getElementById('camAdjustStatus');
    const streamInput = document.getElementById('streamUrlInput');
    const streamUrl = streamInput ? streamInput.value : '';
    try {
      const res = await fetch(`${BACKEND_URL}/api/esp32-cam/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ var: camVar, val: Math.round(val), streamUrl })
      });
      const data = await res.json();
      if (statusEl) {
        statusEl.textContent = data.hardwareSynced
          ? `✓ Synced ${camVar}=${Math.round(val)} to ESP32-CAM hardware`
          : `✓ Applied ${camVar}=${val} live & to AI QA frames`;
        statusEl.style.color = data.hardwareSynced ? '#34d399' : '#38bdf8';
      }
    } catch (e) {
      if (statusEl) {
        statusEl.textContent = `✓ Applied ${camVar}=${val} live & to AI QA frames`;
        statusEl.style.color = '#38bdf8';
      }
    }
  }, 150);
}

function updateCamAdjustment(key, value, syncHardware = false) {
  window.camAdjustments[key] = value;
  saveCamAdjustments();
  syncCamAdjustmentControlsUI();
  applyCamAdjustmentsToStream();
  if (syncHardware) {
    sendHardwareCamControl(key, value);
  } else {
    const statusEl = document.getElementById('camAdjustStatus');
    if (statusEl) {
      statusEl.textContent = `✓ Applied ${key}=${value} live & to AI QA frames`;
      statusEl.style.color = '#38bdf8';
    }
  }
}

function applyCamPreset(preset) {
  const presets = {
    crisp: { ...DEFAULT_CAM_ADJUSTMENTS, focus: 45, sharpness: 1.5, contrast: 0.5, saturation: 0.25 },
    leaf: { ...DEFAULT_CAM_ADJUSTMENTS, focus: 35, sharpness: 1, saturation: 1, contrast: 0.5 },
    nut: { ...DEFAULT_CAM_ADJUSTMENTS, focus: 50, sharpness: 1.5, saturation: 0.5, contrast: 0.75, ae_level: -1 }
  };
  if (!presets[preset]) return;
  window.camAdjustments = { ...presets[preset] };
  saveCamAdjustments();
  syncCamAdjustmentControlsUI();
  applyCamAdjustmentsToStream();
  ['saturation', 'sharpness', 'contrast', 'ae_level'].forEach((k) => sendHardwareCamControl(k, window.camAdjustments[k]));
}

function resetCamAdjustments() {
  window.camAdjustments = { ...DEFAULT_CAM_ADJUSTMENTS };
  saveCamAdjustments();
  syncCamAdjustmentControlsUI();
  applyCamAdjustmentsToStream();
  ['saturation', 'sharpness', 'brightness', 'contrast', 'ae_level', 'wb_mode', 'hmirror', 'vflip', 'led_intensity']
    .forEach((k) => sendHardwareCamControl(k, window.camAdjustments[k]));
}

function openCamAdjustmentsModal() {
  const m = document.getElementById('camAdjustmentsModal');
  if (m) {
    syncCamAdjustmentControlsUI();
    m.style.display = 'flex';
  }
}

function closeCamAdjustmentsModal() {
  const m = document.getElementById('camAdjustmentsModal');
  if (m) m.style.display = 'none';
}

let isLiveHdClarity = false;
function toggleLiveHdClarity() {
  isLiveHdClarity = !isLiveHdClarity;
  const btn = document.getElementById('btnLiveHdClarity');
  if (isLiveHdClarity) {
    window.camAdjustments = {
      ...window.camAdjustments,
      focus: Math.max(window.camAdjustments.focus || 0, 65),
      sharpness: Math.max(window.camAdjustments.sharpness || 0, 1.5),
      contrast: Math.max(window.camAdjustments.contrast || 0, 0.5)
    };
    if (btn) {
      btn.innerHTML = '✨ HD Clarity: ON';
      btn.style.background = 'linear-gradient(135deg, #10b981 0%, #047857 100%)';
      btn.style.boxShadow = '0 0 14px rgba(16,185,129,0.55)';
    }
  } else {
    window.camAdjustments = { ...DEFAULT_CAM_ADJUSTMENTS };
    if (btn) {
      btn.innerHTML = '✨ HD Clarity: OFF';
      btn.style.background = 'linear-gradient(135deg, #059669 0%, #10b981 100%)';
      btn.style.boxShadow = '0 2px 8px rgba(16,185,129,0.3)';
    }
  }
  saveCamAdjustments();
  syncCamAdjustmentControlsUI();
  applyCamAdjustmentsToStream();
}

let currentHdEnhancedUrl = '';
async function enhanceSpecimenToFullHd(recordId, rawPath) {
  const btn = document.getElementById('specimenTabHd');
  const imgEl = document.getElementById('specimenActiveImage');
  const lblEl = document.getElementById('specimenViewLabel');
  const dlEl = document.getElementById('specimenDownloadLink');
  const tabEl = document.getElementById('specimenTabLink');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Enhancing HD...';
  }
  try {
    const res = await fetch(`${BACKEND_URL}/api/esp32-cam/enhance-hd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageId: recordId, imagePath: rawPath, strength: 'ultra' })
    });
    const data = await res.json();
    if (data.success && data.hdImageUrl) {
      currentHdEnhancedUrl = resolveImageUrl(data.hdImageUrl);
      if (imgEl) imgEl.src = currentHdEnhancedUrl;
      if (dlEl) dlEl.href = currentHdEnhancedUrl;
      if (tabEl) tabEl.href = currentHdEnhancedUrl;
      if (lblEl) lblEl.textContent = `Displaying: ✨ Full HD (${data.width}×${data.height})`;
      if (btn) {
        btn.innerHTML = `✨ Full HD (${data.width}×${data.height})`;
        btn.style.background = '#10b981';
        btn.disabled = false;
        btn.onclick = () => {
          if (imgEl) imgEl.src = currentHdEnhancedUrl;
          if (dlEl) dlEl.href = currentHdEnhancedUrl;
          if (tabEl) tabEl.href = currentHdEnhancedUrl;
          if (lblEl) lblEl.textContent = `Displaying: ✨ Full HD (${data.width}×${data.height})`;
        };
      }
      const tabHeat = document.getElementById('specimenTabHeatmap');
      const tabOrig = document.getElementById('specimenTabOriginal');
      if (tabHeat) { tabHeat.style.background = 'transparent'; tabHeat.style.color = '#94a3b8'; }
      if (tabOrig) { tabOrig.style.background = 'transparent'; tabOrig.style.color = '#94a3b8'; }
    } else {
      if (btn) { btn.innerHTML = '✨ Enhance to Full HD'; btn.disabled = false; }
      alert('HD enhancement failed: ' + (data.error || 'Unknown error'));
    }
  } catch (err) {
    if (btn) { btn.innerHTML = '✨ Enhance to Full HD'; btn.disabled = false; }
    console.error('HD enhance error:', err);
  }
}

document.addEventListener('DOMContentLoaded', loadCamAdjustments);

// Explicitly bind all streaming, training & inspection functions to window
window.applyStreamUrl = applyStreamUrl;
window.toggleProxyStream = toggleProxyStream;
window.toggleWebcamStream = toggleWebcamStream;
window.autoDetectEsp32Ip = autoDetectEsp32Ip;
window.launchSyntheticDemo = launchSyntheticDemo;
window.grabFrameFromLiveView = grabFrameFromLiveView;
window.toggleAutoCapture = toggleAutoCapture;
window.triggerInstantAiInspection = triggerInstantAiInspection;
window.toggleFullscreenStream = toggleFullscreenStream;
window.openLiveView = openLiveView;
window.closeLiveView = closeLiveView;
window.loadLatestImages = loadLatestImages;
window.openAiTrainingModal = openAiTrainingModal;
window.closeAiTrainingModal = closeAiTrainingModal;
window.switchTrainingMaterial = switchTrainingMaterial;
window.loadTrainingProfile = loadTrainingProfile;
window.handleHealthyFileSelected = handleHealthyFileSelected;
window.clearHealthyUpload = clearHealthyUpload;
window.handleDefectFileSelected = handleDefectFileSelected;
window.clearDefectUpload = clearDefectUpload;
window.uploadHealthySample = uploadHealthySample;
window.uploadDefectSample = uploadDefectSample;
window.deleteTrainingSample = deleteTrainingSample;
window.openCamAdjustmentsModal = openCamAdjustmentsModal;
window.closeCamAdjustmentsModal = closeCamAdjustmentsModal;
window.updateCamAdjustment = updateCamAdjustment;
window.applyCamPreset = applyCamPreset;
window.resetCamAdjustments = resetCamAdjustments;
window.toggleLiveHdClarity = toggleLiveHdClarity;
window.enhanceSpecimenToFullHd = enhanceSpecimenToFullHd;


