/*
 * 8 台外型完全不同的車（全部用程式組出來，不需要模型檔）
 * 車頭朝 +z，地面 y = 0，車身顏色 = 玩家顏色
 *
 * 車殼用 meshkit 的 Skin 放樣，車窗、車燈、板縫貼著曲面走。
 * 每種車的幾何只建一次（跟顏色無關），之後換顏色、換玩家都直接共用
 */
import * as THREE from '../../vendor/three.module.min.js';
import { Kit, Skin, TAU, backside, ball, box, cyl, cylX, cylZ, fin, lathe, lerp, mat4, mergeGeos, pipe, rbox, ring, simplify, slab, studioEnv, withDetail, caster } from './meshkit.js';

export const CARS = [
  { id: 'bolt', num: '7', name: '閃電跑車', en: 'BOLT', desc: '低趴跑車，極速最快', spd: 5, acc: 3, hdl: 3, wt: 2, radius: 1.3 },
  { id: 'bigfoot', num: '66', name: '巨輪怪獸', en: 'BIGFOOT', desc: '超大輪胎的怪獸卡車，撞人最痛', spd: 3, acc: 3, hdl: 2, wt: 5, radius: 1.6 },
  { id: 'bubble', num: '3', name: '泡泡車', en: 'BUBBLE', desc: '圓滾滾小車，起步快、超靈活', spd: 2, acc: 5, hdl: 5, wt: 1, radius: 1.15 },
  { id: 'formula', num: '1', name: '方程式', en: 'FORMULA', desc: '開輪賽車，過彎又快又穩', spd: 4, acc: 4, hdl: 4, wt: 1, radius: 1.3 },
  { id: 'van', num: '42', name: '麵包車', en: 'LOAF VAN', desc: '方方正正的麵包車，很重推不動', spd: 3, acc: 2, hdl: 3, wt: 5, radius: 1.45 },
  { id: 'buggy', num: '08', name: '沙灘越野', en: 'BUGGY', desc: '鋼管車架越野車，加速很猛', spd: 3, acc: 4, hdl: 4, wt: 2, radius: 1.3 },
  { id: 'jet', num: '99', name: '火箭車', en: 'JET', desc: '屁股裝了噴射引擎，直線無敵', spd: 5, acc: 3, hdl: 2, wt: 3, radius: 1.3 },
  { id: 'rod', num: '32', name: '復古改裝', en: 'HOT ROD', desc: '長車頭露出引擎的老爺車', spd: 4, acc: 3, hdl: 3, wt: 3, radius: 1.35 },
];
export const CAR_BY_ID = Object.fromEntries(CARS.map((c) => [c.id, c]));

/* ------------------------------------------------------------------ */
/* 材質                                                                 */
/* ------------------------------------------------------------------ */
// 車號圓牌
const NUM_TEX = new Map();
function numberTexture(txt) {
  if (NUM_TEX.has(txt)) return NUM_TEX.get(txt);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f7f4';
  g.beginPath();
  g.arc(64, 64, 60, 0, TAU);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#17171b';
  g.beginPath();
  g.arc(64, 64, 53, 0, TAU);
  g.stroke();
  g.fillStyle = '#17171b';
  g.font = `900 ${txt.length > 1 ? 66 : 82}px "Arial Black", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(txt, 64, 69);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  NUM_TEX.set(txt, t);
  return t;
}
// 火焰彩繪
let flameTex = null;
function flameTexture() {
  if (flameTex) return flameTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  const tongues = (inset, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, inset);
    const ys = [0.06, 0.3, 0.52, 0.74, 0.95], len = [0.72, 0.98, 0.8, 0.93, 0.62];
    ys.forEach((y, k) => {
      const Y = 128 * y, L = 256 * len[k] - inset * 3.2;
      g.bezierCurveTo(L * 0.45, Y - 15 + inset, L * 0.6, Y + 9, L, Y - 3);
      g.bezierCurveTo(L * 0.62, Y + 17 - inset, L * 0.5, Y + 8 - inset, 62 - inset + (k % 2) * 16, Y + 14);
    });
    g.lineTo(0, 128 - inset);
    g.fill();
  };
  tongues(0, '#ff5a1e');
  tongues(5, '#ffa51f');
  tongues(11, '#ffe15a');
  flameTex = new THREE.CanvasTexture(c);
  flameTex.colorSpace = THREE.SRGBColorSpace;
  flameTex.anisotropy = 4;
  return flameTex;
}

/*
 * 每一種質感：[顏色, 粗糙度, 金屬感, 發光, 車漆]
 * 全部寫在頂點上、共用一個材質，整台車才只要畫幾次（以前一種質感畫一次，一台要三十幾次）
 * 車漆：1 = 玩家的顏色、0.5 = 深一點的玩家顏色
 */
const KEYS = {
  paint: ['#ffffff', 0.13, 0, 0, 1],
  paintD: ['#ffffff', 0.13, 0, 0, 0.5],
  white: ['#f3f1ea', 0.13, 0],
  black: ['#101014', 0.13, 0],
  matte: ['#232328', 0.78, 0],
  under: ['#0c0c0f', 0.95, 0],
  seam: ['#0c0c0f', 0.95, 0], // 板縫（遠看時不畫）
  glass: ['#0d1622', 0.04, 0.25],
  chrome: ['#eef1f5', 0.09, 1],
  metal: ['#8e949e', 0.34, 0.9],
  steel: ['#3c4048', 0.42, 0.8],
  rim: ['#dfe3e9', 0.2, 0.92],
  rimD: ['#2b2d33', 0.3, 0.8],
  tire: ['#1b1b1e', 0.88, 0],
  head: ['#fff6dc', 0.15, 0, 0.36],
  tail: ['#ff1a2c', 0.2, 0, 0.44],
  amber: ['#ffa818', 0.2, 0, 0.34],
  glow: ['#ff8a30', 0.5, 0, 0.9],
  gold: ['#e0a63c', 0.24, 0.95],
  yellow: ['#ffc928', 0.4, 0],
  red: ['#d8202c', 0.42, 0],
  orange: ['#ff7a22', 0.5, 0],
  suit: ['#2b3040', 0.8, 0],
  leather: ['#8a4f2c', 0.6, 0],
  wood: ['#b27b45', 0.7, 0],
  cream: ['#f1e4c6', 0.55, 0],
};
const GLOW = 2.6; // 發光最亮的倍率
const solidShader = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 fin;\nvarying vec3 vFin;\nuniform vec3 uPaint, uPaintD;')
    .replace('#include <color_vertex>', '#include <color_vertex>\nvFin = fin.xyz;\nif (fin.w > 0.75) vColor.rgb = uPaint;\nelse if (fin.w > 0.25) vColor.rgb = uPaintD;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vFin;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.y;')
    .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vFin.z * ${GLOW.toFixed(1)};\n#include <opaque_fragment>`);
};
function makeMats(colorHex, def) {
  const c = new THREE.Color(colorHex);
  const hsl = {};
  c.getHSL(hsl);
  const std = (o) => new THREE.MeshStandardMaterial({ metalness: 0, ...o });
  const solid = std({ vertexColors: true });
  // 亮光漆會反射天空而變淡，底漆先調深、調飽和，看起來才是玩家的顏色
  const u = { uPaint: { value: c.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), hsl.l * 0.8) }, uPaintD: { value: new THREE.Color().setHSL(hsl.h, hsl.s * 0.92, hsl.l * 0.58) } };
  solid.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    solidShader(sh);
  };
  return {
    solid,
    clear: std({ color: 0xcfe9ff, roughness: 0.03, transparent: true, opacity: 0.24, depthWrite: false, envMapIntensity: 1.6 }),
    num: std({ roughness: 0.45, map: numberTexture(def.num), alphaTest: 0.5 }),
    flames: std({ roughness: 0.35, map: def.id === 'rod' ? flameTexture() : null, alphaTest: 0.5 }),
  };
}
/* 把一組零件合成 [[材質, 幾何], ...]：不透明、沒貼圖的全部併成一塊 solid */
const colorOf = new Map(Object.entries(KEYS).map(([k, v]) => [k, new THREE.Color(v[0])]));
function bake(k, far) {
  const solid = [], fins = [], out = [];
  for (const [key, list] of k.parts) {
    if (far && (!KEYS[key] || key === 'seam')) continue;
    if (!KEYS[key]) {
      out.push([key, mergeGeos(list)]);
      continue;
    }
    const [, r, m, g = 0, p = 0] = KEYS[key];
    for (const q of list) {
      if (far) {
        q.geo.computeBoundingSphere();
        if (q.geo.boundingSphere.radius < 0.14) continue; // 太小的零件遠看只剩碎片
      }
      solid.push({ ...q, color: colorOf.get(key) });
      fins.push([q.geo.attributes.position.count, r * 255, m * 255, g * 255, p * 255]);
    }
  }
  const g = mergeGeos(solid), a = new Uint8Array(g.attributes.position.count * 4);
  let o = 0;
  for (const [n, ...v] of fins) for (let i = 0; i < n; i++, o += 4) a.set(v.map(Math.round), o);
  g.setAttribute('fin', new THREE.BufferAttribute(a, 4, true));
  g.deleteAttribute('uv');
  return [['solid', g], ...out];
}

