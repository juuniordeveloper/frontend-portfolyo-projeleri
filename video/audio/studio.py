"""Instruments, effects and the mixing desk for the three films.

Instruments are real recordings, fetched once into .samples:
  VCSL, Versilian Community Sample Library, CC0 1.0 (public domain)   github.com/sgossner/VCSL
  VSCO 2 Community Edition (plucked double bass, violas), CC0 1.0     github.com/sgossner/VSCO-2-CE
Everything else (printer, paper, pen, messages, errors) is made here from sine waves and noise.
"""
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SR = 48_000
HERE = Path(__file__).resolve().parent.parent
STORE = HERE / ".samples"
VCSL = "https://raw.githubusercontent.com/sgossner/VCSL/master/"
VSCO = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Strings/"

STRUCK = "Idiophones/Struck Idiophones/"
DRUMS = "Membranophones/Struck Membranophones/"
MELODIC = {
    "marimba": [(f"{STRUCK}Marimba/Marimba_hit_Outrigger_{note}_med_01.wav") for note in ("F1", "C2", "G2", "B2", "F3", "C4", "G4", "B4", "F5", "C6")],
    "vibes": [f"{STRUCK}Vibraphone/Soft Mallets/Vibes_soft_{note}_v2_rr1_Main.wav" for note in ("F2", "A2", "C3", "E3", "G3", "B3", "D4", "F4", "A4", "C5", "E5")],
    "piano": [f"Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_{note}.wav" for note in ("A0", "D#1", "A1", "D#2", "A2", "D#3", "A3", "D#4", "A4", "D#5")],
    "glock": [f"{STRUCK}Glockenspiel/glock_medium_{note}_01.wav" for note in ("G4", "C5", "G5", "C6", "G6")],
}
SINGLE = {
    "kick": f"{DRUMS}Bass Drum 1/BDrumNew_hit_v3_rr1_Sum.wav",
    "boom": f"{DRUMS}Bass Drum 2/bassdrum_hit_ff.wav",
    "cajon": f"{STRUCK}Cajon/Cajon_hit1_f_rr1.wav",
    "cajon2": f"{STRUCK}Cajon/Cajon_hit1_f_rr2.wav",
    "slap": f"{STRUCK}Cajon/Cajon_hit3_f_rr1.wav",
    "slap2": f"{STRUCK}Cajon/Cajon_hit3_mp_rr1.wav",
    "clap": f"{STRUCK}Claps/Clap_rr1.wav",
    "clap2": f"{STRUCK}Claps/Clap_rr3.wav",
    "snap": f"{STRUCK}Claps/SoloClap_vl2.wav",
    "wood": f"{STRUCK}Woodblock/wood_click_mp.wav",
    "wood2": f"{STRUCK}Woodblock/wood_click2_mp.wav",
    "wood3": f"{STRUCK}Woodblock/wood_click_f_rr1.wav",
    "hat": f"{STRUCK}Hi-Hat Cymbal/HiHat_HitC_v2_rr1_Mid.wav",
    "hat2": f"{STRUCK}Hi-Hat Cymbal/HiHat_HitC_v1_rr2_Mid.wav",
    "shake": f"{STRUCK}Shaker, Small/Mid_ShakerHighFaster_Down_rr1.wav",
    "shake2": f"{STRUCK}Shaker, Small/Mid_ShakerHighFaster_Up_rr1.wav",
    "bongo": f"{DRUMS}Bongos/BongoH_Hit1_v2_rr1_Mid.wav",
    "bongo2": f"{DRUMS}Bongos/BongoH_HitMuted1_v2_rr1_Mid.wav",
    "bongolow": f"{DRUMS}Bongos/BongoL_Hit1_v2_rr1_Mid.wav",
    "snare": f"{DRUMS}Snare Drum, Modern 1/Snare2_HitSN_v7_rr1_Mid.wav",
    "ghost": f"{DRUMS}Snare Drum, Modern 1/Snare2_HitSN_v3_rr1_Mid.wav",
    "whip": f"{STRUCK}Slapstick/slapstick_rr1.wav",
    "swell": f"{STRUCK}Suspended Cymbal 1/susCymb1_cresc_2s.wav",
    "splash": f"{STRUCK}Suspended Cymbal 1/susCymb1_hit_mp1.wav",
    "triangle": f"{STRUCK}Triangles/Legacy/1/triangle1_hit_mp.wav",
}
# Plucked by hand and never equally hard, so these are also evened out in loudness.
PLUCKED = {
    "bass": (0.34, [f"Solo Contrabass/Pizz/BKCtbss_Pizz_{note}_rr1.wav" for note in ("E0_v3", "F#0_v3", "G0_v3", "A#0_v3", "C1_v3", "D1_v1", "E1_v3", "F#1_v1", "G#1_v1", "A1_v1", "C#2_v1", "E2_v1")]),
    "pizz": (0.26, [f"Viola Section/pizz/ViolaEns_pizz_{note}_v2_rr1.wav" for note in ("C2", "E2", "G2", "B2", "D3", "F3", "A3", "C4", "E4", "G4")]),
}

