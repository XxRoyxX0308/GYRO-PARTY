/*
 * 8 台外型完全不同的車（全部用程式組出來，不需要模型檔）
 * 車頭朝 +z，地面 y = 0，車身顏色 = 玩家顏色
 */
import * as THREE from '../../vendor/three.module.min.js';

export const CARS = [
  { id: 'bolt', name: '閃電跑車', en: 'BOLT', desc: '低趴跑車，極速最快', spd: 5, acc: 3, hdl: 3, wt: 2, radius: 1.3 },
  { id: 'bigfoot', name: '巨輪怪獸', en: 'BIGFOOT', desc: '超大輪胎的怪獸卡車，撞人最痛', spd: 3, acc: 3, hdl: 2, wt: 5, radius: 1.6 },
  { id: 'bubble', name: '泡泡車', en: 'BUBBLE', desc: '圓滾滾小車，起步快、超靈活', spd: 2, acc: 5, hdl: 5, wt: 1, radius: 1.15 },
  { id: 'formula', name: '方程式', en: 'FORMULA', desc: '開輪賽車，過彎又快又穩', spd: 4, acc: 4, hdl: 4, wt: 1, radius: 1.3 },
  { id: 'van', name: '麵包車', en: 'LOAF VAN', desc: '方方正正的麵包車，很重推不動', spd: 3, acc: 2, hdl: 3, wt: 5, radius: 1.45 },
  { id: 'buggy', name: '沙灘越野', en: 'BUGGY', desc: '鋼管車架越野車，加速很猛', spd: 3, acc: 4, hdl: 4, wt: 2, radius: 1.3 },
  { id: 'jet', name: '火箭車', en: 'JET', desc: '屁股裝了噴射引擎，直線無敵', spd: 5, acc: 3, hdl: 2, wt: 3, radius: 1.3 },
  { id: 'rod', name: '復古改裝', en: 'HOT ROD', desc: '長車頭露出引擎的老爺車', spd: 4, acc: 3, hdl: 3, wt: 3, radius: 1.35 },
];
export const CAR_BY_ID = Object.fromEntries(CARS.map((c) => [c.id, c]));

/* ------------------------------------------------------------------ */
/* 小工具                                                               */
/* ------------------------------------------------------------------ */
function mats(colorHex) {
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.38, metalness: 0.25 });
  const c = new THREE.Color(colorHex);
  const hsl = {};
  c.getHSL(hsl);
  const darkPaint = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hsl.h, hsl.s * 0.9, hsl.l * 0.55), roughness: 0.5, metalness: 0.2 });
  const paintDS = paint.clone();
  paintDS.side = THREE.DoubleSide;
  return {
    paint,
    paintDS,
    darkPaint,
    dark: new THREE.MeshStandardMaterial({ color: 0x23232a, roughness: 0.7, metalness: 0.2 }),
    black: new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.85 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.22, metalness: 0.85 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1b2a3c, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.88 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.3, metalness: 0.7 }),
    head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3c4, emissiveIntensity: 1.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xff2030, emissive: 0xff1020, emissiveIntensity: 1.1 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xffa000, emissiveIntensity: 1.0 }),
    glow: new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a10, emissiveIntensity: 2 }),
    accent: (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45, metalness: 0.2 }),
  };
}

