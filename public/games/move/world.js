/*
 * 搬家大作戰 — 3D 場景（three.js）
 *   buildWorld(lv)   場景：地板、樓梯、牆、裝飾、機關、終點
 *   buildBoard()     木板
 *   buildMover(col)  搬家工人
 *   buildCargo(k)    貨物
 * 座標：路徑往前 = 板子的 +x，往上 +y，往右 +z（往左是 -z，對應 sim 的 +v）
 */
import * as THREE from '../../vendor/three.module.min.js';
import { HALF_W } from './levels.js';
import { BOARD } from './sim.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ------------------------------------------------------------------ */
/* 小工具                                                               */
/* ------------------------------------------------------------------ */
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const texCache = new Map();
function canvasTex(key, w, h, draw, rx = 1, ry = 1) {
  let base = texCache.get(key);
  if (!base) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    base = new THREE.CanvasTexture(c);
    base.colorSpace = THREE.SRGBColorSpace;
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.anisotropy = 4;
    texCache.set(key, base);
  }
  if (rx === 1 && ry === 1) return base;
  const t = base.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = true;
  b.receiveShadow = true;
  return b;
}
function cyl(rt, rb, h, m, seg = 16) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  c.castShadow = true;
  c.receiveShadow = true;
  return c;
}
function sphere(r, m, seg = 16) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg >> 1)), m);
  s.castShadow = true;
  return s;
}

