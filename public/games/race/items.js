/*
 * 道具：說明文字 + 裝在車上的 3D 模型 + 子彈/飛彈/地雷/道具箱的模型
 * 每個道具都有實際模型裝在車上，一看就知道現在拿到什麼
 * 幾何都只建一次、共用；材質也共用（換場景時用 setItemEnv 換反射）
 */
import * as THREE from '../../vendor/three.module.min.js';
import { Kit, TAU, ball, box, cyl, cylX, cylZ, fin, lathe, pipe, plate, rbox, ring, studioEnv } from './meshkit.js';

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

const std = (color, roughness, metalness = 0, o) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
const coat = (color, o) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, ...o });
const add = (color, opacity, o) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, ...o });
const M = {
  white: coat(0xf7f5ef),
  red: coat(0xe8203a),
  yellow: coat(0xffc21f),
  black: coat(0x17181c),
  dark: std(0x2c2f36, 0.5, 0.5),
  matte: std(0x25272c, 0.8),
  gun: std(0x50565f, 0.3, 0.9),
  brass: std(0xe0a83a, 0.22, 0.95),
  chrome: std(0xf0f3f7, 0.1, 1),
  copper: std(0xd9783a, 0.22, 0.95),
  olive: std(0x5c7a3a, 0.6),
  glove: coat(0xe31b2e, { roughness: 0.45, clearcoatRoughness: 0.12 }),
  spring: coat(0x3fe27a, { emissive: 0x0f7a35, emissiveIntensity: 0.45 }),
  redLight: std(0xff2a2a, 0.3, 0, { emissive: 0xff0a0a, emissiveIntensity: 2 }),
  cyan: std(0x8ff4ff, 0.2, 0, { emissive: 0x35d8ff, emissiveIntensity: 1.3 }),
  violet: std(0xe2ccff, 0.2, 0, { emissive: 0xa86bff, emissiveIntensity: 1.2 }),
  hot: new THREE.MeshBasicMaterial({ color: 0xffd98a }),
  flame: add(0xff8a20, 0.85),
  flameCore: add(0xfff2b0, 0.95),
  zap: new THREE.LineBasicMaterial({ color: 0xe6d4ff, transparent: true, opacity: 0.95 }),
  zapGlow: add(0xb98aff, 0.42),
  bullet: new THREE.MeshBasicMaterial({ color: 0xfff6c4 }),
  bulletGlow: add(0xffc23a, 0.55),
  springGlow: add(0x7dff9b, 0.8),
  // 防護罩：邊緣亮、中間透明
  shield: new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(0x46e0ff) }, uA: { value: 1 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uCol; uniform float uA;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float a = 0.05 + 0.75 * pow(f, 2.6);
        gl_FragColor = vec4(mix(uCol, vec3(1.0), pow(f, 6.0) * 0.8), a * uA);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  }),
  shieldHex: new THREE.LineBasicMaterial({ color: 0xaef6ff, transparent: true, opacity: 0.38, depthWrite: false }),
};
let envNow = null;
export function setItemEnv(tex) {
  tex = tex || studioEnv();
  if (tex === envNow) return;
  envNow = tex;
  for (const m of Object.values(M)) if (m.isMeshStandardMaterial) m.envMap = tex;
  if (boxMat) boxMat.envMap = tex;
}

/* 建好的零件組快取：name → [[材質, 幾何], ...] */
const CACHE = new Map();
function parts(name, make) {
  if (!CACHE.has(name)) {
    const k = new Kit();
    make(k);
    CACHE.set(name, k.build());
  }
  const g = new THREE.Group();
  for (const [key, geo] of CACHE.get(name)) g.add(new THREE.Mesh(geo, M[key]));
  return g;
}
const GEO = new Map();
const geo = (name, make) => {
  if (!GEO.has(name)) GEO.set(name, make());
  return GEO.get(name);
};

