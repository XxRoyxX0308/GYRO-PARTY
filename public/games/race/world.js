/*
 * 3D 場景：天空、地形、路面、路肩、護欄、高架橋（橋面＋橋墩）、捷徑、各主題的風景、門
 * 全部依照 tracks.js 編譯好的賽道資料產生（同一條賽道每次長得一樣）
 */
import * as THREE from '../../vendor/three.module.min.js';
import { ARENA } from './tracks.js';

// 場景裡的文字（看板、標誌）跟著主畫面的語言
const L = (key, fallback) => (window.I18N ? window.I18N.t(key) : fallback);

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function seeded(s) {
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
// 平滑雜訊（value noise + fbm）
function hash2(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let k = 0; k < oct; k++) {
    s += a * vnoise(x * f + k * 17.3, z * f - k * 9.1);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}
const col3 = (c) => new THREE.Color(c);

/* ------------------------------------------------------------------ */
/* 主題                                                                 */
/* ------------------------------------------------------------------ */
export const THEMES = {
  grass: {
    sky: { top: '#2a78dc', mid: '#7ab9f4', hor: '#d9eefc', sun: [0.55, 0.6, 0.3], sunCol: '#fff6dc', glow: 0.55, clouds: 34, cloudCol: '#ffffff' },
    fog: 0xd9eefc, fogNear: 320, fogFar: 1800,
    hemi: [0xe4f3ff, 0x5d7c3c, 1.15], sun: [0xfff1d8, 2.4],
    ground: { a: '#58a444', b: '#468e36', c: '#86c35e', verge: '#93835d', rock: '#867e72', far: '#5c9a49' },
    road: { base: '#3f434a', line: '#f4f4f4', center: 'dash', curb: ['#ffffff', '#e0263a'] },
    alt: { base: '#8f7752', line: '#f6ead0', dirt: true },
    barrier: 'armco', accent: '#e0263a', deck: '#cbc7be', pier: '#d3cfc5', bridgeRail: '#e0263a',
    mount: { base: '#4f7a60', top: '#f2f6fa', snow: 0.66, h: [120, 300] },
    decor: 'grass',
  },
  desert: {
    sky: { top: '#2f7fd2', mid: '#8cc2ec', hor: '#f6dbb2', sun: [-0.4, 0.55, 0.5], sunCol: '#fff1d0', glow: 0.7, clouds: 10, cloudCol: '#fff8ee' },
    fog: 0xf2d6ae, fogNear: 300, fogFar: 1800,
    hemi: [0xfff1dc, 0x9b6a3c, 1.25], sun: [0xffe3b8, 2.5],
    ground: { a: '#e0a763', b: '#d29352', c: '#edc187', verge: '#c08c58', rock: '#b4623a', far: '#d79e5b' },
    road: { base: '#4a433d', line: '#ffd23f', center: 'dash', curb: ['#ffffff', '#2a7fff'] },
    alt: { base: '#c79a62', line: '#fff0d2', dirt: true },
    barrier: 'armco', accent: '#2a7fff', deck: '#d2ad86', pier: '#c99f74', bridgeRail: '#2a7fff',
    mount: { base: '#b9673c', top: '#e7a46c', snow: 2, h: [70, 170], mesa: true },
    decor: 'desert',
  },
  city: {
    sky: { top: '#03061a', mid: '#0d1538', hor: '#3a2f63', sun: [0.35, 0.45, -0.6], sunCol: '#eef2ff', glow: 0.22, moon: true, stars: true, clouds: 0 },
    fog: 0x2a2752, fogNear: 180, fogFar: 1250,
    hemi: [0x9aa8ff, 0x231c3a, 1.0], sun: [0xbfcfff, 0.75],
    ground: { a: '#3a3d48', b: '#33363f', c: '#41444f', verge: '#6d707a', rock: '#4a4c55', far: '#23242c' },
    road: { base: '#2b2e35', line: '#f4f4f4', center: 'double', curb: ['#ffffff', '#202024'] },
    alt: { base: '#5a4038', line: '#ffcf6a', bricks: true },
    barrier: 'concrete', accent: '#ff3d9a', deck: '#8d8f98', pier: '#9a9ca5', bridgeRail: '#29e0ff', night: true,
    mount: null,
    decor: 'city',
  },
  beach: {
    sky: { top: '#167bd2', mid: '#6fc4f3', hor: '#e8f7fc', sun: [0.3, 0.75, -0.45], sunCol: '#fffbe8', glow: 0.6, clouds: 26, cloudCol: '#ffffff' },
    fog: 0xe4f5fb, fogNear: 340, fogFar: 2000,
    hemi: [0xeaf8ff, 0x6c8c5a, 1.2], sun: [0xfff6e0, 2.5],
    ground: { a: '#6cba50', b: '#58a843', c: '#88c862', verge: '#d9c48e', rock: '#8d8679', sand: '#ecd8a4', wet: '#c9b27c', sea: '#3aa7a6', far: '#2a8fa8' },
    road: { base: '#44474e', line: '#ffffff', center: 'dash', curb: ['#ffffff', '#ff5a3c'] },
    alt: { base: '#d6bd88', line: '#fff6de', dirt: true },
    barrier: 'concrete', accent: '#1f9bd8', deck: '#e8e4da', pier: '#ebe7dd', bridgeRail: '#1f9bd8',
    mount: { base: '#4f8a5d', top: '#93b98a', snow: 2, h: [60, 150] },
    decor: 'beach',
  },
  snow: {
    sky: { top: '#3f72bd', mid: '#9ab9dd', hor: '#e9f0f6', sun: [0.4, 0.4, 0.55], sunCol: '#ffffff', glow: 0.45, clouds: 40, cloudCol: '#f4f7fb' },
    fog: 0xe6edf4, fogNear: 240, fogFar: 1400,
    hemi: [0xeef6ff, 0x8a96a8, 1.25], sun: [0xffffff, 1.9],
    ground: { a: '#f4f7fb', b: '#e2eaf3', c: '#ffffff', verge: '#b9c1ca', rock: '#59626c', far: '#e6edf4' },
    road: { base: '#3b3f46', line: '#ffffff', center: 'dash', curb: ['#ffffff', '#1f62e8'] },
    alt: { base: '#a9c4d8', line: '#ffffff', ice: true },
    barrier: 'armco', accent: '#ff7a1a', deck: '#c8ccd2', pier: '#cdd1d6', bridgeRail: '#1f62e8',
    mount: { base: '#58616d', top: '#ffffff', snow: 0.32, h: [160, 360] },
    decor: 'snow',
  },
  volcano: {
    sky: { top: '#2a0c10', mid: '#6e2818', hor: '#e07040', sun: [-0.5, 0.22, 0.6], sunCol: '#ffb070', glow: 0.65, clouds: 22, cloudCol: '#e0a080' },
    fog: 0x8a3c24, fogNear: 220, fogFar: 1350,
    hemi: [0xffcfb0, 0x5a3024, 1.55], sun: [0xffb486, 2.3],
    ground: { a: '#4d413b', b: '#3f3530', c: '#5e5047', verge: '#776a60', rock: '#2f2927', glow: '#ff5a1a', far: '#3a2c27' },
    road: { base: '#36363c', line: '#ffb020', center: 'dash', curb: ['#ffd23f', '#18181a'] },
    alt: { base: '#4a2a22', line: '#ff8a2a', cracks: true },
    barrier: 'concrete', accent: '#ffb020', deck: '#7a716b', pier: '#6e6560', bridgeRail: '#ff6a1a',
    mount: { base: '#3a2826', top: '#6a3e30', snow: 2, h: [100, 240] },
    decor: 'volcano',
  },
  inferno: {
    sky: { top: '#1a0608', mid: '#5a1c12', hor: '#d0582c', sun: [0.4, 0.18, -0.6], sunCol: '#ff8a4a', glow: 0.6, clouds: 26, cloudCol: '#c07050' },
    fog: 0x7a2e1a, fogNear: 260, fogFar: 1500,
    hemi: [0xffc8a8, 0x6a2a18, 1.45], sun: [0xffb080, 2.1],
    road: { base: '#2f2c30', line: '#ffb020', center: 'none', curb: ['#ffd23f', '#18181a'], cracks: true },
    barrier: 'concrete', accent: '#ff6a1a', deck: '#6a605a', pier: '#3e3532', bridgeRail: '#ff6a1a',
    mount: { base: '#2a1c1a', top: '#5a3226', snow: 2, h: [140, 320] },
    decor: 'inferno',
  },
  sky: {
    sky: { top: '#4a7fe8', mid: '#9ec8ff', hor: '#f0f5ff', sun: [0.5, 0.55, 0.4], sunCol: '#ffffff', glow: 0.5, clouds: 46, cloudCol: '#ffffff' },
    fog: 0xe8f0ff, fogNear: 320, fogFar: 1500,
    hemi: [0xffffff, 0x8f9ce0, 1.0], sun: [0xffffff, 1.5],
    road: { base: '#4636b8', line: '#ffffff', center: 'none', curb: ['#ffffff', '#ff3d7f'], tiles: true },
    barrier: 'glass', accent: '#ff3d7f', deck: '#b9a8ff', pier: '#ffffff', bridgeRail: '#ff3d7f',
    decor: 'sky',
  },
};

/* ------------------------------------------------------------------ */
/* 小工具                                                                */
/* ------------------------------------------------------------------ */
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const rgba = (hex, a) => {
  const c = col3(hex);
  return `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${a})`;
};

// 第 i 點、橫向 lat、往上 dy 的位置（含彎道傾斜）
function edgePt(P, i, lat, dy = 0) {
  const tb = Math.tan(P.bank[i]);
  return [P.px[i] + P.lx[i] * lat, P.py[i] - lat * tb + dy, P.pz[i] + P.lz[i] * lat];
}

/*
 * 沿著路擠出一條斷面：prof(i) 回傳 [[lat, dy, u?], ...]，
 * 依「從車後面往前看」的順時針排列 → 面朝外。每一段斷面各自一條（邊角是硬的）
 * skip(i) = true 就不畫 i → i+1 那一格
 */
function sweep(P, prof, skip, opt) {
  const pos = [], uv = [], col = [], idx = [];
  const n = P.n;
  const segs = P.closed ? n : n - 1;
  const vLen = opt.vLen || 8;
  const uScale = opt.uScale || 1;
  let prevBase = 0, open = false;
  for (let k = 0; k <= segs; k++) {
    const i = k % n;
    const drawSeg = k < segs && !skip(i);
    const needVert = drawSeg || (k > 0 && open);
    if (!needVert) {
      open = false;
      continue;
    }
    const pr = prof(i);
    const v = (k * P.ds) / vLen;
    const base = pos.length / 3;
    let ucum = 0;
    const c = opt.color ? opt.color(i) : null;
    for (let e = 0; e < pr.length - 1; e++) {
      const a = pr[e], b = pr[e + 1];
      pos.push(...edgePt(P, i, a[0], a[1]), ...edgePt(P, i, b[0], b[1]));
      const el = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (a.length > 2) uv.push(a[2], v, b[2], v);
      else uv.push(ucum / uScale, v, (ucum + el) / uScale, v);
      ucum += el;
      if (c) col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
    }
    if (open) {
      for (let e = 0; e < pr.length - 1; e++) {
        const p0 = prevBase + e * 2, q0 = p0 + 1, p1 = base + e * 2, q1 = p1 + 1;
        idx.push(p0, q0, p1, q0, q1, p1);
      }
    }
    prevBase = base;
    open = drawSeg;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (opt.color) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, opt.mat);
  return m;
}

/* 把多個小零件（不同顏色）合成一個幾何（用頂點顏色），給 InstancedMesh 用 */
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function P(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, flat = false) {
  _q.setFromEuler(_e.set(rx, ry, rz));
  return { geo, color, m: new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)), flat };
}
function mergeParts(parts) {
  const gs = [];
  let total = 0;
  for (const p of parts) {
    const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()).applyMatrix4(p.m);
    g.deleteAttribute('uv');
    if (p.flat || !g.attributes.normal) g.computeVertexNormals();
    gs.push([g, col3(p.color)]);
    total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const [g, c] of gs) {
    const a = g.attributes.position.array, b = g.attributes.normal.array;
    pos.set(a, o * 3);
    nor.set(b, o * 3);
    for (let k = 0; k < g.attributes.position.count; k++) {
      col[(o + k) * 3] = c.r;
      col[(o + k) * 3 + 1] = c.g;
      col[(o + k) * 3 + 2] = c.b;
    }
    o += g.attributes.position.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
// 凹凸不平的石頭
function rockGeo(seed, detail = 1, jag = 0.28) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = 1 + (hash2(Math.round(_v.x * 50) + seed, Math.round(_v.y * 50) * 7 + Math.round(_v.z * 50) * 13) - 0.5) * 2 * jag;
    p.setXYZ(i, _v.x * k, _v.y * k, _v.z * k);
  }
  g.computeVertexNormals();
  return g;
}
/*
 * 一次放很多個：list = [{ x, y, z, s (數字或 [sx,sy,sz]), ry, rx, rz, c (顏色) }]
 */
const _d = new THREE.Object3D();
function instanced(geo, mat, list) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const tmp = new THREE.Color();
  list.forEach((o, k) => {
    _d.position.set(o.x, o.y, o.z);
    _d.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'XYZ');
    if (Array.isArray(o.s)) _d.scale.set(o.s[0], o.s[1], o.s[2]);
    else _d.scale.setScalar(o.s == null ? 1 : o.s);
    _d.updateMatrix();
    im.setMatrixAt(k, _d.matrix);
    if (o.c != null) im.setColorAt(k, tmp.set(o.c));
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

/* ------------------------------------------------------------------ */
/* 材質（canvas 畫的貼圖）                                                */
/* ------------------------------------------------------------------ */
function skyTexture(sk, fogHex) {
  const fog = '#' + col3(fogHex).getHexString();
  return canvasTex(2048, 1024, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H / 2);
    gr.addColorStop(0, sk.top);
    gr.addColorStop(0.58, sk.mid);
    gr.addColorStop(1, sk.hor);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H / 2 + 2);
    const lo = g.createLinearGradient(0, H / 2, 0, H);
    lo.addColorStop(0, sk.hor);
    lo.addColorStop(0.08, fog);
    lo.addColorStop(1, fog);
    g.fillStyle = lo;
    g.fillRect(0, H / 2, W, H / 2);
    const rnd = seeded(77);
    if (sk.stars) {
      for (let k = 0; k < 1400; k++) {
        const y = Math.pow(rnd(), 1.5) * H * 0.47;
        const a = (0.25 + rnd() * 0.75) * (1 - y / (H * 0.5));
        g.fillStyle = `rgba(255,255,255,${a})`;
        const s = rnd() < 0.06 ? 2.4 : 1.3;
        g.fillRect(rnd() * W, y, s, s);
      }
    }
    // 太陽 / 月亮
    const d = new THREE.Vector3(...sk.sun).normalize();
    const X = (Math.atan2(d.z, d.x) / TAU + 0.5) * W, Y = (0.5 - Math.asin(d.y) / Math.PI) * H;
    const glowR = 320;
    const gl = g.createRadialGradient(X, Y, 0, X, Y, glowR);
    gl.addColorStop(0, rgba(sk.sunCol, sk.glow));
    gl.addColorStop(0.25, rgba(sk.sunCol, sk.glow * 0.35));
    gl.addColorStop(1, rgba(sk.sunCol, 0));
    g.fillStyle = gl;
    g.fillRect(X - glowR, Y - glowR, glowR * 2, glowR * 2);
    g.fillStyle = sk.moon ? '#f4f1e6' : rgba(sk.sunCol, 1);
    g.beginPath();
    g.arc(X, Y, sk.moon ? 20 : 26, 0, TAU);
    g.fill();
    if (sk.moon) {
      g.fillStyle = 'rgba(190,185,170,0.5)';
      for (const [dx, dy, r] of [[-6, -4, 5], [7, 5, 4], [-3, 9, 3]]) {
        g.beginPath();
        g.arc(X + dx, Y + dy, r, 0, TAU);
        g.fill();
      }
    }
    // 雲（地平線附近一團一團）
    for (let k = 0; k < (sk.clouds || 0); k++) {
      const cx = rnd() * W;
      const el = 1.5 + Math.pow(rnd(), 1.6) * 24;
      const cy = (0.5 - el / 180) * H;
      const wdt = 50 + rnd() * 150 * (1 - el / 30);
      const puffs = 5 + ((rnd() * 8) | 0);
      for (let p = 0; p < puffs; p++) {
        const px = cx + (rnd() - 0.5) * wdt * 1.6;
        const py = cy + (rnd() - 0.6) * wdt * 0.18;
        const r = wdt * (0.25 + rnd() * 0.35);
        for (const ox of [0, -W, W]) {
          g.save();
          g.translate(px + ox, py);
          g.scale(1, 0.42);
          const cg = g.createRadialGradient(0, -r * 0.2, 0, 0, 0, r);
          cg.addColorStop(0, rgba(sk.cloudCol, 0.9));
          cg.addColorStop(0.6, rgba(sk.cloudCol, 0.55));
          cg.addColorStop(1, rgba(sk.cloudCol, 0));
          g.fillStyle = cg;
          g.beginPath();
          g.arc(0, 0, r, 0, TAU);
          g.fill();
          g.restore();
        }
      }
    }
  }, false);
}

