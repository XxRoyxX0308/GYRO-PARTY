/* 打鐵舖 — Canvas 畫圖（全部程式畫，不用圖檔）
 *
 * 座標：虛擬畫面 1600 × 900，地板在 y = 640。主畫面用一個縮放把它放到螢幕上。
 * 靜態的東西（牆、爐子、窗外、架子）先畫在一張離屏畫布上；人物、作品、火光每一格重畫。
 */

export const VW = 1600;
export const VH = 900;
export const FLOOR = 640;
export const ANVIL = { x: 780, top: 548 };
export const MOUTH = { x: 212, y: 528 }; // 爐口
export const BARREL = { x: 1182, top: 552 };
export const WINDOW = { x0: 1262, y0: 150, y1: 560 };
export const COUNTER_Y = 560;
export const CUST_X = 1405;
export const MASTER = { x: 780, y: 618, sc: 1.08 };
// 四個打鐵的位置（P1 前左、P2 前右、P3 後左、P4 後右）
export const SPOTS = [
  { x: 588, y: 656, dir: 1, sc: 1, tx: 742, ty: 541 },
  { x: 975, y: 656, dir: -1, sc: 1, tx: 818, ty: 541 },
  { x: 500, y: 626, dir: 1, sc: 0.88, tx: 762, ty: 539 },
  { x: 1062, y: 626, dir: -1, sc: 0.88, tx: 800, ty: 539 },
];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function circle(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
}
function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shade(hex, k) {
  // k < 0 變暗、k > 0 變亮
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  if (k < 0) {
    r *= 1 + k;
    gg *= 1 + k;
    b *= 1 + k;
  } else {
    r += (255 - r) * k;
    gg += (255 - gg) * k;
    b += (255 - b) * k;
  }
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}

/* ------------------------------------------------------------------ */
/* 作品的外形：每件都重新取樣成同樣點數，才能從鐵條慢慢「變形」成成品        */
/* ------------------------------------------------------------------ */
const NPTS = 90;
function arc(cx, cy, r, a0, a1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
const RAW = {
  bar: [[-82, -15], [82, -15], [82, 15], [-82, 15]],
  shoe: [...arc(0, 8, 60, 130, 410, 18), ...arc(0, 8, 37, 410, 130, 14)], // ∩ 形，開口朝下
  knife: [[-96, -38], [50, -38], [58, -30], [58, -8], [100, -6], [100, 6], [58, 8], [58, 36], [-80, 40], [-96, 30]],
  hoe: [[-100, -50], [-72, -50], [-62, -10], [60, -8], [72, -16], [94, -16], [94, 16], [72, 16], [60, 8], [-62, 10], [-72, 50], [-100, 50], [-106, 0]],
  sickle: [...arc(0, 30, 86, 190, 350, 18), ...arc(12, 42, 70, 350, 200, 16), [-62, 30], [-116, 30], [-116, 20], [-88, 20]],
  axe: [[-92, -56], [-80, -52], [-40, -22], [40, -22], [50, -27], [50, 27], [40, 22], [-40, 22], [-80, 52], [-92, 56], [-101, 30], [-105, 0], [-101, -30]],
  pick: (() => {
    const top = [];
    const bot = [];
    for (let i = 0; i <= 20; i++) {
      const x = -112 + (224 * i) / 20;
      top.push([x, 22 - 52 * (1 - (x / 112) ** 2) - (Math.abs(x) < 18 ? 10 : 0)]);
    }
    for (let i = 20; i >= 0; i--) {
      const x = -100 + (200 * i) / 20;
      bot.push([x, 26 - 30 * (1 - (x / 100) ** 2) + (Math.abs(x) < 18 ? 14 : 0)]);
    }
    return [[-118, 26], ...top, [118, 26], ...bot];
  })(),
  spear: [[-132, 0], [-100, -14], [-70, -24], [-45, -20], [-25, -8], [50, -9], [50, 9], [-25, 8], [-45, 20], [-70, 24], [-100, 14]],
  sword: [[-138, 0], [-116, -12], [40, -12], [40, -38], [54, -38], [54, -7], [72, -7], [72, 7], [54, 7], [54, 38], [40, 38], [40, 12], [-116, 12]],
  great: [[-172, 0], [-146, -19], [52, -19], [52, -52], [70, -52], [70, -10], [92, -10], [92, 10], [70, 10], [70, 52], [52, 52], [52, 19], [-146, 19]],
};
function resample(poly) {
  // 順時針、從最左邊的點開始，沿著周長平均取 NPTS 點
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    area += x1 * y2 - x2 * y1;
  }
  let p = area < 0 ? poly.slice().reverse() : poly.slice();
  let si = 0;
  for (let i = 1; i < p.length; i++) if (p[i][0] < p[si][0] - 1e-6 || (Math.abs(p[i][0] - p[si][0]) < 1e-6 && p[i][1] < p[si][1])) si = i;
  p = p.slice(si).concat(p.slice(0, si));
  const segs = [];
  let tot = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, l, s: tot });
    tot += l;
  }
  const out = [];
  let k = 0;
  for (let i = 0; i < NPTS; i++) {
    const d = (tot * i) / NPTS;
    while (k < segs.length - 1 && segs[k].s + segs[k].l < d) k++;
    const sg = segs[k];
    const u = sg.l ? (d - sg.s) / sg.l : 0;
    out.push([lerp(sg.a[0], sg.b[0], u), lerp(sg.a[1], sg.b[1], u)]);
  }
  return out;
}
const SHAPES = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, resample(v)]));
// 成品的木柄、握把（相對於作品中心）
const HANDLE = {
  knife: (g) => woodBar(g, 100, -11, 66, 22, 6, true),
  hoe: (g) => woodBar(g, 94, -8, 92, 16, 4),
  sickle: (g) => woodBar(g, -178, 17, 62, 16, 6),
  axe: (g) => woodBar(g, -2, 22, 26, 120, 8, false, true),
  pick: (g) => woodBar(g, -11, 22, 22, 128, 8, false, true),
  spear: (g) => woodBar(g, 50, -7, 150, 14, 5),
  sword: (g) => grip(g, 72, 52, 9, 12),
  great: (g) => grip(g, 92, 64, 11, 15),
};
function woodBar(g, x, y, w, h, r, rivets, vertical) {
  const gr = vertical ? g.createLinearGradient(x, 0, x + w, 0) : g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, '#a4703f');
  gr.addColorStop(0.5, '#7b4c26');
  gr.addColorStop(1, '#5a361a');
  g.fillStyle = gr;
  rr(g, x, y, w, h, r);
  g.fill();
  g.strokeStyle = 'rgba(40,20,8,0.6)';
  g.lineWidth = 2;
  g.stroke();
  if (rivets) {
    g.fillStyle = '#d9dde3';
    for (const k of [0.3, 0.7]) {
      circle(g, x + w * k, y + h / 2, 3.2);
      g.fill();
    }
  }
}
function grip(g, x, len, h, pr) {
  g.fillStyle = '#4a2c1a';
  rr(g, x, -h, len, h * 2, 4);
  g.fill();
  g.strokeStyle = '#2c180c';
  g.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    g.beginPath();
    g.moveTo(x + (len * i) / 6, -h);
    g.lineTo(x + (len * i) / 6 - 6, h);
    g.stroke();
  }
  const gr = g.createRadialGradient(x + len + pr * 0.6 - 4, -4, 2, x + len + pr * 0.6, 0, pr);
  gr.addColorStop(0, '#fff3c0');
  gr.addColorStop(1, '#b8892f');
  g.fillStyle = gr;
  circle(g, x + len + pr * 0.6, 0, pr);
  g.fill();
}

