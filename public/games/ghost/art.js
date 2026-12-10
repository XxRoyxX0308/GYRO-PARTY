/* 鬼屋手電筒 — 畫圖（Canvas 2D，全部用程式畫，不需要圖檔）
 *
 *   drawRoom(g, lv)       房間背景：壁紙、地板、樓梯、家具（換關卡或改視窗大小時畫一次）
 *   staticLights(g, lv)   不會動的光：環境光、窗戶月光、壁爐、夜空
 *   drawKid / drawGhost / drawEyes / drawBarrier / drawRune / drawSym …  每一格畫
 *
 * 呼叫前 g 的座標已經轉成世界座標（1600 × 900）。
 */
import { VW, VH, roofTris, roofUnderY } from './levels.js';

const TAU = Math.PI * 2;

export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function hex2rgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
// k > 0 往白色、k < 0 往黑色
export function mix(h, k) {
  const [r, g, b] = hex2rgb(h);
  const f = (c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export function rgba(h, a) {
  const [r, g, b] = hex2rgb(h);
  return `rgba(${r},${g},${b},${a})`;
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function archPath(g, x, y, w, h) {
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + w / 2);
  g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
  g.lineTo(x + w, y + h);
  g.closePath();
}
function ellipse(g, x, y, rx, ry, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
}
function poly(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}

/* ================================================================== */
/* 房間背景                                                             */
/* ================================================================== */
export function drawRoom(g, lv) {
  const def = lv.def;
  const rnd = seeded(def.id.length * 977 + def.id.charCodeAt(0) * 31);
  g.fillStyle = '#0d0a10';
  g.fillRect(0, 0, VW, VH);
  if (def.sky) sky(g, rnd);
  for (const P of def.papers) paper(g, P, rnd, def);
  for (const st of def.stairs) stairs(g, st);
  for (const p of def.props) {
    const fn = PROPS[p.k];
    if (fn) {
      g.save();
      fn(g, p, rnd, def);
      g.restore();
    }
  }
  for (const s of def.slabs) slab(g, s, rnd);
  if (def.roof) roof(g, def.roof, rnd);
  for (const w of def.walls) wall(g, w, rnd);
  // 整體：上面暗一點
  const gr = g.createLinearGradient(0, 0, 0, VH);
  gr.addColorStop(0, 'rgba(0,0,0,0.25)');
  gr.addColorStop(0.4, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,0.15)');
  g.fillStyle = gr;
  g.fillRect(0, 0, VW, VH);
}

/* ---------------- 壁紙 ---------------- */
function paper(g, P, rnd, def) {
  g.save();
  let bx, by, bw, bh;
  if (P.attic) {
    const { inner } = roofTris(def.roof);
    poly(g, inner);
    g.clip();
    bx = inner[0][0];
    by = inner[1][1];
    bw = inner[2][0] - inner[0][0];
    bh = inner[0][1] - inner[1][1];
  } else {
    g.beginPath();
    g.rect(P.x, P.y, P.w, P.h);
    g.clip();
    bx = P.x;
    by = P.y;
    bw = P.w;
    bh = P.h;
  }
  g.fillStyle = P.col[0];
  g.fillRect(bx, by, bw, bh);
  const c2 = P.col[1];
  if (P.paper === 'damask') {
    const cw = 64, ch = 84;
    g.fillStyle = c2;
    g.globalAlpha = 0.6;
    let row = 0;
    for (let yy = by - ch / 2; yy < by + bh + ch; yy += ch, row++) {
      for (let xx = bx + (row % 2 ? cw / 2 : 0); xx < bx + bw + cw; xx += cw) motif(g, xx, yy);
    }
    g.globalAlpha = 0.18;
    for (let xx = bx + cw / 4; xx < bx + bw; xx += cw / 2) g.fillRect(xx, by, 2, bh);
    g.globalAlpha = 1;
  } else if (P.paper === 'stripe') {
    for (let xx = bx; xx < bx + bw; xx += 44) {
      g.fillStyle = c2;
      g.fillRect(xx, by, 22, bh);
      g.fillStyle = 'rgba(255,230,180,0.07)';
      g.fillRect(xx + 31, by, 3, bh);
      // 小花點
      g.fillStyle = 'rgba(255,220,170,0.1)';
      for (let yy = by + ((xx / 44) % 2) * 30; yy < by + bh; yy += 60) {
        g.beginPath();
        g.arc(xx + 11, yy, 3, 0, TAU);
        g.fill();
      }
    }
  } else if (P.paper === 'stone') {
    const rh = 42;
    let row = 0;
    for (let yy = by; yy < by + bh; yy += rh, row++) {
      let xx = bx - (row % 2 ? 45 : 0);
      while (xx < bx + bw) {
        const w = 70 + rnd() * 40;
        g.fillStyle = mix(rnd() < 0.5 ? P.col[0] : P.col[1], rnd() * 0.12 - 0.08);
        g.fillRect(xx + 2, yy + 2, w - 4, rh - 4);
        g.fillStyle = 'rgba(255,255,255,0.05)';
        g.fillRect(xx + 2, yy + 2, w - 4, 3);
        xx += w;
      }
    }
  } else if (P.paper === 'wood') {
    for (let yy = by; yy < by + bh; yy += 30) {
      g.fillStyle = mix(rnd() < 0.5 ? P.col[0] : P.col[1], rnd() * 0.08 - 0.04);
      g.fillRect(bx, yy, bw, 30);
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillRect(bx, yy + 28, bw, 2);
      for (let xx = bx + rnd() * 200; xx < bx + bw; xx += 160 + rnd() * 160) g.fillRect(xx, yy, 2, 28);
      g.strokeStyle = 'rgba(255,220,170,0.05)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(bx, yy + 10 + rnd() * 10);
      g.bezierCurveTo(bx + bw * 0.3, yy + 5 + rnd() * 20, bx + bw * 0.6, yy + 5 + rnd() * 20, bx + bw, yy + 10 + rnd() * 10);
      g.stroke();
    }
  } else if (P.paper === 'plank') {
    for (let xx = bx; xx < bx + bw; xx += 46) {
      g.fillStyle = mix(rnd() < 0.5 ? P.col[0] : P.col[1], rnd() * 0.1 - 0.05);
      g.fillRect(xx, by, 46, bh);
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(xx + 44, by, 2, bh);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      for (let yy = by + 20; yy < by + bh; yy += 90) {
        g.beginPath();
        g.arc(xx + 8, yy, 2, 0, TAU);
        g.arc(xx + 38, yy, 2, 0, TAU);
        g.fill();
      }
    }
  }
  // 污漬
  const n = Math.round((bw * bh) / 60000) + 2;
  for (let i = 0; i < n; i++) {
    const sx = bx + rnd() * bw, sy = by + rnd() * bh, sr = 30 + rnd() * 90;
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
    gr.addColorStop(0, 'rgba(0,0,0,0.22)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }
  // 牆裙
  if (P.wain) {
    const wh = P.wain.h, wy = by + bh - wh, col = P.wain.col;
    g.fillStyle = col;
    g.fillRect(bx, wy, bw, wh);
    const pw = 120;
    for (let xx = bx + 14; xx + pw - 14 <= bx + bw; xx += pw) {
      const x0 = xx, y0 = wy + 22, w0 = pw - 24, h0 = wh - 44;
      g.fillStyle = mix(col, -0.28);
      g.fillRect(x0, y0, w0, h0);
      g.fillStyle = 'rgba(255,220,170,0.1)';
      g.fillRect(x0, y0 + h0 - 3, w0, 3);
      g.fillRect(x0 + w0 - 3, y0, 3, h0);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x0, y0, w0, 3);
      g.fillRect(x0, y0, 3, h0);
    }
    g.fillStyle = mix(col, 0.16);
    g.fillRect(bx, wy - 6, bw, 12);
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(bx, wy + 6, bw, 3);
    g.fillStyle = mix(col, -0.35);
    g.fillRect(bx, by + bh - 14, bw, 14);
  }
  // 上暗下亮
  const gr = g.createLinearGradient(0, by, 0, by + bh);
  gr.addColorStop(0, 'rgba(0,0,0,0.35)');
  gr.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  gr.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = gr;
  g.fillRect(bx, by, bw, bh);
  g.restore();
}
function motif(g, x, y) {
  g.beginPath();
  g.moveTo(x, y - 24);
  g.bezierCurveTo(x + 15, y - 10, x + 15, y + 9, x, y + 24);
  g.bezierCurveTo(x - 15, y + 9, x - 15, y - 10, x, y - 24);
  g.fill();
  g.beginPath();
  g.arc(x + 15, y + 3, 6, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(x - 15, y + 3, 6, 0, TAU);
  g.fill();
  poly(g, [[x, y - 36], [x + 5, y - 29], [x, y - 22], [x - 5, y - 29]]);
  g.fill();
  poly(g, [[x, y + 36], [x + 5, y + 29], [x, y + 22], [x - 5, y + 29]]);
  g.fill();
}

/* ---------------- 結構：外牆、地板、樓梯、屋頂、夜空 ---------------- */
function wall(g, w, rnd) {
  g.save();
  g.beginPath();
  g.rect(w.x, w.y, w.w, w.h);
  g.clip();
  if (w.kind === 'beam' || w.kind === 'post') {
    g.fillStyle = '#2a1b12';
    g.fillRect(w.x, w.y, w.w, w.h);
    g.fillStyle = 'rgba(255,220,170,0.08)';
    if (w.kind === 'beam') {
      g.fillRect(w.x, w.y + w.h - 6, w.w, 3);
      for (let xx = w.x + 60; xx < w.x + w.w; xx += 220) {
        g.fillStyle = '#20140d';
        g.fillRect(xx, w.y, 34, w.h);
        g.fillStyle = 'rgba(0,0,0,0.4)';
        g.fillRect(xx + 30, w.y, 4, w.h);
      }
    } else g.fillRect(w.x + 2, w.y, 3, w.h);
  } else {
    g.fillStyle = '#1a1214';
    g.fillRect(w.x, w.y, w.w, w.h);
    const bh = 18, bw = 40;
    let row = 0;
    for (let yy = w.y; yy < w.y + w.h; yy += bh, row++) {
      for (let xx = w.x - (row % 2 ? bw / 2 : 0); xx < w.x + w.w; xx += bw) {
        g.fillStyle = `hsl(${6 + rnd() * 12},${18 + rnd() * 10}%,${13 + rnd() * 8}%)`;
        g.fillRect(xx + 2, yy + 2, bw - 4, bh - 4);
      }
    }
  }
  g.restore();
}
function slab(g, S, rnd) {
  const { x0, x1, y, th } = S;
  const w = x1 - x0;
  // 下面的牆被地板遮住的陰影
  if (S.kind !== 'ground') {
    const sh = g.createLinearGradient(0, y + th, 0, y + th + 50);
    sh.addColorStop(0, 'rgba(0,0,0,0.45)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh;
    g.fillRect(x0, y + th, w, 50);
  }
  if (S.kind === 'ground') {
    g.fillStyle = '#4a2f1f';
    g.fillRect(x0, y, w, 16);
    g.fillStyle = '#7a5236';
    g.fillRect(x0, y, w, 3);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let xx = x0 + rnd() * 60; xx < x1; xx += 60 + rnd() * 90) g.fillRect(xx, y + 3, 2, 13);
    g.save();
    g.beginPath();
    g.rect(x0, y + 16, w, th - 16);
    g.clip();
    g.fillStyle = '#141016';
    g.fillRect(x0, y + 16, w, th - 16);
    let row = 0;
    for (let yy = y + 16; yy < y + th; yy += 26, row++) {
      for (let xx = x0 - (row % 2 ? 40 : 0); xx < x1; xx += 80) {
        g.fillStyle = `hsl(250,${6 + rnd() * 6}%,${9 + rnd() * 6}%)`;
        g.fillRect(xx + 2, yy + 2, 76, 22);
      }
    }
    g.restore();
  } else {
    g.fillStyle = '#3d281a';
    g.fillRect(x0, y, w, th);
    g.fillStyle = '#7a5236';
    g.fillRect(x0, y, w, 3);
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(x0, y + th - 5, w, 5);
    for (let xx = x0 + 18; xx < x1 - 26; xx += 70) {
      g.fillStyle = '#2a1a10';
      g.fillRect(xx, y + 8, 22, th - 14);
      g.fillStyle = 'rgba(255,220,170,0.07)';
      g.fillRect(xx, y + 8, 22, 2);
    }
    g.fillStyle = '#2a1a10';
    g.fillRect(x0, y, 6, th);
    g.fillRect(x1 - 6, y, 6, th);
  }
}
function stairs(g, st) {
  const { x0, y0, x1, y1 } = st; // (x0,y0) 樓梯下面、(x1,y1) 上面
  const n = Math.max(4, Math.round(Math.abs(y0 - y1) / 26));
  const sx = (x1 - x0) / n, sy = (y1 - y0) / n;
  const thick = 46;
  // 樓梯本體
  g.beginPath();
  g.moveTo(x0, y0);
  for (let i = 0; i < n; i++) {
    const ax = x0 + sx * i, ay = y0 + sy * i;
    g.lineTo(ax, ay + sy);
    g.lineTo(ax + sx, ay + sy);
  }
  g.lineTo(x1, y1 + thick);
  g.lineTo(x0 + (sx * thick) / Math.abs(sy), y0);
  g.closePath();
  g.fillStyle = '#3a2618';
  g.fill();
  // 踏板、踢板
  for (let i = 0; i < n; i++) {
    const ax = x0 + sx * i, ay = y0 + sy * i;
    g.fillStyle = '#6a4630';
    g.fillRect(Math.min(ax, ax + sx), ay + sy - 1, Math.abs(sx) + 3, 4);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(ax - (sx > 0 ? 0 : 3), ay + sy, 3, -sy);
  }
  // 側板
  g.strokeStyle = '#2a1a10';
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(x0 + (sx * thick) / Math.abs(sy) * 0.5, y0 - 4);
  g.lineTo(x1, y1 + thick * 0.55);
  g.stroke();
  // 扶手與欄杆
  const hr = 78;
  g.strokeStyle = '#4a2e1c';
  g.lineWidth = 3;
  for (let i = 0; i <= n; i += 1) {
    const ax = x0 + sx * (i + 0.5), ay = y0 + sy * (i + 1);
    if (i >= n) break;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(ax, ay - hr);
    g.stroke();
  }
  g.strokeStyle = '#5a3a24';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(x0, y0 - hr - 8);
  g.lineTo(x1, y1 - hr);
  g.stroke();
  g.fillStyle = '#4a2e1c';
  g.fillRect(x0 - 7, y0 - hr - 18, 14, hr + 18);
  g.beginPath();
  g.arc(x0, y0 - hr - 22, 8, 0, TAU);
  g.fill();
}
function roof(g, R, rnd) {
  const { outer, inner } = roofTris(R);
  // 屋瓦帶（外框減掉內側）
  g.save();
  g.beginPath();
  g.moveTo(outer[0][0], outer[0][1]);
  g.lineTo(outer[1][0], outer[1][1]);
  g.lineTo(outer[2][0], outer[2][1]);
  g.closePath();
  g.moveTo(inner[0][0], inner[0][1]);
  g.lineTo(inner[2][0], inner[2][1]);
  g.lineTo(inner[1][0], inner[1][1]);
  g.closePath();
  g.fillStyle = '#221d26';
  g.fill('evenodd');
  g.clip('evenodd');
  // 屋瓦紋路
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineWidth = 2;
  for (let k = 8; k < R.th + 30; k += 12) {
    g.beginPath();
    g.moveTo(outer[0][0] + k * 0.4, outer[0][1] + k);
    g.lineTo(outer[1][0], outer[1][1] + k);
    g.lineTo(outer[2][0] - k * 0.4, outer[2][1] + k);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.04)';
  for (let i = 0; i < 140; i++) {
    const t = rnd();
    const side = rnd() < 0.5 ? 0 : 2;
    const ax = outer[side][0] + (outer[1][0] - outer[side][0]) * t;
    const ay = outer[side][1] + (outer[1][1] - outer[side][1]) * t;
    g.fillRect(ax - 6, ay + 4 + rnd() * (R.th - 8), 12, 3);
  }
  g.restore();
  // 屋簷邊
  g.strokeStyle = '#3a3040';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(outer[0][0], outer[0][1]);
  g.lineTo(outer[1][0], outer[1][1]);
  g.lineTo(outer[2][0], outer[2][1]);
  g.stroke();
  // 閣樓的椽子
  g.save();
  poly(g, inner);
  g.clip();
  g.strokeStyle = 'rgba(30,18,10,0.9)';
  g.lineWidth = 12;
  const cy = inner[1][1] + 95;
  const lx = inner[0][0] + ((inner[0][1] - cy) / (inner[0][1] - inner[1][1])) * (inner[1][0] - inner[0][0]);
  g.beginPath();
  g.moveTo(lx, cy);
  g.lineTo(VW - lx, cy);
  g.stroke();
  g.lineWidth = 10;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(inner[1][0] + s * 120, cy);
    g.lineTo(inner[1][0] + s * 320, inner[0][1]);
    g.stroke();
  }
  g.restore();
}
function sky(g, rnd) {
  const gr = g.createLinearGradient(0, 0, 0, VH);
  gr.addColorStop(0, '#060a1c');
  gr.addColorStop(0.45, '#121b3e');
  gr.addColorStop(1, '#1c2350');
  g.fillStyle = gr;
  g.fillRect(0, 0, VW, VH);
  for (let i = 0; i < 160; i++) {
    const x = rnd() * VW, y = rnd() * 360, s = rnd() < 0.1 ? 2.2 : 1.2;
    g.fillStyle = `rgba(255,255,240,${0.3 + rnd() * 0.6})`;
    g.fillRect(x, y, s, s);
  }
  // 月亮
  const mx = 180, my = 112, mr = 48;
  const glow = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3);
  glow.addColorStop(0, 'rgba(255,250,220,0.35)');
  glow.addColorStop(1, 'rgba(255,250,220,0)');
  g.fillStyle = glow;
  g.fillRect(mx - mr * 3, my - mr * 3, mr * 6, mr * 6);
  g.fillStyle = '#f6f0d2';
  g.beginPath();
  g.arc(mx, my, mr, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(180,170,140,0.35)';
  for (const [cx, cy, cr] of [[-14, -10, 10], [12, 8, 14], [-6, 20, 7], [20, -18, 6]]) {
    g.beginPath();
    g.arc(mx + cx, my + cy, cr, 0, TAU);
    g.fill();
  }
  // 雲
  g.fillStyle = 'rgba(20,24,50,0.75)';
  for (const [x, y, w] of [[120, 150, 160], [300, 90, 120], [1250, 60, 200], [1480, 150, 150]]) {
    ellipse(g, x, y, w / 2, 10);
    g.fill();
    ellipse(g, x + w * 0.15, y - 8, w / 4, 9);
    g.fill();
  }
}

/* ---------------- 家具 ---------------- */
const BOOKS = ['#5a1e1e', '#1e3a2a', '#2a2a4a', '#5a4a1e', '#3a1e3a', '#4a3020', '#203848', '#6a5a40', '#2e4a3a'];
const PROPS = {
  window(g, p, rnd) {
    const { x, y, w, h } = p;
    g.fillStyle = '#2b1d14';
    archPath(g, x - 10, y - 10, w + 20, h + 20);
    g.fill();
    const sk = g.createLinearGradient(0, y, 0, y + h);
    sk.addColorStop(0, '#0b1230');
    sk.addColorStop(1, '#27346a');
    g.fillStyle = sk;
    archPath(g, x, y, w, h);
    g.fill();
    g.save();
    archPath(g, x, y, w, h);
    g.clip();
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(255,255,240,${0.3 + rnd() * 0.6})`;
      g.fillRect(x + rnd() * w, y + rnd() * h * 0.6, 1.6, 1.6);
    }
    if (p.moon) {
      const mx = x + w * 0.64, my = y + w * 0.62, mr = w * 0.2;
      const gl = g.createRadialGradient(mx, my, mr, mx, my, mr * 3);
      gl.addColorStop(0, 'rgba(255,250,220,0.4)');
      gl.addColorStop(1, 'rgba(255,250,220,0)');
      g.fillStyle = gl;
      g.fillRect(x, y, w, h);
      g.fillStyle = '#f4efd2';
      g.beginPath();
      g.arc(mx, my, mr, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(170,160,130,0.35)';
      g.beginPath();
      g.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.25, 0, TAU);
      g.arc(mx + mr * 0.35, my + mr * 0.3, mr * 0.18, 0, TAU);
      g.fill();
    }
    // 遠方的枯樹
    g.strokeStyle = '#05060c';
    g.lineCap = 'round';
    const tx = x + w * 0.3, ty = y + h;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(tx + 4, ty - h * 0.35);
    g.stroke();
    g.lineWidth = 3;
    for (const [a, l] of [[-0.9, 0.22], [-0.3, 0.26], [0.5, 0.2], [1.0, 0.16]]) {
      g.beginPath();
      g.moveTo(tx + 3, ty - h * 0.28);
      g.lineTo(tx + 3 + Math.sin(a) * h * l, ty - h * 0.28 - Math.cos(a) * h * l);
      g.stroke();
    }
    g.fillStyle = '#05060c';
    g.fillRect(x, y + h - 14, w, 14);
    g.restore();
    // 窗格
    g.strokeStyle = '#2b1d14';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x + w / 2, y + 4);
    g.lineTo(x + w / 2, y + h);
    g.moveTo(x, y + h * 0.48);
    g.lineTo(x + w, y + h * 0.48);
    g.moveTo(x, y + h * 0.74);
    g.lineTo(x + w, y + h * 0.74);
    g.stroke();
    g.fillStyle = '#4a3324';
    g.fillRect(x - 16, y + h + 6, w + 32, 10);
    // 窗簾
    const cur = p.cur || '#5a1820';
    for (const s of [-1, 1]) {
      const cx = s < 0 ? x - 28 : x + w + 28;
      const cw = w * 0.36;
      const pts = s < 0
        ? [[cx, y - 26], [cx + cw, y - 26], [cx + cw * 0.55, y + h * 0.6], [cx + cw * 0.9, y + h + 20], [cx, y + h + 20]]
        : [[cx, y - 26], [cx - cw, y - 26], [cx - cw * 0.55, y + h * 0.6], [cx - cw * 0.9, y + h + 20], [cx, y + h + 20]];
      const cg = g.createLinearGradient(cx - cw, 0, cx + cw, 0);
      cg.addColorStop(0, mix(cur, -0.4));
      cg.addColorStop(0.5, cur);
      cg.addColorStop(1, mix(cur, -0.4));
      g.fillStyle = cg;
      poly(g, pts);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.lineWidth = 2;
      for (let k = 1; k < 4; k++) {
        g.beginPath();
        g.moveTo(cx + s * -1 * (cw * k) / 4.5, y - 20);
        g.quadraticCurveTo(cx - s * (cw * k) / 7, y + h * 0.6, cx - s * (cw * k) / 4.2, y + h + 18);
        g.stroke();
      }
      g.fillStyle = '#c8a050';
      g.fillRect(cx - s * cw * 0.6 - 8, y + h * 0.58, 16, 6);
    }
    g.fillStyle = mix(cur, -0.25);
    g.fillRect(x - 34, y - 36, w + 68, 18);
    for (let xx = x - 30; xx < x + w + 30; xx += 22) {
      g.beginPath();
      g.arc(xx + 11, y - 18, 11, 0, Math.PI);
      g.fill();
    }
  },
  portrait(g, p) {
    const { x, y, w, h } = p;
    const fg = g.createLinearGradient(x, y, x + w, y + h);
    fg.addColorStop(0, '#9a7a3a');
    fg.addColorStop(0.5, '#5a4218');
    fg.addColorStop(1, '#8a6a2a');
    g.fillStyle = fg;
    g.fillRect(x - 14, y - 14, w + 28, h + 28);
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 2;
    g.strokeRect(x - 6, y - 6, w + 12, h + 12);
    g.fillStyle = '#b8964a';
    for (const [cx, cy] of [[x - 7, y - 7], [x + w + 7, y - 7], [x - 7, y + h + 7], [x + w + 7, y + h + 7]]) {
      g.beginPath();
      g.arc(cx, cy, 6, 0, TAU);
      g.fill();
    }
    const bg = g.createRadialGradient(x + w / 2, y + h * 0.4, 5, x + w / 2, y + h / 2, h * 0.7);
    bg.addColorStop(0, '#3e3226');
    bg.addColorStop(1, '#130f0b');
    g.fillStyle = bg;
    g.fillRect(x, y, w, h);
    const cx = x + w / 2;
    if (p.sub === 'land') {
      g.fillStyle = '#d8d2b0';
      g.beginPath();
      g.arc(x + w * 0.7, y + h * 0.3, w * 0.1, 0, TAU);
      g.fill();
      g.fillStyle = '#0c0a08';
      g.beginPath();
      g.moveTo(x, y + h);
      g.quadraticCurveTo(x + w * 0.4, y + h * 0.55, x + w, y + h * 0.8);
      g.lineTo(x + w, y + h);
      g.fill();
      g.strokeStyle = '#0c0a08';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x + w * 0.3, y + h * 0.75);
      g.lineTo(x + w * 0.32, y + h * 0.4);
      g.lineTo(x + w * 0.2, y + h * 0.3);
      g.moveTo(x + w * 0.32, y + h * 0.5);
      g.lineTo(x + w * 0.45, y + h * 0.38);
      g.stroke();
      return;
    }
    const hy = y + h * 0.4, hr = w * 0.2;
    // 肩膀
    g.fillStyle = p.sub === 'lady' ? '#22382a' : '#14141c';
    g.beginPath();
    g.moveTo(x + w * 0.12, y + h);
    g.quadraticCurveTo(cx, y + h * 0.5, x + w * 0.88, y + h);
    g.fill();
    if (p.sub === 'man') {
      g.fillStyle = '#d8d0c0';
      poly(g, [[cx - w * 0.08, y + h * 0.62], [cx + w * 0.08, y + h * 0.62], [cx, y + h * 0.8]]);
      g.fill();
    }
    // 頭
    g.fillStyle = '#a89478';
    ellipse(g, cx, hy, hr, hr * 1.25);
    g.fill();
    g.fillStyle = p.sub === 'lady' ? '#2a1a10' : '#18100a';
    if (p.sub === 'lady') {
      ellipse(g, cx, hy - hr * 0.9, hr * 0.7, hr * 0.5);
      g.fill();
      g.beginPath();
      g.arc(cx, hy - hr * 0.2, hr * 1.08, Math.PI * 1.05, Math.PI * 1.95);
      g.fill();
    } else {
      g.beginPath();
      g.arc(cx, hy - hr * 0.25, hr * 1.04, Math.PI * 1.1, Math.PI * 1.9);
      g.fill();
      g.fillRect(cx - hr * 0.5, hy + hr * 0.45, hr, hr * 0.16);
    }
    // 眼睛（有點恐怖）
    g.fillStyle = '#0a0806';
    ellipse(g, cx - hr * 0.4, hy, hr * 0.17, hr * 0.12);
    g.fill();
    ellipse(g, cx + hr * 0.4, hy, hr * 0.17, hr * 0.12);
    g.fill();
    g.fillStyle = 'rgba(255,240,200,0.7)';
    g.fillRect(cx - hr * 0.42, hy - 1, 2, 2);
    g.fillRect(cx + hr * 0.38, hy - 1, 2, 2);
    // 亮光漆反光
    const vg = g.createLinearGradient(x, y, x + w, y + h);
    vg.addColorStop(0, 'rgba(255,255,255,0.08)');
    vg.addColorStop(0.3, 'rgba(255,255,255,0)');
    g.fillStyle = vg;
    g.fillRect(x, y, w, h);
  },
  mirror(g, p) {
    const { x, y, w, h } = p;
    const cx = x + w / 2, cy = y + h / 2;
    g.fillStyle = '#8a6a2a';
    ellipse(g, cx, cy, w / 2 + 12, h / 2 + 12);
    g.fill();
    g.fillStyle = '#5a4218';
    ellipse(g, cx, cy, w / 2 + 5, h / 2 + 5);
    g.fill();
    const mg = g.createLinearGradient(x, y, x + w, y + h);
    mg.addColorStop(0, '#3a4450');
    mg.addColorStop(0.5, '#1a2028');
    mg.addColorStop(1, '#2a323c');
    g.fillStyle = mg;
    ellipse(g, cx, cy, w / 2, h / 2);
    g.fill();
    g.save();
    ellipse(g, cx, cy, w / 2, h / 2);
    g.clip();
    g.fillStyle = 'rgba(255,255,255,0.1)';
    poly(g, [[x, y + h * 0.3], [x + w * 0.4, y], [x + w * 0.6, y], [x, y + h * 0.5]]);
    g.fill();
    // 鏡子裡淡淡的臉
    g.fillStyle = 'rgba(200,230,255,0.07)';
    ellipse(g, cx, cy, w * 0.22, h * 0.2);
    g.fill();
    g.restore();
  },
  chandelier(g, p) {
    const { x, y, drop } = p;
    const cy = y + drop;
    g.strokeStyle = '#3a3226';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, cy - 20);
    g.stroke();
    g.strokeStyle = '#5a4a30';
    g.lineWidth = 4;
    for (const s of [-1, 1]) {
      for (const k of [1, 2]) {
        const ax = x + s * 42 * k, ay = cy - k * 4;
        g.beginPath();
        g.moveTo(x, cy + 6);
        g.bezierCurveTo(x + s * 20 * k, cy + 30, ax, ay + 26, ax, ay + 4);
        g.stroke();
        g.fillStyle = '#6a5838';
        ellipse(g, ax, ay + 2, 9, 4);
        g.fill();
        g.fillStyle = '#d8d0b8';
        g.fillRect(ax - 3, ay - 20, 6, 22);
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.fillRect(ax - 3, ay - 20, 2, 10);
        g.strokeStyle = '#111';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(ax, ay - 20);
        g.lineTo(ax, ay - 25);
        g.stroke();
        g.strokeStyle = '#5a4a30';
        g.lineWidth = 4;
        // 水晶
        g.fillStyle = 'rgba(200,220,255,0.5)';
        poly(g, [[ax, ay + 12], [ax + 3, ay + 18], [ax, ay + 24], [ax - 3, ay + 18]]);
        g.fill();
      }
    }
    g.fillStyle = '#5a4a30';
    ellipse(g, x, cy, 13, 22);
    g.fill();
    g.fillStyle = '#7a6848';
    ellipse(g, x, cy - 8, 6, 10);
    g.fill();
    g.strokeStyle = 'rgba(220,220,230,0.22)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x - 84, cy - 10);
    g.quadraticCurveTo(x - 40, cy + 10, x, cy - 15);
    g.quadraticCurveTo(x + 40, cy + 12, x + 84, cy - 10);
    g.stroke();
  },
  clock(g, p) {
    const { x, y } = p;
    const w = 74, h = 270, x0 = x - w / 2, y0 = y - h;
    const wood = g.createLinearGradient(x0, 0, x0 + w, 0);
    wood.addColorStop(0, '#2a180e');
    wood.addColorStop(0.5, '#4a2c18');
    wood.addColorStop(1, '#2a180e');
    g.fillStyle = wood;
    g.fillRect(x0 + 8, y0 + 80, w - 16, h - 110);
    g.fillRect(x0, y - 34, w, 34);
    g.fillRect(x0 - 2, y0 + 6, w + 4, 80);
    g.beginPath();
    g.arc(x, y0 + 10, w / 2 + 2, Math.PI, 0);
    g.fill();
    g.fillStyle = '#b8964a';
    g.beginPath();
    g.arc(x, y0 - 30, 5, 0, TAU);
    g.fill();
    // 鐘面
    g.fillStyle = '#d8ccaa';
    g.beginPath();
    g.arc(x, y0 + 46, 26, 0, TAU);
    g.fill();
    g.strokeStyle = '#8a6a2a';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#2a1a10';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.fillRect(x + Math.sin(a) * 20 - 1, y0 + 46 - Math.cos(a) * 20 - 1, 2.5, 2.5);
    }
    g.strokeStyle = '#1a0f08';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(x, y0 + 46);
    g.lineTo(x - 3, y0 + 30);
    g.moveTo(x, y0 + 46);
    g.lineTo(x - 1, y0 + 25);
    g.stroke();
    // 鐘擺窗
    g.fillStyle = '#0e0b10';
    g.fillRect(x - 17, y0 + 100, 34, 110);
    g.strokeStyle = '#8a6a2a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y0 + 104);
    g.lineTo(x + 6, y0 + 186);
    g.stroke();
    g.fillStyle = '#b8964a';
    g.beginPath();
    g.arc(x + 6, y0 + 190, 10, 0, TAU);
    g.fill();
  },
  table(g, p) {
    const { x, y, w } = p;
    g.fillStyle = '#3a2416';
    g.fillRect(x - w / 2, y - 84, w, 10);
    g.fillRect(x - w / 2 + 8, y - 74, 7, 74);
    g.fillRect(x + w / 2 - 15, y - 74, 7, 74);
    g.fillRect(x - w / 2 + 8, y - 30, w - 16, 5);
    // 花瓶與枯花
    g.fillStyle = '#2d4a6a';
    g.beginPath();
    g.moveTo(x - 10, y - 84);
    g.quadraticCurveTo(x - 22, y - 110, x - 7, y - 128);
    g.lineTo(x + 7, y - 128);
    g.quadraticCurveTo(x + 22, y - 110, x + 10, y - 84);
    g.fill();
    g.strokeStyle = '#3a3020';
    g.lineWidth = 2;
    for (const [dx, h, d] of [[-14, 50, -1], [0, 62, 1], [14, 46, 1]]) {
      g.beginPath();
      g.moveTo(x, y - 128);
      g.quadraticCurveTo(x + dx, y - 128 - h, x + dx + d * 12, y - 128 - h + 14);
      g.stroke();
      g.fillStyle = '#4a2a30';
      g.beginPath();
      g.arc(x + dx + d * 12, y - 128 - h + 16, 5, 0, TAU);
      g.fill();
    }
  },
  armchair(g, p) {
    const { x, y } = p;
    const col = p.col || '#3e2a46';
    g.fillStyle = '#2a180e';
    g.fillRect(x - 36, y - 16, 7, 16);
    g.fillRect(x + 29, y - 16, 7, 16);
    g.fillStyle = col;
    rr(g, x - 34, y - 140, 68, 100, 18);
    g.fill();
    g.fillStyle = mix(col, -0.25);
    rr(g, x - 44, y - 100, 18, 70, 8);
    g.fill();
    rr(g, x + 26, y - 100, 18, 70, 8);
    g.fill();
    g.fillStyle = mix(col, 0.1);
    rr(g, x - 40, y - 52, 80, 36, 8);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 2;
    for (const [bx, by] of [[-14, -115], [14, -115], [0, -95]]) {
      g.beginPath();
      g.arc(x + bx, y + by, 2, 0, TAU);
      g.stroke();
    }
  },
  coatrack(g, p) {
    const { x, y } = p;
    g.strokeStyle = '#3a2416';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - 200);
    g.moveTo(x - 26, y);
    g.lineTo(x, y - 30);
    g.lineTo(x + 26, y);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x, y - 180);
    g.lineTo(x - 18, y - 194);
    g.moveTo(x, y - 180);
    g.lineTo(x + 18, y - 194);
    g.stroke();
    // 大衣
    g.fillStyle = '#1e2230';
    g.beginPath();
    g.moveTo(x - 6, y - 186);
    g.quadraticCurveTo(x - 40, y - 150, x - 30, y - 60);
    g.lineTo(x + 26, y - 64);
    g.quadraticCurveTo(x + 34, y - 150, x + 6, y - 186);
    g.fill();
    // 帽子
    g.fillStyle = '#14141a';
    g.fillRect(x - 20, y - 206, 40, 6);
    g.fillRect(x - 13, y - 228, 26, 22);
  },
  door(g, p) {
    const { x, y, w, h } = p;
    g.fillStyle = '#20140c';
    g.fillRect(x - 8, y - h - 10, w + 16, h + 10);
    const dg = g.createLinearGradient(x, 0, x + w, 0);
    const base = p.exit ? '#5a3520' : '#43291a';
    dg.addColorStop(0, mix(base, -0.2));
    dg.addColorStop(0.5, base);
    dg.addColorStop(1, mix(base, -0.25));
    g.fillStyle = dg;
    g.fillRect(x, y - h, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 3;
    g.strokeRect(x + 10, y - h + 12, w - 20, h * 0.38);
    g.strokeRect(x + 10, y - h * 0.5, w - 20, h * 0.42);
    g.fillStyle = '#c8a050';
    g.beginPath();
    g.arc(x + w - 14, y - h * 0.48, 4.5, 0, TAU);
    g.fill();
    if (p.exit && p.crest !== false) {
      // 門楣上的雕花
      g.fillStyle = '#7a5a30';
      g.beginPath();
      g.arc(x + w / 2, y - h - 10, 18, Math.PI, 0);
      g.fill();
      g.fillStyle = '#20140c';
      g.beginPath();
      g.arc(x + w / 2, y - h - 10, 9, Math.PI, 0);
      g.fill();
    }
  },
  web(g, p) {
    const { x, y, s } = p;
    const sx = p.c.includes('r') ? -1 : 1, sy = p.c.includes('b') ? -1 : 1;
    g.strokeStyle = 'rgba(225,225,235,0.3)';
    g.lineWidth = 1.2;
    const rays = 6;
    const ang = [];
    for (let i = 0; i <= rays; i++) ang.push((i / rays) * (Math.PI / 2));
    for (const a of ang) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + sx * Math.cos(a) * s, y + sy * Math.sin(a) * s);
      g.stroke();
    }
    for (let k = 1; k <= 5; k++) {
      const r = (s * k) / 5.6;
      g.beginPath();
      for (let i = 0; i < ang.length; i++) {
        const px = x + sx * Math.cos(ang[i]) * r, py = y + sy * Math.sin(ang[i]) * r;
        if (i === 0) g.moveTo(px, py);
        else {
          const pa = (ang[i] + ang[i - 1]) / 2;
          g.quadraticCurveTo(x + sx * Math.cos(pa) * r * 0.85, y + sy * Math.sin(pa) * r * 0.85, px, py);
        }
      }
      g.stroke();
    }
  },
  shelf(g, p, rnd) {
    const { x, y, w, h } = p;
    g.fillStyle = '#2e1c12';
    g.fillRect(x, y - h, w, h);
    g.fillStyle = '#170e08';
    g.fillRect(x + 10, y - h + 16, w - 20, h - 30);
    g.fillStyle = '#4a2e1c';
    g.fillRect(x - 6, y - h - 12, w + 12, 16);
    const rows = Math.floor((h - 30) / 84);
    for (let r = 0; r < rows; r++) {
      const ys = y - 14 - r * 84;
      g.fillStyle = '#4a2e1c';
      g.fillRect(x + 6, ys, w - 12, 8);
      let bx = x + 12;
      while (bx < x + w - 18) {
        const roll = rnd();
        if (roll < 0.07) {
          // 骷髏頭
          g.fillStyle = '#c8c0a8';
          g.beginPath();
          g.arc(bx + 12, ys - 16, 11, 0, TAU);
          g.fill();
          g.fillRect(bx + 6, ys - 9, 12, 8);
          g.fillStyle = '#111';
          g.beginPath();
          g.arc(bx + 8, ys - 17, 3, 0, TAU);
          g.arc(bx + 16, ys - 17, 3, 0, TAU);
          g.fill();
          bx += 28;
          continue;
        }
        if (roll < 0.12) {
          // 罐子
          g.fillStyle = 'rgba(120,170,140,0.6)';
          g.fillRect(bx + 2, ys - 34, 18, 34);
          g.fillStyle = '#3a2416';
          g.fillRect(bx, ys - 38, 22, 6);
          bx += 26;
          continue;
        }
        const bw = 9 + rnd() * 13, bh = 50 + rnd() * 24;
        const col = BOOKS[Math.floor(rnd() * BOOKS.length)];
        if (rnd() < 0.06 && bx < x + w - 40) {
          g.save();
          g.translate(bx, ys);
          g.rotate(0.3);
          g.fillStyle = col;
          g.fillRect(0, -bh, bw, bh);
          g.restore();
          bx += bw + 14;
          continue;
        }
        g.fillStyle = col;
        g.fillRect(bx, ys - bh, bw - 1.5, bh);
        g.fillStyle = 'rgba(220,180,90,0.35)';
        g.fillRect(bx, ys - bh + 6, bw - 1.5, 2);
        g.fillRect(bx, ys - 10, bw - 1.5, 2);
        bx += bw;
      }
    }
  },
  ladder(g, p) {
    const { x, y, h } = p;
    g.strokeStyle = '#5a3a24';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 36, y - h);
    g.moveTo(x + 30, y);
    g.lineTo(x + 66, y - h);
    g.stroke();
    g.lineWidth = 4;
    for (let k = 30; k < h; k += 40) {
      const t = k / h;
      g.beginPath();
      g.moveTo(x + 36 * t, y - k);
      g.lineTo(x + 30 + 36 * t, y - k);
      g.stroke();
    }
  },
  globe(g, p) {
    const { x, y } = p;
    g.strokeStyle = '#3a2416';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x - 24, y);
    g.lineTo(x, y - 50);
    g.lineTo(x + 24, y);
    g.moveTo(x, y - 50);
    g.lineTo(x, y - 70);
    g.stroke();
    const gg = g.createRadialGradient(x - 10, y - 108, 4, x, y - 100, 34);
    gg.addColorStop(0, '#4a7a8a');
    gg.addColorStop(1, '#1a3a4a');
    g.fillStyle = gg;
    g.beginPath();
    g.arc(x, y - 100, 32, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(140,120,60,0.6)';
    ellipse(g, x - 8, y - 110, 12, 8, 0.4);
    g.fill();
    ellipse(g, x + 12, y - 92, 9, 12, -0.3);
    g.fill();
    g.strokeStyle = '#b8964a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(x, y - 100, 38, Math.PI * 0.6, Math.PI * 2.4);
    g.stroke();
  },
  lamp(g, p) {
    const { x, y } = p;
    g.fillStyle = '#2a1a10';
    ellipse(g, x, y - 4, 20, 5);
    g.fill();
    g.fillRect(x - 2.5, y - 190, 5, 186);
    g.fillStyle = '#6a5040';
    poly(g, [[x - 18, y - 230], [x + 18, y - 230], [x + 32, y - 186], [x - 32, y - 186]]);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let k = -28; k <= 28; k += 8) g.fillRect(x + k, y - 186, 2, 7);
  },
  desk(g, p) {
    const { x, y, w } = p;
    g.fillStyle = '#3a2416';
    g.fillRect(x, y - 82, w, 12);
    g.fillRect(x + 6, y - 70, 8, 70);
    g.fillStyle = '#33200f';
    g.fillRect(x + w - 70, y - 70, 64, 70);
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 2;
    g.strokeRect(x + w - 64, y - 64, 52, 26);
    g.strokeRect(x + w - 64, y - 34, 52, 26);
    g.fillStyle = '#c8a050';
    g.fillRect(x + w - 42, y - 52, 8, 3);
    g.fillRect(x + w - 42, y - 22, 8, 3);
    // 桌上
    g.fillStyle = '#c8c0a0';
    g.save();
    g.translate(x + 40, y - 84);
    g.rotate(-0.08);
    g.fillRect(0, -2, 44, 3);
    g.restore();
    for (let i = 0; i < 3; i++) {
      g.fillStyle = BOOKS[i * 2];
      g.fillRect(x + 100, y - 92 - i * 9, 46 - i * 6, 9);
    }
    g.fillStyle = '#1a1a22';
    g.fillRect(x + 160, y - 96, 12, 14);
    g.fillStyle = '#d8d0b8';
    g.fillRect(x + 22, y - 112, 7, 30);
  },
  fireplace(g, p, rnd) {
    const { x, y, w, h } = p;
    const x0 = x - w / 2;
    g.fillStyle = '#4a4440';
    g.fillRect(x0, y - h, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    for (let yy = y - h + 26; yy < y; yy += 26) {
      g.beginPath();
      g.moveTo(x0, yy);
      g.lineTo(x0 + w, yy);
      g.stroke();
      for (let xx = x0 + (((yy / 26) | 0) % 2 ? 20 : 0); xx < x0 + w; xx += 40) {
        g.beginPath();
        g.moveTo(xx, yy - 26);
        g.lineTo(xx, yy);
        g.stroke();
      }
    }
    g.fillStyle = '#5a3a24';
    g.fillRect(x0 - 16, y - h - 14, w + 32, 18);
    const fw = w * 0.6, fh = h * 0.6;
    g.fillStyle = '#0a0705';
    archPath(g, x - fw / 2, y - fh, fw, fh);
    g.fill();
    const eg = g.createRadialGradient(x, y - 8, 4, x, y - 8, fw * 0.5);
    eg.addColorStop(0, 'rgba(255,120,40,0.65)');
    eg.addColorStop(0.5, 'rgba(160,50,20,0.3)');
    eg.addColorStop(1, 'rgba(60,20,10,0)');
    g.fillStyle = eg;
    g.fillRect(x - fw / 2, y - fh, fw, fh);
    g.fillStyle = '#2a1a10';
    g.save();
    g.translate(x, y - 10);
    g.rotate(0.12);
    g.fillRect(-36, -6, 72, 12);
    g.rotate(-0.3);
    g.fillRect(-30, -12, 60, 10);
    g.restore();
    for (let i = 0; i < 10; i++) {
      g.fillStyle = `rgba(255,${120 + rnd() * 80},40,${0.5 + rnd() * 0.4})`;
      g.fillRect(x - 30 + rnd() * 60, y - 8 - rnd() * 10, 3, 3);
    }
    g.fillStyle = '#d8d0b8';
    g.fillRect(x0 + 14, y - h - 46, 8, 32);
    g.fillRect(x0 + w - 22, y - h - 46, 8, 32);
    g.fillStyle = '#3a2416';
    rr(g, x - 20, y - h - 52, 40, 38, 8);
    g.fill();
    g.fillStyle = '#d8ccaa';
    g.beginPath();
    g.arc(x, y - h - 34, 11, 0, TAU);
    g.fill();
  },
  dtable(g, p) {
    const { x, y, w } = p;
    const top = y - 78;
    // 高背椅（在桌子後面）
    g.fillStyle = '#2a160f';
    for (let cx = x - w / 2 + 50; cx < x + w / 2 - 20; cx += 90) {
      rr(g, cx - 22, top - 74, 44, 80, 10);
      g.fill();
      g.fillStyle = '#5a1e22';
      rr(g, cx - 15, top - 66, 30, 54, 8);
      g.fill();
      g.fillStyle = '#2a160f';
    }
    for (const s of [-1, 1]) {
      const cx = x + s * (w / 2 + 34);
      g.fillStyle = '#2a160f';
      g.fillRect(cx - 4 * s - 3, top - 90, 8, 168);
      g.fillRect(cx - 24 * (s > 0 ? 0 : 1), top + 10, 28, 8);
      g.fillRect(cx + (s > 0 ? 16 : -20), top + 18, 5, 60);
    }
    // 桌巾
    g.fillStyle = '#8a8070';
    g.fillRect(x - w / 2, top, w, 12);
    g.beginPath();
    g.moveTo(x - w / 2, top + 10);
    for (let xx = x - w / 2; xx <= x + w / 2; xx += 40) g.quadraticCurveTo(xx + 20, top + 62, xx + 40, top + 44);
    g.lineTo(x + w / 2, top + 10);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.2)';
    for (let xx = x - w / 2 + 20; xx < x + w / 2; xx += 40) g.fillRect(xx, top + 14, 3, 36);
    g.fillStyle = '#2a160f';
    g.fillRect(x - w / 2 + 14, top + 48, 10, 30);
    g.fillRect(x + w / 2 - 24, top + 48, 10, 30);
    // 盤子、杯子、燭台、罩子
    for (let xx = x - w / 2 + 50; xx < x + w / 2 - 20; xx += 90) {
      g.fillStyle = '#c8c4b8';
      ellipse(g, xx, top - 2, 20, 4);
      g.fill();
      g.fillStyle = '#8a7a50';
      poly(g, [[xx + 26, top - 2], [xx + 30, top - 2], [xx + 30, top - 12], [xx + 36, top - 24], [xx + 20, top - 24], [xx + 26, top - 12]]);
      g.fill();
    }
    for (const cx of [x - w * 0.22, x + w * 0.22]) {
      g.strokeStyle = '#8a7a50';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, top);
      g.lineTo(cx, top - 40);
      g.moveTo(cx - 20, top - 50);
      g.quadraticCurveTo(cx, top - 28, cx + 20, top - 50);
      g.stroke();
      g.fillStyle = '#d8d0b8';
      for (const dx of [-20, 0, 20]) g.fillRect(cx + dx - 3, top - (dx ? 70 : 76), 6, dx ? 20 : 34);
    }
    g.fillStyle = '#9a9488';
    g.beginPath();
    g.arc(x, top - 2, 26, Math.PI, 0);
    g.fill();
    g.fillStyle = '#c8c4b8';
    g.beginPath();
    g.arc(x, top - 30, 4, 0, TAU);
    g.fill();
  },
  piano(g, p) {
    const { x, y, w } = p;
    g.fillStyle = '#1a1210';
    g.fillRect(x, y - 150, w, 150);
    g.fillStyle = '#2a1c16';
    g.fillRect(x - 6, y - 160, w + 12, 14);
    g.fillStyle = '#a8a090';
    g.fillRect(x + 10, y - 86, w - 20, 14);
    g.fillStyle = '#111';
    for (let k = x + 16; k < x + w - 16; k += 14) if ((k / 14) % 7 !== 3) g.fillRect(k, y - 86, 6, 8);
    g.fillStyle = '#0e0a08';
    g.fillRect(x + 10, y - 66, w - 20, 50);
    g.fillStyle = '#c8c0a0';
    poly(g, [[x + w / 2 - 30, y - 100], [x + w / 2 + 30, y - 100], [x + w / 2 + 26, y - 140], [x + w / 2 - 34, y - 138]]);
    g.fill();
    g.fillStyle = '#d8d0b8';
    g.fillRect(x + 12, y - 188, 7, 28);
    g.fillRect(x + w - 19, y - 188, 7, 28);
  },
  bed(g, p) {
    const { x, y, w } = p;
    g.fillStyle = '#3a2416';
    rr(g, x, y - 126, 26, 126, 6);
    g.fill();
    g.beginPath();
    g.arc(x + 13, y - 126, 13, Math.PI, 0);
    g.fill();
    g.fillRect(x + w - 22, y - 80, 22, 80);
    g.fillStyle = '#d8d0c0';
    rr(g, x + 22, y - 74, w - 40, 30, 8);
    g.fill();
    g.fillStyle = '#e8e2d4';
    rr(g, x + 28, y - 92, 56, 24, 10);
    g.fill();
    // 被子
    g.fillStyle = '#3a4a7a';
    g.beginPath();
    g.moveTo(x + 70, y - 76);
    g.lineTo(x + w - 18, y - 76);
    g.lineTo(x + w - 14, y - 26);
    g.quadraticCurveTo(x + w * 0.55, y - 16, x + 66, y - 30);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,230,160,0.25)';
    g.lineWidth = 2;
    for (let xx = x + 100; xx < x + w - 20; xx += 34) {
      g.beginPath();
      g.moveTo(xx, y - 76);
      g.lineTo(xx + 4, y - 24);
      g.stroke();
    }
    g.fillStyle = '#2a1a10';
    g.fillRect(x + 6, y - 10, 8, 10);
    g.fillRect(x + w - 16, y - 10, 8, 10);
  },
  wardrobe(g, p) {
    const { x, y, w, h } = p;
    g.fillStyle = '#2e1c12';
    g.fillRect(x, y - h, w, h);
    g.fillStyle = '#3e2618';
    g.fillRect(x - 6, y - h - 12, w + 12, 14);
    g.fillRect(x + 6, y - h + 10, w / 2 - 8, h - 26);
    // 右邊的門開了一條縫
    g.fillStyle = '#05030a';
    g.fillRect(x + w / 2 + 2, y - h + 10, 12, h - 26);
    g.fillStyle = '#3e2618';
    poly(g, [[x + w / 2 + 14, y - h + 10], [x + w - 2, y - h + 4], [x + w - 2, y - 10], [x + w / 2 + 14, y - 16]]);
    g.fill();
    g.fillStyle = '#c8a050';
    g.fillRect(x + w / 2 - 8, y - h / 2, 4, 12);
    g.fillRect(x + w / 2 + 18, y - h / 2, 4, 12);
    // 門縫裡有眼睛
    g.fillStyle = 'rgba(255,230,120,0.5)';
    g.fillRect(x + w / 2 + 5, y - h * 0.62, 3, 3);
    g.fillRect(x + w / 2 + 10, y - h * 0.62, 3, 3);
    g.fillStyle = '#2a1a10';
    g.fillRect(x + 4, y - 8, 10, 8);
    g.fillRect(x + w - 14, y - 8, 10, 8);
  },
  horse(g, p) {
    const { x, y } = p;
    const c = '#7a4a2a';
    g.strokeStyle = '#4a2a14';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(x + 50, y - 60, 70, Math.PI * 0.28, Math.PI * 0.72);
    g.stroke();
    g.strokeStyle = c;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x + 26, y - 10);
    g.lineTo(x + 34, y - 44);
    g.moveTo(x + 74, y - 10);
    g.lineTo(x + 66, y - 44);
    g.stroke();
    g.fillStyle = c;
    ellipse(g, x + 50, y - 54, 34, 14);
    g.fill();
    g.beginPath();
    g.moveTo(x + 74, y - 60);
    g.lineTo(x + 86, y - 92);
    g.lineTo(x + 104, y - 86);
    g.lineTo(x + 92, y - 60);
    g.fill();
    g.fillStyle = '#2a1a10';
    g.fillRect(x + 76, y - 96, 10, 26);
    g.fillRect(x + 40, y - 70, 18, 8);
    g.fillRect(x + 14, y - 64, 8, 18);
  },
  crate(g, p) {
    const { x, y, w, h } = p;
    g.fillStyle = '#5a3e24';
    g.fillRect(x, y - h, w, h);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let yy = y - h + h / 3; yy < y; yy += h / 3) g.fillRect(x, yy, w, 2);
    g.strokeStyle = '#3a2614';
    g.lineWidth = 6;
    g.strokeRect(x + 3, y - h + 3, w - 6, h - 6);
    g.beginPath();
    g.moveTo(x + 6, y - 6);
    g.lineTo(x + w - 6, y - h + 6);
    g.stroke();
  },
  trunk(g, p) {
    const { x, y, w } = p;
    g.fillStyle = '#4a2e1c';
    g.fillRect(x, y - 50, w, 50);
    g.beginPath();
    g.moveTo(x, y - 50);
    g.quadraticCurveTo(x + w / 2, y - 84, x + w, y - 50);
    g.fill();
    g.fillStyle = '#2a1a10';
    g.fillRect(x + 18, y - 72, 10, 72);
    g.fillRect(x + w - 28, y - 72, 10, 72);
    g.fillStyle = '#b8964a';
    g.fillRect(x + w / 2 - 7, y - 56, 14, 14);
  },
  mannequin(g, p) {
    const { x, y } = p;
    g.strokeStyle = '#2a1a10';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x, y - 80);
    g.lineTo(x, y);
    g.moveTo(x - 22, y);
    g.lineTo(x, y - 20);
    g.lineTo(x + 22, y);
    g.stroke();
    g.fillStyle = '#7a6a5a';
    g.beginPath();
    g.moveTo(x - 24, y - 170);
    g.quadraticCurveTo(x - 30, y - 130, x - 18, y - 110);
    g.quadraticCurveTo(x - 30, y - 92, x - 22, y - 80);
    g.lineTo(x + 22, y - 80);
    g.quadraticCurveTo(x + 30, y - 92, x + 18, y - 110);
    g.quadraticCurveTo(x + 30, y - 130, x + 24, y - 170);
    g.closePath();
    g.fill();
    g.fillStyle = '#5a4a3a';
    g.fillRect(x - 5, y - 184, 10, 16);
    g.beginPath();
    g.arc(x, y - 186, 6, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, y - 168);
    g.lineTo(x, y - 82);
    g.stroke();
  },
  roundwin(g, p) {
    const { x, y, r } = p;
    g.fillStyle = '#2b1d14';
    g.beginPath();
    g.arc(x, y, r + 10, 0, TAU);
    g.fill();
    const sk = g.createLinearGradient(0, y - r, 0, y + r);
    sk.addColorStop(0, '#0b1230');
    sk.addColorStop(1, '#2a3870');
    g.fillStyle = sk;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,240,0.7)';
    for (const [dx, dy] of [[-20, -18], [14, -24], [22, 6], [-6, 20], [-26, 10]]) g.fillRect(x + dx, y + dy, 1.6, 1.6);
    g.strokeStyle = '#2b1d14';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(x + r, y);
    g.moveTo(x, y - r);
    g.lineTo(x, y + r);
    g.stroke();
  },
  bulb(g, p, rnd, def) {
    const top = def.roof ? roofUnderY(def.roof, p.x) : p.y;
    const by = top + p.drop;
    g.strokeStyle = '#111';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(p.x, top);
    g.lineTo(p.x, by - 10);
    g.stroke();
    g.fillStyle = '#3a3a3a';
    g.fillRect(p.x - 5, by - 12, 10, 10);
    g.fillStyle = 'rgba(220,220,200,0.45)';
    g.beginPath();
    g.arc(p.x, by + 6, 9, 0, TAU);
    g.fill();
  },
};

/* ================================================================== */
/* 不會動的光（光照圖）                                                  */
/* ================================================================== */
export function staticLights(g, lv) {
  const def = lv.def;
  const [ar, ag, ab] = def.ambient;
  g.fillStyle = `rgb(${ar},${ag},${ab})`;
  g.fillRect(0, 0, VW, VH);
  g.globalCompositeOperation = 'lighter';
  // 夜空（閣樓）
  if (def.sky && def.roof) {
    g.save();
    g.beginPath();
    g.rect(0, 0, VW, VH);
    const { outer } = roofTris(def.roof);
    g.moveTo(outer[0][0], outer[0][1]);
    g.lineTo(outer[2][0], outer[2][1]);
    g.lineTo(outer[1][0], outer[1][1]);
    g.closePath();
    g.clip('evenodd');
    g.fillStyle = 'rgba(110,120,170,1)';
    g.fillRect(0, 0, VW, def.roof.base);
    g.restore();
    radial(g, 180, 112, 210, [255, 245, 200], 0.5);
  }
  for (const p of def.props) {
    if (p.k === 'window') {
      // 窗戶本身亮、月光斜斜地照進來
      g.fillStyle = 'rgba(150,170,230,0.75)';
      archPath(g, p.x, p.y, p.w, p.h);
      g.fill();
      const floorY = p.y + p.h + 230;
      const sh = g.createLinearGradient(0, p.y, 0, floorY);
      sh.addColorStop(0, 'rgba(120,140,220,0.32)');
      sh.addColorStop(1, 'rgba(120,140,220,0)');
      g.fillStyle = sh;
      poly(g, [[p.x, p.y + p.w / 2], [p.x + p.w, p.y + p.w / 2], [p.x + p.w + 150, floorY], [p.x + 110, floorY]]);
      g.fill();
    } else if (p.k === 'roundwin') {
      radial(g, p.x, p.y, p.r * 2.4, [150, 170, 230], 0.55);
    } else if (p.k === 'fireplace') {
      radial(g, p.x, p.y - 30, 200, [255, 130, 60], 0.4);
    }
  }
  g.globalCompositeOperation = 'source-over';
}

export function radial(g, x, y, r, rgb, a) {
  const [cr, cg, cb] = rgb;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`);
  gr.addColorStop(0.5, `rgba(${cr},${cg},${cb},${a * 0.92})`);
  gr.addColorStop(0.8, `rgba(${cr},${cg},${cb},${a * 0.42})`);
  gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/* ================================================================== */
/* 小孩                                                                 */
/* ================================================================== */
// k: { x, y, dir, walk, stepPh, scared, alpha }；回傳蠟燭火焰的位置
export function drawKid(g, k, t) {
  const walking = k.walk > 0;
  const ph = k.stepPh || 0;
  const scared = k.scared > 0;
  const bob = walking ? Math.abs(Math.cos(ph)) * 2.5 : Math.sin(t * 2) * 0.8;
  g.save();
  g.globalAlpha = k.alpha == null ? 1 : k.alpha;
  g.translate(k.x + (scared ? Math.sin(t * 70) * 2.2 : 0), k.y);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  ellipse(g, 0, 0, 22, 5);
  g.fill();
  g.scale(k.dir, 1);
  // 腳
  const sw = walking ? Math.sin(ph) * 0.55 : 0;
  for (const [lx, a] of [[-6, sw], [6, -sw]]) {
    g.save();
    g.translate(lx, -30);
    g.rotate(a);
    g.fillStyle = '#6a8ac8';
    g.fillRect(-4.5, 0, 9, 26);
    g.fillStyle = '#c84a4a';
    ellipse(g, 2, 28, 8, 4.5);
    g.fill();
    g.restore();
  }
  g.translate(0, -bob);
  // 後面的手（抱著小熊）
  g.fillStyle = '#8a5a3a';
  g.beginPath();
  g.arc(-12, -44, 8, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(-17, -51, 3.5, 0, TAU);
  g.arc(-8, -52, 3.5, 0, TAU);
  g.fill();
  // 身體（睡衣）
  g.fillStyle = '#8aaee8';
  rr(g, -15, -64, 30, 38, 10);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 2.5;
  for (const yy of [-56, -46, -36]) {
    g.beginPath();
    g.moveTo(-14, yy);
    g.lineTo(14, yy);
    g.stroke();
  }
  // 頭
  const hy = -78;
  g.fillStyle = '#f2c9a0';
  g.beginPath();
  g.arc(0, hy, 15, 0, TAU);
  g.fill();
  g.fillStyle = '#5a3420';
  g.beginPath();
  g.arc(-2, hy - 3, 15, Math.PI * 0.95, Math.PI * 1.75);
  g.fill();
  // 睡帽
  const sway = Math.sin(t * 3 + ph * 0.5) * 3;
  g.fillStyle = '#d84a5a';
  g.beginPath();
  g.moveTo(-15, hy - 6);
  g.quadraticCurveTo(-6, hy - 30, -30 + sway, hy - 20);
  g.lineTo(12, hy - 10);
  g.closePath();
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-15, hy - 6);
  g.lineTo(12, hy - 10);
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(-31 + sway, hy - 19, 4.5, 0, TAU);
  g.fill();
  // 臉
  g.fillStyle = '#2a1a10';
  if (scared) {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(4, hy - 1, 4.5, 0, TAU);
    g.arc(11, hy - 1, 4, 0, TAU);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(5, hy - 1, 1.8, 0, TAU);
    g.arc(11.5, hy - 1, 1.6, 0, TAU);
    g.fill();
    ellipse(g, 7, hy + 8, 3, 4);
    g.fill();
  } else {
    g.beginPath();
    g.arc(5, hy - 1, 2, 0, TAU);
    g.arc(11, hy - 1, 1.8, 0, TAU);
    g.fill();
    g.strokeStyle = '#2a1a10';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(8, hy + 5, 3, 0.2, Math.PI - 0.2);
    g.stroke();
  }
  g.fillStyle = 'rgba(230,110,110,0.45)';
  g.beginPath();
  g.arc(3, hy + 4, 3, 0, TAU);
  g.fill();
  // 前面的手拿蠟燭
  g.strokeStyle = '#8aaee8';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(6, -56);
  g.lineTo(15, -46);
  g.stroke();
  g.fillStyle = '#f2c9a0';
  g.beginPath();
  g.arc(16, -45, 4, 0, TAU);
  g.fill();
  g.fillStyle = '#b8964a';
  ellipse(g, 17, -45, 9, 3);
  g.fill();
  g.fillStyle = '#eee6cc';
  g.fillRect(14, -62, 6, 17);
  g.restore();
  return { x: k.x + k.dir * 17, y: k.y - 64 - bob };
}
export function drawFlame(g, x, y, t, a = 1) {
  const f = 1 + Math.sin(t * 23) * 0.08 + Math.sin(t * 37) * 0.06;
  g.save();
  g.globalAlpha = a;
  const gl = g.createRadialGradient(x, y, 0, x, y, 22);
  gl.addColorStop(0, 'rgba(255,200,120,0.5)');
  gl.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = gl;
  g.fillRect(x - 22, y - 22, 44, 44);
  g.translate(x, y);
  g.scale(f, f);
  const fg = g.createLinearGradient(0, -12, 0, 2);
  fg.addColorStop(0, 'rgba(255,240,170,0.95)');
  fg.addColorStop(0.6, 'rgba(255,170,60,0.95)');
  fg.addColorStop(1, 'rgba(255,90,20,0.8)');
  g.fillStyle = fg;
  g.beginPath();
  g.moveTo(0, -13);
  g.quadraticCurveTo(5, -3, 0, 2);
  g.quadraticCurveTo(-5, -3, 0, -13);
  g.fill();
  g.restore();
}

/* ================================================================== */
/* 鬼                                                                   */
/* ================================================================== */
export const GHOST_COL = { wisp: '#cfefff', bat: '#c58cff', big: '#b48cff' };
const EYE_COL = { wisp: [180, 250, 255], bat: [255, 70, 70], big: [210, 255, 120] };

function eyePos(gh) {
  const r = gh.r, f = gh.face || 1;
  if (gh.type === 'bat') return [[f * r * 0.25 - r * 0.22, -r * 0.1], [f * r * 0.25 + r * 0.22, -r * 0.1]];
  if (gh.type === 'big') return [[f * r * 0.12 - r * 0.18, -r * 0.62], [f * r * 0.12 + r * 0.18, -r * 0.62]];
  return [[f * r * 0.2 - r * 0.3, -r * 0.12], [f * r * 0.2 + r * 0.22, -r * 0.12]];
}
function bobY(gh) {
  return gh.type === 'bat' ? Math.sin(gh.t * 10 + gh.ph) * 4 : Math.sin(gh.t * 2.2 + gh.ph) * 5;
}

// vis：0 ~ 1，被照到多少（看不到的時候只剩眼睛）
export function drawGhost(g, gh, t, vis) {
  const shiver = gh.frozen ? Math.sin(t * 80 + gh.id) * 2 : 0;
  g.save();
  g.translate(gh.x + shiver, gh.y + bobY(gh));
  g.globalAlpha = vis;
  if (gh.type === 'wisp') wisp(g, gh, t);
  else if (gh.type === 'bat') bat(g, gh, t);
  else wraith(g, gh, t);
  g.restore();
}
function wisp(g, gh, t) {
  const r = gh.r, h = r * 1.4;
  const hurt = gh.hurt > 0;
  const body = g.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.5);
  body.addColorStop(0, hurt ? '#ffffff' : 'rgba(255,255,255,0.98)');
  body.addColorStop(0.6, hurt ? 'rgba(255,240,250,0.95)' : 'rgba(205,240,255,0.9)');
  body.addColorStop(1, 'rgba(150,210,255,0.55)');
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-r, 0);
  g.arc(0, 0, r, Math.PI, 0);
  g.lineTo(r, h * 0.62);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const x1 = r - ((i + 0.5) * 2 * r) / n, x2 = r - ((i + 1) * 2 * r) / n;
    const yy = h * 0.62 + Math.sin(t * 6 + i * 1.7 + gh.ph) * 4;
    g.quadraticCurveTo(x1, yy + 14, x2, yy);
  }
  g.closePath();
  g.fill();
  // 小手
  const f = gh.face || 1;
  g.beginPath();
  ellipse(g, f * r * 0.95, r * 0.25, r * 0.22, r * 0.14, f * -0.5);
  g.fill();
  // 臉
  const [e1, e2] = eyePos(gh);
  g.fillStyle = '#1a2030';
  if (gh.frozen) {
    g.strokeStyle = '#1a2030';
    g.lineWidth = 2.5;
    for (const [ex, ey] of [e1, e2]) {
      g.beginPath();
      g.moveTo(ex - 5, ey - 4);
      g.lineTo(ex + 1, ey);
      g.lineTo(ex - 5, ey + 4);
      g.stroke();
    }
    ellipse(g, f * r * 0.1, r * 0.3, r * 0.16, r * 0.2);
    g.fill();
  } else {
    ellipse(g, e1[0], e1[1], r * 0.13, r * 0.19);
    g.fill();
    ellipse(g, e2[0], e2[1], r * 0.13, r * 0.19);
    g.fill();
    ellipse(g, f * r * 0.08, r * 0.28, r * 0.1, r * 0.13);
    g.fill();
  }
}
function bat(g, gh, t) {
  const r = gh.r;
  const flap = Math.sin(t * 18 + gh.ph);
  const body = gh.hurt > 0 ? '#e8d0ff' : '#5a3a7a';
  g.fillStyle = gh.hurt > 0 ? '#d8b8ff' : '#3a2050';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * r * 0.35, -r * 0.2);
    g.lineTo(s * r * 1.9, -r * 0.6 - flap * r * 0.9);
    g.quadraticCurveTo(s * r * 1.5, r * 0.1 - flap * r * 0.3, s * r * 1.25, r * 0.1 - flap * r * 0.25);
    g.quadraticCurveTo(s * r * 1.0, r * 0.45, s * r * 0.7, r * 0.2);
    g.quadraticCurveTo(s * r * 0.5, r * 0.45, s * r * 0.3, r * 0.25);
    g.closePath();
    g.fill();
  }
  g.fillStyle = body;
  ellipse(g, 0, 0, r * 0.55, r * 0.72);
  g.fill();
  poly(g, [[-r * 0.45, -r * 0.45], [-r * 0.3, -r * 1.05], [-r * 0.08, -r * 0.6]]);
  g.fill();
  poly(g, [[r * 0.45, -r * 0.45], [r * 0.3, -r * 1.05], [r * 0.08, -r * 0.6]]);
  g.fill();
  const [e1, e2] = eyePos(gh);
  g.fillStyle = gh.frozen ? '#1a0a20' : '#ff5050';
  for (const [ex, ey] of [e1, e2]) {
    if (gh.frozen) {
      g.fillRect(ex - 4, ey - 1, 8, 2.5);
    } else {
      g.beginPath();
      g.arc(ex, ey, r * 0.13, 0, TAU);
      g.fill();
    }
  }
  g.fillStyle = '#fff';
  poly(g, [[-3, r * 0.22], [-1, r * 0.36], [1, r * 0.22]]);
  g.fill();
  poly(g, [[2, r * 0.22], [4, r * 0.36], [6, r * 0.22]]);
  g.fill();
}
function wraith(g, gh, t) {
  const r = gh.r;
  const f = gh.face || 1;
  const hurt = gh.hurt > 0;
  // 長袍
  const rg = g.createLinearGradient(0, -r * 1.2, 0, r * 1.1);
  rg.addColorStop(0, hurt ? '#e8d8ff' : '#6a4a8a');
  rg.addColorStop(0.6, hurt ? '#c8b0f0' : '#4a3068');
  rg.addColorStop(1, 'rgba(60,30,90,0.25)');
  g.fillStyle = rg;
  g.beginPath();
  g.moveTo(0, -r * 1.15);
  g.bezierCurveTo(r * 0.75, -r * 1.15, r * 0.7, -r * 0.3, r * 0.95, r * 0.9);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const x1 = r * 0.95 - ((i + 0.5) * 1.9 * r) / n;
    const x2 = r * 0.95 - ((i + 1) * 1.9 * r) / n;
    const yy = r * 0.9 + Math.sin(t * 5 + i * 1.3 + gh.ph) * 6;
    g.lineTo(x1, yy + 18 + (i % 2) * 8);
    g.lineTo(x2, yy);
  }
  g.bezierCurveTo(-r * 0.7, -r * 0.3, -r * 0.75, -r * 1.15, 0, -r * 1.15);
  g.fill();
  // 伸出來的手
  const reach = Math.sin(t * 2 + gh.ph) * 6;
  g.strokeStyle = hurt ? '#d8c0ff' : '#5a3c7a';
  g.lineWidth = r * 0.22;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(f * r * 0.4, -r * 0.25);
  g.quadraticCurveTo(f * r * 0.95, -r * 0.1, f * (r * 1.25 + reach), -r * 0.35);
  g.stroke();
  g.strokeStyle = '#d8d0c0';
  g.lineWidth = 3;
  const hx = f * (r * 1.25 + reach), hy = -r * 0.35;
  for (const a of [-0.5, 0, 0.5]) {
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(hx + f * Math.cos(a) * 14, hy + Math.sin(a) * 14);
    g.stroke();
  }
  // 兜帽
  g.fillStyle = '#0b0612';
  ellipse(g, f * r * 0.12, -r * 0.6, r * 0.42, r * 0.38);
  g.fill();
  const [e1, e2] = eyePos(gh);
  g.fillStyle = gh.frozen ? '#ffffff' : '#d8ff80';
  for (const [ex, ey] of [e1, e2]) {
    ellipse(g, ex, ey, r * 0.08, gh.frozen ? r * 0.03 : r * 0.07);
    g.fill();
  }
}

