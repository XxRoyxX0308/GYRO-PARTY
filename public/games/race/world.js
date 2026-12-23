/*
 * 3D 場景：天空、地形、路面、路肩、護欄、高架橋（橋面＋橋墩）、捷徑、各主題的風景、門
 * 全部依照 tracks.js 編譯好的賽道資料產生（同一條賽道每次長得一樣）
 */
import * as THREE from '../../vendor/three.module.min.js';
import { ARENA } from './tracks.js';
import { envTexture, rbox, ball, box, caster, cylZ, lathe, pipe, mergeGeos, simplify, withDetail } from './meshkit.js';
import * as PR from './props.js';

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

/*
 * 一次放很多個：list = [{ x, y, z, s (數字或 [sx,sy,sz]), ry, rx, rz, c (顏色) }]
 */
const _d = new THREE.Object3D(), _v = new THREE.Vector3();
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

/*
 * 效能：整片樹林是一個 InstancedMesh，看不到的那一半也會畫。
 * 場景建好後依位置切成一塊一塊，視野外的整塊跳過；遠的換成簡化過的模型，小東西太遠就不畫。
 * 回傳 lod(x, z, k)：每個分割畫面畫之前，用自己的位置更新一次（k = 距離倍率，畫面越小看得越近）
 */
// 遠看用的簡化模型：從粗的試起，留大約 110 個三角形（太粗的話細長的樹幹會不見）
function farModel(geo, tris, want = 110) {
  let g = geo;
  for (const f of [0.34, 0.27, 0.21, 0.16, 0.12]) {
    g = simplify(geo, geo.boundingSphere.radius * f);
    if (g.index.count / 3 >= Math.min(want, tris * 0.4)) break;
  }
  return g;
}
function chunkInstances(scene, fogFar) {
  const all = [];
  scene.traverse((o) => o.isInstancedMesh && !o.userData.whole && all.push(o));
  const lod = [], blocks = new Map(); // blocks：一區 → { near: [近看的], parts: 遠看要合併的零件 }
  const m = new THREE.Matrix4(), c = new THREE.Color(), s = new THREE.Vector3();
  for (const im of all) {
    if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
    let size = 0;
    for (let i = 0; i < Math.min(im.count, 12); i++) {
      im.getMatrixAt(i, m);
      size = Math.max(size, im.geometry.boundingSphere.radius * s.setFromMatrixScale(m).x);
    }
    const far = Math.min(size < 0.9 ? 110 : size < 1.8 ? 170 : size < 3.2 ? 340 : 1e9, fogFar);
    const tris = (im.geometry.index ? im.geometry.index.count : im.geometry.attributes.position.count) / 3;
    const M = im.material;
    // 只有頂點顏色、不透明的大東西（樹、岩石、浮島）：遠看時跟同一區的其他東西合併成一塊
    const plain = far === fogFar && M.isMeshLambertMaterial && M.vertexColors && !M.map && !M.transparent && !M.flatShading && im.geometry.attributes.color && size < 20;
    // 切多大塊：面數少的不用切太細，不然次數反而變多
    const cell = plain ? 100 : size > 20 ? 320 : tris < 40 ? 220 : 130;
    if (!plain && far === fogFar && im.count * tris < 1500) continue;
    if (size > 20 && tris > 400 && im.geometry.attributes.color) im.geometry = farModel(im.geometry, tris, 420); // 很大的雲、岩石：本來就都在遠處
    const low = plain && tris > 90 ? farModel(im.geometry, tris) : im.geometry;
    const cells = new Map();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      const key = `${Math.floor(m.elements[12] / cell)},${Math.floor(m.elements[14] / cell)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
    for (const [key, ids] of cells) {
      const n = new THREE.InstancedMesh(im.geometry, M, ids.length);
      const bk = plain ? [key, M.side, M.emissive.getHex()].join() : '';
      if (plain && !blocks.has(bk)) blocks.set(bk, { near: [], parts: [], mat: M });
      ids.forEach((i, k) => {
        im.getMatrixAt(i, m);
        n.setMatrixAt(k, m);
        if (im.instanceColor) {
          im.getColorAt(i, c);
          n.setColorAt(k, c);
        }
        if (plain) blocks.get(bk).parts.push({ geo: low, m: m.clone(), tint: im.instanceColor ? c.clone() : null });
      });
      n.renderOrder = im.renderOrder;
      n.castShadow = im.castShadow;
      n.receiveShadow = im.receiveShadow;
      n.computeBoundingSphere();
      im.parent.add(n);
      if (plain) blocks.get(bk).near.push(n);
      else lod.push({ n, x: n.boundingSphere.center.x, z: n.boundingSphere.center.z, b: n.boundingSphere.radius, far });
    }
    im.removeFromParent();
    im.dispose();
  }
  const far = [];
  for (const B of blocks.values()) {
    const g = mergeGeos(B.parts);
    // 每一棵自己的染色乘進頂點顏色
    const C = g.attributes.color;
    let v = 0;
    for (const p of B.parts) {
      const cnt = p.geo.attributes.position.count;
      if (p.tint) for (let i = v; i < v + cnt; i++) C.setXYZ(i, C.getX(i) * p.tint.r, C.getY(i) * p.tint.g, C.getZ(i) * p.tint.b);
      v += cnt;
    }
    g.deleteAttribute('uv');
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, B.mat);
    scene.add(mesh);
    const b = g.boundingSphere;
    far.push({ mesh, near: B.near, x: b.center.x, z: b.center.z, b: b.radius });
  }
  return (x, z, k) => {
    for (const l of lod) l.n.visible = Math.hypot(l.x - x, l.z - z) - l.b < l.far * k;
    for (const l of far) {
      const near = Math.hypot(l.x - x, l.z - z) - l.b < 32 * k;
      l.mesh.visible = !near;
      for (const n of l.near) n.visible = near;
    }
  };
}
// 不會動的零碎物件：同一個材質、同一區的併成一塊
function batch(scene, list, cell = 130) {
  const by = new Map(), v = new THREE.Vector3();
  for (const root of list) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.castShadow || Array.isArray(o.material)) return;
      v.setFromMatrixPosition(o.matrixWorld);
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      v.add(o.geometry.boundingSphere.center);
      const key = `${o.material.uuid},${o.renderOrder},${Math.floor(v.x / cell)},${Math.floor(v.z / cell)}`;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(o);
    });
  }
  for (const l of by.values()) {
    if (l.length < 2) continue;
    const m = new THREE.Mesh(mergeGeos(l.map((o) => ({ geo: o.geometry, m: o.matrixWorld.clone() }))), l[0].material);
    m.renderOrder = l[0].renderOrder;
    scene.add(m);
    for (const o of l) o.removeFromParent();
  }
}
// 一整張大網格切成 n×n 塊（頂點共用），鏡頭外的就不用畫
function chunkGrid(geo, nx, nz, n) {
  const src = geo.index.array, out = [], w = Math.ceil(nx / n), h = Math.ceil(nz / n);
  geo.computeBoundingBox();
  for (let J = 0; J < nz; J += h) for (let I = 0; I < nx; I += w) {
    const idx = [];
    for (let j = J; j < Math.min(nz, J + h); j++) {
      const a = (j * nx + I) * 6, b = (j * nx + Math.min(nx, I + w)) * 6;
      for (let q = a; q < b; q++) idx.push(src[q]);
    }
    const g = new THREE.BufferGeometry(), box3 = new THREE.Box3(), v = new THREE.Vector3();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(idx);
    for (const q of idx) box3.expandByPoint(v.fromBufferAttribute(geo.attributes.position, q));
    g.boundingBox = box3;
    g.boundingSphere = box3.getBoundingSphere(new THREE.Sphere());
    out.push(g);
  }
  return out;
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
/* 天空：一顆跟著鏡頭走的大球，最後才畫，被路和山擋住的地方就不用算（scene.background 是第一個畫整個畫面） */
function skyDome(tex) {
  const g = new THREE.SphereGeometry(1, 40, 20).scale(-1, 1, 1), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + 0.5);
  tex.wrapS = THREE.RepeatWrapping;
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false }));
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.onBeforeRender = (r, s, cam) => {
    m.matrixWorld.makeScale(cam.far * 0.95, cam.far * 0.95, cam.far * 0.95).setPosition(cam.position);
  };
  return m;
}
function trackLights(scene, th) {
  scene.add(skyDome(skyTexture(th.sky, th.fog)));
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  const dir = new THREE.Vector3(...th.sky.sun).normalize();
  if (dir.y < 0.45) dir.setY(0.45).normalize(); // 太陽太低影子會拉得很長
  return shadowSun(scene, sun, dir, 26, 1024);
}
/*
 * 只算車子附近一小塊的陰影（half = 半徑），每個分割畫面畫之前先 aim 到自己的車
 */
function shadowSun(scene, sun, dir, half, size) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const c = sun.shadow.camera;
  c.left = c.bottom = -half;
  c.right = c.top = half;
  c.near = 1;
  c.far = 160;
  c.updateProjectionMatrix();
  scene.add(sun, sun.target);
  const aim = (x, y, z) => {
    // 對齊陰影貼圖的格子，移動時邊緣才不會閃
    const g = (half * 2) / size * 8;
    x = Math.round(x / g) * g;
    y = Math.round(y / g) * g;
    z = Math.round(z / g) * g;
    sun.target.position.set(x, y, z);
    sun.position.set(x + dir.x * 80, y + dir.y * 80, z + dir.z * 80);
    sun.target.updateMatrixWorld();
  };
  aim(0, 0, 0);
  return aim;
}
// 不透明、會受光的東西都接收陰影
function receiveAll(scene) {
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if (ms.every((m) => !m.transparent && (m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial))) o.receiveShadow = true;
  });
}
// 車漆、鍍鉻、玻璃反射用的環境（跟著主題的天空走）
function themeEnv(th) {
  const sk = th.sky;
  const day = !th.night;
  return envTexture({
    top: sk.top, mid: sk.mid, hor: sk.hor,
    ground: th.ground ? new THREE.Color(th.ground.a).lerp(new THREE.Color(th.road.base), 0.6) : th.road.base,
    sun: sk.sun, sunCol: sk.sunCol, sunPow: day ? 16 : 3, cloud: day ? 0.4 : 0.05, strip: day ? 0.9 : 0.7,
    neon: th.night ? ['#ff3d9a', '#29e0ff', '#ffd9a0'] : null,
  });
}
function simpleLights(scene, th) {
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  return shadowSun(scene, sun, new THREE.Vector3(0.5, 1, 0.3).normalize(), 58, 2048);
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
// 分割畫面最多要畫 4 次，景物的圓形、曲面做粗一點
export const buildTrackScene = (T) => withDetail(0.6, () => trackScene(T));
export const buildArenaScene = () => withDetail(0.6, arenaScene);

function trackScene(T) {
  const def = T.def;
  const th = THEMES[def.theme] || THEMES.grass;
  const scene = new THREE.Scene();
  const aimSun = trackLights(scene, th);
  const env = themeEnv(th);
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

  const from = scene.children.length;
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

  batch(scene, scene.children.slice(from));

  /* ---------- 風景 ---------- */
  const ctx = { scene, env, T, paths, RI, terrain, th, def, rnd, anim, bounds, cx, cz, radius, minY, maxY, groundAt, liq, elev };
  if (hasGround) {
    if (T.closed) grandstand(ctx);
    billboards(ctx);
  }
  const deco = DECOR[th.decor];
  if (deco) deco(ctx);
  if (th.mount && (hasGround || liq)) mountainRing(scene, th, cx, cz, radius + 780, hasGround ? terrain.baseY - 4 : liq.y - 2, seeded(T.n));

  receiveAll(scene);
  const lod = chunkInstances(scene, th.fogFar);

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
    env,
    // 畫每個分割畫面之前呼叫：陰影與遠近細節以這個位置為中心，k = 距離倍率
    aimSun(x, y, z, k = 1) {
      aimSun(x, y, z);
      lod(x, z, k);
    },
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
      env.dispose();
      disposeScene(scene);
    },
  };
}

function disposeScene(scene) {
  const texKeys = ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap'];
  scene.traverse((o) => {
    if (o.isInstancedMesh || o.isLight) o.dispose(); // 燈的影子貼圖也要清
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      for (const k of texKeys) if (m[k]) m[k].dispose();
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value.dispose();
      m.dispose();
    }
  });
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
  for (const g of chunkGrid(geo, nx, nz, 6)) {
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 1; // 最後畫，被擋住的地方就不用算
    scene.add(m);
  }
  // 遠景地面
  const far = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: G.far }));
  far.rotation.x = -Math.PI / 2;
  far.position.set((b.minx + b.maxx) / 2, farY - 0.3, (b.minz + b.maxz) / 2);
  far.renderOrder = 2;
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
    mat = new THREE.MeshPhongMaterial({ color: 0x2aa3c9, map: tex, specular: 0x777777, shininess: 70, transparent: true, opacity: 0.82 });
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
    mat = new THREE.MeshPhongMaterial({ color: 0xbfe2f4, map: tex, specular: 0x666666, shininess: 50 });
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
  const roadMat = new THREE.MeshLambertMaterial({ map: roadTexture(th.road, false), vertexColors: true });
  const altMat = new THREE.MeshLambertMaterial({ map: roadTexture(th.alt || th.road, true), vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const deckMat = new THREE.MeshLambertMaterial({ color: th.deck, side: THREE.DoubleSide });
  const deckUnder = new THREE.MeshLambertMaterial({ color: col3(th.deck).multiplyScalar(0.62), side: THREE.DoubleSide });
  const shoulderMat = new THREE.MeshLambertMaterial({ color: col3(th.deck).multiplyScalar(0.9) });
  const curbMat = new THREE.MeshLambertMaterial({ map: curbTexture(th.road.curb) });
  const armcoMat = new THREE.MeshLambertMaterial({ map: armcoTexture(), side: THREE.DoubleSide });
  const concMat = new THREE.MeshLambertMaterial({ map: concreteTexture(th.accent, true) });
  const railMat = new THREE.MeshLambertMaterial({ color: th.bridgeRail });
  const postMat = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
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
  const mat = new THREE.MeshLambertMaterial({ color: th.pier });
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
  const hz = new THREE.MeshLambertMaterial({ map: hazardTexture() });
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
  const vc = new THREE.MeshLambertMaterial({ vertexColors: true });
  const barrelGeo = PR.crashBarrel(), postGeo = PR.truss(4.4, 0.42, '#f2c230', 0.05);
  const frameGeo = PR.model([PR.part(rbox(3.9, 2.1, 0.16, 0.1, 2), '#24262c')]);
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
      const cush = new THREE.Mesh(rbox(1.4, 1.1, 3.2, 0.18, 2), hz);
      cush.position.set(x, y + 0.55, z);
      cush.rotation.y = yaw;
      scene.add(cush);
      for (let k = 0; k < 3; k++) {
        const barrel = new THREE.Mesh(barrelGeo, vc);
        const f = (end === 0 ? -1 : 1) * (2 + k * 0.95);
        barrel.position.set(x + Math.sin(yaw) * f, y, z + Math.cos(yaw) * f);
        scene.add(barrel);
      }
      if (end === 0) {
        // 入口的牌子（面向來車）
        const H = 4.2;
        const sx = x - Math.sin(yaw) * 3, sz = z - Math.cos(yaw) * 3;
        const pole = new THREE.Mesh(postGeo, vc);
        pole.position.set(sx, y, sz);
        pole.rotation.y = yaw;
        const frame = new THREE.Mesh(frameGeo, vc);
        frame.position.set(sx, y + H + 0.6, sz);
        frame.rotation.y = yaw;
        scene.add(pole, frame);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), signMat);
        sign.position.set(sx - Math.sin(yaw) * 0.09, y + H + 0.6, sz - Math.cos(yaw) * 0.09);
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
  const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, emissive: 0x332a00, emissiveMap: tex, emissiveIntensity: 0.6 });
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
  const pm = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x333333 }), poles);
  if (pm) scene.add(pm);
}

/* ------------------------------------------------------------------ */
/* 門：兩根柱子 + 橫幅（起點的有燈號）                                        */
/* ------------------------------------------------------------------ */
// 橫幅的字：依實際長寬比畫，字一定放得下；兩端可以有黑白格
function signTexture(text, bg, fg, w, h, checker) {
  const H = 160, W = Math.min(2048, Math.round((H * w) / h));
  return canvasTex(W, H, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    let pad = 40;
    if (checker) {
      const q = H / 4;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#ffffff' : '#16161a';
        g.fillRect(i * q, j * q, q, q);
        g.fillRect(W - (i + 1) * q, j * q, q, q);
      }
      pad = 5 * q + 24;
    }
    let size = 112;
    const font = (z) => `900 ${z}px "GP Display", "GP Display Ext", "Arial Black", "Microsoft JhengHei", sans-serif`;
    g.font = font(size);
    const tw = g.measureText(text).width;
    if (tw > W - pad * 2) size = (size * (W - pad * 2)) / tw;
    g.font = font(size);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fg;
    g.fillText(text, W / 2, H / 2 + size * 0.06);
  }, false);
}
// 兩面都有字的牌子（圓角邊框）
function signBoard(tex, w, h, frame, night) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(rbox(w + 0.24, h + 0.24, 0.34, 0.12, 2), frame));
  const face = night ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3 });
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face);
    m.position.z = s * 0.178;
    if (s < 0) m.rotation.y = Math.PI;
    g.add(m);
  }
  return g;
}
function gate(scene, T, s, text, bg, fg, checker, cp, lights) {
  const i = T.indexAt(s);
  const hw = T.w[i] / 2 + 1.6;
  const L = edgePt(T, i, hw, 0), R = edgePt(T, i, -hw, 0);
  const y0 = Math.min(L[1], R[1]), dy = Math.abs(L[1] - R[1]);
  // 整座門放在路中央的座標系：+x = 路的左邊，+z = 行進方向
  const g = new THREE.Group();
  g.position.set((L[0] + R[0]) / 2, y0, (L[2] + R[2]) / 2);
  g.rotation.y = Math.atan2(T.tx[i], T.tz[i]);
  const vc = new THREE.MeshLambertMaterial({ vertexColors: true });
  const frame = new THREE.MeshLambertMaterial({ color: cp ? 0x0f7f8d : 0x1d1f26 });
  if (cp) {
    // 存檔點：充氣拱門
    const H = 7.4 + dy;
    g.add(new THREE.Mesh(PR.inflatableArch(hw, H, bg, '#ffffff'), vc));
    const w = Math.min(hw * 1.25, 11), b = signBoard(signTexture(text, bg, fg, w, 1.5), w, 1.5, frame);
    b.position.y = H - 1.65;
    g.add(b);
    for (const x of [-0.36, 0.36]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), frame);
      rope.position.set(x * w, H - 0.7, 0);
      g.add(rope);
    }
  } else {
    // 起點／終點：桁架龍門
    const H = 8.2 + dy;
    const parts = [];
    for (const x of [hw, -hw]) {
      const t = PR.truss(H, 0.95, '#d8dce3', 0.075);
      parts.push({ geo: t, m: new THREE.Matrix4().makeTranslation(x, 0, 0) });
      parts.push(PR.part(rbox(1.9, 0.6, 1.9, 0.12, 2), '#e0263a', x, 0.2, 0), PR.part(rbox(1.94, 0.16, 1.94, 0.06, 1), '#ffffff', x, 0.3, 0));
    }
    parts.push({ geo: PR.truss(hw * 2 + 0.95, 0.95, '#d8dce3', 0.075), m: new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(hw + 0.475, H + 0.4, 0) });
    g.add(new THREE.Mesh(mergeGeos(parts), vc));
    const w = hw * 2 - 1.2, h = 1.75;
    const b = signBoard(signTexture(text, bg, fg, w, h, checker), w, h, frame);
    b.position.set(0, H - 0.2, -0.62);
    g.add(b);
    // 頂上一排旗子
    const fl = [];
    for (let k = 0; k < 6; k++) fl.push({ x: lerp(-hw, hw, k / 5), y: H + 0.8, z: 0, s: 0.42, ry: Math.PI, c: ['#e0263a', '#ffd23f', '#2a7fff'][k % 3] });
    g.add(instanced(PR.featherFlag(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), fl));
    if (lights) {
      // 起跑燈：五顆，有遮光罩
      const housing = [PR.part(rbox(6.9, 1.15, 0.4, 0.16, 2), '#17181d', 0, H - 2.0, -0.62)];
      const bulbs = [];
      for (let k = -2; k <= 2; k++) {
        housing.push(PR.part(new THREE.CylinderGeometry(0.44, 0.44, 0.3, 20, 1, true, Math.PI, Math.PI).rotateX(Math.PI / 2), '#2a2c34', k * 1.3, H - 2.0, -0.95));
        housing.push(PR.part(cylZ(0.46, 0.46, 0.1, 22), '#2a2c34', k * 1.3, H - 2.0, -0.82));
        bulbs.push(PR.part(ball(0.35, 18, 12), '#ffffff', k * 1.3, H - 2.0, -0.86, 0, 0, 0, 1, 1, 0.4));
      }
      g.add(new THREE.Mesh(PR.model(housing), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), new THREE.Mesh(PR.model(bulbs), new THREE.MeshBasicMaterial({ color: 0xff2a2a })));
    }
  }
  // 影子只用幾個方塊
  const top = (cp ? 7 : 8.6) + dy, bar = (w, h, d, x, y) => ({ geo: box(w, h, d), m: new THREE.Matrix4().makeTranslation(x, y, 0) });
  g.add(caster(mergeGeos([bar(0.9, top, 0.9, hw, top / 2), bar(0.9, top, 0.9, -hw, top / 2), bar(hw * 2, cp ? 1.1 : 0.8, 0.8, 0, top), bar(hw * 1.7, 1.5, 0.2, 0, top - 1.5)])));
  scene.add(g);
  if (checker) {
    const ct = checkerTexture();
    ct.repeat.set(hw / 2, 1);
    const m = new THREE.MeshLambertMaterial({ map: ct });
    const j = T.idx(i + 2);
    const hw2 = T.w[i] / 2;
    const a = edgePt(T, i, hw2, 0.05), b = edgePt(T, i, -hw2, 0.05), c = edgePt(T, j, -hw2, 0.05), d = edgePt(T, j, hw2, 0.05);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, m));
  }
  return { group: g, s };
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
  const warn = new THREE.MeshLambertMaterial({ map: hazardTexture(), side: THREE.DoubleSide });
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

// 一叢一叢的分布：用雜訊決定哪裡是樹林、哪裡是空地
const grove = (seed, th = 0.5, f = 0.018) => (x, h, z) => fbm(x * f + seed, z * f - seed, 3) > th;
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
  const SEG = 150, ROWS = 9;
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
        const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 1.15);
        let h = lerp(Mt.h[0], Mt.h[1], big) * (1 + layer * 0.5);
        // 稜線：雜訊對折，山脊才會尖、山谷才會往下切
        const rg = 1 - Math.abs(2 * fbm(ca * 6.5 + u * 1.6 + seed, sa * 6.5 - u * 1.2, 4) - 1);
        h *= env * (Mt.mesa ? 0.75 + 0.5 * fbm(ca * 9 + u * 3 + seed, sa * 9 - u * 2, 3) : 0.55 + 0.6 * rg * rg);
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
  const N = kind === 'snow' ? 1500 : 700;
  const BOX = kind === 'snow' ? 90 : 130;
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
        gl_PointSize = min(uSize * uScale / max(0.5, -mv.z), uScale * 0.03); // 貼著鏡頭的不要放大到半個畫面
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
  const H = o.h || 260, sp = o.spread || 1;
  const ph = [];
  for (let k = 0; k < N; k++) ph.push(k / N);
  ctx.anim.push((dt, t) => {
    for (let k = 0; k < N; k++) {
      const u = (ph[k] + t * (o.speed || 0.025)) % 1;
      pos[k * 3] = x + Math.sin(k * 12.9 + u * 3) * (6 + u * 50) * sp + u * (o.drift || 60);
      pos[k * 3 + 1] = y + u * H;
      pos[k * 3 + 2] = z + Math.cos(k * 7.3 + u * 2) * (6 + u * 50) * sp;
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
  const postMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const frameMat = new THREE.MeshLambertMaterial({ color: 0x23252b });
  const legs = mergeGeos([-4, 4].map((x) => ({ geo: PR.truss(5.4, 0.6, '#c3c8d0', 0.055), m: new THREE.Matrix4().makeTranslation(x, 0, 0) })));
  const lampsGeo = PR.model([-4, 0, 4].flatMap((x) => [PR.part(pipe([[x, 2.05, 0.1], [x, 2.6, 0.6], [x, 2.6, 1.2]], 0.05, 4, 6), '#3a3d45'), PR.part(rbox(0.8, 0.16, 0.34, 0.06, 1), '#fff4d0', x, 2.56, 1.3)]));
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
    const tex = signTexture(words[(made + ((rnd() * 3) | 0)) % words.length], bg, fg, 12, 3.8);
    const board = signBoard(tex, 12, 3.8, frameMat, th.night);
    const yaw = Math.atan2(-T.tx[i], -T.tz[i]) + sg * 0.5;
    const grp = new THREE.Group();
    grp.position.set(x, g, z);
    grp.rotation.y = yaw;
    board.position.y = 7.2;
    const lamps = new THREE.Mesh(lampsGeo, postMat);
    lamps.position.y = 7.2;
    grp.add(new THREE.Mesh(legs, postMat), board, lamps);
    scene.add(grp);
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
    // 一段 4 公尺的看台（x = 往外、z = 沿著路），順著彎道一段一段排
    const TIERS = 7, D = 1.3;
    const acc = ctx.th.accent;
    const seg = [];
    for (let t = 0; t < TIERS; t++) {
      const h = 0.9 + t * 0.75, x = (t + 0.5) * D;
      seg.push(PR.part(new THREE.BoxGeometry(D, h, 4.06), t % 2 ? '#aeb4be' : '#bcc2cb', x, h / 2, 0));
      for (let q = -2; q <= 2; q++) {
        const c = (q + 2 + t) % 5 === 0 ? '#ffffff' : acc;
        seg.push(PR.part(new THREE.BoxGeometry(0.44, 0.09, 0.56), c, x + 0.1, h + 0.3, q * 0.78), PR.part(new THREE.BoxGeometry(0.08, 0.46, 0.56), c, x + 0.36, h + 0.54, q * 0.78, 0, 0, -0.14));
      }
    }
    const bx = TIERS * D;
    seg.push(PR.part(new THREE.BoxGeometry(0.2, 7.4, 4.06), '#8d94a0', bx + 0.1, 3.7, 0));
    seg.push(PR.part(new THREE.BoxGeometry(0.18, 1.5, 4.06), '#2a2d36', -0.12, 0.75, 0), PR.part(new THREE.BoxGeometry(0.3, 0.12, 4.06), '#ffffff', -0.12, 1.55, 0));
    seg.push(PR.part(pipe([[bx + 0.3, 0, 0], [bx + 0.3, 8.6, 0], [bx - 0.7, 10.0, 0], [bx * 0.45, 10.9, 0], [-0.9, 11.2, 0]], 0.13, 5, 7), '#eef0f4'));
    seg.push(PR.part(pipe([[bx + 0.3, 6.6, 0], [bx * 0.6, 10.6, 0]], 0.08, 1, 6), '#eef0f4'));
    // 弧形屋頂
    const roofPts = [[bx + 0.5, 8.9], [bx - 0.6, 10.2], [bx * 0.45, 11.1], [-1.2, 11.4]];
    for (let k = 0; k < 3; k++) {
      const [ax, ay] = roofPts[k], [cx2, cy2] = roofPts[k + 1];
      seg.push(PR.part(new THREE.BoxGeometry(Math.hypot(cx2 - ax, cy2 - ay) + 0.06, 0.16, 4.08), k === 2 ? '#ffffff' : '#e9ecf1', (ax + cx2) / 2, (ay + cy2) / 2, 0, 0, 0, Math.atan2(cy2 - ay, cx2 - ax)));
    }
    seg.push(PR.part(new THREE.BoxGeometry(0.2, 0.62, 4.08), acc, -1.25, 11.3, 0));
    const segs = [], boards = [[], []], flags = [], crowd = [[], [], []];
    const pal = ['#ff5d5d', '#ffd23f', '#46c8ff', '#ffffff', '#6fe08a', '#b07dff', '#ff9a3d', '#2a7fff', acc, acc];
    const skins = ['#ffd9b8', '#f2bd94', '#d99a6c', '#a86f47', '#7a4b2e'], hairs = ['#2a1c14', '#4a2f1c', '#8a5a2c', '#d8a94a', '#1c1c22', acc, '#ffffff'];
    for (let s = s0, k = 0; s < s1; s += 4, k++) {
      const i = T.indexAt(T.wrapS(s));
      const yaw = Math.atan2(T.tx[i], T.tz[i]) + (sg < 0 ? Math.PI : 0);
      const ox = sg * T.lx[i], oz = sg * T.lz[i];
      const lat = T.w[i] / 2 + 5.35;
      const x0 = T.px[i] + ox * lat, z0 = T.pz[i] + oz * lat, baseY = T.py[i] - 0.3;
      segs.push({ x: x0, y: baseY, z: z0, ry: yaw });
      boards[k >> 1 & 1].push({ x: x0 - ox * 0.225, y: baseY + 0.78, z: z0 - oz * 0.225, ry: yaw - Math.PI / 2 });
      if (k % 2 === 0) flags.push({ x: x0 + ox * (bx - 0.2), y: baseY + 10, z: z0 + oz * (bx - 0.2), ry: yaw + Math.PI / 2, s: 0.8, c: pal[(k / 2) % 8 | 0] });
      for (let t = 0; t < TIERS; t++) for (let q = -2; q <= 2; q++) {
        if (rnd() < 0.2) continue;
        const f = q * 0.78 * (sg < 0 ? -1 : 1), d = (t + 0.5) * D + 0.05;
        const pose = rnd() < 0.34 ? 0 : rnd() < 0.5 ? 1 : 2;
        const o = { x: x0 + ox * d + T.tx[i] * f, y: baseY + 0.9 + t * 0.75 + 0.3, z: z0 + oz * d + T.tz[i] * f, ry: yaw - Math.PI / 2 + (rnd() - 0.5) * 0.7, s: 1.0 + rnd() * 0.18 };
        crowd[pose].push([o, pal[(rnd() * pal.length) | 0], skins[(rnd() * skins.length) | 0], hairs[(rnd() * hairs.length) | 0]]);
      }
    }
    const vc = new THREE.MeshLambertMaterial({ vertexColors: true });
    const stand = instanced(PR.model(seg), vc, segs);
    stand.receiveShadow = true;
    scene.add(stand);
    ['GYRO PARTY', 'TILT RACER'].forEach((w, k) => {
      const m = instanced(new THREE.PlaneGeometry(4.06, 1.2), new THREE.MeshLambertMaterial({ map: signTexture(w, k ? '#ffffff' : acc, k ? '#16161a' : '#ffffff', 4.06, 1.2) }), boards[k]);
      if (m) scene.add(m);
    });
    addI(scene, instanced(PR.featherFlag(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), flags));
    // 觀眾：衣服、皮膚、頭髮各自染色，會跳起來歡呼
    const uT = { value: 0 };
    const cm = new THREE.MeshLambertMaterial({ vertexColors: true });
    cm.onBeforeCompile = (sh) => {
      sh.uniforms.uT = uT;
      sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
          float hop = max(0.0, sin(uT * (5.0 + fract(ph) * 3.0) + ph * 5.0));
          transformed.y += hop * hop * 0.24 * step(0.4, fract(ph * 3.7));
        #endif`);
    };
    ctx.anim.push((dt, t) => (uT.value = t));
    crowd.forEach((list, pose) => {
      addI(scene, instanced(PR.personBody(pose), cm, list.map(([o, c]) => ({ ...o, c }))), instanced(PR.personHead(pose), cm, list.map(([o, , c]) => ({ ...o, c }))), instanced(PR.personHair(), cm, list.map(([o, , , c]) => ({ ...o, c }))));
    });
    break;
  }
}

