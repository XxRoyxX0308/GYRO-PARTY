/*
 * 建模工具：車子、道具、風景共用（全部用程式組，不需要模型檔）
 *
 *   Kit   把很多小零件依材質合併成幾個 mesh，畫起來才不會太慢
 *   Skin  車殼：沿著車長一站一站放樣出來的平滑曲面，輪拱是真的挖空的；
 *         車窗、車燈、板縫、彩繪都用「投影」貼在曲面上，所以會跟著車身彎
 *   envTexture  反射用的環境貼圖（車漆、鍍鉻、玻璃才會亮）
 */
import * as THREE from '../../vendor/three.module.min.js';

export const TAU = Math.PI * 2;
/*
 * 精細度：withDetail(0.5, fn) 裡面做的圓形、曲面，分段數都變成一半
 * （分割畫面要把整個場景畫 4 次，面數很快就爆掉）
 */
let DET = 1;
export function withDetail(d, fn) {
  const old = DET;
  DET = d;
  try {
    return fn();
  } finally {
    DET = old;
  }
}
// 分段數乘上精細度，但不低於 min（本來就比 min 少的不動）
const sg = (n, min) => (DET === 1 ? n : Math.max(Math.min(n, min), Math.round(n * DET)));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ */
/* 曲線：通過每個控制點、不會亂抖的平滑曲線（monotone cubic）                 */
/* ------------------------------------------------------------------ */
export function curve(pts) {
  if (typeof pts === 'function') return pts;
  if (!Array.isArray(pts)) return () => pts;
  const n = pts.length;
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/* ------------------------------------------------------------------ */
/* 基本形狀                                                              */
/* ------------------------------------------------------------------ */
// 圓角方塊
export function rbox(w, h, d, r = 0.05, s = 2) {
  if (DET < 0.4) return box(w, h, d);
  if (DET < 0.8) s = 1;
  r = Math.min(r, w / 2, h / 2, d / 2);
  const n = 2 * s + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const p = g.attributes.position, nn = g.attributes.normal;
  const hs = 0.5 / n;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const sx = Math.sign(v.x), sy = Math.sign(v.y), sz = Math.sign(v.z);
    v.set(v.x - sx * hs, v.y - sy * hs, v.z - sz * hs).normalize();
    p.setXYZ(i, sx * (w / 2 - r) + v.x * r, sy * (h / 2 - r) + v.y * r, sz * (d / 2 - r) + v.z * r);
    nn.setXYZ(i, v.x, v.y, v.z);
    // 貼圖座標照圓角後的位置重算（每一面各自 0 → 1）
    const X = p.getX(i) / w, Y = p.getY(i) / h, Z = p.getZ(i) / d;
    const f = Math.floor(i / ((n + 1) * (n + 1)));
    g.attributes.uv.setXY(i, 0.5 + [-Z, Z, X, X, X, -X][f], 0.5 + [Y, Y, -Z, Z, Y, Y][f]);
  }
  return g;
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const ball = (r, a = 18, b = 12) => new THREE.SphereGeometry(r, sg(a, 7), sg(b, 5));
export const cyl = (r1, r2, h, seg = 18, open = false) => new THREE.CylinderGeometry(r1, r2, h, sg(seg, 6), 1, open);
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
export const cylX = (r1, r2, h, seg = 18, open = false) => cyl(r1, r2, h, seg, open).rotateZ(-Math.PI / 2);
export const cylZ = (r1, r2, h, seg = 18, open = false) => cyl(r1, r2, h, seg, open).rotateX(Math.PI / 2);
export const ring = (r, t, a = 8, b = 28, arc = TAU) => new THREE.TorusGeometry(r, t, sg(a, 4), sg(b, 10), arc);
/*
 * 車床：pts = [[半徑, 沿軸位置], ...]；連續兩個一樣的點 = 硬邊
 * axis：'y'（預設）、'x'、'z'，軸的正向 = 沿軸位置的正向
 */
export function lathe(pts, seg = 24, axis = 'y', arc = TAU) {
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), sg(seg, 7), 0, arc);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}
const V3 = (a) => (a.isVector3 ? a : new THREE.Vector3(a[0], a[1], a[2]));
// 沿著幾個點彎過去的管子
export function pipe(pts, r, seg = 8, rad = 7, closed = false, tension = 0.5) {
  const c = pts.length === 2 ? new THREE.LineCurve3(V3(pts[0]), V3(pts[1])) : new THREE.CatmullRomCurve3(pts.map(V3), closed, 'catmullrom', tension);
  return new THREE.TubeGeometry(c, pts.length === 2 ? 1 : sg(seg, 2) * (pts.length - 1), r, sg(rad, 4), closed);
}
// 平面輪廓擠出厚度（輪廓在 xy 平面，厚度沿 z，置中），帶倒角
export function plate(pts, depth, bevel = 0.02, holes) {
  const mk = (a, C) => {
    const s = new C();
    a.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
    s.closePath();
    return s;
  };
  const sh = mk(pts, THREE.Shape);
  if (holes) sh.holes = holes.map((h) => mk(h, THREE.Path));
  const d = Math.max(0.001, depth - bevel * 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6 });
  return g.translate(0, 0, -d / 2);
}
// 側面輪廓 [z, y] → 沿 x 擠出（翼片、尾翼端板這類薄板）
export const fin = (pts, thick, bevel = 0.015, holes) => plate(pts.map(([z, y]) => [-z, y]), thick, bevel, holes && holes.map((h) => h.map(([z, y]) => [-z, y]))).rotateY(Math.PI / 2);
// 上視輪廓 [x, z] → 沿 y 擠出
export const slab = (pts, thick, bevel = 0.015) => plate(pts.map(([x, z]) => [x, -z]), thick, bevel).rotateX(-Math.PI / 2);

