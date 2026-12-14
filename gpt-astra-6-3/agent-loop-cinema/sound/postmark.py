"""《邮戳》原声。G 大调，主旋律由上行的三个音组成。"""
from functools import lru_cache

import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
RNG = np.random.default_rng(24)

# 和弦首音兼作低音。中段在关系小调引入新的和声，末段回到主和弦。
MAIN = [
    (43, 59, 62, 67, 69), (42, 57, 62, 66, 69),
    (40, 55, 59, 62, 67), (47, 57, 62, 66, 69),
    (48, 55, 59, 64, 67), (47, 55, 62, 67, 71),
    (45, 55, 60, 64, 69), (38, 57, 60, 64, 66),
]
BRIDGE = [
    (40, 55, 59, 62, 66), (45, 55, 60, 64, 67),
    (38, 54, 57, 60, 64), (43, 55, 59, 62, 69),
    (48, 55, 59, 62, 64), (47, 54, 57, 62, 66),
    (45, 55, 59, 60, 64), (38, 54, 57, 60, 62),
]


@lru_cache(maxsize=128)
def sample(note, kind):
    t = np.arange(2 * SR) / SR
    phase = 2 * np.pi * 440 * 2 ** ((note - 69) / 12) * t
    if kind == "bass":
        x = np.sin(phase) + .32 * np.sin(2 * phase) + .1 * np.sin(3 * phase)
        attack, decay = .01, .29
    elif kind == "keys":
        x = np.sin(phase + .4 * np.sin(phase * 2) * np.exp(-8 * t))
        x += .36 * np.sin(phase * 1.002) + .2 * np.sin(phase * 2) * np.exp(-5 * t)
        attack, decay = .016, .47
    elif kind == "bell":
        x = np.sin(phase) + .23 * np.sin(phase * 2.01) * np.exp(-5 * t)
        x += .10 * np.sin(phase * 4.22) * np.exp(-8 * t)
        attack, decay = .007, .32
    else:
        # 软槌击木片音，敲击瞬间带有短促的高次振动。
        x = np.sin(phase) + .38 * np.sin(phase * 3.98) * np.exp(-26 * t)
        attack, decay = .003, .105
    env = np.minimum(1, t / attack) * np.exp(-t / decay)
    env[-2048:] *= np.linspace(1, 0, 2048)
    return (x * env).astype("f")


def score(duration, scenes):
    # 最后一个小节的强拍落在旁白收尾处。
    beat = (duration - 2.05) / (68 * 4)
    out = np.zeros((round(SR * duration), 2), "f")

    def play(time, note, kind, vol, pan=0):
        offset = round(time * SR)
        segment = out[offset:offset + 2 * SR]
        audio = sample(note, kind)[:len(segment)]
        segment += audio[:, None] * vol * np.sqrt([1 - pan, 1 + pan])

    for bar in range(69):
        start = bar * 4 * beat
        in_model = scenes["token"]["start"] <= start < scenes["call"]["start"]
        bug = scenes["fail"]["start"] <= start < scenes["pass"]["start"]
        chord = (BRIDGE if in_model or bug else MAIN)[bar % 8]
        if bar == 67:
            chord = MAIN[-1]
        elif bar == 68:
            chord = MAIN[0]

        for j, note in enumerate(chord[1:]):
            pan = (-1) ** j * .45
            play(start + .014 * j, note, "keys", .34, pan)
            if bar != 68:
                play(start + 2.54 * beat + .014 * j, note, "keys", .17, -pan)
        play(start, chord[0], "bass", .77)
        if bar == 68:
            play(start + .05, 79, "bell", .75)
            break

        if not bug:
            play(start + 2 * beat, chord[0] + 7, "bass", .45)
        if in_model:
            for j, idx in enumerate([1, 3, 2, 4, 1, 2, 3, 4]):
                play(start + (j * .5 + (j % 2) * .04) * beat,
                     chord[idx] + 12, "bell", .19, -.5 + j / 7)
        elif not bug:
            for j, idx in enumerate((2, 4, 3, 1)):
                play(start + (j + .54) * beat + RNG.uniform(-.012, .012),
                     chord[idx], "wood", .32, .3 * (-1)**j)
        else:
            play(start + 1.56 * beat, chord[3], "wood", .27, -.24)
            play(start + 2.08 * beat, chord[2], "wood", .27, .24)
        if bar % 4 == 0 or bar == 67:
            notes = [chord[i] + 12 for i in (1, 2, 4)]
            if bar == 0:
                notes = [67, 71, 74]
            for j, note in enumerate(notes):
                play(start + (.08, .6, 1.15)[j] * beat, note, "bell", .52, (j-1) * .36)

    # 左右交错的短回声。
    for delay, gain in ((.75, .15), (1.5, .08)):
        gap = round(delay * beat * SR)
        out[gap:] += out[:-gap, ::-1] * gain
    out = sosfilt(butter(2, 4600, "low", fs=SR, output="sos"), out, axis=0)
    out[-SR:] *= np.linspace(1, 0, SR)[:, None]
    return out.astype("f")
