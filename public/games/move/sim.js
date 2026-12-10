/*
 * 搬家大作戰 — 規則與物理（純數學，不碰畫面）
 *
 * 木板永遠有 4 個角（左前 FL、右前 FR、左後 BL、右後 BR），每個角的高度＝
 *   地面高度 + 側坡 + 抬的高度 C + R × 那個角的輸入（-1 ~ 1）+ 絆倒/顛簸的晃動
 * 玩家人數不同時，手機的輸入對應到 4 個角的方式不同（見 cornerInputs）。
 * 4 個角的高度用最小平方法求出一個平面 → 前後坡度 p、左右坡度 r。
 * 貨物在板子上依「重力沿著坡的分量 + 起步/煞車的慣性 + 轉彎的離心力」滑動，有靜/動摩擦。
 */

import { HALF_W } from './levels.js';

export const BOARD = {
  L: 2.5, // 長
  W: 1.3, // 寬
  AU: 1.05, // 角落施力點（前後）
  AV: 0.6, // 角落施力點（左右）
  C: 1.0, // 平常抬的高度
  R: 0.5, // 手機打到底，那個角可以抬高 / 放低多少
  T: 0.06, // 厚度
};
const { L, W, AU, AV, C, R, T } = BOARD;
const G = 9.8;
export const VMAX = 1.35; // 大家一起走的速度
const ACC = 1.2;
const DEC = 1.6;

export const CORNERS = [
  { id: 'FL', u: AU, v: AV },
  { id: 'FR', u: AU, v: -AV },
  { id: 'BL', u: -AU, v: AV },
  { id: 'BR', u: -AU, v: -AV },
];

/*
 * 貨物
 *   r 半徑、h 高度、ms/mk 靜/動摩擦、val 分數
 *   tip：坡度超過多少會倒（高的東西）；roll：會滾；fragile：會破
 */
export const CARGO = {
  box: { emoji: '📦', r: 0.2, h: 0.26, ms: 0.21, mk: 0.15, val: 10 },
  heavy: { emoji: '📚', r: 0.21, h: 0.3, ms: 0.27, mk: 0.2, val: 15 },
  ball: { emoji: '⚽', r: 0.15, h: 0.3, ms: 0.09, mk: 0.05, roll: true, val: 5 },
  plant: { emoji: '🪴', r: 0.15, h: 0.6, ms: 0.22, mk: 0.16, tip: 0.36, val: 15 },
  lamp: { emoji: '💡', r: 0.14, h: 0.9, ms: 0.22, mk: 0.16, tip: 0.3, val: 15 },
  vase: { emoji: '🏺', r: 0.12, h: 0.45, ms: 0.2, mk: 0.15, tip: 0.34, fragile: true, val: 25 },
  fish: { emoji: '🐠', r: 0.16, h: 0.3, ms: 0.2, mk: 0.15, water: true, val: 20 },
  plates: { emoji: '🍽️', r: 0.16, h: 0.14, ms: 0.17, mk: 0.12, plates: 6, val: 24 },
  cat: { emoji: '🐈', r: 0.15, h: 0.3, ms: 0.9, mk: 0.35, cat: true, val: 30 },
};

/* 人數 → 每個人負責的位置 */
export function layoutFor(n) {
  if (n <= 1) return ['solo'];
  if (n === 2) return ['F', 'B'];
  if (n === 3) return ['FL', 'FR', 'B'];
  return ['FL', 'FR', 'BL', 'BR'];
}

