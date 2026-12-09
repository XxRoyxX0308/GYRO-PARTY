/*
 * 賽道資料與編譯（純數學，不依賴 three.js；node 也能直接載入測試）
 *
 * 每條賽道先產生一串「密集中心線點」{x, y, z, w, gap, kick}（參數式曲線、控制點曲線或烏龜繪圖），
 * 再以固定間距 DS 重新取樣成陣列，提供：
 *   locate(x, z, y, hint) 找出最近的賽道位置（以上一次的索引為起點，立體交叉也不會跳錯層）
 *   surface(loc)          該點路面高度與法向量（含彎道傾斜）
 * 急彎前可以有「捷徑」（shortcuts）：從彎道內側岔出去、接回主線的窄路，物理與名次都認得它
 */

export const DS = 1.25; // 取樣間距（公尺）

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth01 = (k) => k * k * (3 - 2 * k);
const wrapPi = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/* ------------------------------------------------------------------ */
/* 賽道定義                                                             */
/* ------------------------------------------------------------------ */

// 8 字形 + 立體交叉 + 一個小跳台
function denseHills() {
  const N = 3000;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    const x = 175 * Math.sin(t) - 24 * Math.sin(3 * t);
    const z = 66 * Math.sin(2 * t) + 10 * Math.sin(t);
    const bump = (c, wd, h) => h * Math.exp(-(((wrapPi(t - c)) / wd) ** 2));
    const y =
      8 + 8 * Math.cos(t) + // t=0 時在橋上（16m），t=π 從橋下穿過（0m）
      4 * Math.sin(2 * t) ** 2 * Math.sin(t + 0.6) +
      bump(1.75, 0.1, 3) + // 右邊彎前的小山丘（高速會飛起來）
      bump(4.3, 0.18, 3.5);
    pts.push({ x, y, z });
  }
  return pts;
}

// 沙漠：起伏很大的大環道，有連續小坡（whoops）
function denseCanyon() {
  const N = 3600;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    const r = 205 + 48 * Math.cos(2 * t + 0.4) + 30 * Math.sin(3 * t + 0.5);
    const x = r * Math.cos(t);
    const z = r * Math.sin(t) * 0.78;
    let y = 12 + 13 * Math.sin(t - 0.3) + 5 * Math.cos(2 * t + 1.2);
    // 一段連續小坡
    const wh = wrapPi(t - 3.6);
    if (Math.abs(wh) < 0.32) y += 1.2 * Math.sin(wh * 30) * Math.cos((wh / 0.32) * Math.PI * 0.5) ** 2;
    pts.push({ x, y, z });
  }
  return pts;
}

/*
 * 用控制點畫的封閉賽道：centripetal Catmull-Rom 曲線會穿過每一個控制點
 * ctrl: [[x, z, y, 路寬?], ...]（依行進方向排列，最後一點會自動接回第一點）
 */
function splineDense(ctrl) {
  const m = ctrl.length;
  const P = (k) => ctrl[((k % m) + m) % m];
  const pts = [];
  const knot = (a, b) => Math.max(1e-3, Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * 0.5) ** 0.5);
  for (let k = 0; k < m; k++) {
    const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2);
    const t0 = 0, t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(8, Math.ceil(len / 0.4));
    const D = 4;
    const get = (p, j) => (j < 3 ? p[j] : p[3] || 0);
    for (let s = 0; s < steps; s++) {
      const t = t1 + ((t2 - t1) * s) / steps;
      const o = [];
      for (let j = 0; j < D; j++) {
        const a1 = ((t1 - t) * get(p0, j) + (t - t0) * get(p1, j)) / (t1 - t0);
        const a2 = ((t2 - t) * get(p1, j) + (t - t1) * get(p2, j)) / (t2 - t1);
        const a3 = ((t3 - t) * get(p2, j) + (t - t2) * get(p3, j)) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        o.push(((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1));
      }
      pts.push({ x: o[0], z: o[1], y: o[2], w: o[3] > 1 ? o[3] : 0 });
    }
  }
  return pts;
}

// 圓弧控制點：圓心 (cx,cz)、半徑 r，角度 a0 → a1（度，x 軸起算，往 +z 為正），等高 y
function arc(cx, cz, r, a0, a1, y, steps = 4) {
  const out = [];
  for (let k = 0; k <= steps; k++) {
    const a = ((a0 + ((a1 - a0) * k) / steps) * Math.PI) / 180;
    out.push([cx + r * Math.cos(a), cz + r * Math.sin(a), y]);
  }
  return out;
}

// 霓虹夜城：市區大街 → 直角急彎 → 大道盡頭的髮夾彎（內側有窄巷捷徑）→ 高架道路從大街上方飛過去
const CITY_CTRL = [
  [-96, 0, 0],
  [10, 0, 0],
  [96, 0, 0],
  ...arc(110, 20, 20, -90, 0, 0, 2), // 直角急彎
  [130, 60, 0],
  [130, 112, 0],
  ...arc(104, 146, 26, 0, 180, 0, 4), // 髮夾彎
  [78, 112, 0],
  [78, 86, 0.5],
  [72, 52, 4.5],
  [56, 20, 10],
  [40, -14, 12.5], // 從大街上方飛過
  [24, -54, 12.5],
  [-4, -92, 10.5],
  [-50, -118, 7.5],
  [-102, -122, 4],
  [-146, -98, 1],
  [-166, -54, 0],
  [-156, -16, 0],
  [-128, 0, 0],
];