rng = np.random.default_rng(1926)
STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name):
    letter, accidental, octave = re.fullmatch(r"([A-G])([#b]?)(-?\d)", name).groups()
    return 12 * (int(octave) + 1) + STEPS[letter] + {"#": 1, "b": -1, "": 0}[accidental]


def fetch(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    for wait in (2, 5, 15, 40, None):
        if path.exists():
            break
        try:
            with urllib.request.urlopen(url, timeout=60) as response:
                path.write_bytes(response.read())
        except urllib.error.HTTPError as problem:
            if problem.code != 429 or wait is None:
                raise
            time.sleep(wait)
    return path


def trimmed(audio, lead=0.003):
    """Starts just before the attack: a hand lifting off a drum would put every beat behind the picture."""
    level = np.convolve(np.abs(audio).max(axis=1), np.ones(24) / 24, "same")
    start = max(0, int(np.argmax(level > level.max() * 0.4) - lead * SR))
    audio = audio[start:].copy()
    audio[:48] *= np.linspace(0, 1, 48)[:, None]
    return audio


def load(path, whole=False):
    audio, rate = sf.read(path, always_2d=True, dtype="float64")
    if audio.shape[1] == 1:
        audio = np.repeat(audio, 2, axis=1)
    if rate != SR:
        audio = signal.resample_poly(audio, SR // 300, rate // 300, axis=0)
    audio = audio[:, :2] if whole else trimmed(audio[:, :2])
    return audio / np.abs(audio).max()


def pitch(audio, label):
    """This library calls middle C "C3", an octave below everybody else. The fine tuning is measured."""
    mono = audio[2000 : 2000 + SR].mean(axis=1)
    spectrum = np.abs(np.fft.rfft(mono * np.hanning(len(mono)), SR * 4))
    best = (0, 0)
    for octave in (12, 24):
        centre = 440 * 2 ** ((label + octave - 69) / 12)
        low, high = int(centre * 2 ** (-0.6 / 12) * 4), int(centre * 2 ** (0.6 / 12) * 4)
        peak = low + int(np.argmax(spectrum[low:high]))
        best = max(best, (spectrum[peak], 12 * np.log2(peak / 4 / centre)))
    return label + 12 + best[1]


class Studio:
    def __init__(self, seconds):
        self.length = int(seconds * SR)
        self.buses = {name: np.zeros((self.length + SR * 6, 2)) for name in ("music", "drums", "fx", "hall")}
        jobs = {name: VCSL + urllib.parse.quote(path) for name, path in SINGLE.items()}
        jobs |= {f"{name}-{index}": VCSL + urllib.parse.quote(path) for name, paths in MELODIC.items() for index, path in enumerate(paths)}
        jobs |= {f"{name}-{index}": VSCO + urllib.parse.quote(path) for name, (_, paths) in PLUCKED.items() for index, path in enumerate(paths)}
        with ThreadPoolExecutor(4) as pool:
            files = dict(zip(jobs, pool.map(lambda job: fetch(job[1], STORE / (job[0] + Path(job[1]).suffix)), jobs.items())))
        self.one = {name: load(files[name], whole=name == "swell") for name in SINGLE}
        self.notes = {}
        for name, paths in (MELODIC | {name: paths for name, (_, paths) in PLUCKED.items()}).items():
            entries = []
            for index, path in enumerate(paths):
                audio = load(files[f"{name}-{index}"])[: SR * 5]
                if name in PLUCKED:
                    audio = audio * PLUCKED[name][0] / np.sqrt((audio[: int(SR * 0.35)] ** 2).mean())
                label = re.search(r"_([A-G]#?-?\d)(?:_|\.)", path).group(1)
                entries.append((pitch(audio, midi(label)), audio))
            self.notes[name] = entries
        self.cache = {}

    # ---- Putting sounds on the tape ----
    def put(self, audio, time, gain=1.0, pan=0.0, bus="fx", send=0.0):
        if audio.ndim == 1:
            audio = np.repeat(audio[:, None], 2, axis=1)
        start = int(round(time * SR))
        if start < 0:
            audio, start = audio[-start:], 0
        end = min(start + len(audio), self.length + SR * 6)
        if end <= start:
            return
        angle = (np.clip(pan, -1, 1) + 1) * np.pi / 4
        piece = audio[: end - start] * gain * np.array([np.cos(angle), np.sin(angle)]) * 1.414
        self.buses[bus][start:end] += piece
        if send:
            self.buses["hall"][start:end] += piece * send

    def hit(self, name, time, gain=1.0, pan=0.0, tune=0.0, cut=None, bus="drums", send=0.06):
        key = (name, round(tune, 2), cut)
        if key not in self.cache:
            audio = self.one[name][: int(SR * 4)]
            if tune:
                audio = shift(audio, tune)
            if cut:
                audio = audio[: int(cut * SR)] * fade(int(cut * SR), len(audio))
            self.cache[key] = audio
        self.put(self.cache[key], time, gain, pan, bus, send)

    def note(self, name, pitch_, time, gain=1.0, pan=0.0, length=None, bus="music", send=0.14):
        pitch_ = midi(pitch_) if isinstance(pitch_, str) else pitch_
        key = (name, round(pitch_, 2), length)
        if key not in self.cache:
            root, audio = min(self.notes[name], key=lambda entry: abs(entry[0] - pitch_))
            audio = shift(audio, pitch_ - root)
            if length:
                size = int((length + 0.12) * SR)
                audio = audio[:size]
                audio = audio * fade(size, len(audio), int(0.12 * SR))
            self.cache[key] = audio
        self.put(self.cache[key], time, gain, pan, bus, send)

    # ---- The desk ----
    def mix(self, target, levels=None, fades=(), loop=False):
        levels = {"music": 1.0, "drums": 1.0, "fx": 1.0, "hall": 1.0} | (levels or {})
        total = self.length
        hall = room(self.buses["hall"])
        ducked = duck(self.buses["music"], self.buses["fx"] + self.buses["drums"] * 0.35)
        out = ducked * levels["music"] + self.buses["drums"] * levels["drums"] + self.buses["fx"] * levels["fx"] + hall * levels["hall"]
        if loop:
            # What still rings at the end belongs to the beginning.
            tail = out[total : total * 2]
            out[: len(tail)] += tail
        out = out[:total]
        out = signal.sosfilt(signal.butter(2, 32, "hp", fs=SR, output="sos"), out, axis=0)
        # Phones have no bass to speak of: less weight below, more edge above.
        out = shelf(shelf(out, 170, -3.0, low=True), 1000, 5.0)
        out = glue(out)
        for start, end, low in fades:
            a, b = int(start * SR), int(end * SR)
            out[a:b] *= np.linspace(1, low, b - a)[:, None]
            if low == 0:
                out[b:] = 0
        if not loop:
            size = int(0.35 * SR)
            out[-size:] *= np.cos(np.linspace(0, np.pi / 2, size))[:, None] ** 2
        out *= 0.8 / np.abs(out).max()
        sf.write(target, out, SR, subtype="PCM_24")


def shift(audio, semitones):
    rate = 2 ** (semitones / 12)
    if abs(rate - 1) < 1e-4:
        return audio
    count = int(len(audio) / rate)
    at = np.arange(count) * rate
    whole = np.clip(at.astype(int), 1, len(audio) - 3)
    x = (at - whole)[:, None]
    a, b, c, d = (audio[whole + offset] for offset in (-1, 0, 1, 2))
    return b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)))