/* ------------------------------------------------------------------ */
/* 共用零件                                                              */
/* ------------------------------------------------------------------ */
// 車殼 + 車底
function shell(k, S, key = 'paint', o = {}) {
  const r = S.shell({ key, ...o });
  for (const [m, g] of r.shell) k.push(m, g);
  k.push('under', r.under);
  k.push('under', backside(r.under)); // 從輪拱、車底兩邊都看得到
}
// 投影貼片，左右對稱（view = side 時兩側各一片；其他視角把橫向座標反過來）
function both(k, key, S, view, corners, o = {}) {
  k.push(key, S.patch(view, corners, o));
  if (view === 'side') k.push(key, S.patch(view, corners, { ...o, sg: -1 }));
  else k.push(key, S.patch(view, corners.map(([a, b]) => [-a, b]), o));
}
function lines(k, key, S, view, pts, w, o = {}) {
  k.push(key, S.line(view, pts, w, o));
  if (view === 'side') k.push(key, S.line(view, pts, w, { ...o, sg: -1 }));
  else k.push(key, S.line(view, pts.map(([a, b]) => [-a, b]), w, o));
}
// 板縫
const seam = (k, S, view, pts, o) => lines(k, 'seam', S, view, pts, 0.024, { off: 0.0085, ...o });
// 玻璃：外面一圈黑框、裡面玻璃
function pane(k, S, view, c, o = {}) {
  const cx = c.reduce((a, p) => a + p[0], 0) / 4, cy = c.reduce((a, p) => a + p[1], 0) / 4;
  const e = o.frame == null ? 0.035 : o.frame;
  const big = c.map(([a, b]) => [a + Math.sign(a - cx) * e, b + Math.sign(b - cy) * e]);
  const sgs = view === 'side' ? [1, -1] : [1];
  for (const sg of sgs) {
    if (e) k.push(o.frameKey || 'black', S.patch(view, big, { nu: 10, nv: 7, round: 9, ...o, off: 0.006, sg }));
    k.push(o.key || 'glass', S.patch(view, c, { nu: 10, nv: 7, round: 9, ...o, off: 0.012, sg }));
  }
}
// 有方向的貼圖（車號、火焰）：從外面看過去是正的
function decal(k, key, S, view, a, b, w, h, o = {}) {
  const sg = o.sg || 1;
  const f = view === 'side' ? -sg : view === 'front' ? 1 : -1;
  k.push(key, S.patch(view, [[a - (f * w) / 2, b - h / 2], [a + (f * w) / 2, b - h / 2], [a + (f * w) / 2, b + h / 2], [a - (f * w) / 2, b + h / 2]], { square: true, nu: 8, nv: 8, off: 0.011, ...o }));
}
const numbers = (k, S, z, y, r) => [1, -1].forEach((sg) => decal(k, 'num', S, 'side', z, y, r * 2, r * 2, { sg }));
// 輪拱外緣的飾條
function archLip(k, S, A, key, w = 0.055, o = {}) {
  const pts = [];
  const a0 = o.a0 == null ? 0.02 : o.a0;
  for (let i = 0; i <= 16; i++) {
    const a = lerp(a0, Math.PI - a0, i / 16);
    pts.push([A.z + Math.cos(a) * (A.r + w / 2), A.y + Math.sin(a) * (A.r + w / 2)]);
  }
  lines(k, key, S, 'side', pts, w, { off: 0.004, bulge: 0.03, n: 26, ...o });
}
// 圓車燈：鍍鉻外圈 + 鼓起來的燈罩（朝 +z）
function lamp(k, x, y, z, r, o = {}) {
  const f = o.mirror === false ? 'add' : 'mir';
  k[f](o.bezel || 'chrome', lathe([[r * 0.7, -r * 0.9], [r * 1.08, -r * 0.35], [r * 1.2, 0], [r * 1.16, r * 0.16], [r, r * 0.12]], 22, 'z'), x, y, z, o.rx || 0, o.ry || 0);
  k[f](o.lens || 'head', lathe([[r * 1.02, r * 0.08], [r * 0.8, r * 0.26], [r * 0.42, r * 0.38], [0, r * 0.42]], 22, 'z'), x, y, z, o.rx || 0, o.ry || 0);
}
// 排氣管（開口朝 -z）
function tailpipe(k, x, y, z, r, len = 0.35, key = 'chrome', f = 'mir') {
  k[f](key, lathe([[r * 0.82, 0.02], [r * 0.82, -len], [r * 0.9, -len - 0.02], [r, -len], [r, 0.02]], 16, 'z'), x, y, z);
  k[f]('under', new THREE.CircleGeometry(r * 0.84, 14).rotateY(Math.PI), x, y, z - len + 0.06);
}
// 後照鏡
function mirror(k, x, y, z, key = 'paint') {
  k.mir('matte', pipe([[x - 0.16, y - 0.06, z + 0.02], [x, y, z]], 0.018));
  k.mir(key, ball(0.1, 12, 8), x + 0.04, y + 0.02, z, 0, 0, 0, 1.05, 0.66, 0.7);
  k.mir('glass', rbox(0.15, 0.08, 0.02, 0.01, 1), x + 0.04, y + 0.02, z - 0.066);
}
// 駕駛：安全帽 + 上半身 + 握方向盤的手
function driver(k, x, y, z, s = 1, o = {}) {
  k.at(mat4(x, y, z, o.rx || 0, 0, 0, s), () => {
    k.add(o.helmet || 'white', ball(0.2, 22, 16), 0, 0, 0, 0, 0, 0, 1, 1.02, 1.12);
    k.add('paint', ring(0.2, 0.022, 6, 26), 0, 0.012, -0.012, 0, Math.PI / 2, 0, 1.13, 1.04, 1);
    k.add('black', new THREE.SphereGeometry(0.206, 10, 4, -0.95 + Math.PI / 2, 1.9, 1.18, 0.62), 0, 0, 0.004, 0, 0, 0, 1, 1.02, 1.13);
    k.add('glass', new THREE.SphereGeometry(0.21, 10, 4, -0.82 + Math.PI / 2, 1.64, 1.26, 0.46), 0, 0, 0.004, 0, 0, 0, 1, 1.02, 1.13);
    if (o.body === false) return;
    k.add('suit', ball(0.24, 16, 10), 0, -0.4, -0.05, 0.1, 0, 0, 1.12, 1.2, 0.72);
    k.add('paint', rbox(0.34, 0.05, 0.02, 0.01, 1), 0, -0.3, 0.125, -0.12, 0, 0);
    k.mir('suit', pipe([[0.25, -0.26, -0.03], [0.34, -0.44, 0.14], [0.17, -0.4, 0.36]], 0.062, 6, 8));
    k.mir('black', ball(0.066, 10, 8), 0.16, -0.39, 0.38);
    k.add('matte', ring(0.16, 0.02, 6, 20), 0, -0.4, 0.41, -0.35, 0, 0);
  });
}
// 彈簧避震器
function coilover(k, a, b, r = 0.09, key = 'yellow') {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    pts.push(new THREE.Vector3(Math.cos(t * TAU * 5) * r, L * (0.12 + t * 0.62), Math.sin(t * TAU * 5) * r));
  }
  const spring = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, r * 0.24, 3);
  const m = new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1));
  const M2 = new THREE.Matrix4().makeScale(-1, 1, 1).multiply(m);
  for (const mm of [m, M2]) {
    k.push(key, spring, mm);
    k.push('chrome', cyl(r * 0.36, r * 0.36, L, 8).translate(0, L / 2, 0), mm);
    k.push('steel', cyl(r * 0.6, r * 0.6, L * 0.36, 10).translate(0, L * 0.82, 0), mm);
  }
}

/* ------------------------------------------------------------------ */
/* 輪子                                                                 */
/* ------------------------------------------------------------------ */
// 上窄下寬的方塊（胎紋顆粒）
function lug(w, h, d, taper) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper);
  g.computeVertexNormals();
  return g;
}
/* 外側朝 +x；style 決定輪框與胎紋 */
function wheelKit(r, w, style) {
  const k = new Kit();
  const h = w / 2;
  const R = { sport: 0.71, mesh: 0.72, bus: 0.6, monster: 0.52, f1: 0.62, lock: 0.56, turbine: 0.7, rod: 0.6, retro: 0.6 }[style] || 0.68;
  const rr = r * R;
  const mid = (rr + r) / 2;
  const out = [[rr * 0.97, h * 0.72], [rr * 1.01, h * 0.93], [mid, h * 1.02], [r * 0.93, h * 0.95], [r * 0.982, h * 0.8], [r, h * 0.62]];
  // 胎面：中間幾道溝
  const tread = style === 'f1' || style === 'monster' || style === 'lock' ? [[r, 0]] : [[r, h * 0.3], [r, h * 0.3], [r * 0.955, h * 0.27], [r * 0.955, h * 0.2], [r, h * 0.17], [r, h * 0.17]];
  const half = [...out, ...tread];
  k.add('tire', lathe([...half, ...half.slice().reverse().map(([a, b]) => [a, -b])].reverse(), 30, 'x'));
  if (style === 'monster' || style === 'lock') {
    // 大顆粒胎紋
    const n = style === 'monster' ? 18 : 16;
    const th = r * 0.1;
    for (let i = 0; i < n; i++) {
      for (const sg of [1, -1]) {
        const a = ((i + (sg > 0 ? 0 : 0.5)) / n) * TAU;
        const P = (TAU * r) / n;
        k.add('tire', lug(h * 0.96, th * 1.7, P * 0.6, 0.8).rotateY(sg * 0.32).translate(sg * h * 0.5, r - th * 0.12, 0), 0, 0, 0, a, 0, 0);
        k.add('tire', lug(r * 0.18, h * 0.2, P * 0.46, 0.75).rotateZ((-sg * Math.PI) / 2).translate(sg * h * 0.98, r * 0.87, 0), 0, 0, 0, a, 0, 0);
      }
    }
  }
  // 輪框外緣與內桶
  const lipKey = style === 'monster' || style === 'lock' || style === 'mesh' ? 'chrome' : style === 'f1' ? 'rimD' : style === 'bus' || style === 'rod' || style === 'retro' ? 'chrome' : 'rim';
  k.add(lipKey, lathe([[rr * 0.82, -h * 0.5], [rr * 0.86, h * 0.25], [rr * 0.93, h * 0.78], [rr * 0.99, h * 0.93], [rr * 1.03, h * 0.9], [rr * 1.02, h * 0.7]].reverse(), 28, 'x'));
  k.add('under', cylX(rr * 0.9, rr * 0.9, h * 0.3, 20), -h * 0.62);
  const spokes = (key, n, wi, wo, x0, x1, th, dbl) => {
    // 一根輪輻：從輪轂到輪緣，往外側微微隆起
    const L0 = rr * 0.16, L1 = rr * 0.92;
    for (let i = 0; i < n; i++) {
      for (const o of dbl ? [-dbl, dbl] : [0]) {
        const g = new THREE.BoxGeometry(th, L1 - L0, 1, 1, 4, 1).translate(0, (L0 + L1) / 2, 0);
        const p = g.attributes.position;
        for (let q = 0; q < p.count; q++) {
          const u = (p.getY(q) - L0) / (L1 - L0);
          const ww = lerp(wi, wo, u) * (p.getX(q) > 0 ? 0.72 : 1);
          p.setXYZ(q, p.getX(q) + lerp(x0, x1, u * u), p.getY(q), p.getZ(q) * ww + o * lerp(0.35, 1, u) * rr);
        }
        g.computeVertexNormals();
        k.add(key, g, 0, 0, 0, (i / n) * TAU, 0, 0);
      }
    }
  };
  const hub = (key, a, x) => k.add(key, lathe([[a, x - h * 0.3], [a, x], [a * 0.82, x + h * 0.1], [0, x + h * 0.13]], 18, 'x'));
  const disc = () => k.add('metal', cylX(rr * 0.68, rr * 0.68, h * 0.12, 24), -h * 0.2);
  if (style === 'sport') {
    disc();
    spokes('rim', 5, rr * 0.2, rr * 0.13, h * 0.62, h * 0.74, h * 0.26, 0.13);
    hub('rimD', rr * 0.2, h * 0.7);
  } else if (style === 'mesh') {
    disc();
    spokes('gold', 10, rr * 0.13, rr * 0.08, h * 0.45, h * 0.66, h * 0.22);
    hub('gold', rr * 0.22, h * 0.55);
  } else if (style === 'turbine') {
    spokes('rim', 14, rr * 0.12, rr * 0.16, h * 0.5, h * 0.72, h * 0.12);
    hub('paint', rr * 0.3, h * 0.66);
  } else if (style === 'f1') {
    k.add('rimD', lathe([[rr * 0.98, h * 0.7], [rr * 0.9, h * 0.8], [rr * 0.3, h * 0.62], [rr * 0.24, h * 0.62], [0, h * 0.62]], 28, 'x'));
    spokes('steel', 9, rr * 0.05, rr * 0.08, h * 0.66, h * 0.8, h * 0.05);
    hub('metal', rr * 0.2, h * 0.72);
    // 胎壁上的彩色圈
    for (const s of [1, -1]) k.add('yellow', ring(mid * 1.03, (r - rr) * 0.07, 4, 34), s * h * 1.0, 0, 0, 0, Math.PI / 2, 0, 1, 1, 0.4);
  } else if (style === 'monster' || style === 'lock') {
    const face = style === 'monster' ? 'paint' : 'rimD';
    k.add(face, lathe([[rr * 0.88, h * 0.3], [rr * 0.62, h * 0.5], [rr * 0.34, h * 0.42], [0, h * 0.42]], 28, 'x'));
    for (let i = 0; i < 8; i++) k.add('under', cylX(rr * 0.11, rr * 0.11, h * 0.1, 12), h * 0.405, Math.cos((i / 8) * TAU) * rr * 0.68, Math.sin((i / 8) * TAU) * rr * 0.68, 0, 0, -0.0);
    hub('chrome', rr * 0.24, h * 0.62);
    for (let i = 0; i < 16; i++) k.add('steel', cylX(rr * 0.045, rr * 0.045, h * 0.1, 6), h * 0.93, Math.cos((i / 16) * TAU) * rr * 0.94, Math.sin((i / 16) * TAU) * rr * 0.94);
  } else {
    // 鐵圈 + 鍍鉻輪蓋（麵包車、老爺車、泡泡車），外面一圈白胎壁
    const face = style === 'rod' ? 'red' : style === 'bus' ? 'white' : 'paint';
    k.add(face, lathe([[rr * 0.88, h * 0.35], [rr * 0.74, h * 0.62], [rr * 0.6, h * 0.6], [0, h * 0.55]], 28, 'x'));
    for (let i = 0; i < 10; i++) k.add('under', cylX(rr * 0.05, rr * 0.05, h * 0.06, 8), h * 0.61, Math.cos((i / 10) * TAU) * rr * 0.69, Math.sin((i / 10) * TAU) * rr * 0.69);
    k.add('chrome', lathe([[rr * 0.56, h * 0.55], [rr * 0.53, h * 0.78], [rr * 0.36, h * 0.96], [rr * 0.12, h * 1.03], [0, h * 1.04]], 24, 'x'));
    for (const s of [1, -1]) k.add('white', lathe([[rr * 1.09, h * 1.0 * s], [mid * 1.06, h * 1.035 * s], [mid * 1.1, h * 0.99 * s]].slice()[s > 0 ? 'reverse' : 'slice'](), 30, 'x'));
  }
  return k;
}
function wheel(c, x, z, r, w, front, style = 'sport', caliper) {
  c.wheels.push({ x, z, r, w, front, style });
  if (caliper) c.k.mir(caliper, rbox(w * 0.22, r * 0.3, r * 0.2, 0.02, 1), Math.abs(x) - w * 0.1, r * 1.16, z - r * 0.4, 0.75, 0, 0);
}
const pair = (c, x, z, r, w, front, style, caliper) => {
  wheel(c, x, z, r, w, front, style, caliper);
  wheel(c, -x, z, r, w, front, style);
};