/* ------------------------------------------------------------------ */
/* 合併                                                                 */
/* ------------------------------------------------------------------ */
const _nm = new THREE.Matrix3(), _p = new THREE.Vector3();
export function mergeGeos(list) {
  let nv = 0, ni = 0;
  for (const { geo } of list) {
    nv += geo.attributes.position.count;
    ni += geo.index ? geo.index.count : geo.attributes.position.count;
  }
  const colored = list.some((l) => l.color || l.geo.attributes.color);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const col = colored ? new Float32Array(nv * 3).fill(1) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v0 = 0, i0 = 0;
  for (const { geo, m, color } of list) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color;
    if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      _p.fromBufferAttribute(P, i);
      if (m) _p.applyMatrix4(m);
      _p.toArray(pos, (v0 + i) * 3);
      _p.fromBufferAttribute(N, i);
      if (m) _p.applyMatrix3(_nm).normalize();
      _p.toArray(nor, (v0 + i) * 3);
      if (U) {
        uv[(v0 + i) * 2] = U.getX(i);
        uv[(v0 + i) * 2 + 1] = U.getY(i);
      }
      if (color) color.toArray(col, (v0 + i) * 3);
      else if (C) {
        col[(v0 + i) * 3] = C.getX(i);
        col[(v0 + i) * 3 + 1] = C.getY(i);
        col[(v0 + i) * 3 + 2] = C.getZ(i);
      }
    }
    const cnt = geo.index ? geo.index.count : P.count;
    const flip = m && m.determinant() < 0; // 鏡射過的零件要把面翻回來
    for (let i = 0; i < cnt; i += 3) {
      const a = geo.index ? geo.index.getX(i) : i, b = geo.index ? geo.index.getX(i + 1) : i + 1, c = geo.index ? geo.index.getX(i + 2) : i + 2;
      idx[i0 + i] = v0 + a;
      idx[i0 + i + 1] = v0 + (flip ? c : b);
      idx[i0 + i + 2] = v0 + (flip ? b : c);
    }
    v0 += P.count;
    i0 += cnt;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// 背面：面反過來、法向量不變（薄片兩邊都要看得到時用）
export function backside(geo) {
  const g = new THREE.BufferGeometry(), src = geo.index ? geo.index.array : Array.from({ length: geo.attributes.position.count }, (_, i) => i), idx = [];
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  for (let i = 0; i < src.length; i += 3) idx.push(src[i], src[i + 2], src[i + 1]);
  g.setIndex(idx);
  return g;
}
/*
 * 簡化：把同一格（邊長 cell）裡的頂點合成一個，變成一片的三角形丟掉。遠處的車、樹、影子用。
 * 顏色、質感、面朝的方向不同的頂點只共用位置，邊界才會清楚也不會裂開
 */
