import { Synth } from "./synth.js";
import { Music } from "./music.js";

// 音频引擎：音效、配乐、环境声三条总线，经压限器汇到主输出。
// 必须在用户首次交互后调用 unlock()，浏览器才允许出声。
const MUTE_KEY = "pelican.muted";

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {}
    this.gullTimer = 4;
    this.wavePhase = Math.random() * 6;
  }

  get ready() {
    return !!this.ctx;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: "interactive" });
    this._build(ctx);
    if (ctx.state === "suspended") ctx.resume();
  }

  _build(ctx) {
    this.ctx = ctx;
    const master = (this.master = ctx.createGain());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.sfxGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.ambGain = ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.musicGain.gain.value = 0.5;
    this.ambGain.gain.value = 0.75;
    for (const g of [this.sfxGain, this.musicGain, this.ambGain]) g.connect(master);
    this.sfx = new Synth(ctx, this.sfxGain);
    this.music = new Music(new Synth(ctx, this.musicGain));

    // ---- 环境声 ----
    const noiseSrc = (filterType, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = this.sfx.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q;
      src.connect(f);
      src.start();
      return f;
    };
    // 海浪：噪声过低通，截止频率和音量都被一个很慢的 LFO 推着起伏
    const waveF = noiseSrc("lowpass", 420, 0.9);
    const waveG = ctx.createGain();
    waveG.gain.value = 0.09;
    waveF.connect(waveG);
    waveG.connect(this.ambGain);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.085;
    const lfoF = ctx.createGain();
    lfoF.gain.value = 240;
    const lfoA = ctx.createGain();
    lfoA.gain.value = 0.055;
    lfo.connect(lfoF);
    lfoF.connect(waveF.frequency);
    lfo.connect(lfoA);
    lfoA.connect(waveG.gain);
    lfo.start();
    // 风：随车速变大、变尖
    this.windF = noiseSrc("bandpass", 700, 0.6);
    this.windG = ctx.createGain();
    this.windG.gain.value = 0;
    this.windF.connect(this.windG);
    this.windG.connect(this.ambGain);
    // 轮胎滚动
    const rollF = noiseSrc("lowpass", 240, 0.7);
    this.rollG = ctx.createGain();
    this.rollG.gain.value = 0;
    rollF.connect(this.rollG);
    this.rollG.connect(this.ambGain);
    // 夜里的虫鸣：高频正弦被 21Hz 的方波快速通断
    const cricket = ctx.createOscillator();
    cricket.type = "sine";
    cricket.frequency.value = 4250;
    const trem = ctx.createGain();
    trem.gain.value = 0;
    const tremLfo = ctx.createOscillator();
    tremLfo.type = "square";
    tremLfo.frequency.value = 21;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.5;
    tremLfo.connect(tremDepth);
    tremDepth.connect(trem.gain);
    this.cricketG = ctx.createGain();
    this.cricketG.gain.value = 0;
    cricket.connect(trem);
    trem.connect(this.cricketG);
    this.cricketG.connect(this.ambGain);
    cricket.start();
    tremLfo.start();
  }

  setMuted(muted) {
    this.muted = !!muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? "1" : "0");
    } catch {}
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }
  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // st: { speed, lamp, zone, musicLayer }
  update(dt, st) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const speed = st.speed || 0;
    this.windG.gain.setTargetAtTime(Math.min(1, speed / 32) * 0.15 + (st.boost ? 0.08 : 0), t, 0.15);
    this.windF.frequency.setTargetAtTime(520 + speed * 20, t, 0.15);
    this.rollG.gain.setTargetAtTime(Math.min(1, speed / 26) * 0.07, t, 0.15);
    const night = Math.max(0, (st.lamp || 0) - 0.6) / 0.4;
    this.cricketG.gain.setTargetAtTime(night * 0.016, t, 0.4);
    if (this.music.layers !== this.music.active) this.music.active = this.music.layers;
    this.music.tick();
    // 海鸥叫：白天，海滩或码头一带
    this.gullTimer -= dt;
    if (this.gullTimer <= 0) {
      this.gullTimer = 7 + Math.random() * 10;
      if ((st.zone === 0 || st.zone === 3) && (st.lamp || 0) < 0.6 && !this.muted) this.gull();
    }
  }

  gull() {
    const t = this.ctx.currentTime + 0.05;
    const pan = Math.random() * 1.4 - 0.7;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const d = i * 0.34;
      this.sfx.tone(t + d, 0.3, { type: "sawtooth", freq: 1750, freq2: 1050, gain: 0.02, filter: 2600, vibrato: [32, 60], pan, glide: 0.26 });
      this.sfx.tone(t + d, 0.3, { type: "sine", freq: 1750, freq2: 1050, gain: 0.035, vibrato: [32, 90], pan, glide: 0.26 });
    }
  }

  startMusic(layer = "menu") {
    if (!this.ctx) return;
    this.music.setLayers(layer);
    this.music.start();
  }
  stopMusic() {
    if (this.ctx) this.music.stop();
  }
}

// 用离线上下文渲染一段音频，供自动化校验（检查是否静音、是否削波）
export async function renderOffline(seconds, script, sampleRate = 44100) {
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new AC(2, Math.ceil(sampleRate * seconds), sampleRate);
  const engine = new AudioEngine();
  engine._build(ctx);
  script(engine, ctx);
  return ctx.startRendering();
}
