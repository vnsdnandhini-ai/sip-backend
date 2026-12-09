const travelDist = 1400;
const count = 12;
const baseScale = 0.18;
const beltMinY = 190;
const beltMaxY = 350;

function getBoundingBox(it) {
  const cos = Math.abs(Math.cos(it.rot));
  const sin = Math.abs(Math.sin(it.rot));
  const rawW = 156 * (it.scaleX || baseScale);
  const rawH = 260 * (it.scaleY || baseScale);
  const halfW = (rawW * cos + rawH * sin) * 0.5 + 8;
  const halfH = (rawW * sin + rawH * cos) * 0.5 + 8;
  return { halfW, halfH };
}

function boxesOverlap(x1, y1, b1, x2, y2, b2) {
  let dx = Math.abs(x1 - x2);
  if (dx > travelDist * 0.5) dx = travelDist - dx;
  let dy = Math.abs(y1 - y2);
  return (dx < (b1.halfW + b2.halfW)) && (dy < (b1.halfH + b2.halfH));
}

function getSafeY(candX, candBox, items, selfIdx) {
  let bestY = beltMinY + Math.random() * (beltMaxY - beltMinY);
  let bestClearance = -9999;

  for (let trial = 0; trial < 60; trial++) {
    const testY = beltMinY + Math.random() * (beltMaxY - beltMinY);
    let collision = false;
    let minGap = 9999;

    for (let j = 0; j < items.length; j++) {
      if (j === selfIdx) continue;
      const other = items[j];
      const otherBox = getBoundingBox(other);

      let dx = Math.abs(candX - other.initialX);
      if (dx > travelDist * 0.5) dx = travelDist - dx;
      if (dx >= (candBox.halfW + otherBox.halfW)) continue;

      let dy = Math.abs(testY - other.baseY);
      const gapY = dy - (candBox.halfH + otherBox.halfH);
      if (gapY < minGap) minGap = gapY;

      if (gapY < 0) {
        collision = true;
        break;
      }
    }

    if (!collision) return testY;
    if (minGap > bestClearance) {
      bestClearance = minGap;
      bestY = testY;
    }
  }
  return bestY;
}

const items = [];
const slotW = travelDist / count; // 116.7px

for (let i = 0; i < count; i++) {
  const startX = -100 + i * slotW;
  const it = {
    initialX: startX,
    baseY: 270,
    rot: Math.random() * Math.PI * 2,
    scaleX: baseScale * (0.60 + Math.random() * 0.85),
    scaleY: baseScale * (0.60 + Math.random() * 0.85),
    lastLap: 0
  };
  it.baseY = getSafeY(startX, getBoundingBox(it), items, -1);
  items.push(it);
}

let totalCollisions = 0;
const speed = 2.8;

for (let f = 0; f < 100000; f++) {
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const rawPos = it.initialX + f * speed;
    const lap = Math.floor(rawPos / travelDist);
    if (lap !== it.lastLap) {
      it.rot = Math.random() * Math.PI * 2;
      it.scaleX = baseScale * (0.60 + Math.random() * 0.85);
      it.scaleY = baseScale * (0.60 + Math.random() * 0.85);
      it.baseY = getSafeY(it.initialX, getBoundingBox(it), items, i);
      it.lastLap = lap;
    }
  }

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const it1 = items[i];
      const it2 = items[j];
      const curX1 = ((it1.initialX + f * speed) % travelDist + travelDist) % travelDist;
      const curX2 = ((it2.initialX + f * speed) % travelDist + travelDist) % travelDist;
      if (boxesOverlap(curX1, it1.baseY, getBoundingBox(it1), curX2, it2.baseY, getBoundingBox(it2))) {
        totalCollisions++;
      }
    }
  }
}

console.log('Tested 100,000 frames (~28 minutes at 60 FPS).');
console.log('Total overlap collisions detected:', totalCollisions);
