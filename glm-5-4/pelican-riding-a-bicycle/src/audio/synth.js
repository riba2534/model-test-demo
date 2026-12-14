// 音效合成器：所有声音都由振荡器和噪声实时生成。
// 不直接依赖 AudioContext 的类型，这样同一份代码既能跑在实时音频上，也能跑在 OfflineAudioContext 里做自动化校验。

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function makeNoise(ctx) {
  const len = ctx.sampleRate * 1.2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let seed = 22222;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    d[i] = (seed / 4294967296) * 2 - 1;
  }
  return buf;
}

export class Synth {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.noiseBuf = makeNoise(ctx);
    this.timeShift = 0; // 离线渲染校验时用来平移时间基准
  }

  // 当前时刻（可加偏移）。音效统一从这里取时间，而不是直接读 ctx.currentTime
  at(offset = 0) {
    return this.ctx.currentTime + this.timeShift + offset;
  }

  _pan(node, pan) {
    if (!pan || !this.ctx.createStereoPanner) return node;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(p);
    return p;
  }

  // 噪声：经过滤波器和包络
  noise(t, dur, o = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || "bandpass";
    f.frequency.setValueAtTime(o.freq || 1000, t);
    if (o.freq2) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freq2), t + dur);
    f.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    const peak = o.gain ?? 0.3;
    const attack = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (o.sustain) {
      g.gain.setValueAtTime(peak, t + Math.max(attack, dur - (o.release ?? 0.08)));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
    } else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    const tail = this._pan(g, o.pan);
    tail.connect(o.dest || this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.03);
  }

  // 单音：振荡器 + 可选低通 + 包络
  tone(t, dur, o = {}) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = o.type || "sine";
    const f0 = Math.max(20, o.freq || 440);
    osc.frequency.setValueAtTime(f0, t);
    if (o.freq2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.freq2), t + (o.glide ?? dur));
    if (o.vibrato) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = o.vibrato[0];
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(o.vibrato[1], t + Math.min(dur * 0.6, 0.25));
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(o.filter, t);
      if (o.filter2) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.filter2), t + dur);
      f.Q.value = o.filterQ ?? 0.7;
      node.connect(f);
      node = f;
    }
    const g = ctx.createGain();
    const peak = o.gain ?? 0.2;
    const attack = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (o.sustain) {
      g.gain.setValueAtTime(peak, t + Math.max(attack, dur - (o.release ?? 0.08)));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
    } else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);
    const tail = this._pan(g, o.pan);
    tail.connect(o.dest || this.out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // ---- 打击乐 ----
  kick(t, gain = 0.9) {
    this.tone(t, 0.26, { type: "sine", freq: 150, freq2: 44, gain, glide: 0.1 });
    this.noise(t, 0.03, { type: "lowpass", freq: 900, gain: gain * 0.4 });
  }
  snare(t, gain = 0.5) {
    this.noise(t, 0.16, { type: "bandpass", freq: 1900, q: 0.8, gain });
    this.noise(t, 0.09, { type: "highpass", freq: 3500, gain: gain * 0.5 });
    this.tone(t, 0.09, { type: "triangle", freq: 210, freq2: 150, gain: gain * 0.6 });
  }
  hat(t, gain = 0.16, dur = 0.045) {
    this.noise(t, dur, { type: "highpass", freq: 7500, gain });
  }
  shaker(t, gain = 0.12) {
    this.noise(t, 0.07, { type: "bandpass", freq: 5200, q: 1.4, gain, attack: 0.02 });
  }

  // ---- 乐器 ----
  pluck(t, midi, dur, gain = 0.16) {
    const f = mtof(midi);
    this.tone(t, dur, { type: "triangle", freq: f, gain, filter: 2600, filter2: 700 });
    this.tone(t, dur * 0.5, { type: "sawtooth", freq: f * 2.003, gain: gain * 0.16, filter: 3200, filter2: 900 });
  }
  bass(t, midi, dur, gain = 0.42) {
    const f = mtof(midi);
    this.tone(t, dur, { type: "triangle", freq: f, gain, filter: 520, filter2: 160, sustain: true, release: 0.05 });
    this.tone(t, dur * 0.8, { type: "sine", freq: f * 0.5, gain: gain * 0.55, sustain: true, release: 0.05 });
  }
  lead(t, midi, dur, gain = 0.13) {
    const f = mtof(midi);
    this.tone(t, dur, { type: "sine", freq: f, gain, sustain: true, attack: 0.035, release: 0.09, vibrato: [5.4, f * 0.007] });
    this.tone(t, dur, { type: "triangle", freq: f * 2, gain: gain * 0.16, sustain: true, attack: 0.04, release: 0.09 });
  }
  chime(t, freq, dur = 0.7, gain = 0.2, pan = 0) {
    // 非谐波分音：1 : 2.76 : 5.4
    this.tone(t, dur, { type: "sine", freq, gain, pan });
    this.tone(t, dur * 0.7, { type: "sine", freq: freq * 2.76, gain: gain * 0.36, pan });
    this.tone(t, dur * 0.4, { type: "sine", freq: freq * 5.4, gain: gain * 0.14, pan });
  }

  // ---- 游戏音效 ----
  pickup(step = 0, pan = 0) {
    // 沿五声音阶往上走，连击越高音越亮
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const base = 81 + scale[Math.min(scale.length - 1, step % scale.length)];
    const t = this.at();
    this.tone(t, 0.12, { type: "sine", freq: mtof(base), gain: 0.16, pan });
    this.tone(t + 0.05, 0.16, { type: "sine", freq: mtof(base + 5), gain: 0.14, pan });
    this.tone(t + 0.05, 0.14, { type: "triangle", freq: mtof(base + 12), gain: 0.05, pan });
  }
  gold(pan = 0) {
    const t = this.at();
    [0, 4, 7, 12, 16].forEach((n, i) =>
      this.tone(t + i * 0.055, 0.3, { type: "triangle", freq: mtof(79 + n), gain: 0.15, filter: 5000, filter2: 1800, pan })
    );
    this.noise(t, 0.4, { type: "highpass", freq: 6000, gain: 0.08 });
  }
  gulp() {
    const t = this.at();
    this.tone(t, 0.2, { type: "sine", freq: 330, freq2: 110, gain: 0.5, glide: 0.16 });
    this.tone(t + 0.1, 0.26, { type: "sine", freq: 260, freq2: 84, gain: 0.55, glide: 0.2 });
    this.chime(t + 0.16, 1318.5, 0.6, 0.13);
    this.chime(t + 0.26, 1760, 0.7, 0.11);
  }
  jump() {
    const t = this.at();
    this.tone(t, 0.16, { type: "sine", freq: 230, freq2: 540, gain: 0.42, glide: 0.13 });
    this.noise(t, 0.16, { type: "bandpass", freq: 700, freq2: 2600, q: 1.2, gain: 0.24 });
  }
  flap() {
    const t = this.at();
    this.noise(t, 0.2, { type: "lowpass", freq: 900, freq2: 220, gain: 0.5, attack: 0.012 });
    this.noise(t + 0.14, 0.2, { type: "lowpass", freq: 800, freq2: 200, gain: 0.42, attack: 0.012 });
    this.tone(t + 0.14, 0.12, { type: "sine", freq: 300, freq2: 520, gain: 0.12, glide: 0.1 });
  }
  land(impact = 1) {
    const t = this.at();
    const k = Math.min(1.4, 0.5 + impact * 0.08);
    this.tone(t, 0.14, { type: "sine", freq: 110, freq2: 48, gain: 0.4 * k, glide: 0.1 });
    this.noise(t, 0.09, { type: "bandpass", freq: 2400, q: 0.6, gain: 0.16 * k });
    this.noise(t, 0.2, { type: "lowpass", freq: 500, gain: 0.2 * k });
  }
  crash() {
    const t = this.at();
    this.noise(t, 0.5, { type: "bandpass", freq: 1100, freq2: 240, q: 0.6, gain: 0.6 });
    this.tone(t, 0.3, { type: "sine", freq: 140, freq2: 50, gain: 0.5, glide: 0.2 });
    for (let i = 0; i < 6; i++) {
      const dt = 0.03 + Math.random() * 0.3;
      this.tone(t + dt, 0.25 + Math.random() * 0.3, { type: "triangle", freq: 1200 + Math.random() * 2400, gain: 0.07, pan: Math.random() - 0.5 });
    }
    this.chime(t + 0.16, 2093, 0.7, 0.16);
    this.chime(t + 0.3, 2093, 0.8, 0.13);
  }
  bump(pan = 0) {
    const t = this.at();
    this.tone(t, 0.1, { type: "triangle", freq: 190, freq2: 120, gain: 0.5, pan });
    this.noise(t, 0.12, { type: "bandpass", freq: 900, q: 2, gain: 0.3, pan });
    this.tone(t + 0.05, 0.2, { type: "triangle", freq: 740, freq2: 520, gain: 0.06, pan });
  }
  stumble() {
    const t = this.at();
    this.tone(t, 0.18, { type: "sine", freq: 95, freq2: 42, gain: 0.5, glide: 0.14 });
    for (let i = 0; i < 5; i++) this.noise(t + i * 0.045, 0.04, { type: "bandpass", freq: 1500, q: 3, gain: 0.14 });
  }
  slip() {
    const t = this.at();
    this.noise(t, 0.5, { type: "bandpass", freq: 2600, freq2: 1200, q: 1.8, gain: 0.24, attack: 0.02, sustain: true });
    this.tone(t + 0.05, 0.4, { type: "sine", freq: 420, freq2: 260, gain: 0.08, vibrato: [11, 40] });
  }
  whizz(pan = 0) {
    const t = this.at();
    this.noise(t, 0.3, { type: "bandpass", freq: 420, freq2: 3200, q: 2.2, gain: 0.3, attack: 0.06, sustain: true, pan });
    this.noise(t + 0.1, 0.22, { type: "bandpass", freq: 3000, freq2: 600, q: 2.2, gain: 0.22, pan: -pan });
  }
  bell(t = null, double = true) {
    if (t === null) t = this.at();
    this.chime(t, 2093, 0.8, 0.2);
    if (double) this.chime(t + 0.14, 2093, 0.9, 0.17);
  }
  boost() {
    const t = this.at();
    this.noise(t, 0.7, { type: "bandpass", freq: 220, freq2: 4200, q: 1.1, gain: 0.4, attack: 0.05, sustain: true });
    this.tone(t, 0.55, { type: "sawtooth", freq: 110, freq2: 440, gain: 0.12, filter: 2400, glide: 0.45, sustain: true });
    this.tone(t, 0.55, { type: "sine", freq: 220, freq2: 880, gain: 0.1, glide: 0.45, sustain: true });
  }
  power(kind) {
    const t = this.at();
    if (kind === "shield") {
      [0, 7, 12].forEach((n, i) => this.tone(t + i * 0.06, 0.25, { type: "sine", freq: mtof(76 + n), gain: 0.15 }));
      this.noise(t, 0.2, { type: "highpass", freq: 5000, gain: 0.06 });
    } else {
      this.tone(t, 0.3, { type: "sawtooth", freq: 130, gain: 0.12, filter: 1800, vibrato: [28, 30], sustain: true });
      this.tone(t + 0.14, 0.2, { type: "sine", freq: 520, freq2: 1040, gain: 0.12 });
    }
  }
  shieldBreak() {
    const t = this.at();
    this.noise(t, 0.3, { type: "highpass", freq: 3000, gain: 0.3 });
    for (let i = 0; i < 5; i++) this.tone(t + i * 0.02, 0.3, { type: "sine", freq: 2200 + i * 700, gain: 0.05 });
  }
  perfect() {
    const t = this.at();
    this.chime(t, 1568, 0.5, 0.16);
    this.chime(t + 0.09, 2093, 0.5, 0.16);
    this.chime(t + 0.18, 2637, 0.9, 0.18);
  }
  beep(high = false) {
    this.tone(this.at(), high ? 0.32 : 0.11, { type: "square", freq: high ? 880 : 440, gain: 0.07, filter: 3000, sustain: true });
  }
  click() {
    this.tone(this.at(), 0.05, { type: "triangle", freq: 1200, freq2: 900, gain: 0.1 });
  }
  gameOver() {
    const t = this.at();
    [69, 66, 62, 58].forEach((m, i) => this.pluck(t + i * 0.22, m, 0.7, 0.26));
    this.bass(t + 0.66, 38, 1.4, 0.5);
    this.chime(t + 0.66, 293.7, 1.8, 0.14);
  }
  record() {
    const t = this.at();
    [62, 66, 69, 74, 78].forEach((m, i) => this.pluck(t + i * 0.09, m, 0.6, 0.22));
    [62, 66, 69, 74].forEach((m) => this.pluck(t + 0.5, m + 12, 1.2, 0.13));
    for (let i = 0; i < 4; i++) this.chime(t + 0.55 + i * 0.1, mtof(86 + i * 3), 0.8, 0.07);
  }
}
