import { TUNE } from "../config.js";
import { clamp } from "../core/math.js";
import { roadHeight } from "./height.js";

const P = TUNE.physics;
const S = TUNE.speed;

const moveToward = (v, target, maxDelta) =>
  v < target ? Math.min(v + maxDelta, target) : Math.max(v - maxDelta, target);

export function cruiseSpeed(s) {
  return S.base + (S.max - S.base) * (1 - Math.exp(-s / S.rampDistance));
}

// 坡道起跳的竖直速度
export function rampLaunchV(v, ramp = TUNE.ramp) {
  return P.rampBase + v * (ramp.height / ramp.length) * P.rampK;
}

// 按巡航速度估算坡道后的飞行距离（不滑翔）
export function rampFlightDistance(v, ramp = TUNE.ramp) {
  const vy = rampLaunchV(v, ramp);
  const g = P.gravity;
  const t = vy / g + Math.sqrt((2 * (ramp.height + (vy * vy) / (2 * g))) / g);
  return v * t;
}

// 玩家状态与运动。纯逻辑，不依赖渲染层。
// 坐标：s = 沿赛道前进的距离，x = 横向（右为正），y = 车轮离地基准高度（世界高度）。
export class Player {
  constructor() {
    this.reset();
  }

  reset() {
    this.s = 0;
    this.x = 0;
    this.y = roadHeight(0);
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.onRamp = null;
    this.flapUsed = false;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.airTime = 0;
    this.glideTime = 0;
    this.gliding = false;
    this.invuln = 0;
    this.slipT = 0;
    this.slipClock = 0;
    this.speedMul = 1;
    this.boostT = 0;
    this.magnetT = 0;
    this.shield = false;
    this.hearts = TUNE.rules.hearts;
    this.alive = true;
    this.frozen = false; // 摔车时的短暂失控
    this.speedScale = 1; // 标题演示时用来压低车速
    this.steerVisual = 0;
    this.events = [];
  }

