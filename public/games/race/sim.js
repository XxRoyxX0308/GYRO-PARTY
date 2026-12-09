/*
 * 賽車模擬：圈數、存檔點、道具、子彈、地雷、壓扁、重生、名次
 * 純數學（不依賴 three.js）—— 畫面由 host.js 依照這裡的狀態去畫
 */
import { trackWorld, arenaWorld, ARENA } from './tracks.js';
import { statsFrom, makeBody, stepCar, doJump, collideCars, jumpPower, CHARGE_T } from './physics.js';
import { aiInput } from './ai.js';

export const SUB = 1 / 120;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapPi = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/* 道具規則（外觀在 items.js） */
export const ITEM_RULES = {
  rocket: { auto: true, dur: 2.6 },
  shield: { auto: true, dur: 9 },
  tesla: { auto: true, dur: 1.8, zapAt: 0.85, range: 42 },
  turret: { ammo: 8 },
  missile: { ammo: 2 },
  mine: { ammo: 3 },
  glove: { ammo: 3 },
};
// 第一名比較常拿到防守型道具，最後一名比較常拿到加速、飛彈
const W_FIRST = { rocket: 1, shield: 3, tesla: 1, turret: 3, missile: 1, mine: 4, glove: 3 };
const W_LAST = { rocket: 5, shield: 1, tesla: 3, turret: 2, missile: 4, mine: 1, glove: 1 };

const HIT = {
  spin: { spin: 0.9, turns: 1.3, keep: 0.55 },
  zap: { spin: 1.0, turns: 1.6, keep: 0.4 },
  blast: { spin: 1.4, turns: 1.8, keep: 0.3, up: 11 },
  punch: { spin: 0.6, turns: 1, keep: 1 },
};

/*
 * opt: { kind: 'arena' | 'track', T, mode: 'race' | 'parkour' | 'arena', laps }
 */