// 黑暗中只看得到眼睛（偶爾眨眼）
export function drawEyes(g, gh, t, a) {
  if (a <= 0.02) return;
  const blink = (gh.t + gh.ph) % 3.4 < 0.12;
  if (blink) return;
  const [cr, cg, cb] = EYE_COL[gh.type];
  const sz = gh.type === 'big' ? 7 : gh.type === 'bat' ? 3.5 : 4.5;
  const pulse = 0.75 + Math.sin(t * 3 + gh.ph) * 0.25;
  g.save();
  g.translate(gh.x, gh.y + bobY(gh));
  for (const [ex, ey] of eyePos(gh)) {
    const gr = g.createRadialGradient(ex, ey, 0, ex, ey, sz * 3);
    gr.addColorStop(0, `rgba(${cr},${cg},${cb},${a * pulse})`);
    gr.addColorStop(0.35, `rgba(${cr},${cg},${cb},${a * pulse * 0.5})`);
    gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    g.fillStyle = gr;
    g.fillRect(ex - sz * 3, ey - sz * 3, sz * 6, sz * 6);
    g.fillStyle = `rgba(255,255,255,${a * pulse})`;
    g.beginPath();
    g.arc(ex, ey, sz * 0.45, 0, TAU);
    g.fill();
  }
  g.restore();
}

