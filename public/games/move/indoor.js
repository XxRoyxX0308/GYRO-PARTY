/*
 * 搬家大作戰 — 室內模型：家具、牆上的東西、樓梯間設施
 * 每個函式把零件加進 Model。靠牆的東西：背面在 z = 0、朝 +z、寬度沿著 x；y = 0 是地板
 */
import * as THREE from '../../vendor/three.module.min.js';
import { C, FONT, TAU, ball, box, cachedMat, canvasTex, cyl, cylX, cylZ, grad, lathe, lerp, limb, pipe, plate, rbox, ring, seeded, shade, slab, smooth, smoothGeo, textured } from './build.js';
import { cartonModel, lumber, pottedPlant, woodMat } from './cargo.js';

const OAK = '#c98d4f', WALNUT = '#8a5531', WHITE = '#fbf8f1', CREAM = '#f4e8d2';
const BOOKS = ['#d8433f', '#2f6fb3', '#f0b23c', '#3a9273', '#7a55a8', '#ee7f3a', '#28456b', '#f3ead6', '#c2476f'];

/* ------------------------------------------------------------------ */
/* 小零件                                                               */
/* ------------------------------------------------------------------ */
const wood = (M, w, h, d, c, x, y, z, ...rot) => M.add(woodMat(), lumber(w, h, d, Math.min(0.012, w / 3, h / 3, d / 3), x * 0.7 + y), c, x, y, z, ...rot);
// 直的木料（紋路沿 y）
const post = (M, w, h, d, c, x, y, z) => M.add(woodMat(), lumber(h, w, d, Math.min(0.012, w / 3, d / 3), x + z), c, x, y, z, 0, 0, Math.PI / 2);
const cushion = (w, h, d, r) => rbox(w, h, d, r || Math.min(w, h, d) * 0.42, 3);
const knob = (M, x, y, z, c = '#e3b04b') => M.add('metal', ball(0.016, 12, 9), c, x, y, z);
const handle = (M, x, y, z, l = 0.12, c = '#b9bfc8', vert = false) => M.at([x, y, z, 0, 0, vert ? Math.PI / 2 : 0], () => M.add('metal', pipe([[-l / 2, 0, 0], [-l / 2, 0, 0.026], [l / 2, 0, 0.026], [l / 2, 0, 0]], 0.0065, 4, 7, false, 0.1), c));
function books(M, x0, x1, y, z, h, d, r) {
  let x = x0;
  while (x < x1 - 0.02) {
    const t = 0.02 + r() * 0.026, bh = h * (0.7 + r() * 0.27), c = BOOKS[Math.floor(r() * BOOKS.length)];
    if (x + t > x1) break;
    const lean = r() < 0.12 ? 0.16 : 0;
    M.add('satin', box(t - 0.002, bh, d * (0.85 + r() * 0.15)), c, x + t / 2 + (lean ? bh * 0.08 : 0), y + bh / 2, z, 0, 0, -lean);
    if (r() < 0.6) M.add('matte', box(t - 0.001, bh * 0.06, 0.002), shade(c, 0.6), x + t / 2 + (lean ? bh * 0.08 : 0), y + bh * 0.78, z + d * 0.5, 0, 0, -lean);
    x += t + (lean ? 0.04 : 0);
    if (r() < 0.07) x += 0.06;
  }
}
/* 掛畫的圖：4 張一組 */
const artTex = () =>
  canvasTex('mv-art', 1024, 1024, (g) => {
    const cell = (x, y, fn) => {
      g.save();
      g.beginPath();
      g.rect(x, y, 512, 512);
      g.clip();
      g.translate(x, y);
      fn();
      g.restore();
    };
    // 山、夕陽、湖
    cell(0, 0, () => {
      const s = g.createLinearGradient(0, 0, 0, 340);
      s.addColorStop(0, '#5b7fc7');
      s.addColorStop(0.6, '#ffb37a');
      s.addColorStop(1, '#ffe2a8');
      g.fillStyle = s;
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#fff3c9';
      g.beginPath();
      g.arc(330, 210, 58, 0, TAU);
      g.fill();
      for (const [c, y, a, f] of [['#8a78b5', 270, 70, 1.3], ['#5a5596', 310, 60, 2.1], ['#34406e', 350, 40, 3.2]]) {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(0, 512);
        for (let x = 0; x <= 512; x += 8) g.lineTo(x, y - Math.abs(Math.sin((x / 512) * Math.PI * f + f)) * a);
        g.lineTo(512, 512);
        g.fill();
      }
      g.fillStyle = '#4f86b8';
      g.fillRect(0, 392, 512, 120);
      g.fillStyle = 'rgba(255,230,180,0.75)';
      for (let k = 0; k < 9; k++) g.fillRect(330 - 60 + (k % 3) * 9, 402 + k * 11, 120 - k * 9, 4);
    });
    // 貓的肖像
    cell(512, 0, () => {
      g.fillStyle = '#2d7f7a';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#3c9a92';
      g.beginPath();
      g.arc(256, 270, 200, 0, TAU);
      g.fill();
      g.fillStyle = '#f0ece4';
      g.beginPath();
      g.ellipse(256, 500, 150, 160, 0, 0, TAU);
      g.fill();
      g.beginPath();
      g.ellipse(256, 270, 124, 108, 0, 0, TAU);
      g.fill();
      for (const s of [1, -1]) {
        g.beginPath();
        g.moveTo(256 + s * 112, 238);
        g.lineTo(256 + s * 112, 118);
        g.lineTo(256 + s * 34, 180);
        g.fill();
        g.fillStyle = '#263238';
        g.beginPath();
        g.ellipse(256 + s * 48, 262, 17, 24, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#f0ece4';
      }
      g.fillStyle = '#f08a8a';
      g.beginPath();
      g.arc(256, 300, 11, 0, TAU);
      g.fill();
      g.fillStyle = '#e4483c';
      g.beginPath();
      g.moveTo(256, 392);
      g.lineTo(190, 360);
      g.lineTo(190, 424);
      g.closePath();
      g.moveTo(256, 392);
      g.lineTo(322, 360);
      g.lineTo(322, 424);
      g.fill();
    });
    // 幾何
    cell(0, 512, () => {
      g.fillStyle = '#f6ead2';
      g.fillRect(0, 0, 512, 512);
      for (const [c, x, y, r] of [['#e4572e', 190, 200, 120], ['#f3a712', 330, 300, 100], ['#29335c', 180, 360, 78]]) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#669bbc';
      g.fillRect(300, 70, 120, 150);
      g.strokeStyle = '#29335c';
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(60, 460);
      g.lineTo(450, 60);
      g.stroke();
    });
    // 花
    cell(512, 512, () => {
      g.fillStyle = '#fbe3df';
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = '#4f8f5a';
      g.lineWidth = 11;
      for (const [x, y, c] of [[256, 150, '#e4483c'], [160, 220, '#f0b23c'], [350, 230, '#7a55a8']]) {
        g.beginPath();
        g.moveTo(256, 440);
        g.quadraticCurveTo(x, 360, x, y);
        g.stroke();
        for (let i = 0; i < 7; i++) {
          g.fillStyle = c;
          g.beginPath();
          g.ellipse(x + Math.cos(i * 0.9) * 40, y + Math.sin(i * 0.9) * 40, 32, 22, i * 0.9, 0, TAU);
          g.fill();
        }
        g.fillStyle = '#fff3c9';
        g.beginPath();
        g.arc(x, y, 22, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#5b8fc0';
      g.fillRect(206, 400, 100, 90);
    });
  });
const artMat = () => cachedMat('mv-art', () => textured(artTex(), { roughness: 0.6 }));
export function picture(M, x, y, w, h, i, c = '#3b2a20') {
  const g = new THREE.PlaneGeometry(w, h);
  const u = (i % 2) * 0.5, v = i % 4 < 2 ? 0.5 : 0, uv = g.attributes.uv;
  // 依長寬比裁切
  const kx = Math.min(1, w / h), ky = Math.min(1, h / w);
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u + 0.25 + (uv.getX(k) - 0.5) * 0.49 * kx, v + 0.25 + (uv.getY(k) - 0.5) * 0.49 * ky);
  M.add(artMat(), g, null, x, y, 0.017);
  const b = 0.028;
  M.add('matte', box(w + 0.05, h + 0.05, 0.012), WHITE, x, y, 0.009);
  for (const s of [1, -1]) {
    M.add('satin', rbox(w + 0.05 + b * 2, b, 0.034, 0.006, 1), c, x, y + s * (h / 2 + 0.025 + b / 2), 0.017);
    M.add('satin', rbox(b, h + 0.05 + b * 2, 0.034, 0.006, 1), c, x + s * (w / 2 + 0.025 + b / 2), y, 0.017);
  }
}

/* ------------------------------------------------------------------ */
/* 走廊靠牆的東西（深度 0.32 以內，才不會擋到人）                             */
/* ------------------------------------------------------------------ */
export function gallery(M, seed) {
  const k = seed % 3, f = ['#3b2a20', '#e3b04b', '#fbf8f1'][seed % 3];
  if (k === 0) {
    picture(M, -0.33, 1.52, 0.46, 0.34, seed, f);
    picture(M, 0.2, 1.4, 0.3, 0.4, seed + 1, f);
    picture(M, 0.2, 1.84, 0.3, 0.22, seed + 2, f);
  } else if (k === 1) picture(M, 0, 1.55, 0.86, 0.56, seed, f);
  else {
    for (const i of [-1, 0, 1]) picture(M, i * 0.42, 1.55 + (i ? 0 : 0.06), 0.28, 0.38, seed + i + 3, f);
  }
}
export function bookcase(M, seed) {
  const r = seeded(seed * 97 + 5), W = 1.0, H = 1.72, D = 0.27, c = seed % 2 ? WALNUT : OAK;
  for (const s of [1, -1]) post(M, 0.035, H, D, c, s * (W / 2 - 0.0175), H / 2, D / 2);
  wood(M, W + 0.05, 0.04, D + 0.03, c, 0, H + 0.02, D / 2 + 0.005);
  wood(M, W, 0.08, D - 0.03, shade(c, -0.18), 0, 0.04, D / 2 - 0.01);
  M.add('matte', box(W - 0.04, H, 0.015), shade(c, -0.3), 0, H / 2, 0.01);
  const n = 5, y0 = 0.08, sh = (H - y0) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * sh;
    wood(M, W - 0.06, 0.024, D - 0.02, c, 0, y + 0.012, D / 2);
    const yy = y + 0.024, hh = sh - 0.05, k = Math.floor(r() * 4);
    if (i === 0) {
      // 最下層：收納籃
      for (const x of [-0.235, 0.235]) {
        M.add('matte', rbox(0.42, 0.22, 0.21, 0.03, 2), x < 0 ? '#d9b98a' : '#8fb8c9', x, yy + 0.11, 0.14);
        M.add('matte', rbox(0.1, 0.028, 0.01, 0.005, 1), '#6b4a2e', x, yy + 0.15, 0.246);
      }
    } else if (k === 0) {
      books(M, -0.44, 0.06, yy, 0.14, hh, 0.18, r);
      M.add('gloss', lathe([[0, 0], [0.035, 0], [0.055, 0.05], [0.05, 0.1], [0.022, 0.135], [0.03, 0.16]], 18), '#e8794f', 0.2, yy, 0.14);
      M.add('matte', ball(0.045, 14, 10), '#5cae5a', 0.36, yy + 0.09, 0.14, 0, 0, 0, 1.2, 1, 1);
      M.add('gloss', cyl(0.04, 0.032, 0.06, 14), WHITE, 0.36, yy + 0.03, 0.14);
    } else if (k === 1) {
      books(M, -0.05, 0.44, yy, 0.14, hh, 0.18, r);
      // 地球儀
      M.add('satin', cyl(0.04, 0.05, 0.018, 16), WALNUT, -0.28, yy + 0.009, 0.14);
      M.add('gloss', ball(0.072, 20, 14), (x, y, z, n2, o) => o.set(Math.sin(x * 60 + 1) * Math.cos(y * 48) + Math.sin(z * 70) > 0.45 ? '#6bbf59' : '#3f8fd0'), -0.28, yy + 0.11, 0.14);
      M.add('metal', ring(0.08, 0.005, 6, 24, 3.6), '#e3b04b', -0.28, yy + 0.11, 0.14, 0, 0, -1.9);
    } else books(M, -0.45, 0.45, yy, 0.14, hh, 0.18, r);
  }
  // 頂端：紙箱或盆栽
  if (seed % 2) M.at([-0.2, H + 0.04, 0.15], () => cartonModel(M, 0.34, 0.24, 0.24));
  else M.at([0.26, H + 0.04, 0.14], () => smallPot(M, '#4aa3a2'));
}
export function smallPot(M, c, s = 1) {
  M.at([0, 0, 0, 0, 0, 0, s], () => {
    M.add('gloss', lathe([[0, 0], [0.05, 0], [0.066, 0.09], [0.071, 0.095], [0.069, 0.108], [0.06, 0.1]], 20), c);
    M.add('matte', cyl(0.06, 0.06, 0.006, 16), '#4b3021', 0, 0.094, 0);
    pottedPlant(M, [0, 1, 2, 3, 4, 5, 6].map((i) => [i * 0.9, 0.05 + (i % 3) * 0.035, 0.03, 0.12, 0.035, 0.3 + (i % 2) * 0.4]), { y: 0.095, n: 7, droop: 0.9, lift: 0.5 });
  });
}
export function consoleTable(M, seed) {
  const W = 0.95, H = 0.78, D = 0.27, c = seed % 2 ? '#fbf8f1' : OAK;
  wood(M, W, 0.035, D, seed % 2 ? OAK : c, 0, H, D / 2);
  M.add('satin', rbox(W - 0.08, 0.13, D - 0.04, 0.008, 1), c, 0, H - 0.08, D / 2);
  for (const s of [1, -1]) {
    M.add('satin', rbox(0.36, 0.095, 0.012, 0.005, 1), shade(c, seed % 2 ? -0.05 : 0.12), s * 0.205, H - 0.08, D - 0.016);
    knob(M, s * 0.205, H - 0.08, D + 0.002);
    for (const z of [0.045, D - 0.045]) M.add('satin', lathe([[0.012, 0], [0.018, 0.02], [0.014, 0.12], [0.022, 0.4], [0.026, 0.62]], 12), c, s * (W / 2 - 0.07), 0, z);
  }
  wood(M, W - 0.14, 0.02, D - 0.08, OAK, 0, 0.2, D / 2);
  M.at([-0.2, 0.21, D / 2, 0, 0, 0], () => M.add('matte', rbox(0.34, 0.2, 0.18, 0.04, 2), '#d9b98a', 0, 0.1, 0));
  M.add('gloss', ball(0.07, 16, 12), '#e4483c', 0.2, 0.28, D / 2, 0, 0, 0, 1.4, 1, 1);
  // 檯燈、花瓶、碗
  M.at([0.32, H + 0.017, D / 2], () => {
    M.add('gloss', lathe([[0, 0], [0.05, 0], [0.052, 0.012], [0.02, 0.03], [0.045, 0.09], [0.04, 0.14], [0.012, 0.18], [0.01, 0.22]], 22), '#3f8f8a');
    M.add('glow', lathe([[0.095, 0.2], [0.066, 0.33]], 24), '#ffeebf');
    M.add('matte', ring(0.095, 0.004, 5, 24).rotateX(Math.PI / 2), '#e3b04b', 0, 0.2, 0);
    M.add('matte', ring(0.066, 0.004, 5, 24).rotateX(Math.PI / 2), '#e3b04b', 0, 0.33, 0);
  });
  M.at([-0.28, H + 0.017, D / 2], () => {
    M.add('gloss', lathe([[0, 0], [0.032, 0], [0.05, 0.05], [0.042, 0.11], [0.022, 0.15], [0.03, 0.175]], 20), '#f3eee2');
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05, h = 0.3 + (i % 3) * 0.05, x = Math.cos(a) * 0.07, z = Math.sin(a) * 0.05;
      M.add('matte', pipe([[0, 0.15, 0], [x * 0.5, h * 0.8, z * 0.5], [x, h, z]], 0.003, 4, 5), '#5c9c4a');
      const col = ['#ff6f91', '#ffc83d', '#ffffff'][i % 3];
      for (let k = 0; k < 6; k++) M.add('matte', ball(0.015, 6, 4), col, x + Math.cos(k * 1.047) * 0.019, h, z + Math.sin(k * 1.047) * 0.019, 0, 0, 0, 1, 0.6, 1);
      M.add('matte', ball(0.011, 8, 6), '#f0a030', x, h + 0.007, z);
    }
  });
  // 上方的圓鏡
  M.add('metal', ring(0.29, 0.02, 10, 44), '#e3b04b', 0, 1.42, 0.022);
  M.add('win', new THREE.CircleGeometry(0.285, 40), grad(-0.3, 0.3, '#a8cfe0', '#eef9ff'), 0, 1.42, 0.02);
}
/* 窗戶：窗框、窗台、窗簾；c = 窗簾顏色 */
export function windowIn(M, w = 1.1, h = 1.0, y = 1.4, c = '#e8794f') {
  M.add('glow', new THREE.PlaneGeometry(w, h), grad(-h / 2, h / 2, '#dff4ff', '#8fd0f7'), 0, y, 0.006);
  // 外面的樹影、雲
  for (const [x, yy, r, col] of [[-w * 0.3, -h * 0.4, 0.17, '#7cc36a'], [-w * 0.1, -h * 0.46, 0.14, '#93d17c'], [w * 0.28, -h * 0.42, 0.16, '#6db860']]) M.add('glow', new THREE.CircleGeometry(r, 18), col, x, y + Math.max(yy, -h / 2 + r * 0.55), 0.008);
  for (const [x, r] of [[0.1, 0.07], [0.18, 0.09], [0.28, 0.065]]) M.add('glow', new THREE.CircleGeometry(r, 16), '#ffffff', x, y + h * 0.24, 0.009);
  const b = 0.06;
  for (const s of [1, -1]) {
    M.add('satin', rbox(w + b * 2, b, 0.05, 0.01, 1), WHITE, 0, y + s * (h / 2 + b / 2), 0.02);
    M.add('satin', rbox(b, h, 0.05, 0.01, 1), WHITE, s * (w / 2 + b / 2), y, 0.02);
  }
  M.add('satin', box(0.03, h, 0.03), WHITE, 0, y, 0.018);
  M.add('satin', box(w, 0.026, 0.026), WHITE, 0, y + h * 0.08, 0.018);
  M.add('satin', rbox(w + 0.26, 0.04, 0.13, 0.012, 1), WHITE, 0, y - h / 2 - b - 0.015, 0.06);
  if (!c) return;
  // 窗簾：一摺一摺的
  const drape = (x0, x1, y0, y1, tie) => {
    const pos = [], uv = [], idx = [], N = 26, R = 10;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= N; i++) {
      const v = j / R, u = i / N, pinch = 1 - 0.55 * Math.exp(-(((v - 0.42) / 0.16) ** 2));
      const x = lerp(x0, x1, u * lerp(1, pinch, tie));
      pos.push(x, lerp(y0, y1, v), 0.062 + Math.sin(u * 26) * 0.016);
      uv.push(u, v);
      if (i && j) {
        const q = j * (N + 1) + i, k = q - N - 1;
        if (x1 > x0) idx.push(k - 1, k, q - 1, q - 1, k, q);
        else idx.push(k - 1, q - 1, k, q - 1, q, k);
      }
    }
    return smoothGeo(pos, uv, idx);
  };
  for (const s of [1, -1]) {
    M.add('matte', drape(s * (w / 2 + 0.16), s * (w / 2 - 0.2), y - h / 2 - 0.22, y + h / 2 + 0.12, 1), (x, yy, z, n, o) => o.set(c).multiplyScalar(0.74 + 0.3 * smooth(0.045, 0.078, z)));
    M.add('matte', rbox(0.17, 0.03, 0.05, 0.012, 1), shade(c, 0.45), s * (w / 2 + 0.085), y - h * 0.13, 0.07);
  }
  M.add('metal', cylX(0.013, 0.013, w + 0.5, 10), '#e3b04b', 0, y + h / 2 + 0.13, 0.07);
  for (const s of [1, -1]) M.add('metal', ball(0.026, 12, 9), '#e3b04b', s * (w / 2 + 0.26), y + h / 2 + 0.13, 0.07);
}
// 落地大盆栽
export function floorPlant(M, seed) {
  const k = seed % 3;
  if (k === 0) {
    // 藤編籃 + 琴葉榕
    M.add('matte', lathe([[0, 0], [0.11, 0], [0.14, 0.05], [0.15, 0.17], [0.135, 0.26], [0.143, 0.275], [0.125, 0.27]], 26), (x, y, z, n, o) => o.set(Math.floor(y * 45) % 2 ? '#d9ae72' : '#c2935a'), 0, 0, 0.16);
    M.at([0, 0, 0.16], () => {
      M.add('matte', limb([[0, 0.2, 0], [0.02, 0.6, 0.01], [-0.02, 1.0, 0]], [0.018, 0.015, 0.009], { round: 8 }), '#8a6340');
      pottedPlant(M, Array.from({ length: 15 }, (_, i) => [i * 2.4, 0.18 + i * 0.056, 0.05, 0.2 - i * 0.004, 0.075, 0.35 + (i / 15) * 0.6]), { y: 0.24, n: 8, droop: 0.5, lift: 0.3 });
    });
  } else if (k === 1) {
    // 虎尾蘭
    M.add('gloss', lathe([[0, 0], [0.1, 0], [0.135, 0.24], [0.142, 0.25], [0.138, 0.275], [0.12, 0.26]], 26), '#f0b23c', 0, 0, 0.16);
    M.add('matte', cyl(0.12, 0.12, 0.01, 18), '#4b3021', 0, 0.245, 0.16);
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4, d = 0.02 + (i / 12) * 0.075, h = 0.75 - (i / 12) * 0.34, x = Math.cos(a) * d, z = Math.sin(a) * d;
      M.add('leaf', limb([[x, 0.24, z], [x * 1.5, 0.24 + h * 0.5, z * 1.5], [x * 2.1, 0.24 + h, z * 2.1]], [0.026, 0.034, 0.003], { round: 8, seg: 10, flat: [1, 0.22], up: [Math.cos(a), 0, Math.sin(a)] }), (xx, y, zz, n, o) => o.set('#2f7a4a').lerp(C('#a8d06a'), smooth(0.2, 0.8, Math.abs(Math.sin(y * 38 + xx * 20))) * 0.55), 0, 0, 0.16);
    }
  } else {
    M.add('matte', lathe([[0, 0], [0.105, 0], [0.13, 0.2], [0.15, 0.205], [0.152, 0.25], [0.13, 0.25]], 24), '#cf7446', 0, 0, 0.16);
    M.add('matte', cyl(0.13, 0.13, 0.01, 18), '#4b3021', 0, 0.23, 0.16);
    M.at([0, 0, 0.16], () => pottedPlant(M, Array.from({ length: 16 }, (_, i) => [i * 2.4, 0.5 - (i % 4) * 0.1, 0.045 + (i % 3) * 0.02, 0.36, 0.045, 0.9 - (i % 4) * 0.2]), { y: 0.23, n: 12, droop: 1.1, lift: 0.7 }));
  }
}
// 掛衣架 + 傘桶
export function coatRack(M, seed) {
  wood(M, 0.95, 0.09, 0.025, WALNUT, 0, 1.62, 0.013);
  for (let i = 0; i < 5; i++) M.add('metal', pipe([[0, 0, 0], [0, -0.01, 0.05], [0, 0.03, 0.065]], 0.007, 4, 6), '#e3b04b', -0.38 + i * 0.19, 1.62, 0.02);
  const coat = (x, c, l) => {
    M.add('matte', limb([[x, 1.62, 0.055], [x, 1.5, 0.075], [x, 1.62 - l * 0.6, 0.08], [x, 1.62 - l, 0.075]], [0.03, 0.115, 0.135, 0.15], { round: 18, seg: 16, flat: [1, 0.42], up: [0, 0, 1], capLen: 0.3 }), (xx, y, z, n, o) => o.set(c).multiplyScalar(0.8 + 0.22 * Math.abs(Math.sin(xx * 46))));
    for (const s of [1, -1]) M.add('matte', limb([[x + s * 0.09, 1.52, 0.075], [x + s * 0.145, 1.3, 0.085], [x + s * 0.14, 1.52 - l * 0.55, 0.095]], [0.045, 0.042, 0.036], { round: 12 }), shade(c, -0.12));
    for (let k = 0; k < 4; k++) M.add('gloss', cylZ(0.011, 0.011, 0.012, 10), CREAM, x + 0.02, 1.42 - k * 0.09, 0.135);
  };
  coat(-0.27, '#e9b23a', 0.78);
  coat(0.12, '#3d6a9e', 0.66);
  // 圍巾、帽子
  M.add('matte', limb([[0.38, 1.6, 0.06], [0.37, 1.35, 0.06], [0.375, 1.12, 0.06]], [0.028, 0.045, 0.05], { round: 10, flat: [1, 0.3], up: [0, 0, 1] }), (x, y, z, n, o) => o.set(Math.floor(y * 14) % 2 ? '#e4483c' : '#fbf3df'));
  M.add('matte', lathe([[0.15, 0], [0.155, 0.008], [0.09, 0.02], [0.085, 0.08], [0, 0.1]], 24), '#d8b071', -0.02, 1.68, 0.09, 1.25, 0, 0);
  // 傘桶
  M.at([0.37, 0, 0.15], () => {
    M.add('metal', lathe([[0, 0.005], [0.09, 0], [0.1, 0.42], [0.105, 0.43], [0.095, 0.43], [0.085, 0.02]], 22), '#8fa3b5');
    for (const [x, z, c, t] of [[0.02, 0.02, '#e4483c', 0.09], [-0.03, -0.02, '#2f6fb3', -0.1]]) {
      M.add('matte', limb([[x, 0.05, z], [x + t * 0.5, 0.4, z], [x + t, 0.68, z]], [0.012, 0.034, 0.012], { round: 9 }), c);
      M.add('satin', pipe([[x + t, 0.68, z], [x + t * 1.1, 0.8, z], [x + t * 1.1 + 0.03, 0.835, z], [x + t * 1.1 + 0.055, 0.8, z]], 0.01, 6, 7), WALNUT);
    }
  });
}
// 打包好的紙箱堆
export function cartonStack(M, seed) {
  const r = seeded(seed * 31 + 3);
  const put = (x, y, z, w, h, d, ry, o) => M.at([x, y, z, 0, ry, 0], () => cartonModel(M, w, h, d, o));
  const T = ['#ffffff', '#efd9bd', '#fff0d8'];
  put(-0.24, 0, 0.165, 0.44, 0.38, 0.3, 0.04, { tint: T[seed % 3], a: 'care', b: 'logo' });
  put(0.24, 0, 0.16, 0.4, 0.34, 0.28, -0.05, { tint: T[(seed + 1) % 3], a: 'care', b: 'books' });
  put(-0.18 + r() * 0.1, 0.38, 0.16, 0.36, 0.28, 0.26, 0.1, { tint: T[(seed + 2) % 3], a: 'books', b: 'care' });
  if (seed % 2) put(0.27, 0.34, 0.15, 0.27, 0.22, 0.22, -0.12, { b: 'logo' });
  else M.at([0.26, 0.34, 0.15], () => smallPot(M, '#e8794f', 1.2));
}
export function wallClock(M) {
  M.add('satin', lathe([[0, 0], [0.2, 0], [0.215, 0.02], [0.2, 0.04], [0.18, 0.034]], 36, 'z'), WALNUT, 0, 1.68, 0);
  M.add('satin', new THREE.CircleGeometry(0.182, 36), WHITE, 0, 1.68, 0.032);
  for (let i = 0; i < 12; i++) M.add('matte', box(0.01, i % 3 ? 0.022 : 0.04, 0.003), '#2a2a33', Math.sin((i / 12) * TAU) * 0.15, 1.68 + Math.cos((i / 12) * TAU) * 0.15, 0.034, 0, 0, -(i / 12) * TAU);
  M.add('matte', box(0.012, 0.1, 0.004), '#2a2a33', 0.032, 1.71, 0.037, 0, 0, -0.85);
  M.add('matte', box(0.009, 0.135, 0.004), '#e4483c', -0.04, 1.732, 0.04, 0, 0, 0.65);
  M.add('metal', ball(0.014, 10, 8), '#e3b04b', 0, 1.68, 0.04);
}