  get speed() {
    return cruiseSpeed(this.s) * this.speedMul * this.speedScale * (this.boostT > 0 ? S.boostMul : 1);
  }
  get boosting() {
    return this.boostT > 0;
  }
  get heightAboveGround() {
    return this.y - roadHeight(this.s);
  }
  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }
  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // input: { steer: -1..1, jumpHeld: bool, jumpPressed: bool }；ramps: 附近活跃的坡道 [{x,s,length,height,halfWidth}]
  step(input, dt, ramps) {
    const s0 = this.s;
    const g0 = roadHeight(s0);

    this.invuln = Math.max(0, this.invuln - dt);
    this.boostT = Math.max(0, this.boostT - dt);
    this.magnetT = Math.max(0, this.magnetT - dt);
    // 撞击后的减速平滑恢复
    this.speedMul += (1 - this.speedMul) * (1 - Math.exp(-0.9 * dt));

    // ---- 前进 ----
    const v = this.speed;
    if (!this.frozen) this.s += v * dt;
    const g1 = roadHeight(this.s);

    // ---- 横向 ----
    let steer = clamp(input.steer, -1, 1);
    if (this.slipT > 0) {
      this.slipT -= dt;
      this.slipClock += dt;
      steer = steer * 0.2 + Math.sin(this.slipClock * 21) * 0.9;
    }
    this.steerVisual += (steer - this.steerVisual) * (1 - Math.exp(-10 * dt));
    const control = this.grounded ? 1 : P.airControlMul;
    const target = steer * P.steerRate * control;
    this.vx = moveToward(this.vx, target, (this.grounded ? P.steerAccelGround : P.steerAccelAir) * dt);
    this.x += this.vx * dt;
    if (this.x > TUNE.road.lateralLimit) {
      this.x = TUNE.road.lateralLimit;
      this.vx = Math.min(0, this.vx);
    } else if (this.x < -TUNE.road.lateralLimit) {
      this.x = -TUNE.road.lateralLimit;
      this.vx = Math.max(0, this.vx);
    }

    // ---- 跳跃输入缓冲 ----
    if (input.jumpPressed) this.jumpBuf = P.jumpBuffer;
    else this.jumpBuf = Math.max(0, this.jumpBuf - dt);

    // ---- 坡道 ----
    const R = TUNE.ramp;
    if (this.grounded && !this.onRamp && ramps) {
      for (const r of ramps) {
        if (s0 < r.s && this.s >= r.s && Math.abs(this.x - r.x) < R.halfWidth) {
          this.onRamp = r;
          this.emit("rampOn");
          break;
        }
      }
    }

    if (this.onRamp) {
      const r = this.onRamp;
      const t = (this.s - r.s) / r.length;
      if (t >= 1) {
        this.y = g1 + r.height;
        this.vy = rampLaunchV(v, r);
        this.grounded = false;
        this.onRamp = null;
        this.flapUsed = false;
        this.airTime = 0;
        this.glideTime = 0;
        this.emit("launch", { vy: this.vy });
      } else if (Math.abs(this.x - r.x) > R.halfWidth + 0.15) {
        // 从坡道侧面骑了出去
        this.onRamp = null;
        this.vy = 1.5;
        this.grounded = false;
        this.airTime = 0;
        this.glideTime = 0;
      } else {
        this.y = g1 + r.height * t * t;
        this.coyote = P.coyoteTime;
      }
    }

    // ---- 起跳 / 振翅 ----
    if (this.jumpBuf > 0 && (this.grounded || this.coyote > 0) && !this.onRamp) {
      this.jumpBuf = 0;
      this.coyote = 0;
      this.vy = P.jumpV;
      this.grounded = false;
      this.flapUsed = false;
      this.airTime = 0;
      this.glideTime = 0;
      this.emit("jump");
    } else if (input.jumpPressed && !this.grounded && !this.flapUsed && !this.onRamp) {
      this.flapUsed = true;
      this.vy = Math.max(this.vy, 0) * 0.35 + P.flapV;
      this.emit("flap");
    }

    // ---- 空中 ----
    if (this.grounded && !this.onRamp) {
      this.y = g1;
      this.coyote = P.coyoteTime;
    } else if (!this.onRamp) {
      this.coyote = Math.max(0, this.coyote - dt);
      const gliding = input.jumpHeld && this.vy < 0 && this.airTime > 0.1;
      this.gliding = gliding;
      const g = P.gravity * (gliding ? P.glideGravityMul : 1);
      this.vy -= g * dt;
      if (gliding && this.vy < -P.glideMaxFall) this.vy = -P.glideMaxFall;
      this.y += this.vy * dt;
      this.airTime += dt;
      if (gliding) this.glideTime += dt;
      if (this.y <= g1) {
        const impact = -this.vy;
        this.y = g1;
        this.vy = 0;
        this.grounded = true;
        this.gliding = false;
        this.emit("land", {
          impact,
          airTime: this.airTime,
          glideTime: this.glideTime,
          flap: this.flapUsed,
        });
        this.airTime = 0;
        this.glideTime = 0;
      }
    }
  }

  // 撞到硬障碍
  hit() {
    if (!this.alive) return false;
    if (this.shield) {
      this.shield = false;
      this.invuln = TUNE.rules.hitInvuln;
      this.speedMul = 0.8;
      this.emit("shieldBreak");
      return "shield";
    }
    this.hearts -= 1;
    this.invuln = TUNE.rules.hitInvuln;
    this.speedMul = S.hitMul;
    this.boostT = 0;
    if (this.hearts <= 0) {
      this.alive = false;
      this.frozen = true;
      this.emit("death");
      return "death";
    }
    this.frozen = true;
    this.emit("hit");
    return "hit";
  }
  // 轻障碍：只掉一点速度
  bump() {
    this.speedMul = Math.max(0.7, this.speedMul - 0.12);
    this.invuln = Math.max(this.invuln, 0.5);
  }
  // 绊倒（坑洞）
  stumble() {
    this.speedMul = S.stumbleMul;
    this.invuln = Math.max(this.invuln, TUNE.rules.stumbleInvuln);
    this.frozen = true;
    this.emit("stumble");
  }
  slip() {
    if (this.slipT > 0) return;
    this.slipT = 0.75;
    this.slipClock = 0;
    this.emit("slip");
  }
  startBoost() {
    this.boostT = TUNE.rules.boostTime;
    this.emit("boost");
  }
}
