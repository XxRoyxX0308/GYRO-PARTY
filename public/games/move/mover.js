/*
 * 搬家大作戰 — 搬家工人
 *   4 個長相不同的人（帽子、髮型、鬍子、眼鏡、吊帶褲顏色），衣服和帽子是玩家的顏色。
 *   手腳是一整條會彎的管子（每格重新算形狀），不是一節一節的膠囊，所以手肘、膝蓋是圓滑的。
 *   骨盆朝走路方向，上半身轉向抓的地方；手、腳用兩節的 IK，手托在木板底下。
 * 座標：前 +x、上 +y、右 +z
 */
import * as THREE from '../../vendor/three.module.min.js';
import { C, TAU, V, ball, cached, caster, clamp, curve, cyl, finish, lathe, lerp, limb, mix, pipe, rbox, ring, shade, skin, slab, smooth, ico } from './build.js';

const LEG1 = 0.375, LEG2 = 0.375, ANKLE = 0.09; // 大腿、小腿、腳踝離地
const ARM1 = 0.29, ARM2 = 0.32; // 上臂、前臂（到手套中心）
const HIP_Y = 0.83; // 站直時骨盆的高度
export const MOVER_H = 1.76; // 帽子頂端的高度

/* ------------------------------------------------------------------ */
/* 4 個人                                                               */
/* ------------------------------------------------------------------ */
const PEOPLE = [
  { hat: 'cap', skin: '#f8cda6', hair: '#7a4524', pants: '#3f66a6', cut: 'short', brow: 1 },
  { hat: 'beanie', skin: '#efb98d', hair: '#4a2f22', pants: '#c79a5b', cut: 'short', beard: true, brow: 1.25 },
  { hat: 'bandana', skin: '#d99c6c', hair: '#33211b', pants: '#39436b', cut: 'braid', lash: true, brow: 0.8 },
  { hat: 'bucket', skin: '#a0673f', hair: '#231a18', pants: '#4c8076', cut: 'curly', glasses: true, brow: 1 },
];

/* ---- 身體的曲面：a 繞一圈（0 = 正前方）、y 高度（脊椎座標） ---- */
const bodyR = curve([[-0.13, 0.1], [-0.08, 0.148], [0, 0.17], [0.09, 0.172], [0.18, 0.163], [0.27, 0.162], [0.34, 0.15], [0.395, 0.118], [0.435, 0.074], [0.47, 0.056], [0.53, 0.054]]);
const body = (a, y) => {
  const r = bodyR(y);
  return V(Math.cos(a) * r * 0.9, y, Math.sin(a) * r * 1.13);
};
/* ---- 頭的曲面：a 繞一圈、b 仰角 ---- */
const HR = 0.178;
const head = (a, b) => {
  const cb = Math.cos(b), y = Math.sin(b);
  let k = HR * (1 - 0.13 * smooth(-0.35, -1, y)); // 下巴收一點
  k *= 1 + 0.035 * Math.exp(-(((y + 0.3) / 0.28) ** 2)); // 臉頰鼓一點
  return V(Math.cos(a) * cb * k * 0.97, y * HR * 1.0, Math.sin(a) * cb * k);
};
// 曲面上的一點 + 朝外的方向（放眼睛、鈕扣）
const onSurf = (S, a, b, h = 0) => {
  const e = 1e-3;
  const p = S(a, b), n = S(a, b + e).sub(S(a, b - e)).cross(S(a + e, b).sub(S(a - e, b))).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), n);
  return new THREE.Matrix4().compose(p.addScaledVector(n, h), q, V(1, 1, 1));
};
const ribbon = (S, pts, w, off = 0.008, n = 16) => {
  const c = new THREE.CatmullRomCurve3(pts.map(([a, y]) => V(a, y, 0)), false, 'catmullrom', 0.5);
  return skin(S, (u, v) => {
    const p = c.getPoint(u), t = c.getTangent(u);
    const r = Math.max(0.05, Math.hypot(S(p.x, p.y).x, S(p.x, p.y).z)); // 角度 → 公尺
    const tx = t.x * r, l = Math.hypot(tx, t.y) || 1;
    return [p.x + ((t.y / l) * (0.5 - v) * w) / r, p.y - (tx / l) * (0.5 - v) * w];
  }, { nu: n, nv: 2, off });
};

