/* 划龍舟 — 河道資料
 *
 * 座標：x = 左右（右為正），d = 沿著河道往前的距離（往上為正）。
 * 河道中心線 center(d) 與河寬 width(d) 用控制點平滑插值；畫面上船往上划。
 * 障礙物的位置用 off 表示：-1 = 左岸邊、0 = 中間、1 = 右岸邊。
 */
export const STEP = 10;
export const REF = 300; // 「好的節奏」大概划得出的速度（單位 / 秒），電腦船的速度以它為基準
export const PRE = 1400; // 起點之前、終點之後多畫一段河
export const POST = 1800;

export const LEVELS = [
  {
    id: 'lake',
    icon: '🏞️',
    theme: 'lake',
    len: 14000,
    par: 55,
    bpm: 56,
    sprint: 66,
    current: 0,
    rivals: [0.78, 0.86],
    center: [[0, 0], [2500, 0], [5000, 220], [7500, -180], [10000, 160], [12500, 0], [14000, 0]],
    width: [[0, 900], [14000, 900]],
    rocks: [[3200, 0.0, 46], [5600, -0.55, 40], [5750, 0.45, 44], [8600, 0.25, 50], [10900, -0.35, 46], [11050, 0.5, 36]],
    logs: [],
    whirls: [],
    rapids: [],
    zong: [[1600, -0.3], [2400, 0.3], [4200, 0.35], [4800, -0.4], [6800, 0], [8000, -0.4], [9800, 0.45], [12300, -0.1]],
    bridges: [7200],
    pavilions: [[3000, -1], [9300, 1]],
  },
  {
    id: 'creek',
    icon: '🌲',
    theme: 'creek',
    len: 20000,
    par: 75,
    bpm: 60,
    sprint: 72,
    current: 25,
    rivals: [0.78, 0.84, 0.89],
    center: [[0, 0], [1500, 0], [3500, 320], [5500, -280], [7500, 240], [9500, -320], [11500, 180], [13500, -220], [15500, 300], [17500, 0], [20000, 0]],
    width: [[0, 780], [3000, 700], [8000, 650], [12000, 700], [16000, 650], [20000, 780]],
    rocks: [
      [2600, -0.3, 48], [3500, 0.55, 52], [4500, 0.0, 44], [5500, -0.5, 50], [6400, 0.35, 46],
      [7500, 0.62, 40], [7650, -0.2, 46], [9000, 0.1, 54], [9500, -0.65, 40], [10600, 0.45, 48],
      [11500, 0.0, 42], [12500, -0.45, 50], [13500, 0.3, 44], [14600, -0.1, 52], [15500, -0.6, 42],
      [15650, 0.55, 40], [17000, 0.2, 48], [18400, -0.3, 44],
    ],
    logs: [[6000, -0.5, 45], [12000, 0.4, -55], [16300, 0, 40]],
    whirls: [],
    rapids: [],
    zong: [[1800, 0.3], [3000, -0.3], [5000, 0.4], [6900, -0.35], [8300, 0.4], [10100, -0.2], [12100, 0.25], [14000, -0.35], [16000, 0.1], [18900, 0.3]],
    bridges: [10800],
    pavilions: [[4000, 1], [15000, -1]],
  },
  {
    id: 'gorge',
    icon: '⛰️',
    theme: 'gorge',
    len: 22000,
    par: 80,
    bpm: 62,
    sprint: 74,
    current: 40,
    rivals: [0.82, 0.88, 0.93],
    center: [[0, 0], [2000, 0], [4000, 200], [6000, -200], [8000, 150], [10000, -150], [12000, 220], [14000, -180], [16000, 200], [18000, -120], [20000, 0], [22000, 0]],
    width: [[0, 720], [2500, 640], [6000, 560], [10000, 620], [14000, 540], [18000, 600], [22000, 720]],
    rocks: [
      [4200, -0.25, 40], [4600, 0.4, 44], [5000, -0.55, 38], [5300, 0.1, 42], [5800, 0.55, 40], [6100, -0.3, 44],
      [7200, 0.0, 50],
      [11100, 0.35, 42], [11500, -0.4, 40], [11900, 0.05, 46], [12300, 0.55, 38], [12600, -0.5, 42], [13000, 0.2, 40],
      [16900, -0.35, 42], [17300, 0.4, 40], [17700, -0.05, 46], [18100, 0.5, 40], [18400, -0.5, 38],
      [20200, 0.2, 48],
    ],
    logs: [[2800, 0.3, -40], [9900, 0.0, 50], [19400, -0.4, 45]],
    whirls: [[8200, 0.42, 120], [9300, -0.45, 112], [14600, 0.38, 122], [15400, -0.32, 108]],
    rapids: [[3800, 6400, 150], [10800, 13200, 170], [16600, 18600, 160]],
    zong: [[2000, -0.3], [3500, 0.35], [5550, -0.15], [7700, -0.45], [10300, 0.4], [12000, -0.3], [14200, -0.4], [16200, 0.3], [17950, 0.15], [21000, -0.2]],
    bridges: [13900],
    pavilions: [],
  },
  {
    id: 'festival',
    icon: '🏮',
    theme: 'festival',
    len: 26000,
    par: 95,
    bpm: 64,
    sprint: 78,
    current: 20,
    rivals: [0.88, 0.94, 0.99],
    center: [[0, 0], [2500, 0], [4500, 260], [6500, -240], [8500, 200], [10500, -280], [12500, 0], [14500, 260], [16500, -200], [18500, 180], [20500, -150], [22500, 0], [26000, 0]],
    width: [[0, 880], [3000, 760], [8000, 660], [13000, 620], [18000, 700], [22000, 820], [26000, 900]],
    rocks: [
      [3300, 0.3, 46], [4600, -0.45, 44], [5600, 0.1, 50], [6700, 0.5, 42], [7600, -0.3, 46], [8600, 0.45, 42],
      [10600, 0.25, 48], [11500, -0.5, 44], [12900, 0.3, 40], [13300, -0.35, 42], [13800, 0.1, 44], [14200, 0.55, 38],
      [15600, -0.2, 48], [16600, 0.5, 42], [18600, -0.45, 46], [19600, 0.2, 44], [20600, -0.1, 50], [21500, 0.5, 40],
    ],
    logs: [[8000, 0.0, -45], [19100, 0.4, 50]],
    whirls: [[9400, -0.42, 118], [17300, 0.42, 118]],
    rapids: [[12600, 14400, 140]],
    zong: [[1500, 0.3], [2600, -0.3], [4000, 0.0], [5100, 0.4], [7100, -0.35], [9000, 0.05], [10000, 0.35], [12200, -0.3], [15000, 0.35], [17000, -0.3], [20100, 0.4], [22800, -0.2]],
    bridges: [6000, 18000],
    pavilions: [[11000, 1], [23500, -1]],
  },
];
export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