function roadTexture(R, narrow) {
  return canvasTex(512, 1024, (g, w, h) => {
    g.fillStyle = R.base;
    g.fillRect(0, 0, w, h);
    const rnd = seeded(narrow ? 9 : 3);
    if (R.tiles) {
      g.strokeStyle = 'rgba(255,255,255,0.16)';
      g.lineWidth = 4;
      for (let y = 0; y <= h; y += 128) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      for (let x = 64; x < w; x += 96) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      for (let k = 0; k < 900; k++) {
        g.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`;
        g.fillRect(rnd() * w, rnd() * h, 4, 4);
      }
    } else if (R.bricks) {
      // 窄巷：紅磚
      const bw = 64, bh = 32;
      for (let y = 0, r = 0; y < h; y += bh, r++) {
        for (let x = -(r % 2) * (bw / 2); x < w; x += bw) {
          const v = 0.85 + rnd() * 0.3;
          const c = col3(R.base).multiplyScalar(v);
          g.fillStyle = '#' + c.getHexString();
          g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        }
      }
    } else {
      // 柏油：細碎顆粒 + 修補痕跡 + 輪胎磨痕 + 裂縫
      for (let k = 0; k < 22000; k++) {
        const v = rnd();
        g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.06 + rnd() * 0.1})` : `rgba(255,255,255,${0.03 + rnd() * 0.06})`;
        const s = 1 + rnd() * 2.2;
        g.fillRect(rnd() * w, rnd() * h, s, s);
      }
      for (let k = 0; k < (R.dirt ? 70 : 26); k++) {
        g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
        g.beginPath();
        g.ellipse(rnd() * w, rnd() * h, 20 + rnd() * 70, 14 + rnd() * 60, rnd() * 3, 0, TAU);
        g.fill();
      }
      if (!R.dirt && !R.ice) {
        for (const u of [0.3, 0.7]) {
          const gr = g.createLinearGradient(w * (u - 0.09), 0, w * (u + 0.09), 0);
          gr.addColorStop(0, 'rgba(0,0,0,0)');
          gr.addColorStop(0.5, 'rgba(0,0,0,0.13)');
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.fillRect(w * (u - 0.09), 0, w * 0.18, h);
        }
      }
      g.strokeStyle = R.cracks ? 'rgba(255,110,30,0.55)' : 'rgba(0,0,0,0.25)';
      g.lineWidth = R.cracks ? 2.5 : 1.4;
      for (let k = 0; k < (R.cracks ? 14 : 6); k++) {
        let x = rnd() * w, y = rnd() * h;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 6; s++) {
          x += (rnd() - 0.5) * 50;
          y += (rnd() - 0.2) * 40;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      if (R.ice) {
        for (let k = 0; k < 40; k++) {
          g.fillStyle = 'rgba(255,255,255,0.12)';
          g.beginPath();
          g.ellipse(rnd() * w, rnd() * h, 30 + rnd() * 60, 8 + rnd() * 20, rnd() * 3, 0, TAU);
          g.fill();
        }
      }
    }
    // 邊線
    g.fillStyle = R.line;
    const e = narrow ? 0.07 : 0.03;
    g.fillRect(w * e, 0, narrow ? 10 : 9, h);
    g.fillRect(w * (1 - e) - (narrow ? 10 : 9), 0, narrow ? 10 : 9, h);
    // 中線
    if (!narrow) {
      if (R.center === 'dash') {
        for (let y = 0; y < h; y += 512) g.fillRect(w / 2 - 5, y + 40, 10, 200);
      } else if (R.center === 'double') {
        g.fillStyle = '#ffc928';
        g.fillRect(w / 2 - 12, 0, 7, h);
        g.fillRect(w / 2 + 5, 0, 7, h);
        g.fillStyle = 'rgba(255,255,255,0.8)';
        for (let y = 0; y < h; y += 512) {
          g.fillRect(w * 0.25 - 4, y + 40, 8, 180);
          g.fillRect(w * 0.75 - 4, y + 40, 8, 180);
        }
      }
    } else {
      // 捷徑：路面畫箭頭
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let y = 160; y < h; y += 512) {
        g.beginPath();
        g.moveTo(w / 2, y);
        g.lineTo(w / 2 + 60, y + 70);
        g.lineTo(w / 2 + 22, y + 70);
        g.lineTo(w / 2 + 22, y + 160);
        g.lineTo(w / 2 - 22, y + 160);
        g.lineTo(w / 2 - 22, y + 70);
        g.lineTo(w / 2 - 60, y + 70);
        g.closePath();
        g.fill();
      }
    }
  });
}

function curbTexture(cols) {
  return canvasTex(64, 128, (g, w, h) => {
    for (let k = 0; k < 2; k++) {
      g.fillStyle = cols[k];
      g.fillRect(0, (k * h) / 2, w, h / 2);
    }
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0.25)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    gr.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

function armcoTexture() {
  return canvasTex(64, 128, (g, w, h) => {
    // u 方向是高度：W 型鋼板的亮暗條紋
    const gr = g.createLinearGradient(0, 0, w, 0);
    const st = [[0, '#6f757d'], [0.18, '#d9dde2'], [0.35, '#9aa0a8'], [0.5, '#5d636b'], [0.65, '#9aa0a8'], [0.82, '#e2e6ea'], [1, '#6f757d']];
    for (const [o, c] of st) gr.addColorStop(o, c);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40,44,50,0.8)';
    for (const y of [10, 118]) for (const x of [16, 48]) g.fillRect(x - 2, y - 2, 4, 4);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, w, 3);
  });
}

function concreteTexture(accent, stripe = true) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#d4d2cc';
    g.fillRect(0, 0, w, h);
    const rnd = seeded(5);
    for (let k = 0; k < 1800; k++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    // u = 斷面方向（下 → 上），底部比較髒
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(60,50,40,0.35)');
    gr.addColorStop(0.3, 'rgba(60,50,40,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    if (stripe) {
      g.fillStyle = accent;
      g.fillRect(w * 0.72, 0, w * 0.12, h);
    }
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(0, 0, w, 3);
  });
}

function hazardTexture() {
  return canvasTex(64, 64, (g) => {
    g.fillStyle = '#ffd23f';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#1b1b1b';
    for (let k = -64; k < 128; k += 24) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + 12, 0);
      g.lineTo(k + 12 - 64, 64);
      g.lineTo(k - 64, 64);
      g.fill();
    }
  });
}

function checkerTexture() {
  return canvasTex(128, 32, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#fff';
      g.fillRect(x, y, s, s);
    }
  });
}