/* ------------------------------------------------------------------ */
/* 房間裡的家具                                                          */
/* ------------------------------------------------------------------ */
export function rug(M, w, d, c1, c2, c3 = CREAM) {
  M.add('matte', rbox(w, 0.018, d, 0.008, 1), c1, 0, 0.011, 0);
  M.add('matte', box(w - 0.16, 0.003, d - 0.16), c3, 0, 0.0215, 0);
  M.add('matte', box(w - 0.24, 0.003, d - 0.24), c2, 0, 0.0235, 0);
  const n = Math.max(1, Math.round((w - 0.3) / 0.55));
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.55, s = Math.min(0.2, d * 0.2);
    M.add('matte', new THREE.CircleGeometry(s, 4).rotateX(-Math.PI / 2), c3, x, 0.0262, 0);
    M.add('matte', new THREE.CircleGeometry(s * 0.66, 4).rotateX(-Math.PI / 2), c1, x, 0.0272, 0);
  }
  for (const s of [1, -1]) for (let i = 0; i < Math.round(d / 0.05); i++) M.add('matte', box(0.05, 0.008, 0.02), c3, s * (w / 2 + 0.02), 0.008, -d / 2 + 0.025 + i * 0.05);
}
export function sofa(M, c = '#d9694a', w = 2.0) {
  const D = 0.88;
  M.add('matte', cushion(w, 0.24, D, 0.07), shade(c, -0.12), 0, 0.25, D / 2);
  M.add('matte', cushion(w, 0.62, 0.24, 0.1), c, 0, 0.52, 0.13, -0.1);
  for (const s of [1, -1]) {
    M.add('matte', cushion(0.24, 0.42, D, 0.1), c, s * (w / 2 - 0.1), 0.42, D / 2);
    for (const z of [0.1, D - 0.1]) M.add('satin', lathe([[0.016, 0], [0.028, 0.13]], 10), WALNUT, s * (w / 2 - 0.12), 0, z);
  }
  const n = w > 1.7 ? 2 : 1, cw = (w - 0.4) / n;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * cw;
    M.add('matte', cushion(cw - 0.015, 0.17, D - 0.24, 0.065), shade(c, 0.1), x, 0.42, D / 2 + 0.11);
    M.add('matte', cushion(cw - 0.03, 0.4, 0.16, 0.07), shade(c, 0.06), x, 0.65, 0.28, -0.16);
  }
  M.add('matte', cushion(0.36, 0.36, 0.13, 0.06), '#f4d35e', -w / 2 + 0.38, 0.66, 0.42, -0.35, 0.25, 0.12);
  M.add('matte', cushion(0.36, 0.36, 0.13, 0.06), '#3f8f8a', w / 2 - 0.4, 0.66, 0.42, -0.35, -0.3, -0.1);
}
export function roundTable(M, r, h, c = OAK) {
  M.add('satin', lathe([[0, h - 0.035], [r - 0.02, h - 0.035], [r, h - 0.02], [r - 0.006, h], [0, h]], 36), c);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.78;
    M.add('satin', limb([[Math.cos(a) * r * 0.62, h - 0.03, Math.sin(a) * r * 0.62], [Math.cos(a) * r * 0.82, 0.01, Math.sin(a) * r * 0.82]], [0.028, 0.016], { round: 9 }), shade(c, -0.15));
  }
}
export function tvUnit(M) {
  M.add('satin', rbox(1.7, 0.36, 0.4, 0.015, 1), WALNUT, 0, 0.28, 0.2);
  for (const x of [-0.56, 0, 0.56]) {
    M.add('satin', rbox(0.52, 0.3, 0.014, 0.006, 1), x ? OAK : '#fbf3e4', x, 0.28, 0.405);
    knob(M, x + (x ? -Math.sign(x) * 0.18 : 0), 0.28, 0.42);
  }
  for (const s of [1, -1]) for (const z of [0.06, 0.34]) M.add('satin', cyl(0.018, 0.012, 0.1, 8), WALNUT, s * 0.75, 0.05, z);
  M.add('gloss', rbox(1.3, 0.76, 0.04, 0.012, 2), '#20222b', 0, 0.94, 0.17);
  M.add('glow', new THREE.PlaneGeometry(1.24, 0.69), (x, y, z, n, o) => o.set('#3a86c8').lerp(C('#8fe0d2'), smooth(-0.6, 0.6, x + y)), 0, 0.945, 0.192);
  M.add('glow', new THREE.CircleGeometry(0.13, 24), '#ffe08a', 0.3, 1.05, 0.194);
  M.add('glow', new THREE.CircleGeometry(0.34, 3), '#2f6f86', -0.25, 0.78, 0.195, 0, 0, Math.PI / 2);
  M.add('gloss', rbox(0.5, 0.02, 0.2, 0.008, 1), '#20222b', 0, 0.47, 0.18);
  M.add('gloss', box(0.08, 0.1, 0.04), '#20222b', 0, 0.52, 0.16);
}
export function armchair(M, c = '#3f8f8a') {
  M.add('matte', cushion(0.82, 0.24, 0.78, 0.09), shade(c, -0.1), 0, 0.28, 0.4);
  M.add('matte', limb([[-0.33, 0.45, 0.72], [-0.36, 0.52, 0.3], [-0.2, 0.68, 0.08], [0.2, 0.68, 0.08], [0.36, 0.52, 0.3], [0.33, 0.45, 0.72]], [0.09, 0.11, 0.16, 0.16, 0.11, 0.09], { round: 16, seg: 40, flat: [0.72, 1.5], up: [0, 1, 0] }), c);
  M.add('matte', cushion(0.54, 0.15, 0.56, 0.06), shade(c, 0.15), 0, 0.44, 0.45);
  for (const x of [-0.3, 0.3]) for (const z of [0.12, 0.66]) M.add('satin', cyl(0.024, 0.014, 0.18, 8), WALNUT, x, 0.09, z);
}
export function floorLamp(M) {
  M.add('metal', lathe([[0, 0], [0.15, 0], [0.15, 0.02], [0.02, 0.035]], 26), '#e3b04b');
  M.add('metal', pipe([[0, 0.02, 0], [0, 1.2, 0], [0.08, 1.62, 0], [0.36, 1.68, 0], [0.5, 1.52, 0]], 0.013, 8, 8), '#e3b04b');
  M.add('gloss', lathe([[0.17, -0.13], [0.15, -0.05], [0.09, 0.03], [0.02, 0.06]], 26), '#e8794f', 0.5, 1.5, 0);
  M.add('glow', ball(0.07, 16, 12), '#fff2c4', 0.5, 1.41, 0);
}
export function bed(M, c = '#5b8fc0', w = 1.5) {
  const L = 2.0;
  wood(M, w + 0.1, 0.95, 0.07, WALNUT, 0, 0.5, 0.035);
  M.add('matte', cushion(w - 0.06, 0.42, 0.1, 0.045), '#f0dcc0', 0, 0.74, 0.1);
  M.add('satin', rbox(w + 0.06, 0.22, L, 0.02, 1), WALNUT, 0, 0.2, L / 2 + 0.05);
  M.add('matte', cushion(w, 0.24, L - 0.04, 0.08), WHITE, 0, 0.4, L / 2 + 0.05);
  M.add('matte', cushion(w + 0.06, 0.2, L * 0.68, 0.085), (x, y, z, n, o) => o.set(c).multiplyScalar(0.92 + 0.08 * Math.sin(x * 9) * Math.sin(z * 8)), 0, 0.45, L * 0.66 + 0.02);
  M.add('matte', cushion(w + 0.075, 0.21, 0.26, 0.085), shade(c, 0.55), 0, 0.455, L * 0.36);
  for (const s of [1, -1]) M.add('matte', cushion(w * 0.42, 0.17, 0.4, 0.075), '#ffffff', s * w * 0.235, 0.58, 0.36, -0.28);
  M.add('matte', cushion(0.42, 0.28, 0.12, 0.055), '#f4d35e', 0, 0.63, 0.58, -0.4);
}
export function nightstand(M, lampC = '#ffeebf') {
  M.add('satin', rbox(0.44, 0.42, 0.36, 0.012, 1), OAK, 0, 0.29, 0.18);
  for (const y of [0.2, 0.39]) {
    M.add('satin', rbox(0.39, 0.16, 0.012, 0.005, 1), shade(OAK, 0.14), 0, y, 0.364);
    knob(M, 0, y, 0.38);
  }
  for (const x of [-0.18, 0.18]) for (const z of [0.05, 0.31]) M.add('satin', cyl(0.016, 0.012, 0.09, 8), WALNUT, x, 0.045, z);
  M.add('gloss', lathe([[0, 0.5], [0.06, 0.5], [0.07, 0.56], [0.03, 0.62], [0.012, 0.66], [0.012, 0.7]], 18), '#e8794f', 0, 0, 0.18);
  M.add('glow', lathe([[0.13, 0.68], [0.09, 0.86]], 24), lampC, 0, 0, 0.18);
}
export function wardrobe(M, c = '#fbf3e4') {
  M.add('satin', rbox(1.2, 1.9, 0.52, 0.015, 1), c, 0, 0.98, 0.26);
  M.add('satin', rbox(1.28, 0.06, 0.58, 0.015, 1), shade(c, -0.08), 0, 1.95, 0.28);
  for (const s of [1, -1]) {
    M.add('satin', rbox(0.56, 1.4, 0.02, 0.008, 1), shade(c, -0.05), s * 0.29, 1.18, 0.525);
    M.add('satin', rbox(0.42, 1.2, 0.02, 0.008, 1), c, s * 0.29, 1.18, 0.533);
    handle(M, s * 0.06, 1.12, 0.535, 0.16, '#e3b04b', true);
    M.add('satin', rbox(0.56, 0.3, 0.02, 0.008, 1), shade(c, -0.05), s * 0.29, 0.28, 0.525);
    knob(M, s * 0.29, 0.28, 0.55);
  }
}
// 廚具：水槽、瓦斯爐、上櫃
export function kitchenUnits(M, W = 3.0, c = '#7fb5a6') {
  const D = 0.6;
  M.add('matte', box(W, 0.1, D - 0.08), '#3b3f4a', 0, 0.05, D / 2 - 0.04);
  M.add('satin', box(W, 0.76, D - 0.04), shade(c, -0.12), 0, 0.48, D / 2 - 0.02);
  M.add('gloss', rbox(W + 0.03, 0.045, D + 0.03, 0.012, 1), '#f5efe4', 0, 0.885, D / 2 + 0.01);
  const n = Math.round(W / 0.5), cw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + cw * (i + 0.5);
    M.add('satin', rbox(cw - 0.025, 0.7, 0.02, 0.008, 1), c, x, 0.48, D - 0.032);
    M.add('satin', rbox(cw - 0.14, 0.56, 0.012, 0.005, 1), shade(c, 0.12), x, 0.48, D - 0.022);
    handle(M, x + (i % 2 ? -1 : 1) * (cw / 2 - 0.06), 0.68, D - 0.022, 0.1, '#e3b04b', true);
  }
  // 磁磚背牆
  for (let i = 0; i < Math.floor(W / 0.15); i++) for (let j = 0; j < 4; j++) M.add('gloss', box(0.142, 0.114, 0.012), (i * 7 + j * 3) % 5 ? '#ffffff' : '#dcefe9', -W / 2 + 0.075 + i * 0.15, 0.97 + j * 0.122, 0.007);
  // 水槽
  M.at([-W / 2 + 0.62, 0.9, D / 2 + 0.02], () => {
    M.add('metal', rbox(0.56, 0.012, 0.4, 0.005, 1), '#d3d9e0', 0, 0.006, 0);
    M.add('satin', box(0.46, 0.004, 0.31), '#7f8894', 0, 0.0135, 0.01);
    M.add('metal', pipe([[0, 0, -0.2], [0, 0.2, -0.2], [0, 0.26, -0.12], [0, 0.2, -0.04]], 0.014, 8, 8), '#d3d9e0');
  });
  // 瓦斯爐 + 鍋子
  M.at([W / 2 - 0.62, 0.9, D / 2 + 0.01], () => {
    M.add('gloss', rbox(0.6, 0.022, 0.48, 0.008, 1), '#23252e', 0, 0.012, 0);
    for (const [x, z] of [[-0.15, 0], [0.15, 0]]) M.add('metal', ring(0.09, 0.011, 7, 24).rotateX(Math.PI / 2), '#555b66', x, 0.03, z);
    M.add('gloss', lathe([[0, 0.035], [0.12, 0.035], [0.13, 0.05], [0.13, 0.19], [0.137, 0.195], [0.13, 0.2], [0.05, 0.225], [0, 0.23]], 28), '#e4483c', -0.15, 0, 0);
    M.add('satin', ball(0.022, 12, 9), '#23252e', -0.15, 0.245, 0);
    for (const s of [1, -1]) M.add('gloss', rbox(0.06, 0.022, 0.07, 0.01, 1), '#b8332a', -0.15 + s * 0.15, 0.15, 0);
    M.add('metal', lathe([[0, 0.035], [0.1, 0.035], [0.125, 0.075], [0.12, 0.078]], 26), '#4c525e', 0.15, 0, 0);
    M.add('satin', limb([[0.15, 0.07, 0.12], [0.15, 0.085, 0.3]], [0.013, 0.016], { round: 8 }), '#23252e');
    M.add('matte', ball(0.034, 14, 10), '#ffffff', 0.14, 0.05, 0.01, 0, 0, 0, 1.4, 0.3, 1.2);
    M.add('gloss', ball(0.018, 12, 9), '#ffb52e', 0.14, 0.058, 0.01, 0, 0, 0, 1, 0.6, 1);
  });
  // 砧板、水果
  M.at([0.05, 0.91, 0.34], () => {
    wood(M, 0.36, 0.022, 0.24, OAK, 0, 0.011, 0);
    M.add('gloss', ball(0.045, 16, 12), '#e4483c', -0.07, 0.062, 0.01);
    M.add('gloss', ball(0.042, 16, 12), '#f08a24', 0.03, 0.06, -0.03);
    M.add('gloss', limb([[0.06, 0.04, 0.06], [0.12, 0.045, 0.05], [0.17, 0.07, 0.02]], [0.012, 0.022, 0.01], { round: 9 }), '#ffd23f');
  });
}
export function fridge(M, c = '#e4e9ee') {
  M.add('gloss', rbox(0.72, 1.82, 0.64, 0.05, 3), c, 0, 0.93, 0.33);
  M.add('matte', box(0.7, 0.012, 0.01), '#8b939e', 0, 1.24, 0.652);
  handle(M, -0.27, 1.45, 0.65, 0.26, '#aab2bd', true);
  handle(M, -0.27, 0.95, 0.65, 0.4, '#aab2bd', true);
  for (const [x, y, cc] of [[0.1, 1.5, '#f4d35e'], [0.2, 1.42, '#ff8fa3'], [0.05, 1.05, '#9be37f']]) M.add('matte', box(0.1, 0.1, 0.004), cc, x, y, 0.653, 0, 0, x - 0.1);
}
export function chair(M, c = OAK) {
  M.add('satin', rbox(0.42, 0.035, 0.42, 0.015, 2), c, 0, 0.45, 0);
  M.add('matte', cushion(0.38, 0.045, 0.38, 0.02), '#e8794f', 0, 0.485, 0);
  for (const x of [-0.17, 0.17]) {
    M.add('satin', limb([[x, 0.44, 0.17], [x * 1.1, 0, 0.19]], [0.019, 0.013], { round: 8 }), c);
    M.add('satin', limb([[x * 1.1, 0, -0.2], [x, 0.45, -0.17], [x, 0.95, -0.23]], [0.013, 0.02, 0.015], { round: 8 }), c);
  }
  for (const y of [0.68, 0.8, 0.92]) M.add('satin', limb([[-0.17, y, -0.195 - (y - 0.68) * 0.13], [0, y, -0.225 - (y - 0.68) * 0.13], [0.17, y, -0.195 - (y - 0.68) * 0.13]], 0.022, { round: 8, flat: [0.4, 1], up: [0, 1, 0] }), c);
}
export function bathtub(M) {
  const out = (y, k) => Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * TAU, cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.7, sz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.75;
    return [cx * (0.82 - k), sz * (0.38 - k)];
  });
  M.add('gloss', rbox(1.64, 0.5, 0.76, 0.18, 4), '#ffffff', 0, 0.32, 0.42);
  M.add('gloss', slab(out(0, 0), 0.05, 0.02), '#ffffff', 0, 0.57, 0.42);
  M.add('gloss', slab(out(0, 0.09), 0.01, 0.002), '#8fd8ee', 0, 0.594, 0.42);
  const r = seeded(4);
  for (let i = 0; i < 46; i++) M.add('gloss', ball(0.035 + r() * 0.05, 9, 6), i % 4 ? '#ffffff' : '#e6f7ff', -0.6 + r() * 0.75, 0.595 + r() * 0.03, 0.42 + (r() - 0.5) * 0.44);
  for (const x of [-0.6, 0.6]) for (const z of [0.14, 0.7]) M.add('metal', ball(0.05, 12, 9), '#e3b04b', x, 0.05, z);
  M.add('metal', pipe([[0.7, 0.58, 0.12], [0.7, 0.8, 0.12], [0.62, 0.86, 0.16], [0.52, 0.8, 0.2]], 0.017, 7, 8), '#e3b04b');
  duck(M, 0.36, 0.6, 0.42, 1);
}
export function duck(M, x, y, z, s) {
  M.at([x, y, z, 0, 0.6, 0, s], () => {
    M.add('gloss', limb([[-0.05, 0.045, 0], [0, 0.035, 0], [0.04, 0.035, 0]], [0.016, 0.045, 0.036], { round: 14, seg: 12 }), '#ffd23f');
    M.add('gloss', ball(0.034, 16, 12), '#ffd23f', 0.032, 0.095, 0);
    M.add('gloss', ball(0.016, 10, 8), '#ff8a1f', 0.066, 0.09, 0, 0, 0, 0, 1.2, 0.5, 1.2);
    for (const k of [1, -1]) M.add('gloss', ball(0.006, 8, 6), '#1c1a22', 0.056, 0.105, k * 0.018);
  });
}
export function toilet(M) {
  M.add('gloss', rbox(0.42, 0.36, 0.17, 0.04, 3), '#ffffff', 0, 0.62, 0.1);
  M.add('gloss', rbox(0.45, 0.04, 0.2, 0.018, 2), '#ffffff', 0, 0.81, 0.1);
  M.add('metal', cyl(0.024, 0.024, 0.012, 14), '#d3d9e0', 0, 0.834, 0.1);
  M.add('gloss', lathe([[0, 0], [0.13, 0], [0.12, 0.1], [0.14, 0.22], [0.19, 0.36], [0.2, 0.39], [0, 0.39]], 28), '#ffffff', 0, 0, 0.36, 0, 0, 0, 1, 1, 1.18);
  M.add('gloss', lathe([[0, 0], [0.2, 0], [0.208, 0.014], [0.2, 0.03], [0, 0.034]], 30), '#bfe3ea', 0, 0.392, 0.37, 0, 0, 0, 1, 1, 1.18);
}
export function basin(M) {
  M.add('satin', rbox(0.8, 0.72, 0.42, 0.015, 1), OAK, 0, 0.4, 0.21);
  for (const s of [1, -1]) {
    M.add('satin', rbox(0.37, 0.58, 0.014, 0.006, 1), shade(OAK, 0.15), s * 0.19, 0.4, 0.425);
    knob(M, s * 0.05, 0.5, 0.44);
  }
  M.add('gloss', rbox(0.84, 0.04, 0.46, 0.015, 1), '#ffffff', 0, 0.78, 0.22);
  M.add('gloss', lathe([[0, 0.8], [0.12, 0.8], [0.19, 0.89], [0.185, 0.895], [0.11, 0.815], [0, 0.812]], 28), '#ffffff', 0, 0, 0.24);
  M.add('metal', pipe([[0, 0.8, 0.04], [0, 1.0, 0.04], [0, 1.03, 0.1], [0, 0.98, 0.15]], 0.013, 6, 8), '#d3d9e0');
  M.add('metal', rbox(0.66, 0.8, 0.02, 0.01, 1), '#e3b04b', 0, 1.5, 0.012);
  M.add('win', new THREE.PlaneGeometry(0.6, 0.74), grad(-0.37, 0.37, '#a8cfe0', '#eef9ff'), 0, 1.5, 0.024);
}
export function desk(M) {
  wood(M, 1.4, 0.04, 0.62, OAK, 0, 0.74, 0.31);
  M.add('satin', rbox(0.4, 0.66, 0.54, 0.01, 1), '#fbf3e4', 0.46, 0.38, 0.3);
  for (const y of [0.2, 0.41, 0.61]) {
    M.add('satin', rbox(0.36, 0.18, 0.014, 0.006, 1), '#ffffff', 0.46, y, 0.572);
    handle(M, 0.46, y + 0.03, 0.58, 0.1);
  }
  for (const z of [0.06, 0.56]) M.add('satin', cyl(0.02, 0.014, 0.72, 8), WALNUT, -0.64, 0.36, z);
  M.add('gloss', rbox(0.72, 0.42, 0.03, 0.01, 1), '#20222b', -0.05, 1.08, 0.16);
  M.add('glow', new THREE.PlaneGeometry(0.67, 0.37), grad(-0.2, 0.2, '#6b5bd6', '#f58fa8'), -0.05, 1.08, 0.177);
  M.add('metal', lathe([[0, 0.76], [0.11, 0.76], [0.11, 0.772], [0.02, 0.78], [0.018, 0.9]], 18), '#aab2bd', -0.05, 0, 0.16);
  M.add('gloss', rbox(0.42, 0.018, 0.13, 0.006, 1), '#e9edf2', -0.05, 0.77, 0.42);
  M.add('gloss', cyl(0.035, 0.03, 0.09, 16), '#e4483c', -0.5, 0.805, 0.36);
  books(M, 0.3, 0.62, 0.76, 0.14, 0.26, 0.18, seeded(77));
}
export function officeChair(M) {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    M.add('satin', limb([[0, 0.09, 0], [Math.cos(a) * 0.27, 0.06, Math.sin(a) * 0.27]], [0.026, 0.017], { round: 8 }), '#33363f');
    M.add('gloss', ball(0.028, 10, 8), '#23252e', Math.cos(a) * 0.28, 0.028, Math.sin(a) * 0.28);
  }
  M.add('metal', cyl(0.026, 0.026, 0.34, 10), '#aab2bd', 0, 0.26, 0);
  M.add('matte', cushion(0.5, 0.1, 0.48, 0.045), '#4a78b5', 0, 0.47, 0);
  M.add('matte', cushion(0.46, 0.56, 0.09, 0.04), '#4a78b5', 0, 0.86, -0.24, -0.12);
}
export function washer(M) {
  M.add('gloss', rbox(0.62, 0.86, 0.6, 0.025, 2), '#fbfcff', 0, 0.44, 0.31);
  M.add('gloss', rbox(0.58, 0.1, 0.012, 0.005, 1), '#d5dde6', 0, 0.79, 0.612);
  M.add('metal', cylZ(0.03, 0.03, 0.03, 16), '#aab2bd', 0.2, 0.79, 0.62);
  M.add('metal', ring(0.2, 0.026, 10, 34), '#aab2bd', 0, 0.42, 0.615);
  M.add('win', new THREE.SphereGeometry(0.19, 24, 12, 0, TAU, 0, 0.9).rotateX(Math.PI / 2), '#5a86a8', 0, 0.42, 0.5);
}