function buildTorso(hex, P) {
  return cached(`mv-torso-${hex}-${P.hat}`, (M) => {
    const shirt = C(hex), pants = C(P.pants), dark = shade(P.pants, -0.28), lite = shade(P.pants, 0.07);
    // 衣服
    M.add('matte', skin(body, (u, v) => [u * TAU, lerp(-0.1, 0.45, v)], { nu: 28, nv: 18, off: 0, closed: true }), (x, y, z, n, o) => o.copy(shirt).multiplyScalar(0.86 + 0.14 * smooth(-0.6, 0.5, n.y)));
    // 肩頭（跟袖子一樣粗，接起來才是圓的）
    for (const s of [1, -1]) M.add('matte', ball(0.0745, 18, 14), hex, 0, 0.325, s * 0.158);
    // 領口
    M.add('matte', skin(body, (u, v) => [u * TAU, lerp(0.418, 0.447, v)], { nu: 24, nv: 2, off: 0.007, closed: true }), shade(hex, -0.22));
    // 脖子
    M.add('matte', lathe([[0.056, 0.4], [0.052, 0.46], [0.056, 0.56]], 16), mix(P.skin, '#b5603a', 0.14));
    // 吊帶褲：腰身
    M.add('matte', skin(body, (u, v) => [u * TAU, lerp(-0.12, 0.125, v)], { nu: 28, nv: 8, off: 0.011, closed: true }), pants);
    // 前胸片、後背片
    const bib = (a0, w0, w1, y0, y1) => skin(body, (u, v) => {
      const k = smooth(0, 1, v);
      return [a0 + (u * 2 - 1) * lerp(w0, w1, k) , lerp(y0, y1, v)];
    }, { nu: 12, nv: 8, off: 0.013 });
    M.add('matte', bib(0, 1.05, 0.55, 0.1, 0.315), pants);
    M.add('matte', bib(Math.PI, 1.0, 0.3, 0.1, 0.24), pants);
    // 胸前口袋（車線用亮一點的邊）
    M.add('matte', skin(body, (u, v) => [(u * 2 - 1) * 0.33, lerp(0.17, 0.265, v)], { nu: 8, nv: 5, off: 0.02 }), lite);
    M.add('matte', skin(body, (u, v) => [(u * 2 - 1) * 0.33, lerp(0.248, 0.266, v)], { nu: 8, nv: 1, off: 0.024 }), dark);
    // 口袋裡的鉛筆
    M.add('satin', cyl(0.007, 0.007, 0.09, 6), '#ffb52e', 0.176, 0.275, 0.03, 0, 0, 0.06);
    // 吊帶：背後交叉、越過肩膀
    for (const s of [1, -1]) {
      M.add('matte', ribbon(body, [[Math.PI + s * 0.12, 0.205], [Math.PI - s * 0.42, 0.33], [Math.PI - s * 0.95, 0.405], [Math.PI - s * 1.6, 0.418], [Math.PI - s * 2.2, 0.395], [Math.PI - s * 2.72, 0.3]], 0.044, 0.014, 26), dark);
      M.add('metal', cyl(0.017, 0.017, 0.012, 12).rotateZ(Math.PI / 2), '#f2cf6b', onSurf(body, s * 0.42, 0.292, 0.024));
    }
    M.add('satin', rbox(0.014, 0.05, 0.05, 0.006, 1), '#8a5a34', onSurf(body, Math.PI, 0.232, 0.018));
    // 工具腰帶
    M.add('satin', skin(body, (u, v) => [u * TAU, lerp(-0.012, 0.034, v)], { nu: 28, nv: 2, off: 0.024, closed: true }), '#6e4427');
    M.add('metal', rbox(0.014, 0.046, 0.058, 0.006, 1), '#e9c45c', onSurf(body, 0, 0.011, 0.028));
    M.add('metal', rbox(0.016, 0.024, 0.032, 0.004, 1), '#6e4427', onSurf(body, 0, 0.011, 0.031));
    // 腰包：捲尺、螺絲起子（右後方）、膠帶（左後方）
    M.at(onSurf(body, 2.15, -0.012, 0.055), () => {
      M.add('satin', rbox(0.062, 0.1, 0.1, 0.018, 2), '#8a5a34');
      M.add('satin', rbox(0.07, 0.03, 0.108, 0.012, 1), '#6e4427', 0, 0.04, 0);
      M.add('gloss', limb([[0, 0.03, 0.022], [0, 0.105, 0.026]], [0.013, 0.016], { round: 8, seg: 2 }), '#e8413c');
      M.add('gloss', limb([[0.004, 0.03, -0.022], [0.004, 0.085, -0.026]], [0.011, 0.014], { round: 8, seg: 2 }), '#ffc83d');
    });
    M.at(onSurf(body, -2.15, -0.03, 0.045), () => {
      M.add('satin', lathe([[0.028, -0.02], [0.028, 0.02], [0.05, 0.02], [0.052, 0.015], [0.052, -0.015], [0.05, -0.02], [0.028, -0.02]], 20, 'x'), '#d8b071');
    });
  });
}
function buildPelvis(P) {
  return cached('mv-pelvis-' + P.hat, (M) => {
    const S = (a, b) => V(Math.cos(a) * Math.cos(b) * 0.152, Math.sin(b) * 0.125, Math.sin(a) * Math.cos(b) * 0.186);
    M.add('matte', skin(S, (u, v) => [u * TAU, lerp(-1.55, 1.2, v)], { nu: 24, nv: 12, off: 0, closed: true }), P.pants);
    for (const s of [1, -1]) {
      // 後口袋
      M.add('matte', skin(S, (u, v) => [Math.PI + s * lerp(0.2, 0.78, u), lerp(-0.6, 0.12, v)], { nu: 6, nv: 6, off: 0.009 }), shade(P.pants, 0.07));
      M.add('matte', skin(S, (u, v) => [Math.PI + s * lerp(0.2, 0.78, u), lerp(-0.02, 0.13, v)], { nu: 6, nv: 1, off: 0.013 }), shade(P.pants, -0.28));
    }
  });
}

