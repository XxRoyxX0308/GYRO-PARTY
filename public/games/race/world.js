/*
 * 3D 場景：賽道（路面、護欄、地形、橋墩、裝飾、門）與等待區
 */
import * as THREE from '../../vendor/three.module.min.js';
import { ARENA } from './tracks.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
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
// 平滑雜訊（給地形、草地顏色用）
function noise2(x, z) {
  return (
    Math.sin(x * 0.011 + Math.sin(z * 0.007) * 2) * 0.5 +
    Math.sin(z * 0.013 + Math.cos(x * 0.009) * 1.7) * 0.35 +
    Math.sin((x + z) * 0.031) * 0.15
  );
}

export const THEMES = {
  grass: {
    sky: 0x87ceff, fog: 0xcfeeff, fogNear: 260, fogFar: 1100,
    hemi: [0xe8f6ff, 0x557a3d, 1.25], sun: [0xfff2d8, 2.2],
    ground: ['#5fae4a', '#4f9c3e', '#7cc25c'], shoulder: '#9c8a5c', far: 0x5aa548,
    road: { base: '#41454d', line: '#f4f4f4', curb: ['#ffffff', '#e8283c'] },
    wall: ['#ffffff', '#e8283c'], skirt: 0x6b6f78, pillar: 0xb9bcc4,
  },
  desert: {
    sky: 0xffc98a, fog: 0xf6d9b2, fogNear: 240, fogFar: 1100,
    hemi: [0xfff1dc, 0x9b6a3c, 1.3], sun: [0xffe3b8, 2.3],
    ground: ['#e0a862', '#d39652', '#ecbd7d'], shoulder: '#b98a55', far: 0xd9a05c,
    road: { base: '#4b423b', line: '#ffd23f', curb: ['#ffffff', '#2a7fff'] },
    wall: ['#ffffff', '#2a7fff'], skirt: 0x7a6250, pillar: 0xc79a6a,
  },
  sky: {
    sky: 0x9cc8ff, fog: 0xe4eeff, fogNear: 300, fogFar: 1300,
    hemi: [0xffffff, 0x8f9ce0, 0.95], sun: [0xffffff, 1.35],
    road: { base: '#4636b8', line: '#ffffff', curb: ['#ffffff', '#ff3d7f'], tiles: true },
    wall: ['#ffffff', '#ff3d7f'], skirt: 0xb9a8ff, pillar: 0xffffff,
  },
};

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function lights(scene, th) {
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);
}

/* ------------------------------------------------------------------ */
/* 路面材質                                                              */
/* ------------------------------------------------------------------ */
function roadTexture(th) {
  const R = th.road;
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = R.base;
    g.fillRect(0, 0, w, h);
    const rnd = seeded(3);
    if (R.tiles) {
      // 天空跑道：格子磚
      g.strokeStyle = 'rgba(255,255,255,0.16)';
      g.lineWidth = 3;
      for (let y = 0; y <= h; y += 64) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      for (let x = 32; x < w; x += 48) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      for (let k = 0; k < 400; k++) {
        g.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`;
        g.fillRect(rnd() * w, rnd() * h, 3, 3);
      }
    } else {
      for (let k = 0; k < 2500; k++) {
        const v = rnd();
        g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.05 + rnd() * 0.08})` : `rgba(255,255,255,${0.03 + rnd() * 0.05})`;
        g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 2, 2 + rnd() * 2);
      }
    }
    // 路肩紅白條
    const cw = 10;
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = R.curb[(y / 64) % 2];
      g.fillRect(0, y, cw, 64);
      g.fillRect(w - cw, y, cw, 64);
    }
    // 白邊線
    g.fillStyle = R.line;
    g.fillRect(cw + 4, 0, 5, h);
    g.fillRect(w - cw - 9, 0, 5, h);
    // 中線虛線
    for (let y = 0; y < h; y += 128) g.fillRect(w / 2 - 3, y + 10, 6, 64);
  });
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

function checkerTexture() {
  return canvasTex(128, 32, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#fff';
      g.fillRect(x, y, s, s);
    }
  });
}

