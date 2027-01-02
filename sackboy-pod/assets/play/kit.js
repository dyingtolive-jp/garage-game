/* Building blocks for the things in the pod: painted textures and a builder that joins
   bevelled, turned and bent parts into one mesh per surface. */
/* rounded boxes, for phones whose browser cannot draw them yet */
{const C=window.CanvasRenderingContext2D&&CanvasRenderingContext2D.prototype;if(C&&!C.roundRect)C.roundRect=function(x,y,w,h,r){r=Math.min((Array.isArray(r)?r[0]:r)||0,w/2,h/2);this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath()}}
window.Kit=(()=>{'use strict';
const PI = Math.PI, V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const pick = (r, a) => a[(r() * a.length) | 0];

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; if (draw) draw(c.getContext('2d'), w, h); return c; }
/* a painted sheet for clothes. For small pictures of them it is painted smaller, which is much quicker */
let small = 1, base = 1; const sheet = (w, h, draw) => { const s = small === 1 ? base : small; return s === 1 ? canvas(w, h, draw) : canvas(Math.max(8, w * s | 0), Math.max(8, h * s | 0), (g) => { g.scale(s, s); draw(g, w, h); }); };
function tex(w, h, draw, rep) {
  const t = new THREE.CanvasTexture(canvas(w, h, draw)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t;
}
const shade = (hex, k) => { const c = new THREE.Color(hex); k < 1 ? c.multiplyScalar(k) : c.lerp(new THREE.Color(0xffffff), k - 1); return c; };
const css = (hex, a = 1) => { const n = new THREE.Color(hex).getHex(THREE.SRGBColorSpace); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };

function star(g, R, k) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 - PI / 2, q = i % 2 ? R * k : R; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); }
function grain(g, w, h, n, a, sz = 2) { for (let i = 0; i < n; i++) { g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * a})` : `rgba(0,0,0,${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, sz, sz); } }

/* ---------- shared surfaces ---------- */
const mats = {};
function surface(k) {
  if (mats[k]) return mats[k]; const o = { color: 0xffffff, envMapIntensity: 0.7 };
  if (k === 'wood') o.map = tex(256, 256, (g) => { const r = rng(5); g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 230; i++) { const x = r() * 256; g.strokeStyle = `rgba(${r() > 0.35 ? '50,34,24' : '255,255,255'},${0.05 + r() * 0.15})`; g.lineWidth = 0.6 + r() * 2.4; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + r() * 10 - 5, 85, x + r() * 10 - 5, 170, x, 256); g.stroke(); } }, [1.6, 1.6]);
  if (k === 'cloth') o.map = tex(256, 256, (g) => { const r = rng(9); g.fillStyle = '#e2e2e2'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) { const a = ((x + y) / 4) % 2; g.fillStyle = `rgba(${a ? '0,0,0' : '255,255,255'},${0.05 + r() * 0.13})`; g.fillRect(x, y, 4, a ? 2 : 3); } }, [5, 5]);
  mats[k] = fuseMat(new THREE.MeshStandardMaterial(o)); return mats[k];
}
const glows = {};
function glowMat(hex, i) { const k = hex + '|' + i; return glows[k] || (glows[k] = new THREE.MeshStandardMaterial({ color: 0x221c14, emissive: hex, emissiveIntensity: i, roughness: 0.4 })); }
let glassM = null; const glass = () => glassM || (glassM = new THREE.MeshPhysicalMaterial({ color: 0xcfe4ea, transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false, envMapIntensity: 1.4 }));

/* every vertex carries its own colour, roughness and metalness */
function fuse(parts) {
  const P = [], N = [], T = [], A = [], S = [], I = []; let v = 0;
  for (const q of parts) { const g = q.g, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = new THREE.Color(q.c === undefined ? 0xffffff : q.c), ix = g.index;
    for (let k = 0; k < p.count; k++) { P.push(p.getX(k), p.getY(k), p.getZ(k)); N.push(n.getX(k), n.getY(k), n.getZ(k)); T.push(u ? u.getX(k) : 0, u ? u.getY(k) : 0); A.push(c.r, c.g, c.b); S.push(0, q.r === undefined ? 0.6 : q.r, q.m || 0); }
    const cnt = ix ? ix.count : p.count; for (let k = 0; k < cnt; k++) I.push((ix ? ix.getX(k) : k) + v); v += p.count; }
  const o = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n); o.setAttribute('position', F(P, 3)); o.setAttribute('normal', F(N, 3)); o.setAttribute('uv', F(T, 2)); o.setAttribute('aC', F(A, 3)); o.setAttribute('aS', F(S, 3)); o.setIndex(I); o.computeBoundingSphere(); return o;
}
function fuseMat(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC; attribute vec3 aS; varying vec3 vFC; varying vec3 vFS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFC=aC; vFS=aS;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFC; varying vec3 vFS;').replace('#include <map_fragment>', 'diffuseColor.rgb*=vFC;\n#include <map_fragment>').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vFS.y;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=vFS.z;');
  }; m.customProgramCacheKey = () => 'fuse'; return m;
}