function textTexture(text, bg, fg, w = 512, h = 96, font) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.font = font || `900 ${h * 0.62}px "Arial Black", Arial, "Microsoft JhengHei", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fg;
    g.fillText(text, w / 2, h / 2 + 3);
  }, false);
}

function stripeTexture(cols) {
  return canvasTex(128, 32, (g, w, h) => {
    for (let k = 0; k < 4; k++) {
      g.fillStyle = cols[k % 2];
      g.fillRect((k * w) / 4, 0, w / 4, h);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, h - 4, w, 4);
  });
}

function noiseTexture(seed, lo = 0.78, hi = 1) {
  return canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // 可以無縫重複的雜訊
      const f = (u, v) => fbm((u / w) * 8 + seed, (v / h) * 8, 3);
      const n = 0.6 * f(x, y) + 0.4 * hash2(x * 7 + seed, y * 13);
      const v = (lo + (hi - lo) * n) * 255;
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    // 讓邊緣接得起來：跟左右/上下鏡像平均
    g.putImageData(img, 0, 0);
    g.globalAlpha = 0.5;
    g.save();
    g.scale(-1, 1);
    g.drawImage(g.canvas, -w, 0);
    g.restore();
    g.save();
    g.scale(1, -1);
    g.drawImage(g.canvas, 0, -h);
    g.restore();
    g.globalAlpha = 1;
  });
}

function glowTexture() {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }, false);
}

/* ------------------------------------------------------------------ */
/* 燈光                                                                 */
/* ------------------------------------------------------------------ */
function trackLights(scene, th) {
  scene.background = skyTexture(th.sky, th.fog);
  scene.background.mapping = THREE.EquirectangularReflectionMapping;
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  sun.position.set(...th.sky.sun).normalize().multiplyScalar(100);
  scene.add(sun);
}
function simpleLights(scene, th) {
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);
}

/* ------------------------------------------------------------------ */
/* 道路空間索引：所有路（主線＋捷徑）的點                                     */
/* ------------------------------------------------------------------ */
function roadIndex(paths) {
  const CELL = 24;
  const hash = new Map();
  const X = [], Y = [], Z = [], Wd = [], B = [], BK = [], PI = [], II = [];
  const BUCKET = 60;
  const pb = [];
  let nb = 0;
  paths.forEach((P, p) => {
    const first = nb, cnt = Math.ceil(P.n / BUCKET);
    for (let i = 0; i < P.n; i++) {
      if (P.gap[i]) continue;
      const g = X.length;
      X.push(P.px[i]);
      Y.push(P.py[i] - (P.w[i] / 2) * Math.abs(Math.tan(P.bank[i])));
      Z.push(P.pz[i]);
      Wd.push(P.w[i]);
      B.push(P.bridge ? P.bridge[i] : 0);
      BK.push(first + Math.floor(i / BUCKET));
      PI.push(p);
      II.push(i);
      const key = Math.floor(P.px[i] / CELL) + ',' + Math.floor(P.pz[i] / CELL);
      let a = hash.get(key);
      if (!a) hash.set(key, (a = []));
      a.push(g);
    }
    pb.push([first, cnt, P.closed]);
    nb += cnt;
  });
  const near = (x, z, r, fn) => {
    const c0x = Math.floor((x - r) / CELL), c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL), c1z = Math.floor((z + r) / CELL);
    for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
      const arr = hash.get(a + ',' + b);
      if (arr) for (const g of arr) fn(g);
    }
  };
  return { X, Y, Z, Wd, B, BK, PI, II, pb, nb, near, CELL };
}

/* ------------------------------------------------------------------ */
/* 地形：自然起伏 + 道路兩側的填土 / 挖方（路永遠不會被埋，也不會懸空，除非是橋）       */
/* ------------------------------------------------------------------ */
function makeTerrain(paths, RI, def, bounds) {
  const TD = def.terrain || {};
  const T = paths[0];
  let minY = Infinity;
  for (let i = 0; i < T.n; i++) minY = Math.min(minY, T.py[i]);
  const baseY = minY - (TD.flat ? 0.42 : 2.5);
  const liqY = def.liquid ? def.liquid.y : null;
  const R = 96;
  const bd = new Float64Array(RI.nb), bi = new Int32Array(RI.nb);

  // 粗略的「離路多遠」距離場（給遠處的山丘、海島形狀用）
  const DC = 8;
  const gx0 = bounds.minx, gz0 = bounds.minz;
  const gnx = Math.ceil((bounds.maxx - gx0) / DC) + 1, gnz = Math.ceil((bounds.maxz - gz0) / DC) + 1;
  const dist = new Float32Array(gnx * gnz);
  {
    const sx = [], sz = [];
    for (let g = 0; g < RI.X.length; g += 3) {
      sx.push(RI.X[g]);
      sz.push(RI.Z[g]);
    }
    for (let j = 0; j < gnz; j++) for (let i = 0; i < gnx; i++) {
      const x = gx0 + i * DC, z = gz0 + j * DC;
      let m = Infinity;
      for (let k = 0; k < sx.length; k++) {
        const dx = sx[k] - x, dz = sz[k] - z;
        const d = dx * dx + dz * dz;
        if (d < m) m = d;
      }
      dist[j * gnx + i] = Math.sqrt(m);
    }
  }
  function dfield(x, z) {
    const fx = clamp((x - gx0) / DC, 0, gnx - 1.001), fz = clamp((z - gz0) / DC, 0, gnz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const a = dist[j * gnx + i], b = dist[j * gnx + i + 1], c = dist[(j + 1) * gnx + i], d = dist[(j + 1) * gnx + i + 1];
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  function natural(x, z, df) {
    let h = baseY;
    const A = TD.hills == null ? 34 : TD.hills;
    if (A) {
      const near = TD.near == null ? 46 : TD.near;
      const f = smooth(near, near + (TD.ramp || 180), df);
      const n = fbm(x * 0.0042 + 3.7, z * 0.0042 - 1.3, 4);
      const r = 1 - Math.abs(fbm(x * 0.008 + 11, z * 0.008 - 7, 3) * 2 - 1);
      h += Math.max(0, n * 1.15 + r * 0.45 - 0.42) * A * f;
      h += (vnoise(x * 0.045, z * 0.045) - 0.5) * 1.6 * smooth(12, 50, df);
    }
    if (TD.island) {
      const land = 1 - smooth(50, 150, df);
      h = lerp(liqY - 12, h, land);
    }
    for (const b of TD.bumps || []) {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < b.r) h += b.h * smooth(b.r, b.r * 0.35, d);
    }
    if (TD.volcano) {
      const V = TD.volcano;
      const d = Math.hypot(x - V.x, z - V.z);
      if (d < V.r) {
        const t = 1 - d / V.r;
        let vh = V.h * Math.pow(t, 1.7);
        const cr = V.r * 0.12;
        if (d < cr) vh -= (cr - d) * 1.6;
        const ang = Math.atan2(z - V.z, x - V.x);
        vh += (fbm(Math.cos(ang) * 3 + 9, Math.sin(ang) * 3 + d * 0.02, 3) - 0.5) * 22 * t;
        h += Math.max(0, vh);
      }
    }
    for (const c of TD.carves || []) {
      const d = Math.hypot(x - c.x, z - c.z);
      const t = 1 - smooth(c.r * 0.45, c.r, d);
      if (t > 0) {
        const bed = (liqY != null ? liqY : baseY) - c.d;
        h = lerp(h, Math.min(h, bed), t);
      }
    }
    return h;
  }

  // 回傳 { h, d（到最近一條路的距離）}
  const OUT = { h: 0, d: 0 };
  function at(x, z) {
    bd.fill(Infinity);
    let any = false;
    RI.near(x, z, R, (g) => {
      const dx = RI.X[g] - x, dz = RI.Z[g] - z;
      const d = dx * dx + dz * dz;
      if (d > R * R) return;
      const k = RI.BK[g];
      if (d < bd[k]) {
        bd[k] = d;
        bi[k] = g;
        any = true;
      }
    });
    let floor = Infinity, ceil = Infinity, dmin = Infinity;
    if (any) {
      for (const [first, cnt, closed] of RI.pb) {
        let k0 = 0;
        if (closed) {
          k0 = -1;
          for (let q = 0; q < cnt; q++) if (bd[first + q] === Infinity) {
            k0 = q;
            break;
          }
          if (k0 < 0) k0 = 0;
        }
        let runD = Infinity, runI = -1;
        const flush = () => {
          if (runI < 0) return;
          const g = runI;
          const d = Math.sqrt(runD);
          dmin = Math.min(dmin, d);
          const hw = RI.Wd[g] / 2;
          const top = RI.Y[g] - 0.35;
          if (!RI.B[g]) floor = Math.max(floor === Infinity ? -Infinity : floor, top - Math.max(0, d - hw - 2.5) * 0.62);
          const ctop = RI.B[g] ? RI.Y[g] - 3.4 : top;
          ceil = Math.min(ceil, ctop + Math.max(0, d - hw - (RI.B[g] ? 0.5 : 2.5)) * 1.05);
          runD = Infinity;
          runI = -1;
        };
        for (let q = 0; q < cnt; q++) {
          const k = first + ((k0 + q) % cnt);
          if (bd[k] === Infinity) {
            flush();
            continue;
          }
          if (bd[k] < runD) {
            runD = bd[k];
            runI = bi[k];
          }
        }
        flush();
      }
    }
    const df = Math.min(dfield(x, z), dmin);
    let h = natural(x, z, df);
    if (floor > -Infinity && floor < Infinity) h = Math.max(h, floor);
    if (ceil < Infinity) h = Math.min(h, ceil);
    OUT.h = h;
    OUT.d = Math.min(dmin, df);
    return OUT;
  }
  return { at, baseY, minY, dfield };
}

/* ------------------------------------------------------------------ */
/* 建立賽道場景                                                           */
/* ------------------------------------------------------------------ */
export function buildTrackScene(T) {
  const def = T.def;
  const th = THEMES[def.theme] || THEMES.grass;
  const scene = new THREE.Scene();
  trackLights(scene, th);
  const floating = def.theme === 'sky';
  const hasGround = !floating && def.terrain !== false;
  const rnd = seeded(T.n * 7 + 11);
  const anim = []; // update(dt, t) 要做的事
  const paths = [T, ...(T.branches || [])];
  paths.forEach((B, k) => {
    if (k > 0 && !B.bridge) B.bridge = new Uint8Array(B.n);
  });
  const RI = roadIndex(paths);

  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < T.n; i++) {
    minx = Math.min(minx, T.px[i]);
    maxx = Math.max(maxx, T.px[i]);
    minz = Math.min(minz, T.pz[i]);
    maxz = Math.max(maxz, T.pz[i]);
    minY = Math.min(minY, T.py[i]);
    maxY = Math.max(maxY, T.py[i]);
  }
  const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
  const M = 260;
  const bounds = { minx: minx - M, maxx: maxx + M, minz: minz - M, maxz: maxz + M };
  const radius = Math.max(maxx - minx, maxz - minz) / 2;

  /* ---------- 地形 ---------- */
  let terrain = null;
  const liq = def.liquid || null;
  if (hasGround) {
    terrain = makeTerrain(paths, RI, def, bounds);
    buildTerrainMesh(scene, T, RI, terrain, th, def, bounds);
  }
  const groundAt = (x, z) => (terrain ? terrain.at(x, z).h : liq ? liq.y : -1e9);

  // 每一點離地多高（決定要不要畫橋的下半部、橋墩）
  const elevOf = (P) => {
    const e = new Float32Array(P.n);
    for (let i = 0; i < P.n; i++) e[i] = floating ? 99 : P.py[i] - groundAt(P.px[i], P.pz[i]);
    // 稍微擴張，橋頭不會斷掉
    const o = new Float32Array(P.n);
    for (let i = 0; i < P.n; i++) {
      let m = e[i];
      for (let k = -3; k <= 3; k++) m = Math.max(m, e[P.idx(i + k)]);
      o[i] = m;
    }
    return o;
  };
  const elev = paths.map(elevOf);

  /* ---------- 液體：海、湖、熔岩 ---------- */
  if (liq) buildLiquid(scene, liq, def, anim, cx, cz);

  /* ---------- 路面、路肩、護欄、橋 ---------- */
  buildRoads(scene, paths, elev, th, def, RI, anim);

  /* ---------- 橋墩 ---------- */
  if (!floating) buildPiers(scene, paths, elev, th, RI, groundAt, liq);

  /* ---------- 捷徑入口標示 ---------- */
  buildShortcutMarks(scene, T, th);

  /* ---------- 彎道警示牌 ---------- */
  buildChevrons(scene, T, elev[0]);

  /* ---------- 起點 / 終點 / 存檔點 ---------- */
  const gates = [];
  if (T.closed) {
    gates.push(gate(scene, T, 0, 'START · FINISH', '#16161a', '#ffffff', true, false, true));
    startGrid(scene, T);
  } else {
    gates.push(gate(scene, T, T.startS + 3, 'START', '#16161a', '#ffffff', true, false, true));
    T.cps.forEach((s, k) => gates.push(gate(scene, T, s, `CHECKPOINT ${k + 1}`, '#14b8c8', '#ffffff', false, true)));
    gates.push(gate(scene, T, T.finishS, 'FINISH', '#16161a', '#ffd23f', true));
    jumpMarks(scene, T);
  }

  /* ---------- 風景 ---------- */
  const ctx = { scene, T, paths, RI, terrain, th, def, rnd, anim, bounds, cx, cz, radius, minY, maxY, groundAt, liq, elev };
  if (hasGround) {
    if (T.closed) grandstand(ctx);
    billboards(ctx);
  }
  const deco = DECOR[th.decor];
  if (deco) deco(ctx);
  if (th.mount && (hasGround || liq)) mountainRing(scene, th, cx, cz, radius + 780, hasGround ? terrain.baseY - 4 : liq.y - 2, seeded(T.n));

  // 小地圖用的路線
  const mapPts = [];
  for (let i = 0; i < T.n; i += 2) mapPts.push({ x: T.px[i], z: T.pz[i], y: T.py[i], gap: !!T.gap[i] });
  const mapBranches = (T.branches || []).map((B) => {
    const pts = [];
    for (let i = 0; i < B.n; i += 2) pts.push({ x: B.px[i], z: B.pz[i], y: B.py[i] });
    return pts;
  });

  let time = 0;
  return {
    scene,
    theme: th,
    gates,
    mapPts,
    mapBranches,
    ground(x, z) {
      return groundAt(x, z);
    },
    update(dt) {
      time += dt;
      for (const f of anim) f(dt, time);
    },
    dispose() {
      disposeScene(scene);
    },
  };
}

function disposeScene(scene) {
  const texKeys = ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap'];
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      for (const k of texKeys) if (m[k]) m[k].dispose();
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value.dispose();
      m.dispose();
    }
  });
  if (scene.background && scene.background.isTexture) scene.background.dispose();
}

/* ------------------------------------------------------------------ */
/* 地形網格                                                               */
/* ------------------------------------------------------------------ */
function buildTerrainMesh(scene, T, RI, terrain, th, def, b) {
  const G = th.ground;
  const cell = 5;
  const nx = Math.ceil((b.maxx - b.minx) / cell), nz = Math.ceil((b.maxz - b.minz) / cell);
  const N = (nx + 1) * (nz + 1);
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const dd = new Float32Array(N);
  const uv = new Float32Array(N * 2);
  const liq = def.liquid;
  const sea = liq && liq.sea;
  const farY = sea ? liq.y - 12 : terrain.baseY - 1.2;
  let p = 0;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = b.minx + i * cell, z = b.minz + j * cell;
    const r = terrain.at(x, z);
    let h = r.h;
    const edge = Math.min(i, j, nx - i, nz - j);
    if (edge < 3) h = Math.min(h, farY + edge * 0.4);
    const k = p / 3;
    pos[p] = x;
    pos[p + 1] = h;
    pos[p + 2] = z;
    dd[k] = r.d;
    uv[k * 2] = x / 9;
    uv[k * 2 + 1] = z / 9;
    p += 3;
  }
  const idx = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, bb = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, c, bb, bb, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal.array;

  // 顏色：草地/沙地的斑塊、路邊的碎石、陡坡露出岩石、水邊的沙灘、橋下的陰影
  const cA = col3(G.a), cB = col3(G.b), cC = col3(G.c), cV = col3(G.verge), cR = col3(G.rock);
  const cS = G.sand ? col3(G.sand) : null, cW = G.wet ? col3(G.wet) : null, cSea = G.sea ? col3(G.sea) : null;
  const cGlow = G.glow ? col3(G.glow) : null;
  const tmp = new THREE.Color();
  const hw = T.def.width / 2;
  for (let k = 0; k < N; k++) {
    const x = pos[k * 3], h = pos[k * 3 + 1], z = pos[k * 3 + 2];
    const ny = nor[k * 3 + 1];
    const n1 = fbm(x * 0.012, z * 0.012, 3);
    const n2 = vnoise(x * 0.09, z * 0.09);
    tmp.copy(cA).lerp(n1 > 0.5 ? cC : cB, Math.min(1, Math.abs(n1 - 0.5) * 2.6));
    tmp.lerp(n2 > 0.5 ? cC : cB, 0.18);
    if (def.theme === 'snow') {
      // 背陰面偏藍
      tmp.lerp(col3('#c8d8ea'), clamp((0.95 - ny) * 3, 0, 0.6));
    }
    // 陡坡 → 岩石 / 泥土
    const steep = smooth(0.9, 0.7, ny);
    tmp.lerp(cR, steep * (def.theme === 'snow' ? 0.95 : 0.85));
    // 路邊
    const d = dd[k];
    tmp.lerp(cV, (1 - smooth(hw + 1.5, hw + 5.5, d)) * 0.85);
    // 水邊
    if (liq && cS) {
      const above = h - liq.y;
      if (above < 3.2) tmp.lerp(cS, smooth(3.2, 1.2, above));
      if (above < 0.6 && cW) tmp.lerp(cW, smooth(0.6, -0.2, above));
      if (above < -0.4 && cSea) tmp.lerp(cSea, smooth(-0.4, -6, above));
    }
    if (cGlow && liq) {
      const above = h - liq.y;
      let near = 0;
      for (const pl of liq.pools || []) near = Math.max(near, 1 - smooth(pl.r, pl.r * 1.35, Math.hypot(x - pl.x, z - pl.z)));
      if (above < 4) tmp.lerp(cGlow, smooth(4, 0.3, above) * 0.75 * near);
    }
    // 橋下陰影
    let shade = 1;
    RI.near(x, z, 14, (g) => {
      const dx = RI.X[g] - x, dz = RI.Z[g] - z;
      const lim = RI.Wd[g] / 2 + 1.5;
      if (dx * dx + dz * dz < lim * lim && RI.Y[g] - h > 2.4) shade = 0.68;
    });
    col[k * 3] = tmp.r * shade;
    col[k * 3 + 1] = tmp.g * shade;
    col[k * 3 + 2] = tmp.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: noiseTexture(def.theme.length * 13) });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  // 遠景地面
  const far = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: G.far }));
  far.rotation.x = -Math.PI / 2;
  far.position.set((b.minx + b.maxx) / 2, farY - 0.3, (b.minz + b.maxz) / 2);
  scene.add(far);
}

/* ------------------------------------------------------------------ */
/* 水、湖、熔岩                                                           */
/* ------------------------------------------------------------------ */
function buildLiquid(scene, liq, def, anim, cx, cz) {
  let mat, tex;
  if (liq.kind === 'water') {
    tex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      const rnd = seeded(21);
      for (let k = 0; k < 260; k++) {
        g.strokeStyle = `rgba(120,200,230,${0.15 + rnd() * 0.25})`;
        g.lineWidth = 1 + rnd() * 2;
        const x = rnd() * w, y = rnd() * h, l = 8 + rnd() * 26;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + l / 2, y - 3, x + l, y);
        g.stroke();
      }
    });
    tex.repeat.set(220, 220);
    mat = new THREE.MeshStandardMaterial({ color: 0x2aa3c9, map: tex, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.82 });
  } else if (liq.kind === 'lava') {
    // 暗色的冷卻岩殼 + 發光的熔岩裂縫（四邊可以無縫接起來）
    tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#ff5a12';
      g.fillRect(0, 0, w, h);
      const rnd = seeded(31);
      const wrap = (fn) => {
        for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) fn(ox, oy);
      };
      // 岩殼：一塊一塊的多邊形
      for (let k = 0; k < 70; k++) {
        const x = rnd() * w, y = rnd() * h, r = 18 + rnd() * 46;
        const pts = [];
        const n = 6 + ((rnd() * 4) | 0);
        for (let q = 0; q < n; q++) {
          const a = (q / n) * TAU;
          const rr = r * (0.65 + rnd() * 0.45);
          pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
        }
        const dark = 18 + rnd() * 30;
        wrap((ox, oy) => {
          g.fillStyle = `rgb(${dark + 30},${dark * 0.4},${dark * 0.3})`;
          g.beginPath();
          pts.forEach(([px, py], q) => (q ? g.lineTo : g.moveTo).call(g, x + px + ox, y + py + oy));
          g.closePath();
          g.fill();
        });
      }
      // 亮黃色的熱點
      for (let k = 0; k < 40; k++) {
        const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 16;
        wrap((ox, oy) => {
          const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          gr.addColorStop(0, 'rgba(255,235,140,0.9)');
          gr.addColorStop(1, 'rgba(255,150,40,0)');
          g.fillStyle = gr;
          g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        });
      }
    });
    if (liq.sea) tex.repeat.set(45, 45);
    else tex.repeat.set(6, 6);
    mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff });
  } else {
    tex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#dff1fb';
      g.fillRect(0, 0, w, h);
      const rnd = seeded(41);
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      for (let k = 0; k < 40; k++) {
        let x = rnd() * w, y = rnd() * h;
        g.lineWidth = 0.6 + rnd() * 1.4;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          x += (rnd() - 0.5) * 60;
          y += (rnd() - 0.5) * 60;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    });
    tex.repeat.set(5, 5);
    mat = new THREE.MeshStandardMaterial({ color: 0xbfe2f4, map: tex, roughness: 0.18, metalness: 0.1 });
  }
  const meshes = [];
  if (liq.sea) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, liq.y, cz);
    scene.add(m);
    meshes.push(m);
  }
  for (const pl of liq.pools || []) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(pl.r, 64), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(pl.x, liq.y, pl.z);
    scene.add(m);
    meshes.push(m);
    if (liq.kind === 'lava') {
      // 熔岩上方的熱光
      const glow = new THREE.Mesh(new THREE.CircleGeometry(pl.r * 1.05, 48), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(pl.x, liq.y + 2.5, pl.z);
      scene.add(glow);
    }
  }
  if (liq.kind === 'water') anim.push((dt, t) => {
    tex.offset.set(t * 0.01, Math.sin(t * 0.3) * 0.02);
  });
  if (liq.kind === 'lava') anim.push((dt, t) => {
    tex.offset.set(t * 0.012, t * 0.007);
    const k = 0.85 + 0.15 * Math.sin(t * 1.7);
    mat.color.setRGB(k, k, k);
  });
}

/* ------------------------------------------------------------------ */
/* 路面、路緣石、路肩、護欄、橋面                                              */
/* ------------------------------------------------------------------ */
function buildRoads(scene, paths, elev, th, def, RI, anim) {
  const T = paths[0];
  const floating = def.theme === 'sky';
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(th.road, false), roughness: 0.88, vertexColors: true });
  const altMat = new THREE.MeshStandardMaterial({ map: roadTexture(th.alt || th.road, true), roughness: 0.92, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const deckMat = new THREE.MeshStandardMaterial({ color: th.deck, roughness: 0.85, side: THREE.DoubleSide });
  const deckUnder = new THREE.MeshStandardMaterial({ color: col3(th.deck).multiplyScalar(0.62), roughness: 0.95, side: THREE.DoubleSide });
  const shoulderMat = new THREE.MeshStandardMaterial({ color: col3(th.deck).multiplyScalar(0.9), roughness: 0.9 });
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTexture(th.road.curb), roughness: 0.7 });
  const armcoMat = new THREE.MeshStandardMaterial({ map: armcoTexture(), roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide });
  const concMat = new THREE.MeshStandardMaterial({ map: concreteTexture(th.accent, true), roughness: 0.85 });
  const railMat = new THREE.MeshStandardMaterial({ color: th.bridgeRail, roughness: 0.4, metalness: 0.5 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.4, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const neonMat = new THREE.MeshBasicMaterial({ color: th.accent });

  const posts = [];
  const railPosts = [];
  paths.forEach((P, pi) => {
    const isMain = pi === 0;
    const E = elev[pi];
    const gapAt = (i) => !!(P.gap[i] || P.gap[P.idx(i + 1)]);
    const hwOf = (i) => P.w[i] / 2;
    // 「這一點在另一條路上面嗎」→ 捷徑接口不畫護欄 / 路面
    const insideOther = new Uint8Array(P.n * 2); // [i*2 + side] 護欄位置在別條路上
    const roadInside = new Uint8Array(P.n); // 捷徑路面完全在主線裡
    if (paths.length > 1) {
      for (let i = 0; i < P.n; i++) {
        for (const sg of [1, -1]) {
          const lat = sg * (hwOf(i) + 0.4);
          const x = P.px[i] + P.lx[i] * lat, z = P.pz[i] + P.lz[i] * lat, y = P.py[i];
          if (isMain) {
            const B = T.branchAt(x, y, z);
            if (B && Math.abs(B._loc.lat) < B._loc.halfW + 0.6) insideOther[i * 2 + (sg > 0 ? 0 : 1)] = 1;
          } else {
            const l = T.locate(x, z, y, T.indexAt(P.ms[i] % T.L), {});
            if (Math.abs(l.lat) < l.halfW + 0.6) insideOther[i * 2 + (sg > 0 ? 0 : 1)] = 1;
          }
        }
        if (!isMain) {
          let all = true;
          for (const sg of [1, -1]) {
            const lat = sg * hwOf(i);
            const x = P.px[i] + P.lx[i] * lat, z = P.pz[i] + P.lz[i] * lat;
            const l = T.locate(x, z, P.py[i], T.indexAt(P.ms[i] % T.L), {});
            if (Math.abs(l.lat) > l.halfW - 0.05) all = false;
          }
          roadInside[i] = all ? 1 : 0;
        }
      }
    }
    // 頭頂上有別條路 → 路面變暗（橋下陰影）
    const shade = new Float32Array(P.n).fill(1);
    for (let i = 0; i < P.n; i++) {
      const y = P.py[i];
      RI.near(P.px[i], P.pz[i], 14, (g) => {
        const dx = RI.X[g] - P.px[i], dz = RI.Z[g] - P.pz[i];
        const lim = RI.Wd[g] / 2 + 1;
        if (dx * dx + dz * dz < lim * lim && RI.Y[g] - y > 3.5) shade[i] = 0.5;
      });
    }
    for (let i = 0; i < P.n; i++) shade[i] = Math.min(shade[i], shade[P.idx(i - 1)] * 1.15, shade[P.idx(i + 1)] * 1.15);
    const shadeCol = (i) => [shade[i], shade[i], shade[i]];

    // 路面
    const rSkip = isMain ? gapAt : (i) => roadInside[i] && roadInside[P.idx(i + 1)];
    scene.add(sweep(P, (i) => [[hwOf(i), isMain ? 0.03 : 0.015, 0], [-hwOf(i), isMain ? 0.03 : 0.015, 1]], rSkip, { mat: isMain ? roadMat : altMat, vLen: 16, color: shadeCol }));

    // 路緣石（只在彎道）
    if (isMain && !floating) {
      const curbOn = new Uint8Array(P.n);
      for (let i = 0; i < P.n; i++) if (Math.abs(P.kap[i]) > 1 / 95) for (let k = -8; k <= 8; k++) curbOn[P.idx(i + k)] = 1;
      for (const sg of [1, -1]) {
        scene.add(sweep(P, (i) => {
          const h = hwOf(i);
          return sg > 0 ? [[h, 0.1, 0], [h - 1.1, 0.04, 1]] : [[-h + 1.1, 0.04, 0], [-h, 0.1, 1]];
        }, (i) => !curbOn[i] || gapAt(i), { mat: curbMat, vLen: 4 }));
      }
    }

    // 路肩（橋面邊緣，護欄站在上面）＋ 側裙（橋面厚度 / 路基）
    const sideOf = (sg) => (sg > 0 ? 0 : 1);
    for (const sg of [1, -1]) {
      const skipEdge = (i) => gapAt(i) || insideOther[i * 2 + sideOf(sg)] || (!isMain && roadInside[i]);
      scene.add(sweep(P, (i) => {
        const h = hwOf(i);
        return sg > 0 ? [[h + 1.0, 0.02], [h, 0.03]] : [[-h, 0.03], [-h - 1.0, 0.02]];
      }, skipEdge, { mat: shoulderMat, vLen: 8 }));
      scene.add(sweep(P, (i) => {
        const h = hwOf(i);
        const depth = floating ? 2.6 : 1.6;
        return sg > 0 ? [[h + 1.0, -depth], [h + 1.0, 0.02]] : [[-h - 1.0, 0.02], [-h - 1.0, -depth]];
      }, skipEdge, { mat: deckMat, vLen: 8 }));
    }
    // 橋面底部：箱型梁（只有懸空的地方）
    const lifted = (i) => E[i] > 2.2;
    scene.add(sweep(P, (i) => {
      const h = hwOf(i) + 1.0;
      const d0 = floating ? 2.6 : 1.6;
      if (floating) return [[-h, -d0], [-h * 0.6, -d0 - 1.4], [h * 0.6, -d0 - 1.4], [h, -d0]];
      return [[-h, -d0], [-h * 0.55, -d0 - 0.2], [-h * 0.42, -d0 - 1.5], [h * 0.42, -d0 - 1.5], [h * 0.55, -d0 - 0.2], [h, -d0]];
    }, (i) => gapAt(i) || !lifted(i) || (!isMain && roadInside[i]), { mat: deckUnder, vLen: 8 }));

    // 護欄
    for (const sg of [1, -1]) {
      const side = sideOf(sg);
      const off = (i) => insideOther[i * 2 + side] || gapAt(i) || (!isMain && roadInside[i]);
      const bridgeSec = (i) => floating || E[i] > 2.6 || th.barrier !== 'armco';
      if (th.barrier === 'glass') {
        // 天空跑道：玻璃牆 + 發光扶手
        scene.add(sweep(P, (i) => {
          const h = hwOf(i) + 0.55;
          return sg > 0 ? [[h, 0.02], [h, 1.0]] : [[-h, 1.0], [-h, 0.02]];
        }, off, { mat: glassMat, vLen: 6 }));
        scene.add(sweep(P, (i) => {
          const h = hwOf(i) + 0.55;
          return sg > 0 ? [[h + 0.12, 1.0], [h + 0.12, 1.12], [h - 0.12, 1.12], [h - 0.12, 1.0]] : [[-h + 0.12, 1.0], [-h + 0.12, 1.12], [-h - 0.12, 1.12], [-h - 0.12, 1.0]];
        }, off, { mat: neonMat, vLen: 6 }));
        for (let i = 0; i < P.n; i += 4) if (!off(i)) railPosts.push({ P, i, lat: sg * (hwOf(i) + 0.55), h: 1.05 });
        continue;
      }
      // 混凝土護牆（橋上、城市）
      scene.add(sweep(P, (i) => {
        const h = hwOf(i);
        if (sg > 0) return [[h + 0.95, -0.02], [h + 0.95, 0.9], [h + 0.55, 0.9], [h + 0.42, 0.3], [h + 0.25, 0.03]];
        return [[-h - 0.25, 0.03], [-h - 0.42, 0.3], [-h - 0.55, 0.9], [-h - 0.95, 0.9], [-h - 0.95, -0.02]];
      }, (i) => off(i) || !bridgeSec(i), { mat: concMat, vLen: 4, uScale: 1.9 }));
      // 橋上加一條金屬扶手
      scene.add(sweep(P, (i) => {
        const h = hwOf(i) + 0.75;
        return sg > 0 ? [[h + 0.07, 1.25], [h + 0.07, 1.37], [h - 0.07, 1.37], [h - 0.07, 1.25]] : [[-h + 0.07, 1.25], [-h + 0.07, 1.37], [-h - 0.07, 1.37], [-h - 0.07, 1.25]];
      }, (i) => off(i) || !(floating || E[i] > 2.6), { mat: railMat, vLen: 6 }));
      for (let i = 0; i < P.n; i += 3) if (!off(i) && (floating || E[i] > 2.6)) railPosts.push({ P, i, lat: sg * (hwOf(i) + 0.75), h: 0.45, y0: 0.9 });
      // 地面路段：W 型鋼板護欄 + 立柱
      if (th.barrier === 'armco') {
        scene.add(sweep(P, (i) => {
          const h = hwOf(i) + 0.42;
          return sg > 0 ? [[h, 0.38], [h, 0.8]] : [[-h, 0.8], [-h, 0.38]];
        }, (i) => off(i) || bridgeSec(i), { mat: armcoMat, vLen: 4, uScale: 0.42 }));
        for (let i = 0; i < P.n; i += 3) if (!off(i) && !bridgeSec(i)) posts.push({ P, i, lat: sg * (hwOf(i) + 0.62) });
      }
    }
  });
  // 立柱（instanced）
  const pl = posts.map(({ P, i, lat }) => {
    const p = edgePt(P, i, lat, 0);
    return { x: p[0], y: p[1] - 0.25, z: p[2], ry: Math.atan2(P.tx[i], P.tz[i]), s: [0.16, 1.15, 0.12] };
  });
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const im = instanced(box, postMat, pl);
  if (im) scene.add(im);
  const rp = railPosts.map(({ P, i, lat, h, y0 }) => {
    const p = edgePt(P, i, lat, y0 || 0);
    return { x: p[0], y: p[1], z: p[2], ry: Math.atan2(P.tx[i], P.tz[i]), s: [0.09, h, 0.09] };
  });
  const im2 = instanced(box, floating ? neonMat : railMat, rp);
  if (im2) scene.add(im2);
}

/* ------------------------------------------------------------------ */
/* 橋墩：每隔一段距離一根；底下有別條路就往旁邊挪，挪不開就不放（讓橋跨過去）        */
/* ------------------------------------------------------------------ */
function buildPiers(scene, paths, elev, th, RI, groundAt, liq) {
  const cols = [], caps = [], feet = [];
  const blocked = (pi, i, x, z, g, top, r) => {
    let hit = false;
    RI.near(x, z, 22, (q) => {
      if (hit) return;
      if (RI.PI[q] === pi) {
        const P = paths[pi];
        const di = Math.abs(RI.II[q] - i);
        if (Math.min(di, P.n - di) < 30) return;
      }
      if (RI.Y[q] > top + 0.5 || RI.Y[q] < g - 2) return;
      const dx = RI.X[q] - x, dz = RI.Z[q] - z;
      const lim = RI.Wd[q] / 2 + 1.6 + r;
      if (dx * dx + dz * dz < lim * lim) hit = true;
    });
    return hit;
  };
  paths.forEach((P, pi) => {
    const E = elev[pi];
    const step = Math.round(17 / P.ds);
    let last = -999;
    for (let i = 0; i < P.n; i++) {
      if (P.gap[i] || E[i] < 3.4 || i - last < step) continue;
      // 這一段的橋墩：試著在附近找一個不會站在路上的位置
      let placed = false;
      for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6, 8, -8]) {
        const j = P.idx(i + k);
        if (P.gap[j] || E[j] < 3.4) continue;
        const hw = P.w[j] / 2;
        const top = P.py[j] - 3.1 - hw * Math.abs(Math.tan(P.bank[j]));
        const wide = hw > 4;
        const lats = wide ? [0] : [0];
        const r = wide ? 1.15 : 0.8;
        let ok = true;
        const spots = [];
        for (const lat of lats) {
          const x = P.px[j] + P.lx[j] * lat, z = P.pz[j] + P.lz[j] * lat;
          const g = liq && liq.sea ? Math.min(groundAt(x, z), liq.y - 3) : groundAt(x, z);
          if (top - g < 1.5 || blocked(pi, j, x, z, g, top, r)) {
            ok = false;
            break;
          }
          spots.push([x, z, g]);
        }
        if (!ok) continue;
        const yaw = Math.atan2(P.tx[j], P.tz[j]);
        for (const [x, z, g] of spots) {
          const rr = r * (1 + Math.max(0, top - g - 12) / 40);
          cols.push({ x, y: g - 1, z, s: [rr, top - g + 1.2, rr] });
          feet.push({ x, y: g - 0.6, z, ry: yaw, s: [r * 3.2, 1.2, r * 3.2] });
        }
        caps.push({ x: P.px[j], y: top - 0.2, z: P.pz[j], ry: yaw, rz: -P.bank[j], order: 'YXZ', s: [hw * 1.25, 1.3, 2.6] });
        last = i + k;
        placed = true;
        break;
      }
      if (!placed) last = i - step + 3; // 這裡放不了，稍後再試
    }
  });
  const mat = new THREE.MeshStandardMaterial({ color: th.pier, roughness: 0.88 });
  const cyl = new THREE.CylinderGeometry(1, 1.08, 1, 16).translate(0, 0.5, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (const [geo, list] of [[cyl, cols], [box, caps], [box, feet]]) {
    const im = instanced(geo, mat, list);
    if (im) scene.add(im);
  }
}

/* ------------------------------------------------------------------ */
/* 捷徑入口：分隔島前端的防撞墊 + 「SHORTCUT」箭頭牌                            */
/* ------------------------------------------------------------------ */
function buildShortcutMarks(scene, T, th) {
  if (!T.branches || !T.branches.length) return;
  const hz = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 });
  const signTex = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#ffd23f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#16161a';
    g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#ffd23f';
    g.font = '900 40px "Arial Black", Arial';
    g.textAlign = 'center';
    g.fillText('SHORTCUT', w / 2, 52);
    g.font = '900 34px "Microsoft JhengHei", "PingFang TC", sans-serif';
    g.fillText(L('race.sign.shortcut', '捷徑'), w / 2, 100);
  }, false);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.5, metalness: 0.5 });
  for (const B of T.branches) {
    // 找分隔島開始的地方：捷徑靠主線那一側的邊剛離開主線路面
    for (const end of [0, 1]) {
      let tipI = -1;
      const range = end === 0 ? [...Array(Math.floor(B.n / 2)).keys()] : [...Array(Math.floor(B.n / 2)).keys()].map((k) => B.n - 1 - k);
      for (const i of range) {
        const lat = -B.side * (B.w[i] / 2 + 0.4);
        const x = B.px[i] + B.lx[i] * lat, z = B.pz[i] + B.lz[i] * lat;
        const l = T.locate(x, z, B.py[i], T.indexAt(B.ms[i] % T.L), {});
        if (Math.abs(l.lat) > l.halfW + 0.9) {
          tipI = i;
          break;
        }
      }
      if (tipI < 0) continue;
      // 防撞墊放在兩條路中間
      const i = tipI;
      const ml = T.locate(B.px[i], B.pz[i], B.py[i], T.indexAt(B.ms[i] % T.L), {});
      const mi = ml.i;
      const latB = -B.side * (B.w[i] / 2 + 0.6);
      const bx = B.px[i] + B.lx[i] * latB, bz = B.pz[i] + B.lz[i] * latB;
      const latM = Math.sign(ml.lat) * (T.w[mi] / 2 + 0.6);
      const mx = T.px[mi] + T.lx[mi] * latM, mz = T.pz[mi] + T.lz[mi] * latM;
      const x = (bx + mx) / 2, z = (bz + mz) / 2, y = B.py[i];
      const yaw = Math.atan2(B.tx[i], B.tz[i]);
      const cush = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 3.2), hz);
      cush.position.set(x, y + 0.55, z);
      cush.rotation.y = yaw;
      scene.add(cush);
      for (let k = 0; k < 3; k++) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.0, 12), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xffd23f : 0xff7a1a, roughness: 0.6 }));
        const f = (end === 0 ? -1 : 1) * (2 + k * 0.95);
        barrel.position.set(x + Math.sin(yaw) * f, y + 0.5, z + Math.cos(yaw) * f);
        scene.add(barrel);
      }
      if (end === 0) {
        // 入口的牌子（面向來車）
        const H = 4.2;
        const sx = x - Math.sin(yaw) * 3, sz = z - Math.cos(yaw) * 3;
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.2, H, 0.2), poleMat);
        pole.position.set(sx, y + H / 2, sz);
        scene.add(pole);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), signMat);
        sign.position.set(sx, y + H + 0.6, sz);
        sign.rotation.y = yaw + Math.PI;
        scene.add(sign);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 彎道警示牌（裝在護欄上方，面向來車，instanced）                              */
/* ------------------------------------------------------------------ */
function buildChevrons(scene, T, E) {
  const tex = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#ffd23f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    for (const x of [22, 62, 102]) {
      g.beginPath();
      g.moveTo(x - 12, 8);
      g.lineTo(x + 10, 8);
      g.lineTo(x + 26, 32);
      g.lineTo(x + 10, 56);
      g.lineTo(x - 12, 56);
      g.lineTo(x + 4, 32);
      g.fill();
    }
    g.strokeStyle = '#111';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
  }, false);
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.5, emissive: 0x332a00, emissiveMap: tex, emissiveIntensity: 0.6 });
  const geo = new THREE.PlaneGeometry(2.4, 1.2);
  const list = [];
  const poles = [];
  let last = -99;
  for (let i = 0; i < T.n; i++) {
    const k = T.kap[i];
    if (Math.abs(k) < 1 / 50 || T.gap[i] || i - last < 6) continue;
    last = i;
    const sg = k > 0 ? -1 : 1; // 外側
    const lat = sg * (T.w[i] / 2 + 0.75);
    const p = edgePt(T, i, lat, 1.75);
    const yaw = Math.atan2(-T.tx[i], -T.tz[i]); // 面向來車
    list.push({ x: p[0], y: p[1], z: p[2], ry: yaw, s: [k > 0 ? -1 : 1, 1, 1] });
    poles.push({ x: p[0], y: p[1] - 1.75, z: p[2], s: [0.12, 1.2, 0.12] });
  }
  const im = instanced(geo, mat, list);
  if (im) scene.add(im);
  const pm = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x333333 }), poles);
  if (pm) scene.add(pm);
}

/* ------------------------------------------------------------------ */
/* 門：兩根柱子 + 橫幅（起點的有燈號）                                        */
/* ------------------------------------------------------------------ */
function gate(scene, T, s, text, bg, fg, checker, cp, lights) {
  const i = T.indexAt(s);
  const hw = T.w[i] / 2 + 1.6;
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: cp ? 0x14b8c8 : 0x2a2a30, roughness: 0.45, metalness: 0.5 });
  const H = 7.5;
  const L = edgePt(T, i, hw, 0), R = edgePt(T, i, -hw, 0);
  const yaw = Math.atan2(T.tx[i], T.tz[i]);
  for (const p of [L, R]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, H, 0.9), postMat);
    m.position.set(p[0], p[1] + H / 2, p[2]);
    m.rotation.y = yaw;
    g.add(m);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.6), postMat);
    foot.position.set(p[0], p[1] + 0.25, p[2]);
    foot.rotation.y = yaw;
    g.add(foot);
  }
  const tex = textTexture(text, bg, fg);
  const face = new THREE.MeshBasicMaterial({ map: tex });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.9, 1.7, 0.5), [postMat, postMat, postMat, postMat, face, face]);
  const mx = (L[0] + R[0]) / 2, my = Math.max(L[1], R[1]) + H - 0.85, mz = (L[2] + R[2]) / 2;
  banner.position.set(mx, my, mz);
  banner.lookAt(mx + T.tx[i], my, mz + T.tz[i]);
  g.add(banner);
  if (lights) {
    // 起跑燈
    const lm = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const housing = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5 });
    for (let k = -2; k <= 2; k++) {
      const hx = mx + T.lx[i] * k * 1.3 - T.tx[i] * 0.35, hz = mz + T.lz[i] * k * 1.3 - T.tz[i] * 0.35;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.35), housing);
      box.position.set(hx, my - 1.35, hz);
      box.rotation.y = yaw;
      g.add(box);
      const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), lm);
      bulb.position.set(hx - T.tx[i] * 0.19, my - 1.35, hz - T.tz[i] * 0.19);
      bulb.rotation.y = yaw + Math.PI;
      g.add(bulb);
    }
  }
  let flagMat = null;
  if (cp) {
    flagMat = new THREE.MeshStandardMaterial({ color: 0x7dff9b, side: THREE.DoubleSide, emissive: 0x1f8f3a, emissiveIntensity: 0.4 });
    for (const p of [L, R]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), flagMat);
      f.position.set(p[0], p[1] + H + 0.6, p[2]);
      f.lookAt(p[0] + T.lx[i], p[1] + H + 0.6, p[2] + T.lz[i]);
      g.add(f);
    }
  }
  if (checker) {
    const ct = checkerTexture();
    ct.repeat.set(hw / 2, 1);
    const m = new THREE.MeshBasicMaterial({ map: ct });
    const j = T.idx(i + 2);
    const hw2 = T.w[i] / 2;
    const a = edgePt(T, i, hw2, 0.05), b = edgePt(T, i, -hw2, 0.05), c = edgePt(T, j, -hw2, 0.05), d = edgePt(T, j, hw2, 0.05);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    g.add(new THREE.Mesh(geo, m));
  }
  scene.add(g);
  return { group: g, s, flagMat };
}

// 起跑格子（跟 sim.placeGrid 的位置一樣）
function startGrid(scene, T) {
  const tex = canvasTex(64, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.fillRect(0, 0, w, 8);
    g.fillRect(0, 0, 7, h * 0.45);
    g.fillRect(w - 7, 0, 7, h * 0.45);
  }, false);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (let k = 0; k < 8; k++) {
    const row = (k / 2) | 0, col = k % 2;
    const s = T.wrapS(-7 - row * 8 - col * 3.5 + 1.6);
    const i = T.indexAt(s);
    const lat = (col ? -1 : 1) * T.w[i] * 0.2;
    const j = T.idx(i - 3);
    const a = edgePt(T, i, lat + 1.5, 0.045), b = edgePt(T, i, lat - 1.5, 0.045), c = edgePt(T, j, lat - 1.5, 0.045), d = edgePt(T, j, lat + 1.5, 0.045);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    scene.add(new THREE.Mesh(geo, mat));
  }
}

// 跑酷：缺口前的「JUMP」地面標示
function jumpMarks(scene, T) {
  const jumpTex = canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#ffd23f';
    for (const y of [10, 52]) {
      g.beginPath();
      g.moveTo(64, y);
      g.lineTo(112, y + 34);
      g.lineTo(88, y + 34);
      g.lineTo(64, y + 17);
      g.lineTo(40, y + 34);
      g.lineTo(16, y + 34);
      g.fill();
    }
    g.font = '900 24px "Arial Black", Arial';
    g.textAlign = 'center';
    g.fillText('JUMP', 64, 120);
  }, false);
  const jm = new THREE.MeshBasicMaterial({ map: jumpTex, transparent: true, depthWrite: false });
  const warn = new THREE.MeshStandardMaterial({ map: hazardTexture(), side: THREE.DoubleSide });
  for (let i = 2; i < T.n - 1; i++) {
    // 缺口前緣的黃黑警示面
    const edge = (!T.gap[i] && T.gap[i + 1]) || (T.gap[i - 1] && !T.gap[i]);
    if (edge) {
      const hw = T.w[i] / 2 + 1.0, depth = 2.6;
      const a = edgePt(T, i, hw, 0.03), b = edgePt(T, i, -hw, 0.03);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, b[0], b[1] - depth, b[2], a[0], a[1] - depth, a[2]], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 4, 0, 4, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      scene.add(new THREE.Mesh(geo, warn));
    }
    if (T.gap[i] || !T.gap[i + 1]) continue;
    const j = Math.max(0, i - 7);
    const a = edgePt(T, j, 3, 0.06), b = edgePt(T, j, -3, 0.06), c = edgePt(T, Math.max(0, j - 5), -3, 0.06), d = edgePt(T, Math.max(0, j - 5), 3, 0.06);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    scene.add(new THREE.Mesh(geo, jm));
  }
}

/* ------------------------------------------------------------------ */
/* 風景共用                                                               */
/* ------------------------------------------------------------------ */
// 在地圖上隨機找位置：離路至少 minD、不在水裡、不在陡坡
function scatter(ctx, count, o = {}) {
  const { terrain, bounds, rnd, liq } = ctx;
  const out = [];
  const minD = o.minD == null ? ctx.T.def.width / 2 + 8 : o.minD;
  const maxD = o.maxD == null ? Infinity : o.maxD;
  const x0 = o.x0 == null ? bounds.minx + 20 : o.x0, x1 = o.x1 == null ? bounds.maxx - 20 : o.x1;
  const z0 = o.z0 == null ? bounds.minz + 20 : o.z0, z1 = o.z1 == null ? bounds.maxz - 20 : o.z1;
  for (let k = 0; k < count * 8 && out.length < count; k++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    const r = terrain.at(x, z);
    if (r.d < minD || r.d > maxD) continue;
    const h = r.h;
    if (liq && !o.wet && h < liq.y + (o.dry == null ? 0.8 : o.dry)) continue;
    if (o.wet && h > liq.y - (o.depth || 1)) continue;
    if (o.maxSlope != null) {
      const e = 2.5;
      const hx = terrain.at(x + e, z).h - terrain.at(x - e, z).h;
      const hz = terrain.at(x, z + e).h - terrain.at(x, z - e).h;
      if (Math.hypot(hx, hz) / (2 * e) > o.maxSlope) continue;
    }
    if (o.test && !o.test(x, h, z, r.d)) continue;
    out.push({ x, y: h, z, d: r.d });
  }
  return out;
}

// 這個圓有沒有壓到路（任何一條、任何高度）
function hitsRoad(ctx, x, z, r) {
  let hit = false;
  ctx.RI.near(x, z, r + 14, (g) => {
    if (hit) return;
    const dx = ctx.RI.X[g] - x, dz = ctx.RI.Z[g] - z;
    const lim = ctx.RI.Wd[g] / 2 + 2 + r;
    if (dx * dx + dz * dz < lim * lim) hit = true;
  });
  return hit;
}

const addI = (scene, ...objs) => {
  for (const o of objs) if (o) scene.add(o);
};
const lambertVC = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });

function pineGeo(snowy, dark = '#2e6b34') {
  const parts = [P(new THREE.CylinderGeometry(0.28, 0.42, 2.4, 7), '#6b4a2b', 0, 1.2, 0)];
  const tiers = [[2.5, 3.4, 2.9], [2.0, 3.0, 4.6], [1.45, 2.6, 6.2], [0.85, 2.0, 7.6]];
  tiers.forEach(([r, h, y], k) => {
    parts.push(P(new THREE.ConeGeometry(r, h, 8), k % 2 ? dark : '#357a3b', 0, y, 0, 0, k * 0.4, 0, 1, 1, 1, true));
    if (snowy) parts.push(P(new THREE.ConeGeometry(r * 0.78, h * 0.45, 8), '#f6f9fc', 0, y + h * 0.3, 0, 0, k * 0.4 + 0.2, 0, 1, 1, 1, true));
  });
  return mergeParts(parts);
}
function broadleafGeo(c1 = '#4f9a3a', c2 = '#3f8a30') {
  return mergeParts([
    P(new THREE.CylinderGeometry(0.3, 0.45, 3.2, 7), '#73502e', 0, 1.6, 0),
    P(new THREE.CylinderGeometry(0.12, 0.18, 1.8, 5), '#73502e', 0.5, 3.2, 0, 0, 0, -0.7),
    P(new THREE.IcosahedronGeometry(2.4, 1), c1, 0, 4.6, 0, 0, 0, 0, 1, 0.85, 1, true),
    P(new THREE.IcosahedronGeometry(1.7, 1), c2, 1.5, 4.0, 0.6, 0, 0, 0, 1, 0.9, 1, true),
    P(new THREE.IcosahedronGeometry(1.6, 1), c1, -1.3, 4.2, -0.7, 0, 0, 0, 1, 0.9, 1, true),
    P(new THREE.IcosahedronGeometry(1.4, 1), c2, 0.2, 5.8, -0.5, 0, 0, 0, 1, 0.9, 1, true),
  ]);
}
function bushGeo(c1 = '#4b8f37', c2 = '#5ea546') {
  return mergeParts([
    P(new THREE.IcosahedronGeometry(1.1, 1), c1, 0, 0.7, 0, 0, 0, 0, 1, 0.8, 1, true),
    P(new THREE.IcosahedronGeometry(0.85, 1), c2, 0.9, 0.55, 0.3, 0, 0, 0, 1, 0.8, 1, true),
    P(new THREE.IcosahedronGeometry(0.75, 1), c1, -0.7, 0.5, -0.4, 0, 0, 0, 1, 0.8, 1, true),
  ]);
}
function blobShadows(ctx, list, r = 2.6, a = 0.32) {
  if (!list.length) return;
  if (!ctx._shadowMat) {
    const t = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgba(0,0,0,1)`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    }, false);
    ctx._shadowMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: a });
    ctx._shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }
  const im = instanced(ctx._shadowGeo, ctx._shadowMat, list.map((o) => ({ x: o.x, y: o.y + 0.08, z: o.z, s: (o.sr || r) * 2 })));
  if (im) {
    im.renderOrder = -1;
    ctx.scene.add(im);
  }
}

