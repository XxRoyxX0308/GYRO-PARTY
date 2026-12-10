/*
 * 搬家大作戰 — 關卡資料與路徑編譯（純數學，node 也能跑）
 *
 * 一個關卡是一串「路段」(pieces)，木板沿著路段的中心線前進：
 *   len    長度（公尺）
 *   th     場景主題：home 客廳 / stairs 樓梯間 / street 街道 / truck 卡車
 *   rise   這段總共升高多少（負的＝往下），stairs: true 會畫成一階一階
 *   turn   這段總共轉幾度（正的＝左轉）
 *   cant   側向坡度（正的＝左邊比較高）
 *   f      這段上的機關（at＝從這段開頭算起幾公尺）
 *     beam  { clear, skin }        頭頂上的橫樑／門框：離地 clear 公尺，太高的東西會被撞掉
 *     door  { clear }              門框（同 beam，畫成門）
 *     rail  { len, h, skin }       地上的障礙：木板底部要高過 h 才過得去
 *     vac   { period, skin }       掃地機器人／小狗：會從路上橫越，踩到會絆倒
 *     bumpy { len }                碎石路：走越快越顛
 */

export const LEVELS = [
  {
    id: 'home',
    icon: '🛋️',
    par: 55,
    cargo: [
      { k: 'box', u: 0.62, v: 0.3 },
      { k: 'box', u: 0.62, v: -0.3 },
      { k: 'ball', u: 0.02, v: 0 },
      { k: 'plant', u: -0.6, v: 0.3 },
      { k: 'lamp', u: -0.6, v: -0.3 },
    ],
    pieces: [
      { len: 5, th: 'home' },
      { len: 5, th: 'home', f: [{ k: 'rail', at: 2.6, len: 0.5, h: 1.18, skin: 'toys' }] },
      { len: 3.2, th: 'home', turn: -90 },
      { len: 6, th: 'home', f: [{ k: 'vac', at: 3, period: 5.5, skin: 'vac' }] },
      { len: 5, th: 'home', f: [{ k: 'door', at: 2.5, clear: 1.72 }] },
      { len: 3.2, th: 'home', turn: 90 },
      { len: 6, th: 'home', f: [{ k: 'beam', at: 3, clear: 1.62, skin: 'shelf' }] },
      { len: 5, th: 'home' },
    ],
  },
  {
    id: 'stairs',
    icon: '🪜',
    par: 65,
    cargo: [
      { k: 'box', u: 0.62, v: 0.3 },
      { k: 'plates', u: 0.62, v: -0.3 },
      { k: 'ball', u: 0.02, v: 0 },
      { k: 'fish', u: -0.6, v: 0.3 },
      { k: 'vase', u: -0.6, v: -0.3 },
    ],
    pieces: [
      { len: 4, th: 'stairs' },
      { len: 6, th: 'stairs', rise: -1.8, stairs: true },
      { len: 2.4, th: 'stairs' },
      { len: 2.4, th: 'stairs', turn: 90 },
      { len: 1.4, th: 'stairs' },
      { len: 2.4, th: 'stairs', turn: 90 },
      { len: 6, th: 'stairs', rise: -1.8, stairs: true },
      { len: 4.5, th: 'stairs', f: [{ k: 'beam', at: 3, clear: 1.3, skin: 'pipe' }] },
      { len: 3.6, th: 'stairs', rise: 0.9, stairs: true },
      { len: 5, th: 'stairs', f: [{ k: 'vac', at: 2.5, period: 4.8, skin: 'vac' }] },
      { len: 4, th: 'stairs', f: [{ k: 'door', at: 2, clear: 2.0 }] },
    ],
  },
  {
    id: 'truck',
    icon: '🚚',
    par: 60,
    cargo: [
      { k: 'heavy', u: 0.62, v: 0.3 },
      { k: 'box', u: 0.62, v: -0.3 },
      { k: 'cat', u: 0.02, v: 0 },
      { k: 'ball', u: -0.6, v: 0.3 },
      { k: 'plant', u: -0.6, v: -0.3 },
    ],
    pieces: [
      { len: 4, th: 'street' },
      { len: 0.5, th: 'street', rise: -0.16, stairs: true },
      { len: 6, th: 'street', f: [{ k: 'bumpy', at: 0.5, len: 5 }] },
      { len: 5, th: 'street', cant: 0.22 },
      { len: 5, th: 'street', f: [{ k: 'vac', at: 2.5, period: 4.2, skin: 'dog' }] },
      { len: 3.2, th: 'street', turn: 90 },
      { len: 5, th: 'street', f: [{ k: 'rail', at: 2.5, len: 0.4, h: 1.22, skin: 'barrier' }] },
      { len: 3, th: 'street', f: [{ k: 'beam', at: 1.5, clear: 1.75, skin: 'awning' }] },
      { len: 3.4, th: 'truck', rise: 0.95 },
      { len: 4.5, th: 'truck', f: [{ k: 'door', at: 0.3, clear: 1.8, skin: 'truck' }] },
    ],
  },
];

// 全程：三關接在一起，一次搬完
// 樓梯間的迴轉改成 S 形（左轉再右轉），不然路線會折回來，跑到客廳底下
const stairsAll = LEVELS[1].pieces.map((p) => ({ ...p }));
stairsAll.filter((p) => p.turn)[1].turn = -90;
LEVELS.push({
  id: 'all',
  icon: '🏠',
  par: 170,
  cargo: [
    { k: 'box', u: 0.75, v: 0.35 },
    { k: 'plates', u: 0.75, v: -0.35 },
    { k: 'ball', u: 0.15, v: 0 },
    { k: 'fish', u: -0.25, v: 0.38 },
    { k: 'cat', u: -0.25, v: -0.38 },
    { k: 'box', u: -0.8, v: 0.35 },
    { k: 'plant', u: -0.8, v: -0.35 },
  ],
  pieces: [...LEVELS[0].pieces, ...stairsAll, ...LEVELS[2].pieces],
});