// 電腦對手的船（顏色在 art.js）
export const RIVAL_IDS = ['teal', 'gold', 'black'];

/* ---------------------------------------------------------------- */
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
// 控制點之間用 smoothstep：每個控制點的斜率是 0，河道看起來像一段一段的彎
function smoothAt(pts, d) {
  if (d <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [d1, v1] = pts[i];
    if (d <= d1) {
      const [d0, v0] = pts[i - 1];
      const k = (d - d0) / (d1 - d0);
      return v0 + (v1 - v0) * k * k * (3 - 2 * k);
    }
  }
  return pts[pts.length - 1][1];
}

export function compileCourse(def) {
  const d0 = -PRE;
  const n = Math.ceil((def.len + PRE + POST) / STEP) + 1;
  const cx = new Float32Array(n);
  const hw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = d0 + i * STEP;
    cx[i] = smoothAt(def.center, d);
    hw[i] = smoothAt(def.width, d) / 2;
  }
  const at = (arr, d) => {
    let f = (d - d0) / STEP;
    if (f < 0) f = 0;
    if (f > n - 1) f = n - 1;
    const i = f | 0;
    const k = f - i;
    return i + 1 < n ? arr[i] + (arr[i + 1] - arr[i]) * k : arr[i];
  };
  const center = (d) => at(cx, d);
  const half = (d) => at(hw, d);
  const slope = (d) => (center(d + 30) - center(d - 30)) / 60;
  const X = (d, off) => center(d) + off * (half(d) - 30);
  const rapids = def.rapids.map(([a, b, s]) => ({ a, b, s }));
  // 急流強度（兩端 300 漸變）
  const rapid = (d) => {
    let v = 0;
    for (const r of rapids) {
      if (d < r.a - 300 || d > r.b + 300) continue;
      const k = Math.min(1, (d - (r.a - 300)) / 300, (r.b + 300 - d) / 300);
      v = Math.max(v, r.s * Math.max(0, k));
    }
    return v;
  };
  const current = (d) => def.current + rapid(d);

  const rnd = seeded(hashStr(def.id));
  const rocks = def.rocks.map(([d, off, r]) => ({ x: X(d, off), d, r, rot: rnd() * 6.28, seed: (rnd() * 1e9) | 0 }));
  const logs = def.logs.map(([d, off, vx]) => ({ x: X(d, off), d, vx, len: 170, r: 17, rot: rnd() * 0.5 - 0.25 }));
  const whirls = def.whirls.map(([d, off, r]) => ({ x: X(d, off), d, r, dir: rnd() < 0.5 ? -1 : 1 }));
  const zong = def.zong.map(([d, off]) => ({ x: X(d, off), d, ph: rnd() * 6.28 }));
  const C = {
    def,
    id: def.id,
    len: def.len,
    d0,
    dEnd: def.len + POST,
    cx,
    hw,
    center,
    half,
    slope,
    X,
    rapid,
    rapids,
    current,
    rocks,
    logs,
    whirls,
    zong,
    bridges: def.bridges.slice(),
  };
  C.decor = genDecor(C, rnd);
  return C;
}

