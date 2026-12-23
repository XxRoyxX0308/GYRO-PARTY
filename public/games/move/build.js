/*
 * 搬家大作戰 — 建模工具
 *
 *   Model    把很多小零件依「材質」合併成幾個 mesh（顏色存在頂點上，所以同一種質感只要畫一次）
 *   limb     粗細會變的管子（手腳、尾巴、樹枝、動物身體）
 *   skin     貼在曲面上的一片布（吊帶褲、頭髮、帽子、口袋），邊緣有厚度
 *   canvasTex  用 canvas 畫的貼圖
 *
 * 圓角方塊、車床、擠出這些基本形狀跟體感賽車共用 race/meshkit.js
 */
import * as THREE from '../../vendor/three.module.min.js';
import * as K from '../race/meshkit.js';

const { TAU, clamp, mat4, mergeGeos } = K;
export * from '../race/meshkit.js';

/* ------------------------------------------------------------------ */
/* 基本形狀：段數依實際大小決定（單位是公尺，遠遠看 1 公分的東西不需要 18 邊形）      */
/* 效能比好看重要：要在內顯上跑 60 格                                       */
/* ------------------------------------------------------------------ */
const bySize = (r, table) => table.find(([m]) => r < m)[1];
export function ball(r, a = 18, b = 12) {
  const n = bySize(r, [[0.012, 5], [0.03, 7], [0.07, 9], [0.2, 12], [1e9, 14]]);
  return K.ball(r, Math.min(a, n), Math.min(b, Math.max(3, Math.round(n * 0.62))));
}
const cylSeg = (r) => bySize(r, [[0.015, 5], [0.04, 7], [0.1, 10], [0.25, 14], [1e9, 18]]);
export const cyl = (r1, r2, h, seg = 18, open = false) => K.cyl(r1, r2, h, Math.min(seg, cylSeg(Math.max(r1, r2))), open);
export const cylX = (r1, r2, h, seg, open) => cyl(r1, r2, h, seg, open).rotateZ(-Math.PI / 2);
export const cylZ = (r1, r2, h, seg, open) => cyl(r1, r2, h, seg, open).rotateX(Math.PI / 2);
export const ring = (r, t, a = 8, b = 28, arc = TAU) => K.ring(r, t, Math.min(a, t < 0.012 ? 4 : t < 0.03 ? 5 : 7), Math.min(b, bySize(r, [[0.05, 9], [0.12, 14], [0.25, 18], [1e9, 24]])), arc);
export const lathe = (pts, seg = 24, axis, arc) => K.lathe(pts, Math.min(seg, cylSeg(Math.max(...pts.map((p) => p[0]))) + 2), axis, arc);
export const pipe = (pts, r, seg = 8, rad = 7, closed = false, tension = 0.5) => K.pipe(pts, r, Math.min(seg, r < 0.012 ? 3 : 4), Math.min(rad, r < 0.012 ? 4 : r < 0.03 ? 5 : 8), closed, tension);
// 圓角方塊：平常只切一刀斜角（44 面），法向量抹圓看起來就是圓角；s >= 2 才真的做圓
const CH = (() => {
  // 單位方塊每個角拆成 3 個點（各屬於一個面）
  const v = [], idx = [], at = new Map();
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let f = 0; f < 3; f++) {
    at.set(`${x},${y},${z},${f}`, v.length);
    v.push([x, y, z, f]);
  }
  const g = (x, y, z, f) => at.get(`${x},${y},${z},${f}`);
  const tri = (a, b, c) => {
    // 朝外的方向
    const p = [a, b, c].map((i) => {
      const [x, y, z, f] = v[i];
      return new THREE.Vector3(x * (f === 0 ? 1 : 0.8), y * (f === 1 ? 1 : 0.8), z * (f === 2 ? 1 : 0.8));
    });
    const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]));
    idx.push(...(n.dot(p[0].clone().add(p[1]).add(p[2])) > 0 ? [a, b, c] : [a, c, b]));
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  for (let f = 0; f < 3; f++) for (const s of [-1, 1]) {
    const q = (p, r) => g(...[0, 1, 2].map((k) => (k === f ? s : k === (f + 1) % 3 ? p : r)), f);
    quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1));
  }
  for (let e = 0; e < 3; e++) for (const p of [-1, 1]) for (const r of [-1, 1]) {
    const f1 = (e + 1) % 3, f2 = (e + 2) % 3, c = (s, f) => g(...[0, 1, 2].map((k) => (k === e ? s : k === f1 ? p : r)), f);
    quad(c(-1, f1), c(1, f1), c(1, f2), c(-1, f2));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(g(x, y, z, 0), g(x, y, z, 1), g(x, y, z, 2));
  return { v, idx };
})();
export function rbox(w, h, d, r = 0.05, s = 2) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  if (r < 0.007 || Math.max(w, h, d) < 0.05) return K.box(w, h, d);
  if (s >= 2 && r > 0.03) return K.rbox(w, h, d, r, s >= 3 && r > 0.07 ? 2 : 1);
  const n = CH.v.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  CH.v.forEach(([x, y, z, f], i) => {
    const S = [x, y, z], H = [w / 2, h / 2, d / 2], c = r * 0.75;
    const p = S.map((q, k) => q * (H[k] - (k === f ? 0 : c)));
    pos.set(p, i * 3);
    // 法向量：主要朝自己那一面，稍微往角落斜
    const m = S.map((q, k) => q * (k === f ? 1 : 0.24)), l = Math.hypot(...m);
    nor.set(m.map((q) => q / l), i * 3);
    uv.set([p[f === 0 ? 2 : 0] / (f === 0 ? d : w) + 0.5, p[f === 1 ? 2 : 1] / (f === 1 ? d : h) + 0.5], i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(CH.idx);
  return g;
}
// 圓球狀的多面體：共用頂點（three 內建的每個面都各存一份，頂點多 6 倍）
const icoCache = new Map();
export function ico(r, d = 0) {
  if (!icoCache.has(d)) {
    const src = new THREE.IcosahedronGeometry(1, d).attributes.position, map = new Map(), pos = [], idx = [];
    for (let i = 0; i < src.count; i++) {
      const p = [src.getX(i), src.getY(i), src.getZ(i)], k = p.map((q) => q.toFixed(3)).join();
      if (!map.has(k)) {
        map.set(k, map.size);
        pos.push(...p);
      }
      idx.push(map.get(k));
    }
    icoCache.set(d, [pos, idx]);
  }
  const [pos, idx] = icoCache.get(d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((q) => q * r), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  return g;
}
// 六個面照順序排、每面貼圖 0~1（紙箱、積木要用）
export const faceBox = (w, h, d, r) => K.rbox(w, h, d, r, 1);
export const C = (c) => new THREE.Color(c);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
// 顏色調亮（k > 0）/ 調暗（k < 0）
const _hsl = {};
export function shade(c, k) {
  const o = C(c);
  if (k < 0) return o.multiplyScalar(1 + k);
  o.getHSL(_hsl, THREE.SRGBColorSpace); // 用 HSL 調亮，才不會變成灰灰的
  return o.setHSL(_hsl.h, _hsl.s, _hsl.l + (1 - _hsl.l) * k, THREE.SRGBColorSpace);
}
export const mix = (a, b, k) => C(a).lerp(C(b), k);

/* ------------------------------------------------------------------ */
/* 材質：同一種質感共用一個，顏色在頂點上                                     */
/* ------------------------------------------------------------------ */
const FINISH = {
  matte: { roughness: 0.92 }, // 布、紙、牆、石頭
  satin: { roughness: 0.5 }, // 木頭、烤漆
  gloss: { roughness: 0.14 }, // 陶瓷、塑膠
  metal: { roughness: 0.28, metalness: 0.85 },
  leaf: { roughness: 0.7, side: THREE.DoubleSide },
  win: { roughness: 0.08, metalness: 0.35 }, // 不透明的窗玻璃（反射天空）
  glow: { roughness: 1, glow: 1 }, // 自己發光，不受光影影響
  glass: { roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.15, depthWrite: false },
};
// 不透明、沒有貼圖的質感：粗糙度、金屬感、發光也存在頂點上，合併成一個材質（solid），一個模型只要畫一次
const SOLID = new Set(['matte', 'satin', 'gloss', 'metal', 'win', 'glow', 'leaf']);
const solidShader = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fin;\nvarying vec3 vFin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = fin.xyz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vFin;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.y;')
    // 反光：不用環境貼圖（內顯上每個像素都要取樣十幾次，太貴），直接用「上面天空、下面地板」兩色算
    .replace('#include <opaque_fragment>', `
      vec3 eyeV = normalize(vViewPosition);
      float skyK = smoothstep(-0.3, 0.45, dot(reflect(-eyeV, normal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      float rim = 1.0 - saturate(dot(normal, eyeV));
      vec3 spc = mix(vec3(0.04 + 0.5 * rim * rim * rim * rim), diffuseColor.rgb, vFin.y) * (1.0 - vFin.x);
      outgoingLight += spc * mix(vec3(0.3, 0.24, 0.19), vec3(0.8, 0.88, 1.0), skyK);
      outgoingLight = mix(outgoingLight, diffuseColor.rgb, vFin.z);
      #include <opaque_fragment>`);
};
const makeSolid = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = solidShader;
  return m;
};
const finCache = new Map();
// 淡出中的牆用的半透明版本
export function fadeFinish(key) {
  const m = key === 'solid' ? makeSolid() : finish(key).clone();
  m.transparent = true;
  m.userData = {}; // 不是共用的
  return m;
}
export function finish(key) {
  if (typeof key !== 'string') return key;
  let m = finCache.get(key);
  if (!m) {
    const { roughness, metalness, glow, ...o } = FINISH[key] || {};
    m = key === 'solid' ? makeSolid() : key === 'glass' ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, ...o }) : new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
    m.userData.keep = true;
    finCache.set(key, m);
  }
  return m;
}
// 有貼圖的材質（一樣會乘上頂點顏色）
// 地板、牆面這些都很大片，用最便宜的光照
export const textured = (map, { roughness, metalness, ...o } = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, map, ...o });

