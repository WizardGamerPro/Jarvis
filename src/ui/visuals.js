// Visualizadores del notch. Cada uno dibuja en un lienzo 2D según el nivel de voz.
const TAU = Math.PI * 2;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const accentVec = (hex) => rgb(hex).map((v) => v / 255);
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function shift(c, deg) { // gira el tono para crear colores compañeros
  const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), k = (1 - cos) / 3, q = Math.sqrt(1 / 3) * sin;
  const m = [cos + k, k - q, k + q, k + q, cos + k, k - q, k - q, k + q, cos + k];
  return [0, 1, 2].map((i) => Math.max(0, Math.min(255, c[0] * m[i * 3] + c[1] * m[i * 3 + 1] + c[2] * m[i * 3 + 2])));
}

function ondas(g, w, h, s) {
  const c = rgb(s.accent), colors = [c, shift(c, 55), shift(c, -60)];
  g.globalCompositeOperation = 'lighter';
  const amp = h * (0.06 + 0.42 * s.level);
  for (let k = 0; k < 3; k++) {
    for (const sign of [1, -1]) {
      g.beginPath();
      for (let x = 0; x <= w; x += 1.5) {
        const u = (x / w) * 2 - 1, env = (1 - u * u) ** 2;
        const y = Math.abs(Math.sin(u * (2.4 + k * 1.1) + s.t * (2.6 + k * 0.9) + k * 2.1)) * env * amp * (1 - k * 0.2);
        if (x) g.lineTo(x, h / 2 + sign * y); else g.moveTo(x, h / 2 + sign * y);
      }
      g.lineTo(w, h / 2); g.lineTo(0, h / 2); g.closePath();
      g.fillStyle = rgba(colors[k], 0.5); g.fill();
    }
  }
  const l = g.createLinearGradient(0, 0, w, 0);
  l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,.85)'); l.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = l; g.fillRect(0, h / 2 - 0.6, w, 1.2);
}

function barras(g, w, h, s) {
  const n = w > 90 ? 13 : 6, gap = w / n, bw = Math.min(5, gap * 0.56), c = rgb(s.accent);
  for (let i = 0; i < n; i++) {
    const m = Math.abs(i - (n - 1) / 2) / (n / 2);
    const b = s.bands[Math.floor(m * (s.bands.length - 1))] || 0;
    const wob = 0.5 + 0.5 * Math.sin(s.t * 5 + i * 1.3);
    const v = Math.min(1, b * 0.9 + s.level * (0.25 + 0.35 * wob) * (1 - m * 0.5));
    const bh = Math.max(bw, h * (0.1 + 0.82 * v));
    const gr = g.createLinearGradient(0, (h - bh) / 2, 0, (h + bh) / 2);
    gr.addColorStop(0, '#fff'); gr.addColorStop(1, rgba(mix(c, [255, 255, 255], 0.15), 1));
    g.fillStyle = gr; g.beginPath(); g.roundRect(gap * (i + 0.5) - bw / 2, (h - bh) / 2, bw, bh, bw / 2); g.fill();
  }
}

function orbe(g, w, h, s) {
  const R = Math.min(w, h) / 2 * (0.78 + 0.18 * s.level), cx = w / 2, cy = h / 2, c = rgb(s.accent);
  const cols = [c, shift(c, 70), shift(c, -70), shift(c, 150)];
  const halo = g.createRadialGradient(cx, cy, R * 0.7, cx, cy, R * 1.28);
  halo.addColorStop(0, rgba(c, 0.5)); halo.addColorStop(1, rgba(c, 0)); g.fillStyle = halo; g.fillRect(0, 0, w, h);
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
  g.fillStyle = rgba(mix(c, [8, 10, 24], 0.75), 1); g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'screen';
  const sp = 0.7 + s.level * 0.5;
  cols.forEach((k, i) => {
    const a = s.t * (0.9 + i * 0.27) * sp + i * 1.7, d = R * (0.32 + 0.3 * Math.sin(s.t * 0.8 + i * 2));
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a * 1.2) * d, r = R * (0.85 + 0.3 * s.level);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(k, 0.95)); gr.addColorStop(1, rgba(k, 0));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  g.globalCompositeOperation = 'source-over';
  const gl = g.createRadialGradient(cx - R * 0.35, cy - R * 0.5, 0, cx - R * 0.35, cy - R * 0.5, R * 0.9);
  gl.addColorStop(0, 'rgba(255,255,255,.75)'); gl.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, h);
  g.restore();
}

