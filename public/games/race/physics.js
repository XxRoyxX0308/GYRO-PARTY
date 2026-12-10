/*
 * 街機風格車輛物理（純數學，不依賴 three.js）
 *
 * world 介面：
 *   world.probe(car, x, y, z) → { h, nx, ny, nz, hole }   查詢 (x,z) 處的地面
 *   world.walls(car)          → 撞牆時把車推回來，回傳撞擊力道（0 = 沒撞）
 */

export const GRAV = 30;
export const JUMP_MIN = 7;
export const JUMP_MAX = 16.5;
export const CHARGE_T = 0.7; // 按住多久蓄滿
export const REV_MAX = 9; // 倒車最高速（比前進慢很多）
export const REV_ACC = 20; // 倒車加速度：往後傾一停下來就馬上往後退
export const DRIFT_LV = [0.75, 1.7, 2.7]; // 甩尾幾秒到達第 1/2/3 段
export const DRIFT_BOOST = [0, 0.55, 1.0, 1.5]; // 各段放開後的加速秒數
export const DRIFT_KEEP = 0.85; // 甩尾時被抓地力吃掉的側向速度，有多少比例轉回前進方向

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* 由 1~5 的能力值換成物理參數 */
export function statsFrom(def) {
  return {
    maxSpd: 29 + def.spd * 2.1, // 31~39.5 m/s
    acc: 11 + def.acc * 3, // 14~26
    turn: 1.55 + def.hdl * 0.17, // 1.72~2.4 rad/s
    grip: 9 + def.hdl * 2.2,
    mass: 0.7 + def.wt * 0.26,
    radius: def.radius || 1.3,
  };
}

export function makeBody(st) {
  return {
    st,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, yawRate: 0,
    grounded: false, airT: 0, lastGroundY: 0,
    nx: 0, ny: 1, nz: 0,
    driftOn: false, driftDir: 0, driftT: 0, driftLv: 0,
    boostT: 0, boostMul: 1.3,
    spinT: 0, spinRate: 0,
    squashT: 0,
    charge: 0, charging: false,
    landImpact: 0,
    wallHit: 0,
    speed: 0,
    spdMul: 1,
    ctrl: 1,
  };
}

/* 速度在車頭方向的分量 */
export function forwardSpeed(c) {
  return c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);
}

export function jumpPower(charge) {
  return JUMP_MIN + (JUMP_MAX - JUMP_MIN) * clamp(charge / CHARGE_T, 0, 1);
}

/*
 * inp: { steer -1~1（正 = 右）, gas 0~1, brake 0~1, rev bool, drift bool }
 * 回傳本步發生的事件（甩尾加速等級）
 */