export function simplify(geo, cell, posOnly = false) {
  const P = geo.attributes.position, names = posOnly ? [] : Object.keys(geo.attributes).filter((k) => k !== 'position');
  const N = geo.attributes.normal, C = geo.attributes.color, F = geo.attributes.fin;
  const cells = new Map(), verts = new Map(), of = new Int32Array(P.count), out = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ck = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`;
    let c = cells.get(ck);
    if (!c) cells.set(ck, (c = { id: cells.size, x: 0, y: 0, z: 0, n: 0 }));
    c.x += x;
    c.y += y;
    c.z += z;
    c.n++;
    let vk = c.id;
    if (!posOnly) {
      vk += `|${Math.round(N.getX(i) * 1.4)},${Math.round(N.getY(i) * 1.4)},${Math.round(N.getZ(i) * 1.4)}`;
      if (C) vk += `|${Math.round(C.getX(i) * 7)},${Math.round(C.getY(i) * 7)},${Math.round(C.getZ(i) * 7)}`;
      if (F) vk += `|${Math.round(F.getW(i) * 2)},${Math.round(F.getZ(i) * 4)}`;
    }
    let v = verts.get(vk);
    if (!v) {
      verts.set(vk, (v = { id: verts.size, i, c }));
      out.push(v);
    }
    of[i] = v.id;
  }
  const idx = [], seen = new Set(), cnt = geo.index ? geo.index.count : P.count;
  for (let i = 0; i < cnt; i += 3) {
    const t = [0, 1, 2].map((k) => of[geo.index ? geo.index.getX(i + k) : i + k]), c = t.map((q) => out[q].c.id);
    if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue;
    const m = c.indexOf(Math.min(...c)), key = `${c[m]},${c[(m + 1) % 3]},${c[(m + 2) % 3]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    idx.push(...t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.flatMap((v) => [v.c.x / v.c.n, v.c.y / v.c.n, v.c.z / v.c.n]), 3));
  for (const k of names) {
    const A = geo.attributes[k], S = A.itemSize, a = new A.array.constructor(out.length * S);
    out.forEach((v, j) => {
      for (let q = 0; q < S; q++) a[j * S + q] = A.array[v.i * S + q];
    });
    g.setAttribute(k, new THREE.BufferAttribute(a, S, A.normalized));
  }
  g.setIndex(idx);
  return g;
}
/* 影子的替身：看不見、只投影子的簡單形狀 */
export const casterMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export function caster(geo) {
  const m = new THREE.Mesh(geo, casterMat);
  m.castShadow = true;
  return m;
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _t = new THREE.Vector3();
const MIR = new THREE.Matrix4().makeScale(-1, 1, 1);
export function mat4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(_t.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}
export class Kit {
  constructor() {
    this.parts = new Map(); // 材質代號 → [{ geo, m }]
    this.base = null; // 目前的座標系（子零件用）
  }
  push(key, geo, m) {
    if (this.base) m = m ? this.base.clone().multiply(m) : this.base;
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push({ geo, m });
    return this;
  }
  add(key, geo, ...tr) {
    return this.push(key, geo, tr.length ? mat4(...tr) : null);
  }
  // 左右各一個（x 鏡射）
  mir(key, geo, ...tr) {
    const m = mat4(...tr);
    this.push(key, geo, m);
    return this.push(key, geo, MIR.clone().multiply(m));
  }
  at(m, fn) {
    const old = this.base;
    this.base = old ? old.clone().multiply(m) : m;
    fn();
    this.base = old;
    return this;
  }
  // → [[材質代號, 合併好的幾何], ...]
  build() {
    return [...this.parts].map(([key, list]) => [key, mergeGeos(list)]);
  }
}

/* ------------------------------------------------------------------ */
/* 車殼                                                                 */
/* ------------------------------------------------------------------ */
/*
 * 每一站 s（沿車長）的半邊斷面：
 *   y = sill → belt：側面下半（往下收 tuck）
 *   y = belt → top ：超橢圓，n 越大越方
 * flare  輪拱附近往外鼓：[[z, 量, 範圍], ...]
 * hump   葉子板往上鼓  ：[[z, 量, 範圍], ...]
 * front / back  車頭車尾的收邊 [長度, 左右收, 上面收, 下面收（沒寫就跟上面一樣）]
 * bowF / bowB   車頭車尾的弧度（中間凸、兩側往後）；leanF / leanB 車頭車尾的傾斜
 * arches 輪拱 [{ z, y, r }]
 */
const bumps = (list, s) => {
  let v = 0;
  for (const [z, a, l] of list) v += a * Math.exp(-(((s - z) / l) ** 2));
  return v;
};
const LIFT = () => (DET < 1 ? 1 + (1 - DET) * 3 : 1);
export class Skin {
  constructor(o) {
    this.z0 = o.z0;
    this.z1 = o.z1;
    this.zc = o.zc == null ? (o.z0 + o.z1) / 2 : o.zc;
    this.fw = curve(o.w);
    this.ft = curve(o.top);
    this.fb = curve(o.belt);
    this.fs = curve(o.sill);
    this.fn = curve(o.n || 4);
    this.tuck = curve(o.tuck || 0);
    this.flare = o.flare || [];
    this.hump = o.hump || [];
    this.hc = o.humpAt || 0.8;
    this.hwid = o.humpW || 0.2;
    this.front = o.front || [0.25, 0.2, 0.1];
    this.back = o.back || [0.2, 0.15, 0.08];
    this.bowF = o.bowF || 0;
    this.bowB = o.bowB || 0;
    this.leanF = o.leanF || 0;
    this.leanB = o.leanB || 0;
    this.yref = o.yref == null ? (this.ft(this.zc) + this.fs(this.zc)) / 2 : o.yref;
    this.wref = this.fw(this.zc);
    this.arches = o.arches || [];
    this.TB = 0.3;
  }
  // 這一站的尺寸（含車頭車尾收邊）
  dim(s) {
    let w = this.fw(s), top = this.ft(s), sill = this.fs(s), belt = this.fb(s);
    const end = ([L, rx, ry, rb = ry], u) => {
      if (u <= 0) return;
      const k = 1 - Math.sqrt(Math.max(0, 1 - Math.min(1, u / L) ** 2));
      w -= rx * k;
      top -= ry * k;
      sill += rb * k;
    };
    end(this.front, s - (this.z1 - this.front[0]));
    end(this.back, this.z0 + this.back[0] - s);
    belt = clamp(belt, sill + 0.01, top - 0.01);
    return { w, top, sill, belt, n: this.fn(s), tk: this.tuck(s), F: this.flare.length ? bumps(this.flare, s) : 0, H: this.hump.length ? bumps(this.hump, s) : 0 };
  }
  _up(D, a) {
    const q = Math.sin(a) ** (2 / D.n), c = Math.max(0, Math.cos(a)) ** (2 / D.n);
    let y = D.belt + (D.top - D.belt) * q;
    if (D.H) y += D.H * Math.exp(-(((c - this.hc) / this.hwid) ** 2)) * q;
    return [D.w * c + D.F * (1 - q * q), y];
  }
  // 斷面上的點，t：0 = 車底邊緣、1 = 車頂正中間
  sec(D, t) {
    if (t <= this.TB) {
      const k = t / this.TB;
      return [D.w - D.tk * (1 - k) ** 2 + D.F, D.sill + (D.belt - D.sill) * k];
    }
    return this._up(D, ((t - this.TB) / (1 - this.TB)) * (Math.PI / 2));
  }
  warp(s, x, y) {
    let z = s;
    const kf = s > this.zc ? ((s - this.zc) / (this.z1 - this.zc)) ** 2 : 0;
    const kb = s < this.zc ? ((this.zc - s) / (this.zc - this.z0)) ** 2 : 0;
    const u = (x / this.wref) ** 2;
    if (kf) z += kf * (this.leanF * (y - this.yref) - this.bowF * u);
    if (kb) z += kb * (this.leanB * (y - this.yref) + this.bowB * u);
    return z;
  }
  pt(s, t, sg = 1, D = this.dim(s)) {
    const [x, y] = this.sec(D, t);
    return new THREE.Vector3(x * sg, y, this.warp(s, x, y));
  }
  // 斷面在橫向 x 的頂面高度
  yTop(D, x) {
    x = Math.abs(x);
    let q = 1, c = 0;
    for (let k = 0; k < (D.F ? 5 : 1); k++) {
      c = (x - D.F * (1 - q * q)) / D.w;
      if (c >= 1) {
        q = 0;
        if (!D.F) return -1e9;
      } else q = (1 - Math.max(0, c) ** D.n) ** (1 / D.n);
    }
    if (c > 1.0001) return -1e9;
    let y = D.belt + (D.top - D.belt) * q;
    if (D.H) y += D.H * Math.exp(-(((Math.max(0, c) - this.hc) / this.hwid) ** 2)) * q;
    return y;
  }
  // 斷面在高度 y 的半寬
  hw(D, y) {
    if (y <= D.sill) return D.w - D.tk + D.F;
    if (y <= D.belt) {
      const k = (y - D.sill) / (D.belt - D.sill);
      return D.w - D.tk * (1 - k) ** 2 + D.F;
    }
    let a0 = 0, a1 = Math.PI / 2;
    if (D.H) a1 = Math.acos(Math.min(1, this.hc ** (D.n / 2))); // 只看葉子板外側那一面
    if (this._up(D, a1)[1] < y) {
      if (!D.H || y > D.top) return this._up(D, a1)[0];
      a0 = 0;
    }
    for (let k = 0; k < 22; k++) {
      const m = (a0 + a1) / 2;
      if (this._up(D, m)[1] < y) a0 = m;
      else a1 = m;
    }
    return this._up(D, (a0 + a1) / 2)[0];
  }
  inside(D, x, y) {
    x = Math.abs(x);
    if (y < D.sill || y > D.top + D.H) return false;
    if (y <= D.belt) return x <= this.hw(D, y);
    return y <= this.yTop(D, x);
  }
  /*
   * 把 2D 位置投影到車殼上，view：
   *   front / back：(x, y)　side：(z, y, 左右)　top：(x, z)
   */
  proj(view, a, b, sg = 1) {
    if (view === 'side') {
      let s = a, x = 0;
      for (let k = 0; k < 5; k++) {
        x = this.hw(this.dim(clamp(s, this.z0, this.z1)), b);
        s += a - this.warp(s, x, b);
      }
      return new THREE.Vector3(x * sg, b, a);
    }
    if (view === 'top') {
      let s = b, y = 0;
      for (let k = 0; k < 5; k++) {
        const D = this.dim(clamp(s, this.z0, this.z1));
        y = this.yTop(D, Math.min(Math.abs(a), (D.w + D.F) * 0.999));
        s += b - this.warp(s, a, y);
      }
      return new THREE.Vector3(a, y, b);
    }
    const f = view === 'front';
    let lo = this.zc, hi = f ? this.z1 : this.z0;
    if (this.inside(this.dim(hi), a, b)) lo = hi;
    else
      for (let k = 0; k < 26; k++) {
        const m = (lo + hi) / 2;
        if (this.inside(this.dim(m), a, b)) lo = m;
        else hi = m;
      }
    return new THREE.Vector3(a, b, this.warp(lo, a, b));
  }
  projN(view, a, b, sg = 1) {
    const e = 0.006;
    const u = this.proj(view, a + e, b, sg).sub(this.proj(view, a - e, b, sg));
    const v = this.proj(view, a, b + e, sg).sub(this.proj(view, a, b - e, sg));
    const n = u.cross(v).normalize();
    const want = view === 'side' ? n.x * sg : view === 'top' ? n.y : view === 'front' ? n.z : -n.z;
    if (!(want > 0)) n.negate();
    if (!Number.isFinite(n.x)) n.set(view === 'side' ? sg : 0, view === 'top' ? 1 : 0, view === 'front' ? 1 : view === 'back' ? -1 : 0);
    return n;
  }
  lowAt(s) {
    for (const A of this.arches) {
      const d = Math.abs(s - A.z);
      if (d <= A.r) return A.y + Math.sqrt(A.r * A.r - d * d);
    }
    return -1e9;
  }
  stations(step) {
    const out = [this.z0, this.z1];
    const n = Math.ceil((this.z1 - this.z0) / step);
    for (let k = 1; k < n; k++) out.push(lerp(this.z0, this.z1, k / n));
    const ne = sg(6, 3), na = sg(18, 7);
    for (let k = 1; k < ne; k++) {
      const c = 1 - Math.cos((k / ne) * (Math.PI / 2));
      out.push(this.z1 - this.front[0] * c, this.z0 + this.back[0] * c);
    }
    const arc = [];
    for (const A of this.arches) {
      for (let k = 0; k <= na; k++) arc.push(A.z + A.r * Math.cos((k / na) * Math.PI));
      arc.push(A.z - A.r - 0.002, A.z + A.r + 0.002);
    }
    // 輪拱附近只留圓弧上的取樣點
    const keep = out.filter((z) => !this.arches.some((A) => Math.abs(z - A.z) < A.r + 0.03));
    return [...keep, ...arc].filter((z) => z >= this.z0 - 1e-6 && z <= this.z1 + 1e-6).sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 1e-5);
  }
  /*
   * 產生車殼：回傳 { shell, under }
   *   shell 外殼（含車頭車尾的面），依材質分開：[[材質代號, 幾何], ...]
   *   under 車底與輪拱內側（一整片，看不穿）
   * o.key 可以是函式 (t) => 材質代號，做雙色車身（t = 0.3 是腰線）
   */
  shell(o = {}) {
    const S = this.stations((o.step || 0.13) / DET);
    const nl = sg(o.low || 4, 2), nu = sg(o.up || 13, 6);
    const T = [];
    for (let k = 0; k <= nl; k++) T.push((k / nl) * this.TB);
    for (let k = 1; k <= nu; k++) T.push(this.TB + (k / nu) * (1 - this.TB));
    const pos = [], nor = [], up = [], ui = [];
    const R = T.length;
    const quad = (I, a, b, c, d) => I.push(a, b, c, a, c, d);
    const keyOf = typeof o.key === 'function' ? o.key : () => o.key || 'paint';
    const byKey = new Map();
    const rowIdx = [];
    for (let j = 0; j < R - 1; j++) {
      const k = keyOf((T[j] + T[j + 1]) / 2);
      if (!byKey.has(k)) byKey.set(k, []);
      rowIdx.push(byKey.get(k));
    }
    const cols = S.map((s) => {
      const D = this.dim(s);
      const low = this.lowAt(s);
      let tl = 0;
      if (low > D.sill) {
        let a = 0, b = D.H ? this.TB + (1 - this.TB) * (Math.acos(Math.min(1, this.hc ** (D.n / 2))) / (Math.PI / 2)) : 1;
        for (let k = 0; k < 24; k++) {
          const m = (a + b) / 2;
          if (this.sec(D, m)[1] < low) a = m;
          else b = m;
        }
        tl = b;
      }
      return { s, D, tl };
    });
    const e = 1e-3;
    const normal = (s, t, D) => {
      const s0 = Math.max(this.z0, s - e), s1 = Math.min(this.z1, s + e);
      const t0 = Math.max(0, t - e), t1 = Math.min(1, t + e);
      const u = this.pt(s1, t).sub(this.pt(s0, t));
      const v = this.pt(s, t1, 1, D).sub(this.pt(s, t0, 1, D));
      if (t >= 1) return new THREE.Vector3(0, u.z, -u.y).normalize();
      return v.cross(u).normalize();
    };
    for (const sg of [1, -1]) {
      const b0 = pos.length / 3;
      for (const { s, D, tl } of cols) {
        for (const t of T) {
          const tt = Math.max(t, tl);
          const p = this.pt(s, tt, sg, D), n = normal(s, tt, D);
          pos.push(p.x, p.y, p.z);
          nor.push(n.x * sg, n.y, n.z);
        }
      }
      for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < R - 1; j++) {
        const a = b0 + i * R + j, b = a + R;
        if (sg > 0) quad(rowIdx[j], a, a + 1, b + 1, b);
        else quad(rowIdx[j], a, b, b + 1, a + 1);
      }
    }
    // 車頭、車尾的面
    const NX = sg(6, 4);
    for (const [col, dir] of [[cols[0], -1], [cols[cols.length - 1], 1]]) {
      const b0 = pos.length / 3;
      for (const t of T) {
        const [x, y] = this.sec(col.D, Math.max(t, col.tl));
        for (let k = 0; k <= NX; k++) {
          const xx = x * ((k / NX) * 2 - 1);
          const g = (this.warp(col.s, xx + 0.01, y) - this.warp(col.s, xx - 0.01, y)) / 0.02, gy = (this.warp(col.s, xx, y + 0.01) - this.warp(col.s, xx, y - 0.01)) / 0.02;
          const l = Math.hypot(g, gy, 1);
          pos.push(xx, y, this.warp(col.s, xx, y));
          nor.push((-g / l) * dir, (-gy / l) * dir, dir / l);
        }
      }
      for (let j = 0; j < R - 1; j++) for (let k = 0; k < NX; k++) {
        const a = b0 + j * (NX + 1) + k, b = a + NX + 1;
        if (dir > 0) quad(rowIdx[j], a, a + 1, b + 1, b);
        else quad(rowIdx[j], a, b, b + 1, a + 1);
      }
    }
    // 車底：從邊緣往內拉一條頂板，到輪子內側再垂直降到車底（輪拱自然變成拱形的凹槽）
    const deep = o.deep || 0.5;
    cols.forEach(({ s, D, tl }, i) => {
      const p = this.pt(s, tl, 1, D);
      const row = [];
      const xi = Math.max(0.02, p.x - deep);
      for (let k = 0; k <= 4; k++) {
        const x = lerp(p.x, xi, k / 4);
        row.push([x, k ? Math.min(p.y, Math.max(D.sill, this.yTop(D, x) - 0.03)) : p.y]);
      }
      row.push([xi, Math.min(D.sill, row[4][1])]);
      const full = [...row, ...row.slice().reverse().map(([x, y]) => [-x, y])];
      for (const [x, y] of full) up.push(x, y, p.z);
      const n = full.length;
      if (i) for (let k = 0; k < n - 1; k++) quad(ui, (i - 1) * n + k, i * n + k, i * n + k + 1, (i - 1) * n + k + 1);
    });
    const mk = (p, n, x) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      if (n) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setIndex(x);
      return g;
    };
    // 只留用到的頂點
    const pick = (I) => {
      const map = new Map(), p = [], n = [];
      const x = I.map((i) => {
        if (!map.has(i)) {
          map.set(i, map.size);
          p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
          n.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
        }
        return map.get(i);
      });
      return mk(p, n, x);
    };
    return { shell: [...byKey].map(([k, I]) => [k, pick(I)]), under: mk(up, null, ui) };
  }
  // 網格 → 貼在車殼上的面
  _grid(view, sg, nu, nv, f, off, bulge) {
    const pos = [], nor = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const g = f(i / nu, j / nv);
      const p = this.proj(view, g[0], g[1], sg), n = this.projN(view, g[0], g[1], sg);
      const h = off + (bulge ? bulge * g[2] : 0);
      pos.push(p.x + n.x * h, p.y + n.y * h, p.z + n.z * h);
      nor.push(n.x, n.y, n.z);
      uv.push(i / nu, j / nv);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + nu + 1;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // 面的方向要跟法向量一致
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    let d = 0;
    for (let k = 0; k < idx.length; k += 3) {
      A.fromArray(pos, idx[k] * 3);
      B.fromArray(pos, idx[k + 1] * 3).sub(A);
      C.fromArray(pos, idx[k + 2] * 3).sub(A);
      d += B.cross(C).dot(N.fromArray(nor, idx[k] * 3));
    }
    if (d < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    if (bulge) g.computeVertexNormals();
    return g;
  }
  /*
   * 圓角四邊形貼片：c = 四個角 [左下, 右下, 右上, 左上]
   * round 越小越圓（2 = 橢圓、8 = 幾乎直角）；bulge = 中間鼓起來多少（車燈）
   */
  patch(view, c, o = {}) {
    const p = o.round || 7;
    const f = (u, v) => {
      let a = u * 2 - 1, b = v * 2 - 1;
      const r = Math.max(Math.abs(a), Math.abs(b));
      if (r > 1e-6 && !o.square) {
        const k = r / (Math.abs(a) ** p + Math.abs(b) ** p) ** (1 / p);
        a *= k;
        b *= k;
      }
      const U = (a + 1) / 2, V = (b + 1) / 2;
      return [
        lerp(lerp(c[0][0], c[1][0], U), lerp(c[3][0], c[2][0], U), V),
        lerp(lerp(c[0][1], c[1][1], U), lerp(c[3][1], c[2][1], U), V),
        1 - r ** 2.5,
      ];
    };
    // 分段少的時候貼片中間會陷進車殼，要浮高一點
    return this._grid(view, o.sg || 1, sg(o.nu || 8, 4), sg(o.nv || 6, 3), f, (o.off == null ? 0.007 : o.off) * LIFT(), o.bulge);
  }
  // 橢圓貼片
  disc(view, a, b, ra, rb = ra, o = {}) {
    return this.patch(view, [[a - ra, b - rb], [a + ra, b - rb], [a + ra, b + rb], [a - ra, b + rb]], { round: 2, nu: 10, nv: 10, ...o });
  }
  // 沿著折線的細條（板縫、飾條）
  line(view, pts, w, o = {}) {
    const P = o.smooth === false ? pts : [];
    if (o.smooth !== false) {
      const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), !!o.closed, 'catmullrom', o.tension == null ? 0.15 : o.tension);
      const N = sg(o.n || pts.length * 5, 3);
      for (let k = 0; k <= N; k++) {
        const v = c.getPoint(k / N);
        P.push([v.x, v.y]);
      }
    }
    const n = P.length - 1;
    const f = (u, v) => {
      const i = Math.round(u * n);
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      return [P[i][0] - (dy / l) * (v - 0.5) * w, P[i][1] + (dx / l) * (v - 0.5) * w, 1 - Math.abs(v * 2 - 1)];
    };
    return this._grid(view, o.sg || 1, n, o.bulge ? sg(4, 2) : 1, f, (o.off == null ? 0.005 : o.off) * LIFT(), o.bulge);
  }
}