/* ------------------------------------------------------------------ */
/* 各車型                                                               */
/* ------------------------------------------------------------------ */
const BUILDERS = {
  /* 閃電跑車：中置引擎超跑 */
  bolt(c) {
    const { k } = c;
    const A = [{ z: 1.36, y: 0.41, r: 0.455 }, { z: -1.32, y: 0.43, r: 0.485 }];
    const S = new Skin({
      z0: -2.2, z1: 2.25, n: 4.4, tuck: 0.1, arches: A,
      w: [[-2.2, 0.9], [-1.3, 0.97], [-0.1, 0.9], [1.3, 0.95], [2.25, 0.86]],
      top: [[-2.2, 0.84], [-1.5, 0.9], [-0.5, 0.86], [0.7, 0.82], [1.5, 0.72], [2.25, 0.5]],
      belt: [[-2.2, 0.62], [0, 0.56], [1.4, 0.52], [2.25, 0.36]],
      sill: [[-2.2, 0.3], [-1.85, 0.2], [2, 0.16], [2.25, 0.19]],
      hump: [[1.32, 0.23, 0.52], [-1.3, 0.14, 0.6]], flare: [[1.36, 0.05, 0.5], [-1.3, 0.07, 0.55]],
      front: [0.32, 0.24, 0.1], back: [0.16, 0.12, 0.07], bowF: 0.34, bowB: 0.1, leanB: 0.12,
    });
    shell(k, S);
    for (const a of A) archLip(k, S, a, 'paint', 0.05);
    // 座艙
    const C = new Skin({
      z0: -1.75, z1: 1.12, zc: -0.3, n: 2.7,
      w: [[-1.75, 0.5], [-1, 0.68], [0, 0.76], [1.12, 0.66]],
      top: [[-1.75, 0.87], [-1.1, 1.08], [-0.45, 1.23], [0.05, 1.21], [0.55, 1.03], [1.12, 0.76]],
      belt: 0.72, sill: 0.6, front: [0.05, 0.04, 0.02], back: [0.05, 0.04, 0.02], bowF: 0.12,
    });
    shell(k, C);
    pane(k, C, 'top', [[-0.62, 0.92], [0.62, 0.92], [0.47, 0.18], [-0.47, 0.18]], { nv: 10, round: 10 });
    pane(k, C, 'side', [[-0.62, 0.86], [0.62, 0.86], [0.12, 1.1], [-0.42, 1.12]], { round: 8 });
    // 引擎蓋百葉
    k.push('black', C.patch('top', [[-0.36, -1.55], [0.36, -1.55], [0.46, -0.68], [-0.46, -0.68]], { nu: 8, nv: 10, round: 10 }));
    for (let i = 0; i < 5; i++) {
      const z = -0.8 - i * 0.17, y = C.proj('top', 0, z).y;
      k.add('paint', rbox(0.72 - i * 0.03, 0.022, 0.12, 0.01, 1), 0, y + 0.028, z, 0.06, 0, 0);
    }
    // 白色雙條紋
    for (const [M, z0, z1] of [[S, 1.14, 2.05], [C, -0.66, 0.14]]) both(k, 'white', M, 'top', [[0.07, z0], [0.21, z0], [0.21, z1], [0.07, z1]], { square: true, nu: 2, nv: 14, off: 0.009 });
    // 前臉
    k.push('black', S.patch('front', [[-0.46, 0.2], [0.46, 0.2], [0.52, 0.36], [-0.52, 0.36]], { nu: 12, round: 9 }));
    both(k, 'black', S, 'front', [[0.55, 0.2], [0.82, 0.22], [0.8, 0.38], [0.58, 0.35]], { round: 8 });
    for (let i = 0; i < 3; i++) k.push('steel', S.line('front', [[-0.44, 0.235 + i * 0.045], [0.44, 0.235 + i * 0.045]], 0.012, { off: 0.012, n: 12 }));
    both(k, 'black', S, 'top', [[0.44, 1.92], [0.79, 1.72], [0.82, 1.5], [0.6, 1.74]], { round: 9 });
    both(k, 'head', S, 'top', [[0.5, 1.88], [0.78, 1.7], [0.795, 1.6], [0.6, 1.76]], { round: 5, off: 0.013, bulge: 0.012 });
    both(k, 'black', S, 'top', [[0.3, 1.16], [0.5, 1.12], [0.44, 1.44], [0.32, 1.46]], { round: 6, off: 0.02 });
    k.add('black', slab([[-0.82, 0], [-0.62, 0.3], [0, 0.42], [0.62, 0.3], [0.82, 0], [0.8, -0.2], [-0.8, -0.2]], 0.035), 0, 0.155, 1.9);
    // 側面：車門線、進氣口、側裙
    seam(k, S, 'side', [[0.78, 0.68], [0.72, 0.36], [0.55, 0.26], [-0.3, 0.26], [-0.5, 0.42], [-0.56, 0.74]], { n: 30 });
    both(k, 'under', S, 'side', [[-0.76, 0.46], [-0.42, 0.4], [-0.34, 0.68], [-0.7, 0.74]], { round: 6, off: 0.009 });
    lines(k, 'paint', S, 'side', [[-0.36, 0.38], [-0.28, 0.7]], 0.035, { off: 0.01, bulge: 0.02 });
    k.mir('black', rbox(0.09, 0.07, 1.7, 0.03, 1), 0.86, 0.19, 0.02);
    mirror(k, 0.86, 0.94, 0.62);
    numbers(k, S, 0.2, 0.52, 0.2);
    // 車尾：貫穿式尾燈、分流器、雙出排氣
    k.push('black', S.patch('back', [[-0.76, 0.6], [0.76, 0.6], [0.74, 0.76], [-0.74, 0.76]], { nu: 14, round: 10 }));
    k.push('tail', S.patch('back', [[-0.72, 0.655], [0.72, 0.655], [0.71, 0.715], [-0.71, 0.715]], { nu: 14, nv: 3, round: 14, off: 0.014 }));
    k.push('black', S.patch('back', [[-0.64, 0.3], [0.64, 0.3], [0.7, 0.5], [-0.7, 0.5]], { nu: 12, round: 9 }));
    k.add('black', slab([[-0.62, -0.02], [0.62, -0.02], [0.72, 0.42], [-0.72, 0.42]], 0.03), 0, 0.25, -2.2, 0.22, 0, 0);
    for (const x of [-0.5, -0.3, 0.3, 0.5]) k.add('black', fin([[-0.12, 0], [0.24, -0.06], [0.24, 0.1], [-0.08, 0.14]], 0.022, 0.005), x, 0.24, -2.12);
    tailpipe(k, 0.13, 0.42, -2.1, 0.085, 0.2);
    // 大尾翼
    k.add('black', slab([[-0.98, -0.2], [0.98, -0.2], [0.98, 0.14], [0.5, 0.22], [-0.5, 0.22], [-0.98, 0.14]], 0.05, 0.02), 0, 1.3, -1.98, 0.12, 0, 0);
    k.mir('paint', fin([[-0.26, -0.12], [0.2, -0.1], [0.24, 0.1], [-0.28, 0.12]], 0.035), 0.99, 1.3, -1.98);
    k.mir('black', fin([[-0.12, 0], [0.2, 0], [0.02, 0.44], [-0.14, 0.44]], 0.04), 0.52, 0.86, -1.9);
    pair(c, 0.87, 1.36, 0.41, 0.32, true, 'sport', 'yellow');
    pair(c, 0.88, -1.32, 0.43, 0.38, false, 'sport', 'yellow');
    return { roof: [0, 1.23, -0.35], rear: [0, 0.92, -1.45], front: [0, 0.5, 2.2], exhaust: [[0.13, 0.42, -2.35], [-0.13, 0.42, -2.35]], hgt: 1.35, len: 4.5 };
  },

  /* 巨輪怪獸：大腳卡車 */
  bigfoot(c) {
    const { k } = c;
    const A = [{ z: 1.42, y: 1.02, r: 0.8 }, { z: -1.4, y: 1.02, r: 0.8 }];
    const S = new Skin({
      z0: -2.3, z1: 2.3, n: 7, tuck: 0.07, arches: A,
      w: [[-2.3, 0.94], [0, 0.96], [1.4, 0.95], [2.3, 0.9]],
      top: [[-2.3, 1.96], [-0.8, 1.96], [0.9, 2.04], [1.7, 1.98], [2.3, 1.84]],
      belt: 1.7, sill: [[-2.3, 1.3], [-0.6, 1.16], [0.6, 1.16], [2.3, 1.26]],
      front: [0.22, 0.12, 0.1], back: [0.1, 0.05, 0.05], bowF: 0.14, flare: [[1.42, 0.05, 0.7], [-1.4, 0.05, 0.7]],
    });
    shell(k, S);
    for (const a of A) {
      // 黑色寬輪眉
      k.mir('matte', ring(0.84, 0.075, 8, 26, Math.PI - 0.3), 0.98, a.y, a.z, 0, Math.PI / 2, 0.15, 1, 1, 1.7);
    }
    const C = new Skin({
      z0: -0.86, z1: 0.98, n: 5,
      w: [[-0.86, 0.84], [0.98, 0.86]], top: [[-0.86, 2.68], [0, 2.74], [0.98, 2.66]], belt: 2.0, sill: 1.8,
      front: [0.2, 0.1, 0.1], back: [0.12, 0.08, 0.08], bowF: 0.12, leanF: -0.62, leanB: 0.12, yref: 1.9,
    });
    shell(k, C);
    pane(k, C, 'front', [[-0.72, 2.12], [0.72, 2.12], [0.64, 2.55], [-0.64, 2.55]]);
    pane(k, C, 'back', [[-0.62, 2.14], [0.62, 2.14], [0.58, 2.52], [-0.58, 2.52]]);
    pane(k, C, 'side', [[-0.62, 2.1], [0.66, 2.1], [0.4, 2.55], [-0.6, 2.55]], { round: 10 });
    lines(k, 'black', C, 'side', [[-0.08, 2.08], [-0.08, 2.57]], 0.05, { off: 0.016 });
    // 後斗：圍邊、黑色內襯
    k.push('under', S.patch('top', [[-0.78, -2.14], [0.78, -2.14], [0.78, -1.02], [-0.78, -1.02]], { round: 20 }));
    k.mir('paint', rbox(0.13, 0.2, 1.42, 0.05), 0.87, 2.0, -1.55);
    k.add('paint', rbox(1.86, 0.2, 0.12, 0.05), 0, 2.0, -2.22);
    k.mir('chrome', pipe([[0.8, 2.0, -0.98], [0.8, 2.72, -1.0], [0.55, 2.86, -1.0], [0, 2.86, -1.0]], 0.055, 8, 9));
    k.mir('chrome', pipe([[0.8, 2.66, -1.0], [0.8, 2.08, -1.9]], 0.045));
    // 直立排氣管
    k.mir('chrome', cyl(0.075, 0.075, 1.0, 14), 0.58, 2.5, -1.14);
    k.mir('steel', cyl(0.095, 0.095, 0.42, 14), 0.58, 2.36, -1.14);
    k.mir('chrome', lathe([[0.075, 0], [0.085, 0.1], [0.065, 0.1], [0.06, 0]], 14), 0.58, 3.0, -1.14, 0.35, 0, 0);
    // 車頭：水箱罩、方燈、防撞桿
    k.push('black', S.patch('front', [[-0.8, 1.42], [0.8, 1.42], [0.78, 1.74], [-0.78, 1.74]], { nu: 14, round: 10 }));
    for (let i = 0; i < 4; i++) k.push('chrome', S.line('front', [[-0.44, 1.47 + i * 0.07], [0.44, 1.47 + i * 0.07]], 0.024, { off: 0.012, n: 10, bulge: 0.012 }));
    both(k, 'chrome', S, 'front', [[0.49, 1.46], [0.77, 1.46], [0.76, 1.71], [0.49, 1.71]], { round: 8, off: 0.012 });
    both(k, 'head', S, 'front', [[0.52, 1.49], [0.74, 1.49], [0.73, 1.68], [0.52, 1.68]], { round: 7, off: 0.018, bulge: 0.03 });
    k.add('chrome', rbox(1.9, 0.2, 0.2, 0.06), 0, 1.26, 2.32);
    k.mir('steel', pipe([[0.34, 1.2, 2.4], [0.34, 1.72, 2.5], [0.22, 1.86, 2.48], [0, 1.88, 2.48]], 0.05, 8, 9));
    k.add('steel', cylX(0.04, 0.04, 0.68, 10), 0, 1.52, 2.47);
    k.mir('red', ring(0.07, 0.026, 7, 14), 0.62, 1.16, 2.42);
    // 引擎蓋進氣口
    k.add('paint', rbox(0.62, 0.18, 0.72, 0.07), 0, 2.08, 1.42, 0.05, 0, 0);
    k.add('under', rbox(0.5, 0.09, 0.05, 0.02, 1), 0, 2.09, 1.785);
    // 車頂燈架：四顆圓燈
    k.add('matte', rbox(1.62, 0.07, 0.12, 0.03), 0, 2.79, 0.42);
    for (const x of [0.2, 0.6]) lamp(k, x, 2.91, 0.46, 0.125, { bezel: 'matte', lens: 'amber' });
    // 車側閃電飾帶
    both(k, 'white', S, 'side', [[-0.55, 1.44], [0.56, 1.56], [0.52, 1.7], [-0.5, 1.58]], { square: true, nu: 12, off: 0.007 });
    seam(k, S, 'side', [[0.56, 1.9], [0.55, 1.28], [0.42, 1.22], [-0.42, 1.22], [-0.55, 1.28], [-0.56, 1.9]], { n: 26 });
    k.mir('chrome', rbox(0.03, 0.045, 0.16, 0.012, 1), 0.985, 1.78, -0.36);
    numbers(k, S, 0.02, 1.52, 0.24);
    mirror(k, 1.02, 2.2, 0.72, 'black');
    // 車尾
    both(k, 'tail', S, 'back', [[0.7, 1.5], [0.86, 1.5], [0.86, 1.84], [0.7, 1.84]], { round: 7, off: 0.01, bulge: 0.02 });
    seam(k, S, 'back', [[0, 1.42], [0.64, 1.42], [0.64, 1.88]]);
    k.add('chrome', rbox(1.84, 0.17, 0.16, 0.05), 0, 1.3, -2.34);
    decal(k, 'num', S, 'back', 0, 1.65, 0.36, 0.36);
    // 底盤：大樑、車軸、差速器、避震器
    k.mir('steel', rbox(0.14, 0.2, 4.1, 0.03, 1), 0.42, 1.12, 0);
    for (const z of [1.42, -1.4]) {
      k.add('steel', cylX(0.1, 0.1, 1.9, 12), 0, 0.92, z);
      k.add('metal', ball(0.25, 16, 12), 0, 0.92, z, 0, 0, 0, 0.8, 1, 1);
      coilover(k, [0.66, 0.95, z - 0.18], [0.5, 1.75, z - 0.24], 0.1);
      coilover(k, [0.66, 0.95, z + 0.18], [0.5, 1.75, z + 0.24], 0.1);
      k.mir('metal', pipe([[0.5, 0.86, z], [0.36, 1.06, z - Math.sign(z) * 1.05]], 0.045));
    }
    k.add('metal', cylZ(0.055, 0.055, 2.6, 10), 0, 0.98, 0);
    pair(c, 1.22, 1.42, 0.94, 0.74, true, 'monster');
    pair(c, 1.22, -1.4, 0.94, 0.74, false, 'monster');
    return { roof: [0, 2.76, -0.2], rear: [0, 1.98, -1.62], front: [0, 1.5, 2.45], exhaust: [[0.5, 1.2, -2.3], [-0.5, 1.2, -2.3]], hgt: 3.0, len: 4.7 };
  },

  /* 泡泡車：圓滾滾、有表情的小車 */
  bubble(c) {
    const { k } = c;
    const A = [{ z: 0.82, y: 0.33, r: 0.385 }, { z: -0.82, y: 0.33, r: 0.385 }];
    const S = new Skin({
      z0: -1.34, z1: 1.36, n: 2.35, tuck: 0.16, arches: A,
      w: [[-1.34, 0.66], [-0.7, 0.86], [0, 0.9], [0.7, 0.87], [1.36, 0.68]],
      top: [[-1.34, 0.86], [-0.8, 1.1], [0, 1.16], [0.8, 1.08], [1.36, 0.84]],
      belt: 0.62, sill: 0.24, front: [0.62, 0.4, 0.3, 0.12], back: [0.6, 0.4, 0.3, 0.12], bowF: 0.1, bowB: 0.1,
      flare: [[0.82, 0.07, 0.36], [-0.82, 0.07, 0.36]],
    });
    shell(k, S);
    for (const a of A) archLip(k, S, a, 'white', 0.06, { bulge: 0.04 });
    // 泡泡座艙：透明圓罩、駕駛、座椅
    k.push('under', S.disc('top', 0, -0.06, 0.62, 0.68));
    k.add('chrome', ring(0.66, 0.035, 8, 40), 0, 1.09, -0.06, Math.PI / 2 + 0.0, 0, 0, 1, 1.08, 1);
    k.add('clear', new THREE.SphereGeometry(0.66, 20, 8, 0, TAU, 0, Math.PI / 2), 0, 1.09, -0.06, 0, 0, 0, 1, 1.12, 1.08);
    k.add('leather', rbox(0.62, 0.5, 0.16, 0.08), 0, 1.16, -0.38, -0.14, 0, 0);
    driver(k, 0, 1.52, -0.12, 1.02);
    // 大眼睛
    for (const s of [1, -1]) {
      const x = s * 0.4, y = 0.86, z = 1.08;
      k.add('chrome', ring(0.235, 0.035, 8, 28), x, y, z, -0.24, s * 0.34, 0);
      k.add('white', ball(0.235, 22, 14), x, y, z - 0.03, 0, 0, 0, 1, 1, 0.8);
      k.add('black', ball(0.13, 16, 10), x * 0.92, y + 0.015, z + 0.115, -0.1, s * 0.12, 0, 1, 1.15, 0.45);
      k.add('head', ball(0.042, 8, 6), x * 0.92 + 0.045, y + 0.075, z + 0.17);
    }
    // 微笑
    k.push('under', S.line('front', [[-0.3, 0.6], [-0.18, 0.525], [0, 0.5], [0.18, 0.525], [0.3, 0.6]], 0.045, { off: 0.008, tension: 0.5 }));
    both(k, 'amber', S, 'front', [[0.47, 0.5], [0.6, 0.5], [0.6, 0.6], [0.47, 0.6]], { round: 2, bulge: 0.03, off: 0.008 });
    // 奶油色腰線、保桿、車門線
    lines(k, 'white', S, 'side', [[-1.02, 0.7], [-0.4, 0.66], [0.4, 0.66], [1.0, 0.7]], 0.07, { off: 0.008, n: 24 });
    k.add('chrome', pipe([[-0.66, 0.36, 1.12], [-0.4, 0.35, 1.4], [0, 0.35, 1.48], [0.4, 0.35, 1.4], [0.66, 0.36, 1.12]], 0.05, 8, 9));
    k.add('chrome', pipe([[-0.66, 0.36, -1.1], [-0.4, 0.35, -1.38], [0, 0.35, -1.45], [0.4, 0.35, -1.38], [0.66, 0.36, -1.1]], 0.05, 8, 9));
    seam(k, S, 'side', [[0.42, 0.98], [0.4, 0.4], [0.3, 0.3], [-0.3, 0.3], [-0.4, 0.4], [-0.42, 0.98]], { n: 26 });
    k.mir('chrome', rbox(0.03, 0.035, 0.13, 0.012, 1), 0.93, 0.76, -0.26);
    // 車尾：散熱孔、圓尾燈
    for (let i = 0; i < 4; i++) k.push('under', S.line('back', [[-0.26, 0.6 + i * 0.075], [0, 0.605 + i * 0.075], [0.26, 0.6 + i * 0.075]], 0.032, { off: 0.008 }));
    for (const s of [1, -1]) {
      k.add('chrome', ring(0.11, 0.022, 6, 20), s * 0.5, 0.72, -1.08, 0.16, s * -0.5, 0);
      k.add('tail', ball(0.11, 14, 10), s * 0.5, 0.72, -1.08, 0, 0, 0, 1, 1, 0.55);
    }
    tailpipe(k, 0.3, 0.27, -1.18, 0.055, 0.2, 'chrome');
    // 天線球
    k.add('chrome', pipe([[-0.52, 0.98, -0.72], [-0.56, 1.6, -0.86], [-0.55, 2.2, -1.1]], 0.014, 8, 5));
    k.add('yellow', ball(0.12, 14, 10), -0.55, 2.26, -1.12);
    pair(c, 0.8, 0.82, 0.33, 0.28, true, 'retro');
    pair(c, 0.8, -0.82, 0.33, 0.28, false, 'retro');
    return { roof: [0, 1.84, -0.06], rear: [0, 1.06, -0.98], front: [0, 0.62, 1.42], exhaust: [[0.3, 0.27, -1.4], [-0.3, 0.27, -1.4]], hgt: 2.0, len: 2.8 };
  },

  /* 方程式 */
  formula(c) {
    const { k } = c;
    // 單體車身 + 鼻錐
    const S = new Skin({
      z0: -2.0, z1: 2.5, zc: 0, n: 3.4, tuck: 0.05,
      w: [[-2.0, 0.17], [-1.2, 0.3], [-0.4, 0.4], [0.4, 0.4], [1.3, 0.27], [2.0, 0.17], [2.5, 0.13]],
      top: [[-2.0, 0.56], [-1.2, 0.66], [-0.4, 0.74], [0.5, 0.74], [1.3, 0.62], [2.0, 0.46], [2.5, 0.34]],
      belt: [[-2.0, 0.42], [0, 0.5], [1.3, 0.44], [2.5, 0.27]],
      sill: [[-2.0, 0.24], [0, 0.17], [1.3, 0.24], [2.5, 0.2]],
      front: [0.24, 0.1, 0.06], back: [0.12, 0.06, 0.05],
    });
    shell(k, S);
    // 側箱
    const P = new Skin({
      z0: -1.7, z1: 0.62, zc: -0.3, n: 5, tuck: 0.16,
      w: [[-1.7, 0.36], [-1, 0.62], [-0.2, 0.8], [0.62, 0.8]],
      top: [[-1.7, 0.42], [-0.8, 0.54], [0, 0.63], [0.62, 0.62]],
      belt: [[-1.7, 0.34], [0.62, 0.48]], sill: 0.16, front: [0.08, 0.04, 0.03], back: [0.1, 0.05, 0.05], bowF: -0.12,
    });
    shell(k, P);
    both(k, 'under', P, 'front', [[0.45, 0.25], [0.7, 0.25], [0.71, 0.54], [0.45, 0.54]], { round: 7, off: 0.016 });
    // 引擎蓋、進氣口、鯊魚鰭
    const E = new Skin({
      z0: -2.05, z1: -0.36, zc: -1, n: 2.6,
      w: [[-2.05, 0.1], [-1, 0.25], [-0.36, 0.17]], top: [[-2.05, 0.6], [-1.2, 0.9], [-0.7, 1.16], [-0.36, 1.2]], belt: 0.62, sill: 0.5, front: [0.06, 0.03, 0.03], back: [0.1, 0.04, 0.04],
    });
    shell(k, E);
    k.push('under', E.disc('front', 0, 1.05, 0.1, 0.09, { off: 0.008 }));
    k.add('paint', fin([[-1.95, 0.6], [-0.95, 0.96], [-1.1, 1.12], [-1.95, 1.02]], 0.03));
    k.add('yellow', rbox(0.2, 0.05, 0.12, 0.02, 1), 0, 1.25, -0.5);
    // 座艙開口、駕駛、HALO
    k.push('under', S.patch('top', [[-0.27, -0.32], [0.27, -0.32], [0.22, 0.62], [-0.22, 0.62]], { round: 4, nv: 10 }));
    k.mir('leather', rbox(0.07, 0.1, 0.62, 0.03), 0.29, 0.77, -0.05);
    driver(k, 0, 0.92, -0.08, 1.05, { body: false });
    k.add('black', pipe([[0.36, 0.76, -0.34], [0.34, 1.04, -0.14], [0.23, 1.12, 0.28], [0, 1.12, 0.5], [-0.23, 1.12, 0.28], [-0.34, 1.04, -0.14], [-0.36, 0.76, -0.34]], 0.032, 7, 8));
    k.add('black', pipe([[0, 1.12, 0.5], [0, 0.72, 0.72]], 0.026));
    k.mir('black', pipe([[0.36, 0.72, 0.42], [0.56, 0.84, 0.44]], 0.014));
    k.mir('paint', rbox(0.17, 0.09, 0.08, 0.03), 0.62, 0.87, 0.44);
    // 前翼：三片
    const foil = (w, d, sw) => slab([[-w, -d / 2 - sw], [-0.2, -d / 2], [0.2, -d / 2], [w, -d / 2 - sw], [w, d / 2 - sw], [0.2, d / 2], [-0.2, d / 2], [-w, d / 2 - sw]], 0.03, 0.01);
    k.add('white', foil(1.02, 0.26, 0.16), 0, 0.17, 2.52);
    k.add('paint', foil(1.0, 0.16, 0.14), 0, 0.225, 2.33, -0.22, 0, 0);
    k.add('white', foil(0.98, 0.13, 0.12), 0, 0.29, 2.2, -0.42, 0, 0);
    k.mir('black', fin([[2.0, 0.06], [2.6, 0.06], [2.55, 0.26], [2.05, 0.4]], 0.028), 1.02);
    k.mir('black', fin([[2.2, 0.17], [2.46, 0.17], [2.42, 0.34], [2.22, 0.4]], 0.022), 0.13);
    // 底板與側面導流片
    k.add('black', slab([[-0.86, -1.7], [0.86, -1.7], [0.92, -1.0], [0.92, 0.5], [0.4, 1.05], [-0.4, 1.05], [-0.92, 0.5], [-0.92, -1.0]], 0.04), 0, 0.13, 0);
    for (let i = 0; i < 3; i++) k.mir('black', fin([[0, 0], [0.26, 0.02], [0.16, 0.26], [0.02, 0.3]], 0.016, 0.004), 0.54 + i * 0.11, 0.15, 0.66 - i * 0.06, 0, 0.25, 0);
    // 後翼
    k.add('white', slab([[-0.84, -0.17], [0.84, -0.17], [0.84, 0.17], [-0.84, 0.17]], 0.045, 0.018), 0, 1.16, -2.1, 0.08, 0, 0);
    k.add('paint', slab([[-0.84, -0.11], [0.84, -0.11], [0.84, 0.11], [-0.84, 0.11]], 0.035, 0.014), 0, 1.29, -2.24, 0.42, 0, 0);
    k.mir('black', fin([[-2.42, 0.62], [-1.92, 0.7], [-1.84, 1.02], [-1.88, 1.36], [-2.42, 1.4]], 0.032), 0.86);
    k.mir('black', fin([[-2.1, 0.5], [-1.86, 0.5], [-1.98, 1.15], [-2.14, 1.15]], 0.026), 0.09);
    k.add('black', slab([[-0.62, -0.09], [0.62, -0.09], [0.62, 0.09], [-0.62, 0.09]], 0.03, 0.012), 0, 0.66, -2.2, 0.2, 0, 0);
    k.add('tail', rbox(0.14, 0.18, 0.05, 0.02), 0, 0.46, -2.13);
    k.add('black', slab([[-0.5, -0.02], [0.5, -0.02], [0.62, 0.5], [-0.62, 0.5]], 0.03), 0, 0.33, -2.18, 0.36, 0, 0);
    for (const x of [-0.44, -0.22, 0.22, 0.44]) k.add('black', fin([[-2.16, 0.18], [-1.72, 0.1], [-1.72, 0.18], [-2.16, 0.34]], 0.02, 0.004), x);
    tailpipe(k, 0, 0.62, -1.95, 0.075, 0.22, 'metal', 'add');
    // 懸吊
    const arm = (a, b) => k.mir('black', pipe([a, b], 0.02, 6, 6));
    for (const [x, y, z] of [[0.86, 0.52, 1.5]]) {
      arm([0.24, 0.56, 1.72], [x, y, z]);
      arm([0.27, 0.58, 1.2], [x, y, z]);
      arm([0.22, 0.32, 1.72], [x, y - 0.24, z]);
      arm([0.27, 0.3, 1.2], [x, y - 0.24, z]);
      arm([0.24, 0.5, 1.6], [x, y - 0.2, z - 0.02]);
    }
    arm([0.24, 0.6, -1.25], [0.84, 0.58, -1.5]);
    arm([0.2, 0.56, -1.75], [0.84, 0.58, -1.5]);
    arm([0.3, 0.3, -1.25], [0.84, 0.32, -1.5]);
    arm([0.2, 0.3, -1.75], [0.84, 0.32, -1.5]);
    // 塗裝
    k.push('white', S.patch('top', [[-0.1, 0.86], [0.1, 0.86], [0.07, 2.3], [-0.07, 2.3]], { square: true, nu: 4, nv: 16, off: 0.008 }));
    lines(k, 'white', P, 'side', [[-1.35, 0.36], [-0.5, 0.42], [0.5, 0.47]], 0.05, { off: 0.008 });
    decal(k, 'num', S, 'top', 0, 1.12, 0.27, 0.32, { off: 0.014 });
    numbers(k, E, -0.98, 0.78, 0.13);
    pair(c, 0.98, 1.5, 0.42, 0.4, true, 'f1');
    pair(c, 0.98, -1.5, 0.45, 0.5, false, 'f1');
    return { roof: [0, 1.24, -0.8], rear: [0, 0.98, -1.4], front: [0, 0.38, 2.45], exhaust: [[0, 0.62, -2.25]], hgt: 1.4, len: 4.9 };
  },

  /* 麵包車：雙色復古廂型車 */
  van(c) {
    const { k } = c;
    const A = [{ z: 1.42, y: 0.42, r: 0.49 }, { z: -1.42, y: 0.42, r: 0.49 }];
    const S = new Skin({
      z0: -2.28, z1: 2.25, n: 4.8, tuck: 0.08, arches: A,
      w: [[-2.28, 0.95], [0, 1.0], [2.25, 0.95]], top: [[-2.28, 2.16], [0, 2.26], [1.5, 2.24], [2.25, 2.12]],
      belt: [[-2.28, 1.12], [1.0, 1.12], [2.25, 1.0]], sill: [[-2.28, 0.4], [-1.9, 0.3], [1.9, 0.3], [2.25, 0.36]],
      front: [0.5, 0.34, 0.3, 0.06], back: [0.4, 0.26, 0.24, 0.05], bowF: 0.24, bowB: 0.12, leanF: -0.16, leanB: 0.05, yref: 1.0,
    });
    // 腰線以下是玩家色、窗戶那一圈奶油白、車頂再回到玩家色
    shell(k, S, (t) => (t < 0.3 || t > 0.68 ? 'paint' : 'white'), { up: 16 });
    for (const a of A) archLip(k, S, a, 'paint', 0.06);
    // 車頭：V 字造型、圓燈、分割前窗
    const V = [[0, 0.62], [0.2, 0.86], [0.52, 1.06], [0.8, 1.13]];
    k.push('white', S.patch('front', [[-0.05, 0.6], [0.05, 0.6], [0.74, 1.12], [-0.74, 1.12]], { square: true, nu: 14, nv: 10, off: 0.006 }));
    lines(k, 'chrome', S, 'front', V, 0.035, { off: 0.009, bulge: 0.014, tension: 0.4 });
    for (const s of [1, -1]) {
      const p = S.proj('front', 0.6, 0.78);
      k.at(mat4(s * 0.6, 0.78, p.z + 0.02, 0, s * 0.3, 0), () => lamp(k, 0, 0, 0, 0.155, { mirror: false }));
    }
    both(k, 'amber', S, 'front', [[0.53, 1.0], [0.67, 1.0], [0.67, 1.06], [0.53, 1.06]], { round: 3, bulge: 0.02, off: 0.01 });
    k.push('chrome', S.disc('front', 0, 0.96, 0.17, 0.17, { off: 0.014, bulge: 0.03 }));
    k.push('paint', S.disc('front', 0, 0.96, 0.13, 0.13, { off: 0.032, bulge: 0.02 }));
    for (const s of [1, -1]) {
      const c4 = [[s * 0.03, 1.32], [s * 0.72, 1.32], [s * 0.66, 1.84], [s * 0.03, 1.86]];
      k.push('black', S.patch('front', c4.map(([a, b]) => [a + (Math.abs(a) > 0.1 ? s * 0.035 : -s * 0.02), b + (b > 1.5 ? 0.035 : -0.035)]), { nu: 10, round: 9, off: 0.006 }));
      k.push('glass', S.patch('front', c4, { nu: 10, round: 9, off: 0.012 }));
      k.add('matte', pipe([[s * 0.12, 1.3, S.proj('front', 0.12, 1.3).z + 0.03], [s * 0.5, 1.44, S.proj('front', 0.5, 1.44).z + 0.03]], 0.012, 4, 5));
    }
    // 側窗、車門、鍍鉻腰線
    for (const [a, b] of [[0.86, 1.52], [0.06, 0.7], [-0.74, -0.1], [-1.54, -0.9]]) pane(k, S, 'side', [[a, 1.32], [b, 1.32], [b - (b > 1.4 ? 0.16 : 0), 1.84], [a, 1.84]], { round: 8 });
    lines(k, 'chrome', S, 'side', [[-2.05, 1.12], [-1, 1.13], [0, 1.13], [1, 1.12], [1.9, 1.05]], 0.035, { off: 0.008, bulge: 0.014, n: 26 });
    seam(k, S, 'side', [[0.8, 1.98], [0.8, 0.5]]);
    seam(k, S, 'side', [[1.62, 1.95], [1.64, 1.1], [1.6, 0.98]]);
    seam(k, S, 'side', [[-0.02, 1.98], [-0.02, 0.42], [0.76, 0.42]], { n: 20 });
    k.mir('chrome', rbox(0.035, 0.04, 0.16, 0.014, 1), 1.035, 1.0, 0.94);
    k.mir('chrome', rbox(0.035, 0.04, 0.16, 0.014, 1), 1.035, 1.0, 0.14);
    numbers(k, S, -0.62, 0.72, 0.24);
    mirror(k, 1.08, 1.4, 1.72, 'chrome');
    // 車尾
    pane(k, S, 'back', [[-0.62, 1.34], [0.62, 1.34], [0.58, 1.84], [-0.58, 1.84]]);
    seam(k, S, 'back', [[0, 0.56], [0.68, 0.56], [0.7, 1.08]]);
    both(k, 'chrome', S, 'back', [[0.72, 0.72], [0.88, 0.72], [0.88, 1.08], [0.72, 1.08]], { round: 3, off: 0.008 });
    both(k, 'tail', S, 'back', [[0.74, 0.75], [0.86, 0.75], [0.86, 1.05], [0.74, 1.05]], { round: 3, off: 0.014, bulge: 0.03 });
    decal(k, 'num', S, 'back', 0, 0.81, 0.32, 0.32, { off: 0.014 });
    // 保桿
    k.add('chrome', pipe([[-1.0, 0.44, 1.86], [-0.8, 0.44, 2.26], [0, 0.44, 2.46], [0.8, 0.44, 2.26], [1.0, 0.44, 1.86]], 0.07, 8, 9));
    k.add('chrome', pipe([[-1.0, 0.44, -1.95], [-0.8, 0.44, -2.28], [0, 0.44, -2.42], [0.8, 0.44, -2.28], [1.0, 0.44, -1.95]], 0.07, 8, 9));
    tailpipe(k, 0.55, 0.3, -2.2, 0.055, 0.22, 'chrome', 'add');
    // 車頂行李架：木條、皮箱、捲起來的睡墊、衝浪板
    k.mir('chrome', pipe([[0.72, 2.4, 0.95], [0.72, 2.42, -0.4], [0.72, 2.4, -1.85]], 0.03, 6, 7));
    for (const z of [0.95, -1.85]) k.add('chrome', cylX(0.03, 0.03, 1.44, 8), 0, 2.4, z);
    for (const z of [0.7, -0.45, -1.6]) k.mir('chrome', cyl(0.025, 0.025, 0.26, 6), 0.72, 2.28, z);
    for (let i = 0; i < 6; i++) k.add('wood', rbox(1.4, 0.035, 0.13, 0.012, 1), 0, 2.37, 0.7 - i * 0.47);
    k.add('leather', rbox(0.74, 0.32, 0.52, 0.06), -0.24, 2.55, -1.38);
    for (const x of [-0.46, -0.02]) k.add('cream', rbox(0.06, 0.335, 0.535, 0.02, 1), x, 2.55, -1.38);
    k.add('orange', cylX(0.15, 0.15, 0.74, 16), -0.24, 2.52, -0.84);
    for (const x of [-0.46, -0.02]) k.add('cream', cylX(0.156, 0.156, 0.05, 16), x, 2.52, -0.84);
    const board = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * TAU;
      board.push([0.2 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.9, 1.18 * Math.sin(a) + (Math.sin(a) > 0 ? 0.08 : 0)]);
    }
    k.add('cream', slab(board.slice(0, -1), 0.06, 0.025), 0.44, 2.43, -0.55);
    k.add('red', rbox(0.05, 0.066, 2.0, 0.01, 1), 0.44, 2.43, -0.55);
    pair(c, 0.88, 1.42, 0.43, 0.3, true, 'bus');
    pair(c, 0.88, -1.42, 0.43, 0.3, false, 'bus');
    return { roof: [0, 2.42, 0.6], rear: [0, 1.35, -2.22], front: [0, 0.75, 2.42], exhaust: [[0.55, 0.3, -2.45]], hgt: 2.7, len: 4.7 };
  },

  /* 沙灘越野：鋼管車架 */
  buggy(c) {
    const { k } = c;
    const S = new Skin({
      z0: -1.5, z1: 1.98, zc: 0.1, n: 3.6, tuck: 0.12,
      w: [[-1.5, 0.42], [-0.7, 0.62], [0.3, 0.64], [1.2, 0.46], [1.98, 0.32]],
      top: [[-1.5, 0.78], [-0.6, 0.82], [0.35, 0.98], [0.9, 0.92], [1.98, 0.62]],
      belt: [[-1.5, 0.62], [0.3, 0.7], [1.98, 0.48]], sill: [[-1.5, 0.42], [0, 0.34], [1.4, 0.38], [1.98, 0.42]],
      front: [0.3, 0.16, 0.1], back: [0.12, 0.08, 0.05], bowF: 0.1,
    });
    shell(k, S);
    // 座艙開口、座椅、駕駛
    k.push('under', S.patch('top', [[-0.5, -0.82], [0.5, -0.82], [0.44, 0.34], [-0.44, 0.34]], { round: 6, nv: 10 }));
    k.add('black', rbox(0.5, 0.72, 0.16, 0.07), 0, 1.06, -0.52, -0.16, 0, 0);
    driver(k, 0, 1.4, -0.3, 1.08);
    k.add('black', rbox(0.94, 0.12, 0.16, 0.05), 0, 0.98, 0.42);
    // 鋼管車架
    const T = (...p) => k.mir('steel', pipe(p, 0.042, 7, 8));
    T([0.54, 0.62, 0.62], [0.5, 1.2, 0.36], [0.46, 1.72, 0.0], [0.46, 1.8, -0.5], [0.46, 1.74, -0.78], [0.5, 1.2, -1.2], [0.5, 0.66, -1.62]);
    T([0.6, 0.62, -0.72], [0.5, 1.2, -0.76], [0.46, 1.76, -0.74]);
    T([0.6, 0.7, 0.5], [0.64, 0.98, -0.1], [0.58, 1.04, -0.74]);
    T([0.46, 1.74, -0.76], [0, 1.3, -1.12]);
    for (const [y, z] of [[1.74, 0.02], [1.79, -0.72], [0.9, -1.45]]) k.add('steel', cylX(0.04, 0.04, 0.92, 9), 0, y, z);
    // 車頂板
    k.add('paint', slab([[-0.46, -0.72], [0.46, -0.72], [0.45, 0.02], [0.3, 0.1], [-0.3, 0.1], [-0.45, 0.02]], 0.05, 0.02), 0, 1.84, 0, 0.02, 0, 0);
    for (const x of [0.13, 0.36]) lamp(k, x, 1.96, 0.02, 0.085, { bezel: 'matte', lens: 'amber' });
    // 前葉子板、後葉子板
    const fender = (x, y, z, r, w, a0, a1) => k.mir('paint', lathe([[r - 0.02, -w / 2], [r + 0.02, -w / 2 + 0.03], [r + 0.035, 0], [r + 0.02, w / 2 - 0.03], [r - 0.02, w / 2], [r - 0.045, w / 2 - 0.02], [r - 0.045, -w / 2 + 0.02], [r - 0.02, -w / 2]], 16, 'x', a1 - a0), x, y, z, a0, 0, 0);
    fender(0.95, 0.44, 1.36, 0.53, 0.3, -2.5, -0.55);
    fender(1.0, 0.56, -1.26, 0.69, 0.44, -2.3, -0.75);
    k.mir('steel', pipe([[0.5, 0.72, 1.36], [0.95, 0.9, 1.36]], 0.022));
    k.mir('steel', pipe([[0.5, 0.86, -1.26], [1.0, 1.16, -1.3]], 0.022));
    // 前臉：圓燈、保桿、鏟板
    lamp(k, 0.3, 0.84, 1.66, 0.13, {});
    k.mir('steel', pipe([[0.36, 0.42, 1.7], [0.42, 0.52, 2.12], [0.3, 0.74, 2.18], [0, 0.76, 2.2]], 0.04, 7, 8));
    k.add('steel', cylX(0.035, 0.035, 0.84, 8), 0, 0.52, 2.12);
    k.add('metal', slab([[-0.34, -0.3], [0.34, -0.3], [0.26, 0.3], [-0.26, 0.3]], 0.03), 0, 0.42, 1.82, -0.35, 0, 0);
    k.push('white', S.patch('top', [[-0.16, 0.62], [0.16, 0.62], [0.09, 1.72], [-0.09, 1.72]], { square: true, nu: 6, nv: 14, off: 0.008 }));
    decal(k, 'num', S, 'top', 0, 0.94, 0.4, 0.4, { off: 0.013 });
    numbers(k, S, -0.05, 0.62, 0.19);
    // 外露引擎：四汽缸、風扇、集氣管
    k.add('metal', rbox(0.52, 0.36, 0.5, 0.06), 0, 0.82, -1.52);
    for (const z of [-1.4, -1.64]) {
      k.mir('metal', cylX(0.13, 0.13, 0.3, 14), 0.38, 0.82, z);
      for (let i = 0; i < 4; i++) k.mir('steel', cylX(0.155, 0.155, 0.016, 14), 0.29 + i * 0.055, 0.82, z);
    }
    k.add('chrome', cylZ(0.2, 0.2, 0.12, 20), 0, 1.12, -1.6);
    k.add('red', ring(0.2, 0.03, 7, 22), 0, 1.12, -1.67);
    for (let i = 0; i < 6; i++) k.add('steel', rbox(0.04, 0.34, 0.02, 0.008, 1), 0, 1.12, -1.672, 0, 0, (i / 6) * Math.PI);
    k.mir('chrome', cyl(0.085, 0.07, 0.2, 14), 0.2, 1.1, -1.32);
    k.mir('chrome', pipe([[0.42, 0.72, -1.4], [0.44, 0.56, -1.66], [0.26, 0.6, -1.92], [0.13, 0.92, -2.0]], 0.045, 8, 8));
    k.mir('chrome', pipe([[0.13, 0.9, -1.98], [0.13, 1.04, -2.24]], 0.062, 4, 10));
    k.mir('under', new THREE.CircleGeometry(0.05, 12).rotateY(Math.PI), 0.13, 1.045, -2.262, 0.5, 0, 0);
    k.mir('tail', rbox(0.15, 0.1, 0.05, 0.02), 0.52, 0.98, -1.5);
    // 懸吊
    const arm = (a, b) => k.mir('steel', pipe([a, b], 0.03, 6, 7));
    arm([0.36, 0.5, 1.1], [0.84, 0.42, 1.36]);
    arm([0.34, 0.5, 1.62], [0.84, 0.42, 1.36]);
    arm([0.52, 0.5, -0.8], [0.86, 0.54, -1.26]);
    arm([0.36, 0.52, -1.36], [0.86, 0.54, -1.26]);
    coilover(k, [0.74, 0.5, 1.36], [0.44, 0.98, 1.28], 0.07, 'red');
    coilover(k, [0.76, 0.58, -1.22], [0.5, 1.3, -1.04], 0.08, 'red');
    // 長天線旗
    k.add('steel', pipe([[-0.5, 1.74, -0.76], [-0.54, 2.3, -0.86], [-0.52, 2.8, -1.06]], 0.012, 7, 5));
    k.add('orange', fin([[-1.06, 2.8], [-1.0, 2.52], [-1.5, 2.6]], 0.012, 0.003), -0.53);
    pair(c, 0.95, 1.36, 0.43, 0.3, true, 'lock');
    pair(c, 1.02, -1.26, 0.56, 0.46, false, 'lock');
    return { roof: [0, 1.88, -0.36], rear: [0, 1.32, -1.5], front: [0, 0.66, 2.16], exhaust: [[0.13, 1.04, -2.3], [-0.13, 1.04, -2.3]], hgt: 2.0, len: 4.4 };
  },

  /* 火箭車 */
  jet(c) {
    const { k } = c;
    const S = new Skin({
      z0: -2.2, z1: 2.95, zc: -0.4, n: 2.1,
      w: [[-2.2, 0.5], [-1.4, 0.58], [-0.2, 0.58], [1.0, 0.46], [2.1, 0.24], [2.95, 0.05]],
      top: [[-2.2, 1.34], [-1.4, 1.42], [-0.2, 1.4], [1.0, 1.16], [2.1, 0.92], [2.95, 0.74]],
      belt: [[-2.2, 0.86], [0, 0.82], [2.1, 0.7], [2.95, 0.68]],
      sill: [[-2.2, 0.4], [-1.4, 0.3], [0.8, 0.32], [2.1, 0.46], [2.95, 0.62]],
      tuck: [[-2.2, 0.36], [0, 0.32], [2.1, 0.18], [2.95, 0.03]], front: [0.12, 0.04, 0.04], back: [0.05, 0.02, 0.02],
    });
    shell(k, S);
    // 鼻尖、皮托管
    k.add('white', lathe([[0, 0.64], [0.03, 0.6], [0.075, 0.42], [0.135, 0.14], [0.17, -0.06]].reverse(), 20, 'z'), 0, 0.705, 2.5, -0.05, 0, 0);
    k.add('chrome', cylZ(0.012, 0.012, 0.5, 6), 0, 0.68, 3.26);
    // 座艙罩與駕駛
    k.push('under', S.patch('top', [[-0.3, -0.42], [0.3, -0.42], [0.24, 0.78], [-0.24, 0.78]], { round: 3, nv: 10 }));
    k.at(mat4(0, 1.2, 0.14, 0.13, 0, 0), () => {
      k.add('clear', new THREE.SphereGeometry(0.34, 16, 8, 0, TAU, 0, Math.PI / 2), 0, 0, 0, 0, 0, 0, 1, 1.42, 2.1);
      k.add('chrome', ring(0.34, 0.026, 7, 38), 0, 0.01, 0, Math.PI / 2, 0, 0, 1, 2.1, 1);
      k.add('chrome', ring(0.335, 0.018, 6, 24, Math.PI), 0, 0, 0.2, 0, 0, 0, 0.98, 1.4, 1);
    });
    driver(k, 0, 1.43, 0.0, 0.88);
    // 噴射引擎：進氣口、尾管、渦輪
    k.mir('paint', lathe([[0.2, -0.75], [0.24, 0], [0.22, 0.55], [0.17, 0.62], [0.15, 0.55]], 20, 'z'), 0.62, 1.0, -0.9);
    k.mir('under', new THREE.CircleGeometry(0.16, 18), 0.62, 1.0, -0.36);
    k.mir('metal', new THREE.ConeGeometry(0.07, 0.2, 14).rotateX(Math.PI / 2), 0.62, 1.0, -0.28);
    k.mir('paint', new THREE.ConeGeometry(0.205, 0.5, 20).rotateX(-Math.PI / 2), 0.62, 1.0, -1.89);
    k.add('steel', lathe([[0.4, 0.3], [0.52, 0.26], [0.56, 0], [0.53, -0.4], [0.46, -0.74], [0.42, -0.74], [0.45, -0.4], [0.4, 0]].reverse(), 30, 'z'), 0, 0.86, -2.2);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      k.add('metal', rbox(0.09, 0.02, 0.5, 0.008, 1).translate(0, 0.52, 0), 0, 0.86, -2.62, -0.0, 0, a);
    }
    k.add('chrome', ring(0.555, 0.03, 8, 34), 0, 0.86, -2.2);
    k.add('chrome', ring(0.445, 0.022, 8, 34), 0, 0.86, -2.94);
    k.add('glow', new THREE.CircleGeometry(0.42, 26).rotateY(Math.PI), 0, 0.86, -2.6);
    k.add('head', new THREE.RingGeometry(0.16, 0.27, 26).rotateY(Math.PI), 0, 0.86, -2.62);
    k.add('metal', new THREE.ConeGeometry(0.17, 0.42, 18).rotateX(-Math.PI / 2), 0, 0.86, -2.76);
    // 尾翼
    k.add('paint', fin([[-2.5, 1.28], [-1.05, 1.36], [-1.62, 1.7], [-2.28, 2.42], [-2.78, 2.46]], 0.09, 0.03));
    k.add('white', fin([[-2.7, 2.2], [-2.06, 2.2], [-2.28, 2.42], [-2.78, 2.46]], 0.104, 0.03));
    k.mir('paint', slab([[0.5, -2.35], [1.24, -2.62], [1.24, -2.2], [0.5, -1.5]], 0.06, 0.022), 0, 1.02, 0);
    k.mir('white', fin([[-2.68, 0.84], [-2.12, 0.86], [-2.24, 1.3], [-2.62, 1.36]], 0.05), 1.24);
    // 流線輪罩與輪臂
    k.mir('steel', rbox(0.7, 0.07, 0.24, 0.03), 0.66, 0.44, 1.42);
    k.mir('steel', rbox(0.76, 0.08, 0.3, 0.03), 0.72, 0.46, -1.42);
    const spat = (z, x, r, w, len) => {
      const F = new Skin({
        z0: z - len, z1: z + len * 0.86, zc: z, n: 2.6, tuck: 0.02, arches: [],
        w: [[z - len, w * 0.3], [z, w], [z + len * 0.86, w * 0.55]], top: [[z - len, r * 1.05], [z - len * 0.3, r * 2.1], [z + len * 0.2, r * 2.12], [z + len * 0.86, r * 1.25]],
        belt: r * 1.1, sill: r * 0.95, front: [0.18, w * 0.4, 0.08], back: [0.1, w * 0.1, 0.04],
      });
      const sh = F.shell({ key: 'paint', step: 0.09 });
      const m = mat4(x, 0, 0);
      for (const [key, g] of sh.shell) k.push(key, g, m).push(key, g, mat4(-x, 0, 0));
      k.push('under', sh.under, m).push('under', sh.under, mat4(-x, 0, 0));
      for (const sx of [x, -x]) k.push('white', F.patch('top', [[-0.04, z - len * 0.6], [0.04, z - len * 0.6], [0.04, z + len * 0.6], [-0.04, z + len * 0.6]], { square: true, nu: 2, nv: 14 }), mat4(sx, 0, 0));
    };
    spat(1.42, 1.04, 0.4, 0.17, 0.72);
    spat(-1.42, 1.14, 0.43, 0.2, 0.82);
    // 塗裝、車燈
    both(k, 'white', S, 'side', [[-2.05, 0.74], [2.2, 0.68], [2.2, 0.76], [-2.05, 0.96]], { square: true, nu: 26, nv: 3, off: 0.007 });
    numbers(k, S, -0.95, 0.88, 0.24);
    for (const z of [-0.62, 1.12]) lines(k, 'under', S, 'side', [[z, 0.42], [z, 0.8], [z, 1.12]], 0.02, { off: 0.0085, n: 16 });
    both(k, 'black', S, 'front', [[0.12, 0.84], [0.27, 0.8], [0.3, 0.92], [0.13, 0.93]], { round: 5, off: 0.007 });
    both(k, 'head', S, 'front', [[0.145, 0.855], [0.255, 0.825], [0.275, 0.9], [0.15, 0.912]], { round: 4, off: 0.012, bulge: 0.02 });
    k.mir('tail', rbox(0.06, 0.05, 0.2, 0.02), 1.24, 1.32, -2.56);
    pair(c, 1.04, 1.42, 0.4, 0.22, true, 'turbine');
    pair(c, 1.14, -1.42, 0.43, 0.26, false, 'turbine');
    return { roof: [0, 1.5, -0.95], rear: [0, 1.4, -1.5], front: [0, 0.76, 2.75], exhaust: [[0, 0.86, -2.95]], jet: true, hgt: 2.4, len: 5.7 };
  },

  /* 復古改裝：露引擎的老爺車 */
  rod(c) {
    const { k } = c;
    // 引擎蓋兩側（中間留給引擎）
    const S = new Skin({
      z0: -0.3, z1: 2.12, zc: 0, n: 4.2, tuck: 0.05,
      w: [[-0.3, 0.66], [0.4, 0.56], [2.12, 0.38]], top: [[-0.3, 1.16], [2.12, 1.06]], belt: 0.92, sill: 0.46,
      front: [0.04, 0.02, 0.02], back: [0.04, 0.02, 0.02],
    });
    shell(k, S);
    for (const sg of [1, -1]) decal(k, 'flames', S, 'side', 1.22, 0.78, 1.72, 0.5, { sg, nu: 14 });
    // 水箱罩
    const G = new Skin({
      z0: 2.06, z1: 2.34, n: 3.2, w: 0.43, top: 1.16, belt: 0.96, sill: 0.42, tuck: 0.06, front: [0.1, 0.05, 0.05], back: [0.04, 0.02, 0.02], bowF: 0.03,
    });
    shell(k, G, 'chrome', { step: 0.06 });
    k.push('under', G.patch('front', [[-0.29, 0.5], [0.29, 0.5], [0.31, 1.04], [-0.31, 1.04]], { round: 5, off: 0.006 }));
    for (let i = -5; i <= 5; i++) k.push('chrome', G.line('front', [[i * 0.05, 0.52 + Math.abs(i) * 0.004], [i * 0.054, 1.03 - i * i * 0.0025]], 0.018, { off: 0.013, bulge: 0.012 }));
    k.add('chrome', ball(0.05, 12, 8), 0, 1.2, 2.2, 0, 0, 0, 0.8, 1.2, 1.6);
    // 車艙：矮車頂
    const C = new Skin({
      z0: -2.1, z1: -0.2, n: 4.2, tuck: 0.1,
      w: [[-2.1, 0.6], [-1.4, 0.76], [-0.2, 0.7]], top: [[-2.1, 1.42], [-1.6, 1.78], [-0.9, 1.84], [-0.2, 1.8]], belt: [[-2.1, 1.0], [-0.2, 1.14]], sill: 0.44,
      front: [0.12, 0.06, 0.06], back: [0.4, 0.2, 0.24, 0.08], bowB: 0.14, bowF: 0.05, leanF: -0.12, yref: 1.1,
    });
    shell(k, C);
    pane(k, C, 'front', [[-0.56, 1.3], [0.56, 1.3], [0.52, 1.66], [-0.52, 1.66]], { frameKey: 'chrome' });
    pane(k, C, 'side', [[-1.14, 1.28], [-0.4, 1.28], [-0.45, 1.64], [-1.1, 1.64]]);
    pane(k, C, 'back', [[-0.34, 1.36], [0.34, 1.36], [0.28, 1.6], [-0.28, 1.6]], { round: 4 });
    seam(k, C, 'side', [[-0.32, 1.67], [-0.32, 0.6], [-0.44, 0.52], [-1.04, 0.52], [-1.18, 0.64], [-1.22, 1.67]], { n: 28 });
    k.mir('chrome', rbox(0.03, 0.035, 0.14, 0.012, 1), 0.78, 1.12, -1.02);
    seam(k, C, 'back', [[0, 0.62], [0.42, 0.62], [0.44, 1.14], [0, 1.2]]);
    decal(k, 'num', C, 'back', 0, 0.9, 0.34, 0.34);
    numbers(k, C, -0.74, 0.86, 0.23);
    // 後輪葉子板
    k.mir('paint', lathe([[0.585, -0.29], [0.64, -0.27], [0.69, -0.12], [0.7, 0.06], [0.67, 0.2], [0.6, 0.29], [0.57, 0.27], [0.62, 0.15], [0.64, 0], [0.6, -0.27]], 22, 'x', 2.75), 0.98, 0.56, -1.3, -2.95, 0, 0);
    // V8 引擎、機械增壓、進氣斗
    k.add('steel', rbox(0.62, 0.3, 1.1, 0.05), 0, 1.12, 1.0);
    k.at(mat4(0.24, 1.26, 1.0, 0, 0, -0.62), () => {
      k.add('chrome', rbox(0.2, 0.17, 1.02, 0.06), 0, 0, 0);
      for (let i = 0; i < 4; i++) k.add('red', rbox(0.21, 0.03, 0.05, 0.01, 1), 0, 0.075, -0.36 + i * 0.24);
    });
    k.at(mat4(-0.24, 1.26, 1.0, 0, 0, 0.62), () => {
      k.add('chrome', rbox(0.2, 0.17, 1.02, 0.06), 0, 0, 0);
      for (let i = 0; i < 4; i++) k.add('red', rbox(0.21, 0.03, 0.05, 0.01, 1), 0, 0.075, -0.36 + i * 0.24);
    });
    k.add('metal', rbox(0.34, 0.3, 0.74, 0.07), 0, 1.44, 0.98);
    for (let i = 0; i < 6; i++) k.add('steel', rbox(0.355, 0.2, 0.025, 0.01, 1), 0, 1.45, 0.7 + i * 0.11);
    k.add('chrome', rbox(0.4, 0.05, 0.62, 0.02), 0, 1.61, 0.98);
    k.add('chrome', rbox(0.44, 0.2, 0.46, 0.07), 0, 1.73, 1.0);
    k.add('red', rbox(0.36, 0.13, 0.04, 0.02), 0, 1.74, 1.226);
    k.add('black', cylZ(0.13, 0.13, 0.1, 20), 0, 1.42, 1.44);
    k.add('black', cylZ(0.17, 0.17, 0.1, 20), 0, 1.02, 1.6);
    k.add('matte', box(0.24, 0.42, 0.07), 0, 1.22, 1.52);
    k.add('chrome', cylZ(0.06, 0.06, 0.13, 14), 0, 1.42, 1.45);
    k.add('chrome', cylZ(0.07, 0.07, 0.13, 14), 0, 1.02, 1.61);
    // 排氣頭段、側排
    for (let i = 0; i < 4; i++) {
      const z = 1.44 - i * 0.26;
      k.mir('chrome', pipe([[0.36, 1.1, z], [0.62, 1.08, z - 0.02], [0.74, 0.84, z - 0.12], [0.74, 0.6, z - 0.3]], 0.045, 7, 8));
    }
    k.mir('chrome', cylZ(0.085, 0.085, 1.5, 14), 0.74, 0.55, 0.42);
    tailpipe(k, 0.74, 0.55, -0.3, 0.1, 0.18);
    // 車燈
    lamp(k, 0.56, 1.02, 1.98, 0.155);
    k.mir('chrome', pipe([[0.36, 0.86, 1.95], [0.56, 0.88, 1.92]], 0.025));
    for (const s of [1, -1]) {
      k.add('chrome', ring(0.1, 0.022, 6, 20), s * 0.46, 0.72, -2.02, 0, s * -0.25, 0);
      k.add('tail', ball(0.095, 14, 10), s * 0.46, 0.72, -2.01, 0, 0, 0, 1, 1, 0.6);
    }
    k.add('chrome', pipe([[-0.66, 0.5, -1.94], [-0.4, 0.5, -2.14], [0, 0.5, -2.2], [0.4, 0.5, -2.14], [0.66, 0.5, -1.94]], 0.05, 8, 8));
    // 前軸
    k.add('chrome', pipe([[-0.76, 0.38, 1.86], [-0.4, 0.3, 1.88], [0.4, 0.3, 1.88], [0.76, 0.38, 1.86]], 0.045, 6, 8));
    k.mir('chrome', pipe([[0.6, 0.38, 1.82], [0.5, 0.5, 0.7]], 0.026));
    k.mir('steel', rbox(0.1, 0.13, 3.6, 0.03, 1), 0.34, 0.42, 0.1);
    pair(c, 0.84, 1.86, 0.38, 0.24, true, 'rod');
    pair(c, 0.98, -1.3, 0.57, 0.48, false, 'rod');
    return { roof: [0, 1.84, -1.1], rear: [0, 1.32, -1.92], front: [0, 0.82, 2.38], exhaust: [[0.74, 0.55, -0.5], [-0.74, 0.55, -0.5]], hgt: 1.95, len: 4.6 };
  },
};

