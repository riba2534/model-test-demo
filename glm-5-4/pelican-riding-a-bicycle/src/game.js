import * as THREE from "three";
import { TUNE } from "./config.js";
import { GLOBAL } from "./render/materials.js";
import { Player } from "./logic/physics.js";
import { Score } from "./logic/scoring.js";
import { OBSTACLES } from "./logic/obstacles.js";
import { zoneIndexOf, roadHeight, roadSlope, ZONES } from "./logic/height.js";
import { Rider } from "./entities/rider.js";
import { World } from "./world/world.js";
import { Particles } from "./render/particles.js";
import { clamp, damp } from "./core/math.js";
import { t } from "./ui/i18n.js";

const RECORDS_KEY = "pelican.records";
const loadRecords = () => {
  try {
    return JSON.parse(localStorage.getItem(RECORDS_KEY)) || {};
  } catch {
    return {};
  }
};
const saveRecords = (r) => {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(r));
  } catch {}
};
const DEMO_SPEED_SCALE = 0.5;
const _v = new THREE.Vector3();

// 游戏主控：状态机 + 碰撞 + 计分 + 镜头 + 把各系统串起来
export class Game {
  constructor({ stage, audio, ui, input }) {
    this.stage = stage;
    this.audio = audio;
    this.ui = ui;
    this.input = input;
    this.reducedMotion = stage.reducedMotion;
    ui.reducedMotion = this.reducedMotion;

    this.world = new World(stage.scene);
    this.rider = new Rider();
    stage.scene.add(this.rider.root);
    this.rider.root.add(stage.headlight, stage.headlight.target, stage.glowLight);
    this.particles = new Particles(stage.scene, 900);

    // 护盾泡泡、按铃的声波圈
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x8fe9ff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })
    );
    this.bubble.position.y = 1.05;
    this.bubble.visible = false;
    this.rider.root.add(this.bubble);
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.035, 6, 36),
      new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0, depthWrite: false, fog: false })
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 1.1;
    this.rider.root.add(this.ring);
    this.ringT = 1;

    this.player = new Player();
    this.score = new Score();
    this.records = loadRecords();
    this.state = "loading";
    this.time = 0;
    this.dist = 0;
    this.lastS = 0;
    this.camPos = new THREE.Vector3(0, 2.6, 6.5);
    this.camLook = new THREE.Vector3(0, 1.2, -6);
    this.camFov = 62;
    this.orbit = 0.6;
    this.trauma = 0;
    this.hitFx = 0;
    this.crashT = 0;
    this.fall = 0;
    this.zoneShown = -1;
    this.countT = 0;
    this.dieT = 0;
    this.trailT = 0;
    this.dustT = 0;
    this.qualitySetting = "auto";
    // 画质变化时留一条日志，方便排查“卡顿/闪屏”类问题
    stage.onTierChange = (name, prev) => console.info(`[画质] ${prev} → ${name}（平均帧时间 ${stage.frameMs.toFixed(1)} ms）`);
    this.lastSpeed = 0;
    this.world.ambient.onSplash = (x, z) => this.particles.splash(x, 0, z, 16, 1.2);
  }

  // ---------- 状态切换 ----------
  toTitle() {
    this.state = "title";
    this.setupRun();
    this.player.speedScale = DEMO_SPEED_SCALE;
    this.ui.show("title");
    this.ui.setBest(this.records);
    this.ui.blur();
    this.audio.startMusic("menu");
    this.orbit = 0.6;
  }

  setupRun() {
    this.player.reset();
    this.score.reset();
    this.world.reset();
    this.particles.clear();
    this.dist = 0;
    this.lastS = 0;
    this.trauma = 0;
    this.hitFx = 0;
    this.crashT = 0;
    this.fall = 0;
    this.zoneShown = -1;
    this.bubble.visible = false;
    this.rider.root.visible = true;
  }

  start() {
    this.audio.unlock();
    this.setupRun();
    this.state = "countdown";
    this.countT = 0;
    this.countStep = -1;
    this.ui.show("hud");
    this.ui.blur();
    this.ui.updateHud({ score: 0, dist: 0, combo: 0, mult: 1, pouchFill: 0, hearts: this.player.hearts, speed: 0, zone: 0, boostFrac: 0, magnetFrac: 0, shield: false });
    this.camPos.set(0, roadHeight(0) + 2.4, 6.4);
    this.zoneShown = -2;
    this.audio.startMusic("game");
  }

  pause() {
    if (this.state !== "playing" && this.state !== "countdown") return;
    this.prevState = this.state;
    this.state = "paused";
    this.ui.show("hud", "pause");
    this.ui.setMuted(this.audio.muted);
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = this.prevState || "playing";
    this.ui.show("hud");
    this.ui.blur();
    this.stage.rearm(); // 暂停面板期间的帧时间不代表真实负载
  }

  toggleMute() {
    const muted = this.audio.toggleMuted();
    this.ui.setMuted(muted);
  }

  setQuality(q, remember = true) {
    this.qualitySetting = q;
    if (remember) {
      try {
        localStorage.setItem("pelican.quality", q);
      } catch {}
    }
    if (q === "auto") this.stage.setAuto();
    else this.stage.setFixed(q);
    this.ui.setQuality(q);
  }

  // ---------- 主更新 ----------
  update(dt) {
    this.time += dt;
    GLOBAL.uTime.value = this.time;
    const inp = this.input;
    inp.poll();
    if (inp.mutePressed) this.toggleMute();
    if (inp.diagPressed) this.ui.toggleDiag();
    switch (this.state) {
      case "title":
        this.updateDemo(dt);
        if (inp.confirmPressed || inp.jumpPressed) this.start();
        break;
      case "countdown":
        this.updateCountdown(dt);
        if (inp.pausePressed) this.pause();
        break;
      case "playing":
        this.updatePlaying(dt);
        break;
      case "paused":
        if (inp.pausePressed || inp.confirmPressed) this.resume();
        break;
      case "dying":
        this.updateDying(dt);
        break;
      case "over":
        if (inp.confirmPressed || inp.jumpPressed) this.start();
        break;
    }
    inp.endFrame();
  }

  // 标题画面：鹈鹕自动骑行，镜头绕着它转
  updateDemo(dt) {
    const p = this.player;
    const auto = this.autopilot(dt);
    p.step({ steer: auto.steer, jumpHeld: auto.jumpHeld, jumpPressed: auto.jump }, dt, this.world.rampsNear(p.s));
    for (const e of p.takeEvents()) this.onPlayerEvent(e, true);
    this.dist = p.s;
    this.checkFish();
    this.afterMove(dt, true);
  }

  autopilot(dt) {
    const p = this.player;
    const look = 36;
    const lanes = TUNE.road.laneX;
    let best = lanes[1];
    let bestScore = -Infinity;
    for (const lx of lanes) {
      let sc = -Math.abs(lx - p.x) * 0.12;
      for (const a of this.world.actives) {
        if (a.dead || a.state !== "idle") continue;
        const ds = a.s - p.s;
        if (ds > look) break;
        if (ds < 1) continue;
        const it = a.item;
        if (it.kind === "obstacle") {
          const def = OBSTACLES[it.type];
          if (Math.abs(a.x - lx) < (it.halfW ?? def.halfW) + 0.8) sc -= ((look - ds) / look) * (def.kind === "soft" ? 1.2 : 5);
        } else if (it.kind === "fish" && it.y < 1.3 && Math.abs(a.x - lx) < 1) sc += 0.35;
      }
      if (sc > bestScore) {
        bestScore = sc;
        best = lx;
      }
    }
    // 前方有低矮障碍且正对着自己就跳
    let jump = false;
    if (p.grounded)
      for (const a of this.world.actives) {
        if (a.dead || a.state !== "idle" || a.item.kind !== "obstacle") continue;
        const ds = a.s - p.s;
        if (ds > 15) break;
        const def = OBSTACLES[a.item.type];
        if (ds > 6 && ds < 11 && (def.kind === "soft" || def.kind === "ground") && Math.abs(a.x - p.x) < (a.item.halfW ?? def.halfW) + 0.5) {
          jump = true;
          break;
        }
      }
    this.autoJumpT = Math.max(0, (this.autoJumpT || 0) - dt);
    this.autoJumpHeld = Math.max(0, (this.autoJumpHeld || 0) - dt);
    const fire = jump && this.autoJumpT <= 0;
    if (fire) {
      this.autoJumpT = 0.8;
      this.autoJumpHeld = 0.45;
    }
    return { steer: clamp((best - p.x) * 0.9, -1, 1), jump: fire, jumpHeld: this.autoJumpHeld > 0 };
  }

  updateCountdown(dt) {
    this.countT += dt;
    const step = Math.floor(this.countT / 0.75);
    this.dist += 7 * dt; // 倒计时期间慢慢向前滑行
    const p = this.player;
    this.afterMove(dt, true);
    if (step !== this.countStep) {
      this.countStep = step;
      if (step < 3) {
        this.ui.countdown(String(3 - step));
        this.audio.sfx?.beep(false);
      } else {
        this.ui.countdown(t("go"));
        this.audio.sfx?.beep(true);
        // 接上倒计时期间滑过的距离
        p.s = this.dist;
        p.y = roadHeight(this.dist);
        this.lastS = this.dist;
        this.state = "playing";
        this.goHideT = 0.7; // “出发”再亮 0.7 秒（按游戏时间算）
      }
    }
  }

  updatePlaying(dt) {
    const p = this.player;
    const inp = this.input;
    if (inp.pausePressed) {
      this.pause();
      return;
    }
    if (inp.bellPressed) this.ringBell();
    if (this.goHideT > 0) {
      this.goHideT -= dt;
      if (this.goHideT <= 0) this.ui.countdown(null);
    }
    if (this.crashT > 0) {
      this.crashT -= dt;
      if (this.crashT <= 0) p.frozen = false;
    }
    p.step({ steer: inp.steer, jumpHeld: inp.jump, jumpPressed: inp.jumpPressed }, dt, this.world.rampsNear(p.s));
    if (this.state !== "playing") return;
    for (const e of p.takeEvents()) this.onPlayerEvent(e, false);
    this.score.addDistance(Math.max(0, p.s - this.lastS));
    this.lastS = p.s;
    this.dist = p.s;
    this.checkCollisions();
    this.afterMove(dt, false);
    this.ui.updateHud({
      score: this.score.points,
      dist: p.s,
      combo: this.score.combo,
      mult: this.score.multiplier,
      pouchFill: this.score.pouchFill,
      hearts: p.hearts,
      speed: p.speed,
      zone: ZONES[zoneIndexOf(p.s)],
      boostFrac: p.boostT / TUNE.rules.boostTime,
      magnetFrac: p.magnetT / TUNE.rules.magnetTime,
      shield: p.shield,
    });
  }

  // 倒地 → 结算
  updateDying(dt) {
    const p = this.player;
    this.dieT += dt;
    this.fall = Math.min(1, this.fall + dt * 1.8);
    this.dist = p.s;
    this.afterMove(dt, false);
    if (this.dieT > 1.7) this.gameOver();
  }

  gameOver() {
    const s = this.score;
    const stats = {
      died: !this.player.alive,
      score: Math.round(s.points),
      dist: Math.round(this.player.s),
      fish: s.fish,
      maxCombo: s.maxCombo,
      maxMultiplier: s.maxMultiplier,
      tricks: s.tricks,
      nearMisses: s.nearMisses,
    };
    const isRecord = stats.score > (this.records.score || 0);
    this.records = {
      score: Math.max(stats.score, this.records.score || 0),
      dist: Math.max(stats.dist, this.records.dist || 0),
      combo: Math.max(stats.maxCombo, this.records.combo || 0),
    };
    saveRecords(this.records);
    this.state = "over";
    this.ui.show("over");
    this.ui.showOver(stats, this.records, isRecord);
    this.audio.stopMusic();
    if (isRecord) this.audio.sfx?.record();
    else this.audio.sfx?.gameOver();
  }

  // ---------- 位移之后的公共部分：世界、骑手、粒子、镜头、调色 ----------
  afterMove(dt, demo) {
    const p = this.player;
    const speed = p.speed;
    this.world.update(this.dist, dt, this.time, p, p.magnetT > 0 || p.boosting);
    this.lastSpeed = speed;

    // 拖尾与尘土
    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.03;
      if (p.boosting) this.particles.trail(p.x, p.y, 0.7, 0xffd27a);
      else if (p.gliding && Math.random() < 0.6) this.particles.trail(p.x, p.y - 0.3, 0.4, 0xbfeaff);
    }
    this.dustT -= dt;
    if (this.dustT <= 0 && p.grounded && speed > 9 && p.alive) {
      this.dustT = 0.07;
      this.particles.emit({ x: p.x + (Math.random() - 0.5) * 0.3, y: p.y + 0.04, z: 0.62, count: 1, spread: 0.15, vy: 0.5, vz: 2 + speed * 0.12, size: 0.14, sizeVar: 0.6, life: 0.35, drag: 0.9, color: 0xf1e6d2, shrink: 0.8 });
    }

    const crash = clamp(this.crashT / 0.75, 0, 1);
    this.rider.update(
      {
        x: p.x, y: p.y, speed, steer: p.steerVisual, grounded: p.grounded, vy: p.vy, airTime: p.airTime, gliding: p.gliding,
        pouch: this.score.pouchLoad, boost: p.boosting ? 1 : 0, crash, slip: clamp(p.slipT / 0.75, 0, 1),
        slope: roadSlope(p.s), fall: this.fall,
      },
      dt,
      this.time
    );
    this.bubble.visible = p.shield;
    if (p.shield) this.bubble.scale.setScalar(1 + Math.sin(this.time * 5) * 0.04);
    if (this.ringT < 1) {
      this.ringT = Math.min(1, this.ringT + dt / 0.6);
      const s = 0.4 + this.ringT * 5;
      this.ring.scale.set(s, s, 1);
      this.ring.material.opacity = (1 - this.ringT) * 0.75;
    } else this.ring.material.opacity = 0;

    this.particles.update(dt);
    this.updateCamera(dt, demo);
    this.stage.applyPalette(this.dist, this.time);
    const speedK = clamp((speed - 13) / 19, 0, 1);
    const boostK = p.boosting ? clamp(p.boostT / TUNE.rules.boostTime, 0, 1) : 0;
    this.stage.setFx({ speed: demo ? 0 : boostK * (0.7 + speedK * 0.3), hit: this.hitFx });
    this.hitFx = Math.max(0, this.hitFx - dt * 2.4);
    this.audio.update(dt, {
      speed,
      lamp: this.stage.night || 0,
      zone: zoneIndexOf(this.dist),
      boost: p.boosting,
    });
    if (!demo) {
      const zone = zoneIndexOf(this.dist);
      if (this.zoneShown === -2 && this.dist > 14) this.zoneShown = -1; // 开局先让“出发”亮完再报地名
      if (zone !== this.zoneShown && this.zoneShown !== -2) {
        this.zoneShown = zone;
        const name = ["beach", "boardwalk", "cliffs", "pier"][zone];
        this.ui.announce(t("zone_" + name), t("zone_" + name + "_sub"));
      }
    }
  }

  // ---------- 玩家事件 ----------
  onPlayerEvent(e, demo) {
    if (demo) {
      if (e.type === "flap") this.rider.pelican.flap();
      return;
    }
    const p = this.player;
    const sfx = this.audio.sfx;
    const groundY = roadHeight(p.s);
    switch (e.type) {
      case "jump":
        sfx?.jump();
        this.particles.dust(p.x, groundY, 0.5, 5, 0.7);
        break;
      case "flap":
        sfx?.flap();
        this.rider.pelican.flap();
        this.particles.emit({ x: p.x, y: p.y + 1.3, z: 0.1, count: 10, spread: 1.6, vy: -1.5, size: 0.3, life: 0.4, drag: 0.9, color: 0xffffff, color2: 0xe9e6df, shrink: 0.9 });
        break;
      case "rampOn":
        sfx?.land(0.3);
        break;
      case "launch":
        sfx?.jump();
        sfx?.whizz(0);
        this.popupAt(p.x, p.y + 2, -1, t("pop_launch"), "small");
        break;
      case "land": {
        const target = this.landingTarget();
        this.rider.land(e.impact);
        sfx?.land(e.impact);
        this.particles.dust(p.x, groundY, 0.3, 8, 0.8 + e.impact * 0.1);
        this.trauma = Math.min(1, this.trauma + clamp(e.impact * 0.04, 0.08, 0.42));
        if (target) {
          target.state = "used";
          target.obj.visible = false;
          const r = this.score.perfectLanding();
          sfx?.perfect();
          this.popupAt(p.x, p.y + 1.6, -1, `${t("pop_perfect")} +${r.points}`, "big");
          this.particles.burst(p.x, p.y + 1.2, -1, 0xffe680, 26);
          this.afterGain(r);
        } else {
          const r = this.score.landed(e.airTime, e.glideTime);
          if (r.points > 0) this.popupAt(p.x, p.y + 1.5, -1, `${t(r.label === "glide" ? "pop_glide" : "pop_air")} +${r.points}`, "cool");
        }
        break;
      }
      case "hit":
        this.crashT = 0.75;
        this.trauma = Math.min(1, this.trauma + 0.85);
        this.hitFx = 1;
        sfx?.crash();
        this.score.hit();
        this.particles.feathers(p.x, p.y + 1.3, 0, 14);
        this.spillFish(5);
        this.popupAt(p.x, p.y + 2, -1, t("pop_hit"), "bad big");
        break;
      case "shieldBreak":
        sfx?.shieldBreak();
        this.particles.burst(p.x, p.y + 1.1, 0, 0x8fe9ff, 26);
        this.trauma = Math.min(1, this.trauma + 0.4);
        this.popupAt(p.x, p.y + 2, -1, t("pop_shield"), "cool");
        break;
      case "stumble":
        this.crashT = 0.35;
        this.trauma = Math.min(1, this.trauma + 0.45);
        sfx?.stumble();
        this.score.stumble();
        this.particles.dust(p.x, groundY, 0.2, 10, 1.2);
        this.popupAt(p.x, p.y + 2, -1, t("pop_stumble"), "small");
        break;
      case "slip":
        sfx?.slip();
        this.particles.splash(p.x, groundY, 0.3, 12, 0.7);
        this.trauma = Math.min(1, this.trauma + 0.2);
        this.popupAt(p.x, p.y + 2, -1, t("pop_slip"), "small");
        break;
      case "boost":
        sfx?.boost();
        this.ui.announce(t("boost"), "TURBO");
        this.particles.confetti(p.x, p.y + 1.4, -1, 18);
        break;
      case "death":
        this.crashT = 99;
        this.state = "dying";
        this.dieT = 0;
        this.fall = 0;
        this.score.hit();
        this.particles.feathers(p.x, p.y + 1.3, 0, 22);
        this.spillFish(9);
        this.popupAt(p.x, p.y + 2, -1, t("pop_hit"), "bad big");
        break;
    }
  }

  // 撞车时把喉囊里的鱼颠出来几条
  spillFish(n) {
    for (let i = 0; i < n; i++)
      this.particles.emit({
        x: this.player.x, y: this.player.y + 1.1, z: -0.3, count: 1, spread: 1.2, vy: 4 + Math.random() * 4, vx: (Math.random() - 0.5) * 6,
        vz: 2 + Math.random() * 5, size: 0.3, sizeVar: 0.4, life: 1.1, gravity: 13, drag: 0.98, spin: 8, color: 0xb9d4ea, color2: 0x4a7fb5,
      });
  }

  landingTarget() {
    const p = this.player;
    for (const a of this.world.actives) {
      if (a.item.kind !== "target" || a.state !== "idle") continue;
      if (a.s > p.s + 4) break;
      if (Math.abs(a.s - p.s) < a.r && Math.abs(a.x - p.x) < 1.7) return a;
    }
    return null;
  }

  afterGain(r) {
    if (r.tierUp) {
      this.audio.sfx?.gulp();
      this.ui.tierUp();
      this.ui.announce("×" + r.multiplier, t("tier"));
      this.particles.confetti(this.player.x, this.player.y + 1.9, -1, 30);
      this.rider.pelican.feed(true);
    }
  }

  // ---------- 碰撞 ----------
  checkFish() {
    const p = this.player;
    const py = p.y + 1.2;
    for (const a of this.world.actives) {
      if (a.dead || a.state !== "idle" || a.item.kind !== "fish") continue;
      const ds = a.s - p.s;
      if (ds > 3) break;
      if (ds < -3) continue;
      const r = 1.1;
      const dy = roadHeight(a.s) + a.item.y - py;
      if (Math.abs(ds) < r && Math.abs(a.x - p.x) < r && Math.abs(dy) < r + 0.15) this.collectFish(a);
    }
  }

  checkCollisions() {
    const p = this.player;
    for (const a of this.world.actives) {
      if (a.dead || a.state !== "idle") continue;
      const it = a.item;
      const ds = a.s - p.s;
      if (ds > 24) break;
      if (it.kind === "fish") {
        if (ds > 3 || ds < -3) continue;
        const r = p.magnetT > 0 || p.boosting ? 2.0 : 1.1;
        const dy = roadHeight(a.s) + it.y - (p.y + 1.2);
        if (Math.abs(ds) < r && Math.abs(a.x - p.x) < r && Math.abs(dy) < r + 0.15) this.collectFish(a);
      } else if (it.kind === "power") {
        const dy = roadHeight(a.s) + it.y - (p.y + 1.2);
        if (Math.abs(ds) < 1.1 && Math.abs(a.x - p.x) < 1.0 && Math.abs(dy) < 1.2) this.collectPower(a);
      } else if (it.kind === "obstacle") {
        const def = OBSTACLES[it.type];
        const halfW = it.halfW ?? def.halfW;
        const halfL = def.halfL;
        const h = p.heightAboveGround;
        const dx = Math.abs(a.x - p.x) - halfW - TUNE.physics.playerHalfW;
        if (Math.abs(ds) < halfL + 1.6 && dx < a.minGap) a.minGap = dx;
        if (Math.abs(ds) < halfL + TUNE.physics.playerHalfL && dx < 0) {
          if (def.kind === "ground" ? h < 0.06 : h < def.height + 0.04) this.hitObstacle(a);
        } else if (ds < -halfL - 1.6 && !a.passed) {
          a.passed = true;
          if ((def.kind === "hard" || def.kind === "soft") && a.minGap >= 0 && a.minGap < 0.85 && h < def.height) this.nearMiss(a);
        }
      }
    }
  }

  collectFish(a) {
    a.state = "captured";
    a.t = 0;
    const r = this.score.addFish(a.gold ? "gold" : "fish");
    const pan = clamp((a.x - this.player.x) / 4, -1, 1);
    if (a.gold) this.audio.sfx?.gold(pan);
    else this.audio.sfx?.pickup(this.score.combo, pan);
    this.rider.pelican.feed(a.gold);
    this.particles.sparkle(a.obj.position.x, a.obj.position.y, a.chunk.group.position.z + a.obj.position.z, a.gold ? 14 : 6, a.gold ? 0xffd27a : 0xbfeaff);
    if (!a.gold) this.popupAt(a.x, a.obj.position.y + 0.5, -(a.s - this.player.s), "+" + r.points, "small");
    this.ui.bumpCombo();
    this.afterGain(r);
    if (a.gold) this.player.startBoost();
  }

  collectPower(a) {
    a.dead = true;
    a.obj.visible = false;
    const magnet = a.item.type === "magnet";
    if (magnet) this.player.magnetT = TUNE.rules.magnetTime;
    else this.player.shield = true;
    this.audio.sfx?.power(a.item.type);
    this.ui.announce(t(a.item.type), magnet ? "FISH MAGNET" : "ONE FREE HIT");
    this.particles.burst(a.obj.position.x, a.obj.position.y + 0.5, a.chunk.group.position.z + a.obj.position.z, magnet ? 0xff6b4a : 0x8fe9ff, 22);
  }

  hitObstacle(a) {
    const p = this.player;
    const def = OBSTACLES[a.item.type];
    if (def.kind === "slip") {
      if (p.slipT > 0 || p.invuln > 0) return;
      p.slip();
      return;
    }
    if (def.kind === "ground") {
      if (p.invuln > 0) return;
      a.state = "used";
      p.stumble();
      return;
    }
    if (p.invuln > 0 && !p.boosting) return;
    if (def.kind === "soft" || p.boosting || p.shield) {
      this.knock(a, def.kind === "soft" ? 0.8 : 1.5);
      this.audio.sfx?.bump(clamp((a.x - p.x) / 4, -1, 1));
      this.particles.dust(a.x, p.y, -(a.s - p.s), 6, 1);
      this.trauma = Math.min(1, this.trauma + 0.18);
      if (def.kind === "soft") {
        p.bump();
        this.score.bump();
        this.popupAt(p.x, p.y + 2, -1, t("pop_bump"), "small");
      }
      return;
    }
    this.knock(a, 1.6);
    p.hit();
    for (const e of p.takeEvents()) this.onPlayerEvent(e, false);
  }

  knock(a, power) {
    const p = this.player;
    a.state = "knocked";
    a.t = 0;
    const side = Math.sign(a.x - p.x) || (Math.random() < 0.5 ? -1 : 1);
    a.vx = side * (2 + Math.random() * 3) * power + p.vx * 0.6;
    a.vy = (5 + Math.random() * 4) * power;
    a.vz = -(5 + Math.random() * 8) * power;
    a.spin = (Math.random() - 0.5) * 14 * power;
  }

  nearMiss(a) {
    const r = this.score.nearMiss();
    this.audio.sfx?.whizz(clamp((a.x - this.player.x) / 4, -1, 1));
    this.popupAt((a.x + this.player.x) / 2, this.player.y + 1.9, -(a.s - this.player.s), `${t("pop_near")} +${r.points}`, "cool");
    this.trauma = Math.min(1, this.trauma + 0.08);
    this.afterGain(r);
  }

  ringBell() {
    this.audio.sfx?.bell();
    this.ringT = 0;
    const p = this.player;
    for (const a of this.world.actives) {
      const ds = a.s - p.s;
      if (ds > 20) break;
      if (a.item.type === "crab" && a.state === "idle" && ds > 0 && ds < 20) {
        a.flee = true;
        a.dir = a.x >= 0 ? 1 : -1;
      }
    }
  }

  // ---------- 镜头与出字 ----------
  popupAt(x, y, z, text, cls) {
    _v.set(x, y, z).project(this.stage.camera);
    if (_v.z > 1) return;
    this.ui.popup((_v.x * 0.5 + 0.5) * window.innerWidth, (-_v.y * 0.5 + 0.5) * window.innerHeight, text, cls);
  }

  updateCamera(dt, demo) {
    const cam = this.stage.camera;
    const p = this.player;
    const aspect = window.innerWidth / window.innerHeight;
    const tp = _v;
    let fovTarget = cam.fov;
    if (demo) {
      this.orbit += dt * 0.17;
      const portrait = aspect < 1;
      tp.set(p.x + Math.sin(this.orbit) * (portrait ? 6.6 : 5.4), p.y + 1.5 + Math.sin(this.orbit * 0.7) * 0.35, Math.cos(this.orbit) * (portrait ? 6.8 : 5.6));
      this.camPos.x = damp(this.camPos.x, tp.x, 3, dt);
      this.camPos.y = damp(this.camPos.y, tp.y, 3, dt);
      this.camPos.z = damp(this.camPos.z, tp.z, 3, dt);
      // 竖屏时标题占下半屏，所以把视线压低，让鹈鹕落在画面上半部
      this.camLook.set(damp(this.camLook.x, p.x + (aspect > 1.2 ? -1.35 : 0), 3, dt), damp(this.camLook.y, p.y + (portrait ? 0.05 : 1.2), 4, dt), -0.5);
      fovTarget = aspect > 1.2 ? 50 : portrait ? 56 : 60;
    } else {
      const speedK = clamp((this.lastSpeed - 13) / 19, 0, 1);
      const back = 5.7 + speedK * 1.0;
      // 镜头偏到骑手左后方，能看到长喙和翅膀的侧面，而不是只有一个后背
      const side = aspect > 1.15 ? -1.45 : aspect > 0.8 ? -0.7 : 0;
      tp.set(p.x * 0.7 + side, p.y + 2.3, back);
      this.camPos.x = damp(this.camPos.x, tp.x, 7, dt);
      this.camPos.y = damp(this.camPos.y, tp.y, 6.2, dt);
      this.camPos.z = damp(this.camPos.z, tp.z, 4, dt);
      this.camLook.set(p.x * 0.9 + side * 0.25, p.y + 1.2 - clamp(p.vy, -8, 10) * 0.04, -7);
      const base = aspect < 1 ? 76 : aspect < 1.3 ? 68 : 62;
      fovTarget = base + speedK * 7 + (p.boosting ? 9 : 0);
    }
    this.camFov = damp(this.camFov, fovTarget, 5, dt);
    if (Math.abs(cam.fov - this.camFov) > 0.01) {
      cam.fov = this.camFov;
      cam.updateProjectionMatrix();
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const sh = this.trauma * this.trauma * (this.reducedMotion ? 0.25 : 1);
    cam.position.set(
      this.camPos.x + Math.sin(this.time * 47) * 0.3 * sh,
      this.camPos.y + Math.sin(this.time * 53 + 1.3) * 0.26 * sh,
      this.camPos.z
    );
    cam.lookAt(this.camLook);
    cam.rotation.z += Math.sin(this.time * 39) * 0.035 * sh;
  }

  resize(w, h, dpr) {
    this.stage.resize(w, h, dpr);
    this.particles.setViewport(h * this.stage.renderer.getPixelRatio(), this.stage.camera.fov);
  }
}

