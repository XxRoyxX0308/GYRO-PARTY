/* 划龍舟 — 規則（純邏輯，沒有畫面；可以在 Node 裡跑測試）
 *
 * 划槳：每划一下，船往前推一下；左邊划 → 船往右轉，右邊划 → 船往左轉。
 * 鼓聲：跟著鼓的拍子划，力量比較大；全隊在同一拍一起划 =「同心」，額外加速、累積龍氣。
 * 龍氣滿了 → 「龍騰」：一段時間內大加速。
 * 一個人玩：手機左右傾決定划哪一邊（往右傾 = 往右轉）。
 */
import { REF } from './course.js';

export const BOAT = {
  L: 250, // 船長
  R: 26, // 船身半寬（碰撞）
  F: 186, // 一下好的划槳的推力（全隊合計）
  C1: 0.35, // 水的阻力
  C2: 0.0009,
  T: 0.48, // 單邊划槳的轉向
  KW: 2.6, // 轉向衰減
  PUSH: 0.3, // 一下划槳的推力分散在這麼多秒
};
export const LAT = 0.06; // 手機訊息的延遲補償（秒）
export const WIN_P = 0.12; // 完美
export const WIN_G = 0.26; // 不錯
export const QV = { p: 1, g: 0.85, o: 0.5 };
export const UNI_BONUS = 0.3;
export const SURGE_T = 5;
export const SURGE_K = 1.35;
export const SURGE_ACC = 45;
export const SEATS = 4; // 每邊幾個座位

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function gauss(rnd) {
  return (rnd() + rnd() + rnd() - 1.5) / 1.5;
}

/**
 * @param C      compileCourse() 的結果
 * @param crew   [{ slot, side, bot }]，side：-1 左、1 右、0 一個人（左右傾決定）
 */