// 椰林海岸：沿著海岸跑，爬上海崖的髮夾彎（內側有沙地捷徑），再走跨海長橋回來
const BEACH_CTRL = [
  [0, 0, 3],
  [86, 0, 3.5],
  [150, -14, 5],
  [196, -46, 8],
  [215, -92, 11.5],
  [217, -128, 13.5],
  ...arc(191, -150, 26, 0, -180, 14, 4), // 海崖髮夾彎
  [165, -126, 14],
  [165, -98, 13],
  [150, -72, 11],
  [112, -70, 8.5],
  [70, -92, 6],
  [34, -116, 4.5],
  [-20, -108, 4],
  [-80, -116, 4],
  [-136, -142, 4.5],
  [-192, -136, 5.5],
  [-226, -88, 6],
  [-214, -30, 4.5],
  [-150, 2, 3.5],
  [-70, 4, 3],
];

// 雪峰隘口：螺旋爬上山、從自己頭上的橋飛過，再走兩個「之」字髮夾彎下山
const SNOW_CTRL = [
  [-130, 0, 2],
  [-50, 0, 2],
  [20, -2, 3],
  [92, 6, 5],
  [150, 38, 7.5],
  [176, 96, 10],
  [156, 154, 12.5],
  [100, 176, 14.5],
  [46, 150, 16.5],
  [30, 92, 18],
  [52, 38, 19],
  [66, -12, 19], // 從入口那條路的上方飛過
  [60, -52, 18.5],
  [30, -70, 17.5],
  [-30, -70, 16],
  [-66, -70, 15],
  ...arc(-84, -96, 26, 90, 270, 14.5, 4), // 第一個髮夾彎
  [-66, -122, 14],
  [-20, -122, 12.5],
  [26, -122, 10.5],
  ...arc(44, -148, 26, 90, -90, 9.5, 4), // 第二個髮夾彎（內側有捷徑）
  [26, -174, 9],
  [-30, -174, 7.5],
  [-100, -170, 5.5],
  [-168, -146, 4],
  [-206, -100, 3],
  [-210, -46, 2],
  [-184, -8, 2],
];

// 熔岩火山：沿著火山山腹的「之」字爬坡（兩個髮夾彎），再衝下山肩跨過熔岩湖
const VOLCANO_CTRL = [
  [0, -176, 2],
  [86, -168, 3],
  [160, -130, 6],
  [204, -74, 9],
  [212, -20, 11],
  [212, 30, 12.5],
  ...arc(186, 60, 26, 0, 180, 13, 4), // 髮夾彎（內側有捷徑）
  [160, 22, 14.5],
  ...arc(134, -18, 26, 0, -180, 16, 4), // 髮夾彎
  [108, 22, 18],
  [108, 50, 20],
  [106, 110, 22.5],
  [84, 156, 24],
  [30, 174, 20],
  [-26, 162, 16],
  [-80, 184, 12.5],
  [-140, 160, 10],
  [-190, 108, 10],
  [-222, 40, 10],
  [-222, -36, 8],
  [-178, -112, 5],
  [-96, -164, 3],
];

/*
 * 跑酷：用「烏龜繪圖」一段一段接起來
 *   ['S', 長度, 升高, opts]     直線（升高用 smoothstep 過渡）
 *   ['T', 角度, 半徑, 升高]      轉彎（正 = 左轉）
 *   ['R', 長度, 升高]           跳台（越到尾端越陡，最後接缺口）
 *   ['G', 長度, 升高]           缺口（沒有路，一定要跳）
 *   ['W', 長度, 高度, 個數]      連續小坡
 *   ['CP']                    存檔點
 * opts: { w } 路寬
 */
const SKY_COURSE = [
  ['S', 46, 0],
  ['S', 34, 3.5],
  ['S', 30, -2],
  ['S', 18, 0],
  ['G', 9, 0],
  ['S', 24, 0],
  ['T', -90, 34, 2],
  ['S', 16, 0],
  ['CP'],
  ['S', 18, 0],
  ['R', 10, 0.9],
  ['G', 15, -3],
  ['S', 24, 0],
  ['S', 32, 5],
  ['S', 10, 0],
  ['G', 10, 1.4],
  ['S', 22, 0],
  ['T', 115, 30, -2],
  ['CP'],
  ['S', 16, 0, { w: 9 }],
  ['T', -55, 26, 3, { w: 9 }],
  ['T', 55, 26, -3, { w: 9 }],
  ['S', 18, 0],
  ['R', 10, 1],
  ['G', 19, 0],
  ['S', 28, 0],
  ['CP'],
  ['T', -250, 34, 17],
  ['S', 22, 0],
  ['G', 15, -7],
  ['S', 16, 0],
  ['W', 64, 2.0, 3],
  ['S', 10, 0],
  ['CP'],
  ['S', 14, 0],
  ['G', 8, 0],
  ['S', 13, 0],
  ['G', 9, 0],
  ['S', 13, 0],
  ['G', 10, 1],
  ['S', 26, 0],
  ['T', 95, 30, -4],
  ['S', 14, 0],
  ['R', 12, 1.2],
  ['G', 22, -3],
  ['S', 58, 0],
];