// 鬼躲在黑暗中蓄力嚇人：眼睛外面一圈慢慢填滿（黃 → 紅），快滿的時候頭上冒「!」
export function drawHaunt(g, gh, t, a) {
  const k = Math.min(1, gh.haunt);
  if (k <= 0.02 || a <= 0.02) return;
  const x = gh.x, y = gh.y + bobY(gh);
  const R = gh.r + 16;
  const pulse = 1 + Math.sin(t * (6 + k * 18)) * 0.06 * k;
  const r = Math.round(255), gg = Math.round(224 - 176 * k), b = Math.round(102 - 22 * k);
  g.save();
  g.globalAlpha = a;
  const gl = g.createRadialGradient(x, y, R * 0.5, x, y, R * 1.6);
  gl.addColorStop(0, `rgba(${r},${gg},${b},${0.18 * k})`);
  gl.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = gl;
  g.fillRect(x - R * 1.6, y - R * 1.6, R * 3.2, R * 3.2);
  g.lineCap = 'round';
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.beginPath();
  g.arc(x, y, R * pulse, 0, TAU);
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = `rgb(${r},${gg},${b})`;
  g.beginPath();
  g.arc(x, y, R * pulse, -Math.PI / 2, -Math.PI / 2 + TAU * k);
  g.stroke();
  if (k > 0.7) {
    g.font = '900 30px "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ff4d6d';
    g.fillText('!', x, y - R - 18 + Math.sin(t * 20) * 2);
  }
  g.restore();
}