function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
const box = (p, w, h, d, mat, x, y, z, rx, ry, rz) => add(p, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
const sph = (p, r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = add(p, new THREE.SphereGeometry(r, 20, 14), mat, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
};
// 沿 z 軸的圓柱
const cylZ = (p, r1, r2, len, mat, x, y, z, seg = 16) => add(p, new THREE.CylinderGeometry(r1, r2, len, seg), mat, x, y, z, Math.PI / 2, 0, 0);
const cylY = (p, r1, r2, len, mat, x, y, z, seg = 14) => add(p, new THREE.CylinderGeometry(r1, r2, len, seg), mat, x, y, z);
// 兩點之間的鋼管
function tube(p, a, b, r, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  p.add(m);
  return m;
}
// 側面輪廓（z, y）往左右擠出成車身
function side(p, pts, width, mat, bevel = 0.07) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth: Math.max(0.01, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate((width - bevel * 2) / 2, 0, 0);
  const m = new THREE.Mesh(geo, mat);
  p.add(m);
  return m;
}

function wheel(body, list, M, x, z, r, w, front, rimMat) {
  const pivot = new THREE.Group();
  pivot.position.set(x, r, z);
  body.add(pivot);
  const spin = new THREE.Group();
  pivot.add(spin);
  add(spin, new THREE.CylinderGeometry(r, r, w, 20), M.tire, 0, 0, 0, 0, 0, Math.PI / 2);
  add(spin, new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 14), rimMat || M.rim, 0, 0, 0, 0, 0, Math.PI / 2);
  // 輪輻（看得出輪子在轉）
  box(spin, w + 0.05, r * 1.15, r * 0.16, M.dark, 0, 0, 0);
  box(spin, w + 0.05, r * 0.16, r * 1.15, M.dark, 0, 0, 0);
  list.push({ pivot, spin, front, r });
}

/* ------------------------------------------------------------------ */
/* 各車型                                                               */
/* ------------------------------------------------------------------ */
const BUILDERS = {
  bolt(b, M, W) {
    side(b, [[-2.15, 0.36], [2.05, 0.32], [2.27, 0.5], [2.0, 0.68], [0.9, 0.8], [-1.9, 0.88], [-2.2, 0.8]], 1.9, M.paint);
    side(b, [[0.9, 0.76], [0.05, 1.2], [-0.95, 1.2], [-1.75, 0.86]], 1.5, M.glass, 0.04);
    side(b, [[0.25, 1.17], [0.05, 1.24], [-0.95, 1.23], [-1.15, 1.17]], 1.46, M.paint, 0.03);
    // 尾翼
    box(b, 0.08, 0.36, 0.16, M.black, 0.62, 1.04, -1.95);
    box(b, 0.08, 0.36, 0.16, M.black, -0.62, 1.04, -1.95);
    box(b, 2.0, 0.07, 0.5, M.black, 0, 1.24, -2.0);
    // 側進氣口、條紋
    box(b, 1.96, 0.16, 0.7, M.black, 0, 0.58, -0.75);
    box(b, 0.36, 0.03, 4.05, M.white, 0, 0.83, 0.05);
    box(b, 0.42, 0.1, 0.06, M.head, 0.6, 0.6, 2.2);
    box(b, 0.42, 0.1, 0.06, M.head, -0.6, 0.6, 2.2);
    box(b, 1.5, 0.08, 0.06, M.tail, 0, 0.74, -2.22);
    cylZ(b, 0.09, 0.09, 0.3, M.chrome, 0.35, 0.42, -2.2);
    cylZ(b, 0.09, 0.09, 0.3, M.chrome, -0.35, 0.42, -2.2);
    for (const [x, z] of [[0.92, 1.35], [-0.92, 1.35], [0.92, -1.32], [-0.92, -1.32]]) wheel(b, W, M, x, z, 0.42, 0.34, z > 0);
    return { roof: [0, 1.24, -0.45], rear: [0, 0.9, -1.55], front: [0, 0.62, 2.2], exhaust: [[0.35, 0.42, -2.35], [-0.35, 0.42, -2.35]], hgt: 1.3, len: 4.4 };
  },

  bigfoot(b, M, W) {
    box(b, 1.5, 0.3, 3.5, M.dark, 0, 1.05, 0);
    side(b, [[-2.0, 1.25], [2.1, 1.25], [2.22, 1.82], [0.95, 1.96], [-2.0, 1.96]], 2.1, M.paint);
    side(b, [[0.95, 1.9], [0.5, 2.6], [-0.55, 2.6], [-0.62, 1.9]], 1.9, M.paint, 0.05);
    box(b, 1.96, 0.42, 0.9, M.glass, 0, 2.25, -0.05);
    box(b, 1.6, 0.4, 0.06, M.glass, 0, 2.27, 0.74, -0.6);
    box(b, 1.85, 0.08, 1.25, M.black, 0, 1.98, -1.35);
    // 車頂燈架
    box(b, 1.7, 0.08, 0.1, M.black, 0, 2.72, 0.1);
    for (const x of [-0.6, -0.2, 0.2, 0.6]) box(b, 0.26, 0.18, 0.14, M.amber, x, 2.84, 0.12);
    // 防滾架
    tube(b, [0.85, 1.97, -0.75], [0.85, 2.55, -0.95], 0.06, M.chrome);
    tube(b, [-0.85, 1.97, -0.75], [-0.85, 2.55, -0.95], 0.06, M.chrome);
    tube(b, [0.85, 2.55, -0.95], [-0.85, 2.55, -0.95], 0.06, M.chrome);
    box(b, 2.0, 0.18, 0.22, M.chrome, 0, 1.3, 2.18);
    box(b, 0.36, 0.14, 0.06, M.head, 0.62, 1.62, 2.23);
    box(b, 0.36, 0.14, 0.06, M.head, -0.62, 1.62, 2.23);
    box(b, 1.6, 0.1, 0.06, M.tail, 0, 1.75, -2.02);
    // 避震
    for (const [x, z] of [[1, 1.45], [-1, 1.45], [1, -1.45], [-1, -1.45]]) tube(b, [x * 0.7, 1.25, z * 0.8], [x * 1.05, 0.95, z], 0.07, M.chrome);
    for (const [x, z] of [[1.25, 1.45], [-1.25, 1.45], [1.25, -1.45], [-1.25, -1.45]]) wheel(b, W, M, x, z, 0.95, 0.78, z > 0, M.paint);
    return { roof: [0, 2.62, -0.05], rear: [0, 1.98, -1.4], front: [0, 1.45, 2.25], exhaust: [[0.5, 1.2, -2.05]], hgt: 2.9, len: 4.4 };
  },

  bubble(b, M, W) {
    sph(b, 1, M.paint, 0, 0.95, 0, 1.0, 0.82, 1.25);
    const dome = add(b, new THREE.SphereGeometry(0.9, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass, 0, 1.12, 0.18);
    dome.scale.set(0.95, 0.85, 1.05);
    add(b, new THREE.TorusGeometry(1.02, 0.08, 8, 28), M.black, 0, 0.72, 0, Math.PI / 2).scale.set(1, 1.25, 1);
    // 大眼睛車燈
    for (const x of [0.42, -0.42]) {
      sph(b, 0.22, M.white, x, 1.0, 1.08);
      sph(b, 0.1, M.black, x * 1.05, 1.02, 1.27);
    }
    const ant = cylY(b, 0.025, 0.025, 0.9, M.black, -0.45, 2.0, -0.6, 6);
    ant.rotation.z = 0.15;
    sph(b, 0.14, M.accent(0xffe066), -0.52, 2.46, -0.6);
    box(b, 0.7, 0.08, 0.06, M.tail, 0, 0.92, -1.22);
    for (const [x, z] of [[0.82, 0.82], [-0.82, 0.82], [0.82, -0.85], [-0.82, -0.85]]) wheel(b, W, M, x, z, 0.32, 0.3, z > 0);
    return { roof: [0, 1.82, -0.15], rear: [0, 1.25, -1.05], front: [0, 0.9, 1.3], exhaust: [[0.3, 0.45, -1.2]], hgt: 2.0, len: 2.7 };
  },

  formula(b, M, W) {
    const acc = M.accent(0xf4f4f0);
    side(b, [[-2.2, 0.3], [2.25, 0.3], [2.45, 0.38], [1.2, 0.6], [0.3, 0.74], [-0.6, 0.8], [-1.6, 0.92], [-2.2, 0.82]], 0.82, M.paint, 0.06);
    side(b, [[-1.6, 0.3], [0.35, 0.3], [0.5, 0.6], [-1.65, 0.7]], 1.7, M.paint, 0.08);
    // 前後翼
    box(b, 2.1, 0.06, 0.5, acc, 0, 0.24, 2.32);
    box(b, 0.06, 0.25, 0.55, M.black, 1.05, 0.3, 2.32);
    box(b, 0.06, 0.25, 0.55, M.black, -1.05, 0.3, 2.32);
    box(b, 0.08, 0.55, 0.2, M.black, 0, 1.0, -2.0);
    box(b, 1.75, 0.09, 0.52, acc, 0, 1.3, -2.05);
    box(b, 0.06, 0.4, 0.6, M.black, 0.88, 1.2, -2.05);
    box(b, 0.06, 0.4, 0.6, M.black, -0.88, 1.2, -2.05);
    // 駕駛與進氣口
    box(b, 0.6, 0.14, 0.9, M.black, 0, 0.78, -0.25);
    sph(b, 0.25, M.accent(0xffd23f), 0, 1.0, -0.32);
    box(b, 0.36, 0.09, 0.08, M.black, 0, 1.03, -0.1);
    box(b, 0.34, 0.4, 0.7, M.paint, 0, 1.02, -0.95);
    box(b, 0.2, 0.08, 0.06, M.tail, 0, 0.55, -2.25);
    const big = [[1.0, -1.5], [-1.0, -1.5]];
    for (const [x, z] of [[0.98, 1.45], [-0.98, 1.45]]) wheel(b, W, M, x, z, 0.44, 0.42, true);
    for (const [x, z] of big) wheel(b, W, M, x, z, 0.48, 0.5, false);
    return { roof: [0, 1.24, -0.95], rear: [0, 0.95, -1.55], front: [0, 0.48, 2.25], exhaust: [[0, 0.62, -2.3]], hgt: 1.4, len: 4.7 };
  },

  van(b, M, W) {
    side(b, [[-2.25, 0.4], [2.1, 0.4], [2.3, 0.72], [2.25, 1.2], [1.75, 2.02], [1.3, 2.22], [-2.15, 2.22], [-2.3, 2.0]], 1.95, M.paint, 0.12);
    box(b, 2.02, 0.5, 3.1, M.glass, 0, 1.72, -0.45);
    box(b, 1.7, 0.6, 0.06, M.glass, 0, 1.72, 1.9, -0.75);
    box(b, 2.0, 0.24, 4.4, M.white, 0, 0.86, 0);
    box(b, 0.36, 0.2, 0.06, M.head, 0.62, 1.05, 2.33);
    box(b, 0.36, 0.2, 0.06, M.head, -0.62, 1.05, 2.33);
    box(b, 0.2, 0.36, 0.06, M.tail, 0.78, 1.2, -2.34);
    box(b, 0.2, 0.36, 0.06, M.tail, -0.78, 1.2, -2.34);
    box(b, 2.0, 0.2, 0.22, M.dark, 0, 0.5, 2.3);
    box(b, 2.0, 0.2, 0.22, M.dark, 0, 0.5, -2.35);
    // 車頂行李架
    box(b, 1.6, 0.06, 2.8, M.black, 0, 2.38, -0.5);
    for (const z of [-1.8, -0.5, 0.8]) box(b, 1.7, 0.1, 0.08, M.black, 0, 2.36, z);
    box(b, 0.9, 0.42, 0.7, M.accent(0x9b6b3e), -0.25, 2.62, -1.2);
    box(b, 0.6, 0.32, 0.55, M.accent(0xf08a24), 0.42, 2.56, -0.45);
    for (const [x, z] of [[0.92, 1.45], [-0.92, 1.45], [0.92, -1.45], [-0.92, -1.45]]) wheel(b, W, M, x, z, 0.42, 0.32, z > 0);
    return { roof: [0, 2.42, 1.05], rear: [0, 1.45, -2.25], front: [0, 0.75, 2.4], exhaust: [[0.55, 0.38, -2.35]], hgt: 2.85, len: 4.6 };
  },

  buggy(b, M, W) {
    box(b, 1.5, 0.12, 3.3, M.dark, 0, 0.5, 0);
    side(b, [[0.45, 0.55], [1.9, 0.55], [2.02, 0.76], [0.6, 0.96]], 1.3, M.paint, 0.05);
    box(b, 0.6, 0.55, 0.12, M.black, 0, 0.85, -0.45);
    box(b, 0.6, 0.12, 0.55, M.black, 0, 0.6, -0.2);
    // 鋼管車架
    const T = (a, c) => tube(b, a, c, 0.055, M.paint);
    T([0.66, 0.55, 0.45], [0.55, 1.55, 0.05]);
    T([-0.66, 0.55, 0.45], [-0.55, 1.55, 0.05]);
    T([0.66, 0.55, -0.95], [0.55, 1.55, -0.8]);
    T([-0.66, 0.55, -0.95], [-0.55, 1.55, -0.8]);
    T([0.55, 1.55, 0.05], [-0.55, 1.55, 0.05]);
    T([0.55, 1.55, -0.8], [-0.55, 1.55, -0.8]);
    T([0.55, 1.55, 0.05], [0.55, 1.55, -0.8]);
    T([-0.55, 1.55, 0.05], [-0.55, 1.55, -0.8]);
    T([0.55, 1.55, -0.8], [-0.55, 1.0, -1.6]);
    T([-0.55, 1.55, -0.8], [0.55, 1.0, -1.6]);
    T([0.6, 0.5, 2.05], [-0.6, 0.5, 2.05]);
    T([0.6, 0.5, 2.05], [0.66, 0.55, 1.4]);
    T([-0.6, 0.5, 2.05], [-0.66, 0.55, 1.4]);
    // 外露引擎、備胎
    box(b, 0.8, 0.45, 0.6, M.dark, 0, 0.82, -1.35);
    cylY(b, 0.16, 0.16, 0.3, M.chrome, 0.22, 1.18, -1.35);
    cylY(b, 0.16, 0.16, 0.3, M.chrome, -0.22, 1.18, -1.35);
    add(b, new THREE.TorusGeometry(0.38, 0.14, 8, 16), M.tire, 0, 1.05, -1.85);
    box(b, 0.3, 0.12, 0.06, M.head, 0.4, 0.75, 2.0);
    box(b, 0.3, 0.12, 0.06, M.head, -0.4, 0.75, 2.0);
    wheel(b, W, M, 0.95, 1.35, 0.42, 0.3, true);
    wheel(b, W, M, -0.95, 1.35, 0.42, 0.3, true);
    wheel(b, W, M, 1.02, -1.25, 0.56, 0.46, false);
    wheel(b, W, M, -1.02, -1.25, 0.56, 0.46, false);
    return { roof: [0, 1.6, -0.38], rear: [0, 1.42, -1.3], front: [0, 0.8, 1.95], exhaust: [[0.4, 0.7, -1.7]], hgt: 1.65, len: 4.3 };
  },

  jet(b, M, W) {
    const acc = M.accent(0xf4f4f0);
    cylZ(b, 0.56, 0.56, 3.5, M.paint, 0, 0.85, -0.25, 20);
    add(b, new THREE.ConeGeometry(0.56, 1.3, 20), M.paint, 0, 0.85, 2.15, Math.PI / 2);
    sph(b, 0.12, M.black, 0, 0.85, 2.8);
    cylZ(b, 0.64, 0.56, 0.9, M.dark, 0, 0.85, -2.3, 20);
    cylZ(b, 0.42, 0.42, 0.05, M.glow, 0, 0.85, -2.76, 16);
    side(b, [[-2.5, 1.25], [-1.3, 1.25], [-2.55, 2.3], [-2.75, 2.3]], 0.12, M.paint, 0.02);
    box(b, 2.7, 0.06, 0.95, acc, 0, 0.72, -0.95);
    box(b, 1.6, 0.05, 0.5, acc, 0, 0.7, 1.4);
    sph(b, 0.5, M.glass, 0, 1.3, 0.45, 0.85, 0.65, 1.6);
    box(b, 0.1, 0.12, 4.2, acc, 0, 1.43, -0.3);
    // 外伸輪臂
    box(b, 2.2, 0.08, 0.12, M.dark, 0, 0.42, 1.4);
    box(b, 2.4, 0.08, 0.12, M.dark, 0, 0.42, -1.5);
    wheel(b, W, M, 1.05, 1.4, 0.4, 0.22, true);
    wheel(b, W, M, -1.05, 1.4, 0.4, 0.22, true);
    wheel(b, W, M, 1.18, -1.5, 0.42, 0.26, false);
    wheel(b, W, M, -1.18, -1.5, 0.42, 0.26, false);
    return { roof: [0, 1.42, -0.8], rear: [0, 1.4, -1.65], front: [0, 0.9, 2.9], exhaust: [[0, 0.85, -2.85]], jet: true, hgt: 2.3, len: 5.6 };
  },

  rod(b, M, W) {
    side(b, [[-0.2, 0.5], [2.2, 0.5], [2.32, 0.95], [-0.2, 1.05]], 1.12, M.paint, 0.08);
    side(b, [[-0.3, 0.5], [-2.0, 0.5], [-2.05, 1.05], [-1.85, 1.75], [-0.45, 1.75], [-0.25, 1.1]].reverse(), 1.6, M.paint, 0.08);
    box(b, 1.66, 0.42, 1.0, M.glass, 0, 1.42, -1.15);
    box(b, 1.3, 0.4, 0.06, M.glass, 0, 1.42, -0.38, -0.25);
    // 後輪大葉子板
    for (const x of [0.98, -0.98]) {
      add(b, new THREE.CylinderGeometry(0.72, 0.72, 0.56, 16, 1, false, 0, Math.PI), M.paint, x, 0.56, -1.3, 0, 0, Math.PI / 2).material = M.paintDS;
    }
    // 引擎增壓器、進氣、排氣管
    box(b, 0.62, 0.34, 0.8, M.chrome, 0, 1.18, 1.0);
    box(b, 0.46, 0.3, 0.42, M.black, 0, 1.48, 1.08);
    for (const x of [0.62, -0.62]) {
      cylZ(b, 0.07, 0.07, 1.6, M.chrome, x, 0.62, 0.7, 8);
      for (const z of [1.2, 0.9, 0.6, 0.3]) tube(b, [x * 0.8, 0.85, z], [x, 0.62, z], 0.05, M.chrome);
    }
    box(b, 1.0, 0.42, 0.1, M.chrome, 0, 0.78, 2.3);
    for (const x of [0.5, -0.5]) cylZ(b, 0.15, 0.15, 0.12, M.head, x, 1.0, 2.25);
    box(b, 0.24, 0.12, 0.06, M.tail, 0.6, 0.95, -2.06);
    box(b, 0.24, 0.12, 0.06, M.tail, -0.6, 0.95, -2.06);
    wheel(b, W, M, 0.76, 1.75, 0.36, 0.24, true);
    wheel(b, W, M, -0.76, 1.75, 0.36, 0.24, true);
    wheel(b, W, M, 0.98, -1.3, 0.56, 0.5, false);
    wheel(b, W, M, -0.98, -1.3, 0.56, 0.5, false);
    return { roof: [0, 1.77, -1.15], rear: [0, 1.1, -1.85], front: [0, 0.95, 2.35], exhaust: [[0.62, 0.62, -0.15], [-0.62, 0.62, -0.15]], hgt: 1.8, len: 4.4 };
  },
};

/*
 * 回傳 { group, tilt, body, wheels, anchors, def, paint, dispose() }
 *   group：放在世界座標（位置 + 車頭方向）
 *   tilt ：依地面傾斜 / 甩尾時車尾甩出去
 *   body ：壓扁、跳躍蓄力時縮放
 */
export function buildCar(id, colorHex) {
  const def = CAR_BY_ID[id] || CARS[0];
  const M = mats(colorHex);
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  group.add(tilt);
  tilt.add(body);
  const wheels = [];
  const a = BUILDERS[def.id](body, M, wheels);
  body.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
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
  return {
    def,
    group,
    tilt,
    body,
    wheels,
    anchors,
    paint: M.paint,
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      for (const m of Object.values(M)) if (m && m.dispose) m.dispose();
    },
  };
}