/* ------------------------------------------------------------------ */
/* 頭                                                                   */
/* ------------------------------------------------------------------ */
function buildHead(hex, P) {
  return cached(`mv-head-${hex}-${P.hat}`, (M) => {
    const sk = C(P.skin), blush = mix(P.skin, '#ff5a4d', 0.34), lip = mix(P.skin, '#7a1f1f', 0.72);
    M.add('matte', skin(head, (u, v) => [u * TAU, lerp(-1.57, 1.57, v)], { nu: 30, nv: 20, off: 0, closed: true, openLo: true, openHi: true }), (x, y, z, n, o) => {
      o.copy(sk);
      // 腮紅：慢慢暈開
      for (const s of [1, -1]) {
        const d = Math.hypot(y + 0.045, z - s * 0.108, (x - 0.125) * 0.6);
        o.lerp(blush, 0.75 * smooth(0.062, 0.018, d));
      }
    });
    for (const s of [1, -1]) {
      // 耳朵
      M.add('matte', ball(0.042, 14, 10), sk, -0.012, -0.018, s * 0.178, 0, s * 0.35, 0, 0.72, 1.12, 0.52);
      M.add('matte', ball(0.024, 10, 8), blush, 0.002, -0.018, s * 0.196, 0, s * 0.35, 0, 0.7, 1.15, 0.4);
      // 眼睛：白眼球 + 大瞳孔 + 反光
      const e = onSurf(head, s * 0.37, 0.0, -0.006);
      M.at(e, () => {
        M.add('gloss', ball(0.036, 16, 12), '#ffffff', 0, 0, 0, 0, 0, 0, 0.5, 1.24, 0.92);
        M.add('gloss', ball(0.0245, 14, 10), '#221a1c', 0.0085, -0.001, -s * 0.004, 0, 0, 0, 0.5, 1.3, 0.96);
        M.add('glow', ball(0.0075, 8, 6), '#ffffff', 0.0205, 0.014, -s * 0.001 + 0.006, 0, 0, 0, 0.5, 1, 1);
        if (P.lash) for (const k of [0, 1, 2]) M.add('matte', limb([[0.004, 0.034 - k * 0.011, s * (0.019 + k * 0.007)], [0.008, 0.052 - k * 0.013, s * (0.031 + k * 0.009)]], [0.004, 0.002], { round: 5, seg: 1 }), '#221a1c');
      });
      // 眉毛
      const bw = 0.0085 * P.brow;
      M.add('matte', limb([0, 0.5, 1].map((k) => onSurf(head, s * lerp(0.2, 0.55, k), 0.36 - k * 0.07 + Math.sin(k * 2.6) * 0.045, 0.006).elements.slice(12, 15)), [bw, bw * 1.25, bw * 0.7], { round: 7, seg: 6 }), P.hair);
    }
    // 鼻子
    M.add('matte', ball(0.03, 14, 10), mix(P.skin, '#ff6a50', 0.16), head(0, -0.14).x + 0.008, -0.034, 0, 0, 0, 0, 0.9, 0.88, 1.08);
    // 嘴巴：張嘴笑
    const my = P.beard ? -0.47 : -0.44;
    const off = P.beard ? 0.046 : 0.002;
    M.add('matte', skin(head, (u, v) => {
      const a = (u * 2 - 1) * 0.3;
      const top = my + 0.05 * (u * 2 - 1) ** 2, dep = 0.2 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2));
      return [a, lerp(top - dep, top, v)];
    }, { nu: 14, nv: 5, off }), lip);
    M.add('gloss', skin(head, (u, v) => {
      const a = (u * 2 - 1) * 0.23;
      const top = my - 0.004 + 0.05 * (u * 2 - 1) ** 2;
      return [a, lerp(top - 0.062, top - 0.008, v)];
    }, { nu: 10, nv: 2, off: off + 0.004 }), '#ffffff');

    /* 鬍子 */
    if (P.beard) {
      M.add('matte', skin(head, (u, v) => {
        const a = (u * 2 - 1) * 1.62, k = Math.abs(u * 2 - 1);
        const top = lerp(-0.3, 0.12, smooth(0.38, 1, k)) + 0.03 * Math.cos(a * 9);
        return [a, lerp(-1.25, top, v)];
      }, { nu: 34, nv: 12, off: (u, v) => 0.012 + 0.02 * smooth(0, 0.5, v) * smooth(1, 0.55, v) }), (x, y, z, n, o) => o.set(P.hair).multiplyScalar(0.82 + 0.4 * smooth(-0.18, 0.02, y)));
    }
    /* 頭髮：帽子底下露出來的部分 */
    const hairC = (x, y, z, n, o) => o.set(P.hair).multiplyScalar(0.8 + 0.4 * smooth(-0.1, 0.12, y));
    if (P.cut === 'curly') {
      // 一球一球的捲髮
      for (let i = 0; i < 13; i++) for (let j = 0; j < 3; j++) {
        const a = lerp(1.28, TAU - 1.28, (i + (j % 2) * 0.5) / 12.5);
        const p = head(a, 0.22 - j * 0.27);
        M.add('matte', ico(0.045, 0), hairC, p.x * 1.03, p.y, p.z * 1.03);
      }
    } else {
      M.add('matte', skin(head, (u, v) => {
        const a = lerp(1.12, TAU - 1.12, u), k = Math.abs(u * 2 - 1);
        const low = lerp(-0.52, -0.08, smooth(0.62, 0.74, k)) - 0.2 * smooth(0.86, 1, k) + 0.035 * Math.sin(u * 60);
        return [a, lerp(low, 0.62, v)];
      }, { nu: 40, nv: 8, off: (u, v) => 0.019 - 0.01 * v }), hairC);
    }
    if (P.cut === 'braid') {
      // 辮子垂在背後
      const at = (k) => V(-0.17 - 0.055 * Math.sin(k * 2.2), -0.07 - k * 0.3, 0.02 * Math.sin(k * 3));
      for (let i = 0; i < 6; i++) {
        const p = at(i / 5.5), r = 0.044 - i * 0.0035;
        M.add('matte', ball(r, 12, 9), hairC, p.x, p.y, p.z + (i % 2 ? 0.01 : -0.01), i % 2 ? 0.4 : -0.4, 0, 0, 0.95, 0.86, 1.1);
      }
      const q = at(1.06), t = at(1.32);
      M.add('matte', ring(0.02, 0.011, 7, 14), hex, q.x, q.y, q.z, Math.PI / 2, 0, 0);
      M.add('matte', limb([q.toArray(), t.toArray()], [0.018, 0.03], { round: 9, seg: 3 }), P.hair);
      for (const s of [1, -1]) M.add('metal', ball(0.011, 8, 6), '#ffd76a', 0, -0.066, s * 0.186);
    }
    if (P.glasses) {
      for (const s of [1, -1]) {
        const m = onSurf(head, s * 0.37, 0.0, 0.026);
        M.add('gloss', ring(0.049, 0.0075, 8, 26).rotateY(Math.PI / 2), '#2a2430', m);
        M.add('gloss', pipe([[0.158, 0.005, s * 0.108], [0.09, 0.005, s * 0.186], [-0.01, 0.0, s * 0.186]], 0.0065, 6, 6), '#2a2430');
      }
      M.add('gloss', pipe([[0.196, 0.006, -0.021], [0.204, 0.012, 0], [0.196, 0.006, 0.021]], 0.0065, 4, 6), '#2a2430');
    }
    buildHat(M, hex, P);
  });
}
function buildHat(M, hex, P) {
  const c = C(hex), dk = shade(hex, -0.24), lt = shade(hex, 0.3);
  if (P.hat === 'cap') {
    // 棒球帽：六片縫線、弧形帽簷、前面白色的紙箱標誌
    const low = (a) => 0.5 - 0.27 * (1 - Math.cos(a)) * 0.5;
    const top = (a, b) => head(a, b).multiply(V(1, 1 + 0.05 * smooth(0.6, 1.5, b), 1));
    M.add('matte', skin(top, (u, v) => [u * TAU, lerp(low(u * TAU), 1.56, v)], { nu: 36, nv: 12, off: (u, v) => 0.017 + 0.0035 * Math.abs(Math.sin(u * TAU * 1.5)) ** 0.35 * (1 - v), closed: true }), c);
    M.add('matte', skin(top, (u, v) => [u * TAU, lerp(low(u * TAU), low(u * TAU) + 0.12, v)], { nu: 36, nv: 1, off: 0.022, closed: true }), dk);
    M.add('matte', ball(0.018, 10, 7), dk, 0, HR * 1.05 + 0.017, 0, 0, 0, 0, 1, 0.55, 1);
    const pts = [];
    const N = 14, A = 1.22;
    for (let i = 0; i <= N; i++) {
      const a = lerp(-A, A, i / N), p = head(a, 0.5);
      pts.push([p.x + 0.012, p.z * 1.05]);
    }
    for (let i = N; i >= 0; i--) {
      const a = lerp(-A, A, i / N), p = head(a, 0.5);
      pts.push([p.x + 0.018 + 0.115 * Math.cos((a / A) * 1.5) ** 0.62, p.z * 1.08]);
    }
    const g = slab(pts, 0.018, 0.006);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) + 0.098 - 1.5 * q.getZ(i) ** 2 - 0.16 * Math.max(0, q.getX(i) - 0.1));
    g.computeVertexNormals();
    M.add('matte', g, dk);
    // 標誌
    M.add('matte', skin(top, (u, v) => {
      const a = u * 2 - 1, b = v * 2 - 1, k = 1 / Math.max(1, Math.hypot(a, b));
      return [a * k * 0.34, 0.83 + b * k * 0.21];
    }, { nu: 14, nv: 10, off: 0.0235 }), '#ffffff');
    M.add('matte', skin(top, (u, v) => [(u * 2 - 1) * 0.17, 0.83 + (v * 2 - 1) * 0.105], { nu: 4, nv: 4, off: 0.028 }), '#c98f4e');
    M.add('matte', skin(top, (u, v) => [(u * 2 - 1) * 0.045, 0.83 + (v * 2 - 1) * 0.105], { nu: 2, nv: 4, off: 0.031 }), '#f1dcae');
  } else if (P.hat === 'beanie') {
    // 毛帽：直條紋、反摺、毛球
    const top = (a, b) => head(a, b).multiply(V(1, 1 + 0.1 * smooth(0.4, 1.5, b), 1));
    M.add('matte', skin(top, (u, v) => [u * TAU, lerp(0.4, 1.56, v)], { fine: 1, nu: 36, nv: 6, off: (u, v) => 0.016 + 0.006 * Math.cos(u * TAU * 18) * (1 - v * 0.8), closed: true }), (x, y, z, n, o) => o.copy(c).multiplyScalar(0.8 + 0.2 * smooth(0.168, 0.196, Math.hypot(x, z)) + 0.12 * smooth(0.1, 0.18, y)));
    M.add('matte', skin(top, (u, v) => [u * TAU, lerp(0.34, 0.68, v)], { fine: 1, nu: 36, nv: 3, off: (u, v) => 0.027 + 0.004 * Math.cos(u * TAU * 18) + 0.007 * Math.sin(v * Math.PI), closed: true }), dk);
    for (let i = 0; i < 12; i++) {
      const y = 1 - ((i + 0.5) / 12) * 2, a = i * 2.4, r = Math.sqrt(1 - y * y);
      M.add('matte', ico(0.022, 0), i % 2 ? '#ffffff' : '#eef1f6', Math.cos(a) * r * 0.026, HR * 1.1 + 0.03 + y * 0.022, Math.sin(a) * r * 0.026);
    }
  } else if (P.hat === 'bandana') {
    // 頭巾：白點點、後面打結
    const low = (a) => lerp(0.46, 0.02, (1 - Math.cos(a)) * 0.5);
    M.add('matte', skin(head, (u, v) => [u * TAU, lerp(low(u * TAU), 1.56, v)], { nu: 32, nv: 12, off: (u, v) => 0.024 + 0.003 * Math.sin(v * 9 + u * 20), closed: true }), c);
    M.add('matte', skin(head, (u, v) => [u * TAU, lerp(low(u * TAU), low(u * TAU) + 0.13, v)], { nu: 32, nv: 2, off: 0.031, closed: true }), dk);
    for (let j = 0; j < 4; j++) {
      const n = [8, 7, 4, 1][j];
      for (let i = 0; i < n; i++) {
        const a = ((i + (j % 2) * 0.5) / n) * TAU, b = Math.max(low(a) + 0.28, 0.42 + j * 0.34);
        M.add('matte', ball(0.0125, 8, 6), '#ffffff', onSurf(head, a, Math.min(b, 1.5), 0.026).multiply(new THREE.Matrix4().makeScale(0.35, 1, 1)));
      }
    }
    M.add('matte', ball(0.033, 12, 9), dk, -0.204, -0.0, 0, 0, 0, 0, 0.8, 0.85, 1);
    for (const s of [1, -1]) M.add('matte', limb([[-0.2, 0, s * 0.01], [-0.228, -0.05, s * 0.05], [-0.222, -0.13, s * 0.082]], [0.016, 0.034, 0.024], { round: 8, flat: [1, 0.28], up: [1, 0, 0] }), c);
  } else {
    // 漁夫帽
    const top = (a, b) => {
      const p = head(a, b);
      p.y = Math.min(p.y * 1.1, 0.172 + 0.01 * smooth(0.9, 1.5, b));
      return p;
    };
    M.add('matte', skin(top, (u, v) => [u * TAU, lerp(0.44, 1.56, v)], { nu: 32, nv: 14, off: 0.022, closed: true }), c);
    M.add('matte', skin(top, (u, v) => [u * TAU, lerp(0.47, 0.64, v)], { nu: 32, nv: 2, off: 0.028, closed: true }), lt);
    const b = lathe([[0.174, 0.098], [0.205, 0.094], [0.238, 0.076], [0.262, 0.05], [0.264, 0.042], [0.256, 0.041], [0.233, 0.064], [0.202, 0.08], [0.168, 0.084]], 36);
    M.add('matte', b, (x, y, z, n, o) => o.copy(n.y < -0.1 ? dk : c).multiplyScalar(Math.abs((Math.hypot(x, z) * 60) % 1 - 0.5) < 0.09 && n.y > 0 ? 0.82 : 1));
  }
}