// Reactor Arc: anillos que se ensamblan al activarse y giran con la voz.
function reactor(g, w, h, s) {
  const R = Math.min(w, h) / 2 - 1, c = rgb(s.accent), gold = s.metal ? rgb(s.metal) : [255, 196, 84];
  const boot = Math.min(1, s.age / 0.9), ease = 1 - (1 - boot) ** 3, hot = mix(c, [255, 255, 255], 0.55);
  g.save(); g.translate(w / 2, h / 2); g.lineCap = 'butt';
  const ring = (r, lw, color, rot, seg, fill, from = 1) => {
    const k = Math.max(0, Math.min(1, (ease - (1 - from)) / from));
    if (k <= 0) return;
    g.lineWidth = Math.max(0.6, lw); g.strokeStyle = color;
    for (let i = 0; i < seg; i++) { const a = rot + (i * TAU) / seg; g.beginPath(); g.arc(0, 0, r + (1 - k) * R * 0.5, a, a + (TAU / seg) * fill * k); g.stroke(); }
  };
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, R);
  glow.addColorStop(0, rgba(c, 0.35 + 0.4 * s.level)); glow.addColorStop(0.55, rgba(c, 0.12 + 0.2 * s.level)); glow.addColorStop(1, rgba(c, 0));
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  const sp = s.phase === 'thinking' ? 3 : 1;
  ring(R * 0.95, R * 0.035, rgba(c, 0.55), s.t * 0.35 * sp, 60, 0.35, 0.8);
  ring(R * 0.84, R * 0.06, rgba(gold, 0.9), -s.t * 0.8 * sp, 3, 0.2, 0.7);
  ring(R * 0.84, R * 0.025, rgba(c, 0.6), -s.t * 0.8 * sp + 0.5, 3, 0.62, 0.7);
  ring(R * 0.66, R * 0.17, rgba(hot, 0.5 + 0.5 * s.level), s.t * 0.5 * sp, 10, 0.72, 0.6);
  ring(R * 0.5, R * 0.03, rgba(c, 0.95), -s.t * 1.4 * sp, 2, 0.8, 0.5);
  const r = R * (0.25 + 0.1 * s.level) * ease;
  if (r > 0.2) {
    const core = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.7);
    core.addColorStop(0, '#fff'); core.addColorStop(0.45, rgba(hot, 1)); core.addColorStop(1, rgba(c, 0));
    g.fillStyle = core; g.beginPath(); g.arc(0, 0, r * 1.7, 0, TAU); g.fill();
    g.strokeStyle = rgba([255, 255, 255], 0.9); g.lineWidth = Math.max(0.7, R * 0.03); g.beginPath();
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * TAU) / 3 + Math.PI; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15); }
    g.closePath(); g.stroke();
  }
  g.restore();
}