const WHITE = C('#ffffff');
/* 上色：fn(x, y, z, 法向量, out) => 填 out */
export function paintGeo(geo, fn) {
  const g = geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const col = new Float32Array(p.count * 3), o = new THREE.Color(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    fn(p.getX(i), p.getY(i), p.getZ(i), v.fromBufferAttribute(n, i), o);
    o.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// 由 y0 到 y1 的漸層
export const grad = (y0, y1, c0, c1) => {
  const a = C(c0), b = C(c1);
  return (x, y, z, n, o) => o.copy(a).lerp(b, clamp((y - y0) / (y1 - y0), 0, 1));
};
export class Model {
  constructor() {
    this.parts = new Map(); // 材質（名稱或材質物件）→ [{ geo, m, color }]
    this.base = null;
    this.built = null;
  }
  /* c：顏色、上色函式、或不給（幾何自己有顏色就用自己的，沒有就是白色）；tr：x y z rx ry rz sx sy sz */
  add(key, geo, c, ...tr) {
    let m = tr.length ? (tr[0] && tr[0].isMatrix4 ? tr[0] : mat4(...tr)) : null;
    if (this.base) m = m ? this.base.clone().multiply(m) : this.base;
    if (!this.parts.has(key)) this.parts.set(key, []);
    let color = null;
    if (typeof c === 'function') geo = paintGeo(geo, c);
    else if (c != null) color = C(c);
    else if (!geo.attributes.color) color = WHITE;
    this.parts.get(key).push({ geo, m, color });
    return this;
  }
  // 之後加的零件都放在這個位置底下
  at(tr, fn) {
    const m = tr.isMatrix4 ? tr : mat4(...tr);
    const old = this.base;
    this.base = old ? old.clone().multiply(m) : m;
    fn(this);
    this.base = old;
    return this;
  }
  // 放進另一個 Model
  put(other, ...tr) {
    this.at(tr.length ? tr : [0, 0, 0], () => {
      for (const [key, list] of other.parts) {
        if (!this.parts.has(key)) this.parts.set(key, []);
        for (const p of list) this.parts.get(key).push({ geo: p.geo, color: p.color, m: p.m ? this.base.clone().multiply(p.m) : this.base });
      }
    });
    return this;
  }
  geos() {
    if (this.built) return this.built;
    this.built = [];
    const solid = [], fin = [];
    for (const [key, list] of this.parts) {
      if (!SOLID.has(key)) this.built.push([key, mergeGeos(list)]);
      else {
        const { roughness, metalness = 0, glow = 0 } = FINISH[key];
        for (const p of key === 'leaf' ? list.flatMap((q) => [q, { ...q, geo: backside(q.geo) }]) : list) {
          solid.push(p);
          fin.push([p.geo.attributes.position.count, Math.round(roughness * 255), Math.round(metalness * 255), glow * 255]);
        }
      }
    }
    if (solid.length) {
      const g = mergeGeos(solid), a = new Uint8Array(g.attributes.position.count * 4);
      let o = 0;
      for (const [n, x, y, z] of fin) for (let i = 0; i < n; i++, o += 4) {
        a[o] = x;
        a[o + 1] = y;
        a[o + 2] = z;
      }
      g.setAttribute('fin', new THREE.BufferAttribute(a, 4, true));
      this.built.unshift(['solid', g]);
    }
    if (this.shared) for (const [, g] of this.built) g.userData.keep = true; // 很多地方共用，換關不清
    return this.built;
  }
  // → THREE.Group（幾何共用，可以叫很多次）。預設不投影子：影子用 caster 的簡單替身畫
  group(o = {}) {
    const g = new THREE.Group();
    for (const [key, geo] of this.geos()) {
      const m = new THREE.Mesh(geo, o.mat ? o.mat(key) : finish(key));
      m.castShadow = !!o.cast;
      m.receiveShadow = o.receive !== false && key !== 'glass';
      m.renderOrder = key === 'glass' ? 3 : o.order || 0; // 地面給大一點的 order：最後畫，被擋住的地方就不用算
      g.add(m);
    }
    return g;
  }
}
// 同一片葉子的背面：面反過來、法向量不變（背光那面才不會發黑）
function backside(geo) {
  const g = new THREE.BufferGeometry(), src = geo.index ? geo.index.array : Array.from({ length: geo.attributes.position.count }, (_, i) => i), idx = [];
  for (const k of ['position', 'normal', 'uv', 'color']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
  for (let i = 0; i < src.length; i += 3) idx.push(src[i], src[i + 2], src[i + 1]);
  g.setIndex(idx);
  return g;
}
const modelCache = new Map();
export function cached(key, make) {
  if (!modelCache.has(key)) {
    const M = new Model();
    make(M);
    M.shared = true;
    modelCache.set(key, M);
  }
  return modelCache.get(key);
}

/* ------------------------------------------------------------------ */
/* 粗細會變的管子                                                        */
/*   pts 經過的點；rad 每一點的半徑（會平滑內插）                            */
/*   o.up  斷面的「上」方向（橢圓斷面用）；o.flat [左右, 上下] 縮放；           */
/*   o.cap 兩端要不要圓頭（預設要）                                         */
/* ------------------------------------------------------------------ */
export function limb(pts, rad, o = {}) {
  const P = pts.map((p) => (p.isVector3 ? p : V(...p)));
  const c = P.length === 2 ? new THREE.LineCurve3(P[0], P[1]) : new THREE.CatmullRomCurve3(P, false, 'catmullrom', o.tension == null ? 0.5 : o.tension);
  const big = Array.isArray(rad) ? Math.max(...rad) : rad;
  const n = Math.min(o.seg || (P.length - 1) * 4, (P.length - 1) * (big < 0.02 ? 3 : 5)), R = Math.min(o.round || 10, bySize(big, [[0.012, 5], [0.03, 6], [0.07, 8], [0.12, 10], [1e9, 14]]));
  const flat = o.flat || [1, 1];
  const rAt = (t) => {
    if (typeof rad === 'number') return rad;
    const f = t * (rad.length - 1), i = Math.min(rad.length - 2, Math.floor(f));
    let k = f - i;
    k = o.lin ? k : k * k * (3 - 2 * k);
    return rad[i] + (rad[i + 1] - rad[i]) * k;
  };
  const rows = [];
  const cap = o.cap === false ? 0 : big < 0.03 ? 1 : 2;
  for (let k = cap; k > 0; k--) rows.push([0, k / cap, -1]);
  for (let i = 0; i <= n; i++) rows.push([i / n, 0, 0]);
  for (let k = 1; k <= cap; k++) rows.push([1, k / cap, 1]);
  const pos = [], idx = [], uv = [];
  let up = o.up ? V(...o.up) : null;
  const T = V(0, 0, 0), B = V(0, 0, 0), N = V(0, 0, 0);
  rows.forEach(([t, k, s], j) => {
    // 曲線參數 t 用控制點分段（半徑才對得上控制點）
    c.getTangent(t, T).normalize();
    if (!up) up = Math.abs(T.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
    B.crossVectors(T, up).normalize();
    N.crossVectors(B, T).normalize();
    if (!o.up) up.copy(N);
    const r0 = rAt(t);
    const a = (k * Math.PI) / 2;
    const r = r0 * Math.cos(a) + 1e-5;
    const p = c.getPoint(t).addScaledVector(T, s * r0 * Math.sin(a) * (o.capLen || 1) * Math.min(...flat));
    for (let i = 0; i <= R; i++) {
      const q = (i / R) * TAU, cs = Math.cos(q) * r * flat[0], sn = Math.sin(q) * r * flat[1];
      pos.push(p.x + B.x * cs + N.x * sn, p.y + B.y * cs + N.y * sn, p.z + B.z * cs + N.z * sn);
      uv.push(i / R, t);
      if (j && i) {
        const v = j * (R + 1) + i, w = v - R - 1;
        idx.push(w - 1, v - 1, w, v - 1, v, w);
      }
    }
  });
  return smoothGeo(pos, uv, idx, R + 1);
}
// 建幾何 + 平滑法向量；wrap = 一圈幾個點（頭尾同一點的法向量要接起來）
export function smoothGeo(pos, uv, idx, wrap = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (wrap) {
    const n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < n.count; i += wrap) {
      a.fromBufferAttribute(n, i);
      b.fromBufferAttribute(n, i + wrap - 1);
      a.add(b).normalize();
      n.setXYZ(i, a.x, a.y, a.z);
      n.setXYZ(i + wrap - 1, a.x, a.y, a.z);
    }
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* 貼在曲面上的一片布                                                     */
/*   S(a, b)   曲面 → Vector3（a 繞一圈、b 往上）                          */
/*   f(u, v)   這片布上的位置 → [a, b]                                    */
/*   o.off 厚度（可以是函式 (u, v)）；o.closed 繞一整圈                      */
/* ------------------------------------------------------------------ */
export function skin(S, f, o = {}) {
  const det = o.fine ? 1 : 0.62;
  const nu = Math.max(2, Math.round((o.nu || 12) * det)), nv = Math.max(1, Math.round((o.nv || 8) * det));
  const off = typeof o.off === 'function' ? o.off : () => (o.off == null ? 0.01 : o.off);
  const pos = [], uv = [], idx = [];
  const e = 1e-3, da = V(0, 0, 0), db = V(0, 0, 0), n = V(0, 0, 0);
  const us = [], vs = [];
  if (!o.closed) us.push([0, 0]);
  for (let i = 0; i <= nu; i++) us.push([i / nu, 1]);
  if (!o.closed) us.push([1, 0]);
  if (!o.openLo) vs.push([0, 0]);
  for (let i = 0; i <= nv; i++) vs.push([i / nv, 1]);
  if (!o.openHi) vs.push([1, 0]);
  const w = us.length;
  vs.forEach(([v, kv], j) =>
    us.forEach(([u, ku], i) => {
      const [a, b] = f(u, v);
      const p = S(a, b);
      da.copy(S(a + e, b)).sub(S(a - e, b));
      db.copy(S(a, b + e)).sub(S(a, b - e));
      n.crossVectors(db, da);
      if (n.lengthSq() < 1e-16) n.set(0, Math.sign(p.y) || 1, 0);
      n.normalize();
      if (o.flip) n.negate();
      const h = ku && kv ? off(u, v) : -0.002;
      pos.push(p.x + n.x * h, p.y + n.y * h, p.z + n.z * h);
      uv.push(u, v);
      if (i && j) {
        const q = j * w + i, r = q - w;
        if (o.flip) idx.push(r - 1, r, q - 1, q - 1, r, q);
        else idx.push(r - 1, q - 1, r, q - 1, q, r);
      }
    })
  );
  return smoothGeo(pos, uv, idx, o.closed ? w : 0);
}

/* ------------------------------------------------------------------ */
/* 影子的替身：看不見、只投影子的簡單形狀                                    */
/* ------------------------------------------------------------------ */
const casterMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
casterMat.userData.keep = true;
export function caster(geo) {
  const m = new THREE.Mesh(geo, casterMat);
  m.castShadow = true;
  return m;
}

/* ------------------------------------------------------------------ */
/* 貼圖                                                                 */
/* ------------------------------------------------------------------ */
const texCache = new Map();
export function canvasTex(key, w, h, draw, o = {}) {
  let t = texCache.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d', { willReadFrequently: true }), w, h); // 用 CPU 畫：幾千筆小圖形丟給內顯反而更慢
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (!o.clamp) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 2;
    texCache.set(key, t);
  }
  return t;
}
const matCache = new Map();
export function cachedMat(key, make) {
  if (!matCache.has(key)) {
    const m = make();
    m.userData.keep = true; // 共用的：換關時不要清掉，不然全部要重新編譯
    matCache.set(key, m);
  }
  return matCache.get(key);
}
// 暖身用的半透明材質，跟 finish 一樣整場共用（留著它，編譯好的程式就不會被丟掉）
export const fadeKeep = (key) => cachedMat('fade-' + (typeof key === 'string' ? key : key.uuid), () => fadeFinish(key));
// 離開遊戲時才把共用的東西清掉
export function releaseShared() {
  for (const m of [...finCache.values(), ...matCache.values(), casterMat]) m.dispose();
  for (const t of texCache.values()) t.dispose();
  for (const M of modelCache.values()) for (const [, g] of M.built || []) g.dispose();
}
export const FONT = '"GP Round", "Arial Rounded MT Bold", "Arial Black", sans-serif';
export function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
