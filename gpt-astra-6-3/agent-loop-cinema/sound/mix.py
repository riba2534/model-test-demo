#!/usr/bin/env -S uv run python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy"]
# ///
"""运行 uv run sound/record.py，再执行 nice -n 10 uv run sound/mix.py [输出目录]。"""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

sys.dont_write_bytecode = True
from postmark import SR, score

sys.path.insert(0, str(Path.home() / ".claude/skills/video-make/scripts"))
import sfx  # noqa: E402

root = Path(__file__).resolve().parents[1]
cache = Path(os.getenv("LOOP_AUDIO_CACHE", root / "build/sound"))
out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "Downloads/Agent-Loop-Cinema"
out.mkdir(parents=True, exist_ok=True)
timeline = json.loads((root / "web/data/timeline.json").read_text())
total = timeline["total"]
n = round(total * SR)
scenes = timeline["scenes"]
beats = {b["id"]: b for b in timeline["beats"]}


def rms(x):
    return float(np.mean(x**2)**.5)


def ts(t):
    ms = round(t * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def save(path, x):
    assert np.isfinite(x).all() and np.abs(x).max() < 1
    wavfile.write(path, SR, np.round(32767 * x).astype("<i2"))


def narration():
    voice = np.zeros(n, "f")
    captions = []
    for b in beats.values():
        if not b.get("file"):
            continue
        rate, raw = wavfile.read(cache / b["file"])
        pcm = resample_poly(raw.astype("f") / 32768, SR, rate)
        assert abs(len(pcm) / SR - b["voice_dur"]) < .001
        start = round(b["voice_start"] * SR)
        # 同一音色的强弱存在差异，逐段对齐均方根电平，柔和地收住少量峰值。
        voice[start:start+len(pcm)] = np.tanh(pcm * .126 / rms(pcm))
        for a, z, line in b["subs"]:
            assert rms(voice[round((a+.2)*SR):round((a+.9)*SR)]) > .01, line
            captions.append(f"{len(captions)+1}\n{ts(a)} --> {ts(z)}\n{line}\n")
    (out / "Agent-Loop.srt").write_text("\n".join(captions))
    print(f"{len(captions)} 条字幕均检测到对应人声。")
    return voice


def actions():
    events = []

    # 相对每段配音起点，按语音实际停顿校时。
    def at(key, delta, name, **kw):
        events.append((beats[key]["voice_start"] + delta, name, kw))

    at("question", -.32, "typing", n=14, dur=2.86, vol=.38)
    at("question", 3.45, "send", vol=.51)
    at("package", .42, "pop", pitch=.92, vol=.55)
    at("package", 3.6, "pops", n=4, dur=2.31, vol=.55)
    at("package", 6.85, "tock", vol=.42)
    at("ship", -.46, "whoosh", dur=.85, vol=.71)
    at("ship", 2.92, "chime", pitch=.89, vol=.3)
    at("ship", 9.48, "riser", dur=1.54, vol=.42)
    at("token", .39, "snips", n=6, dur=1.23, vol=.51)
    at("token", 4.48, "blips", n=7, dur=1.15, vol=.43)
    at("attend", 2.24, "shimmer", dur=2.54, vol=.51)
    at("attend", 5.44, "sweep", vol=.43)
    at("network", 1.31, "flow", dur=2.5, vol=.47)
    at("network", 6.8, "ticks", n=7, dur=1.65, rise=True, vol=.58)
    at("decode", 2.29, "blips", n=4, dur=1.05, vol=.4)
    at("decode", 6.37, "ticks", n=4, dur=1.82, rise=True, vol=.69)
    at("call", -.43, "send", vol=.5)
    at("call", 3.53, "typing", n=8, dur=1.45, vol=.39)
    at("permission", 2.08, "tock", vol=.38)
    at("permission", 4.77, "click", vol=.65)
    at("permission", 5.46, "chime", pitch=.89, vol=.28)
    at("fail", 2.72, "error", vol=.35)
    at("fail", 7.6, "send", vol=.42)
    at("read", -.27, "whoosh", dur=.43, vol=.56)
    at("read", 2.6, "pop", pitch=.76, vol=.4)
    at("edit", 2.11, "click", vol=.48)
    at("edit", 4.33, "typing", n=3, dur=.49, vol=.42)
    at("edit", 5.74, "pop", pitch=1.07, vol=.41)
    at("pass", 2.14, "typing", n=8, dur=1.27, vol=.44)
    at("pass", 5.28, "ding", vol=.55)
    at("reply", -.32, "whoosh", dur=.62, vol=.58)
    at("reply", 1.38, "typing", n=11, dur=2.45, vol=.32)
    at("reply", 8.47, "chime", pitch=.89, vol=.34)
    at("outro", -.33, "whoosh", dur=.46, vol=.5)
    at("outro", 2.53, "ticks", n=5, dur=1.65, vol=.46)
    at("outro", 6.71, "send", vol=.4)
    at("outro", 9.55, "shimmer", dur=1.64, vol=.7)
    print(f"{len(events)} 个音效事件。")
    return sfx.render_track(events, total)[:n]


def duck(music, voice):
    # 提前 80 毫秒让配乐退到旁白后，句间短暂停顿时缓慢恢复。
    step = round(.02 * SR)
    env = np.sqrt((voice[:n//step*step].reshape(-1, step)**2).mean(axis=1))
    presence = np.clip(env / .023, 0, 1)
    gain = np.zeros_like(presence)
    level = 0
    for j, target in enumerate(presence):
        level += (.34 if target > level else .045) * (target - level)
        gain[j] = 1 - .59 * level
    x = np.arange(n) / step
    music *= np.interp(x + 4, np.arange(len(gain)), gain)[:, None]
    speaking = np.repeat(env > .045, step)
    difference = rms(voice[:len(speaking)][speaking]) / rms(music[:len(speaking)][speaking])
    music *= difference / (10 ** (16 / 20))
    return music


voice = narration()
music = duck(score(total, scenes), voice)
fx = actions()
preview = (voice + fx)[:, None] + music
gain = .93 / np.abs(preview).max()
for name, x in (("bgm", music), ("voice", voice), ("sfx", fx)):
    save(out / (name + ".wav"), x * gain)
save(cache / "preview.wav", preview * gain)
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(cache / "preview.wav"),
                "-af", "loudnorm=I=-16:TP=-1.7:LRA=11", "-ar", str(SR),
                "-c:a", "pcm_s16le", str(out / "mix.wav")], check=True)
print(f"{total}s, {out / 'mix.wav'}")