// 遠方的山脈（一圈）
function mountainRing(scene, th, cx, cz, R, baseY, rnd) {
  const Mt = th.mount;
  const SEG = 240, ROWS = 8;
  for (const layer of [0, 1]) {
    const R0 = R + layer * 420, depth = 300 + layer * 200;
    const pos = [], col = [], idx = [];
    const cBase = col3(Mt.base), cTop = col3(Mt.top), tmp = new THREE.Color();
    const fogC = col3(th.fog);
    const seed = layer * 50 + 3;
    for (let a = 0; a <= SEG; a++) {
      const ang = (a / SEG) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const big = fbm(ca * 2.2 + seed, sa * 2.2 - seed, 4);
      for (let r = 0; r <= ROWS; r++) {
        const u = r / ROWS;
        const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.7);
        let h = lerp(Mt.h[0], Mt.h[1], big) * (1 + layer * 0.5);
        h *= env * (0.75 + 0.5 * fbm(ca * 9 + u * 3 + seed, sa * 9 - u * 2, 3));
        if (Mt.mesa) h = Math.min(h, lerp(Mt.h[0], Mt.h[1], 0.55) * (1 + layer * 0.3) * (0.8 + big * 0.4));
        const rr = R0 + u * depth;
        pos.push(cx + ca * rr, baseY + Math.max(0, h) - (r === 0 || r === ROWS ? 6 : 0), cz + sa * rr);
        const hf = h / (Mt.h[1] * (1 + layer * 0.5));
        tmp.copy(cBase).lerp(cTop, Mt.mesa ? clamp(hf * 1.4 - 0.2, 0, 1) * 0.6 : smooth(Mt.snow - 0.06, Mt.snow + 0.04, hf));
        if (Mt.mesa) tmp.lerp(col3('#8a3f22'), (Math.sin(h * 0.25) * 0.5 + 0.5) * 0.25);
        tmp.lerp(fogC, layer * 0.35);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let a = 0; a < SEG; a++) for (let r = 0; r < ROWS; r++) {
      const i0 = a * (ROWS + 1) + r, i1 = i0 + ROWS + 1;
      idx.push(i0, i0 + 1, i1, i1, i0 + 1, i1 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const g2 = geo.toNonIndexed();
    g2.computeVertexNormals();
    geo.dispose();
    scene.add(new THREE.Mesh(g2, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
}

// 跟著鏡頭的天氣粒子（雪花、火星），每個分割畫面各自繞著自己的鏡頭
function weather(ctx, kind) {
  const N = kind === 'snow' ? 3200 : 1100;
  const BOX = kind === 'snow' ? 110 : 150;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  const rnd = seeded(99);
  for (let k = 0; k < N; k++) {
    pos[k * 3] = (rnd() - 0.5) * BOX;
    pos[k * 3 + 1] = (rnd() - 0.5) * BOX;
    pos[k * 3 + 2] = (rnd() - 0.5) * BOX;
    seed[k] = rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const snow = kind === 'snow';
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCam: { value: new THREE.Vector3() },
      uT: { value: 0 },
      uBox: { value: BOX },
      uScale: { value: 400 },
      uSize: { value: snow ? 0.32 : 0.45 },
      uCol: { value: new THREE.Color(snow ? 0xffffff : 0xffa040) },
      uFall: { value: snow ? 2.6 : -3.2 },
    },
    vertexShader: `
      attribute float seed;
      uniform vec3 uCam; uniform float uT, uBox, uScale, uSize, uFall;
      varying float vA;
      void main() {
        vec3 p = position;
        float sp = 0.6 + seed * 0.8;
        p.y -= uT * uFall * sp;
        p.x += sin(uT * (0.4 + seed) + seed * 40.0) * 2.0;
        p.z += cos(uT * (0.3 + seed * 0.7) + seed * 25.0) * 2.0;
        vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
        vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
        gl_PointSize = uSize * uScale / max(0.5, -mv.z);
        gl_Position = projectionMatrix * mv;
        vA = smoothstep(uBox * 0.5, uBox * 0.3, length(rel)) * (0.55 + 0.45 * seed);
      }`,
    fragmentShader: `
      uniform vec3 uCol; varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if (r > 0.5) discard;
        gl_FragColor = vec4(uCol, vA * smoothstep(0.5, 0.1, r));
      }`,
    transparent: true,
    depthWrite: false,
    blending: snow ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const vp = new THREE.Vector4();
  pts.onBeforeRender = (r, s, cam) => {
    mat.uniforms.uCam.value.copy(cam.position);
    r.getCurrentViewport(vp);
    mat.uniforms.uScale.value = vp.w / (2 * Math.tan((cam.fov * Math.PI) / 360));
  };
  ctx.scene.add(pts);
  ctx.anim.push((dt, t) => (mat.uniforms.uT.value = t));
}

// 冒煙（一團一團往上飄）
function smokeColumn(ctx, x, y, z, o = {}) {
  const N = o.n || 40;
  const tex = ctx._glowTex || (ctx._glowTex = glowTexture());
  const mat = new THREE.PointsMaterial({ map: tex, color: o.color || 0x3a3030, size: o.size || 60, transparent: true, opacity: o.opacity || 0.55, depthWrite: false, sizeAttenuation: true });
  const pos = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  ctx.scene.add(pts);
  const H = o.h || 260;
  const ph = [];
  for (let k = 0; k < N; k++) ph.push(k / N);
  ctx.anim.push((dt, t) => {
    for (let k = 0; k < N; k++) {
      const u = (ph[k] + t * (o.speed || 0.025)) % 1;
      pos[k * 3] = x + Math.sin(k * 12.9 + u * 3) * (6 + u * 50) + u * (o.drift || 60);
      pos[k * 3 + 1] = y + u * H;
      pos[k * 3 + 2] = z + Math.cos(k * 7.3 + u * 2) * (6 + u * 50);
    }
    geo.attributes.position.needsUpdate = true;
  });
}

// 看板
function billboards(ctx) {
  const { T, scene, th, rnd } = ctx;
  const [w1, w2, w3] = L('race.bb', '甩尾大師|全速前進|體感賽車').split('|');
  const words = ['GYRO PARTY', 'TILT RACER', 'TURBO', 'DRIFT!', w1, w2, 'NO BRAKES', w3];
  const pal = th.night ? [['#16161a', '#ff3d9a'], ['#16161a', '#29e0ff'], ['#16161a', '#ffd23f']] : [['#ffffff', '#e0263a'], ['#16161a', '#ffd23f'], ['#2a7fff', '#ffffff'], ['#ffd23f', '#16161a']];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x55575e, roughness: 0.6, metalness: 0.4 });
  let made = 0, last = -999;
  for (let i = 0; i < T.n && made < 7; i += 5) {
    if (Math.abs(T.kap[i]) < 1 / 70 || i - last < 120) continue;
    const sg = T.kap[i] > 0 ? -1 : 1;
    const lat = sg * (T.w[i] / 2 + 11);
    const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
    if (hitsRoad(ctx, x, z, 5)) continue;
    const g = ctx.groundAt(x, z);
    if (ctx.liq && g < ctx.liq.y + 0.5) continue;
    if (Math.abs(g - T.py[i]) > 6) continue;
    last = i;
    const [bg, fg] = pal[made % pal.length];
    const tex = textTexture(words[(made + ((rnd() * 3) | 0)) % words.length], bg, fg, 512, 160);
    const mat = th.night ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(12, 3.8, 0.4), [postMat, postMat, postMat, postMat, mat, mat]);
    const yaw = Math.atan2(-T.tx[i], -T.tz[i]) + sg * 0.5;
    board.position.set(x, g + 7, z);
    board.rotation.y = yaw;
    scene.add(board);
    for (const o of [-4, 4]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), postMat);
      p.position.set(x + Math.cos(yaw) * o, g + 3.5, z - Math.sin(yaw) * o);
      scene.add(p);
    }
    made++;
  }
}