def fade(size, length, tail=None):
    size = min(size, length)
    tail = min(tail or size // 3, size)
    shape = np.ones(size)
    shape[-tail:] = np.cos(np.linspace(0, np.pi / 2, tail)) ** 2
    return shape[:, None]


def room(dry):
    """A small wooden room: early reflections, then a short dark tail."""
    size = int(1.5 * SR)
    time = np.arange(size) / SR
    noise = np.random.default_rng(8).standard_normal((size, 2))
    dark = signal.sosfilt(signal.butter(2, 3800, "lp", fs=SR, output="sos"), noise, axis=0)
    impulse = dark * np.exp(-time * 5.2)[:, None] * np.minimum(1, time * 60)[:, None]
    for delay, gain in ((0.011, 5), (0.019, -4), (0.027, 3.4), (0.041, -2.4)):
        impulse[int(delay * SR), 0] += gain
        impulse[int((delay + 0.0037) * SR), 1] += gain
    impulse /= np.sqrt((impulse**2).sum(axis=0))
    wet = signal.fftconvolve(dry, impulse, axes=0)[: len(dry)]
    return signal.sosfilt(signal.butter(2, 180, "hp", fs=SR, output="sos"), wet, axis=0)


def envelope(audio, attack, release):
    level = np.abs(audio).max(axis=1)
    block = 48
    peaks = level[: len(level) // block * block].reshape(-1, block).max(axis=1)
    out = np.zeros(len(peaks))
    up, down = np.exp(-block / SR / attack), np.exp(-block / SR / release)
    now = 0.0
    for index, value in enumerate(peaks):
        now = value + (now - value) * (up if value > now else down)
        out[index] = now
    return np.interp(np.arange(len(level)), np.arange(len(out)) * block, out)


def duck(music, over):
    return music / (1 + np.minimum(envelope(over, 0.004, 0.16) * 1.1, 1.2))[:, None]


def shelf(audio, corner, gain, low=False):
    a = 10 ** (gain / 40)
    w = 2 * np.pi * corner / SR
    cos, alpha = np.cos(w), np.sin(w) / 2 * np.sqrt(2)
    side = 1 if low else -1
    root = 2 * np.sqrt(a) * alpha
    b = [a * ((a + 1) - side * (a - 1) * cos + root), side * 2 * a * ((a - 1) - side * (a + 1) * cos), a * ((a + 1) - side * (a - 1) * cos - root)]
    c = [(a + 1) + side * (a - 1) * cos + root, -side * 2 * ((a - 1) + side * (a + 1) * cos), (a + 1) + side * (a - 1) * cos - root]
    return signal.lfilter(b, c, audio, axis=0)


def glue(audio):
    level = envelope(audio, 0.012, 0.18)
    reference = np.percentile(level[level > 0.001], 70)
    gain = np.where(level > reference, (reference / np.maximum(level, 1e-6)) ** 0.3, 1)
    loud = audio * gain[:, None]
    loud /= np.percentile(np.abs(loud), 99.985)
    return np.tanh(loud * 0.95) / 0.95


# ---- Effects, made from nothing ---------------------------------------------------------------------
def seconds(length):
    return np.arange(int(length * SR)) / SR


def band(audio, low, high, order=2):
    return signal.sosfilt(signal.butter(order, [low, high], "bp", fs=SR, output="sos"), audio, axis=0)


def printer(length, density=0.7, seed=3, rate=880):
    """Dot-matrix pins: a pulse train, broken up like letters are, ringing against a metal bar."""
    dice = np.random.default_rng(seed)
    size = int(length * SR)
    pulses = np.zeros(size)
    time = 0.0
    letter = 0.0
    on = True
    while time < length:
        if time > letter:
            on = dice.random() < density
            letter = time + dice.uniform(0.007, 0.022)
        if on:
            pulses[min(size - 1, int(time * SR))] = dice.uniform(0.55, 1)
        time += 1 / (rate * dice.uniform(0.985, 1.015))
    t = seconds(0.02)
    ring = sum(gain * np.sin(2 * np.pi * f * t + p) * np.exp(-t * d) for f, gain, d, p in ((1480, 0.8, 520, 0), (2690, 1, 430, 1), (3920, 0.8, 560, 2), (5650, 0.45, 800, 0.4)))
    ring += dice.standard_normal(len(t)) * np.exp(-t * 2200) * 0.9
    body = signal.fftconvolve(pulses, ring)[:size]
    motor = np.sin(2 * np.pi * 146 * seconds(length)[:size]) * 0.12 + np.sin(2 * np.pi * 293 * seconds(length)[:size]) * 0.06
    edge = np.minimum(1, np.minimum(np.arange(size), np.arange(size)[::-1]) / (0.004 * SR))
    out = (body / (np.abs(body).max() + 1e-9) + motor) * edge
    return signal.sosfilt(signal.butter(1, 6500, "lp", fs=SR, output="sos"), out)


def key(seed, soft=False):
    """One key on a keyboard: the click going down, the thock at the bottom."""
    dice = np.random.default_rng(seed)
    t = seconds(0.07)
    click = band(dice.standard_normal(len(t)) * np.exp(-t * 900), 1800, 7000)
    low = dice.uniform(170, 235)
    thock = np.sin(2 * np.pi * low * t * (1 - t * 2)) * np.exp(-t * 85) * 0.9
    knock = np.sin(2 * np.pi * low * 4.1 * t) * np.exp(-t * 190) * 0.35
    late = np.roll(click, int(0.0042 * SR)) * 0.4
    return (click * (0.7 if soft else 1.3) + thock + knock + late) * 0.6


def whoosh(length, low=300, high=2600, peak=0.6, seed=5):
    """Air: noise through a band that moves."""
    dice = np.random.default_rng(seed)
    size = int(length * SR)
    x = np.arange(size) / size
    noise = dice.standard_normal((size, 2))
    layers = np.zeros((size, 2))
    for step in range(6):
        centre = low * (high / low) ** (step / 5)
        weight = np.exp(-(((x / peak if peak else x) * 5 - step) ** 2) / 1.3)
        layers += band(noise, centre * 0.7, min(centre * 1.4, 20000)) * weight[:, None]
    shape = np.where(x < peak, (x / peak) ** 1.8, np.cos(np.clip((x - peak) / (1 - peak), 0, 1) * np.pi / 2) ** 1.5)
    out = layers * shape[:, None]
    return out / np.abs(out).max()


def sheet(length=0.4, seed=7):
    """A page moving: rustle on top of air."""
    dice = np.random.default_rng(seed)
    size = int(length * SR)
    air = whoosh(length, 500, 4200, 0.35, seed)
    crackle = np.zeros(size)
    for at in dice.uniform(0, length * 0.8, 46):
        crackle[int(at * SR)] = dice.uniform(-1, 1)
    t = seconds(0.006)
    crackle = signal.fftconvolve(crackle, dice.standard_normal(len(t)) * np.exp(-t * 700))[:size]
    crackle = band(crackle, 1500, 9000)
    x = np.arange(size) / size
    return air * 0.8 + (crackle / (np.abs(crackle).max() + 1e-9) * np.sin(x * np.pi) ** 0.7)[:, None] * 0.5


def flap(seed, bright=1.0):
    """One page of paper landing on another."""
    dice = np.random.default_rng(seed)
    t = seconds(0.06)
    return band(dice.standard_normal(len(t)) * np.exp(-t * 75) * np.minimum(1, t * 1500), 500, 5200 * bright) * 1.6 + np.sin(2 * np.pi * 130 * t) * np.exp(-t * 90) * 0.5


def squeak(length, seed=2):
    """A felt-tip pen: mostly rub, a little squeak."""
    dice = np.random.default_rng(seed)
    t = seconds(length)
    x = t / length
    rub = band(dice.standard_normal(len(t)), 1500, 6500) * (0.6 + 0.4 * np.sin(2 * np.pi * 37 * t + 3 * x))
    note = np.sin(2 * np.pi * np.cumsum(1350 + 420 * x + 60 * np.sin(2 * np.pi * 23 * t)) / SR)
    shape = np.minimum(1, x * 14) * np.minimum(1, (1 - x) * 9)
    return (rub * 0.75 + note * 0.05 * np.sin(np.pi * x) ** 2) * shape


def blip(first, second, length=0.16):
    """A message: two soft notes that belong to no phone in particular."""
    out = np.zeros(int((length + 0.5) * SR))
    for start, f in ((0, first), (0.085, second)):
        t = seconds(length + 0.35)
        tone = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 18) + 0.16 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 60)) * np.exp(-t * 11) * np.minimum(1, t * 900)
        at = int(start * SR)
        out[at : at + len(tone)] += tone
    return out