// 熔岩跑酷：架在熔岩海上的石橋（窄的之字彎、連續跳台、螺旋爬坡後一躍而下）
const LAVA_COURSE = [
  ['S', 40, 0],
  ['S', 24, 2.5],
  ['G', 8, 0],
  ['S', 22, 0],
  ['T', 90, 30, 0],
  ['S', 12, 0],
  ['CP'],
  ['S', 14, 0, { w: 8 }],
  ['T', -60, 24, 1.5, { w: 8 }],
  ['T', 60, 24, 1.5, { w: 8 }],
  ['T', -60, 24, 1.5, { w: 8 }],
  ['S', 14, 0, { w: 8 }],
  ['S', 12, 0],
  ['R', 10, 1.1],
  ['G', 16, -4],
  ['S', 28, 0],
  ['CP'],
  ['T', 110, 30, 0],
  ['S', 14, 0],
  ['G', 7, 0],
  ['S', 13, 0],
  ['G', 8, 0.4],
  ['S', 13, 0],
  ['G', 9, 0.8],
  ['S', 24, 0],
  ['W', 56, 1.8, 4],
  ['S', 12, 0],
  ['CP'],
  ['T', -200, 30, 13],
  ['S', 18, 0],
  ['R', 12, 1.3],
  ['G', 22, -8],
  ['S', 34, 0],
  ['CP'],
  ['T', 75, 28, -3],
  ['S', 10, 0, { w: 9 }],
  ['G', 9, 0],
  ['S', 10, 0, { w: 9 }],
  ['T', -75, 28, -3, { w: 9 }],
  ['S', 18, 0],
  ['R', 10, 1],
  ['G', 18, 0],
  ['S', 56, 0],
];

function turtle(course, start) {
  let x = start.x, y = start.y, z = start.z, h = start.h;
  const W0 = start.w;
  const pts = [];
  const cpS = [];
  let s = 0;
  const push = (gap, w, kick) => pts.push({ x, y, z, w, gap, kick });
  for (const seg of course) {
    const [type] = seg;
    if (type === 'CP') {
      cpS.push(s);
      continue;
    }
    const opts = (typeof seg[seg.length - 1] === 'object' ? seg[seg.length - 1] : null) || {};
    const w = opts.w || W0;
    if (type === 'S' || type === 'G' || type === 'R' || type === 'W') {
      const len = seg[1];
      const rise = type === 'W' ? 0 : seg[2];
      const n = Math.max(1, Math.round(len));
      const y0 = y;
      const fx = Math.sin(h), fz = Math.cos(h);
      for (let k = 0; k < n; k++) {
        const u = k / n;
        let yy;
        if (type === 'S') yy = y0 + rise * smooth01(u);
        else if (type === 'R') yy = y0 + rise * u * u;
        else if (type === 'W') yy = y0 + seg[2] * Math.sin(u * Math.PI * seg[3]) ** 2;
        else yy = y0 + rise * u;
        y = yy;
        push(type === 'G', w, type === 'R');
        x += fx * (len / n);
        z += fz * (len / n);
        s += len / n;
      }
      y = y0 + rise;
    } else if (type === 'T') {
      const ang = (seg[1] * Math.PI) / 180;
      const r = seg[2];
      const rise = seg[3] || 0;
      const len = Math.abs(ang) * r;
      const n = Math.max(2, Math.round(len));
      const y0 = y;
      const sgn = Math.sign(ang);
      // 圓心在左邊（左轉）或右邊（右轉）
      const lx = Math.cos(h), lz = -Math.sin(h);
      const cx = x + lx * r * sgn, cz = z + lz * r * sgn;
      const h0 = h;
      for (let k = 0; k < n; k++) {
        const u = k / n;
        const hh = h0 + ang * u;
        const llx = Math.cos(hh), llz = -Math.sin(hh);
        x = cx - llx * r * sgn;
        z = cz - llz * r * sgn;
        y = y0 + rise * smooth01(u);
        h = hh;
        push(false, w, false);
        s += len / n;
      }
      h = h0 + ang;
      const llx = Math.cos(h), llz = -Math.sin(h);
      x = cx - llx * r * sgn;
      z = cz - llz * r * sgn;
      y = y0 + rise;
    }
  }
  push(false, W0, false);
  return { pts, cpS, length: s };
}

