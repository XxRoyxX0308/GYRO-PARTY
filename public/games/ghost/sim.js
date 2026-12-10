/* 鬼屋手電筒 — 規則（純數學，不碰畫面，node 也能跑）
 *
 *   手電筒：每個玩家一道光，會耗電；搖手機充電（charge）
 *   小孩：有光照著才會往前走，碰到鬼會被嚇（扣一顆心），三顆心用完就失敗
 *   鬼：被光照住會定住、慢慢被照散；大怨靈要兩道光一起照才照得動
 *   封印：擋在路上；在黑暗中找到同樣的符文，指定的顏色一起照住就會打開
 */
import { VW, VH } from './levels.js';

export const BEAM_R = 118;
export const KID = { r: 24, h: 86, cy: 44, speed: 74, hearts: 3 };
// haunt：鬼會停在小孩附近的黑暗中（距離 hr），沒被照到就慢慢「蓄力」，ht 秒後尖叫嚇小孩
export const GHOST = {
  wisp: { r: 34, speed: 58, hp: 1.0, need: 1, hr: 215, ht: 3.2 },
  bat: { r: 21, speed: 128, hp: 0.42, need: 1, hr: 180, ht: 2.0 },
  big: { r: 64, speed: 36, hp: 4.4, need: 2, hr: 250, ht: 3.6 },
};
export const DRAIN = 1 / 48; // 滿電大約撐 48 秒
export const LOW = 0.2;
const RUNE_T = 1.1; // 兩個人以上：一起照住多久會打開
const RUNE_T_SOLO = 1.5;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