// 鬼被照的時候：剩多少血
export function drawHp(g, gh, a) {
  const k = Math.max(0, gh.hp / gh.max);
  const r = gh.r + 12;
  g.save();
  g.globalAlpha = a;
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.beginPath();
  g.arc(gh.x, gh.y + bobY(gh), r, -Math.PI / 2, Math.PI * 1.5);
  g.stroke();
  g.strokeStyle = k > 0.5 ? '#9dffc4' : k > 0.25 ? '#ffe066' : '#ff8fa3';
  g.beginPath();
  g.arc(gh.x, gh.y + bobY(gh), r, -Math.PI / 2, -Math.PI / 2 + TAU * k);
  g.stroke();
  g.restore();
}

// 大怨靈只被一道光照到：頭上出現「需要 2 道光」
export function drawNeedBadge(g, gh, t, need, cols) {
  const x = gh.x, y = gh.y + bobY(gh) - gh.r * 1.35 - 26;
  const pulse = 1 + Math.sin(t * 8) * 0.06;
  g.save();
  g.translate(x, y);
  g.scale(pulse, pulse);
  g.fillStyle = 'rgba(20,10,30,0.85)';
  rr(g, -34, -16, 68, 32, 16);
  g.fill();
  g.strokeStyle = '#d8b8ff';
  g.lineWidth = 2;
  g.stroke();
  for (let i = 0; i < need; i++) {
    const cx = -((need - 1) * 22) / 2 + i * 22;
    const lit = i < cols.length;
    g.fillStyle = lit ? cols[i] : 'rgba(255,255,255,0.15)';
    g.beginPath();
    g.arc(cx, 0, 8, 0, TAU);
    g.fill();
    g.strokeStyle = lit ? '#fff' : 'rgba(255,255,255,0.6)';
    g.lineWidth = 1.5;
    g.setLineDash(lit ? [] : [3, 3]);
    g.stroke();
    g.setLineDash([]);
  }
  g.restore();
}

