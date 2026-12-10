/* 鬼屋手電筒 — 規則（純數學，不碰畫面，node 也能跑）
 *
 *   手電筒：每個玩家一道光，會耗電；搖手機充電（charge）
 *   小孩：「所有人」的光都照著他才會往前走
 *   鬼：躲在小孩附近的黑暗裡蓄力，蓄滿了就往後一縮、衝進小孩身上（扣一顆心）。
 *       小幽靈、大怨靈要所有人的光一起照才會被照散（只有一部分人照：慢下來、蓄力變慢）；蝙蝠一道光就散
 *   封印：擋在路上，每一道是一個看圖解的謎題（沒有文字提示）
 *       rune    符文：牆上藏著好幾個符文，只有一個跟封印上的一樣；所有人一起照住它。照錯的會裂開、跑出鬼
 *       candles 蠟燭：封印上畫著哪幾根蠟燭亮著；光圈中心指著蠟燭一下＝點亮／弄熄
 *       clock   時鐘：封印上畫著時鐘；光圈中心伸進鐘面，指針就會跟著光轉
 *       seq     記憶：小孩走近時，符文會照順序一個一個亮起來；照同樣的順序指一遍。錯了重來、跑出鬼
 *       stars   星座：封印上畫著一個星座；在夜空裡把那幾顆星一顆接一顆連起來（方向要對）
 */
import { VW, VH } from './levels.js';

export const BEAM_R = 118;
export const KID = { r: 24, h: 86, cy: 44, speed: 74, hearts: 3 };
// all：要所有人一起照；hr：停在離小孩多遠的黑暗裡；ht：蓄力幾秒；part：只有部分的光照著時，蓄力剩幾成
export const GHOST = {
  wisp: { r: 34, speed: 58, hp: 0.8, all: true, hr: 215, ht: 3.6, part: 0.3 },
  bat: { r: 21, speed: 128, hp: 0.4, all: false, hr: 180, ht: 2.4, part: 0 },
  big: { r: 64, speed: 36, hp: 2.4, all: true, hr: 250, ht: 4.0, part: 0.7 },
};
export const WIND = 0.6; // 衝過去之前往後縮的預備時間（這時候所有人一起照還擋得下來）
export const DASH_V = 760;
export const DRAIN = 1 / 48; // 滿電大約撐 48 秒
export const LOW = 0.2;
// 「指著」：光圈中心離它多近才算
export const PT = { candle: 44, seq: 46, star: 40, plaque: 64 };
export const PLAQUE_DY = 132; // 封印上的圖在地板上方多高
export const STEP = Math.PI / 6; // 時鐘一格
const TAU = Math.PI * 2;
const RUNE_T = 1.2;
export const SEQ_GAP = 0.95;
const PEN_CD = 7;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const angOf = (dx, dy) => Math.atan2(dx, -dy); // 0 = 12 點鐘，順時針
const wrapA = (a) => ((a % TAU) + TAU) % TAU;
export const dAng = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/**
 * @param lv    compileLevel() 的結果
 * @param team  這一局開始時的玩家 slot
 */
