const api = window.jarvis, $ = (s) => document.querySelector(s);
const cv = $('#ink'), g = cv.getContext('2d'), bar = $('#bar');
let pts = [], box = null, drawing = false, accent = '#5ac8fa';

function size() { const k = devicePixelRatio; cv.width = innerWidth * k; cv.height = innerHeight * k; g.setTransform(k, 0, 0, k, 0, 0); paint(); }
function paint() {
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = `rgba(6, 9, 18, ${box ? 0.5 : 0.28})`; g.fillRect(0, 0, innerWidth, innerHeight);
  if (box) { // la zona elegida se ve sin oscurecer
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); g.roundRect(box.x, box.y, box.w, box.h, 14); g.fill(); g.restore();
    g.strokeStyle = accent; g.lineWidth = 2.5; g.shadowColor = accent; g.shadowBlur = 16; g.beginPath(); g.roundRect(box.x, box.y, box.w, box.h, 14); g.stroke(); g.shadowBlur = 0;
  } else if (pts.length > 1) {
    g.lineJoin = g.lineCap = 'round'; g.beginPath(); g.moveTo(...pts[0]); for (const p of pts) g.lineTo(...p);
    g.shadowColor = accent; g.shadowBlur = 18; g.strokeStyle = accent; g.lineWidth = 6; g.stroke(); g.shadowBlur = 0; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke();
  }
}
function choose() {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  let x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  if (w < 24 && h < 24) { x += w / 2 - 150; y += h / 2 - 90; w = 300; h = 180; } // un clic: lo que hay alrededor
  if (w < 40) { x -= (40 - w) / 2; w = 40; } if (h < 40) { y -= (40 - h) / 2; h = 40; }
  const x2 = Math.min(innerWidth, x + w), y2 = Math.min(innerHeight, y + h); x = Math.max(0, x); y = Math.max(0, y);
  box = { x, y, w: x2 - x, h: y2 - y };
  bar.hidden = false; $('#hint').style.opacity = 0; paint();
  const b = bar.getBoundingClientRect(), below = box.y + box.h + 14;
  bar.style.left = Math.max(10, Math.min(innerWidth - b.width - 10, box.x + box.w / 2 - b.width / 2)) + 'px';
  bar.style.top = Math.max(10, below + b.height + 10 < innerHeight ? below : box.y - b.height - 14 > 0 ? box.y - b.height - 14 : innerHeight - b.height - 20) + 'px';
  bar.querySelector('button').focus({ focusVisible: false });
}
const close = () => api.send('circleClose');
addEventListener('pointerdown', (e) => { if (e.button === 2) return close(); if (e.button || bar.contains(e.target)) return; bar.hidden = true; box = null; drawing = true; pts = [[e.clientX, e.clientY]]; document.body.setPointerCapture(e.pointerId); paint(); });
addEventListener('pointermove', (e) => { if (drawing) { pts.push([e.clientX, e.clientY]); paint(); } });
addEventListener('pointerup', () => { if (drawing) { drawing = false; choose(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('resize', size);
bar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && box) api.send('circlePick', { action: b.dataset.a, x: box.x / innerWidth, y: box.y / innerHeight, w: box.w / innerWidth, h: box.h / innerHeight }); });

const d = await api.invoke('circleInit');
if (d) { accent = d.accent; document.documentElement.style.setProperty('--accent', accent); $('#shot').src = d.image; await $('#shot').decode(); size(); api.send('circleReady'); } else close();
