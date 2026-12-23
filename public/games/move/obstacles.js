/*
 * 搬家大作戰 — 路上的障礙物
 * 座標：路的中心是原點，x = 前進方向、z = 右邊、y = 0 地面
 * 碰撞用的高度（clear / h）由 levels.js 決定，模型要剛好對上
 */
import * as THREE from '../../vendor/three.module.min.js';
import { C, FONT, Model, TAU, ball, box, cachedMat, canvasTex, cyl, cylX, cylZ, grad, lathe, lerp, limb, pipe, plate, rbox, ring, shade, smooth, textured, caster, ico } from './build.js';
import { OAK, WALNUT, WHITE, smallPot } from './indoor.js';
import { signMat } from './outdoor.js';

/* 黃黑斜紋的泡棉防撞條：提醒玩家這裡會撞到 */
const hazardMat = (a = '#ffcb1f', b = '#24232a') =>
  cachedMat('mv-hazard' + a, () =>
    textured(
      canvasTex('mv-hazard' + a, 256, 256, (g, w, h) => {
        g.fillStyle = a;
        g.fillRect(0, 0, w, h);
        g.fillStyle = b;
        for (let x = -w; x < w * 2; x += 128) {
          g.beginPath();
          g.moveTo(x, h);
          g.lineTo(x + 64, h);
          g.lineTo(x + 64 + h, 0);
          g.lineTo(x + h, 0);
          g.fill();
        }
      }),
      { roughness: 0.6 }
    )
  );
// 沿著 z 的圓角條，貼圖用公尺算
function hazardBar(M, w, h, L, x, y, z, r = 0.02, a, b) {
  const g = rbox(w, h, L, Math.min(r, w / 2.1, h / 2.1), 2), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / 0.34, (p.getY(i) + p.getX(i)) / 0.34);
  M.add(hazardMat(a, b), g, null, x, y, z);
}