/* ------------------------------------------------------------------ */
/* 樓梯間                                                               */
/* ------------------------------------------------------------------ */
const numTex = (t, bg, fg) =>
  canvasTex(`mv-num-${t}-${bg}-${fg}`, 256, 256, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = fg;
    g.font = `900 ${t.length > 2 ? 108 : 150}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, 128, 138);
  });
export const numMat = (t, bg, fg) => cachedMat(`mv-num-${t}-${bg}-${fg}`, () => textured(numTex(t, bg, fg), { roughness: 0.5 }));
// 住家大門
export function aptDoor(M, seed) {
  const c = ['#b5473c', '#2f6f8f', '#3d7a5a', '#8a5531'][seed % 4], w = 0.92, h = 2.0;
  M.add('satin', rbox(w + 0.2, h + 0.1, 0.05, 0.012, 1), '#f4efe4', 0, h / 2 + 0.05, 0.02);
  M.add('satin', rbox(w, h, 0.05, 0.01, 1), c, 0, h / 2, 0.035);
  for (const [y, hh] of [[1.52, 0.66], [0.62, 0.86]]) for (const s of [1, -1]) {
    M.add('satin', rbox(0.34, hh, 0.02, 0.008, 1), shade(c, -0.18), s * 0.2, y, 0.058);
    M.add('satin', rbox(0.26, hh - 0.08, 0.02, 0.008, 1), shade(c, 0.1), s * 0.2, y, 0.064);
  }
  M.add('metal', rbox(0.05, 0.16, 0.014, 0.006, 1), '#e3b04b', 0.39, 1.02, 0.064);
  M.add('metal', pipe([[0.39, 1.05, 0.07], [0.39, 1.05, 0.105], [0.29, 1.05, 0.105]], 0.011, 5, 7, false, 0.1), '#e3b04b');
  M.add('metal', cylZ(0.013, 0.013, 0.014, 12), '#e3b04b', 0, 1.62, 0.07);
  M.add(numMat(String(seed % 9) + '0' + ((seed % 4) + 1), '#fbf3e4', '#33363f'), new THREE.PlaneGeometry(0.17, 0.11), null, 0, 1.79, 0.0765);
  // 門墊
  M.add('matte', rbox(0.7, 0.02, 0.3, 0.008, 1), '#a56a3a', 0, 0.01, 0.21);
  M.add('matte', box(0.62, 0.003, 0.22), '#d9a35c', 0, 0.0215, 0.21);
  M.add('matte', new THREE.CircleGeometry(0.07, 20).rotateX(-Math.PI / 2), '#a56a3a', 0, 0.0245, 0.21);
}
export function mailboxes(M) {
  M.add('metal', rbox(1.12, 0.66, 0.13, 0.01, 1), '#9fb0bf', 0, 1.35, 0.065);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const x = -0.405 + i * 0.27, y = 1.14 + j * 0.21, c = (i * 3 + j) % 5 === 2 ? '#e8794f' : '#5f8fb5';
    M.add('satin', rbox(0.25, 0.19, 0.02, 0.006, 1), c, x, y, 0.13);
    M.add('matte', box(0.15, 0.016, 0.004), '#22303d', x, y + 0.055, 0.1415);
    M.add('matte', box(0.08, 0.036, 0.004), '#fbf3e4', x, y - 0.005, 0.1415);
    M.add('metal', cylZ(0.01, 0.01, 0.01, 10), '#e3b04b', x + 0.085, y - 0.06, 0.142);
  }
  M.add('matte', box(0.13, 0.09, 0.004), '#fbf7ea', -0.13, 1.42, 0.16, 0.7, 0, 0.1);
  M.add('matte', box(0.12, 0.09, 0.004), '#ffe08a', 0.42, 1.21, 0.16, 0.7, 0, -0.12);
}
export function extinguisher(M) {
  M.add('satin', rbox(0.34, 0.74, 0.03, 0.01, 1), '#f4efe4', 0, 0.72, 0.012);
  M.add('gloss', lathe([[0, 0.42], [0.07, 0.42], [0.078, 0.43], [0.078, 0.78], [0.07, 0.83], [0.03, 0.87], [0.024, 0.9]], 24), '#e0262e', 0, 0, 0.105);
  M.add('gloss', cyl(0.0785, 0.0785, 0.12, 24, true), '#fbf3e4', 0, 0.62, 0.105);
  M.add('metal', rbox(0.045, 0.05, 0.045, 0.01, 1), '#aab2bd', 0, 0.92, 0.105);
  for (const s of [0, 1]) M.add('satin', limb([[0, 0.94 + s * 0.012, 0.1], [0, 0.965 + s * 0.022, 0.18]], [0.012, 0.009], { round: 7 }), '#23252e');
  M.add('satin', pipe([[0.02, 0.92, 0.105], [0.09, 0.9, 0.11], [0.105, 0.7, 0.12], [0.1, 0.52, 0.125]], 0.012, 8, 8), '#23252e');
  M.add('satin', lathe([[0.012, 0], [0.024, -0.09]], 12), '#23252e', 0.1, 0.52, 0.125);
  // 上方的標示
  M.add('satin', rbox(0.24, 0.24, 0.014, 0.006, 1), '#e0262e', 0, 1.35, 0.008);
  M.add('matte', limb([[0, 1.28, 0.017], [0, 1.33, 0.017], [0, 1.385, 0.017]], [0.035, 0.05, 0.006], { round: 12, flat: [1, 0.08], up: [0, 0, 1] }), '#ffffff');
}
export function noticeBoard(M, seed) {
  M.add('matte', box(1.0, 0.66, 0.02), '#c9975c', 0, 1.5, 0.012);
  for (const s of [1, -1]) {
    M.add('satin', rbox(1.08, 0.045, 0.035, 0.008, 1), WALNUT, 0, 1.5 + s * 0.35, 0.018);
    M.add('satin', rbox(0.045, 0.66, 0.035, 0.008, 1), WALNUT, s * 0.52, 1.5, 0.018);
  }
  const r = seeded(seed + 3);
  [[-0.34, 1.58, 0.22, 0.3, '#ffffff'], [-0.06, 1.62, 0.24, 0.18, '#ffe08a'], [0.27, 1.55, 0.26, 0.36, '#d6efff'], [-0.08, 1.37, 0.26, 0.2, '#ffc9d3'], [-0.36, 1.29, 0.16, 0.14, '#c9f0b8']].forEach(([x, y, w, h, c]) => {
    const t = (r() - 0.5) * 0.12;
    M.add('matte', box(w, h, 0.004), c, x, y, 0.025, 0, 0, t);
    for (let k = 0; k < Math.floor(h / 0.05) - 1; k++) M.add('matte', box(w * (0.75 - (k % 3) * 0.15), 0.009, 0.002), '#7c8794', x - w * 0.04, y + h / 2 - 0.06 - k * 0.042, 0.0285, 0, 0, t);
    M.add('gloss', ball(0.012, 10, 8), ['#e4483c', '#2f6fb3', '#3a9273'][Math.floor(r() * 3)], x, y + h / 2 - 0.015, 0.033);
  });
}
export function powerBox(M) {
  M.add('metal', rbox(0.5, 0.7, 0.14, 0.012, 1), '#a9b4bd', 0, 1.35, 0.07);
  M.add('metal', rbox(0.44, 0.64, 0.014, 0.006, 1), '#bcc6ce', 0, 1.35, 0.144);
  M.add('matte', new THREE.CircleGeometry(0.1, 3), '#ffcf2e', 0, 1.42, 0.153, 0, 0, Math.PI / 2);
  M.add('matte', plate([[0.012, 0.055], [-0.028, -0.004], [-0.002, -0.004], [-0.012, -0.055], [0.028, 0.008], [0.004, 0.008]], 0.004, 0), '#23252e', 0, 1.41, 0.157);
  M.add('metal', cylZ(0.016, 0.016, 0.02, 12), '#6d747f', 0.17, 1.3, 0.155);
  for (const x of [-0.12, 0.02, 0.14]) M.add('metal', cyl(0.018, 0.018, 0.5, 10), '#d3d9e0', x, 1.94, 0.06);
}
export function exitSign(M) {
  M.add('satin', rbox(0.58, 0.24, 0.07, 0.015, 1), '#e9edf2', 0, 1.88, 0.045);
  M.add('glow', new THREE.PlaneGeometry(0.52, 0.19), '#17a35b', 0, 1.88, 0.0815);
  // 逃生的小人 + 門 + 箭頭
  M.add('glow', box(0.12, 0.15, 0.001), '#eafff2', -0.14, 1.88, 0.083);
  const g = '#17a35b', w = '#eafff2';
  M.add('glow', new THREE.CircleGeometry(0.014, 12), g, -0.125, 1.935, 0.085);
  for (const [a, b] of [[[-0.13, 1.915], [-0.145, 1.87]], [[-0.145, 1.87], [-0.115, 1.835]], [[-0.145, 1.87], [-0.175, 1.83]], [[-0.13, 1.91], [-0.1, 1.885]], [[-0.13, 1.91], [-0.165, 1.9]]]) M.add('glow', pipe([[...a, 0.0845], [...b, 0.0845]], 0.006, 1, 5), g);
  M.add('glow', box(0.13, 0.026, 0.001), w, 0.07, 1.88, 0.083);
  M.add('glow', new THREE.CircleGeometry(0.05, 3), w, 0.15, 1.88, 0.083);
}
export function gridWindow(M) {
  const w = 1.0, h = 0.9, y = 1.45;
  M.add('glow', new THREE.PlaneGeometry(w, h), grad(-h / 2, h / 2, '#e8f7ff', '#9ad4f5'), 0, y, 0.006);
  for (const [x, r] of [[-0.18, 0.08], [-0.07, 0.11], [0.06, 0.08]]) M.add('glow', new THREE.CircleGeometry(r, 18), '#ffffff', x, y + 0.14, 0.008);
  for (const s of [1, -1]) {
    M.add('satin', rbox(w + 0.1, 0.05, 0.05, 0.008, 1), '#4c5866', 0, y + s * (h / 2 + 0.02), 0.02);
    M.add('satin', rbox(0.05, h + 0.05, 0.05, 0.008, 1), '#4c5866', s * (w / 2 + 0.02), y, 0.02);
  }
  for (const x of [-w / 6, w / 6]) M.add('satin', box(0.022, h, 0.026), '#4c5866', x, y, 0.016);
  for (const k of [-1, 1]) M.add('satin', box(w, 0.022, 0.026), '#4c5866', 0, y + (k * h) / 6, 0.016);
  M.add('satin', rbox(w + 0.2, 0.04, 0.12, 0.01, 1), '#e9e4d8', 0, y - h / 2 - 0.05, 0.055);
}
// 靠在牆邊的腳踏車
export function bicycle(M, c = '#e8413c') {
  const R = 0.31, z = 0.14, A = -0.5, B = 0.5, tube = (a, b, r = 0.016, col = c) => M.add('gloss', limb([a, b], r, { round: 9, seg: 1 }), col);
  M.at([0, 0, z, -0.1, 0, 0], () => {
    for (const x of [A, B]) {
      M.add('matte', ring(R, 0.02, 9, 40), '#26282f', x, R + 0.02, 0);
      M.add('metal', ring(R - 0.024, 0.008, 6, 40), '#d3d9e0', x, R + 0.02, 0);
      M.add('metal', cylZ(0.022, 0.022, 0.06, 10), '#aab2bd', x, R + 0.02, 0);
      for (let i = 0; i < 14; i++) M.add('metal', cyl(0.0022, 0.0022, R * 2 - 0.05, 4), '#d3d9e0', x, R + 0.02, 0, 0, 0, (i / 14) * Math.PI);
    }
    const y = R + 0.02, cr = [-0.06, 0.3, 0], seat = [-0.18, 0.74, 0], head = [0.32, 0.8, 0];
    tube(cr, seat); tube(cr, [0.34, 0.68, 0]); tube([-0.16, 0.68, 0], [0.32, 0.75, 0]);
    for (const s of [1, -1]) {
      tube([A, y, s * 0.03], [-0.16, 0.66, s * 0.012], 0.009);
      tube([A, y, s * 0.03], [-0.06, 0.3, s * 0.012], 0.009);
      tube([B, y, s * 0.034], [0.355, 0.64, s * 0.022], 0.012, '#d3d9e0');
      M.add('metal', limb([[-0.06, 0.3, s * 0.03], [-0.06 + s * 0.12, 0.3 - s * 0.09, s * 0.05]], 0.009, { round: 7 }), '#aab2bd');
      M.add('satin', rbox(0.08, 0.018, 0.05, 0.006, 1), '#26282f', -0.06 + s * 0.12, 0.3 - s * 0.09, s * 0.08);
      M.add('satin', limb([[0.24, 0.94, s * 0.24], [0.16, 0.93, s * 0.25]], 0.017, { round: 8 }), '#7a4a2a');
    }
    tube([0.355, 0.63, 0], [0.3, 0.9, 0], 0.018);
    M.add('metal', pipe([[0.24, 0.94, -0.24], [0.33, 0.92, -0.1], [0.33, 0.92, 0.1], [0.24, 0.94, 0.24]], 0.01, 6, 7), '#d3d9e0');
    tube(seat, [-0.2, 0.82, 0], 0.011, '#d3d9e0');
    M.add('satin', limb([[-0.3, 0.845, 0], [-0.2, 0.845, 0], [-0.07, 0.84, 0]], [0.062, 0.05, 0.02], { round: 12, seg: 10, flat: [1, 0.4], up: [0, 1, 0] }), '#7a4a2a');
    M.add('metal', cylZ(0.07, 0.07, 0.008, 20), '#aab2bd', -0.06, 0.3, 0.024);
    M.add('matte', lathe([[0, 0], [0.09, 0], [0.12, 0.16], [0.126, 0.17], [0.11, 0.165]], 20), (x, yy, zz, n, o) => o.set(Math.floor(yy * 60) % 2 ? '#d9ae72' : '#b98850'), 0.46, 0.77, 0);
    for (let i = 0; i < 5; i++) M.add('matte', ball(0.034, 10, 8), ['#ff6f91', '#ffd23f', '#ffffff'][i % 3], 0.46 + Math.cos(i * 1.3) * 0.055, 0.95, Math.sin(i * 1.3) * 0.055);
  });
}
export { OAK, WALNUT, WHITE, CREAM, BOOKS, books, cushion, handle, knob, post, wood };