/**
 * @param lv    compileLevel() 的結果
 * @param team  這一局開始時的玩家 slot（封印要誰的光，從這裡分配）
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
    kid: { s: 0, x: 0, y: 0, dir: 1, hearts: KID.hearts, scared: 0, inv: 0, lit: false, walk: 0, stepPh: 0, wait: -1, waitT: 0, darkT: 0 },
    beams: {},
    ghosts: [],
    barriers: [],
    runes: [],
    events: [],
    spawnT: W.first,
    thunderT: rand(9, 15),
    nextId: 1,
    banished: 0,
    scares: 0,
    resistSeen: false,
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
      st: { dmg: 0, ban: 0, kid: 0, found: 0, seal: 0, charge: 0 },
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

  /* ---------------- 封印與符文 ---------------- */
  // 分配：每個封印要誰的光（輪流排，讓每個人都有事做）
  const order = team.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let cur = 0;
  lv.barriers.forEach((b, i) => {
    const need = team.length ? Math.min(b.need || 2, team.length) : 1;
    const req = [];
    for (let k = 0; k < need && order.length; k++) req.push(order[cur++ % order.length]);
    S.barriers.push({ i, s: b.s, x: b.x, y: b.y, sym: b.sym, open: false, openT: 0 });
    const rd = lv.runes[i];
    S.runes.push({ i, sym: b.sym, x: rd.x, y: rd.y, req, need, found: false, foundBy: -1, prog: 0, ok: false, done: false, on: [] });
  });

  const activeSlots = () =>
    beamList()
      .filter((b) => b.active)
      .map((b) => b.slot)
      .sort((a, b) => a - b);
  // 實際要誰的光：指定的人不在了，就找其他在線上的人補
  function effReq(r) {
    const act = activeSlots();
    const out = r.req.filter((s) => act.includes(s));
    const want = Math.min(r.need, act.length);
    for (const s of act) {
      if (out.length >= want) break;
      if (!out.includes(s)) out.push(s);
    }
    return out;
  }
  function stepRunes(dt) {
    for (const r of S.runes) {
      r.on = [];
      if (r.done) continue;
      for (const b of beamList()) {
        if (!b.on) continue;
        const d = dist(b.x, b.y, r.x, r.y);
        if (!r.found && d < b.r * 0.8) {
          r.found = true;
          r.foundBy = b.slot;
          b.st.found++;
          ev('found', { i: r.i, sym: r.sym, by: b.slot });
        }
        if (d < b.r * 0.72) r.on.push(b.slot);
      }
      const req = effReq(r);
      r.ok = r.found && req.length > 0 && req.every((s) => r.on.includes(s));
      const T = r.need <= 1 ? RUNE_T_SOLO : RUNE_T;
      if (r.ok) r.prog += dt / T;
      else r.prog = Math.max(0, r.prog - dt * 0.8);
      if (r.prog >= 1) {
        r.prog = 1;
        r.done = true;
        r.ok = false;
        for (const sl of req) if (S.beams[sl]) S.beams[sl].st.seal++;
        S.barriers[r.i].open = true;
        ev('open', { i: r.i, sym: r.sym, by: req, last: S.barriers.every((x) => x.open) });
      }
    }
    for (const b of S.barriers) if (b.open) b.openT += dt;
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
    K.lit = lit.length > 0;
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
    K.darkT = K.lit ? 0 : K.darkT + dt;
    const waiting = nb && K.s >= lim - 0.5 ? nb.i : -1;
    if (waiting !== K.wait) {
      K.wait = waiting;
      K.waitT = 0;
      if (waiting >= 0) ev('blocked', { i: waiting, sym: nb.sym });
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
  function spawnGhost(type, at, delay = 0) {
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
      haunt: 0, // 0 ~ 1：嚇人蓄力
      orbit: rnd() < 0.5 ? 1 : -1,
      cov: [],
      by: {},
    };
    S.ghosts.push(g);
    if (delay <= 0) ev('spawn', { type, x: g.x, y: g.y });
    return g;
  }
  function stepSpawn(dt) {
    if (S.done) return;
    S.spawnT -= dt;
    if (S.spawnT > 0) return;
    const prog = clamp(S.kid.s / lv.total, 0, 1);
    const n = clamp(S.teamN, 1, 4);
    S.spawnT = lerp(W.gap[0], W.gap[1], prog) * [1.35, 1.0, 0.86, 0.76][n - 1] * rand(0.8, 1.2);
    const maxA = W.max + [-1, 0, 1, 2][n - 1];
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
  function scare(g, i) {
    const K = S.kid;
    S.ghosts.splice(i, 1);
    K.hearts--;
    S.scares++;
    K.scared = 1.4;
    K.inv = 2.2;
    ev('scare', { x: g.x, y: g.y, hearts: K.hearts, type: g.type });
    if (K.hearts <= 0) {
      S.done = true;
      S.failed = true;
      ev('fail');
    }
  }
  function stepGhosts(dt) {
    const c = kidC();
    const K = S.kid;
    for (let i = S.ghosts.length - 1; i >= 0; i--) {
      const g = S.ghosts[i];
      const D = GHOST[g.type];
      const wasBorn = g.born > 0;
      g.born = Math.min(1, g.born + dt / 0.8);
      if (g.born <= 0) continue;
      if (!wasBorn && g.born > 0 && g.type === 'bat') ev('spawn', { type: g.type, x: g.x, y: g.y, quiet: true });
      g.t += dt;
      g.hurt = Math.max(0, g.hurt - dt);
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
        if (g.fade <= 0) S.ghosts.splice(i, 1);
        continue;
      }

      const cov = beamsOn(g.x, g.y, 0.9, g.r * 0.4);
      g.cov = cov;
      const need = S.teamN <= 1 ? 1 : D.need;
      g.frozen = false;
      g.resist = false;
      let spd = D.speed * (0.4 + 0.6 * g.born);
      if (cov.length) g.haunt = Math.max(0, g.haunt - dt * 1.2); // 被照到：蓄力退掉
      if (cov.length >= need) {
        const n = cov.length;
        const dmg = dt * n * (1 + 0.35 * (n - 1));
        g.hp -= dmg;
        g.hurt = 0.1;
        g.frozen = true;
        spd = 0;
        for (const sl of cov) {
          S.beams[sl].st.dmg += dmg / n;
          g.by[sl] = (g.by[sl] || 0) + dmg / n;
        }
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
        if (!S.resistSeen) {
          S.resistSeen = true;
          ev('resist', { need });
        }
      }

      let vx, vy;
      if (d > D.hr + 30) {
        // 還在遠處：飄向小孩
        const wob = g.type === 'bat' ? Math.sin(g.t * 7 + g.ph) * 0.9 : Math.sin(g.t * 1.7 + g.ph) * 0.5;
        vx = ux - uy * wob;
        vy = uy + ux * wob;
      } else {
        // 到了：躲在小孩附近的黑暗裡繞圈，沒被照到就蓄力
        const radial = clamp((d - D.hr) / 40, -1, 1);
        const wob = g.type === 'bat' ? Math.sin(g.t * 6 + g.ph) * 0.6 : 0;
        vx = -uy * g.orbit * 0.55 + ux * radial + -uy * wob;
        vy = ux * g.orbit * 0.55 + uy * radial + ux * wob;
        spd *= g.type === 'bat' ? 0.8 : 0.45;
        if (!cov.length && !S.done) {
          g.haunt = Math.min(K.inv > 0 ? 0.95 : 1, g.haunt + dt / D.ht);
          if (g.haunt >= 1) {
            scare(g, i);
            continue;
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
    stepRunes(dt);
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

  /* ---------------- 給手機的提示：現在哪個符文需要你 ---------------- */
  function needFor(slot) {
    for (const r of S.runes) {
      if (r.done || !effReq(r).includes(slot)) continue;
      if (r.found || S.kid.wait === r.i) return r;
    }
    return null;
  }

  /* ---------------- 電腦幫手：要照哪裡 ---------------- */
  // mem：每個電腦自己的記憶 { chg }；回傳 { x, y, charge }
  function botTarget(slot, mem, dt) {
    const b = S.beams[slot];
    const c = kidC();
    const K = S.kid;
    if (!b) return { x: c.x, y: c.y, charge: false };
    // 最近的威脅（別人已經照得住的小鬼就不管）
    let thr = null, best = 1e9;
    for (const g of S.ghosts) {
      if (g.born <= 0) continue;
      const d = dist(g.x, g.y, c.x, c.y);
      if (d > 560) continue;
      const others = (g.cov || []).filter((s) => s !== slot).length;
      const need = S.teamN <= 1 ? 1 : GHOST[g.type].need;
      if (others >= need && g.type !== 'big') continue;
      const score = d - g.haunt * 500 - (g.type === 'big' && others > 0 ? 160 : 0);
      if (score < best) {
        best = score;
        thr = g;
      }
    }
    // 充電：快沒電、附近也沒有危險
    if (mem.chg > 0) {
      mem.chg -= dt;
      return { x: c.x + K.dir * 60, y: c.y - 40, charge: true };
    }
    if (b.bat < 0.14 && !S.frozen && (!thr || best > 380)) {
      mem.chg = 2.2;
      return { x: c.x, y: c.y, charge: true };
    }
    // 封印要我的光（符文還沒被找到時，先讓真人找一下，小孩卡住 4 秒才去幫忙）
    let duty = null;
    if (!S.frozen) {
      for (const r of S.runes) {
        if (r.done || !effReq(r).includes(slot)) continue;
        if (r.found || (K.wait === r.i && K.waitT > 4)) {
          duty = r;
          break;
        }
      }
    }
    if (duty && (!thr || best > 300)) return { x: duty.x, y: duty.y, charge: false };
    if (thr) return { x: thr.x, y: thr.y, charge: false };
    if (duty) return { x: duty.x, y: duty.y, charge: false };
    const othersOnKid = beamsOn(c.x, c.y, 0.95, 14).filter((s) => s !== slot).length;
    if (!othersOnKid) return { x: c.x + K.dir * 30, y: c.y, charge: false };
    // 已經有人照著小孩：到前面探路（每台電腦站的位置不一樣，免得光圈疊在一起）
    const k = slot % 4;
    return { x: clamp(c.x + K.dir * (200 + k * 70), 60, VW - 60), y: clamp(c.y - 40 - k * 60, 60, VH - 60), charge: false };
  }

  function score() {
    return { cleared: S.cleared, stars: S.cleared ? S.kid.hearts : 0, hearts: S.kid.hearts, time: S.t, banished: S.banished };
  }

  for (const sl of team) addBeam(sl);
  placeKid();
  return { S, lv, step, setAim, charge, addBeam, removeBeam, illum, beamsOn, effReq, kidC, needFor, botTarget, score };
}
