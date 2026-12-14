#!/usr/bin/env -S uv run python3
# /// script
# requires-python = ">=3.15,<3.16"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1"]
# ///
"""《末班车》 — original score and Foley for Night City, six shots, four bars each.

nice -n 12 uv run score/midnight.py /path/to/master.wav
Uses ffmpeg's R128 loudness meter. All waveforms originate in this script.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ[k] = "1"

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR, SECONDS, BEAT = 48_000, 60, 60 / 96
N = SECONDS * SR
TAU = np.pi * 2
rng = np.random.default_rng(2077)


def grid(sec):
    return np.arange(round(SR * sec)) / SR


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def filt(w, cutoff, kind="low", order=2):
    sos = signal.butter(order, cutoff, kind, fs=SR, output="sos")
    return signal.sosfilt(sos, w, axis=0)


def noise(t, lo, hi):
    w = filt(rng.standard_normal(len(t)), [lo, hi], "bandpass")
    return w / w.std()


def gate(t, attack, release):
    return np.sin(np.minimum(t / attack, 1) * np.pi / 2)**2 * np.sin(
        np.minimum((t[-1] - t) / release, 1) * np.pi / 2)**2


def pan(s):
    a = (s + 1) * np.pi / 4
    return np.stack([np.cos(a), np.sin(a)], axis=-1)


def tape():
    return np.zeros((N, 2), dtype=np.float32)


pads, keys, drums, low, space, send = (tape() for _ in range(6))
duck = np.ones(N, dtype=np.float32)


def add(bus, at, wave, level, pos=0, room=0):
    start = round(at * SR)
    if start >= N:
        return
    y = wave[:N-start]
    if y.ndim == 1:
        y = y[:, None] * pan(pos)[:N-start]
    y = y * level
    out = slice(start, start + len(y))
    bus[out] += y
    if room:
        send[out] += y * room


# Inversions let the upper voice linger across cuts while the bass turns.
CHORDS = {
    "F": (30, [54, 57, 61, 64, 68]),
    "D": (26, [54, 57, 61, 64, 69]),
    "A/C": (37, [52, 57, 59, 64, 69]),
    "E": (28, [52, 56, 59, 61, 66]),
    "B": (35, [54, 57, 61, 62, 66]),
    "C": (37, [53, 56, 59, 61, 68]),
    "A": (33, [52, 57, 61, 64, 71]),
    "F/E": (28, [54, 57, 61, 66, 69]),
    "Cm": (37, [52, 56, 59, 63, 68]),
    "Fsus": (30, [49, 56, 61, 66, 73]),
}
HARMONY = "F D A/C E   F D B C   F A E D   F F/E D C   D E Cm F   D E F Fsus".split()


def cloud(bar, chord):
    # Individual tape drift on each detuned string, with a common centre.
    sec = 3.4 if bar != 23 else 2.5
    t = grid(sec)
    env = gate(t, .35 if bar else .12, 1.1 if bar < 23 else 2.2)
    index = bar // 4
    open_filter = [.46, .25, .13, .45, .32, .62][index]
    for i, pitch in enumerate(chord):
        f = hz(pitch)
        for side in (-1, 0, 1):
            wobble = .4 * np.sin(TAU * rng.uniform(.21, .52) * t + rng.uniform(0, TAU))
            p = TAU * f * (t * (1 + .0047 * side) + wobble * .00065) + rng.uniform(0, TAU)
            dark = np.sin(p) + .27 * np.sin(2*p) + .15 * np.sin(3*p)
            saw = signal.sawtooth(p) * -1.65
            bright = filt(saw, 2800)
            shimmer = open_filter * (.6 - .4 * np.cos(1.9*t + .35*i))
            w = dark + shimmer * (bright - dark)
            add(pads, bar * 2.5, w * env, .032 * (1.13 - i * .06),
                side * .72 + (i - 2) * .1, .23)
    # A choir-like top layer with a slow swell.
    p = TAU * hz(chord[-2] + 12) * t
    air = np.sin(p + .25 * np.sin(7.2*t)) * np.sin(p*.0028)
    add(pads, bar*2.5, air * env, .024, -.4, .55)


def bass(at, pitch, dur, level, drive=0):
    t = grid(dur + .11)
    p = TAU * hz(pitch) * (t + .00065 * (1 - np.exp(-80*t)))
    sweep = np.exp(-t*9) + .10
    sub = np.sin(p)
    middle = np.sin(2*p + .87*drive*sweep*np.sin(3*p)) + .25 * np.sin(3*p)
    w = .97 * sub + (.26 + .19*drive) * middle
    dirt = signal.sawtooth(2*p*1.007) + signal.sawtooth(2*p*.993)
    w -= drive * (.20 + .39*sweep) * filt(dirt, 1190)
    edge = np.sin(4*p + (1.17*sweep + .18)*np.sin(3.991*p))
    w = np.tanh(1.35*w) * (.77 + .25*sweep) + drive * .34 * edge * sweep
    add(low, at, w * gate(t, .014, .11), level)


def glass(at, note, gain, pos, wire=False):
    # FM attack and inharmonic decay, then a second strike on a shorter string.
    t = grid(1.55)
    p = TAU * hz(note) * (t + .00012 * (1 - np.exp(-t*40)))
    w = np.sin(p + (1.65 if wire else .8) * np.exp(-t*18) * np.sin(2.018*p))
    w += .43 * np.sin(2.002*p) * np.exp(-t*7)
    w += .19 * np.sin(3.968*p) * np.exp(-t*12)
    w += .09 * noise(t, 1100, 3900) * np.exp(-t*78)
    if wire:
        w += .42 * np.sin(.996*p + .55)
    w *= np.exp(-t*(4.5 if wire else 3.1)) * gate(t, .002, .25)
    add(keys, at, w, gain, pos, .48)


def lead(beat, note, beats, bend=0, gain=.123):
    t = grid(beats*BEAT + .34)
    slide = bend * np.exp(-23*t) - .09 * np.exp(-8*t)
    vibrato = .11 * np.sin(TAU*5.15*t) * np.minimum(1, t*1.35)
    p = TAU / SR * np.cumsum(hz(note + slide + vibrato))
    env = gate(t, .057, .37) * (.77 + .23*np.exp(-4*t))
    tone = np.sin(p + (.23 + .47*np.exp(-5*t))*np.sin(p))
    tone += .17*np.sin(p*3) + .29*np.sin(p/2)
    # A narrow nasal overtone like brass doubles the upper fifth on attack.
    tone += (.17 + .31 * np.exp(-3*t))*np.sin(2.002*p + .36*np.sin(.5*p))
    tone += .14*np.sin(4*p + .37*np.sin(1.998*p))
    tone = np.tanh(1.38*tone)
    add(keys, beat * BEAT, tone * env, gain*1.59, 0, .30)
    for side in (-1, 1):
        reed = signal.sawtooth(p * (1 + side*.005), .66)
        reed += .44 * signal.sawtooth(p/2 * (1 + side*.009))
        add(keys, beat*BEAT, filt(reed, 2950) * env, gain*.78, side*.7, .23)


def kick(at, velocity):
    t = grid(.51)
    p = TAU * (49*t + 3.15 * (1 - np.exp(-t*41)) + .57 * (1 - np.exp(-t*355)))
    body = np.tanh(1.4*np.sin(p)) * np.exp(-t*8.7)
    attack = .28 * noise(t, 780, 3800) * np.exp(-t*185)
    add(drums, at, (body + attack) * gate(t, .001, .10), .71*velocity, room=.026)
    start = round(at * SR)
    duck[start:start+len(t)] *= 1 - velocity * .82 * gate(t, .003, .34) * np.exp(-t*7)


def snare(at, velocity):
    t = grid(.58)
    p = TAU * (181*t + .86*(1 - np.exp(-t*59)))
    rim = (np.sin(p) + .39*np.sin(1.62*p)) * np.exp(-t*24)
    slap = noise(t, 850, 6400) * np.exp(-t*14)
    for delay in (.009, .021, .033):
        slap += .62 * noise(t, 720, 3800) * np.exp(-np.abs(t-delay)*148)
    plate = noise(t, 350, 2800) * np.exp(-t*6.5) * gate(t, .052, .39)
    w = np.tanh(1.32*rim + .43*slap + .44*plate)
    add(drums, at, w * gate(t, .002, .13), .365*velocity, .035, .19)


def hat(at, velocity, pos, open_hat):
    t = grid(.36 if open_hat else .12)
    w = noise(t, 6100, 13700) + .14*np.sign(np.sin(TAU * 7770*t))
    w *= np.exp(-t * (11 if open_hat else 39)) * gate(t, .003, .06)
    add(drums, at, w, velocity * .082, pos, .13)


def steel(at, velocity, pos):
    # Inharmonic partials and short gated room tail from a struck girder.
    t = grid(.75)
    w = .2*noise(t, 740, 4800)*np.exp(-t*44)
    for i, f in enumerate((276, 463, 839, 1432, 2803)):
        w += np.sin(TAU*f*t)*np.exp(-t*(8 + i*5))/(1+i)
    add(drums, at, w*gate(t, .001, .19), velocity, pos, .39)


def pattern(bar, root, chord):
    scene = bar // 4
    at = bar * 2.5
    if bar < 4 or scene == 4 or bar == 23:
        bass(at, root, 2.3, .31 if bar < 4 else .35, .08)
    else:
        # Syncopated, octave-displaced motor pulse. Every fourth bar breathes.
        for i, n in enumerate([0, 0, 12, 0, 0, 7, 0, 12]):
            if bar % 4 == 3 and i > 5:
                break
            if scene == 2 and i in (1, 2, 5):
                continue
            length = .48 if (scene == 2 and i in (0, 4)) else (.16 if n else .26)
            bass(at + i*BEAT/2, root+n, length, (.39 if not n else .23),
                 [.0, .85, .22, 1.1, .0, .70][scene])
    if bar < 2 or bar == 23:
        return
    if bar in (2, 3, 16, 17, 18, 19):
        kicks = [0, 1.5] if bar in (3, 18, 19) else [0]
        snares = [] if bar in (2, 3, 16) else [2]
        energy = .57
    elif scene == 2:
        kicks, snares, energy = [0, 1.5, 3.25], [2], .72
    else:
        kicks = [0, 1.5, 2.5] if bar % 2 == 0 else [0, .75, 2, 2.5]
        if scene == 3:
            kicks = [0, 1, 2, 3] if bar != 15 else [0, 1, 1.75, 2.5]
        snares, energy = [1, 3], 1.0
    for j, b in enumerate(kicks):
        if bar in (7, 11, 15, 19) and b >= 3:
            continue
        kick(at + b * BEAT, energy * (.88 if j else 1))
    for b in snares:
        snare(at + b * BEAT + .012, energy)
    if bar in (5, 10, 13, 21):
        snare(at + BEAT*3.75, .27)
    if scene == 3:
        steel(at + BEAT*.74, .082, -.67)
        steel(at + BEAT*2.5, .14, .62)
        if bar % 2 == 0:
            steel(at + BEAT*2.76, .063, -.28)
    if scene in (0, 4):
        return
    for h in range(16):
        if (bar % 4 == 3 and h >= 12) or (h % 2 and h not in (7, 13)):
            continue
        gain = [ .53, .25, .92, .38 ][h % 4] * rng.uniform(.72, 1.05)
        hat(at + h*BEAT/4 + .012*(h%2), gain*energy, .36 if h%4 else -.43, h in (6, 14))
    seq = [0, 2, 3, 1, 4, 3, 2, 1]
    if scene == 2:
        seq = [0, 1, 2, 4, 2, 1, 4, 2]
    for j, k in enumerate(seq):
        if scene == 2 and j in (1, 4, 7):
            continue
        if bar % 4 == 3 and j > 4:
            break
        gain = .079 if scene != 2 else .11
        glass(at + j * BEAT/2 + .006, chord[k]+(12 if j in (3,5) else 0),
              gain * rng.uniform(.72, 1.18), (-1)**j * .59, scene == 2)


def themes():
    # beat offset, MIDI pitch, held beats, starting bend in semitones
    opening = [(1, 73, 1.28, -.65), (2.5, 71, .45, 0), (3, 68, .74, 0),
               (4, 69, 2.54, -1), (7, 64, .46, 0), (7.5, 66, 1.73, -2),
               (10, 64, .93, 0), (11.5, 61, .38, 0), (12, 59, 2.2, 2)]
    for notes, start, gain in [
        (opening, 0, .116),
        ([(.5, 61, .83, 0), (1.5, 64, .47, -1), (2, 66, 2.3, -2),
          (6, 69, 1.5, -.75), (8, 66, 2.6, .46), (11.5, 64, .45, 0),
          (12, 65, 1.73, -1)], 16, .115),
        ([(2, 73, .75, -2), (3, 71, .67, 0), (4, 69, 2.4, 0),
          (7.5, 64, .38, 0), (8, 66, 2.22, -2), (10.5, 68, .68, 0),
          (12, 69, 2.72, -1)], 32, .105),
        ([(0, 61, 2.72, -1), (3.5, 64, .43, 0), (4, 66, 2.95, -2),
          (8, 69, 1.35, -.7), (9.5, 71, .86, 0), (10.5, 73, 1.28, -2),
          (12, 68, 2.15, 1.5)], 48, .143),
        ([(1, 73, 1.29, -.55), (2.5, 71, .46, 0), (3, 69, .75, 0),
          (4, 68, 2.7, 1), (7, 66, .89, 0), (8, 64, 2.56, 2),
          (11.5, 61, .35, 0), (12, 66, 2.37, -1.8)], 64, .102),
        ([(0, 73, 1.45, -2), (1.5, 71, .45, 0), (2, 69, 1.47, 0),
          (4, 71, 1.26, -2), (5.5, 73, .43, 0), (6, 76, 1.58, -1),
          (8, 73, 2.73, -.95), (11, 68, .82, 1), (12, 66, 1.97, 2)], 80, .127),
    ]:
        for offset, note, dur, slide in notes:
            lead(start + offset, note, dur, slide, gain)
    for b, n in [(0, 78), (4, 76), (8, 73), (12, 71), (36, 81), (41.5, 78),
                 (64, 76), (65.5, 73), (69, 71), (72, 68), (78, 73), (92, 78)]:
        glass(b*BEAT, n, .113, .3*np.sin(b))


def flyby(at, duration, velocity, bearing):
    t = grid(duration)
    x = np.linspace(-1, 1, len(t))
    distance = np.hypot(x, .17)
    pitch = 103 - 19 * x / distance
    phase = TAU * np.cumsum(pitch) / SR
    motor = np.sin(phase) + .41 * np.sin(phase * 3.015) + .11 * np.sin(phase * 6.028)
    airflow = .66 * noise(t, 75, 285) + .19 * noise(t, 640, 1620)
    y = (motor + airflow) * gate(t, duration*.33, duration*.37) * (.17 / distance)
    add(space, at, y, velocity, bearing*x/distance, .33)


def ambience():
    # Fan wash and distant motors over the bay.
    for side in [-.83, .83]:
        t = grid(10.35)
        air = noise(t, 135, 830) + .23*noise(t, 3200, 4600)
        add(space, 0, air*gate(t, .44, .95), .027, side)
    flyby(4.78, 3.7, .084, 1)
    # Elevated rail on camera left. Doppler flattens during the parallel run.
    t = grid(8.9)
    p = TAU / SR * np.cumsum(151 - 18 * np.tanh(t-5.8))
    rail = np.sin(p) + .36*np.sin(4.12*p) + .17*np.sin(5.6*p) + .05*np.sin(11.7*p)
    joints = np.exp(-np.minimum(t % .29, .29 - t % .29) * 51)
    rail += (.65 + .85*joints) * noise(t, 82, 330) + .18 * noise(t, 1100, 3200)
    add(space, 10.83, rail * gate(t, 2.45, 2.9), .080, -.56, .23)
    for axle in range(18):
        at = 12.1 + axle * .32
        gain = .018 + .033 * np.sin(np.pi*axle/17)
        steel(at, gain, -.64)
        steel(at+.073, gain*.67, -.53)
    t = grid(2.6)
    bend = TAU * (370*t + 96*(1-np.exp(-1.62*t)))
    brakes = np.sin(bend) + .34*np.sin(1.985*bend) + .22*noise(t, 740, 2400)
    add(space, 15.54, brakes*gate(t, .91, 1.69), .047, -.65, .28)
    # Raindrops, runoff on both sides, a few larger drops on a metal awning.
    for side in [-.83, .83]:
        t = grid(10.72)
        rain = noise(t, 390, 1750) + .54 * noise(t, 2400, 7500)
        add(space, 19.52, rain * gate(t, 1, .96), .026, side)
    for i in range(165):
        t = grid(.077)
        f = rng.uniform(940, 3280)
        drop = (np.sin(TAU * f * (t + t*t * 4.5)) + .8 * noise(t, 1220, 5550))
        drop *= np.exp(-t*96) * gate(t, .0011, .022)
        add(space, rng.uniform(20, 29.87), drop, rng.uniform(.01, .047), rng.uniform(-1, 1), .16)
    # Machines and passing lanes, loosely tuned to F sharp.
    t = grid(10.5)
    machine = noise(t, 60, 183) + .24*noise(t, 250, 520)
    machine *= .58 + .42 * np.sin(TAU*3.2*t)
    add(space, 29.54, machine * gate(t, .7, .92), .046, -.38, .38)
    flyby(31.73, 3.6, .087, -1)
    flyby(35.21, 4.0, .094, 1)
    # Three independent crests and receding foam.
    for at, side, length in [(39.63, .46, 5.6), (41.83, -.62, 5.9), (45.74, .23, 5.04)]:
        t = grid(length)
        surf = noise(t, 95, 450) + .47*noise(t, 1140, 4800)
        add(space, at, surf*gate(t, length*.43, length*.57), .054, side, .21)
    flyby(51.36, 5.7, .08, -.81)
    for at, pos in [(30, .68), (50, -.66)]:
        t = grid(2.8)
        splash = noise(t, 4800, 11450) * np.exp(-t*2.6) * gate(t, .012, .5)
        add(drums, at, splash, .042, pos, .31)
    # Reverse accents and sub tails on the actual cuts.
    for end, gain in [(0, .72), (10, .92), (20, .35), (30, 1), (40, .38), (50, .95), (57.5, .63)]:
        if end:
            t = grid(2.3)
            x = t / 2.3
            reverse = (.42*noise(t, 600, 5200) + noise(t, 210, 880)) * x**3
            add(space, end-2.3, reverse * gate(t, .1, .097), .086*gain, x - .5, .27)
        t = grid(2.47)
        impact = np.sin(TAU * (32*t + 4.5*(1-np.exp(-t*6.3))))
        impact += .38*noise(t, 38, 140) + .18*noise(t, 330, 2430)
        add(space, end, impact * np.exp(-t*2.3) * gate(t, .006, .5), .29*gain, room=.19)


def hall_and_delays():
    # Diffuse plate with short early reflections, slower low-frequency rolloff.
    t = grid(3.3)
    space_out = tape()
    wet = filt(send, 218, "high")
    for ch in (0, 1):
        ir = (noise(t, 220, 4350)*np.exp(-t*2.46) + noise(t, 3700, 9100)*.7*np.exp(-t*5))
        ir *= gate(t, .09, .5)
        ir /= np.linalg.norm(ir)
        for ms in (24, 39, 52, 63, 88):
            ir[round(SR*(ms+rng.uniform(-5, 5))*.001)] += .21
        src = .78 * wet[:, ch] + .32 * wet[:, 1-ch]
        space_out[:, ch] = signal.oaconvolve(src, ir)[:N]
    echoes = tape()
    source = filt(keys, [312, 3960], "bandpass")
    for i, level in enumerate((.243, .142, .078, .042), 1):
        d = round(SR * BEAT * .75 * i)
        echoes[d:, i % 2] += level * source[:-d, (i+1) % 2]
    return space_out * .69 + echoes


def mix():
    for bar, name in enumerate(HARMONY):
        root, chord = CHORDS[name]
        cloud(bar, chord)
        pattern(bar, root, chord)
    themes()
    ambience()
    room = hall_and_delays()
    sidechain = duck[:, None]
    melody = keys * (.77 + .23*sidechain) + pads * (.56 + .44*sidechain)
    score = melody + low * sidechain + drums + space + room * (.73 + .27*sidechain)
    score = filt(score, 26, "high", 3)
    t = grid(SECONDS)
    contour = np.interp(t, [0, 4, 9, 10, 18, 20, 29, 30, 38, 40, 43, 49, 50, 57.5, 60],
                        [.86, .90, .93, 1, 1, .9, .88, 1.09, 1.09, .81, .74, .89, 1.11, 1.04, .86])
    trim = contour * gate(t, .039, 2.28)
    return np.tanh(1.17 * score) * trim[:, None]


def measure(x):
    report = subprocess.run(
        ["ffmpeg", "-nostats", "-hide_banner", "-threads", "1", "-filter_threads", "1",
         "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0", "-af",
         "ebur128=peak=true:framelog=verbose", "-f", "null", "-"],
        input=x.astype("<f4").tobytes(), stderr=subprocess.PIPE, check=True,
    ).stderr.decode().split("Summary:")[-1]
    return tuple(float(re.search(label + r"\s+(-?[\d.]+)", report)[1]) for label in ("I:", "Peak:", "LRA:"))


def master(path):
    score = mix()
    loudness, _, _ = measure(score)
    scale = 10 ** ((-16 - loudness) / 20)
    # Smooth peak reduction above the knee. Leave space for AAC inter-sample peaks.
    absolute = np.abs(score * scale)
    y = np.sign(score) * np.where(absolute < .56, absolute, .56 + .238*np.tanh((absolute-.56)/.238))
    assert np.isfinite(y).all() and y.shape == (N, 2)
    integrated, peak, span = measure(y)
    print(f"{SECONDS}s stereo {SR}Hz, {integrated} LUFS, {peak} dBTP, LRA {span} LU")
    print("Section RMS (dB)", 10*np.log10(np.mean(y.reshape(6, -1)**2, axis=1)).round(2))
    assert abs(integrated + 16) <= .45 and peak < -1.4
    assert (np.abs(y[0]) + np.abs(y[-1])).max() == 0
    path.parent.mkdir(exist_ok=True, parents=True)
    wavfile.write(path, SR, y.astype(np.float32))


if __name__ == "__main__":
    master(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("build/master.wav"))