export function stepCar(c, inp, dt, world) {
  const st = c.st;
  const ctl = c.spinT > 0 || c.squashT > 0 ? 0 : c.ctrl;
  const steer = clamp(inp.steer || 0, -1, 1) * ctl;
  const gas = clamp(inp.gas || 0, 0, 1) * ctl;
  const brake = clamp(inp.brake || 0, 0, 1) * ctl;
  let ev = 0;

  let fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  let vf = c.vx * fx + c.vz * fz;

  /* ---------------- 轉向（先轉車頭，速度留在原方向，再用抓地力拉回來） ---------------- */
  if (c.grounded) {
    const sp = Math.abs(vf);
    const spdF = Math.min(1, sp / 6) * (1 - 0.28 * clamp((sp - 22) / 18, 0, 1));
    let target = -steer * st.turn * spdF * (vf >= -0.5 ? 1 : -1);

    // 甩尾
    if (inp.drift && ctl && !c.driftOn && Math.abs(steer) > 0.22 && vf > 11) {
      c.driftOn = true;
      c.driftDir = Math.sign(steer);
      c.driftT = 0;
      c.driftLv = 0;
    }
    if (c.driftOn) {
      if (!inp.drift || vf < 7 || !ctl) {
        // 放開：依蓄積的段數加速
        if (c.driftLv > 0 && ctl) {
          c.boostT = Math.max(c.boostT, DRIFT_BOOST[c.driftLv]);
          c.boostMul = 1.22 + c.driftLv * 0.04;
          ev = c.driftLv;
        }
        c.driftOn = false;
        c.driftT = 0;
        c.driftLv = 0;
      } else {
        c.driftT += dt;
        const lv = c.driftT >= DRIFT_LV[2] ? 3 : c.driftT >= DRIFT_LV[1] ? 2 : c.driftT >= DRIFT_LV[0] ? 1 : 0;
        if (lv > c.driftLv) {
          c.driftLv = lv;
          ev = -lv; // 負數 = 段數提升（給音效/火花用）
        }
        // 甩尾方向固定，方向盤只調整彎的鬆緊
        const k = c.driftDir * 0.62 + steer * 0.5;
        target = -k * st.turn * 1.12;
      }
    }
    c.yawRate += (target - c.yawRate) * Math.min(1, dt * 11);
  } else {
    // 空中：可以稍微修正方向
    c.yawRate += (-steer * 1.1 - c.yawRate) * Math.min(1, dt * 4);
    if (c.driftOn && !inp.drift) {
      c.driftOn = false;
      c.driftT = 0;
      c.driftLv = 0;
    }
  }
  if (c.spinT > 0) {
    c.spinT -= dt;
    c.yaw += c.spinRate * dt;
    c.yawRate = 0;
  } else {
    c.yaw += c.yawRate * dt;
  }
  if (c.yaw > Math.PI) c.yaw -= Math.PI * 2;
  else if (c.yaw < -Math.PI) c.yaw += Math.PI * 2;
  fx = Math.sin(c.yaw);
  fz = Math.cos(c.yaw);
  const lx = fz, lz = -fx;

  vf = c.vx * fx + c.vz * fz;
  let vl = c.vx * lx + c.vz * lz;

  /* ---------------- 油門 / 煞車 / 倒車 ---------------- */
  if (c.boostT > 0) c.boostT -= dt;
  const boosting = c.boostT > 0;
  if (c.grounded) {
    const maxS = st.maxSpd * c.spdMul * (boosting ? c.boostMul : 1);
    // 極速看的是「整體」速度（含側滑），甩尾時側向速度很大，才不會越甩越快
    const spd = Math.hypot(vf, vl);
    if (gas > 0) {
      // 倒車中踩油門：先快速煞停（可以直接越過 0，否則上坡起步會卡在 0）
      if (vf < 0) vf += 28 * gas * dt;
      else if (spd < maxS) vf += st.acc * gas * (1 - 0.6 * (spd / maxS)) * dt;
    }
    if (boosting && spd < maxS) vf = Math.min(maxS, vf + 40 * dt);
    if (vf > maxS) vf = Math.max(maxS, vf - 14 * dt);
    // 煞車：輕輕往後傾也要煞得住
    if (brake > 0 && vf > 0) vf = Math.max(0, vf - 42 * (0.35 + 0.65 * brake) * dt);
    const reversing = inp.rev && ctl && vf <= 0.6;
    if (reversing) {
      // 停下來就直接往後退，不用等
      vf = vf > -REV_MAX ? Math.max(-REV_MAX, vf - REV_ACC * dt) : Math.min(-REV_MAX, vf + 14 * dt);
    } else if (!gas && !boosting) {
      // 放開油門：滑行阻力（溫和，轉彎時油門短暫斷掉也不會一下子掉很多速）
      const dec = (vf < 0 ? 9 : 3 + 0.004 * vf * vf) * dt;
      vf = Math.abs(vf) <= dec ? 0 : vf - Math.sign(vf) * dec;
    }
    if (c.squashT > 0 || c.spinT > 0) {
      const k = Math.exp(-2.6 * dt);
      vf *= k;
      vl *= k;
    }
    // 坡度：上坡變慢、下坡變快
    vf += GRAV * c.ny * (c.nx * fx + c.nz * fz) * 0.8 * dt;

    // 側向抓地力：被抵銷的側向速度，有一部分「能量」轉回前進方向（過彎不太掉速，但不會越轉越快）
    const grip = c.driftOn ? 1.7 : c.spinT > 0 ? 1.2 : st.grip;
    const vl2 = vl * Math.exp(-grip * dt);
    if (vf > 0.5 && c.spinT <= 0) {
      const keep = c.driftOn ? DRIFT_KEEP : 0.9;
      vf = Math.sqrt(vf * vf + keep * (vl * vl - vl2 * vl2));
    }
    vl = vl2;
  }

  c.vx = fx * vf + lx * vl;
  c.vz = fz * vf + lz * vl;
  c.speed = Math.hypot(c.vx, c.vz);

  /* ---------------- 垂直：地面貼合 / 起飛 / 落地 ---------------- */
  const ox = c.x, oz = c.z;
  let nx = c.x + c.vx * dt;
  let nz = c.z + c.vz * dt;
  const vyPrev = c.vy;
  let vy = c.vy - GRAV * dt;
  let ny = c.y + vy * dt;
  const g = world.probe(c, nx, c.y, nz);
  c.landImpact = 0;
  if (!g.hole) {
    const surfVy = -(g.nx * c.vx + g.nz * c.vz) / Math.max(0.2, g.ny);
    if (!c.grounded && ny < g.h - 1.3) {
      // 從下方撞到平台邊緣：擋住，往下掉
      nx = ox;
      nz = oz;
      c.vx *= -0.25;
      c.vz *= -0.25;
      world.probe(c, nx, c.y, nz);
    } else if (c.grounded) {
      const need = (surfVy - vyPrev) / dt; // 要貼著地面需要的垂直加速度
      if (ny <= g.h || (need > -GRAV * 1.25 && ny - g.h < 1.2)) {
        ny = g.h;
        vy = surfVy;
      } else {
        c.grounded = false; // 衝過坡頂飛起來
      }
    } else if (ny <= g.h) {
      c.landImpact = Math.max(0, -vyPrev);
      ny = g.h;
      vy = surfVy;
      c.grounded = true;
      c.airT = 0;
    }
    if (c.grounded) {
      c.nx = g.nx;
      c.ny = g.ny;
      c.nz = g.nz;
      c.lastGroundY = ny;
    }
  } else {
    c.grounded = false;
  }
  if (!c.grounded) {
    c.airT += dt;
    // 空中慢慢把車身轉回水平
    c.nx *= 1 - dt * 2;
    c.nz *= 1 - dt * 2;
    c.ny = Math.sqrt(Math.max(0.01, 1 - c.nx * c.nx - c.nz * c.nz));
  }
  c.x = nx;
  c.y = ny;
  c.z = nz;
  c.vy = vy;
  if (c.squashT > 0) c.squashT -= dt;

  c.wallHit = world.walls(c) || 0;
  return ev;
}