/* ================================================================== */
/* 符號、符文、封印                                                       */
/* ================================================================== */
export function drawSym(g, sym, x, y, s) {
  g.save();
  g.translate(x, y);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  switch (sym) {
    case 'moon':
      g.arc(0, 0, s, Math.PI * 0.3, Math.PI * 1.7);
      g.arc(s * 0.45, 0, s * 0.78, Math.PI * 1.62, Math.PI * 0.38, true);
      g.closePath();
      break;
    case 'eye':
      g.moveTo(-s, 0);
      g.quadraticCurveTo(0, -s * 1.1, s, 0);
      g.quadraticCurveTo(0, s * 1.1, -s, 0);
      g.moveTo(s * 0.32, 0);
      g.arc(0, 0, s * 0.32, 0, TAU);
      break;
    case 'star':
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
        if (i === 0) g.moveTo(Math.cos(a) * s, Math.sin(a) * s);
        else g.lineTo(Math.cos(a) * s, Math.sin(a) * s);
      }
      g.closePath();
      break;
    case 'spiral':
      for (let a = 0; a < Math.PI * 5; a += 0.2) {
        const r = (a / (Math.PI * 5)) * s;
        if (a === 0) g.moveTo(0, 0);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      break;
    case 'key':
      g.moveTo(-s * 0.35 + s * 0.38, -s * 0.45);
      g.arc(-s * 0.35, -s * 0.45, s * 0.38, 0, TAU);
      g.moveTo(-s * 0.08, -s * 0.18);
      g.lineTo(s * 0.75, s * 0.68);
      g.moveTo(s * 0.42, s * 0.34);
      g.lineTo(s * 0.62, s * 0.14);
      g.moveTo(s * 0.6, s * 0.52);
      g.lineTo(s * 0.8, s * 0.32);
      break;
    default:
      g.arc(0, 0, s, 0, TAU);
  }
  g.stroke();
  g.restore();
}