export const TRACKS = [
  {
    id: 'hills',
    name: '綠野 8 字環道',
    mode: 'race',
    theme: 'grass',
    loop: true,
    width: 17,
    desc: '8 字形賽道，一段從橋上飛過、一段從橋下鑽過',
    dense: denseHills,
    boxes: [0.16, 0.42, 0.66, 0.9],
    bankK: 7,
    // 8 字上半段整段是高架橋（地形不再堆成土堤）
    bridges: [[0.9, 1], [0, 0.1]],
    shortcuts: [{ s0: 0.63, s1: 0.87, depth: 30, w: 6.5, ramp: 0.3 }],
    terrain: { hills: 34 },
  },
  {
    id: 'canyon',
    name: '沙漠大峽谷',
    mode: 'race',
    theme: 'desert',
    loop: true,
    width: 17,
    desc: '大起大落的長賽道，穿過岩石拱門，還有一段連續小坡',
    dense: denseCanyon,
    boxes: [0.1, 0.32, 0.55, 0.78],
    bankK: 8,
    shortcuts: [{ s0: 0.36, s1: 0.61, depth: 44, w: 6.5, ramp: 0.3 }],
    terrain: { hills: 85, near: 12, ramp: 60 },
  },
  {
    id: 'city',
    name: '霓虹夜城',
    mode: 'race',
    theme: 'city',
    loop: true,
    width: 16,
    desc: '直角急彎、大道盡頭的髮夾彎（內側窄巷可抄近路），高架道路從頭上飛過',
    ctrl: CITY_CTRL,
    boxes: [0.1, 0.34, 0.6, 0.84],
    bankK: 5,
    bridgeAbove: 3.2,
    shortcuts: [{ s0: 0.29, s1: 0.51, depth: 17, w: 6, ramp: 0.3 }],
    terrain: { hills: 0, flat: true },
  },
  {
    id: 'beach',
    name: '椰林海岸',
    mode: 'race',
    theme: 'beach',
    loop: true,
    width: 16,
    desc: '海崖上的髮夾彎（內側沙地捷徑），再走跨海長橋回來',
    ctrl: BEACH_CTRL,
    boxes: [0.1, 0.34, 0.58, 0.82],
    bankK: 7,
    bridges: [[0.5, 0.72]],
    shortcuts: [{ s0: 0.22, s1: 0.4, depth: 17, w: 6, ramp: 0.3 }],
    terrain: { hills: 14, island: true, carves: [{ x: 0, z: -112, r: 60, d: 7 }, { x: -60, z: -122, r: 70, d: 8 }, { x: -120, z: -140, r: 70, d: 8 }, { x: -60, z: -170, r: 70, d: 8 }, { x: 40, z: -150, r: 45, d: 6 }] },
    liquid: { kind: 'water', y: 0, sea: true },
  },
  {
    id: 'snow',
    name: '雪峰隘口',
    mode: 'race',
    theme: 'snow',
    loop: true,
    width: 15,
    desc: '螺旋爬上山、從自己頭上飛過，再走兩個「之」字髮夾彎下山',
    ctrl: SNOW_CTRL,
    boxes: [0.08, 0.33, 0.57, 0.8],
    bankK: 7,
    bridges: [[0.3, 0.46]],
    shortcuts: [{ s0: 0.64, s1: 0.8, depth: 17, w: 6, ramp: 0.3 }],
    terrain: { hills: 52, near: 30, carves: [{ x: -90, z: 75, r: 55, d: 3 }] },
    liquid: { kind: 'ice', y: -0.2, pools: [{ x: -90, z: 75, r: 48 }] },
  },
  {
    id: 'volcano',
    name: '熔岩火山',
    mode: 'race',
    theme: 'volcano',
    loop: true,
    width: 16,
    desc: '沿著火山山腹的「之」字髮夾彎爬上去，再衝下山跨過熔岩湖',
    ctrl: VOLCANO_CTRL,
    boxes: [0.1, 0.33, 0.56, 0.8],
    bankK: 7,
    bridges: [[0.62, 0.83]],
    shortcuts: [{ s0: 0.17, s1: 0.33, depth: 17, w: 6, ramp: 0.3 }],
    terrain: { hills: 30, near: 20, carves: [{ x: -250, z: 40, r: 110, d: 9 }], volcano: { x: 0, z: 10, r: 170, h: 150 } },
    liquid: { kind: 'lava', y: -2, pools: [{ x: -250, z: 40, r: 100 }] },
  },
  {
    id: 'sky',
    name: '天空跑酷',
    mode: 'parkour',
    theme: 'sky',
    loop: false,
    width: 12,
    desc: '漂浮在雲上的跑道，到處都是要跳過去的缺口',
    course: SKY_COURSE,
    bankK: 4,
  },
  {
    id: 'lava',
    name: '熔岩跑酷',
    mode: 'parkour',
    theme: 'inferno',
    loop: false,
    width: 11,
    desc: '架在熔岩海上的石橋：窄的之字彎、連續跳台、螺旋爬坡後一躍而下',
    course: LAVA_COURSE,
    bankK: 4,
    terrain: false,
    liquid: { kind: 'lava', y: 2, sea: true },
  },
];

/* ------------------------------------------------------------------ */
/* 編譯                                                                 */
/* ------------------------------------------------------------------ */

const newLoc = () => ({ i: 0, j: 1, f: 0, s: 0, lat: 0, hole: false, out: false, halfW: 8 });
const newSurf = () => ({ h: 0, nx: 0, ny: 1, nz: 0, slope: 0 });

/*
 * 把一串密集點以固定間距 DS 重新取樣，算出切線、坡度、曲率、彎道傾斜
 * dense 點可以帶 ms（捷徑用：對應到主賽道的位置），會一起內插
 */