/* ------------------------------------------------------------------ */
/* 各主題的風景                                                            */
/* ------------------------------------------------------------------ */
const DECOR = {
  grass(ctx) {
    const { scene, rnd, anim, T } = ctx;
    const hw = T.def.width / 2;
    const woods = grove(3, 0.5);
    // 樹林：針葉一片、闊葉一片，中間留空地；另外零星幾棵
    const pines = [...scatter(ctx, 230, { maxSlope: 0.9, test: woods }), ...scatter(ctx, 40, { maxSlope: 0.9 })];
    const leafs = [...scatter(ctx, 170, { maxSlope: 0.9, test: grove(31, 0.52) }), ...scatter(ctx, 50, { maxSlope: 0.8 })];
    const tone = (h, s) => new THREE.Color().setHSL(h, s, 0.78 + rnd() * 0.2);
    const autumn = () => (rnd() < 0.12 ? new THREE.Color(1.5, 0.95, 0.5) : tone(0.2 + rnd() * 0.12, 0.4));
    addI(scene,
      instanced(PR.pine(), lambertVC(), pines.map((p) => ({ x: p.x, y: p.y - 0.1, z: p.z, s: 0.95 + rnd() * 0.85, ry: rnd() * TAU, c: tone(0.3, 0.25) }))),
      instanced(PR.broadleaf(), lambertVC(), leafs.map((p) => ({ x: p.x, y: p.y - 0.1, z: p.z, s: 0.85 + rnd() * 0.6, ry: rnd() * TAU, c: autumn() }))));
    blobShadows(ctx, [...pines.map((p) => ({ ...p, sr: 2.8 })), ...leafs.map((p) => ({ ...p, sr: 3.3 }))]);
    const bushes = scatter(ctx, 230, { minD: hw + 3.5 });
    const half = bushes.length >> 1;
    addI(scene,
      instanced(PR.bush(), lambertVC(), bushes.slice(0, half).map((p) => ({ x: p.x, y: p.y - 0.12, z: p.z, s: 0.7 + rnd() * 0.9, ry: rnd() * TAU }))),
      instanced(PR.bush('#2f6d2c', '#7fbf50', '#ff8ab0'), lambertVC(), bushes.slice(half).map((p) => ({ x: p.x, y: p.y - 0.12, z: p.z, s: 0.7 + rnd() * 0.8, ry: rnd() * TAU }))));
    // 花叢、草叢
    const fl = scatter(ctx, 620, { minD: hw + 3, maxD: 120, test: grove(55, 0.47, 0.05) });
    const cols = [0xff6b9a, 0xffd23f, 0xffffff, 0xb07dff, 0xff8a3d];
    addI(scene, instanced(PR.flower(), lambertVC({ side: THREE.DoubleSide }), fl.map((p) => ({ x: p.x, y: p.y, z: p.z, s: 1.0 + rnd() * 0.7, ry: rnd() * TAU, c: cols[(rnd() * cols.length) | 0] }))));
    grassPatch(ctx, 1500);
    rocks3(ctx, scatter(ctx, 90, {}), '#8f8a80', '#b9b4a6', [0.8, 2.0]);
    // 乾草捆
    const hay = scatter(ctx, 34, { maxSlope: 0.3, minD: hw + 5 });
    addI(scene, instanced(PR.hayBale(), lambertVC(), hay.map((p) => ({ x: p.x, y: p.y + 0.9, z: p.z, ry: rnd() * TAU }))));
    blobShadows(ctx, hay.map((p) => ({ ...p, sr: 1.5 })));
    // 風力發電機
    const mills = scatter(ctx, 5, { minD: 45, maxSlope: 0.35 });
    addI(scene, instanced(PR.windTower(), lambertVC(), mills.map((m) => ({ x: m.x, y: m.y, z: m.z, s: 1 }))));
    const nac = PR.windNacelle(), bl = PR.windBlades(), wm = lambertVC();
    for (const m of mills) {
      const hub = new THREE.Group();
      hub.position.set(m.x, m.y + 26, m.z);
      hub.rotation.y = rnd() * TAU;
      const rot = new THREE.Mesh(bl, wm);
      rot.position.set(0, 0.3, 1.5);
      hub.add(new THREE.Mesh(nac, wm), rot);
      scene.add(hub);
      const sp = 0.6 + rnd() * 0.5;
      anim.push((dt) => (rot.rotation.z += dt * sp));
    }
    // 農場
    const farms = scatter(ctx, 4, { minD: 26, maxSlope: 0.22 });
    addI(scene, instanced(PR.barn(), lambertVC(), farms.map((f) => ({ x: f.x, y: f.y - 0.25, z: f.z, ry: rnd() * TAU, s: 1.1 }))));
  },

  desert(ctx) {
    const { scene, rnd, T } = ctx;
    const hw = T.def.width / 2;
    const cacti = [...scatter(ctx, 110, { maxSlope: 0.5, test: grove(8, 0.5) }), ...scatter(ctx, 50, { maxSlope: 0.5 })];
    addI(scene, instanced(PR.cactus(), lambertVC(), cacti.map((p) => ({ x: p.x, y: p.y, z: p.z, s: 0.7 + rnd() * 0.65, ry: rnd() * TAU }))));
    blobShadows(ctx, cacti.map((p) => ({ ...p, sr: 1.6 })));
    const small = scatter(ctx, 170, { minD: hw + 3 });
    addI(scene, instanced(PR.barrelCactus(), lambertVC(), small.map((p) => ({ x: p.x, y: p.y + 0.3, z: p.z, s: 0.7 + rnd() * 0.8, ry: rnd() * TAU }))));
    const dry = scatter(ctx, 200, { minD: hw + 3 });
    addI(scene, instanced(PR.bush('#7a6234', '#d9bd74'), lambertVC(), dry.map((p) => ({ x: p.x, y: p.y - 0.15, z: p.z, s: 0.45 + rnd() * 0.6, ry: rnd() * TAU }))));
    grassPatch(ctx, 900, '#a88a4a', '#e6cf86');
    rocks3(ctx, scatter(ctx, 150, {}), '#a8552f', '#df9560', [1, 2.6]);
    // 岩柱（hoodoo）：一層一層的紅色沉積岩
    const hoodoos = scatter(ctx, 46, { minD: hw + 14, maxD: 100 });
    for (let v = 0; v < 4; v++) {
      const list = hoodoos.filter((_, k) => k % 4 === v).map((h) => {
        const r = 3 + rnd() * 4.5;
        return { x: h.x, y: h.y - 1.2, z: h.z, s: [r, 9 + rnd() * 17, r * (0.8 + rnd() * 0.4)], ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.06 };
      });
      addI(scene, instanced(PR.hoodoo(v + 1), lambertVC(), list));
    }
    blobShadows(ctx, hoodoos.map((p) => ({ ...p, sr: 7 })));
    // 跨過賽道的天然岩石拱門
    let arches = 0, last = -999;
    for (let i = 20; i < T.n && arches < 3; i += 7) {
      if (i - last < T.n / 4 || Math.abs(T.kap[i]) > 1 / 120 || ctx.elev[0][i] > 1.5) continue;
      const w = T.w[i] / 2 + 5;
      const legs = [w, -w].map((lat) => [T.px[i] + T.lx[i] * lat, T.pz[i] + T.lz[i] * lat]);
      if (legs.some(([x, z]) => hitsRoad(ctx, x, z, 1.5))) continue;
      last = i;
      arches++;
      const g = rockArchGeo(w, 4.2, i);
      const arch = new THREE.Mesh(PR.strataPaint(g, 0.55, arches), lambertVC());
      arch.position.set(T.px[i], T.py[i] + 1.5, T.pz[i]);
      arch.rotation.y = Math.atan2(-T.lz[i], T.lx[i]); // 拱的兩腳在路的左右兩邊
      scene.add(arch);
      for (const [x, z] of legs) {
        const gy = ctx.groundAt(x, z);
        const leg = new THREE.Mesh(PR.hoodoo(i % 5), lambertVC());
        leg.scale.set(5.4, Math.max(5, T.py[i] + 5 - gy), 5.4);
        leg.position.set(x, gy - 1, z);
        scene.add(leg);
      }
    }
  },

  city(ctx) {
    const { scene, rnd, T, bounds, anim } = ctx;
    cityBlocks(ctx);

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
        const hx = p[0] - P.lx[i] * sg * 2.6, hz = p[2] - P.lz[i] * sg * 2.6, hy = p[1] + 9.3;
        heads.push({ x: hx, y: hy, z: hz, ry: yaw });
        glows.push(hx, hy - 0.3, hz);
        // 路面上的光圈
        const ci = P.indexAt(i * P.ds);
        const q = edgePt(P, ci, lat - sg * 3.2, 0.06);
        pools.push({ x: q[0], y: q[1], z: q[2], ry: Math.atan2(P.tx[ci], P.tz[ci]), rz: -P.bank[ci], order: 'YXZ', s: 15 });
      }
    }
    addI(scene, instanced(PR.streetLamp(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4, envMap: ctx.env }), poles));
    addI(scene, instanced(rbox(0.5, 0.08, 1.1, 0.03, 1), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }), heads));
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

    // 霓虹招牌（面向賽道，立在桁架柱上）
    const [n1, n2] = L('race.neon', '賽車|夜市').split('|');
    const neonWords = ['GYRO', 'PARTY', 'TURBO', n1, 'NEON', 'DRIFT', n2, 'HOTEL', '24H'];
    const neonCols = ['#ff3d9a', '#29e0ff', '#ffd23f', '#7dff9b', '#b07dff'];
    const signs = [], boards = [];
    const postGeo = mergeGeos([-3.6, 3.6].map((x) => ({ geo: PR.truss(7, 0.5, '#555b6b', 0.05), m: new THREE.Matrix4().makeTranslation(x, 0, 0) })));
    const frameGeo = PR.model([PR.part(rbox(10.4, 4.1, 0.4, 0.3, 2), '#171a26')]);
    const pm = lambertVC();
    for (let k = 0; k < 16; k++) {
      const i = Math.floor(rnd() * T.n);
      const sg = rnd() < 0.5 ? 1 : -1;
      const lat = sg * (T.w[i] / 2 + 9 + rnd() * 5);
      const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
      if (hitsRoad(ctx, x, z, 5) || signs.some((m) => Math.hypot(m.x - x, m.z - z) < 26)) continue;
      const c = neonCols[k % neonCols.length];
      const w = neonWords[k % neonWords.length];
      const tex = canvasTex(512, 192, (g, W, H) => {
        g.fillStyle = '#0c0e18';
        g.fillRect(0, 0, W, H);
        g.lineJoin = 'round';
        g.shadowColor = c;
        // 雙層燈管外框
        for (const [q, lw, col, bl] of [[16, 9, c, 26], [16, 3, '#ffffff', 0], [32, 4, c, 12]]) {
          g.shadowBlur = bl;
          g.strokeStyle = col;
          g.lineWidth = lw;
          g.beginPath();
          g.roundRect(q, q, W - q * 2, H - q * 2, 26);
          g.stroke();
        }
        let size = 112;
        const f = (s) => `900 ${s}px "GP Display", "GP Display Ext", "Arial Black", "Microsoft JhengHei", sans-serif`;
        g.font = f(size);
        const tw = g.measureText(w).width;
        if (tw > W - 110) size *= (W - 110) / tw;
        g.font = f(size);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.shadowBlur = 30;
        g.strokeStyle = c;
        g.lineWidth = 12;
        g.strokeText(w, W / 2, H / 2 + 6);
        g.shadowBlur = 0;
        g.fillStyle = '#ffffff';
        g.fillText(w, W / 2, H / 2 + 6);
      }, false);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.75), new THREE.MeshBasicMaterial({ map: tex }));
      const back = new THREE.Mesh(face.geometry, face.material);
      face.position.set(0, 8.6, 0.21);
      back.position.set(0, 8.6, -0.21);
      back.rotation.y = Math.PI;
      const fr = new THREE.Mesh(frameGeo, pm);
      fr.position.y = 8.6;
      const grp = new THREE.Group();
      grp.position.set(x, ctx.groundAt(x, z) - 0.1, z);
      grp.add(new THREE.Mesh(postGeo, pm), fr, face, back);
      grp.rotation.y = Math.atan2(T.px[i] - x, T.pz[i] - z);
      scene.add(grp);
      boards.push(grp);
      signs.push({ x, z, mat: face.material });
    }
    batch(scene, boards);
    anim.push((dt, t) => {
      signs.forEach((m, k) => {
        m.mat.color.setScalar(Math.sin(t * (1.3 + k * 0.2) + k) > -0.85 ? 1 : 0.35);
      });
    });
    // 三角錐
    const cones = [];
    for (const B2 of T.branches || []) for (let i = 0; i < B2.n; i += 9) {
      const p = edgePt(B2, i, B2.side * (B2.w[i] / 2 + 0.2), 0);
      cones.push({ x: p[0], y: p[1], z: p[2] });
    }
    addI(scene, instanced(PR.trafficCone(), lambertVC(), cones));
  },

  beach(ctx) {
    const { scene, rnd, anim, liq, T } = ctx;
    const hw = T.def.width / 2;
    const palms = [...scatter(ctx, 150, { maxSlope: 0.7, dry: 0.6, test: grove(12, 0.5, 0.025) }), ...scatter(ctx, 70, { maxSlope: 0.7, dry: 0.6 })];
    addI(scene, instanced(PR.palm(), lambertVC({ side: THREE.DoubleSide }), palms.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, s: 0.8 + rnd() * 0.5, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.1 }))));
    blobShadows(ctx, palms.map((p) => ({ ...p, sr: 3 })));
    const bushes = scatter(ctx, 170, { minD: hw + 4, dry: 1.8 });
    addI(scene, instanced(PR.bush('#23713a', '#79cc58', '#ff5f8a'), lambertVC(), bushes.map((p) => ({ x: p.x, y: p.y - 0.1, z: p.z, s: 0.75 + rnd() * 0.8, ry: rnd() * TAU }))));
    grassPatch(ctx, 700, '#4c9a3c', '#b3df78', { dry: 2.2 });
    // 海邊的大石頭
    rocks3(ctx, scatter(ctx, 95, { dry: -1.5, test: (x, h) => h < liq.y + 2.5 }), '#7f7a70', '#c2bbab', [1, 2.5], 0);
    // 沙灘傘與躺椅
    const umb = scatter(ctx, 40, { minD: hw + 6, maxSlope: 0.25, test: (x, h) => h < liq.y + 2.6 && h > liq.y + 0.4 });
    const ucols = ['#ff5a3c', '#ffb81f', '#1f9bd8', '#ff5fa8', '#18b59a'];
    ucols.forEach((c, k) => addI(scene, instanced(PR.beachSet(c, '#ffffff', ucols[(k + 2) % 5]), lambertVC({ side: THREE.DoubleSide }), umb.filter((_, q) => q % 5 === k).map((u) => ({ x: u.x, y: u.y, z: u.z, ry: rnd() * TAU, s: 1.05 })))));
    // 燈塔：找一個靠海、離路遠的地方
    const lh = scatter(ctx, 1, { minD: 40, maxSlope: 0.6, test: (x, h) => h < liq.y + 4 && h > liq.y + 0.8 })[0];
    if (lh) {
      const g = new THREE.Group();
      const lamp = new THREE.Mesh(lathe([[0.9, 0], [0.9, 2.1], [0, 2.1]], 14), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
      lamp.position.y = 25.8;
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 40, 16, 1, true).rotateZ(Math.PI / 2).translate(20, 0, 0), new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 26.9;
      g.add(new THREE.Mesh(PR.lighthouse(), lambertVC()), lamp, beam);
      g.position.set(lh.x, lh.y - 0.5, lh.z);
      scene.add(g);
      anim.push((dt) => (beam.rotation.y += dt * 0.8));
    }
    // 帆船
    const boats = [];
    const bGeo = ucols.map((c) => PR.sailboat(c)), bMat = lambertVC({ side: THREE.DoubleSide });
    for (let k = 0; k < 11; k++) {
      const s = scatter(ctx, 1, { wet: true, depth: 2.5, minD: 50 })[0];
      if (!s) continue;
      const g = new THREE.Mesh(bGeo[k % 5], bMat);
      g.scale.setScalar(1.25 + rnd() * 0.5);
      g.position.set(s.x, liq.y + 0.3, s.z);
      g.rotation.y = rnd() * TAU;
      scene.add(g);
      boats.push([g, rnd() * TAU]);
    }
    anim.push((dt, t) => {
      for (const [g, ph] of boats) {
        g.position.y = liq.y + 0.2 + Math.sin(t * 1.3 + ph) * 0.22;
        g.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
      }
    });
  },

  snow(ctx) {
    const { scene, rnd, T } = ctx;
    const hw = T.def.width / 2;
    const pines = [...scatter(ctx, 330, { maxSlope: 1.1, test: grove(21, 0.49) }), ...scatter(ctx, 80, { maxSlope: 1.1 })];
    const split = Math.floor(pines.length * 0.72);
    const put = (p) => ({ x: p.x, y: p.y - 0.15, z: p.z, s: 0.95 + rnd() * 0.95, ry: rnd() * TAU });
    addI(scene, instanced(PR.pine({ snow: true, dark: '#1d4a38', light: '#4f8a62' }), lambertVC(), pines.slice(0, split).map(put)), instanced(PR.pine({ dark: '#1a4636', light: '#5c9a74' }), lambertVC(), pines.slice(split).map(put)));
    blobShadows(ctx, pines.map((p) => ({ ...p, sr: 2.8 })), 2.4, 0.2);
    rocks3(ctx, scatter(ctx, 115, {}), '#5d6670', '#8b95a1', [1, 2], 0, '#ffffff');
    // 雪人（面向最近的路）
    const men = scatter(ctx, 14, { minD: hw + 6, maxD: 40, maxSlope: 0.3 });
    addI(scene, instanced(PR.snowman(), lambertVC(), men.map((p) => {
      const l = T.locate(p.x, p.z, p.y, -1, {});
      const i = l && l.i != null ? l.i : 0;
      return { x: p.x, y: p.y - 0.1, z: p.z, ry: Math.atan2(T.px[i] - p.x, T.pz[i] - p.z) + (rnd() - 0.5) * 0.5 };
    })));
    blobShadows(ctx, men.map((p) => ({ ...p, sr: 1.7 })));
    // 小木屋：窗戶亮著、煙囪冒煙
    const cabins = scatter(ctx, 8, { minD: 22, maxD: 140, maxSlope: 0.3 }).map((c) => ({ x: c.x, y: c.y - 0.25, z: c.z, ry: rnd() * TAU, s: 1.1 }));
    addI(scene, instanced(PR.cabin(), lambertVC(), cabins), instanced(PR.cabinGlow(), new THREE.MeshBasicMaterial({ vertexColors: true }), cabins));
    for (const c of cabins.slice(0, 4)) smokeColumn(ctx, c.x, c.y + 10, c.z, { n: 12, size: 7, h: 26, color: 0xdfe6ee, opacity: 0.35, speed: 0.06, drift: 8, spread: 0.12 });
    // 路邊的雪標（橘黑相間的長竿）
    const poles = [];
    for (let i = 0; i < T.n; i += 14) {
      for (const sg of [1, -1]) {
        const p = edgePt(T, i, sg * (T.w[i] / 2 + 1.5), 0);
        if (ctx.elev[0][i] > 2.5) continue;
        poles.push({ x: p[0], y: p[1] - 0.3, z: p[2] });
      }
    }
    const seg = (y, h, c) => PR.part(new THREE.CylinderGeometry(0.065, 0.065, h, 8), c, 0, y, 0);
    addI(scene, instanced(PR.model([seg(0.6, 1.2, '#ff7a1a'), seg(1.45, 0.5, '#1b1b1f'), seg(2.0, 0.6, '#ff7a1a'), PR.part(ball(0.09, 8, 6), '#ffffff', 0, 2.34, 0)]), lambertVC(), poles));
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
      // 山坡上的熔岩流：貼著地形的帶子，中間亮黃、兩側暗紅，往下越來越寬
      const flow = [];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + rnd() * 0.5, len = 0.5 + rnd() * 0.34;
        const pos = [], col = [], idx = [];
        const N = 60, cs = ['#7a1c08', '#ff5a10', '#ffc23a', '#ff5a10', '#7a1c08'].map((c) => col3(c));
        for (let q = 0; q <= N; q++) {
          const s = q / N, d = V.r * (0.09 + s * len);
          const ang = a + Math.sin(s * 9 + k) * 0.09 + Math.sin(s * 23 + k * 2) * 0.03;
          const w = (1.1 + s * 2.6) * (0.85 + 0.2 * Math.sin(s * 14 + k * 3)) * Math.sqrt(1 - smooth(0.93, 1, s) * 0.96);
          for (let j = 0; j < 5; j++) {
            const off = ((j - 2) / 2) * w;
            const x = V.x + Math.cos(ang) * d - Math.sin(ang) * off, z = V.z + Math.sin(ang) * d + Math.cos(ang) * off;
            pos.push(x, ctx.groundAt(x, z) + (j === 0 || j === 4 ? 0.1 : 0.7), z);
            col.push(cs[j].r, cs[j].g, cs[j].b);
            if (q && j) {
              const e = q * 5 + j;
              idx.push(e, e - 5, e - 1, e - 1, e - 5, e - 6);
            }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        flow.push({ geo: g, m: null });
      }
      scene.add(new THREE.Mesh(mergeGeos(flow), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    }
    const hw = T.def.width / 2;
    const trees = scatter(ctx, 130, { maxSlope: 0.8 });
    addI(scene, instanced(PR.deadTree(), lambertVC(), trees.map((p) => ({ x: p.x, y: p.y, z: p.z, s: 0.85 + rnd() * 0.7, ry: rnd() * TAU }))));
    // 火山岩、黑曜石晶簇
    rocks3(ctx, scatter(ctx, 170, {}), '#4a403d', '#8a7a72', [1, 2.6]);
    const spikes = scatter(ctx, 80, { minD: hw + 7 });
    addI(scene, instanced(PR.obsidian(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.2, envMap: ctx.env, flatShading: true }), spikes.map((p) => ({ x: p.x, y: p.y, z: p.z, s: 1.0 + rnd() * 1.3, ry: rnd() * TAU }))));
    // 會發光的岩縫：彎彎曲曲、兩頭尖
    const crack = [];
    for (let k = 0; k < 7; k++) crack.push([Math.sin(k * 2.1) * 0.22, k - 3]);
    const cg = [];
    crack.forEach(([x, z], k) => {
      if (!k) return;
      const [x0, z0] = crack[k - 1], w = (t) => 0.2 * Math.sin((Math.PI * t) / 6) + 0.01;
      cg.push(x0 - w(k - 1), 0, z0, x + w(k), 0, z, x0 + w(k - 1), 0, z0, x0 - w(k - 1), 0, z0, x - w(k), 0, z, x + w(k), 0, z);
    });
    const crackGeo = new THREE.BufferGeometry();
    crackGeo.setAttribute('position', new THREE.Float32BufferAttribute(cg, 3));
    const cracks = scatter(ctx, 110, { minD: hw + 4, maxSlope: 0.25 });
    addI(scene, instanced(crackGeo, new THREE.MeshBasicMaterial({ color: 0xff7a20, side: THREE.DoubleSide }), cracks.map((p) => ({ x: p.x, y: p.y + 0.12, z: p.z, s: [1 + rnd() * 1.5, 1, 0.6 + rnd() * 0.8], ry: rnd() * TAU }))));
    for (const pl of (def.liquid && def.liquid.pools) || []) smokeColumn(ctx, pl.x, def.liquid.y, pl.z, { n: 24, size: 50, h: 120, color: 0x6a3a2a, opacity: 0.3, speed: 0.04, drift: 20 });
    weather(ctx, 'ember');
  },

  inferno(ctx) {
    const { scene, rnd, anim, cx, cz, liq } = ctx;
    const away = (x, z, r) => !hitsRoad(ctx, x, z, r);
    // 從熔岩海冒出來的六角玄武岩柱群：中間高、旁邊低，緊緊擠在一起
    const cols = [];
    for (let k = 0; k < 80; k++) {
      const x = cx + (rnd() - 0.5) * 900, z = cz + (rnd() - 0.5) * 900;
      if (!away(x, z, 16)) continue;
      const r = 1.7 + rnd() * 0.9, H = 7 + rnd() * 24;
      const turn = rnd();
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [2, -1], [1, 1], [-2, 1], [-1, 2]]) {
        if ((a || b) && rnd() < 0.22) continue;
        const px = r * 1.74 * (a + b / 2), pz = r * 1.51 * b, c = Math.cos(turn), s = Math.sin(turn);
        const far = Math.hypot(px, pz) / (r * 3.4);
        const v = 0.26 + rnd() * 0.12;
        cols.push({ x: x + px * c + pz * s, y: liq.y - 2, z: z - px * s + pz * c, s: [r * 0.98, H * (1 - far * 0.6) * (0.8 + rnd() * 0.35) + 2, r * 0.98], ry: turn, c: new THREE.Color(v * 1.12, v * 0.98, v * 0.95) });
      }
    }
    addI(scene, instanced(PR.basalt(), lambertVC(), cols));
    // 漂浮的火山岩（底部是燒紅的）
    const lists = [[], [], []];
    for (let k = 0; k < 44; k++) {
      const x = cx + (rnd() - 0.5) * 800, z = cz + (rnd() - 0.5) * 800;
      if (!away(x, z, 20)) continue;
      const s = 4 + rnd() * 7;
      lists[k % 3].push({ x, y: ctx.minY - 10 + rnd() * 50, z, s: [s, s * 0.8, s], ry: rnd() * TAU });
    }
    const rm = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a1208 });
    lists.forEach((l, k) => {
      const im = instanced(PR.lavaRock(k + 1), rm, l);
      if (!im) return;
      im.userData.whole = true; // 整群一起上下漂，不能切
      scene.add(im);
      anim.push((dt, t) => (im.position.y = Math.sin(t * 0.5 + k * 2) * 1.6));
    });
    for (let k = 0; k < 5; k++) {
      const x = cx + (rnd() - 0.5) * 900, z = cz + (rnd() - 0.5) * 900;
      if (away(x, z, 30)) smokeColumn(ctx, x, liq.y, z, { n: 26, size: 60, h: 200, color: 0x4a2a22, opacity: 0.45, speed: 0.03 });
    }
    weather(ctx, 'ember');
  },

  sky(ctx) {
    const { scene, T, rnd, anim, cx, cz, minY } = ctx;
    const clear = (x, y, z, r, h) => {
      for (let i = 0; i < T.n; i += 5) if (Math.hypot(T.px[i] - x, T.pz[i] - z) < r && Math.abs(T.py[i] - y) < h) return false;
      return true;
    };
    // 下方雲海
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshBasicMaterial({ color: 0xe4ecff }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = minY - 74;
    scene.add(sea);
    const puffs = [[], [], []];
    for (let c = 0; c < 210; c++) {
      const x = cx + (rnd() - 0.5) * 1700, z = cz + (rnd() - 0.5) * 1700;
      const high = rnd() < 0.22;
      const y = high ? minY + 34 + rnd() * 80 : minY - 74 + rnd() * 8;
      const s = high ? 9 + rnd() * 13 : 30 + rnd() * 42;
      if (!clear(x, y, z, 16 + s * 1.3, 18 + s * 0.7)) continue;
      puffs[c % 3].push({ x, y, z, s: [s * (1 + rnd() * 0.3), s * (high ? 0.7 : 0.62), s], ry: rnd() * TAU });
    }
    const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8fa3d8, emissiveIntensity: 0.55 });
    puffs.forEach((l, k) => addI(scene, instanced(PR.cloud(k + 1), cloudMat, l)));
    // 漂浮小島：草地、樹、有的有瀑布
    const isles = [[], [], []], trees = [], pines = [], bushes = [], falls = [], stones = [];
    for (let c = 0; c < 34; c++) {
      const x = cx + (rnd() - 0.5) * 1000, z = cz + (rnd() - 0.5) * 1000;
      const s = 9 + rnd() * 17, y = minY - 20 + rnd() * 60;
      if (!clear(x, y, z, 26 + s, 1e9)) continue;
      const ry = rnd() * TAU;
      isles[c % 3].push({ x, y, z, s, ry });
      const top = y + s * 0.13;
      const n = 3 + ((s / 4) | 0);
      for (let k = 0; k < n; k++) {
        const a = rnd() * TAU, d = s * (0.15 + rnd() * 0.6);
        const o = { x: x + Math.cos(a) * d, y: top, z: z + Math.sin(a) * d, ry: rnd() * TAU };
        const q = rnd();
        if (q < 0.45) trees.push({ ...o, s: 0.55 + rnd() * 0.5, c: rnd() < 0.35 ? new THREE.Color(1.75, 0.8, 1.35) : new THREE.Color(1, 1, 1) });
        else if (q < 0.7) pines.push({ ...o, s: 0.6 + rnd() * 0.5 });
        else if (q < 0.9) bushes.push({ ...o, s: 0.8 + rnd() * 0.8 });
        else stones.push({ ...o, s: 0.8 + rnd() });
      }
      if (rnd() < 0.5) {
        const a = rnd() * TAU;
        falls.push({ x: x + Math.sin(a) * s * 0.9, y: y + s * 0.06, z: z + Math.cos(a) * s * 0.9, s: [s * 0.7, s, s * 0.45], ry: a });
      }
    }
    isles.forEach((l, k) => addI(scene, instanced(PR.island(k + 1), lambertVC(), l)));
    addI(scene,
      instanced(PR.broadleaf('#2f8f55', '#b4ef7a'), lambertVC(), trees),
      instanced(PR.pine({ dark: '#2a7a5a', light: '#8fe08a' }), lambertVC(), pines),
      instanced(PR.bush('#2f8f4f', '#a4e878', '#ffd6ea'), lambertVC(), bushes),
      instanced(PR.rock(4, '#a596b8', '#e2d6ea'), lambertVC(), stones));
    // 瀑布：水紋往下流
    const wt = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = 'rgba(150,215,255,0.8)';
      g.fillRect(0, 0, w, h);
      const r = seeded(6);
      for (let k = 0; k < 46; k++) {
        g.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.6})`;
        g.fillRect(r() * w, r() * h, 2 + r() * 4, 14 + r() * 40);
      }
    });
    addI(scene, instanced(PR.waterfall(), new THREE.MeshBasicMaterial({ map: wt, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }), falls));
    // 熱氣球
    const pal = [['#ff4d7f', '#ffd23f'], ['#2a8cff', '#ffffff'], ['#ff8a2a', '#8a4dff'], ['#18b59a', '#fff06a']];
    const balloons = [];
    const bg = pal.map(([a, b]) => PR.balloon(a, b)), bm = lambertVC({ side: THREE.DoubleSide });
    for (let c = 0; c < 14; c++) {
      const x = cx + (rnd() - 0.5) * 900, z = cz + (rnd() - 0.5) * 900, y = minY + 20 + rnd() * 70;
      if (!clear(x, y, z, 24, 26)) continue;
      const g = new THREE.Mesh(bg[c % 4], bm);
      g.position.set(x, y, z);
      g.rotation.y = rnd() * TAU;
      g.scale.setScalar(0.85 + rnd() * 0.5);
      scene.add(g);
      balloons.push([g, y, rnd() * TAU]);
    }
    anim.push((dt, t) => {
      wt.offset.y = (t * 0.55) % 1;
      for (const [g, y, ph] of balloons) g.position.y = y + Math.sin(t * 0.4 + ph) * 3;
    });
    // 彩虹：柔邊
    const rb = canvasTex(4, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      ['rgba(255,70,70,0)', '#ff5050', '#ffa040', '#ffe650', '#5ad66a', '#46b4ff', '#6a6aff', 'rgba(176,80,255,0)'].forEach((c, k, l) => gr.addColorStop(k / (l.length - 1), c));
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }, false);
    const rainbow = new THREE.Mesh(new THREE.RingGeometry(255, 305, 96, 1, 0, Math.PI), new THREE.MeshBasicMaterial({ map: rb, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    const uv = rainbow.geometry.attributes.uv;
    const pos = rainbow.geometry.attributes.position;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.5, (Math.hypot(pos.getX(k), pos.getY(k)) - 255) / 50);
    rainbow.position.set(cx + 500, minY - 60, cz - 400);
    rainbow.rotation.y = -0.6;
    scene.add(rainbow);
  },
};

/* 三種形狀的石頭輪流擺；size = [最小, 額外]，sink = 埋進土裡多少 */
function rocks3(ctx, list, base, top, size, sink = 0.1, cap) {
  const { scene, rnd } = ctx;
  for (let v = 0; v < 3; v++) {
    addI(scene, instanced(PR.rock(v + 2, base, top, { cap }), lambertVC(), list.filter((_, k) => k % 3 === v).map((p) => {
      const s = size[0] + rnd() * rnd() * size[1] * 1.4;
      return { x: p.x, y: p.y + s * 0.3 - sink, z: p.z, s: [s, s * (0.6 + rnd() * 0.35), s * (0.75 + rnd() * 0.4)], ry: rnd() * TAU };
    })));
  }
  blobShadows(ctx, list.map((p) => ({ ...p, sr: size[0] * 1.7 })));
}
// 路邊的草叢
function grassPatch(ctx, n, c0, c1, o = {}) {
  const { scene, rnd, T } = ctx;
  const list = scatter(ctx, n, { minD: T.def.width / 2 + 2.6, maxD: 60, ...o });
  addI(scene, instanced(PR.grassTuft(c0, c1), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), list.map((p) => ({ x: p.x, y: p.y - 0.03, z: p.z, s: 0.9 + rnd() * 1.1, ry: rnd() * TAU }))));
}

/*
 * 夜市的大樓：四種外牆（玻璃帷幕、辦公大樓、公寓、磚樓）+ 臨街店面 + 屋頂設備
 * 一格 = 4 公尺寬、一層 4 公尺高
 */
function facade(style) {
  const S = 512, COL = 6, ROW = 8, cw = S / COL, rh = S / ROW;
  const draw = (lit) => (g) => {
    const r = seeded(style * 17 + 5);
    g.fillStyle = lit ? '#000' : ['#23324f', '#a3abbc', '#c4ab98', '#a5685a'][style];
    g.fillRect(0, 0, S, S);
    const warm = () => `rgb(255,${196 + ((r() * 46) | 0)},${112 + ((r() * 70) | 0)})`;
    const cool = () => `rgb(${168 + ((r() * 50) | 0)},${214 + ((r() * 26) | 0)},255)`;
    for (let y = 0; y < ROW; y++) {
      const Y = y * rh;
      if (style === 0) {
        // 玻璃帷幕：整層連續的窗帶
        if (!lit) {
          const gr = g.createLinearGradient(0, Y, 0, Y + rh);
          gr.addColorStop(0, '#3c5684');
          gr.addColorStop(1, '#1c2a46');
          g.fillStyle = gr;
          g.fillRect(0, Y + 9, S, rh - 9);
          g.fillStyle = '#121a2c';
          g.fillRect(0, Y, S, 9);
          g.fillStyle = '#4a6494';
          for (let x = 0; x < S; x += cw / 3) g.fillRect(x, Y + 9, 2, rh - 9);
        }
        for (let run = 0; run < 2; run++) {
          const a = Math.floor(r() * 18), n = 2 + Math.floor(r() * 7), c = r() < 0.55 ? cool() : warm(), on = r() < 0.55;
          if (lit && on) for (let k = 0; k < n; k++) {
            g.globalAlpha = 0.55 + ((k * 7) % 5) * 0.09;
            g.fillStyle = c;
            g.fillRect(((a + k) % 18) * (cw / 3) + 3, Y + 12, cw / 3 - 4, rh - 18);
          }
          g.globalAlpha = 1;
        }
        continue;
      }
      for (let x = 0; x < COL; x++) {
        const X = x * cw;
        const on = r() < [0, 0.32, 0.42, 0.34][style], c = style === 1 ? (r() < 0.5 ? cool() : warm()) : warm(), q = r();
        if (style === 1) {
          // 辦公大樓：直柱 + 兩扇窗
          if (!lit) {
            g.fillStyle = '#7e8798';
            g.fillRect(X, Y, 9, rh);
            g.fillStyle = '#8f97a7';
            g.fillRect(X, Y, cw, 7);
          }
          for (let k = 0; k < 2; k++) {
            g.fillStyle = lit ? (on || (q < 0.12 && k) ? c : '#000') : '#1d2536';
            g.fillRect(X + 15 + k * 35, Y + 14, 29, rh - 22);
          }
          if (lit && on) {
            g.fillStyle = 'rgba(0,0,0,0.4)'; // 百葉窗
            g.fillRect(X + 15, Y + 14, 64, q * 26);
          }
        } else if (style === 2) {
          // 公寓：落地窗 + 陽台
          g.fillStyle = lit ? (on ? c : '#000') : '#2a2b38';
          g.fillRect(X + 14, Y + 10, cw - 28, rh - 20);
          if (lit && on) {
            g.fillStyle = 'rgba(60,20,10,0.45)'; // 窗簾
            g.fillRect(X + 14, Y + 10, (cw - 28) * (0.15 + q * 0.3), rh - 20);
          }
          if (!lit) {
            g.fillStyle = '#ded0c2';
            g.fillRect(X + (cw - 4) / 2, Y + 10, 4, rh - 20);
            g.fillStyle = '#8d7a6c';
            g.fillRect(X + 6, Y + rh - 11, cw - 12, 11);
          }
          g.fillStyle = lit ? '#000' : '#f0e6da';
          g.fillRect(X + 6, Y + rh - 28, cw - 12, 4);
          for (let k = 0; k < 9; k++) g.fillRect(X + 8 + k * 8.4, Y + rh - 28, 2, 18);
        } else {
          // 磚樓：拱形窗
          if (!lit) {
            g.fillStyle = 'rgba(60,20,14,0.22)';
            for (let k = 0; k < 8; k++) g.fillRect(X, Y + k * 8, cw, 1.5);
          }
          g.fillStyle = lit ? '#000' : '#e8d8c4';
          g.beginPath();
          g.roundRect(X + 22, Y + 9, cw - 44, rh - 17, [18, 18, 2, 2]);
          g.fill();
          g.fillStyle = lit ? (on ? c : '#000') : '#232433';
          g.beginPath();
          g.roundRect(X + 27, Y + 14, cw - 54, rh - 25, [14, 14, 0, 0]);
          g.fill();
          g.fillStyle = lit ? '#000' : '#e8d8c4';
          g.fillRect(X + cw / 2 - 1.5, Y + 14, 3, rh - 25);
          g.fillRect(X + 27, Y + 32, cw - 54, 3);
        }
      }
    }
  };
  return new THREE.MeshLambertMaterial({ map: canvasTex(S, S, draw(false)), emissiveMap: canvasTex(S, S, draw(true)), emissive: 0xffffff, emissiveIntensity: 0.95, vertexColors: true });
}
function shopTexture() {
  const words = ['CAFE', 'RAMEN', 'ARCADE', 'PIZZA', 'KARAOKE', 'BOBA', 'RECORDS', 'NOODLE'];
  const cols = ['#ff3d9a', '#29e0ff', '#ffd23f', '#7dff9b', '#ff7a3d', '#b07dff'];
  return canvasTex(2048, 160, (g, W, H) => {
    const w = W / words.length;
    words.forEach((t, k) => {
      const x = k * w, c = cols[k % cols.length];
      g.fillStyle = '#20222e';
      g.fillRect(x, 0, w, H);
      g.fillStyle = c;
      g.fillRect(x + 6, 6, w - 12, 46);
      g.fillStyle = '#14151d';
      g.font = '900 36px "GP Display", "Arial Black", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, x + w / 2, 31);
      // 條紋遮雨棚
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i % 2 ? '#e9e9ee' : c;
        g.fillRect(x + 6 + (i * (w - 12)) / 12, 52, (w - 12) / 12, 17);
      }
      // 亮著的櫥窗與門
      const gr = g.createLinearGradient(0, 70, 0, H);
      gr.addColorStop(0, '#ffe9b8');
      gr.addColorStop(1, '#d98a3a');
      g.fillStyle = gr;
      g.fillRect(x + 14, 72, w - 92, H - 88);
      g.fillRect(x + w - 66, 72, 48, H - 72);
      g.fillStyle = 'rgba(50,20,20,0.55)';
      for (let i = 0; i < 4; i++) g.fillRect(x + 26 + i * 38, 112 - ((i * 13) % 20), 20, H - 128 + ((i * 13) % 20));
      g.fillStyle = '#20222e';
      g.fillRect(x + 14 + (w - 92) / 2, 72, 4, H - 88);
    });
  });
}
function cityBlocks(ctx) {
  const { scene, rnd, bounds, anim } = ctx;
  const buf = [0, 1, 2, 3, 4].map(() => ({ pos: [], uv: [], col: [], idx: [] }));
  const roofs = [], neon = [], beacons = [];
  // 四面牆；一格窗戶大小固定，寬度湊成整數格
  const walls = (B, x, y, z, sx, sy, sz, ry, tint, uw, vh, u0 = 0, v0 = 0) => {
    const cs = Math.cos(ry), sn = Math.sin(ry), c = col3(tint);
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = B.pos.length / 3, w = nx ? sz : sx, d = nx ? sx : sz;
      for (const [a, h] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        const lx = nx ? (nx * d) / 2 : (nz * a * w) / 2, lz = nx ? (-nx * a * w) / 2 : (nz * d) / 2;
        B.pos.push(x + lx * cs + lz * sn, y + h * sy, z - lx * sn + lz * cs);
        B.uv.push(u0 + ((a + 1) / 2) * (uw(w)), v0 + h * vh(sy));
        const k = 0.72 + 0.28 * h; // 下面暗一點
        B.col.push(c.r * k, c.g * k, c.b * k);
      }
      B.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  };
  const tints = [['#ffffff', '#b9d2ff', '#a8f0ff'], ['#ffffff', '#cfd6e6', '#e6dccb'], ['#ffffff', '#ffd9c0', '#d5e2ea'], ['#ffffff', '#ffc9b0', '#d8b6a8']];
  const neonC = [0xff3d9a, 0x29e0ff, 0xffd23f, 0xb07dff, 0x7dff9b];
  const cell = (w) => Math.max(1, Math.round(w / 4)) / 6;
  const tower = (style, x, y, z, sx, h, sz, ry, tint) => {
    h = Math.round(h / 4) * 4;
    walls(buf[style], x, y, z, sx, h, sz, ry, tint, cell, (q) => q / 32, Math.floor(rnd() * 6) / 6, Math.floor(rnd() * 8) / 8);
    // 女兒牆與屋頂
    roofs.push({ x, y: y + h + 0.35, z, s: [sx + 0.7, 0.9, sz + 0.7], ry, c: ['#39435c', '#6f7687', '#8a7a6e', '#6e4a42'][style] });
    return y + h;
  };
  const G = 30;
  for (let gx = bounds.minx + 30; gx < bounds.maxx - 30; gx += G) {
    for (let gz = bounds.minz + 30; gz < bounds.maxz - 30; gz += G) {
      if (rnd() < 0.1) continue;
      const sx = 4 * Math.round(3 + rnd() * 3.4), sz = 4 * Math.round(3 + rnd() * 3.4);
      const x = gx + (rnd() - 0.5) * 6, z = gz + (rnd() - 0.5) * 6;
      const r = Math.hypot(sx, sz) / 2;
      if (hitsRoad(ctx, x, z, r + 4)) continue;
      const d = ctx.terrain.at(x, z).d;
      const hgt = 14 + rnd() * 26 + smooth(20, 200, d) * rnd() * 74;
      const style = hgt > 46 ? (rnd() < 0.65 ? 0 : 1) : 1 + ((rnd() * 3) | 0);
      const tint = tints[style][(rnd() * 3) | 0];
      let y = ctx.groundAt(x, z) - 0.5;
      if (d < 75) {
        // 臨街店面
        walls(buf[4], x, y, z, sx + 1.2, 5.2, sz + 1.2, 0, '#ffffff', (w) => w / 64, () => 1, Math.floor(rnd() * 8) / 8);
        roofs.push({ x, y: y + 5.35, z, s: [sx + 1.8, 0.4, sz + 1.8], c: '#2c303d' });
        y += 5.2;
      }
      let top;
      if (hgt > 34 && rnd() < 0.6) {
        // 退縮：下半寬、上半窄
        const k = 0.5 + rnd() * 0.2;
        top = tower(style, x, y, z, sx, hgt * k, sz, 0, tint);
        const nx = Math.max(8, 4 * Math.round((sx * 0.7) / 4)), nz = Math.max(8, 4 * Math.round((sz * 0.7) / 4));
        top = tower(style, x, top, z, nx, hgt * (1 - k), nz, 0, tint);
        if (style === 0) {
          // 大樓邊角的燈條
          const c = neonC[(rnd() * 5) | 0], h2 = top - y;
          for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) neon.push({ x: x + (a * nx) / 2, y: top - (h2 * (1 - k)) / 2, z: z + (b * nz) / 2, s: [0.34, h2 * (1 - k), 0.34], c });
          neon.push({ x, y: top + 0.9, z, s: [nx + 0.9, 0.3, nz + 0.9], c });
        }
      } else top = tower(style, x, y, z, sx, hgt, sz, 0, tint);
      // 屋頂設備：冷氣、水塔、天線
      if (rnd() < 0.7) roofs.push({ x: x + (rnd() - 0.5) * sx * 0.3, y: top + 1.6, z: z + (rnd() - 0.5) * sz * 0.3, s: [2 + rnd() * 2, 2, 2 + rnd() * 2], c: '#9aa2b2' });
      if (rnd() < 0.35) roofs.push({ x: x - sx * 0.18, y: top + 2.4, z: z + sz * 0.15, s: [2.4, 3.6, 2.4], c: '#7c5a48' });
      if (hgt > 40 && rnd() < 0.7) {
        const ah = 6 + rnd() * 9;
        roofs.push({ x, y: top + ah / 2, z, s: [0.35, ah, 0.35], c: '#c9ced8' });
        beacons.push(x, top + ah + 0.4, z);
      }
    }
  }
  // 遠方天際線
  const R0 = ctx.radius + 320;
  for (let k = 0; k < 200; k++) {
    const a = (k / 200) * TAU + rnd() * 0.02;
    const rr = R0 + rnd() * 380;
    const s = 4 * Math.round(5 + rnd() * 7);
    const x = ctx.cx + Math.cos(a) * rr, z = ctx.cz + Math.sin(a) * rr;
    const style = (rnd() * 3) | 0;
    const top = tower(style, x, ctx.terrain.baseY - 1, z, s, 40 + rnd() * 160, s, a, tints[style][(rnd() * 3) | 0]);
    if (rnd() < 0.3) {
      roofs.push({ x, y: top + 9, z, s: [0.8, 18, 0.8], c: '#c9ced8' });
      beacons.push(x, top + 18.5, z);
    }
  }
  const mats = [facade(0), facade(1), facade(2), facade(3), new THREE.MeshBasicMaterial({ map: shopTexture(), vertexColors: true })];
  buf.forEach((B, k) => {
    if (!B.idx.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    geo.setIndex(B.idx);
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, mats[k]));
  });
  addI(scene, instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), roofs), instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), neon));
  // 天線頂端的紅色警示燈
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3));
  const bm = new THREE.PointsMaterial({ map: glowTexture(), color: 0xff3030, size: 9, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Points(bg, bm));
  anim.push((dt, t) => (bm.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4))));
}

function rockArchGeo(hw, thick, seed) {
  const g = new THREE.TorusGeometry(hw, thick, 9, 34, Math.PI);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = 1 + (hash2(Math.round(_v.x * 3) + seed, Math.round(_v.y * 3) + Math.round(_v.z * 3) * 7) - 0.5) * 0.12;
    p.setXYZ(i, _v.x * k, _v.y * k * 1.25, _v.z * (1 + (k - 1) * 3));
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* 等待區（上帝視角的有限場地）                                             */
/* ------------------------------------------------------------------ */
function arenaScene() {
  const A = ARENA;
  const scene = new THREE.Scene();
  const aimSun = simpleLights(scene, { sky: 0x2a2140, fog: 0x2a2140, fogNear: 200, fogFar: 600, hemi: [0xfff4e8, 0x5a4a7a, 1.35], sun: [0xffffff, 2.2] });
  const env = envTexture({ top: '#dfe6ff', mid: '#8f86c8', hor: '#f3e9ff', ground: '#3f6fae', sun: [0.5, 1, 0.3], sunPow: 12, cloud: 0.3, strip: 1.2 });
  const rnd = seeded(77);
  const vc = new THREE.MeshLambertMaterial({ vertexColors: true });
  const vc2 = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  // 地板：有小山丘（跳台另外做）
  const K = 1024 / (A.hx * 2); // 一公尺幾個像素
  const floorTex = canvasTex(2048, Math.round(A.hz * 2 * K * 2), (g, W, H) => {
    g.scale(2, 2);
    const w = W / 2, h = H / 2;
    const s = K * 4;
    for (let y = 0, j = 0; y < h; y += s, j++) for (let x = 0, i = 0; x < w; x += s, i++) {
      g.fillStyle = (i + j) % 2 ? '#3d8bd9' : '#4796e4';
      g.fillRect(x, y, s + 1, s + 1);
    }
    // 外圈賽道線、紅白路緣
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5;
    g.beginPath();
    g.roundRect(26, 26, w - 52, h - 52, 60);
    g.stroke();
    g.setLineDash([22, 22]);
    g.lineWidth = 9;
    g.strokeStyle = '#ff4d6d';
    g.beginPath();
    g.roundRect(14, 14, w - 28, h - 28, 70);
    g.stroke();
    g.lineDashOffset = 22;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.setLineDash([]);
    // 中央標誌：圓圈 + 黑白格 + 方向盤
    g.save();
    g.translate(w / 2, h / 2);
    g.fillStyle = '#2f78c4';
    g.beginPath();
    g.arc(0, 0, 116, 0, TAU);
    g.fill();
    for (let k = 0; k < 40; k++) for (let q = 0; q < 2; q++) {
      g.fillStyle = (k + q) % 2 ? '#ffffff' : '#1d2433';
      g.beginPath();
      g.arc(0, 0, 116 - q * 9, (k / 40) * TAU, ((k + 1) / 40) * TAU);
      g.arc(0, 0, 107 - q * 9, ((k + 1) / 40) * TAU, (k / 40) * TAU, true);
      g.fill();
    }
    g.strokeStyle = '#ffd23f';
    g.lineCap = 'round';
    g.lineWidth = 17;
    g.beginPath();
    g.arc(0, 0, 62, 0, TAU);
    g.stroke();
    g.lineWidth = 13;
    for (const a of [Math.PI / 2, Math.PI * 1.08, -Math.PI * 0.08]) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 60, Math.sin(a) * 60);
      g.stroke();
    }
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(0, 0, 20, 0, TAU);
    g.fill();
    g.restore();
    // 停車格
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 4;
    for (let k = 0; k < 8; k++) {
      const x = 118 + k * 44;
      g.beginPath();
      g.moveTo(x, h - 112);
      g.lineTo(x, h - 52);
      g.stroke();
    }
    g.font = '900 60px "GP Display", "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillText('GYRO PARTY', w * 0.34, 92);
    // 輪胎痕
    const r = seeded(5);
    g.lineCap = 'butt';
    for (let k = 0; k < 16; k++) {
      const x = r() * w, y = r() * h, R = 40 + r() * 110, a = r() * TAU, l = 0.5 + r() * 1.3;
      g.strokeStyle = `rgba(14,26,52,${0.1 + r() * 0.12})`;
      g.lineWidth = 5;
      for (const d of [0, 19]) {
        g.beginPath();
        g.arc(x, y, R + d, a, a + l);
        g.stroke();
      }
    }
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
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: floorTex })));

  // 跳台：木板台面 + 黃黑側邊 + 往上的箭頭
  const topTex = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#ffc928';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,70,0,0.16)';
    for (let y = 0; y < h; y += 42) g.fillRect(0, y, w, 4);
    g.fillStyle = '#1d1e24';
    for (let y = 40; y < h; y += 150) {
      g.beginPath();
      g.moveTo(w / 2, y);
      g.lineTo(w / 2 + 66, y + 58);
      g.lineTo(w / 2 + 66, y + 98);
      g.lineTo(w / 2, y + 40);
      g.lineTo(w / 2 - 66, y + 98);
      g.lineTo(w / 2 - 66, y + 58);
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 14, h);
    g.fillRect(w - 14, 0, 14, h);
  }, false);
  const topMat = new THREE.MeshLambertMaterial({ map: topTex });
  const sideMat = new THREE.MeshLambertMaterial({ map: hazardTexture(), side: THREE.DoubleSide });
  for (const r of A.ramps) {
    const N = 14;
    const top = [], tuv = [], ti = [], side = [], suv = [], si = [];
    for (let k = 0; k <= N; k++) {
      const u = (k / N) * r.len;
      const h = r.h * (k / N) ** 1.6 + 0.02;
      top.push(-r.w / 2, h, u, r.w / 2, h, u);
      tuv.push(1, k / N, 0, k / N);
      side.push(-r.w / 2, h, u, -r.w / 2, 0, u, r.w / 2, h, u, r.w / 2, 0, u);
      suv.push(u / 2.4, h / 1.2, u / 2.4, 0, u / 2.4, h / 1.2, u / 2.4, 0);
      if (k > 0) {
        const a = (k - 1) * 2, b = k * 2;
        ti.push(a, b, a + 1, a + 1, b, b + 1);
        const c = (k - 1) * 4, d = k * 4;
        si.push(c, d, c + 1, d, d + 1, c + 1, c + 2, c + 3, d + 2, d + 2, c + 3, d + 3);
      }
    }
    // 後面
    const e = side.length / 3;
    side.push(-r.w / 2, r.h, r.len, r.w / 2, r.h, r.len, r.w / 2, 0, r.len, -r.w / 2, 0, r.len);
    suv.push(0, r.h / 1.2, r.w / 2.4, r.h / 1.2, r.w / 2.4, 0, 0, 0);
    si.push(e, e + 1, e + 2, e, e + 2, e + 3);
    for (const [P, U, I, mat] of [[top, tuv, ti, topMat], [side, suv, si, sideMat]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.position.set(r.x, 0, r.z);
      m.rotation.y = r.dir;
      m.castShadow = true;
      scene.add(m);
    }
  }

  // 圍牆：一塊一塊紅白相間的充填式護欄，四角收圓
  const blocks = [];
  const add = (x, z, ry, k) => blocks.push({ x, y: 0, z, ry, c: k % 2 ? '#ffffff' : '#ff4d6d' });
  const nx = Math.round((A.hx * 2 + 1) / 3), nz = Math.round((A.hz * 2 + 1) / 3);
  for (let k = 0; k <= nx; k++) for (const s of [1, -1]) add(lerp(-A.hx - 0.5, A.hx + 0.5, k / nx), s * (A.hz + 0.7), 0, k);
  for (let k = 1; k < nz; k++) for (const s of [1, -1]) add(s * (A.hx + 0.7), lerp(-A.hz - 0.5, A.hz + 0.5, k / nz), Math.PI / 2, k);
  const wall = instanced(PR.model([
    PR.part(rbox(3.0, 1.7, 1.0, 0.22, 2), '#ffffff', 0, 0.85, 0), PR.part(rbox(3.02, 0.5, 1.24, 0.16, 2), '#e8e8ee', 0, 0.26, 0), PR.part(rbox(0.5, 0.3, 0.6, 0.1, 1), '#c9c9d2', 0, 1.72, 0),
  ]), vc, blocks);
  wall.castShadow = true;
  scene.add(wall);

  // 外圍：深色地面、一圈人行道、觀眾席、輪胎堆、旗子
  const out = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshLambertMaterial({ color: 0x3a2f55 }));
  out.rotation.x = -Math.PI / 2;
  out.position.y = -0.12;
  const apron = new THREE.Mesh(rbox(A.hx * 2 + 34, 0.2, A.hz * 2 + 34, 0.1, 1), new THREE.MeshLambertMaterial({ color: 0x4c3f6e }));
  apron.position.y = -0.14;
  scene.add(out, apron);
  const tires = [], flags = [], cones = [];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    for (const [a, b] of [[2.6, 2.6], [4.5, 2.4], [2.4, 4.5]]) tires.push({ x: sx * (A.hx + a), y: 0, z: sz * (A.hz + b), ry: rnd() * TAU });
  }
  const fc = ['#ff4d6d', '#ffd23f', '#46c8ff', '#6fe08a', '#b07dff'];
  for (let k = 0; k <= 8; k++) for (const s of [1, -1]) {
    if (k === 0 || k === 8) continue;
    flags.push({ x: lerp(-A.hx, A.hx, k / 8), y: 0, z: s * (A.hz + 2.6), s: 1.05, c: fc[(k + (s > 0 ? 0 : 2)) % 5], ry: 0.3 });
  }
  for (let k = 1; k < 6; k++) for (const s of [1, -1]) cones.push({ x: s * (A.hx + 3), y: 0, z: lerp(-A.hz, A.hz, k / 6), s: 1.5 });
  scene.add(instanced(PR.tireStack(4, '#ffd23f'), vc, tires), instanced(PR.featherFlag(), vc2, flags), instanced(PR.trafficCone(), vc, cones));

  // 四面看台與觀眾
  const stands = [];
  const crowd = [[], [], []];
  const pal = ['#ff5d5d', '#ffd23f', '#46c8ff', '#ffffff', '#6fe08a', '#b07dff', '#ff9a3d', '#2a7fff'];
  const skins = ['#ffd9b8', '#f2bd94', '#d99a6c', '#a86f47', '#7a4b2e'], hairs = ['#2a1c14', '#4a2f1c', '#8a5a2c', '#d8a94a', '#1c1c22', '#ff4d6d', '#ffffff'];
  const row = [];
  for (let t = 0; t < 4; t++) {
    row.push(PR.part(new THREE.BoxGeometry(6, 0.7 + t * 0.7, 1.4), t % 2 ? '#7565a6' : '#8474b8', 0, (0.7 + t * 0.7) / 2, t * 1.4));
    for (let q = 0; q < 7; q++) row.push(PR.part(new THREE.BoxGeometry(0.6, 0.45, 0.1), q % 2 ? '#ff4d6d' : '#ffffff', -2.55 + q * 0.85, 0.7 + t * 0.7 + 0.3, t * 1.4 + 0.5));
  }
  const place = (cx, cz, ry) => {
    stands.push({ x: cx, y: -0.05, z: cz, ry });
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let t = 0; t < 4; t++) for (let q = 0; q < 7; q++) {
      if (rnd() < 0.2) continue;
      const lx = -2.55 + q * 0.85, lz = t * 1.4 + 0.1;
      crowd[(rnd() * 3) | 0].push([{ x: cx + lx * c + lz * s, y: 0.7 + t * 0.7, z: cz - lx * s + lz * c, ry: ry + Math.PI + (rnd() - 0.5) * 0.6, s: 1.25 }, pal[(rnd() * 8) | 0], skins[(rnd() * 5) | 0], hairs[(rnd() * 7) | 0]]);
    }
  };
  for (let k = 0; k < 12; k++) for (const s of [1, -1]) place(lerp(-37, 37, k / 11), s * (A.hz + 5), s > 0 ? 0 : Math.PI);
  for (let k = 0; k < 7; k++) for (const s of [1, -1]) place(s * (A.hx + 5.5), lerp(-20, 20, k / 6), s * (Math.PI / 2));
  scene.add(instanced(PR.model(row), vc, stands));
  crowd.forEach((l, pose) => {
    addI(scene, instanced(PR.personBody(pose), vc, l.map(([o, c]) => ({ ...o, c }))), instanced(PR.personHead(pose), vc, l.map(([o, , c]) => ({ ...o, c }))), instanced(PR.personHair(), vc, l.map(([o, , , c]) => ({ ...o, c }))));
  });
  receiveAll(scene);
  aimSun(0, 0, 0);
  return { scene, env, aimSun };
}
