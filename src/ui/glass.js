// Cristal líquido: una sola forma (SDF) que refracta de verdad lo que hay detrás.
const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes; uniform float uDpr, uTime, uLevel, uActive, uLive, uStyle, uHud, uAttach, uK, uKB, uBevel, uRefr, uFrost;
uniform vec4 uA; uniform float uRA;   // forma principal: x0,y0,x1,y1 y radio
uniform vec4 uB; uniform float uRB;   // cápsula secundaria (modo orbe)
uniform vec3 uAccent, uGlow, uPlaca, uMetal; uniform float uGlowOn; // color propio del brillo, si el usuario eligió uno
 uniform sampler2D uBg;

float box(vec2 p, vec4 r, float rad){
  vec2 c = (r.xy + r.zw) * .5, b = max((r.zw - r.xy) * .5, vec2(.01));
  rad = min(rad, min(b.x, b.y));
  vec2 q = abs(p - c) - b;
  float round_ = length(max(q + rad, 0.)) + min(max(q.x, q.y) + rad, 0.) - rad;
  if (uHud < .01) return round_;
  vec2 s = q.y > q.x ? q.yx : q.xy; s.y += rad * .85;
  float ch; const float k = -.41421356;
  if (s.y < 0. && s.y + s.x * k < 0.) ch = s.x;
  else if (s.x < s.y) ch = (s.x + s.y) * .70710678;
  else ch = length(s);
  return mix(round_, ch, uHud);
}
float smin(float a, float b, float k){ if (k < .5) return min(a, b); float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float body(vec2 p){
  float d = box(p, uA, uRA);
  if (uB.z - uB.x > 4.) d = smin(d, box(p, uB, uRB), uKB);
  return d;
}
float shape(vec2 p){ float d = body(p); return uAttach > .01 ? mix(d, smin(d, p.y, uK), uAttach) : d; }

vec3 bg(vec2 p, float lod){
  vec2 uv = clamp(p / uRes, .002, .998);
  return textureLod(uBg, uv, lod).rgb;
}
vec3 frosted(vec2 p){
  vec3 c = bg(p, uFrost) * .22; float r = 2.2 * exp2(uFrost);
  for (int i = 0; i < 8; i++){ float a = float(i) * .7853982; c += bg(p + vec2(cos(a), sin(a)) * r * (i % 2 == 0 ? 1. : .6), uFrost) * .0975; }
  return c;
}
float hexGrid(vec2 p, float s){
  p /= s; vec2 r = vec2(1., 1.7320508), h = r * .5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b;
  g = abs(g); return .5 - max(dot(g, normalize(r)), g.x);
}
vec3 flow(float a){ return mix(uAccent, .5 + .5 * cos(6.2831853 * (a + vec3(.0, .33, .67)) + vec3(.4, 1.6, 3.9)), .55); }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  float d = shape(p), db = body(p - vec2(0., 5.));
  if (d > 46. && db > 46.) { o = vec4(0.); return; }
  float aa = .75 / uDpr, in_ = smoothstep(aa, -aa, d);
  vec2 e = vec2(.75, 0.);
  vec2 n = vec2(shape(p + e.xy) - shape(p - e.xy), shape(p + e.yx) - shape(p - e.yx));
  n /= max(length(n), 1e-4);

  // Perfil de lente: plano en el centro, curvo en el borde.
  float t = clamp(-d / uBevel, 0., 1.), lens = 1. - sqrt(1. - (1. - t) * (1. - t));
  vec2 off = n * lens * uRefr;
  vec3 live;
  if (uLive > .01) {
    vec3 c0 = frosted(p - off);
    if (lens > .02) { live = vec3(frosted(p - off * 1.12).r, c0.g, frosted(p - off * .88).b); } else live = c0;
    live = mix(vec3(dot(live, vec3(.2126, .7152, .0722))), live, 1.35);
  }
  float y = clamp((p.y - max(uA.y, 0.)) / max(uA.w - max(uA.y, 0.), 1.), 0., 1.);
  float lum = uLive > .01 ? dot(textureLod(uBg, clamp((uA.xy + uA.zw) * .5 / uRes, .05, .95), 5.).rgb, vec3(.2126, .7152, .0722)) : .4;

  vec3 tint = mix(vec3(.055, .065, .09), uPlaca, .5); float ta = .26 + .42 * lum, simA = .62;
  if (uStyle > .5) { tint = uPlaca * .6; ta = .58 + .2 * lum; simA = .82; }
  if (uStyle > 1.5) { tint = vec3(0.); ta = 1.; simA = 1.; }
  if (uStyle > 2.5) { tint = uPlaca * .45; ta = .62 + .2 * lum; simA = .86; }
  vec3 sim = mix(tint + .05, tint, y);
  vec3 col = mix(sim, mix(live, tint, ta), uLive);
  float alpha = mix(simA, 1., uLive);

  float glass = uStyle > 1.5 && uStyle < 2.5 ? .25 : 1.;
  vec2 L = normalize(vec2(-.55, -.84));
  float edge = smoothstep(-1.7, -.3, d), fac = dot(n, L);
  float spec = edge * (.16 + .84 * pow(abs(fac), 2.5));
  col += glass * (spec * .62 + lens * lens * .10 + (1. - y) * .035);
  alpha = max(alpha, spec * .7 * glass);

  // Luz viva en el borde cuando está activo.
  vec2 c = (uA.xy + uA.zw) * .5, q = p - c; q.x *= .35;
  float ang = atan(q.y, q.x) / 6.2831853;
  vec3 fl = mix(uStyle > 2.5 ? uAccent : flow(ang + uTime * .12), uGlow, uGlowOn), rim = mix(uAccent, uGlow, uGlowOn);
  float pulse = uActive * (.35 + .65 * uLevel);
  col += fl * pulse * (exp(min(d, 0.) / 2.2) * .9 + exp(min(d, 0.) / 13.) * .32);

  if (uHud > .01) {
    float g = hexGrid(p, 13.), line = smoothstep(.06, .0, g);
    float sweep = exp(-abs(fract(uTime * .22) * 1.5 - .25 - y) * 9.);
    col += uHud * uAccent * line * (.035 + .16 * sweep * uActive + .10 * lens);
    col += uHud * rim * smoothstep(1.1, .0, abs(d + 4.5)) * (.22 + .4 * pulse) * step(.12, fract(ang * 9. + .06));
    col += uHud * rim * edge * .55;
    float corner = smoothstep(.0, .5, abs(n.x * n.y));
    col += uHud * uMetal * corner * smoothstep(2.4, .2, abs(d + 1.5)) * .9;
  }

  // Sombra y halo exteriores.
  float sh = exp(-max(db, 0.) * max(db, 0.) / 300.) * (uStyle > 1.5 && uStyle < 2.5 ? .28 : .34);
  float halo = exp(-max(d, 0.) / 9.) * pulse * .5 * (uStyle > 2.5 ? 1.2 : .8);
  float fade = smoothstep(46., 24., d);
  vec3 outC = fl * halo; float outA = max(sh, halo);
  vec4 ext = vec4(outC, outA) * fade;
  vec4 inn = vec4(min(col, 1.) * alpha, alpha);
  o = mix(ext, inn, in_);
}`;

export class Glass {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL2 no disponible');
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); this.lost = false; this.onRestore?.(); });
  }
  setup() {
    const gl = this.gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; this.u[n] = gl.getUniformLocation(p, n); }
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 44, 56, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  background(source) {
    if (this.lost) return;
    const gl = this.gl;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  resize(w, h, dpr) {
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    this.w = w; this.h = h; this.dpr = dpr;
  }
  draw(s) {
    if (this.lost) return;
    const { gl, u } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uRes, this.w, this.h);
    for (const [k, v] of Object.entries({ uDpr: this.dpr, uTime: s.time, uLevel: s.level, uActive: s.active, uLive: s.live, uStyle: s.style, uHud: s.hud, uAttach: s.attach, uK: s.k, uKB: s.kb, uBevel: s.bevel, uRefr: s.refr, uFrost: s.frost, uRA: s.ra, uRB: s.rb })) if (u[k]) gl.uniform1f(u[k], v);
    gl.uniform4fv(u.uA, s.a); gl.uniform4fv(u.uB, s.b); gl.uniform3fv(u.uAccent, s.accent); gl.uniform3fv(u.uGlow, s.glow); gl.uniform3fv(u.uPlaca, s.placa); gl.uniform3fv(u.uMetal, s.metal); gl.uniform1f(u.uGlowOn, s.glowOn);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
