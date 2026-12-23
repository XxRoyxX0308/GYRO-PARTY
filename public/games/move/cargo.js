/*
 * 搬家大作戰 — 木板、貨物
 *   buildBoard()    大家一起抬的木板
 *   buildCargo(k)   貨物。回傳 { obj, inner, lie, ... }：
 *     inner  倒下時轉這個；lie 倒下後的中心高度
 *     ball / shade / plates / cat / setWater / fish  會動的部分，host.js 每格更新
 * 尺寸要配合 sim.js 的 CARGO（r 半徑、h 高度）
 */
import * as THREE from '../../vendor/three.module.min.js';
import { BOARD } from './sim.js';
import { C, FONT, TAU, V, ball, box, cached, cachedMat, canvasTex, curve, cyl, grad, lathe, lerp, limb, pipe, rbox, ring, rrect, seeded, shade, smooth, smoothGeo, textured, caster, faceBox, ico } from './build.js';

/* ------------------------------------------------------------------ */
/* 木板                                                                 */
/* ------------------------------------------------------------------ */
// 木紋（長邊是紋路方向，灰階：乘上頂點顏色就變成各種木頭）
export const grainTex = () =>
  canvasTex('mv-grain', 1024, 256, (g, w, h) => {
    const r = seeded(41);
    g.fillStyle = '#f4f0ea';
    g.fillRect(0, 0, w, h);
    const knots = [[210, 70, 13], [690, 180, 16], [905, 50, 9]];
    for (let i = 0; i < 120; i++) {
      const y0 = (i / 120) * h + r() * 3;
      g.strokeStyle = `rgba(110,62,24,${0.07 + r() * 0.17})`;
      g.lineWidth = 0.8 + r() * 1.8;
      g.beginPath();
      for (let x = 0; x <= w; x += 16) {
        let y = y0 + Math.sin((x / w) * TAU * 1 + i * 0.05) * 5 + Math.sin((x / w) * TAU * 3 + 1) * 2;
        for (const [kx, ky, kr] of knots) {
          const d = (x - kx) / (kr * 3.2);
          y += Math.sign(y - ky || 1) * kr * 1.1 * Math.exp(-d * d) * Math.exp(-(((y - ky) / (kr * 3)) ** 2));
        }
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
    for (const [kx, ky, kr] of knots) {
      for (let k = 4; k > 0; k--) {
        g.fillStyle = `rgba(104,58,24,${0.12 + (4 - k) * 0.1})`;
        g.beginPath();
        g.ellipse(kx, ky, (kr * k) / 3, (kr * k) / 4.6, 0, 0, TAU);
        g.fill();
      }
    }
  });
export const woodMat = () => cachedMat('mv-wood', () => textured(grainTex(), { roughness: 0.56 }));
// 一塊木料：木紋沿著 x，每塊取貼圖不同的位置
export function lumber(w, h, d, r, u0 = 0, scale = 1.6) {
  const g = rbox(w, h, d, r, 1);
  const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getY(i)) > 0.6 ? p.getZ(i) : p.getY(i) + p.getZ(i) * 0.3;
    uv.setXY(i, u0 + p.getX(i) / scale, u0 * 3.7 + side / (scale * 0.32));
  }
  return g;
}
export function buildBoard() {
  const { L, W, T } = BOARD;
  const M = cached('mv-board', (M) => {
    const wood = woodMat();
    const tone = ['#efc88c', '#e2b272', '#f3d09a', '#e6ba7c', '#eec58a'];
    const n = 5, end = 0.13, pw = W / n;
    for (let i = 0; i < n; i++) M.add(wood, lumber(L - end * 2 - 0.008, T, pw - 0.007, 0.009, i * 0.37 + 0.1), tone[i], 0, 0, -W / 2 + pw * (i + 0.5));
    // 兩頭的橫木
    for (const s of [1, -1]) M.add(wood, lumber(W, T + 0.004, end, 0.012, s * 0.2 + 0.5), '#c08a4c', s * (L / 2 - end / 2), 0, 0, 0, Math.PI / 2, 0);
    // 縫隙底下（不要看穿）、底下的橫撐
    M.add('matte', box(L - 0.1, T * 0.5, W - 0.03), '#6d4524', 0, -0.006, 0);
    for (const x of [-0.72, 0, 0.72]) M.add(wood, lumber(W - 0.16, 0.05, 0.1, 0.01, x), '#a87340', x, -T / 2 - 0.024, 0, 0, Math.PI / 2, 0);
    // 螺絲
    for (let i = 0; i < n; i++) for (const x of [-0.72, 0, 0.72]) M.add('metal', cyl(0.011, 0.011, 0.004, 10), '#9aa1ab', x, T / 2 + 0.0005, -W / 2 + pw * (i + 0.5));
    // 鐵角：包住四個角
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const x = sx * (L / 2), z = sz * (W / 2);
      M.add('metal', rbox(0.17, T + 0.016, 0.05, 0.008, 1), '#aab2bd', x - sx * 0.08, 0, z - sz * 0.019);
      M.add('metal', rbox(0.05, T + 0.016, 0.17, 0.008, 1), '#aab2bd', x - sx * 0.019, 0, z - sz * 0.08);
      for (const [a, b] of [[0.13, 0.019], [0.019, 0.13], [0.022, 0.022]]) M.add('metal', cyl(0.009, 0.011, 0.007, 10), '#6d747f', x - sx * a, T / 2 + 0.01, z - sz * b);
    }
  });
  const g = M.group();
  g.add(caster(box(L, T, W)));
  return g;
}

