/*
 * 道具：說明文字 + 裝在車上的 3D 模型 + 子彈/飛彈/地雷/道具箱的模型
 * 每個道具都有實際模型裝在車上，一看就知道現在拿到什麼
 */
import * as THREE from '../../vendor/three.module.min.js';

export const ITEM_INFO = {
  rocket: { name: '火箭推進', icon: '🚀', col: '#ff7a3d', how: '自動', desc: '立刻爆衝加速' },
  shield: { name: '防護罩', icon: '🛡️', col: '#46e0ff', how: '自動', desc: '9 秒內擋掉所有攻擊' },
  tesla: { name: '電擊塔', icon: '⚡', col: '#c9a2ff', how: '自動', desc: '電暈附近所有對手' },
  turret: { name: '機砲', icon: '🔫', col: '#ffd23f', how: '點螢幕', desc: '點一下向前射一發（8 發）' },
  missile: { name: '追蹤飛彈', icon: '🎯', col: '#ff4d6d', how: '點螢幕', desc: '自動追前面那台車（2 發）' },
  mine: { name: '地雷', icon: '💣', col: '#9bff6a', how: '點螢幕', desc: '往後丟，誰碰到誰飛（3 顆）' },
  glove: { name: '拳擊手套', icon: '🥊', col: '#ff5d5d', how: '點螢幕', desc: '出拳打飛旁邊的車（3 拳）' },
  spring: { name: '彈簧跳躍', icon: '🦘', col: '#7dff9b', how: '按住蓄力', desc: '放開就跳，按越久跳越高' },
};

const M = {
  white: new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.45 }),
  red: new THREE.MeshStandardMaterial({ color: 0xe8283c, roughness: 0.45 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.6, metalness: 0.4 }),
  gun: new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.35, metalness: 0.8 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xffc928, roughness: 0.4, metalness: 0.2 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.3, metalness: 0.9 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe6eaef, roughness: 0.2, metalness: 0.9 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc8743c, roughness: 0.3, metalness: 0.85 }),
  green: new THREE.MeshStandardMaterial({ color: 0x3c6b2e, roughness: 0.7 }),
  mineTop: new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.5, metalness: 0.5 }),
  redLight: new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 2 }),
  glove: new THREE.MeshStandardMaterial({ color: 0xe02030, roughness: 0.35 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
  flameCore: new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
  shield: new THREE.MeshBasicMaterial({ color: 0x46e0ff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
  shieldWire: new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.45, wireframe: true, depthWrite: false }),
  zap: new THREE.LineBasicMaterial({ color: 0xe6d4ff, transparent: true, opacity: 0.95 }),
  zapGlow: new THREE.MeshBasicMaterial({ color: 0xc9a2ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
  bullet: new THREE.MeshBasicMaterial({ color: 0xfff0a0 }),
  springGlow: new THREE.MeshBasicMaterial({ color: 0x7dff9b, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  spring: new THREE.MeshStandardMaterial({ color: 0x5cff8a, emissive: 0x1f8f3a, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.5 }),
};

function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// 共用幾何
const G = {
  cylZ: (r1, r2, len, seg = 14) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateX(Math.PI / 2),
};

function helixGeo(radius, height, turns, tube) {
  const pts = [];
  const n = turns * 24;
  for (let i = 0; i <= n; i++) {
    const a = (i / 24) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, (i / n) * height, Math.sin(a) * radius));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, tube, 6, false);
}
const SPRING_GEO = helixGeo(0.3, 1, 5, 0.075);
const SPRING_GEO_Z = helixGeo(0.2, 1, 6, 0.045).rotateX(Math.PI / 2);

/* 飛彈模型（車上的、飛出去的共用） */
export function missileModel(scale = 1) {
  const g = new THREE.Group();
  g.add(mesh(G.cylZ(0.13, 0.13, 1.0), M.white));
  g.add(mesh(new THREE.ConeGeometry(0.13, 0.32, 12).rotateX(Math.PI / 2), M.red, 0, 0, 0.66));
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.04, 0.18), M.red, 0, 0, -0.42));
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.42, 0.18), M.red, 0, 0, -0.42));
  g.add(mesh(G.cylZ(0.09, 0.09, 0.06), M.flameCore, 0, 0, -0.53));
  g.scale.setScalar(scale);
  return g;
}
export function mineModel() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.16, 14), M.mineTop));
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 10), M.dark, 0, 0.11, 0));
  const light = mesh(new THREE.SphereGeometry(0.07, 8, 6), M.redLight, 0, 0.18, 0);
  light.name = 'light';
  g.add(light);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    g.add(mesh(new THREE.ConeGeometry(0.05, 0.16, 6), M.chrome, Math.cos(a) * 0.33, 0.02, Math.sin(a) * 0.33));
  }
  return g;
}
export function bulletModel() {
  const g = new THREE.Group();
  g.add(mesh(G.cylZ(0.1, 0.1, 0.9, 8), M.bullet));
  return g;
}