/* 每個人站在哪裡（板子座標 u 往前、v 往左），手抓哪裡、管哪幾個角 */
export const MOVERS = {
  FL: { u: 1.05, v: 0.98, hands: [[0.9, 0.65], [1.22, 0.62]], corners: [0] },
  FR: { u: 1.05, v: -0.98, hands: [[0.9, -0.65], [1.22, -0.62]], corners: [1] },
  BL: { u: -1.05, v: 0.98, hands: [[-0.9, 0.65], [-1.22, 0.62]], corners: [2] },
  BR: { u: -1.05, v: -0.98, hands: [[-0.9, -0.65], [-1.22, -0.62]], corners: [3] },
  F: { u: 1.6, v: 0, hands: [[1.27, 0.38], [1.27, -0.38]], corners: [0, 1] },
  B: { u: -1.6, v: 0, hands: [[-1.27, 0.38], [-1.27, -0.38]], corners: [2, 3] },
};
export function moversFor(roles) {
  const out = [];
  roles.forEach((role, i) => {
    if (role === 'solo') {
      out.push({ ...MOVERS.F, role: 'F', idx: i });
      out.push({ ...MOVERS.B, role: 'B', idx: i });
    } else out.push({ ...MOVERS[role], role, idx: i });
  });
  return out;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* 手機輸入 {h, r} → 4 個角的輸入 */
export function cornerInputs(roles, inp) {
  const H = [0, 0, 0, 0];
  const g = (i) => inp[i] || { h: 0, r: 0 };
  const n = roles.length;
  if (n === 1) {
    const { h, r } = g(0);
    H[0] = h + r;
    H[1] = h - r;
    H[2] = -h + r;
    H[3] = -h - r;
  } else if (n === 2) {
    const a = g(0), b = g(1);
    const rr = (a.r + b.r) / 2;
    H[0] = a.h + rr;
    H[1] = a.h - rr;
    H[2] = b.h + rr;
    H[3] = b.h - rr;
  } else if (n === 3) {
    H[0] = g(0).h;
    H[1] = g(1).h;
    H[2] = H[3] = g(2).h;
  } else {
    for (let i = 0; i < 4; i++) H[i] = g(i).h;
  }
  for (let i = 0; i < 4; i++) H[i] = clamp(H[i], -1.25, 1.25);
  return H;
}

/* 反過來：想要的 4 個角 → 某個位置的輸入（電腦幫手用） */
export function roleInput(role, H) {
  switch (role) {
    case 'solo':
      return { h: (H[0] + H[1] - H[2] - H[3]) / 4, r: (H[0] - H[1] + H[2] - H[3]) / 4 };
    case 'F':
      return { h: (H[0] + H[1]) / 2, r: (H[0] - H[1] + H[2] - H[3]) / 4 };
    case 'B':
      return { h: (H[2] + H[3]) / 2, r: (H[0] - H[1] + H[2] - H[3]) / 4 };
    case 'FL':
      return { h: H[0], r: 0 };
    case 'FR':
      return { h: H[1], r: 0 };
    case 'BL':
      return { h: H[2], r: 0 };
    case 'BR':
      return { h: H[3], r: 0 };
    default:
      return { h: 0, r: 0 };
  }
}

/* ------------------------------------------------------------------ */
/* 模擬                                                                 */
/* ------------------------------------------------------------------ */
export function createSim(lv, roles, rng = Math.random) {
  const movers = moversFor(roles);
  const fullTeam = roles.length === 4;
  const S = {
    lv,
    roles,
    movers,
    t: 0,
    s: L / 2 + 0.6,
    v: 0,
    acc: 0,
    walk: 0,
    blocked: null,
    stun: 0,
    arrived: false,
    arriveT: 0,
    done: false,
    frozen: false,
    H: [0, 0, 0, 0], // 4 個角的輸入
    jolt: [0, 0, 0, 0].map(() => ({ y: 0, vy: 0 })),
    z: [0, 0, 0, 0],
    plane: { zc: C, p: 0, r: 0, tw: 0 },
    tilt: 0,
    cargo: [],
    events: [],
    vacs: [],
    warn: null,
    knocked: new Set(),
    feetG: [],
    creakT: 0,
    lift: 0,
    jitterT: 0,
    bumpT: 0,
  };

  let uid = 0;
  for (const c of lv.def.cargo) {
    const D = CARGO[c.k];
    if (!D) continue;
    S.cargo.push({
      id: uid++,
      k: c.k,
      D,
      u: c.u,
      v: c.v,
      vu: 0,
      vv: 0,
      spin: 0,
      yaw: (rng() - 0.5) * 0.6,
      state: 'on', // on 在板子上 / fall 掉下去了
      tipped: false,
      tipDir: 0,
      dmg: 0, // 0 ~ 1，破損程度
      water: D.water ? 1 : 0,
      plates: D.plates || 0,
      plateT: 0,
      scared: 0,
      catT: 1 + rng() * 2,
      catTarget: null,
      catWalk: false,
      meowed: false,
      // 滾動（畫面用）
      rollX: 0,
      rollZ: 0,
    });
  }
  for (const f of lv.feats) {
    if (f.k === 'vac') {
      // 橫越一趟（period×0.3 秒）→ 在路邊停一下（period×0.2 秒）→ 回來
      const A = (HALF_W[f.piece.th] || 1.5) - 0.15;
      const per = f.period || 5;
      S.vacs.push({ f, x: (rng() * 2 - 1) * A, dir: rng() < 0.5 ? -1 : 1, A, sp: (2 * A) / (per * 0.3), waitT: per * 0.2, wait: 0, cool: 0 });
    }
  }

  const ev = (k, o) => S.events.push({ k, ...(o || {}) });

  function cornerZ(i, s) {
    const c = CORNERS[i];
    const sc = s + c.u;
    return lv.gLin(sc) + lv.cantAt(sc) * c.v + C + R * S.H[i] + S.jolt[i].y;
  }
  function fitPlane() {
    let zc = 0, pu = 0, rv = 0;
    for (let i = 0; i < 4; i++) {
      S.z[i] = cornerZ(i, S.s);
      zc += S.z[i];
      pu += S.z[i] * CORNERS[i].u;
      rv += S.z[i] * CORNERS[i].v;
    }
    S.plane.zc = zc / 4;
    S.plane.p = pu / (4 * AU * AU);
    S.plane.r = rv / (4 * AV * AV);
    S.plane.tw = fullTeam ? (S.z[0] - S.z[1] - S.z[2] + S.z[3]) / 4 : 0;
    S.tilt = Math.hypot(S.plane.p, S.plane.r);
  }
  // 板子上某點的高度（世界座標）
  const boardZ = (u, v) => S.plane.zc + S.plane.p * u + S.plane.r * v;
  const itemH = (it) => (it.tipped ? it.D.r * 1.6 : it.D.cat && it.scared > 0.5 ? it.D.h * 0.7 : it.k === 'plates' ? 0.02 + it.plates * 0.02 : it.D.h);

  /* ---- 障礙：在位置 s 時，木板會不會撞到 ---- */
  function clash(s) {
    const P = S.plane;
    for (const f of lv.feats) {
      if (f.k === 'rail') {
        const a = Math.max(f.s - f.len / 2, s - L / 2), b = Math.min(f.s + f.len / 2, s + L / 2);
        if (a > b) continue;
        const top = lv.gLin(f.s) + f.h;
        for (const sx of [a, b]) {
          const bottom = boardZ(sx - s, 0) - Math.abs(P.r) * 0.45 - T / 2;
          if (bottom < top) return { f, u: sx - s, need: 'up' };
        }
      } else if (f.k === 'beam' || f.k === 'door') {
        const u = f.s - s;
        if (u < -L / 2 || u > L / 2) continue;
        const topB = boardZ(u, 0) + Math.abs(P.r) * (W / 2) + T / 2;
        if (topB > lv.gLin(f.s) + f.clear) return { f, u, need: 'down' };
      }
    }
    return null;
  }

  /* ---- 前方的障礙：給畫面和手機提示用 ---- */
  function lookAhead() {
    let best = null;
    for (const f of lv.feats) {
      if (f.k !== 'rail' && f.k !== 'beam' && f.k !== 'door') continue;
      const u = f.s - S.s;
      const near = f.k === 'rail' ? f.len / 2 : 0;
      if (u < -L / 2 - near || u > L / 2 + 3.2) continue;
      let ok = true;
      const P = S.plane;
      if (f.k === 'rail') {
        // 用目前的高度，看整塊板子有沒有高過它
        const top = lv.gLin(f.s) + f.h;
        const lowFront = boardZ(Math.min(L / 2, Math.max(-L / 2, u)), 0) - Math.abs(P.r) * 0.45 - T / 2;
        ok = lowFront > top + 0.02;
      } else {
        const lim = lv.gLin(f.s) + f.clear;
        const uu = Math.min(L / 2, Math.max(-L / 2, u));
        if (boardZ(uu, 0) + Math.abs(P.r) * (W / 2) + T / 2 > lim) ok = false;
        for (const it of S.cargo) {
          if (it.state !== 'on') continue;
          if (S.knocked.has(f.s + ':' + it.id)) continue;
          if (it.u > u + it.D.r + 0.1) continue; // 已經從底下過去了
          if (boardZ(it.u, it.v) + T / 2 + itemH(it) > lim) ok = false;
        }
      }
      if (!best || u < best.u) best = { f, u, ok, need: f.k === 'rail' ? 'up' : 'down', k: f.k };
    }
    return best;
  }

  /* ---- 晃動：某個角突然一沉 ---- */
  function joltCorner(i, mag) {
    S.jolt[i].vy -= mag * 4.5;
    shake(mag);
  }
  function shake(mag) {
    for (const it of S.cargo) {
      if (it.state !== 'on') continue;
      const D = it.D;
      const loose = D.cat ? 0.4 : 1.25 - Math.min(1, D.ms * 2);
      it.vu += (rng() - 0.5) * mag * 1.6 * loose;
      it.vv += (rng() - 0.5) * mag * 1.6 * loose;
      it.spin += (rng() - 0.5) * mag * 4;
      if (D.fragile && mag > 0.3) damage(it, 0.5, 'crack');
      if (D.plates && mag > 0.28) losePlate(it);
      if (D.water) spill(it, mag * 0.3);
      if (D.cat && mag > 0.1) scare(it, mag * 1.1);
      if (D.tip && !it.tipped && mag > 0.36 && rng() < 0.5) tip(it, rng() * Math.PI * 2);
    }
  }
  function damage(it, amt, kind) {
    if (it.state !== 'on' || it.dmg >= 1) return;
    it.dmg = Math.min(1, it.dmg + amt);
    ev(it.dmg >= 1 ? 'break' : kind || 'crack', { id: it.id, item: it.k });
  }
  function losePlate(it) {
    if (it.plates <= 0) return;
    it.plates--;
    ev('plate', { id: it.id, left: it.plates });
    if (it.plates <= 0) it.dmg = 1;
  }
  function spill(it, amt) {
    if (it.water <= 0) return;
    const before = it.water;
    it.water = Math.max(0, it.water - amt);
    if (Math.floor(before * 5) !== Math.floor(it.water * 5)) ev('splash', { id: it.id, water: it.water });
  }
  function scare(it, amt) {
    it.scared = Math.min(1.2, it.scared + amt);
    if (it.scared > 0.5 && !it.meowed) {
      it.meowed = true;
      ev('meow', { id: it.id });
    }
  }
  function tip(it, dir) {
    if (it.tipped) return;
    it.tipped = true;
    it.tipDir = dir;
    const hit = it.k === 'vase' ? 1 : it.k === 'lamp' ? 0.6 : 0.5;
    it.dmg = Math.min(1, it.dmg + hit);
    ev('tip', { id: it.id, item: it.k, broke: it.dmg >= 1 });
  }
  function dropOff(it) {
    it.state = 'fall';
    ev('drop', { id: it.id, item: it.k });
  }

  function vacMove(vc, dt) {
    if (vc.wait > 0) {
      vc.wait -= dt;
      return;
    }
    vc.x += vc.dir * vc.sp * dt;
    if (vc.x > vc.A || vc.x < -vc.A) {
      vc.x = Math.max(-vc.A, Math.min(vc.A, vc.x));
      vc.dir = -vc.dir;
      vc.wait = vc.waitT;
    }
  }

  /* ---- 一步 ---- */
  function step(dt, H, walkFrac) {
    S.t += dt;
    // 一個人玩：手機只管傾斜，整塊板子的高低（過障礙）自動調整
    let lift = 0;
    if (S.roles.length === 1) {
      const id = idealCorners();
      const want = (id[0] + id[1] + id[2] + id[3]) / 4;
      S.lift += (want - S.lift) * Math.min(1, dt * 3);
      lift = S.lift;
    }
    for (let i = 0; i < 4; i++) S.H[i] = H[i] + lift;
    // 晃動（彈簧）
    for (const j of S.jolt) {
      j.vy += (-140 * j.y - 15 * j.vy) * dt;
      j.y += j.vy * dt;
    }
    fitPlane();
    if (S.frozen) {
      S.warn = null;
      return;
    }

    /* 走路 */
    S.walk = walkFrac;
    S.stun = Math.max(0, S.stun - dt);
    let target = S.arrived || S.stun > 0 ? 0 : VMAX * walkFrac;
    const prevV = S.v;
    const dv = clamp(target - S.v, -DEC * dt, ACC * dt);
    let nv = S.v + dv;
    let ns = S.s + nv * dt;
    const hit = nv > 0 ? clash(ns) : null;
    S.blocked = hit;
    let impulse = 0;
    if (hit) {
      if (S.v > 0.35) {
        ev('bonk', { need: hit.need, fk: hit.f.k, v: S.v });
        impulse = S.v * 0.55;
        // 撞到的那一頭晃一下
        const front = hit.u > 0;
        joltCorner(front ? 0 : 2, 0.12 + S.v * 0.08);
        joltCorner(front ? 1 : 3, 0.12 + S.v * 0.08);
        S.stun = 0.35;
      }
      nv = 0;
      ns = S.s;
    }
    S.acc = hit ? 0 : (nv - prevV) / dt;
    S.v = nv;
    S.s = ns;

    /* 抵達 */
    const goal = lv.total - L / 2 - 0.25;
    if (!S.arrived && S.s >= goal) {
      S.arrived = true;
      ev('arrive');
    }
    if (S.arrived) {
      S.arriveT += dt;
      if (S.arriveT > 1.6) S.done = true;
    }

    /* 腳步：踩到台階 / 路邊石，那個角晃一下 */
    S.movers.forEach((m, mi) => {
      const g = lv.gStep(S.s + m.u);
      const prev = S.feetG[mi];
      S.feetG[mi] = g;
      if (prev !== undefined && Math.abs(g - prev) > 0.03 && S.v > 0.05) {
        for (const c of m.corners) S.jolt[c].vy -= Math.min(0.25, Math.abs(g - prev)) * 3;
      }
    });

    /* 碎石路 */
    S.bumpT -= dt;
    for (const f of lv.feats) {
      if (f.k !== 'bumpy') continue;
      if (S.s < f.s - L / 2 || S.s > f.s + f.len + L / 2 || S.v < 0.15) continue;
      if (S.bumpT <= 0) {
        const k = S.v / VMAX;
        S.bumpT = (0.15 + rng() * 0.35) / Math.max(0.3, k);
        const mag = (0.05 + rng() * 0.12) * k;
        joltCorner((rng() * 4) | 0, mag);
        if (mag > 0.1) ev('bump', { mag });
      }
    }

    /* 步伐不一致：有人走有人停，板子被拖著晃 */
    if (walkFrac > 0 && walkFrac < 1 && S.v > 0.1) {
      S.jitterT -= dt;
      if (S.jitterT <= 0) {
        S.jitterT = 0.25 + rng() * 0.3;
        joltCorner((rng() * 4) | 0, 0.06 + rng() * 0.06);
        ev('drag');
      }
    }

    /* 4 個人時：對角高低不一，木板被扭到 */
    if (Math.abs(S.plane.tw) > 0.07) {
      S.creakT -= dt;
      const k = Math.abs(S.plane.tw) - 0.07;
      for (const it of S.cargo) {
        if (it.state !== 'on') continue;
        it.vu += (rng() - 0.5) * k * 6 * dt * 10;
        it.vv += (rng() - 0.5) * k * 6 * dt * 10;
      }
      if (S.creakT <= 0) {
        S.creakT = 0.8;
        ev('creak');
      }
    }

    /* 掃地機器人 / 小狗 */
    for (const vc of S.vacs) {
      vc.cool = Math.max(0, vc.cool - dt);
      vacMove(vc, dt);
      if (vc.cool > 0) continue;
      for (const m of S.movers) {
        const ds = S.s + m.u - vc.f.s;
        if (Math.abs(ds) > 0.38 || Math.abs(m.v - vc.x) > 0.3) continue;
        vc.cool = 1.2;
        vc.dir = m.v > vc.x ? -1 : 1;
        vc.wait = 0;
        if (S.v > 0.25) {
          for (const c of m.corners) joltCorner(c, 0.42);
          S.stun = 0.9;
          ev('trip', { role: m.role, idx: m.idx, skin: vc.f.skin });
        } else ev('bumpvac', { skin: vc.f.skin });
        break;
      }
    }

    /* 貨物 */
    cargoStep(dt, impulse);

    /* 頭頂的障礙把太高的東西撞掉 */
    for (const f of lv.feats) {
      if (f.k !== 'beam' && f.k !== 'door') continue;
      const u = f.s - S.s;
      if (u < -L / 2 - 0.3 || u > L / 2 + 0.3) continue;
      const lim = lv.gLin(f.s) + f.clear;
      for (const it of S.cargo) {
        if (it.state !== 'on') continue;
        const key = f.s + ':' + it.id;
        if (S.knocked.has(key)) continue;
        if (Math.abs(it.u - u) > it.D.r + 0.1) continue;
        if (boardZ(it.u, it.v) + T / 2 + itemH(it) <= lim) continue;
        S.knocked.add(key);
        it.vu -= 1.1 + S.v * 0.6;
        it.vv += (rng() - 0.5) * 0.4;
        if (it.D.tip) tip(it, Math.PI);
        else if (it.D.fragile) damage(it, 1, 'break');
        if (it.D.cat) scare(it, 1.2);
        if (it.D.water) spill(it, 0.35);
        if (it.D.plates) {
          losePlate(it);
          losePlate(it);
        }
        ev('knock', { id: it.id, item: it.k, skin: f.skin || f.k });
      }
    }

    S.warn = lookAhead();
    if (!S.cargo.some((it) => it.state === 'on') && S.cargo.length && !S.done) {
      S.arriveT += dt;
      if (!S.wrecked) {
        S.wrecked = true;
        ev('wreck');
      }
      if (S.arriveT > 1.8) S.done = true;
    }
  }

  function cargoStep(dt, impulse) {
    const P = S.plane;
    const gu = (-G * P.p) / Math.sqrt(1 + P.p * P.p);
    const gv = (-G * P.r) / Math.sqrt(1 + P.r * P.r);
    const cen = -lv.at(S.s).kappa * S.v * S.v;
    for (const it of S.cargo) {
      if (it.state !== 'on') continue;
      const D = it.D;
      if (impulse) it.vu += impulse * (D.cat ? 0.3 : 1);
      let ms = D.ms, mk = D.mk;
      if (it.tipped) {
        ms *= 0.75;
        mk *= 0.75;
      }
      let au = gu - S.acc, av = gv + cen;
      if (D.roll) {
        au *= 0.71;
        av *= 0.71;
      }

      /* 貓：自己會走來走去；板子太斜會害怕，太害怕就跳下去 */
      if (D.cat) {
        if (S.tilt > 0.18) scare(it, (S.tilt - 0.18) * 5 * dt);
        it.scared = Math.max(0, it.scared - 0.12 * dt);
        if (it.scared >= 1) {
          // 往低的那邊跳
          const len = Math.hypot(au, av) || 1;
          it.vu = (au / len) * 2.2 + (rng() - 0.5);
          it.vv = (av / len) * 2.2 + (rng() - 0.5);
          if (!len) it.vv = rng() < 0.5 ? 2.2 : -2.2;
          it.state = 'fall';
          ev('catgone', { id: it.id });
          continue;
        }
        if (it.scared < 0.5) {
          it.meowed = it.scared > 0.3 ? it.meowed : false;
          it.catT -= dt;
          if (it.catT <= 0) {
            if (it.catWalk) {
              it.catWalk = false;
              it.catT = 1.2 + rng() * 2.5;
            } else {
              it.catWalk = true;
              it.catTarget = { u: (rng() * 2 - 1) * 0.85, v: (rng() * 2 - 1) * 0.35 };
              it.catT = 4;
            }
          }
          if (it.catWalk && it.catTarget) {
            const du = it.catTarget.u - it.u, dv = it.catTarget.v - it.v;
            const d = Math.hypot(du, dv);
            if (d < 0.05) {
              it.catWalk = false;
              it.catT = 1 + rng() * 2;
            } else {
              it.vu += ((du / d) * 0.3 - it.vu) * Math.min(1, dt * 6);
              it.vv += ((dv / d) * 0.3 - it.vv) * Math.min(1, dt * 6);
              it.yaw = Math.atan2(dv, du);
            }
          } else {
            it.vu *= Math.max(0, 1 - dt * 8);
            it.vv *= Math.max(0, 1 - dt * 8);
          }
          // 斜很多才會滑
          if (S.tilt < 0.22 && !impulse) {
            moveItem(it, dt);
            continue;
          }
          ms = 0.3;
          mk = 0.22;
        } else {
          ms = 0.28;
          mk = 0.2;
        }
      }

      /* 摩擦 */
      const sp = Math.hypot(it.vu, it.vv);
      const a = Math.hypot(au, av);
      if (sp < 0.01) {
        if (a <= ms * G) {
          it.vu = 0;
          it.vv = 0;
        } else {
          const k = (a - mk * G) / a;
          it.vu += au * k * dt;
          it.vv += av * k * dt;
        }
      } else {
        const fu = (-it.vu / sp) * mk * G, fv = (-it.vv / sp) * mk * G;
        const nu = it.vu + (au + fu) * dt, nvv = it.vv + (av + fv) * dt;
        if (nu * it.vu + nvv * it.vv < 0 && a <= ms * G) {
          it.vu = 0;
          it.vv = 0;
        } else {
          it.vu = nu;
          it.vv = nvv;
        }
      }
      it.spin *= Math.max(0, 1 - dt * 3);
      it.yaw += it.spin * dt;

      /* 高的東西：太斜會倒 */
      if (D.tip && !it.tipped && S.tilt > D.tip) tip(it, Math.atan2(av, au));
      /* 魚缸：斜了水會灑出來 */
      if (D.water) {
        if (S.tilt > 0.16) spill(it, (S.tilt - 0.16) * 2.4 * dt);
        const jerk = Math.abs(S.acc);
        if (jerk > 2.6) spill(it, (jerk - 2.6) * 0.03 * dt);
      }
      /* 一疊盤子：斜了上面的會滑掉 */
      if (D.plates) {
        if (S.tilt > 0.22) {
          it.plateT += dt * (1 + (S.tilt - 0.22) * 8);
          if (it.plateT > 0.5) {
            it.plateT = 0;
            losePlate(it);
          }
        } else it.plateT = Math.max(0, it.plateT - dt);
      }
      moveItem(it, dt);
    }

    /* 互相碰撞 */
    const on = S.cargo.filter((it) => it.state === 'on');
    for (let i = 0; i < on.length; i++) {
      for (let j = i + 1; j < on.length; j++) {
        const a = on[i], b = on[j];
        const du = b.u - a.u, dv = b.v - a.v;
        const rr = a.D.r + b.D.r;
        const d2 = du * du + dv * dv;
        if (d2 >= rr * rr || d2 < 1e-9) continue;
        const d = Math.sqrt(d2);
        const nu = du / d, nv = dv / d;
        const pen = rr - d;
        const ma = a.D.cat ? 1.5 : a.k === 'heavy' ? 3 : a.k === 'ball' ? 0.4 : 1;
        const mb = b.D.cat ? 1.5 : b.k === 'heavy' ? 3 : b.k === 'ball' ? 0.4 : 1;
        const ka = mb / (ma + mb), kb = ma / (ma + mb);
        a.u -= nu * pen * ka;
        a.v -= nv * pen * ka;
        b.u += nu * pen * kb;
        b.v += nv * pen * kb;
        const rel = (b.vu - a.vu) * nu + (b.vv - a.vv) * nv;
        if (rel < 0) {
          const e = a.k === 'ball' || b.k === 'ball' ? 0.6 : 0.2;
          const jj = (-(1 + e) * rel) / (1 / ma + 1 / mb);
          a.vu -= (jj / ma) * nu;
          a.vv -= (jj / ma) * nv;
          b.vu += (jj / mb) * nu;
          b.vv += (jj / mb) * nv;
          a.spin += (rng() - 0.5) * -rel * 3;
          b.spin += (rng() - 0.5) * -rel * 3;
          if (-rel > 0.45) ev('clink', { v: -rel });
          for (const it of [a, b]) {
            if (it.D.fragile && -rel > 0.9) damage(it, 0.5, 'crack');
            if (it.D.water && -rel > 0.5) spill(it, -rel * 0.08);
            if (it.D.cat && -rel > 0.4) scare(it, -rel * 0.5);
          }
        }
      }
    }
  }

  function moveItem(it, dt) {
    it.u += it.vu * dt;
    it.v += it.vv * dt;
    if (it.D.roll) {
      it.rollX += (it.vu * dt) / it.D.r;
      it.rollZ += (it.vv * dt) / it.D.r;
    }
    if (Math.abs(it.u) > L / 2 || Math.abs(it.v) > W / 2) dropOff(it);
  }

  /* ---- 分數 ---- */
  function itemValue(it) {
    if (it.state !== 'on') return 0;
    let k = 1 - it.dmg;
    if (it.D.water) k *= 0.3 + 0.7 * it.water;
    if (it.D.plates) k = it.plates / it.D.plates;
    return Math.max(0, it.D.val * k);
  }
  function score() {
    const max = S.cargo.reduce((a, it) => a + it.D.val, 0);
    const got = S.cargo.reduce((a, it) => a + itemValue(it), 0);
    return { max, got, pct: max ? got / max : 0 };
  }

  /* ---- 電腦幫手：想要的 4 個角 ---- */
  function idealCorners() {
    let Zt = 0;
    const base = [];
    for (let i = 0; i < 4; i++) {
      const c = CORNERS[i];
      const sc = S.s + c.u;
      base[i] = lv.gLin(sc) + lv.cantAt(sc) * c.v + C;
      Zt += base[i];
    }
    Zt /= 4;
    let maxH = 0;
    for (const it of S.cargo) if (it.state === 'on') maxH = Math.max(maxH, itemH(it));
    for (const f of lv.feats) {
      const u = f.s - S.s;
      if (f.k === 'rail') {
        if (u > L / 2 + 2.2 || u < -L / 2 - f.len) continue;
        Zt = Math.max(Zt, lv.gLin(f.s) + f.h + T / 2 + 0.12);
      } else if (f.k === 'beam' || f.k === 'door') {
        if (u > L / 2 + 1.2 || u < -L / 2 - 0.3) continue;
        Zt = Math.min(Zt, lv.gLin(f.s) + f.clear - maxH - T / 2 - 0.08);
      }
    }
    return base.map((b) => clamp((Zt - b) / R, -1, 1));
  }
  // 電腦幫手要不要停下來（前面有東西要橫越）
  // 假設現在開始走，往後 3 秒內會不會有人踩到
  function hazardSoon() {
    for (const vc of S.vacs) {
      if (vc.f.s - (S.s + 1.7) > 4.5 || S.s - 1.7 - vc.f.s > 0.6) continue;
      // 再走 0.5 秒就煞車，這段時間內會不會在走路中撞到
      let s = S.s, v = S.v;
      const g = { ...vc };
      for (let t = 0; t < 3; t += 0.05) {
        v = t < 0.5 ? Math.min(VMAX, v + ACC * 0.05) : Math.max(0, v - DEC * 0.05);
        s += v * 0.05;
        vacMove(g, 0.05);
        if (v < 0.2) continue;
        for (const m of S.movers) {
          if (Math.abs(s + m.u - vc.f.s) < 0.48 && Math.abs(m.v - g.x) < 0.42) return true;
        }
      }
    }
    return false;
  }

  fitPlane();
  return { S, step, score, itemValue, idealCorners, hazardSoon, boardZ, itemH, clash };
}
