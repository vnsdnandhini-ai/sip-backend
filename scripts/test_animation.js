const fs = require('fs');
const vm = require('vm');

let rAFCallback = null;
let frameCount = 0;

const mockContext = {
  fillRect: () => {},
  strokeRect: () => {},
  beginPath: () => {},
  moveTo: () => {},
  lineTo: () => {},
  stroke: () => {},
  fill: () => {},
  arc: () => {},
  ellipse: () => {},
  save: () => {},
  restore: () => {},
  translate: () => {},
  rotate: () => {},
  drawImage: (img, ...args) => {
    // Check if drawImage throws on incomplete image
    if (img && img.naturalWidth === 0) {
      // Browsers don't throw on complete=false if try-catched or ignored
    }
  },
  fillText: () => {},
  setLineDash: () => {},
  createLinearGradient: () => ({ addColorStop: () => {} }),
  createRadialGradient: () => ({ addColorStop: () => {} })
};

const elements = {};
function getEl(id) {
  if (id === 'conveyorVideoPlayer') return null;
  if (!elements[id]) {
    elements[id] = {
      id,
      width: 640,
      height: 480,
      naturalWidth: 100,
      complete: true,
      style: {},
      addEventListener: () => {},
      appendChild: () => {},
      getContext: () => mockContext,
      setAttribute: () => {},
      removeAttribute: () => {},
      value: 'auto'
    };
  }
  return elements[id];
}

const window = {
  BACKEND_URL: 'http://localhost:3001',
  location: { hostname: 'localhost', origin: 'http://localhost:8001' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  specimenAssets: {},
  requestAnimationFrame: (cb) => {
    rAFCallback = cb;
    frameCount++;
    return frameCount;
  },
  cancelAnimationFrame: () => {}
};

const document = {
  getElementById: (id) => getEl(id),
  createElement: (tag) => getEl(tag),
  head: { appendChild: () => {} },
  addEventListener: () => {}
};

// Populate specimenAssets with mock images
const mockImg = { complete: true, naturalWidth: 120, naturalHeight: 80, src: 'data:image/png;base64,mock' };
window.specimenAssets = {
  leavesHealthy: mockImg,
  leavesDefect: mockImg,
  peanutsHealthy: mockImg,
  peanutsDefect: mockImg,
  potatoesHealthy: mockImg,
  potatoesDefect: mockImg,
  nutsHealthy: mockImg,
  nutsDefect: mockImg,
  plantsHealthy: mockImg,
  plantsDefect: mockImg,
  seedsHealthy: mockImg,
  seedsDefect: mockImg
};

const context = {
  window,
  document,
  localStorage: window.localStorage,
  requestAnimationFrame: window.requestAnimationFrame,
  cancelAnimationFrame: window.cancelAnimationFrame,
  setInterval: () => {},
  clearInterval: () => {},
  setTimeout: () => {},
  clearTimeout: () => {},
  console,
  Date,
  Math
};

vm.createContext(context);
const code = fs.readFileSync('frontend/js/liveCamera.js', 'utf8');
vm.runInContext(code, context);

console.log('Script loaded! Now calling launchSyntheticDemo()...');
context.window.launchSyntheticDemo();

console.log('Running 120 frames of drawHorizontalConveyor...');
for (let i = 0; i < 120; i++) {
  if (rAFCallback) {
    const cb = rAFCallback;
    rAFCallback = null;
    cb();
  } else {
    console.error('rAFCallback was null at frame', i);
    break;
  }
}
console.log('Ran', frameCount, 'frames successfully without any errors!');