/* ---- 手套、靴子 ---- */
const buildGlove = (hex) =>
  cached('mv-glove-' + hex, (M) => {
    const g = '#fbf6ea';
    // 掌心朝上托著：手指往前（+x）、微微彎上來
    M.add('matte', rbox(0.098, 0.05, 0.1, 0.024, 3), g, 0.004, -0.006, 0);
    for (let k = 0; k < 4; k++) {
      const z = -0.036 + k * 0.024, l = [0.05, 0.062, 0.06, 0.046][k];
      M.add('matte', limb([[0.035, -0.008, z], [0.035 + l * 0.7, -0.008, z * 1.08], [0.035 + l, 0.012, z * 1.1]], [0.0155, 0.0155, 0.0135], { round: 8, seg: 6 }), g);
    }
    M.add('matte', skin((a, y) => V(-0.05 + y, Math.cos(a) * 0.034, Math.sin(a) * 0.044), (u, v) => [u * TAU, lerp(-0.034, 0.014, v)], { nu: 18, nv: 3, off: 0.006, closed: true }), hex);
  });
const buildThumb = () => cached('mv-thumb', (M) => M.add('matte', limb([[-0.012, 0, 0], [0.014, 0.012, 0.022], [0.034, 0.03, 0.026]], [0.017, 0.0175, 0.0145], { round: 8, seg: 6 }), '#fbf6ea'));
const buildBoot = () =>
  cached('mv-boot', (M) => {
    // y = 0 是地面，腳踝在原點正上方
    const out = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU, cx = Math.cos(a), k = cx > 0 ? 0.128 : 0.075;
      out.push([0.028 + cx * k, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8 * (0.058 + 0.008 * cx)]);
    }
    M.add('matte', slab(out, 0.03, 0.007), '#33291f', 0, 0.015, 0);
    M.add('matte', slab(out.map(([x, z]) => [x * 0.98, z * 0.97]), 0.014, 0.004), '#efe3c8', 0, 0.034, 0);
    const lea = (x, y, z, n, o) => o.set('#c07f3e').multiplyScalar(0.78 + 0.26 * smooth(0.03, 0.12, y));
    M.add('satin', limb([[-0.022, 0.066, 0], [0.04, 0.066, 0], [0.108, 0.056, 0]], [0.056, 0.055, 0.044], { round: 16, seg: 10, flat: [1, 0.86], up: [0, 1, 0] }), lea);
    M.add('satin', lathe([[0.056, 0.06], [0.057, 0.1], [0.06, 0.128], [0.064, 0.14], [0.058, 0.15], [0.048, 0.146]], 18), lea, -0.012, 0, 0);
    M.add('satin', skin((a, b) => V(0.108 + Math.cos(a) * Math.cos(b) * 0.045, 0.056 + Math.sin(b) * 0.04, Math.sin(a) * Math.cos(b) * 0.046), (u, v) => [(u * 2 - 1) * 1.7, lerp(-0.4, 1.3, v)], { nu: 12, nv: 7, off: 0.004 }), '#93592a');
    for (let k = 0; k < 3; k++) M.add('matte', limb([[0.03 + k * 0.022, 0.115 - k * 0.01, -0.03], [0.034 + k * 0.022, 0.126 - k * 0.012, 0], [0.03 + k * 0.022, 0.115 - k * 0.01, 0.03]], 0.0055, { round: 6, seg: 6 }), '#f6e7bd');
  });