export function createSim(opt) {
  const S = {
    kind: opt.kind,
    T: opt.T || null,
    mode: opt.kind === 'arena' ? 'arena' : opt.mode,
    laps: opt.laps || 3,
    arena: ARENA,
    world: opt.kind === 'arena' ? arenaWorld(ARENA) : trackWorld(opt.T),
    cars: [],
    boxes: [],
    shots: [],
    mines: [],
    events: [],
    t: 0,
    raceT: 0,
    running: opt.kind === 'arena',
    finished: [],
    firstFinT: null,
    acc: 0,
    seq: 0,
  };
  const ev = (o) => S.events.push(o);

  /* ---------------- 道具箱 ---------------- */
  if (S.kind === 'track' && S.mode === 'race') {
    const T = S.T;
    for (const s of T.boxes) {
      for (const k of [-0.33, -0.11, 0.11, 0.33]) {
        const i = T.indexAt(s);
        const lat = k * T.w[i];
        const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
        const loc = T.locate(x, z, T.py[i], i);
        const y = T.surface(loc).h + 1.25;
        S.boxes.push({ id: S.boxes.length, x, y, z, on: true, t: 0 });
      }
    }
  }

  /* ---------------- 車 ---------------- */
  S.addCar = (slot, def) => {
    const st = statsFrom(def);
    const c = Object.assign(makeBody(st), {
      slot, def,
      inp: { steer: 0, gas: 0, brake: 0, rev: false, drift: false },
      btnHeld: false,
      auto: false,
      ti: 0, s: 0, prevS: 0, lat: 0, halfW: 8,
      lap: 0, maxLap: 0, lapStart: 0, lapTimes: [], best: 0,
      prog: 0, cp: -1, fin: 0, finT: 0, rank: 1,
      held: null, fx: {}, teslaAt: 0,
      respawnT: 0, invulnUntil: 0, wrongT: 0,
      stats: { items: 0, hits: 0, hitBy: 0, falls: 0, squash: 0, squashed: 0 },
    });
    S.cars.push(c);
    return c;
  };
  S.removeCar = (slot) => {
    S.cars = S.cars.filter((c) => c.slot !== slot);
  };
  S.car = (slot) => S.cars.find((c) => c.slot === slot) || null;

  S.place = (c, s, lat, yaw) => {
    const T = S.T;
    const i = T.indexAt(s);
    const x = T.px[i] + T.lx[i] * lat, z = T.pz[i] + T.lz[i] * lat;
    const loc = T.locate(x, z, T.py[i], i);
    const sf = T.surface(loc);
    c.x = x;
    c.z = z;
    c.y = sf.h;
    c.ti = loc.i;
    c.s = loc.s;
    c.prevS = loc.s;
    c.br = -1;
    c.yaw = yaw != null ? yaw : Math.atan2(T.tx[i], T.tz[i]);
    c.vx = c.vy = c.vz = 0;
    c.yawRate = 0;
    c.grounded = true;
    c.lastGroundY = c.y;
    c.nx = sf.nx;
    c.ny = sf.ny;
    c.nz = sf.nz;
  };

  S.dropInArena = (c, x, z) => {
    const A = S.arena;
    if (x == null) {
      for (let k = 0; k < 20; k++) {
        x = (Math.random() * 2 - 1) * (A.hx - 8);
        z = (Math.random() * 2 - 1) * (A.hz - 8);
        if (S.cars.every((o) => o === c || Math.hypot(o.x - x, o.z - z) > 8)) break;
      }
    }
    c.x = x;
    c.z = z;
    c.y = A.height(x, z) + 9;
    c.yaw = Math.random() * TAU;
    c.vx = c.vz = 0;
    c.vy = -2;
    c.grounded = false;
    c.lastGroundY = c.y;
  };

  /* 排起跑格 */
  S.placeGrid = (order) => {
    const T = S.T;
    order.forEach((c, k) => {
      const row = (k / 2) | 0, col = k % 2;
      const base = S.mode === 'race' ? -7 : T.startS - 1;
      const s = T.wrapS(base - row * 8 - col * 3.5);
      S.place(c, s, (col ? -1 : 1) * T.w[T.indexAt(s)] * 0.2);
      c.lap = 0;
      c.maxLap = 0;
      c.lapTimes = [];
      c.best = 0;
      c.cp = -1;
      c.fin = 0;
      c.finT = 0;
      c.held = null;
      c.fx = {};
      c.boostT = 0;
      c.auto = !!c.bot;
    });
  };

  /* ---------------- 名次 ---------------- */
  S.rankList = () => {
    const list = S.cars.slice().sort((a, b) => {
      if (a.fin && b.fin) return a.fin - b.fin;
      if (a.fin) return -1;
      if (b.fin) return 1;
      return b.prog - a.prog;
    });
    list.forEach((c, i) => (c.rank = i + 1));
    return list;
  };

  /* 追蹤飛彈的目標：前面最近的一台 */
  S.targetFor = (c) => {
    let best = null, bd = Infinity;
    for (const o of S.cars) {
      if (o === c || o.respawnT > 0 || o.fin) continue;
      let d = o.prog - c.prog;
      if (d <= 0 || d > 320) continue;
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  };

  /* ---------------- 按鈕：跳躍（蓄力）或使用道具 ---------------- */
  S.jumpMode = () => S.mode !== 'race';
  S.setBtn = (c, held) => {
    held = !!held;
    if (held === c.btnHeld) return;
    c.btnHeld = held;
    if (c.respawnT > 0) return;
    if (S.jumpMode()) {
      if (held) {
        c.charging = true;
        c.charge = 0;
      } else if (c.charging) {
        c.charging = false;
        if (S.running && doJump(c, jumpPower(c.charge))) ev({ k: 'jump', slot: c.slot, p: clamp(c.charge / CHARGE_T, 0, 1) });
        c.charge = 0;
      }
    } else if (held) S.useItem(c);
  };

  S.giveItem = (c) => {
    const f = S.cars.length > 1 ? (c.rank - 1) / (S.cars.length - 1) : 0.5;
    const pool = [];
    let sum = 0;
    for (const id of Object.keys(ITEM_RULES)) {
      if (c.held && !ITEM_RULES[id].auto) continue;
      const w = W_FIRST[id] + (W_LAST[id] - W_FIRST[id]) * f;
      pool.push([id, w]);
      sum += w;
    }
    let r = Math.random() * sum;
    let id = pool[0][0];
    for (const [k, w] of pool) {
      r -= w;
      if (r <= 0) {
        id = k;
        break;
      }
    }
    const R = ITEM_RULES[id];
    c.stats.items++;
    if (R.auto) {
      c.fx[id] = S.t + R.dur;
      if (id === 'rocket') {
        c.boostT = Math.max(c.boostT, R.dur);
        c.boostMul = 1.42;
      } else if (id === 'tesla') c.teslaAt = S.t + R.zapAt;
    } else c.held = { id, ammo: R.ammo, max: R.ammo };
    ev({ k: 'item', slot: c.slot, id });
  };

  S.useItem = (c) => {
    if (!c.held || !S.running || c.respawnT > 0 || c.squashT > 0) return;
    const id = c.held.id;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    if (id === 'turret') {
      const spd = 115;
      S.shots.push({
        id: ++S.seq, kind: 'bullet', owner: c, x: c.x + fx * 2.6, y: c.y + 1.1, z: c.z + fz * 2.6,
        yaw: c.yaw, spd: spd + Math.max(0, c.speed), life: 1.1, age: 0, ti: c.ti,
      });
    } else if (id === 'missile') {
      const tg = S.targetFor(c);
      S.shots.push({
        id: ++S.seq, kind: 'missile', owner: c, target: tg, x: c.x, y: c.y + 2, z: c.z,
        yaw: c.yaw, spd: Math.max(70, c.speed + 30), life: 5, age: 0, ti: c.ti,
      });
    } else if (id === 'mine') {
      const x = c.x - fx * 3.4, z = c.z - fz * 3.4;
      let y = c.y;
      if (S.T) {
        const loc = S.T.locate(x, z, c.y, c.ti);
        if (!loc.hole) y = S.T.surface(loc).h;
      }
      S.mines.push({ id: ++S.seq, owner: c, x, y, z, arm: 0.7, life: 45 });
    } else if (id === 'glove') {
      c.fx.punch = S.t;
      for (const o of S.cars) {
        if (o === c || o.respawnT > 0) continue;
        const dx = o.x - c.x, dz = o.z - c.z;
        const d = Math.hypot(dx, dz);
        if (d > 9 || d < 0.1 || Math.abs(o.y - c.y) > 2.5) continue;
        const dot = (dx * fx + dz * fz) / d;
        if (dot < 0.25 && d > 4.5) continue;
        if (S.hit(o, 'punch', c)) {
          const k = 26 / o.st.mass;
          const ux = (dx / d) * 0.65 + fx * 0.35, uz = (dz / d) * 0.65 + fz * 0.35;
          o.vx += ux * k;
          o.vz += uz * k;
          o.vy = Math.max(o.vy, 5);
          o.grounded = false;
        }
      }
    }
    c.held.ammo--;
    ev({ k: 'use', slot: c.slot, id, ammo: c.held.ammo });
    if (c.held.ammo <= 0) c.held = null;
  };

  /* 被擊中；回傳 true = 有效（沒被護盾擋下） */
  S.hit = (c, kind, by) => {
    if (c.respawnT > 0) return false;
    if (S.t < c.invulnUntil || (c.fx.shield || 0) > S.t) {
      ev({ k: 'block', slot: c.slot, by: by ? by.slot : -1, x: c.x, y: c.y, z: c.z });
      return false;
    }
    if (kind === 'squash') {
      if (c.squashT > 0) return false;
      c.squashT = 1.7;
      c.vx *= 0.2;
      c.vz *= 0.2;
      c.stats.squashed++;
    } else {
      const H = HIT[kind];
      c.spinT = H.spin;
      c.spinRate = ((Math.random() < 0.5 ? -1 : 1) * TAU * H.turns) / H.spin;
      c.vx *= H.keep;
      c.vz *= H.keep;
      if (H.up) {
        c.vy = H.up;
        c.grounded = false;
      }
    }
    c.driftOn = false;
    c.driftT = 0;
    c.driftLv = 0;
    // 被打中後有一小段無敵時間，避免連續被炸到動不了
    c.invulnUntil = S.t + (kind === 'squash' ? 1.7 : HIT[kind].spin) + 1.0;
    c.stats.hitBy++;
    if (by && by !== c) by.stats.hits++;
    ev({ k: 'hit', slot: c.slot, by: by ? by.slot : -1, kind, x: c.x, y: c.y, z: c.z });
    return true;
  };

  /* ---------------- 重生 ---------------- */
  S.startRespawn = (c) => {
    if (c.respawnT > 0) return;
    c.respawnT = 1.0;
    c.stats.falls++;
    c.driftOn = false;
    c.charging = false;
    c.charge = 0;
    c.respawnS = c.s;
    ev({ k: 'fall', slot: c.slot });
  };
  function doRespawn(c) {
    if (S.kind === 'arena') S.dropInArena(c);
    else {
      const T = S.T;
      let s = S.mode === 'parkour' ? (c.cp >= 0 ? T.cps[c.cp] : T.startS) : c.respawnS;
      for (let k = 0; k < 60 && T.isGapAt(s); k++) s = T.wrapS(s - 2);
      for (let k = 0; k < 6 && T.isGapAt(s - 6); k++) s = T.wrapS(s + 2);
      S.place(c, s, 0);
    }
    c.invulnUntil = S.t + 1.6;
    c.spinT = 0;
    c.squashT = 0;
    c.boostT = 0;
    ev({ k: 'respawn', slot: c.slot });
  }

  function finish(c) {
    c.fin = S.finished.length + 1;
    c.finT = S.raceT;
    S.finished.push(c);
    if (S.firstFinT == null) S.firstFinT = S.raceT;
    c.auto = true;
    c.held = null;
    ev({ k: 'finish', slot: c.slot, rank: c.fin, time: c.finT });
  }

  function progress(c, h) {
    const T = S.T;
    if (S.mode === 'race') {
      const d = c.s - c.prevS;
      if (d < -T.L / 2) {
        c.lap++;
        if (c.lap > c.maxLap) {
          c.maxLap = c.lap;
          if (c.lap >= 2) {
            const lt = S.raceT - c.lapStart;
            c.lapTimes.push(lt);
            if (!c.best || lt < c.best) c.best = lt;
          }
          c.lapStart = S.raceT;
          if (c.lap > S.laps) {
            if (!c.fin && S.running) finish(c);
          } else if (c.lap > 1) ev({ k: 'lap', slot: c.slot, lap: c.lap, final: c.lap === S.laps });
        }
      } else if (d > T.L / 2) c.lap--;
      c.prevS = c.s;
      c.prog = c.lap * T.L + c.s;
    } else {
      c.prog = c.s;
      while (c.cp + 1 < T.cps.length && c.s >= T.cps[c.cp + 1] && c.s - T.cps[c.cp + 1] < 40) {
        c.cp++;
        ev({ k: 'cp', slot: c.slot, cp: c.cp });
      }
      if (!c.fin && S.running && c.s >= T.finishS) finish(c);
    }
    const i = c.ti;
    const vt = c.vx * T.tx[i] + c.vz * T.tz[i];
    c.wrongT = vt < -3 && !c.fin ? c.wrongT + h : 0;
  }

  /* ---------------- 主迴圈 ---------------- */
  S.step = (dt) => {
    S.acc += dt;
    let n = 0;
    while (S.acc >= SUB && n < 10) {
      substep(SUB);
      S.acc -= SUB;
      n++;
    }
    if (n >= 10) S.acc = 0;
    S.rankList();
  };

  const IDLE = { steer: 0, gas: 0, brake: 1, rev: false, drift: false };
  function substep(h) {
    S.t += h;
    if (S.running && S.kind === 'track') S.raceT += h;

    for (const c of S.cars) {
      if (c.respawnT > 0) {
        c.respawnT -= h;
        if (c.respawnT <= 0) {
          c.respawnT = 0;
          doRespawn(c);
        }
        continue;
      }
      let inp = c.inp;
      if (c.auto) {
        const a = aiInput(c, S, h);
        inp = a;
        S.setBtn(c, a.btn);
        if (a.use) S.useItem(c);
      }
      if (!S.running) inp = { steer: inp.steer, gas: 0, brake: 1, rev: false, drift: false };
      if (c.charging) c.charge = Math.min(CHARGE_T, c.charge + h);
      c.steerVis = inp.steer || 0;
      const e = stepCar(c, inp || IDLE, h, S.world);
      if (e > 0) ev({ k: 'dboost', slot: c.slot, lv: e });
      else if (e < 0) ev({ k: 'dlv', slot: c.slot, lv: -e });
      if (c.landImpact > 9) ev({ k: 'land', slot: c.slot, v: c.landImpact, x: c.x, y: c.y, z: c.z });
      if (c.wallHit > 7) ev({ k: 'wall', slot: c.slot, v: c.wallHit, x: c.x, y: c.y, z: c.z });
      if (!c.grounded && c.y < c.lastGroundY - 16) S.startRespawn(c);
      else if (S.kind === 'track') progress(c, h);
    }

    // 車與車
    for (let i = 0; i < S.cars.length; i++) {
      for (let j = i + 1; j < S.cars.length; j++) {
        const a = S.cars[i], b = S.cars[j];
        if (a.respawnT > 0 || b.respawnT > 0) continue;
        const r = collideCars(a, b);
        if (!r) continue;
        if (r.top) {
          r.top.vy = 11;
          r.top.grounded = false;
          r.top.airT = 0.3;
          if (S.hit(r.bottom, 'squash', r.top)) {
            r.top.stats.squash++;
            ev({ k: 'squash', slot: r.top.slot, victim: r.bottom.slot, x: r.bottom.x, y: r.bottom.y, z: r.bottom.z });
          }
        } else if (r.bump > 6) ev({ k: 'bump', slot: a.slot, other: b.slot, v: r.bump, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 0.6, z: (a.z + b.z) / 2 });
      }
    }

    // 道具箱
    for (const b of S.boxes) {
      if (!b.on) {
        b.t -= h;
        if (b.t <= 0) b.on = true;
        continue;
      }
      for (const c of S.cars) {
        if (c.respawnT > 0 || c.fin) continue;
        const dx = c.x - b.x, dz = c.z - b.z, dy = c.y + 0.8 - b.y;
        if (dx * dx + dz * dz + dy * dy < 7) {
          b.on = false;
          b.t = 4;
          ev({ k: 'box', id: b.id, slot: c.slot, x: b.x, y: b.y, z: b.z });
          if (S.running) S.giveItem(c);
          break;
        }
      }
    }

    // 電擊塔
    for (const c of S.cars) {
      if (c.teslaAt && S.t >= c.teslaAt) {
        c.teslaAt = 0;
        const hit = [];
        for (const o of S.cars) {
          if (o === c || o.respawnT > 0) continue;
          if (Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < ITEM_RULES.tesla.range) {
            hit.push(o.slot);
            S.hit(o, 'zap', c);
          }
        }
        ev({ k: 'zap', slot: c.slot, to: hit });
      }
    }

    // 子彈與飛彈
    const T = S.T;
    for (const b of S.shots) {
      b.age += h;
      b.life -= h;
      if (b.kind === 'missile' && b.target && b.age > 0.25) {
        const tg = b.target;
        if (tg.respawnT > 0 || !S.cars.includes(tg)) b.target = null;
        else {
          const want = Math.atan2(tg.x - b.x, tg.z - b.z);
          const err = wrapPi(want - b.yaw);
          b.yaw += clamp(err, -3.4 * h, 3.4 * h);
        }
      }
      b.x += Math.sin(b.yaw) * b.spd * h;
      b.z += Math.cos(b.yaw) * b.spd * h;
      if (T) {
        const loc = T.locate(b.x, b.z, b.y, b.ti);
        b.ti = loc.i;
        let gy = null;
        if (Math.abs(loc.lat) > loc.halfW + 0.6 && T.branches && T.branches.length) {
          // 在捷徑上飛
          const B = T.branchAt(b.x, b.y, b.z);
          if (B && Math.abs(B._loc.lat) <= B._loc.halfW + 0.6) gy = B.surface(B._loc).h;
        }
        if (gy == null && Math.abs(loc.lat) > loc.halfW + 0.6) {
          b.life = 0;
          ev({ k: 'poof', x: b.x, y: b.y, z: b.z, big: b.kind === 'missile' });
          continue;
        }
        if (gy != null) {
          gy += b.kind === 'missile' ? 1.2 : 0.9;
          b.y += (gy - b.y) * Math.min(1, h * 18);
        } else if (!loc.hole) {
          const ty = T.surface(loc).h + (b.kind === 'missile' ? 1.2 : 0.9);
          b.y += (ty - b.y) * Math.min(1, h * 18);
        } else b.y -= 8 * h;
      }
      for (const c of S.cars) {
        if (c.respawnT > 0 || (c === b.owner && b.age < 0.5)) continue;
        const dx = c.x - b.x, dz = c.z - b.z, dy = c.y + 0.7 - b.y;
        const r = c.st.radius + (b.kind === 'missile' ? 0.9 : 0.5);
        if (dx * dx + dz * dz + dy * dy < r * r) {
          S.hit(c, b.kind === 'missile' ? 'blast' : 'spin', b.owner);
          ev({ k: b.kind === 'missile' ? 'boom' : 'pop', x: b.x, y: b.y, z: b.z });
          b.life = 0;
          break;
        }
      }
    }
    S.shots = S.shots.filter((b) => b.life > 0);

    // 地雷
    for (const m of S.mines) {
      m.arm -= h;
      m.life -= h;
      for (const c of S.cars) {
        if (c.respawnT > 0 || (c === m.owner && m.arm > 0)) continue;
        const dx = c.x - m.x, dz = c.z - m.z;
        if (dx * dx + dz * dz < (c.st.radius + 0.9) ** 2 && Math.abs(c.y - m.y) < 1.6) {
          S.hit(c, 'blast', m.owner === c ? null : m.owner);
          ev({ k: 'boom', x: m.x, y: m.y + 0.5, z: m.z });
          m.life = 0;
          break;
        }
      }
    }
    S.mines = S.mines.filter((m) => m.life > 0);
  }

  return S;
}
