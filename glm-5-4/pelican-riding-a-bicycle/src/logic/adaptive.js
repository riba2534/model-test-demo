// 画质调节器（纯逻辑，便于单测）。
//
// 设计原则：只降不升。
// 早先的版本会在“偏慢就降、够快就升”之间来回切换，于是在高档偏慢、低档够快的机器上
// 每隔十几秒就换一次档，每次换档画面都会抖一下。现在一档一旦被判定为太慢，本次会话里就不再回去；
// 想要更高画质由玩家在设置里手动选。
export class QualityGovernor {
  // rank：当前档位，数值越高画质越好；warmup：开始统计前的预热秒数
  constructor({ rank = 2, warmup = 3 } = {}) {
    this.window = 120; // 每攒够多少帧评估一次
    this.slowMs = 28; // 单帧超过这个时长算“慢帧”
    this.avgMs = 24; // 窗口内平均帧时间超过它算偏慢
    this.slowFrac = 0.35; // 慢帧占比超过它也算偏慢
    this.hitchMs = 250; // 单帧超过它视为一次性卡顿（切后台、着色器编译等），不计入负载
    this.rank = rank;
    this.warm = warmup;
    this.changes = 0;
    this.resetWindow();
  }

  resetWindow() {
    this.n = 0;
    this.sum = 0;
    this.slow = 0;
  }

  // 玩家手动改画质后调用
  setRank(rank, warmup = 1) {
    this.rank = rank;
    this.warm = warmup;
    this.resetWindow();
  }

  // 回到前台、解除暂停之后重新预热，避免把切换瞬间的卡顿算成持续负载
  rearm(seconds = 1) {
    this.warm = Math.max(this.warm, seconds);
    this.resetWindow();
  }

  // 喂入一帧的真实间隔（秒）。返回新的档位；null 表示不变
  frame(dt) {
    const ms = dt * 1000;
    if (!(ms > 0)) return null;
    if (ms > this.hitchMs) {
      this.rearm(0.5);
      return null;
    }
    if (this.warm > 0) {
      this.warm -= dt;
      return null;
    }
    this.n++;
    this.sum += Math.min(ms, 80);
    if (ms > this.slowMs) this.slow++;
    if (this.n < this.window) return null;
    const avg = this.sum / this.n;
    const frac = this.slow / this.n;
    this.resetWindow();
    if (this.rank > 0 && (avg > this.avgMs || frac > this.slowFrac)) {
      this.rank--;
      this.changes++;
      this.warm = 1; // 换档后分配缓冲、首帧偏慢，先缓一秒再量
      return this.rank;
    }
    return null;
  }
}