/* ------------------------------------------------------------------ */
/* 會彎的手腳：肩膀 → 手肘 → 手腕，一整條平滑的管子                             */
/*   prof = [[t, 半徑, 顏色], ...]，t 從 0 到 1；兩個一樣的 t = 硬邊（袖口）     */
/* ------------------------------------------------------------------ */
const _d1 = V(0, 0, 0), _d2 = V(0, 0, 0), _n = V(0, 0, 0), _t = V(0, 0, 0), _m = V(0, 0, 0), _p = V(0, 0, 0), _q = V(0, 0, 0);
class Bendy {
  constructor(prof, L) {
    const R = (this.R = 9);
    const rows = [];
    for (let k = 0; k < prof.length - 1; k++) {
      const [t0, r0, c0] = prof[k], [t1, r1, c1] = prof[k + 1];
      const sl = t1 - t0 < 1e-6 ? null : (r1 - r0) / ((t1 - t0) * L);
      const n = sl == null ? 1 : Math.max(1, Math.ceil((t1 - t0) / 0.085));
      for (let i = 0; i <= n; i++) rows.push([lerp(t0, t1, i / n), lerp(r0, r1, i / n), C(c0).lerp(C(c1), i / n), sl == null ? (r1 > r0 ? -1e3 : 1e3) : sl]);
    }
    this.rows = rows;
    const nv = rows.length * (R + 1);
    this.pos = new Float32Array(nv * 3);
    this.nor = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3), idx = [];
    rows.forEach((w, j) => {
      for (let i = 0; i <= R; i++) {
        w[2].toArray(col, (j * (R + 1) + i) * 3);
        if (j && i && !(rows[j - 1][0] === w[0] && rows[j - 1][1] === w[1])) {
          const v = j * (R + 1) + i, u = v - R - 1;
          idx.push(u - 1, v - 1, u, v - 1, v, u);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, finish('matte'));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.cs = [];
    for (let i = 0; i <= R; i++) this.cs.push([Math.cos((i / R) * TAU), Math.sin((i / R) * TAU)]);
  }
  // A 根部、K 關節、B 末端
  set(A, K, B) {
    _d1.subVectors(K, A);
    _d2.subVectors(B, K);
    const l1 = _d1.length() || 1e-4, l2 = _d2.length() || 1e-4;
    _d1.divideScalar(l1);
    _d2.divideScalar(l2);
    const L = l1 + l2, d = Math.min(l1, l2) * 0.5;
    _n.crossVectors(_d1, _d2);
    if (_n.lengthSq() < 1e-6) _n.set(0, 0, 1).addScaledVector(_d1, -_d1.z);
    _n.normalize();
    const { rows, R, pos, nor, cs } = this;
    let o = 0;
    for (const [t, r, , sl] of rows) {
      const s = t * L;
      if (s <= l1 - d) {
        _p.copy(A).addScaledVector(_d1, s);
        _t.copy(_d1);
      } else if (s >= l1 + d) {
        _p.copy(K).addScaledVector(_d2, s - l1);
        _t.copy(_d2);
      } else {
        // 關節附近用二次曲線轉過去
        const u = (s - (l1 - d)) / (2 * d);
        _p.copy(K).addScaledVector(_d1, -d * (1 - u) * (1 - u)).addScaledVector(_d2, d * u * u);
        _t.copy(_d1).multiplyScalar(1 - u).addScaledVector(_d2, u).normalize();
      }
      _m.crossVectors(_n, _t);
      const k = 1 / Math.sqrt(1 + sl * sl), kt = -sl * k;
      for (let i = 0; i <= R; i++, o += 3) {
        const [c, s2] = cs[i];
        // 繞著切線一圈：n、m 兩個方向
        _q.set(_n.x * c + _m.x * s2, _n.y * c + _m.y * s2, _n.z * c + _m.z * s2);
        pos[o] = _p.x + _q.x * r;
        pos[o + 1] = _p.y + _q.y * r;
        pos[o + 2] = _p.z + _q.z * r;
        nor[o] = _q.x * k + _t.x * kt;
        nor[o + 1] = _q.y * k + _t.y * kt;
        nor[o + 2] = _q.z * k + _t.z * kt;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

// 兩節的 IK：根 a、目標 t、兩段長、關節要往 pole 的方向彎 → 關節位置寫進 out
const _ikD = V(0, 0, 0), _ikN = V(0, 0, 0);
function solveIK(a, t, l1, l2, pole, out) {
  const dir = _ikD.subVectors(t, a);
  let d = dir.length();
  if (d < 1e-5) {
    dir.set(0, -1, 0);
    d = 1e-5;
  } else dir.divideScalar(d);
  // 搆不到就把手臂伸直（稍微拉長一點），手才會一直抓著
  const k = Math.max(1, d / ((l1 + l2) * 0.999));
  const L1 = l1 * k, L2 = l2 * k;
  const dd = Math.max(d, Math.abs(L1 - L2) + 1e-3);
  const cosA = clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1);
  const n = _ikN.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
  n.normalize();
  return out.copy(a).addScaledVector(dir, L1 * cosA).addScaledVector(n, L1 * Math.sqrt(1 - cosA * cosA));
}

/* hex 玩家顏色；who 第幾個人（0~3，決定長相） */
export function buildMover(hex, who = 0) {
  const P = PEOPLE[((who % 4) + 4) % 4];
  const g = new THREE.Group();
  const hips = new THREE.Group();
  g.add(hips);
  hips.add(buildPelvis(P).group());
  // 上半身：先轉（Y）再彎腰（Z）
  const spine = new THREE.Group();
  spine.rotation.order = 'YZX';
  spine.position.y = 0.06;
  hips.add(spine);
  spine.add(buildTorso(hex, P).group());
  const shoulder = [0.158, -0.158].map((z) => V(0, 0.325, z));
  const headG = new THREE.Group();
  headG.position.y = 0.648;
  headG.scale.setScalar(1.09);
  spine.add(headG);
  headG.add(buildHead(hex, P).group());
  // 影子：身體、頭、帽子用簡單的橢球代替（手腳的管子自己投影）
  const sb = caster(ball(0.2));
  sb.scale.set(0.85, 1.7, 1);
  sb.position.y = 0.14;
  spine.add(sb);
  const hb = caster(ball(P.hat === 'bucket' ? 0.24 : 0.2));
  if (P.hat === 'bucket') hb.scale.y = 0.75;
  headG.add(hb);
  const top = new THREE.Object3D(); // 名牌放在這上面
  top.position.y = 0.42;
  headG.add(top);

  const cloth = C(hex), hem = shade(hex, -0.22), sk = P.skin, cuff = shade(P.pants, 0.2);
  const legs = [0, 1].map(() => {
    const leg = new Bendy([[0, 0.05, P.pants], [0.05, 0.09, P.pants], [0.4, 0.083, P.pants], [0.84, 0.071, P.pants], [0.84, 0.079, cuff], [0.96, 0.08, cuff], [0.965, 0.06, cuff], [1, 0.05, cuff]], LEG1 + LEG2);
    const boot = buildBoot().group();
    g.add(leg.mesh, boot);
    return { leg, boot };
  });
  const arms = [0, 1].map(() => {
    const arm = new Bendy([[0, 0.074, cloth], [0.36, 0.07, cloth], [0.36, 0.0745, hem], [0.415, 0.0745, hem], [0.42, 0.05, hem], [0.42, 0.047, sk], [0.62, 0.046, sk], [0.92, 0.034, sk], [1, 0.034, sk]], ARM1 + ARM2);
    const hand = buildGlove(hex).group();
    const thumb = buildThumb().group();
    hand.add(thumb);
    g.add(arm.mesh, hand);
    return { arm, hand, thumb };
  });

  const N = () => new THREE.Vector3();
  const sh = [N(), N()], elbow = N(), wrist = N(), pole = N(), hipJ = N(), ankle = N(), knee = N(), mid = N();
  let sCrouch = 0, sDuck = 0, sTwist = 0, first = true;

  return {
    obj: g,
    top,
    // 只丟會動的手腳；其他幾何是共用的
    dispose() {
      for (const l of legs) l.leg.mesh.geometry.dispose();
      for (const a of arms) a.arm.mesh.geometry.dispose();
      sb.geometry.dispose();
      hb.geometry.dispose();
    },
    /*
     * o.hands   兩隻手要抓的位置（g 的本地座標）
     * o.ground  (dx) => 往前 dx 那裡的地面高度（g 的本地座標）
     * o.ph      走路相位；o.walk 走路的幅度 0~1
     * o.duck    頭要壓低多少（公尺，過低的橫樑）
     * o.dt      這格的時間
     */
    pose(o) {
      const dt = first ? 1 : Math.min(0.1, o.dt);
      first = false;
      const { hands, walk, ph } = o;
      // 腳步
      const fx = [Math.sin(ph) * 0.19 * walk, -Math.sin(ph) * 0.19 * walk];
      const lift = [Math.max(0, Math.cos(ph)) * 0.1 * walk, Math.max(0, -Math.cos(ph)) * 0.1 * walk];
      const gy = [o.ground(fx[0] + 0.03), o.ground(fx[1] + 0.03)];
      // 手太低 → 蹲下；頭頂有東西 → 先彎膝蓋，不夠再彎腰
      const handLow = Math.min(hands[0].y, hands[1].y);
      sCrouch += (clamp(0.88 - handLow, 0, 0.42) - sCrouch) * Math.min(1, dt * 10);
      sDuck += ((o.duck || 0) - sDuck) * Math.min(1, dt * 8);
      const legDuck = Math.min(sDuck, 0.28);
      const bend = Math.acos(clamp(1 - (sDuck - legDuck) / 0.72, Math.cos(1.05), 1));
      const drop = Math.max(sCrouch, legDuck);
      const gMin = Math.min(gy[0], gy[1]);
      const bob = walk * 0.03 * (1 - Math.abs(Math.cos(ph)));
      let hy = (gy[0] + gy[1]) / 2 + HIP_Y - drop - bob;
      hy = Math.min(hy, gMin + ANKLE + 0.05 + (LEG1 + LEG2) * 0.985);
      const lean = bend + sCrouch * 0.45 + walk * 0.06;
      hips.position.set(-Math.sin(lean) * 0.1, hy, 0);
      hips.rotation.set(Math.sin(ph) * 0.035 * walk, Math.sin(ph) * 0.12 * walk, 0);
      // 上半身轉向兩隻手中間（在身後的話就不轉：像抬擔架）
      mid.addVectors(hands[0], hands[1]).multiplyScalar(0.5);
      const tw = mid.x > -0.12 ? clamp(Math.atan2(-mid.z, Math.max(0.1, mid.x)), -1.15, 1.15) : 0;
      sTwist += (tw - sTwist) * Math.min(1, dt * 6);
      spine.rotation.set(0, sTwist - hips.rotation.y, -lean);
      headG.rotation.set(0, -sTwist * 0.45, lean * 0.55);
      hips.updateMatrix();
      spine.updateMatrix();
      for (let k = 0; k < 2; k++) sh[k].copy(shoulder[k]).applyMatrix4(spine.matrix).applyMatrix4(hips.matrix);
      // 哪隻手抓哪裡：總距離短的那種配法
      const swap = sh[0].distanceToSquared(hands[0]) + sh[1].distanceToSquared(hands[1]) > sh[0].distanceToSquared(hands[1]) + sh[1].distanceToSquared(hands[0]);
      for (let k = 0; k < 2; k++) {
        const side = k ? -1 : 1;
        const H = hands[swap ? 1 - k : k];
        const A = arms[k];
        // 手肘往外、往下彎
        pole.set(-0.7, -1, side * 0.5).transformDirection(spine.matrix).transformDirection(hips.matrix);
        solveIK(sh[k], H, ARM1, ARM2, pole, elbow);
        wrist.subVectors(H, elbow).normalize().multiplyScalar(-0.05).add(H);
        A.arm.set(sh[k], elbow, wrist);
        // 手套平平的托在板子底下，朝前臂的方向
        A.hand.position.copy(H);
        A.hand.rotation.set(0, Math.atan2(-(H.z - elbow.z), H.x - elbow.x), 0);
        A.thumb.position.z = -0.045 * side;
        A.thumb.scale.z = -side;
      }
      // 腳：膝蓋往前彎
      for (let k = 0; k < 2; k++) {
        const side = k ? -1 : 1;
        const Lg = legs[k];
        hipJ.set(0, -0.03, side * 0.092).applyMatrix4(hips.matrix);
        ankle.set(fx[k], gy[k] + lift[k] + ANKLE + 0.02, side * 0.105);
        pole.set(1, 0, side * 0.2).transformDirection(hips.matrix);
        solveIK(hipJ, ankle, LEG1, LEG2, pole, knee);
        Lg.leg.set(hipJ, knee, ankle);
        Lg.boot.position.set(fx[k], gy[k] + lift[k], side * 0.105);
        Lg.boot.rotation.set(0, hips.rotation.y * 0.5 - side * 0.12, lift[k] * 1.6);
      }
    },
  };
}
