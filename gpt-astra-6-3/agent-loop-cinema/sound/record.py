#!/usr/bin/env -S uv run python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["requests", "websockets"]
# ///
"""合成 15 段旁白并保存逐句时间轴。新录音的停顿可能变化，需重新抽查校时。"""
import json
import os
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cache = Path(os.getenv("LOOP_AUDIO_CACHE", root / "build/sound"))
tools = Path.home() / ".claude/skills/video-make/scripts"
sys.dont_write_bytecode = True
sys.path.insert(0, str(tools))
import tts_build  # noqa: E402

data = root / "web/data"
stage = cache / "web/data"
stage.mkdir(parents=True, exist_ok=True)
for name in ("script.json", "config.json"):
    shutil.copy(data / name, stage / name)
tts_build.ROOT = cache
tts_build.main()
timeline = json.loads((stage / "timeline.json").read_text())

# 首版实测停顿，以每段开头为零，按录音时长同比缩放。连续读出的长句手动分行。
cuts = {
    "question": (7.343, [3.56]),
    "package": (7.534, [2.76, 4.49]),
    "ship": (10.307, [3.49, 6.45]),
    "token": (10.641, [2.67, 7.47]),
    "attend": (8.008, [1.41, 3.78, 6.47]),
    "network": (9.593, [4.08, 6.71]),
    "decode": (9.342, [4.37]),
    "call": (8.827, [3.52, 5.8]),
    "permission": (8.772, [2.65, 4.64, 6.61]),
    "fail": (10.720, [3.92, 6.32]),
    "read": (9.378, [2.76, 5.42]),
    "edit": (9.531, [2.87, 5.92]),
    "pass": (6.938, [1.54, 4.33]),
    "reply": (9.264, [2.69, 5.53]),
    "outro": (9.986, [1.65, 5.07]),
}
splits = {
    "package": "系统指令、",
    "attend": "「购物车」",
    "permission": "Claude Code ",
    "reply": "写下回信，",
}
for beat in timeline["beats"]:
    if not beat["text"]:
        continue
    key = beat["id"]
    duration, boundaries = cuts[key]
    labels = [s for _, _, s in beat["subs"]]
    if key in splits:
        split = splits[key]
        idx = next(i for i, s in enumerate(labels) if split in s)
        offset = labels[idx].index(split) + len(split)
        labels[idx:idx+1] = [labels[idx][:offset].rstrip(), labels[idx][offset:]]
    times = [round(beat["voice_start"] + t * beat["voice_dur"] / duration, 3)
             for t in [0, *boundaries, duration]]
    beat["subs"] = [[a, b, line] for a, b, line in zip(times[:-1], times[1:], labels, strict=True)]
    assert all(a < b and 0 < len(line) <= 22 for a, b, line in beat["subs"])
    assert all(word in beat["text"] for word, *_ in beat["terms"])
(data / "timeline.json").write_text(json.dumps(timeline, ensure_ascii=False, indent=1) + "\n")
