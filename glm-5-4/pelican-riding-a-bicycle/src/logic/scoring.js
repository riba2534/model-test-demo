import { TUNE } from "../config.js";

const R = TUNE.rules;

// 计分与连击。鹈鹕的喉囊就是连击槽：吃得越多囊越鼓，档位越高倍率越大。
export class Score {
  constructor() {
    this.reset();
  }

  reset() {
    this.points = 0;
    this.fish = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.maxMultiplier = 1;
    this.nearMisses = 0;
    this.tricks = 0;
    this.gold = 0;
    this.tier = 1;
    this.history = []; // 本局事件流，用于结算页的小结
  }

  get multiplier() {
    return this.tier;
  }
  // 0..1，距离下一档的进度
  get pouchFill() {
    const next = R.comboTiers[this.tier];
    if (next === undefined) return 1;
    const cur = R.comboTiers[this.tier - 1];
    return Math.min(1, (this.combo - cur) / (next - cur));
  }
  get pouchLoad() {
    // 0..1，喉囊整体鼓胀程度（用于渲染）
    return Math.min(1, this.combo / R.comboTiers[R.comboTiers.length - 1]);
  }

  _recalc() {
    let tier = 1;
    for (let i = 1; i < R.comboTiers.length; i++) if (this.combo >= R.comboTiers[i]) tier = i + 1;
    const up = tier > this.tier;
    this.tier = tier;
    this.maxMultiplier = Math.max(this.maxMultiplier, tier);
    return up;
  }

  _gain(n) {
    const pts = Math.round(n * this.tier);
    this.points += pts;
    return pts;
  }

  addFish(type) {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const up = this._recalc();
    const base = type === "gold" ? R.goldValue : R.fishValue;
    if (type === "gold") this.gold += 1;
    else this.fish += 1;
    return { points: this._gain(base), tierUp: up, multiplier: this.tier };
  }

  nearMiss() {
    this.nearMisses += 1;
    this.combo += 2;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const up = this._recalc();
    return { points: this._gain(R.nearMiss), tierUp: up, multiplier: this.tier };
  }

  // 落地结算：滞空分 + 滑翔分
  landed(airTime, glideTime) {
    let pts = 0;
    let label = null;
    if (glideTime > R.glideMinAir) {
      pts += this._gain(Math.round(glideTime * R.glidePointPerSec));
      label = "glide";
      this.tricks += 1;
    }
    if (airTime > 0.55) {
      pts += Math.round(airTime * R.airPointPerSec);
      if (!label) label = "air";
    }
    return { points: pts, label };
  }

  perfectLanding() {
    this.tricks += 1;
    return { points: this._gain(R.perfectLand) };
  }

  hit() {
    this.combo = 0;
    this._recalc();
  }
  bump() {
    this.combo = Math.max(0, this.combo - 3);
    this._recalc();
  }
  stumble() {
    this.combo = Math.floor(this.combo / 2);
    this._recalc();
  }

  addDistance(meters) {
    this.points += meters * R.distancePointPerMeter;
  }
}