// 需要哪幾種顏色的光：小圓點排在圓圈外面（有照到的會亮）
function reqDots(g, x, y, R, cols, on, a) {
  const n = cols.length;
  for (let i = 0; i < n; i++) {
    const ang = Math.PI / 2 + (i - (n - 1) / 2) * 0.55;
    const dx = x + Math.cos(ang) * R, dy = y + Math.sin(ang) * R;
    g.globalAlpha = a;
    g.fillStyle = on[i] ? cols[i] : 'rgba(10,6,16,0.85)';
    g.beginPath();
    g.arc(dx, dy, 9, 0, TAU);
    g.fill();
    g.strokeStyle = cols[i];
    g.lineWidth = 3;
    g.stroke();
    if (on[i]) {
      const gl = g.createRadialGradient(dx, dy, 0, dx, dy, 22);
      gl.addColorStop(0, rgba(cols[i], 0.5 * a));
      gl.addColorStop(1, rgba(cols[i], 0));
      g.fillStyle = gl;
      g.fillRect(dx - 22, dy - 22, 44, 44);
    }
  }
  g.globalAlpha = 1;
}

// r: { x, y, sym, prog, done }；a：看得多清楚；cols / on：需要的顏色、是否已照到
export function drawRune(g, r, t, a, cols, on, flashA) {
  if (a <= 0.01) return;
  const R = 40;
  g.save();
  g.globalAlpha = a;
  const glow = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, R * 1.8);
  const gc = r.done ? '255,230,140' : '220,190,255';
  glow.addColorStop(0, `rgba(${gc},${0.35 + (flashA || 0) * 0.5})`);
  glow.addColorStop(1, `rgba(${gc},0)`);
  g.fillStyle = glow;
  g.fillRect(r.x - R * 1.8, r.y - R * 1.8, R * 3.6, R * 3.6);
  // 外圈刻紋（慢慢轉）
  g.strokeStyle = r.done ? '#ffe9a8' : '#e2c8ff';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(r.x, r.y, R, 0, TAU);
  g.stroke();
  g.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * TAU + t * 0.3;
    g.beginPath();
    g.moveTo(r.x + Math.cos(ang) * (R - 6), r.y + Math.sin(ang) * (R - 6));
    g.lineTo(r.x + Math.cos(ang) * (R - (i % 3 ? 2 : 11)), r.y + Math.sin(ang) * (R - (i % 3 ? 2 : 11)));
    g.stroke();
  }
  g.strokeStyle = r.done ? '#fff3c4' : '#f4e8ff';
  g.lineWidth = 4;
  drawSym(g, r.sym, r.x, r.y, 20);
  if (r.prog > 0 && !r.done) {
    g.strokeStyle = '#ffe066';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(r.x, r.y, R + 7, -Math.PI / 2, -Math.PI / 2 + TAU * r.prog);
    g.stroke();
  }
  g.restore();
  if (!r.done && cols.length) reqDots(g, r.x, r.y, R + 20, cols, on, a);
}

