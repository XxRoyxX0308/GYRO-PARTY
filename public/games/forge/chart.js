/* 打鐵舖 — 關卡、作品、節奏型（純資料 + 編譯；node 也能跑）
 *
 * 一關＝一天的生意：客人一個一個來訂貨，每件作品要打好幾「火」。
 * 每一火＝師傅先敲一小節示範（call），下一小節換大家照著敲回去（response）。
 * 節奏型用 8 格字串表示一小節（每格是八分音符）：
 *   .  休息
 *   x  輕敲（小鎚）
 *   X  重擊（大鎚）
 *   *  大家一起重擊（齊打）
 */

export const MIN_GAP = 0.4; // 同一個人兩下之間至少要隔幾秒（手機揮一下再舉起來需要時間）

// 作品：價錢（完成品的基本價）、圖示（DOM 用）
export const ITEMS = {
  shoe: { price: 120, icon: '🐴' },
  hoe: { price: 150, icon: '🌱' },
  knife: { price: 180, icon: '🔪' },
  sickle: { price: 160, icon: '🌾' },
  axe: { price: 220, icon: '🪓' },
  pick: { price: 220, icon: '⛏️' },
  spear: { price: 260, icon: '🔱' },
  sword: { price: 320, icon: '🗡️' },
  great: { price: 800, icon: '⚔️' },
};

// 客人的樣子（art.js 畫帽子、衣服）
export const CUSTOMERS = ['farmer', 'cook', 'hunter', 'miner', 'knight', 'lady', 'hero'];

export const LEVELS = [
  {
    id: 'village',
    icon: '🏡',
    bpm: 84,
    sky: 'morning',
    key: 110, // 低音的根音（Hz）
    items: [
      { it: 'shoe', who: 'farmer', pats: ['x.x.x.x.', 'x.x.X...'] },
      { it: 'hoe', who: 'farmer', pats: ['X...x.x.', 'x.x.x.X.'] },
      { it: 'knife', who: 'cook', pats: ['x.x.X...', 'x...x.X.', 'x.x.x.X.'] },
      { it: 'shoe', who: 'hunter', pats: ['x.X.x.X.', 'X.x.x.x.'] },
    ],
  },
  {
    id: 'market',
    icon: '🧺',
    bpm: 92,
    sky: 'noon',
    key: 98,
    items: [
      { it: 'knife', who: 'cook', pats: ['x.xxX...', 'x.x.xxX.'] },
      { it: 'sickle', who: 'farmer', pats: ['X.x.xx..', 'xx.xX...', 'x.xxx.X.'] },
      { it: 'axe', who: 'hunter', pats: ['X..xX...', 'xx.xxx..', 'X.xx.xX.'] },
      { it: 'pick', who: 'miner', pats: ['x.xxX.x.', 'X.x.xxX.', 'xx.x.xX.'] },
      { it: 'hoe', who: 'farmer', pats: ['xxx.X...', 'x.xxX.X.'] },
    ],
  },
  {
    id: 'knights',
    icon: '🛡️',
    bpm: 100,
    sky: 'dusk',
    key: 116.54,
    items: [
      { it: 'spear', who: 'knight', pats: ['x.xx*...', '.xx.xX..', 'xx.x*...'] },
      { it: 'sword', who: 'knight', pats: ['*.x.xxX.', 'x.xx.x*.', '.x.xxxX.', 'xx.xX.*.'] },
      { it: 'axe', who: 'hunter', pats: ['X.xxX.x.', 'xx.x*...', 'x.xx.xX.'] },
      { it: 'sword', who: 'lady', pats: ['x.x.xxX.', '.xx.x*..', 'xxx.X.*.', '*.xx.xX.'] },
    ],
  },
  {
    id: 'dragon',
    icon: '🐉',
    bpm: 108,
    sky: 'night',
    key: 82.41,
    items: [
      { it: 'pick', who: 'miner', pats: ['xx.xX.x.', 'x.xx.xX.', '.xxx*...'] },
      { it: 'spear', who: 'hunter', pats: ['x.xx.x*.', 'xx.xx.X.', 'X.xxx.*.'] },
      { it: 'sword', who: 'knight', pats: ['*.xx.xX.', '.x.xx.*.', 'xx.xX.x.', 'x.xxx.X*'] },
      // 最後一件：屠龍大劍，節奏變快；第 4、6 火師傅只示範、不給看（要記住）
      { it: 'great', who: 'hero', bpm: 116, blind: [3, 5], pats: ['x.x.xxX.', 'xx.xx.*.', '*.x.xxX.', 'x.xx.x*.', '.xx.xxX.', 'xxx.X.*.'] },
    ],
  },
];
export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

