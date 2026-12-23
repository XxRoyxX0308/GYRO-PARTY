/*
 * 搬家大作戰 — 戶外模型：房子、商店、街道設施、樹、搬家卡車
 * 房子、設施都面向 +z、寬度沿著 x；y = 0 是地面
 */
import * as THREE from '../../vendor/three.module.min.js';
import { C, FONT, Model, TAU, V, ball, box, cachedMat, canvasTex, cyl, cylX, cylZ, grad, lathe, lerp, limb, pipe, plate, rbox, ring, rrect, seeded, shade, smooth, textured, ico } from './build.js';
import { flower, grassTuft } from '../race/props.js';
import { cartonModel, lumber, woodMat } from './cargo.js';
import { OAK, WALNUT, WHITE, floorPlant, handle, sofa, washer, wood } from './indoor.js';

/* ------------------------------------------------------------------ */
/* 建材貼圖（灰白色，乘上頂點顏色）                                          */
/* ------------------------------------------------------------------ */
const speck = (g, w, h, n, r, a) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * a})` : `rgba(255,255,255,${r() * a})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
  }
};
// 磚牆：貼圖一張 = 1 公尺寬、1 公尺高
export const brickMat = () =>
  cachedMat('mv-brick', () =>
    textured(
      canvasTex('mv-brick', 512, 512, (g, w, h) => {
        const r = seeded(3);
        g.fillStyle = '#fffaf0';
        g.fillRect(0, 0, w, h);
        for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) {
          const x = (i + (j % 2) * 0.5) * 128, y = (j * h) / 8, sd = seeded(j * 7 + (((i % 4) + 4) % 4) * 31 + 2)();
          const q = 205 + sd * 50;
          g.fillStyle = `rgb(${q},${q * 0.98},${q * 0.96})`;
          rrect(g, x + 4, y + 4, 120, h / 8 - 8, 7);
          g.fill();
          g.fillStyle = 'rgba(60,20,10,0.16)';
          g.fillRect(x + 6, y + h / 8 - 9, 116, 4);
        }
        speck(g, w, h, 2600, r, 0.09);
      }),
      { roughness: 0.95 }
    )
  );
// 橫條外牆板
export const sidingMat = () =>
  cachedMat('mv-siding', () =>
    textured(
      canvasTex('mv-siding', 64, 512, (g, w, h) => {
        for (let j = 0; j < 6; j++) {
          const y = (j * h) / 6, s = g.createLinearGradient(0, y, 0, y + h / 6);
          s.addColorStop(0, '#ffffff');
          s.addColorStop(0.86, '#ececec');
          s.addColorStop(0.9, '#9b9b9b');
          s.addColorStop(1, '#c9c9c9');
          g.fillStyle = s;
          g.fillRect(0, y, w, h / 6 + 1);
        }
      }),
      { roughness: 0.75 }
    )
  );
// 屋瓦
export const shingleMat = () =>
  cachedMat('mv-shingle', () =>
    textured(
      canvasTex('mv-shingle', 512, 512, (g, w, h) => {
        const r = seeded(8);
        g.fillStyle = '#8d8d8d';
        g.fillRect(0, 0, w, h);
        for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) {
          const x = (i + (j % 2) * 0.5) * 64, y = (j * h) / 8, q = 205 + seeded(j * 13 + (((i % 8) + 8) % 8) * 5 + 1)() * 50;
          const s = g.createLinearGradient(0, y, 0, y + 64);
          s.addColorStop(0, `rgb(${q * 0.72},${q * 0.72},${q * 0.72})`);
          s.addColorStop(0.5, `rgb(${q},${q},${q})`);
          g.fillStyle = s;
          g.beginPath();
          g.roundRect(x + 1.5, y, 61, 61, [0, 0, 20, 20]);
          g.fill();
        }
        speck(g, w, h, 1500, r, 0.08);
      }),
      { roughness: 0.85 }
    )
  );