/* ---------- shapes ---------- */
function rbox(w, h, d, b, n = 1, puff = 0) {
  const H = [w / 2, h / 2, d / 2], P = [], N = [], U = [], I = []; let v0 = 0; b = Math.min(b, Math.min(w, h, d) * 0.499);
  const line = (L) => { const o = []; for (let k = 0; k <= n; k++) o.push([-(L - b), -1 + k / n]); if (puff) for (let k = 1; k < 5; k++) o.push([-(L - b) + 2 * (L - b) * k / 5, 0]); for (let k = 0; k <= n; k++) o.push([L - b, k / n]); return o; };
  for (let a = 0; a < 3; a++) for (let s = -1; s <= 1; s += 2) {
    const u = (a + 1) % 3, v = (a + 2) % 3, A = line(H[u]), B = line(H[v]), long = H[u] > H[v];
    for (const p of A) for (const q of B) { let l = Math.sqrt(1 + p[1] * p[1] + q[1] * q[1]), D = [0, 0, 0], X = [0, 0, 0]; D[a] = s / l; D[u] = p[1] / l; D[v] = q[1] / l; X[a] = s * (H[a] - b) + b * D[a]; X[u] = p[0] + b * D[u]; X[v] = q[0] + b * D[v];
      if (puff) { const x = Math.sign(p[0] + p[1]) * Math.min(1, (Math.abs(p[0]) + b * Math.abs(p[1])) / H[u]), y = Math.sign(q[0] + q[1]) * Math.min(1, (Math.abs(q[0]) + b * Math.abs(q[1])) / H[v]); X[a] += s * puff * (1 - x * x) * (1 - y * y); D[u] += 2 * puff * x * (1 - y * y) / H[u]; D[v] += 2 * puff * y * (1 - x * x) / H[v]; l = Math.hypot(...D); D = D.map((k) => k / l); }
      P.push(...X); N.push(...D); long ? U.push(X[v], X[u]) : U.push(X[u], X[v]); }
    for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < B.length - 1; j++) { const c = v0 + i * B.length + j, e = c + B.length; s > 0 ? I.push(c, e, e + 1, c, e + 1, c + 1) : I.push(c, e + 1, e, c, c + 1, e + 1); } v0 += A.length * B.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
function leafGeo(len, wid, bend, fold) {
  const P = [], I = [], n = 5; for (let i = 0; i <= n; i++) { const t = i / n, w = wid * Math.sin(PI * Math.pow(t, 0.72)) * 0.5 + 0.001, x = len * t * (1 - 0.18 * bend * t), y = -bend * len * 0.42 * t * t + len * 0.10 * t; P.push(x, y + w * fold, -w, x, y, 0, x, y + w * fold, w); }
  for (let i = 0; i < n; i++) { const a = i * 3; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const N = g.attributes.normal, m = (n + 1) * 3, N2 = [], I2 = I.slice(); for (let k = 0; k < m; k++) N2.push(N.getX(k), N.getY(k), N.getZ(k)); for (let k = 0; k < m; k++) N2.push(-N.getX(k), -N.getY(k), -N.getZ(k)); for (let k = 0; k < I.length; k += 3) I2.push(I[k] + m, I[k + 2] + m, I[k + 1] + m);
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P.concat(P), 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N2, 3)); o.setIndex(I2); return o;
}
function blob(r, seed, amt) { const g = new THREE.SphereGeometry(r, 16, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 1 + amt * (Math.sin(x * 4 + seed) * Math.cos(z * 5 + seed * 2) + 0.5 * Math.sin(y * 9 + x * 6 + seed)); p.setXYZ(i, x * r * k, y * r * k, z * r * k); } g.computeVertexNormals(); return g; }
function taper(p, rad, flat = 1, n = 12, s = 10) { const C = new THREE.CatmullRomCurve3(p.map((k) => new V3(...k))), g = new THREE.TubeGeometry(C, n, 1, s, false), a = g.attributes.position, c = new V3(); for (let i = 0; i <= n; i++) { const t = i / n, f = t * (rad.length - 1), k = Math.min(rad.length - 2, Math.floor(f)), r = rad[k] + (rad[k + 1] - rad[k]) * (f - k); C.getPointAt(t, c); for (let j = 0; j <= s; j++) { const q = i * (s + 1) + j; a.setXYZ(q, c.x + (a.getX(q) - c.x) * r, c.y + (a.getY(q) - c.y) * r, c.z + (a.getZ(q) - c.z) * r * flat); } } g.computeVertexNormals(); return g; }