// 起點旁的看台（有觀眾）
function grandstand(ctx) {
  const { T, scene, rnd } = ctx;
  for (const sg of [1, -1]) {
    // 看台佔起點前後 60 公尺，往外 hw+5 開始
    const s0 = -46, s1 = 18;
    let ok = true;
    for (let s = s0; s <= s1 && ok; s += 6) {
      const i = T.indexAt(T.wrapS(s));
      for (const off of [5, 10, 15]) {
        const lat = sg * (T.w[i] / 2 + off);
        const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
        let bad = false;
        ctx.RI.near(x, z, 30, (g) => {
          const dx = ctx.RI.X[g] - x, dz = ctx.RI.Z[g] - z;
          const lim = ctx.RI.Wd[g] / 2 + 2.5;
          if (dx * dx + dz * dz < lim * lim) bad = true;
        });
        if (bad || ctx.elev[0][i] > 2 || (ctx.liq && ctx.groundAt(x, z) < ctx.liq.y + 0.5)) ok = false;
      }
    }
    if (!ok) continue;
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b9099, roughness: 0.5, metalness: 0.5 });
    const seat = new THREE.MeshStandardMaterial({ color: 0x3b4a6b, roughness: 0.8 });
    const roofM = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6, side: THREE.DoubleSide });
    const crowd = [];
    const cols = [0xff5d5d, 0xffd23f, 0x46e0ff, 0xffffff, 0x7dff9b, 0xb07dff, 0xff9a3d, 0x2a7fff];
    const TIERS = 7;
    for (let s = s0; s < s1; s += 4) {
      const i = T.indexAt(T.wrapS(s));
      const yaw = Math.atan2(T.tx[i], T.tz[i]);
      const baseY = T.py[i] - 0.3;
      for (let t = 0; t < TIERS; t++) {
        const lat = sg * (T.w[i] / 2 + 6 + t * 1.3);
        const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9 + t * 0.75, 4.05), seat);
        m.position.set(x, baseY + (0.9 + t * 0.75) / 2, z);
        m.rotation.y = yaw;
        scene.add(m);
        for (let q = 0; q < 5; q++) {
          if (rnd() < 0.18) continue;
          const f = (q - 2) * 0.78;
          crowd.push({ x: x + T.tx[i] * f, y: baseY + 0.9 + t * 0.75 + 0.45, z: z + T.tz[i] * f, ry: yaw + (rnd() - 0.5), s: [0.5, 0.9 + rnd() * 0.25, 0.4], c: cols[(rnd() * cols.length) | 0] });
        }
      }
      // 屋頂柱子
      const latB = sg * (T.w[i] / 2 + 6 + TIERS * 1.3);
      const bx = T.px[i] + T.lx[i] * latB, bz = T.pz[i] + T.lz[i] * latB;
      if (Math.round(s) % 12 === 0) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 10, 0.3), steel);
        pole.position.set(bx, baseY + 5, bz);
        scene.add(pole);
      }
    }
    // 屋頂
    const ia = T.indexAt(T.wrapS(s0)), ib = T.indexAt(T.wrapS(s1));
    const mid = T.indexAt(T.wrapS((s0 + s1) / 2));
    const len = Math.hypot(T.px[ib] - T.px[ia], T.pz[ib] - T.pz[ia]);
    const latR = sg * (T.w[mid] / 2 + 6 + TIERS * 0.65);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(TIERS * 1.3 + 4, 0.3, len + 4), roofM);
    roof.position.set(T.px[mid] + T.lx[mid] * latR, T.py[mid] + 10, T.pz[mid] + T.lz[mid] * latR);
    roof.rotation.set(0, Math.atan2(T.tx[mid], T.tz[mid]), sg * 0.12, 'YXZ');
    scene.add(roof);
    const im = instanced(new THREE.CapsuleGeometry(0.5, 0.6, 3, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }), crowd);
    if (im) scene.add(im);
    break;
  }
}