function piecePath(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}
export function morphPoints(id, p) {
  const a = SHAPES.bar, b = SHAPES[id] || SHAPES.bar;
  const k = ease(clamp(p, 0, 1));
  return a.map((pa, i) => [lerp(pa[0], b[i][0], k), lerp(pa[1], b[i][1], k)]);
}
// 熱度 → 顏色（1 = 白熱、0 = 冷掉的鐵）
function heatColors(h) {
  if (h > 0.66) return ['#fffbe0', '#ffd36b', '#ff8a2a'];
  if (h > 0.33) return ['#ffd27a', '#ff8a2a', '#c8361a'];
  if (h > 0.08) return ['#ff9a4a', '#c8401c', '#6e2414'];
  return ['#e6ebf2', '#9aa4b2', '#596270'];
}
/**
 * 畫作品
 * @param mode 'flat'：平放在鐵砧上（壓扁）、'held'：夾在鉗子上、'done'：完成品（有木柄）
 */
export function drawPiece(g, x, y, id, p, heat, mode, sc = 1, rot = 0) {
  const pts = mode === 'done' ? SHAPES[id] || SHAPES.bar : morphPoints(id, p);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (mode === 'flat') g.scale(0.86 * sc, 0.4 * sc);
  else g.scale(sc, sc);
  if (heat > 0.05 && mode !== 'done') {
    g.globalCompositeOperation = 'lighter';
    const gl = g.createRadialGradient(0, 0, 10, 0, 0, 190);
    gl.addColorStop(0, `rgba(255,150,40,${0.55 * heat})`);
    gl.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = gl;
    g.fillRect(-200, -200, 400, 400);
    g.globalCompositeOperation = 'source-over';
  }
  if (mode === 'done' && HANDLE[id]) HANDLE[id](g);
  const [c0, c1, c2] = mode === 'done' ? ['#f4f7fb', '#a9b3c1', '#5d6673'] : heatColors(heat);
  const gr = g.createLinearGradient(0, -60, 0, 60);
  gr.addColorStop(0, c0);
  gr.addColorStop(0.45, c1);
  gr.addColorStop(1, c2);
  piecePath(g, pts);
  g.fillStyle = gr;
  g.fill();
  g.lineWidth = mode === 'flat' ? 5 : 3;
  g.strokeStyle = mode === 'done' ? '#3d434d' : heat > 0.08 ? 'rgba(120,30,10,0.7)' : '#3d434d';
  g.stroke();
  if (mode === 'done') {
    // 刃上的反光
    g.save();
    piecePath(g, pts);
    g.clip();
    g.globalAlpha = 0.5;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(-200, -30);
    g.lineTo(200, -60);
    g.lineTo(200, -48);
    g.lineTo(-200, -18);
    g.fill();
    g.restore();
    if (id === 'shoe') {
      g.fillStyle = '#3d434d';
      for (const a of [150, 185, 220, 320, 355, 30]) {
        const r = (a * Math.PI) / 180;
        circle(g, Math.cos(r) * 48.5, 8 + Math.sin(r) * 48.5, 4);
        g.fill();
      }
    }
    if (id === 'sword' || id === 'great') {
      g.strokeStyle = 'rgba(70,80,95,0.55)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(id === 'great' ? -140 : -110, 0);
      g.lineTo(id === 'great' ? 46 : 36, 0);
      g.stroke();
    }
  }
  g.restore();
}
// 小圖示：成品放進一個方框（訂單、結算用）
export function drawItemIcon(g, id, x, y, size) {
  const ext = { shoe: [130, 130], knife: [270, 90], hoe: [290, 110], sickle: [300, 140], axe: [160, 260], pick: [240, 250], spear: [340, 60], sword: [290, 90], great: [360, 120] }[id] || [200, 100];
  const k = size / Math.max(ext[0], ext[1]);
  const cx = { knife: -35, hoe: -40, sickle: 30, spear: -30, sword: -10, great: -10, axe: 0, pick: 0 }[id] || 0;
  const cy = { axe: -55, pick: -55 }[id] || 0;
  drawPiece(g, x + cx * k, y + cy * k, id, 1, 0, 'done', k, id === 'sword' || id === 'great' || id === 'spear' ? -0.5 : 0);
}

