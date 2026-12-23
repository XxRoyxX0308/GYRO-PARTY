/* 划龍舟 — 畫圖（俯視；世界座標 (x, d) 畫在畫布的 (x, -d)） */
import { seeded } from './course.js';
import { BOAT } from './sim.js';

export const THEMES = {
  lake: { ground: '#78b453', ground2: '#5f9c43', dots: ['#ffffff', '#ffe36b', '#ff9ec7'], sand: '#dcc994', mud: '#a8915e', deep: '#21809f', shallow: '#56c3cf', foam: 'rgba(255,255,255,0.55)' },
  creek: { ground: '#4f8f3e', ground2: '#3f7a32', dots: ['#d9f27a', '#ffffff'], sand: '#bfae7a', mud: '#8a7550', deep: '#1d6f7e', shallow: '#47a9a6', foam: 'rgba(255,255,255,0.55)' },
  gorge: { ground: '#86796c', ground2: '#6f6458', dots: ['#9c917f', '#5d544a'], sand: '#5f574d', mud: '#4a433b', deep: '#174c6d', shallow: '#2f7fa3', foam: 'rgba(255,255,255,0.7)', cliff: true },
  festival: { ground: '#82ad55', ground2: '#6a9645', dots: ['#ffd66b', '#ff6b6b', '#ffffff'], sand: '#e3c993', mud: '#b2925f', deep: '#236c8c', shallow: '#62b6c2', foam: 'rgba(255,255,255,0.55)', sunset: true },
};