function buildPath(dense, closed, bankK) {
  const m = dense.length;
  const segCount = closed ? m : m - 1;
  const cum = new Float64Array(segCount + 1);
  for (let k = 0; k < segCount; k++) {
    const a = dense[k], b = dense[(k + 1) % m];
    cum[k + 1] = cum[k] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const total = cum[segCount];
  const n = closed ? Math.round(total / DS) : Math.floor(total / DS) + 1;
  const ds = closed ? total / n : DS;
  const hasMs = dense[0].ms != null;

  const px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n);
  const w = new Float32Array(n);
  const gap = new Uint8Array(n);
  const kick = new Uint8Array(n);
  const ms = hasMs ? new Float32Array(n) : null;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(i * ds, total - 1e-6);
    while (k < segCount - 1 && cum[k + 1] < s) k++;
    const a = dense[k], b = dense[(k + 1) % m];
    const f = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]);
    px[i] = a.x + (b.x - a.x) * f;
    py[i] = a.y + (b.y - a.y) * f;
    pz[i] = a.z + (b.z - a.z) * f;
    w[i] = a.w + (b.w - a.w) * f;
    gap[i] = a.gap ? 1 : 0;
    kick[i] = a.kick ? 1 : 0;
    if (ms) ms[i] = a.ms + (b.ms - a.ms) * f;
  }
  const T = {
    closed, n, ds, L: closed ? n * ds : (n - 1) * ds,
    px, py, pz, w, gap, kick, ms,
    tx: new Float32Array(n), tz: new Float32Array(n),
    lx: new Float32Array(n), lz: new Float32Array(n),
    sl: new Float32Array(n), kap: new Float32Array(n), bank: new Float32Array(n),
    hl: new Float32Array(n), // i → i+1 的水平長度
    _loc: newLoc(),
    _sf: newSurf(),
  };
  const idx = (i) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  T.idx = idx;

  for (let i = 0; i < n; i++) {
    const a = idx(i - 1), b = idx(i + 1);
    let dx = px[b] - px[a], dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    T.tx[i] = dx;
    T.tz[i] = dz;
    T.lx[i] = dz;
    T.lz[i] = -dx;
    const j = idx(i + 1);
    T.hl[i] = Math.hypot(px[j] - px[i], pz[j] - pz[i]) || ds;
  }
  // 坡度：缺口邊緣用單邊差分（跳台尾端才會夠陡）
  for (let i = 0; i < n; i++) {
    let a = idx(i - 1), b = idx(i + 1);
    if (!closed && i === 0) a = 0;
    if (!closed && i === n - 1) b = n - 1;
    if (gap[b] && !gap[i]) b = i;
    if (gap[a] && !gap[i]) a = i;
    if (a === b) {
      T.sl[i] = 0;
      continue;
    }
    const hd = Math.hypot(px[b] - px[a], pz[b] - pz[a]) || 1;
    T.sl[i] = (py[b] - py[a]) / hd;
  }
  // 曲率（正 = 左彎）
  const K = 4;
  for (let i = 0; i < n; i++) {
    const a = idx(i - K), b = idx(i + K);
    const ha = Math.atan2(T.tx[a], T.tz[a]);
    const hb = Math.atan2(T.tx[b], T.tz[b]);
    const span = Math.max(ds, (closed ? 2 * K : b - a) * ds);
    T.kap[i] = wrapPi(hb - ha) / span;
  }
  // 彎道傾斜（平滑過）
  const rawBank = new Float32Array(n);
  for (let i = 0; i < n; i++) rawBank[i] = clamp(T.kap[i] * bankK, -0.2, 0.2);
  const BW = 10;
  for (let i = 0; i < n; i++) {
    let sum = 0, c = 0;
    for (let j = -BW; j <= BW; j++) {
      const q = closed ? idx(i + j) : i + j;
      if (q < 0 || q >= n) continue;
      sum += rawBank[q];
      c++;
    }
    T.bank[i] = sum / c;
  }

  T.locate = (x, z, y, hint, out) => locate(T, x, z, y, hint, out || T._loc);
  T.surface = (loc, out) => surface(T, loc, out || T._sf);
  T.indexAt = (s) => idx(Math.round(s / ds));
  T.wrapS = (s) => (closed ? ((s % T.L) + T.L) % T.L : clamp(s, 0, T.L));
  T.isGapAt = (s) => {
    const i = Math.floor(T.wrapS(s) / ds);
    return !!(gap[idx(i)] || gap[idx(i + 1)]);
  };
  return T;
}

// 主賽道在 s 處的內插值
function sampleAt(T, s) {
  const f = T.wrapS(s) / T.ds;
  const i = Math.floor(f);
  const a = T.idx(i), b = T.idx(i + 1);
  const t = f - i;
  const L = (A) => A[a] + (A[b] - A[a]) * t;
  const lx = L(T.lx), lz = L(T.lz);
  const ll = Math.hypot(lx, lz) || 1;
  return { x: L(T.px), y: L(T.py), z: L(T.pz), w: L(T.w), lx: lx / ll, lz: lz / ll };
}

/*
 * 捷徑：在急彎前從彎道「內側」岔出去的窄路，走更小的半徑提早轉過去，彎後再接回主線
 * sc: { s0, s1 (0~1 的賽道位置), depth: 最深處離主線中心幾公尺, w: 路寬, ramp: 岔出/接回各佔幾成 }
 * 捷徑上每一點都記得自己對應主線的哪裡（ms），名次、圈數、AI 都靠它
 */
function makeBranch(T, sc) {
  const s0 = sc.s0 * T.L;
  let s1 = sc.s1 * T.L;
  if (s1 < s0) s1 += T.L;
  let ks = 0;
  for (let s = s0; s <= s1; s += T.ds) ks += T.kap[T.indexAt(s)];
  const side = sc.side || (ks >= 0 ? 1 : -1); // 內側：左彎 = 左邊
  const bw = sc.w || 6;
  const ramp = sc.ramp || 0.36;
  const span = s1 - s0;
  const pts = [];
  for (let s = s0; s <= s1 + 1e-6; s += 0.5) {
    const u = (s - s0) / span;
    const m = sampleAt(T, s);
    const e = m.w / 2 - bw / 2 - 0.3; // 兩端完全疊在主線裡
    const k = u < ramp ? smooth01(u / ramp) : u > 1 - ramp ? smooth01((1 - u) / ramp) : 1;
    const off = side * (e + (sc.depth - e) * k);
    pts.push({ x: m.x + m.lx * off, y: m.y, z: m.z + m.lz * off, w: bw, gap: false, kick: false, ms: s });
  }
  const B = buildPath(pts, false, 0);
  B.s0 = s0;
  B.s1 = s1;
  B.side = side;
  B.bw = bw;
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let i = 0; i < B.n; i++) {
    minx = Math.min(minx, B.px[i]);
    maxx = Math.max(maxx, B.px[i]);
    minz = Math.min(minz, B.pz[i]);
    maxz = Math.max(maxz, B.pz[i]);
    miny = Math.min(miny, B.py[i]);
    maxy = Math.max(maxy, B.py[i]);
  }
  const M = bw / 2 + 6;
  Object.assign(B, { minx: minx - M, maxx: maxx + M, minz: minz - M, maxz: maxz + M, miny: miny - 6, maxy: maxy + 6 });
  // 捷徑位置 → 主線位置
  B.mainS = (loc) => T.wrapS(B.ms[loc.i] + (B.ms[loc.j] - B.ms[loc.i]) * loc.f);
  return B;
}