/* ------------------------------------------------------------------ */
/* 反射用的環境貼圖（等距圓柱投影、HDR）                                      */
/* o：{ top, mid, hor, ground, sun:[x,y,z], sunCol, sunPow, glow, strips }     */
/* ------------------------------------------------------------------ */
export function envTexture(o) {
  const W = 256, H = 128;
  const lin = (c) => new THREE.Color(c); // three 內部就是線性值
  const top = lin(o.top), mid = lin(o.mid), hor = lin(o.hor), gr = lin(o.ground), gr2 = gr.clone().multiplyScalar(0.55), sc = lin(o.sunCol || '#ffffff');
  const sun = new THREE.Vector3(...(o.sun || [0.5, 0.7, 0.3])).normalize();
  const gain = o.gain || 1;
  const data = new Uint16Array(W * H * 4);
  const c = new THREE.Color();
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < H; j++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI; // -90° → 90°
    const y = Math.sin(el), ce = Math.cos(el);
    for (let i = 0; i < W; i++) {
      const az = ((i + 0.5) / W - 0.5) * TAU;
      const x = Math.cos(az) * ce, z = Math.sin(az) * ce;
      if (y >= 0) {
        if (y < 0.3) c.copy(hor).lerp(mid, y / 0.3);
        else c.copy(mid).lerp(top, (y - 0.3) / 0.7);
        // 雲：讓車漆上有明暗變化
        const cl = Math.sin(az * 3 + 1.3) * Math.sin(az * 5 + 0.4) * 0.5 + 0.5;
        const k = cl * smooth(0.1, 0.25, y) * smooth(0.62, 0.4, y) * (o.cloud == null ? 0.5 : o.cloud);
        c.r += k;
        c.g += k;
        c.b += k;
        // 頭頂的柔光帶：車頂、引擎蓋上的那道亮光
        const st = smooth(0.78, 0.84, y) * (o.strip == null ? 0.9 : o.strip);
        c.r += st;
        c.g += st;
        c.b += st;
      } else c.copy(gr).lerp(gr2, clamp(-y * 1.6, 0, 1));
      // 夜市：四周一塊一塊的霓虹燈
      if (o.neon && y > 0.02 && y < 0.34) {
        const q = ((az / TAU + 0.5) * 9) % 1, k = Math.floor((az / TAU + 0.5) * 9);
        if (q > 0.3 && q < 0.62) c.add(lin(o.neon[k % o.neon.length]).multiplyScalar(2.2 * smooth(0.02, 0.08, y) * smooth(0.34, 0.2, y)));
      }
      // 地平線一圈暗線（遠山、樹林），讓反射看得出形狀
      const hz = Math.exp(-(((y - 0.02) / 0.05) ** 2)) * 0.55;
      c.multiplyScalar(1 - hz);
      const d = x * sun.x + y * sun.y + z * sun.z;
      const s = (o.sunPow == null ? 14 : o.sunPow) * smooth(0.985, 0.995, d) + 0.5 * Math.max(0, d) ** 24;
      const q = (j * W + i) * 4;
      data[q] = half(Math.min(60, (c.r + sc.r * s) * gain));
      data[q + 1] = half(Math.min(60, (c.g + sc.g * s) * gain));
      data[q + 2] = half(Math.min(60, (c.b + sc.b * s) * gain));
      data[q + 3] = half(1);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
// 攝影棚打光：手機選車、還沒進場時的預設
let studio = null;
export function studioEnv() {
  if (!studio) studio = envTexture({ top: '#c9d3e6', mid: '#8fa0bd', hor: '#e9eef6', ground: '#6d6a68', sun: [0.4, 0.7, 0.5], sunPow: 10, cloud: 0.35, strip: 1.4 });
  return studio;
}