/* 道具箱：問號方塊 */
let boxTex = null;
function makeBoxTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#ff5d8f');
  grd.addColorStop(0.35, '#ffd23f');
  grd.addColorStop(0.7, '#46e0ff');
  grd.addColorStop(1, '#a87dff');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 116, 116);
  g.font = '900 92px "GP Display", "Arial Black", Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.strokeStyle = 'rgba(40,0,60,0.6)';
  g.lineWidth = 6;
  g.strokeText('?', 64, 70);
  g.fillText('?', 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function itemBoxModel() {
  if (!boxTex) boxTex = makeBoxTex();
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: boxTex, transparent: true, opacity: 0.88, emissive: 0xffffff, emissiveMap: boxTex, emissiveIntensity: 0.45, roughness: 0.3 });
  g.add(mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), mat));
  return g;
}

/* ------------------------------------------------------------------ */
/* 裝在車上的道具模型                                                     */
/* 回傳 { obj, update(st, dt) }；st = { ammo, max, charge, t, punchAge, fireAge } */
/* ------------------------------------------------------------------ */
export function makeProp(id, A) {
  const obj = new THREE.Group();
  const roof = A.roof, rear = A.rear, front = A.front;
  let update = () => {};

  if (id === 'rocket') {
    const r = new THREE.Group();
    r.position.set(roof.x, roof.y + 0.38, roof.z - 0.1);
    r.add(mesh(G.cylZ(0.32, 0.32, 1.9), M.white));
    r.add(mesh(G.cylZ(0.33, 0.33, 0.22), M.red, 0, 0, 0.35));
    r.add(mesh(G.cylZ(0.33, 0.33, 0.22), M.red, 0, 0, -0.35));
    r.add(mesh(new THREE.ConeGeometry(0.32, 0.7, 16).rotateX(Math.PI / 2), M.red, 0, 0, 1.3));
    r.add(mesh(G.cylZ(0.26, 0.34, 0.3), M.dark, 0, 0, -1.1));
    for (let k = 0; k < 3; k++) {
      const f = mesh(new THREE.BoxGeometry(0.05, 0.42, 0.5), M.red, 0, 0, -0.75);
      f.rotation.z = (k / 3) * Math.PI * 2;
      f.position.set(Math.sin(f.rotation.z) * 0.36, Math.cos(f.rotation.z) * 0.36, -0.75);
      r.add(f);
    }
    r.add(mesh(new THREE.BoxGeometry(0.12, 0.38, 0.12), M.dark, 0, -0.3, 0.3));
    r.add(mesh(new THREE.BoxGeometry(0.12, 0.38, 0.12), M.dark, 0, -0.3, -0.5));
    const flame = mesh(new THREE.ConeGeometry(0.3, 1.6, 12).rotateX(-Math.PI / 2), M.flame, 0, 0, -2.0);
    const core = mesh(new THREE.ConeGeometry(0.16, 0.9, 10).rotateX(-Math.PI / 2), M.flameCore, 0, 0, -1.6);
    r.add(flame, core);
    obj.add(r);
    update = (st) => {
      const k = 0.75 + Math.random() * 0.5;
      flame.scale.set(1, 1, k);
      flame.position.z = -1.25 - 0.8 * k;
      core.scale.set(1, 1, 0.8 + Math.random() * 0.4);
      r.position.y = roof.y + 0.38 + Math.sin(st.t * 60) * 0.02;
    };
  } else if (id === 'shield') {
    const R = Math.max(A.len * 0.62, A.hgt * 0.95, 2.1);
    const s = mesh(new THREE.SphereGeometry(R, 28, 18), M.shield, 0, A.hgt * 0.42, 0);
    s.scale.set(0.82, 0.72, 1);
    const w = mesh(new THREE.IcosahedronGeometry(R * 1.01, 2), M.shieldWire, 0, A.hgt * 0.42, 0);
    w.scale.copy(s.scale);
    const dish = new THREE.Group();
    dish.position.copy(roof);
    dish.add(mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.35, 8), M.chrome, 0, 0.17, 0));
    dish.add(mesh(new THREE.TorusGeometry(0.28, 0.05, 6, 18), M.shieldWire, 0, 0.42, 0, Math.PI / 2));
    dish.add(mesh(new THREE.SphereGeometry(0.12, 10, 8), M.flameCore, 0, 0.42, 0));
    obj.add(s, w, dish);
    update = (st) => {
      w.rotation.y += 0.02;
      w.rotation.x = Math.sin(st.t * 2) * 0.2;
      M.shield.opacity = 0.14 + Math.sin(st.t * 8) * 0.05;
      // 最後 2 秒閃爍
      obj.visible = st.left > 2 || Math.sin(st.t * 30) > 0;
    };
  } else if (id === 'tesla') {
    const c = new THREE.Group();
    c.position.copy(roof);
    c.add(mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.2, 14), M.dark, 0, 0.1, 0));
    c.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.25, 10), M.chrome, 0, 0.8, 0));
    for (let k = 0; k < 5; k++) c.add(mesh(new THREE.TorusGeometry(0.24 - k * 0.025, 0.05, 6, 16), M.copper, 0, 0.35 + k * 0.2, 0, Math.PI / 2));
    const ball = mesh(new THREE.SphereGeometry(0.3, 16, 12), M.chrome, 0, 1.5, 0);
    const glow = mesh(new THREE.SphereGeometry(0.55, 12, 10), M.zapGlow, 0, 1.5, 0);
    c.add(ball, glow);
    const lineGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(3 * 2 * 12);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const arcs = new THREE.LineSegments(lineGeo, M.zap);
    c.add(arcs);
    obj.add(c);
    c.scale.setScalar(0.01);
    update = (st) => {
      const grow = Math.min(1, st.age / 0.25);
      c.scale.setScalar(Math.max(0.01, grow));
      glow.scale.setScalar(0.7 + Math.random() * 0.6 + (st.age > 0.85 && st.age < 1.1 ? 1.5 : 0));
      // 隨機小電弧
      let p = 0;
      for (let k = 0; k < 6; k++) {
        const a = Math.random() * Math.PI * 2;
        let x = 0, y = 1.5, z = 0;
        for (let j = 0; j < 2; j++) {
          const nx = x + Math.cos(a) * (0.35 + Math.random() * 0.3), ny = y - 0.15 - Math.random() * 0.4, nz = z + Math.sin(a) * (0.35 + Math.random() * 0.3);
          pos.set([x, y, z, nx, ny, nz], p);
          p += 6;
          x = nx;
          y = ny;
          z = nz;
        }
      }
      lineGeo.attributes.position.needsUpdate = true;
    };
  } else if (id === 'turret') {
    const t = new THREE.Group();
    t.position.copy(roof);
    t.add(mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.16, 14), M.dark, 0, 0.08, 0));
    const head = new THREE.Group();
    head.position.y = 0.32;
    head.add(mesh(new THREE.BoxGeometry(0.62, 0.32, 0.66), M.yellow));
    head.add(mesh(new THREE.BoxGeometry(0.66, 0.08, 0.2), M.dark, 0, 0.18, -0.15));
    const barrels = new THREE.Group();
    for (const x of [0.14, -0.14]) {
      barrels.add(mesh(G.cylZ(0.075, 0.075, 1.0, 10), M.gun, x, 0, 0.75));
      barrels.add(mesh(G.cylZ(0.1, 0.1, 0.14, 10), M.gun, x, 0, 1.2));
    }
    head.add(barrels);
    t.add(head);
    // 彈藥：側邊一排子彈，打一發少一顆
    const shells = [];
    for (let k = 0; k < 8; k++) {
      const s = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 6), M.brass, 0.38, 0.28, 0.28 - k * 0.08);
      shells.push(s);
      head.add(s);
    }
    obj.add(t);
    update = (st) => {
      shells.forEach((s, k) => (s.visible = k < st.ammo));
      const rec = st.fireAge < 0.12 ? (1 - st.fireAge / 0.12) * 0.25 : 0;
      barrels.position.z = -rec;
    };
  } else if (id === 'missile') {
    const g = new THREE.Group();
    g.position.copy(roof);
    g.add(mesh(new THREE.BoxGeometry(1.0, 0.08, 1.1), M.dark, 0, 0.04, 0));
    g.add(mesh(new THREE.BoxGeometry(0.08, 0.25, 0.9), M.dark, 0, 0.17, 0));
    const ms = [];
    for (const x of [0.28, -0.28]) {
      const m = missileModel(0.95);
      m.position.set(x, 0.3, 0);
      ms.push(m);
      g.add(m);
    }
    obj.add(g);
    update = (st) => ms.forEach((m, k) => (m.visible = k < st.ammo));
  } else if (id === 'mine') {
    const g = new THREE.Group();
    g.position.copy(rear);
    // 開放式彈藥箱
    g.add(mesh(new THREE.BoxGeometry(1.25, 0.08, 0.85), M.green, 0, 0.02, 0));
    g.add(mesh(new THREE.BoxGeometry(1.25, 0.28, 0.06), M.green, 0, 0.15, 0.4));
    g.add(mesh(new THREE.BoxGeometry(1.25, 0.28, 0.06), M.green, 0, 0.15, -0.4));
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.28, 0.85), M.green, 0.6, 0.15, 0));
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.28, 0.85), M.green, -0.6, 0.15, 0));
    const ms = [];
    for (let k = 0; k < 3; k++) {
      const m = mineModel();
      m.scale.setScalar(0.85);
      m.position.set(-0.36 + k * 0.36, 0.14, 0);
      ms.push(m);
      g.add(m);
    }
    obj.add(g);
    update = (st) => {
      ms.forEach((m, k) => {
        m.visible = k < st.ammo;
        m.getObjectByName('light').visible = Math.sin(st.t * 10 + k) > 0;
      });
    };
  } else if (id === 'glove') {
    const g = new THREE.Group();
    g.position.copy(front);
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.5, 0.14), M.dark, 0, 0, 0.05));
    const spring = mesh(SPRING_GEO_Z, M.chrome, 0, 0, 0.1);
    spring.scale.set(1, 1, 0.5);
    const fist = new THREE.Group();
    const ball = mesh(new THREE.SphereGeometry(0.42, 16, 12), M.glove, 0, 0, 0.22);
    ball.scale.set(1, 0.88, 1.08);
    fist.add(ball);
    fist.add(mesh(new THREE.SphereGeometry(0.18, 10, 8), M.glove, 0.36, -0.08, 0.08));
    fist.add(mesh(G.cylZ(0.28, 0.3, 0.28), M.white, 0, 0, -0.18));
    g.add(spring, fist);
    obj.add(g);
    update = (st) => {
      let ext = 0;
      const a = st.punchAge;
      if (a < 0.1) ext = a / 0.1;
      else if (a < 0.45) ext = 1 - (a - 0.1) / 0.35;
      const len = 0.5 + ext * 2.6;
      spring.scale.z = len;
      fist.position.z = 0.1 + len + 0.1;
      fist.scale.setScalar(1 + ext * 0.35);
    };
  } else if (id === 'spring') {
    // 車尾兩支大彈簧 + 車頂的跳躍燈（蓄力越多越亮越大）
    const sp = [];
    const hw = Math.max(0.6, Math.abs(A.wheels.reduce((m, w) => Math.max(m, Math.abs(w.x)), 0)) * 0.55);
    for (const x of [hw, -hw]) {
      const s = mesh(SPRING_GEO, M.spring, x, 0.05, rear.z + 0.25);
      s.scale.set(1, Math.max(0.55, rear.y * 0.85), 1);
      sp.push(s);
      obj.add(s);
      obj.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 14), M.dark, x, 0.05, rear.z + 0.25));
    }
    const glowMat = M.springGlow.clone();
    const ring = mesh(new THREE.TorusGeometry(0.5, 0.1, 8, 24), glowMat, roof.x, roof.y + 0.14, roof.z, Math.PI / 2);
    const arrow = mesh(new THREE.ConeGeometry(0.32, 0.6, 4), M.spring, roof.x, roof.y + 0.45, roof.z);
    obj.add(ring, arrow);
    const base = sp[0].scale.y;
    update = (st) => {
      const c = st.charge;
      for (const s of sp) s.scale.y = base * (1 - c * 0.5) + (st.air ? base * 0.35 : 0);
      ring.scale.setScalar(1 + c * 0.9);
      arrow.position.y = roof.y + 0.45 + c * 0.6 + Math.sin(st.t * 6) * 0.06;
      glowMat.opacity = 0.5 + c * 0.5;
    };
  }
  return { obj, update };
}