/* ------------------------------------------------------------------ */
/* 背景（靜態）                                                         */
/* ------------------------------------------------------------------ */
const SKIES = {
  morning: ['#9fd3ff', '#ffe2b0', '#9bc27a'],
  noon: ['#5fb4ff', '#bfe6ff', '#8fbf5e'],
  dusk: ['#5a4ea8', '#ff9a6a', '#6f7f4a'],
  night: ['#0b1430', '#27306a', '#22301e'],
};
export function drawBackground(g, sky, sign, xA, xB, yA = 0, yB = VH) {
  const R = mulberry(17);
  // 牆
  const wall = g.createLinearGradient(0, 0, 0, FLOOR);
  wall.addColorStop(0, '#2a1d18');
  wall.addColorStop(0.5, '#3d2b23');
  wall.addColorStop(1, '#4a3429');
  g.fillStyle = wall;
  g.fillRect(xA, yA, xB - xA, FLOOR - yA);
  // 磚塊
  const bh = 38, bw = 86;
  for (let row = Math.floor(yA / bh); row * bh < FLOOR; row++) {
    const y = row * bh;
    const off = Math.abs(row) % 2 ? bw / 2 : 0;
    for (let x = Math.floor((xA - off) / bw) * bw + off; x < xB; x += bw) {
      const v = R();
      const dark = 0.55 + (Math.max(0, y) / FLOOR) * 0.45;
      g.fillStyle = `rgba(${(120 + v * 40) * dark | 0},${(70 + v * 22) * dark | 0},${(52 + v * 16) * dark | 0},0.55)`;
      rr(g, x + 3, y + 3, bw - 6, bh - 6, 5);
      g.fill();
    }
  }
  // 煙燻的痕跡（爐子上方）
  const soot = g.createRadialGradient(210, 120, 20, 210, 160, 420);
  soot.addColorStop(0, 'rgba(10,6,4,0.75)');
  soot.addColorStop(1, 'rgba(10,6,4,0)');
  g.fillStyle = soot;
  g.fillRect(xA, yA, 700 - xA, FLOOR - yA);

  // 窗外（右邊櫃台）
  const [s0, s1, gr0] = SKIES[sky] || SKIES.morning;
  const wx1 = Math.max(xB, VW);
  const sk = g.createLinearGradient(0, WINDOW.y0, 0, WINDOW.y1);
  sk.addColorStop(0, s0);
  sk.addColorStop(1, s1);
  g.fillStyle = sk;
  g.fillRect(WINDOW.x0, WINDOW.y0, wx1 - WINDOW.x0, WINDOW.y1 - WINDOW.y0);
  if (sky === 'night') {
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.3 + R() * 0.7;
      circle(g, WINDOW.x0 + R() * (wx1 - WINDOW.x0), WINDOW.y0 + R() * 220, 1 + R() * 1.6);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = '#fff4cf';
    circle(g, 1520, 230, 34);
    g.fill();
    g.fillStyle = s0;
    circle(g, 1536, 220, 30);
    g.fill();
  } else {
    g.fillStyle = sky === 'dusk' ? 'rgba(255,220,180,0.9)' : 'rgba(255,255,255,0.85)';
    for (const [cx, cy, s] of [[1330, 210, 1], [1500, 260, 0.8], [1640, 200, 1.1]]) {
      for (const [dx, dy, r] of [[0, 0, 26], [24, -10, 30], [52, 0, 24], [26, 8, 24]]) {
        circle(g, cx + dx * s, cy + dy * s, r * s);
        g.fill();
      }
    }
    if (sky === 'dusk') {
      g.fillStyle = '#ffd27a';
      circle(g, 1560, 420, 44);
      g.fill();
    }
  }
  // 遠處的房子、山
  g.fillStyle = sky === 'night' ? '#141a32' : sky === 'dusk' ? '#6b4a6e' : '#8fb0c8';
  g.beginPath();
  g.moveTo(WINDOW.x0, 430);
  for (let x = WINDOW.x0; x <= wx1 + 40; x += 40) g.lineTo(x, 400 + Math.sin(x * 0.013) * 26 + Math.sin(x * 0.031) * 12);
  g.lineTo(wx1 + 40, WINDOW.y1);
  g.lineTo(WINDOW.x0, WINDOW.y1);
  g.fill();
  g.fillStyle = gr0;
  g.fillRect(WINDOW.x0, 470, wx1 - WINDOW.x0, WINDOW.y1 - 470);
  for (let i = 0; i < 4; i++) {
    const hx = 1290 + i * 110;
    const hy = 440 + (i % 2) * 12;
    g.fillStyle = sky === 'night' ? '#20263f' : ['#c98d5a', '#d9b37a', '#b67a5a', '#caa070'][i];
    g.fillRect(hx, hy, 70, 50);
    g.fillStyle = sky === 'night' ? '#2c2240' : '#8a3d2a';
    g.beginPath();
    g.moveTo(hx - 8, hy);
    g.lineTo(hx + 35, hy - 30);
    g.lineTo(hx + 78, hy);
    g.fill();
    g.fillStyle = sky === 'night' ? '#ffcf6a' : 'rgba(60,40,30,0.6)';
    g.fillRect(hx + 26, hy + 16, 16, 14);
  }
  // 窗框
  g.fillStyle = '#5b3a22';
  g.fillRect(WINDOW.x0 - 16, WINDOW.y0 - 18, wx1 - WINDOW.x0 + 40, 20);
  g.fillStyle = '#4a2f1b';
  g.fillRect(WINDOW.x0 - 16, WINDOW.y0 - 18, 18, WINDOW.y1 - WINDOW.y0 + 18);
  // 遮陽棚
  for (let i = 0; i * 60 < wx1 - WINDOW.x0 + 40; i++) {
    g.fillStyle = i % 2 ? '#e9e2d0' : '#c0392b';
    g.beginPath();
    g.moveTo(WINDOW.x0 + i * 60, WINDOW.y0 + 2);
    g.lineTo(WINDOW.x0 + i * 60 + 60, WINDOW.y0 + 2);
    g.lineTo(WINDOW.x0 + i * 60 + 60, WINDOW.y0 + 30);
    g.quadraticCurveTo(WINDOW.x0 + i * 60 + 30, WINDOW.y0 + 46, WINDOW.x0 + i * 60, WINDOW.y0 + 30);
    g.fill();
  }

  // 木樑
  g.fillStyle = '#4e321d';
  for (const bx of [404, 1236]) {
    g.fillRect(bx - 17, yA, 34, FLOOR - yA);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(bx + 9, yA, 8, FLOOR - yA);
    g.fillStyle = '#4e321d';
  }
  g.fillStyle = '#5b3a22';
  g.fillRect(xA, 52, xB - xA, 40);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(xA, 84, xB - xA, 8);

  // 招牌
  g.strokeStyle = '#2c2c2c';
  g.lineWidth = 3;
  for (const cx of [712, 848]) {
    g.beginPath();
    g.moveTo(cx, 92);
    g.lineTo(cx, 128);
    g.stroke();
  }
  const sg = g.createLinearGradient(0, 124, 0, 206);
  sg.addColorStop(0, '#8a5a32');
  sg.addColorStop(1, '#5e3a1e');
  g.fillStyle = sg;
  rr(g, 680, 124, 200, 82, 12);
  g.fill();
  g.strokeStyle = '#3a2210';
  g.lineWidth = 4;
  g.stroke();
  g.font = sign.length > 2 ? '900 44px "GP Display", "Arial Black", sans-serif' : '900 60px "Noto Serif TC", "Noto Sans TC", "Microsoft JhengHei", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,220,160,0.25)';
  g.fillText(sign, 782, 168);
  g.fillStyle = '#2a1408';
  g.fillText(sign, 780, 166);
  // 交叉的鐵鎚
  g.save();
  g.translate(780, 166);
  for (const s of [-1, 1]) {
    g.save();
    g.rotate(s * 0.5);
    g.fillStyle = '#a4703f';
    g.fillRect(s * 120 - 4, -28, 8, 56);
    g.fillStyle = '#6a717c';
    g.fillRect(s * 120 - 14, -36, 28, 14);
    g.restore();
  }
  g.restore();

  // 工具架
  g.fillStyle = '#6b4426';
  g.fillRect(440, 168, 230, 14);
  const hang = (x, draw) => {
    g.strokeStyle = '#222';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, 182);
    g.lineTo(x, 192);
    g.stroke();
    g.save();
    g.translate(x, 192);
    draw();
    g.restore();
  };
  hang(470, () => {
    // 鉗子
    g.strokeStyle = '#3a3f48';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-8, 0);
    g.lineTo(10, 120);
    g.moveTo(8, 0);
    g.lineTo(-10, 120);
    g.stroke();
  });
  hang(530, () => {
    g.fillStyle = '#9a6a3a';
    g.fillRect(-5, 0, 10, 100);
    g.fillStyle = '#5d6470';
    g.fillRect(-20, 96, 40, 24);
  });
  hang(590, () => {
    g.fillStyle = '#9a6a3a';
    g.fillRect(-4, 0, 8, 80);
    g.fillStyle = '#5d6470';
    g.fillRect(-15, 76, 30, 18);
  });
  hang(645, () => {
    g.strokeStyle = '#6d747f';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(0, 30, 24, 0.7, Math.PI * 2 - 0.7, false);
    g.stroke();
  });
  // 架子上的成品
  g.fillStyle = '#6b4426';
  g.fillRect(900, 262, 250, 12);
  g.fillStyle = '#4e321d';
  g.fillRect(912, 274, 10, 24);
  g.fillRect(1128, 274, 10, 24);
  g.save();
  g.globalAlpha = 0.9;
  drawItemIcon(g, 'axe', 950, 232, 50);
  drawItemIcon(g, 'sword', 1040, 236, 90);
  drawItemIcon(g, 'shoe', 1112, 240, 40);
  g.restore();

  // 爐子：煙囪
  g.fillStyle = '#3a2c26';
  g.fillRect(150, yA, 124, 310 - yA);
  for (let y = Math.floor(yA / 30) * 30; y < 310; y += 30) {
    for (let x = 150 + (Math.abs(y / 30) % 2) * 20; x < 274; x += 40) {
      g.fillStyle = `rgba(90,70,60,${0.35 + R() * 0.25})`;
      rr(g, x + 2, y + 2, 36, 26, 4);
      g.fill();
    }
  }
  // 爐身
  g.save();
  g.beginPath();
  g.moveTo(66, FLOOR);
  g.lineTo(66, 392);
  g.quadraticCurveTo(70, 296, 212, 290);
  g.quadraticCurveTo(354, 296, 358, 392);
  g.lineTo(358, FLOOR);
  g.closePath();
  const st = g.createLinearGradient(66, 0, 358, 0);
  st.addColorStop(0, '#4b3d36');
  st.addColorStop(0.5, '#6e5a4e');
  st.addColorStop(1, '#4b3d36');
  g.fillStyle = st;
  g.fill();
  g.clip();
  for (let i = 0; i < 70; i++) {
    const x = 66 + R() * 292, y = 290 + R() * 350;
    g.fillStyle = `rgba(${40 + R() * 40 | 0},${30 + R() * 30 | 0},${26 + R() * 20 | 0},0.5)`;
    g.beginPath();
    g.ellipse(x, y, 16 + R() * 14, 10 + R() * 8, R() * 3, 0, TAU);
    g.fill();
  }
  g.restore();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(66, FLOOR);
  g.lineTo(66, 392);
  g.quadraticCurveTo(70, 296, 212, 290);
  g.quadraticCurveTo(354, 296, 358, 392);
  g.lineTo(358, FLOOR);
  g.stroke();
  // 爐口（裡面的火每格畫）
  g.fillStyle = '#140904';
  g.beginPath();
  g.moveTo(138, 590);
  g.lineTo(138, 500);
  g.quadraticCurveTo(140, 444, 212, 442);
  g.quadraticCurveTo(284, 444, 286, 500);
  g.lineTo(286, 590);
  g.closePath();
  g.fill();
  g.strokeStyle = '#2a1d18';
  g.lineWidth = 10;
  g.stroke();
  // 爐台
  g.fillStyle = '#57483f';
  g.fillRect(58, 588, 308, 18);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(58, 602, 308, 4);
  // 風箱
  g.save();
  g.translate(402, 590);
  g.fillStyle = '#7a4f2c';
  g.beginPath();
  g.moveTo(-36, -14);
  g.lineTo(58, -30);
  g.lineTo(58, 26);
  g.lineTo(-36, 14);
  g.closePath();
  g.fill();
  g.fillStyle = '#4e2f18';
  g.beginPath();
  g.moveTo(-30, -6);
  g.lineTo(50, -22);
  g.lineTo(50, 18);
  g.lineTo(-30, 6);
  g.closePath();
  g.fill();
  g.fillStyle = '#5d6470';
  g.fillRect(-60, -5, 28, 10);
  g.fillStyle = '#9a6a3a';
  g.fillRect(56, -6, 46, 10);
  g.restore();

  // 地板
  const fl = g.createLinearGradient(0, FLOOR, 0, VH);
  fl.addColorStop(0, '#4a3326');
  fl.addColorStop(1, '#2a1c14');
  g.fillStyle = fl;
  g.fillRect(xA, FLOOR, xB - xA, yB - FLOOR + 10);
  g.strokeStyle = 'rgba(0,0,0,0.28)';
  g.lineWidth = 2;
  for (let y = FLOOR + 22, i = 0; y < yB + 30; y += 26 + i * 3, i++) {
    g.beginPath();
    g.moveTo(xA, y);
    g.lineTo(xB, y);
    g.stroke();
    for (let x = xA + ((i * 137) % 220); x < xB; x += 220 + i * 7) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - 26 - (i - 1) * 3);
      g.stroke();
    }
  }
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(xA, FLOOR, xB - xA, 6);
}