/* ---- 材質（貼圖用 canvas 畫） ---- */
function woodTex() {
  return canvasTex('wood', 256, 256, (g, w, h) => {
    const r = seeded(7);
    const rows = 8;
    for (let i = 0; i < rows; i++) {
      const y = (i * h) / rows;
      const base = 150 + r() * 40;
      g.fillStyle = `rgb(${base + 40},${base - 10},${base - 70})`;
      g.fillRect(0, y, w, h / rows);
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(90,50,20,${0.08 + r() * 0.1})`;
        g.lineWidth = 1;
        g.beginPath();
        const yy = y + r() * (h / rows);
        g.moveTo(0, yy);
        g.bezierCurveTo(w * 0.3, yy + r() * 4 - 2, w * 0.6, yy + r() * 4 - 2, w, yy);
        g.stroke();
      }
      g.fillStyle = 'rgba(60,30,10,0.55)';
      g.fillRect(0, y, w, 2);
      const cut = r() * w;
      g.fillRect(cut, y, 2, h / rows);
    }
  });
}
function tileTex(key, c1, c2, n = 4, line = 'rgba(0,0,0,0.18)') {
  return canvasTex(key, 256, 256, (g, w, h) => {
    const r = seeded(key.length * 13);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < n; k++) {
        g.fillStyle = (i + k) % 2 ? c1 : c2;
        g.fillRect((i * w) / n, (k * h) / n, w / n, h / n);
        for (let q = 0; q < 30; q++) {
          g.fillStyle = `rgba(0,0,0,${r() * 0.05})`;
          g.fillRect((i * w) / n + r() * (w / n), (k * h) / n + r() * (h / n), 3, 3);
        }
      }
    }
    g.strokeStyle = line;
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo((i * w) / n, 0);
      g.lineTo((i * w) / n, h);
      g.moveTo(0, (i * h) / n);
      g.lineTo(w, (i * h) / n);
      g.stroke();
    }
  });
}
function noiseTex(key, base, spread, dots = 2500) {
  return canvasTex(key, 256, 256, (g, w, h) => {
    const r = seeded(key.length * 31 + 5);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < dots; i++) {
      const v = (r() - 0.5) * spread;
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
      const s = 1 + r() * 3;
      g.fillRect(r() * w, r() * h, s, s);
    }
  });
}
function stripeTex() {
  return canvasTex('stripe', 128, 32, (g, w, h) => {
    g.fillStyle = '#ffcf1f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1b1b';
    for (let x = -h; x < w + h; x += 32) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 16, h);
      g.lineTo(x + 16 + h, 0);
      g.lineTo(x + h, 0);
      g.fill();
    }
  });
}
function labelTex(key, text, bg, fg, w = 256, h = 96, font = 'bold 54px "Arial Black", sans-serif') {
  return canvasTex('lbl-' + key, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

/* ------------------------------------------------------------------ */
/* 主題                                                                 */
/* ------------------------------------------------------------------ */
export const THEMES = {
  home: { bg: 0x2b211c, fog: [0x2b211c, 18, 46], wall: 0xf1e4cf, cap: 0x6e4a30, out: 0x4a3a30, base: 0x7a5236, hemi: [0xfff0dc, 0x5a4636, 1.25], sun: [0xffe2b8, 1.6] },
  stairs: { bg: 0x1d2230, fog: [0x1d2230, 16, 42], wall: 0xc9d3dc, cap: 0x4c5560, out: 0x363c48, base: 0x5d6873, hemi: [0xe8f0ff, 0x3a3f4a, 1.15], sun: [0xf2f6ff, 1.5] },
  street: { bg: 0x8fd0ff, fog: [0x9fd6ff, 30, 90], wall: 0xffffff, cap: 0x999999, base: 0xaaaaaa, hemi: [0xcfeaff, 0x6b8a4a, 1.25], sun: [0xfff3d6, 2.0] },
  truck: { bg: 0x8fd0ff, fog: [0x9fd6ff, 30, 90], wall: 0xf4f6f8, cap: 0xff6b35, base: 0x8a96a3, hemi: [0xcfeaff, 0x6b8a4a, 1.2], sun: [0xfff3d6, 2.0] },
};

function floorMat(th) {
  if (th === 'home') return mat(0xffffff, { map: woodTex(), roughness: 0.55 });
  if (th === 'stairs') return mat(0xffffff, { map: noiseTex('concrete', '#a9adb2', 0.18), roughness: 0.9 });
  if (th === 'street') return mat(0xffffff, { map: tileTex('side', '#d9d4cb', '#cfc9bf', 4), roughness: 0.95 });
  return mat(0xffffff, { map: noiseTex('metal', '#9aa4ad', 0.12, 1200), roughness: 0.5, metalness: 0.4 });
}

/* ------------------------------------------------------------------ */
/* 場景                                                                 */
/* ------------------------------------------------------------------ */
export function buildWorld(lv) {
  const root = new THREE.Group();
  const rng = seeded(lv.total * 1000 + lv.pieces.length);
  const anims = []; // (t, dt, sim) => void
  const featObjs = [];
  const decor = []; // 牆上的裝飾：太靠近鏡頭時藏起來
  const mats = {};
  const getMat = (th) => (mats[th] = mats[th] || floorMat(th));
  const wallMat = {};
  const getWall = (th) =>
    (wallMat[th] = wallMat[th] || mat(THEMES[th].wall, { map: noiseTex('wall-' + th, '#ffffff', 0.06, 900), roughness: 0.95 }));
  const baseMat = {};
  const getBase = (th) => (baseMat[th] = baseMat[th] || mat(THEMES[th].base, { roughness: 0.6 }));
  const capMat = {};
  const getCap = (th) => (capMat[th] = capMat[th] || mat(THEMES[th].cap, { roughness: 0.7 }));
  // 牆的外側（隔壁房間）：暗一點，從上面看才分得出哪邊是走道
  const outMat = {};
  const getOut = (th) => (outMat[th] = outMat[th] || mat(THEMES[th].out || THEMES[th].wall, { roughness: 0.95 }));
  // 會擋住鏡頭的東西（牆、樓梯、別層的地板）：擋到時變半透明。每個都用自己的材質才能各自淡出
  const occ = [];
  const occlude = (m) => {
    m.material = m.material.clone();
    m.userData.alpha = 1;
    occ.push(m);
    return m;
  };

  const W = (s, v) => lv.toWorld(s, v);
  // 路徑方向 → three.js 旋轉
  const yawAt = (s) => lv.at(s).th;

  /* ---- 沿著路徑的帶狀網格 ---- */
  function strip(s0, s1, vL, vR, yFn, material, opts = {}) {
    const step = opts.step || 0.25;
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    const pos = [], uv = [], idx = [];
    const uScale = opts.uScale || 1, vScale = opts.vScale || 1;
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      const a = lv.at(s);
      // 轉彎內側不要折回來
      let l = typeof vL === 'function' ? vL(s, a) : vL;
      let r = typeof vR === 'function' ? vR(s, a) : vR;
      if (a.kappa > 0.01) l = Math.min(l, 0.95 / a.kappa);
      if (a.kappa < -0.01) r = Math.max(r, -0.95 / -a.kappa);
      const y = yFn(s);
      const pl = W(s, l), pr = W(s, r);
      const yl = typeof y === 'number' ? y : y[0];
      const yr = typeof y === 'number' ? y : y[1];
      pos.push(pl.x, yl, pl.z, pr.x, yr, pr.z);
      uv.push(l * uScale, s * vScale, r * uScale, s * vScale);
      if (i < n) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    m.castShadow = !!opts.cast;
    root.add(m);
    return m;
  }
  // 垂直的牆（沿路徑）
  function wall(s0, s1, v, yBot, yTop, material, opts = {}) {
    const step = 0.25;
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      const a = lv.at(s);
      let vv = v;
      if (v > 0 && a.kappa > 0.01) vv = Math.min(v, 0.95 / a.kappa);
      if (v < 0 && a.kappa < -0.01) vv = Math.max(v, -0.95 / -a.kappa);
      const p = W(s, vv);
      pos.push(p.x, yBot(s), p.z, p.x, yTop(s), p.z);
      uv.push(s * 0.5, 0, s * 0.5, 1);
      if (i < n) {
        const k = i * 2;
        // 正面朝走道；flip＝朝外（牆的外側）
        if (v > 0 !== !!opts.flip) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
        else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    m.castShadow = !!opts.cast;
    if (opts.double) m.material.side = THREE.DoubleSide;
    root.add(m);
    return m;
  }
  // 有厚度的牆：內側面＋外側面＋頂邊（從上面看才像一道實心的牆，不是一張紙）
  function solidWall(s0, s1, side, hw, yBot, yTop, faceMat, topMat, outMat = faceMat, thick = 0.14) {
    occlude(wall(s0, s1, side * hw, yBot, yTop, faceMat));
    occlude(wall(s0, s1, side * (hw + thick), yBot, yTop, outMat, { flip: true }));
    occlude(strip(s0, s1, side > 0 ? hw + thick : -hw, side > 0 ? hw : -hw - thick, yTop, topMat, { step: 0.25 }));
  }
  // 放一個物件在路徑座標 (s, v)，朝向路徑方向
  function place(obj, s, v, yOff = 0, yaw = 0, isDecor = false) {
    const p = W(s, v);
    obj.position.set(p.x, lv.gStep(s) + yOff, p.z);
    obj.rotation.y = yawAt(s) + yaw;
    root.add(obj);
    if (isDecor) decor.push(obj);
    return obj;
  }

  /* ---- 地板、樓梯、牆 ---- */
  const EXT0 = -7, EXT1 = 3; // 起點前、終點後多畫一點
  const RAMP_W = 1.3; // 卡車坡道半寬
  const truckShell = mat(0xf4f6f8, { roughness: 0.6 });
  const indoor = (th) => th === 'home' || th === 'stairs' || th === 'truck';
  lv.pieces.forEach((P, pi) => {
    const s0 = pi === 0 ? EXT0 : P.s0;
    const s1 = pi === lv.pieces.length - 1 ? P.s1 + EXT1 : P.s1;
    const hw = HALF_W[P.th] || 1.5;
    const isRamp = P.th === 'truck' && P.rise !== 0;
    if (P.stairs) {
      // 一階一階
      const run = P.len / P.steps;
      for (let k = 0; k < P.steps; k++) {
        const sa = P.s0 + k * run, sb = sa + run;
        const top = lv.gStep(sa + run / 2);
        const mid = (sa + sb) / 2;
        const depthH = Math.abs(P.rise / P.steps) + 0.4;
        const st = box(run + 0.02, depthH, hw * 2, getMat(P.th));
        place(st, mid, 0, top - lv.gStep(mid) - depthH / 2);
        st.castShadow = false;
        occlude(st);
        // 階梯前緣的止滑條
        const nose = box(0.05, 0.012, hw * 2 - 0.1, mat(0xf2c230, { roughness: 0.6 }));
        place(nose, P.rise > 0 ? sa + 0.03 : sb - 0.03, 0, top - lv.gStep(P.rise > 0 ? sa + 0.03 : sb - 0.03) + 0.006);
      }
      // 側邊的斜板
      for (const side of [1, -1]) {
        strip(P.s0, P.s1, side * hw + (side > 0 ? 0.08 : 0), side * hw - (side > 0 ? 0 : 0.08), (s) => lv.gLin(s) + 0.12, getBase(P.th));
      }
    } else {
      let floorW = hw;
      if (P.th === 'street') floorW = 2.0;
      if (isRamp) floorW = RAMP_W;
      const fl = strip(s0, s1, floorW, -floorW, (s) => lv.gStep(s), getMat(P.th), { uScale: 0.5, vScale: 0.5 });
      if (indoor(P.th)) occlude(fl);
      // 轉彎內側補一塊
      if (Math.abs(P.turn) > 0.01) {
        const rho = 1 / Math.abs(P.kappa);
        if (rho < floorW + 0.1) {
          const side = P.turn > 0 ? 1 : -1;
          const c = W(P.s0, side * rho);
          const disc = new THREE.Mesh(new THREE.CircleGeometry(floorW - rho + 0.4 + rho, 32), getMat(P.th));
          disc.rotation.x = -Math.PI / 2;
          disc.position.set(c.x, lv.gStep(P.s0) + 0.002, c.z);
          disc.receiveShadow = true;
          root.add(disc);
        }
      }
    }
    // 牆（卡車：外側是車身的鐵皮，頂邊是橘色的飾條）
    if (indoor(P.th) && !isRamp) {
      const truck = P.th === 'truck';
      const top = truck ? 2.3 : 2.6;
      const wm = getWall(P.th);
      for (const side of [1, -1]) {
        const yBot = truck ? () => P.y0 - 0.9 : (s) => lv.gLin(s) - 0.6;
        solidWall(s0, s1, side, hw, yBot, (s) => lv.gLin(s) + top, wm, getCap(P.th), truck ? truckShell : getOut(P.th), truck ? 0.12 : 0.14);
        // 踢腳板
        wall(s0, s1, side * (hw - 0.02), (s) => lv.gStep(s), (s) => lv.gStep(s) + 0.1, getBase(P.th));
      }
    }
    // 卡車的坡道：兩側護欄（要比工人站的地方寬，不然會穿過他們的腳）
    if (isRamp) {
      for (const side of [1, -1]) {
        strip(P.s0, P.s1, side * RAMP_W + (side > 0 ? 0.06 : 0), side * RAMP_W - (side > 0 ? 0 : 0.06), (s) => lv.gLin(s) + 0.08, mat(0x5e6973, { metalness: 0.5, roughness: 0.4 }));
      }
    }
  });

  /* ---- 街道：人行道外面的草地、馬路、房子、樹 ---- */
  const streetPieces = lv.pieces.filter((P) => P.th === 'street' || (P.th === 'truck' && P.rise !== 0));
  if (streetPieces.length) {
    const sa = streetPieces[0].s0, sb = lv.pieces[lv.pieces.length - 1].s1 + EXT1;
    const grassM = mat(0xffffff, { map: noiseTex('grass', '#6dbb4f', 0.22, 4000), roughness: 1 });
    const roadM = mat(0xffffff, { map: noiseTex('road', '#3b3f45', 0.12, 3000), roughness: 0.95 });
    const curbM = mat(0xbfbab2, { roughness: 0.8 });
    const s0 = streetPieces[0].s0 === lv.pieces[0].s0 ? EXT0 : sa;
    strip(s0, sb, 14, 2.0, (s) => lv.gStep(s) - 0.02, grassM, { uScale: 0.25, vScale: 0.25, step: 0.5 });
    strip(s0, sb, -2.0, -2.15, (s) => lv.gStep(s) + 0.0, curbM, { step: 0.5 });
    strip(s0, sb, -2.15, -9, (s) => lv.gStep(s) - 0.14, roadM, { uScale: 0.25, vScale: 0.25, step: 0.5 });
    // 馬路中線
    for (let s = s0; s < sb; s += 3) {
      strip(s, Math.min(sb, s + 1.5), -5.4, -5.55, (x) => lv.gStep(x) - 0.13, mat(0xfff2a8, { roughness: 0.6 }), { step: 0.5 });
    }
    // 房子、樹、路燈：路線會轉彎，用路徑座標放的東西可能剛好落在轉彎後的路上 → 離路線太近就不放
    const pathPts = [];
    for (let s = EXT0; s <= lv.total + EXT1; s += 0.5) pathPts.push(W(s, 0));
    const clearOfPath = (s, v, r) => {
      const p = W(s, v);
      return pathPts.every((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 >= r * r);
    };
    const houseCols = [0xf6c58f, 0xa9d6e5, 0xf4a6a6, 0xc8e6a0, 0xe8d3ff, 0xfff1b8];
    for (let s = s0 + 2; s < sb; s += 5 + rng() * 3) {
      const tree = new THREE.Group();
      const trunk = cyl(0.08, 0.11, 1.4, mat(0x7a5230));
      trunk.position.y = 0.7;
      tree.add(trunk);
      const leafR = 0.75 + rng() * 0.3;
      const leaf = sphere(leafR, mat(0x3f9a45, { roughness: 0.9 }), 10);
      leaf.position.y = 1.9;
      tree.add(occlude(leaf));
      const tv = 3.2 + rng() * 1.2;
      if (clearOfPath(s, tv, 2.1 + leafR)) place(tree, s, tv, -0.02);
      if (rng() < 0.6 && clearOfPath(s + 2, -2.35, 2.2)) {
        const lamp = new THREE.Group();
        const pole = cyl(0.05, 0.06, 3.4, mat(0x3c4650, { metalness: 0.4 }));
        pole.position.y = 1.7;
        lamp.add(pole);
        const head = box(0.5, 0.12, 0.2, mat(0x3c4650), -0.2, 3.4, 0);
        lamp.add(head);
        const bulb = box(0.3, 0.05, 0.14, mat(0xfff6cf, { emissive: 0xfff2b0, emissiveIntensity: 0.6 }), -0.25, 3.33, 0);
        lamp.add(bulb);
        place(lamp, s + 2, -2.35, -0.14, Math.PI / 2);
      }
    }
    for (let s = s0 + 1; s < sb; s += 7.5) {
      const h = new THREE.Group();
      const w = 4 + rng() * 2, d = 4, hh = 3 + rng() * 2.5;
      const col = houseCols[(rng() * houseCols.length) | 0];
      h.add(box(w, hh + 3, d, mat(col), 0, (hh - 3) / 2, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 1.6, 4), mat(0xb5523b));
      roof.position.y = hh + 0.8;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      h.add(roof);
      for (let k = 0; k < 2; k++) {
        // 窗戶、門朝向馬路
        const win = box(0.9, 0.9, 0.05, mat(0xbfe6ff, { emissive: 0x335577, emissiveIntensity: 0.25 }), -w / 4 + (k * w) / 2, hh * 0.6, d / 2 + 0.02);
        h.add(win);
      }
      h.add(box(0.9, 1.7, 0.05, mat(0x8a5a3a), 0, 0.85, d / 2 + 0.02));
      const hv = 9 + d / 2 + rng() * 1.5;
      if (clearOfPath(s, hv, 2.4 + Math.hypot(w, d) / 2)) place(h, s, hv, -0.05);
    }
    // 對面的房子
    for (let s = s0 + 4; s < sb; s += 9) {
      const h = new THREE.Group();
      const w = 5 + rng() * 2, hh = 4 + rng() * 3;
      h.add(box(w, hh + 3, 4, mat(houseCols[(rng() * houseCols.length) | 0])));
      h.children[0].position.y = (hh - 3) / 2;
      const hv = -11.5 - rng();
      if (clearOfPath(s, hv, 2.4 + Math.hypot(w, 4) / 2)) place(h, s, hv, -0.14);
    }
    // 大草地（避免看到虛空）
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0x5aa646, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    const c = W((sa + sb) / 2, 0);
    // 放在整條路線最低的地板下面，室內的地板才不會被草地穿過
    ground.position.set(c.x, Math.min(...lv.pieces.map((P) => Math.min(P.y0, P.y0 + P.rise))) - 0.35, c.z);
    ground.receiveShadow = true;
    root.add(ground);
  }

  /* ---- 室內裝飾 ---- */
  const frameCols = ['#ff8a5b', '#5bc0eb', '#9bc53d', '#e55934', '#fde74c', '#c879ff'];
  lv.pieces.forEach((P) => {
    if (!indoor(P.th) || (P.th === 'truck' && P.rise !== 0) || P.stairs) return;
    const hw = HALF_W[P.th];
    for (let s = P.s0 + 0.8; s < P.s1 - 0.5; s += 1.8 + rng() * 1.6) {
      if (Math.abs(P.turn) > 0.01) continue;
      if (lv.feats.some((f) => Math.abs(f.s - s) < 1.2)) continue;
      const side = rng() < 0.5 ? 1 : -1;
      const v = side * (hw - 0.03);
      const roll = rng();
      if (P.th === 'home') {
        if (roll < 0.4) {
          // 掛畫
          const fr = new THREE.Group();
          const w = 0.5 + rng() * 0.4, h = 0.4 + rng() * 0.3;
          fr.add(box(w + 0.06, h + 0.06, 0.03, mat(0x4a3424)));
          const col = frameCols[(rng() * frameCols.length) | 0];
          const art = box(w, h, 0.035, mat(0xffffff, { map: canvasTex('art' + col, 64, 48, (g) => {
            g.fillStyle = '#f6efe2';
            g.fillRect(0, 0, 64, 48);
            g.fillStyle = col;
            g.beginPath();
            g.arc(24, 26, 14, 0, TAU);
            g.fill();
            g.fillStyle = 'rgba(40,80,120,0.6)';
            g.fillRect(0, 34, 64, 14);
          }) }));
          fr.add(art);
          place(fr, s, v - side * 0.02, 1.6, 0, true);
        } else if (roll < 0.65) {
          // 書櫃
          const sh = new THREE.Group();
          sh.add(box(0.9, 1.6, 0.3, mat(0x8b5e3c), 0, 0.8, 0));
          const bookCols = [0xd1495b, 0x00798c, 0xedae49, 0x30638e, 0x66a182];
          for (let row = 0; row < 3; row++) {
            for (let k = 0; k < 6; k++) {
              const bk = box(0.1, 0.3 + rng() * 0.08, 0.22, mat(bookCols[(rng() * bookCols.length) | 0]), -0.33 + k * 0.13, 0.35 + row * 0.5, -0.02 * side);
              sh.add(bk);
            }
          }
          place(sh, s, side * (hw - 0.17), 0, 0, true);
        } else if (roll < 0.85) {
          // 窗戶
          const wn = new THREE.Group();
          wn.add(box(1.1, 0.95, 0.04, mat(0xffffff)));
          wn.add(box(1.0, 0.85, 0.05, mat(0xbfe6ff, { emissive: 0x9fd0ff, emissiveIntensity: 0.55 })));
          wn.add(box(0.03, 0.85, 0.06, mat(0xffffff)));
          wn.add(box(1.0, 0.03, 0.06, mat(0xffffff)));
          place(wn, s, v - side * 0.01, 1.5, 0, true);
        } else {
          // 盆栽
          const pl = new THREE.Group();
          const pot = cyl(0.16, 0.12, 0.3, mat(0xc0643b));
          pot.position.y = 0.15;
          pl.add(pot);
          for (let k = 0; k < 5; k++) {
            const lf = sphere(0.14, mat(0x4f9d3a), 8);
            lf.scale.set(0.6, 1.6, 0.6);
            lf.position.set(Math.cos(k * 1.3) * 0.08, 0.5 + rng() * 0.2, Math.sin(k * 1.3) * 0.08);
            lf.rotation.z = (rng() - 0.5) * 0.8;
            pl.add(lf);
          }
          place(pl, s, side * (hw - 0.2), 0, 0, true);
        }
      } else if (P.th === 'stairs') {
        if (roll < 0.35) {
          const ext = new THREE.Group();
          const c = cyl(0.07, 0.07, 0.45, mat(0xd62828, { roughness: 0.4 }));
          c.position.y = 0.6;
          ext.add(c);
          place(ext, s, side * (hw - 0.1), 0, 0, true);
        } else if (roll < 0.6) {
          const sign = box(0.5, 0.5, 0.03, mat(0xffffff, { map: labelTex('fl' + ((rng() * 9) | 0), ((rng() * 9) | 0) + 2 + 'F', '#2e7d32', '#ffffff', 96, 96, 'bold 52px Arial') }));
          place(sign, s, v - side * 0.01, 1.7, side > 0 ? 0 : Math.PI, true);
        } else {
          const wn = new THREE.Group();
          wn.add(box(0.8, 0.8, 0.05, mat(0xbfe6ff, { emissive: 0x9fd0ff, emissiveIntensity: 0.5 })));
          place(wn, s, v - side * 0.01, 1.7, 0, true);
        }
      }
    }
    // 樓梯間的扶手
    if (P.th === 'stairs') {
      for (const side of [1, -1]) {
        strip(P.s0, P.s1, side * (hw - 0.05), side * (hw - 0.1), (s) => lv.gLin(s) + 0.92, mat(0x6b4b2e, { roughness: 0.5 }));
      }
    }
  });
  // 樓梯段的扶手
  lv.pieces.forEach((P) => {
    if (!P.stairs || P.th === 'street') return;
    const hw = HALF_W[P.th];
    for (const side of [1, -1]) {
      strip(P.s0, P.s1, side * (hw - 0.05), side * (hw - 0.12), (s) => lv.gLin(s) + 0.92, mat(0x6b4b2e, { roughness: 0.5 }));
    }
  });

  /* ---- 卡車 ---- */
  lv.pieces.forEach((P) => {
    if (P.th !== 'truck' || P.rise !== 0) return;
    const hw = HALF_W.truck;
    const y = P.y0;
    // 車身的牆、橘色頂邊在上面的牆壁那段畫好了（不加車頂，鏡頭才看得到）
    const s1 = P.s1 + EXT1;
    // 車頭
    const cab = new THREE.Group();
    cab.add(box(1.8, 1.9, hw * 2 + 0.3, mat(0xff6b35, { roughness: 0.5 }), 0.9, 0.35, 0));
    cab.add(box(0.05, 0.7, hw * 2 - 0.1, mat(0x9fd8ff, { emissive: 0x3b6e8f, emissiveIntensity: 0.3 }), 1.81, 0.85, 0));
    for (const z of [-hw, hw]) {
      const wh = cyl(0.45, 0.45, 0.3, mat(0x222222), 20);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(0.9, -0.5, z);
      cab.add(wh);
    }
    place(cab, s1 + 0.05, 0, 0);
    // 輪子
    for (const ss of [P.s0 + 0.8, P.s1 - 0.5]) {
      for (const side of [1, -1]) {
        const wh = cyl(0.45, 0.45, 0.32, mat(0x222222), 20);
        wh.rotation.x = Math.PI / 2;
        const g = new THREE.Group();
        g.add(wh);
        place(g, ss, side * (hw + 0.1), -0.5);
      }
    }
    // 車底
    const under = box(P.len + EXT1, 0.5, hw * 2 + 0.24, mat(0x4a525a));
    place(under, (P.s0 + s1) / 2, 0, -0.27);
    under.castShadow = false;
    // 車身側面的字
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.8), mat(0xffffff, { map: labelTex('truck', 'MOVING', '#ffffff', '#ff6b35', 384, 128, 'italic 900 84px "Arial Black", sans-serif'), transparent: true }));
    const lp = W(P.s0 + 2, -(hw + 0.13));
    logo.position.set(lp.x, y + 1.3, lp.z);
    logo.rotation.y = yawAt(P.s0 + 2) + Math.PI;
    root.add(logo);
  });

  /* ---- 機關 ---- */
  const hazard = mat(0xffffff, { map: stripeTex(), roughness: 0.6 });
  for (const f of lv.feats) {
    const P = f.piece;
    const hw = HALF_W[P.th] || 1.5;
    const g0 = lv.gLin(f.s);
    const grp = new THREE.Group();
    const info = { f, obj: grp, update: null };
    if (f.k === 'beam') {
      const y = f.clear;
      if (f.skin === 'pipe') {
        for (let k = 0; k < 2; k++) {
          const p = cyl(0.09, 0.09, hw * 2 + 0.1, mat(k ? 0x8c9aa6 : 0xb5651d, { metalness: 0.5, roughness: 0.4 }));
          p.rotation.x = Math.PI / 2;
          p.position.set(-0.12 + k * 0.24, y + 0.09 + k * 0.05, 0);
          grp.add(p);
        }
        const band = box(0.06, 0.05, hw * 2, hazard, 0, y + 0.02, 0);
        grp.add(band);
        grp.add(box(0.12, 3, 0.12, mat(0x8c9aa6), 0, y + 1.5, hw - 0.1));
        grp.add(box(0.12, 3, 0.12, mat(0x8c9aa6), 0, y + 1.5, -hw + 0.1));
      } else if (f.skin === 'awning') {
        const board = box(0.12, 0.7, 2.6, mat(0xffffff, { map: labelTex('shop', 'BAKERY', '#e63946', '#fff', 512, 128, 'italic 900 80px "Arial Black", sans-serif') }), 0, y + 0.35, 0);
        grp.add(board);
        grp.add(box(0.13, 0.06, 2.6, hazard, 0, y + 0.03, 0));
        for (const z of [1.25, -1.25]) grp.add(box(0.1, y, 0.1, mat(0x555555), 0, y / 2, z));
      } else {
        // 吊櫃
        grp.add(box(0.45, 0.4, hw * 2, mat(0xd9b38c, { roughness: 0.6 }), 0, y + 0.2, 0));
        grp.add(box(0.46, 0.05, hw * 2, hazard, 0, y + 0.025, 0));
        for (let k = 0; k < 4; k++) {
          const jar = cyl(0.06, 0.06, 0.16, mat([0xe76f51, 0x2a9d8f, 0xe9c46a, 0x264653][k]));
          jar.position.set(0, y + 0.48, -hw + 0.4 + k * ((hw * 2 - 0.8) / 3));
          grp.add(jar);
        }
      }
    } else if (f.k === 'door') {
      const y = f.clear;
      const top = f.skin === 'truck' ? 2.3 : 2.6;
      const fm = f.skin === 'truck' ? mat(0x9aa4ad, { metalness: 0.5, roughness: 0.4 }) : mat(0xffffff, { roughness: 0.5 });
      const opening = f.skin === 'truck' ? hw - 0.02 : Math.min(1.32, hw - 0.12);
      grp.add(box(0.2, 0.12, opening * 2 + 0.2, fm, 0, y + 0.06, 0));
      grp.add(box(0.21, 0.04, opening * 2, hazard, 0, y + 0.02, 0));
      for (const z of [opening + 0.05, -opening - 0.05]) grp.add(box(0.2, y, 0.1, fm, 0, y / 2, z));
      if (f.skin !== 'truck') {
        for (const side of [1, -1]) {
          const ww = hw - opening - 0.1;
          if (ww > 0.02) grp.add(occlude(box(0.16, y, ww, getWall(P.th), 0, y / 2, side * (opening + 0.1 + ww / 2))));
        }
      }
    } else if (f.k === 'rail') {
      if (f.skin === 'barrier') {
        for (const z of [-0.55, 0.55]) {
          const leg = box(0.06, f.h, 0.06, mat(0xdddddd), 0, f.h / 2, z);
          grp.add(leg);
        }
        grp.add(box(0.06, 0.22, 1.3, hazard, 0, f.h - 0.11, 0));
        grp.add(box(0.06, 0.18, 1.3, hazard, 0, f.h - 0.5, 0));
        const light = sphere(0.06, mat(0xff6a00, { emissive: 0xff6a00, emissiveIntensity: 1 }), 8);
        light.position.set(0, f.h + 0.06, 0.5);
        grp.add(light);
        anims.push((t) => (light.material.emissiveIntensity = Math.sin(t * 6) > 0 ? 1.4 : 0.2));
      } else {
        // 玩具箱＋疊起來的積木＋泰迪熊（寬度控制在 ±0.42，旁邊的工人走得過去）
        const cols = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93];
        const chestH = 0.5;
        grp.add(box(f.len, chestH, 0.8, mat(0x2f80c9, { roughness: 0.6 }), 0, chestH / 2, 0));
        grp.add(box(f.len + 0.02, 0.06, 0.82, mat(0xffca3a, { roughness: 0.5 }), 0, chestH - 0.05, 0));
        grp.add(box(f.len + 0.02, 0.06, 0.82, mat(0xffca3a, { roughness: 0.5 }), 0, 0.08, 0));
        const star = new THREE.Mesh(new THREE.CircleGeometry(0.11, 5), mat(0xffffff, { roughness: 0.5 }));
        star.position.set(-f.len / 2 - 0.012, chestH / 2, 0);
        star.rotation.y = -Math.PI / 2;
        grp.add(star);
        // 掀開的蓋子
        const lid = box(0.04, 0.42, 0.8, mat(0x2f80c9, { roughness: 0.6 }), f.len / 2 + 0.02, chestH + 0.19, 0);
        lid.rotation.z = -0.25;
        grp.add(lid);
        // 積木：下排 3 個、上排 2 個
        const rows = [
          [0.25, [-0.26, 0, 0.26]],
          [0.22, [-0.13, 0.13]],
        ];
        let yb = chestH;
        rows.forEach(([sz, zs], ri) => {
          zs.forEach((z, k) => {
            const bk = box(sz, sz, sz, mat(cols[(ri * 3 + k) % cols.length], { roughness: 0.45 }), (rng() - 0.5) * 0.08, yb + sz / 2, z);
            bk.rotation.y = (rng() - 0.5) * 0.5;
            grp.add(bk);
          });
          yb += sz;
        });
        // 泰迪熊坐在最上面，頭頂剛好是障礙的高度
        const bear = new THREE.Group();
        const fur = mat(0xb07a46, { roughness: 1 });
        const body = sphere(0.12, fur, 12);
        body.scale.y = 1.2;
        bear.add(body);
        const head = sphere(0.09, fur, 12);
        head.position.y = 0.19;
        bear.add(head);
        const muzzle = sphere(0.04, mat(0xe8c49a, { roughness: 1 }), 8);
        muzzle.position.set(-0.075, 0.17, 0);
        bear.add(muzzle);
        for (const z of [-0.06, 0.06]) {
          const ear = sphere(0.035, fur, 8);
          ear.position.set(0, 0.27, z);
          bear.add(ear);
          const eye = sphere(0.012, mat(0x1b1b22), 6);
          eye.position.set(-0.075, 0.215, z * 0.55);
          bear.add(eye);
        }
        const bsc = clamp((f.h - yb) / 0.45, 0.3, 1);
        bear.scale.setScalar(bsc);
        bear.position.y = yb + 0.144 * bsc;
        bear.rotation.y = 0.3;
        grp.add(bear);
      }
    } else if (f.k === 'vac') {
      const mover = new THREE.Group();
      if (f.skin === 'dog') {
        const fur = mat(0xc68642, { roughness: 1 });
        const body = sphere(0.16, fur, 12);
        body.scale.set(1.7, 0.9, 0.9);
        body.position.y = 0.32;
        mover.add(body);
        const head = sphere(0.11, fur, 12);
        head.position.set(0.28, 0.45, 0);
        mover.add(head);
        const snout = sphere(0.05, mat(0x3b2416), 8);
        snout.position.set(0.39, 0.43, 0);
        mover.add(snout);
        for (const z of [-0.07, 0.07]) {
          const ear = sphere(0.05, mat(0x8a5a2b), 8);
          ear.scale.set(0.6, 1.3, 0.6);
          ear.position.set(0.24, 0.52, z);
          mover.add(ear);
        }
        const legs = [];
        for (const [x, z] of [[0.16, 0.08], [0.16, -0.08], [-0.16, 0.08], [-0.16, -0.08]]) {
          const lg = cyl(0.03, 0.03, 0.26, fur, 8);
          lg.position.set(x, 0.13, z);
          mover.add(lg);
          legs.push(lg);
        }
        const tail = cyl(0.02, 0.015, 0.2, fur, 6);
        tail.position.set(-0.3, 0.42, 0);
        tail.rotation.z = 0.9;
        mover.add(tail);
        info.legs = legs;
        info.tail = tail;
      } else {
        const disc = cyl(0.2, 0.2, 0.08, mat(0x2b2d42, { roughness: 0.35, metalness: 0.3 }), 24);
        disc.position.y = 0.05;
        mover.add(disc);
        const top = cyl(0.12, 0.12, 0.02, mat(0x8d99ae, { roughness: 0.3 }), 20);
        top.position.y = 0.1;
        mover.add(top);
        const led = sphere(0.025, mat(0x00ff99, { emissive: 0x00ff99, emissiveIntensity: 1.5 }), 8);
        led.position.set(0.12, 0.1, 0);
        mover.add(led);
        info.led = led;
      }
      grp.add(mover);
      info.mover = mover;
      // 地上的警示線
      const line = box(0.08, 0.01, hw * 2 - 0.1, hazard, 0, 0.005, 0);
      line.castShadow = false;
      grp.add(line);
    } else if (f.k === 'bumpy') {
      const gm = mat(0xffffff, { map: noiseTex('gravel', '#8d8173', 0.4, 5000), roughness: 1 });
      strip(f.s, f.s + f.len, 1.95, -1.95, (s) => lv.gStep(s) + 0.01, gm, { uScale: 0.6, vScale: 0.6 });
      const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.05, 0), mat(0x9b9186, { roughness: 1 }), 120);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      for (let i = 0; i < 120; i++) {
        const s = f.s + rng() * f.len, v = (rng() * 2 - 1) * 1.9;
        const p = W(s, v);
        q.setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3));
        const k = 0.5 + rng() * 1.2;
        sc.set(k, k * 0.6, k);
        m4.compose(new THREE.Vector3(p.x, lv.gStep(s) + 0.02, p.z), q, sc);
        rocks.setMatrixAt(i, m4);
      }
      rocks.castShadow = true;
      root.add(rocks);
      continue;
    }
    const p = W(f.s, 0);
    grp.position.set(p.x, g0, p.z);
    grp.rotation.y = yawAt(f.s);
    root.add(grp);
    featObjs.push(info);
  }

  /* ---- 終點 ---- */
  {
    const s = lv.total - 0.15;
    const P = lv.pieceAt(s);
    const hw = Math.min(HALF_W[P.th] || 1.5, 1.6);
    const goal = new THREE.Group();
    const mat2 = mat(0xffffff, { map: canvasTex('checker', 64, 16, (g) => {
      for (let i = 0; i < 16; i++) for (let k = 0; k < 4; k++) {
        g.fillStyle = (i + k) % 2 ? '#111' : '#fff';
        g.fillRect(i * 4, k * 4, 4, 4);
      }
    }) });
    const line = box(0.3, 0.012, hw * 2 - 0.1, mat2, 0, 0.006, 0);
    line.castShadow = false;
    goal.add(line);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), mat(0xffffff, { map: labelTex('goal', 'GOAL', '#ffcf1f', '#1b1b1b', 256, 64, 'italic 900 46px "Arial Black", sans-serif'), side: THREE.DoubleSide }));
    banner.position.set(0, 2.45, 0);
    banner.rotation.y = -Math.PI / 2;
    goal.add(banner);
    place(goal, s, 0, 0);
  }
  // 終點後面的牆（室內）
  {
    const P = lv.pieces[lv.pieces.length - 1];
    if (P.th !== 'street' && P.th !== 'truck') {
      const hw = HALF_W[P.th];
      const s = P.s1 + EXT1;
      const end = new THREE.Group();
      end.add(occlude(box(0.15, 3.4, hw * 2 + 0.1, getWall(P.th), 0, 1.1, 0)));
      // 出口的門：外面亮亮的
      end.add(box(0.16, 2.1, 1.1, mat(0xfff4d6, { emissive: 0xfff0c0, emissiveIntensity: 0.9 }), -0.01, 1.05, 0));
      place(end, s, 0, 0);
    }
  }

  /* ---- 擋住鏡頭的牆：從鏡頭往木板、工人拉線，打到的變半透明 ---- */
  const ray = new THREE.Raycaster();
  const rayDir = new THREE.Vector3();
  function updateOcclusion(cam, targets, dt) {
    for (const o of occ) o.userData.hit = false;
    for (const tp of targets) {
      rayDir.subVectors(tp, cam);
      const dist = rayDir.length();
      if (dist < 0.5) continue;
      ray.set(cam, rayDir.divideScalar(dist));
      ray.far = dist - 0.3;
      for (const h of ray.intersectObjects(occ, false)) h.object.userData.hit = true;
    }
    const k = Math.min(1, dt * 7);
    for (const o of occ) {
      const want = o.userData.hit ? 0.16 : 1;
      const a0 = o.userData.alpha;
      if (a0 === want) continue;
      let a = a0 + (want - a0) * k;
      if (Math.abs(a - want) < 0.01) a = want;
      o.userData.alpha = a;
      const m = o.material;
      const fade = a < 1;
      if (m.transparent !== fade) {
        m.transparent = fade;
        m.depthWrite = !fade;
        m.needsUpdate = true;
      }
      m.opacity = a;
    }
  }

  function update(t, dt, sim, cam, targets) {
    for (const a of anims) a(t, dt, sim);
    if (cam) {
      for (const o of decor) {
        const dx = o.position.x - cam.x, dz = o.position.z - cam.z;
        o.visible = dx * dx + dz * dz > 3.2 * 3.2 || Math.abs(o.position.y - cam.y) > 4;
      }
      if (targets) updateOcclusion(cam, targets, dt);
    }
    if (!sim) return;
    for (const info of featObjs) {
      if (info.f.k !== 'vac') continue;
      const vc = sim.S.vacs.find((x) => x.f === info.f);
      if (!vc) continue;
      info.mover.position.z = -vc.x;
      const moving = vc.wait <= 0;
      info.mover.rotation.y = vc.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      if (info.legs) {
        info.legs.forEach((lg, i) => (lg.rotation.z = moving ? Math.sin(t * 18 + (i % 2) * Math.PI) * 0.6 : 0));
        info.tail.rotation.x = Math.sin(t * 14) * 0.5;
        info.mover.position.y = moving ? Math.abs(Math.sin(t * 18)) * 0.04 : 0;
      } else if (info.led) {
        info.led.material.emissiveIntensity = Math.sin(t * 8) > 0 ? 1.8 : 0.3;
        if (!moving) info.mover.rotation.y = t * 3;
      }
    }
  }

  return { root, update, featObjs, decor };
}

/* ------------------------------------------------------------------ */
/* 木板                                                                 */
/* ------------------------------------------------------------------ */
export function buildBoard() {
  const { L, W, T } = BOARD;
  const g = new THREE.Group();
  const wood = mat(0xffffff, { map: canvasTex('plank', 256, 128, (c, w, h) => {
    const r = seeded(99);
    c.fillStyle = '#d9a86c';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      c.strokeStyle = `rgba(120,70,30,${0.08 + r() * 0.12})`;
      c.beginPath();
      const y = r() * h;
      c.moveTo(0, y);
      c.bezierCurveTo(w * 0.3, y + r() * 6 - 3, w * 0.7, y + r() * 6 - 3, w, y);
      c.stroke();
    }
    c.fillStyle = 'rgba(80,40,10,0.5)';
    for (let k = 1; k < 4; k++) c.fillRect(0, (k * h) / 4, w, 2);
    c.fillStyle = 'rgba(70,40,20,0.7)';
    for (const [x, y] of [[10, 10], [w - 14, 10], [10, h - 14], [w - 14, h - 14], [w / 2, 10], [w / 2, h - 14]]) {
      c.beginPath();
      c.arc(x, y, 3, 0, TAU);
      c.fill();
    }
  }), roughness: 0.7 });
  const top = box(L, T, W, wood);
  g.add(top);
  // 底下的兩條橫木
  for (const x of [-0.7, 0.7]) g.add(box(0.1, 0.06, W - 0.1, mat(0x8b5a2b), x, -T / 2 - 0.03, 0));
  // 邊框
  const trim = mat(0x8b5a2b, { roughness: 0.6 });
  g.add(box(L, 0.02, 0.03, trim, 0, T / 2 + 0.005, W / 2 - 0.015));
  g.add(box(L, 0.02, 0.03, trim, 0, T / 2 + 0.005, -W / 2 + 0.015));
  return g;
}

/* ------------------------------------------------------------------ */
/* 搬家工人                                                             */
/*   關節式的人：骨盆朝走路方向，上半身會轉向抓的地方；                      */
/*   手、腳都用兩節的 IK（手肘、膝蓋會彎），手托在木板底下不會插進板子裡        */
/* ------------------------------------------------------------------ */
const UP = new THREE.Vector3(0, 1, 0);
const LEG1 = 0.4, LEG2 = 0.4, ANKLE = 0.07; // 大腿、小腿、腳踝離地
const ARM1 = 0.3, ARM2 = 0.33; // 上臂、前臂（到手套中心）
const HIP_Y = 0.86; // 站直時骨盆的高度
export const MOVER_H = 1.76; // 帽子頂端的高度

function capsule(r, len, m, seg = 12) {
  const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, seg), m);
  c.castShadow = true;
  return c;
}
// 兩節的 IK：根 a、目標 t、兩段長、關節要往 pole 的方向彎 → 關節位置寫進 out
const _ikD = new THREE.Vector3(), _ikN = new THREE.Vector3();
function solveIK(a, t, l1, l2, pole, out) {
  const dir = _ikD.subVectors(t, a);
  let d = dir.length();
  if (d < 1e-5) {
    dir.set(0, -1, 0);
    d = 1e-5;
  } else dir.divideScalar(d);
  // 搆不到就把手臂伸直（稍微拉長一點），手才會一直抓著
  const k = Math.max(1, d / ((l1 + l2) * 0.999));
  const L1 = l1 * k, L2 = l2 * k;
  const dd = Math.max(d, Math.abs(L1 - L2) + 1e-3);
  const cosA = clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1);
  const n = _ikN.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
  n.normalize();
  return out.copy(a).addScaledVector(dir, L1 * cosA).addScaledVector(n, L1 * Math.sqrt(1 - cosA * cosA));
}
// 把一節手腳（Y 軸方向的膠囊）擺在 a、b 兩點之間
const _lv = new THREE.Vector3();
function setLimb(mesh, a, b, len) {
  _lv.subVectors(b, a);
  const d = Math.max(1e-4, _lv.length());
  mesh.position.copy(a).addScaledVector(_lv, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, _lv.divideScalar(d));
  mesh.scale.y = d / len;
}

export function buildMover(hex) {
  const col = new THREE.Color(hex);
  const M = {
    shirt: mat(col, { roughness: 0.6 }),
    cap: mat(col.clone().multiplyScalar(0.62), { roughness: 0.5 }),
    denim: mat(0x3a5a86, { roughness: 0.85 }),
    skin: mat(0xf3c7a0, { roughness: 0.65 }),
    glove: mat(0xf2cf63, { roughness: 0.85 }),
    boot: mat(0x6b4329, { roughness: 0.7 }),
    sole: mat(0x2a2320, { roughness: 0.9 }),
    eye: mat(0x1b1b22, { roughness: 0.25 }),
    white: mat(0xffffff, { roughness: 0.3 }),
    cheek: mat(0xf2a08f, { roughness: 0.8 }),
    metal: mat(0xe8c15a, { roughness: 0.35, metalness: 0.6 }),
  };
  const g = new THREE.Group();
  const hips = new THREE.Group();
  g.add(hips);
  // 骨盆（吊帶褲）
  const pelvis = sphere(0.16, M.denim, 16);
  pelvis.scale.set(0.92, 0.75, 1.12);
  hips.add(pelvis);
  // 上半身：先轉（Y）再彎腰（Z）
  const spine = new THREE.Group();
  spine.rotation.order = 'YZX';
  spine.position.y = 0.04;
  hips.add(spine);
  const chest = capsule(0.16, 0.22, M.shirt, 16);
  chest.position.y = 0.26;
  chest.scale.set(0.86, 1, 1.1);
  spine.add(chest);
  const waist = capsule(0.165, 0.05, M.denim, 16);
  waist.position.y = 0.07;
  waist.scale.set(0.92, 1, 1.12);
  spine.add(waist);
  // 胸前的吊帶褲口袋、扣子
  const bib = box(0.04, 0.2, 0.2, M.denim, 0.122, 0.2, 0);
  spine.add(bib);
  for (const z of [-0.075, 0.075]) {
    const bt = sphere(0.018, M.metal, 8);
    bt.position.set(0.142, 0.285, z);
    spine.add(bt);
  }
  // 肩膀
  const shoulder = [];
  for (const z of [0.19, -0.19]) {
    const a = new THREE.Object3D();
    a.position.set(0, 0.4, z);
    spine.add(a);
    shoulder.push(a);
    const pad = sphere(0.075, M.shirt, 12);
    pad.position.copy(a.position);
    spine.add(pad);
  }
  // 脖子、頭
  const neck = cyl(0.05, 0.056, 0.12, M.skin, 10);
  neck.position.y = 0.56;
  spine.add(neck);
  const headG = new THREE.Group();
  headG.position.y = 0.7;
  spine.add(headG);
  headG.add(sphere(0.135, M.skin, 20));
  for (const z of [-1, 1]) {
    const ear = sphere(0.034, M.skin, 8);
    ear.scale.set(0.6, 1, 0.5);
    ear.position.set(-0.005, -0.005, z * 0.132);
    headG.add(ear);
    const eye = sphere(0.02, M.eye, 10);
    eye.scale.set(0.6, 1.25, 1);
    eye.position.set(0.118, 0.028, z * 0.048);
    headG.add(eye);
    const hl = sphere(0.0065, M.white, 6);
    hl.position.set(0.13, 0.038, z * 0.045);
    headG.add(hl);
    const ck = sphere(0.026, M.cheek, 8);
    ck.scale.set(0.35, 0.65, 1);
    ck.position.set(0.112, -0.03, z * 0.082);
    headG.add(ck);
  }
  const nose = sphere(0.028, M.skin, 10);
  nose.position.set(0.134, -0.012, 0);
  headG.add(nose);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0065, 6, 14, Math.PI), M.eye);
  smile.position.set(0.127, -0.048, 0);
  smile.rotation.set(0, Math.PI / 2, Math.PI);
  headG.add(smile);
  // 鴨舌帽
  const capTop = new THREE.Mesh(new THREE.SphereGeometry(0.143, 20, 10, 0, TAU, 0, Math.PI / 2), M.cap);
  capTop.position.y = 0.012;
  capTop.castShadow = true;
  headG.add(capTop);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.016, 20, 1, false, 0, Math.PI), M.cap);
  brim.position.set(0.06, 0.02, 0);
  brim.rotation.z = -0.12;
  brim.castShadow = true;
  headG.add(brim);
  const knob = sphere(0.02, M.cap, 8);
  knob.position.y = 0.155;
  headG.add(knob);
  const top = new THREE.Object3D(); // 名牌放在這上面
  top.position.y = 0.42;
  headG.add(top);

  // 腳：大腿、小腿、靴子（在 g 的座標裡每格重新擺）
  const legs = [0, 1].map(() => {
    const thigh = capsule(0.072, LEG1, M.denim);
    const shin = capsule(0.062, LEG2, M.denim);
    const boot = new THREE.Group();
    const b = capsule(0.062, 0.11, M.boot);
    b.rotation.z = Math.PI / 2;
    b.scale.set(1, 1, 1.05);
    b.position.set(0.0, 0.0, 0);
    boot.add(b);
    const sole = box(0.25, 0.025, 0.125, M.sole, 0, -0.045, 0);
    boot.add(sole);
    boot.scale.y = 0.8;
    g.add(thigh, shin, boot);
    return { thigh, shin, boot };
  });
  // 手：上臂（袖子）、前臂、手套
  const arms = [0, 1].map(() => {
    const upper = capsule(0.056, ARM1, M.shirt);
    const fore = capsule(0.046, ARM2 - 0.06, M.skin);
    const hand = new THREE.Group();
    const mitt = sphere(0.056, M.glove, 12);
    mitt.scale.set(1.2, 0.66, 1);
    hand.add(mitt);
    const thumb = sphere(0.024, M.glove, 8);
    thumb.position.set(0.0, 0.02, 0.05);
    hand.add(thumb);
    hand.traverse((o) => (o.castShadow = true));
    g.add(upper, fore, hand);
    return { upper, fore, hand, thumb };
  });

  const V = () => new THREE.Vector3();
  const sh = [V(), V()], elbow = V(), wrist = V(), pole = V(), hipJ = V(), ankle = V(), knee = V(), mid = V();
  let sCrouch = 0, sDuck = 0, sTwist = 0, first = true;

  return {
    obj: g,
    top,
    /*
     * o.hands   兩隻手要抓的位置（g 的本地座標）
     * o.ground  (dx) => 往前 dx 那裡的地面高度（g 的本地座標）
     * o.ph      走路相位；o.walk 走路的幅度 0~1
     * o.duck    頭要壓低多少（公尺，過低的橫樑）
     * o.dt      這格的時間
     */
    pose(o) {
      const dt = first ? 1 : Math.min(0.1, o.dt);
      first = false;
      const { hands, walk, ph } = o;
      // 腳步
      const fx = [Math.sin(ph) * 0.19 * walk, -Math.sin(ph) * 0.19 * walk];
      const lift = [Math.max(0, Math.cos(ph)) * 0.1 * walk, Math.max(0, -Math.cos(ph)) * 0.1 * walk];
      const gy = [o.ground(fx[0] + 0.03), o.ground(fx[1] + 0.03)];
      // 手太低 → 蹲下；頭頂有東西 → 先彎膝蓋，不夠再彎腰
      const handLow = Math.min(hands[0].y, hands[1].y);
      sCrouch += (clamp(0.9 - handLow, 0, 0.45) - sCrouch) * Math.min(1, dt * 10);
      sDuck += ((o.duck || 0) - sDuck) * Math.min(1, dt * 8);
      const legDuck = Math.min(sDuck, 0.3);
      const bend = Math.acos(clamp(1 - (sDuck - legDuck) / 0.75, Math.cos(1.0), 1));
      const drop = Math.max(sCrouch, legDuck);
      const gMin = Math.min(gy[0], gy[1]);
      const bob = walk * 0.03 * (1 - Math.abs(Math.cos(ph)));
      let hy = (gy[0] + gy[1]) / 2 + HIP_Y - drop - bob;
      hy = Math.min(hy, gMin + ANKLE + 0.05 + (LEG1 + LEG2) * 0.985);
      const lean = bend + sCrouch * 0.45 + walk * 0.06;
      hips.position.set(-Math.sin(lean) * 0.1, hy, 0);
      hips.rotation.set(0, Math.sin(ph) * 0.12 * walk, 0);
      // 上半身轉向兩隻手中間（在身後的話就不轉：像抬擔架）
      mid.addVectors(hands[0], hands[1]).multiplyScalar(0.5);
      const tw = mid.x > -0.12 ? clamp(Math.atan2(-mid.z, Math.max(0.1, mid.x)), -1.15, 1.15) : 0;
      sTwist += (tw - sTwist) * Math.min(1, dt * 6);
      spine.rotation.set(0, sTwist - hips.rotation.y, -lean);
      headG.rotation.set(0, -sTwist * 0.45, lean * 0.55);
      hips.updateMatrix();
      spine.updateMatrix();
      for (let k = 0; k < 2; k++) sh[k].copy(shoulder[k].position).applyMatrix4(spine.matrix).applyMatrix4(hips.matrix);
      // 哪隻手抓哪裡：總距離短的那種配法
      const swap = sh[0].distanceToSquared(hands[0]) + sh[1].distanceToSquared(hands[1]) > sh[0].distanceToSquared(hands[1]) + sh[1].distanceToSquared(hands[0]);
      for (let k = 0; k < 2; k++) {
        const side = k ? -1 : 1;
        const H = hands[swap ? 1 - k : k];
        const A = arms[k];
        // 手肘往外、往下彎
        pole.set(-0.7, -1, side * 0.5).transformDirection(spine.matrix).transformDirection(hips.matrix);
        solveIK(sh[k], H, ARM1, ARM2, pole, elbow);
        wrist.subVectors(H, elbow).normalize().multiplyScalar(-0.06).add(H);
        setLimb(A.upper, sh[k], elbow, ARM1);
        setLimb(A.fore, elbow, wrist, ARM2 - 0.06);
        // 手套平平的托在板子底下，朝前臂的方向
        A.hand.position.copy(H);
        A.hand.rotation.set(0, Math.atan2(-(H.z - elbow.z), H.x - elbow.x), 0);
        A.thumb.position.z = -0.05 * side;
      }
      // 腳：膝蓋往前彎
      for (let k = 0; k < 2; k++) {
        const side = k ? -1 : 1;
        const Lg = legs[k];
        hipJ.set(0, -0.05, side * 0.095).applyMatrix4(hips.matrix);
        ankle.set(fx[k], gy[k] + lift[k] + ANKLE, side * 0.11);
        pole.set(1, 0, side * 0.2).transformDirection(hips.matrix);
        solveIK(hipJ, ankle, LEG1, LEG2, pole, knee);
        setLimb(Lg.thigh, hipJ, knee, LEG1);
        setLimb(Lg.shin, knee, ankle, LEG2);
        Lg.boot.position.set(fx[k] + 0.04, gy[k] + lift[k] + 0.05, side * 0.11);
        Lg.boot.rotation.set(0, hips.rotation.y * 0.5, lift[k] * 2.2);
      }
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
  if (k === 'box' || k === 'heavy') {
    // 邊長 ≈ 碰撞直徑 / √2：箱子怎麼轉都不會插進旁邊的貨物
    const s = k === 'heavy' ? 0.29 : 0.28, h = k === 'heavy' ? 0.3 : 0.26;
    const cb = mat(k === 'heavy' ? 0xa97142 : 0xc89a5e, { roughness: 0.9 });
    inner.add(box(s, h, s, cb, 0, h / 2, 0));
    inner.add(box(s + 0.004, 0.006, 0.07, mat(0xd9c9a0, { roughness: 0.4 }), 0, h + 0.001, 0));
    const lab = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.09),
      mat(0xffffff, { map: labelTex(k, k === 'heavy' ? 'BOOKS' : '↑ ↑', k === 'heavy' ? '#fff3d6' : '#f4e4c1', '#7a3e12', 128, 64, 'bold 34px Arial') })
    );
    lab.position.set(s / 2 + 0.002, h / 2, 0);
    lab.rotation.y = Math.PI / 2;
    inner.add(lab);
    // 上蓋的折線
    for (const x of [-s / 4, s / 4]) inner.add(box(0.004, 0.003, s - 0.01, mat(0x9c7444, { roughness: 1 }), x, h + 0.0015, 0));
  } else if (k === 'ball') {
    const b = sphere(0.15, mat(0xffffff, { map: canvasTex('ball', 128, 64, (c) => {
      const cols = ['#ffffff', '#ff4d6d', '#ffffff', '#3fa9ff', '#ffffff', '#ffc83d'];
      cols.forEach((cl, i) => {
        c.fillStyle = cl;
        c.fillRect((i * 128) / 6, 0, 128 / 6 + 1, 64);
      });
    }), roughness: 0.4 }), 20);
    b.position.y = 0.15;
    inner.add(b);
    parts.ball = b;
  } else if (k === 'plant') {
    parts.lie = 0.13;
    const pot = cyl(0.13, 0.1, 0.22, mat(0xc0643b), 16);
    pot.position.y = 0.11;
    inner.add(pot);
    const soil = cyl(0.12, 0.12, 0.02, mat(0x4a3222), 16);
    soil.position.y = 0.21;
    inner.add(soil);
    for (let i = 0; i < 7; i++) {
      const lf = sphere(0.09, mat(i % 2 ? 0x3e8e41 : 0x5bb35f, { roughness: 0.8 }), 8);
      lf.scale.set(0.55, 1.9, 0.55);
      const a = (i / 7) * TAU;
      lf.position.set(Math.cos(a) * 0.06, 0.38 + (i % 3) * 0.05, Math.sin(a) * 0.06);
      lf.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      inner.add(lf);
    }
  } else if (k === 'lamp') {
    parts.lie = 0.14;
    const base = cyl(0.13, 0.14, 0.03, mat(0x333333, { metalness: 0.5, roughness: 0.4 }), 18);
    base.position.y = 0.015;
    inner.add(base);
    const pole = cyl(0.015, 0.015, 0.68, mat(0x333333, { metalness: 0.6, roughness: 0.3 }), 8);
    pole.position.y = 0.37;
    inner.add(pole);
    const shade = cyl(0.075, 0.14, 0.22, mat(0xfff1c1, { emissive: 0xffd77a, emissiveIntensity: 0.6, side: THREE.DoubleSide }), 18);
    shade.position.y = 0.79;
    inner.add(shade);
    parts.shade = shade;
  } else if (k === 'vase') {
    parts.lie = 0.12;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const y = (i / 14) * 0.45;
      const r = 0.06 + Math.sin((i / 14) * Math.PI * 1.1) * 0.06 + (i > 11 ? (i - 11) * 0.012 : 0);
      pts.push(new THREE.Vector2(r, y));
    }
    const v = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat(0xffffff, { map: canvasTex('vase', 128, 64, (c) => {
      c.fillStyle = '#f4f7ff';
      c.fillRect(0, 0, 128, 64);
      c.strokeStyle = '#2756a8';
      c.lineWidth = 4;
      for (let x = 0; x < 128; x += 16) {
        c.beginPath();
        c.arc(x + 8, 32, 6, 0, TAU);
        c.stroke();
      }
      c.fillStyle = '#2756a8';
      c.fillRect(0, 8, 128, 4);
      c.fillRect(0, 52, 128, 4);
    }), roughness: 0.25, side: THREE.DoubleSide }));
    v.castShadow = true;
    inner.add(v);
  } else if (k === 'fish') {
    const glass = sphere(0.16, new THREE.MeshStandardMaterial({ color: 0xcfefff, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false }), 20);
    glass.position.y = 0.16;
    glass.castShadow = false;
    inner.add(glass);
    const water = sphere(0.145, new THREE.MeshStandardMaterial({ color: 0x3fa9ff, transparent: true, opacity: 0.55, roughness: 0.1 }), 18);
    water.position.y = 0.15;
    water.castShadow = false;
    inner.add(water);
    const fish = new THREE.Group();
    const fb = sphere(0.04, mat(0xff8c1a, { roughness: 0.4 }), 10);
    fb.scale.set(1.5, 1, 0.7);
    fish.add(fb);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 6), mat(0xff8c1a));
    tail.rotation.z = Math.PI / 2;
    tail.position.x = -0.07;
    fish.add(tail);
    fish.position.y = 0.15;
    inner.add(fish);
    parts.water = water;
    parts.fish = fish;
  } else if (k === 'plates') {
    const plates = [];
    for (let i = 0; i < 6; i++) {
      const p = cyl(0.15, 0.12, 0.018, mat(0xffffff, { roughness: 0.3 }), 24);
      p.position.y = 0.01 + i * 0.022;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.005, 6, 24), mat(0x3f7cc2));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.01;
      p.add(rim);
      inner.add(p);
      plates.push(p);
    }
    parts.plates = plates;
  } else if (k === 'cat') {
    const fur = mat(0xf2a541, { roughness: 0.9 });
    const cat = new THREE.Group();
    const body = sphere(0.1, fur, 14);
    body.scale.set(1.35, 0.95, 0.95); // 縮短一點，才塞得進碰撞圓（不會插進旁邊的貨物）
    body.position.y = 0.16;
    cat.add(body);
    const head = sphere(0.07, fur, 14);
    head.position.set(0.13, 0.235, 0);
    cat.add(head);
    for (const z of [-0.04, 0.04]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.05, 4), fur);
      ear.position.set(0.13, 0.31, z);
      cat.add(ear);
      const eye = sphere(0.012, mat(0x1f3d1f), 6);
      eye.position.set(0.193, 0.25, z * 0.8);
      cat.add(eye);
    }
    const tail = cyl(0.018, 0.012, 0.26, fur, 6);
    tail.position.set(-0.16, 0.25, 0);
    tail.rotation.z = 0.7;
    cat.add(tail);
    const legs = [];
    for (const [x, z] of [[0.075, 0.05], [0.075, -0.05], [-0.075, 0.05], [-0.075, -0.05]]) {
      const lg = cyl(0.022, 0.022, 0.1, fur, 6);
      lg.position.set(x, 0.05, z);
      cat.add(lg);
      legs.push(lg);
    }
    inner.add(cat);
    parts.cat = cat;
    parts.catLegs = legs;
    parts.catTail = tail;
  }
  return parts;
}

/* 平面上畫的路線箭頭等不需要；給 host 用的主題資訊 */
export function themeAt(lv, s) {
  return THEMES[lv.pieceAt(Math.max(0, Math.min(lv.total, s))).th] || THEMES.home;
}