// 封印的柱子（會被光照到，畫在光照之前）
const BAR_H = 210;
export function drawBarrierPosts(g, b) {
  if (b.open && b.openT > 1.2) return;
  const a = b.open ? Math.max(0, 1 - b.openT / 1.2) : 1;
  g.save();
  g.globalAlpha = a;
  for (const s of [-1, 1]) {
    const x = b.x + s * 34;
    g.fillStyle = '#1e1a24';
    g.fillRect(x - 6, b.y - BAR_H, 12, BAR_H);
    g.fillStyle = '#3a3448';
    g.fillRect(x - 9, b.y - BAR_H - 6, 18, 10);
    poly(g, [[x - 6, b.y - BAR_H - 6], [x, b.y - BAR_H - 22], [x + 6, b.y - BAR_H - 6]]);
    g.fill();
    g.fillRect(x - 10, b.y - 10, 20, 10);
  }
  g.restore();
}
// 封印本體（自己會發光，畫在光照之後）
export function drawBarrier(g, b, t, rune, cols, on) {
  if (b.open && b.openT > 1.2) return;
  const a = b.open ? Math.max(0, 1 - b.openT / 1.2) : 1;
  const x = b.x, y = b.y;
  g.save();
  g.globalAlpha = a;
  // 光幕
  const cg = g.createLinearGradient(x - 28, 0, x + 28, 0);
  cg.addColorStop(0, 'rgba(150,80,255,0.05)');
  cg.addColorStop(0.5, `rgba(170,110,255,${0.32 + Math.sin(t * 3) * 0.06})`);
  cg.addColorStop(1, 'rgba(150,80,255,0.05)');
  g.fillStyle = cg;
  g.fillRect(x - 28, y - BAR_H + (b.open ? b.openT * 120 : 0), 56, BAR_H);
  g.strokeStyle = 'rgba(210,170,255,0.45)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    const xx = x - 22 + i * 11;
    g.beginPath();
    for (let yy = y - BAR_H; yy <= y; yy += 10) {
      const dx = Math.sin(yy * 0.05 + t * 4 + i) * 3;
      if (yy === y - BAR_H) g.moveTo(xx + dx, yy);
      else g.lineTo(xx + dx, yy);
    }
    g.stroke();
  }
  // 封印圓
  const sy = y - 122;
  const R = 30;
  const power = rune ? rune.prog : 0;
  g.fillStyle = 'rgba(24,10,40,0.92)';
  g.beginPath();
  g.arc(x, sy, R, 0, TAU);
  g.fill();
  g.strokeStyle = `rgba(200,150,255,${0.8 + power * 0.2})`;
  g.lineWidth = 3;
  g.stroke();
  const gl = g.createRadialGradient(x, sy, R * 0.6, x, sy, R * 2.2);
  gl.addColorStop(0, `rgba(170,110,255,${0.3 + power * 0.4})`);
  gl.addColorStop(1, 'rgba(170,110,255,0)');
  g.fillStyle = gl;
  g.fillRect(x - R * 2.2, sy - R * 2.2, R * 4.4, R * 4.4);
  g.strokeStyle = '#f0e0ff';
  g.lineWidth = 3.5;
  drawSym(g, b.sym, x, sy, 15);
  if (power > 0 && !b.open) {
    g.strokeStyle = '#ffe066';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(x, sy, R + 5, -Math.PI / 2, -Math.PI / 2 + TAU * power);
    g.stroke();
  }
  g.restore();
  if (!b.open && cols.length) reqDots(g, x, sy, R + 18, cols, on, a);
}