/* ---------------------------------------------------------------- */
/* 岸上的裝飾（樹、蘆葦、燈籠、觀眾……），位置固定、跟遊戲規則無關             */
/* ---------------------------------------------------------------- */
const THEME_DECOR = {
  lake: [['willow', 0.34], ['tree', 0.22], ['bush', 0.26], ['rockb', 0.08], ['house', 0.1]],
  creek: [['tree', 0.42], ['pine', 0.34], ['bush', 0.16], ['rockb', 0.08]],
  gorge: [['pine', 0.45], ['boulder', 0.4], ['bush', 0.15]],
  festival: [['tree', 0.34], ['bush', 0.2], ['tent', 0.16], ['flag', 0.14], ['house', 0.16]],
};
function pickW(list, r) {
  let s = 0;
  for (const [k, w] of list) {
    s += w;
    if (r < s) return k;
  }
  return list[list.length - 1][0];
}
function genDecor(C, rnd) {
  const def = C.def;
  const th = def.theme;
  const out = [];
  const list = THEME_DECOR[th];
  const dA = C.d0 - 400, dB = C.dEnd + 400;
  const nearStruct = (d, side) => def.pavilions.some(([pd, ps]) => ps === side && Math.abs(pd - d) < 260) || C.bridges.some((bd) => Math.abs(bd - d) < 180);
  for (const side of [-1, 1]) {
    // 遠一點的大東西
    for (let d = dA; d < dB; d += 70 + rnd() * 110) {
      const e = 70 + Math.pow(rnd(), 0.8) * 760; // 離岸邊的距離
      const x = C.center(d) + side * (C.half(d) + e);
      let k = pickW(list, rnd());
      if (e < 160 && (k === 'house' || k === 'tent')) k = 'bush';
      if (nearStruct(d, side) && e < 420) continue;
      out.push({ k, x, d: d + rnd() * 40, s: 0.75 + rnd() * 0.55, rot: rnd() * 6.28, v: rnd(), side });
    }
    // 岸邊：蘆葦、石頭、（湖）荷葉
    for (let d = dA; d < dB; d += 60 + rnd() * 120) {
      const x = C.center(d) + side * (C.half(d) + 6 + rnd() * 26);
      const r = rnd();
      if (th === 'gorge') {
        if (r < 0.5) out.push({ k: 'rockb', x, d, s: 0.6 + rnd() * 0.6, rot: rnd() * 6.28, v: rnd(), side });
      } else if (r < 0.55) out.push({ k: 'reed', x, d, s: 0.7 + rnd() * 0.6, rot: rnd() * 6.28, v: rnd(), side });
      else if (r < 0.7) out.push({ k: 'rockb', x, d, s: 0.45 + rnd() * 0.4, rot: rnd() * 6.28, v: rnd(), side });
    }
    if (th === 'lake') {
      for (let d = dA; d < dB; d += 260 + rnd() * 420) {
        const x = C.center(d) + side * (C.half(d) - 40 - rnd() * 60);
        out.push({ k: 'lotus', x, d, s: 0.8 + rnd() * 0.5, rot: rnd() * 6.28, v: rnd(), side, water: true });
      }
    }
    if (th === 'festival') {
      // 岸邊的燈籠柱
      for (let d = dA; d < dB; d += 230) {
        const x = C.center(d) + side * (C.half(d) + 46);
        out.push({ k: 'lantern', x, d, s: 1, rot: 0, v: rnd(), side });
      }
    }
    // 起點、終點附近的觀眾
    const crowdZones = th === 'festival' ? [[-900, 1400], [def.len - 2600, def.len + 900], [11500, 12600]] : [[-700, 500], [def.len - 900, def.len + 700]];
    for (const [a, b] of crowdZones) {
      for (let d = a; d < b; d += 20 + rnd() * 26) {
        const rows = th === 'festival' ? 4 : 2;
        for (let r = 0; r < rows; r++) {
          if (rnd() < 0.25) continue;
          const x = C.center(d) + side * (C.half(d) + 70 + r * 34 + rnd() * 14);
          out.push({ k: 'person', x, d: d + rnd() * 12, s: 0.9 + rnd() * 0.25, rot: 0, v: rnd(), side });
        }
      }
    }
  }
  for (const [pd, ps] of def.pavilions) {
    out.push({ k: 'pavilion', x: C.center(pd) + ps * (C.half(pd) + 170), d: pd, s: 1, rot: 0, v: rnd(), side: ps });
  }
  out.sort((a, b) => b.d - a.d); // 遠的（上面的）先畫
  return out;
}