/* ------------------------------------------------------------------ */
/* 組裝                                                                 */
/* ------------------------------------------------------------------ */
const DETAIL = 0.45; // 近看的精細度
const TPL = new Map(); // 車型 → 建好的幾何（跟顏色無關，全部共用）
const WHEELS = new Map();
function wheelGeos(r, w, style, side) {
  const key = [r, w, style, side].join();
  if (!WHEELS.has(key)) {
    const src = withDetail(DETAIL, () => wheelKit(r, w, style)), k = new Kit();
    const m = side < 0 ? mat4(0, 0, 0, 0, 0, 0, -1, 1, 1) : null;
    for (const [mat, list] of src.parts) for (const p of list) k.push(mat, p.geo, m ? (p.m ? m.clone().multiply(p.m) : m) : p.m);
    WHEELS.set(key, bake(k)[0][1]);
  }
  return WHEELS.get(key);
}
function template(id) {
  if (!TPL.has(id)) {
    const c = { k: new Kit(), wheels: [] };
    const anchors = withDetail(DETAIL, () => BUILDERS[id](c));
    const parts = bake(c.k);
    // 遠看：車身、輪子合成一整塊再簡化；影子用更粗的
    const f = { k: new Kit(), wheels: [] };
    withDetail(0.25, () => {
      BUILDERS[id](f);
      for (const w of f.wheels) {
        const m = mat4(w.x, w.r, w.z), h = w.w / 2;
        f.k.push('tire', cylX(w.r, w.r, w.w, 40), m);
        f.k.push('rim', cylX(w.r * 0.62, w.r * 0.62, w.w, 28), mat4(w.x + Math.sign(w.x) * h * 0.06, w.r, w.z));
      }
    });
    const all = bake(f.k, true)[0][1];
    TPL.set(id, { parts, wheels: c.wheels, anchors, far: simplify(all, 0.12), shadow: simplify(all, 0.45, true) });
  }
  return TPL.get(id);
}
/*
 * 回傳 { group, tilt, body, wheels, anchors, def, setEnv(tex), setFar(bool), dispose() }
 *   group：放在世界座標（位置 + 車頭方向）
 *   tilt ：依地面傾斜 / 甩尾時車尾甩出去
 *   body ：壓扁、跳躍蓄力時縮放
 *   setEnv：換場景時換反射用的環境貼圖
 *   setFar：離鏡頭遠的時候換成簡化的整塊模型（每個分割畫面畫之前設定）
 */
