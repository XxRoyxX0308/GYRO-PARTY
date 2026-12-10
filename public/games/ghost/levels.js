/* 鬼屋手電筒 — 關卡資料與路徑計算（純資料 + 數學，node 也能跑）
 *
 * 世界座標固定 1600 × 900（16:9），畫面會等比縮放置中。
 * 房子是「剖面圖」：小孩沿著 path（折線）走，水平段＝地板，斜的段＝樓梯。
 * barriers：擋在路上的封印（seg＝在 path 第幾段，x＝位置），每一道都是一個謎題（pz），規則見 sim.js：
 *   rune    { items: [{ sym, x, y, target }] }            牆上的符文，target 是對的那一個
 *   candles { holder, items: [[x, y]], start, want }      蠟燭（x, y＝燭台底部）；start／want：一開始／要亮哪幾根
 *   clock   { x, y, R, start: [時, 分], want: [時, 分] }   牆上的鐘；0 ～ 11＝指到幾點鐘的位置
 *   seq     { items: [{ sym, x, y }], order }             會照順序亮起來的符文
 *   stars   { items: [[x, y]], shape }                    夜空裡的星星；shape＝要連成的星座（照順序）
 */
export const VW = 1600;
export const VH = 900;

export const GHOST_EMOJI = { wisp: '👻', bat: '🦇', big: '👹' };
export const PZ_EMOJI = { rune: '🔮', candles: '🕯️', clock: '🕰️', seq: '💡', stars: '✨' };

const SIDE_WALLS = [
  { x: 0, y: 0, w: 40, h: 900 },
  { x: 1560, y: 0, w: 40, h: 900 },
  { x: 0, y: 0, w: 1600, h: 40, kind: 'beam' },
];