/* ------------------------------------------------------------------ */
/* 火、鐵砧、水桶、櫃台                                                  */
/* ------------------------------------------------------------------ */
export function drawFire(g, t, k = 1) {
  g.save();
  g.beginPath();
  g.moveTo(143, 586);
  g.lineTo(143, 500);
  g.quadraticCurveTo(145, 449, 212, 447);
  g.quadraticCurveTo(279, 449, 281, 500);
  g.lineTo(281, 586);
  g.closePath();
  g.clip();
  const bg = g.createRadialGradient(212, 580, 10, 212, 560, 150);
  bg.addColorStop(0, `rgba(255,230,140,${0.95 * k})`);
  bg.addColorStop(0.35, `rgba(255,120,30,${0.85 * k})`);
  bg.addColorStop(1, 'rgba(60,10,0,0.2)');
  g.fillStyle = bg;
  g.fillRect(130, 440, 170, 160);
  // 火舌
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x = 160 + i * 18;
    const h = (60 + Math.sin(t * 7 + i * 1.7) * 18 + Math.sin(t * 13 + i) * 10) * k;
    const gr = g.createLinearGradient(0, 586, 0, 586 - h);
    gr.addColorStop(0, 'rgba(255,200,80,0.8)');
    gr.addColorStop(1, 'rgba(255,60,10,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - 14, 586);
    g.quadraticCurveTo(x - 10 + Math.sin(t * 5 + i) * 6, 586 - h * 0.6, x + Math.sin(t * 6 + i * 2) * 8, 586 - h);
    g.quadraticCurveTo(x + 10, 586 - h * 0.5, x + 14, 586);
    g.fill();
  }
  // 炭
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 9; i++) {
    const x = 152 + i * 15;
    const v = 0.5 + 0.5 * Math.sin(t * 3 + i * 2.1);
    g.fillStyle = `rgb(${120 + v * 135 | 0},${30 + v * 60 | 0},10)`;
    g.beginPath();
    g.ellipse(x, 584, 10, 6, 0, 0, TAU);
    g.fill();
  }
  g.restore();
}
let anvilCache = null;
export function drawAnvil(g) {
  if (!anvilCache) {
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = 140;
    const a = c.getContext('2d');
    a.translate(150, 10); // 鐵砧頂面 y = 0
    // 木樁
    const wd = a.createLinearGradient(-58, 0, 58, 0);
    wd.addColorStop(0, '#5a3a20');
    wd.addColorStop(0.5, '#8a5c32');
    wd.addColorStop(1, '#4a2f18');
    a.fillStyle = wd;
    a.fillRect(-56, 66, 112, 60);
    a.strokeStyle = 'rgba(30,15,5,0.5)';
    a.lineWidth = 2;
    for (const x of [-30, 4, 32]) {
      a.beginPath();
      a.moveTo(x, 70);
      a.lineTo(x + 3, 124);
      a.stroke();
    }
    a.fillStyle = '#a7774a';
    a.beginPath();
    a.ellipse(0, 66, 56, 8, 0, 0, TAU);
    a.fill();
    // 鐵砧
    const ir = a.createLinearGradient(0, 0, 0, 70);
    ir.addColorStop(0, '#59606b');
    ir.addColorStop(1, '#23262c');
    a.fillStyle = ir;
    a.beginPath();
    a.moveTo(-146, 2); // 角
    a.quadraticCurveTo(-110, 0, -92, 0);
    a.lineTo(96, 0);
    a.lineTo(100, 22);
    a.quadraticCurveTo(60, 24, 44, 38);
    a.lineTo(44, 50);
    a.lineTo(66, 58);
    a.lineTo(66, 68);
    a.lineTo(-66, 68);
    a.lineTo(-66, 58);
    a.lineTo(-44, 50);
    a.lineTo(-44, 38);
    a.quadraticCurveTo(-60, 24, -92, 22);
    a.quadraticCurveTo(-120, 18, -146, 2);
    a.closePath();
    a.fill();
    a.fillStyle = '#9aa4b2';
    a.beginPath();
    a.moveTo(-146, 2);
    a.quadraticCurveTo(-110, -2, -92, -3);
    a.lineTo(96, -3);
    a.lineTo(96, 4);
    a.lineTo(-92, 4);
    a.quadraticCurveTo(-120, 6, -146, 2);
    a.fill();
    a.fillStyle = 'rgba(255,255,255,0.25)';
    a.fillRect(-80, -2, 150, 2);
    anvilCache = c;
  }
  g.drawImage(anvilCache, ANVIL.x - 150, ANVIL.top - 10);
}
export function drawBarrel(g, t, steam) {
  const x = BARREL.x, y = BARREL.top;
  const w = 92, h = FLOOR + 6 - y;
  const gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  gr.addColorStop(0, '#5a3a20');
  gr.addColorStop(0.5, '#9a6a3e');
  gr.addColorStop(1, '#4a2f18');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(x - w / 2 - 8, y + h / 2, x - w / 2, y + h);
  g.lineTo(x + w / 2, y + h);
  g.quadraticCurveTo(x + w / 2 + 8, y + h / 2, x + w / 2, y);
  g.closePath();
  g.fill();
  g.fillStyle = '#3a3f48';
  for (const k of [0.18, 0.78]) g.fillRect(x - w / 2 - 5, y + h * k, w + 10, 7);
  // 水面
  g.fillStyle = '#2c5a7a';
  g.beginPath();
  g.ellipse(x, y + 2, w / 2, 9, 0, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(160,220,255,0.5)';
  g.beginPath();
  g.ellipse(x + Math.sin(t * 2) * 6, y + 1, w / 2 - 18, 3.5, 0, 0, TAU);
  g.fill();
  if (steam > 0) {
    g.fillStyle = `rgba(255,255,255,${0.4 * steam})`;
    g.beginPath();
    g.ellipse(x, y, w / 2 + 6, 12, 0, 0, TAU);
    g.fill();
  }
}
export function drawCounter(g, xB) {
  const x1 = Math.max(xB, VW) + 20;
  const top = g.createLinearGradient(0, COUNTER_Y - 6, 0, COUNTER_Y + 20);
  top.addColorStop(0, '#b07a46');
  top.addColorStop(1, '#7a4e28');
  g.fillStyle = top;
  g.fillRect(WINDOW.x0 - 22, COUNTER_Y - 6, x1 - WINDOW.x0 + 22, 24);
  const fr = g.createLinearGradient(0, COUNTER_Y + 18, 0, FLOOR);
  fr.addColorStop(0, '#6a4224');
  fr.addColorStop(1, '#4a2d17');
  g.fillStyle = fr;
  g.fillRect(WINDOW.x0 - 14, COUNTER_Y + 18, x1 - WINDOW.x0 + 14, FLOOR - COUNTER_Y - 18);
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 3;
  for (let x = WINDOW.x0 + 30; x < x1; x += 70) {
    g.beginPath();
    g.moveTo(x, COUNTER_Y + 24);
    g.lineTo(x, FLOOR - 4);
    g.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* 人物                                                                 */
/* ------------------------------------------------------------------ */
function limb(g, x1, y1, x2, y2, w, col) {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}
/**
 * 打鐵的學徒（側面）：o = { x, y, dir, sc, color, skin, hair, raise (0 舉起前 → 1 舉到頭上), slam, tx, ty, t, bot }
 * 大鎚的鎚頭在 raise = 0 時剛好落在 (tx, ty)
 */
export function drawStriker(g, o) {
  const d = o.dir, sc = o.sc;
  g.save();
  g.translate(o.x, o.y);
  g.scale(sc * d, sc);
  const tx = (o.tx - o.x) / (sc * d), ty = (o.ty - o.y) / sc;
  const bob = Math.sin(o.t * 2.2 + o.x) * 1.2 + (1 - o.raise) * 3;
  const skin = o.skin || '#f1c59b';
  const col = o.color;
  // 影子
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath();
  g.ellipse(2, 2, 38, 8, 0, 0, TAU);
  g.fill();
  // 腳
  limb(g, -6, -50 + bob, -14, -4, 17, '#3b2f2a');
  limb(g, 8, -50 + bob, 20, -4, 17, '#463830');
  g.fillStyle = '#21150e';
  rr(g, -26, -12, 28, 13, 6);
  g.fill();
  rr(g, 10, -12, 30, 13, 6);
  g.fill();
  // 身體
  g.translate(0, bob);
  g.fillStyle = shade(col, -0.15);
  rr(g, -24, -130, 48, 84, 18);
  g.fill();
  g.fillStyle = col;
  rr(g, -24, -130, 40, 80, 16);
  g.fill();
  // 皮圍裙
  g.fillStyle = '#6e4529';
  g.beginPath();
  g.moveTo(-2, -116);
  g.lineTo(22, -118);
  g.quadraticCurveTo(30, -84, 28, -44);
  g.lineTo(-6, -44);
  g.closePath();
  g.fill();
  g.strokeStyle = '#4a2c17';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, -116);
  g.lineTo(-14, -128);
  g.stroke();
  g.fillStyle = '#2e1e14';
  g.fillRect(-24, -62, 50, 8);
  // 頭
  const hx = 5, hy = -154;
  g.fillStyle = skin;
  circle(g, hx, hy, 25);
  g.fill();
  g.fillStyle = shade(skin.length === 7 ? skin : '#f1c59b', -0.12);
  circle(g, hx - 7, hy + 2, 6);
  g.fill();
  g.fillStyle = skin;
  circle(g, hx + 24, hy + 4, 6);
  g.fill();
  // 頭髮 + 頭巾（玩家顏色）
  g.fillStyle = o.hair || '#3a2618';
  g.beginPath();
  g.arc(hx, hy, 25, Math.PI * 1.02, Math.PI * 1.95);
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.arc(hx, hy - 2, 26, Math.PI * 1.06, Math.PI * 1.94);
  g.lineTo(hx + 24, hy - 9);
  g.lineTo(hx - 24, hy - 9);
  g.fill();
  g.beginPath();
  g.moveTo(hx - 22, hy - 12);
  g.lineTo(hx - 40, hy - 4 + Math.sin(o.t * 6 + o.x) * 3);
  g.lineTo(hx - 36, hy + 6 + Math.sin(o.t * 6 + o.x) * 3);
  g.lineTo(hx - 20, hy - 4);
  g.fill();
  // 眼睛、嘴
  g.fillStyle = '#20140c';
  circle(g, hx + 13, hy - 2, 3.2);
  g.fill();
  if (o.bot) {
    g.fillStyle = '#9fe8ff';
    rr(g, hx + 6, hy - 8, 16, 9, 3);
    g.fill();
  }
  g.strokeStyle = '#7a3a22';
  g.lineWidth = 2.2;
  g.beginPath();
  if (o.raise < 0.3) g.arc(hx + 14, hy + 12, 4, 0.2, Math.PI - 0.2);
  else {
    g.moveTo(hx + 10, hy + 13);
    g.lineTo(hx + 18, hy + 12);
  }
  g.stroke();

  // 手臂 + 大鎚
  const sx = 4, sy = -118;
  const T = { x: tx, y: ty - bob };
  const R = Math.hypot(T.x - sx, T.y - sy);
  const a0 = Math.atan2(T.y - sy, T.x - sx);
  const a1 = a0 - 2.45;
  const a = lerp(a0, a1, ease(clamp(o.raise, 0, 1)));
  const ca = Math.cos(a), sa = Math.sin(a);
  const hand1 = { x: sx + ca * R * 0.36, y: sy + sa * R * 0.36 };
  const hand2 = { x: sx + ca * R * 0.47, y: sy + sa * R * 0.47 };
  const headC = { x: sx + ca * (R - 11), y: sy + sa * (R - 11) };
  limb(g, sx + ca * R * 0.3, sy + sa * R * 0.3, headC.x, headC.y, 7, '#9a6a3a');
  limb(g, sx - 6, sy, hand1.x, hand1.y, 12, shade(col, -0.1));
  limb(g, sx + 4, sy + 2, hand2.x, hand2.y, 12, col);
  g.fillStyle = skin;
  circle(g, hand1.x, hand1.y, 7);
  g.fill();
  circle(g, hand2.x, hand2.y, 7);
  g.fill();
  g.save();
  g.translate(headC.x, headC.y);
  g.rotate(a);
  const hg = g.createLinearGradient(-11, 0, 11, 0);
  hg.addColorStop(0, '#8b94a1');
  hg.addColorStop(1, '#3c424b');
  g.fillStyle = hg;
  rr(g, -11, -19, 22, 38, 4);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(-9, -17, 4, 34);
  g.restore();
  g.restore();
}

/** 師傅（正面，站在鐵砧後面）：左手鉗子夾著作品，右手小鎚敲示範 */
export function drawMaster(g, o) {
  const sc = o.sc;
  g.save();
  g.translate(o.x, o.y);
  g.scale(sc, sc);
  const bob = Math.sin(o.t * 1.6) * 1.5;
  g.translate(0, bob);
  const skin = '#e6b48a';
  // 身體
  g.fillStyle = '#a8662e';
  rr(g, -46, -156, 92, 110, 30);
  g.fill();
  g.fillStyle = '#5b3a24';
  g.beginPath();
  g.moveTo(-34, -140);
  g.lineTo(34, -140);
  g.lineTo(40, -40);
  g.lineTo(-40, -40);
  g.closePath();
  g.fill();
  g.strokeStyle = '#3e2616';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(-30, -140);
  g.lineTo(-20, -164);
  g.moveTo(30, -140);
  g.lineTo(20, -164);
  g.stroke();
  g.fillStyle = '#4a2e1c';
  rr(g, -18, -100, 36, 22, 5);
  g.fill();
  // 頭
  const hy = -188;
  g.fillStyle = skin;
  circle(g, 0, hy, 32);
  g.fill();
  circle(g, -31, hy + 2, 7);
  g.fill();
  circle(g, 31, hy + 2, 7);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(-10, hy - 22, 10, 5, -0.4, 0, TAU);
  g.fill();
  // 護目鏡（額頭上）
  g.fillStyle = '#5a3a24';
  g.fillRect(-32, hy - 16, 64, 8);
  for (const s of [-1, 1]) {
    g.fillStyle = '#c98a3a';
    circle(g, s * 13, hy - 12, 10);
    g.fill();
    g.fillStyle = '#7fd4ff';
    circle(g, s * 13, hy - 12, 6);
    g.fill();
  }
  // 眉毛、眼睛
  g.strokeStyle = '#d9d2c4';
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 6, hy - 1);
    g.lineTo(s * 20, hy - 3 + (o.stern ? s * 0 - 3 : 0));
    g.stroke();
    g.fillStyle = '#20140c';
    circle(g, s * 12, hy + 6, 3.4);
    g.fill();
  }
  // 鬍子
  g.fillStyle = '#e8e2d8';
  g.beginPath();
  g.moveTo(-30, hy + 6);
  g.quadraticCurveTo(-34, hy + 52, 0, hy + 62);
  g.quadraticCurveTo(34, hy + 52, 30, hy + 6);
  g.quadraticCurveTo(16, hy + 22, 0, hy + 18);
  g.quadraticCurveTo(-16, hy + 22, -30, hy + 6);
  g.fill();
  g.fillStyle = '#cfc8bb';
  g.beginPath();
  g.ellipse(-10, hy + 19, 12, 5, 0.2, 0, TAU);
  g.ellipse(10, hy + 19, 12, 5, -0.2, 0, TAU);
  g.fill();
  g.fillStyle = '#d99a78';
  circle(g, 0, hy + 12, 6);
  g.fill();
  g.restore();

  // 手臂在世界座標畫（要對準作品）
  const S = (lx, ly) => ({ x: o.x + lx * sc, y: o.y + (ly + bob) * sc });
  const shL = S(-44, -140), shR = S(44, -140);
  // 左手：鉗子
  const hold = o.hold || { x: ANVIL.x - 10, y: ANVIL.top - 4 };
  const handL = { x: lerp(shL.x, hold.x, 0.45) - 20, y: lerp(shL.y, hold.y, 0.55) };
  limb(g, shL.x, shL.y, handL.x, handL.y, 16 * sc, '#a8662e');
  limb(g, handL.x, handL.y, handL.x + 1, handL.y + 1, 15 * sc, skin);
  g.strokeStyle = '#2f343b';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(handL.x, handL.y);
  g.lineTo(hold.x - 6, hold.y - 3);
  g.moveTo(handL.x + 3, handL.y + 6);
  g.lineTo(hold.x - 4, hold.y + 3);
  g.stroke();
  // 右手：小鎚
  const tap = o.tap || { x: ANVIL.x + 22, y: ANVIL.top - 6 };
  const up = ease(clamp(o.raise, 0, 1));
  const handR = { x: lerp(tap.x + 30, shR.x + 46, up), y: lerp(tap.y - 30, shR.y - 54, up) };
  limb(g, shR.x, shR.y, handR.x, handR.y, 16 * sc, '#a8662e');
  g.fillStyle = skin;
  circle(g, handR.x, handR.y, 8 * sc);
  g.fill();
  const ang = Math.atan2(tap.y - handR.y, tap.x - handR.x) * (1 - up) + -1.2 * up;
  g.save();
  g.translate(handR.x, handR.y);
  g.rotate(ang);
  g.fillStyle = '#9a6a3a';
  g.fillRect(-4, -3, 38, 6);
  g.fillStyle = '#5d6470';
  rr(g, 30, -10, 12, 20, 3);
  g.fill();
  g.restore();
}