export function createSim(lv, team, rnd = Math.random) {
  const rand = (a, b) => a + rnd() * (b - a);
  const W = lv.def.waves;
  const S = {
    t: 0,
    frozen: true,
    done: false,
    cleared: false,
    failed: false,
    teamN: team.length,
    kid: { s: 0, x: 0, y: 0, dir: 1, hearts: KID.hearts, scared: 0, inv: 0, lit: false, cov: [], walk: 0, stepPh: 0, wait: -1, waitT: 0, darkT: 0 },
    beams: {},
    ghosts: [],
    barriers: [],
    events: [],
    spawnT: W.first,
    thunderT: rand(9, 15),
    nextId: 1,
    banished: 0,
    scares: 0,
    cur: 0,
    penT: 0,
    bots: [], // 主畫面每一格告訴我們哪些是電腦（電腦幫手要互相配合）
  };
  const ev = (k, o) => S.events.push(Object.assign({ k }, o));

  /* ---------------- 手電筒 ---------------- */
  function addBeam(slot) {
    if (S.beams[slot]) return S.beams[slot];
    const b = {
      slot,
      x: VW / 2,
      y: VH / 2,
      tx: VW / 2,
      ty: VH / 2,
      has: false, // 收到過位置了沒
      active: true, // 玩家在線上
      bat: 1,
      r: BEAM_R,
      on: false,
      fl: 0,
      flOff: false,
      chg: 0,
      st: { dmg: 0, ban: 0, kid: 0, pz: 0, seal: 0, charge: 0 },
    };
    S.beams[slot] = b;
    return b;
  }
  function removeBeam(slot) {
    delete S.beams[slot];
  }
  function setAim(slot, x, y, snap) {
    const b = S.beams[slot] || addBeam(slot);
    b.tx = clamp(x, 0, VW);
    b.ty = clamp(y, 0, VH);
    if (!b.has || snap) {
      b.x = b.tx;
      b.y = b.ty;
      b.has = true;
    }
  }
  function charge(slot, amt) {
    const b = S.beams[slot];
    if (!b || !(amt > 0)) return;
    const add = Math.min(amt, 1 - b.bat);
    if (!S.frozen && !S.done) b.st.charge += add;
    b.bat = Math.min(1, b.bat + amt);
    b.chg = 0.35;
  }
  const beamList = () => Object.values(S.beams);
  // 隊伍＝在線上、而且收到過位置的手電筒（沒電的也算：大家要等他充好電）
  const teamBeams = () => beamList().filter((b) => b.active && b.has);
  const teamSlots = () =>
    teamBeams()
      .map((b) => b.slot)
      .sort((a, b) => a - b);
  const needAll = () => Math.max(1, teamBeams().length);
  const canPoint = (b) => b.active && b.has && b.bat > 0;
  function beamsOn(x, y, k, pad) {
    const out = [];
    for (const b of beamList()) if (b.on && dist(b.x, b.y, x, y) < b.r * k + pad) out.push(b.slot);
    return out;
  }
  // 某一點被照得多亮（只算手電筒；0 = 全黑，1 = 光圈中心）
  function illum(x, y, pad = 0) {
    let s = 0;
    for (const b of beamList()) {
      if (!b.on) continue;
      const d = Math.max(0, dist(b.x, b.y, x, y) - pad);
      const r = b.r;
      s += d < r * 0.5 ? 1 : d > r ? 0 : 1 - (d - r * 0.5) / (r * 0.5);
    }
    return s;
  }
  function stepBeams(dt) {
    const k = 1 - Math.exp(-dt * 22);
    for (const b of beamList()) {
      b.x += (b.tx - b.x) * k;
      b.y += (b.ty - b.y) * k;
      if (!S.frozen && !S.done && b.active && b.bat > 0) {
        const before = b.bat;
        b.bat = Math.max(0, b.bat - DRAIN * dt);
        if (before > LOW && b.bat <= LOW) ev('low', { slot: b.slot });
        if (before > 0 && b.bat <= 0) ev('empty', { slot: b.slot });
      }
      b.chg = Math.max(0, b.chg - dt);
      b.r = BEAM_R * (0.7 + 0.3 * clamp(b.bat / 0.22, 0, 1));
      // 快沒電：一閃一閃
      if (b.bat > 0 && b.bat < 0.12) {
        b.fl -= dt;
        if (b.fl <= 0) {
          b.flOff = rnd() < 0.3;
          b.fl = b.flOff ? rand(0.04, 0.12) : rand(0.1, 0.5);
        }
      } else b.flOff = false;
      b.on = b.active && b.has && b.bat > 0 && !b.flOff;
    }
  }

  /* ---------------- 「指著」：光圈中心停在某個東西上一下 ---------------- */
  // 每道光只算離它最近的那一個；觸發之後要先移開，才能再觸發同一個
  function dwellGroup(items, rad, T, dt, skip) {
    const hits = [];
    for (const it of items) {
      it.pr = 0;
      it.pk = -1;
    }
    for (const b of beamList()) {
      const k = b.slot;
      let best = null, bd = rad;
      if (canPoint(b)) {
        for (const it of items) {
          if (skip && skip(it)) continue;
          const d = dist(b.x, b.y, it.x, it.y);
          if (d < bd) {
            bd = d;
            best = it;
          }
        }
      }
      for (const it of items) {
        if (it === best) continue;
        it.dw[k] = 0;
        it.arm[k] = true;
      }
      if (!best || best.arm[k] === false) continue;
      best.dw[k] = (best.dw[k] || 0) + dt;
      const p = Math.min(1, best.dw[k] / T);
      if (p > best.pr) {
        best.pr = p;
        best.pk = k;
      }
      if (best.dw[k] >= T) {
        best.dw[k] = 0;
        best.arm[k] = false;
        best.pr = 0;
        hits.push([best, k]);
      }
    }
    return hits;
  }
  function credit(slot) {
    if (S.beams[slot]) S.beams[slot].st.pz++;
  }

  /* ---------------- 封印 ---------------- */
  const mk = (o) => Object.assign({ dw: {}, arm: {}, pr: 0, pk: -1 }, o);
  function initPz(d, B) {
    const P = { type: d.type, ok: 0, bad: 0, done: false, plq: mk({ x: B.x, y: B.y - PLAQUE_DY }) };
    switch (d.type) {
      case 'rune':
        P.items = d.items.map((r) => mk({ sym: r.sym, x: r.x, y: r.y, target: !!r.target, found: false, prog: 0, on: [], dead: 0 }));
        P.sym = (P.items.find((r) => r.target) || P.items[0]).sym;
        break;
      case 'candles':
        P.holder = d.holder || 'table';
        P.items = d.items.map(([x, y], j) => mk({ bx: x, by: y, x, y: y - (P.holder === 'sconce' ? 24 : 38), on: !!(d.start && d.start[j]), fl: 0 }));
        P.want = d.want.map(Boolean);
        break;
      case 'clock':
        P.x = d.x;
        P.y = d.y;
        P.R = d.R;
        P.hands = d.start.map((v) => ({ a: wrapA(v * STEP), grab: -1, cell: v % 12 }));
        P.want = d.want.map((v) => wrapA(v * STEP));
        break;
      case 'seq':
        P.items = d.items.map((r) => mk({ sym: r.sym, x: r.x, y: r.y, lit: false, flash: 0, badT: 0 }));
        P.order = d.order.slice();
        P.got = 0;
        P.show = -1;
        P.shown = false;
        P.replay = 0;
        P.idle = 0;
        break;
      case 'stars':
        P.items = d.items.map(([x, y]) => mk({ x, y, lit: false, badT: 0 }));
        P.shape = d.shape.slice();
        P.lo = -1;
        P.hi = -1;
        break;
      default:
        break;
    }
    return P;
  }
  lv.barriers.forEach((b, i) => {
    const B = { i, s: b.s, x: b.x, y: b.y, open: false, openT: 0, pz: null };
    B.pz = initPz(b.pz, B);
    S.barriers.push(B);
  });

  function openSeal(B, by) {
    if (B.open) return;
    B.open = true;
    B.pz.done = true;
    for (const sl of by) if (S.beams[sl]) S.beams[sl].st.seal++;
    ev('open', { i: B.i, x: B.x, y: B.y, type: B.pz.type, last: S.barriers.every((x) => x.open) });
  }
  // 解錯了：從那裡跑出一隻鬼
  function penalty(x, y, force) {
    if (S.done || (!force && S.penT > 0)) return;
    S.penT = PEN_CD;
    spawnGhost('wisp', [x, y], 0, true);
  }

  function stepRune(B, P, dt) {
    const nd = needAll();
    for (const r of P.items) {
      r.on = [];
      if (r.dead > 0) continue;
      for (const b of beamList()) {
        if (!b.on) continue;
        const d = dist(b.x, b.y, r.x, r.y);
        if (!r.found && d < b.r * 0.8) {
          r.found = true;
          credit(b.slot);
          ev('found', { x: r.x, y: r.y });
        }
        if (d < b.r * 0.72) r.on.push(b.slot);
      }
      if (r.on.length >= nd) r.prog += dt / RUNE_T;
      else r.prog = Math.max(0, r.prog - dt * 0.8);
      if (r.prog >= 1) {
        if (r.target) {
          r.prog = 1;
          openSeal(B, r.on);
          return;
        }
        r.prog = 0;
        r.dead = 0.001;
        P.bad = 1;
        ev('runeBad', { x: r.x, y: r.y });
        penalty(r.x, r.y, true);
      }
    }
  }
  function stepCandles(B, P, dt) {
    for (const [c, k] of dwellGroup(P.items, PT.candle, 0.5, dt)) {
      c.on = !c.on;
      c.fl = 1;
      credit(k);
      ev('candle', { x: c.bx, y: c.by - 40, on: c.on });
    }
    const match = P.items.every((c, j) => c.on === P.want[j]);
    P.ok = match ? P.ok + dt : 0;
    if (P.ok >= 0.6) openSeal(B, []);
  }
  function stepClock(B, P, dt) {
    const inside = (b) => canPoint(b) && dist(b.x, b.y, P.x, P.y) < P.R * 1.12;
    for (const h of P.hands) {
      if (h.grab < 0) continue;
      const b = S.beams[h.grab];
      if (!b || !inside(b)) h.grab = -1;
    }
    for (const b of beamList()) {
      if (!inside(b) || P.hands.some((h) => h.grab === b.slot)) continue;
      if (dist(b.x, b.y, P.x, P.y) < 8) continue;
      const a = angOf(b.x - P.x, b.y - P.y);
      let best = null, bd = 1e9;
      for (const h of P.hands) {
        if (h.grab >= 0) continue;
        const x = Math.abs(dAng(h.a, a));
        if (x < bd) {
          bd = x;
          best = h;
        }
      }
      if (best) {
        best.grab = b.slot;
        credit(b.slot);
        ev('grab', { x: P.x, y: P.y });
      }
    }
    for (const h of P.hands) {
      let tgt = Math.round(h.a / STEP) * STEP; // 放開：卡到最近的刻度
      if (h.grab >= 0) {
        const b = S.beams[h.grab];
        if (dist(b.x, b.y, P.x, P.y) > 10) tgt = angOf(b.x - P.x, b.y - P.y);
        else tgt = h.a;
      }
      const mx = (h.grab >= 0 ? 5.5 : 3) * dt;
      h.a = wrapA(h.a + clamp(dAng(h.a, tgt), -mx, mx));
      const cell = Math.round(h.a / STEP) % 12;
      if (cell !== h.cell) {
        h.cell = cell;
        ev('tick', { x: P.x, y: P.y });
      }
    }
    const match = P.hands.every((h, j) => Math.abs(dAng(h.a, P.want[j])) < 0.14);
    P.ok = match ? P.ok + dt : 0;
    if (P.ok >= 0.6) openSeal(B, []);
  }
  function startShow(P) {
    P.show = 0;
    P.shown = true;
    P.got = 0;
    P.idle = 0;
    for (const q of P.items) q.lit = false;
    ev('seqShow', {});
  }
  function stepSeq(B, P, dt, near) {
    if (P.show >= 0) {
      const prevK = Math.floor((P.show - 0.5) / SEQ_GAP);
      P.show += dt;
      const k = Math.floor((P.show - 0.5) / SEQ_GAP);
      if (k !== prevK && k >= 0 && k < P.order.length) {
        const it = P.items[P.order[k]];
        it.flash = 1;
        ev('seqFlash', { x: it.x, y: it.y, k, j: P.order[k] });
      }
      if (P.show > 0.5 + P.order.length * SEQ_GAP + 0.25) P.show = -1;
      // 播放的時候不收輸入
      dwellGroup(P.items, 0, 1, dt);
      return;
    }
    if (P.replay > 0) {
      P.replay -= dt;
      if (P.replay <= 0) startShow(P);
      dwellGroup(P.items, 0, 1, dt);
      return;
    }
    if (!P.shown) {
      if (near) startShow(P);
      dwellGroup(P.items, 0, 1, dt);
      return;
    }
    // 指著封印上的圖＝再播一次；卡住很久也會自己再播
    if (dwellGroup([P.plq], PT.plaque, 0.8, dt).length) {
      startShow(P);
      return;
    }
    P.idle += dt;
    if (P.idle > 15 && P.got === 0 && S.kid.wait === B.i) {
      startShow(P);
      return;
    }
    for (const [it, k] of dwellGroup(P.items, PT.seq, 0.45, dt, (q) => q.lit)) {
      const j = P.items.indexOf(it);
      if (j === P.order[P.got]) {
        it.lit = true;
        it.flash = 0.6;
        P.got++;
        P.idle = 0;
        credit(k);
        ev('seqOk', { x: it.x, y: it.y, k: P.got - 1, j });
        if (P.got >= P.order.length) {
          openSeal(B, []);
          return;
        }
      } else {
        ev('seqBad', { x: it.x, y: it.y, j });
        P.got = 0;
        for (const q of P.items) q.lit = false;
        it.badT = 1;
        P.bad = 1;
        penalty(it.x, it.y);
        P.replay = 1.8;
        return;
      }
    }
  }
  function stepStars(B, P, dt) {
    for (const [it, k] of dwellGroup(P.items, PT.star, 0.6, dt)) {
      const j = P.items.indexOf(it);
      const pos = P.shape.indexOf(j);
      if (pos >= 0 && P.lo >= 0 && pos >= P.lo && pos <= P.hi) continue; // 已經連過了
      let ok = false;
      if (pos >= 0) {
        if (P.lo < 0) {
          P.lo = P.hi = pos;
          ok = true;
        } else if (pos === P.lo - 1) {
          P.lo = pos;
          ok = true;
        } else if (pos === P.hi + 1) {
          P.hi = pos;
          ok = true;
        }
      }
      if (ok) {
        it.lit = true;
        credit(k);
        const nb = pos === P.lo && P.hi > P.lo ? P.shape[pos + 1] : pos === P.hi && P.hi > P.lo ? P.shape[pos - 1] : -1;
        ev('star', { x: it.x, y: it.y, n: P.hi - P.lo + 1, from: nb });
        if (P.lo === 0 && P.hi === P.shape.length - 1) {
          openSeal(B, []);
          return;
        }
      } else {
        ev('starBad', { x: it.x, y: it.y });
        for (const q of P.items) q.lit = false;
        it.badT = 1;
        P.bad = 1;
        P.lo = P.hi = -1;
        if (pos >= 0) {
          // 這顆本身是對的，只是跟剛剛連的接不起來：從它重新開始
          P.lo = P.hi = pos;
          it.lit = true;
        }
      }
    }
  }
  function stepSeals(dt) {
    S.penT = Math.max(0, S.penT - dt);
    S.cur = S.barriers.findIndex((b) => !b.open);
    for (const B of S.barriers) {
      if (B.open) {
        B.openT += dt;
        continue;
      }
      const P = B.pz;
      P.bad = Math.max(0, P.bad - dt * 1.5);
      if (P.items) {
        for (const it of P.items) {
          if (it.fl) it.fl = Math.max(0, it.fl - dt * 2.5);
          if (it.badT) it.badT = Math.max(0, it.badT - dt * 1.4);
          if (it.flash) it.flash = Math.max(0, it.flash - dt * 0.85);
          if (it.dead > 0) it.dead += dt;
        }
      }
      if (B.i !== S.cur || S.done) {
        if (P.items) for (const it of P.items) it.pr = 0;
        P.plq.pr = 0;
        continue;
      }
      const near = S.kid.s > B.s - 380;
      if (P.type === 'rune') stepRune(B, P, dt);
      else if (P.type === 'candles') stepCandles(B, P, dt);
      else if (P.type === 'clock') stepClock(B, P, dt);
      else if (P.type === 'seq') stepSeq(B, P, dt, near);
      else if (P.type === 'stars') stepStars(B, P, dt);
    }
  }

  /* ---------------- 小孩 ---------------- */
  const kidC = () => ({ x: S.kid.x, y: S.kid.y - KID.cy });
  function placeKid() {
    const p = lv.at(S.kid.s);
    S.kid.x = p.x;
    S.kid.y = p.y;
    S.kid.dir = p.dir;
  }
  function stepKid(dt) {
    const K = S.kid;
    K.inv = Math.max(0, K.inv - dt);
    K.scared = Math.max(0, K.scared - dt);
    const c = kidC();
    const lit = beamsOn(c.x, c.y, 0.95, 14);
    const tm = teamSlots();
    K.cov = lit;
    K.lit = tm.length > 0 && tm.every((s) => lit.includes(s));
    K.walk = 0;
    if (S.done) return;
    for (const sl of lit) S.beams[sl].st.kid += dt;
    const nb = S.barriers.find((b) => !b.open && b.s > K.s - 1);
    const lim = nb ? nb.s - 36 : lv.total;
    if (K.lit && K.scared <= 0 && K.s < lim) {
      K.s = Math.min(lim, K.s + KID.speed * dt);
      K.walk = 1;
      const before = K.stepPh;
      K.stepPh += dt * 9.5;
      if (Math.floor(before / Math.PI) !== Math.floor(K.stepPh / Math.PI)) ev('step');
    }
    K.darkT = lit.length ? 0 : K.darkT + dt;
    const waiting = nb && K.s >= lim - 0.5 ? nb.i : -1;
    if (waiting !== K.wait) {
      K.wait = waiting;
      K.waitT = 0;
      if (waiting >= 0) ev('blocked', { i: waiting });
    } else if (waiting >= 0) K.waitT += dt;
    placeKid();
    if (K.s >= lv.total - 0.5) {
      S.done = true;
      S.cleared = true;
      ev('clear');
    }
  }

  /* ---------------- 鬼 ---------------- */
  function pickType(mix) {
    let tot = 0;
    for (const v of Object.values(mix)) tot += v;
    let x = rnd() * tot;
    for (const [k, v] of Object.entries(mix)) {
      x -= v;
      if (x <= 0) return k;
    }
    return 'wisp';
  }
  function pickSpawn() {
    const c = kidC();
    const far = lv.def.spawns.filter((p) => dist(p[0], p[1], c.x, c.y) > 430);
    const list = far.length ? far : lv.def.spawns;
    return list[Math.floor(rnd() * list.length)];
  }
  function spawnGhost(type, at, delay = 0, pen = false) {
    const D = GHOST[type];
    const hp = D.hp * (S.teamN <= 1 && type === 'big' ? 0.6 : 1);
    const g = {
      id: S.nextId++,
      type,
      x: at[0],
      y: at[1],
      r: D.r,
      hp,
      max: hp,
      born: -delay,
      fade: 1,
      t: rand(0, 10),
      ph: rand(0, Math.PI * 2),
      face: at[0] < VW / 2 ? 1 : -1,
      frozen: false,
      resist: false,
      hurt: 0,
      haunt: 0, // 0 ~ 1：蓄力
      mode: 'move', // move → wind（往後縮）→ dash（衝向小孩）
      wt: 0,
      stun: 0,
      need: 1,
      orbit: rnd() < 0.5 ? 1 : -1,
      cov: [],
      pen,
    };
    S.ghosts.push(g);
    if (delay <= 0) ev('spawn', { type, x: g.x, y: g.y, pen });
    return g;
  }
  function stepSpawn(dt) {
    if (S.done) return;
    S.spawnT -= dt;
    if (S.spawnT > 0) return;
    const prog = clamp(S.kid.s / lv.total, 0, 1);
    const n = clamp(S.teamN, 1, 4);
    S.spawnT = lerp(W.gap[0], W.gap[1], prog) * [1.3, 1.15, 1.05, 1.0][n - 1] * rand(0.8, 1.2);
    const maxA = W.max + [-1, -1, 0, 0][n - 1];
    if (S.ghosts.length >= maxA) {
      S.spawnT = Math.min(S.spawnT, 1.2);
      return;
    }
    let type = pickType(W.mix);
    if (type === 'big' && S.ghosts.filter((g) => g.type === 'big').length >= (W.bigMax || 1)) type = 'wisp';
    const at = pickSpawn();
    if (type === 'bat') {
      const cnt = n === 1 ? 2 : 3;
      for (let i = 0; i < cnt; i++) spawnGhost('bat', [at[0] + rand(-40, 40), at[1] + rand(-40, 40)], i * 0.3);
    } else spawnGhost(type, at);
  }
  // 鬼衝進小孩身上：鬼消失、小孩少一顆心
  function scare(g, i) {
    const K = S.kid;
    const c = kidC();
    S.ghosts.splice(i, 1);
    K.hearts--;
    S.scares++;
    K.scared = 1.4;
    K.inv = 2.4;
    for (const o of S.ghosts) o.haunt = Math.min(o.haunt, 0.45);
    ev('scare', { x: c.x, y: c.y, gx: g.x, gy: g.y, hearts: K.hearts, type: g.type });
    if (K.hearts <= 0) {
      S.done = true;
      S.failed = true;
      ev('fail');
    }
  }
  function stepGhosts(dt) {
    const c = kidC();
    const K = S.kid;
    const nAll = needAll();
    let striking = S.ghosts.some((g) => g.mode === 'wind' || g.mode === 'dash');
    for (let i = S.ghosts.length - 1; i >= 0; i--) {
      const g = S.ghosts[i];
      const D = GHOST[g.type];
      const wasBorn = g.born > 0;
      g.born = Math.min(1, g.born + dt / 0.8);
      if (g.born <= 0) continue;
      if (!wasBorn && g.born > 0 && g.type === 'bat') ev('spawn', { type: g.type, x: g.x, y: g.y, quiet: true });
      g.t += dt;
      g.hurt = Math.max(0, g.hurt - dt);
      g.stun = Math.max(0, g.stun - dt);
      const dx = c.x - g.x, dy = c.y - g.y;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;

      // 結束了：鬼散開、淡出
      if (S.done) {
        g.fade -= dt * 0.9;
        g.x -= ux * 90 * dt;
        g.y -= uy * 90 * dt;
        g.frozen = false;
        g.resist = false;
        g.mode = 'move';
        if (g.fade <= 0) S.ghosts.splice(i, 1);
        continue;
      }

      // 衝刺：已經擋不住了
      if (g.mode === 'dash') {
        g.wt += dt;
        const v = DASH_V * Math.min(1, 0.45 + g.wt * 5);
        g.x += ux * v * dt;
        g.y += uy * v * dt;
        g.face = ux >= 0 ? 1 : -1;
        if (d < KID.r + g.r * 0.3 + v * dt) scare(g, i);
        continue;
      }

      const cov = beamsOn(g.x, g.y, 0.9, g.r * 0.4);
      g.cov = cov;
      const need = D.all ? nAll : 1;
      g.need = need;
      const full = cov.length >= need;
      g.frozen = false;
      g.resist = false;

      // 預備動作：往後縮；這時候所有人一起照住它，還來得及把它打斷
      if (g.mode === 'wind') {
        g.wt += dt;
        if (full) {
          g.mode = 'move';
          g.wt = 0;
          g.haunt = 0.4;
          g.stun = 0.8;
          striking = S.ghosts.some((o) => o !== g && (o.mode === 'wind' || o.mode === 'dash'));
          ev('foil', { x: g.x, y: g.y, type: g.type });
        } else {
          g.x -= ux * 46 * dt;
          g.y -= uy * 46 * dt;
          g.face = ux >= 0 ? 1 : -1;
          if (g.wt >= WIND) {
            g.mode = 'dash';
            g.wt = 0;
            ev('dash', { x: g.x, y: g.y, type: g.type });
          }
          continue;
        }
      }

      let spd = D.speed * (0.4 + 0.6 * g.born);
      if (g.stun > 0) spd = 0;
      if (full) {
        const n = cov.length;
        const rate = need === 1 ? 1 + 0.6 * (n - 1) : 1;
        const dmg = dt * rate;
        g.hp -= dmg;
        g.hurt = 0.1;
        g.frozen = true;
        spd = 0;
        g.haunt = Math.max(0, g.haunt - dt * 1.5);
        for (const sl of cov) S.beams[sl].st.dmg += dmg / n;
        if (g.hp <= 0) {
          S.ghosts.splice(i, 1);
          S.banished++;
          for (const sl of cov) S.beams[sl].st.ban++;
          ev('banish', { x: g.x, y: g.y, type: g.type, by: cov });
          continue;
        }
      } else if (cov.length > 0) {
        g.resist = true;
        spd *= 0.3;
      }

      let vx, vy;
      if (d > D.hr + 30) {
        // 還在遠處：飄向小孩
        const wob = g.type === 'bat' ? Math.sin(g.t * 7 + g.ph) * 0.9 : Math.sin(g.t * 1.7 + g.ph) * 0.5;
        vx = ux - uy * wob;
        vy = uy + ux * wob;
      } else {
        // 到了：躲在小孩附近的黑暗裡繞圈、蓄力
        const radial = clamp((d - D.hr) / 40, -1, 1);
        const wob = g.type === 'bat' ? Math.sin(g.t * 6 + g.ph) * 0.6 : 0;
        vx = -uy * g.orbit * 0.55 + ux * radial + -uy * wob;
        vy = ux * g.orbit * 0.55 + uy * radial + ux * wob;
        spd *= g.type === 'bat' ? 0.8 : 0.45;
        if (!full && g.stun <= 0) {
          g.haunt += ((cov.length ? D.part : 1) * dt) / D.ht;
          if (g.haunt >= 1) {
            if (K.inv <= 0 && K.scared <= 0 && !striking) {
              g.haunt = 1;
              g.mode = 'wind';
              g.wt = 0;
              striking = true;
              ev('wind', { x: g.x, y: g.y, type: g.type });
              continue;
            }
            g.haunt = 0.97;
          }
        }
      }
      const vl = Math.hypot(vx, vy) || 1;
      vx /= vl;
      vy /= vl;
      g.x = clamp(g.x + vx * spd * dt, -80, VW + 80);
      g.y = clamp(g.y + vy * spd * dt, -80, VH - 10);
      if (spd > 0 && Math.abs(vx) > 0.15) g.face = vx > 0 ? 1 : -1;
      // 繞到畫面外：換個方向繞
      g.flipT = Math.max(0, (g.flipT || 0) - dt);
      if ((g.x < 20 || g.x > VW - 20 || g.y < 20) && d <= D.hr + 30 && g.flipT <= 0) {
        g.orbit = -g.orbit;
        g.flipT = 1.5;
      }
    }
  }

  /* ---------------- 一步 ---------------- */
  function step(dt) {
    stepBeams(dt);
    if (S.frozen) {
      S.kid.walk = 0;
      return;
    }
    if (!S.done) S.t += dt;
    stepKid(dt);
    stepSeals(dt);
    stepSpawn(dt);
    stepGhosts(dt);
    if (lv.def.thunder && !S.done) {
      S.thunderT -= dt;
      if (S.thunderT <= 0) {
        S.thunderT = rand(17, 28);
        ev('thunder');
      }
    }
  }

  /* ---------------- 電腦幫手：要照哪裡 ---------------- */
  // 要所有人一起照的鬼：大家挑同一隻（最危險的那隻）
  let focusAt = -1, focusG = null;
  function focusGhost() {
    if (focusAt === S.t) return focusG;
    focusAt = S.t;
    focusG = null;
    const c = kidC();
    let best = -1e9;
    for (const g of S.ghosts) {
      if (g.born <= 0 || !GHOST[g.type].all || g.mode === 'dash') continue;
      const d = dist(g.x, g.y, c.x, c.y);
      if (d > 620) continue;
      const sc = g.haunt + (g.mode === 'wind' ? 2 : 0) + (g.cov.length ? 0.25 : 0) - d / 2000 + (g.type === 'big' ? 0.1 : 0);
      if (sc > best) {
        best = sc;
        focusG = g;
      }
    }
    return focusG;
  }
  const onCircle = (x, y, a, r) => ({ x: x + Math.sin(a) * r, y: y - Math.cos(a) * r });
  // 這道封印電腦要怎麼解（回傳要指的地方；null＝現在沒事做）
  function pzAim(B, slot, b, mem, dt, lead) {
    const P = B.pz;
    if (P.type === 'rune') {
      const r = P.items.find((q) => q.target);
      return { x: r.x, y: r.y };
    }
    if (slot !== lead) return null;
    if (P.type === 'candles') {
      const c = P.items.find((q, j) => q.on !== P.want[j]);
      if (!c) return null;
      if (c.arm[slot] === false) return { x: c.x, y: c.y - 130 };
      return { x: c.x, y: c.y };
    }
    if (P.type === 'seq') {
      if (P.show >= 0 || P.replay > 0 || !P.shown || P.got >= P.order.length) return null;
      const it = P.items[P.order[P.got]];
      return { x: it.x, y: it.y };
    }
    if (P.type === 'stars') {
      const n = P.shape.length;
      const j = P.lo < 0 ? P.shape[0] : P.hi < n - 1 ? P.shape[P.hi + 1] : P.shape[P.lo - 1];
      const it = P.items[j];
      if (it.arm[slot] === false) return { x: it.x, y: it.y + 120 };
      return { x: it.x, y: it.y };
    }
    if (P.type === 'clock') {
      const mine = P.hands.findIndex((h) => h.grab === slot);
      if (mine >= 0) {
        mem.clkIn = false;
        const A = P.want[mine];
        if (Math.abs(dAng(P.hands[mine].a, A)) < 0.05) {
          mem.out = 0.7;
          mem.outA = A;
        }
        return onCircle(P.x, P.y, A, mem.out > 0 ? P.R * 2 : P.R * 0.62);
      }
      if (mem.out > 0) {
        // 順著指針的方向退出鐘面，等一下再去抓下一根
        mem.out -= dt;
        return onCircle(P.x, P.y, mem.outA, P.R * 2);
      }
      const hi = P.hands.findIndex((q, j) => Math.abs(dAng(q.a, P.want[j])) > 0.1);
      if (hi < 0) return null;
      const h = P.hands[hi];
      // 從外面沿著那根指針的方向伸進去，才會抓到它
      if (mem.clkH !== hi || dist(b.x, b.y, P.x, P.y) > P.R * 3) {
        mem.clkH = hi;
        mem.clkIn = false;
      }
      const out = onCircle(P.x, P.y, h.a, P.R * 1.7);
      if (!mem.clkIn) {
        if (dist(b.x, b.y, out.x, out.y) < 30) mem.clkIn = true;
        else {
          // 沿著鐘面外圈繞過去，半路才不會抓到另一根
          const da = dAng(angOf(b.x - P.x, b.y - P.y), h.a);
          if (Math.abs(da) > 0.6) return onCircle(P.x, P.y, angOf(b.x - P.x, b.y - P.y) + Math.sign(da) * 0.7, P.R * 1.8);
          return out;
        }
      }
      return onCircle(P.x, P.y, h.a, P.R * 0.55);
    }
    return null;
  }
  // mem：每個電腦自己的記憶 { chg, out }；回傳 { x, y, charge }
  function botTarget(slot, mem, dt) {
    const b = S.beams[slot];
    const c = kidC();
    const K = S.kid;
    if (!b) return { x: c.x, y: c.y, charge: false };
    const bots = S.bots.filter((s) => S.beams[s] && S.beams[s].active);
    const lead = bots.length ? Math.min(...bots) : slot;
    const humans = teamBeams().length - bots.length;
    const fg = focusGhost();
    const urgent = fg && (fg.mode === 'wind' || fg.haunt > 0.6) ? fg : null;
    // 蝙蝠：一道光就夠，挑離自己最近、還沒人照的
    let bat = null, bd = 1e9;
    for (const g of S.ghosts) {
      if (g.type !== 'bat' || g.born <= 0 || g.mode === 'dash') continue;
      if (g.cov.some((s) => s !== slot)) continue;
      if (dist(g.x, g.y, c.x, c.y) > 520) continue;
      const sc = dist(g.x, g.y, b.x, b.y) - g.haunt * 400 - (g.mode === 'wind' ? 600 : 0);
      if (sc < bd) {
        bd = sc;
        bat = g;
      }
    }
    if (bat && bat.haunt < 0.15 && bat.mode !== 'wind' && dist(bat.x, bat.y, b.x, b.y) > 260) bat = null;
    // 充電：快沒電、附近也沒有危險
    if (mem.chg > 0) {
      mem.chg -= dt;
      return { x: c.x + K.dir * 60, y: c.y - 40, charge: true };
    }
    if (b.bat < 0.14 && !S.frozen && !urgent && !(bat && bat.haunt > 0.5)) {
      mem.chg = 2.4;
      return { x: c.x, y: c.y, charge: true };
    }
    if (urgent) return { x: urgent.x, y: urgent.y, charge: false };
    if (bat) return { x: bat.x, y: bat.y, charge: false };
    // 封印（有真人的話，先讓真人自己想一下）
    const B = S.cur >= 0 ? S.barriers[S.cur] : null;
    if (B && !B.open && !S.frozen) {
      const wait = humans > 0 ? 6 : 0.6;
      const go = (K.wait === B.i && K.waitT > wait) || (humans === 0 && K.s > B.s - 300);
      if (go) {
        const p = pzAim(B, slot, b, mem, dt, lead);
        if (p && (!fg || fg.haunt < 0.45)) return { x: p.x, y: p.y, charge: false };
      }
    }
    if (fg && (fg.haunt > 0.3 || fg.cov.length)) return { x: fg.x, y: fg.y, charge: false };
    return { x: c.x + K.dir * 22, y: c.y - 6, charge: false };
  }

  function score() {
    return { cleared: S.cleared, stars: S.cleared ? S.kid.hearts : 0, hearts: S.kid.hearts, time: S.t, banished: S.banished };
  }

  for (const sl of team) addBeam(sl);
  placeKid();
  return { S, lv, step, setAim, charge, addBeam, removeBeam, illum, beamsOn, kidC, needAll, teamSlots, botTarget, score };
}