/* ------------------------------------------------------------------ */
/* 各主題的風景                                                            */
/* ------------------------------------------------------------------ */
const DECOR = {
  grass(ctx) {
    const { scene, rnd, anim } = ctx;
    const pines = scatter(ctx, 230, { maxSlope: 0.9 });
    const leafs = scatter(ctx, 200, { maxSlope: 0.9 });
    const pm = instanced(pineGeo(false), lambertVC(), pines.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.8 + rnd() * 0.8, ry: rnd() * TAU, c: new THREE.Color().setHSL(0.3, 0.3, 0.75 + rnd() * 0.25) })));
    const lm = instanced(broadleafGeo(), lambertVC(), leafs.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.75 + rnd() * 0.7, ry: rnd() * TAU, c: new THREE.Color().setHSL(0.22 + rnd() * 0.1, 0.5, 0.75 + rnd() * 0.25) })));
    addI(scene, pm, lm);
    blobShadows(ctx, [...pines.map((p) => ({ ...p, sr: 2.6 })), ...leafs.map((p) => ({ ...p, sr: 3 }))]);
    const bushes = scatter(ctx, 260, { minD: ctx.T.def.width / 2 + 3.5 });
    addI(scene, instanced(bushGeo(), lambertVC(), bushes.map((p) => ({ x: p.x, y: p.y - 0.1, z: p.z, s: 0.6 + rnd() * 0.9, ry: rnd() * TAU }))));
    const fl = scatter(ctx, 500, { minD: ctx.T.def.width / 2 + 3 });
    const cols = [0xff6b9a, 0xffd23f, 0xffffff, 0xb07dff, 0xff8a3d];
    addI(scene, instanced(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), fl.map((p) => ({ x: p.x, y: p.y + 0.2, z: p.z, s: 0.6 + rnd(), c: cols[(rnd() * cols.length) | 0] }))));
    const rocks = scatter(ctx, 80, {});
    addI(scene, instanced(rockGeo(3), new THREE.MeshLambertMaterial({ color: 0x8f8a80, flatShading: true }), rocks.map((p) => ({ x: p.x, y: p.y + 0.2, z: p.z, s: [0.8 + rnd() * 2, 0.6 + rnd() * 1.2, 0.8 + rnd() * 2], ry: rnd() * TAU }))));
    // 乾草捆
    const hay = scatter(ctx, 30, { maxSlope: 0.3 });
    addI(scene, instanced(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 14).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe0c070 }), hay.map((p) => ({ x: p.x, y: p.y + 0.85, z: p.z, ry: rnd() * TAU }))));
    // 風車
    const mills = scatter(ctx, 4, { minD: 45, maxSlope: 0.35 });
    const millMat = new THREE.MeshLambertMaterial({ color: 0xf4f4f4 });
    for (const m of mills) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 26, 10), millMat);
      tower.position.set(m.x, m.y + 13, m.z);
      scene.add(tower);
      const hub = new THREE.Group();
      hub.position.set(m.x, m.y + 26, m.z);
      hub.rotation.y = rnd() * TAU;
      const nac = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 3.4), millMat);
      hub.add(nac);
      const rot = new THREE.Group();
      rot.position.z = 1.9;
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 13, 0.18), millMat);
        b.position.y = 6.5;
        const arm = new THREE.Group();
        arm.rotation.z = (k / 3) * TAU;
        arm.add(b);
        rot.add(arm);
      }
      hub.add(rot);
      scene.add(hub);
      const sp = 0.6 + rnd() * 0.5;
      anim.push((dt) => (rot.rotation.z += dt * sp));
    }
    // 農舍
    const farms = scatter(ctx, 3, { minD: 30, maxSlope: 0.25 });
    for (const f of farms) farmhouse(scene, f, rnd);
  },

  desert(ctx) {
    const { scene, rnd, T } = ctx;
    const cg = mergeParts([
      P(new THREE.CylinderGeometry(0.55, 0.62, 6, 10), '#3f8f4a', 0, 3, 0),
      P(new THREE.SphereGeometry(0.55, 10, 6), '#3f8f4a', 0, 6, 0),
      P(new THREE.CylinderGeometry(0.36, 0.36, 1.4, 8), '#3a8444', 0.8, 2.6, 0, 0, 0, Math.PI / 2),
      P(new THREE.CylinderGeometry(0.36, 0.36, 2.4, 8), '#3a8444', 1.45, 3.7, 0),
      P(new THREE.SphereGeometry(0.36, 8, 6), '#3a8444', 1.45, 4.9, 0),
      P(new THREE.CylinderGeometry(0.32, 0.32, 1.2, 8), '#3a8444', -0.75, 3.4, 0, 0, 0, Math.PI / 2),
      P(new THREE.CylinderGeometry(0.32, 0.32, 1.8, 8), '#3a8444', -1.3, 4.2, 0),
      P(new THREE.SphereGeometry(0.32, 8, 6), '#3a8444', -1.3, 5.1, 0),
    ]);
    const cacti = scatter(ctx, 170, { maxSlope: 0.5 });
    addI(scene, instanced(cg, lambertVC(), cacti.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.7 + rnd() * 0.6, ry: rnd() * TAU }))));
    blobShadows(ctx, cacti.map((p) => ({ ...p, sr: 1.5 })));
    const small = scatter(ctx, 160, { minD: T.def.width / 2 + 3 });
    addI(scene, instanced(new THREE.SphereGeometry(0.6, 9, 7), new THREE.MeshLambertMaterial({ color: 0x5f8f3a }), small.map((p) => ({ x: p.x, y: p.y + 0.3, z: p.z, s: 0.6 + rnd() * 0.7 }))));
    const dry = scatter(ctx, 200, { minD: T.def.width / 2 + 3 });
    addI(scene, instanced(bushGeo('#9b8455', '#b09460'), lambertVC(), dry.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.5 + rnd() * 0.6, ry: rnd() * TAU }))));
    const rocks = scatter(ctx, 140, {});
    addI(scene, instanced(rockGeo(7, 1, 0.35), new THREE.MeshLambertMaterial({ color: 0xa8603a, flatShading: true }), rocks.map((p) => ({ x: p.x, y: p.y + 0.3, z: p.z, s: [1 + rnd() * 2.6, 0.7 + rnd() * 1.6, 1 + rnd() * 2.6], ry: rnd() * TAU }))));
    // 岩柱（hoodoo）：一層一層疊起來的紅色岩石
    const hoodoos = scatter(ctx, 40, { minD: T.def.width / 2 + 14, maxD: 90 });
    const layers = [];
    for (const h of hoodoos) {
      const n = 3 + ((rnd() * 4) | 0);
      let y = h.y - 1;
      const base = 3 + rnd() * 4;
      for (let k = 0; k < n; k++) {
        const r = base * (1 - k * 0.12) * (0.8 + rnd() * 0.3);
        const hh = 3 + rnd() * 4;
        layers.push({ x: h.x + (rnd() - 0.5), y: y + hh / 2, z: h.z + (rnd() - 0.5), s: [r, hh, r], ry: rnd() * TAU, c: new THREE.Color().setHSL(0.05 + rnd() * 0.03, 0.55, 0.42 + (k % 2) * 0.1) });
        y += hh * 0.9;
      }
    }
    addI(scene, instanced(new THREE.CylinderGeometry(0.9, 1, 1, 7), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), layers));
    // 跨過賽道的天然岩石拱門
    let arches = 0, last = -999;
    for (let i = 20; i < T.n && arches < 3; i += 7) {
      if (i - last < T.n / 4 || Math.abs(T.kap[i]) > 1 / 120 || ctx.elev[0][i] > 1.5) continue;
      const hw = T.w[i] / 2 + 5;
      const legs = [hw, -hw].map((lat) => [T.px[i] + T.lx[i] * lat, T.pz[i] + T.lz[i] * lat]);
      if (legs.some(([x, z]) => hitsRoad(ctx, x, z, 1.5))) continue;
      last = i;
      arches++;
      const arch = new THREE.Mesh(rockArchGeo(hw, 4.2, i), new THREE.MeshLambertMaterial({ color: 0xb0603a, flatShading: true }));
      arch.position.set(T.px[i], T.py[i] + 1.5, T.pz[i]);
      arch.rotation.y = Math.atan2(-T.lz[i], T.lx[i]); // 拱的兩腳在路的左右兩邊
      scene.add(arch);
      for (const [x, z] of legs) {
        const g = ctx.groundAt(x, z);
        const leg = new THREE.Mesh(rockGeo(i, 1, 0.25), new THREE.MeshLambertMaterial({ color: 0xa65a36, flatShading: true }));
        leg.scale.set(5, Math.max(4, T.py[i] + 3 - g), 5);
        leg.position.set(x, g + 1, z);
        scene.add(leg);
      }
    }
  },

  city(ctx) {
    const { scene, rnd, T, bounds, anim } = ctx;
    // 大樓：格子排列，每格看看會不會壓到路
    const facade = canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#b8bcc8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#20232c';
      g.fillRect(0, 0, 32, 32); // 屋頂用的小角落
      const r = seeded(4);
      for (let y = 40; y < h - 8; y += 32) for (let x = 8; x < w - 8; x += 31) {
        g.fillStyle = '#2c3140';
        g.fillRect(x, y, 22, 20);
      }
      for (let k = 0; k < 200; k++) {
        g.fillStyle = 'rgba(0,0,0,0.05)';
        g.fillRect(r() * w, r() * h, 3, 3);
      }
    });
    const lit = canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      const r = seeded(8);
      for (let y = 40; y < h - 8; y += 32) for (let x = 8; x < w - 8; x += 31) {
        if (r() < 0.42) {
          const warm = r() < 0.7;
          g.fillStyle = warm ? `rgba(255,${200 + r() * 40},${120 + r() * 60},1)` : 'rgba(150,210,255,1)';
          g.fillRect(x + 1, y + 1, 20, 18);
        }
      }
    });
    const mat = new THREE.MeshStandardMaterial({ map: facade, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 1.1, vertexColors: true, roughness: 0.8 });
    const B = { pos: [], uv: [], col: [], idx: [] };
    const palette = ['#7d86a0', '#a3a9b8', '#5e6477', '#8f8270', '#6f7d8f', '#9aa3b5', '#4f566a'];
    const addBox = (x, y, z, sx, sy, sz, ry, c) => {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const tc = col3(c);
      // 6 個面；側面的 uv 用實際尺寸（窗戶大小固定），頂面用貼圖角落
      const faces = [
        [[1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0]], [[0, 0, -1], [-1, 0, 0]],
        [[0, 1, 0], [1, 0, 0]],
      ];
      for (const [n, t] of faces) {
        const b = B.pos.length / 3;
        const top = n[1] === 1;
        const hx = sx / 2, hz = sz / 2;
        const half = top ? [hx, hz] : n[0] ? [hz, sy / 2] : [hx, sy / 2];
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const [a, bb] of corners) {
          let lx, ly, lz;
          if (top) {
            lx = a * hx;
            ly = sy;
            lz = -bb * hz;
          } else {
            const along = a * half[0];
            lx = n[0] * hx + t[0] * along;
            lz = n[2] * hz + t[2] * along;
            ly = sy / 2 + bb * half[1];
          }
          B.pos.push(x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs);
          if (top) B.uv.push(0.02 + (a + 1) * 0.05, 0.94 + (bb + 1) * 0.02);
          else B.uv.push(((a + 1) * half[0]) / 8, ((bb + 1) * half[1]) / 16);
          B.col.push(tc.r, tc.g, tc.b);
        }
        B.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    };
    const G = 30;
    for (let gx = bounds.minx + 30; gx < bounds.maxx - 30; gx += G) {
      for (let gz = bounds.minz + 30; gz < bounds.maxz - 30; gz += G) {
        if (rnd() < 0.12) continue;
        const sx = 12 + rnd() * 14, sz = 12 + rnd() * 14;
        const x = gx + (rnd() - 0.5) * 6, z = gz + (rnd() - 0.5) * 6;
        const r = Math.hypot(sx, sz) / 2;
        if (hitsRoad(ctx, x, z, r + 4)) continue;
        const d = ctx.terrain.at(x, z).d;
        const hgt = 14 + rnd() * 26 + smooth(20, 200, d) * rnd() * 70;
        addBox(x, ctx.groundAt(x, z) - 0.5, z, sx, hgt, sz, 0, palette[(rnd() * palette.length) | 0]);
        if (rnd() < 0.3) addBox(x, ctx.groundAt(x, z) + hgt - 0.5, z, sx * 0.6, 4 + rnd() * 10, sz * 0.6, 0, '#5a6070');
      }
    }
    // 遠方天際線
    const R0 = ctx.radius + 320;
    for (let k = 0; k < 220; k++) {
      const a = (k / 220) * TAU + rnd() * 0.02;
      const rr = R0 + rnd() * 380;
      const s = 20 + rnd() * 30;
      addBox(ctx.cx + Math.cos(a) * rr, ctx.terrain.baseY - 1, ctx.cz + Math.sin(a) * rr, s, 40 + rnd() * 160, s, a, palette[(rnd() * palette.length) | 0]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    geo.setIndex(B.idx);
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, mat));

    // 路燈：主線與捷徑兩側，交錯排列
    const poles = [], heads = [], glows = [], pools = [];
    for (const P of ctx.paths) {
      const step = Math.round(26 / P.ds);
      for (let i = 0, k = 0; i < P.n; i += step, k++) {
        const sg = k % 2 ? 1 : -1;
        const lat = sg * (P.w[i] / 2 + 1.25);
        const p = edgePt(P, i, lat, 0);
        if (P !== T) {
          const l = T.locate(p[0], p[2], p[1], T.indexAt(P.ms[i] % T.L), {});
          if (Math.abs(l.lat) < l.halfW + 1.5) continue;
        }
        const yaw = Math.atan2(P.lx[i], P.lz[i]) + (sg > 0 ? Math.PI : 0);
        poles.push({ x: p[0], y: p[1], z: p[2], ry: yaw });
        const hx = p[0] - P.lx[i] * sg * 2.6, hz = p[2] - P.lz[i] * sg * 2.6, hy = p[1] + 9.2;
        heads.push({ x: hx, y: hy, z: hz, ry: yaw });
        glows.push(hx, hy - 0.3, hz);
        // 路面上的光圈
        const ci = P.indexAt(i * P.ds);
        const q = edgePt(P, ci, lat - sg * 3.2, 0.06);
        pools.push({ x: q[0], y: q[1], z: q[2], ry: Math.atan2(P.tx[ci], P.tz[ci]), rz: -P.bank[ci], order: 'YXZ', s: 15 });
      }
    }
    const poleGeo = mergeParts([
      P(new THREE.CylinderGeometry(0.14, 0.2, 9.4, 8), '#3a3d45', 0, 4.7, 0),
      P(new THREE.BoxGeometry(0.16, 0.16, 2.8), '#3a3d45', 0, 9.3, 1.3),
    ]);
    addI(scene, instanced(poleGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 }), poles));
    addI(scene, instanced(new THREE.BoxGeometry(0.7, 0.25, 1.3), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }), heads));
    const poolTex = canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,214,150,0.55)');
      gr.addColorStop(0.5, 'rgba(255,190,120,0.22)');
      gr.addColorStop(1, 'rgba(255,180,100,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }, false);
    const poolM = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), pools);
    if (poolM) scene.add(poolM);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(glows, 3));
    scene.add(new THREE.Points(gg, new THREE.PointsMaterial({ map: glowTexture(), color: 0xffd9a0, size: 7, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));

    // 霓虹招牌（面向賽道）
    const [n1, n2] = L('race.neon', '賽車|夜市').split('|');
    const neonWords = ['GYRO', 'PARTY', 'TURBO', n1, 'NEON', 'DRIFT', n2, 'HOTEL', '24H'];
    const neonCols = ['#ff3d9a', '#29e0ff', '#ffd23f', '#7dff9b', '#b07dff'];
    const signs = [];
    for (let k = 0; k < 14; k++) {
      const i = Math.floor(rnd() * T.n);
      const sg = rnd() < 0.5 ? 1 : -1;
      const lat = sg * (T.w[i] / 2 + 14 + rnd() * 10);
      const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
      if (hitsRoad(ctx, x, z, 4)) continue;
      const c = neonCols[k % neonCols.length];
      const w = neonWords[k % neonWords.length];
      const tex = canvasTex(256, 96, (g, W, H) => {
        g.fillStyle = 'rgba(10,8,20,0.85)';
        g.fillRect(0, 0, W, H);
        g.strokeStyle = c;
        g.lineWidth = 5;
        g.strokeRect(6, 6, W - 12, H - 12);
        g.font = '900 56px "Arial Black", "Microsoft JhengHei", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.shadowColor = c;
        g.shadowBlur = 16;
        g.fillStyle = c;
        g.fillText(w, W / 2, H / 2 + 2);
      }, false);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.75), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      m.position.set(x, ctx.groundAt(x, z) + 8 + rnd() * 14, z);
      m.lookAt(T.px[i], m.position.y, T.pz[i]);
      scene.add(m);
      signs.push(m);
    }
    anim.push((dt, t) => {
      signs.forEach((m, k) => {
        m.material.color.setScalar(Math.sin(t * (1.3 + k * 0.2) + k) > -0.85 ? 1 : 0.35);
      });
    });
    // 三角錐
    const cones = [];
    for (const B2 of T.branches || []) for (let i = 0; i < B2.n; i += 9) {
      const p = edgePt(B2, i, B2.side * (B2.w[i] / 2 + 0.2), 0);
      cones.push({ x: p[0], y: p[1], z: p[2] });
    }
    const cm = instanced(mergeParts([P(new THREE.ConeGeometry(0.32, 0.9, 10), '#ff7a1a', 0, 0.5, 0), P(new THREE.CylinderGeometry(0.2, 0.25, 0.14, 10), '#ffffff', 0, 0.5, 0), P(new THREE.BoxGeometry(0.75, 0.06, 0.75), '#ff7a1a', 0, 0.03, 0)]), lambertVC(), cones);
    if (cm) scene.add(cm);
  },

  beach(ctx) {
    const { scene, rnd, anim, liq, T } = ctx;
    // 椰子樹
    const palmParts = [];
    let px = 0, py = 0;
    for (let k = 0; k < 7; k++) {
      const a = k * 0.07;
      palmParts.push(P(new THREE.CylinderGeometry(0.26 - k * 0.012, 0.3 - k * 0.012, 1.45, 8), k % 2 ? '#a8865a' : '#8f7048', px, py + 0.7, 0, 0, 0, -a));
      px += Math.sin(a) * 1.4;
      py += Math.cos(a) * 1.4;
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      palmParts.push(P(new THREE.BoxGeometry(0.9, 0.08, 3.6), k % 2 ? '#2f8a3a' : '#3ea24a', px + Math.cos(a) * 1.6, py - 0.35, Math.sin(a) * 1.6, 0.35, -a + Math.PI / 2, 0, 1, 1, 1, true));
      palmParts.push(P(new THREE.BoxGeometry(0.7, 0.08, 2.2), '#2f8a3a', px + Math.cos(a) * 3.4, py - 1.3, Math.sin(a) * 3.4, 0.75, -a + Math.PI / 2, 0, 1, 1, 1, true));
    }
    for (let k = 0; k < 3; k++) palmParts.push(P(new THREE.SphereGeometry(0.28, 8, 6), '#6b4a2b', px + Math.cos(k * 2) * 0.4, py - 0.4, Math.sin(k * 2) * 0.4));
    const palmGeo = mergeParts(palmParts);
    const palms = scatter(ctx, 230, { maxSlope: 0.7, dry: 0.6 });
    addI(scene, instanced(palmGeo, lambertVC(), palms.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.85 + rnd() * 0.5, ry: rnd() * TAU }))));
    blobShadows(ctx, palms.map((p) => ({ ...p, sr: 2.6 })));
    const bushes = scatter(ctx, 160, { minD: T.def.width / 2 + 4, dry: 1.8 });
    addI(scene, instanced(bushGeo('#3f9a3e', '#58b04a'), lambertVC(), bushes.map((p) => ({ x: p.x, y: p.y - 0.1, z: p.z, s: 0.7 + rnd() * 0.8, ry: rnd() * TAU }))));
    // 海邊的大石頭
    const rocks = scatter(ctx, 90, { dry: -1.5, test: (x, h) => h < liq.y + 2.5 });
    addI(scene, instanced(rockGeo(11), new THREE.MeshLambertMaterial({ color: 0x8a857c, flatShading: true }), rocks.map((p) => ({ x: p.x, y: p.y, z: p.z, s: [1 + rnd() * 2.5, 0.8 + rnd() * 1.6, 1 + rnd() * 2.5], ry: rnd() * TAU }))));
    // 沙灘傘
    const umb = scatter(ctx, 34, { minD: T.def.width / 2 + 6, test: (x, h) => h < liq.y + 2.6 && h > liq.y + 0.4 });
    const ucols = ['#ff5a3c', '#ffd23f', '#29b6ff', '#ff6bb5', '#ffffff'];
    for (const u of umb) {
      const c = ucols[(rnd() * ucols.length) | 0];
      const g = mergeParts([
        P(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), '#eeeeee', 0, 1.3, 0),
        P(new THREE.ConeGeometry(1.8, 0.7, 10, 1, true), c, 0, 2.6, 0, 0, 0, 0.12, 1, 1, 1, true),
        P(new THREE.BoxGeometry(1, 0.05, 2), ucols[(rnd() * ucols.length) | 0], 1.2, 0.05, 0.4),
      ]);
      const m = new THREE.Mesh(g, lambertVC({ side: THREE.DoubleSide }));
      m.position.set(u.x, u.y, u.z);
      m.rotation.y = rnd() * TAU;
      scene.add(m);
    }
    // 燈塔：找一個靠海、離路遠的地方
    const lh = scatter(ctx, 1, { minD: 40, maxSlope: 0.6, test: (x, h) => h < liq.y + 4 && h > liq.y + 0.8 })[0];
    if (lh) {
      const g = new THREE.Group();
      for (let k = 0; k < 6; k++) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(2.4 - k * 0.22, 2.6 - k * 0.22, 4, 16), new THREE.MeshLambertMaterial({ color: k % 2 ? 0xe23a3a : 0xffffff }));
        m.position.y = k * 4 + 2;
        g.add(m);
      }
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 12), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
      lamp.position.y = 25;
      g.add(lamp);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 2, 12), new THREE.MeshLambertMaterial({ color: 0x333333 }));
      roof.position.y = 27;
      g.add(roof);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 40, 16, 1, true).rotateZ(Math.PI / 2).translate(20, 0, 0), new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 25;
      g.add(beam);
      g.position.set(lh.x, lh.y - 0.5, lh.z);
      scene.add(g);
      anim.push((dt) => (beam.rotation.y += dt * 0.8));
    }
    // 帆船
    const boats = [];
    for (let k = 0; k < 9; k++) {
      const s = scatter(ctx, 1, { wet: true, depth: 2.5, minD: 60 })[0];
      if (!s) continue;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, 6.5), new THREE.MeshLambertMaterial({ color: 0xffffff })));
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 9, 6), new THREE.MeshLambertMaterial({ color: 0x8a6a40 }));
      mast.position.y = 5;
      g.add(mast);
      const sailGeo = new THREE.BufferGeometry();
      sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, -0.2, 0, 9, 0.2, 0, 1, 3.8], 3));
      sailGeo.computeVertexNormals();
      g.add(new THREE.Mesh(sailGeo, new THREE.MeshLambertMaterial({ color: ucols[k % ucols.length], side: THREE.DoubleSide })));
      g.position.set(s.x, liq.y + 0.3, s.z);
      g.rotation.y = rnd() * TAU;
      scene.add(g);
      boats.push([g, rnd() * TAU]);
    }
    anim.push((dt, t) => {
      for (const [g, ph] of boats) {
        g.position.y = liq.y + 0.25 + Math.sin(t * 1.3 + ph) * 0.25;
        g.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
      }
    });
  },

  snow(ctx) {
    const { scene, rnd, T } = ctx;
    const pines = scatter(ctx, 420, { maxSlope: 1.1 });
    addI(scene, instanced(pineGeo(true, '#24543a'), lambertVC(), pines.map((p) => ({ x: p.x, y: p.y - 0.3, z: p.z, s: 0.8 + rnd() * 0.9, ry: rnd() * TAU }))));
    blobShadows(ctx, pines.map((p) => ({ ...p, sr: 2.4 })), 2.4, 0.18);
    const rocks = scatter(ctx, 110, {});
    const rg = mergeParts([P(rockGeo(5), '#5d6670', 0, 0, 0, 0, 0, 0, 1, 1, 1, true), P(rockGeo(6), '#ffffff', 0, 0.55, 0, 0, 0, 0, 0.85, 0.45, 0.85, true)]);
    addI(scene, instanced(rg, lambertVC(), rocks.map((p) => ({ x: p.x, y: p.y + 0.2, z: p.z, s: [1 + rnd() * 2, 0.8 + rnd() * 1.4, 1 + rnd() * 2], ry: rnd() * TAU }))));
    // 雪人
    const sm = mergeParts([
      P(new THREE.SphereGeometry(1.1, 14, 10), '#ffffff', 0, 1.0, 0),
      P(new THREE.SphereGeometry(0.8, 14, 10), '#ffffff', 0, 2.5, 0),
      P(new THREE.SphereGeometry(0.55, 12, 9), '#ffffff', 0, 3.6, 0),
      P(new THREE.ConeGeometry(0.1, 0.6, 8), '#ff7a1a', 0, 3.6, 0.75, Math.PI / 2, 0, 0),
      P(new THREE.CylinderGeometry(0.45, 0.45, 0.6, 12), '#1b1b1f', 0, 4.25, 0),
      P(new THREE.CylinderGeometry(0.65, 0.65, 0.06, 12), '#1b1b1f', 0, 3.98, 0),
      P(new THREE.BoxGeometry(0.1, 0.1, 0.1), '#1b1b1f', 0.2, 3.78, 0.48),
      P(new THREE.BoxGeometry(0.1, 0.1, 0.1), '#1b1b1f', -0.2, 3.78, 0.48),
      P(new THREE.TorusGeometry(0.62, 0.12, 6, 14), '#e0263a', 0, 3.15, 0, Math.PI / 2, 0, 0),
    ]);
    const men = scatter(ctx, 12, { minD: T.def.width / 2 + 6, maxD: 40, maxSlope: 0.3 });
    addI(scene, instanced(sm, lambertVC(), men.map((p) => {
      // 面向最近的路
      return { x: p.x, y: p.y - 0.15, z: p.z, ry: rnd() * TAU };
    })));
    // 小木屋
    const cabins = scatter(ctx, 7, { minD: 22, maxD: 140, maxSlope: 0.3 });
    for (const c of cabins) cabin(scene, c, rnd);
    // 路邊的雪標（橘黑相間的長竿）
    const poles = [];
    for (let i = 0, k = 0; i < T.n; i += 14, k++) {
      for (const sg of [1, -1]) {
        const p = edgePt(T, i, sg * (T.w[i] / 2 + 1.5), 0);
        if (ctx.elev[0][i] > 2.5) continue;
        poles.push({ x: p[0], y: p[1] - 0.3, z: p[2] });
      }
    }
    const pg = mergeParts([P(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), '#ff7a1a', 0, 0.6, 0), P(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), '#1b1b1f', 0, 1.45, 0), P(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6), '#ff7a1a', 0, 2.0, 0)]);
    addI(scene, instanced(pg, lambertVC(), poles));
    weather(ctx, 'snow');
  },

  volcano(ctx) {
    const { scene, rnd, T, def } = ctx;
    const V = def.terrain && def.terrain.volcano;
    if (V) {
      const top = ctx.groundAt(V.x + V.r * 0.12, V.z);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(V.r * 0.1, 32), new THREE.MeshBasicMaterial({ color: 0xff7a20 }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(V.x, top - 6, V.z);
      scene.add(glow);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff6a20, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.scale.set(90, 60, 1);
      halo.position.set(V.x, top + 8, V.z);
      scene.add(halo);
      smokeColumn(ctx, V.x, top, V.z, { n: 46, size: 70, h: 300, color: 0x2a2020, opacity: 0.6 });
      // 山坡上的熔岩流
      const flows = new THREE.MeshBasicMaterial({ color: 0xff5a10 });
      for (let k = 0; k < 6; k++) {
        const a = rnd() * TAU;
        const pts = [];
        for (let s = 0; s <= 1; s += 0.1) {
          const d = V.r * (0.1 + s * 0.6);
          const ang = a + Math.sin(s * 6 + k) * 0.08;
          const x = V.x + Math.cos(ang) * d, z = V.z + Math.sin(ang) * d;
          pts.push(new THREE.Vector3(x, ctx.groundAt(x, z) + 0.5, z));
        }
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 1.4 - k * 0.1, 5, false);
        scene.add(new THREE.Mesh(tube, flows));
      }
    }
    // 枯樹
    const dt = mergeParts([
      P(new THREE.CylinderGeometry(0.2, 0.38, 5, 6), '#1e1a19', 0, 2.5, 0),
      P(new THREE.CylinderGeometry(0.08, 0.14, 2.4, 5), '#1e1a19', 0.6, 4.2, 0, 0, 0, -0.8),
      P(new THREE.CylinderGeometry(0.07, 0.12, 2.0, 5), '#1e1a19', -0.5, 3.6, 0.2, 0.2, 0, 0.9),
      P(new THREE.CylinderGeometry(0.06, 0.1, 1.6, 5), '#1e1a19', 0.1, 5.4, -0.4, -0.6, 0, 0),
    ]);
    const trees = scatter(ctx, 120, { maxSlope: 0.8 });
    addI(scene, instanced(dt, lambertVC(), trees.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.8 + rnd() * 0.7, ry: rnd() * TAU }))));
    // 玄武岩、黑曜石尖刺
    const rocks = scatter(ctx, 160, {});
    addI(scene, instanced(rockGeo(13, 1, 0.35), new THREE.MeshLambertMaterial({ color: 0x26201e, flatShading: true }), rocks.map((p) => ({ x: p.x, y: p.y + 0.2, z: p.z, s: [1 + rnd() * 2.6, 0.8 + rnd() * 1.8, 1 + rnd() * 2.6], ry: rnd() * TAU }))));
    const spikes = scatter(ctx, 70, { minD: T.def.width / 2 + 7 });
    addI(scene, instanced(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ color: 0x15121a, roughness: 0.25, metalness: 0.4, flatShading: true }), spikes.map((p) => ({ x: p.x, y: p.y + 1.5, z: p.z, s: [1 + rnd(), 3 + rnd() * 6, 1 + rnd()], rx: (rnd() - 0.5) * 0.4, rz: (rnd() - 0.5) * 0.4 }))));
    // 會發光的岩縫
    const cracks = scatter(ctx, 90, { minD: T.def.width / 2 + 4 });
    addI(scene, instanced(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshBasicMaterial({ color: 0xff6a1a }), cracks.map((p) => ({ x: p.x, y: p.y + 0.06, z: p.z, s: [0.25 + rnd() * 0.3, 1, 3 + rnd() * 6], ry: rnd() * TAU }))));
    for (const pl of (def.liquid && def.liquid.pools) || []) smokeColumn(ctx, pl.x, def.liquid.y, pl.z, { n: 24, size: 50, h: 120, color: 0x6a3a2a, opacity: 0.3, speed: 0.04, drift: 20 });
    weather(ctx, 'ember');
  },

  inferno(ctx) {
    const { scene, T, rnd, cx, cz, liq } = ctx;
    const away = (x, z, r) => !hitsRoad(ctx, x, z, r);
    // 從熔岩海冒出來的六角玄武岩柱群
    const cols = [];
    for (let k = 0; k < 70; k++) {
      const x = cx + (rnd() - 0.5) * 900, z = cz + (rnd() - 0.5) * 900;
      if (!away(x, z, 14)) continue;
      const n = 3 + ((rnd() * 6) | 0);
      const hBase = 6 + rnd() * 26;
      for (let q = 0; q < n; q++) {
        const r = 1.6 + rnd() * 1.6;
        const h = hBase * (0.6 + rnd() * 0.6);
        cols.push({ x: x + (rnd() - 0.5) * 8, y: liq.y - 2, z: z + (rnd() - 0.5) * 8, s: [r, h + 2, r], ry: rnd(), c: new THREE.Color().setHSL(0.03, 0.15, 0.12 + rnd() * 0.08) });
      }
    }
    addI(scene, instanced(new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), cols));
    // 漂浮的火山岩（底部發紅）
    const rocks = [];
    for (let k = 0; k < 40; k++) {
      const x = cx + (rnd() - 0.5) * 800, z = cz + (rnd() - 0.5) * 800;
      if (!away(x, z, 20)) continue;
      rocks.push({ x, y: ctx.minY - 10 + rnd() * 50, z, s: [4 + rnd() * 8, 3 + rnd() * 5, 4 + rnd() * 8], ry: rnd() * TAU });
    }
    const rg = mergeParts([P(rockGeo(17, 1, 0.3), '#2a2220', 0, 0, 0, 0, 0, 0, 1, 1, 1, true), P(new THREE.ConeGeometry(0.8, 1.2, 7), '#ff5a10', 0, -0.9, 0, Math.PI, 0, 0, 1, 1, 1, true)]);
    addI(scene, instanced(rg, lambertVC(), rocks));
    for (let k = 0; k < 5; k++) {
      const x = cx + (rnd() - 0.5) * 900, z = cz + (rnd() - 0.5) * 900;
      if (away(x, z, 30)) smokeColumn(ctx, x, liq.y, z, { n: 26, size: 60, h: 200, color: 0x4a2a22, opacity: 0.45, speed: 0.03 });
    }
    weather(ctx, 'ember');
  },

  sky(ctx) {
    const { scene, T, rnd, anim, cx, cz, minY } = ctx;
    // 下方雲海
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = minY - 70;
    scene.add(sea);
    const puffs = [];
    for (let c = 0; c < 190; c++) {
      const x = cx + (rnd() - 0.5) * 1600, z = cz + (rnd() - 0.5) * 1600;
      const high = rnd() < 0.25;
      const y = high ? minY + 30 + rnd() * 80 : minY - 66 + rnd() * 10;
      let near = false;
      for (let i = 0; i < T.n; i += 6) if (Math.hypot(T.px[i] - x, T.pz[i] - z) < 30 && Math.abs(T.py[i] - y) < 25) near = true;
      if (near) continue;
      const n = 3 + ((rnd() * 5) | 0);
      for (let j = 0; j < n; j++) {
        const s = (high ? 6 : 14) + rnd() * (high ? 8 : 18);
        puffs.push({ x: x + (rnd() - 0.5) * s * 2.2, y: y + (rnd() - 0.3) * s * 0.6, z: z + (rnd() - 0.5) * s * 2.2, s: [s, s * 0.7, s] });
      }
    }
    addI(scene, instanced(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0xffffff }), puffs));
    // 漂浮小島（上面有樹）
    const rock = new THREE.MeshLambertMaterial({ color: 0x8f7a9e, flatShading: true });
    const grass = new THREE.MeshLambertMaterial({ color: 0x7ed67a, flatShading: true });
    const treeList = [];
    for (let c = 0; c < 26; c++) {
      const x = cx + (rnd() - 0.5) * 1000, z = cz + (rnd() - 0.5) * 1000;
      let near = false;
      for (let i = 0; i < T.n; i += 6) if (Math.hypot(T.px[i] - x, T.pz[i] - z) < 45) near = true;
      if (near) continue;
      const s = 8 + rnd() * 18;
      const y = minY - 20 + rnd() * 60;
      const m = new THREE.Mesh(new THREE.ConeGeometry(s, s * 1.6, 7), rock);
      m.rotation.x = Math.PI;
      m.position.set(x, y - s * 0.8, z);
      scene.add(m);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(s * 1.02, s, s * 0.25, 7), grass);
      top.position.set(x, y + s * 0.12, z);
      scene.add(top);
      for (let k = 0; k < 3; k++) treeList.push({ x: x + (rnd() - 0.5) * s, y: y + s * 0.24, z: z + (rnd() - 0.5) * s, s: 0.5 + rnd() * 0.5, ry: rnd() * TAU });
    }
    addI(scene, instanced(broadleafGeo('#5fcf6a', '#4ab85a'), lambertVC(), treeList));
    // 熱氣球
    const cols = [0xff5d8f, 0xffd23f, 0x46e0ff, 0xb07dff];
    const balloons = [];
    for (let c = 0; c < 12; c++) {
      const g = new THREE.Group();
      const env = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), new THREE.MeshLambertMaterial({ color: cols[c % 4] }));
      env.scale.y = 1.15;
      g.add(env);
      const band = new THREE.Mesh(new THREE.TorusGeometry(6, 0.5, 6, 24), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      band.rotation.x = Math.PI / 2;
      g.add(band);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 2), new THREE.MeshLambertMaterial({ color: 0x8a5a2b }));
      basket.position.y = -9.5;
      g.add(basket);
      g.position.set(cx + (rnd() - 0.5) * 900, minY + 20 + rnd() * 70, cz + (rnd() - 0.5) * 900);
      scene.add(g);
      balloons.push([g, g.position.y, rnd() * TAU]);
    }
    anim.push((dt, t) => {
      for (const [g, y, ph] of balloons) g.position.y = y + Math.sin(t * 0.4 + ph) * 3;
    });
    // 彩虹
    const rb = canvasTex(8, 256, (g, w, h) => {
      const cs = ['#ff3b3b', '#ff9a3b', '#ffe53b', '#4bd65a', '#3bb0ff', '#5b5bff', '#b04bff'];
      cs.forEach((c, k) => {
        g.fillStyle = c;
        g.fillRect(0, (k * h) / cs.length, w, h / cs.length + 1);
      });
    }, false);
    const rainbow = new THREE.Mesh(new THREE.RingGeometry(260, 300, 64, 1, 0, Math.PI), new THREE.MeshBasicMaterial({ map: rb, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    const uv = rainbow.geometry.attributes.uv;
    const pos = rainbow.geometry.attributes.position;
    for (let k = 0; k < uv.count; k++) {
      const r = Math.hypot(pos.getX(k), pos.getY(k));
      uv.setXY(k, 0.5, (r - 260) / 40);
    }
    rainbow.position.set(cx + 500, minY - 60, cz - 400);
    rainbow.rotation.y = -0.6;
    scene.add(rainbow);
  },
};

function rockArchGeo(hw, thick, seed) {
  const g = new THREE.TorusGeometry(hw, thick, 8, 28, Math.PI);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = 1 + (hash2(Math.round(_v.x * 3) + seed, Math.round(_v.y * 3) + Math.round(_v.z * 3) * 7) - 0.5) * 0.12;
    p.setXYZ(i, _v.x * k, _v.y * k * 1.25, _v.z * (1 + (k - 1) * 3));
  }
  g.computeVertexNormals();
  return g;
}

