/*
 * 賽道旁的風景模型：樹、石頭、觀眾、看台、房子、雲、浮島、熱氣球…
 * 每個函式回傳一個帶頂點顏色的幾何，world.js 再用 InstancedMesh 一次畫很多個
 */
import * as THREE from '../../vendor/three.module.min.js';
import { TAU, ball, box, clamp, cyl, cylX, cylZ, ico, lathe, lerp, mat4, mergeGeos, pipe, plate, rbox, ring, smooth, withDetail } from './meshkit.js';

const C = (c) => new THREE.Color(c);
function rng(s) {
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/* 上色：c 可以是顏色，或 (x, y, z, 法向量, out) => 填 out */
function paint(geo, c) {
  const g = geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const o = new THREE.Color(), v = new THREE.Vector3();
  const fixed = typeof c === 'function' ? null : C(c);
  for (let i = 0; i < p.count; i++) {
    if (fixed) o.copy(fixed);
    else c(p.getX(i), p.getY(i), p.getZ(i), v.fromBufferAttribute(n, i), o);
    o.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
export const part = (geo, c, ...tr) => ({ geo: paint(geo, c), m: tr.length ? mat4(...tr) : null });
export const model = (list) => mergeGeos(list.flat(9));
const flat = (geo) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
};
// 由下到上的漸層
const grad = (y0, y1, c0, c1) => {
  const a = C(c0), b = C(c1);
  return (x, y, z, n, o) => o.copy(a).lerp(b, clamp((y - y0) / (y1 - y0), 0, 1));
};

/* ------------------------------------------------------------------ */
/* 樹                                                                   */
/* ------------------------------------------------------------------ */
// 一層針葉：像裙襬一樣往下垂，邊緣一尖一尖的
function pineTier(r, h, n, cIn, cTip, snow, turn) {
  const pos = [], col = [], idx = [];
  const A = C(cIn), B = C(cTip), W = C('#f7fbff');
  const put = (rr, y, a, c) => {
    pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
    col.push(c.r, c.g, c.b);
  };
  const m = n * 2;
  const mid = A.clone().lerp(B, 0.45);
  put(0, h, 0, snow ? W : mid);
  for (let i = 0; i < m; i++) put(r * 0.46, h * 0.44, turn + (i / m) * TAU, snow ? W : mid);
  for (let i = 0; i < m; i++) {
    const tip = i % 2 === 0;
    put(tip ? r : r * 0.74, tip ? -h * 0.05 : h * 0.1, turn + (i / m) * TAU, snow ? (tip ? W.clone().lerp(B, 0.25) : B) : tip ? B : mid);
  }
  for (let i = 0; i < m; i++) put(r * 0.3, h * 0.16, turn + (i / m) * TAU, A);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    idx.push(0, 1 + j, 1 + i);
    idx.push(1 + i, 1 + j, 1 + m + i, 1 + j, 1 + m + j, 1 + m + i);
    idx.push(1 + m + i, 1 + m + j, 1 + 2 * m + i, 1 + m + j, 1 + 2 * m + j, 1 + 2 * m + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export function pine(o = {}) {
  const list = [part(lathe([[0.46, -0.3], [0.32, 0.4], [0.24, 2.2]], 8), grad(-0.3, 2, '#4a321f', '#7a5534'))];
  const T = [[2.35, 2.5, 1.5], [2.0, 2.3, 2.75], [1.62, 2.1, 3.95], [1.2, 1.9, 5.1], [0.76, 1.8, 6.2]];
  T.forEach(([r, h, y], k) => list.push({ geo: pineTier(r, h, 8, o.dark || '#1f5230', o.light || '#5da64a', o.snow, k * 0.55), m: mat4(0, y, 0) }));
  return model(list);
}
/*
 * 一叢樹葉：幾顆鼓鼓的球，法向量朝外、下暗上亮，看起來蓬鬆柔軟
 */
function foliage(blobs, cLow, cHigh, seed = 1, cy = null) {
  const r = rng(seed);
  let y0 = Infinity, y1 = -Infinity, sx = 0, sy = 0, sz = 0;
  for (const [x, y, z, s] of blobs) {
    y0 = Math.min(y0, y - s * 0.8);
    y1 = Math.max(y1, y + s * 0.9);
    sx += x / blobs.length;
    sy += y / blobs.length;
    sz += z / blobs.length;
  }
  const c0 = C(cLow), c1 = C(cHigh);
  return blobs.map(([x, y, z, s]) => {
    const g = ico(s, 1);
    const p = g.attributes.position, n = g.attributes.normal;
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3(), w = new THREE.Vector3(), o = new THREE.Color();
    const seen = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
      if (!seen.has(key)) seen.set(key, 1 + (r() - 0.5) * 0.24);
      v.multiplyScalar(seen.get(key));
      w.copy(v).normalize();
      v.y *= 0.88;
      p.setXYZ(i, v.x + x, v.y + y, v.z + z);
      const out = new THREE.Vector3(v.x + x - sx, (v.y + y - (cy == null ? sy : cy)) * 1.1, v.z + z - sz).normalize();
      w.lerp(out, 0.5).normalize();
      n.setXYZ(i, w.x, w.y, w.z);
      const t = clamp((v.y + y - y0) / (y1 - y0), 0, 1) * 0.72 + clamp(w.y, 0, 1) * 0.28;
      o.copy(c0).lerp(c1, t * t * (3 - 2 * t)).multiplyScalar(0.94 + (seen.get(key) - 0.88) * 0.5);
      o.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return { geo: g, m: null };
  });
}
export function broadleaf(low = '#2f6b2c', high = '#8ccb52') {
  const bark = grad(0, 3.4, '#4e3622', '#8a6340');
  return model([
    part(lathe([[0.62, -0.3], [0.4, 0.35], [0.29, 1.8], [0.24, 3.4]], 9), bark),
    part(pipe([[0, 2.2, 0], [0.55, 3.0, 0.15], [1.1, 3.9, 0.35]], 0.13, 4, 6), bark),
    part(pipe([[0, 2.4, 0], [-0.5, 3.1, -0.2], [-0.95, 3.9, -0.5]], 0.12, 4, 6), bark),
    foliage([[0, 5.2, 0, 1.95], [1.5, 4.5, 0.5, 1.4], [-1.45, 4.6, -0.5, 1.45], [0.35, 4.4, -1.45, 1.25], [-0.35, 4.3, 1.45, 1.3], [0.5, 6.35, 0.3, 1.2]], low, high, 5, 4.4),
  ]);
}
export function bush(low = '#2f6d2c', high = '#86c552', flowers) {
  const b = [[0, 0.62, 0, 0.95], [0.85, 0.45, 0.25, 0.7], [-0.75, 0.48, -0.25, 0.75], [0.1, 0.42, 0.8, 0.6]];
  const list = [foliage(b, low, high, 9, 0.1)];
  if (flowers) {
    const r = rng(3);
    for (let i = 0; i < 9; i++) {
      const [x, y, z, s] = b[i % 4], a = r() * TAU, e = 0.3 + r() * 0.9;
      list.push(part(ico(0.13, 0), flowers, x + Math.cos(a) * Math.cos(e) * s, y + Math.sin(e) * s * 0.9, z + Math.sin(a) * Math.cos(e) * s));
    }
  }
  return model(list);
}
// 小花：莖、花瓣、花心（花瓣留白，給 instance 顏色染色）
export function flower() {
  const list = [];
  for (let k = 0; k < 3; k++) {
    const x = [0, 0.32, -0.26][k], z = [0, 0.2, 0.28][k], h = [0.5, 0.36, 0.4][k];
    list.push(part(cyl(0.02, 0.025, h, 4), '#4f9a3a', x, h / 2, z));
    for (let i = 0; i < 5; i++) list.push(part(new THREE.CircleGeometry(0.11, 3).rotateX(-Math.PI / 2).translate(0.11, 0, 0), '#ffffff', x, h + 0.01, z, 0, (i / 5) * TAU, 0.25));
    list.push(part(new THREE.OctahedronGeometry(0.06, 0), '#ffe08a', x, h + 0.03, z));
  }
  return model(list);
}
export function grassTuft(c0 = '#3f8a30', c1 = '#9fd66a') {
  const pos = [], col = [], nor = [];
  const a = C(c0), b = C(c1), r = rng(4);
  for (let i = 0; i < 9; i++) {
    const t = r() * TAU, d = r() * 0.22, h = 0.35 + r() * 0.4, l = 0.16 + r() * 0.14;
    const x = Math.cos(t) * d, z = Math.sin(t) * d, px = -Math.sin(t) * 0.05, pz = Math.cos(t) * 0.05;
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(t) * l, h, z + Math.sin(t) * l);
    for (const c of [a, a, b]) col.push(c.r, c.g, c.b);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/* 椰子樹：彎彎的樹幹 + 羽狀的葉子 */
export function palm() {
  const list = [];
  const spine = (t) => new THREE.Vector3(1.9 * t * t, 8.4 * t, 0.2 * Math.sin(t * 3));
  const N = 9;
  for (let k = 0; k < N; k++) {
    const a = spine(k / N), b = spine((k + 1) / N);
    const d = b.clone().sub(a), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const r = lerp(0.33, 0.19, k / N) * (k === 0 ? 1.25 : 1);
    list.push({ geo: paint(cyl(r * 1.12, r * 0.92, L * 1.03, 9, true), grad(-L / 2, L / 2, '#7d6040', '#c09a68')), m: new THREE.Matrix4().compose(a.lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1)) });
  }
  const top = spine(1);
  const pos = [], col = [], nor = [];
  const c0 = C('#1f6b34'), c1 = C('#7cc653'), o = new THREE.Color();
  const F = 11, S = 8;
  for (let f = 0; f < F; f++) {
    const a = (f / F) * TAU + (f % 2) * 0.14, lift = f % 2 ? 0.95 : 0.35, len = f % 2 ? 3.3 : 3.9;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), sd = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const at = (t) => top.clone().addScaledVector(dir, len * t * (1 - 0.12 * t)).add(new THREE.Vector3(0, lift * Math.sin(t * 2.2) - 2.5 * t * t, 0));
    const tri = (p, q, r, t0, t1) => {
      for (const [v, t] of [[p, t0], [q, t0], [r, t1]]) {
        pos.push(v.x, v.y, v.z);
        o.copy(c0).lerp(c1, clamp(t, 0, 1)).toArray(col, col.length);
        nor.push(dir.x * 0.25, 0.95, dir.z * 0.25);
      }
    };
    for (let s = 0; s < S; s++) {
      const t0 = s / S, t1 = (s + 1) / S;
      const w = 0.85 * Math.sin(Math.PI * Math.min(1, t0 * 0.86 + 0.13)) + 0.08;
      const p0 = at(t0), p1 = at(t1);
      for (const sg of [1, -1]) {
        const tip = at(Math.min(1, t1 + 0.1)).addScaledVector(sd, sg * w).add(new THREE.Vector3(0, -w * 0.42, 0));
        tri(p0, p1, tip, 0.15 + t0 * 0.3, 0.75 + t0 * 0.35);
        const mid = p0.clone().lerp(p1, 0.55);
        const tip2 = at(Math.min(1, t1 + 0.02)).addScaledVector(sd, sg * w * 0.8).add(new THREE.Vector3(0, -w * 0.3, 0));
        tri(p0, mid, tip2, 0.1 + t0 * 0.2, 0.5 + t0 * 0.3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  list.push({ geo: g, m: null });
  for (let k = 0; k < 4; k++) list.push(part(ball(0.24, 9, 7), k % 2 ? '#7a5230' : '#8d9a3f', top.x + Math.cos(k * 1.7) * 0.36, top.y - 0.3, top.z + Math.sin(k * 1.7) * 0.36));
  return model(list);
}
/* 仙人掌：有稜的柱子、彎上去的手臂、頭上開花 */
function cactusLimb(path, r) {
  const c = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  const N = 4, R = 10;
  const pos = [], col = [], idx = [];
  const lo = C('#2c6f45'), hi = C('#7fbf5e');
  const fr = c.computeFrenetFrames(N, false);
  for (let i = 0; i <= N + 2; i++) {
    const cap = i > N ? i - N : 0;
    const t = Math.min(1, i / N), p = c.getPoint(t), T = c.getTangent(1), k = Math.min(i, N);
    if (cap) p.addScaledVector(T, r * (cap === 1 ? 0.6 : 0.88));
    const rr = r * (cap === 0 ? 1 : cap === 1 ? 0.76 : 0.02);
    for (let j = 0; j < R; j++) {
      const a = (j / R) * TAU, s = rr * (j % 2 ? 0.84 : 1.06);
      const v = p.clone().addScaledVector(fr.normals[k], Math.cos(a) * s).addScaledVector(fr.binormals[k], Math.sin(a) * s);
      pos.push(v.x, v.y, v.z);
      (j % 2 ? lo : hi).toArray(col, col.length);
      if (i) {
        const q = (i - 1) * R + j, w = (i - 1) * R + ((j + 1) % R);
        idx.push(q, w, q + R, w, w + R, q + R);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, m: null };
}
export function cactus() {
  const bloom = (x, y, z, s) => [0, 1, 2, 3, 4].map((i) => part(ball(0.13 * s, 6, 5), i ? '#ff6fa3' : '#ffd96a', x + (i ? Math.cos((i / 4) * TAU) * 0.13 * s : 0), y + (i ? 0 : 0.06), z + (i ? Math.sin((i / 4) * TAU) * 0.13 * s : 0)));
  return model([
    cactusLimb([[0, -0.4, 0], [0, 2, 0], [0.04, 4, 0], [0, 5.9, 0]], 0.56),
    cactusLimb([[0.2, 2.5, 0], [1.05, 2.55, 0], [1.4, 3.1, 0], [1.42, 4.5, 0]], 0.35),
    cactusLimb([[-0.2, 3.3, 0], [-0.95, 3.35, 0], [-1.24, 3.85, 0], [-1.25, 4.8, 0]], 0.31),
    bloom(0, 6.42, 0, 1.3), bloom(1.42, 4.85, 0, 1),
  ]);
}
export function barrelCactus() {
  const g = new THREE.SphereGeometry(0.62, 20, 9);
  const p = g.attributes.position;
  const lo = C('#2f6b43'), hi = C('#8cc063');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 - 0.16 * (Math.round((a / TAU) * 20 + 20) % 2);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.95, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return model([
    part(g, (x, y, z, n, o) => o.copy(Math.hypot(x, z) > 0.88 * Math.sqrt(Math.max(0, 0.3844 - (y / 0.95) ** 2)) ? hi : lo)),
    [0, 1, 2, 3, 4].map((i) => part(ball(0.1, 6, 5), i ? '#ffb03a' : '#ffe07a', i ? Math.cos((i / 4) * TAU) * 0.12 : 0, 0.6, i ? Math.sin((i / 4) * TAU) * 0.12 : 0)),
  ]);
}
/* 枯樹 */
export function deadTree() {
  const bark = grad(0, 6, '#171211', '#4a3c36');
  const b = (pts, r) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(c, 6, r, 6, false);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 7) / 6, o = c.getPointAt(t);
      p.setXYZ(i, lerp(o.x, p.getX(i), 1.25 - t), lerp(o.y, p.getY(i), 1.25 - t), lerp(o.z, p.getZ(i), 1.25 - t));
    }
    g.computeVertexNormals();
    return part(g, bark);
  };
  return model([
    b([[0, -0.4, 0], [0.12, 1.6, 0.05], [-0.1, 3.4, 0.1], [0.15, 5.6, -0.1]], 0.36),
    b([[0, 2.2, 0], [0.8, 3.1, 0.2], [1.3, 4.4, 0.1], [1.9, 5.0, 0.4]], 0.17),
    b([[0, 2.9, 0], [-0.7, 3.6, -0.2], [-1.0, 4.8, -0.5]], 0.15),
    b([[1.15, 3.9, 0.1], [1.0, 4.7, -0.4], [1.2, 5.4, -0.7]], 0.08),
    b([[0, 3.8, 0.1], [0.2, 4.6, 0.8], [0.0, 5.4, 1.2]], 0.1),
  ]);
}

/* ------------------------------------------------------------------ */
/* 岩石                                                                 */
/* ------------------------------------------------------------------ */
// 被好幾個平面切過的石頭：有大塊的平整切面，不是一團刺刺的
export function rock(seed, base = '#8f8a80', top = '#b5b0a4', o = {}) {
  const r = rng(seed * 977 + 13);
  const g = new THREE.IcosahedronGeometry(1, 2);
  const planes = [];
  for (let i = 0; i < (o.cuts || 13); i++) {
    const n = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
    planes.push([n, 0.62 + r() * 0.26]);
  }
  planes.push([new THREE.Vector3(r() * 0.3, 1, r() * 0.3).normalize(), 0.6 + r() * 0.15]);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of planes) {
      const k = v.dot(n) - d;
      if (k > 0) v.addScaledVector(n, -k);
    }
    p.setXYZ(i, v.x * 1.25, v.y * 1.2, v.z * 1.25);
  }
  const f = flat(g);
  const a = C(base), b = C(top), dk = C(base).multiplyScalar(0.6), cap = o.cap ? C(o.cap) : null;
  return model([part(f, (x, y, z, n, q) => {
    q.copy(dk).lerp(a, smooth(-0.9, 0.1, y)).lerp(b, smooth(0.35, 0.95, n.y) * 0.8);
    if (cap && n.y > 0.45 && y > 0.1) q.copy(cap);
  })]);
}
// 一層一層的沉積岩柱
const STRATA = ['#a9532f', '#c9764a', '#e0a06a', '#b8603a', '#d58a58', '#94452a'];
export function hoodoo(seed) {
  const r = rng(seed * 31 + 7);
  const prof = [];
  let y = -0.05;
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const w = (1 - 0.42 * t) * (0.72 + r() * 0.36) * (i === n - 1 ? 1.12 : 1);
    const h = (1.05 / n) * (0.7 + r() * 0.6);
    prof.push([w * 0.9, y], [w, y + h * 0.25], [w * 0.96, y + h * 0.8], [w * 0.82, y + h]);
    y += h;
  }
  prof.push([0, y + 0.01]);
  const g = withDetail(1, () => lathe(prof, 13)); // 下面要用到剛好 13 段
  const p = g.attributes.position;
  const wob = [];
  for (let i = 0; i <= 13; i++) wob.push(0.82 + r() * 0.36);
  wob[13] = wob[0];
  for (let i = 0; i < p.count; i++) {
    const k = wob[Math.floor(i / prof.length)];
    p.setXYZ(i, p.getX(i) * k + Math.sin(p.getY(i) * 5 + seed) * 0.08, p.getY(i) / y, p.getZ(i) * k);
  }
  const cols = STRATA.map(C);
  return model([part(flat(g), (x, yy, z, nn, o) => o.copy(cols[Math.floor(clamp(yy, 0, 0.999) * 11 + seed) % cols.length]).multiplyScalar(0.92 + nn.y * 0.12))]);
}
export function strataPaint(geo, freq = 0.8, off = 0) {
  const cols = STRATA.map(C);
  return paint(flat(geo), (x, y, z, n, o) => {
    const k = Math.abs(Math.floor(y * freq + off + Math.sin(x * 0.3) * 0.3)) % cols.length;
    o.copy(cols[k]).multiplyScalar(0.92 + n.y * 0.12);
  });
}
// 玄武岩六角柱
export function basalt() {
  return model([part(flat(lathe([[1, 0], [0.96, 0.985], [0.86, 1], [0, 1.0]], 6)), (x, y, z, n, o) => o.set(n.y > 0.5 ? '#ffffff' : '#a8a0a0').multiplyScalar(0.35 + 0.65 * clamp(y, 0, 1)))]);
}
// 黑曜石晶簇
export function obsidian() {
  const r = rng(12);
  const list = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU, s = i ? 0.45 + r() * 0.35 : 1, w = 0.42 * s;
    const g = flat(lathe([[w * 0.8, -0.3], [w, 0.55 * s * 3], [0, s * 3.4]], 5));
    list.push(part(g, (x, y, z, n, o) => o.set('#1a1524').lerp(C('#6d5a94'), clamp(n.x * 0.5 + n.y * 0.4, 0, 1) * 0.8), i ? Math.cos(a) * 0.55 : 0, 0, i ? Math.sin(a) * 0.55 : 0, i ? Math.sin(a) * 0.45 : 0.05, a, i ? -Math.cos(a) * 0.45 : 0));
  }
  return model(list);
}
// 漂浮的火山岩：上面黑、底部熔岩發光
export function lavaRock(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const r = rng(seed * 71 + 5);
  const p = g.attributes.position, v = new THREE.Vector3();
  const planes = [];
  for (let i = 0; i < 12; i++) planes.push([new THREE.Vector3(r() * 2 - 1, r() * 1.4 - 0.5, r() * 2 - 1).normalize(), 0.6 + r() * 0.25]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of planes) {
      const k = v.dot(n) - d;
      if (k > 0) v.addScaledVector(n, -k);
    }
    if (v.y < 0) v.set(v.x * (1 + v.y * 0.55), v.y * 1.7, v.z * (1 + v.y * 0.55));
    p.setXYZ(i, v.x * 1.2, v.y, v.z * 1.2);
  }
  const a = C('#3a302e'), b = C('#6b5650'), hot = C('#ff6a1c'), hot2 = C('#ffc04a');
  return model([part(flat(g), (x, y, z, n, o) => {
    o.copy(a).lerp(b, smooth(0.2, 0.9, n.y));
    o.lerp(hot, smooth(-0.35, -0.95, y)).lerp(hot2, smooth(-0.9, -1.4, y));
  })]);
}

/* ------------------------------------------------------------------ */
/* 天空：雲、浮島、熱氣球                                                   */
/* ------------------------------------------------------------------ */
export function cloud(seed) {
  const r = rng(seed * 53 + 3);
  const top = C('#ffffff'), low = C('#aebfe8');
  const blobs = [[0, 0.32, 0, 0.62]];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + r() * 0.5, d = 0.55 + r() * 0.4;
    blobs.push([Math.cos(a) * d * 1.25, 0.1 + r() * 0.16, Math.sin(a) * d * 0.8, 0.36 + r() * 0.24]);
  }
  blobs.push([0.35, 0.6, 0.1, 0.4], [-0.42, 0.5, -0.05, 0.36]);
  return model(blobs.map(([x, y, z, s]) => {
    const g = ico(s, s > 0.6 ? 2 : 1);
    const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = v.clone().normalize();
      const yy = v.y + y;
      p.setXYZ(i, v.x + x, yy < 0 ? yy * 0.28 : yy, v.z + z); // 底部壓平
      k.lerp(new THREE.Vector3(v.x + x, (v.y + y) * 1.3, v.z + z).normalize(), 0.45).normalize();
      n.setXYZ(i, k.x, k.y, k.z);
    }
    return part(g, (px, py, pz, nn, o) => o.copy(low).lerp(top, clamp(py * 1.3 + 0.28 + nn.y * 0.25, 0, 1)));
  }));
}
export function island(seed) {
  const r = rng(seed * 91 + 17);
  const R = 18;
  const wob = [], wob2 = [];
  for (let i = 0; i <= R; i++) {
    wob.push(0.86 + r() * 0.28);
    wob2.push(0.7 + r() * 0.6);
  }
  wob[R] = wob[0];
  wob2[R] = wob2[0];
  const shape = (pts, fn) => {
    const g = withDetail(1, () => lathe(pts, R));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = Math.floor(i / pts.length);
      const y = p.getY(i), k = fn(y, s);
      p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
    }
    return g;
  };
  // 岩石：一層一層往下縮，底部有尖尖的鐘乳石
  const rk = shape([[0, -1.75], [0.1, -1.5], [0.24, -1.3], [0.27, -1.05], [0.46, -0.9], [0.5, -0.66], [0.72, -0.52], [0.77, -0.3], [0.92, -0.2], [0.96, -0.04]], (y, s) => lerp(wob2[s], wob[s], smooth(-1.4, -0.1, y)));
  const gr = shape([[0.97, -0.17], [1.05, -0.1], [1.06, 0.0], [0.98, 0.09], [0.62, 0.15], [0, 0.19]], (y, s) => (y < 0.1 ? wob[s] * (y < -0.12 ? 0.94 + (s % 2) * 0.06 : 1) : wob[s]));
  const a = C('#6f5a8f'), b = C('#a98fc4'), c = C('#d9c0dc');
  const list = [
    part(flat(rk), (x, y, z, n, o) => o.copy(a).lerp(b, smooth(-1.6, -0.2, y)).lerp(c, smooth(0.2, 0.7, n.y) * 0.7)),
    part(gr, (x, y, z, n, o) => o.set('#3fa35a').lerp(C('#9be874'), smooth(-0.12, 0.12, y))),
  ];
  for (let i = 0; i < 4; i++) {
    const t = r() * TAU, d = 0.25 + r() * 0.35, h = 0.3 + r() * 0.4;
    list.push(part(flat(new THREE.ConeGeometry(0.1 + r() * 0.07, h, 6).rotateX(Math.PI)), grad(-h / 2, h / 2, '#5d4a7c', '#9a82b8'), Math.cos(t) * d, -1.0 - r() * 0.2, Math.sin(t) * d));
  }
  return model(list);
}
export function waterfall() {
  const g = new THREE.CylinderGeometry(0.16, 0.24, 1.7, 8, 6, true, -0.9, 1.8);
  return g.translate(0, -0.85, 0);
}
export function balloon(c1, c2) {
  const seg = 24;
  const prof = [[0.75, -7.2], [1.7, -5.9], [3.6, -3.4], [5.3, -0.6], [5.95, 1.7], [5.5, 3.9], [4.0, 5.6], [2.0, 6.55], [0, 6.85]];
  const env = withDetail(1, () => lathe(prof, seg));
  const p = env.attributes.position;
  const A = C(c1), B = C(c2), W = C('#fff6e0');
  for (let i = 0; i < p.count; i++) {
    const s = Math.floor(i / prof.length);
    const k = s % 2 ? 0.965 : 1.02; // 一瓣一瓣鼓起來
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  env.computeVertexNormals();
  const g = env.toNonIndexed();
  const q = g.attributes.position, col = new Float32Array(q.count * 3), o = new THREE.Color();
  for (let t = 0; t < q.count; t += 3) {
    const x = (q.getX(t) + q.getX(t + 1) + q.getX(t + 2)) / 3, y = (q.getY(t) + q.getY(t + 1) + q.getY(t + 2)) / 3, z = (q.getZ(t) + q.getZ(t + 1) + q.getZ(t + 2)) / 3;
    const s = Math.floor(((Math.atan2(x, z) / TAU + 1) % 1) * seg);
    o.copy(y > 0.4 && y < 2.4 ? W : (s >> 1) % 2 ? A : B);
    for (let k = 0; k < 3; k++) o.toArray(col, (t + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const list = [{ geo: g, m: null }];
  list.push(part(rbox(2.0, 1.35, 2.0, 0.22, 1), grad(-0.7, 0.7, '#7a4d26', '#b98046'), 0, -10.4, 0));
  list.push(part(ring(1.0, 0.13, 6, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4).scale(1.35, 1, 1.35), '#5f3a1c', 0, -9.7, 0));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) list.push(part(pipe([[x * 0.85, -9.8, z * 0.85], [x * 0.55, -7.1, z * 0.55]], 0.05, 1, 4), '#5f4a36'));
  list.push(part(cyl(0.28, 0.2, 0.6, 10), '#9aa2ad', 0, -8.4, 0));
  return model(list);
}

/* ------------------------------------------------------------------ */
/* 觀眾                                                                 */
/* ------------------------------------------------------------------ */
/* 分成衣服、頭、頭髮三份，才能各自染色；pose 0 = 舉雙手、1 = 揮一隻手、2 = 坐著 */
export function personBody(pose) {
  const arm = (s, up) => (up ? pipe([[s * 0.2, 0.62, 0], [s * 0.34, 0.82, 0.03], [s * 0.3, 1.14, 0.05]], 0.062, 2, 5) : pipe([[s * 0.2, 0.62, 0], [s * 0.31, 0.42, 0.04], [s * 0.2, 0.28, 0.24]], 0.062, 2, 5));
  return model([
    part(lathe([[0.2, 0], [0.225, 0.12], [0.235, 0.45], [0.2, 0.64], [0.09, 0.73]], 9), '#ffffff'),
    part(arm(1, pose < 2), '#ffffff'),
    part(arm(-1, pose < 1), '#ffffff'),
  ]);
}
export function personHead(pose) {
  const hand = (s, up) => (up ? part(ball(0.075, 6, 5), '#ffffff', s * 0.3, 1.2, 0.05) : part(ball(0.075, 6, 5), '#ffffff', s * 0.18, 0.26, 0.29));
  return model([part(ball(0.19, 11, 8), '#ffffff', 0, 0.9, 0), hand(1, pose < 2), hand(-1, pose < 1)]);
}
export function personHair() {
  return model([part(new THREE.SphereGeometry(0.21, 8, 3, 0, TAU, 0, 1.75), '#ffffff', 0, 0.92, -0.035, -0.32, 0, 0)]);
}

/* ------------------------------------------------------------------ */
/* 建築、道路設施                                                          */
/* ------------------------------------------------------------------ */
export function barn() {
  const red = '#b5342c', white = '#f5efe4';
  // 雙折屋頂的穀倉
  const prof = [[-3.6, 0], [3.6, 0], [3.6, 4.2], [2.7, 6.4], [0, 7.9], [-2.7, 6.4], [-3.6, 4.2]];
  const list = [part(plate(prof, 10, 0), grad(0, 6, '#9c2a25', '#c9443a'))];
  const roof = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    return part(box(L + 0.35, 0.22, 10.9), '#4c4f5a', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.12, 0, 0, 0, Math.atan2(dy, dx));
  };
  list.push(roof([-3.85, 3.7], [-2.7, 6.4]), roof([-2.7, 6.4], [0, 7.95]), roof([0, 7.95], [2.7, 6.4]), roof([2.7, 6.4], [3.85, 3.7]));
  for (const s of [1, -1]) {
    const z = s * 5.02;
    list.push(part(box(3.0, 3.4, 0.12), red, 0, 1.7, z), part(box(3.3, 0.24, 0.18), white, 0, 3.45, z), part(box(0.2, 3.5, 0.2), white, 0, 1.7, z));
    for (const x of [-1.55, 1.55]) list.push(part(box(0.22, 3.5, 0.18), white, x, 1.75, z));
    for (const x of [-0.78, 0.78]) for (const r of [1, -1]) list.push(part(box(0.14, 3.55, 0.16), white, x, 1.7, z, 0, 0, r * 0.42));
    list.push(part(box(1.5, 1.4, 0.12), '#3a2320', 0, 5.4, z), part(box(1.75, 0.2, 0.18), white, 0, 6.15, z), part(box(1.75, 0.2, 0.18), white, 0, 4.65, z));
    for (const x of [-3.55, 3.55]) list.push(part(box(0.24, 4.2, 0.24), white, x, 2.1, s * 4.98));
  }
  // 儲糧塔
  list.push(part(lathe([[1.9, 0], [1.9, 9.6]], 20), grad(0, 9.6, '#b9bcc0', '#e9e6de'), 6.6, 0, -1));
  for (let i = 1; i < 6; i++) list.push(part(ring(1.92, 0.07, 5, 22), '#8c9098', 6.6, i * 1.7, -1, Math.PI / 2, 0, 0));
  list.push(part(lathe([[2.05, 9.5], [1.9, 10.3], [1.2, 11.2], [0, 11.6]], 20), '#8f3a34', 6.6, 0, -1));
  // 木柵欄
  for (let i = 0; i < 7; i++) list.push(part(box(0.2, 1.3, 0.2), white, -9 + i * 2.2, 0.65, 8.4));
  for (const y of [0.5, 1.0]) list.push(part(box(13.4, 0.16, 0.08), white, -2.4, y, 8.4));
  return model(list);
}
export function cabin() {
  const list = [];
  const log = (x, y, z, L, ry) => part(cylX(0.27, 0.27, L, 8), y % 1 > 0.45 ? '#7f5430' : '#94653c', x, y, z, 0, ry, 0);
  for (let i = 0; i < 8; i++) {
    const y = 0.27 + i * 0.5;
    list.push(log(0, y, 2.9, 7.6, 0), log(0, y, -2.9, 7.6, 0), log(3.4, y + 0.02, 0, 6.6, Math.PI / 2), log(-3.4, y + 0.02, 0, 6.6, Math.PI / 2));
  }
  // 山牆
  for (const s of [1, -1]) list.push(part(plate([[-3.1, 0], [3.1, 0], [0, 2.7]], 0.5, 0), '#8a5c36', s * 3.4, 4.1, 0, 0, Math.PI / 2, 0));
  for (const s of [1, -1]) {
    list.push(part(rbox(8.6, 0.2, 4.6, 0.05, 1), '#5e3f28', 0, 5.32, s * 1.85, s * 0.72, 0, 0));
    list.push(part(rbox(8.9, 0.42, 4.75, 0.2, 2), grad(-0.2, 0.2, '#cfdcec', '#ffffff'), 0, 5.66, s * 1.9, s * 0.72, 0, 0));
  }
  list.push(part(rbox(8.9, 0.5, 1.0, 0.22, 2), '#ffffff', 0, 7.0, 0));
  // 門窗
  list.push(part(box(1.3, 2.4, 0.16), '#4c3220', -1.3, 1.3, 3.2), part(ball(0.08, 6, 5), '#e0b050', -0.85, 1.3, 3.32));
  for (const [x, y, z, ry] of [[1.5, 2.2, 3.2, 0], [3.7, 2.2, 0.6, Math.PI / 2], [-3.7, 2.2, -0.4, Math.PI / 2]]) {
    list.push(part(box(1.75, 1.45, 0.14), '#e9dcc4', x, y, z, 0, ry, 0));
    list.push(part(rbox(1.9, 0.2, 0.36, 0.08, 1), '#ffffff', x, y - 0.78, z, 0, ry, 0));
  }
  // 石頭煙囪
  list.push(part(rbox(1.1, 4.2, 1.1, 0.12, 1), grad(-2, 2, '#6d6a6c', '#a09c9a'), -2.1, 6.6, -1.4), part(rbox(1.3, 0.34, 1.3, 0.14, 1), '#ffffff', -2.1, 8.8, -1.4));
  // 柴堆
  for (let i = 0; i < 6; i++) list.push(part(cylZ(0.2, 0.2, 1.2, 7), i % 2 ? '#a8754a' : '#8f6039', -4.4 - (i % 3) * 0.4 - (i > 2 ? 0.2 : 0), 0.2 + (i > 2 ? 0.34 : 0), 1.6));
  return model(list);
}
// 會發光的窗戶（跟 cabin 同一個座標系）
export function cabinGlow() {
  return model([[1.5, 2.2, 3.29, 0], [3.79, 2.2, 0.6, Math.PI / 2], [-3.79, 2.2, -0.4, Math.PI / 2]].flatMap(([x, y, z, ry]) => [-0.38, 0.38].flatMap((u) => [-0.3, 0.3].map((v) => part(box(0.64, 0.48, 0.05), '#ffd27a', x + (ry ? 0 : u), y + v, z + (ry ? u : 0), 0, ry, 0)))));
}
export function snowman() {
  const snow = (x, y, z, n, o) => o.set('#c9d8ea').lerp(C('#ffffff'), clamp(n.y * 0.6 + 0.6, 0, 1));
  const list = [
    part(ball(1.1, 18, 13), snow, 0, 0.95, 0, 0, 0, 0, 1, 0.92, 1), part(ball(0.82, 18, 13), snow, 0, 2.35, 0), part(ball(0.58, 18, 13), snow, 0, 3.45, 0),
    part(new THREE.ConeGeometry(0.1, 0.7, 8).rotateX(Math.PI / 2), '#ff7a1a', 0, 3.42, 0.82),
    part(ring(0.6, 0.14, 8, 20), '#e0263a', 0, 2.98, 0, Math.PI / 2, 0, 0), part(rbox(0.26, 0.85, 0.12, 0.05, 1), '#e0263a', 0.32, 2.56, 0.72, 0.12, 0, -0.12),
    part(lathe([[0.72, 0], [0.72, 0.06], [0.45, 0.07], [0.45, 0.07], [0.42, 0.62], [0, 0.62]], 18), '#24242c', 0, 3.84, 0, -0.1, 0, 0.08), part(cyl(0.455, 0.455, 0.14, 18, true), '#e0263a', 0, 3.98, 0.0, -0.1, 0, 0.08),
  ];
  for (const s of [1, -1]) {
    list.push(part(ball(0.075, 8, 6), '#17171c', s * 0.2, 3.6, 0.5));
    list.push(part(pipe([[s * 0.7, 2.5, 0], [s * 1.3, 2.8, 0.1], [s * 1.75, 3.35, 0.1]], 0.05, 3, 5), '#6b4a2e'), part(pipe([[s * 1.4, 2.92, 0.1], [s * 1.8, 2.9, 0.15]], 0.035, 1, 5), '#6b4a2e'));
  }
  for (let i = 0; i < 3; i++) list.push(part(ball(0.075, 8, 6), '#17171c', 0, 2.7 - i * 0.32, 0.76 + (i === 1 ? 0.06 : 0.02)));
  for (let i = -2; i <= 2; i++) list.push(part(ball(0.045, 6, 5), '#17171c', i * 0.11, 3.24 + i * i * 0.022, 0.53));
  return model(list);
}
/* 風力發電機：塔身、機艙；葉片另外一份（會轉） */
export function windTower() {
  return model([
    part(lathe([[1.5, 0], [1.25, 5], [0.72, 26]], 18), '#f2f4f6'),
    part(lathe([[1.9, -0.4], [1.9, 0.3], [1.6, 0.4]], 18), '#b9bec6'),
    part(cyl(1.16, 1.2, 0.8, 18), '#e0463a', 0, 6.2, 0),
  ]);
}
export function windNacelle() {
  return model([part(rbox(1.7, 1.7, 4.0, 0.6, 3), '#f2f4f6', 0, 0.3, -0.5), part(rbox(1.72, 0.3, 2.4, 0.12, 1), '#e0463a', 0, 0.45, -0.7)]);
}
export function windBlades() {
  const list = [part(lathe([[0.75, 0], [0.7, 0.5], [0.42, 1.0], [0, 1.25]], 18, 'z'), '#f2f4f6')];
  for (let k = 0; k < 3; k++) {
    const g = plate([[-0.22, 0.4], [0.22, 0.4], [0.62, 2.4], [0.4, 6], [0.12, 12.6], [-0.06, 13], [-0.18, 12.6], [-0.3, 4]], 0.2, 0.07);
    list.push(part(g, (x, y, z, n, o) => o.set(y > 11.2 ? '#e0463a' : '#f6f7f9'), 0, 0, 0.45, 0, 0, (k / 3) * TAU));
  }
  return model(list);
}
export function hayBale() {
  const pts = [[0, -0.7], [0.82, -0.7], [0.93, -0.62], [0.95, 0], [0.93, 0.62], [0.82, 0.7], [0, 0.7]];
  const side = (x, y, z, n, o) => o.set(Math.abs(n.x) > 0.6 ? (Math.floor(Math.hypot(y, z) * 9) % 2 ? '#d9b357' : '#c49a42') : '#e6c56c');
  return model([part(lathe(pts, 22, 'x'), side), part(cylX(0.962, 0.962, 0.05, 22, true), '#f4efe2', 0.3), part(cylX(0.962, 0.962, 0.05, 22, true), '#f4efe2', -0.3)]);
}
export function lighthouse() {
  const list = [part(flat(lathe([[4.4, -2], [4.1, 0.4], [3.4, 1.0], [0, 1.0]], 9)), '#8d877c')];
  const r = (y) => lerp(2.7, 1.55, y / 24);
  for (let k = 0; k < 6; k++) list.push(part(cyl(r(k * 4 + 4), r(k * 4), 4, 26, true), k % 2 ? '#e0322f' : '#fbf8f0', 0, k * 4 + 3, 0));
  list.push(part(lathe([[1.55, 25], [2.4, 25.4], [2.4, 25.7], [1.3, 25.7]], 26), '#2f333c'));
  list.push(part(ring(2.3, 0.05, 5, 30), '#2f333c', 0, 26.7, 0, Math.PI / 2, 0, 0));
  for (let i = 0; i < 14; i++) list.push(part(cyl(0.035, 0.035, 1.0, 4), '#2f333c', Math.cos((i / 14) * TAU) * 2.3, 26.2, Math.sin((i / 14) * TAU) * 2.3));
  for (let i = 0; i < 8; i++) list.push(part(cyl(0.05, 0.05, 2.5, 4), '#2f333c', Math.cos((i / 8) * TAU) * 1.36, 26.95, Math.sin((i / 8) * TAU) * 1.36));
  list.push(part(lathe([[1.75, 28.1], [1.5, 28.5], [0.7, 29.5], [0.14, 29.9], [0.1, 30.8], [0, 30.8]], 22), '#d42c2a'));
  list.push(part(rbox(1.2, 2.2, 0.3, 0.1, 1), '#5a3a24', 0, 2.1, 2.62));
  for (const y of [9, 16]) list.push(part(rbox(0.6, 1.0, 0.3, 0.1, 1), '#2f3f56', 0, y, r(y) - 0.02));
  return model(list);
}
export function sailboat(c1, c2 = '#ffffff') {
  // 船身：中間寬、兩頭尖
  const N = 14, R = 7;
  const pos = [], col = [], idx = [];
  const w = C('#ffffff'), b = C(c1), d = C('#8b5e36');
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = lerp(-3.2, 3.6, t);
    const hw = 1.25 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.75, top = 0.85 + 0.5 * t * t, keel = -0.55 + 0.9 * t ** 4;
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * Math.PI, x = -Math.cos(a) * hw, y = lerp(top, keel, Math.sin(a) ** 0.6);
      pos.push(x, y, z);
      (y > top - 0.3 ? b : w).toArray(col, col.length);
      if (i && j) {
        const q = i * (R + 1) + j;
        idx.push(q, q - 1, q - R - 1, q - 1, q - R - 2, q - R - 1);
      }
    }
  }
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  h.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  h.setIndex(idx);
  h.computeVertexNormals();
  const back = plate([[-0.85, 0.85], [0.85, 0.85], [0.6, 0], [0, -0.3], [-0.6, 0]], 0.1, 0);
  // 鼓起來的帆
  const sail = (A, B, D, belly, c, stripe) => {
    const g = new THREE.BufferGeometry(), p = [], cc = [], ix = [], n = 7;
    const pa = new THREE.Vector3(...A), pb = new THREE.Vector3(...B), pd = new THREE.Vector3(...D);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const u = i / n, v = (j / n) * (1 - u);
      const q = pa.clone().multiplyScalar(1 - u - v).addScaledVector(pb, u).addScaledVector(pd, v);
      q.x += belly * 27 * (1 - u - v + 0.05) * (u + 0.05) * (v + 0.02);
      p.push(q.x, q.y, q.z);
      C(stripe && u > 0.28 && u < 0.46 ? stripe : c).toArray(cc, cc.length);
      if (i && j) {
        const k = i * (n + 1) + j;
        ix.push(k, k - 1, k - n - 1, k - 1, k - n - 2, k - n - 1);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    return { geo: g, m: null };
  };
  return model([
    { geo: h, m: null }, part(back, '#ffffff', 0, 0.02, -3.2),
    part(plate([[-0.8, -3.1], [0.8, -3.1], [1.2, -1], [1.15, 1], [0, 3.3], [-1.15, 1], [-1.2, -1]], 0.08, 0).rotateX(Math.PI / 2), d, 0, 0.86, 0),
    part(rbox(1.2, 0.6, 1.7, 0.2, 2), '#ffffff', 0, 1.15, 0.9),
    part(cyl(0.05, 0.09, 9.6, 7), '#c9a876', 0, 5.4, 0.2), part(cylZ(0.05, 0.05, 3.3, 6), '#c9a876', 0, 1.75, -1.5),
    sail([0, 1.9, 0.05], [0, 9.9, 0.15], [0, 1.9, -3.1], 0.55, c2, c1), sail([0, 1.6, 3.4], [0, 8.6, 0.35], [0, 1.6, 0.6], 0.4, c1),
  ]);
}
/* 沙灘傘 + 躺椅 */
export function beachSet(c1, c2 = '#ffffff', c3 = '#ffd23f') {
  const n = 16;
  const um = withDetail(1, () => lathe([[1.95, -0.08], [1.9, 0], [1.5, 0.34], [0.8, 0.62], [0, 0.74]], n)).toNonIndexed();
  const p = um.attributes.position, col = new Float32Array(p.count * 3);
  for (let t = 0; t < p.count; t += 3) {
    const x = p.getX(t) + p.getX(t + 1) + p.getX(t + 2), z = p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2);
    const c = C((Math.floor(((Math.atan2(x, z) / TAU + 1) % 1) * n) >> 1) % 2 ? c1 : c2);
    for (let k = 0; k < 3; k++) c.toArray(col, (t + k) * 3);
  }
  um.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const list = [
    { geo: um, m: mat4(0.28, 2.35, 0, 0, 0, -0.12) }, part(cyl(0.045, 0.045, 3.2, 7), '#f4f1ea', 0.1, 1.5, 0, 0, 0, -0.12), part(ball(0.09, 8, 6), c3, 0.37, 3.12, 0),
  ];
  const chair = (x) => [
    part(rbox(0.72, 0.08, 1.35, 0.03, 1), c1, x, 0.36, 0.35), part(rbox(0.72, 0.08, 0.95, 0.03, 1), c1, x, 0.66, -0.66, 0.72, 0, 0), part(rbox(0.44, 0.13, 0.24, 0.05, 1), c2, x, 0.94, -0.86, 0.72, 0, 0),
    ...[[-0.3, 0.9], [0.3, 0.9], [-0.3, -0.2], [0.3, -0.2]].map(([a, z]) => part(box(0.06, 0.36, 0.06), '#b98a55', x + a, 0.18, z)),
  ];
  list.push(...chair(1.15), ...chair(-0.95), part(ball(0.26, 12, 9), (x, y, z, nn, o) => o.set(Math.floor(((Math.atan2(x, z) / TAU + 1) % 1) * 6) % 2 ? '#ffffff' : c3), 0.2, 0.26, 1.5));
  return model(list);
}
/* 路燈：彎臂 */
export function streetLamp() {
  return model([
    part(lathe([[0.3, 0], [0.28, 0.5], [0.17, 0.62], [0.12, 5], [0.1, 8.4]], 10), '#40444f'),
    part(pipe([[0, 8.3, 0], [0, 9.1, 0.25], [0, 9.45, 1.1], [0, 9.42, 2.3]], 0.075, 5, 7), '#40444f'),
    part(rbox(0.62, 0.2, 1.3, 0.09, 1), '#555a66', 0, 9.42, 2.6),
  ]);
}
export function trafficCone() {
  const rr = (y) => 0.31 - y * 0.29;
  return model([
    part(rbox(0.78, 0.08, 0.78, 0.03, 1), '#e85c12', 0, 0.04, 0), part(lathe([[rr(0), 0.08], [rr(0.9), 0.96], [0.03, 0.99], [0, 0.99]], 14), '#ff6d1a'),
    part(cyl(rr(0.46) + 0.004, rr(0.28) + 0.004, 0.18, 14, true), '#ffffff', 0, 0.45, 0), part(cyl(rr(0.74) + 0.004, rr(0.6) + 0.004, 0.13, 14, true), '#ffffff', 0, 0.75, 0),
  ]);
}
export function tireStack(n = 4, band = '#e0263a') {
  const t = lathe([[0.42, -0.2], [0.5, -0.26], [0.78, -0.26], [0.88, -0.16], [0.9, 0], [0.88, 0.16], [0.78, 0.26], [0.5, 0.26], [0.42, 0.2]], 18);
  const list = [];
  for (let i = 0; i < n; i++) list.push(part(t, i === n - 1 || i === n - 3 ? (i === n - 1 ? band : '#f4f4f4') : '#2b2c31', Math.sin(i * 2.4) * 0.03, 0.27 + i * 0.53, Math.cos(i * 1.7) * 0.03));
  return model(list);
}
/* 防撞桶：橘白相間 */
export function crashBarrel() {
  return model([
    part(lathe([[0.46, 0], [0.48, 0.06], [0.46, 0.34], [0.46, 0.34], [0.44, 0.36], [0.45, 0.68], [0.45, 0.68], [0.42, 1.0], [0.38, 1.04], [0, 1.04]], 18), '#ff6d1a'),
    part(cyl(0.468, 0.472, 0.17, 18, true), '#ffffff', 0, 0.26, 0), part(cyl(0.45, 0.458, 0.17, 18, true), '#ffffff', 0, 0.68, 0),
  ]);
}
/* 桁架：四根主管 + 斜撐，從 y=0 到 H（門柱、看板柱） */
export function truss(H, w = 0.9, col = '#cfd4dc', r = 0.065) {
  const h = w / 2, list = [];
  const step = H / Math.max(1, Math.round(H / (w * 1.15)));
  for (const [x, z] of [[h, h], [h, -h], [-h, h], [-h, -h]]) list.push(part(cyl(r, r, H, 7), col, x, H / 2, z));
  for (let y = 0, k = 0; y < H - 0.01; y += step, k++) {
    const s = k % 2 ? 1 : -1;
    for (const f of [h, -h]) {
      list.push(part(pipe([[-s * h, y, f], [s * h, y + step, f]], r * 0.55, 1, 5), col), part(pipe([[f, y, s * h], [f, y + step, -s * h]], r * 0.55, 1, 5), col));
      list.push(part(cylX(r * 0.5, r * 0.5, w, 5), col, 0, y + step, f), part(cylZ(r * 0.5, r * 0.5, w, 5), col, f, y + step, 0));
    }
  }
  return model(list);
}
/* 充氣拱門（存檔點）：跨 2*hw 寬、高 H，一節一節彩色 */
export function inflatableArch(hw, H, c1, c2, r = 0.72) {
  const c = new THREE.CatmullRomCurve3([[-hw, 0, 0], [-hw, H * 0.5, 0], [-hw * 0.93, H * 0.86, 0], [-hw * 0.7, H, 0], [0, H * 1.03, 0], [hw * 0.7, H, 0], [hw * 0.93, H * 0.86, 0], [hw, H * 0.5, 0], [hw, 0, 0]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  const S = 72, R = 8;
  let g = new THREE.TubeGeometry(c, S, r, R, false);
  const p = g.attributes.position;
  for (let i = 0; i <= S; i++) {
    const o = c.getPointAt(i / S), k = 1 - 0.12 * (i % 4 === 0 ? 1 : 0); // 每一節之間縮一下
    for (let j = 0; j <= R; j++) {
      const q = i * (R + 1) + j;
      p.setXYZ(q, lerp(o.x, p.getX(q), k), lerp(o.y, p.getY(q), k), lerp(o.z, p.getZ(q), k));
    }
  }
  g.computeVertexNormals();
  // 顏色一節一節分開（不要漸層）
  g = g.toNonIndexed();
  const a = C(c1), b = C(c2), col = [];
  for (let i = 0; i < S; i++) for (let j = 0; j < R * 6; j++) (Math.floor(i / 4) % 2 ? a : b).toArray(col, col.length);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return model([{ geo: g, m: null }, ...[-hw, hw].map((x) => part(rbox(r * 2.6, 0.5, r * 2.6, 0.2, 2), c1, x, 0.2, 0))]);
}
// 三角旗／刀旗
export function featherFlag() {
  const pts = [[0.05, 1.2], [0.75, 1.35], [0.92, 3.2], [0.7, 4.5], [0.1, 5.1]];
  return model([part(cyl(0.03, 0.045, 5.2, 6), '#e8eaee', 0, 2.6, 0), part(plate(pts, 0.03, 0), '#ffffff')]);
}