// Esfera de datos: anillos de código que giran en 3D, puntos con enlaces y un núcleo que late con la voz.
const rnd = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const DOTS = Array.from({ length: 110 }, (_, i) => { const y = 1 - (2 * i + 1) / 110, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
const RINGS = Array.from({ length: 9 }, (_, i) => ({ tx: rnd(i + 1) * TAU, tz: rnd(i + 20) * TAU, v: (0.35 + rnd(i + 40) * 0.8) * (i % 2 ? 1 : -1), r: 0.62 + 0.38 * rnd(i + 60) }));
export function holograma(g, w, h, s) { // s.holo: color de la armadura; sin él, el naranja de siempre
  const bad = s.phase === 'error', c = bad ? [255, 80, 60] : s.holo ? rgb(s.holo) : [255, 138, 30], hot = bad ? [255, 170, 150] : s.holo ? mix(c, [255, 244, 214], 0.6) : [255, 214, 130];
  const think = s.phase === 'thinking', k = 1 - Math.pow(1 - Math.min(1, s.age / 0.7), 3), t = s.t * (think ? 2.2 : 1);
  const R = Math.min(w, h) / 2 * (0.8 + 0.16 * s.level) * (0.4 + 0.6 * k), small = R < 40, ry = t * 0.5, cy = Math.cos(ry), sy = Math.sin(ry), tilt = 0.35 + 0.15 * Math.sin(t * 0.4), ct = Math.cos(tilt), st = Math.sin(tilt);
  const spin = ([x, y, z]) => { const X = x * cy + z * sy, Z = z * cy - x * sy; return [X, y * ct - Z * st, y * st + Z * ct]; };
  g.save(); g.translate(w / 2, h / 2); g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt';
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, R * 1.2);
  glow.addColorStop(0, rgba(c, 0.5 + 0.35 * s.level)); glow.addColorStop(0.5, rgba(c, 0.14)); glow.addColorStop(1, rgba(c, 0));
  g.fillStyle = glow; g.fillRect(-w / 2, -h / 2, w, h);
  const N = small ? 28 : 60;
  RINGS.forEach((q, i) => {
    if (small && i % 3 === 2) return;
    const cx = Math.cos(q.tx), sx = Math.sin(q.tx), cz = Math.cos(q.tz), sz = Math.sin(q.tz), r = q.r * R;
    const at = (a) => { const x = Math.cos(a), y = Math.sin(a) * cx, z = Math.sin(a) * sx; return spin([x * cz - y * sz, x * sz + y * cz, z]); };
    g.lineWidth = Math.max(0.7, R * (i % 3 ? 0.018 : 0.045));
    for (let j = 0; j < N; j++) {
      if (rnd(i * 100 + j) < 0.34) continue; // huecos: parecen trazos de código
      const a = (j / N) * TAU + t * q.v, p = at(a), e = at(a + (TAU / N) * 0.72), d = (p[2] + 1) / 2;
      g.strokeStyle = rgba(rnd(i + j * 7) > 0.8 ? hot : c, (0.12 + 0.75 * d) * k); g.beginPath(); g.moveTo(p[0] * r, p[1] * r); g.lineTo(e[0] * r, e[1] * r); g.stroke();
    }
  });
  const P = DOTS.filter((_, i) => !small || i % 3 === 0).map((p, i) => { const q = spin(p), o = R * (1 + (think ? 0.09 : 0.03 + 0.16 * s.level) * Math.sin(t * 5 + i * 1.9)); return [q[0] * o, q[1] * o, (q[2] + 1) / 2]; });
  if (!small) { g.lineWidth = 0.6; for (let i = 0; i + 8 < P.length; i += 2) { const a = P[i], b = P[i + 8]; g.strokeStyle = rgba(c, 0.28 * a[2] * k); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } }
  for (const [x, y, d] of P) { const z = Math.max(0.9, R * 0.028) * (0.5 + d); g.fillStyle = rgba(hot, (0.15 + 0.8 * d) * k); g.fillRect(x - z / 2, y - z / 2, z, z); }
  const r = R * (0.24 + 0.2 * s.level + 0.02 * Math.sin(t * 3)), core = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
  core.addColorStop(0, 'rgba(255,250,235,.95)'); core.addColorStop(0.35, rgba(hot, 0.75)); core.addColorStop(1, rgba(c, 0));
  g.fillStyle = core; g.beginPath(); g.arc(0, 0, r * 1.6, 0, TAU); g.fill(); g.restore();
}

const ALL = { ondas, barras, orbe, reactor, holograma };
export function drawVisual(canvas, name, s) {
  const dpr = devicePixelRatio, w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
  (ALL[name] || ondas)(g, w, h, s);
}