def error(f, length=0.3, seed=1):
    """A wrong answer: two square waves that do not get on."""
    t = seconds(length)
    tone = signal.square(2 * np.pi * f * t, 0.3) + signal.square(2 * np.pi * f * 1.414 * t, 0.42) * 0.7
    tone = signal.sosfilt(signal.butter(2, 2600, "lp", fs=SR, output="sos"), tone)
    return tone * np.minimum(1, t * 700) * np.minimum(1, (length - t) * 60) * 0.4


def ceramic(seed=4):
    """A cup being put down."""
    dice = np.random.default_rng(seed)
    t = seconds(0.5)
    ring = sum(g * np.sin(2 * np.pi * f * t + dice.uniform(0, 6)) * np.exp(-t * d) for f, g, d in ((1130, 0.5, 34), (2480, 1, 26), (3890, 0.6, 38), (5230, 0.45, 52), (7600, 0.2, 80)))
    body = np.sin(2 * np.pi * 118 * t) * np.exp(-t * 40) * 1.8
    second = np.roll(ring, int(0.031 * SR)) * 0.35
    second[: int(0.031 * SR)] = 0
    return (ring + second) * 0.4 + body + band(dice.standard_normal(len(t)) * np.exp(-t * 220), 300, 5000) * 0.8


def bead(f):
    t = seconds(0.045)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 130) * np.minimum(1, t * 3000)


def cues(film):
    return json.loads((HERE / ".build" / f"{film}.json").read_text())