function helixGeo(radius, height, turns, tube) {
  const pts = [];
  const n = turns * 14;
  for (let i = 0; i <= n; i++) {
    const a = (i / 14) * TAU;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, (i / n) * height, Math.sin(a) * radius));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, tube, 8, false);
}
// 後掠尾翼，繞著 z 軸排 n 片；pts = [z, 離軸心距離]
function fins(k, key, n, pts, th, turn = 0) {
  for (let i = 0; i < n; i++) k.add(key, fin(pts, th, 0.008), 0, 0, 0, 0, 0, turn + (i / n) * TAU);
}

/* 飛彈（車上的、飛出去的共用） */
export function missileModel(scale = 1) {
  const g = parts('missile', (k) => {
    k.add('white', lathe([[0.095, -0.5], [0.135, -0.42], [0.14, 0.3]], 22, 'z'));
    k.add('red', lathe([[0.14, 0.3], [0.14, 0.3], [0.13, 0.46], [0.1, 0.62], [0.055, 0.74], [0, 0.8]], 22, 'z'));
    k.add('black', lathe([[0.1405, 0.22], [0.1445, 0.225], [0.1445, 0.295], [0.1405, 0.3]], 22, 'z'));
    k.add('yellow', lathe([[0.139, -0.2], [0.1425, -0.195], [0.1425, -0.15], [0.139, -0.145]], 22, 'z'));
    fins(k, 'red', 4, [[-0.52, 0.09], [-0.18, 0.12], [-0.4, 0.33], [-0.6, 0.35]], 0.028, Math.PI / 4);
    fins(k, 'red', 4, [[0.05, 0.12], [0.2, 0.12], [0.08, 0.22], [0.0, 0.22]], 0.02, Math.PI / 4);
    k.add('gun', lathe([[0.06, -0.48], [0.09, -0.6], [0.1, -0.6], [0.08, -0.46]].reverse(), 18, 'z'));
    k.add('hot', new THREE.CircleGeometry(0.075, 16).rotateY(Math.PI), 0, 0, -0.55);
  });
  g.scale.setScalar(scale);
  return g;
}
export function mineModel() {
  const g = parts('mine', (k) => {
    k.add('dark', lathe([[0.3, 0], [0.35, 0.02], [0.36, 0.07], [0.33, 0.11]], 26));
    k.add('yellow', lathe([[0.335, 0.105], [0.335, 0.105], [0.33, 0.13], [0.3, 0.15]], 26));
    k.add('black', lathe([[0.31, 0.145], [0.27, 0.21], [0.18, 0.265], [0.1, 0.28], [0, 0.28]], 26));
    for (let i = 0; i < 12; i += 2) k.add('black', box(0.09, 0.05, 0.02), Math.sin((i / 12) * TAU) * 0.334, 0.122, Math.cos((i / 12) * TAU) * 0.334, 0, (i / 12) * TAU, 0);
    // 觸角
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * TAU, c = Math.cos(a), s = Math.sin(a);
      k.add('gun', pipe([[c * 0.24, 0.2, s * 0.24], [c * 0.37, 0.29, s * 0.37]], 0.026));
      k.add('chrome', ball(0.045, 10, 8), c * 0.385, 0.3, s * 0.385);
    }
    // 燈的護籠
    k.add('gun', cyl(0.09, 0.11, 0.05, 18), 0, 0.295, 0);
    for (let i = 0; i < 2; i++) k.add('gun', ring(0.085, 0.011, 5, 16, Math.PI), 0, 0.31, 0, 0, (i * Math.PI) / 2, 0);
  });
  const light = new THREE.Mesh(geo('mineLight', () => ball(0.066, 14, 10)), M.redLight);
  light.position.y = 0.325;
  light.name = 'light';
  g.add(light);
  return g;
}
export function bulletModel() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo('bullet', () => ball(0.09, 12, 8).scale(1, 1, 5)), M.bullet));
  g.add(new THREE.Mesh(geo('bulletGlow', () => ball(0.2, 12, 8).scale(1, 1, 3.6).translate(0, 0, -0.12)), M.bulletGlow));
  return g;
}