/* ------------------------------------------------------------------ */
/* 頭頂上的東西                                                          */
/* ------------------------------------------------------------------ */
// 廚房吊櫃：橫跨走道
export function shelf(M, clear, hw) {
  const y = clear, H = 0.36, D = 0.36, c = '#7fb5a6', L = hw * 2;
  M.add('satin', box(D, H, L), shade(c, -0.12), 0, y + H / 2 + 0.03, 0);
  wood(M, D + 0.06, 0.035, L, 0, y + H + 0.045, 0);
  const n = 6, cw = L / n;
  for (const s of [1, -1]) for (let i = 0; i < n; i++) {
    const z = -L / 2 + cw * (i + 0.5);
    M.add('satin', rbox(0.02, H - 0.04, cw - 0.03, 0.007, 1), c, s * (D / 2 + 0.004), y + H / 2 + 0.03, z);
    if (i === 2 || i === 3) M.add('win', box(0.012, H - 0.13, cw - 0.14), '#d6eef2', s * (D / 2 + 0.012), y + H / 2 + 0.03, z);
    else M.add('satin', rbox(0.012, H - 0.13, cw - 0.14, 0.004, 1), shade(c, 0.2), s * (D / 2 + 0.012), y + H / 2 + 0.03, z);
    M.add('metal', ball(0.016, 12, 9), '#e3b04b', s * (D / 2 + 0.03), y + 0.1, z + (i % 2 ? -1 : 1) * (cw / 2 - 0.06));
  }
  hazardBar(M, D + 0.05, 0.05, L, 0, y + 0.025, 0);
  // 櫃子上面：罐子、碗、鍋子、盆栽
  const t = y + H + 0.063;
  [['#f0b23c', -1.25], ['#e4483c', -1.08], ['#3f8f8a', -0.92]].forEach(([cc, z], i) => {
    M.add('gloss', lathe([[0, 0], [0.06, 0], [0.066, 0.02], [0.066, 0.13 + i * 0.02], [0.052, 0.15 + i * 0.02], [0.052, 0.17 + i * 0.02], [0, 0.175 + i * 0.02]], 20), cc, 0, t, z);
    M.add('satin', cyl(0.056, 0.056, 0.03, 18), OAK, 0, t + 0.18 + i * 0.02, z);
  });
  for (let i = 0; i < 3; i++) M.add('gloss', lathe([[0, 0], [0.05, 0], [0.105, 0.065], [0.1, 0.066], [0.05, 0.01]], 24), ['#ffffff', '#a9d3e0', '#ffffff'][i], 0, t + i * 0.026, -0.42);
  M.add('metal', lathe([[0, 0], [0.12, 0], [0.13, 0.015], [0.13, 0.14], [0.137, 0.145], [0.128, 0.148]], 26), '#d3d9e0', 0, t, 0.12);
  M.at([0, t, 0.72], () => smallPot(M, '#e8794f', 1.15));
  M.at([0, t, 1.15], () => {
    for (const [d, a, cc] of [[0, 0.15, '#2f6fb3'], [0.034, -0.1, '#d8433f'], [0.068, 0.3, '#f0b23c']]) M.add('satin', rbox(0.2, 0.032, 0.26, 0.004, 1), cc, 0, 0.016 + d, 0, 0, a, 0);
  });
}
const wood = (M, w, h, d, x, y, z, c = OAK) => M.add('satin', rbox(w, h, d, 0.012, 1), c, x, y, z);
// 地下室的低水管
export function pipes(M, clear, hw) {
  const y = clear + 0.115, red = '#d8604a', L = hw * 2;
  const flange = (x, yy, z, r, c, ax = 'z') => {
    M.add('metal', ax === 'z' ? cylZ(r, r, 0.035, 22) : cyl(r, r, 0.035, 22), c, x, yy, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, q = r * 0.82;
      M.add('metal', ax === 'z' ? cylZ(0.009, 0.009, 0.06, 6) : cyl(0.009, 0.009, 0.06, 6), '#6d747f', x + Math.cos(a) * q, yy + (ax === 'z' ? Math.sin(a) * q : 0), z + (ax === 'z' ? 0 : Math.sin(a) * q));
    }
  };
  // 粗的：橫過走道，兩邊彎上去再進牆
  M.add('satin', pipe([[0, 2.0, -hw + 0.12], [0, 1.72, -hw + 0.12], [0, y, -hw + 0.24], [0, y, 0], [0, y, hw - 0.24], [0, 1.72, hw - 0.12], [0, 2.0, hw - 0.12]], 0.095, 9, 18, false, 0.18), red);
  for (const s of [1, -1]) {
    flange(0, y, s * (hw - 0.52), 0.142, '#aab2bd');
    flange(0, 1.8, s * (hw - 0.12), 0.142, '#aab2bd', 'y');
    M.add('satin', limb([[0, 1.98, s * (hw - 0.12)], [0, 2.06, s * (hw + 0.02)]], 0.095, { round: 16, seg: 3 }), red);
  }
  // 中間：黃黑泡棉
  const foam = new THREE.CylinderGeometry(0.113, 0.113, 1.3, 26, 1).rotateX(Math.PI / 2), uv = foam.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 3.8, uv.getX(i) * 2);
  M.add(hazardMat(), foam, null, 0, y, 0);
  // 細的藍水管 + 閥門
  M.add('satin', pipe([[0.24, 2.05, -hw + 0.05], [0.24, y + 0.1, -hw + 0.12], [0.24, y + 0.1, 0], [0.24, y + 0.1, hw - 0.12], [0.24, 2.05, hw - 0.05]], 0.042, 9, 12, false, 0.18), '#4f8fc4');
  for (const z of [-1.0, 0, 1.0]) {
    M.add('metal', cylZ(0.055, 0.055, 0.05, 14), '#aab2bd', 0.24, y + 0.1, z);
    M.add('metal', box(0.26, 0.022, 0.03), '#8b939e', 0.12, y + 0.125, z + 0.08);
  }
  M.at([0.24, y + 0.14, 0.45], () => {
    M.add('metal', cyl(0.05, 0.06, 0.07, 14), '#e3b04b');
    M.add('metal', cyl(0.014, 0.014, 0.14, 8), '#aab2bd', 0, 0.08, 0);
    M.add('gloss', ring(0.085, 0.013, 8, 26).rotateX(Math.PI / 2), '#e4483c', 0, 0.15, 0);
    for (let i = 0; i < 3; i++) M.add('gloss', cylX(0.009, 0.009, 0.17, 6), '#e4483c', 0, 0.15, 0, 0, (i / 3) * Math.PI, 0);
  });
  // 壓力表
  M.at([-0.1, y + 0.02, -0.98], () => {
    M.add('metal', cylX(0.075, 0.075, 0.05, 24), '#e3b04b', -0.03, 0.12, 0);
    M.add('matte', new THREE.CircleGeometry(0.062, 24).rotateY(-Math.PI / 2), '#ffffff', -0.057, 0.12, 0);
    M.add('matte', box(0.003, 0.05, 0.008), '#e4483c', -0.06, 0.135, 0.012, 0.7, 0, 0);
    M.add('metal', cyl(0.014, 0.014, 0.08, 8), '#e3b04b', 0, 0.05, 0);
  });
}
// 麵包店的招牌架：兩根柱子 + 條紋布簾 + 木招牌
export function signGate(M, clear) {
  const y = clear, W = 1.36, green = '#2f5d4c';
  for (const s of [1, -1]) {
    M.add('satin', lathe([[0, 0], [0.13, 0], [0.13, 0.1], [0.075, 0.16], [0.06, 0.5], [0.075, 0.54], [0.055, 0.6], [0.05, y + 0.72], [0.085, y + 0.76], [0.085, y + 0.8], [0.04, y + 0.84]], 18), green, 0, 0, s * W);
    M.add('gloss', ball(0.075, 16, 12), '#e3b04b', 0, y + 0.9, s * W);
    M.add('gloss', lathe([[0, 0], [0.17, 0], [0.21, 0.26], [0.225, 0.27], [0.2, 0.29], [0, 0.27]], 20), '#cf7446', 0, 0, s * (W + 0.3));
    M.add('matte', ico(0.25, 1), grad(-0.25, 0.25, '#3f8a3c', '#8ccb5e'), 0, 0.5, s * (W + 0.3));
    for (let i = 0; i < 6; i++) M.add('matte', ball(0.035, 8, 6), i % 2 ? '#ff6f91' : '#ffffff', Math.cos(i * 2.4) * 0.2, 0.52 + (i % 3) * 0.07, s * (W + 0.3) + Math.sin(i * 2.4) * 0.2);
  }
  M.add('satin', cylZ(0.035, 0.035, W * 2, 12), green, 0, y + 0.72, 0);
  // 木招牌
  const board = signMat('BAKERY', '#c9302c', '#fff4d6', 768, 160, 128, { border: '#f4d35e' });
  M.add('satin', rbox(0.07, 0.46, 2.4, 0.03, 2), '#7a1f1c', 0, y + 0.43, 0);
  for (const s of [1, -1]) M.add(board, new THREE.PlaneGeometry(2.3, 0.4), null, s * 0.0365, y + 0.43, 0, 0, (s * Math.PI) / 2, 0);
  for (const z of [-0.9, 0.9]) M.add('metal', cyl(0.009, 0.009, 0.08, 6), '#e3b04b', 0, y + 0.69, z);
  // 布簾：一條一條、下緣圓弧
  const n = 9, sw = 2.52 / n;
  for (let i = 0; i < n; i++) {
    const z = -1.26 + sw * (i + 0.5), c = i % 2 ? '#fff8ea' : '#e4483c';
    M.add('matte', box(0.03, 0.09, sw + 0.001), c, 0, y + 0.165, z);
    M.add('matte', cylX(sw / 2, sw / 2, 0.03, 20), c, 0, y + 0.14, z, 0, 0, 0, 1, 0.78, 1);
  }
  hazardBar(M, 0.06, 0.05, 2.62, 0, y + 0.027, 0);
}
// 門框 + 兩扇打開的玻璃門；wall(M, w, h, z, y) 補兩側和門楣上的牆
export function doorway(M, clear, hw, top, wall, seed = 0, warn = true) {
  const O = Math.min(1.32, hw - 0.12), T = 0.2, y = clear, c = WHITE;
  const side = hw - O - 0.02;
  if (side > 0.02) for (const s of [1, -1]) wall(M, side, y + 0.1, s * (O + 0.02 + side / 2), (y + 0.1) / 2);
  if (top - y > 0.2) wall(M, hw * 2, top - y - 0.1, 0, y + 0.1 + (top - y - 0.1) / 2);
  for (const k of [1, -1]) {
    // 門框線條：兩側 + 門楣（兩面都有）
    const x = k * (T / 2 + 0.012);
    for (const s of [1, -1]) {
      M.add('satin', rbox(0.035, y + 0.14, 0.13, 0.01, 1), c, x, (y + 0.14) / 2, s * (O + 0.065));
      M.add('satin', rbox(0.05, 0.2, 0.15, 0.012, 1), c, x, 0.1, s * (O + 0.065));
    }
    M.add('satin', rbox(0.035, 0.14, O * 2 + 0.26, 0.01, 1), c, x, y + 0.115, 0);
    M.add('satin', rbox(0.075, 0.05, O * 2 + 0.36, 0.015, 1), c, x, y + 0.205, 0);
  }
  for (const s of [1, -1]) M.add('satin', box(T, y + 0.05, 0.03), c, 0, y / 2, s * (O + 0.012));
  M.add('satin', box(T, 0.05, O * 2), c, 0, y + 0.072, 0);
  if (warn) hazardBar(M, T + 0.05, 0.048, O * 2, 0, y + 0.024, 0);
  M.add('satin', rbox(T + 0.06, 0.02, O * 2, 0.008, 1), WALNUT, 0, 0.006, 0);
  // 打開的門扇，靠在兩邊牆上
  for (const s of [1, -1]) {
    M.at([0.14, 0, s * (O - 0.005), 0, s * 0.07, 0], () => {
      const w = 1.0, h = y - 0.06, dc = seed % 2 ? '#3f7f86' : '#c9665a', z = s * 0.02;
      const bar = (ww, hh, x, yy) => M.add('satin', rbox(ww, hh, 0.045, 0.008, 1), dc, x, yy, z);
      bar(0.1, h, 0.05, h / 2 + 0.03);
      bar(0.1, h, w - 0.05, h / 2 + 0.03);
      bar(w - 0.2, 0.12, w / 2, h - 0.03);
      bar(w - 0.2, 0.5, w / 2, 0.28);
      M.add('satin', rbox(w - 0.32, 0.34, 0.06, 0.01, 1), shade(dc, 0.2), w / 2, 0.29, z);
      bar(0.035, h - 0.6, w / 2, h / 2 + 0.25);
      for (const q of [0.36, 0.68]) bar(w - 0.2, 0.035, w / 2, 0.53 + (h - 0.62) * q);
      M.add('win', box(w - 0.2, h - 0.62, 0.012), '#cfe9f2', w / 2, 0.53 + (h - 0.62) / 2, z);
      for (const k of [1, -1]) M.add('metal', pipe([[w - 0.06, 0.95, z], [w - 0.06, 0.95, z + k * 0.06], [w - 0.17, 0.95, z + k * 0.06]], 0.011, 4, 7, false, 0.1), '#e3b04b');
    });
  }
}
// 卡車車尾的捲門
export function rollerDoor(M, clear, hw, H) {
  const y = clear, W = hw * 2;
  M.add('gloss', box(0.26, H - y - 0.06, W + 0.2), '#fdfaf2', 0.02, y + 0.06 + (H - y - 0.06) / 2, 0);
  M.add(signMat('MOVING DAY', '#fdfaf2', '#ff7a35', 768, 128, 96), new THREE.PlaneGeometry(1.7, 0.28), null, -0.112, y + 0.31, 0, 0, -Math.PI / 2, 0);
  M.add('gloss', rbox(0.32, 0.08, W + 0.3, 0.025, 2), '#ff7a35', 0.02, H + 0.02, 0);
  for (let i = -2; i <= 2; i++) M.add('glow', rbox(0.02, 0.04, 0.1, 0.008, 1), '#ff3b30', -0.146, H + 0.02, i * 0.3);
  // 捲起來的門片
  M.add('metal', cylZ(0.13, 0.13, W - 0.1, 24), '#c3cbd4', 0.3, H - 0.2, 0);
  for (let i = 0; i < 3; i++) M.add('metal', rbox(0.03, 0.085, W - 0.12, 0.012, 1), i % 2 ? '#c3cbd4' : '#aeb7c1', 0.17, y + 0.1 + i * 0.09, 0);
  hazardBar(M, 0.3, 0.055, W - 0.02, 0.02, y + 0.028, 0);
  for (const s of [1, -1]) {
    M.add('metal', box(0.12, y, 0.045), '#aab2bd', 0.05, y / 2, s * (hw - 0.024));
    M.add('gloss', rbox(0.2, H, 0.12, 0.02, 1), '#ff7a35', -0.02, H / 2, s * (hw + 0.07));
  }
}