export function compileTrack(def) {
  let dense, cpDense = [];
  if (def.course) {
    const r = turtle(def.course, { x: 0, y: 30, z: 0, h: 0, w: def.width });
    dense = r.pts;
    cpDense = r.cpS;
  } else {
    const raw = def.ctrl ? splineDense(def.ctrl) : def.dense();
    dense = raw.map((p) => ({ ...p, w: p.w || def.width, gap: false, kick: false }));
  }
  const closed = !!def.loop;
  const T = buildPath(dense, closed, def.bankK || 6);
  T.def = def;
  const { n, py } = T;
  const idx = T.idx;

  // 捷徑路段附近的彎道不傾斜（兩條路接起來才會平）
  const scs = closed ? def.shortcuts || [] : [];
  if (scs.length) {
    const fade = new Float32Array(n).fill(1);
    for (const sc of scs) {
      const a = sc.s0 * T.L, b = (sc.s1 < sc.s0 ? sc.s1 + 1 : sc.s1) * T.L;
      for (let i = 0; i < n; i++) {
        let s = i * T.ds;
        if (s < a - T.L / 2) s += T.L;
        const d = s < a ? a - s : s > b ? s - b : 0;
        fade[i] = Math.min(fade[i], smooth01(clamp((d - 6) / 22, 0, 1)));
      }
    }
    for (let i = 0; i < n; i++) T.bank[i] *= fade[i];
  }
  T.branches = scs.map((sc) => makeBranch(T, sc));

  // 高架橋路段（只影響畫面：這些點底下不堆土堤，改用橋墩撐著）
  T.bridge = new Uint8Array(n);
  {
    let minY = Infinity;
    for (let i = 0; i < n; i++) minY = Math.min(minY, py[i]);
    T.minY = minY;
    if (def.bridgeAbove != null) for (let i = 0; i < n; i++) if (py[i] - minY > def.bridgeAbove) T.bridge[i] = 1;
    for (const [f0, f1] of def.bridges || []) {
      for (let i = Math.floor(f0 * n); i <= Math.ceil(f1 * n); i++) T.bridge[idx(i)] = 1;
    }
  }

  // 起點、存檔點、終點、道具箱
  if (closed) {
    T.startS = 0;
    T.cps = [];
    T.finishS = null;
    T.boxes = (def.boxes || []).map((f) => f * T.L);
  } else {
    T.startS = 14;
    T.cps = cpDense.map((s) => s);
    T.finishS = T.L - 26;
    T.boxes = [];
  }

  // (x,z) 在哪一條捷徑上（沒有就回傳 null）；回傳的 loc 是共用物件，要馬上用
  T.branchAt = (x, y, z) => {
    let best = null, bestEx = Infinity;
    for (const B of T.branches) {
      if (x < B.minx || x > B.maxx || z < B.minz || z > B.maxz || y < B.miny || y > B.maxy) continue;
      const l = locateFull(B, x, z, y, B._loc);
      if (l.out) continue;
      const ex = Math.abs(l.lat) - l.halfW;
      if (ex < bestEx) {
        bestEx = ex;
        best = B;
      }
    }
    return best;
  };
  return T;
}