function farmhouse(scene, f, rnd) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 7), new THREE.MeshLambertMaterial({ color: 0xb8322e }));
  wall.position.y = 2.5;
  g.add(wall);
  const roofGeo = new THREE.CylinderGeometry(4.6, 4.6, 10.6, 3, 1).rotateZ(Math.PI / 2).rotateX(Math.PI / 6);
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ color: 0x4a4a52, flatShading: true }));
  roof.position.y = 5 + 1.6;
  roof.scale.set(1, 0.65, 0.85);
  g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.4, 0.2), new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }));
  door.position.set(0, 1.7, 3.55);
  g.add(door);
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 11, 14), new THREE.MeshLambertMaterial({ color: 0xd8d8d0 }));
  silo.position.set(7.5, 5.5, 0);
  g.add(silo);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(2, 14, 8, 0, TAU, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a8f99 }));
  cap.position.set(7.5, 11, 0);
  g.add(cap);
  g.position.set(f.x, f.y - 0.2, f.z);
  g.rotation.y = rnd() * TAU;
  scene.add(g);
}

function cabin(scene, c, rnd) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 6), new THREE.MeshLambertMaterial({ color: 0x7a4f2e }));
  wall.position.y = 2;
  g.add(wall);
  for (const sg of [1, -1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 4.4), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    r.position.set(0, 5.1, sg * 1.6);
    r.rotation.x = sg * 0.62;
    g.add(r);
  }
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  win.position.set(1.6, 2.3, 3.01);
  g.add(win);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.9), new THREE.MeshLambertMaterial({ color: 0x6a6a70 }));
  ch.position.set(-2, 5.6, -1);
  g.add(ch);
  g.position.set(c.x, c.y - 0.2, c.z);
  g.rotation.y = rnd() * TAU;
  scene.add(g);
}

