
// 配乐：一段 16 小节的夏日冲浪风循环（D 大调，I–vi–IV–V 进行），由步进音序器实时合成。
// 没有用到的音符这里一个都没有：贝斯、扫弦、口哨般的主音、鼓，全部是振荡器。
export const BPM = 118;
export const STEP = 60 / BPM / 4; // 十六分音符时长

const CHORDS = {
  D: [50, [62, 66, 69]],
  Bm: [47, [59, 62, 66]],
  G: [43, [59, 62, 67]],
  A: [45, [57, 61, 64]],
  Fsm: [42, [57, 61, 66]],
  Em: [40, [55, 59, 64]],
};
const PROG = ["D", "Bm", "G", "A", "D", "Bm", "G", "A", "G", "A", "Fsm", "Bm", "Em", "A", "D", "A"];

// 主旋律：每小节一组 [起始步, MIDI 音高, 时值(步)]
const MELODY = [
  [[0, 74, 4], [4, 78, 4], [8, 81, 6], [14, 79, 2]],
  [[0, 78, 4], [4, 74, 4], [8, 71, 8]],
  [[0, 74, 4], [4, 79, 4], [8, 78, 6], [14, 74, 2]],
  [[0, 76, 6], [6, 73, 2], [8, 76, 8]],
  [[0, 74, 4], [4, 78, 4], [8, 81, 6], [14, 79, 2]],
  [[0, 78, 4], [4, 74, 4], [8, 71, 8]],
  [[0, 74, 4], [4, 79, 4], [8, 78, 6], [14, 74, 2]],
  [[0, 76, 2], [2, 78, 2], [4, 79, 2], [6, 81, 2], [8, 83, 8]],
  [[0, 83, 4], [4, 81, 4], [8, 79, 8]],
  [[0, 81, 4], [4, 79, 4], [8, 76, 8]],
  [[0, 78, 4], [4, 81, 4], [8, 85, 6], [14, 83, 2]],
  [[0, 83, 8], [8, 78, 8]],
  [[0, 79, 4], [4, 83, 4], [8, 86, 8]],
  [[0, 85, 4], [4, 83, 4], [8, 81, 8]],
  [[0, 78, 8], [8, 81, 4], [12, 78, 4]],
  [[0, 76, 10], [12, 73, 2], [14, 74, 2]],
];
// 把旋律摊平成“步 → 音符”的查表
const LEAD_MAP = new Map();
MELODY.forEach((bar, b) => {
  for (const [st, m, len] of bar) LEAD_MAP.set(b * 16 + st, [m, len]);
});
const TOTAL = PROG.length * 16;

export const LAYERS = {
  off: { bass: false, chords: false, lead: false, drums: false, hats16: false },
  menu: { bass: false, chords: true, lead: true, drums: false, hats16: false },
  game: { bass: true, chords: true, lead: true, drums: true, hats16: false },
  boost: { bass: true, chords: true, lead: true, drums: true, hats16: true, octave: true },
};

export class Music {
  constructor(synth) {
    this.synth = synth;
    this.step = 0;
    this.nextTime = 0;
    this.playing = false;
    this.layers = LAYERS.off;
    this.active = LAYERS.off;
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = this.synth.ctx.currentTime + 0.12;
  }
  stop() {
    this.playing = false;
  }
  setLayers(name) {
    this.layers = LAYERS[name] || LAYERS.off;
  }

  // 把从下一次触发到 until 为止的音符全部排好
  scheduleAhead(until) {
    let guard = 0;
    while (this.nextTime < until && guard++ < 20000) {
      this.schedule(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step = (this.step + 1) % TOTAL;
    }
  }

  tick() {
    if (!this.playing) return;
    const now = this.synth.ctx.currentTime;
    // 页面切到后台再回来时，不要一次性补排太多步
    if (this.nextTime < now - 0.2) this.nextTime = now + 0.05;
    this.scheduleAhead(now + 0.2);
  }

  schedule(step, t) {
    const s = this.synth;
    const bar = step >> 4;
    const inBar = step & 15;
    const L = this.active;
    const [root, triad] = CHORDS[PROG[bar]];

    if (L.bass) {
      // 贝斯：根音、五度、高八度、五度，最后一拍做半音经过
      const pattern = [0, null, 7, null, 12, null, 7, null, 0, null, 7, 12, 12, null, 7, 5];
      const n = pattern[inBar];
      if (n !== null) s.bass(t, root + n, STEP * 1.7, 0.4);
    }
    if (L.drums) {
      if (inBar === 0 || inBar === 8 || (inBar === 11 && bar % 2 === 1)) s.kick(t, inBar === 11 ? 0.6 : 0.85);
      if (inBar === 4 || inBar === 12) s.snare(t, 0.42);
    }
    if (L.hats16) s.hat(t, inBar % 2 ? 0.1 : 0.17, 0.035);
    else if (L.drums && inBar % 2 === 0) s.hat(t, inBar % 4 === 0 ? 0.13 : 0.08);
    if (L.chords) {
      // 反拍扫弦，像尤克里里的上挑
      if (inBar === 2 || inBar === 6 || inBar === 10 || inBar === 14)
        triad.forEach((m, i) => s.pluck(t + i * 0.014, m, STEP * 2.2, 0.13));
      else if (inBar === 0 && bar % 4 === 0) triad.forEach((m, i) => s.pluck(t + i * 0.016, m + 12, STEP * 3, 0.08));
    }
    if (L.lead && LEAD_MAP.has(step)) {
      const [m, len] = LEAD_MAP.get(step);
      s.lead(t, m, STEP * len * 0.92, L.octave ? 0.1 : 0.13);
      if (L.octave) s.lead(t, m + 12, STEP * len * 0.92, 0.045);
    }
  }
}