/* 找最近的賽道位置：只在 hint 附近搜尋，立體交叉時不會跳到另一層 */
function locate(T, x, z, y, hint, out) {
  const { n, px, py, pz, closed } = T;
  const WIN = 26;
  let best = hint | 0, bd = Infinity;
  for (let k = -WIN; k <= WIN; k++) {
    let i = (hint | 0) + k;
    if (closed) i = ((i % n) + n) % n;
    else if (i < 0 || i >= n) continue;
    const dx = px[i] - x, dz = pz[i] - z, dy = py[i] - y;
    const d = dx * dx + dz * dz + dy * dy * 0.3;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return project(T, best, x, z, out);
}

/* 整條找（捷徑很短，直接全部掃過） */
function locateFull(T, x, z, y, out) {
  const { n, px, py, pz } = T;
  let best = 0, bd = Infinity;
  for (let i = 0; i < n; i++) {
    const dx = px[i] - x, dz = pz[i] - z, dy = py[i] - y;
    const d = dx * dx + dz * dz + dy * dy * 0.3;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return project(T, best, x, z, out);
}

// 投影到相鄰線段
function project(T, best, x, z, out) {
  const { n, px, pz, closed } = T;
  let a = best, b = T.idx(best + 1);
  if (!closed && best === n - 1) {
    a = n - 2;
    b = n - 1;
  }
  let f = proj(T, a, b, x, z);
  if (f < 0 && (closed || a > 0)) {
    const a2 = T.idx(a - 1);
    const f2 = proj(T, a2, a, x, z);
    if (f2 <= 1) {
      b = a;
      a = a2;
      f = f2;
    }
  }
  const fc = clamp(f, 0, 1);
  const cx = px[a] + (px[b] - px[a]) * fc;
  const cz = pz[a] + (pz[b] - pz[a]) * fc;
  const lx = T.lx[a] + (T.lx[b] - T.lx[a]) * fc;
  const lz = T.lz[a] + (T.lz[b] - T.lz[a]) * fc;
  const ll = Math.hypot(lx, lz) || 1;
  out.i = a;
  out.j = b;
  out.f = fc;
  out.lat = ((x - cx) * lx + (z - cz) * lz) / ll;
  let s = a * T.ds + f * T.ds;
  if (closed) s = ((s % T.L) + T.L) % T.L;
  out.s = s;
  out.out = !closed && ((a === 0 && f < 0) || (b === n - 1 && f > 1));
  out.hole = !!(T.gap[a] || T.gap[b]);
  out.halfW = (T.w[a] + (T.w[b] - T.w[a]) * fc) * 0.5;
  return out;
}

function proj(T, a, b, x, z) {
  const ax = T.px[a], az = T.pz[a];
  const dx = T.px[b] - ax, dz = T.pz[b] - az;
  const l2 = dx * dx + dz * dz || 1;
  return ((x - ax) * dx + (z - az) * dz) / l2;
}

/* 路面高度與法向量（Hermite 內插，坡度變化連續，過坡頂才不會亂飛） */
function surface(T, loc, out) {
  const a = loc.i, b = loc.j;
  const f = loc.f;
  const hl = T.hl[a];
  const y0 = T.py[a], y1 = T.py[b];
  const m0 = T.sl[a] * hl, m1 = T.sl[b] * hl;
  const f2 = f * f, f3 = f2 * f;
  const hc = (2 * f3 - 3 * f2 + 1) * y0 + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * y1 + (f3 - f2) * m1;
  const d = ((6 * f2 - 6 * f) * y0 + (3 * f2 - 4 * f + 1) * m0 + (-6 * f2 + 6 * f) * y1 + (3 * f2 - 2 * f) * m1) / hl;
  const bank = T.bank[a] + (T.bank[b] - T.bank[a]) * f;
  const tb = Math.tan(bank);
  out.h = hc - loc.lat * tb;
  out.slope = d;
  // 法向量 = 切線 × 傾斜後的左向量
  const tx = T.tx[a] + (T.tx[b] - T.tx[a]) * f;
  const tz = T.tz[a] + (T.tz[b] - T.tz[a]) * f;
  const cb = Math.cos(bank), sb = Math.sin(bank);
  const Tx = tx, Ty = d, Tz = tz;
  const Lx = tz * cb, Ly = -sb, Lz = -tx * cb;
  let nx = Ty * Lz - Tz * Ly;
  let ny = Tz * Lx - Tx * Lz;
  let nz = Tx * Ly - Ty * Lx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  out.nx = nx / nl;
  out.ny = ny / nl;
  out.nz = nz / nl;
  return out;
}

/* ------------------------------------------------------------------ */
/* 等待區（上帝視角的有限場地）                                          */
/* ------------------------------------------------------------------ */
export const ARENA = {
  hx: 46,
  hz: 30,
  mounds: [
    { x: -22, z: -8, r: 9, h: 2.6 },
    { x: 20, z: 10, r: 11, h: 3.2 },
    { x: 4, z: -16, r: 6, h: 1.4 },
  ],
  // 跳台：從 (x,z) 沿 dir 方向長 len，寬 w，越往前越高
  ramps: [
    { x: -6, z: 12, dir: Math.PI / 2, len: 12, w: 7, h: 2.2 },
    { x: 30, z: -14, dir: -Math.PI * 0.8, len: 10, w: 6, h: 1.8 },
  ],
  height(x, z) {
    let h = 0;
    for (const m of this.mounds) {
      const d2 = (x - m.x) ** 2 + (z - m.z) ** 2;
      h += m.h * Math.exp(-d2 / (m.r * m.r));
    }
    for (const r of this.ramps) {
      const fx = Math.sin(r.dir), fz = Math.cos(r.dir);
      const u = (x - r.x) * fx + (z - r.z) * fz;
      const v = (x - r.x) * fz - (z - r.z) * fx;
      if (u >= 0 && u <= r.len && Math.abs(v) <= r.w / 2) h = Math.max(h, r.h * (u / r.len) ** 1.6);
    }
    return h;
  },
};

/* ------------------------------------------------------------------ */
/* 給物理用的世界介面                                                     */
/* ------------------------------------------------------------------ */
/*
 * 有捷徑的賽道：車子可能在主線上、也可能在捷徑上。
 *   c.br = 目前「走在」哪一條捷徑（-1 = 主線）；在捷徑上時主線的位置用捷徑換算回去，
 *   兩條路之間的分隔島（兩邊都不算路面）就是牆。
 */
export function trackWorld(T) {
  const sf = { h: 0, nx: 0, ny: 1, nz: 0, hole: false };
  const BR = T.branches || [];
  // 找出 (x,z) 所在的捷徑，並在主線上定位（捷徑模式下用換算回去的位置當提示）
  const R = { B: null, b: null, loc: null, onB: false };
  function resolve(c, x, y, z) {
    const B = BR.length ? T.branchAt(x, y, z) : null;
    const b = B ? B._loc : null;
    const brMode = B && c.br === BR.indexOf(B);
    const hint = brMode ? T.indexAt(B.mainS(b)) : c.ti;
    R.B = B;
    R.b = b;
    R.loc = T.locate(x, z, y, hint);
    R.brMode = brMode;
    return R;
  }
  return {
    kind: 'track',
    T,
    probe(c, x, y, z) {
      const { B, b, loc, brMode } = resolve(c, x, y, z);
      if (!brMode) c.ti = loc.i;
      if (B && !loc.hole) {
        const exM = Math.abs(loc.lat) - loc.halfW;
        const exB = Math.abs(b.lat) - b.halfW;
        if (exM > 0 && exB < exM) {
          const s = B.surface(b);
          sf.h = s.h;
          sf.nx = s.nx;
          sf.ny = s.ny;
          sf.nz = s.nz;
          sf.hole = false;
          return sf;
        }
      }
      if (loc.hole) {
        sf.hole = true;
        return sf;
      }
      const s = T.surface(loc);
      sf.h = s.h;
      sf.nx = s.nx;
      sf.ny = s.ny;
      sf.nz = s.nz;
      sf.hole = false;
      return sf;
    },
    // 側牆（缺口上方也有看不見的牆，不會從旁邊掉下去）＋開放賽道的頭尾
    walls(c) {
      const { B, b, loc } = resolve(c, c.x, c.y, c.z);
      const rr = c.st.radius * 0.7;
      const exM = Math.abs(loc.lat) - (loc.halfW - rr);
      const exB = B ? Math.abs(b.lat) - (b.halfW - rr) : Infinity;
      if (exM <= 0) c.br = -1;
      else if (exB <= 0) c.br = BR.indexOf(B);
      const onB = c.br >= 0 && B === BR[c.br] && exM > 0;
      if (onB) {
        const ms = B.mainS(b);
        c.ti = T.indexAt(ms);
        c.s = ms;
        c.bs = b.s;
        c.lat = 0;
        c.halfW = b.halfW;
      } else {
        c.ti = loc.i;
        c.s = loc.s;
        c.lat = loc.lat;
        c.halfW = loc.halfW;
      }
      let hit = 0;
      if (exM > 0 && exB > 0) {
        // 不在任何一條路上：推回比較近的那條
        const useB = B && exB < exM;
        const P = useB ? B : T;
        const L = useB ? b : loc;
        const ex = useB ? exB : exM;
        const sg = Math.sign(L.lat);
        const lx = P.lx[L.i], lz = P.lz[L.i];
        c.x -= lx * ex * sg;
        c.z -= lz * ex * sg;
        const vOut = (c.vx * lx + c.vz * lz) * sg;
        if (vOut > 0) {
          c.vx -= lx * sg * vOut * 1.3;
          c.vz -= lz * sg * vOut * 1.3;
          const k = 1 - Math.min(0.12, vOut * 0.008);
          c.vx *= k;
          c.vz *= k;
          hit = vOut;
        }
        if (!useB) c.lat = sg * (loc.halfW - rr);
      }
      if (!T.closed) {
        const tx = T.tx[loc.i], tz = T.tz[loc.i];
        const vt = c.vx * tx + c.vz * tz;
        if (loc.s < 1.5 && vt < 0) {
          c.vx -= tx * vt * 1.3;
          c.vz -= tz * vt * 1.3;
          hit = Math.max(hit, -vt);
        } else if (loc.s > T.L - 2 && vt > 0) {
          c.vx -= tx * vt * 1.3;
          c.vz -= tz * vt * 1.3;
          hit = Math.max(hit, vt);
        }
      }
      return hit;
    },
  };
}

export function arenaWorld(A = ARENA) {
  const sf = { h: 0, nx: 0, ny: 1, nz: 0, hole: false };
  return {
    kind: 'arena',
    A,
    probe(c, x, y, z) {
      const e = 0.6;
      const h = A.height(x, z);
      const hx = A.height(x + e, z) - A.height(x - e, z);
      const hz = A.height(x, z + e) - A.height(x, z - e);
      let nx = -hx / (2 * e), nz = -hz / (2 * e);
      // 跳台尾端是垂直面，法向量不要被那一格帶歪
      if (Math.abs(nx) > 1.2 || Math.abs(nz) > 1.2) {
        nx = 0;
        nz = 0;
      }
      const l = Math.hypot(nx, 1, nz);
      sf.h = h;
      sf.nx = nx / l;
      sf.ny = 1 / l;
      sf.nz = nz / l;
      sf.hole = false;
      return sf;
    },
    walls(c) {
      let hit = 0;
      const r = c.st.radius;
      const lx = A.hx - r, lz = A.hz - r;
      if (c.x > lx || c.x < -lx) {
        const sg = Math.sign(c.x);
        c.x = sg * lx;
        if (c.vx * sg > 0) {
          hit = Math.abs(c.vx);
          c.vx = -c.vx * 0.45;
        }
      }
      if (c.z > lz || c.z < -lz) {
        const sg = Math.sign(c.z);
        c.z = sg * lz;
        if (c.vz * sg > 0) {
          hit = Math.max(hit, Math.abs(c.vz));
          c.vz = -c.vz * 0.45;
        }
      }
      return hit;
    },
  };
}