// 盒子，貼圖座標用公尺算（每面不會被拉長）
export function metreBox(w, h, d, k = 1) {
  const g = box(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    uv.setXY(i, (ax > 0.5 ? p.getZ(i) : p.getX(i)) * k, (ay > 0.5 ? p.getZ(i) : p.getY(i)) * k);
  }
  return g;
}
export const signMat = (text, bg, fg, w = 512, h = 128, size = 86, o = {}) =>
  cachedMat(`mv-sign-${text}-${bg}-${fg}-${w}`, () =>
    textured(
      canvasTex(`mv-sign-${text}-${bg}-${fg}-${w}`, w, h, (g) => {
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        if (o.border) {
          g.strokeStyle = o.border;
          g.lineWidth = h * 0.05;
          rrect(g, h * 0.09, h * 0.09, w - h * 0.18, h - h * 0.18, h * 0.12);
          g.stroke();
        }
        g.fillStyle = fg;
        g.font = `900 ${size}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, w / 2, h * 0.54);
      }),
      { roughness: 0.6 }
    )
  );

/* ------------------------------------------------------------------ */
/* 房子                                                                 */
/* ------------------------------------------------------------------ */
export function win(M, x, y, z, w, h, o = {}) {
  const f = o.frame || WHITE;
  M.at([x, y, z, 0, o.ry || 0, 0], () => {
    M.add('win', new THREE.PlaneGeometry(w, h), grad(-h / 2, h / 2, o.lit ? '#ffd98a' : '#5d8fb0', o.lit ? '#fff0c4' : '#bfe4f5'), 0, 0, 0.012);
    for (const s of [1, -1]) {
      M.add('satin', box(w + 0.18, 0.09, 0.08), f, 0, s * (h / 2 + 0.03), 0.03);
      M.add('satin', box(0.09, h, 0.08), f, s * (w / 2 + 0.045), 0, 0.03);
      if (o.shut) {
        M.add('satin', box(w * 0.42, h + 0.14, 0.05), o.shut, s * (w * 0.71 + 0.1), 0, 0.028);
        for (let k = 0; k < 2; k++) M.add('satin', new THREE.PlaneGeometry(w * 0.3, h * 0.42), shade(o.shut, -0.2), s * (w * 0.71 + 0.1), (k - 0.5) * h * 0.5, 0.0545);
      }
    }
    M.add('satin', box(0.045, h, 0.05), f, 0, 0, 0.025);
    M.add('satin', box(w, 0.045, 0.05), f, 0, h * 0.08, 0.025);
    if (o.curtain) for (const s of [1, -1]) M.add('matte', box(w * 0.2, h * 0.94, 0.012), o.curtain, s * w * 0.38, 0, 0.018);
    M.add('satin', box(w + 0.3, 0.06, 0.16), f, 0, -h / 2 - 0.08, 0.07);
    if (o.flowers) {
      M.add('matte', rbox(w + 0.1, 0.2, 0.24, 0.03, 1), '#a5653a', 0, -h / 2 - 0.16, 0.18);
      const n = Math.round(w / 0.2);
      for (let i = 0; i < n; i++) {
        const xx = (i - (n - 1) / 2) * 0.2;
        M.add('matte', ico(0.12, 0), i % 2 ? '#4f9a44' : '#6cb655', xx, -h / 2 - 0.03, 0.18);
        M.add('matte', ico(0.055, 0), [o.flowers, '#ffffff', shade(o.flowers, 0.4)][i % 3], xx + 0.02, -h / 2 + 0.05, 0.23 - (i % 2) * 0.07);
      }
    }
  });
}
// 斜屋頂：屋脊沿 x；w 含屋簷、d 含屋簷、h 屋脊高
function gable(M, w, d, h, y, c, wall, wallMat, o = {}) {
  const L = Math.hypot(d / 2, h), a = Math.atan2(h, d / 2);
  for (const s of [1, -1]) {
    M.at([0, y + h / 2 + 0.06, (s * d) / 4, s * a, 0, 0], () => {
      const g = metreBox(w, 0.12, L + 0.1, 0.55);
      if (s < 0) for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setY(i, -g.attributes.uv.getY(i));
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, -uv.getY(i));
      M.add(shingleMat(), g, c);
      M.add('satin', box(w + 0.04, 0.16, 0.08), WHITE, 0, -0.02, s * (L / 2 + 0.06));
    });
  }
  M.add('satin', cylX(0.1, 0.1, w + 0.02, 10), shade(c, -0.2), 0, y + h + 0.1, 0);
  // 山牆
  const tri = plate([[-d / 2 + 0.3, 0], [d / 2 - 0.3, 0], [0, h - 0.12]], 0.08, 0);
  const uv = tri.attributes.uv, p = tri.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
  for (const s of [1, -1]) {
    M.add(wallMat, tri, wall, s * (w / 2 - (o.over || 0.3)), y, 0, 0, Math.PI / 2, 0);
    for (const k of [1, -1]) M.add('satin', box(0.07, 0.2, L + 0.12), WHITE, s * (w / 2), y + h / 2, (k * d) / 4, k * a, 0, 0);
  }
}
const HOUSE = [
  { wall: '#f6d9a8', roof: '#b5533d', trim: '#3f7f86', door: '#e4483c', fl: '#ff6f91' },
  { wall: '#a9d3e0', roof: '#5b6b8c', trim: '#ffffff', door: '#f0b23c', fl: '#ffc83d' },
  { wall: '#f3b7a4', roof: '#7a4a3c', trim: '#5a8f6b', door: '#2f6f8f', fl: '#ffffff' },
  { wall: '#cfe3b4', roof: '#94503c', trim: '#8a5531', door: '#8a5531', fl: '#ff8f5a' },
  { wall: '#fbf3e0', roof: '#4c7a80', trim: '#d9694a', door: '#4c7a80', fl: '#e4483c' },
  { wall: '#d8c6ee', roof: '#5a4a78', trim: '#ffffff', door: '#5a4a78', fl: '#ffd23f' },
];
export function house(M, seed) {
  const K = HOUSE[seed % HOUSE.length], r = seeded(seed * 71 + 9);
  const w = 5.4 + r() * 1.0, d = 4.4, h1 = 2.7, h2 = 2.4, H = h1 + h2;
  const sd = sidingMat(), F = d / 2;
  M.add(brickMat(), metreBox(w + 0.1, 0.5, d + 0.1), '#b8a392', 0, 0.2, 0);
  M.add(sd, metreBox(w, H - 0.4, d), K.wall, 0, 0.4 + (H - 0.4) / 2, 0);
  // 邊角、腰線
  for (const x of [w / 2, -w / 2]) for (const z of [F, -F]) M.add('satin', box(0.18, H - 0.4, 0.18), WHITE, x, 0.4 + (H - 0.4) / 2, z);
  M.add('satin', box(w + 0.12, 0.16, d + 0.12), WHITE, 0, h1 + 0.1, 0);
  M.add('satin', box(w + 0.2, 0.2, d + 0.2), WHITE, 0, H, 0);
  gable(M, w + 0.7, d + 0.8, 2.0, H, K.roof, K.wall, sd, { over: 0.36 });
  // 前面凸出來的老虎窗
  M.at([seed % 2 ? 1.2 : -1.2, H + 0.55, F - 0.55], () => {
    M.add(sd, metreBox(1.3, 1.0, 1.3), K.wall);
    win(M, 0, 0.02, 0.655, 0.62, 0.6, { frame: WHITE });
    M.at([0, 0, 0, 0, Math.PI / 2, 0], () => gable(M, 1.7, 1.7, 0.6, 0.5, K.roof, K.wall, sd, { over: 0.2 }));
  });
  // 煙囪
  const cx = seed % 2 ? -w / 2 + 1 : w / 2 - 1;
  M.add(brickMat(), metreBox(0.7, 2.6, 0.7), '#b5614a', cx, H + 1.5, -0.7);
  M.add('matte', rbox(0.86, 0.16, 0.86, 0.03, 1), '#d9d2c6', cx, H + 2.86, -0.7);
  M.add('matte', cyl(0.14, 0.17, 0.34, 14), '#cf7446', cx, H + 3.08, -0.7);
  // 門廊
  const px = seed % 2 ? 1.3 : -1.3;
  M.at([px, 0, F], () => {
    M.add('matte', box(2.1, 0.4, 1.3), '#cfc6b6', 0, 0.2, 0.65);
    M.add('matte', box(1.3, 0.2, 0.36), '#dcd4c4', 0, 0.1, 1.46);
    M.add('satin', rbox(1.0, 2.05, 0.08, 0.02, 1), WHITE, 0, 1.42, 0.03);
    M.add('satin', rbox(0.82, 1.92, 0.08, 0.02, 1), K.door, 0, 1.37, 0.06);
    for (const [y, hh] of [[1.86, 0.62], [0.96, 0.8]]) for (const s of [1, -1]) M.add('satin', rbox(0.27, hh, 0.03, 0.01, 1), shade(K.door, y > 1.5 ? 0.35 : -0.16), s * 0.18, y, 0.1);
    M.add('metal', ball(0.045, 12, 9), '#e3b04b', 0.31, 1.3, 0.14);
    M.add('matte', ring(0.17, 0.045, 8, 22), '#4f9a44', 0, 1.9, 0.14);
    for (const s of [1, -1]) {
      M.add('satin', lathe([[0.1, 0.4], [0.1, 0.5], [0.065, 0.55], [0.06, 2.3], [0.1, 2.36], [0.1, 2.44]], 14), WHITE, s * 0.92, 0, 1.18);
      M.add('gloss', lathe([[0, 0.4], [0.13, 0.4], [0.17, 0.68], [0.15, 0.7], [0, 0.68]], 16), '#cf7446', s * 0.72, 0, 0.32);
      M.add('matte', ico(0.22, 2), grad(-0.2, 0.2, '#3f8a3c', '#8ccb5e'), s * 0.72, 0.86, 0.32);
    }
    M.add('satin', box(2.3, 0.14, 1.5), WHITE, 0, 2.5, 0.7);
    M.at([0, 0, 0.7, 0, Math.PI / 2, 0], () => gable(M, 1.6, 2.5, 0.7, 2.52, K.roof, K.wall, sd, { over: 0.1 }));
  });
  // 窗戶
  const big = -px * 0.95;
  win(M, big, 1.62, F, 1.5, 1.25, { shut: K.trim, flowers: K.fl, curtain: '#fff6e6' });
  for (const x of [-w * 0.27, w * 0.27]) win(M, x, h1 + 1.25, F, 0.9, 1.1, { shut: K.trim, curtain: '#fff6e6', flowers: x > 0 === seed % 2 > 0 ? K.fl : null });
  for (const s of [1, -1]) for (const z of [-0.9, 0.9]) for (const y of [1.62, h1 + 1.25]) win(M, s * (w / 2), y, z, 0.85, 1.05, { ry: (s * Math.PI) / 2 });
  for (const x of [-1.4, 1.4]) for (const y of [1.62, h1 + 1.25]) win(M, x, y, -F, 0.95, 1.05, { ry: Math.PI });
  return { w, d };
}
// 條紋遮陽棚：上緣貼牆（z = 0），往外往下
export function stripedAwning(M, w, y, out, drop, c1, c2 = '#fff8ea') {
  const n = Math.round(w / 0.28), sw = w / n, L = Math.hypot(out, drop), a = Math.atan2(drop, out);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + sw * (i + 0.5), c = i % 2 ? c2 : c1;
    M.add('matte', box(sw + 0.001, 0.025, L), c, x, y - drop / 2, out / 2, a, 0, 0);
    // 下緣一片一片的圓弧
    M.add('matte', cylZ(sw / 2, sw / 2, 0.022, 16), c, x, y - drop - 0.1, out - 0.004);
    M.add('matte', box(sw + 0.001, 0.11, 0.022), c, x, y - drop - 0.05, out - 0.004);
  }
}
const SHOPS = [
  { t: 'FLOWERS', bg: '#3f7f5a', fg: '#fff4d6', aw: '#ff7b9c', wall: '#f0d3b0' },
  { t: 'COFFEE', bg: '#5a3825', fg: '#ffe6bd', aw: '#8a5531', wall: '#c9665a' },
  { t: 'TOYS', bg: '#2f6fb3', fg: '#ffe14d', aw: '#e4483c', wall: '#a9d3e0' },
  { t: 'PIZZA', bg: '#c9302c', fg: '#fff4d6', aw: '#3a9273', wall: '#f3dfae' },
  { t: 'BOOKS', bg: '#28456b', fg: '#ffd98a', aw: '#f0b23c', wall: '#d59a7a' },
];
// 連棟的店面：一樓商店、樓上住家
export function rowhouse(M, seed) {
  const S = SHOPS[seed % SHOPS.length], w = 5.6, d = 3.6, floors = 2 + (seed % 2), H = 3.1 + floors * 2.5, F = d / 2;
  const mat = seed % 3 === 1 ? brickMat() : 'matte';
  M.add(mat, metreBox(w, H, d), S.wall, 0, H / 2, 0);
  // 一樓店面
  M.add('satin', box(w - 0.2, 2.75, 0.14), shade(S.bg, -0.1), 0, 1.38, F + 0.03);
  M.add('win', new THREE.PlaneGeometry(2.7, 1.7), grad(-0.9, 0.9, '#ffd694', '#cfeaf5'), -0.95, 1.5, F + 0.106);
  M.add('win', new THREE.PlaneGeometry(0.8, 1.9), grad(-1, 1, '#ffd694', '#cfeaf5'), 1.55, 1.25, F + 0.106);
  for (const x of [-2.32, -0.95, 0.42]) M.add('satin', box(0.08, 1.8, 0.07), WHITE, x, 1.5, F + 0.12);
  for (const y of [0.62, 2.38]) M.add('satin', box(2.82, 0.08, 0.07), WHITE, -0.95, y, F + 0.12);
  M.add('satin', box(0.1, 2.3, 0.1), WHITE, 1.1, 1.15, F + 0.12);
  M.add('satin', box(0.1, 2.3, 0.1), WHITE, 2.0, 1.15, F + 0.12);
  M.add('metal', box(0.04, 0.4, 0.06), '#e3b04b', 1.24, 1.15, F + 0.16);
  // 櫥窗裡擺的東西
  const r = seeded(seed + 60);
  for (let i = 0; i < 9; i++) M.add('matte', i % 2 ? ball(0.13 + r() * 0.05, 12, 9) : rbox(0.24, 0.2 + r() * 0.2, 0.05, 0.03, 1), [S.aw, '#ffd23f', '#ffffff', '#6cb655', '#ff8f5a'][i % 5], -2.1 + i * 0.29, 0.86, F + 0.125, 0, 0, 0, 1, 1, i % 2 ? 0.3 : 1);
  M.add(signMat(S.t, S.bg, S.fg, 512, 96, 74), new THREE.PlaneGeometry(3.4, 0.62), null, 0, 2.98, F + 0.121);
  M.add('satin', rbox(w - 0.1, 0.76, 0.1, 0.02, 1), S.bg, 0, 2.98, F + 0.06);
  M.at([0, 0, F + 0.11], () => stripedAwning(M, w - 0.3, 2.62, 1.0, 0.42, S.aw));
  // 樓上
  for (let k = 0; k < floors; k++) for (const x of [-1.75, 0, 1.75]) {
    const y = 4.55 + k * 2.5;
    win(M, x, y, F, 0.95, 1.35, { frame: WHITE, curtain: (k + x) % 2 ? '#fff6e6' : null, lit: (seed + k * 3 + Math.round(x)) % 5 === 1, flowers: k === 0 && x === 0 ? S.aw : null });
    M.add('satin', box(1.25, 0.14, 0.12), WHITE, x, y + 0.82, F + 0.05);
  }
  M.add('satin', box(w + 0.1, 0.16, d + 0.1), WHITE, 0, 3.42, 0);
  M.add('satin', box(w + 0.24, 0.3, d + 0.24), WHITE, 0, H, 0);
  for (let i = 0; i < 8; i++) M.add('satin', box(0.2, 0.2, 0.14), shade(S.wall, -0.15), -w / 2 + 0.3 + i * ((w - 0.6) / 7), H - 0.24, F + 0.06);
  M.add('matte', box(w, 0.04, d), '#8d8a86', 0, H + 0.17, 0);
  // 屋頂的水塔 / 溫室
  if (seed % 2) {
    M.add('satin', lathe([[0, 0.7], [0.62, 0.7], [0.66, 1.8], [0.7, 1.82], [0, 2.4]], 20), WALNUT, -1.4, H, -0.5);
    for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) M.add('satin', box(0.1, 0.8, 0.1), '#5a3825', -1.4 + x, H + 0.5, -0.5 + z);
  } else M.add('metal', rbox(1.2, 0.7, 0.8, 0.04, 1), '#aab2bd', 1.2, H + 0.5, -0.4);
}
/* 麵包店：屋頂有一個大可頌 */
export function bakery(M) {
  const w = 4.6, d = 3.6, H = 3.4, F = d / 2, c = '#ffe3bd', red = '#d8433f';
  M.add('matte', metreBox(w, H, d), c, 0, H / 2, 0);
  M.add(brickMat(), metreBox(w + 0.04, 0.7, d + 0.04), '#c9765a', 0, 0.35, 0);
  for (const x of [w / 2, -w / 2]) M.add('satin', box(0.2, H, 0.2), WHITE, x, H / 2, F);
  M.add('win', new THREE.PlaneGeometry(2.3, 1.45), grad(-0.75, 0.75, '#ffca7d', '#fff1cf'), -0.75, 1.55, F + 0.012);
  for (const x of [-1.94, -0.75, 0.44]) M.add('satin', box(0.09, 1.55, 0.1), WHITE, x, 1.55, F + 0.03);
  for (const y of [0.8, 2.3]) M.add('satin', box(2.48, 0.09, 0.1), WHITE, -0.75, y, F + 0.03);
  M.add('satin', rbox(0.95, 2.15, 0.08, 0.02, 1), red, 1.45, 1.1, F + 0.02);
  M.add('win', new THREE.PlaneGeometry(0.66, 1.1), grad(-0.6, 0.6, '#ffca7d', '#fff1cf'), 1.45, 1.4, F + 0.066);
  M.add('metal', box(0.04, 0.34, 0.06), '#e3b04b', 1.08, 1.1, F + 0.09);
  // 櫥窗裡的麵包
  M.add('satin', box(2.2, 0.05, 0.12), OAK, -0.75, 1.02, F + 0.06);
  M.add('satin', box(2.2, 0.05, 0.12), OAK, -0.75, 1.52, F + 0.06);
  for (let i = 0; i < 7; i++) {
    M.add('satin', ball(0.12, 14, 10), i % 2 ? '#d08a3e' : '#e3a552', -1.65 + i * 0.3, 1.12, F + 0.075, 0, 0, 0, 1.1, 0.72, 0.5);
    M.add('satin', limb([[-1.7 + i * 0.3, 1.56, F + 0.075], [-1.62 + i * 0.3, 1.98, F + 0.075]], 0.055, { round: 9, seg: 3 }), i % 2 ? '#c67d35' : '#dc9b48');
  }
  M.at([0, 0, F + 0.02], () => stripedAwning(M, w - 0.1, 2.86, 0.85, 0.36, red));
  M.add('satin', box(w + 0.3, 0.26, d + 0.3), WHITE, 0, H, 0);
  M.add('matte', box(w, 0.05, d), '#b8a392', 0, H + 0.14, 0);
  // 側面、背面的窗戶和字
  for (const s of [1, -1]) {
    win(M, s * (w / 2), 1.75, -0.9, 0.9, 1.1, { ry: (s * Math.PI) / 2, shut: '#3f7f5a', flowers: '#ff6f91', curtain: '#fff6e6' });
    M.add(signMat('FRESH BREAD', '#d8433f', '#fff4d6', 768, 128, 92, { border: '#f4d35e' }), new THREE.PlaneGeometry(1.7, 0.34), null, s * (w / 2 + 0.03), 2.35, 0.75, 0, (s * Math.PI) / 2, 0);
    M.add('satin', rbox(0.04, 0.42, 1.8, 0.015, 1), '#7a1f1c', s * (w / 2), 2.35, 0.75);
  }
  for (const x of [-1.2, 1.2]) win(M, x, 1.8, -F, 0.95, 1.1, { ry: Math.PI, shut: '#3f7f5a' });
  // 屋頂：通風管、煙囪
  M.add('metal', rbox(0.9, 0.5, 0.6, 0.03, 1), '#b9c1cb', -1.3, H + 0.38, -0.9);
  M.add('metal', lathe([[0.13, 0], [0.13, 0.7], [0.2, 0.74], [0.2, 0.8], [0, 0.92]], 16), '#b9c1cb', 1.3, H + 0.1, -1.0);
  // 可頌
  M.at([0, H + 0.95, 0.3, 0.12, 0, 0], () => {
    const at = (t) => {
      const a = lerp(-0.4, Math.PI + 0.4, t);
      return V(Math.cos(a) * 0.95, Math.sin(a) * 0.62 - 0.1, 0);
    };
    for (let i = 0; i < 9; i++) {
      const t = i / 8, p = at(t), q = at(t + 0.01), s = 0.15 + 0.2 * Math.sin(t * Math.PI);
      M.add('satin', ico(1, 2), (x, y, z, n, o) => o.set('#c9752c').lerp(C('#f2b765'), smooth(-0.6, 0.7, Math.sin(Math.abs(x) * 3 + 0.4) + n.z * 0.3)), new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.atan2(q.y - p.y, q.x - p.x)), V(0.27, s, s)));
    }
    for (const s of [1, -1]) M.add('metal', cyl(0.035, 0.035, 0.7, 8), '#6d747f', s * 0.7, -0.7, 0);
  });
}

/* ------------------------------------------------------------------ */
/* 街道設施                                                              */
/* ------------------------------------------------------------------ */
export const TREES = [['#2f7a35', '#9bd65a'], ['#3b8a3a', '#c3e266'], ['#c2571f', '#ffbf4d'], ['#d9628c', '#ffd0de']];
// 一團樹葉：幾顆低面數的球，法向量朝整團的外側、下暗上亮
function puff(blobs, low, high, det = 1) {
  const M = new Model();
  let y0 = 1e9, y1 = -1e9;
  const c = V(0, 0, 0);
  for (const [x, y, z, s] of blobs) {
    y0 = Math.min(y0, y - s * 0.8);
    y1 = Math.max(y1, y + s);
    c.add(V(x, y, z).divideScalar(blobs.length));
  }
  const a = C(low), b = C(high);
  for (const [x, y, z, s] of blobs) {
    const g = ico(s, det), p = g.attributes.position, n = g.attributes.normal, v = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) {
      const k = 1 + (((i * 7919) % 13) / 13 - 0.5) * 0.16;
      p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * 0.9 + y, p.getZ(i) * k + z);
      v.fromBufferAttribute(p, i).sub(c).normalize().lerp(V(n.getX(i), n.getY(i), n.getZ(i)), 0.5).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    M.add('matte', g, (px, py, pz, nn, o) => o.copy(a).lerp(b, smooth(0, 1, ((py - y0) / (y1 - y0)) * 0.75 + Math.max(0, nn.y) * 0.25)));
  }
  return M;
}
// 樹約 3.2 公尺高
export const treeGeo = (k) => {
  const M = puff([[0, 2.2, 0, 0.85], [0.62, 1.9, 0.2, 0.6], [-0.6, 1.95, -0.2, 0.62], [0.1, 1.85, -0.6, 0.55], [-0.12, 1.85, 0.6, 0.56]], ...TREES[k % TREES.length]);
  M.add('matte', K5([[0.26, -0.1], [0.16, 0.2], [0.11, 1.7]]), grad(0, 1.5, '#4e3622', '#8a6340'));
  return M.geos()[0][1];
};
const K5 = (pts) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), 6);
export const bushGeo = (low = '#3a7a34', high = '#8ccb5a', dot) => {
  const b = [[0, 0.28, 0, 0.42], [0.36, 0.2, 0.1, 0.31], [-0.33, 0.21, -0.1, 0.33]], M = puff(b, low, high);
  if (dot) for (let i = 0; i < 7; i++) {
    const [x, y, z, s] = b[i % 3], a = i * 2.4, e = 0.4 + (i % 3) * 0.3;
    M.add('matte', ico(0.055, 0), dot, x + Math.cos(a) * Math.cos(e) * s, y + Math.sin(e) * s * 0.9, z + Math.sin(a) * Math.cos(e) * s);
  }
  return M.geos()[0][1];
};
export const stoneGeo = (c = '#b5a896') => new Model().add('matte', new THREE.DodecahedronGeometry(1, 0), (x, y, z, n, o) => o.set(c).multiplyScalar(0.78 + 0.3 * Math.max(0, n.y))).geos()[0][1];
export const cloudGeo = () => puff([[0, 0.3, 0, 0.6], [0.75, 0.16, 0.1, 0.42], [-0.75, 0.18, -0.05, 0.45], [0.36, 0.5, -0.1, 0.42], [-0.4, 0.46, 0.12, 0.38]], '#c3cfee', '#ffffff').geos()[0][1];
export { flower, grassTuft };
// 路邊停的小車：車頭朝 +x
export function parkedCar(M, c) {
  M.add('gloss', plate([[-1.75, 0.32], [1.7, 0.32], [1.85, 0.5], [1.8, 0.78], [0.95, 0.92], [-1.6, 0.95], [-1.82, 0.8], [-1.85, 0.45]], 1.6, 0.07), c);
  M.add('win', plate([[-1.4, 0.9], [0.95, 0.9], [0.4, 1.38], [-1.05, 1.4]], 1.4, 0.05), '#466b80');
  M.add('gloss', plate([[-1.12, 1.36], [0.46, 1.34], [0.36, 1.44], [-1.0, 1.46]], 1.42, 0.03), c);
  for (const s of [1, -1]) {
    for (const x of [-1.1, 1.12]) {
      M.add('matte', cylZ(0.32, 0.32, 0.2, 14), '#26282f', x, 0.32, s * 0.72);
      M.add('metal', cylZ(0.18, 0.18, 0.02, 10), '#d9dfe6', x, 0.32, s * 0.825);
    }
    M.add('gloss', box(0.07, 1.0, 0.03), c, -0.3, 1.0, s * 0.695);
    M.add('glow', box(0.03, 0.14, 0.3), '#fff6d2', 1.83, 0.64, s * 0.55);
    M.add('glow', box(0.03, 0.14, 0.26), '#ff4a3d', -1.85, 0.68, s * 0.57);
  }
  for (const s of [1, -1]) M.add('metal', box(0.1, 0.12, 1.62), '#d9dfe6', s * 1.86, 0.42, 0);
}
export function picket(M, L) {
  const n = Math.round(L / 0.17);
  for (const y of [0.24, 0.56]) M.add('satin', box(L, 0.07, 0.03), WHITE, 0, y, 0);
  for (let i = 0; i < n; i++) M.add('satin', plate([[-0.045, 0.04], [0.045, 0.04], [0.045, 0.68], [0, 0.77], [-0.045, 0.68]], 0.025, 0.004), WHITE, -L / 2 + (i + 0.5) * (L / n), 0, 0.028);
}
export function hedge(M, L, seed = 1) {
  const r = seeded(seed * 17 + 1), n = Math.round(L / 0.42);
  M.add('matte', rbox(L, 0.72, 0.5, 0.1, 2), '#3c8038', 0, 0.36, 0);
  for (let i = 0; i <= n; i++) for (let j = 0; j < 3; j++) M.add('matte', ico(0.25 + r() * 0.05, 1), grad(-0.2, 0.22, '#3f8a3c', j === 1 ? '#8ccb5e' : '#6cb351'), -L / 2 + i * (L / n), [0.42, 0.72, 0.42][j], [-0.2, 0, 0.2][j]);
}
export function lamp(M) {
  const c = '#2f3b46';
  M.add('satin', lathe([[0, 0], [0.17, 0], [0.17, 0.08], [0.11, 0.14], [0.09, 0.4], [0.055, 0.48], [0.045, 1.4], [0.06, 1.44], [0.045, 1.5], [0.036, 3.0], [0.06, 3.04], [0.03, 3.1]], 16), c);
  M.add('glow', lathe([[0.075, 3.14], [0.13, 3.5]], 6), '#fff1be');
  M.add('satin', lathe([[0.085, 3.1], [0.09, 3.14], [0.06, 3.14]], 6), c);
  M.add('satin', lathe([[0.17, 3.5], [0.17, 3.53], [0.06, 3.68], [0.02, 3.7], [0.025, 3.76], [0, 3.8]], 6), c);
  for (let i = 0; i < 6; i++) M.add('satin', limb([[Math.sin((i / 6) * TAU) * 0.077, 3.14, Math.cos((i / 6) * TAU) * 0.077], [Math.sin((i / 6) * TAU) * 0.133, 3.5, Math.cos((i / 6) * TAU) * 0.133]], 0.008, { round: 5, seg: 1 }), c);
  // 掛花籃
  for (const s of [1, -1]) {
    M.add('satin', pipe([[0, 2.5, 0], [s * 0.2, 2.62, 0], [s * 0.36, 2.56, 0]], 0.014, 6, 6), c);
    M.add('satin', cyl(0.005, 0.005, 0.2, 4), c, s * 0.36, 2.46, 0);
    M.add('matte', new THREE.SphereGeometry(0.14, 16, 8, 0, TAU, Math.PI / 2, Math.PI / 2), '#8a5531', s * 0.36, 2.32, 0);
    for (let i = 0; i < 6; i++) M.add('matte', ico(i % 3 ? 0.075 : 0.09, 0), ['#4f9a44', '#ff6f91', '#ffd23f', '#6cb655', '#ffffff'][i % 5], s * 0.36 + Math.cos(i * 2.4) * 0.12, 2.35 + (i % 3) * 0.025, Math.sin(i * 2.4) * 0.12);
  }
}
export function bench(M) {
  for (const s of [1, -1]) {
    M.add('satin', pipe([[s * 0.62, 0, 0.38], [s * 0.62, 0.4, 0.36], [s * 0.62, 0.42, 0.02], [s * 0.62, 0.88, -0.1]], 0.022, 7, 7, false, 0.15), '#2f3b46');
    M.add('satin', pipe([[s * 0.62, 0, -0.06], [s * 0.62, 0.42, 0.03]], 0.022, 2, 7), '#2f3b46');
    M.add('satin', pipe([[s * 0.62, 0.62, -0.03], [s * 0.62, 0.64, 0.3], [s * 0.62, 0.42, 0.34]], 0.018, 7, 7), '#2f3b46');
  }
  for (let i = 0; i < 4; i++) wood(M, 1.5, 0.035, 0.085, OAK, 0, 0.45, 0.06 + i * 0.1);
  for (let i = 0; i < 3; i++) wood(M, 1.5, 0.085, 0.03, OAK, 0, 0.6 + i * 0.12, -0.02 - i * 0.03, -0.26, 0, 0);
}
export function hydrant(M) {
  const c = '#e4483c';
  M.add('gloss', lathe([[0, 0], [0.17, 0], [0.17, 0.05], [0.12, 0.07], [0.115, 0.46], [0.15, 0.48], [0.15, 0.53], [0.12, 0.55], [0.1, 0.65], [0.05, 0.7], [0, 0.71]], 22), c);
  M.add('gloss', cyl(0.035, 0.04, 0.06, 6), '#f4d35e', 0, 0.73, 0);
  M.add('gloss', cylX(0.055, 0.055, 0.36, 14), '#f4d35e', 0, 0.36, 0);
  M.add('gloss', cylZ(0.075, 0.075, 0.2, 16), c, 0, 0.36, 0.1);
  M.add('gloss', cylZ(0.05, 0.05, 0.04, 6), '#f4d35e', 0, 0.36, 0.22);
}
export function postbox(M) {
  const c = '#2f6fb3';
  for (const [x, z] of [[-0.2, -0.16], [0.2, -0.16], [-0.2, 0.16], [0.2, 0.16]]) M.add('satin', box(0.05, 0.16, 0.05), '#23405f', x, 0.08, z);
  M.add('satin', rbox(0.52, 0.78, 0.46, 0.03, 2), c, 0, 0.53, 0);
  M.add('satin', new THREE.CylinderGeometry(0.23, 0.23, 0.52, 22, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), c, 0, 0.92, 0);
  M.add('satin', rbox(0.36, 0.05, 0.03, 0.01, 1), '#16304a', 0, 1.0, 0.212, -0.35, 0, 0);
  M.add('matte', plate([[-0.12, -0.08], [0.12, -0.08], [0.12, 0.08], [-0.12, 0.08]], 0.006, 0.002), '#ffffff', 0, 0.62, 0.234);
  M.add('matte', plate([[-0.11, 0.07], [0.11, 0.07], [0, -0.015]], 0.004, 0), '#c9d6e2', 0, 0.62, 0.24);
}
export function trash(M) {
  M.add('satin', lathe([[0, 0], [0.2, 0], [0.24, 0.72], [0.26, 0.74], [0.24, 0.78], [0.2, 0.76]], 22), '#3f7f5a');
  for (let i = 0; i < 14; i++) M.add('satin', limb([[Math.cos((i / 14) * TAU) * 0.212, 0.04, Math.sin((i / 14) * TAU) * 0.212], [Math.cos((i / 14) * TAU) * 0.245, 0.7, Math.sin((i / 14) * TAU) * 0.245]], 0.014, { round: 5, seg: 1 }), '#2f6346');
  M.add('satin', lathe([[0.25, 0.86], [0.27, 0.88], [0.2, 0.98], [0, 1.02]], 22), '#3f7f5a');
  for (let i = 0; i < 4; i++) M.add('satin', box(0.03, 0.14, 0.03), '#2f6346', Math.cos(i * 1.57 + 0.78) * 0.22, 0.81, Math.sin(i * 1.57 + 0.78) * 0.22);
}
export function flowerBed(M, L, seed) {
  const r = seeded(seed * 13 + 7), cols = [['#ff6f91', '#ffffff'], ['#ffc83d', '#ff8f5a'], ['#9b7bff', '#ffd0de']][seed % 3];
  M.add('matte', rbox(L, 0.16, 0.5, 0.07, 2), '#5f3f2b', 0, 0.04, 0);
  const n = Math.round(L / 0.14);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (L - 0.16), z = (r() - 0.5) * 0.38, h = 0.2 + r() * 0.16;
    if (i % 2) M.add('matte', ico(0.11, 0), r() < 0.5 ? '#4f9a44' : '#6cb655', x, 0.14, z);
    else {
      M.add('matte', cyl(0.006, 0.007, h, 4), '#4f9a44', x, 0.1 + h / 2, z);
      M.add('matte', ico(0.05, 0), cols[i % 4 ? 0 : 1], x, 0.1 + h, z, 0, 0, 0, 1, 0.6, 1);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 搬家卡車：車斗地板 y = 0，x 從車尾（0）往車頭；gy = 地面高度（負的）          */
/* ------------------------------------------------------------------ */
const truckArt = (flip) =>
  canvasTex('mv-truck-art' + flip, 1024, 512, (g, w, h) => {
    g.fillStyle = '#fdfaf2';
    g.fillRect(0, 0, w, h);
    // 車身下半的橘色波浪
    g.fillStyle = '#ff7a35';
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(0, 400);
    g.bezierCurveTo(260, 330, 520, 480, w, 330);
    g.lineTo(w, h);
    g.fill();
    g.fillStyle = '#ffc83d';
    g.beginPath();
    g.moveTo(0, 400);
    g.bezierCurveTo(260, 330, 520, 480, w, 330);
    g.lineTo(w, 296);
    g.bezierCurveTo(520, 446, 260, 296, 0, 366);
    g.fill();
    // 紙箱標誌
    g.save();
    g.translate(flip ? 840 : 180, 190);
    g.fillStyle = '#d3a06a';
    rrect(g, -86, -70, 172, 140, 10);
    g.fill();
    g.fillStyle = '#f3dfb0';
    g.fillRect(-16, -70, 32, 140);
    g.fillStyle = '#2a2a33';
    for (const s of [1, -1]) {
      g.beginPath();
      g.ellipse(s * 38, -4, 9, 14, 0, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#2a2a33';
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(0, 8, 26, 0.35, Math.PI - 0.35);
    g.stroke();
    g.restore();
    g.fillStyle = '#26303f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 128px ${FONT}`;
    const cx = flip ? 400 : 624;
    g.fillText('MOVING', cx, 150);
    g.fillStyle = '#ff7a35';
    g.font = `900 66px ${FONT}`;
    g.fillText('DAY EXPRESS', cx, 256);
  });
function wheel(M, x, y, z, R, side) {
  M.at([x, y, z, side > 0 ? 0 : Math.PI, 0, 0], () => {
    const w = 0.15;
    M.add('matte', lathe([[R * 0.62, -w], [R * 0.93, -w], [R, -w * 0.72], [R, -0.02], [R * 0.965, -0.02], [R * 0.965, 0.02], [R, 0.02], [R, w * 0.72], [R * 0.93, w], [R * 0.62, w]], 34, 'z'), '#24262c');
    M.add('metal', lathe([[R * 0.62, w * 0.9], [R * 0.58, w * 0.55], [R * 0.36, w * 0.45], [R * 0.3, w * 0.9], [0, w * 0.95]], 26, 'z'), '#d9dfe6');
    for (let i = 0; i < 6; i++) M.add('metal', cylZ(0.022, 0.022, 0.03, 8), '#6d747f', Math.cos((i / 6) * TAU) * R * 0.45, Math.sin((i / 6) * TAU) * R * 0.45, w * 0.52);
  });
}
export function truckBase(M, L, hw, gy) {
  const R = 0.47, wy = gy + R;
  // 底盤
  for (const s of [1, -1]) M.add('satin', box(L + 1.9, 0.16, 0.1), '#33363f', L / 2 + 0.9, -0.24, s * 0.55);
  M.add('satin', box(L + 0.02, 0.13, hw * 2 + 0.2), '#4a525a', L / 2, -0.085, 0);
  M.add('gloss', box(L, 0.07, hw * 2 + 0.24), '#ff7a35', L / 2, -0.06, 0);
  for (const x of [1.0, L + 1.05]) for (const s of [1, -1]) wheel(M, x, wy, s * (hw - 0.02), R, s);
  for (const s of [1, -1]) {
    // 擋泥板、側邊防護欄、油箱
    M.add('satin', pipe(Array.from({ length: 9 }, (_, i) => [1.0 + Math.cos((i / 8) * Math.PI) * (R + 0.1), wy + Math.sin((i / 8) * Math.PI) * (R + 0.08), s * (hw - 0.02)]), 0.035, 3, 7), '#33363f');
    for (const y of [-0.38, -0.58]) M.add('metal', box(L - 2.4, 0.07, 0.03), '#d9dfe6', L / 2 + 0.75, y, s * (hw + 0.02));
    for (let i = 0; i < 3; i++) M.add('metal', box(0.05, 0.56, 0.03), '#aab2bd', 2.2 + i * ((L - 2.9) / 2), -0.34, s * (hw - 0.005));
    // 車側小燈
    for (let i = 0; i < 4; i++) M.add('glow', rbox(0.09, 0.04, 0.02, 0.008, 1), '#ffb03a', 0.5 + i * ((L - 1) / 3), -0.06, s * (hw + 0.125));
    // 車尾燈
    M.add('gloss', rbox(0.05, 0.13, 0.34, 0.015, 1), '#33363f', -0.03, -0.27, s * (hw - 0.22));
    M.add('glow', rbox(0.02, 0.09, 0.13, 0.008, 1), '#ff3b30', -0.06, -0.27, s * (hw - 0.13));
    M.add('glow', rbox(0.02, 0.09, 0.1, 0.008, 1), '#ffb03a', -0.06, -0.27, s * (hw - 0.28));
  }
  M.add('metal', rbox(0.1, 0.12, hw * 2 + 0.1, 0.02, 1), '#d9dfe6', -0.02, -0.45, 0);
  // 地板木條
  const n = 9, pw = (hw * 2) / n;
  for (let i = 0; i < n; i++) M.add(woodMat(), lumber(L, 0.04, pw - 0.006, 0.004, i * 0.31, 2.2), i % 2 ? '#c99a63' : '#d6a871', L / 2, -0.021, -hw + pw * (i + 0.5));
}
// 車斗側牆：side 1 = 右邊（+z）、-1 = 左邊
export function truckWall(M, L, hw, H, side) {
  const z = side * hw, out = side * (hw + 0.12);
  const art = cachedMat('mv-truck-art' + side, () => textured(truckArt(side < 0), { roughness: 0.35 }));
  M.add('satin', box(L, H, 0.06), '#f2ede2', L / 2, H / 2, z + side * 0.03);
  M.add('gloss', box(L, H + 0.02, 0.05), '#fdfaf2', L / 2, H / 2, z + side * 0.09);
  M.add(art, new THREE.PlaneGeometry(L - 0.2, H - 0.12), null, L / 2, H / 2, out + side * 0.0, 0, side > 0 ? 0 : Math.PI, 0);
  // 內側：下半木板、上半直條、綁帶軌道
  for (let i = 0; i < 4; i++) M.add(woodMat(), lumber(L, 0.235, 0.022, 0.005, i * 0.4, 2.2), i % 2 ? '#d9b07a' : '#cfa267', L / 2, 0.13 + i * 0.243, z - side * 0.011);
  for (let x = 0.3; x < L; x += 0.6) M.add('satin', box(0.06, H - 1.02, 0.02), '#e2dac9', x, 1.02 + (H - 1.02) / 2, z - side * 0.012);
  for (const y of [1.08, 1.62]) {
    M.add('metal', box(L, 0.07, 0.03), '#aab2bd', L / 2, y, z - side * 0.028);
    for (let x = 0.15; x < L; x += 0.25) M.add('matte', box(0.07, 0.025, 0.004), '#4a525a', x, y, z - side * 0.045);
  }
  M.add('gloss', rbox(L + 0.04, 0.09, 0.19, 0.02, 1), '#ff7a35', L / 2, H + 0.02, z + side * 0.06);
  M.add('gloss', rbox(0.1, H, 0.18, 0.02, 1), '#ff7a35', 0.03, H / 2, z + side * 0.06);
}
export function truckFront(M, L, hw, H) {
  M.add('gloss', box(0.1, H + 0.02, hw * 2 + 0.2), '#f2ede2', L + 0.05, H / 2, 0);
  for (let i = 0; i < 4; i++) M.add(woodMat(), lumber(hw * 2, 0.235, 0.022, 0.005, i * 0.4, 2.2), i % 2 ? '#d9b07a' : '#cfa267', L - 0.012, 0.13 + i * 0.243, 0, 0, Math.PI / 2, 0);
  M.add('gloss', rbox(0.17, 0.09, hw * 2 + 0.28, 0.02, 1), '#ff7a35', L + 0.04, H + 0.02, 0);
}
export function truckCab(M, L, hw, gy) {
  const o = '#ff7a35', x0 = L + 0.2, W = hw * 2 + 0.1;
  // 側面輪廓擠出：圓潤的車頭
  const prof = [[0, gy + 0.42], [1.72, gy + 0.42], [1.86, gy + 0.55], [1.86, 0.1], [1.8, 0.34], [1.42, 1.36], [1.26, 1.52], [0.2, 1.58], [0, 1.5]];
  M.add('gloss', plate(prof, W, 0.07), o, x0, 0, 0);
  // 擋風玻璃、雨刷
  const a = Math.atan2(1.02, -0.38);
  M.add('win', rbox(0.98, 0.03, W - 0.34, 0.012, 2), '#3f6377', x0 + 1.635, 0.86, 0, 0, 0, a);
  for (const s of [1, -1]) M.add('satin', limb([[x0 + 1.84, 0.4, s * 0.1], [x0 + 1.66, 0.92, s * 0.52]], 0.012, { round: 6, seg: 1 }), '#24262c');
  for (const s of [1, -1]) {
    const z = s * (W / 2);
    M.add('win', plate([[0.32, 0.42], [1.5, 0.42], [1.24, 1.2], [0.32, 1.26]], 0.03, 0.01), '#3f6377', x0, 0, z + s * 0.004);
    M.add('satin', pipe([[0.24, 1.3, 0], [0.24, -0.42, 0], [1.02, -0.42, 0], [1.6, 0.3, 0], [1.3, 1.24, 0], [0.24, 1.3, 0]], 0.009, 4, 5, false, 0.1), shade(o, -0.35), x0, 0, z + s * 0.004);
    handle(M, x0 + 0.42, 0.2, z, 0.16, '#d9dfe6');
    // 後照鏡
    M.add('satin', pipe([[x0 + 1.5, 0.62, z], [x0 + 1.62, 0.7, z + s * 0.2]], 0.015, 1, 6), '#24262c');
    M.add('gloss', rbox(0.07, 0.34, 0.18, 0.03, 2), '#24262c', x0 + 1.62, 0.78, z + s * 0.24);
    // 大燈、方向燈
    M.add('metal', lathe([[0.14, 0], [0.155, 0.03], [0.13, 0.05]], 22, 'x'), '#d9dfe6', x0 + 1.9, -0.06, s * (W / 2 - 0.26));
    M.add('glow', ball(0.125, 18, 12), '#fff6d2', x0 + 1.91, -0.06, s * (W / 2 - 0.26), 0, 0, 0, 0.35, 1, 1);
    M.add('glow', rbox(0.04, 0.09, 0.13, 0.012, 1), '#ffb03a', x0 + 1.925, -0.28, s * (W / 2 - 0.26));
    M.add('satin', pipe(Array.from({ length: 9 }, (_, i) => [x0 + 0.85 + Math.cos((i / 8) * Math.PI) * 0.58, gy + 0.47 + Math.sin((i / 8) * Math.PI) * 0.55, s * (W / 2 + 0.01)]), 0.05, 3, 8), shade(o, -0.3));
  }
  for (let i = 0; i < 4; i++) M.add('metal', rbox(0.03, 0.045, W - 1.0, 0.012, 1), '#d9dfe6', x0 + 1.935, 0.06 - i * 0.09, 0);
  M.add('metal', rbox(0.14, 0.2, W + 0.1, 0.05, 2), '#d9dfe6', x0 + 1.93, gy + 0.46, 0);
  M.add('gloss', rbox(1.0, 0.36, W * 0.7, 0.12, 3), '#fdfaf2', x0 + 0.55, 1.72, 0);
  for (let i = -2; i <= 2; i++) M.add('glow', ball(0.035, 10, 8), '#ffb03a', x0 + 1.2, 1.6, i * 0.34);
}
// 已經搬上車的東西：x 從 0 往車頭，深度約 2.2
export function truckLoad(M, hw) {
  // 沙發直立靠前牆、洗衣機、紙箱、地毯捲、床墊
  M.at([2.0, 0, 0.36, 0, -Math.PI / 2, 0], () => sofa(M, '#5b8fc0', 1.55));
  M.at([1.95, 0, -0.72, 0, -Math.PI / 2, 0], () => washer(M));
  M.at([1.62, 0.89, -0.75, 0, 0.1, 0], () => cartonModel(M, 0.42, 0.32, 0.46, { a: 'care', b: 'logo' }));
  M.at([1.6, 1.21, -0.74, 0, -0.15, 0], () => cartonModel(M, 0.34, 0.26, 0.36, { a: 'books', b: 'care', tint: '#fff0d8' }));
  M.at([1.6, 0.56, 0.6, 0, 0.2, 0], () => cartonModel(M, 0.36, 0.28, 0.42, { a: 'logo', b: 'care', tint: '#efd9bd' }));
  M.at([0.78, 0, -0.92, 0, 0.12, 0], () => cartonModel(M, 0.42, 0.36, 0.42, { a: 'books', b: 'logo' }));
  M.at([0.8, 0.36, -0.93, 0, -0.1, 0], () => cartonModel(M, 0.34, 0.26, 0.34, { a: 'care', b: 'books', tint: '#fff0d8' }));
  M.at([0.72, 0, 0.92, 0, -0.08, 0], () => cartonModel(M, 0.4, 0.34, 0.42, { a: 'logo', b: 'care', tint: '#efd9bd' }));
  M.at([0.6, 0.34, 0.76], () => floorPlant(M, 1));
  // 捲起來的地毯
  M.add('matte', cyl(0.12, 0.12, 1.75, 18), (x, y, z, n, o) => o.set(Math.floor((y + 2) * 7) % 3 ? '#b5473c' : '#f4d35e'), 1.12, 0.88, 1.03, -0.1, 0, 0.08);
  M.add('matte', cyl(0.085, 0.085, 1.76, 18), '#f4e8d2', 1.12, 0.88, 1.03, -0.1, 0, 0.08);
}