export function createSim(C, crew, rnd = Math.random) {
  const def = C.def;
  const S = {
    t: 0,
    clock: 0,
    frozen: true,
    bpm: def.bpm,
    period: 60 / def.bpm,
    beatN: 0,
    beatT: 0,
    nextBeatT: 60 / def.bpm,
    sprint: false,
    boats: [],
    me: null,
    crew: {},
    nCrew: 1,
    nSide: { '-1': 0, 1: 0 },
    combo: 0,
    maxCombo: 0,
    meter: 0,
    surge: 0,
    surges: 0,
    unisons: 0,
    beatsJudged: 0,
    cue: 0, // 1 = 要往右轉（左邊划、右邊停），-1 = 要往左轉
    cueAll: false, // 在漩渦裡：大家一起用力
    pilot: null,
    pilotT: 0,
    zong: C.zong.map((z) => ({ ...z, got: false, gotT: 0 })),
    zongGot: 0,
    logs: C.logs.map((l) => ({ ...l, x0: l.x })),
    bumps: 0,
    finCount: 0,
    flagBy: -1,
    done: false,
    cleared: false,
    failed: false,
    place: 0,
    events: [],
    pending: [],
  };

  /* ---------------- 船 ---------------- */
  function mkBoat(id, x, rival) {
    return {
      id,
      x,
      d: -BOAT.L / 2 - 30,
      h: 0,
      v: 0,
      w: 0,
      vl: 0,
      rival,
      thrust: [],
      fin: false,
      finT: 0,
      place: 0,
      bumpCd: 0,
      whirl: -1,
      padL: 9,
      padR: 9,
      ai: null,
    };
  }
  const nB = def.rivals.length + 1;
  const lane = 170;
  const meIdx = Math.floor(nB / 2) - (nB % 2 === 0 ? 1 : 0);
  let ri = 0;
  for (let i = 0; i < nB; i++) {
    const x = C.center(0) + (i - (nB - 1) / 2) * lane;
    if (i === meIdx) {
      S.me = mkBoat('me', x, false);
      S.boats.push(S.me);
    } else {
      const f = def.rivals[ri];
      const b = mkBoat(ri, x, true);
      b.ai = {
        spd: f * REF,
        acc: 120 + rnd() * 40,
        react: 0.15 + rnd() * 0.4,
        per: 60 / (def.bpm * (0.92 + f * 0.12)),
        padT: rnd(),
        pT: rnd() * 0.1,
        p: null,
        o: 0,
        wob: rnd() * 6.28,
        pref: clamp(((i - (nB - 1) / 2) * lane) / (C.half(0) - 70), -0.6, 0.6), // 各自喜歡的水道，不要全擠在一起
      };
      S.boats.push(b);
      ri++;
    }
  }

  /* ---------------- 隊員 ---------------- */
  function addCrew(c) {
    S.crew[c.slot] = {
      slot: c.slot,
      side: c.side,
      bot: c.bot || null,
      active: true,
      lean: 0,
      lastT: -9,
      offT: -9,
      beatHit: -1,
      beatQ: '',
      pad: 9,
      padSide: c.side,
      botQ: [], // 電腦隊員排好的划槳時間
      st: { strokes: 0, p: 0, g: 0, o: 0, held: 0, holdBeats: 0 },
    };
  }
  for (const c of crew) addCrew(c);
  function recount() {
    const act = Object.values(S.crew).filter((c) => c.active);
    S.nCrew = Math.max(1, act.length);
    S.nSide = { '-1': act.filter((c) => c.side === -1).length, 1: act.filter((c) => c.side === 1).length };
  }
  recount();
  function setActive(slot, on) {
    const c = S.crew[slot];
    if (!c || c.active === on) return;
    c.active = on;
    recount();
  }
  const activeCrew = () => Object.values(S.crew).filter((c) => c.active);
  const holdSide = () => (S.cueAll ? 0 : S.cue > 0 ? 1 : S.cue < 0 ? -1 : 0);
  const solo = () => Object.keys(S.crew).length === 1;

  /* ---------------- 划槳 ---------------- */
  function sideOf(c) {
    if (c.side !== 0) return c.side;
    return c.lean > 0.3 ? -1 : c.lean < -0.3 ? 1 : 0; // 往右傾 → 划左邊 → 往右轉
  }
  function stroke(slot, lat = 0) {
    const c = S.crew[slot];
    if (!c) return null;
    const ts = S.clock - lat;
    let bt = S.beatT, bn = S.beatN;
    if (Math.abs(S.nextBeatT - ts) < Math.abs(ts - bt)) {
      bt = S.nextBeatT;
      bn = S.beatN + 1;
    }
    const off = ts - bt;
    let q = Math.abs(off) <= WIN_P ? 'p' : Math.abs(off) <= WIN_G ? 'g' : 'o';
    if (q !== 'o' && c.beatHit === bn) q = 'o'; // 同一拍划兩下
    const gap = ts - c.lastT;
    c.lastT = ts;
    const fat = clamp((gap / S.period - 0.3) / 0.55, 0.15, 1); // 比鼓聲還快 → 槳沒吃到水
    const live = !S.frozen && !S.done;
    if (q !== 'o') {
      c.beatHit = bn;
      c.beatQ = q;
    } else {
      c.offT = ts;
      if (S.combo > 0) {
        if (S.combo >= 3) S.events.push({ k: 'break', n: S.combo });
        S.combo = 0;
      }
    }
    if (live) {
      c.st.strokes++;
      c.st[q]++;
    }
    const side = sideOf(c);
    c.pad = 0;
    c.padSide = side;
    const power = QV[q] * fat;
    if (live) push(S.me, side, power, c.side !== 0 ? S.nSide[side] : 1);
    else {
      if (side <= 0) S.me.padL = 0;
      if (side >= 0) S.me.padR = 0;
    }
    S.events.push({ k: 'stroke', slot, q, off, side });
    return q;
  }
  function push(b, side, power, nSide) {
    const imp = (BOAT.F / S.nCrew) * power * (S.surge > 0 ? SURGE_K : 1);
    b.thrust.push({ a: imp / BOAT.PUSH, left: BOAT.PUSH });
    if (side) b.w += (-side * BOAT.T * (0.55 + 0.45 * power)) / Math.max(1, nSide);
    if (side <= 0) b.padL = 0;
    if (side >= 0) b.padR = 0;
  }
  function setLean(slot, l) {
    const c = S.crew[slot];
    if (c) c.lean = clamp(+l || 0, -1, 1);
  }

  // 一拍的判定窗結束：看是不是全隊同心
  function resolveBeat(pb) {
    const act = activeCrew();
    if (!act.length) return;
    const live = !S.frozen && !S.done;
    const hs = holdSide();
    if (live) {
      S.beatsJudged++;
      for (const c of act) {
        if (hs && c.side === hs) {
          c.st.holdBeats++;
          if (c.beatHit !== pb.n) c.st.held++;
        }
      }
    }
    // 同心：該划的人都在這一拍划到了（要轉彎時，被叫停的那一邊停住也算數）
    const hit = act.filter((c) => c.beatHit === pb.n && (act.length > 1 || c.beatQ === 'p'));
    // 亂划（拍子之間多划的）就不算同心
    const clean = (c) => !(c.offT > pb.t - S.period * 0.75 && c.offT < pb.t + WIN_G + LAT + 0.03);
    const ok = act.every((c) => clean(c) && (c.beatHit === pb.n ? hit.includes(c) : !!hs && c.side === hs));
    if (!hit.length || !ok) return;
    S.combo++;
    S.maxCombo = Math.max(S.maxCombo, S.combo);
    if (live) {
      S.unisons++;
      const sum = hit.reduce((a, c) => a + QV[c.beatQ], 0);
      const bonus = (BOAT.F / S.nCrew) * sum * UNI_BONUS * (1 + 0.1 * (act.length - 1)) * (S.surge > 0 ? SURGE_K : 1); // 人越多越難同心，獎勵也大一點
      S.me.thrust.push({ a: bonus / BOAT.PUSH, left: BOAT.PUSH });
      if (S.surge <= 0) {
        S.meter = Math.min(1, S.meter + (act.length > 1 ? 0.1 : 0.075));
        if (S.meter >= 1) {
          S.surge = SURGE_T;
          S.surges++;
          S.events.push({ k: 'surge' });
        }
      }
    }
    S.events.push({ k: 'unison', n: S.combo, slots: hit.map((c) => c.slot) });
  }

  /* ---------------- 電腦隊員 ---------------- */
  function stepBots() {
    const hs = holdSide();
    for (const c of Object.values(S.crew)) {
      if (!c.bot || !c.active) continue;
      if (c.side === 0) c.lean = S.cueAll ? 0 : S.cue;
      if (S.frozen) {
        while (c.botQ.length && c.botQ[0] <= S.clock) c.botQ.shift(); // 大廳、倒數：電腦隊員不動（但開賽那一拍要划）
        continue;
      }
      while (c.botQ.length && S.clock >= c.botQ[0]) {
        c.botQ.shift();
        if (hs && c.side === hs) continue;
        stroke(c.slot, 0);
      }
    }
  }
  function scheduleBots() {
    for (const c of Object.values(S.crew)) {
      if (!c.bot || !c.active) continue;
      if (rnd() < 0.03) continue; // 偶爾漏一拍
      let j = gauss(rnd) * 0.05;
      if (rnd() < 0.04) j += 0.18;
      c.botQ.push(S.nextBeatT + j);
      c.botQ.sort((a, b) => a - b);
    }
  }

  /* ---------------- 領航：往哪裡划比較安全 ---------------- */
  function obstacles(b, dMin, dMax) {
    const out = [];
    for (const r of C.rocks) if (r.d > dMin && r.d < dMax) out.push({ x: r.x, d: r.d, r: r.r });
    for (const w of C.whirls) if (w.d > dMin - 100 && w.d < dMax + 100) out.push({ x: w.x, d: w.d, r: w.r * 0.9 });
    for (const l of S.logs) {
      if (l.d < dMin || l.d > dMax) continue;
      const tt = (l.d - b.d) / Math.max(120, b.v);
      const lx = l.x + l.vx * clamp(tt, 0, 3);
      out.push({ x: lx, d: l.d, r: l.len / 2 + 10 });
    }
    if (b.rival || b === S.me) {
      for (const o of S.boats) {
        if (o === b || o.fin) continue;
        if (o.d < b.d + 40 || o.d > b.d + 520) continue;
        out.push({ x: o.x, d: o.d - BOAT.L / 2, r: 34 });
      }
    }
    return out;
  }
  function pilot(b, wantZong) {
    const sh = Math.sin(b.h), ch = Math.cos(b.h);
    const LA = 430 + Math.max(0, b.v) * 0.7;
    const bx = b.x + sh * BOAT.L * 0.5, bd = b.d + ch * BOAT.L * 0.5;
    const dT = bd + LA;
    const cT = C.center(dT), hT = C.half(dT) - 70;
    const obs = obstacles(b, bd - 80, dT + 220);
    const fwdX = bx + (sh / Math.max(0.3, ch)) * LA;
    let best = null;
    const costs = [];
    for (let i = 0; i < 13; i++) {
      const o = -1 + (2 * i) / 12;
      const xT = cT + o * hT;
      let cost = Math.abs(o) * 0.3 + (Math.abs(xT - fwdX) / hT) * 0.35;
      for (const ob of obs) {
        let lx;
        if (ob.d <= dT) lx = bx + ((xT - bx) * Math.max(0, ob.d - bd)) / (dT - bd);
        else lx = C.center(ob.d) + o * (C.half(ob.d) - 70);
        const gap = Math.abs(lx - ob.x) - ob.r - BOAT.R - 26;
        const prox = 1 - clamp((ob.d - bd) / (LA + 220), 0, 1) * 0.5;
        if (gap < 0) cost += (4 + -gap / 25) * prox;
        else if (gap < 70) cost += ((70 - gap) / 70) * 0.8 * prox;
      }
      for (let k = 1; k <= 4; k++) {
        const dd = bd + ((dT - bd) * k) / 4;
        const xx = bx + ((xT - bx) * k) / 4;
        const m = C.half(dd) - Math.abs(xx - C.center(dd)) - BOAT.R;
        if (m < 34) cost += (34 - m) / 18;
      }
      if (b.ai) {
        cost += Math.abs(o - b.ai.pref) * 0.3;
        // 旁邊有船：不要往那邊擠
        for (const ob of S.boats) {
          if (ob === b || ob.fin || Math.abs(ob.d - b.d) > BOAT.L) continue;
          const dx = ob.x - b.x;
          if (Math.abs(dx) < 170 && Math.sign(xT - bx) === Math.sign(dx)) cost += (1 - Math.abs(dx) / 170) * 0.9;
        }
      }
      if (wantZong) {
        for (const z of S.zong) {
          if (z.got || z.d < bd || z.d > dT) continue;
          const lx = bx + ((xT - bx) * (z.d - bd)) / (dT - bd);
          if (Math.abs(lx - z.x) < 55) cost -= 0.25;
        }
      }
      costs.push(cost);
      if (!best || cost < best.cost) best = { o, xT, cost };
    }
    // 不要一直換路線
    if (b.ai || b === S.me) {
      const prevO = b === S.me ? S.pilotO : b.ai.o;
      if (prevO != null) {
        const pi = Math.round(((prevO + 1) * 12) / 2);
        if (pi >= 0 && pi < 13 && costs[pi] - best.cost < 0.3) best = { o: prevO, xT: cT + prevO * hT, cost: costs[pi] };
      }
    }
    return { hd: Math.atan2(best.xT - bx, dT - bd), o: best.o, xT: best.xT, dT };
  }
  function updateCue() {
    const me = S.me;
    const p = pilot(me, true);
    S.pilot = p;
    S.pilotO = p.o;
    const pred = me.h + me.w / BOAT.KW;
    const err = wrapA(p.hd - pred);
    if (S.cue === 0) {
      if (err > 0.12) S.cue = 1;
      else if (err < -0.12) S.cue = -1;
    } else if (S.cue * err < 0.035) S.cue = 0;
    S.cueAll = me.whirl >= 0;
  }

  /* ---------------- 電腦對手 ---------------- */
  function rivalControl(b, dt) {
    const ai = b.ai;
    ai.pT -= dt;
    if (ai.pT <= 0) {
      ai.pT = 0.12;
      ai.p = pilot(b, false);
      ai.o = ai.p.o;
    }
    const err = ai.p ? wrapA(ai.p.hd - b.h) : 0;
    const wt = clamp(err * 2.4, -0.75, 0.75);
    b.w += (wt - b.w) * (1 - Math.exp(-6 * dt));
    if (S.t < ai.react) return;
    let vt = ai.spd * (1 + Math.sin(S.t * 0.21 + ai.wob) * 0.03);
    const gap = S.me.d - b.d; // > 0：玩家在前面
    vt *= 1 + clamp(gap / 1800, -1, 1) * (gap > 0 ? 0.12 : 0.08);
    vt *= 1 - Math.min(0.25, Math.abs(err) * 0.5);
    if (b.fin) vt = 110;
    b.v += clamp(vt - b.v, -220 * dt, ai.acc * dt);
    ai.padT += dt;
    if (ai.padT >= ai.per) {
      ai.padT -= ai.per;
      if (err > 0.12) b.padL = 0;
      else if (err < -0.12) b.padR = 0;
      else b.padL = b.padR = 0;
    }
  }

  /* ---------------- 物理 ---------------- */
  function hit(b, nx, nd, pen, s, kind) {
    b.x += nx * pen;
    b.d += nd * pen;
    b.pin = 0.3;
    b.pinX = nx;
    b.pinD = nd;
    const sh = Math.sin(b.h), ch = Math.cos(b.h);
    const Vx = b.v * sh + b.vl * ch, Vd = b.v * ch - b.vl * sh;
    const vn = Vx * nx + Vd * nd;
    if (vn >= 0) return 0;
    const e = 0.25;
    const Vx2 = (Vx - (1 + e) * vn * nx) * 0.93;
    const Vd2 = (Vd - (1 + e) * vn * nd) * 0.93;
    b.v = Vx2 * sh + Vd2 * ch;
    b.vl = Vx2 * ch - Vd2 * sh;
    const nr = nx * ch - nd * sh;
    b.w += s * nr * Math.min(1.2, -vn / 160) * 1.4;
    const impact = -vn;
    if (impact > 70 && b.bumpCd <= 0) {
      b.bumpCd = 0.5;
      if (b === S.me) S.bumps++;
      const px = b.x + sh * s * BOAT.L * 0.5 - nx * BOAT.R, pd = b.d + ch * s * BOAT.L * 0.5 - nd * BOAT.R;
      S.events.push({ k: 'bump', id: b.id, me: b === S.me, x: px, d: pd, kind, big: impact > 170 });
    }
    return impact;
  }
  function hullPoint(b, s) {
    return [b.x + Math.sin(b.h) * s * BOAT.L * 0.5, b.d + Math.cos(b.h) * s * BOAT.L * 0.5];
  }
  // 圓形障礙（石頭、木頭的一段）
  function circleHit(b, ox, od, r, kind) {
    const sh = Math.sin(b.h), ch = Math.cos(b.h);
    const tx = b.x - sh * BOAT.L * 0.5, td = b.d - ch * BOAT.L * 0.5;
    const u = clamp(((ox - tx) * sh + (od - td) * ch) / BOAT.L, 0, 1);
    const px = tx + sh * u * BOAT.L, pd = td + ch * u * BOAT.L;
    const dx = px - ox, dd = pd - od;
    const dist = Math.hypot(dx, dd);
    const min = r + BOAT.R;
    if (dist >= min || dist < 1e-6) return;
    hit(b, dx / dist, dd / dist, min - dist, u * 2 - 1, kind);
  }
  function physics(b, dt) {
    b.bumpCd -= dt;
    b.padL += dt;
    b.padR += dt;
    if (b.rival) rivalControl(b, dt);
    let acc = 0;
    for (let i = b.thrust.length - 1; i >= 0; i--) {
      const p = b.thrust[i];
      const u = Math.min(dt, p.left);
      acc += p.a * u;
      p.left -= u;
      if (p.left <= 1e-6) b.thrust.splice(i, 1);
    }
    b.v += acc;
    if (!b.rival) {
      if (b === S.me && S.surge > 0) b.v += SURGE_ACC * dt;
      b.v -= (BOAT.C1 * b.v + BOAT.C2 * b.v * Math.abs(b.v)) * dt;
      b.w *= Math.exp(-BOAT.KW * dt);
    }
    const tang = Math.atan(C.slope(b.d));
    b.h += b.w * dt;
    b.h += wrapA(tang - b.h) * 0.15 * clamp(b.v / 200, 0, 1) * dt; // 龍骨：船慢慢順著河道
    b.vl *= Math.exp(-3.5 * dt);
    // 水流
    const cur = C.current(b.d);
    let cx = Math.sin(tang) * cur, cd = Math.cos(tang) * cur;
    const rap = C.rapid(b.d);
    if (rap > 0) cx += Math.sin(S.clock * 1.3 + b.d * 0.006 + (b.rival ? b.id : 7)) * rap * 0.35;
    // 漩渦
    let inW = -1;
    C.whirls.forEach((w, i) => {
      const dx = b.x - w.x, dd = b.d - w.d;
      const dist = Math.hypot(dx, dd);
      if (dist >= w.r) return;
      inW = i;
      const f = 1 - dist / w.r;
      b.v *= Math.exp(-0.9 * f * dt);
      b.w += w.dir * 1.1 * f * dt;
      const k = dist > 1 ? 1 / dist : 0;
      cx += (-dx * k * 50 + -dd * k * 90 * w.dir) * f;
      cd += (-dd * k * 50 + dx * k * 90 * w.dir) * f;
    });
    if (inW >= 0 && b.whirl < 0 && b === S.me) S.events.push({ k: 'whirl' });
    b.whirl = inW;
    // 頂在石頭、岸邊上：水流不會再把船往裡面壓
    if (b.pin > 0) {
      b.pin -= dt;
      const cn = cx * b.pinX + cd * b.pinD;
      if (cn < 0) {
        cx -= cn * b.pinX;
        cd -= cn * b.pinD;
      }
    }
    // 卡住太久：舵手用槳把船撐開，轉向河道
    const prog = b.d - (b.lastD == null ? b.d : b.lastD);
    b.lastD = b.d;
    if (b.pin > 0 && prog < 25 * dt) b.stuckT = (b.stuckT || 0) + dt;
    else b.stuckT = Math.max(0, (b.stuckT || 0) - dt * 2);
    if (b.stuckT > 2.2) {
      const want = wrapA(Math.atan(C.slope(b.d)) - b.h);
      b.w += Math.sign(want) * 1.6 * dt;
      cx += b.pinX * 70 + (C.center(b.d) - b.x > 0 ? 40 : -40);
      cd += b.pinD * 70;
      if (!b.poleT || S.t - b.poleT > 3) {
        b.poleT = S.t;
        if (b === S.me) S.events.push({ k: 'pole' });
      }
    }
    const sh = Math.sin(b.h), ch = Math.cos(b.h);
    b.x += (b.v * sh + b.vl * ch + cx) * dt;
    b.d += (b.v * ch - b.vl * sh + cd) * dt;
  }
  function collide(b) {
    // 河岸
    for (const s of [-1, -0.5, 0, 0.5, 1]) {
      const [px, pd] = hullPoint(b, s);
      const c = C.center(pd), hw = C.half(pd) - BOAT.R;
      const dx = px - c;
      if (Math.abs(dx) <= hw) continue;
      const sl = C.slope(pd);
      const nrm = Math.hypot(1, sl);
      const sg = dx > 0 ? -1 : 1;
      hit(b, sg / nrm, (-sg * sl) / nrm, (Math.abs(dx) - hw) / nrm, s, 'bank');
    }
    for (const r of C.rocks) {
      if (Math.abs(r.d - b.d) > BOAT.L / 2 + r.r + 40) continue;
      circleHit(b, r.x, r.d, r.r, 'rock');
    }
    for (const l of S.logs) {
      if (Math.abs(l.d - b.d) > BOAT.L / 2 + 60) continue;
      for (let i = -3; i <= 3; i++) {
        const u = (i / 3) * (l.len / 2 - l.r);
        circleHit(b, l.x + Math.cos(l.rot) * u, l.d + Math.sin(l.rot) * u, l.r, 'log');
      }
    }
  }
  function boatPairs() {
    const B = S.boats;
    for (let i = 0; i < B.length; i++) {
      for (let j = i + 1; j < B.length; j++) {
        const a = B[i], c = B[j];
        if (Math.abs(a.d - c.d) > BOAT.L + 40 || Math.abs(a.x - c.x) > 160) continue;
        let bestD = 1e9, bi = 0, bj = 0, pa = null, pc = null;
        for (const si of [-0.9, -0.45, 0, 0.45, 0.9]) {
          const p1 = hullPoint(a, si);
          for (const sj of [-0.9, -0.45, 0, 0.45, 0.9]) {
            const p2 = hullPoint(c, sj);
            const dd = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
            if (dd < bestD) {
              bestD = dd;
              bi = si;
              bj = sj;
              pa = p1;
              pc = p2;
            }
          }
        }
        const min = BOAT.R * 2;
        if (bestD >= min) continue;
        let nx = pa[0] - pc[0], nd = pa[1] - pc[1];
        const m = Math.hypot(nx, nd);
        if (m < 1e-6) {
          nx = a.x < c.x ? -1 : 1;
          nd = 0;
        } else {
          nx /= m;
          nd /= m;
        }
        const pen = (min - bestD) / 2;
        hit(a, nx, nd, pen, bi, 'boat');
        hit(c, -nx, -nd, pen, bj, 'boat');
      }
    }
  }
  function moveLogs(dt) {
    for (const l of S.logs) {
      l.x += l.vx * dt;
      const c = C.center(l.d), hw = C.half(l.d) - l.len / 2 - 10;
      if (l.x > c + hw) {
        l.x = c + hw;
        l.vx = -Math.abs(l.vx);
      } else if (l.x < c - hw) {
        l.x = c - hw;
        l.vx = Math.abs(l.vx);
      }
    }
  }
  function pickZong() {
    const b = S.me;
    for (const z of S.zong) {
      if (z.got || Math.abs(z.d - b.d) > BOAT.L / 2 + 60) continue;
      const sh = Math.sin(b.h), ch = Math.cos(b.h);
      const tx = b.x - sh * BOAT.L * 0.5, td = b.d - ch * BOAT.L * 0.5;
      const u = clamp(((z.x - tx) * sh + (z.d - td) * ch) / BOAT.L, 0, 1);
      const dist = Math.hypot(tx + sh * u * BOAT.L - z.x, td + ch * u * BOAT.L - z.d);
      if (dist > BOAT.R + 34) continue;
      z.got = true;
      z.gotT = S.t;
      S.zongGot++;
      if (S.surge <= 0) {
        S.meter = Math.min(1, S.meter + 0.12);
        if (S.meter >= 1) {
          S.surge = SURGE_T;
          S.surges++;
          S.events.push({ k: 'surge' });
        }
      }
      b.thrust.push({ a: 40 / BOAT.PUSH, left: BOAT.PUSH });
      S.events.push({ k: 'zong', x: z.x, d: z.d, n: S.zongGot });
    }
  }
  const bowD = (b) => b.d + Math.cos(b.h) * BOAT.L * 0.5;
  function checkFinish() {
    for (const b of S.boats) {
      if (b.fin || bowD(b) < C.len) continue;
      b.fin = true;
      b.finT = S.t;
      b.place = ++S.finCount;
      if (S.flagBy < 0) S.flagBy = b === S.me ? 'me' : b.id;
      if (b === S.me) {
        S.done = true;
        S.cleared = true;
        S.place = b.place;
        S.events.push({ k: 'finish', place: b.place });
      } else S.events.push({ k: 'rivalFin', id: b.id, place: b.place });
    }
    if (!S.done && S.t > def.par * 2.4) {
      S.done = true;
      S.failed = true;
      S.events.push({ k: 'timeup' });
    }
  }

  /* ---------------- 主迴圈 ---------------- */
  function step(dt) {
    S.clock += dt;
    while (S.clock >= S.nextBeatT) {
      S.beatN++;
      S.beatT = S.nextBeatT;
      S.period = 60 / S.bpm;
      S.nextBeatT = S.beatT + S.period;
      S.events.push({ k: 'beat', n: S.beatN, acc: S.beatN % 4 === 1 });
      S.pending.push({ n: S.beatN, t: S.beatT });
      scheduleBots();
    }
    while (S.pending.length && S.clock > S.pending[0].t + WIN_G + LAT + 0.03) resolveBeat(S.pending.shift());
    for (const c of Object.values(S.crew)) c.pad += dt;

    const live = !S.frozen;
    if (live && !S.done) S.t += dt;
    if (live && !S.sprint && !S.done && bowD(S.me) > C.len - 2500) {
      S.sprint = true;
      S.bpm = def.sprint;
      S.events.push({ k: 'sprint' });
    }
    S.pilotT -= dt;
    if (S.pilotT <= 0) {
      S.pilotT = 0.1;
      updateCue();
    }
    stepBots();
    if (!live) {
      for (const b of S.boats) {
        b.padL += dt;
        b.padR += dt;
      }
      return; // 大廳、倒數：船停著，只練習節奏
    }
    if (S.surge > 0) {
      S.surge = Math.max(0, S.surge - dt);
      S.meter = S.surge / SURGE_T;
      if (S.surge <= 0) S.events.push({ k: 'surgeEnd' });
    }
    moveLogs(dt);
    for (const b of S.boats) physics(b, dt);
    for (const b of S.boats) collide(b);
    boatPairs();
    pickZong();
    checkFinish();
  }

  function rank() {
    return S.boats.slice().sort((a, b) => {
      if (a.fin && b.fin) return a.place - b.place;
      if (a.fin) return -1;
      if (b.fin) return 1;
      return bowD(b) - bowD(a);
    });
  }
  function myRank() {
    return rank().indexOf(S.me) + 1;
  }
  function score() {
    const place = S.cleared ? S.place : 0;
    const stars = !S.cleared ? 0 : place === 1 ? 3 : place === 2 ? 2 : 1;
    return { cleared: S.cleared, place, stars, n: S.boats.length };
  }

  return {
    S,
    C,
    step,
    stroke,
    setLean,
    setActive,
    addCrew: (c) => {
      if (!S.crew[c.slot]) addCrew(c);
      recount();
    },
    removeCrew: (slot) => {
      delete S.crew[slot];
      recount();
    },
    holdSide,
    solo,
    rank,
    myRank,
    bowD,
    score,
    pilot,
  };
}