export const SCHEMES = {
  me: { hull: '#c8352b', hull2: '#7e1a15', deck: '#e8c48c', trim: '#ffcf4a', head: '#e4473a', head2: '#ffcf4a', crew: '#f6efe2', band: '#ffcf4a' },
  teal: { hull: '#1f8f7a', hull2: '#0f4d42', deck: '#d8c79a', trim: '#b8f5df', head: '#27b394', head2: '#effff8', crew: '#eef6f0', band: '#1f8f7a' },
  gold: { hull: '#d99a1e', hull2: '#7c560c', deck: '#ecd3a2', trim: '#fff1b8', head: '#f2b52c', head2: '#c8352b', crew: '#fff6e0', band: '#c8352b' },
  black: { hull: '#2b2b35', hull2: '#101016', deck: '#b9a888', trim: '#cfd3dc', head: '#3d3d4c', head2: '#cfd3dc', crew: '#ececf2', band: '#7d7dff' },
};
export const SCHEME_HEX = { me: '#e4473a', teal: '#27b394', gold: '#f2b52c', black: '#8a8aa0' };

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function shade(hex, k) {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  const f = (c) => Math.round(clamp(k < 0 ? c * (1 + k) : c + (255 - c) * k, 0, 255));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/* ------------------------------------------------------------------ */
/* 材質（地面、水波）                                                     */
/* ------------------------------------------------------------------ */
export function makeTextures(themeId) {
  const th = THEMES[themeId];
  const rnd = seeded(themeId.length * 977 + 13);
  // 地面
  const gc = document.createElement('canvas');
  gc.width = gc.height = 512;
  const g = gc.getContext('2d');
  g.fillStyle = th.ground;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rgba(th.ground2, 0.25 + rnd() * 0.35);
    const x = rnd() * 512, y = rnd() * 512, r = 10 + rnd() * 46;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      if (x + ox < -r || x + ox > 512 + r || y + oy < -r || y + oy > 512 + r) continue;
      g.beginPath();
      g.ellipse(x + ox, y + oy, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, TAU);
      g.fill();
    }
  }
  if (th.cliff) {
    g.strokeStyle = 'rgba(40,30,20,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      let x = rnd() * 512, y = rnd() * 512;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 40;
        y += (rnd() - 0.5) * 40;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  } else {
    g.strokeStyle = rgba(th.ground2, 0.9);
    g.lineWidth = 1.5;
    for (let i = 0; i < 900; i++) {
      const x = rnd() * 512, y = rnd() * 512;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 5, y - 4 - rnd() * 5);
      g.stroke();
    }
  }
  for (let i = 0; i < 120; i++) {
    g.fillStyle = th.dots[i % th.dots.length];
    g.globalAlpha = 0.55 + rnd() * 0.4;
    g.beginPath();
    g.arc(rnd() * 512, rnd() * 512, th.cliff ? 2 + rnd() * 3 : 1.3 + rnd() * 1.4, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  // 水波
  const wc = document.createElement('canvas');
  wc.width = wc.height = 256;
  const w = wc.getContext('2d');
  w.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = rnd() * 256, y = rnd() * 256, l = 10 + rnd() * 26;
    w.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.22})`;
    w.lineWidth = 1.5 + rnd() * 2;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      w.beginPath();
      w.moveTo(x + ox - l / 2, y + oy);
      w.quadraticCurveTo(x + ox, y + oy - 4, x + ox + l / 2, y + oy);
      w.stroke();
    }
  }
  return { ground: gc, ripple: wc };
}

/* ------------------------------------------------------------------ */
/* 河                                                                   */
/* ------------------------------------------------------------------ */
const RS = 25;
function bankPath(C, dA, dB, side, extra) {
  const p = new Path2D();
  let first = true;
  for (let d = dA; d <= dB; d += RS) {
    const x = C.center(d) + side * (C.half(d) + extra);
    if (first) p.moveTo(x, -d);
    else p.lineTo(x, -d);
    first = false;
  }
  return p;
}
function riverPath(C, dA, dB, extra) {
  const p = new Path2D();
  p.moveTo(C.center(dA) - C.half(dA) - extra, -dA);
  for (let d = dA + RS; d <= dB; d += RS) p.lineTo(C.center(d) - C.half(d) - extra, -d);
  for (let d = dB; d >= dA; d -= RS) p.lineTo(C.center(d) + C.half(d) + extra, -d);
  p.closePath();
  return p;
}

export function drawLand(g, C, view, tex, pats, t) {
  const th = THEMES[C.def.theme];
  const dA = Math.floor(view.dA / RS) * RS, dB = Math.ceil(view.dB / RS) * RS;
  g.fillStyle = pats.ground;
  g.fillRect(view.xA - 10, -view.dB - 10, view.xB - view.xA + 20, view.dB - view.dA + 20);
  // 岸：沙、泥
  if (th.cliff) {
    for (const side of [-1, 1]) {
      g.lineJoin = 'round';
      g.strokeStyle = '#4e463d';
      g.lineWidth = 120;
      g.stroke(bankPath(C, dA, dB, side, 40));
      g.strokeStyle = '#6a6054';
      g.lineWidth = 70;
      g.stroke(bankPath(C, dA, dB, side, 30));
      g.strokeStyle = '#7f7466';
      g.lineWidth = 26;
      g.stroke(bankPath(C, dA, dB, side, 50));
    }
  } else {
    g.fillStyle = th.sand;
    g.fill(riverPath(C, dA, dB, 34));
    g.fillStyle = th.mud;
    g.fill(riverPath(C, dA, dB, 12));
  }
  const rp = riverPath(C, dA, dB, 0);
  g.save();
  g.clip(rp);
  g.fillStyle = th.deep;
  g.fillRect(view.xA - 10, -view.dB - 10, view.xB - view.xA + 20, view.dB - view.dA + 20);
  // 淺水（岸邊亮一點）
  g.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const bp = bankPath(C, dA, dB, side, 0);
    g.strokeStyle = rgba(th.shallow, 0.35);
    g.lineWidth = 240;
    g.stroke(bp);
    g.strokeStyle = rgba(th.shallow, 0.45);
    g.lineWidth = 90;
    g.stroke(bp);
    if (th.cliff) {
      g.strokeStyle = 'rgba(0,10,25,0.35)';
      g.lineWidth = 40;
      g.stroke(bp);
    }
  }
  // 水波（兩層，跟著水流往上漂）
  const cur = C.def.current + 18;
  const m1 = new DOMMatrix().translateSelf(0, -((t * cur) % 256)).scaleSelf(1.4, 1.4);
  pats.ripple.setTransform(m1);
  g.fillStyle = pats.ripple;
  g.globalAlpha = 0.6;
  g.fillRect(view.xA - 10, -view.dB - 10, view.xB - view.xA + 20, view.dB - view.dA + 20);
  const m2 = new DOMMatrix().translateSelf(90 + Math.sin(t * 0.4) * 30, -((t * cur * 0.55) % 512)).scaleSelf(2.3, 2.3);
  pats.ripple.setTransform(m2);
  g.globalAlpha = 0.35;
  g.fillRect(view.xA - 10, -view.dB - 10, view.xB - view.xA + 20, view.dB - view.dA + 20);
  g.globalAlpha = 1;
  drawRapids(g, C, view, t);
  g.restore();
  // 岸邊的白浪
  g.setLineDash([26, 18]);
  g.lineDashOffset = -t * 30;
  g.strokeStyle = th.foam;
  g.lineWidth = 5;
  for (const side of [-1, 1]) g.stroke(bankPath(C, dA, dB, side, -3));
  g.setLineDash([]);
}

// 急流：一條一條往上衝的白浪
const rapidCache = new WeakMap();
function drawRapids(g, C, view, t) {
  if (!C.rapids.length) return;
  let list = rapidCache.get(C);
  if (!list) {
    const rnd = seeded(4242);
    list = [];
    for (const r of C.rapids) {
      for (let d = r.a - 300; d < r.b + 300; d += 22) {
        list.push({ d, off: rnd() * 2 - 1, l: 30 + rnd() * 60, ph: rnd() * 1000 });
      }
    }
    rapidCache.set(C, list);
  }
  g.lineCap = 'round';
  for (const s of list) {
    const k = C.rapid(s.d) / 170;
    if (k <= 0.05) continue;
    const span = 300;
    const dd = s.d + ((t * 160 + s.ph) % span) - span / 2;
    if (dd < view.dA - 80 || dd > view.dB + 80) continue;
    const x = C.center(dd) + s.off * (C.half(dd) - 20);
    const a = k * 0.5 * (1 - Math.abs(((t * 160 + s.ph) % span) / span - 0.5) * 2);
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = 3 + k * 4;
    g.beginPath();
    g.moveTo(x, -dd + s.l / 2);
    g.quadraticCurveTo(x + 6, -dd, x, -dd - s.l / 2);
    g.stroke();
  }
}

export function drawWhirl(g, w, t) {
  g.save();
  g.translate(w.x, -w.d);
  const gr = g.createRadialGradient(0, 0, 4, 0, 0, w.r);
  gr.addColorStop(0, 'rgba(0,15,35,0.65)');
  gr.addColorStop(0.6, 'rgba(0,25,50,0.25)');
  gr.addColorStop(1, 'rgba(0,30,60,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, w.r, 0, TAU);
  g.fill();
  g.rotate(t * 1.6 * w.dir);
  g.lineCap = 'round';
  for (let arm = 0; arm < 4; arm++) {
    g.rotate(TAU / 4);
    g.beginPath();
    for (let i = 0; i <= 26; i++) {
      const k = i / 26;
      const r = w.r * (1 - k * 0.92);
      const a = k * 4.2 * w.dir;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = 'rgba(220,245,255,0.5)';
    g.lineWidth = 3.5;
    g.stroke();
  }
  g.restore();
}

/* ------------------------------------------------------------------ */
/* 障礙、粽子                                                            */
/* ------------------------------------------------------------------ */
const rockShapes = new Map();
function rockPts(seed, r, n = 9) {
  const key = seed + ':' + r;
  let pts = rockShapes.get(key);
  if (!pts) {
    const rnd = seeded(seed);
    pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd() * 0.3;
      const rr = r * (0.78 + rnd() * 0.3);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    rockShapes.set(key, pts);
  }
  return pts;
}
function poly(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}
export function drawRock(g, r, t, theme) {
  g.save();
  g.translate(r.x, -r.d);
  // 水花圈
  g.strokeStyle = `rgba(255,255,255,${0.35 + Math.sin(t * 3 + r.rot) * 0.12})`;
  g.lineWidth = 5;
  g.beginPath();
  g.ellipse(0, 4, r.r * 1.18 + Math.sin(t * 2 + r.rot) * 2, r.r * 1.1, 0, 0, TAU);
  g.stroke();
  // 下游的尾巴
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.moveTo(-r.r * 0.8, -r.r * 0.3);
  g.quadraticCurveTo(0, -r.r * 2.6, r.r * 0.8, -r.r * 0.3);
  g.fill();
  g.rotate(r.rot);
  const pts = rockPts(r.seed, r.r);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.save();
  g.translate(6, 8);
  poly(g, pts);
  g.fill();
  g.restore();
  const gr = g.createLinearGradient(-r.r, -r.r, r.r, r.r);
  const base = theme === 'gorge' ? '#7a7066' : '#8d8f94';
  gr.addColorStop(0, shade(base, 0.35));
  gr.addColorStop(1, shade(base, -0.35));
  g.fillStyle = gr;
  poly(g, pts);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.ellipse(-r.r * 0.25, -r.r * 0.3, r.r * 0.35, r.r * 0.22, -0.5, 0, TAU);
  g.fill();
  if (theme !== 'gorge') {
    g.fillStyle = 'rgba(90,140,60,0.55)';
    g.beginPath();
    g.ellipse(r.r * 0.25, r.r * 0.2, r.r * 0.3, r.r * 0.18, 0.4, 0, TAU);
    g.fill();
  }
  g.restore();
}
export function drawLog(g, l, t) {
  g.save();
  g.translate(l.x, -l.d);
  g.rotate(-l.rot);
  const hl = l.len / 2;
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(0, 3, hl + 12, l.r + 9, 0, 0, TAU);
  g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath();
  g.ellipse(4, 7, hl, l.r, 0, 0, TAU);
  g.fill();
  const gr = g.createLinearGradient(0, -l.r, 0, l.r);
  gr.addColorStop(0, '#a87a4a');
  gr.addColorStop(0.5, '#7a5230');
  gr.addColorStop(1, '#4f331c');
  g.fillStyle = gr;
  g.beginPath();
  g.roundRect(-hl, -l.r, l.len, l.r * 2, l.r);
  g.fill();
  g.strokeStyle = 'rgba(40,20,8,0.5)';
  g.lineWidth = 2;
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.moveTo(i * 22 - 8, -l.r * 0.5);
    g.lineTo(i * 22 + 8, -l.r * 0.4);
    g.stroke();
  }
  for (const s of [-1, 1]) {
    g.fillStyle = '#d6b07a';
    g.beginPath();
    g.ellipse(s * (hl - 4), 0, 5, l.r - 2, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#8a6136';
    g.beginPath();
    g.ellipse(s * (hl - 4), 0, 2.5, l.r * 0.5, 0, 0, TAU);
    g.stroke();
  }
  // 一根小樹枝
  g.strokeStyle = '#5c3b1f';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(hl * 0.3, -l.r + 2);
  g.lineTo(hl * 0.5, -l.r - 18);
  g.stroke();
  g.restore();
}
export function drawZong(g, z, t) {
  const bob = Math.sin(t * 2.4 + z.ph) * 2.5;
  g.save();
  g.translate(z.x, -z.d + bob);
  g.rotate(Math.sin(t * 0.9 + z.ph) * 0.3);
  // 金色光圈（讓人看得到）
  const pulse = 0.5 + 0.5 * Math.sin(t * 4 + z.ph);
  g.strokeStyle = `rgba(255,220,90,${0.45 + pulse * 0.35})`;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 30 + pulse * 5, 0, TAU);
  g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.moveTo(4, -18);
  g.lineTo(24, 18);
  g.lineTo(-16, 18);
  g.closePath();
  g.fill();
  // 粽子（三角錐，竹葉）
  const tri = [[0, -22], [20, 14], [-20, 14]];
  g.fillStyle = '#4f9a3a';
  poly(g, tri);
  g.fill();
  g.fillStyle = '#6fc04e';
  g.beginPath();
  g.moveTo(0, -22);
  g.lineTo(20, 14);
  g.lineTo(0, 4);
  g.closePath();
  g.fill();
  g.strokeStyle = '#2f6a22';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, -22);
  g.lineTo(0, 4);
  g.moveTo(-20, 14);
  g.lineTo(0, 4);
  g.moveTo(20, 14);
  g.lineTo(0, 4);
  g.stroke();
  // 綁繩
  g.strokeStyle = '#e8d6a8';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-11, -2);
  g.lineTo(11, -2);
  g.moveTo(-15, 7);
  g.lineTo(15, 7);
  g.stroke();
  g.restore();
}

/* ------------------------------------------------------------------ */
/* 岸上的東西                                                            */
/* ------------------------------------------------------------------ */
const PEOPLE = ['#ff4d6d', '#3fa9ff', '#ffc83d', '#46e08a', '#ffffff', '#b06bff', '#ff8a3d', '#e8e8e8'];
function shadowBlob(g, x, y, rx, ry) {
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(x + rx * 0.3, y + ry * 0.4, rx, ry, 0, 0, TAU);
  g.fill();
}
const DECOR = {
  tree(g, o) {
    const r = 46 * o.s;
    shadowBlob(g, 0, 0, r, r * 0.9);
    const cols = ['#3f8a35', '#4fa040', '#62b84d'];
    const rnd = seeded((o.v * 1e6) | 0);
    for (let i = 0; i < 5; i++) {
      const a = rnd() * TAU, d = r * 0.35 * rnd();
      g.fillStyle = cols[i % 3];
      g.beginPath();
      g.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.55 + rnd() * 0.25), 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,220,0.2)';
    g.beginPath();
    g.arc(-r * 0.25, -r * 0.3, r * 0.35, 0, TAU);
    g.fill();
  },
  willow(g, o, t) {
    const r = 52 * o.s;
    shadowBlob(g, 0, 0, r, r * 0.9);
    const rnd = seeded((o.v * 1e6) | 0);
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU, d = r * 0.3 * rnd();
      g.fillStyle = i % 2 ? '#6faa45' : '#83bf55';
      g.beginPath();
      g.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.55 + rnd() * 0.2), 0, TAU);
      g.fill();
    }
    // 垂下來的柳條
    const sw = Math.sin(t * 1.2 + o.v * 6) * 3;
    g.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const a = rnd() * TAU;
      const r0 = r * (0.35 + rnd() * 0.35), r1 = r * (0.85 + rnd() * 0.28);
      g.strokeStyle = rnd() < 0.5 ? '#a8d870' : '#7cb84f';
      g.lineWidth = 2 + rnd() * 1.5;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.quadraticCurveTo(Math.cos(a + 0.12) * (r0 + r1) * 0.5 + sw * 0.5, Math.sin(a + 0.12) * (r0 + r1) * 0.5, Math.cos(a + 0.05) * r1 + sw, Math.sin(a + 0.05) * r1);
      g.stroke();
    }
  },
  pine(g, o) {
    const r = 40 * o.s;
    shadowBlob(g, 0, 0, r, r);
    for (let k = 0; k < 3; k++) {
      const rr = r * (1 - k * 0.28);
      g.fillStyle = ['#2c5f3a', '#356f44', '#3f8250'][k];
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + o.rot + k * 0.2;
        const q = i % 2 ? rr * 0.62 : rr;
        g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      g.closePath();
      g.fill();
    }
  },
  bush(g, o) {
    const r = 22 * o.s;
    shadowBlob(g, 0, 0, r * 1.3, r);
    g.fillStyle = '#4f9a3f';
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.arc((i - 1) * r * 0.7, Math.sin(i * 2 + o.rot) * r * 0.3, r * 0.75, 0, TAU);
      g.fill();
    }
    if (o.v > 0.6) {
      g.fillStyle = '#ff8fb1';
      g.beginPath();
      g.arc(r * 0.3, -r * 0.2, 3, 0, TAU);
      g.arc(-r * 0.4, r * 0.1, 3, 0, TAU);
      g.fill();
    }
  },
  rockb(g, o) {
    const r = 24 * o.s;
    g.rotate(o.rot);
    const pts = rockPts((o.v * 1e6) | 0, r, 7);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.save();
    g.translate(4, 5);
    poly(g, pts);
    g.fill();
    g.restore();
    g.fillStyle = '#8b8d90';
    poly(g, pts);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.beginPath();
    g.arc(-r * 0.25, -r * 0.25, r * 0.35, 0, TAU);
    g.fill();
  },
  boulder(g, o) {
    DECOR.rockb(g, { ...o, s: o.s * 2.2 });
  },
  reed(g, o, t) {
    const rnd = seeded((o.v * 1e6) | 0);
    const sw = Math.sin(t * 1.6 + o.v * 9) * 0.08;
    for (let i = 0; i < 9; i++) {
      const a = o.rot + (rnd() - 0.5) * 2.2 + sw;
      const l = (9 + rnd() * 10) * o.s;
      g.fillStyle = rnd() < 0.5 ? '#7f9d3a' : '#9bb84a';
      g.beginPath();
      g.ellipse(Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5, l * 0.55, 2, a, 0, TAU);
      g.fill();
    }
    if (o.v > 0.7) {
      g.fillStyle = '#6b4a2a';
      g.beginPath();
      g.ellipse(Math.cos(o.rot) * 12 * o.s, Math.sin(o.rot) * 12 * o.s, 4.5, 2.5, o.rot, 0, TAU);
      g.fill();
    }
  },
  lotus(g, o) {
    const rnd = seeded((o.v * 1e6) | 0);
    for (let i = 0; i < 4; i++) {
      const x = (rnd() - 0.5) * 70 * o.s, y = (rnd() - 0.5) * 50 * o.s, r = (11 + rnd() * 8) * o.s;
      g.fillStyle = i % 2 ? '#3f9a4a' : '#56b25a';
      g.beginPath();
      const a = rnd() * TAU;
      g.moveTo(x, y);
      g.arc(x, y, r, a + 0.35, a + TAU - 0.05);
      g.closePath();
      g.fill();
    }
    if (o.v > 0.4) {
      g.fillStyle = '#ffb3cf';
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        g.ellipse(Math.cos(a) * 5, Math.sin(a) * 5, 6, 3, a, 0, TAU);
      }
      g.fill();
      g.fillStyle = '#ffe36b';
      g.beginPath();
      g.arc(0, 0, 3, 0, TAU);
      g.fill();
    }
  },
  house(g, o) {
    const w = 96 * o.s, h = 62 * o.s;
    g.rotate(o.side < 0 ? 0.04 : -0.04);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.roundRect(-w / 2 + 9, -h / 2 + 11, w, h, 6);
    g.fill();
    const roof = o.v < 0.45 ? ['#a5583f', '#7c3c2b'] : ['#6b7684', '#4d5663'];
    g.fillStyle = roof[0];
    g.beginPath();
    g.roundRect(-w / 2, -h / 2, w, h / 2, [7, 7, 0, 0]);
    g.fill();
    g.fillStyle = roof[1];
    g.beginPath();
    g.roundRect(-w / 2, 0, w, h / 2, [0, 0, 7, 7]);
    g.fill();
    // 瓦片
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.lineWidth = 1.5;
    for (let x = -w / 2 + 7; x < w / 2 - 3; x += 7) {
      g.beginPath();
      g.moveTo(x, -h / 2 + 3);
      g.lineTo(x, h / 2 - 3);
      g.stroke();
    }
    // 屋脊（兩端微微翹起）
    g.fillStyle = '#2b2f36';
    g.fillRect(-w / 2 + 4, -3, w - 8, 6);
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo((sx * w) / 2 - sx * 4, -3);
      g.quadraticCurveTo((sx * w) / 2 + sx * 6, -4, (sx * w) / 2 + sx * 8, -10);
      g.lineTo((sx * w) / 2 - sx * 2, 3);
      g.closePath();
      g.fill();
    }
  },
  pavilion(g, o, t) {
    const r = 74;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    for (let i = 0; i < 8; i++) g.lineTo(Math.cos((i / 8) * TAU + 0.39) * r + 10, Math.sin((i / 8) * TAU + 0.39) * r + 12);
    g.fill();
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU + 0.39, a1 = ((i + 1) / 8) * TAU + 0.39;
      g.fillStyle = i % 2 ? '#2f6b5a' : '#3a806b';
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
      g.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = '#ffcf4a';
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= 8; i++) g.lineTo(Math.cos((i / 8) * TAU + 0.39) * r, Math.sin((i / 8) * TAU + 0.39) * r);
    g.stroke();
    g.fillStyle = '#c8352b';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.39;
      g.beginPath();
      g.arc(Math.cos(a) * (r + 3), Math.sin(a) * (r + 3), 5, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#ffcf4a';
    g.beginPath();
    g.arc(0, 0, 9, 0, TAU);
    g.fill();
  },
  tent(g, o) {
    const w = 60 * o.s, h = w / 2;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(-h + 7, -h + 8, w, w);
    const c = ['#c8352b', '#2f6fb0', '#e0a020', '#2f9a6a'][(o.v * 4) | 0];
    const tri = (pts, col) => {
      g.fillStyle = col;
      poly(g, pts);
      g.fill();
    };
    tri([[0, 0], [-h, -h], [h, -h]], shade(c, 0.25));
    tri([[0, 0], [h, -h], [h, h]], shade(c, -0.1));
    tri([[0, 0], [h, h], [-h, h]], shade(c, -0.3));
    tri([[0, 0], [-h, h], [-h, -h]], shade(c, 0.05));
    g.strokeStyle = '#fff6e6';
    g.lineWidth = 2;
    g.strokeRect(-h, -h, w, w);
    g.fillStyle = '#ffcf4a';
    g.beginPath();
    g.arc(0, 0, 3.5, 0, TAU);
    g.fill();
  },
  flag(g, o, t) {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.ellipse(3, 3, 5, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#6b4a2a';
    g.beginPath();
    g.arc(0, 0, 4, 0, TAU);
    g.fill();
    const c = ['#c8352b', '#ffcf4a', '#2f9a6a', '#2f6fb0'][(o.v * 4) | 0];
    const wv = Math.sin(t * 5 + o.v * 10) * 6;
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(14, -6 + wv * 0.4, 30, -2 + wv);
    g.lineTo(26, 12 + wv * 0.5);
    g.quadraticCurveTo(12, 10, 0, 14);
    g.closePath();
    g.fill();
  },
  lantern(g, o, t) {
    g.fillStyle = '#5a3b22';
    g.fillRect(-2, -2, 4, 4);
    const sw = Math.sin(t * 2 + o.v * 9) * 2;
    g.fillStyle = '#d9302a';
    g.beginPath();
    g.ellipse(sw, 12, 9, 11, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#ffcf4a';
    g.fillRect(sw - 5, 0, 10, 3);
    g.fillRect(sw - 5, 21, 10, 3);
    g.fillStyle = 'rgba(255,230,150,0.55)';
    g.beginPath();
    g.ellipse(sw - 2, 9, 3, 5, 0, 0, TAU);
    g.fill();
  },
  person(g, o, t) {
    if (o.v > 0.9) return DECOR.umbrella(g, o, t);
    const c = PEOPLE[(o.v * 7.3 * PEOPLE.length) % PEOPLE.length | 0];
    const f = -o.side; // 面向河
    const hop = Math.max(0, Math.sin(t * 7 + o.v * 40)) * (o.v > 0.65 ? 2.5 : 0);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath();
    g.ellipse(2, 3, 8, 10, 0, 0, TAU);
    g.fill();
    // 肩膀（跟面向的方向垂直）
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(-f * 1.5, 0, 6.5 * o.s, 10 * o.s, 0, 0, TAU);
    g.fill();
    if (o.v > 0.55) {
      // 舉手歡呼
      const a = Math.sin(t * 8 + o.v * 30) * 2.5;
      g.fillStyle = '#f1c9a0';
      g.beginPath();
      g.arc(f * 7, -8 - a - hop, 2.8, 0, TAU);
      g.arc(f * 7, 8 + a + hop, 2.8, 0, TAU);
      g.fill();
    }
    // 頭（頭髮 + 臉朝河）
    g.fillStyle = o.v > 0.8 ? '#7a5230' : '#2a1d14';
    g.beginPath();
    g.arc(0, 0, 5 * o.s, 0, TAU);
    g.fill();
    g.fillStyle = '#f1c9a0';
    g.beginPath();
    g.ellipse(f * 2.6 * o.s, 0, 2.6 * o.s, 3.8 * o.s, 0, 0, TAU);
    g.fill();
  },
  umbrella(g, o, t) {
    const r = 15;
    const cols = [['#ff4d6d', '#fff3e0'], ['#3fa9ff', '#ffffff'], ['#ffc83d', '#ff8a3d']][(o.v * 30) % 3 | 0];
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath();
    g.arc(4, 5, r, 0, TAU);
    g.fill();
    for (let i = 0; i < 8; i++) {
      g.fillStyle = cols[i % 2];
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, r, (i / 8) * TAU + o.v, ((i + 1) / 8) * TAU + o.v);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#5a3b22';
    g.beginPath();
    g.arc(0, 0, 2.5, 0, TAU);
    g.fill();
  },
};

// 裝飾陣列依 d 由大到小排好；找出畫面上的那一段
function firstVisible(list, dB) {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].d > dB) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
export function drawDecor(g, C, view, t, water) {
  const list = C.decor;
  for (let i = firstVisible(list, view.dB + 120); i < list.length; i++) {
    const o = list[i];
    if (o.d < view.dA - 120) break;
    if (!!o.water !== !!water) continue;
    if (o.x < view.xA - 120 || o.x > view.xB + 120) continue;
    const f = DECOR[o.k];
    if (!f) continue;
    g.save();
    g.translate(o.x, -o.d);
    f(g, o, t);
    g.restore();
  }
}
// 燈籠的光（節慶關卡，疊加）
export function drawLanternGlow(g, C, view, t) {
  const list = C.decor;
  for (let i = firstVisible(list, view.dB + 100); i < list.length; i++) {
    const o = list[i];
    if (o.d < view.dA - 100) break;
    if (o.k !== 'lantern') continue;
    const r = 60 + Math.sin(t * 3 + o.v * 9) * 5;
    const gr = g.createRadialGradient(o.x, -o.d + 12, 0, o.x, -o.d + 12, r);
    gr.addColorStop(0, 'rgba(255,170,80,0.45)');
    gr.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = gr;
    g.fillRect(o.x - r, -o.d + 12 - r, r * 2, r * 2);
  }
}

/* ------------------------------------------------------------------ */
/* 起點、終點、橋                                                         */
/* ------------------------------------------------------------------ */
export function drawStartLine(g, C, t) {
  const d = 0;
  const c = C.center(d), hw = C.half(d);
  for (let x = c - hw + 20; x <= c + hw - 20; x += 34) {
    const k = Math.round((x - c) / 34);
    g.fillStyle = k % 2 ? '#ffffff' : '#e8443a';
    g.beginPath();
    g.arc(x, -d + Math.sin(t * 2 + x) * 1.5, 7, 0, TAU);
    g.fill();
  }
}
export function drawFinish(g, C, t, flagGone, text) {
  const d = C.len;
  const c = C.center(d), hw = C.half(d);
  // 水面上的格子線
  for (let i = 0; i * 26 < hw * 2; i++) {
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.75)' : 'rgba(20,20,30,0.55)';
      g.fillRect(c - hw + i * 26, -d - 13 + j * 13, 26, 13);
    }
  }
  // 中間的標旗（奪標）
  if (!flagGone) drawFlagPole(g, c, -d - 30, t);
}
function drawFlagPole(g, x, y, t) {
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.beginPath();
  g.ellipse(x, y + 4, 18, 9, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#c8352b';
  g.beginPath();
  g.arc(x, y, 11, 0, TAU);
  g.fill();
  g.fillStyle = '#ffcf4a';
  g.beginPath();
  g.arc(x, y, 5, 0, TAU);
  g.fill();
  const wv = Math.sin(t * 6) * 6;
  g.fillStyle = '#ff3b30';
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + 22, y - 10 + wv * 0.4, x + 46, y - 4 + wv);
  g.lineTo(x + 40, y + 18 + wv * 0.5);
  g.quadraticCurveTo(x + 20, y + 14, x, y + 20);
  g.closePath();
  g.fill();
  g.strokeStyle = '#ffcf4a';
  g.lineWidth = 2;
  g.stroke();
}
// 終點的牌樓（畫在船上面）
export function drawFinishGate(g, C, t, text) {
  const d = C.len;
  const c = C.center(d), hw = C.half(d);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(c - hw - 60 + 14, -d - 22 + 18, hw * 2 + 120, 44);
  for (const s of [-1, 1]) {
    g.fillStyle = '#9c1f18';
    g.beginPath();
    g.arc(c + s * (hw + 46), -d, 18, 0, TAU);
    g.fill();
    g.fillStyle = '#ffcf4a';
    g.beginPath();
    g.arc(c + s * (hw + 46), -d, 8, 0, TAU);
    g.fill();
  }
  const gr = g.createLinearGradient(0, -d - 22, 0, -d + 22);
  gr.addColorStop(0, '#e4473a');
  gr.addColorStop(1, '#a32019');
  g.fillStyle = gr;
  g.fillRect(c - hw - 40, -d - 22, hw * 2 + 80, 44);
  g.strokeStyle = '#ffcf4a';
  g.lineWidth = 4;
  g.strokeRect(c - hw - 40, -d - 22, hw * 2 + 80, 44);
  g.fillStyle = '#ffe9a8';
  g.font = '900 30px "GP Display", "GP Display Ext", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, c, -d + 1);
  // 兩邊的小旗子
  for (let i = 0; i < 6; i++) {
    const x = c - hw - 30 + (i / 5) * (hw * 2 + 60);
    g.fillStyle = ['#ffcf4a', '#2f9a6a', '#2f6fb0'][i % 3];
    g.beginPath();
    g.moveTo(x - 9, -d + 22);
    g.lineTo(x + 9, -d + 22);
    g.lineTo(x, -d + 40 + Math.sin(t * 5 + i) * 3);
    g.closePath();
    g.fill();
  }
}
export function drawBridgeShadow(g, C, d) {
  const c = C.center(d), hw = C.half(d);
  g.fillStyle = 'rgba(0,20,40,0.3)';
  g.fillRect(c - hw - 20, -d - 30 + 26, hw * 2 + 40, 70);
}
export function drawBridge(g, C, d, theme) {
  const c = C.center(d), hw = C.half(d);
  const x0 = c - hw - 110, x1 = c + hw + 110;
  const stone = theme === 'gorge';
  if (stone) {
    // 吊橋：木板 + 繩子
    g.fillStyle = '#7a5230';
    g.fillRect(x0, -d - 20, x1 - x0, 40);
    g.strokeStyle = '#4f331c';
    g.lineWidth = 2;
    for (let x = x0 + 8; x < x1; x += 14) {
      g.beginPath();
      g.moveTo(x, -d - 20);
      g.lineTo(x, -d + 20);
      g.stroke();
    }
    g.strokeStyle = '#d6b07a';
    g.lineWidth = 3;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(x0, -d + s * 22);
      g.lineTo(x1, -d + s * 22);
      g.stroke();
    }
    return;
  }
  const gr = g.createLinearGradient(0, -d - 34, 0, -d + 34);
  gr.addColorStop(0, '#d8d2c4');
  gr.addColorStop(0.5, '#bdb5a4');
  gr.addColorStop(1, '#9e9686');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(x0, -d - 30);
  g.quadraticCurveTo(c, -d - 40, x1, -d - 30);
  g.lineTo(x1, -d + 30);
  g.quadraticCurveTo(c, -d + 40, x0, -d + 30);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 1.5;
  for (let x = x0 + 20; x < x1; x += 22) {
    g.beginPath();
    g.moveTo(x, -d - 32);
    g.lineTo(x, -d + 32);
    g.stroke();
  }
  g.fillStyle = '#c8352b';
  for (const s of [-1, 1]) {
    g.fillRect(x0, -d + s * 33 - 4, x1 - x0, 8);
    for (let x = x0 + 10; x < x1; x += 40) {
      g.fillStyle = '#ffcf4a';
      g.beginPath();
      g.arc(x, -d + s * 33, 5, 0, TAU);
      g.fill();
      g.fillStyle = '#c8352b';
    }
  }
}

/* ------------------------------------------------------------------ */
/* 龍舟                                                                 */
/* ------------------------------------------------------------------ */
const L = BOAT.L, HL = L / 2, HW = 26;
export const ROW_Y = [-40, -6, 28, 62];
function hullShape(g, w) {
  g.beginPath();
  g.moveTo(0, -HL - 2);
  g.bezierCurveTo(w * 0.75, -HL + 6, w, -HL + 40, w, -HL + 74);
  g.lineTo(w, HL - 62);
  g.bezierCurveTo(w, HL - 20, w * 0.5, HL - 2, 0, HL + 6);
  g.bezierCurveTo(-w * 0.5, HL - 2, -w, HL - 20, -w, HL - 62);
  g.lineTo(-w, -HL + 74);
  g.bezierCurveTo(-w, -HL + 40, -w * 0.75, -HL + 6, 0, -HL - 2);
  g.closePath();
}
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const easeIO = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
function paddleOff(tau) {
  if (tau < 0.32) return { y: -24 + 48 * easeOut(tau / 0.32), wet: 1 };
  if (tau < 0.9) return { y: 24 - 48 * easeIO((tau - 0.32) / 0.58), wet: 0 };
  return { y: -24, wet: 0 };
}
// 槳葉在世界座標的位置（給水花用）
export function bladeWorld(b, side, row) {
  const lx = side * 46, ly = ROW_Y[row] - 6;
  const s = Math.sin(b.h), c = Math.cos(b.h);
  // 局部 (lx, ly) → 畫布：旋轉 h，再平移；畫布 y = -d
  const X = b.x + lx * c - ly * s;
  const Y = -b.d + lx * s + ly * c;
  return { x: X, d: -Y };
}
export function boatPoint(b, lx, ly) {
  const s = Math.sin(b.h), c = Math.cos(b.h);
  return { x: b.x + lx * c - ly * s, d: b.d - (lx * s + ly * c) };
}

function drawPaddler(g, x, y, side, shirt, band, tau, t, wake) {
  const p = paddleOff(tau);
  const bx = side * 46, by = y + p.y;
  // 槳
  g.lineCap = 'round';
  g.strokeStyle = '#6b4a2a';
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(x + side * 2, y - 2);
  g.lineTo(bx, by);
  g.stroke();
  if (p.wet) {
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(bx, by + 6, 9, 13, 0, 0, TAU);
    g.fill();
  } else {
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath();
    g.ellipse(bx + 4, by + 6, 5, 11, 0, 0, TAU);
    g.fill();
  }
  g.fillStyle = p.wet ? '#8a5a30' : '#d9a868';
  g.beginPath();
  g.ellipse(bx, by, 5, 11, 0, 0, TAU);
  g.fill();
  g.strokeStyle = band;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(bx - 4, by - 5);
  g.lineTo(bx + 4, by - 5);
  g.stroke();
  // 手臂
  g.strokeStyle = shade(shirt, -0.15);
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x - 7, y);
  g.lineTo(x + side * 4 + (bx - x) * 0.35, y + (by - y) * 0.35 - 2);
  g.moveTo(x + 7, y);
  g.lineTo(x + side * 6 + (bx - x) * 0.45, y + (by - y) * 0.45 + 2);
  g.stroke();
  // 身體、頭
  const lean = p.wet ? 3 : -2;
  g.fillStyle = shirt;
  g.beginPath();
  g.ellipse(x, y + lean * 0.5, 10, 7, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#2a1d14';
  g.beginPath();
  g.arc(x, y - 1 + lean, 5.8, 0, TAU);
  g.fill();
  g.strokeStyle = band;
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(x, y - 1 + lean, 5.8, Math.PI * 0.9, Math.PI * 2.1);
  g.stroke();
}

/**
 * @param seats [{ side, row, shirt, band, tau, mark }]：mark = 玩家編號（畫一個小色環）
 * @param fx    { glow, surge, flag, drum（距離上一拍幾秒）, speed }
 */
export function drawBoat(g, b, sc, seats, t, fx) {
  g.save();
  g.translate(b.x, -b.d);
  g.rotate(b.h);
  // 龍騰的光
  if (fx.surge) {
    const gr = g.createRadialGradient(0, 0, 20, 0, 0, HL + 60);
    gr.addColorStop(0, 'rgba(255,220,100,0.35)');
    gr.addColorStop(1, 'rgba(255,180,40,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(0, 0, 90, HL + 60, 0, 0, TAU);
    g.fill();
  }
  // 影子
  g.save();
  g.translate(8, 10);
  g.fillStyle = 'rgba(0,20,40,0.3)';
  hullShape(g, HW + 2);
  g.fill();
  g.restore();
  // 尾巴
  g.fillStyle = sc.head;
  g.strokeStyle = sc.trim;
  g.lineWidth = 2;
  const tw = Math.sin(t * 3 + (b.rival ? b.id : 0)) * 5;
  g.beginPath();
  g.moveTo(-8, HL - 4);
  g.quadraticCurveTo(-26 + tw, HL + 24, -6 + tw, HL + 44);
  g.quadraticCurveTo(0 + tw, HL + 30, 6 + tw, HL + 44);
  g.quadraticCurveTo(26 + tw, HL + 24, 8, HL - 4);
  g.closePath();
  g.fill();
  g.stroke();
  // 船身
  const gr = g.createLinearGradient(-HW, 0, HW, 0);
  gr.addColorStop(0, sc.hull2);
  gr.addColorStop(0.3, sc.hull);
  gr.addColorStop(0.7, sc.hull);
  gr.addColorStop(1, sc.hull2);
  g.fillStyle = gr;
  hullShape(g, HW);
  g.fill();
  // 鱗片
  g.strokeStyle = rgba(sc.trim, 0.55);
  g.lineWidth = 1.5;
  for (let y = -HL + 70; y < HL - 50; y += 13) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * (HW - 3.5), y, 4.5, s < 0 ? -Math.PI / 2 : Math.PI / 2, s < 0 ? Math.PI / 2 : Math.PI * 1.5, s > 0);
      g.stroke();
    }
  }
  // 甲板
  g.fillStyle = sc.deck;
  hullShape(g, HW - 8);
  g.fill();
  g.strokeStyle = sc.trim;
  g.lineWidth = 2.5;
  hullShape(g, HW - 7);
  g.stroke();
  g.strokeStyle = 'rgba(80,50,20,0.25)';
  g.lineWidth = 1;
  for (let y = -HL + 60; y < HL - 30; y += 9) {
    g.beginPath();
    g.moveTo(-HW + 9, y);
    g.lineTo(HW - 9, y);
    g.stroke();
  }
  // 座位橫板
  g.fillStyle = shade(sc.deck, -0.25);
  for (const y of ROW_Y) g.fillRect(-HW + 8, y + 6, (HW - 8) * 2, 5);
  // 舵手（船尾）
  const sw = Math.sin(t * 1.3 + (b.rival ? b.id * 2 : 0)) * 0.12;
  g.save();
  g.translate(0, HL - 24);
  g.strokeStyle = '#6b4a2a';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(4, 0);
  g.lineTo(10 + Math.sin(sw) * 60, 70);
  g.stroke();
  g.fillStyle = '#d9a868';
  g.beginPath();
  g.ellipse(10 + Math.sin(sw) * 60, 74, 6, 13, sw, 0, TAU);
  g.fill();
  g.fillStyle = sc.crew;
  g.beginPath();
  g.ellipse(0, 0, 10, 7, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#2a1d14';
  g.beginPath();
  g.arc(0, 0, 5.8, 0, TAU);
  g.fill();
  g.restore();
  // 槳手
  for (const st of seats) drawPaddler(g, st.side * 13, ROW_Y[st.row], st.side, st.shirt, st.band, st.tau, t);
  for (const st of seats) {
    if (st.mark == null) continue;
    g.strokeStyle = st.band;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(st.side * 13, ROW_Y[st.row], 13, 0, TAU);
    g.stroke();
  }
  // 鼓手、鼓
  const dk = fx.drum != null && fx.drum >= 0 ? clamp(1 - fx.drum / 0.18, 0, 1) : 0;
  g.fillStyle = '#7a1d14';
  g.beginPath();
  g.arc(0, -HL + 70, 13, 0, TAU);
  g.fill();
  g.fillStyle = '#f2d9a8';
  g.beginPath();
  g.arc(0, -HL + 70, 10 + dk * 1.5, 0, TAU);
  g.fill();
  if (dk > 0) {
    g.strokeStyle = `rgba(255,255,255,${dk * 0.8})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, -HL + 70, 14 + (1 - dk) * 14, 0, TAU);
    g.stroke();
  }
  g.fillStyle = sc.crew;
  g.beginPath();
  g.ellipse(0, -HL + 52, 10, 7, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#2a1d14';
  g.beginPath();
  g.arc(0, -HL + 51, 5.8, 0, TAU);
  g.fill();
  g.strokeStyle = '#4a2f18';
  g.lineWidth = 3;
  g.beginPath();
  const arm = dk > 0 ? 6 : -2;
  g.moveTo(-6, -HL + 54);
  g.lineTo(-5, -HL + 64 + arm);
  g.moveTo(6, -HL + 54);
  g.lineTo(5, -HL + 64 + arm);
  g.stroke();
  // 龍頭
  drawHead(g, sc, t, b, fx);
  // 同心：船身發光
  if (fx.glow > 0.01) {
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = `rgba(255,214,90,${fx.glow * 0.9})`;
    g.lineWidth = 7;
    hullShape(g, HW + 3);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
}
function drawHead(g, sc, t, b, fx) {
  g.save();
  g.translate(0, -HL + 4);
  const wig = Math.sin(t * 4 + (b.rival ? b.id : 0)) * 4;
  // 鬚
  g.strokeStyle = sc.head2;
  g.lineWidth = 2;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 7, -50);
    g.quadraticCurveTo(s * 26, -44 + wig, s * 34, -22 - wig);
    g.stroke();
  }
  // 鬃毛
  g.fillStyle = sc.head2;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = -30 + i * 9;
      g.beginPath();
      g.moveTo(s * 10, y - 4);
      g.lineTo(s * (22 + (i % 2) * 4), y + 2 + wig * 0.3);
      g.lineTo(s * 10, y + 5);
      g.closePath();
      g.fill();
    }
  }
  // 頭
  g.fillStyle = sc.head;
  g.beginPath();
  g.moveTo(-12, 4);
  g.bezierCurveTo(-17, -20, -14, -44, -8, -54);
  g.quadraticCurveTo(0, -64, 8, -54);
  g.bezierCurveTo(14, -44, 17, -20, 12, 4);
  g.closePath();
  g.fill();
  g.strokeStyle = sc.trim;
  g.lineWidth = 2;
  g.stroke();
  // 角
  g.strokeStyle = sc.head2;
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 6, -30);
    g.quadraticCurveTo(s * 18, -20, s * 16, -2);
    g.stroke();
  }
  // 眼睛
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(s * 9, -38, 5, 0, TAU);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(s * 9.5, -39.5, 2.6, 0, TAU);
    g.fill();
  }
  // 嘴、鼻
  g.fillStyle = '#7a1010';
  g.beginPath();
  g.ellipse(0, -57, 5, 3, 0, 0, TAU);
  g.fill();
  if (fx.surge) {
    // 龍騰：嘴巴噴金光
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.7;
      const l = 30 + Math.random() * 40;
      g.fillStyle = `rgba(255,${180 + ((Math.random() * 60) | 0)},60,0.5)`;
      g.beginPath();
      g.moveTo(0, -60);
      g.lineTo(Math.cos(a - 0.12) * l, -60 + Math.sin(a - 0.12) * l);
      g.lineTo(Math.cos(a + 0.12) * l, -60 + Math.sin(a + 0.12) * l);
      g.closePath();
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  if (fx.flag) drawFlagPole(g, 0, -20, t);
  g.restore();
}
