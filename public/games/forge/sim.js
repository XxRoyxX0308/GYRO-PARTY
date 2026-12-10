/* 打鐵舖 — 規則（純邏輯，沒有畫面；可以在 Node 裡跑測試）
 *
 * 時間表由 chart.js 排好：倒數 → 每件作品（進爐 → 示範/照敲 × 幾火 → 淬火）→ 收工。
 * 判定：敲下去的時間跟音符比（扣掉手機延遲和每個人自己的校正），再看輕重對不對。
 * 品質：每個音符的得分平均，再加減淬火；漏敲、亂敲、太大力會讓作品出現裂痕，裂到 100% 就碎了。
 * 練習模式（大廳）：沒有時間表，只有固定的拍子，敲下去顯示早/晚，順便校正延遲。
 */
import { compileLevel, parsePattern, assignNotes, ITEMS } from './chart.js';

export const LAT = 0.05; // 手機訊息的延遲補償（秒）
export const WIN_P = 0.075; // 完美
export const WIN_G = 0.15; // 不錯
export const WIN_B = 0.22; // 差一點（有敲到，但不準）
export const QWIN_P = 0.2; // 淬火：完美
export const QWIN = 0.45; // 淬火：有插到
export const CREDIT = { p: 1, g: 0.8, b: 0.35, m: 0 };
export const GRADES = [
  { g: 'S', min: 0.93, mult: 1.5 },
  { g: 'A', min: 0.82, mult: 1.25 },
  { g: 'B', min: 0.68, mult: 1 },
  { g: 'C', min: 0.5, mult: 0.7 },
  { g: 'D', min: 0, mult: 0.4 },
];
const ASSIGN_AHEAD = 0.35; // 提早分好音符，主畫面才能提早排好師傅的敲擊聲
const RESOLVE_AFTER = WIN_B + 0.2; // 音符過了多久還沒敲＝沒敲到
const CAL_MIN = -0.06;
const CAL_MAX = 0.12;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const gradeOf = (q) => GRADES.find((x) => q >= x.min - 1e-9) || GRADES[GRADES.length - 1];
function gauss(rnd) {
  return (rnd() + rnd() + rnd() - 1.5) / 1.5; // 約 N(0, 0.33)
}

/**
 * @param def    LEVELS 裡的一關
 * @param crew   [{ slot, bot, cal }]
 * @param opt    { practice: 大廳練習, lead: 開始前空幾秒, rnd }
 */