/* ------------------------------------------------------------------ */
/* 等待區（上帝視角的有限場地）                                             */
/* ------------------------------------------------------------------ */
export function buildArenaScene() {
  const A = ARENA;
  const scene = new THREE.Scene();
  simpleLights(scene, { sky: 0x2a2140, fog: 0x2a2140, fogNear: 200, fogFar: 600, hemi: [0xfff4e8, 0x5a4a7a, 1.35], sun: [0xffffff, 2.2] });

  // 地板：有小山丘（跳台另外做）
  const floorTex = canvasTex(1024, 668, (g, w, h) => {
    const s = 64;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      g.fillStyle = ((x + y) / s) % 2 ? '#3d8bd9' : '#4a98e6';
      g.fillRect(x, y, s, s);
    }
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 6;
    g.strokeRect(20, 20, w - 40, h - 40);
    g.beginPath();
    g.arc(w / 2, h / 2, 120, 0, TAU);
    g.stroke();
    g.font = '900 86px "Arial Black", Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.32)';
    g.fillText('WAITING ZONE', w / 2, h / 2 - 210);
  }, false);
  const seg = 2;
  const geo = new THREE.PlaneGeometry(A.hx * 2, A.hz * 2, (A.hx * 2) / seg, (A.hz * 2) / seg);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    let h = 0;
    for (const m of A.mounds) h += m.h * Math.exp(-((x - m.x) ** 2 + (z - m.z) ** 2) / (m.r * m.r));
    p.setY(i, h);
  }
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 })));

  // 跳台
  const rampMat = new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (g) => {
    g.fillStyle = '#ffd23f';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#222';
    for (let k = -64; k < 128; k += 32) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + 16, 0);
      g.lineTo(k + 16 - 64, 64);
      g.lineTo(k - 64, 64);
      g.fill();
    }
  }), roughness: 0.6 });
  for (const r of A.ramps) {
    const N = 10;
    const pos = [], idx = [];
    for (let k = 0; k <= N; k++) {
      const u = (k / N) * r.len;
      const h = r.h * (k / N) ** 1.6;
      pos.push(-r.w / 2, h + 0.02, u, r.w / 2, h + 0.02, u, -r.w / 2, 0, u, r.w / 2, 0, u);
      if (k > 0) {
        const a = (k - 1) * 4, b = k * 4;
        idx.push(a, a + 1, b, a + 1, b + 1, b); // 頂面
        idx.push(a, b, a + 2, b, b + 2, a + 2); // 左側
        idx.push(a + 1, a + 3, b + 1, b + 1, a + 3, b + 3); // 右側
      }
    }
    const e = N * 4;
    idx.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); // 後面
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const uv = [];
    for (let i = 0; i < pos.length / 3; i++) uv.push(pos[i * 3] / 3, pos[i * 3 + 2] / 3);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(g, rampMat);
    m.material.side = THREE.DoubleSide;
    m.position.set(r.x, 0, r.z);
    m.rotation.y = r.dir;
    scene.add(m);
  }

  // 圍牆
  const wallMat = new THREE.MeshStandardMaterial({ map: stripeTexture(['#ffffff', '#ff5d8f']), roughness: 0.6 });
  wallMat.map.repeat.set(10, 1);
  const H = 2.4;
  for (const [w, d, x, z] of [[A.hx * 2 + 2, 1, 0, A.hz + 0.5], [A.hx * 2 + 2, 1, 0, -A.hz - 0.5], [1, A.hz * 2, A.hx + 0.5, 0], [1, A.hz * 2, -A.hx - 0.5, 0]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
    m.position.set(x, H / 2, z);
    scene.add(m);
  }
  // 外圍地面與輪胎堆
  const out = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshLambertMaterial({ color: 0x3a2f55 }));
  out.rotation.x = -Math.PI / 2;
  out.position.y = -0.05;
  scene.add(out);
  const tireMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const tireGeo = new THREE.TorusGeometry(0.7, 0.32, 8, 14);
  for (const [x, z] of [[A.hx + 3, A.hz + 3], [-A.hx - 3, A.hz + 3], [A.hx + 3, -A.hz - 3], [-A.hx - 3, -A.hz - 3]]) {
    for (let k = 0; k < 4; k++) {
      const t = new THREE.Mesh(tireGeo, tireMat);
      t.rotation.x = Math.PI / 2;
      t.position.set(x, 0.3 + k * 0.6, z);
      scene.add(t);
    }
  }
  const coneMat = new THREE.MeshLambertMaterial({ color: 0xff7a1a });
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU;
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.3, 10), coneMat);
    c.position.set(Math.cos(a) * (A.hx + 8), 0.65, Math.sin(a) * (A.hz + 8));
    scene.add(c);
  }
  return { scene };
}