/* 道具箱：彩色玻璃問號方塊 */
let boxMat = null;
function makeBoxTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 256, 256);
  grd.addColorStop(0, 'rgba(255,70,140,0.62)');
  grd.addColorStop(0.36, 'rgba(255,205,60,0.62)');
  grd.addColorStop(0.7, 'rgba(50,215,255,0.62)');
  grd.addColorStop(1, 'rgba(150,100,255,0.62)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  // 斜的反光
  g.fillStyle = 'rgba(255,255,255,0.2)';
  g.beginPath();
  g.moveTo(40, 256);
  g.lineTo(150, 0);
  g.lineTo(206, 0);
  g.lineTo(96, 256);
  g.fill();
  // 白框
  g.strokeStyle = '#fff';
  g.lineWidth = 34;
  g.strokeRect(0, 0, 256, 256);
  g.lineJoin = 'round';
  g.font = '900 178px "GP Display", "Arial Black", Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = 'rgba(38,16,70,0.9)';
  g.lineWidth = 26;
  g.strokeText('?', 128, 138);
  g.fillStyle = '#fff';
  g.fillText('?', 128, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function itemBoxModel() {
  if (!boxMat) {
    const map = makeBoxTex();
    boxMat = new THREE.MeshPhysicalMaterial({ map, transparent: true, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.38, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMap: envNow || studioEnv() });
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo('itemBox', () => rbox(1.5, 1.5, 1.5, 0.2, 3)), boxMat);
  g.add(m);
  return g;
}

/* 六角網格球（防護罩）：把細分正二十面體相鄰三角形的中心連起來 */
function hexSphere(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const edges = new Map(), out = [];
  const id = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let t = 0; t < p.count; t += 3) {
    const c = new THREE.Vector3();
    for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(p, t + k));
    c.normalize();
    for (let k = 0; k < 3; k++) {
      const key = [id(t + k), id(t + ((k + 1) % 3))].sort().join('|');
      const o = edges.get(key);
      if (o) out.push(o.x, o.y, o.z, c.x, c.y, c.z);
      else edges.set(key, c);
    }
  }
  const l = new THREE.BufferGeometry();
  l.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return l;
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
    const r = parts('rocket', (k) => {
      k.add('white', lathe([[0.24, -0.95], [0.33, -0.7], [0.345, 0.1], [0.32, 0.72]], 28, 'z'));
      k.add('red', lathe([[0.32, 0.72], [0.32, 0.72], [0.27, 1.05], [0.18, 1.32], [0.08, 1.5], [0, 1.56]], 28, 'z'));
      k.add('red', lathe([[0.342, -0.34], [0.352, -0.33], [0.352, -0.16], [0.345, -0.15]], 28, 'z'));
      k.add('yellow', lathe([[0.335, 0.4], [0.348, 0.41], [0.342, 0.52], [0.33, 0.53]], 28, 'z'));
      fins(k, 'red', 3, [[-1.12, 0.2], [-0.35, 0.3], [-0.82, 0.76], [-1.26, 0.8]], 0.06);
      k.add('gun', lathe([[0.2, -0.9], [0.24, -1.02], [0.34, -1.3], [0.31, -1.3], [0.2, -1.0]].reverse(), 26, 'z'));
      // 圓窗、固定帶與支架
      for (const s of [1, -1]) {
        k.add('chrome', ring(0.1, 0.025, 7, 22), s * 0.325, 0.08, 0.22, 0, Math.PI / 2, 0);
        k.add('black', ball(0.1, 14, 8), s * 0.3, 0.08, 0.22, 0, 0, 0, 0.5, 1, 1);
      }
      for (const z of [0.18, -0.55]) {
        k.add('dark', ring(0.352, 0.024, 6, 30), 0, 0, z);
        k.mir('dark', pipe([[0.2, -0.28, z], [0.28, -0.46, z]], 0.04));
      }
      k.add('dark', rbox(0.7, 0.06, 0.95, 0.025, 1), 0, -0.46, -0.18);
    });
    r.position.set(roof.x, roof.y + 0.46, roof.z - 0.1);
    const flame = new THREE.Mesh(geo('rflame', () => lathe([[0, -1.7], [0.13, -1.05], [0.27, -0.42], [0.3, -0.14], [0.22, 0]], 18, 'z')), M.flame);
    const core = new THREE.Mesh(geo('rcore', () => lathe([[0, -0.95], [0.1, -0.5], [0.17, -0.15], [0.14, 0]], 16, 'z')), M.flameCore);
    flame.position.z = core.position.z = -1.26;
    r.add(flame, core);
    obj.add(r);
    update = (st) => {
      flame.scale.set(1, 1, 0.75 + Math.random() * 0.5);
      core.scale.set(1, 1, 0.8 + Math.random() * 0.4);
      r.position.y = roof.y + 0.46 + Math.sin(st.t * 60) * 0.02;
    };
  } else if (id === 'shield') {
    const R = Math.max(A.len * 0.62, A.hgt * 0.95, 2.1);
    const s = new THREE.Mesh(geo('shieldBall', () => ball(1, 40, 26)), M.shield);
    const w = new THREE.LineSegments(geo('shieldHex', () => hexSphere(5)), M.shieldHex);
    const wrap = new THREE.Group();
    wrap.position.set(0, A.hgt * 0.42, 0);
    wrap.scale.set(R * 0.82, R * 0.72, R);
    wrap.add(s, w);
    w.scale.setScalar(1.004);
    s.renderOrder = 3;
    w.renderOrder = 4;
    const dish = parts('emitter', (k) => {
      k.add('dark', lathe([[0.26, 0], [0.26, 0.06], [0.14, 0.1], [0.07, 0.16], [0.06, 0.34]], 22));
      k.add('chrome', ring(0.24, 0.035, 8, 26), 0, 0.42, 0, Math.PI / 2, 0, 0);
      k.add('cyan', ball(0.12, 16, 12), 0, 0.42, 0);
      for (let i = 0; i < 3; i++) k.add('chrome', cyl(0.016, 0.016, 0.24, 6).rotateZ(Math.PI / 2).translate(0.12, 0.42, 0), 0, 0, 0, 0, (i / 3) * TAU, 0);
    });
    dish.position.copy(roof);
    obj.add(wrap, dish);
    update = (st) => {
      w.rotation.y += 0.008;
      dish.rotation.y += 0.08;
      M.shield.uniforms.uA.value = 0.9 + Math.sin(st.t * 8) * 0.18;
      M.shieldHex.opacity = 0.3 + Math.sin(st.t * 5) * 0.1;
      // 最後 2 秒閃爍
      obj.visible = st.left > 2 || Math.sin(st.t * 30) > 0;
    };
  } else if (id === 'tesla') {
    const c = parts('tesla', (k) => {
      k.add('dark', lathe([[0.42, 0], [0.42, 0.1], [0.38, 0.14], [0.24, 0.16], [0.2, 0.26]], 26));
      k.add('yellow', ring(0.405, 0.02, 6, 30), 0, 0.1, 0, Math.PI / 2, 0, 0);
      k.add('white', cyl(0.13, 0.15, 0.95, 20), 0, 0.7, 0);
      k.add('copper', helixGeo(0.165, 0.78, 13, 0.024), 0, 0.3, 0);
      k.add('copper', helixGeo(0.29, 0.16, 3, 0.026), 0, 0.2, 0);
      k.add('chrome', ring(0.27, 0.105, 14, 34), 0, 1.24, 0, Math.PI / 2, 0, 0);
      k.add('chrome', lathe([[0.18, 1.24], [0.1, 1.32], [0.05, 1.42]], 18));
      k.add('violet', ball(0.13, 18, 12), 0, 1.5, 0);
    });
    c.position.copy(roof);
    const glow = new THREE.Mesh(geo('teslaGlow', () => ball(0.5, 16, 12)), M.zapGlow);
    glow.position.y = 1.42;
    c.add(glow);
    const lineGeo = new THREE.BufferGeometry();
    const N = 9, J = 4;
    const pos = new Float32Array(6 * N * J);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const arcs = new THREE.LineSegments(lineGeo, M.zap);
    arcs.frustumCulled = false;
    c.add(arcs);
    obj.add(c);
    c.scale.setScalar(0.01);
    update = (st) => {
      c.scale.setScalar(Math.max(0.01, Math.min(1, st.age / 0.25)));
      glow.scale.setScalar(0.7 + Math.random() * 0.6 + (st.age > 0.85 && st.age < 1.1 ? 1.5 : 0));
      // 隨機小電弧：從線圈頂端往外、往下彎
      let p = 0;
      for (let k = 0; k < N; k++) {
        const a = Math.random() * TAU;
        let r = 0.36, y = 1.24 + (Math.random() - 0.5) * 0.14, aa = a;
        for (let j = 0; j < J; j++) {
          const nr = r + 0.1 + Math.random() * 0.16, ny = y - Math.random() * 0.1 * (j + 1) + 0.06, na = aa + (Math.random() - 0.5) * 0.5;
          pos.set([Math.cos(aa) * r, y, Math.sin(aa) * r, Math.cos(na) * nr, ny, Math.sin(na) * nr], p);
          p += 6;
          r = nr;
          y = ny;
          aa = na;
        }
      }
      lineGeo.attributes.position.needsUpdate = true;
    };
  } else if (id === 'turret') {
    const t = parts('turretBase', (k) => {
      k.add('dark', lathe([[0.46, 0], [0.46, 0.07], [0.4, 0.11], [0.3, 0.12], [0.28, 0.2]], 28));
      for (let i = 0; i < 10; i++) k.add('chrome', cyl(0.022, 0.022, 0.03, 6), Math.cos((i / 10) * TAU) * 0.41, 0.115, Math.sin((i / 10) * TAU) * 0.41);
    });
    t.position.copy(roof);
    const head = parts('turretHead', (k) => {
      k.add('yellow', fin([[-0.42, -0.14], [0.36, -0.14], [0.44, 0.0], [0.22, 0.2], [-0.32, 0.2], [-0.46, 0.06]], 0.56, 0.05));
      k.mir('dark', rbox(0.1, 0.26, 0.42, 0.04), 0.31, 0.02, -0.02);
      k.mir('chrome', cylX(0.07, 0.07, 0.03, 14), 0.37, 0.02, -0.02);
      k.add('dark', rbox(0.34, 0.05, 0.3, 0.02, 1), 0, 0.21, -0.1);
      k.add('red', rbox(0.1, 0.09, 0.16, 0.03), 0, 0.26, -0.02);
      k.add('cyan', cylZ(0.03, 0.03, 0.02, 12), 0, 0.265, 0.065);
      for (const x of [-0.12, 0.12]) k.add('black', rbox(0.05, 0.12, 0.02, 0.01, 1), x, 0.03, -0.45);
    });
    head.position.y = 0.36;
    const barrels = parts('turretBarrels', (k) => {
      for (const x of [0.14, -0.14]) {
        k.add('dark', cylZ(0.1, 0.1, 0.24, 18), x, 0.02, 0.46);
        k.add('gun', cylZ(0.06, 0.06, 0.95, 16), x, 0.02, 0.86);
        for (let i = 0; i < 5; i++) k.add('dark', ring(0.063, 0.016, 6, 16), x, 0.02, 0.66 + i * 0.09);
        k.add('gun', lathe([[0.06, 0], [0.095, 0.03], [0.095, 0.2], [0.06, 0.2], [0.055, 0.1]], 18, 'z'), x, 0.02, 1.24);
        k.add('black', new THREE.CircleGeometry(0.056, 14), x, 0.02, 1.36);
      }
    });
    head.add(barrels);
    t.add(head);
    // 彈藥：側邊一排子彈，打一發少一顆
    const shells = [];
    const shellGeo = geo('shell', () => lathe([[0.042, -0.11], [0.046, -0.1], [0.046, 0.03], [0.034, 0.05], [0.032, 0.09], [0, 0.15]], 12));
    for (let k = 0; k < 8; k++) {
      const s = new THREE.Mesh(shellGeo, M.brass);
      s.position.set(0.43, 0.1, 0.32 - k * 0.1);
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
    const g = parts('launcher', (k) => {
      k.add('dark', lathe([[0.34, 0], [0.34, 0.05], [0.26, 0.09], [0.12, 0.1], [0.1, 0.2]], 24));
      k.add('olive', rbox(1.12, 0.09, 1.0, 0.035), 0, 0.22, -0.02);
      for (const x of [0.28, -0.28]) {
        for (const z of [0.26, -0.3]) k.add('gun', ring(0.165, 0.024, 6, 20, Math.PI), x, 0.42, z, 0, 0, Math.PI);
        k.add('gun', rbox(0.07, 0.05, 0.86, 0.02, 1), x, 0.27, -0.02);
      }
      k.mir('yellow', rbox(0.03, 0.1, 0.6, 0.01, 1), 0.565, 0.22, -0.02);
    });
    g.position.copy(roof);
    const ms = [];
    for (const x of [0.28, -0.28]) {
      const m = missileModel(1.02);
      m.position.set(x, 0.43, 0);
      ms.push(m);
      g.add(m);
    }
    obj.add(g);
    update = (st) => ms.forEach((m, k) => (m.visible = k < st.ammo));
  } else if (id === 'mine') {
    // 開放式彈藥箱
    const g = parts('mineBox', (k) => {
      k.add('olive', rbox(1.36, 0.08, 0.9, 0.03), 0, 0.03, 0);
      for (const z of [0.42, -0.42]) {
        k.add('olive', rbox(1.36, 0.26, 0.06, 0.025), 0, 0.15, z);
        for (const x of [-0.45, 0, 0.45]) k.add('olive', rbox(0.07, 0.26, 0.1, 0.02, 1), x, 0.15, z);
      }
      k.mir('olive', rbox(0.06, 0.26, 0.86, 0.025), 0.65, 0.15, 0);
      k.mir('gun', pipe([[0.69, 0.16, -0.16], [0.78, 0.2, -0.1], [0.78, 0.2, 0.1], [0.69, 0.16, 0.16]], 0.022));
      for (let i = 0; i < 5; i++) k.add(i % 2 ? 'black' : 'yellow', rbox(0.2, 0.09, 0.02, 0.008, 1), -0.4 + i * 0.2, 0.16, -0.456);
    });
    g.position.copy(rear);
    const ms = [];
    for (let k = 0; k < 3; k++) {
      const m = mineModel();
      m.scale.setScalar(0.7);
      m.position.set(-0.4 + k * 0.4, 0.1, 0);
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
    const g = parts('gloveMount', (k) => {
      k.add('dark', rbox(0.62, 0.52, 0.12, 0.05), 0, 0, 0.04);
      k.add('yellow', cylZ(0.24, 0.26, 0.06, 24), 0, 0, 0.12);
      for (const [x, y] of [[0.24, 0.19], [-0.24, 0.19], [0.24, -0.19], [-0.24, -0.19]]) k.add('chrome', cylZ(0.035, 0.035, 0.04, 6), x, y, 0.11);
    });
    g.position.copy(front);
    const spring = new THREE.Mesh(geo('gloveSpring', () => helixGeo(0.19, 1, 7, 0.04).rotateX(Math.PI / 2)), M.chrome);
    spring.position.z = 0.1;
    const fist = parts('fist', (k) => {
      // 拳頭：手背、捲起來的手指、拇指、束口
      k.add('glove', ball(0.4, 26, 18), 0, 0.03, 0.2, 0, 0, 0, 1.02, 0.92, 1.02);
      k.add('glove', ball(0.33, 24, 16), 0, -0.06, 0.42, 0, 0, 0, 1.14, 0.86, 0.78);
      k.add('glove', ball(0.17, 18, 12), 0.35, -0.02, 0.24, 0.2, 0.35, 0.1, 0.82, 0.86, 1.6);
      k.add('red', pipe([[-0.33, -0.12, 0.62], [-0.12, -0.19, 0.69], [0.12, -0.19, 0.69], [0.33, -0.12, 0.62]], 0.012, 6, 5));
      k.add('white', lathe([[0.25, -0.32], [0.29, -0.3], [0.3, -0.1], [0.28, -0.02]], 26, 'z'), 0, 0.01, 0);
      k.add('glove', ring(0.295, 0.032, 8, 28), 0, 0.01, -0.3);
      k.add('red', ring(0.303, 0.014, 6, 28), 0, 0.01, -0.16);
      // 白色星星
      const star = [];
      for (let i = 0; i < 10; i++) star.push([Math.sin((i / 10) * TAU) * (i % 2 ? 0.055 : 0.13), Math.cos((i / 10) * TAU) * (i % 2 ? 0.055 : 0.13)]);
      k.add('white', plate(star, 0.03, 0.008), 0, 0.385, 0.2, -Math.PI / 2 + 0.05, 0, 0);
    });
    g.add(spring, fist);
    obj.add(g);
    update = (st) => {
      let ext = 0;
      const a = st.punchAge;
      if (a < 0.1) ext = a / 0.1;
      else if (a < 0.45) ext = 1 - (a - 0.1) / 0.35;
      const len = 0.42 + ext * 2.6;
      spring.scale.z = len;
      fist.position.z = 0.1 + len + 0.26;
      fist.scale.setScalar(1 + ext * 0.35);
    };
  } else if (id === 'spring') {
    // 車尾兩支大彈簧 + 車頂的跳躍箭頭（蓄力越多越亮越大）
    const sp = [];
    const hw = Math.max(0.6, Math.abs(A.wheels.reduce((m, w) => Math.max(m, Math.abs(w.x)), 0)) * 0.55);
    for (const x of [hw, -hw]) {
      const s = new THREE.Mesh(geo('bigSpring', () => helixGeo(0.27, 1, 5, 0.06)), M.spring);
      s.position.set(x, 0.08, rear.z + 0.25);
      s.scale.set(1, Math.max(0.55, rear.y * 0.85), 1);
      sp.push(s);
      const foot = parts('springFoot', (k) => {
        k.add('dark', lathe([[0.34, 0], [0.36, 0.03], [0.34, 0.08], [0.2, 0.1], [0, 0.1]], 22));
        k.add('yellow', ring(0.34, 0.018, 6, 24), 0, 0.055, 0, Math.PI / 2, 0, 0);
      });
      foot.position.set(x, 0.02, rear.z + 0.25);
      obj.add(s, foot);
    }
    const glowMat = M.springGlow.clone();
    const rg = new THREE.Mesh(geo('springRing', () => ring(0.5, 0.07, 10, 32).rotateX(Math.PI / 2)), glowMat);
    rg.position.set(roof.x, roof.y + 0.14, roof.z);
    const arrow = new THREE.Mesh(geo('upArrow', () => plate([[0, 0.42], [0.36, 0.02], [0.15, 0.02], [0.15, -0.3], [-0.15, -0.3], [-0.15, 0.02], [-0.36, 0.02]], 0.16, 0.035)), M.spring);
    arrow.position.set(roof.x, roof.y + 0.55, roof.z);
    obj.add(rg, arrow);
    const base = sp[0].scale.y;
    update = (st) => {
      const c = st.charge;
      for (const s of sp) s.scale.y = base * (1 - c * 0.5) + (st.air ? base * 0.35 : 0);
      rg.scale.setScalar(1 + c * 0.9);
      arrow.position.y = roof.y + 0.55 + c * 0.6 + Math.sin(st.t * 6) * 0.06;
      arrow.rotation.y = st.t * 2.2;
      glowMat.opacity = 0.5 + c * 0.5;
    };
  }
  return { obj, update };
}
setItemEnv(null);