export function createSim(def, crew, opt = {}) {
  const practice = !!opt.practice;
  const rnd = opt.rnd || Math.random;
  const comp = compileLevel(def);
  const S = {
    def,
    practice,
    clock: -(opt.lead || 0),
    bars: practice ? [] : comp.bars.map((b) => ({ ...b })),
    bi: -1, // 目前在第幾小節
    nbBar: 0, // 下一拍在哪一小節的第幾拍
    nbK: 0,
    bpm: def.bpm,
    target: comp.target,
    crew: {},
    items: practice
      ? []
      : def.items.map((it, i) => ({ i, id: it.it, who: it.who, P: it.pats.length, bpm: it.bpm || def.bpm, sum: 0, n: 0, crack: 0, broken: false, done: false, grade: '', coins: 0, quality: 0, phDone: 0, qs: 0 })),
    phrases: [],
    phN: 0,
    quench: null,
    coins: 0,
    combo: 0,
    maxCombo: 0,
    done: false,
    events: [],
    pBeat: 60 / def.bpm, // 練習的拍子
    pN: 0,
  };

  /* ---------------- 隊員 ---------------- */
  function addCrew(c) {
    if (S.crew[c.slot]) return;
    S.crew[c.slot] = {
      slot: c.slot,
      bot: !!c.bot,
      active: true,
      cal: clamp(+c.cal || 0, CAL_MIN, CAL_MAX), // 這個人自己的延遲校正（自動學）
      lastHit: -9,
      q: [], // 電腦：排好的動作
      st: { n: 0, p: 0, g: 0, b: 0, m: 0, w: 0, s: 0, x: 0, hv: 0, hvN: 0, dk: 0, dkN: 0 },
    };
  }
  for (const c of crew) addCrew(c);
  const activeSlots = () =>
    Object.values(S.crew)
      .filter((c) => c.active)
      .map((c) => c.slot)
      .sort((a, b) => a - b);

  /* ---------------- 時間表 ---------------- */
  function enterBar(i) {
    const b = S.bars[i];
    S.bpm = b.bpm;
    if (b.k === 'quench') {
      const item = S.items[b.item];
      if (item && !item.broken && !item.done) {
        S.quench = { item: b.item, tq: b.t0 + b.dur * 0.75, owners: activeSlots(), res: {}, done: false };
        for (const s of S.quench.owners) {
          const c = S.crew[s];
          c.st.dkN++;
          if (c.bot && rnd() > 0.05) c.q.push({ t: S.quench.tq + gauss(rnd) * 0.12, k: 'dunk' });
        }
      }
    }
    S.events.push({ k: 'bar', i, bk: b.k, item: b.item, ph: b.ph, t0: b.t0, dur: b.dur, blind: !!b.blind });
  }

  // 一火：師傅示範的小節 + 大家照敲的小節，共用同一組音符
  function assignPhrase(cb) {
    const idx = S.bars.indexOf(cb);
    const rb = S.bars[idx + 1] && S.bars[idx + 1].k === 'resp' ? S.bars[idx + 1] : null;
    const item = S.items[cb.item];
    const beat = cb.dur / 4;
    const notes = assignNotes(parsePattern(cb.pat), activeSlots(), beat, S.phN);
    const ph = {
      id: S.phN++,
      item: cb.item,
      ph: cb.ph,
      callT0: cb.t0,
      respT0: rb ? rb.t0 : cb.t0 + cb.dur,
      beat,
      blind: !!(rb && rb.blind),
      notes: [],
      extras: [],
      cancel: false,
      closed: false,
      total: 0,
      dmg: 0,
    };
    notes.forEach((nt, k) => {
      ph.notes.push({ id: k, pos: nt.pos, h: nt.h, all: nt.all, owners: nt.owners, tc: ph.callT0 + nt.pos * beat, tr: ph.respT0 + nt.pos * beat, res: {} });
      ph.total += nt.owners.length;
    });
    // 漏掉大約 4 成的音符，作品就會碎
    ph.dmg = 100 / Math.max(4, 0.4 * Math.max(1, ph.total) * item.P);
    cb.phrase = ph;
    if (rb) rb.phrase = ph;
    S.phrases.push(ph);
    while (S.phrases.length > 4 && S.phrases[0].closed) S.phrases.shift();
    for (const nt of ph.notes) {
      for (const s of nt.owners) {
        const c = S.crew[s];
        if (c && c.bot) queueBot(c, nt, ph.item);
      }
    }
    S.events.push({ k: 'assign', ph });
  }

  function retimeFrom(i) {
    let t = S.bars[i - 1].t0 + S.bars[i - 1].dur;
    for (let k = i; k < S.bars.length; k++) {
      S.bars[k].t0 = t;
      t += S.bars[k].dur;
    }
  }

  /* ---------------- 作品 ---------------- */
  function breakCombo() {
    if (S.combo >= 5) S.events.push({ k: 'comboBreak', n: S.combo });
    S.combo = 0;
  }
  function addCrack(item, v) {
    if (!item || item.broken || item.done) return;
    item.crack = Math.min(100, item.crack + v);
    if (item.crack >= 100) breakItem(item);
  }
  // 碎了：這件剩下的小節拿掉，換成一小節「客人氣走了」，接著下一件
  function breakItem(item) {
    item.broken = true;
    item.done = true;
    item.grade = 'X';
    item.coins = 0;
    item.quality = 0;
    for (const ph of S.phrases) if (ph.item === item.i) ph.cancel = true;
    if (S.quench && S.quench.item === item.i) S.quench = null;
    const cur = S.bars[S.bi];
    const head = S.bars.slice(0, S.bi + 1);
    const tail = S.bars.slice(S.bi + 1).filter((b) => b.item !== item.i);
    S.bars = head.concat([{ k: 'broke', item: item.i, bpm: cur.bpm, dur: cur.dur, t0: 0 }], tail);
    retimeFrom(S.bi + 1);
    for (const c of Object.values(S.crew)) c.q = c.q.filter((e) => e.k !== 'hit' || e.item !== item.i);
    S.events.push({ k: 'break', i: item.i });
  }
  function finalizeItem(item) {
    if (item.done) return;
    let q = item.n ? item.sum / item.n : 0;
    q = clamp(q + 0.06 * item.qs - 0.03, 0, 1);
    const gr = gradeOf(q);
    item.quality = q;
    item.grade = gr.g;
    item.coins = Math.round((ITEMS[item.id].price * gr.mult) / 10) * 10;
    item.done = true;
    S.coins += item.coins;
    S.events.push({ k: 'item', i: item.i, grade: item.grade, coins: item.coins, quality: q, qs: item.qs });
  }

  /* ---------------- 判定 ---------------- */
  function checkClose(ph) {
    if (ph.closed) return;
    if (!ph.notes.every((nt) => nt.owners.every((s) => nt.res[s]))) return;
    ph.closed = true;
    if (ph.cancel) return;
    const item = S.items[ph.item];
    item.phDone++;
    const rs = [];
    for (const nt of ph.notes) for (const s of nt.owners) if (nt.res[s].q !== 'skip') rs.push(nt.res[s]);
    const clean = rs.length > 0 && rs.every((r) => (r.q === 'p' || r.q === 'g') && r.f !== 'w') && !ph.extras.length;
    S.events.push({ k: 'phrase', ph: ph.id, item: ph.item, clean });
  }
  function judge(c, ph, nt, ts, heavy) {
    const off = ts - nt.tr;
    const a = Math.abs(off);
    const q = a <= WIN_P ? 'p' : a <= WIN_G ? 'g' : 'b';
    const f = nt.h && !heavy ? 'w' : !nt.h && heavy ? 's' : '';
    nt.res[c.slot] = { q, f, off };
    const item = S.items[ph.item];
    item.sum += CREDIT[q] * (f === 'w' ? 0.5 : f === 's' ? 0.85 : 1); // 重擊用輕的：力道不夠；輕敲用重的：會敲壞一點
    item.n++;
    c.st.n++;
    c.st[q]++;
    if (f) c.st[f]++;
    if (nt.h) {
      c.st.hvN++;
      if (heavy) c.st.hv++;
    }
    if (q !== 'b') {
      S.combo++;
      S.maxCombo = Math.max(S.maxCombo, S.combo);
      if (!c.bot) c.cal = clamp(c.cal + off * 0.12, CAL_MIN, CAL_MAX);
    } else breakCombo();
    S.events.push({ k: 'judge', slot: c.slot, ph: ph.id, note: nt.id, q, f, off, combo: S.combo, h: nt.h });
    if (f === 's') addCrack(item, ph.dmg * 0.35);
    checkClose(ph);
    return q;
  }
  function miss(ph, nt, s) {
    const c = S.crew[s];
    nt.res[s] = { q: 'm', f: '', off: 0 };
    const item = S.items[ph.item];
    item.n++;
    c.st.n++;
    c.st.m++;
    if (nt.h) c.st.hvN++;
    breakCombo();
    S.events.push({ k: 'judge', slot: s, ph: ph.id, note: nt.id, q: 'm', f: '', off: 0, combo: 0, h: nt.h });
    addCrack(item, ph.dmg);
  }
  function resolveNotes() {
    for (const ph of S.phrases) {
      if (ph.closed) continue;
      for (const nt of ph.notes) {
        if (S.clock < nt.tr + RESOLVE_AFTER) continue;
        for (const s of nt.owners) {
          if (nt.res[s]) continue;
          const c = S.crew[s];
          if (ph.cancel || !c || !c.active) nt.res[s] = { q: 'skip' };
          else miss(ph, nt, s);
        }
      }
      checkClose(ph);
    }
  }
  function resolveQuench() {
    const q = S.quench;
    if (!q || q.done || S.clock < q.tq + QWIN + 0.2) return;
    q.done = true;
    S.quench = null;
    const item = S.items[q.item];
    const own = q.owners.filter((s) => S.crew[s] && S.crew[s].active);
    let sc = 0;
    for (const s of own) {
      sc += q.res[s] === 'p' ? 1 : q.res[s] === 'g' ? 0.6 : 0;
      if (!q.res[s]) S.events.push({ k: 'dunk', slot: s, q: 'm' });
    }
    item.qs = own.length ? sc / own.length : 1;
    S.events.push({ k: 'quench', i: item.i, score: item.qs });
    finalizeItem(item);
  }

  /** 敲一下：s ≥ 1 算重擊；lat 是手機延遲補償 */
  function strike(slot, s, lat = 0) {
    const c = S.crew[slot];
    if (!c) return null;
    const ts = S.clock - lat - c.cal;
    if (ts - c.lastHit < 0.12) return null; // 同一下抖了兩次
    c.lastHit = ts;
    const heavy = s >= 1;
    S.events.push({ k: 'strike', slot, heavy, s });
    if (practice) {
      const bt = Math.round(ts / S.pBeat) * S.pBeat;
      const off = ts - bt;
      const a = Math.abs(off);
      const q = a <= WIN_P ? 'p' : a <= WIN_G ? 'g' : 'b';
      if (a <= WIN_G && !c.bot) c.cal = clamp(c.cal + off * 0.12, CAL_MIN, CAL_MAX);
      S.events.push({ k: 'pjudge', slot, q, off, heavy });
      return q;
    }
    let best = null;
    let bph = null;
    let bd = 1e9;
    for (const ph of S.phrases) {
      if (ph.cancel || ph.closed) continue;
      for (const nt of ph.notes) {
        if (nt.res[slot] || !nt.owners.includes(slot)) continue;
        const d = Math.abs(ts - nt.tr);
        if (d <= WIN_B && d < bd) {
          bd = d;
          best = nt;
          bph = ph;
        }
      }
    }
    if (best) return judge(c, bph, best, ts, heavy);
    // 沒有你的音符：示範的時候搶拍、或亂敲
    const b = S.bars[S.bi];
    if (b && (b.k === 'call' || b.k === 'resp') && b.phrase && !b.phrase.cancel) {
      const ph = b.phrase;
      ph.extras.push({ slot, t: ts, call: b.k === 'call' });
      c.st.x++;
      breakCombo();
      S.events.push({ k: 'extra', slot, call: b.k === 'call' });
      addCrack(S.items[ph.item], ph.dmg * 0.5);
      return 'x';
    }
    return null;
  }

  /** 淬火：手機往下插 */
  function dunk(slot, lat = 0) {
    const c = S.crew[slot];
    const q = S.quench;
    if (!c || !q || q.done || q.res[slot] || !q.owners.includes(slot)) return null;
    const ts = S.clock - lat - c.cal;
    const off = ts - q.tq;
    if (Math.abs(off) > QWIN) {
      if (off < 0) S.events.push({ k: 'dunk', slot, q: 'e' }); // 太早：可以再插一次
      return null;
    }
    const r = Math.abs(off) <= QWIN_P ? 'p' : 'g';
    q.res[slot] = r;
    c.st.dk++;
    S.events.push({ k: 'dunk', slot, q: r, off });
    return r;
  }

  /* ---------------- 電腦 ---------------- */
  function queueBot(c, nt, item) {
    if (rnd() < 0.04) return; // 偶爾漏一下
    const j = gauss(rnd) * 0.09 + (rnd() < 0.05 ? 0.13 : 0);
    const heavy = nt.h ? rnd() > 0.06 : rnd() < 0.04;
    c.q.push({ t: nt.tr + j, k: 'hit', s: heavy ? 1.3 : 0.6, item });
    c.q.sort((a, b) => a.t - b.t);
  }
  function stepBots() {
    for (const c of Object.values(S.crew)) {
      if (!c.bot || !c.active) continue;
      while (c.q.length && S.clock >= c.q[0].t) {
        const e = c.q.shift();
        if (e.k === 'hit') strike(c.slot, e.s, 0);
        else dunk(c.slot, 0);
      }
    }
  }

  /* ---------------- 主迴圈 ---------------- */
  function step(dt) {
    const prev = S.clock;
    S.clock += dt;
    if (practice) {
      while (S.clock >= S.pN * S.pBeat) {
        S.events.push({ k: 'beat', bk: 'practice', n: S.pN % 4, t: S.pN * S.pBeat });
        S.pN++;
      }
      return;
    }
    while (S.bi + 1 < S.bars.length && S.clock >= S.bars[S.bi + 1].t0) {
      S.bi++;
      enterBar(S.bi);
    }
    const cb = S.bars[S.bi];
    if (cb && cb.k === 'call' && !cb.phrase && !S.items[cb.item].broken) assignPhrase(cb);
    const nb = S.bars[S.bi + 1];
    if (nb && nb.k === 'call' && !nb.phrase && S.clock >= nb.t0 - ASSIGN_AHEAD && !S.items[nb.item].broken) assignPhrase(nb);
    // 拍子
    for (;;) {
      const b = S.bars[S.nbBar];
      if (!b) break;
      const t = b.t0 + (S.nbK * b.dur) / 4;
      if (S.clock < t) break;
      S.events.push({ k: 'beat', bk: b.k, n: S.nbK, bar: S.nbBar, t });
      if (++S.nbK >= 4) {
        S.nbK = 0;
        S.nbBar++;
      }
    }
    // 師傅示範
    for (const ph of S.phrases) {
      if (ph.cancel) continue;
      for (const nt of ph.notes) if (nt.tc > prev && nt.tc <= S.clock) S.events.push({ k: 'tap', ph: ph.id, note: nt.id, h: nt.h, all: nt.all, owners: nt.owners });
    }
    stepBots();
    resolveNotes();
    resolveQuench();
    const last = S.bars[S.bars.length - 1];
    if (!S.done && last && S.clock >= last.t0 + last.dur) {
      for (const it of S.items) finalizeItem(it);
      S.done = true;
      S.events.push({ k: 'end' });
    }
  }

  // 接下來這段時間會發生的事（主畫面拿去提早排音效）
  function upcoming(t0, t1) {
    const out = [];
    if (practice) {
      const st = S.pBeat / 2;
      for (let k = Math.max(0, Math.ceil(t0 / st - 1e-9)); k * st < t1; k++) out.push({ t: k * st, k: 'step', s: k % 8, bk: 'practice', bar: Math.floor(k / 8), bpm: def.bpm });
      return out;
    }
    for (let i = Math.max(0, S.bi); i < S.bars.length; i++) {
      const b = S.bars[i];
      if (b.t0 >= t1) break;
      if (b.t0 + b.dur <= t0) continue;
      for (let s = 0; s < 8; s++) {
        const t = b.t0 + (s * b.dur) / 8;
        if (t >= t0 && t < t1) out.push({ t, k: 'step', s, bk: b.k, bar: i, bpm: b.bpm, item: b.item });
      }
      if (b.k === 'call' && b.phrase && !b.phrase.cancel) {
        for (const nt of b.phrase.notes) if (nt.tc >= t0 && nt.tc < t1) out.push({ t: nt.tc, k: 'tap', h: nt.h, all: nt.all });
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }

  function result() {
    const cleared = S.coins >= S.target;
    const broken = S.items.filter((i) => i.broken).length;
    const avg = S.items.length ? S.items.reduce((a, i) => a + (i.done && !i.broken ? i.quality : 0), 0) / S.items.length : 0;
    const stars = cleared ? 1 + (broken === 0 ? 1 : 0) + (avg >= GRADES[1].min ? 1 : 0) : 0;
    return { cleared, stars, coins: S.coins, target: S.target, broken, avg };
  }

  // 現在這件作品做到哪裡（0～1，畫面用）
  function progress() {
    const b = S.bars[S.bi];
    if (!b || b.item == null) return { item: -1, p: 0 };
    const item = S.items[b.item];
    if (!item) return { item: -1, p: 0 };
    if (b.k === 'quench' || item.done) return { item: b.item, p: 1 };
    let p = 0;
    if (b.k === 'resp') p = (b.ph + clamp((S.clock - b.t0) / b.dur, 0, 1)) / item.P;
    else if (b.k === 'call') p = b.ph / item.P;
    return { item: b.item, p };
  }

  return {
    S,
    step,
    strike,
    dunk,
    upcoming,
    result,
    progress,
    activeSlots,
    addCrew: (c) => addCrew(c),
    removeCrew: (slot) => {
      delete S.crew[slot];
    },
    setActive: (slot, on) => {
      if (S.crew[slot]) S.crew[slot].active = !!on;
    },
    bar: () => S.bars[S.bi] || null,
  };
}