/* 起跳：只有在地上（或剛離地 0.12 秒內）才能跳 */
export function doJump(c, power) {
  if (!c.grounded && c.airT > 0.12) return false;
  if (c.squashT > 0) return false;
  c.vy = Math.max(c.vy, 0) + power;
  c.grounded = false;
  c.airT = 0.2;
  return true;
}

/* 兩台車互撞：水平推開；從上面壓下來 → 回傳 { top, bottom } */
export function collideCars(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const rr = a.st.radius + b.st.radius;
  const d2 = dx * dx + dz * dz;
  if (d2 > rr * rr) return null;
  const dy = a.y - b.y;
  // 壓扁：在上方往下掉
  if (dy > 0.9 && dy < 3.2 && a.vy < -1 && d2 < (rr * 0.8) ** 2) return { top: a, bottom: b };
  if (-dy > 0.9 && -dy < 3.2 && b.vy < -1 && d2 < (rr * 0.8) ** 2) return { top: b, bottom: a };
  if (Math.abs(dy) > 1.6) return null;
  const d = Math.sqrt(d2) || 0.01;
  const ux = dx / d, uz = dz / d;
  const over = rr - d;
  const ma = a.st.mass * (a.squashT > 0 ? 3 : 1), mb = b.st.mass * (b.squashT > 0 ? 3 : 1);
  const ka = mb / (ma + mb), kb = ma / (ma + mb);
  a.x -= ux * over * ka;
  a.z -= uz * over * ka;
  b.x += ux * over * kb;
  b.z += uz * over * kb;
  const rel = (b.vx - a.vx) * ux + (b.vz - a.vz) * uz;
  if (rel < 0) {
    const j = (-(1 + 0.5) * rel) / (1 / ma + 1 / mb);
    a.vx -= (j / ma) * ux;
    a.vz -= (j / ma) * uz;
    b.vx += (j / mb) * ux;
    b.vz += (j / mb) * uz;
    return { bump: -rel };
  }
  return { bump: 0 };
}