/** 客人（站在櫃台後面，只看到上半身）：mood 'wait' | 'happy' | 'angry' */
export function drawCustomer(g, kind, x, y, sc, t, mood) {
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  const bounce = mood === 'happy' ? Math.abs(Math.sin(t * 9)) * -8 : Math.sin(t * 1.8 + x) * 1.5;
  g.translate(0, bounce);
  const look = {
    farmer: { shirt: '#6f9a4c', skin: '#f0c39a', hair: '#6a4426' },
    cook: { shirt: '#f2f2ee', skin: '#f6d2b0', hair: '#3a2618' },
    hunter: { shirt: '#7a5a32', skin: '#d9a57c', hair: '#2a1a10' },
    miner: { shirt: '#4a4f5a', skin: '#e0b18a', hair: '#1d1d1d' },
    knight: { shirt: '#aab4c2', skin: '#f0c8a8', hair: '#6a4a2a' },
    lady: { shirt: '#3f6bbf', skin: '#f6d6be', hair: '#8a3a1a' },
    hero: { shirt: '#2f5fb0', skin: '#f2c8a0', hair: '#f0c040' },
  }[kind] || { shirt: '#888', skin: '#f0c39a', hair: '#333' };
  if (kind === 'hero') {
    g.fillStyle = '#c0392b';
    g.beginPath();
    g.moveTo(-40, -100);
    g.lineTo(40, -100);
    g.lineTo(56, 10);
    g.lineTo(-56, 10);
    g.fill();
  }
  g.fillStyle = look.shirt;
  rr(g, -40, -104, 80, 120, 26);
  g.fill();
  if (kind === 'knight') {
    g.fillStyle = '#d7dde6';
    rr(g, -30, -96, 60, 60, 14);
    g.fill();
    g.fillStyle = '#c0392b';
    g.fillRect(-6, -90, 12, 50);
  }
  if (kind === 'cook') {
    g.fillStyle = '#d94040';
    g.beginPath();
    g.moveTo(-16, -102);
    g.lineTo(16, -102);
    g.lineTo(0, -80);
    g.fill();
  }
  if (kind === 'lady') {
    g.fillStyle = '#d7dde6';
    g.beginPath();
    g.ellipse(-30, -96, 18, 12, -0.4, 0, TAU);
    g.fill();
  }
  // 頭
  const hy = -134;
  if (kind === 'lady') {
    g.fillStyle = look.hair;
    g.beginPath();
    g.ellipse(26, hy + 10 + Math.sin(t * 3) * 2, 10, 26, 0.3, 0, TAU);
    g.fill();
  }
  g.fillStyle = mood === 'angry' ? '#f09a8a' : look.skin;
  circle(g, 0, hy, 30);
  g.fill();
  g.fillStyle = look.hair;
  g.beginPath();
  g.arc(0, hy, 30, Math.PI * 1.05, Math.PI * 1.95);
  g.fill();
  // 臉
  g.fillStyle = '#20140c';
  if (mood === 'happy') {
    g.strokeStyle = '#20140c';
    g.lineWidth = 3;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 11, hy + 2, 5, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    }
  } else {
    circle(g, -11, hy + 2, 3.5);
    g.fill();
    circle(g, 11, hy + 2, 3.5);
    g.fill();
  }
  if (mood === 'angry') {
    g.strokeStyle = '#20140c';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-18, hy - 9);
    g.lineTo(-5, hy - 4);
    g.moveTo(18, hy - 9);
    g.lineTo(5, hy - 4);
    g.stroke();
  }
  g.strokeStyle = '#7a3a22';
  g.lineWidth = 3;
  g.beginPath();
  if (mood === 'happy') g.arc(0, hy + 10, 9, 0.15, Math.PI - 0.15);
  else if (mood === 'angry') g.arc(0, hy + 22, 8, Math.PI + 0.3, -0.3);
  else {
    g.moveTo(-6, hy + 15);
    g.lineTo(6, hy + 15);
  }
  g.stroke();
  // 帽子
  switch (kind) {
    case 'farmer':
      g.fillStyle = '#e2c26a';
      g.beginPath();
      g.ellipse(0, hy - 18, 52, 11, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#d4ae4e';
      rr(g, -24, hy - 44, 48, 28, 12);
      g.fill();
      g.fillStyle = '#b5482e';
      g.fillRect(-24, hy - 24, 48, 6);
      break;
    case 'cook':
      g.fillStyle = '#ffffff';
      rr(g, -24, hy - 50, 48, 28, 6);
      g.fill();
      for (const [dx, dy, r] of [[-16, -58, 14], [0, -64, 16], [16, -58, 14]]) {
        circle(g, dx, hy + dy, r);
        g.fill();
      }
      break;
    case 'hunter':
      g.fillStyle = '#3f6b3a';
      g.beginPath();
      g.moveTo(-34, hy - 12);
      g.quadraticCurveTo(0, hy - 56, 34, hy - 12);
      g.closePath();
      g.fill();
      g.strokeStyle = '#d94040';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(10, hy - 30);
      g.quadraticCurveTo(40, hy - 66, 54, hy - 60);
      g.stroke();
      break;
    case 'miner':
      g.fillStyle = '#f0c419';
      g.beginPath();
      g.arc(0, hy - 6, 33, Math.PI, 0);
      g.fill();
      g.fillRect(-38, hy - 8, 76, 7);
      g.fillStyle = '#fff8c0';
      circle(g, 0, hy - 26, 8);
      g.fill();
      g.fillStyle = 'rgba(255,250,200,0.25)';
      g.beginPath();
      g.moveTo(0, hy - 26);
      g.lineTo(-60, hy - 90);
      g.lineTo(-10, hy - 100);
      g.fill();
      break;
    case 'knight':
      g.fillStyle = '#b9c3d1';
      g.beginPath();
      g.arc(0, hy - 2, 34, Math.PI, 0);
      g.fill();
      g.fillStyle = '#8a95a5';
      g.fillRect(-34, hy - 4, 68, 10);
      g.fillStyle = '#c0392b';
      g.beginPath();
      g.moveTo(0, hy - 34);
      g.quadraticCurveTo(30 + Math.sin(t * 4) * 4, hy - 70, -26, hy - 62);
      g.quadraticCurveTo(0, hy - 50, 0, hy - 34);
      g.fill();
      break;
    case 'hero':
      g.fillStyle = '#d94040';
      g.fillRect(-31, hy - 16, 62, 9);
      g.beginPath();
      g.moveTo(28, hy - 14);
      g.lineTo(50, hy - 4 + Math.sin(t * 5) * 4);
      g.lineTo(46, hy + 6 + Math.sin(t * 5) * 4);
      g.lineTo(28, hy - 6);
      g.fill();
      break;
    default:
      break;
  }
  g.restore();
}
