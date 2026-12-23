/*
 * 搬家大作戰 — 3D 場景組裝（three.js）
 *   buildWorld(lv)   地板、樓梯、牆、房間、街道、機關、終點
 *   模型分別在 indoor.js（家具、樓梯間）、outdoor.js（房子、街景、卡車）、obstacles.js（障礙物）
 * 座標：路徑往前 = +x，往上 +y，往右 +z（往左是 -z，對應 sim 的 +v）
 *
 * 會擋住鏡頭的東西（牆、樓梯、樓上的地板）分成一組一組（veil），擋到時整組變半透明。
 */
import * as THREE from '../../vendor/three.module.min.js';
import { HALF_W } from './levels.js';
import { C, Model, TAU, V, ball, box, cachedMat, canvasTex, caster, cyl, fadeFinish, fadeKeep, finish, ico, lerp, pipe, plate, rbox, seeded, textured } from './build.js';
import { trafficCone } from '../race/props.js';
import * as I from './indoor.js';
import * as O from './outdoor.js';
import * as B from './obstacles.js';

export { MOVER_H, buildMover } from './mover.js';
export { buildBoard, buildCargo } from './cargo.js';

const WALL_H = 2.25; // 走道、房間牆的高度（矮一點鏡頭才看得進去）
const TRUCK_H = 2.3;
const THICK = 0.14;

/* ------------------------------------------------------------------ */
/* 主題：天空、霧、光                                                      */
/* ------------------------------------------------------------------ */
export const THEMES = {
  home: { bg: 0xc4e6f7, fog: [0xc4e6f7, 45, 130], hemi: [0xfff3e0, 0xc2a488, 1.9], sun: [0xffe9c6, 1.8] },
  stairs: { bg: 0xc4e6f7, fog: [0xc4e6f7, 45, 130], hemi: [0xf3f7ff, 0xb0b0a8, 1.9], sun: [0xfff0d8, 1.75] },
  street: { bg: 0xb5e2fa, fog: [0xb5e2fa, 50, 140], hemi: [0xe6f4ff, 0x9db07c, 1.85], sun: [0xffedc8, 1.9] },
  truck: { bg: 0xb5e2fa, fog: [0xb5e2fa, 50, 140], hemi: [0xeef6ff, 0xb8a68a, 1.9], sun: [0xffedc8, 1.9] },
};
export function themeAt(lv, s) {
  return THEMES[lv.pieceAt(Math.max(0, Math.min(lv.total, s))).th] || THEMES.home;
}

/* ------------------------------------------------------------------ */
/* 地面、牆面的貼圖（貼圖座標都用公尺）                                       */
/* ------------------------------------------------------------------ */
const metres = (tex, w, h) => {
  tex.repeat.set(1 / w, 1 / h);
  return tex;
};
// 木地板：一塊 15 公分寬
const floorWood = () =>
  cachedMat('mv-floor', () =>
    textured(
      metres(canvasTex('mv-floor', 1024, 1024, (g, w, h) => {
        const r = seeded(7), rows = 16;
        for (let i = 0; i < rows; i++) {
          const y = (i * h) / rows, hh = h / rows;
          let x = -r() * 300;
          while (x < w) {
            const L = 260 + r() * 300, k = r();
            g.fillStyle = `rgb(${190 + k * 30},${132 + k * 26},${84 + k * 20})`;
            g.fillRect(x, y, L, hh);
            g.save();
            g.beginPath();
            g.rect(x, y, L, hh);
            g.clip();
            for (let q = 0; q < 9; q++) {
              const yy = y + r() * hh;
              g.strokeStyle = `rgba(104,58,26,${0.07 + r() * 0.13})`;
              g.lineWidth = 1 + r() * 1.4;
              g.beginPath();
              g.moveTo(x, yy);
              g.bezierCurveTo(x + L * 0.3, yy + r() * 10 - 5, x + L * 0.7, yy + r() * 10 - 5, x + L, yy + r() * 4 - 2);
              g.stroke();
            }
            g.restore();
            g.fillStyle = 'rgba(70,36,14,0.5)';
            g.fillRect(x + L - 2, y, 2, hh);
            x += L;
          }
          g.fillStyle = 'rgba(70,36,14,0.5)';
          g.fillRect(0, y, w, 2);
          g.fillStyle = 'rgba(255,230,190,0.2)';
          g.fillRect(0, y + 2, w, 1.5);
        }
      }), 2.4, 2.4),
      { roughness: 0.42 }
    )
  );
const tileMat = (key, draw, size, o) => cachedMat('mv-' + key, () => textured(metres(canvasTex('mv-' + key, 512, 512, draw), size, size), o));
const grout = (g, n, line, w = 6) => {
  g.fillStyle = line;
  for (let i = 0; i < n; i++) {
    g.fillRect((i * 512) / n - w / 2, 0, w, 512);
    g.fillRect(0, (i * 512) / n - w / 2, 512, w);
  }
  g.fillRect(512 - w / 2, 0, w, 512);
  g.fillRect(0, 512 - w / 2, 512, w);
};
const dots = (g, n, r, cols, lo, hi) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[Math.floor(r() * cols.length)];
    g.beginPath();
    g.ellipse(r() * 512, r() * 512, lo + r() * hi, lo + r() * hi, r() * 3, 0, TAU);
    g.fill();
  }
};
// 磨石子地磚
const terrazzo = () =>
  tileMat('terrazzo', (g) => {
    const r = seeded(21);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#d9d0bd' : '#ccc2ae';
      g.fillRect(i * 256, j * 256, 256, 256);
    }
    dots(g, 900, r, ['#b9b0a0', '#9fb3ad', '#cf9d86', '#f7f3ea', '#8f9698'], 1.2, 4);
    grout(g, 2, 'rgba(110,104,94,0.55)', 5);
  }, 1.4, { roughness: 0.35 });
// 人行道地磚
const pavers = () =>
  tileMat('pavers', (g) => {
    const r = seeded(33);
    g.fillStyle = '#958a7a';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const k = seeded(i * 7 + j * 31 + 5)() * 24;
      g.fillStyle = `rgb(${198 + k},${186 + k},${166 + k})`;
      g.beginPath();
      g.roundRect(i * 128 + 3, j * 128 + 3, 122, 122, 7);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.fillRect(i * 128 + 9, j * 128 + 5, 110, 3);
      g.fillStyle = 'rgba(80,66,50,0.16)';
      g.fillRect(i * 128 + 9, j * 128 + 119, 110, 4);
    }
    dots(g, 420, r, ['rgba(110,98,84,0.2)', 'rgba(255,255,255,0.25)'], 0.8, 1.8);
  }, 2.0, { roughness: 0.92 });
const asphalt = () =>
  tileMat('asphalt', (g) => {
    const r = seeded(12);
    g.fillStyle = '#5b606a';
    g.fillRect(0, 0, 512, 512);
    dots(g, 2600, r, ['rgba(255,255,255,0.09)', 'rgba(0,0,0,0.13)', 'rgba(150,158,170,0.2)'], 0.8, 1.8);
  }, 3, { roughness: 0.95 });
const grass = () =>
  tileMat('grass', (g) => {
    const r = seeded(3);
    g.fillStyle = '#76b64e';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26; i++) {
      // 深淺不一的大片草皮（跨過邊界的要畫兩次才接得起來）
      const x = r() * 512, y = r() * 512, q = 50 + r() * 70, c = r() < 0.5 ? '98,164,62' : '140,200,92';
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
        if (x + dx + q < 0 || x + dx - q > 512 || y + dy + q < 0 || y + dy - q > 512) continue;
        const s = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, q);
        s.addColorStop(0, `rgba(${c},0.55)`);
        s.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = s;
        g.fillRect(x + dx - q, y + dy - q, q * 2, q * 2);
      }
    }
    for (let i = 0; i < 3400; i++) {
      const x = r() * 512, y = r() * 512, l = 4 + r() * 8;
      g.strokeStyle = r() < 0.5 ? 'rgba(62,130,46,0.28)' : 'rgba(196,236,130,0.3)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 5, y - l);
      g.stroke();
    }
  }, 4, { roughness: 1 });
const gravel = () =>
  tileMat('gravel', (g) => {
    const r = seeded(19);
    g.fillStyle = '#8f8272';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1500; i++) {
      const x = r() * 512, y = r() * 512, q = 4 + r() * 9, k = 130 + r() * 90;
      g.fillStyle = 'rgba(50,40,30,0.35)';
      g.beginPath();
      g.ellipse(x + 1.5, y + 2.5, q, q * 0.8, r() * 3, 0, TAU);
      g.fill();
      g.fillStyle = `rgb(${k},${k * 0.95},${k * 0.87})`;
      g.beginPath();
      g.ellipse(x, y, q, q * 0.75, r() * 3, 0, TAU);
      g.fill();
    }
  }, 1.6, { roughness: 1 });
const checkTile = () =>
  tileMat('checktile', (g) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#fbf6ea' : '#a9d3cb';
      g.fillRect(i * 128, j * 128, 128, 128);
    }
    grout(g, 4, 'rgba(120,130,126,0.4)', 4);
  }, 1.6, { roughness: 0.25 });
const bathTile = () =>
  tileMat('bathtile', (g) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = (i * 3 + j * 5) % 7 === 0 ? '#7fbfd8' : (i + j) % 2 ? '#f4fbff' : '#dff1f7';
      g.fillRect(i * 64, j * 64, 64, 64);
    }
    grout(g, 8, 'rgba(120,150,165,0.45)', 4);
  }, 1.6, { roughness: 0.2 });