/* ---------- the builder ---------- */
class Q {
  constructor() { this.b = {}; this.g = {}; this.k = 'main'; }
  on(k) { this.k = k || 'main'; return this; }
  add(g, x, y, z, c, o = {}) { if (o.sx || o.sy || o.sz) g.scale(o.sx || 1, o.sy || 1, o.sz || 1); if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); g.translate(x, y, z);
    if (o.glow) { const k = c + '|' + o.glow; (this.g[k] = this.g[k] || { c, i: o.glow, l: [] }).l.push({ g }); } else if (o.glass) (this.gl = this.gl || []).push({ g }); else (this.b[this.k] = this.b[this.k] || []).push({ g, c, r: o.r === undefined ? (this.k === 'cloth' ? 0.95 : this.k === 'wood' ? 0.55 : 0.55) : o.r, m: o.m || 0 }); return this; }
  box(w, h, d, x, y, z, c, o = {}) { const m = Math.min(w, h, d); return this.add(rbox(w, h, d, o.b || Math.min(0.02, m * 0.22), o.n || 1), x, y, z, c, o); }
  cush(w, h, d, x, y, z, c, o = {}) { return this.add(rbox(w, h, d, o.b || Math.min(w, h, d) * 0.34, 2, o.p || Math.min(w, h, d) * 0.16), x, y, z, c, o); }
  cyl(rt, rb, h, x, y, z, c, o) { const b = Math.min(0.012, h * 0.2, Math.max(rt, rb) * 0.25); return this.lathe([[0, -h / 2], [Math.max(0, rb - b), -h / 2], [rb, -h / 2 + b], [rt, h / 2 - b], [Math.max(0, rt - b), h / 2], [0, h / 2]], x, y, z, c, o); }
  lathe(p, x, y, z, c, o = {}) { const q = []; for (let i = 0; i < p.length; i++) { q.push(new THREE.Vector2(p[i][0], p[i][1])); if (i && i < p.length - 1) { const a = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]), b = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]), d = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); if (d > 0.9) q.push(new THREE.Vector2(p[i][0] + 1e-5, p[i][1] + 1e-5)); } } return this.add(new THREE.LatheGeometry(q, o.seg || 18), x, y, z, c, o); }
  tor(R, r, x, y, z, c, o = {}) { return this.add(new THREE.TorusGeometry(R, r, o.rs || 8, o.seg || 24, o.arc || PI * 2), x, y, z, c, o); }
  sph(r, x, y, z, c, o = {}) { return this.add(new THREE.SphereGeometry(r, o.seg || 14, o.seg2 || 10), x, y, z, c, o); }
  rod(a, b, r, c, o = {}) { const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.CylinderGeometry(o.r2 || r, r, d.length(), o.seg || 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); return this.add(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, c, o); }
  pipe(p, r, c, o = {}) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new V3(...q)), !!o.closed), o.n || p.length * 5, r, o.seg || 7, !!o.closed), 0, 0, 0, c, o); }
  ext(pts, depth, x, y, z, c, o = {}) { const s = pts instanceof THREE.Shape ? pts : new THREE.Shape(), b = o.b || 0.01; if (s !== pts) { if (o.spline) s.splineThru(pts.map((p) => new THREE.Vector2(...p))); else pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); } const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: o.cs || 12 }); g.translate(0, 0, -(depth - 2 * b) / 2); return this.add(g, x, y, z, c, o); }
  leaf(x, y, z, len, wid, az, el, c, o = {}) { const g = leafGeo(len, wid, o.bend === undefined ? 0.7 : o.bend, o.fold === undefined ? 0.35 : o.fold); g.rotateZ(el); g.rotateY(-az); return this.add(g, x, y, z, c, { r: o.r || 0.5 }); }
  mesh(x = 0, y = 0, z = 0, ry = 0, s = 1, parent) {
    const G = new THREE.Group(), put = (geo, mat, sh) => { const m = new THREE.Mesh(geo, mat); m.castShadow = sh; m.receiveShadow = true; G.add(m); return m; };
    for (const k in this.b) put(fuse(this.b[k]), surface(k), true); for (const k in this.g) put(fuse(this.g[k].l), glowMat(this.g[k].c, this.g[k].i), false); if (this.gl) put(fuse(this.gl), glass(), false).renderOrder = 3;
    G.position.set(x, y, z); G.rotation.y = ry; G.scale.setScalar(s); if (parent) parent.add(G); return G;
  }
}
const ST = { r: 0.34, m: 0.85 }, DK = { r: 0.5, m: 0.55 }, CH = { r: 0.16, m: 1 }, BR = { r: 0.28, m: 0.9 };
/* soft round shadow for things that should sit on the floor */
let aoT = null; function contact(w, d, op = 0.5) { aoT = aoT || tex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.8)'); q.addColorStop(0.55, 'rgba(0,0,0,.35)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: aoT, transparent: true, opacity: op, depthWrite: false, color: 0x000000 })); m.rotation.x = -PI / 2; m.renderOrder = 1; return m; }

return {sheet,set small(k){small=k},set base(k){base=k},PI,clamp,smooth,rng,pick,canvas,tex,shade,css,star,grain,surface,glowMat,glass,fuse,fuseMat,rbox,leafGeo,blob,taper,Q,ST,contact,V3,lerp,DK,CH,BR};
})();