/* ------------------------------------------------------------------ */
/* 紙箱                                                                 */
/* ------------------------------------------------------------------ */
// 圓角方塊的六個面（+x -x +y -y +z -z）各自對應貼圖的哪一格 [u0, v0, u1, v1]
function faceUV(g, cells) {
  const uv = g.attributes.uv, n = uv.count / 6;
  for (let i = 0; i < uv.count; i++) {
    const c = cells[Math.floor(i / n)];
    uv.setXY(i, lerp(c[0], c[2], uv.getX(i)), lerp(c[1], c[3], uv.getY(i)));
  }
  return g;
}
// 四格：左上 搬家公司標誌、右上 小心輕放、左下 書、右下 上蓋
const cartonTex = () =>
  canvasTex('mv-carton', 1024, 1024, (g) => {
    const r = seeded(17);
    g.fillStyle = '#d3a06a';
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(122,78,38,${0.05 + r() * 0.09})` : `rgba(255,232,196,${0.05 + r() * 0.1})`;
      g.fillRect(r() * 1024, r() * 1024, 4 + r() * 16, 1 + r() * 1.6);
    }
    // 瓦楞的淡直紋、每一面四邊暗一點
    for (let x = 0; x < 1024; x += 9) {
      g.fillStyle = 'rgba(110,66,28,0.045)';
      g.fillRect(x, 0, 4, 1024);
    }
    for (const [x, y] of [[0, 0], [512, 0], [0, 512], [512, 512]]) {
      for (let k = 0; k < 7; k++) {
        g.strokeStyle = 'rgba(96,56,22,0.075)';
        g.lineWidth = 8 + k * 7;
        g.strokeRect(x, y, 512, 512);
      }
    }
    const ink = '#7c3f17';
    g.fillStyle = g.strokeStyle = ink;
    g.lineJoin = g.lineCap = 'round';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // 標誌：房子 + 輪子
    g.lineWidth = 20;
    g.beginPath();
    g.moveTo(130, 238);
    g.lineTo(256, 130);
    g.lineTo(382, 238);
    g.stroke();
    g.beginPath();
    g.moveTo(170, 226);
    g.lineTo(170, 318);
    g.lineTo(342, 318);
    g.lineTo(342, 226);
    g.stroke();
    g.fillRect(230, 248, 52, 70);
    for (const x of [204, 308]) {
      g.beginPath();
      g.arc(x, 334, 24, 0, TAU);
      g.fill();
    }
    g.font = `900 74px ${FONT}`;
    g.fillText('MOVING', 256, 420);
    // 小心輕放：酒杯、雨傘、向上
    const frame = (x) => {
      g.lineWidth = 9;
      rrect(g, x, 268, 122, 140, 14);
      g.stroke();
    };
    [548, 707, 866].forEach(frame);
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(580, 294);
    g.quadraticCurveTo(580, 346, 609, 346);
    g.quadraticCurveTo(638, 346, 638, 294);
    g.closePath();
    g.fill();
    g.fillRect(604, 340, 10, 38);
    g.fillRect(586, 376, 46, 11);
    g.beginPath();
    g.arc(768, 340, 42, Math.PI, 0);
    g.fill();
    g.beginPath();
    g.moveTo(768, 336);
    g.lineTo(768, 380);
    g.quadraticCurveTo(768, 392, 754, 388);
    g.stroke();
    for (const x of [904, 950]) {
      g.beginPath();
      g.moveTo(x, 290);
      g.lineTo(x + 20, 322);
      g.lineTo(x - 20, 322);
      g.fill();
      g.fillRect(x - 6, 318, 12, 58);
    }
    g.fillRect(886, 380, 82, 10);
    g.fillStyle = '#e4483c';
    rrect(g, 588, 96, 360, 116, 18);
    g.fill();
    g.fillStyle = '#fff6e6';
    g.font = `900 76px ${FONT}`;
    g.fillText('FRAGILE', 768, 157);
    // 書箱
    g.fillStyle = '#fff3da';
    rrect(g, 76, 620, 360, 190, 14);
    g.fill();
    g.fillStyle = '#2f5fa8';
    g.fillRect(76, 634, 360, 34);
    g.fillStyle = '#2a2a33';
    g.font = `900 100px ${FONT}`;
    g.fillText('BOOKS', 256, 742);
    g.strokeStyle = ink;
    g.lineWidth = 10;
    for (const x of [150, 256, 362]) {
      g.beginPath();
      g.moveTo(x - 34, 868);
      g.lineTo(x, 836);
      g.lineTo(x + 34, 868);
      g.moveTo(x, 840);
      g.lineTo(x, 900);
      g.stroke();
    }
    // 上蓋：中間的接縫
    g.fillStyle = 'rgba(74,40,14,0.75)';
    g.fillRect(512, 764, 512, 7);
  });
const cartonMat = () => cachedMat('mv-carton', () => textured(cartonTex(), { roughness: 0.94 }));
const CELL = { logo: [0.004, 0.504, 0.496, 0.996], care: [0.504, 0.504, 0.996, 0.996], books: [0.004, 0.004, 0.496, 0.496], lid: [0.504, 0.004, 0.996, 0.496], plain: [0.02, 0.43, 0.48, 0.49] };
export function cartonModel(M, w, h, d, o = {}) {
  const a = CELL[o.a || 'logo'], b = CELL[o.b || 'care'];
  M.add(cartonMat(), faceUV(box(w, h, d), [a, a, CELL.lid, CELL.plain, b, b]), o.tint || '#ffffff', 0, h / 2, 0);
  if (o.tape === false) return M;
  const tape = o.tapeCol || '#f3dfb0';
  M.add('gloss', box(w + 0.0036, 0.0025, d * 0.17), tape, 0, h + 0.0008, 0);
  for (const s of [1, -1]) M.add('gloss', box(0.0025, h * 0.27, d * 0.17), tape, s * (w / 2 + 0.0008), h - h * 0.135 + 0.001, 0);
  return M;
}
const BOOKS = ['#d8433f', '#2f6fb3', '#f0b23c', '#3a9273', '#7a55a8', '#ee7f3a', '#28456b'];
// 一本書：書背朝 -x，y 是高度
export function book(M, x, y, z, t, h, d, col, ...rot) {
  M.at([x, y, z, ...rot], () => {
    M.add('satin', rbox(d, h, t, 0.004, 1), col, 0, h / 2, 0);
    M.add('matte', box(d * 0.94, h * 0.965, t * 0.68), '#fbf3df', d * 0.045, h / 2 + 0.0015, 0);
    M.add('matte', box(0.001, h * 0.05, t * 1.01), shade(col, 0.55), -d / 2 - 0.0005, h * 0.8, 0);
    M.add('matte', box(0.001, h * 0.05, t * 1.01), shade(col, 0.55), -d / 2 - 0.0005, h * 0.2, 0);
  });
}
const boxModel = () => cached('mv-c-box', (M) => cartonModel(M, 0.282, 0.26, 0.282));
const heavyModel = () =>
  cached('mv-c-heavy', (M) => {
    const s = 0.29, h = 0.225, t = 0.008;
    // 四面紙板 + 往外翻的蓋子
    for (const [x, z, ry] of [[s / 2, 0, 0], [-s / 2, 0, Math.PI], [0, s / 2, -Math.PI / 2], [0, -s / 2, Math.PI / 2]]) {
      M.at([x, 0, z, 0, ry, 0], () => {
        const c = Math.abs(x) > 0 ? CELL.books : CELL.logo;
        M.add(cartonMat(), faceUV(faceBox(t, h, s, 0.003, 1), [c, CELL.plain, CELL.plain, CELL.plain, CELL.plain, CELL.plain]), '#efd6bb', -t / 2, h / 2, 0);
        M.add(cartonMat(), faceUV(faceBox(0.082, 0.006, s - 0.03, 0.002, 1), [CELL.plain, CELL.plain, CELL.plain, CELL.plain, CELL.plain, CELL.plain]), '#f7e2c8', 0.034, h - 0.018, 0, 0, 0, -0.72);
      });
    }
    M.add('matte', box(s - 0.02, 0.01, s - 0.02), '#8a5c30', 0, 0.02, 0);
    let z = -0.118;
    const r = seeded(9);
    [0.034, 0.028, 0.042, 0.026, 0.036, 0.03, 0.03].forEach((w, i) => {
      book(M, 0.004 - r() * 0.012, 0.04, z + w / 2, w - 0.002, 0.215 + r() * 0.042, 0.2 + r() * 0.03, BOOKS[i], 0, 0, 0);
      z += w;
    });
    // 上面再橫放一本
    M.at([0.03, 0.288, 0.01, 0, 0.5, 0.06], () => {
      M.add('satin', rbox(0.2, 0.028, 0.145, 0.004, 1), '#23a1a6');
      M.add('matte', box(0.19, 0.02, 0.139), '#fbf3df', 0.007, 0, 0.004);
    });
  });

/* ------------------------------------------------------------------ */
/* 足球：真的 12 個五邊形 + 20 個六邊形                                      */
/* ------------------------------------------------------------------ */
const soccerTex = () =>
  canvasTex('mv-soccer', 512, 256, (g, w, h) => {
    const F = (1 + Math.sqrt(5)) / 2;
    const five = [];
    for (const a of [1, -1]) for (const b of [F, -F]) five.push(V(0, a, b), V(a, b, 0), V(b, 0, a));
    five.forEach((v) => v.normalize());
    const six = [];
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
      if (five[i].dot(five[j]) > 0.4 && five[j].dot(five[k]) > 0.4 && five[i].dot(five[k]) > 0.4) six.push(five[i].clone().add(five[j]).add(five[k]).normalize());
    }
    // 每個點都要跟 32 塊皮比一次，所以全部攤平成數字陣列
    const N = new Float64Array(96);
    [...five.map((v) => [v, 2.32744]), ...six.map((v) => [v, 2.26728])].forEach(([v, d], i) => N.set([v.x / d, v.y / d, v.z / d], i * 3));
    const img = g.createImageData(w, h), px = img.data;
    for (let y = 0; y < h; y++) {
      const ph = ((y + 0.5) / h) * Math.PI, sp = Math.sin(ph), cp = Math.cos(ph);
      for (let x = 0; x < w; x++) {
        const th = ((x + 0.5) / w) * TAU, X = -Math.cos(th) * sp, Z = Math.sin(th) * sp;
        let b0 = -9, b1 = -9, id = 0;
        for (let i = 0; i < 96; i += 3) {
          const q = N[i] * X + N[i + 1] * cp + N[i + 2] * Z;
          if (q > b0) {
            b1 = b0;
            b0 = q;
            id = i;
          } else if (q > b1) b1 = q;
        }
        // 縫線 + 每一塊皮的邊緣暗一點（看起來鼓鼓的）
        const e = b0 - b1, seam = smooth(0.004, 0.0095, e), puff = (0.8 + 0.2 * smooth(0.005, 0.06, e)) * seam, k0 = 70 * (1 - seam);
        const q = (y * w + x) * 4, black = id < 36;
        px[q] = k0 + (black ? 38 : 252) * puff;
        px[q + 1] = k0 + (black ? 41 : 251) * puff;
        px[q + 2] = k0 + (black ? 54 : 246) * puff;
        px[q + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
const ballModel = () => cached('mv-c-ball', (M) => M.add(cachedMat('mv-soccer', () => textured(soccerTex(), { roughness: 0.34 })), new THREE.SphereGeometry(0.15, 22, 14)));

/* ------------------------------------------------------------------ */
/* 葉子：中間一條主脈、兩側往下垂，可以有裂口（龜背芋）                           */
/* ------------------------------------------------------------------ */
export function leafGeo(L, W, o = {}) {
  const n = o.n || 11, m = 2;
  const lo = C(o.dark || '#1f6b3a'), hi = C(o.light || '#58b558'), rib = C(o.rib || '#a5d67c');
  const pos = [], col = [], uv = [], idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let w = W * Math.sin(Math.PI * Math.min(1, t ** (o.sharp || 0.62))) ** 0.8;
    const cut = o.split && t > 0.2 && t < 0.88 && i % 3 === 0 ? 0.52 : 1;
    const x = L * (t - 0.35 * (o.droop || 0.4) * t * t), y = L * ((o.lift || 0.25) * t - (o.droop || 0.4) * t * t);
    for (let j = -m; j <= m; j++) {
      const k = j / m, a = Math.abs(k), ww = w * (a > 0.5 ? cut : 1);
      const back = o.split ? -L * 0.14 * a * a * (1 - t) : 0;
      pos.push(x + back, y - ww * a * a * 0.42 + ww * a * 0.16, ww * k);
      uv.push(t, k);
      c.copy(lo).lerp(hi, 0.25 + 0.55 * t + 0.3 * a * (i % 2));
      if (!j) c.lerp(rib, 0.8);
      col.push(c.r, c.g, c.b);
      if (i && j > -m) {
        const q = i * (2 * m + 1) + j + m, r = q - 2 * m - 1;
        idx.push(r - 1, r, q - 1, r, q, q - 1);
      }
    }
  }
  const g = smoothGeo(pos, uv, idx);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/* 盆栽：stem = 每片葉子 [方位, 高度, 往外, 長, 寬, 抬頭角度] */
export function pottedPlant(M, stems, o = {}) {
  const y0 = o.y || 0.19;
  for (const [a, h, out, L, W, tilt] of stems) {
    const cs = Math.cos(a), sn = Math.sin(a);
    const e = [cs * out, y0 + h, sn * out];
    M.add('satin', limb([[cs * 0.018, y0 - 0.01, sn * 0.018], [cs * out * 0.35, y0 + h * 0.62, sn * out * 0.35], e], [0.0065, 0.0055, 0.004], { round: 4, seg: 4 }), '#5c9c4a');
    M.add('leaf', leafGeo(L, W, o), null, new THREE.Matrix4().makeTranslation(...e).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -a, tilt, 'YZX'))));
  }
}
const plantModel = () =>
  cached('mv-c-plant', (M) => {
    // 上釉的陶盆：下半截露出素陶
    M.add('gloss', lathe([[0.096, 0.052], [0.112, 0.16], [0.124, 0.172], [0.129, 0.186], [0.127, 0.204], [0.12, 0.21], [0.112, 0.205], [0.106, 0.18]], 32), (x, y, z, n, o) => o.set('#f3f0e6').lerp(C('#ffffff'), smooth(0.17, 0.2, y)));
    M.add('matte', lathe([[0, 0.012], [0.086, 0.012], [0.088, 0.016], [0.0965, 0.056], [0.0965, 0.056], [0.092, 0.058]], 32), '#cf7446');
    M.add('matte', lathe([[0, 0.002], [0.1, 0], [0.118, 0.012], [0.122, 0.022], [0.116, 0.022], [0.1, 0.012], [0, 0.012]], 30), '#c46a3e');
    // 釉上的波浪
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      M.add('gloss', ball(0.017, 12, 9), '#f2a93b', Math.cos(a) * 0.111, 0.128, Math.sin(a) * 0.111, 0, -a, 0, 0.35, 1, 1);
    }
    M.add('matte', lathe([[0, 0.198], [0.06, 0.196], [0.11, 0.186]], 20), '#4b3021');
    for (let i = 0; i < 12; i++) M.add('matte', ico(0.009, 0), i % 3 ? '#5f3f2b' : '#8a6a4c', Math.cos(i * 2.4) * 0.03 * Math.sqrt(i * 0.9), 0.198, Math.sin(i * 2.4) * 0.03 * Math.sqrt(i * 0.9));
    pottedPlant(M, [
      [0.2, 0.235, 0.055, 0.17, 0.076, 0.35], [1.5, 0.19, 0.075, 0.155, 0.07, 0.15], [2.7, 0.255, 0.05, 0.165, 0.074, 0.45], [3.9, 0.17, 0.08, 0.15, 0.068, 0.05], [5.1, 0.215, 0.07, 0.16, 0.072, 0.25],
      [0.95, 0.11, 0.08, 0.125, 0.056, -0.1], [3.3, 0.1, 0.085, 0.12, 0.055, -0.15], [4.6, 0.09, 0.08, 0.115, 0.052, -0.15], [2.1, 0.12, 0.085, 0.12, 0.055, -0.1], [5.85, 0.1, 0.085, 0.12, 0.054, -0.1], [1.1, 0.31, 0.02, 0.12, 0.05, 0.9],
    ], { split: true, droop: 0.55, lift: 0.3, dark: '#1b6a3c', light: '#4fb257' });
  });

/* ---- 立燈 ---- */
const lampModel = () =>
  cached('mv-c-lamp', (M) => {
    const brass = '#e3b04b';
    M.add('satin', lathe([[0, 0], [0.128, 0], [0.133, 0.008], [0.131, 0.02], [0.118, 0.03], [0.06, 0.034], [0.03, 0.04], [0.02, 0.05]], 34), '#5b3423');
    M.add('metal', lathe([[0.034, 0.036], [0.034, 0.044], [0.018, 0.052], [0.012, 0.07], [0.0105, 0.3], [0.018, 0.31], [0.021, 0.325], [0.018, 0.34], [0.0105, 0.35], [0.0105, 0.6], [0.02, 0.612], [0.026, 0.63], [0.02, 0.648], [0.0135, 0.66], [0.0135, 0.7], [0.03, 0.704], [0.03, 0.735], [0.012, 0.74]], 18), brass);
    // 燈罩的支架、頂端的小球、拉繩
    M.add('metal', cyl(0.004, 0.004, 0.18, 6), brass, 0, 0.815, 0);
    for (let k = 0; k < 3; k++) M.add('metal', pipe([[0, 0.878, 0], [Math.cos(k * 2.09) * 0.081, 0.878, Math.sin(k * 2.09) * 0.081]], 0.0028, 1, 5), brass);
    M.add('metal', lathe([[0.004, 0.876], [0.012, 0.885], [0.0135, 0.893], [0.01, 0.902], [0, 0.905]], 12), brass);
    for (let k = 0; k < 9; k++) M.add('metal', ball(0.0042, 6, 5), brass, 0.05, 0.695 - k * 0.0125, 0.03);
    M.add('gloss', ball(0.0095, 10, 8), '#d8433f', 0.05, 0.575, 0.03, 0, 0, 0, 1, 1.4, 1);
    // 燈罩上下的滾邊
    M.add('matte', ring(0.1375, 0.0055, 7, 40).rotateX(Math.PI / 2), '#d0603f', 0, 0.688, 0);
    M.add('matte', ring(0.0825, 0.005, 7, 34).rotateX(Math.PI / 2), '#d0603f', 0, 0.878, 0);
    // 底座旁邊捲起來的電線
    M.add('gloss', pipe(Array.from({ length: 15 }, (_, i) => [Math.cos(i * 0.85) * (0.052 + (i % 3) * 0.004), 0.043 + i * 0.0012, Math.sin(i * 0.85) * (0.052 + (i % 3) * 0.004)]), 0.0042, 5, 6), '#33302f');
  });
const shadeGeo = () =>
  cached('mv-c-shade', (M) => {
    // 打摺的布燈罩
    const N = 40, pos = [], uv = [], idx = [];
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= N; i++) {
      const v = j / 2, a = (i / N) * TAU, r = lerp(0.137, 0.082, v) - 0.004 * Math.sin(v * Math.PI) + (i % 2 ? 0.0022 : -0.0022);
      pos.push(Math.cos(a) * r, lerp(0.688, 0.878, v), Math.sin(a) * r);
      uv.push(i / N, v);
      if (i && j) {
        const q = j * (N + 1) + i, w = q - N - 1;
        idx.push(w - 1, q - 1, w, q - 1, q, w);
      }
    }
    M.add('matte', smoothGeo(pos, uv, idx, N + 1), grad(0.688, 0.878, '#fff0c4', '#ffe09a'));
  });

/* ---- 青花瓷花瓶 ---- */
const vaseR = curve([[0, 0.052], [0.012, 0.058], [0.05, 0.07], [0.13, 0.103], [0.2, 0.116], [0.265, 0.103], [0.325, 0.066], [0.37, 0.046], [0.41, 0.05], [0.44, 0.068], [0.45, 0.072]]);
const vaseTex = () =>
  canvasTex('mv-vase', 1024, 1024, (g, w, h) => {
    const blue = '#2352a8', mid = '#4f82cf';
    g.fillStyle = '#fbfcff';
    g.fillRect(0, 0, w, h);
    const Y = (y) => h - (y / 0.45) * h;
    const band = (y0, y1, c) => {
      g.fillStyle = c;
      g.fillRect(0, Y(y1), w, Y(y0) - Y(y1));
    };
    band(0.012, 0.03, blue);
    band(0.036, 0.04, blue);
    band(0.352, 0.358, blue);
    band(0.366, 0.385, blue);
    band(0.43, 0.45, blue);
    // 底部的蓮瓣、頸部的雲紋
    for (let i = 0; i < 16; i++) {
      const x = (i + 0.5) * (w / 16);
      g.fillStyle = mid;
      g.beginPath();
      g.moveTo(x - 28, Y(0.045));
      g.quadraticCurveTo(x - 30, Y(0.085), x, Y(0.105));
      g.quadraticCurveTo(x + 30, Y(0.085), x + 28, Y(0.045));
      g.fill();
      g.fillStyle = '#fbfcff';
      g.beginPath();
      g.ellipse(x, Y(0.066), 11, 26, 0, 0, TAU);
      g.fill();
      g.strokeStyle = blue;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(x, Y(0.325), 20, Math.PI, 0);
      g.stroke();
    }
    // 中間的牡丹 + 捲草
    const bloom = (x, y, s) => {
      for (let ringN = 0; ringN < 3; ringN++) {
        const n = 8 - ringN * 2, r = s * (1 - ringN * 0.32);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + ringN * 0.4;
          g.fillStyle = [blue, mid, '#a9c6f0'][ringN];
          g.beginPath();
          g.ellipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.46, r * 0.36, a, 0, TAU);
          g.fill();
        }
      }
      g.fillStyle = '#f0b84a';
      g.beginPath();
      g.arc(x, y, s * 0.2, 0, TAU);
      g.fill();
    };
    g.strokeStyle = blue;
    g.lineWidth = 9;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = Y(0.205) + Math.sin((x / w) * TAU * 4) * 96;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    for (let i = 0; i < 32; i++) {
      const x = (i + 0.5) * (w / 32), p = Math.sin((x / w) * TAU * 4), y = Y(0.205) + p * 96;
      g.fillStyle = i % 2 ? blue : mid;
      g.beginPath();
      g.ellipse(x, y + (i % 2 ? -34 : 34), 27, 12, i % 2 ? -0.9 : 0.9, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 4; i++) bloom((i + 0.5) * (w / 4) - w / 16, Y(0.205) + 62, 74);
    for (let i = 0; i < 4; i++) bloom((i + 1) * (w / 4) - w / 16, Y(0.205) - 62, 58);
  });
const vaseModel = () =>
  cached('mv-c-vase', (M) => {
    const N = 16, R = 20, pos = [], uv = [], idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= R; i++) {
      const y = (j / N) * 0.45, a = (i / R) * TAU, r = vaseR(y);
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(i / R, j / N);
      if (i && j) {
        const q = j * (R + 1) + i, w = q - R - 1;
        idx.push(w - 1, q - 1, w, q - 1, q, w);
      }
    }
    M.add(cachedMat('mv-vase', () => textured(vaseTex(), { roughness: 0.1 })), smoothGeo(pos, uv, idx, R + 1));
    // 瓶口、裡面、瓶底
    M.add('gloss', lathe([[0.072, 0.448], [0.0735, 0.453], [0.069, 0.456], [0.064, 0.45], [0.044, 0.41], [0.04, 0.37], [0.06, 0.32]], 36), '#e7edf8');
    M.add('metal', ring(0.0725, 0.0032, 7, 40).rotateX(Math.PI / 2), '#e8bb52', 0, 0.4535, 0);
    M.add('gloss', lathe([[0, 0.0005], [0.053, 0]], 24).rotateX(0), '#dfe5ef');
  });

/* ---- 盤子 ---- */
const plateModel = () =>
  cached('mv-c-plate', (M) => {
    const w = '#ffffff', b = '#2f6fc0', prof = [[0.078, -0.007], [0.084, -0.0085], [0.088, -0.006], [0.125, 0.004], [0.152, 0.0115], [0.1545, 0.0135], [0.152, 0.015]];
    M.add('gloss', lathe([[0, -0.006], ...prof], 40), '#eef1f7');
    const bands = [[0.152, 0.015, b], [0.143, 0.0125, b], [0.143, 0.0125, w], [0.137, 0.0108, w], [0.137, 0.0108, b], [0.134, 0.01, b], [0.134, 0.01, w], [0.112, 0.0045, w], [0.1, -0.0008, w], [0.092, -0.0025, w], [0, -0.003, w]];
    for (let i = 0; i < bands.length - 1; i++) if (bands[i][0] !== bands[i + 1][0]) M.add('gloss', lathe([[bands[i][0], bands[i][1]], [bands[i + 1][0], bands[i + 1][1]]], 40), bands[i][2]);
    // 盤心的小花
    for (let k = 0; k < 6; k++) M.add('gloss', new THREE.CircleGeometry(0.012, 10).rotateX(-Math.PI / 2), b, Math.cos((k / 6) * TAU) * 0.024, -0.0018, Math.sin((k / 6) * TAU) * 0.024, 0, -(k / 6) * TAU, 0, 1.3, 1, 0.75);
    M.add('gloss', new THREE.CircleGeometry(0.01, 12).rotateX(-Math.PI / 2), '#f0b84a', 0, -0.0014, 0);
  });

/* ---- 魚缸 ---- */
const BOWL = { R: 0.158, cy: 0.146, top: 0.262 };
const bowlR = (y, k = 0) => Math.sqrt(Math.max(0, (BOWL.R - k) ** 2 - (y - BOWL.cy) ** 2));
const bowlModel = () =>
  cached('mv-c-bowl', (M) => {
    const pts = [[0, 0.004], [0.066, 0.004]];
    for (let i = 0; i <= 18; i++) {
      const y = lerp(0.008, BOWL.top, i / 18);
      pts.push([bowlR(y), y]);
    }
    const tr = bowlR(BOWL.top);
    pts.push([tr + 0.004, BOWL.top + 0.012]);
    M.add('glass', lathe(pts, 40), '#d5f1ff');
    // 杯口（亮亮的厚玻璃）、底座
    M.add('gloss', ring(tr + 0.006, 0.0062, 9, 44).rotateX(Math.PI / 2), '#e8f8ff', 0, BOWL.top + 0.013, 0);
    M.add('gloss', lathe([[0, 0], [0.068, 0], [0.072, 0.005], [0.066, 0.01], [0, 0.01]], 30), '#cfeaf6');
    // 高光
    M.add('glow', limb([-0.5, -0.2, 0.1, 0.4].map((k) => [Math.cos(0.8) * Math.cos(k) * (BOWL.R + 0.001), BOWL.cy + 0.02 + Math.sin(k) * BOWL.R * 0.85, Math.sin(0.8) * Math.cos(k) * (BOWL.R + 0.001)]), [0.002, 0.006, 0.0065, 0.002], { round: 7, seg: 12, flat: [1, 0.25], up: [0.7, 0, 0.7] }), '#ffffff');
    // 彩色石頭、水草、小城堡
    const cols = ['#ff7b9c', '#ffd166', '#5cc8ff', '#ffffff', '#9b7bff', '#ff9f5a'], r = seeded(5);
    for (let i = 0; i < 46; i++) {
      const a = r() * TAU, y = 0.016 + r() * 0.024, d = Math.sqrt(r()) * (bowlR(y, 0.014) - 0.002);
      M.add('gloss', ico(0.012 + r() * 0.005, 0), cols[Math.floor(r() * 6)], Math.cos(a) * d, y, Math.sin(a) * d);
    }
    for (let k = 0; k < 4; k++) {
      const x = -0.05 + (k % 2) * 0.018, z = -0.045 - k * 0.012, h = 0.1 - k * 0.012;
      M.add('leaf', limb([[x, 0.03, z], [x + 0.014, 0.03 + h * 0.4, z + 0.006], [x - 0.01, 0.03 + h * 0.75, z - 0.004], [x + 0.008, 0.03 + h, z]], [0.007, 0.009, 0.007, 0.002], { round: 6, flat: [1, 0.3] }), k % 2 ? '#35b06a' : '#7ed957');
    }
    M.at([0.048, 0.036, -0.05, 0, 0.6, 0], () => {
      const st = '#c8b6ff', dk = '#a48fe8';
      M.add('satin', rbox(0.05, 0.04, 0.03, 0.004, 1), st, 0, 0.02, 0);
      M.add('matte', rbox(0.014, 0.022, 0.004, 0.002, 1), '#4a3b7c', 0, 0.012, 0.015);
      for (const s of [1, -1]) {
        M.add('satin', cyl(0.0105, 0.0115, 0.058, 12), dk, s * 0.026, 0.029, 0);
        M.add('satin', new THREE.ConeGeometry(0.0145, 0.022, 12), '#ff6f91', s * 0.026, 0.069, 0);
      }
    });
  });
const fishModel = () =>
  cached('mv-c-goldfish', (M) => {
    const body = (x, y, z, n, o) => o.set('#ff7a1c').lerp(C('#ffd9a0'), smooth(0.0, -0.02, y)).lerp(C('#ff4f18'), smooth(0.008, 0.026, y) * 0.8);
    M.add('gloss', limb([[-0.045, 0.002, 0], [-0.016, 0.003, 0], [0.018, 0.001, 0], [0.044, -0.001, 0]], [0.007, 0.026, 0.028, 0.012], { round: 16, seg: 16, flat: [0.72, 1], up: [0, 1, 0] }), body);
    const fin = (pts, c0, c1, ...tr) => {
      const g = new THREE.ShapeGeometry(new THREE.Shape(new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y, 0)), true).getPoints(26).map((p) => new THREE.Vector2(p.x, p.y))));
      M.add('leaf', g, grad(-0.02, 0.03, c0, c1), ...tr);
    };
    fin([[0, 0], [-0.03, 0.03], [-0.06, 0.034], [-0.046, 0.002], [-0.062, -0.03], [-0.03, -0.024]], '#ff5a1c', '#ffb45a', -0.04, 0.002, 0);
    fin([[0.018, 0], [0.008, 0.026], [-0.022, 0.03], [-0.026, 0.004]], '#ff5a1c', '#ffb45a', 0, 0.02, 0);
    for (const s of [1, -1]) {
      fin([[0, 0], [-0.026, 0.006], [-0.032, -0.016], [-0.008, -0.012]], '#ff7a2c', '#ffc06a', 0.012, -0.008, s * 0.019, s * 0.7, 0, 0);
      M.add('gloss', ball(0.0085, 12, 9), '#ffffff', 0.032, 0.008, s * 0.0135);
      M.add('gloss', ball(0.0052, 10, 8), '#1c1a22', 0.0355, 0.0085, s * 0.018);
    }
  });

/* ------------------------------------------------------------------ */
/* 貓：坐著、走路兩種姿勢                                                  */
/* ------------------------------------------------------------------ */
const FUR = '#f3a24a', STRIPE = '#cf6f27', CREAM = '#fff1da';
const tabby = (f, k0, belly) => (x, y, z, n, o) => {
  o.set(FUR);
  o.lerp(C(STRIPE), smooth(0.25, 0.6, Math.sin(f(x, y, z))) * k0);
  if (belly) o.lerp(C(CREAM), belly(x, y, z, n));
};
const catHead = () =>
  cached('mv-cat-head', (M) => {
    // 頭心在原點，臉朝 +x
    M.add('matte', new THREE.SphereGeometry(0.066, 16, 11), (x, y, z, n, o) => {
      o.set(FUR);
      if (y > 0.022 && x > -0.02) o.lerp(C(STRIPE), smooth(0.3, 0.7, Math.cos(z * 210)) * smooth(0.03, 0.012, Math.abs(z)));
      if (x < 0.02) o.lerp(C(STRIPE), smooth(0.2, 0.7, Math.sin(y * 150 + 1)) * 0.8);
      o.lerp(C(CREAM), smooth(0.004, -0.016, y) * smooth(0.0, 0.03, x));
    }, 0, 0, 0, 0, 0, 0, 0.93, 0.9, 1.1);
    for (const s of [1, -1]) {
      M.add('matte', ball(0.024, 14, 10), CREAM, 0.052, -0.02, s * 0.0135, 0, 0, 0, 0.8, 0.78, 1);
      // 耳朵：外側毛色、內側粉紅
      M.at([-0.004, 0.046, s * 0.043, s * 0.32, 0, 0.06], () => {
        M.add('matte', limb([[0, -0.01, 0], [0, 0.022, 0], [0, 0.046, 0]], [0.027, 0.018, 0.003], { round: 12, seg: 8, flat: [1, 0.5], up: [1, 0, 0] }), grad(0, 0.046, FUR, STRIPE));
        M.add('matte', limb([[0.011, -0.006, 0], [0.0085, 0.02, 0], [0.002, 0.037, 0]], [0.0175, 0.011, 0.002], { round: 10, seg: 8, flat: [1, 0.35], up: [1, 0, 0] }), '#ffb3ae');
      });
      // 眼睛
      M.add('gloss', ball(0.0155, 16, 12), '#a6e05a', 0.0515, 0.013, s * 0.0285, 0, -s * 0.42, 0, 0.55, 1.12, 1);
      M.add('gloss', ball(0.0095, 12, 9), '#17181c', 0.0575, 0.013, s * 0.0305, 0, -s * 0.42, 0, 0.5, 1.45, 0.72);
      M.add('glow', ball(0.0032, 8, 6), '#ffffff', 0.0622, 0.0185, s * 0.0305 + 0.002);
      for (const k of [-1, 0, 1]) M.add('matte', pipe([[0.06, -0.02 + k * 0.004, s * 0.022], [0.055, -0.018 + k * 0.011, s * 0.075]], 0.0009, 1, 4), '#fffaf0');
    }
    M.add('gloss', ball(0.0075, 10, 8), '#f0787f', 0.0705, -0.009, 0, 0, 0, 0, 0.8, 0.75, 1.2);
    M.add('matte', pipe([[0.071, -0.029, -0.012], [0.0735, -0.0325, -0.005], [0.073, -0.026, 0], [0.0735, -0.0325, 0.005], [0.071, -0.029, 0.012]], 0.0015, 4, 5), '#8a4634');
  });
const collar = (M, x, y, r, rz) =>
  M.at([x, y, 0, 0, 0, rz], () => {
    M.add('satin', ring(r, 0.0062, 8, 28).rotateX(Math.PI / 2), '#e0353f');
    M.add('metal', ball(0.0115, 12, 9), '#f4c64e', r + 0.004, -0.009, 0);
  });
const paw = (M, x, z, y0 = 0.012) => M.add('matte', ball(0.0175, 12, 9), CREAM, x + 0.005, y0, z, 0, 0, 0, 1.25, 0.72, 1);
const catSit = () =>
  cached('mv-cat-sit', (M) => {
    M.add('matte', limb([[-0.05, 0.062, 0], [-0.032, 0.115, 0], [0.004, 0.17, 0], [0.022, 0.2, 0]], [0.066, 0.068, 0.05, 0.038], { round: 22, seg: 20, flat: [1.02, 1], up: [1, 0, 0] }), tabby((x, y) => y * 150 - x * 60, 0.9, (x, y, z, n) => smooth(0.35, 0.75, n.x) * smooth(0.06, 0.1, y)));
    for (const s of [1, -1]) {
      M.add('matte', ball(0.047, 18, 13), tabby((x, y) => x * 130 + y * 90, 0.75), -0.03, 0.045, s * 0.043, 0, 0, 0.35, 1.2, 1, 0.72);
      paw(M, 0.012, s * 0.056);
      M.add('matte', limb([[0.022, 0.135, s * 0.024], [0.044, 0.07, s * 0.025], [0.05, 0.016, s * 0.025]], [0.025, 0.0165, 0.0145], { round: 12, seg: 10 }), (x, y, z, n, o) => o.set(FUR).lerp(C(CREAM), smooth(0.045, 0.03, y)).lerp(C(STRIPE), y > 0.055 ? smooth(0.4, 0.8, Math.sin(y * 210)) * 0.7 : 0));
      paw(M, 0.054, s * 0.025);
    }
    collar(M, 0.018, 0.187, 0.041, -0.25);
  });
const catTailSit = () =>
  cached('mv-cat-tail-sit', (M) => M.add('matte', limb([[-0.095, 0.022, 0], [-0.105, 0.02, 0.055], [-0.05, 0.018, 0.1], [0.025, 0.018, 0.098], [0.06, 0.024, 0.075]], [0.019, 0.018, 0.017, 0.0155, 0.011], { round: 12, seg: 28 }), tabby((x, y, z) => x * 130 + z * 60, 0.95, (x, y, z) => smooth(0.045, 0.055, x))));
const catBody = () =>
  cached('mv-cat-body', (M) => {
    M.add('matte', limb([[-0.105, 0.148, 0], [-0.045, 0.158, 0], [0.03, 0.15, 0], [0.09, 0.166, 0]], [0.046, 0.053, 0.05, 0.043], { round: 20, seg: 22, flat: [0.92, 1], up: [0, 1, 0] }), tabby((x) => x * 170, 0.9, (x, y, z, n) => smooth(-0.35, -0.75, n.y)));
    M.add('matte', limb([[0.075, 0.165, 0], [0.118, 0.205, 0]], [0.04, 0.036], { round: 16, seg: 6 }), tabby((x, y) => x * 170 + y * 50, 0.7, (x, y, z, n) => smooth(0.2, 0.6, n.x - n.y)));
    collar(M, 0.108, 0.196, 0.041, -0.75);
  });
const catLeg = () =>
  cached('mv-cat-leg', (M) => {
    // 掛在髖部（原點），往下到地面
    M.add('matte', limb([[0, 0, 0], [0.004, -0.05, 0], [0, -0.098, 0]], [0.026, 0.0175, 0.0145], { round: 12, seg: 10 }), (x, y, z, n, o) => o.set(FUR).lerp(C(CREAM), smooth(-0.075, -0.085, y)).lerp(C(STRIPE), y < -0.02 && y > -0.07 ? smooth(0.3, 0.8, Math.sin(y * 230)) * 0.7 : 0));
    M.add('matte', ball(0.0175, 12, 9), CREAM, 0.006, -0.101, 0, 0, 0, 0, 1.25, 0.72, 1);
  });
const catTail = () => cached('mv-cat-tail', (M) => M.add('matte', limb([[0, 0, 0], [-0.045, 0.02, 0], [-0.07, 0.075, 0], [-0.052, 0.13, 0], [-0.078, 0.172, 0]], [0.017, 0.0165, 0.0155, 0.0145, 0.01], { round: 12, seg: 28 }), tabby((x, y) => y * 150 - x * 40, 0.95)));

function buildCat() {
  const cat = new THREE.Group();
  const sit = new THREE.Group(), walk = new THREE.Group();
  cat.add(sit, walk);
  // 坐著
  sit.add(catSit().group());
  const sitTail = catTailSit().group();
  sit.add(sitTail);
  const sitHead = catHead().group();
  sitHead.position.set(0.034, 0.243, 0);
  sit.add(sitHead);
  // 走路
  walk.add(catBody().group());
  const wHead = catHead().group();
  wHead.position.set(0.138, 0.243, 0);
  wHead.rotation.z = -0.06;
  walk.add(wHead);
  const legs = [[0.078, 0.03], [0.078, -0.03], [-0.088, 0.032], [-0.088, -0.032]].map(([x, z]) => {
    const l = catLeg().group();
    l.position.set(x, 0.112, z);
    walk.add(l);
    return l;
  });
  const tail = catTail().group();
  tail.position.set(-0.135, 0.165, 0);
  walk.add(tail);
  return {
    obj: cat,
    // moving 走路速度 0~1；scared 害怕 0~1
    pose(t, moving, scared) {
      const sitting = !moving && scared <= 0.5;
      sit.visible = sitting;
      walk.visible = !sitting;
      cat.scale.y = scared > 0.5 ? 0.78 : 1;
      sitHead.rotation.set(Math.sin(t * 0.9) * 0.12, Math.sin(t * 0.55) * 0.55, 0);
      sitTail.position.y = Math.max(0, Math.sin(t * 2.2)) * 0.006;
      legs.forEach((l, k) => (l.rotation.z = moving ? Math.sin(t * (10 + moving * 8) + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.6 : scared > 0.5 ? (k < 2 ? 0.35 : -0.35) : 0));
      // 害怕時尾巴炸毛
      const puff = scared > 0.5 ? 2.1 : 1;
      tail.scale.set(puff > 1 ? 1.5 : 1, 1, puff);
      tail.rotation.z = scared > 0.5 ? 0.25 : Math.sin(t * 3) * 0.16;
      wHead.position.y = scared > 0.5 ? 0.215 : 0.243 + (moving ? Math.sin(t * 20) * 0.004 : 0);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 貨物                                                                 */
/* ------------------------------------------------------------------ */
export function buildCargo(k) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); // 倒下、滾動時轉這個
  g.add(inner);
  const parts = { obj: g, inner };
  if (k === 'box') inner.add(boxModel().group());
  else if (k === 'heavy') inner.add(heavyModel().group());
  else if (k === 'ball') {
    parts.ball = ballModel().group();
    parts.ball.position.y = 0.15;
    inner.add(parts.ball);
  } else if (k === 'plant') {
    parts.lie = 0.13;
    inner.add(plantModel().group());
  } else if (k === 'lamp') {
    parts.lie = 0.14;
    inner.add(lampModel().group());
    const shadeMesh = new THREE.Mesh(shadeGeo().geos()[0][1], new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffc861, emissiveIntensity: 0.6, side: THREE.DoubleSide }));
    shadeMesh.castShadow = true;
    inner.add(shadeMesh);
    parts.shade = shadeMesh;
  } else if (k === 'vase') {
    parts.lie = 0.12;
    inner.add(vaseModel().group());
  } else if (k === 'fish') {
    inner.add(bowlModel().group());
    // 水：跟著魚缸的弧度，水面是平的，會變少
    const N = 5, R = 18;
    const pos = new Float32Array(((N + 1) * (R + 1) + R + 1) * 3), idx = [];
    for (let j = 1; j <= N + 1; j++) for (let i = 1; i <= R; i++) {
      const q = j * (R + 1) + i, w = q - R - 1;
      if (j <= N) idx.push(w - 1, q - 1, w, q - 1, q, w);
      else idx.push(w - 1, q, w); // 水面
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    wg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    wg.setIndex(idx);
    const water = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: 0x4db8f5, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }));
    water.renderOrder = 2;
    inner.add(water);
    let shown = -1;
    parts.setWater = (w) => {
      if (Math.abs(w - shown) < 0.004) return;
      shown = w;
      const y0 = 0.01, y1 = lerp(0.02, 0.225, w);
      for (let j = 0; j <= N + 1; j++) for (let i = 0; i <= R; i++) {
        const y = lerp(y0, y1, Math.min(1, j / N)), a = (i / R) * TAU, r = j > N ? 0 : bowlR(y, 0.005), q = (j * (R + 1) + i) * 3;
        pos[q] = Math.cos(a) * r;
        pos[q + 1] = y;
        pos[q + 2] = Math.sin(a) * r;
      }
      wg.attributes.position.needsUpdate = true;
      wg.computeVertexNormals();
      wg.computeBoundingSphere();
    };
    parts.setWater(1);
    parts.fish = fishModel().group();
    parts.fish.position.y = 0.15;
    inner.add(parts.fish);
  } else if (k === 'plates') {
    parts.plates = [];
    for (let i = 0; i < 6; i++) {
      const p = plateModel().group();
      p.position.y = 0.0095 + i * 0.0215;
      p.rotation.y = i * 0.7;
      inner.add(p);
      parts.plates.push(p);
    }
  } else if (k === 'cat') {
    parts.cat = buildCat();
    parts.cat.pose(0, 0, 0);
    inner.add(parts.cat.obj);
  }
  // 影子的替身
  const [sr, sh] = { box: [0, 0.26], heavy: [0, 0.26], ball: [0.15, 0], plant: [0.13, 0.42], lamp: [0.1, 0.86], vase: [0.1, 0.44], fish: [0.15, 0.26], plates: [0.15, 0.13], cat: [0.085, 0.26] }[k];
  const s = caster(k === 'ball' ? ball(sr) : sr ? cyl(k === 'lamp' ? 0.08 : sr, sr, sh, 9) : box(0.28, sh, 0.28));
  s.position.y = k === 'ball' ? 0.15 : sh / 2;
  inner.add(s);
  parts.caster = s;
  return parts;
}