export const LEVELS = [
  /* ---------------- 1. 玄關大廳：一層樓、一個封印、只有小幽靈 ---------------- */
  {
    id: 'foyer',
    icon: '🚪',
    par: 50,
    ambient: [34, 32, 60],
    thunder: true,
    ghosts: ['wisp'],
    papers: [{ x: 40, y: 40, w: 1520, h: 760, paper: 'damask', col: ['#283d33', '#3d5a47'], wain: { h: 190, col: '#3a271b' } }],
    walls: SIDE_WALLS,
    slabs: [{ x0: 0, x1: 1600, y: 800, th: 100, kind: 'ground' }],
    stairs: [],
    props: [
      { k: 'window', x: 170, y: 170, w: 150, h: 290, moon: true },
      { k: 'window', x: 1180, y: 170, w: 150, h: 290 },
      { k: 'portrait', x: 540, y: 200, w: 150, h: 190, sub: 'lady' },
      { k: 'portrait', x: 860, y: 240, w: 110, h: 140, sub: 'man' },
      { k: 'chandelier', x: 760, y: 40, drop: 150 },
      { k: 'clock', x: 1050, y: 800 },
      { k: 'table', x: 430, y: 800, w: 120 },
      { k: 'armchair', x: 650, y: 800 },
      { k: 'coatrack', x: 1395, y: 800 },
      { k: 'door', x: 44, y: 800, w: 74, h: 190 },
      { k: 'door', x: 1480, y: 800, w: 76, h: 190, exit: true },
      { k: 'web', x: 40, y: 40, c: 'tl', s: 130 },
      { k: 'web', x: 1560, y: 40, c: 'tr', s: 95 },
    ],
    path: [[130, 800], [1450, 800]],
    barriers: [
      {
        seg: 0,
        x: 820,
        pz: {
          type: 'rune',
          items: [
            { sym: 'moon', x: 1090, y: 330, target: 1 },
            { sym: 'star', x: 330, y: 570 },
            { sym: 'eye', x: 1455, y: 420 },
          ],
        },
      },
    ],
    spawns: [[-60, 300], [1660, 260], [760, -60], [245, 320], [1255, 320], [-60, 640], [1660, 600]],
    waves: { mix: { wisp: 1 }, gap: [6.5, 4.6], max: 3, first: 3.5 },
  },

  /* ---------------- 2. 書房：上樓、兩個封印、蝙蝠 ---------------- */
  {
    id: 'library',
    icon: '📚',
    par: 75,
    ambient: [32, 26, 50],
    thunder: true,
    ghosts: ['wisp', 'bat'],
    papers: [
      { x: 40, y: 40, w: 960, h: 780, paper: 'stripe', col: ['#3b2226', '#4a2b2f'], wain: { h: 150, col: '#2c1b12' } },
      { x: 1000, y: 470, w: 560, h: 350, paper: 'wood', col: ['#3b2a1c', '#4a3524'] },
      { x: 1000, y: 40, w: 560, h: 400, paper: 'damask', col: ['#232c40', '#34405c'], wain: { h: 100, col: '#24180f' } },
    ],
    walls: [...SIDE_WALLS, { x: 992, y: 470, w: 16, h: 350, kind: 'post' }],
    slabs: [
      { x0: 0, x1: 1600, y: 820, th: 80, kind: 'ground' },
      { x0: 1000, x1: 1560, y: 440, th: 30 },
    ],
    stairs: [{ x0: 650, y0: 820, x1: 1000, y1: 440 }],
    props: [
      { k: 'shelf', x: 130, y: 820, w: 200, h: 560 },
      { k: 'ladder', x: 292, y: 820, h: 500 },
      { k: 'shelf', x: 360, y: 820, w: 150, h: 380 },
      { k: 'globe', x: 565, y: 820 },
      { k: 'window', x: 560, y: 90, w: 130, h: 230, moon: true },
      { k: 'chandelier', x: 380, y: 40, drop: 120 },
      { k: 'portrait', x: 760, y: 120, w: 120, h: 150, sub: 'man' },
      { k: 'armchair', x: 1120, y: 820, col: '#5a2a2a' },
      { k: 'lamp', x: 1205, y: 820 },
      { k: 'shelf', x: 1330, y: 820, w: 200, h: 250 },
      { k: 'desk', x: 1110, y: 440, w: 200 },
      { k: 'window', x: 1330, y: 90, w: 120, h: 210 },
      { k: 'door', x: 1482, y: 440, w: 74, h: 180, exit: true },
      { k: 'door', x: 44, y: 820, w: 74, h: 190 },
      { k: 'web', x: 40, y: 40, c: 'tl', s: 110 },
      { k: 'web', x: 1560, y: 40, c: 'tr', s: 120 },
      { k: 'web', x: 1008, y: 470, c: 'tl', s: 70 },
    ],
    path: [[130, 820], [650, 820], [1000, 440], [1450, 440]],
    barriers: [
      { seg: 0, x: 430, pz: { type: 'candles', holder: 'sconce', items: [[580, 410], [700, 410], [820, 410], [940, 410]], start: [0, 1, 0, 0], want: [1, 0, 1, 1] } },
      {
        seg: 2,
        x: 1240,
        pz: {
          type: 'seq',
          items: [
            { sym: 'moon', x: 185, y: 165 },
            { sym: 'eye', x: 1262, y: 600 },
            { sym: 'star', x: 800, y: 545 },
            { sym: 'spiral', x: 1085, y: 180 },
            { sym: 'key', x: 590, y: 545 },
          ],
          order: [1, 0, 3],
        },
      },
    ],
    spawns: [[-60, 200], [-60, 620], [1660, 240], [1660, 640], [625, 200], [1390, 190], [380, -60], [1250, -60]],
    waves: { mix: { wisp: 0.62, bat: 0.38 }, gap: [6, 4], max: 5, first: 3 },
  },

  /* ---------------- 3. 餐廳：從陽台走下樓、大怨靈 ---------------- */
  {
    id: 'dining',
    icon: '🍷',
    par: 90,
    ambient: [38, 24, 42],
    thunder: true,
    ghosts: ['wisp', 'bat', 'big'],
    papers: [
      { x: 520, y: 40, w: 1040, h: 780, paper: 'damask', col: ['#41171d', '#5e252b'], wain: { h: 200, col: '#2a150f' } },
      { x: 40, y: 40, w: 480, h: 380, paper: 'stripe', col: ['#2e2440', '#3a2e50'], wain: { h: 90, col: '#22170f' } },
      { x: 40, y: 450, w: 480, h: 370, paper: 'stone', col: ['#3a3634', '#4a4542'] },
    ],
    walls: SIDE_WALLS,
    slabs: [
      { x0: 0, x1: 1600, y: 820, th: 80, kind: 'ground' },
      { x0: 40, x1: 520, y: 420, th: 30 },
    ],
    stairs: [{ x0: 880, y0: 820, x1: 520, y1: 420 }],
    props: [
      { k: 'door', x: 44, y: 420, w: 72, h: 180 },
      { k: 'portrait', x: 190, y: 110, w: 110, h: 140, sub: 'lady' },
      { k: 'mirror', x: 400, y: 120, w: 80, h: 150 },
      { k: 'fireplace', x: 260, y: 820, w: 240, h: 210 },
      { k: 'window', x: 1000, y: 110, w: 140, h: 260, moon: true },
      { k: 'window', x: 1380, y: 110, w: 140, h: 260 },
      { k: 'portrait', x: 620, y: 140, w: 170, h: 220, sub: 'man' },
      { k: 'chandelier', x: 880, y: 40, drop: 160 },
      { k: 'chandelier', x: 1260, y: 40, drop: 160 },
      { k: 'dtable', x: 1180, y: 820, w: 460, bare: true },
      { k: 'door', x: 1482, y: 820, w: 76, h: 190, exit: true },
      { k: 'web', x: 40, y: 40, c: 'tl', s: 100 },
      { k: 'web', x: 1560, y: 40, c: 'tr', s: 130 },
      { k: 'web', x: 40, y: 450, c: 'tl', s: 80 },
    ],
    path: [[120, 420], [520, 420], [880, 820], [1450, 820]],
    barriers: [
      { seg: 0, x: 330, pz: { type: 'candles', holder: 'table', items: [[1000, 742], [1090, 742], [1180, 742], [1270, 742], [1360, 742]], start: [0, 1, 1, 0, 0], want: [1, 0, 1, 0, 1] } },
      { seg: 2, x: 930, pz: { type: 'clock', x: 1260, y: 335, R: 62, start: [0, 0], want: [3, 7] } },
    ],
    spawns: [[-60, 240], [1660, 200], [1660, 620], [1070, 230], [1450, 230], [260, 730], [880, -60], [-60, 700]],
    waves: { mix: { wisp: 0.5, bat: 0.22, big: 0.28 }, gap: [6, 3.8], max: 6, first: 3, bigMax: 2 },
  },

  /* ---------------- 4. 閣樓：三層樓、屋頂外是夜空、三個封印 ---------------- */
  {
    id: 'attic',
    icon: '🌕',
    par: 170,
    ambient: [30, 30, 56],
    thunder: true,
    sky: true,
    roof: { base: 350, peak: [800, 10], th: 46 },
    ghosts: ['wisp', 'bat', 'big'],
    papers: [
      { x: 40, y: 620, w: 1520, h: 230, paper: 'damask', col: ['#263042', '#35425a'], wain: { h: 80, col: '#241a12' } },
      { x: 40, y: 350, w: 1520, h: 270, paper: 'stripe', col: ['#3a3020', '#463a28'], wain: { h: 70, col: '#2a1d12' } },
      { attic: true, paper: 'plank', col: ['#3a2a1c', '#47372a'] },
    ],
    walls: [
      { x: 0, y: 350, w: 40, h: 550 },
      { x: 1560, y: 350, w: 40, h: 550 },
    ],
    slabs: [
      { x0: 0, x1: 1600, y: 850, th: 50, kind: 'ground' },
      { x0: 40, x1: 1200, y: 590, th: 30 },
      { x0: 470, x1: 1440, y: 330, th: 26 },
    ],
    stairs: [
      { x0: 1450, y0: 850, x1: 1200, y1: 590 },
      { x0: 220, y0: 590, x1: 470, y1: 330 },
    ],
    props: [
      { k: 'door', x: 44, y: 850, w: 72, h: 180 },
      { k: 'clock', x: 330, y: 850 },
      { k: 'piano', x: 470, y: 850, w: 200 },
      { k: 'portrait', x: 960, y: 655, w: 100, h: 120, sub: 'land' },
      { k: 'window', x: 1080, y: 650, w: 90, h: 150 },
      { k: 'roundwin', x: 800, y: 200, r: 46 },
      { k: 'window', x: 640, y: 400, w: 90, h: 140, moon: true },
      { k: 'horse', x: 500, y: 590 },
      { k: 'bed', x: 780, y: 590, w: 230 },
      { k: 'wardrobe', x: 1060, y: 590, w: 104, h: 215 },
      { k: 'crate', x: 560, y: 330, w: 70, h: 64 },
      { k: 'crate', x: 600, y: 266, w: 56, h: 50 },
      { k: 'trunk', x: 900, y: 330, w: 110 },
      { k: 'mannequin', x: 1040, y: 330 },
      { k: 'bulb', x: 650, y: 120, drop: 70 },
      { k: 'door', x: 1130, y: 330, w: 64, h: 100, exit: true, crest: false },
      { k: 'web', x: 40, y: 620, c: 'tl', s: 70 },
      { k: 'web', x: 1560, y: 620, c: 'tr', s: 80 },
    ],
    path: [[120, 850], [1450, 850], [1200, 590], [220, 590], [470, 330], [1110, 330]],
    barriers: [
      {
        seg: 0,
        x: 720,
        pz: {
          type: 'rune',
          items: [
            { sym: 'key', x: 1385, y: 640, target: 1 },
            { sym: 'moon', x: 935, y: 430 },
            { sym: 'eye', x: 190, y: 700 },
            { sym: 'star', x: 1500, y: 445 },
          ],
        },
      },
      {
        seg: 2,
        x: 700,
        pz: {
          type: 'seq',
          items: [
            { sym: 'moon', x: 300, y: 440 },
            { sym: 'eye', x: 860, y: 720 },
            { sym: 'star', x: 1480, y: 530 },
            { sym: 'spiral', x: 960, y: 232 },
            { sym: 'key', x: 160, y: 470 },
          ],
          order: [1, 3, 0, 2],
        },
      },
      {
        seg: 4,
        x: 700,
        pz: {
          type: 'stars',
          // 0 ～ 3：右邊夜空的星座；4 ～ 7：左邊左右相反的假星座；8、9：零散的星星
          items: [[1180, 110], [1290, 188], [1390, 100], [1510, 250], [470, 100], [375, 162], [285, 58], [150, 250], [560, 40], [1080, 45]],
          shape: [0, 1, 2, 3],
        },
      },
    ],
    spawns: [[200, -60], [1400, -60], [-60, 200], [1660, 180], [-60, 720], [1660, 740], [800, 200], [-60, 470], [1660, 470]],
    waves: { mix: { wisp: 0.42, bat: 0.3, big: 0.28 }, gap: [5.4, 3.2], max: 7, first: 3, bigMax: 2 },
  },
];