/* ================================================================== */
/* 手電筒的光圈外框（畫在最上面）                                          */
/* ================================================================== */
export function drawBeamRim(g, b, col, label, t) {
  const low = b.bat < 0.2;
  g.save();
  g.strokeStyle = rgba(col, low ? 0.4 + Math.sin(t * 14) * 0.2 : 0.55);
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(b.x, b.y, b.r, 0, TAU);
  g.stroke();
  g.strokeStyle = rgba(col, 0.18);
  g.lineWidth = 8;
  g.beginPath();
  g.arc(b.x, b.y, b.r - 6, 0, TAU);
  g.stroke();
  g.fillStyle = rgba(col, 0.9);
  g.beginPath();
  g.arc(b.x, b.y, 3.5, 0, TAU);
  g.fill();
  // 名牌
  const lx = b.x + b.r * 0.62, ly = b.y - b.r * 0.78;
  g.font = '900 15px "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = col;
  rr(g, lx - 17, ly - 10, 34, 20, 10);
  g.fill();
  g.fillStyle = '#1a0f12';
  g.fillText(label, lx, ly + 1);
  if (b.chg > 0) {
    g.font = '22px sans-serif';
    g.fillText('⚡', b.x - b.r * 0.62, b.y - b.r * 0.78);
  }
  g.restore();
}
// 沒電：只剩一個虛線小圈，告訴大家你在指哪裡
export function drawDeadBeam(g, b, col, label, t) {
  g.save();
  g.strokeStyle = rgba(col, 0.45 + Math.sin(t * 6) * 0.2);
  g.lineWidth = 2;
  g.setLineDash([6, 6]);
  g.beginPath();
  g.arc(b.x, b.y, 30, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.font = '900 14px "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = col;
  g.fillText(label, b.x, b.y - 44);
  g.font = '22px sans-serif';
  g.fillText(b.chg > 0 ? '⚡' : '🪫', b.x, b.y + 1);
  g.restore();
}