export function buildCar(id, colorHex) {
  const def = CAR_BY_ID[id] || CARS[0];
  const M = makeMats(colorHex, def);
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  group.add(tilt);
  tilt.add(body);
  const tpl = template(def.id);
  const near = [];
  for (const [key, geo] of tpl.parts) {
    const m = new THREE.Mesh(geo, M[key]);
    if (key === 'clear') m.renderOrder = 2;
    body.add(m);
    near.push(m);
  }
  const wheels = tpl.wheels.map((w) => {
    const pivot = new THREE.Group();
    pivot.position.set(w.x, w.r, w.z);
    body.add(pivot);
    const spin = new THREE.Group();
    pivot.add(spin);
    spin.add(new THREE.Mesh(wheelGeos(w.r, w.w, w.style, Math.sign(w.x)), M.solid));
    near.push(pivot);
    return { pivot, spin, front: w.front, r: w.r };
  });
  const far = new THREE.Mesh(tpl.far, M.solid);
  far.visible = false;
  body.add(far, caster(tpl.shadow));
  const a = tpl.anchors;
  const V = (arr) => new THREE.Vector3(arr[0], arr[1], arr[2]);
  const anchors = {
    roof: V(a.roof),
    rear: V(a.rear),
    front: V(a.front),
    exhaust: (a.exhaust || []).map(V),
    jet: !!a.jet,
    hgt: a.hgt,
    len: a.len,
    wheels: wheels.map((w) => w.pivot.position.clone()),
  };
  const setEnv = (tex) => {
    for (const m of Object.values(M)) m.envMap = tex;
  };
  setEnv(studioEnv());
  return {
    def,
    group,
    tilt,
    body,
    wheels,
    anchors,
    setEnv,
    setFar(on) {
      if (far.visible === on) return;
      far.visible = on;
      for (const m of near) m.visible = !on;
    },
    dispose() {
      for (const m of Object.values(M)) m.dispose(); // 幾何、貼圖是共用的，不能丟
    },
  };
}