export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

// 各主題的走道半寬（牆在這裡）
export const HALF_W = { home: 1.6, stairs: 1.6, street: 2.0, truck: 1.22 };

const D2R = Math.PI / 180;
const SAMPLE = 0.05;

/*
 * 編譯：把路段變成可以查詢的路徑
 *   at(s)      → { x, z, th, g, cant, kappa, piece }
 *   gLin(s)    平滑的地面高度（物理用）
 *   gStep(s)   一階一階的地面高度（畫面、腳步用）
 */
export function compileLevel(def) {
  const pieces = [];
  let s = 0, y = 0, th = 0;
  for (const p of def.pieces) {
    const len = Math.max(0.1, p.len);
    const q = {
      s0: s,
      s1: s + len,
      len,
      th: p.th || 'home',
      y0: y,
      rise: p.rise || 0,
      stairs: !!p.stairs,
      turn: (p.turn || 0) * D2R,
      kappa: ((p.turn || 0) * D2R) / len,
      cant: p.cant || 0,
      h0: th,
      feats: [],
    };
    q.steps = q.stairs ? Math.max(1, Math.round(len / 0.4)) : 0;
    for (const f of p.f || []) q.feats.push({ ...f, s: s + (f.at || 0), piece: q });
    pieces.push(q);
    s += len;
    y += q.rise;
    th += q.turn;
  }
  const total = s;
  const feats = pieces.flatMap((p) => p.feats).sort((a, b) => a.s - b.s);

  // 取樣：位置、方向、側坡（側坡做平滑，路段交界不會突然一跳）
  const n = Math.ceil(total / SAMPLE) + 1;
  const X = new Float64Array(n), Z = new Float64Array(n), TH = new Float64Array(n), CR = new Float64Array(n), CANT = new Float64Array(n);
  let x = 0, z = 0, pi = 0;
  for (let i = 0; i < n; i++) {
    const si = Math.min(total, i * SAMPLE);
    while (pi < pieces.length - 1 && si > pieces[pi].s1) pi++;
    const P = pieces[pi];
    const h = P.h0 + P.kappa * (si - P.s0);
    if (i > 0) {
      const hm = (TH[i - 1] + h) / 2;
      x += Math.cos(hm) * SAMPLE;
      z -= Math.sin(hm) * SAMPLE;
    }
    X[i] = x;
    Z[i] = z;
    TH[i] = h;
    CR[i] = P.cant;
  }
  const win = Math.round(0.8 / SAMPLE);
  for (let i = 0; i < n; i++) {
    let sum = 0, c = 0;
    for (let k = i - win; k <= i + win; k++) {
      sum += CR[Math.max(0, Math.min(n - 1, k))];
      c++;
    }
    CANT[i] = sum / c;
  }

  function pieceAt(s) {
    if (s <= 0) return pieces[0];
    if (s >= total) return pieces[pieces.length - 1];
    let lo = 0, hi = pieces.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pieces[mid].s1 < s) lo = mid + 1;
      else hi = mid;
    }
    return pieces[lo];
  }
  function gLin(s) {
    if (s <= 0) return pieces[0].y0;
    const last = pieces[pieces.length - 1];
    if (s >= total) return last.y0 + last.rise;
    const P = pieceAt(s);
    return P.y0 + (P.rise * (s - P.s0)) / P.len;
  }
  function gStep(s) {
    const P = pieceAt(s);
    if (!P.stairs || s < P.s0 || s > P.s1) return gLin(s);
    const k = Math.min(P.steps - 1, Math.floor(((s - P.s0) / P.len) * P.steps));
    return P.y0 + (P.rise * (P.rise > 0 ? k + 1 : k)) / P.steps;
  }
  function samp(arr, s) {
    const f = s / SAMPLE;
    const i = Math.max(0, Math.min(n - 2, Math.floor(f)));
    const k = Math.max(0, Math.min(1, f - i));
    return arr[i] + (arr[i + 1] - arr[i]) * k;
  }
  // 路徑上（含前後延伸）的點
  function at(s) {
    if (s < 0) {
      const h = TH[0];
      return { x: X[0] + Math.cos(h) * s, z: Z[0] - Math.sin(h) * s, th: h, g: gLin(0), cant: CANT[0], kappa: 0, piece: pieces[0] };
    }
    if (s > total) {
      const h = TH[n - 1], d = s - total;
      return { x: X[n - 1] + Math.cos(h) * d, z: Z[n - 1] - Math.sin(h) * d, th: h, g: gLin(total), cant: CANT[n - 1], kappa: 0, piece: pieces[pieces.length - 1] };
    }
    const P = pieceAt(s);
    return { x: samp(X, s), z: samp(Z, s), th: samp(TH, s), g: gLin(s), cant: samp(CANT, s), kappa: P.kappa, piece: P };
  }
  // 路徑座標 (s, 往左 v) → 世界 x, z
  function toWorld(s, v) {
    const a = at(s);
    return { x: a.x - Math.sin(a.th) * v, z: a.z - Math.cos(a.th) * v, th: a.th };
  }
  const cantAt = (s) => (s < 0 ? CANT[0] : s > total ? CANT[n - 1] : samp(CANT, s));

  return { def, pieces, feats, total, at, gLin, gStep, toWorld, cantAt, pieceAt };
}