export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

/* 閣樓屋頂：外框（屋瓦）與內側（天花板）三角形；屋頂左右對稱，屋脊在畫面正中間 */
export function roofTris(roof) {
  const [px, py] = roof.peak;
  const b = roof.base;
  const outer = [[0, b], [px, py], [VW, b]];
  // 左邊屋瓦沿著斜邊的法線往內縮 th
  const len = Math.hypot(px, b - py);
  const ox = ((b - py) / len) * roof.th;
  const oy = (px / len) * roof.th;
  const slope = (b - py) / px;
  const xb = ox + oy / slope; // 內側斜邊碰到屋簷高度的位置
  const peakY = b + oy - slope * (px - ox);
  const inner = [[xb, b], [px, peakY], [VW - xb, b]];
  return { outer, inner };
}

/* 屋頂內側在 x 這個位置的高度（給畫圖用） */
export function roofUnderY(roof, x) {
  const { inner } = roofTris(roof);
  const [a, p, c] = inner;
  if (x <= p[0]) return a[1] + ((p[1] - a[1]) * (x - a[0])) / (p[0] - a[0]);
  return p[1] + ((c[1] - p[1]) * (x - p[0])) / (c[0] - p[0]);
}

/* ------------------------------------------------------------------ */
/* 路徑                                                                 */
/* ------------------------------------------------------------------ */
export function compileLevel(def) {
  const pts = def.path.map(([x, y]) => ({ x, y }));
  const segs = [];
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segs.push({ a, b, s0: s, len, dir: b.x >= a.x ? 1 : -1, stair: a.y !== b.y });
    s += len;
  }
  const total = s;

  function at(sv) {
    const v = Math.max(0, Math.min(total, sv));
    let seg = segs[segs.length - 1];
    let idx = segs.length - 1;
    for (let i = 0; i < segs.length; i++) {
      if (v <= segs[i].s0 + segs[i].len) {
        seg = segs[i];
        idx = i;
        break;
      }
    }
    const k = seg.len ? (v - seg.s0) / seg.len : 0;
    return { x: seg.a.x + (seg.b.x - seg.a.x) * k, y: seg.a.y + (seg.b.y - seg.a.y) * k, dir: seg.dir, stair: seg.stair, seg: idx };
  }
  function sAtX(segIdx, x) {
    const g = segs[segIdx];
    const k = (x - g.a.x) / (g.b.x - g.a.x || 1);
    return g.s0 + Math.max(0, Math.min(1, k)) * g.len;
  }

  const barriers = def.barriers.map((b, i) => {
    const sb = sAtX(b.seg, b.x);
    const p = at(sb);
    return { i, pz: b.pz, s: sb, x: p.x, y: p.y };
  });
  const last = pts[pts.length - 1];
  const exitProp = def.props.find((p) => p.k === 'door' && p.exit);
  const exit = exitProp ? { x: exitProp.x + exitProp.w / 2, y: exitProp.y, w: exitProp.w, h: exitProp.h, x0: exitProp.x } : { x: last.x + 40, y: last.y, w: 70, h: 180, x0: last.x + 5 };

  return { def, id: def.id, pts, segs, total, at, sAtX, barriers, exit, start: pts[0], end: last };
}