// 一天的營業額目標：全部打成「良」左右（基本價的 95%）
export function targetOf(def) {
  const sum = def.items.reduce((a, it) => a + ITEMS[it.it].price, 0);
  return Math.round((sum * 0.95) / 10) * 10;
}

export function parsePattern(p) {
  const out = [];
  for (let i = 0; i < 8; i++) {
    const ch = p[i];
    if (ch === 'x' || ch === 'X' || ch === '*') out.push({ pos: i / 2, h: ch !== 'x', all: ch === '*' });
  }
  return out;
}

/**
 * 把一小節的音符分給玩家：輪流（最久沒敲的人先），同一個人兩下要隔 MIN_GAP 秒，
 * 來不及的音符就拿掉（一個人玩時，連續的八分音符會變成隔一個）。
 * 「齊打」由當下有空的人一起敲。
 * @returns [{ pos, h, all, owners: [slot] }]
 */
export function assignNotes(raw, slots, beatDur, rot = 0) {
  const n = slots.length;
  if (!n) return [];
  const order = slots.map((s, i) => slots[(i + rot) % n]);
  const last = {};
  for (const s of order) last[s] = -1e9;
  const out = [];
  for (const nt of raw) {
    const t = nt.pos * beatDur;
    const free = order.filter((s) => t - last[s] >= MIN_GAP - 1e-6);
    if (!free.length) continue;
    let owners;
    if (nt.all) owners = free.slice();
    else {
      // 3 人以上：重擊由兩個人一起敲（大傢伙要兩把大鎚）
      const k = nt.h && n >= 3 ? 2 : 1;
      owners = free
        .slice()
        .sort((a, b) => last[a] - last[b] || order.indexOf(a) - order.indexOf(b))
        .slice(0, k);
    }
    for (const s of owners) last[s] = t;
    out.push({ pos: nt.pos, h: nt.h || nt.all, all: nt.all && owners.length > 1, owners });
  }
  return out;
}

/**
 * 把關卡排成一小節一小節的時間表
 *   count  倒數（4 拍）
 *   intro  作品從爐子拿出來、客人來訂貨
 *   call   師傅示範
 *   resp   大家照著敲
 *   quench 淬火（3、2、1、淬火！最後一拍把作品插進水裡）
 *   outro  最後一件交貨
 */
export function compileLevel(def) {
  const bars = [];
  let t = 0;
  const push = (b, bpm) => {
    const dur = 240 / bpm;
    bars.push({ ...b, t0: t, dur, bpm });
    t += dur;
  };
  push({ k: 'count' }, def.bpm);
  def.items.forEach((it, i) => {
    const bpm = it.bpm || def.bpm;
    push({ k: 'intro', item: i }, bpm);
    it.pats.forEach((p, j) => {
      push({ k: 'call', item: i, ph: j, pat: p }, bpm);
      push({ k: 'resp', item: i, ph: j, pat: p, blind: !!(it.blind && it.blind.includes(j)) }, bpm);
    });
    push({ k: 'quench', item: i }, bpm);
  });
  push({ k: 'outro' }, def.items.length ? def.items[def.items.length - 1].bpm || def.bpm : def.bpm);
  return { def, bars, len: t, target: targetOf(def) };
}