/* ------------------------------------------------------------------ */
/* 地上的東西                                                            */
/* ------------------------------------------------------------------ */
const blockTex = () =>
  canvasTex('mv-abc', 1024, 256, (g) => {
    ['A', 'B', 'C', '★'].forEach((t, i) => {
      g.fillStyle = '#fff6e2';
      g.fillRect(i * 256, 0, 256, 256);
      g.strokeStyle = g.fillStyle = ['#e4483c', '#2f6fb3', '#3a9273', '#f0a01c'][i];
      g.lineWidth = 26;
      g.strokeRect(i * 256 + 13, 13, 230, 230);
      g.font = `900 160px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, i * 256 + 128, 140);
    });
  });
function block(M, s, k, ...tr) {
  const g = box(s, s, s), uv = g.attributes.uv, n = uv.count / 6;
  for (let i = 0; i < uv.count; i++) uv.setX(i, ((k + Math.floor(i / n)) % 4) * 0.25 + uv.getX(i) * 0.25);
  M.add(cachedMat('mv-abc', () => textured(blockTex(), { roughness: 0.5 })), g, null, ...tr);
}
export function teddy(M, H) {
  // 坐著的泰迪熊，總高 H，臉朝 -x（朝玩家）；原點 = 屁股底下
  const k = H / 0.8, fur = (x, y, z, n, o) => o.set('#c08447').multiplyScalar(0.86 + 0.16 * smooth(-0.6, 0.8, n.y)), cream = '#f0d3a0';
  M.at([0, 0, 0, 0, Math.PI, 0, k], () => {
    M.add('matte', limb([[0, 0.14, 0], [0, 0.27, 0], [0, 0.4, 0]], [0.17, 0.175, 0.12], { round: 24, seg: 14, flat: [1.06, 0.92], up: [1, 0, 0] }), fur);
    M.add('matte', ball(0.13, 20, 14), cream, 0.062, 0.25, 0, 0, 0, 0, 0.85, 1.12, 0.95);
    M.add('matte', ball(0.17, 26, 18), fur, 0, 0.575, 0, 0, 0, 0, 0.96, 0.94, 1.1);
    M.add('matte', ball(0.075, 18, 13), cream, 0.135, 0.535, 0, 0, 0, 0, 0.85, 0.78, 1.05);
    M.add('gloss', ball(0.027, 14, 10), '#3a2418', 0.2, 0.56, 0, 0, 0, 0, 0.7, 0.75, 1.15);
    M.add('matte', pipe([[0.193, 0.515, -0.035], [0.205, 0.497, -0.016], [0.206, 0.52, 0], [0.205, 0.497, 0.016], [0.193, 0.515, 0.035]], 0.0045, 4, 5), '#3a2418');
    for (const s of [1, -1]) {
      M.add('matte', ball(0.064, 18, 13), fur, -0.01, 0.715, s * 0.122, 0, 0, 0, 0.6, 1, 1);
      M.add('matte', ball(0.042, 14, 10), cream, 0.02, 0.713, s * 0.122, 0, 0, 0, 0.5, 1, 1);
      M.add('gloss', ball(0.021, 14, 10), '#1d1512', 0.148, 0.605, s * 0.062, 0, 0, 0, 0.6, 1.15, 1);
      M.add('glow', ball(0.0065, 8, 6), '#ffffff', 0.16, 0.613, s * 0.062 + 0.005);
      M.add('matte', limb([[0.02, 0.4, s * 0.13], [0.1, 0.32, s * 0.2], [0.17, 0.24, s * 0.16]], [0.06, 0.058, 0.062], { round: 16, seg: 12 }), fur);
      M.add('matte', limb([[0.04, 0.085, s * 0.09], [0.2, 0.08, s * 0.15]], [0.085, 0.078], { round: 18, seg: 8 }), fur);
      M.add('matte', ball(0.056, 16, 12), cream, 0.262, 0.082, s * 0.172, 0, -s * 0.36, 0, 0.42, 1, 1);
      // 領結
      M.add('matte', limb([[0.13, 0.425, s * 0.012], [0.135, 0.43, s * 0.07]], [0.016, 0.044], { round: 12, seg: 5, flat: [0.5, 1], up: [0, 1, 0] }), '#e4483c');
    }
    M.add('matte', ball(0.024, 12, 9), '#b8332a', 0.142, 0.426, 0);
  });
}
// 玩具箱 + 坐在上面的大泰迪熊（頭頂 = 障礙高度 h，寬度控制在 ±0.45）
export function toys(M, h, len) {
  const H = 0.44, W = 0.82, D = len, blue = '#3f8fd0', red = '#e4483c', yel = '#ffc83d';
  M.add('satin', rbox(D, H - 0.04, W, 0.02, 2), blue, 0, H / 2 + 0.01, 0);
  for (const y of [0.05, H - 0.02]) M.add('satin', rbox(D + 0.03, 0.055, W + 0.03, 0.015, 1), yel, 0, y, 0);
  for (const sx of [1, -1]) for (const sz of [1, -1]) M.add('satin', rbox(0.06, H, 0.06, 0.012, 1), yel, sx * (D / 2 - 0.01), H / 2, sz * (W / 2 - 0.01));
  // 星星、把手
  const star = plate(Array.from({ length: 10 }, (_, i) => [Math.sin((i / 10) * TAU) * (i % 2 ? 0.055 : 0.125), Math.cos((i / 10) * TAU) * (i % 2 ? 0.055 : 0.125)]), 0.02, 0.005);
  for (const s of [1, -1]) M.add('satin', star, '#ffffff', s * (D / 2 + 0.004), H / 2 + 0.01, 0, 0, Math.PI / 2, 0);
  for (const s of [1, -1]) M.add('metal', pipe([[-0.07, 0, 0], [-0.07, 0, 0.035], [0.07, 0, 0.035], [0.07, 0, 0]], 0.011, 4, 7, false, 0.1), '#e3b04b', 0, H * 0.62, s * (W / 2 + 0.003), 0, s < 0 ? Math.PI : 0, 0);
  M.at([0, H, 0.03], () => teddy(M, h - H - 0.005));
  // 旁邊塞滿的玩具
  block(M, 0.15, 0, -0.1, H + 0.075, -0.3, 0, 0.3, 0);
  block(M, 0.13, 1, 0.09, H + 0.065, -0.32, 0, -0.25, 0);
  block(M, 0.12, 2, -0.06, H + 0.21, -0.31, 0, 0.7, 0);
  M.add('gloss', ball(0.085, 20, 14), (x, y, z, n, o) => o.set(Math.floor(((Math.atan2(z, x) / TAU + 1) % 1) * 6) % 2 ? '#ffffff' : red), 0.13, H + 0.08, 0.33, 0.4, 0, 0.3);
  // 套圈圈
  M.at([-0.12, H, 0.32, 0, 0, 0.1], () => {
    ['#e4483c', '#ff9f3a', '#ffd23f', '#6cb655', '#3f8fd0'].forEach((c, i) => M.add('gloss', ring(0.062 - i * 0.008, 0.02, 9, 24).rotateX(Math.PI / 2), c, 0, 0.022 + i * 0.034, 0));
    M.add('gloss', ball(0.026, 12, 9), '#e4483c', 0, 0.205, 0);
  });
  // 掉在地上的
  block(M, 0.14, 3, -D / 2 - 0.12, 0.07, -0.26, 0, 0.5, 0);
  block(M, 0.12, 0, -D / 2 - 0.1, 0.06, 0.02, 0, -0.3, 0);
  M.at([-D / 2 - 0.15, 0, 0.28, 0, 0.6, 0], () => {
    // 小卡車
    M.add('gloss', rbox(0.2, 0.05, 0.1, 0.012, 1), red, 0, 0.06, 0);
    M.add('gloss', rbox(0.065, 0.075, 0.1, 0.015, 2), yel, -0.065, 0.115, 0);
    M.add('gloss', rbox(0.11, 0.06, 0.1, 0.01, 1), '#3f8fd0', 0.04, 0.11, 0);
    for (const x of [-0.065, 0.065]) for (const s of [1, -1]) M.add('matte', cylZ(0.031, 0.031, 0.025, 16), '#24262c', x, 0.032, s * 0.055);
  });
}
// 施工護欄：A 字腳架、紅白斜紋板、警示燈；頂端 = h
export function barrier(M, h) {
  const W = 1.24;
  for (const s of [1, -1]) {
    for (const k of [1, -1]) M.add('satin', limb([[k * 0.015, h - 0.04, s * 0.5], [k * 0.27, 0.02, s * 0.5]], 0.028, { round: 8, seg: 1 }), '#f4f1ea');
    M.add('satin', cylX(0.014, 0.014, 0.3, 8), '#aab2bd', 0, 0.42, s * 0.5);
    for (const k of [1, -1]) M.add('matte', rbox(0.12, 0.05, 0.12, 0.018, 1), '#24262c', k * 0.27, 0.025, s * 0.5);
  }
  for (const [y, hh] of [[h - 0.13, 0.24], [h - 0.47, 0.2], [h - 0.76, 0.16]]) for (const k of [1, -1]) hazardBar(M, 0.028, hh, W, k * (0.045 + (h - y) * 0.215), y, 0, 0.008, '#ff6a1c', '#ffffff');
  M.add('satin', rbox(0.09, 0.03, 0.18, 0.01, 1), '#f4f1ea', 0, h - 0.015, 0);
}
export const barrierLights = (M, h) => {
  for (const s of [1, -1]) {
    M.add('satin', rbox(0.09, 0.05, 0.1, 0.015, 1), '#24262c', 0, h - 0.13, s * 0.67);
    M.add('gloss', cylX(0.058, 0.058, 0.055, 22), '#ffa61c', 0, h - 0.055, s * 0.67);
  }
};

/* ------------------------------------------------------------------ */
/* 會動的：掃地機器人、柯基犬（都朝 +x 前進）                                */
/* ------------------------------------------------------------------ */
export function buildVacuum() {
  const g = new THREE.Group();
  const M = new Model(), d = '#f4f6f9', k = '#2b2f3a';
  M.add('gloss', lathe([[0, 0.018], [0.185, 0.018], [0.196, 0.03], [0.198, 0.07], [0.19, 0.088], [0.17, 0.094], [0, 0.096]], 44), d);
  M.add('satin', lathe([[0.1985, 0.034], [0.203, 0.04], [0.203, 0.062], [0.1985, 0.068]], 44, 'y', Math.PI), k, 0, 0, 0, 0, 0, 0);
  M.add('gloss', lathe([[0, 0.097], [0.13, 0.097], [0.135, 0.0955]], 40), '#dfe5ec');
  M.add('gloss', lathe([[0, 0.096], [0.062, 0.096], [0.064, 0.118], [0.058, 0.126], [0, 0.128]], 30), k, -0.045, 0, 0);
  M.add('gloss', lathe([[0, 0.128], [0.04, 0.128]], 24), '#59c7e8', -0.045, 0.0008, 0);
  M.add('gloss', rbox(0.03, 0.006, 0.07, 0.003, 1), '#ff8f5a', 0.09, 0.098, 0);
  for (const s of [1, -1]) M.add('matte', cylZ(0.035, 0.035, 0.03, 16), '#24262c', 0, 0.034, s * 0.12);
  // 貼在上面的大眼睛
  for (const s of [1, -1]) {
    M.add('gloss', ball(0.03, 16, 12), '#ffffff', 0.135, 0.103, s * 0.055, 0, 0, 0, 1, 0.55, 1);
    M.add('gloss', ball(0.014, 12, 9), '#1c1a22', 0.146, 0.114, s * 0.052, 0, 0, 0, 1, 0.6, 1);
  }
  g.add(M.group());
  const vs = caster(cyl(0.2, 0.2, 0.08, 12));
  vs.position.y = 0.05;
  g.add(vs);
  // 旋轉的邊刷
  const brushes = [1, -1].map((s) => {
    const B = new Model();
    for (let i = 0; i < 3; i++) B.add('matte', limb([[0, 0, 0], [Math.cos((i / 3) * TAU) * 0.075, -0.006, Math.sin((i / 3) * TAU) * 0.075]], [0.005, 0.009], { round: 5, seg: 2, flat: [1, 0.4] }), '#ff8f5a');
    const b = B.group();
    b.position.set(0.13, 0.014, s * 0.13);
    g.add(b);
    return b;
  });
  const led = new THREE.Mesh(ring(0.066, 0.0055, 7, 34).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x0b5a3c, emissive: 0x2dffa0, emissiveIntensity: 1.5 }));
  led.position.set(-0.045, 0.114, 0);
  g.add(led);
  return { obj: g, led, brushes };
}
export function buildDog() {
  // 柯基：身體長、腿短、大耳朵
  const g = new THREE.Group();
  const M = new Model(), tan = C('#e39a4c'), dk = C('#c97a30'), wh = C('#fff8ec');
  M.add('matte', limb([[-0.21, 0.225, 0], [-0.1, 0.235, 0], [0.06, 0.232, 0], [0.18, 0.25, 0]], [0.088, 0.098, 0.096, 0.092], { round: 24, seg: 26, flat: [1.02, 1], up: [0, 1, 0] }), (x, y, z, n, o) => o.copy(tan).lerp(dk, smooth(0.3, 0.9, n.y) * 0.6).lerp(wh, Math.max(smooth(-0.25, -0.6, n.y), smooth(0.17, 0.22, x), smooth(-0.255, -0.28, x))));
  M.add('matte', limb([[0.15, 0.27, 0], [0.24, 0.37, 0]], [0.082, 0.07], { round: 20, seg: 8 }), (x, y, z, n, o) => o.copy(tan).lerp(wh, smooth(0.0, 0.35, n.x - n.y * 0.3)));
  // 頭
  M.at([0.262, 0.405, 0], () => {
    M.add('matte', ball(0.088, 26, 18), (x, y, z, n, o) => o.copy(tan).lerp(dk, smooth(0.03, 0.08, y) * 0.5).lerp(wh, Math.max(smooth(0.026, 0.012, Math.abs(z)) * smooth(-0.02, 0.03, x), smooth(-0.01, -0.035, y))), 0, 0, 0, 0, 0, 0, 0.98, 0.9, 1.06);
    M.add('matte', limb([[0.05, -0.022, 0], [0.12, -0.03, 0]], [0.046, 0.031], { round: 18, seg: 8, flat: [1.1, 0.9], up: [0, 1, 0] }), wh);
    M.add('gloss', ball(0.0165, 14, 10), '#24202a', 0.153, -0.016, 0, 0, 0, 0, 0.8, 0.8, 1.15);
    M.add('matte', limb([[0.11, -0.052, 0], [0.135, -0.07, 0], [0.138, -0.094, 0]], [0.013, 0.015, 0.011], { round: 10, flat: [1, 0.4], up: [1, 0, 0] }), '#ff7d8f');
    for (const s of [1, -1]) {
      M.add('gloss', ball(0.0135, 14, 10), '#1c1a22', 0.074, 0.018, s * 0.038, 0, 0, 0, 0.6, 1.15, 1);
      M.add('glow', ball(0.004, 8, 6), '#ffffff', 0.0815, 0.0235, s * 0.038 + 0.002);
      M.at([-0.02, 0.062, s * 0.052, s * 0.3, 0, 0.12], () => {
        M.add('matte', limb([[0, -0.012, 0], [0, 0.04, 0], [0, 0.098, 0]], [0.04, 0.033, 0.006], { round: 14, seg: 10, flat: [1, 0.42], up: [1, 0, 0] }), tan);
        M.add('matte', limb([[0.013, 0, 0], [0.011, 0.04, 0], [0.004, 0.08, 0]], [0.026, 0.02, 0.004], { round: 12, seg: 8, flat: [1, 0.3], up: [1, 0, 0] }), '#ffc9b8');
      });
    }
  });
  // 項圈
  M.at([0.2, 0.325, 0, 0, 0, -0.75], () => {
    M.add('satin', ring(0.079, 0.011, 9, 30).rotateX(Math.PI / 2), '#2f8fd8');
    M.add('metal', cylX(0.02, 0.02, 0.006, 16), '#f4c64e', 0.088, -0.026, 0);
  });
  g.add(M.group());
  const ds = caster(limb([[-0.2, 0.2, 0], [0.16, 0.22, 0], [0.26, 0.4, 0]], [0.1, 0.1, 0.08]));
  g.add(ds);
  const leg = new Model();
  leg.add('matte', limb([[0, 0, 0], [0.004, -0.07, 0], [0, -0.13, 0]], [0.046, 0.034, 0.026], { round: 14, seg: 10 }), (x, y, z, n, o) => o.copy(tan).lerp(wh, smooth(-0.05, -0.07, y)));
  leg.add('matte', ball(0.031, 14, 10), wh, 0.01, -0.14, 0, 0, 0, 0, 1.2, 0.62, 1);
  const legs = [[0.15, 0.058], [0.15, -0.058], [-0.17, 0.058], [-0.17, -0.058]].map(([x, z]) => {
    const l = leg.group();
    l.position.set(x, 0.162, z);
    g.add(l);
    return l;
  });
  const T = new Model();
  T.add('matte', limb([[0, 0, 0], [-0.04, 0.03, 0], [-0.062, 0.075, 0]], [0.034, 0.036, 0.016], { round: 12, seg: 10 }), (x, y, z, n, o) => o.copy(tan).lerp(wh, smooth(0.05, 0.075, y)));
  const tail = T.group();
  tail.position.set(-0.27, 0.27, 0);
  g.add(tail);
  return { obj: g, legs, tail };
}
/* 終點：兩根柱子拉一條布條 + 地上的方格線；W = 半寬 */
const checker = () => canvasTex('mv-checker', 64, 64, (g) => {
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
    g.fillStyle = (i + k) % 2 ? '#24232a' : '#ffffff';
    g.fillRect(i * 32, k * 32, 32, 32);
  }
});
export function goalLine(M, W) {
  const g = new THREE.PlaneGeometry(0.36, W * 2).rotateX(-Math.PI / 2), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.5, (uv.getY(i) * W * 2) / 0.24);
  M.add(cachedMat('mv-checker', () => textured(checker(), { roughness: 0.7 })), g, null, 0, 0.012, 0);
}
export function goalBanner(M, W, y) {
  // 微微下垂的布條
  const seg = 24, pos = [], uv = [], idx = [], h = 0.42;
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= 1; j++) {
    const u = i / seg, sag = 0.16 * (1 - (2 * u - 1) ** 2);
    pos.push(Math.sin(u * 9) * 0.012, y - sag - (j ? 0 : h), lerp(W, -W, u) * -1);
    uv.push(u, j);
    if (i && j) {
      const q = i * 2 + 1;
      idx.push(q - 3, q - 2, q - 1, q - 1, q - 2, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = cachedMat('mv-goal', () => textured(canvasTex('mv-goal', 1024, 192, (c, w, hh) => {
    c.fillStyle = '#ffc83d';
    c.fillRect(0, 0, w, hh);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) for (const x0 of [0, w - 128]) {
      c.fillStyle = (i + k) % 2 ? '#24232a' : '#ffffff';
      c.fillRect(x0 + i * 32, k * 32, 32, 32);
    }
    c.fillStyle = '#24232a';
    c.font = `900 150px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('GOAL', w / 2, hh * 0.55);
  }), { roughness: 0.8, side: THREE.DoubleSide }));
  M.add(m, g);
  for (const s of [1, -1]) M.add('metal', ball(0.04, 12, 9), '#e3b04b', 0, y - 0.01, s * W);
}