function textTexture(text, bg, fg, w = 512, h = 96) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.font = `900 ${h * 0.62}px "Arial Black", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fg;
    g.fillText(text, w / 2, h / 2 + 3);
  }, false);
}

/* ------------------------------------------------------------------ */
/* 沿賽道擠出的帶狀幾何（路面、護欄、側裙）                                   */
/* ------------------------------------------------------------------ */
// 取得第 i 點、橫向 lat 處的路面點（含傾斜）
function edgePt(T, i, lat, dy = 0) {
  const tb = Math.tan(T.bank[i]);
  return [T.px[i] + T.lx[i] * lat, T.py[i] - lat * tb + dy, T.pz[i] + T.lz[i] * lat];
}

/*
 * 沿著賽道做一條帶子：profile(i) 回傳兩個點 [a, b]，連續兩點之間組成四邊形
 * skip(i) 回傳 true 就不畫 i → i+1 那一格
 */
function ribbon(T, profile, skip, vScale, mat) {
  const pos = [], uv = [], idx = [];
  const n = T.n;
  const segs = T.closed ? n : n - 1;
  let vi = 0;
  let open = false;
  for (let k = 0; k <= segs; k++) {
    const i = k % n;
    const drawSeg = k < segs && !skip(i);
    const needVert = drawSeg || (k > 0 && open);
    if (!needVert) {
      open = false;
      continue;
    }
    const [a, b] = profile(i);
    const v = (k * T.ds) / vScale;
    pos.push(...a, ...b);
    uv.push(0, v, 1, v);
    if (open) idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1);
    vi += 2;
    open = drawSeg;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

/* ------------------------------------------------------------------ */
/* 地形高度（依賴賽道：路旁是土堤，遠處才是起伏的山丘）                          */
/* ------------------------------------------------------------------ */
function makeTerrain(T) {
  const CELL = 24;
  const hash = new Map();
  let minY = Infinity;
  for (let i = 0; i < T.n; i++) {
    const key = Math.floor(T.px[i] / CELL) + ',' + Math.floor(T.pz[i] / CELL);
    let a = hash.get(key);
    if (!a) hash.set(key, (a = []));
    a.push(i);
    minY = Math.min(minY, T.py[i]);
  }
  const R = 72;
  const BUCKET = 70;
  const nb = Math.ceil(T.n / BUCKET);
  const bd = new Float64Array(nb), bi = new Int32Array(nb);
  const baseY = minY - 2.5;
  // 回傳 { h, d }：d = 到賽道的水平距離
  function at(x, z) {
    bd.fill(Infinity);
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const rc = Math.ceil(R / CELL);
    let dmin = Infinity;
    for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) {
      const arr = hash.get(cx + a + ',' + (cz + b));
      if (!arr) continue;
      for (const i of arr) {
        const dx = T.px[i] - x, dz = T.pz[i] - z;
        const d = dx * dx + dz * dz;
        if (d > R * R) continue;
        const k = (i / BUCKET) | 0;
        if (d < bd[k]) {
          bd[k] = d;
          bi[k] = i;
        }
      }
    }
    // 相鄰的桶視為同一段路，每段取最近的點 → 取各段裡最低的土堤
    let best = Infinity;
    let k0 = 0;
    // 環狀賽道：從一個空桶開始繞，才不會把頭尾切成兩段
    if (T.closed) {
      k0 = -1;
      for (let k = 0; k < nb; k++) if (bd[k] === Infinity) {
        k0 = k;
        break;
      }
      if (k0 < 0) k0 = 0;
    }
    let runD = Infinity, runI = -1;
    const flush = () => {
      if (runI < 0) return;
      const i = runI;
      const d = Math.sqrt(runD);
      dmin = Math.min(dmin, d);
      const hw = T.w[i] / 2;
      const top = T.py[i] - 0.35 - hw * Math.abs(Math.tan(T.bank[i]));
      const v = top - Math.max(0, d - hw - 2.5) * 0.6;
      best = Math.min(best, v);
      runD = Infinity;
      runI = -1;
    };
    for (let q = 0; q < nb; q++) {
      const k = (k0 + q) % nb;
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
    const far = smooth(60, 220, dmin);
    const hills = (noise2(x, z) * 0.5 + 0.5) * 38 * far + noise2(x * 3.1, z * 2.7) * 2.5 * far;
    const base = baseY + hills;
    // 附近沒有路 → 只有起伏的地形
    return { h: best === Infinity ? base : Math.max(base, best), d: dmin };
  }
  return { at, baseY, minY };
}

/* ------------------------------------------------------------------ */
/* 建立賽道場景                                                           */
/* ------------------------------------------------------------------ */
export function buildTrackScene(T) {
  const th = THEMES[T.def.theme] || THEMES.grass;
  const scene = new THREE.Scene();
  lights(scene, th);
  const sky = T.def.theme === 'sky';
  const rnd = seeded(T.n * 7 + 11);

  // 路面
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(th), roughness: 0.85, metalness: 0.0 });
  const gapAt = (i) => !!(T.gap[i] || T.gap[T.idx(i + 1)]);
  const road = ribbon(T, (i) => [edgePt(T, i, T.w[i] / 2, 0.02), edgePt(T, i, -T.w[i] / 2, 0.02)], gapAt, 16, roadMat);
  scene.add(road);

  // 側裙（橋面厚度）與底面
  const skirtMat = new THREE.MeshStandardMaterial({ color: th.skirt, roughness: 0.8, side: THREE.DoubleSide });
  const depth = sky ? 2.6 : 1.2;
  for (const sg of [1, -1]) {
    scene.add(ribbon(T, (i) => [edgePt(T, i, (sg * T.w[i]) / 2, 0.02), edgePt(T, i, (sg * T.w[i]) / 2, -depth)], gapAt, 8, skirtMat));
  }
  if (sky) {
    scene.add(ribbon(T, (i) => [edgePt(T, i, -T.w[i] / 2, -depth), edgePt(T, i, T.w[i] / 2, -depth)], gapAt, 8, skirtMat));
    // 缺口前緣的黃黑警示面
    const warn = new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (g) => {
      for (let k = -2; k < 4; k++) {
        g.fillStyle = '#ffd23f';
        g.fillRect(0, 0, 64, 64);
      }
      g.fillStyle = '#222';
      for (let k = -64; k < 128; k += 24) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k + 12, 0);
        g.lineTo(k + 12 - 64, 64);
        g.lineTo(k - 64, 64);
        g.fill();
      }
    }), side: THREE.DoubleSide });
    for (let i = 1; i < T.n - 1; i++) {
      const edge = (!T.gap[i] && T.gap[i + 1]) || (T.gap[i - 1] && !T.gap[i]);
      if (!edge) continue;
      const hw = T.w[i] / 2;
      const a = edgePt(T, i, hw, 0.03), b = edgePt(T, i, -hw, 0.03);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, b[0], b[1] - depth, b[2], a[0], a[1] - depth, a[2]], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 4, 0, 4, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      scene.add(new THREE.Mesh(geo, warn));
    }
  }

  // 護欄
  const wallH = sky ? 0.75 : 1.05;
  const wallMat = new THREE.MeshStandardMaterial({ map: stripeTexture(th.wall), roughness: 0.6, side: THREE.DoubleSide });
  for (const sg of [1, -1]) {
    scene.add(ribbon(T, (i) => [edgePt(T, i, sg * (T.w[i] / 2 + 0.3), 0), edgePt(T, i, sg * (T.w[i] / 2 + 0.3), wallH)], gapAt, 6, wallMat));
    scene.add(ribbon(T, (i) => [edgePt(T, i, sg * (T.w[i] / 2 + 0.3), wallH), edgePt(T, i, sg * (T.w[i] / 2 + 0.55), wallH)], gapAt, 6, wallMat));
  }

  // 地形
  let terrain = null;
  if (!sky) {
    terrain = makeTerrain(T);
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (let i = 0; i < T.n; i++) {
      minx = Math.min(minx, T.px[i]);
      maxx = Math.max(maxx, T.px[i]);
      minz = Math.min(minz, T.pz[i]);
      maxz = Math.max(maxz, T.pz[i]);
    }
    const M = 230, cell = 6;
    minx -= M; maxx += M; minz -= M; maxz += M;
    const nx = Math.ceil((maxx - minx) / cell), nz = Math.ceil((maxz - minz) / cell);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    const col = new Float32Array((nx + 1) * (nz + 1) * 3);
    const cA = new THREE.Color(th.ground[0]), cB = new THREE.Color(th.ground[1]), cC = new THREE.Color(th.ground[2]);
    const cS = new THREE.Color(th.shoulder), tmp = new THREE.Color();
    let p = 0;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = minx + i * cell, z = minz + j * cell;
      // 邊緣往下沉，接到遠景地面
      const edge = Math.min(i, j, nx - i, nz - j);
      const r = terrain.at(x, z);
      let h = r.h;
      if (edge < 3) h = Math.min(h, terrain.baseY - 1 + edge);
      pos[p] = x;
      pos[p + 1] = h;
      pos[p + 2] = z;
      const nv = noise2(x * 2.3, z * 2.3) * 0.5 + 0.5;
      tmp.copy(cA).lerp(nv > 0.5 ? cC : cB, Math.abs(nv - 0.5) * 2);
      tmp.lerp(cS, 1 - smooth(T.def.width / 2 + 1, T.def.width / 2 + 7, r.d));
      col[p] = tmp.r;
      col[p + 1] = tmp.g;
      col[p + 2] = tmp.b;
      p += 3;
    }
    const idx = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
    // 遠景地面
    const far = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: th.far }));
    far.rotation.x = -Math.PI / 2;
    far.position.y = terrain.baseY - 1.2;
    scene.add(far);

    // 橋墩
    const pillarMat = new THREE.MeshStandardMaterial({ color: th.pillar, roughness: 0.7 });
    const pg = new THREE.BoxGeometry(1.6, 1, 1.6);
    for (let i = 0; i < T.n; i += 9) {
      const g = terrain.at(T.px[i], T.pz[i]).h;
      const top = T.py[i] - 1.1;
      if (top - g < 2.2) continue;
      for (const sg of [0.3, -0.3]) {
        const lat = sg * T.w[i];
        const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
        const m = new THREE.Mesh(pg, pillarMat);
        m.scale.y = top - g + 1;
        m.position.set(x, (top + g) / 2, z);
        scene.add(m);
      }
    }

    // 裝飾：樹 / 仙人掌 / 石頭
    decorate(scene, T, terrain, th, rnd, minx + 30, maxx - 30, minz + 30, maxz - 30);
    mountains(scene, th, rnd, (minx + maxx) / 2, (minz + maxz) / 2, Math.max(maxx - minx, maxz - minz) / 2 + 250, terrain.baseY);
  } else {
    skyDecor(scene, T, rnd);
  }

  // 彎道警示牌
  const chev = new THREE.MeshStandardMaterial({ map: canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#ffd23f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    for (const x of [18, 58, 98]) {
      g.beginPath();
      g.moveTo(x, 8);
      g.lineTo(x + 22, 32);
      g.lineTo(x, 56);
      g.lineTo(x - 12, 56);
      g.lineTo(x + 10, 32);
      g.lineTo(x - 12, 8);
      g.fill();
    }
  }, false), side: THREE.DoubleSide });
  const chevGeo = new THREE.PlaneGeometry(3.2, 1.6);
  for (let i = 0; i < T.n; i += 7) {
    const k = T.kap[i];
    if (Math.abs(k) < 1 / 48 || T.gap[i]) continue;
    const sg = k > 0 ? -1 : 1; // 外側
    const p = edgePt(T, i, sg * (T.w[i] / 2 + 1.4), 1.9);
    const m = new THREE.Mesh(chevGeo, chev);
    m.position.set(p[0], p[1], p[2]);
    // 面向來車
    m.lookAt(p[0] - T.tx[i], p[1], p[2] - T.tz[i]);
    if (k > 0) m.scale.x = -1;
    scene.add(m);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.9, 0.15), new THREE.MeshStandardMaterial({ color: 0x333333 }));
    post.position.set(p[0], p[1] - 0.95, p[2]);
    scene.add(post);
  }

  // 起點 / 終點 / 存檔點
  const gates = [];
  if (T.closed) gates.push(gate(scene, T, 0, 'START · FINISH', '#16161a', '#ffffff', true));
  else {
    gates.push(gate(scene, T, T.startS + 3, 'START', '#16161a', '#ffffff', true));
    T.cps.forEach((s, k) => gates.push(gate(scene, T, s, `CHECKPOINT ${k + 1}`, '#14b8c8', '#ffffff', false, true)));
    gates.push(gate(scene, T, T.finishS, 'FINISH', '#16161a', '#ffd23f', true));
    // 缺口前的「JUMP」地面標示
    const jumpTex = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = 'rgba(0,0,0,0)';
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
    for (let i = 2; i < T.n - 1; i++) {
      if (T.gap[i] || !T.gap[i + 1]) continue;
      const j = Math.max(0, i - 7);
      const a = edgePt(T, j, 3, 0.06), b = edgePt(T, j, -3, 0.06), c = edgePt(T, Math.max(0, j - 5), -3, 0.06), d = edgePt(T, Math.max(0, j - 5), 3, 0.06);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      scene.add(new THREE.Mesh(geo, jm));
    }
  }

  // 小地圖用的路線
  const mapPts = [];
  for (let i = 0; i < T.n; i += 2) mapPts.push({ x: T.px[i], z: T.pz[i], y: T.py[i], gap: !!T.gap[i] });

  return {
    scene,
    theme: th,
    gates,
    mapPts,
    ground(x, z) {
      return terrain ? terrain.at(x, z).h : -1e9;
    },
  };
}

/* 門：兩根柱子 + 橫幅 */
function gate(scene, T, s, text, bg, fg, checker, cp) {
  const i = T.indexAt(s);
  const hw = T.w[i] / 2 + 1.2;
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: cp ? 0x14b8c8 : 0x2a2a30, roughness: 0.5, metalness: 0.4 });
  const H = 7.5;
  const L = edgePt(T, i, hw, 0), R = edgePt(T, i, -hw, 0);
  for (const p of [L, R]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, H, 0.7), postMat);
    m.position.set(p[0], p[1] + H / 2, p[2]);
    g.add(m);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 2 + 0.7, 1.6, 0.4),
    [postMat, postMat, postMat, postMat, new THREE.MeshBasicMaterial({ map: textTexture(text, bg, fg) }), new THREE.MeshBasicMaterial({ map: textTexture(text, bg, fg) })]
  );
  const mx = (L[0] + R[0]) / 2, my = Math.max(L[1], R[1]) + H - 0.8, mz = (L[2] + R[2]) / 2;
  banner.position.set(mx, my, mz);
  banner.lookAt(mx + T.tx[i], my, mz + T.tz[i]);
  g.add(banner);
  if (cp) {
    // 存檔點旗子
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x7dff9b, side: THREE.DoubleSide });
    for (const p of [L, R]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), flagMat);
      f.position.set(p[0], p[1] + H + 0.6, p[2]);
      f.lookAt(p[0] + T.lx[i], p[1] + H + 0.6, p[2] + T.lz[i]);
      g.add(f);
    }
  }
  if (checker) {
    const tex = checkerTexture();
    tex.repeat.set(hw / 2, 1);
    const m = new THREE.MeshBasicMaterial({ map: tex });
    const j = T.idx(i + 2);
    const a = edgePt(T, i, hw - 1.2, 0.05), b = edgePt(T, i, -hw + 1.2, 0.05), c = edgePt(T, j, -hw + 1.2, 0.05), d = edgePt(T, j, hw - 1.2, 0.05);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    g.add(new THREE.Mesh(geo, m));
  }
  scene.add(g);
  return { group: g, s, flagMat: cp ? g.children.find((o) => o.geometry && o.geometry.type === 'PlaneGeometry')?.material : null };
}

function decorate(scene, T, terrain, th, rnd, x0, x1, z0, z1) {
  const desert = T.def.theme === 'desert';
  const place = (count, minD, fn) => {
    let made = 0;
    for (let k = 0; k < count * 6 && made < count; k++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      const r = terrain.at(x, z);
      if (r.d < minD) continue;
      fn(x, r.h, z);
      made++;
    }
  };
  const dummy = new THREE.Object3D();
  if (!desert) {
    // 樹：兩種，用 InstancedMesh
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 3, 6);
    const leafGeo = new THREE.ConeGeometry(2.6, 6.5, 7);
    const roundGeo = new THREE.IcosahedronGeometry(2.8, 0);
    const N = 260;
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x7a5230 }), N);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0x2f7d3a }), N);
    const rounds = new THREE.InstancedMesh(roundGeo, new THREE.MeshLambertMaterial({ color: 0x4f9e3a, flatShading: true }), N);
    let a = 0, b = 0;
    place(N, T.def.width / 2 + 9, (x, y, z) => {
      const s = 0.8 + rnd() * 0.7;
      dummy.position.set(x, y + 1.5 * s, z);
      dummy.scale.setScalar(s);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(a + b, dummy.matrix);
      if (rnd() < 0.6) {
        dummy.position.set(x, y + 5.6 * s, z);
        dummy.updateMatrix();
        leaves.setMatrixAt(a++, dummy.matrix);
      } else {
        dummy.position.set(x, y + 4.6 * s, z);
        dummy.updateMatrix();
        rounds.setMatrixAt(b++, dummy.matrix);
      }
    });
    trunks.count = a + b;
    leaves.count = a;
    rounds.count = b;
    scene.add(trunks, leaves, rounds);
    // 花叢
    const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), 300);
    let f = 0;
    const cols = [0xff6b9a, 0xffd23f, 0xffffff, 0xb07dff].map((c) => new THREE.Color(c));
    place(300, T.def.width / 2 + 4, (x, y, z) => {
      dummy.position.set(x, y + 0.3, z);
      dummy.scale.setScalar(0.6 + rnd());
      dummy.updateMatrix();
      fl.setMatrixAt(f, dummy.matrix);
      fl.setColorAt(f, cols[(rnd() * cols.length) | 0]);
      f++;
    });
    fl.count = f;
    scene.add(fl);
  } else {
    const cactusMat = new THREE.MeshLambertMaterial({ color: 0x3f8f4a });
    const body = new THREE.CylinderGeometry(0.55, 0.6, 6, 8);
    const arm = new THREE.CylinderGeometry(0.4, 0.4, 2.4, 8);
    const N = 140;
    const cb = new THREE.InstancedMesh(body, cactusMat, N);
    const ca = new THREE.InstancedMesh(arm, cactusMat, N * 2);
    let a = 0, b = 0;
    place(N, T.def.width / 2 + 8, (x, y, z) => {
      const s = 0.8 + rnd() * 0.6;
      const r = rnd() * TAU;
      dummy.rotation.set(0, r, 0);
      dummy.scale.setScalar(s);
      dummy.position.set(x, y + 3 * s, z);
      dummy.updateMatrix();
      cb.setMatrixAt(a++, dummy.matrix);
      for (const sg of [1, -1]) {
        if (rnd() < 0.3) continue;
        dummy.position.set(x + Math.cos(r) * 0.9 * sg * s, y + (3 + rnd() * 2) * s, z - Math.sin(r) * 0.9 * sg * s);
        dummy.updateMatrix();
        ca.setMatrixAt(b++, dummy.matrix);
      }
    });
    cb.count = a;
    ca.count = b;
    scene.add(cb, ca);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2, 0), new THREE.MeshLambertMaterial({ color: 0xa8683c, flatShading: true }), 120);
    let r = 0;
    place(120, T.def.width / 2 + 6, (x, y, z) => {
      dummy.position.set(x, y + 0.6, z);
      dummy.scale.set(0.6 + rnd() * 1.8, 0.5 + rnd() * 1.2, 0.6 + rnd() * 1.8);
      dummy.rotation.set(rnd(), rnd() * TAU, rnd());
      dummy.updateMatrix();
      rocks.setMatrixAt(r++, dummy.matrix);
    });
    rocks.count = r;
    scene.add(rocks);
  }
}

function mountains(scene, th, rnd, cx, cz, R, baseY) {
  const desert = th === THEMES.desert;
  const mat = new THREE.MeshLambertMaterial({ color: desert ? 0xc9804a : 0x6f9c7a, flatShading: true });
  const cap = new THREE.MeshLambertMaterial({ color: desert ? 0xe8b07a : 0xf4f8ff, flatShading: true });
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * TAU + rnd() * 0.2;
    const r = R + rnd() * 220;
    const h = 90 + rnd() * 150;
    const w = 90 + rnd() * 120;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (desert && rnd() < 0.5) {
      // 平頂山
      const m = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.55, w * 0.75, h * 0.6, 7), mat);
      m.position.set(x, baseY + h * 0.3, z);
      scene.add(m);
      continue;
    }
    const m = new THREE.Mesh(new THREE.ConeGeometry(w, h, 6), mat);
    m.position.set(x, baseY + h / 2 - 2, z);
    m.rotation.y = rnd() * TAU;
    scene.add(m);
    if (!desert) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(w * 0.3, h * 0.3, 6), cap);
      c.position.set(x, baseY + h - h * 0.15 - 2, z);
      c.rotation.y = m.rotation.y;
      scene.add(c);
    }
  }
}

function skyDecor(scene, T, rnd) {
  let minY = Infinity, minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (let i = 0; i < T.n; i++) {
    minY = Math.min(minY, T.py[i]);
    minx = Math.min(minx, T.px[i]);
    maxx = Math.max(maxx, T.px[i]);
    minz = Math.min(minz, T.pz[i]);
    maxz = Math.max(maxz, T.pz[i]);
  }
  const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
  // 下方雲海
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = minY - 70;
  scene.add(sea);
  const puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 900);
  const d = new THREE.Object3D();
  let k = 0;
  for (let c = 0; c < 160; c++) {
    const x = cx + (rnd() - 0.5) * 1400, z = cz + (rnd() - 0.5) * 1400;
    const high = rnd() < 0.25;
    const y = high ? minY + 30 + rnd() * 80 : minY - 66 + rnd() * 10;
    // 不要擋在跑道上
    let near = false;
    for (let i = 0; i < T.n; i += 6) if (Math.hypot(T.px[i] - x, T.pz[i] - z) < 30 && Math.abs(T.py[i] - y) < 25) near = true;
    if (near) continue;
    const n = 3 + ((rnd() * 4) | 0);
    for (let j = 0; j < n && k < 900; j++) {
      const s = (high ? 6 : 14) + rnd() * (high ? 8 : 18);
      d.position.set(x + (rnd() - 0.5) * s * 2.2, y + (rnd() - 0.3) * s * 0.6, z + (rnd() - 0.5) * s * 2.2);
      d.scale.set(s, s * 0.7, s);
      d.updateMatrix();
      puff.setMatrixAt(k++, d.matrix);
    }
  }
  puff.count = k;
  scene.add(puff);
  // 漂浮小島
  const rock = new THREE.MeshLambertMaterial({ color: 0x8f7a9e, flatShading: true });
  const grass = new THREE.MeshLambertMaterial({ color: 0x7ed67a, flatShading: true });
  for (let c = 0; c < 22; c++) {
    const x = cx + (rnd() - 0.5) * 900, z = cz + (rnd() - 0.5) * 900;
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
  }
  // 熱氣球
  const cols = [0xff5d8f, 0xffd23f, 0x46e0ff, 0xb07dff];
  for (let c = 0; c < 10; c++) {
    const x = cx + (rnd() - 0.5) * 800, z = cz + (rnd() - 0.5) * 800;
    const y = minY + 20 + rnd() * 70;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10), new THREE.MeshLambertMaterial({ color: cols[c % 4] })));
    const basket = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 2), new THREE.MeshLambertMaterial({ color: 0x8a5a2b }));
    basket.position.y = -9;
    g.add(basket);
    g.position.set(x, y, z);
    scene.add(g);
  }
}

/* ------------------------------------------------------------------ */
/* 等待區（上帝視角的有限場地）                                             */
/* ------------------------------------------------------------------ */
export function buildArenaScene() {
  const A = ARENA;
  const scene = new THREE.Scene();
  lights(scene, { sky: 0x2a2140, fog: 0x2a2140, fogNear: 200, fogFar: 600, hemi: [0xfff4e8, 0x5a4a7a, 1.35], sun: [0xffffff, 2.2] });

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
    g.font = '900 46px "Microsoft JhengHei", "PingFang TC", sans-serif';
    g.fillText('按住右半邊蓄力 · 放開跳起來壓扁別人！', w / 2, h / 2 + 220);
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
