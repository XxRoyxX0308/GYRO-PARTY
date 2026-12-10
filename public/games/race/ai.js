/*
 * 電腦駕駛：電腦玩家、比完後的自動駕駛、斷線玩家都用這個
 * 純數學，不依賴 three.js
 */
import { GRAV, JUMP_MIN, JUMP_MAX, CHARGE_T } from './physics.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;
const wrapPi = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

function steerTo(c, tx, tz, gain = 2.4) {
  const want = Math.atan2(tx - c.x, tz - c.z);
  const err = wrapPi(want - c.yaw);
  return { steer: clamp(-err * gain, -1, 1), err };
}

/* 回傳 { steer, gas, brake, rev, drift, btn } */
export function aiInput(c, S, dt) {
  const A = c.ai || (c.ai = { lane: (Math.random() - 0.5) * 0.5, laneT: 0, stuckT: 0, revT: 0, holdT: 0, useT: 1 + Math.random() * 2, tx: 0, tz: 0, wanderT: 0, jumpT: 3 });
  const out = { steer: 0, gas: 0, brake: 0, rev: false, drift: false, btn: false, use: false };

  // 卡住：倒車一下
  if (A.revT > 0) {
    A.revT -= dt;
    out.rev = true;
    out.steer = A.revSteer;
    return out;
  }
  if (c.speed < 1.5 && S.running && c.spinT <= 0 && c.squashT <= 0) {
    A.stuckT += dt;
    if (A.stuckT > 1.4) {
      A.stuckT = 0;
      A.revT = 0.9;
      // 倒車時把車頭轉回賽道方向
      let want = Math.random() * TAU;
      if (S.T) want = Math.atan2(S.T.tx[c.ti], S.T.tz[c.ti]);
      else if (S.arena) want = Math.atan2(-c.x, -c.z);
      A.revSteer = wrapPi(want - c.yaw) > 0 ? 1 : -1;
    }
  } else A.stuckT = 0;

  if (S.kind === 'arena') return arenaAi(c, S, dt, A, out);

  const T = S.T;
  const sp = c.speed;
  A.laneT -= dt;
  if (A.laneT <= 0) {
    A.laneT = 2 + Math.random() * 4;
    A.lane = (Math.random() - 0.5) * (S.mode === 'parkour' ? 0.2 : 0.55);
  }
  const look = 8 + sp * 0.45;
  const span = 18 + sp * 1.1;
  // 捷徑：已經在捷徑上、或決定要抄捷徑（接近入口時擲一次骰子）→ 沿著捷徑開
  let B = null, bs = 0;
  if (T.branches && T.branches.length && S.mode === 'race') {
    if (c.br >= 0) {
      B = T.branches[c.br];
      bs = c.bs || 0;
    } else {
      for (let k = 0; k < T.branches.length; k++) {
        const Bk = T.branches[k];
        let ds = c.s - Bk.s0;
        if (ds < -T.L / 2) ds += T.L;
        if (ds > T.L / 2) ds -= T.L;
        if (ds > -70 && ds < 20) {
          if (A.brK !== k) {
            A.brK = k;
            A.takeBr = Math.random() < 0.4;
          }
          if (A.takeBr && ds > -6) {
            B = Bk;
            bs = (Math.max(0, ds) * Bk.L) / (Bk.s1 - Bk.s0);
          }
        } else if (A.brK === k) A.brK = -1;
      }
    }
  }
  let kmax = 0;
  // 捷徑又窄又彎：看近一點，才不會切到分隔島
  const lookB = 3.5 + sp * 0.22;
  if (B && bs + lookB < B.L) {
    const j = B.indexAt(bs + lookB);
    out.steer = steerTo(c, B.px[j], B.pz[j]).steer;
    for (let d = 0; d < span; d += 2) kmax = Math.max(kmax, Math.abs(B.kap[B.indexAt(Math.min(B.L, bs + d))]));
  } else {
    const i = T.indexAt(T.wrapS(c.s + look));
    const lat = A.lane * T.w[i];
    out.steer = steerTo(c, T.px[i] + T.lx[i] * lat, T.pz[i] + T.lz[i] * lat).steer;
    // 前方彎道曲率決定速度
    for (let d = 0; d < span; d += 3) kmax = Math.max(kmax, Math.abs(T.kap[T.indexAt(T.wrapS(c.s + d))]));
  }
  const i = T.indexAt(T.wrapS(c.s + look));
  const vmax = Math.sqrt(26 / Math.max(kmax, 1e-3));
  out.gas = sp < vmax ? 1 : 0.3;
  out.brake = sp > vmax + 4 ? 0.5 : 0;
  if (S.mode === 'parkour') out.gas = 1;

  // 跑酷：看到缺口就蓄力，到邊緣放開
  if (S.mode === 'parkour' || S.mode === 'arena') {
    let gs = -1, ge = -1;
    for (let d = 0; d < 70; d += 1) {
      const gap = T.isGapAt(c.s + d);
      if (gs < 0 && gap) gs = d;
      if (gs >= 0 && !gap) {
        ge = d;
        break;
      }
    }
    if (gs >= 0 && ge > gs) {
      const len = ge - gs;
      const ia = T.indexAt(T.wrapS(c.s + gs - 1.5)), ib = T.indexAt(T.wrapS(c.s + ge + 1.5));
      const rise = T.py[ib] - T.py[ia];
      const v = Math.max(sp, 12);
      const tNeed = (len + 4) / v;
      const lipVy = Math.max(0, T.sl[ia]) * v;
      const vyNeed = (rise + 0.6 + 0.5 * GRAV * tNeed * tNeed) / tNeed - lipVy;
      const need = clamp(((vyNeed - JUMP_MIN) / (JUMP_MAX - JUMP_MIN)) * CHARGE_T, 0, CHARGE_T) + 0.04;
      if (!A.holding) {
        if (gs - v * need < 3.5 && c.grounded) {
          A.holding = true;
          A.holdT = 0;
          A.need = need;
        }
      }
      if (A.holding) {
        A.holdT += dt;
        out.btn = true;
        if ((A.holdT >= A.need && gs < 3.2) || gs < 1.2) {
          out.btn = false;
          A.holding = false;
        }
      }
      // 對準路中間
      out.steer = steerTo(c, T.px[i], T.pz[i]).steer;
    } else if (A.holding) {
      A.holding = false;
    }
  }

  // 道具
  if (S.mode === 'race' && c.held) {
    A.useT -= dt;
    if (A.useT <= 0) {
      const id = c.held.id;
      let fire = false;
      if (id === 'turret') fire = !!carAhead(c, S, 70, 0.25);
      else if (id === 'missile') fire = !!S.targetFor(c);
      else if (id === 'mine') fire = !!carBehind(c, S, 40);
      else if (id === 'glove') fire = !!carAhead(c, S, 8, 1.2) || !!carNear(c, S, 6);
      if (fire) {
        out.use = true;
        A.useT = 0.35 + Math.random() * 0.6;
      } else A.useT = 0.2;
    }
  }
  return out;
}