// 草、花瓣：正反兩面都畫，但法向量不翻面（背光那面才不會發黑）
function twoSided(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, idx = [];
  for (let i = 0; i < n; i += 3) idx.push(i, i + 1, i + 2, i, i + 2, i + 1);
  g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------------ */
/* 場景                                                                 */
/* ------------------------------------------------------------------ */
export function buildWorld(lv) {
  const root = new THREE.Group();
  const rng = seeded(Math.round(lv.total * 1000) + lv.pieces.length);
  const anims = []; // (t, dt, sim) => void
  const featObjs = [];
  const first = lv.pieces[0], last = lv.pieces[lv.pieces.length - 1];
  const EXT0 = first.th === 'street' ? -16 : -4.6, EXT1 = 3; // 起點前、終點後多畫一點
  const indoor = (th) => th === 'home' || th === 'stairs';
  const street = lv.pieces.filter((P) => P.th === 'street');
  const streetS = street.length ? (street[0] === first ? 0 : street[0].s0) : null;
  const ramp = lv.pieces.find((P) => P.th === 'truck' && P.rise !== 0);
  // 外面的地面高度
  const G = street.length ? Math.min(...street.map((P) => Math.min(P.y0, P.y0 + P.rise))) - 0.13 : Math.min(...lv.pieces.map((P) => Math.min(P.y0, P.y0 + P.rise))) - 0.35;
  const W = (s, v) => lv.toWorld(s, v);
  const yaw = (s) => lv.at(s).th;
  // 路徑座標 → 世界矩陣（local：+x 往前、+z 往右）
  const frame = (s, v, y, ry = 0) => {
    const p = W(s, v);
    return new THREE.Matrix4().makeTranslation(p.x, y, p.z).multiply(new THREE.Matrix4().makeRotationY(yaw(s) + ry));
  };
  // 靠牆放（side 1 = 左牆、-1 = 右牆）：背面貼牆、朝走道
  const onWall = (s, side, d, y) => frame(s, side * d, y, side > 0 ? 0 : Math.PI);

  /* ---- 會擋到鏡頭、需要淡出的群組 ---- */
  const veils = [], proxies = [];
  const proxyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  function veil() {
    const g = { items: [], mats: new Map(), alpha: 1, hit: false };
    // 加入模型；block = 用來測試有沒有擋到的簡單形狀（世界座標）
    g.add = (M, block, o = {}) => {
      const grp = M.group(o);
      [...M.geos()].forEach(([key], i) => {
        const mesh = grp.children[i];
        g.items.push({ mesh, key });
      });
      root.add(grp);
      for (const b of block || []) {
        const p = new THREE.Mesh(b, proxyMat);
        p.userData.g = g;
        proxies.push(p);
      }
      return grp;
    };
    veils.push(g);
    return g;
  }
  function setAlpha(g, a) {
    const was = g.alpha < 1, now = a < 1;
    g.alpha = a;
    if (was !== now) for (const { mesh, key } of g.items) {
      if (now && !g.mats.has(key)) g.mats.set(key, fadeFinish(key));
      mesh.material = now ? g.mats.get(key) : finish(key);
      mesh.renderOrder = now ? 5 : 0; // 變半透明時要比魚缸的水、玻璃晚畫，隔著牆才看得到它們
    }
    if (now) for (const m of g.mats.values()) m.opacity = a;
  }
  /* 影子：整個場景共用一個看不見的低面數替身（真的模型不進影子，不然每樣東西都要畫兩次） */
  const cast = new Model();
  const castGeo = (geo, m) => cast.add('matte', geo, null, m);
  const castBox = (m, w, h, d, x = 0, y = h / 2, z = 0) => cast.at(m, () => cast.add('matte', box(w, h, d), null, x, y, z));
  // 執行 fn 往 M 加零件，再用那些零件的外框當影子（太薄、太矮的不用）
  const bb = new THREE.Box3(), bb1 = new THREE.Box3();
  function solidShadow(M, fn) {
    const from = new Map([...M.parts].map(([k, l]) => [k, l.length]));
    fn();
    bb.makeEmpty();
    for (const [k, l] of M.parts) for (let i = from.get(k) || 0; i < l.length; i++) {
      const { geo, m } = l[i];
      if (!geo.boundingBox) geo.computeBoundingBox();
      bb1.copy(geo.boundingBox);
      if (m) bb1.applyMatrix4(m);
      bb.union(bb1);
    }
    const q = bb.getSize(V(0, 0, 0)), c = bb.getCenter(V(0, 0, 0));
    if (Math.min(q.x, q.z) > 0.2 && q.y > 0.25) cast.add('matte', box(q.x * 0.9, q.y * 0.94, q.z * 0.9), null, c.x, c.y - q.y * 0.03, c.z);
  }
  const put = (M, o) => {
    const g = M.group(o);
    root.add(g);
    return g;
  };

  /* ---- 沿著路徑拉出一條斷面 ----
   * pts：[左右位置 v, 高度, 材質, 顏色]，從左（+v）走到右（-v）時正面朝上；高度可以是 { abs } 絕對高度 */
  function ribbon(M, s0, s1, pts, yFn, o = {}) {
    const P = lv.pieceAt((s0 + s1) / 2), turn = Math.abs(P.turn) > 0.01 && s1 > 0 && s0 < lv.total;
    const n = o.step ? Math.max(1, Math.ceil((s1 - s0) / o.step)) : turn ? Math.max(6, Math.ceil((s1 - s0) / 0.18)) : 1;
    for (let k = 0; k < pts.length - 1; k++) {
      const A = pts[k], D = pts[k + 1];
      if (A[2] == null) continue;
      const pos = [], uv = [], idx = [], col = [], c = C(A[3] || '#ffffff');
      let lu = 0, px = null;
      for (let i = 0; i <= n; i++) {
        const s = s0 + ((s1 - s0) * i) / n, a = lv.at(s);
        const base = yFn(Math.max(s0 + 0.002, Math.min(s1 - 0.002, s))); // 交界要取這一段的高度，不是隔壁那段的
        const row = [A, D].map(([v, y]) => {
          // 轉彎內側不要折回來
          if (a.kappa > 0.01) v = Math.min(v, 0.95 / a.kappa);
          if (a.kappa < -0.01) v = Math.max(v, 0.95 / a.kappa);
          const p = W(s, v);
          return [p.x, typeof y === 'number' ? base + y : y.abs, p.z, v];
        });
        if (px) lu += Math.hypot(row[0][0] - px[0], row[0][2] - px[2]);
        else lu = s0;
        px = row[0];
        for (const [x, y, z, v] of row) {
          pos.push(x, y, z);
          if (o.world) uv.push(x, z);
          else uv.push(lu, y - v * (Math.abs(A[0] - D[0]) > 0.02 ? 1 : 0));
          col.push(c.r, c.g, c.b);
        }
        if (i) {
          const q = i * 2;
          idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      M.add(A[2], g);
    }
  }
  // 牆的斷面：從內側牆腳往上、過頂邊、到外側牆腳。left = 左牆（順序反過來）
  function wallRibbon(M, s0, s1, side, prof, yFn) {
    if (side < 0) ribbon(M, s0, s1, prof.map(([d, y, k, c]) => [-d, y, k, c]), yFn);
    else {
      const r = [];
      for (let i = prof.length - 1; i >= 0; i--) {
        const src = i > 0 ? prof[i - 1] : [];
        r.push([prof[i][0], prof[i][1], src[2], src[3]]);
      }
      ribbon(M, s0, s1, r, yFn);
    }
  }
  function wallProxy(s0, s1, side, d, top, bot, yFn) {
    const M = new Model();
    ribbon(M, s0, s1, [[side * d, bot, 'matte'], [side * d, top]], yFn);
    return M.geos()[0][1];
  }

  /* ------------------------------------------------------------------ */
  /* 佔地：放東西前先問這裡能不能放                                            */
  /* ------------------------------------------------------------------ */
  const taken = []; // { x, z, r }
  const rooms = []; // { inv, w, d }
  const samples = [];
  for (let s = EXT0 - (streetS === 0 ? 40 : 0); s <= lv.total + EXT1 + (ramp ? 45 : 0); s += 0.5) {
    const a = lv.at(s), P = a.piece, st = P.th === 'street' || P.th === 'truck';
    samples.push({ x: a.x, z: a.z, c: Math.cos(a.th), s: Math.sin(a.th), l: st ? 2.4 : HALF_W[P.th] + 0.35, r: st ? 11.4 : HALF_W[P.th] + 0.35, st: s, k: Math.abs(a.kappa) });
  }
  // 街道從樓梯間接出來時，馬路往回直直延伸
  const back = [];
  if (street.length && streetS > 0) {
    const a = lv.at(streetS + 0.01);
    for (let d = 0.5; d < 48; d += 0.5) back.push({ x: a.x - Math.cos(a.th) * d, z: a.z + Math.sin(a.th) * d, c: Math.cos(a.th), s: Math.sin(a.th), l: -2, r: 11.4 });
  }
  function hits(x, z, r, pad = 0, skip) {
    for (const q of [...samples, ...back]) {
      if (skip && skip(q)) continue;
      const dx = x - q.x, dz = z - q.z;
      const f = dx * q.c - dz * q.s, right = dx * q.s + dz * q.c;
      if (Math.abs(f) < 0.3 + r + Math.abs(right) * (q.k || 0) * 0.3 && right < q.r + r + pad && -right < q.l + r + pad) return true;
    }
    return false;
  }
  const inRoom = (x, z, pad) => rooms.some((R) => {
    const p = V(x, 0, z).applyMatrix4(R.inv);
    return Math.abs(p.x) < R.w / 2 + pad && p.z > -pad && p.z < R.d + pad;
  });
  const free = (x, z, r, pad = 0) => !hits(x, z, r, pad) && !inRoom(x, z, r + pad) && taken.every((t) => (t.x - x) ** 2 + (t.z - z) ** 2 > (t.r + r) ** 2);
  const take = (x, z, r) => taken.push({ x, z, r });

  /* ------------------------------------------------------------------ */
  /* 室內：地板、樓梯、牆                                                    */
  /* ------------------------------------------------------------------ */
  const PAPER = ['#a9d6cb', '#f6d48e', '#f2b9a3', '#b7cdea'];
  const OUT = { home: '#f8e6c4', stairs: '#ffc4a6' };
  let run = 0; // 每轉一個彎換一種壁紙
  const homeProf = (hw, c, room) => [
    [hw - 0.032, -0.06, 'satin', '#fdfaf3'], [hw - 0.032, 0.13, 'satin', '#fdfaf3'], [hw - 0.012, 0.155, 'satin', '#fbf6ec'], [hw - 0.012, 0.8, 'satin', '#fdfaf3'],
    [hw - 0.045, 0.825, 'satin', '#fdfaf3'], [hw - 0.045, 0.86, 'satin', '#fdfaf3'], [hw - 0.01, 0.885, 'satin', '#fdfaf3'], [hw, 0.885, 'matte', c],
    [hw, WALL_H - 0.12, 'satin', '#fdfaf3'], [hw - 0.05, WALL_H - 0.05, 'satin', '#fdfaf3'], [hw - 0.05, WALL_H, 'satin', '#f0e4cd'],
    [hw + THICK + 0.05, WALL_H, 'satin', '#fdfaf3'], [hw + THICK + 0.05, WALL_H - 0.07, 'satin', '#e6dfd0'], [hw + THICK, WALL_H - 0.07, 'matte', room || OUT.home], [hw + THICK, { abs: G - 0.1 }],
  ];
  const stairProf = (hw) => [
    [hw - 0.03, -0.42, 'satin', '#4d6c74'], [hw - 0.03, 0.2, 'satin', '#5f838b'], [hw, 0.215, 'satin', '#8cc3b9'], [hw, 1.08, 'satin', '#4d6c74'],
    [hw - 0.012, 1.08, 'satin', '#f2b33d'], [hw - 0.012, 1.13, 'satin', '#f2b33d'], [hw, 1.13, 'matte', '#fbf3e0'], [hw, WALL_H, 'matte', '#eadfc9'],
    [hw + THICK + 0.05, WALL_H, 'matte', '#efe6d4'], [hw + THICK + 0.05, WALL_H - 0.1, 'matte', '#d9cfbb'], [hw + THICK, WALL_H - 0.1, O.brickMat(), OUT.stairs], [hw + THICK, { abs: G - 0.1 }],
  ];
  // 走道靠牆放的東西：[寬, 模型, 牆後面是房間時能不能用]
  const DECO = {
    home: [
      [1.1, (M, k) => I.bookcase(M, k), 1], [1.65, (M, k) => I.windowIn(M, 1.05, 0.95, 1.42, ['#ee8a5e', '#5f9fd0', '#e8b23a'][k % 3]), 0], [1.0, (M, k) => I.consoleTable(M, k), 1], [0.55, (M, k) => I.floorPlant(M, k), 1],
      [1.2, (M, k) => I.gallery(M, k), 1], [1.05, (M, k) => I.coatRack(M, k), 1], [1.0, (M, k) => I.cartonStack(M, k), 1], [0.55, (M) => I.wallClock(M), 1],
    ],
    stairs: [
      [1.2, (M, k) => I.aptDoor(M, k), 1], [1.2, (M) => I.gridWindow(M), 0], [1.75, (M, k) => I.bicycle(M, ['#e8413c', '#2f8fd8', '#f0b23c'][k % 3]), 1], [1.2, (M) => I.mailboxes(M), 1], [0.5, (M) => I.extinguisher(M), 1],
      [1.2, (M, k) => I.noticeBoard(M, k), 1], [0.55, (M, k) => I.floorPlant(M, k), 1], [0.65, (M) => I.powerBox(M), 1], [0.7, (M) => I.exitSign(M), 1], [1.0, (M, k) => I.cartonStack(M, k), 1],
    ],
    flight: [[1.2, (M) => I.gridWindow(M), 0], [0.75, (M) => I.exitSign(M), 0], [1.2, (M, k) => I.noticeBoard(M, k), 0]],
  };
  const deck = { home: 0, stairs: 0, flight: 0 };
  // 這個位置附近有障礙物 → 牆邊不要放東西
  const nearFeat = (s, w) => lv.feats.some((f) => {
    const a = f.k === 'door' ? 0.4 : f.k === 'rail' ? 0.7 : f.k === 'beam' ? 0.45 : 0.3, b = f.k === 'door' ? 1.35 : a;
    return s + w / 2 > f.s - a - (f.len || 0) / 2 && s - w / 2 < f.s + b + (f.len || 0) / 2;
  });

  /* ---- 走道旁邊的房間（先決定位置，牆上才知道哪裡不能開窗） ---- */
  // 每種房間：牆的顏色、地板
  const ROOM = {
    living: { wall: '#f3cf9a', floor: () => floorWood(), tint: '#f3dcc0' },
    kitchen: { wall: '#fbe9b8', floor: checkTile, tint: '#ffffff' },
    bedroom: { wall: '#b9c9ea', floor: () => floorWood(), tint: '#e8c9a4' },
    bath: { wall: '#bfe3ea', floor: bathTile, tint: '#ffffff' },
    study: { wall: '#c5d9ae', floor: () => floorWood(), tint: '#cf9f74' },
    kids: { wall: '#f6c3cf', floor: () => floorWood(), tint: '#fff0dc' },
  };
  const KINDS = ['living', 'kitchen', 'bedroom', 'bath', 'study', 'kids'];
  const roomAt = (s, side) => rooms.some((R) => R.side === side && s > R.s - R.w / 2 && s < R.s + R.w / 2);
  {
    let k = 0;
    const runs = [];
    for (const P of lv.pieces) {
      if (P.th !== 'home' || Math.abs(P.turn) > 0.01) continue;
      const q = runs[runs.length - 1], s0 = P === first ? EXT0 : P.s0, s1 = P === last ? P.s1 + EXT1 : P.s1;
      if (q && Math.abs(q[1] - s0) < 0.01) q[1] = s1;
      else runs.push([s0, s1]);
    }
    for (const [a, b] of runs) for (const side of [1, -1]) {
      const D = side > 0 ? 4.0 : 3.6, hw = HALF_W.home;
      for (let s = a + 0.1; s < b - 3.4; ) {
        const w = Math.min(4.6, b - s - 0.1);
        const m = frame(s + w / 2, side * (hw + THICK), lv.gStep(s + w / 2), side > 0 ? Math.PI : 0), inv = m.clone().invert();
        let ok = true;
        for (let i = 0; i <= 6 && ok; i++) for (let j = 1; j <= 5 && ok; j++) {
          const p = V(lerp(-w / 2, w / 2, i / 6), 0, (D * j) / 5).applyMatrix4(m);
          if (hits(p.x, p.z, 0.25, 0, (q) => q.st > a - 0.1 && q.st < b + 0.1 && Math.abs(q.st - s - w / 2) < 30 && lv.at(q.st).piece.turn === 0 && q.st >= a && q.st <= b) || inRoom(p.x, p.z, 0.1)) ok = false;
        }
        if (ok) {
          rooms.push({ s: s + w / 2, side, w, d: D, m, inv, kind: KINDS[k++ % KINDS.length] });
          s += w + 0.26; // 兩個房間各自有牆，中間留牆的厚度
        } else s += 0.6;
      }
    }
  }

  lv.pieces.forEach((P, pi) => {
    if (!indoor(P.th)) return;
    const s0 = pi === 0 ? EXT0 : P.s0, s1 = P === last ? P.s1 + EXT1 : P.s1;
    const hw = HALF_W[P.th], straight = Math.abs(P.turn) < 0.01;
    if (!straight && P.th === 'home') run++;
    const paperC = PAPER[run % PAPER.length];

    /* 地板 / 樓梯 */
    if (P.stairs) {
      const rl = P.len / P.steps, dh = Math.abs(P.rise / P.steps);
      for (let k = 0; k < P.steps; k += 3) {
        const M = new Model(), g = veil(), boxes = [];
        for (let i = k; i < Math.min(P.steps, k + 3); i++) {
          const sa = P.s0 + i * rl, top = lv.gStep(sa + rl / 2), up = P.rise > 0;
          const lip = up ? sa + 0.012 : sa + rl - 0.012; // 前緣（低的那一側）
          M.at(frame(sa + rl / 2, 0, top), () => {
            M.add('satin', rbox(rl + 0.03, 0.05, hw * 2 - 0.05, 0.014, 1), '#d8cab0', up ? -0.015 : 0.015, -0.025, 0);
            M.add('matte', box(rl, dh + 0.3, hw * 2 - 0.05), i % 2 ? '#7fb0a8' : '#8bbab1', 0, -0.05 - (dh + 0.3) / 2, 0);
          });
          M.at(frame(lip, 0, top), () => {
            M.add('matte', box(0.055, 0.012, hw * 2 - 0.16), '#33474d', up ? 0.03 : -0.03, 0.002, 0);
            M.add('matte', box(0.014, 0.014, hw * 2 - 0.16), '#f2b33d', up ? 0.03 : -0.03, 0.0025, 0);
          });
          boxes.push(new THREE.BoxGeometry(rl, 0.1, hw * 2).applyMatrix4(frame(sa + rl / 2, 0, top - 0.05)));
        }
        g.add(M, boxes);
      }
    } else {
      const M = new Model(), g = veil();
      ribbon(M, s0, s1, [[hw, 0, P.th === 'home' ? floorWood() : terrazzo(), '#ffffff'], [-hw, 0]], (s) => lv.gStep(s), { world: true });
      if (P.th === 'home' && straight && P.len > 4 && !P.feats.some((f) => f.k === 'vac')) M.at(frame((P.s0 + P.s1) / 2, 0, P.y0), () => I.rug(M, Math.min(3.6, P.len - 1), 1.7, ...[['#c9553f', '#f0b765'], ['#3f7f9f', '#8fc6d8'], ['#7a5a9c', '#e3b4d0']][run % 3]));
      const pm = new Model();
      ribbon(pm, s0, s1, [[hw, -0.02, 'matte'], [-hw, -0.02]], (s) => lv.gStep(s));
      g.add(M, [pm.geos()[0][1]]);
    }

    /* 牆 + 牆上的東西 */
    for (const side of [1, -1]) {
      // 切成一小段一小段（各自淡出）；房間的邊界也要切
      const cuts = [s0];
      const nc = straight ? Math.max(1, Math.round((s1 - s0) / 2.8)) : 2;
      for (let k = 1; k <= nc; k++) cuts.push(lerp(s0, s1, k / nc));
      for (const R of rooms) if (R.side === side) for (const e of [R.s - R.w / 2, R.s + R.w / 2]) if (e > s0 + 0.05 && e < s1 - 0.05 && cuts.every((c) => Math.abs(c - e) > 0.02)) cuts.push(e);
      cuts.sort((a, b) => a - b);
      // 這一段牆要放什麼
      const items = [];
      if (straight) {
        const set = P.stairs ? 'flight' : P.th;
        let s = s0 + 0.25 + rng() * 0.4;
        while (s < s1 - 0.4) {
          const L = DECO[set], k = deck[set]++, [w, fn, solid] = L[(set === 'flight' ? k : k * 3 + (side > 0 ? 0 : 1)) % L.length];
          const c = s + w / 2;
          if (c + w / 2 > s1 - 0.1) {
            s += 0.5;
            if (w > 1) continue;
            break;
          }
          if (nearFeat(c, w) || (!solid && !P.stairs && roomAt(c, side))) {
            s += 0.35;
            continue;
          }
          items.push([c, fn, k]);
          s += w + (P.stairs ? 1.1 : 0.12) + rng() * 0.35;
        }
      }
      for (let c = 0; c < cuts.length - 1; c++) {
        const a = cuts[c], b = cuts[c + 1], M = new Model(), g = veil();
        const behind = rooms.find((R) => R.side === side && Math.abs((a + b) / 2 - R.s) < R.w / 2);
        wallRibbon(M, a, b, side, P.th === 'home' ? homeProf(hw, paperC, behind && ROOM[behind.kind].wall) : stairProf(hw), (s) => lv.gLin(s));
        // 護牆板的方框
        if (P.th === 'home' && straight) {
          const n = Math.max(1, Math.round((b - a) / 0.6)), w = (b - a) / n;
          const f = plate([[-w / 2 + 0.06, -0.26], [w / 2 - 0.06, -0.26], [w / 2 - 0.06, 0.26], [-w / 2 + 0.06, 0.26]], 0.016, 0.004, [[[-w / 2 + 0.1, -0.22], [-w / 2 + 0.1, 0.22], [w / 2 - 0.1, 0.22], [w / 2 - 0.1, -0.22]]]);
          for (let i = 0; i < n; i++) M.at(onWall(a + w * (i + 0.5), side, hw - 0.012, P.y0 + 0.48), () => M.add('satin', f, '#ffffff', 0, 0, 0.004));
        }
        // 樓梯間的扶手
        if (P.th === 'stairs') {
          const pts = [], n = straight ? 1 : 8;
          for (let i = 0; i <= n; i++) {
            const s = lerp(a, b, i / n), k = lv.at(s).kappa, v = side * (hw - 0.09), p = W(s, k > 0.01 ? Math.min(v, 0.9 / k) : k < -0.01 ? Math.max(v, 0.9 / k) : v);
            pts.push([p.x, lv.gLin(s) + 0.92, p.z]);
          }
          M.add('satin', pipe(pts, 0.026, 3, 10), '#a8683a');
          if (straight) for (let s = a + 0.35; s < b; s += 0.9) M.at(onWall(s, side, hw, lv.gLin(s) + 0.92), () => M.add('metal', pipe([[0, -0.07, 0], [0, -0.07, 0.07], [0, -0.02, 0.09]], 0.009, 4, 6), '#aab2bd'));
        }
        for (const [s, fn, k] of items) if (s >= a && s < b) solidShadow(M, () => M.at(onWall(s, side, hw - (P.th === 'home' ? 0.034 : 0.03), P.stairs ? lv.gStep(s) : P.y0), () => fn(M, k)));
        // 外牆的窗戶（那一側沒有房間才看得到）
        if (straight && !P.stairs && b - a > 1.6 && !roomAt((a + b) / 2, side)) M.at(frame((a + b) / 2, side * (hw + THICK), P.y0, side > 0 ? Math.PI : 0), () => O.win(M, 0, 1.35, 0.01, 0.9, 0.95, { shut: P.th === 'home' ? '#5f9fa6' : null, flowers: P.th === 'home' ? '#ff6f91' : null }));
        g.add(M, [wallProxy(a, b, side, hw, WALL_H, -0.3, (s) => lv.gLin(s))]);
        castGeo(wallProxy(a, b, side, hw + THICK / 2, WALL_H - 0.07, -0.3, (s) => lv.gLin(s)));
      }
    }
  });

  /* ---- 走道的兩頭 ---- */
  const wallFill = (th, c) => (M, w, h, z, y) => {
    M.add('matte', box(0.15, h, w), th === 'home' ? c : '#fbf3e0', 0, y, z);
    M.add('satin', box(0.2, 0.04, w), '#f0e4cd', 0, y + h / 2, z);
  };
  if (indoor(first.th)) {
    // 起點後面的牆
    const hw = HALF_W[first.th], M = new Model(), g = veil();
    M.at(frame(EXT0 - 0.07, 0, first.y0), () => {
      M.add(first.th === 'home' ? 'matte' : O.brickMat(), O.metreBox(0.08, WALL_H - G + first.y0, hw * 2 + THICK * 2), OUT[first.th], -0.05, (WALL_H + G - first.y0) / 2, 0);
      M.add('matte', box(0.06, WALL_H, hw * 2), first.th === 'home' ? PAPER[0] : '#fbf3e0', 0.02, WALL_H / 2, 0);
      M.add('satin', rbox(0.24, 0.08, hw * 2 + THICK * 2 + 0.1, 0.01, 1), '#fdfaf3', -0.02, WALL_H, 0);
      M.at([0.055, 0, 0, 0, Math.PI / 2, 0], () => {
        M.at([-0.6, 0, 0], () => I.aptDoor(M, 1));
        M.at([0.8, 0, 0], () => I.floorPlant(M, 0));
      });
    });
    g.add(M, [new THREE.BoxGeometry(0.1, WALL_H, hw * 2).applyMatrix4(frame(EXT0 - 0.07, 0, first.y0 + WALL_H / 2))]);
  }
  if (indoor(last.th)) {
    // 出口：門開著，看得到外面
    const hw = HALF_W[last.th], s = last.s1 + EXT1, y = lv.gStep(s), M = new Model(), g = veil();
    M.at(frame(s - 0.1, 0, y), () => B.doorway(M, 1.98, hw, WALL_H, wallFill(last.th, PAPER[run % PAPER.length]), 1, false));
    g.add(M, [new THREE.BoxGeometry(0.15, WALL_H - 2, hw * 2).applyMatrix4(frame(s - 0.1, 0, y + WALL_H - 0.12))]);
    const S = new Model();
    const n = Math.max(1, Math.round((y - G) / 0.17)), h = (y - G) / n;
    for (let i = 0; i < n; i++) S.at(frame(s + 0.55 + i * 0.34, 0, y - h * (i + 0.5) - (n - i - 1) * h * 0.5), () => S.add('matte', box(i ? 0.36 : 1.1, h * (n - i), 2.9), i % 2 ? '#d9d0be' : '#e6decd', i ? 0 : -0.2, 0, 0));
    for (let i = 0; i < 7; i++) S.at(frame(s + 1.7 + n * 0.34 + i * 0.95, Math.sin(i * 0.9) * 0.25, G), () => S.add('matte', cyl(0.4, 0.42, 0.07, 9), i % 2 ? '#cfc6b4' : '#ddd5c4', 0, 0.02, 0, 0, i, 0, 1, 1, 1.3));
    put(S);
    for (let i = 0; i < 9; i++) {
      const p = W(s + 1 + i, 0);
      take(p.x, p.z, 1.6);
    }
  }
  // 樓梯間 → 街道的大門
  if (streetS > 0) {
    const hw = HALF_W.stairs, y = lv.gStep(streetS), M = new Model(), g = veil();
    M.at(frame(streetS, 0, y), () => {
      for (const s of [1, -1]) {
        M.add('satin', rbox(0.3, WALL_H + 0.12, 0.3, 0.02, 1), '#f4ead6', 0, WALL_H / 2, s * (hw + 0.08));
        M.add('satin', rbox(0.4, 0.12, 0.4, 0.02, 1), '#e3d8c2', 0, WALL_H + 0.1, s * (hw + 0.08));
        M.add('glow', ball(0.1, 16, 12), '#fff1be', 0.05, WALL_H + 0.26, s * (hw + 0.08));
        M.at([0.35, 0, s * (hw + 0.05), 0, s > 0 ? Math.PI : 0, 0], () => I.floorPlant(M, 1));
      }
    });
    g.add(M, []);
  }

  /* ------------------------------------------------------------------ */
  /* 房間：地板、三面牆、家具                                                 */
  /* ------------------------------------------------------------------ */
  rooms.forEach((R, ri) => {
    const { w, d, m, kind } = R, K = ROOM[kind], y0 = m.elements[13], drop = y0 - G;
    const F = new Model();
    F.at(m, () => {
      const g = O.metreBox(w, 0.06, d), uv = g.attributes.uv, p = g.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
      F.add(K.floor(), g, K.tint, 0, -0.035, d / 2);
      const far = (x, fn, z = 0.05) => solidShadow(F, () => F.at([x, 0, d - z, 0, Math.PI, 0], () => fn(F)));
      const near = (x, fn) => solidShadow(F, () => F.at([x, 0, 0.02], () => fn(F)));
      const lf = (z, fn) => solidShadow(F, () => F.at([-w / 2 + 0.05, 0, z, 0, Math.PI / 2, 0], () => fn(F)));
      const rt = (z, fn) => solidShadow(F, () => F.at([w / 2 - 0.05, 0, z, 0, -Math.PI / 2, 0], () => fn(F)));
      const mid = (x, z, ry, fn) => solidShadow(F, () => F.at([x, 0, z, 0, ry, 0], () => fn(F)));
      if (kind === 'living') {
        mid(0, d * 0.55, 0, (M) => I.rug(M, 2.6, 1.7, '#3f7f9f', '#8fc6d8'));
        far(0, (M) => I.sofa(M, '#d9694a', 2.1));
        near(0, (M) => I.tvUnit(M));
        mid(0, d * 0.53, 0, (M) => {
          I.roundTable(M, 0.42, 0.4, I.WALNUT);
          M.at([0.12, 0.4, 0.05], () => I.smallPot(M, '#ffffff', 0.9));
          M.add('satin', rbox(0.22, 0.03, 0.16, 0.004, 1), '#2f6fb3', -0.14, 0.415, 0.02, 0, 0.4, 0);
        });
        mid(-w / 2 + 0.85, d * 0.52, Math.PI / 2 - 0.4, (M) => M.at([0, 0, -0.4], () => I.armchair(M)));
        far(-w / 2 + 0.55, (M) => I.floorPlant(M, 0));
        far(w / 2 - 0.55, (M) => I.floorLamp(M), 0.35);
        rt(1.3, (M) => I.bookcase(M, ri));
      } else if (kind === 'kitchen') {
        far(-0.4, (M) => I.kitchenUnits(M, Math.min(3.2, w - 1.2)));
        far(w / 2 - 0.55, (M) => I.fridge(M, '#f08a6a'));
        mid(-0.2, d * 0.46, 0, (M) => {
          I.roundTable(M, 0.55, 0.74);
          for (let k = 0; k < 4; k++) M.at([Math.cos(k * 1.571 + 0.5) * 0.72, 0, Math.sin(k * 1.571 + 0.5) * 0.72, 0, -k * 1.571 - 0.5 - Math.PI / 2, 0], () => I.chair(M));
          M.at([0, 0.74, 0], () => I.smallPot(M, '#e4483c', 1.1));
        });
        lf(1.4, (M) => I.consoleTable(M, 1));
        rt(1.4, (M) => I.cartonStack(M, 2));
      } else if (kind === 'bedroom') {
        mid(0.2, d * 0.5, 0, (M) => I.rug(M, 2.6, 1.6, '#7a5a9c', '#e3b4d0'));
        far(0.2, (M) => I.bed(M, '#5b8fc0', 1.6));
        far(-0.95, (M) => I.nightstand(M));
        far(1.35, (M) => I.nightstand(M));
        lf(1.5, (M) => I.wardrobe(M));
        rt(1.2, (M) => I.floorPlant(M, 2));
        near(0.4, (M) => I.consoleTable(M, 2));
      } else if (kind === 'bath') {
        far(-0.5, (M) => I.bathtub(M));
        far(w / 2 - 0.6, (M) => I.floorPlant(M, 2));
        lf(1.4, (M) => I.basin(M));
        rt(1.5, (M) => I.toilet(M));
        rt(2.5, (M) => I.washer(M));
        mid(-0.4, d * 0.55, 0, (M) => M.add('matte', rbox(1.2, 0.03, 0.7, 0.014, 2), '#ffb3c1', 0, 0.015, 0));
      } else if (kind === 'study') {
        mid(0, d * 0.6, 0, (M) => I.rug(M, 2.4, 1.6, '#b5473c', '#e8a15a'));
        far(0.1, (M) => I.desk(M));
        mid(0.1, d - 1.15, 0, (M) => I.officeChair(M));
        far(-w / 2 + 0.75, (M) => I.bookcase(M, ri + 1));
        far(w / 2 - 0.5, (M) => I.floorPlant(M, 1));
        lf(1.5, (M) => I.bookcase(M, ri));
        rt(1.6, (M) => I.armchair(M, '#c9553f'));
        near(0.6, (M) => I.cartonStack(M, 3));
      } else {
        mid(0.2, d * 0.5, 0, (M) => I.rug(M, 2.2, 1.7, '#ffc83d', '#8fd3f0', '#ffffff'));
        far(0.9, (M) => I.bed(M, '#ff8fa3', 1.05));
        far(-w / 2 + 0.8, (M) => I.bookcase(M, ri));
        mid(-0.55, d * 0.5, 0.6, (M) => B.teddy(M, 0.62));
        lf(1.2, (M) => I.wardrobe(M, '#a9d3e0'));
        rt(1.3, (M) => I.consoleTable(M, 1));
        for (let i = 0; i < 7; i++) F.add('gloss', i % 2 ? rbox(0.15, 0.15, 0.15, 0.02, 1) : ball(0.085, 14, 10), ['#e4483c', '#3f8fd0', '#ffc83d', '#6cb655'][i % 4], 0.3 + Math.cos(i * 2.1) * 0.6, 0.085, d * 0.5 + Math.sin(i * 2.1) * 0.5, 0, i, 0);
      }
    });
    put(F);
    // 牆
    const RW = new Model(), rv = veil(), blocks = [];
    const mk = (len, tr, fn) => {
      const M = RW, mm = m.clone().multiply(new THREE.Matrix4().makeRotationY(tr[2]).setPosition(tr[0], 0, tr[1]));
      M.at(mm, () => {
        // 內側朝 +z
        M.add('matte', box(len, WALL_H, 0.04), K.wall, 0, WALL_H / 2, -0.02);
        M.add('satin', box(len, 0.13, 0.02), '#fdfaf3', 0, 0.065, 0.01);
        M.add('matte', box(len + 0.12, WALL_H + drop, 0.08), OUT.home, 0, (WALL_H - drop) / 2, -0.08);
        M.add('satin', rbox(len + 0.24, 0.07, 0.2, 0.01, 1), '#f0e4cd', 0, WALL_H, -0.05);
        if (fn) fn(M);
      });
      blocks.push(new THREE.PlaneGeometry(len, WALL_H).applyMatrix4(mm.clone().multiply(new THREE.Matrix4().makeTranslation(0, WALL_H / 2, -0.05))));
      castBox(mm, len, WALL_H - 0.08, 0.03, 0, WALL_H / 2 - 0.04, -0.07);
    };
    // 側牆外面不是別的房間或走道才開窗
    const open = (e) => {
      const p = V(e * (w / 2 + 0.7), 0, d / 2).applyMatrix4(m);
      return !inRoom(p.x, p.z, 0) && !hits(p.x, p.z, 0.2);
    };
    const curtain = { living: '#3f8f8a', kitchen: '#ee8a5e', bedroom: '#7a5a9c', bath: '#5f9fd0', study: '#c9553f', kids: '#ffc83d' }[kind];
    mk(w, [0, d, Math.PI], (M) => {
      const xs = kind === 'kitchen' ? [0.4] : w > 4 ? [-1.1, 1.1] : [0];
      for (const x of xs) {
        M.at([x, 0, 0.0], () => I.windowIn(M, 1.0, 0.8, 1.6, curtain));
        M.at([x, 0, -0.12, 0, Math.PI, 0], () => O.win(M, 0, 1.45, 0, 1.0, 1.0, { shut: '#5f9fa6', flowers: '#ff6f91' }));
      }
    });
    mk(d, [-w / 2, d / 2, Math.PI / 2], (M) => {
      M.at([d * 0.25, 0, 0], () => I.gallery(M, ri));
      if (open(-1)) M.at([0, 0, -0.12, 0, Math.PI, 0], () => O.win(M, 0, 1.4, 0, 0.9, 1.0, { shut: '#5f9fa6' }));
    });
    mk(d, [w / 2, d / 2, -Math.PI / 2], (M) => {
      M.at([-d * 0.25, 0, 0], () => I.gallery(M, ri + 1));
      if (open(1)) M.at([0, 0, -0.12, 0, Math.PI, 0], () => O.win(M, 0, 1.4, 0, 0.9, 1.0, { shut: '#5f9fa6' }));
    });
    rv.add(RW, blocks);
  });

  /* ------------------------------------------------------------------ */
  /* 街道                                                                 */
  /* ------------------------------------------------------------------ */
  if (street.length) {
    const M = new Model(), stone = '#c9bfad', dk = '#a59b8a';
    const sEnd = ramp ? ramp.s0 + 0.7 : lv.total + 10;
    const walk = [[2.17, { abs: G - 0.05 }, 'matte', dk], [2.17, -0.03, 'matte', stone], [2.13, 0, 'matte', stone], [2.0, 0, pavers(), '#ffffff'], [-2.0, 0, 'matte', stone], [-2.13, 0, 'matte', stone], [-2.17, -0.03, 'matte', dk], [-2.17, { abs: G - 0.05 }]];
    street.forEach((P) => {
      const a = P === first ? EXT0 : P.s0, b = P === street[street.length - 1] && !ramp ? sEnd : P.s1;
      if (P.stairs) {
        // 路邊石：往下一階
        for (let k = 0; k < P.steps; k++) {
          const sa = P.s0 + (k * P.len) / P.steps, sb = P.s0 + ((k + 1) * P.len) / P.steps;
          ribbon(M, sa, sb, walk, () => lv.gStep((sa + sb) / 2), { world: true });
          const h = lv.gStep((sa + sb) / 2) - lv.gLin(P.s1);
          if (h > 0.02) M.at(frame(sb, 0, lv.gStep((sa + sb) / 2)), () => {
            M.add('matte', box(0.02, h + 0.02, 4.3), dk, 0.0, -h / 2 - 0.01, 0);
            M.add('matte', box(0.14, 0.014, 4.2), '#f2b33d', -0.08, 0.004, 0);
          });
        }
        if (P.steps === 1) M.at(frame(P.s1, 0, P.y0), () => {
          M.add('matte', rbox(0.16, 0.06, 4.34, 0.02, 1), stone, -0.07, -0.025, 0);
          M.add('matte', box(0.02, -P.rise, 4.3), dk, -0.005, P.rise / 2, 0);
          M.add('matte', box(0.07, 0.006, 4.2), '#f2b33d', -0.09, 0.007, 0);
        });
      } else ribbon(M, a, b, walk, (s) => lv.gStep(s), { world: true });
    });
    if (ramp) ribbon(M, ramp.s0, sEnd, walk, () => ramp.y0, { world: true });
    // 馬路（絕對高度）、對面的人行道
    const flat = () => G;
    const road = [[-2.17, 0.012, 'matte', '#9aa0a8'], [-2.55, 0.008, asphalt(), '#ffffff'], [-8.5, 0.008, 'matte', '#9aa0a8'], [-8.75, 0.012, 'matte', dk], [-8.75, 0.13, 'matte', stone], [-8.95, 0.13, pavers(), '#ffffff'], [-11.2, 0.13, 'matte', dk], [-11.2, -0.1]];
    const line = (a, b, v0, v1, c = '#ffffff') => ribbon(M, a, b, [[v0, 0.016, 'matte', c], [v1, 0.016]], flat);
    const seg = lv.pieces.filter((P) => P.s1 > streetS + 0.01).map((P) => [P === first ? EXT0 - 40 : P.s0, P === last ? lv.total + 48 : P.s1]);
    for (const [a, b] of seg) {
      ribbon(M, a, b, road, flat, { world: true });
      line(a, b, -2.72, -2.82);
      line(a, b, -8.25, -8.35);
      const mid = Math.abs(lv.pieceAt((a + b) / 2).turn) > 0.01 && a > 0;
      for (let s = a; s < b - 0.4; s += mid ? 0.8 : 2.4) line(s, Math.min(b, s + (mid ? 0.45 : 1.3)), -5.46, -5.6, '#ffd75e');
    }
    if (streetS > 0) {
      // 從樓梯間出來：馬路往回直直延伸
      const a = lv.at(streetS + 0.01);
      const R = new Model();
      const straightW = (v0, v1, y, key, c) => {
        const g = new THREE.PlaneGeometry(48, Math.abs(v1 - v0)).rotateX(-Math.PI / 2);
        g.translate(-24, y, -(v0 + v1) / 2);
        const mm = new THREE.Matrix4().makeTranslation(a.x, G, a.z).multiply(new THREE.Matrix4().makeRotationY(a.th));
        g.applyMatrix4(mm);
        const p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
        R.add(key, g, c);
      };
      straightW(-2.17, -2.55, 0.01, 'matte', '#9aa0a8');
      straightW(-2.55, -8.5, 0.008, asphalt(), '#ffffff');
      straightW(-8.95, -11.2, 0.13, pavers(), '#ffffff');
      straightW(-8.5, -8.95, 0.13, 'matte', stone);
      straightW(-5.46, -5.6, 0.016, 'matte', '#ffd75e');
      put(R, { order: 3 });
    }
    // 斑馬線
    const zs = streetS + (streetS ? 13 : 13.2);
    for (let v = -2.95; v > -8.1; v -= 0.85) line(zs, zs + 2.2, v, v - 0.45);
    if (ramp) {
      // 卡車停的地方
      ribbon(M, ramp.s0 + 0.7, lv.total + 22, [[2.6, 0.006, asphalt(), '#f0f0f0'], [-2.6, 0.006]], flat, { world: true });
      for (const s of [ramp.s0 + 1.1, lv.total + 5.4]) M.at(frame(s, 0, G), () => M.add('matte', box(0.1, 0.004, 4.6), '#ffffff', 0, 0.01, 0));
    }
    put(M, { order: 3 });

    /* 左邊的院子：柵欄、樹籬、花圃、樹、房子 */
    const yard = new Model();
    const sL = lv.total + 14, spot = (s, v, r, y, ry, fn, pad = 0) => {
      const p = W(s, v);
      if (!free(p.x, p.z, r, pad)) return false;
      take(p.x, p.z, r);
      yard.at(frame(s, v, y, ry), () => fn(yard));
      return true;
    };
    const gate = lv.feats.find((f) => f.skin === 'awning');
    const S0 = streetS > 0 ? streetS + 1.5 : EXT0 - 6;
    if (gate) {
      const p = W(gate.s + 0.2, 4.55);
      if (!hits(p.x, p.z, 2.0, 0, (q) => Math.abs(q.st - gate.s) < 4.6)) {
        for (const d of [-1.3, 0, 1.3]) {
          const q = W(gate.s + 0.2 + d, 4.55);
          take(q.x, q.z, 1.8);
        }
        const bk = new Model(), g = veil();
        bk.at(frame(gate.s + 0.2, 4.55, G), () => O.bakery(bk));
        castBox(frame(gate.s + 0.2, 4.55, G), 4.6, 3.4, 3.6);
        castBox(frame(gate.s + 0.2, 4.55, G), 4.4, 0.06, 0.8, 0, 2.6, 2.2);
        bk.at(frame(gate.s + 0.2, 2.45, G), () => bk.add('matte', box(4.6, 0.1, 0.7), stone, 0, 0.05, 0));
        g.add(bk, [new THREE.BoxGeometry(4.6, 3.4, 3.6).applyMatrix4(frame(gate.s + 0.2, 4.55, G + 1.7))]);
      }
    }
    let hi = 0;
    for (let s = S0; s < sL; s += 0.4) {
      const p = W(s, 9.6);
      if (!free(p.x, p.z, 3.7)) continue;
      take(p.x, p.z, 3.9);
      const H = new Model();
      H.at(frame(s, 9.6, G), () => O.house(H, hi++));
      castBox(frame(s, 9.6, G), 5.6, 6.2, 4.4);
      put(H);
      // 門口的石板路
      const px = (hi - 1) % 2 ? 1.3 : -1.3;
      for (let k = 0; k < 6; k++) yard.at(frame(s + px, 5.6 - k * 0.62, G), () => yard.add('matte', cyl(0.3, 0.32, 0.05, 9), k % 2 ? '#d9d2c4' : '#c9c1b1', 0, 0.02, 0, 0, k, 0, 1.3, 1, 0.85));
    }
    let fi = 0;
    for (let s = S0; s < sL; s += 2.1, fi++) {
      const k = fi % 5;
      if (k < 3) spot(s, 2.72, 0.32, G, 0, (Y) => O.picket(Y, 2.1), 0) && spot(s, 3.12, 0.05, G, 0, (Y) => k === 1 && O.flowerBed(Y, 1.7, fi));
      else if (k === 3) spot(s, 2.8, 0.3, G, 0, (Y) => solidShadow(Y, () => O.hedge(Y, 1.9, fi)));
    }
    /* 人行道邊、對面 */
    const kit = [(Y) => O.postbox(Y), (Y) => O.bench(Y), (Y) => O.hydrant(Y), (Y) => O.trash(Y)];
    let q = 0;
    for (let s = S0; s < lv.total - 8; s += 2.9, q++) {
      if (lv.feats.some((f) => Math.abs(f.s - s) < 1.2 && f.k !== 'bumpy') || lv.feats.some((f) => f.k === 'bumpy' && s > f.s - 0.5 && s < f.s + f.len + 0.5)) continue;
      const lampy = q % 3 === 0;
      if (lampy && s > -4 && s < 7) continue; // 大廳的鏡頭繞著起點轉，不要擋住人
      // 高的放左邊（鏡頭在右後方），矮的消防栓、垃圾桶放馬路邊
      const low = q % 4 > 1;
      yard.at(frame(s, lampy ? 1.84 : low ? -1.82 : 1.8, lv.gStep(s), lampy ? Math.PI / 2 : low ? Math.PI : 0), () => (lampy ? O.lamp(yard) : solidShadow(yard, () => yard.at([0, 0, -0.02, 0, 0, 0, 0.92], () => kit[q % 4](yard)))));
      if (lampy) castGeo(cyl(0.06, 0.08, 3.6, 6), frame(s, 1.84, lv.gStep(s) + 1.8));
    }
    for (let s = S0; s < sL; s += 6.4) yard.at(frame(s, -9.3, G + 0.13, -Math.PI / 2), () => O.lamp(yard));
    let ri = 0;
    for (let s = S0 - 4; s < sL + 4; s += 0.5) {
      const p = W(s, -13.1);
      if (taken.some((t) => t.row && Math.hypot(t.x - p.x, t.z - p.z) < 5.62) || hits(p.x, p.z, 1.6, 0)) continue;
      taken.push({ x: p.x, z: p.z, r: 3.4, row: 1 });
      const H = new Model();
      H.at(frame(s, -13.1, G, Math.PI), () => O.rowhouse(H, ri++));
      put(H);
    }
    // 街道裝飾切成一塊一塊，鏡頭外的就不用畫
    const blocks = new Map();
    for (const [key, list] of yard.parts) for (const p of list) {
      const e = p.m ? p.m.elements : [], k = Math.floor((e[12] || 0) / 13) + ',' + Math.floor((e[14] || 0) / 13);
      if (!blocks.has(k)) blocks.set(k, new Model());
      const B1 = blocks.get(k).parts;
      B1.set(key, [...(B1.get(key) || []), p]);
    }
    for (const Y of blocks.values()) put(Y);
    // 路邊停的車
    const cars = new Model();
    (streetS ? [3, 11] : [-3.5, 4.5, 11]).forEach((d, i) => {
      const m = frame(streetS + d, -7.35, G + 0.01, i % 2 ? Math.PI : 0);
      cars.at(m, () => O.parkedCar(cars, ['#5fc2b4', '#ff8f5a', '#7a8fe0'][i % 3]));
      castBox(m, 3.5, 1.0, 1.5, 0, 0.8, 0);
    });
    put(cars);
  }

  /* ---- 卡車、坡道 ---- */
  if (ramp) {
    const P = ramp, hw = 1.3, M = new Model(), up = (s) => lv.gLin(s);
    ribbon(M, P.s0, P.s1, [[hw, -0.045, 'metal', '#c9d1da'], [hw, 0.075, 'metal', '#dfe5ec'], [hw - 0.06, 0.075, 'metal', '#c9d1da'], [hw - 0.06, 0.004, 'satin', '#aeb9c4'], [-hw + 0.06, 0.004, 'metal', '#c9d1da'], [-hw + 0.06, 0.075, 'metal', '#dfe5ec'], [-hw, 0.075, 'metal', '#c9d1da'], [-hw, -0.045]], up);
    const slope = Math.atan2(P.rise, P.len);
    for (let s = P.s0 + 0.14; s < P.s1; s += 0.17) M.at(frame(s, 0, up(s)), () => M.add('metal', rbox(0.03, 0.018, hw * 2 - 0.2, 0.006, 1), '#e6ebf1', 0, 0.009, 0, 0, 0, slope));
    for (const z of [-0.92, 0.92]) M.at(frame((P.s0 + P.s1) / 2, 0, up((P.s0 + P.s1) / 2)), () => M.add('matte', box(P.len / Math.cos(slope) - 0.1, 0.004, 0.09), '#ffc83d', 0, 0.02, z, 0, 0, slope));
    put(M);
    const T = lv.pieces.find((p) => p.th === 'truck' && p.rise === 0);
    const L = lv.total + EXT1 - T.s0, w = HALF_W.truck, m = frame(T.s0, 0, T.y0), gy = G - T.y0 + 0.006;
    const inFrame = (fn) => {
      const K = new Model();
      K.at(m, () => fn(K));
      return K;
    };
    put(inFrame((K) => {
      O.truckBase(K, L, w, gy);
      O.truckCab(K, L, w, gy);
    }));
    castBox(m, L, 0.12, w * 2, L / 2, -0.1, 0);
    castBox(m, 1.7, 2.1, w * 2, L + 1.05, 0.6, 0);
    for (const q of [1, -1]) castBox(m, L, TRUCK_H - 0.06, 0.03, L / 2, TRUCK_H / 2 - 0.03, q * (w + 0.06));
    castBox(m, 0.03, TRUCK_H - 0.06, w * 2, L + 0.05, TRUCK_H / 2 - 0.03, 0);
    put(inFrame((K) => K.at([lv.total - T.s0 + 0.75, 0, 0], () => O.truckLoad(K, w))));
    for (const side of [1, -1]) {
      const g = veil();
      g.add(inFrame((K) => O.truckWall(K, L, w, TRUCK_H, side)), [new THREE.BoxGeometry(L, TRUCK_H, 0.1).applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeTranslation(L / 2, TRUCK_H / 2, side * (w + 0.06))))]);
    }
    const g = veil();
    g.add(inFrame((K) => O.truckFront(K, L, w, TRUCK_H)), []);
  }

  /* ------------------------------------------------------------------ */
  /* 草地、樹、遠景                                                         */
  /* ------------------------------------------------------------------ */
  {
    const c = W(lv.total / 2, 0);
    // 比外面地面低的走道（地下室）：草地要挖洞
    const shape = new THREE.Shape([[-200, -200], [200, -200], [200, 200], [-200, 200]].map(([x, z]) => new THREE.Vector2(c.x + x, -(c.z + z))));
    if (street.length && streetS > 0) {
      let s0 = null, s1 = null;
      for (let s = 0; s < streetS; s += 0.1) if (lv.gLin(s) < G + 0.02) {
        if (s0 == null) s0 = s;
        s1 = s;
      }
      if (s0 != null) {
        const e = HALF_W.stairs + THICK - 0.02, L = [], R = [];
        for (let s = s0 - 0.6; s <= s1 + 0.6; s += 0.2) {
          const k = lv.at(s).kappa, a = W(s, k > 0.01 ? Math.min(e, 0.94 / k) : e), b = W(s, k < -0.01 ? Math.max(-e, 0.94 / k) : -e);
          L.push(new THREE.Vector2(a.x, -a.z));
          R.push(new THREE.Vector2(b.x, -b.z));
        }
        shape.holes.push(new THREE.Path([...L, ...R.reverse()]));
      }
    }
    const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
    const lawn = new Model().add(grass(), g.translate(0, G, 0), '#ffffff');
    put(lawn, { order: 4 });

    // 轉彎內側不要種樹（鏡頭會從上面掃過去）
    const turns = lv.pieces.filter((P) => Math.abs(P.turn) > 0.01).map((P) => W((P.s0 + P.s1) / 2, P.turn > 0 ? 2.4 : -2.4));
    const box3 = new THREE.Box3();
    for (const s of samples) if (s.st > EXT0 - 6 && s.st < lv.total + 14) box3.expandByPoint(V(s.x, 0, s.z));
    const pick = (m) => [lerp(box3.min.x - m, box3.max.x + m, rng()), lerp(box3.min.z - m, box3.max.z + m, rng())];
    const inst = (geo, list) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, finish('matte'), list.length);
      const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = V(0, 1, 0);
      list.forEach(([x, y, z, s, sy, c2], i) => {
        im.setMatrixAt(i, mm.compose(V(x, y, z), qq.setFromAxisAngle(up, (i * 2.4) % TAU), V(s, sy || s, s)));
        if (c2) im.setColorAt(i, C(c2));
      });
      im.receiveShadow = true;
      im.computeBoundingSphere();
      root.add(im);
    };
    // 鄰居的房子
    if (!street.length) {
      for (let n = 0, tries = 0; n < 4 && tries < 300; tries++) {
        const [x, z] = pick(20);
        if (!free(x, z, 4.2, 3.5)) continue;
        take(x, z, 5);
        const H = new Model(), dx = c.x - x, dz = c.z - z;
        castBox(new THREE.Matrix4().makeTranslation(x, G, z), 5, 6.2, 5);
        H.at([x, G, z, 0, Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : dz > 0 ? 0 : Math.PI, 0], () => O.house(H, n + 1));
        put(H);
        n++;
      }
    }
    const trees = [[], [], [], []], bushes = [[], []], tufts = [], blooms = [], stones = [];
    for (let n = 0, tries = 0; n < 30 && tries < 600; tries++) {
      const [x, z] = pick(22), s = 0.95 + rng() * 0.35;
      if (!free(x, z, 1.2, 0.5) || turns.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
      take(x, z, 1.7);
      trees[[0, 1, 0, 2, 1, 3][n % 6]].push([x, G - 0.05, z, s, s * (0.9 + rng() * 0.25)]);
      cast.add('matte', ico(1.0 * s, 1), null, x, G + 2.05 * s, z);
      n++;
    }
    for (let n = 0, tries = 0; n < 34 && tries < 600; tries++) {
      const [x, z] = pick(12);
      if (!free(x, z, 0.55)) continue;
      take(x, z, 0.6);
      bushes[n % 2].push([x, G - 0.02, z, 0.95 + rng() * 0.5]);
      n++;
    }
    for (let i = 0; i < 380; i++) {
      const [x, z] = pick(9);
      if (!free(x, z, 0.12)) continue;
      if (i % 13 === 0) blooms.push([x, G, z, 0.55 + rng() * 0.3, null, ['#ffffff', '#ffd23f', '#ff8fb0', '#b69bff'][(i / 13) % 4]]);
      else if (i % 41 === 0) stones.push([x, G + 0.04, z, 0.12 + rng() * 0.16]);
      else tufts.push([x, G, z, 0.4 + rng() * 0.35]);
    }
    trees.forEach((l, k) => inst(O.treeGeo(k), l));
    inst(O.bushGeo(), bushes[0]);
    inst(O.bushGeo('#3a7a34', '#a6d85f', '#ff7fa8'), bushes[1]);
    inst(twoSided(O.grassTuft('#5fa53f', '#a8d86c')), tufts);
    inst(twoSided(O.flower()), blooms);
    inst(O.stoneGeo(), stones);
    // 遠方的山丘
    const hills = new Model();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, r = 95 + (i % 3) * 14, h = 9 + ((i * 7) % 5) * 3;
      hills.add('matte', new THREE.SphereGeometry(1, 12, 5, 0, TAU, 0, Math.PI / 2), i % 2 ? '#7fbf6a' : '#93cc78', c.x + Math.cos(a) * r, G - 1, c.z + Math.sin(a) * r, 0, a, 0, 22 + (i % 4) * 5, h, 24);
    }
    put(hills, { receive: false, order: 5 });
    // 雲
    const cm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const cg = O.cloudGeo();
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(cg, cm), a = i * 0.9 + 0.3;
      m.position.set(c.x + Math.cos(a) * (55 + (i % 3) * 16), G + 24 + (i % 4) * 5, c.z + Math.sin(a) * (55 + (i % 3) * 16));
      m.scale.setScalar(7 + (i % 3) * 2.5);
      root.add(m);
      anims.push((t) => (m.position.y = G + 24 + (i % 4) * 5 + Math.sin(t * 0.2 + i) * 0.6));
    }
  }

  /* ------------------------------------------------------------------ */
  /* 機關                                                                 */
  /* ------------------------------------------------------------------ */
  let homeRun = 0;
  for (const f of lv.feats) {
    const P = f.piece, hw = HALF_W[P.th] || 1.5, y = lv.gLin(f.s), m = frame(f.s, 0, y);
    const M = new Model(), info = { f };
    if (f.k === 'beam') {
      M.at(m, () => (f.skin === 'pipe' ? B.pipes(M, f.clear, hw) : f.skin === 'awning' ? B.signGate(M, f.clear) : B.shelf(M, f.clear, hw)));
      if (f.skin === 'pipe') castBox(m, 0.3, 0.16, hw * 2, 0.08, f.clear + 0.14, 0);
      else if (f.skin === 'awning') {
        castBox(m, 0.08, 0.62, 2.5, 0, f.clear + 0.33, 0);
        for (const z of [-1.36, 1.36]) castBox(m, 0.11, f.clear + 0.8, 0.11, 0, undefined, z);
      } else castBox(m, 0.34, 0.4, hw * 2, 0, f.clear + 0.22, 0);
      // 招牌、吊櫃經過時會擋住後面的人；水管很細，不用淡出
      if (f.skin === 'pipe') put(M);
      else {
        const [h, w] = f.skin === 'awning' ? [0.72, 2.7] : [0.42, hw * 2];
        veil().add(M, [new THREE.BoxGeometry(0.2, h, w).applyMatrix4(frame(f.s, 0, y + f.clear + h / 2))]);
      }
    } else if (f.k === 'door') {
      const truck = f.skin === 'truck', g = veil();
      homeRun = lv.pieces.filter((q) => q.s1 <= P.s0 + 0.01 && q.th === 'home' && Math.abs(q.turn) > 0.01).length;
      M.at(m, () => (truck ? B.rollerDoor(M, f.clear, hw, TRUCK_H) : B.doorway(M, f.clear, hw, WALL_H, wallFill(P.th, PAPER[homeRun % PAPER.length]), Math.round(f.s))));
      const top = truck ? TRUCK_H : WALL_H;
      castBox(m, 0.16, top - f.clear - 0.06, hw * 2, 0, (top + f.clear) / 2, 0);
      if (!truck) for (const z of [1, -1]) castBox(m, 1.0, f.clear, 0.05, 0.64, undefined, z * 1.32);
      g.add(M, [new THREE.BoxGeometry(0.2, top - f.clear, hw * 2).applyMatrix4(frame(f.s, 0, y + (top + f.clear) / 2))]);
    } else if (f.k === 'rail') {
      if (f.skin === 'barrier') {
        M.at(m, () => {
          B.barrier(M, f.h);
          B.barrierLights(M, f.h);
        });
        const lm = new THREE.MeshLambertMaterial({ color: 0xffa61c, emissive: 0xff7a00, emissiveIntensity: 1 });
        for (const s of [1, -1]) {
          const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 12), lm);
          l.scale.x = 0.75;
          l.applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, f.h - 0.055, s * 0.67)));
          root.add(l);
        }
        anims.push((t) => (lm.emissiveIntensity = Math.sin(t * 6) > 0 ? 1.7 : 0.15));
        const cone = new THREE.InstancedMesh(trafficCone(), finish('matte'), 2);
        [[-0.9, 1.72], [0.9, -1.72]].forEach(([d, v], i) => cone.setMatrixAt(i, frame(f.s + d, v, y, i).multiply(new THREE.Matrix4().makeScale(0.55, 0.55, 0.55))));
        cone.castShadow = true;
        cone.computeBoundingSphere();
        root.add(cone);
        for (const [q, h] of [[f.h - 0.13, 0.24], [f.h - 0.47, 0.2], [f.h - 0.76, 0.16]]) castBox(m, 0.05, h, 1.24, 0, q, 0);
      } else {
        M.at(m, () => B.toys(M, f.h, f.len));
        castBox(m, f.len, 0.44, 0.82);
        castGeo(ico(0.2, 1), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.68, 0.03)));
        castGeo(ico(0.17, 1), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.0, 0.03)));
      }
      put(M);
    } else if (f.k === 'vac') {
      const grp = new THREE.Group();
      grp.applyMatrix4(m);
      const r = f.skin === 'dog' ? B.buildDog() : B.buildVacuum();
      Object.assign(info, r);
      info.mover = r.obj;
      grp.add(r.obj);
      root.add(grp);
      // 地上的警示線
      M.at(m, () => {
        for (let z = -hw + 0.2; z < hw - 0.1; z += 0.34) M.add('matte', box(0.07, 0.004, 0.2), '#ffcb1f', 0, 0.006, z + 0.07);
      });
      put(M);
    } else if (f.k === 'bumpy') {
      ribbon(M, f.s, f.s + f.len, [[1.98, 0.012, gravel(), '#ffffff'], [-1.98, 0.012]], (s) => lv.gStep(s), { world: true });
      put(M);
      const n = 110, im = ['#c4b7a3', '#a89a87'].map((c) => new THREE.InstancedMesh(O.stoneGeo(c), finish('matte'), n / 2));
      const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler();
      for (let i = 0; i < n; i++) {
        const s = f.s + 0.06 + rng() * (f.len - 0.12), v = (rng() * 2 - 1) * 1.9, p = W(s, v), k = 0.018 + rng() ** 2 * 0.05;
        im[i % 2].setMatrixAt(i >> 1, mm.compose(V(p.x, lv.gStep(s) + 0.012 + k * 0.4, p.z), qq.setFromEuler(e.set(0, rng() * 6, 0)), V(k * 1.3, k, k * 1.3)));
      }
      for (const q of im) {
        q.receiveShadow = true;
        q.computeBoundingSphere();
        root.add(q);
      }
      const cone = new THREE.InstancedMesh(trafficCone(), finish('matte'), 6);
      [[0, 1.8], [0, -1.8], [f.len / 2, 1.8], [f.len / 2, -1.8], [f.len, 1.8], [f.len, -1.8]].forEach(([d, v], i) => cone.setMatrixAt(i, frame(f.s + d, v, lv.gStep(f.s + d), i).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5))));
      cone.castShadow = true;
      cone.computeBoundingSphere();
      root.add(cone);
    }
    featObjs.push(info);
  }

  /* ---- 終點 ---- */
  {
    const s = lv.total - 0.15, P = lv.pieceAt(s), hw = HALF_W[P.th] || 1.5, y = lv.gStep(s);
    const M = new Model();
    M.at(frame(s, 0, y), () => {
      B.goalLine(M, Math.min(hw, 1.6) - 0.05);
      B.goalBanner(M, hw - 0.04, P.th === 'truck' ? TRUCK_H - 0.02 : WALL_H - 0.02);
    });
    put(M);
  }

  if (cast.parts.size) {
    const c = caster(cast.geos()[0][1]);
    c.frustumCulled = false;
    root.add(c);
  }

  /* 暖身：先把所有 shader（包含半透明的版本）編譯好、模型和貼圖上傳，玩的時候才不會突然卡一下。
     編譯在背景跑（最多等 2.5 秒），這段時間畫面停在上一格，不會整個當住 */
  async function warm(renderer, scene, camera, alive) {
    const keys = new Map(), hold = new THREE.Group();
    for (const g of veils) for (const { mesh, key } of g.items) if (!keys.has(key)) keys.set(key, mesh.geometry);
    for (const [key, geo] of keys) hold.add(new THREE.Mesh(geo, fadeKeep(key)));
    root.add(hold);
    await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
    if (!alive()) return;
    const culled = [];
    scene.traverse((o) => {
      if (o.isMesh && o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    renderer.render(scene, camera);
    for (const o of culled) o.frustumCulled = true;
    root.remove(hold);
  }

  /* ---- 擋住鏡頭的牆：從鏡頭往木板、工人拉線，打到的那一組變半透明 ---- */
  for (const p of proxies) {
    p.geometry.computeBoundingSphere();
    p.updateMatrixWorld();
  }
  const ray = new THREE.Raycaster();
  const rayDir = new THREE.Vector3(), found = [];
  function updateOcclusion(cam, targets, dt) {
    for (const g of veils) g.hit = false;
    for (const tp of targets) {
      rayDir.subVectors(tp, cam);
      const dist = rayDir.length();
      if (dist < 0.5) continue;
      ray.set(cam, rayDir.divideScalar(dist));
      ray.far = dist - 0.3;
      found.length = 0;
      for (const h of ray.intersectObjects(proxies, false, found)) h.object.userData.g.hit = true;
    }
    const k = Math.min(1, dt * 7);
    for (const g of veils) {
      const want = g.hit ? 0.16 : 1;
      if (g.alpha === want) continue;
      const a = g.alpha + (want - g.alpha) * k;
      setAlpha(g, Math.abs(a - want) < 0.01 ? want : a);
    }
  }

  function update(t, dt, sim, cam, targets) {
    for (const a of anims) a(t, dt, sim);
    if (cam && targets) updateOcclusion(cam, targets, dt);
    if (!sim) return;
    for (const info of featObjs) {
      if (info.f.k !== 'vac') continue;
      const vc = sim.S.vacs.find((x) => x.f === info.f);
      if (!vc) continue;
      info.mover.position.z = -vc.x;
      const moving = vc.wait <= 0;
      info.mover.rotation.y = vc.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      if (info.legs) {
        info.legs.forEach((lg, i) => (lg.rotation.z = moving ? Math.sin(t * 20 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.65 : 0));
        info.tail.rotation.x = Math.sin(t * 16) * 0.6;
        info.mover.position.y = moving ? Math.abs(Math.sin(t * 20)) * 0.03 : 0;
      } else {
        info.led.material.emissiveIntensity = Math.sin(t * 8) > 0 ? 1.8 : 0.4;
        info.brushes.forEach((b, i) => (b.rotation.y = t * (i ? -14 : 14)));
        if (!moving) info.mover.rotation.y = t * 3;
      }
    }
  }

  // 淡出用的材質平常沒掛在場景上，要另外清
  const dispose = () => veils.forEach((g) => g.mats.forEach((m) => m.dispose()));

  return { root, update, warm, dispose };
}