function arenaAi(c, S, dt, A, out) {
  const R = S.arena;
  A.wanderT -= dt;
  const d = Math.hypot(A.tx - c.x, A.tz - c.z);
  if (A.wanderT <= 0 || d < 6) {
    A.wanderT = 3 + Math.random() * 3;
    // 有時候去找別人
    const others = S.cars.filter((o) => o !== c && !o.respawnT);
    if (others.length && Math.random() < 0.5) {
      const o = others[(Math.random() * others.length) | 0];
      A.tx = o.x;
      A.tz = o.z;
    } else {
      A.tx = (Math.random() * 2 - 1) * (R.hx - 8);
      A.tz = (Math.random() * 2 - 1) * (R.hz - 8);
    }
  }
  out.steer = steerTo(c, A.tx, A.tz, 2).steer;
  out.gas = 0.75;
  // 偶爾蓄力跳，想壓別人
  A.jumpT -= dt;
  if (A.holding) {
    A.holdT += dt;
    out.btn = A.holdT < A.need;
    if (!out.btn) A.holding = false;
  } else if (A.jumpT <= 0) {
    A.jumpT = 2.5 + Math.random() * 4;
    const near = carNear(c, S, 14);
    if (near || Math.random() < 0.3) {
      A.holding = true;
      A.holdT = 0;
      A.need = 0.2 + Math.random() * 0.5;
      out.btn = true;
    }
  }
  return out;
}

function carAhead(c, S, dist, cone) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  for (const o of S.cars) {
    if (o === c || o.respawnT > 0) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > dist || d < 1) continue;
    const dot = (dx * fx + dz * fz) / d;
    if (dot > Math.cos(cone)) return o;
  }
  return null;
}
function carBehind(c, S, dist) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  for (const o of S.cars) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < dist && (dx * fx + dz * fz) < 0) return o;
  }
  return null;
}
function carNear(c, S, dist) {
  for (const o of S.cars) {
    if (o === c) continue;
    if (Math.hypot(o.x - c.x, o.z - c.z) < dist) return o;
  }
  return null;
}
