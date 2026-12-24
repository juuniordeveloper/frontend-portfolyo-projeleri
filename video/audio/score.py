"""The music and sound of each film, tied to the moments the pictures report.

    python3 audio/score.py kareler        writes .build/kareler.wav
"""
import sys

import numpy as np

from studio import (HERE, SR, Studio, band, bead, blip, ceramic, cues, error, flap, key, printer, sheet, squeak, whoosh)

dice = np.random.default_rng(11)


def human(time, spread=0.004):
    return time + dice.normal(0, spread)


def arpeggio(studio, time, step, tones, count, gain=0.4, instrument="marimba", figure=(0, 2, 4, 1, 3, 5, 2, 4, 0, 2, 4, 1, 3, 5, 3, 1), accents=(0, 3, 6, 8, 11, 14), pan=0.25):
    for n in range(count):
        index = figure[n % len(figure)]
        loud = 1.0 if n % 16 in accents else 0.5
        studio.note(instrument, tones[index % len(tones)], human(time + n * step), gain * loud * dice.uniform(0.88, 1.08), pan * (index / 2.5 - 1), length=0.9)


def logo(studio, start, length, tock, tonic):
    """The printer spells the name in six passes; two notes when the yellow square lands."""
    each = length / 6
    for n in range(6):
        studio.put(printer(each * 0.9, 0.82, seed=20 + n, rate=820 + n * 26), start + n * each, 0.34, 0.45 if n % 2 == 0 else -0.45, send=0.1)
        studio.hit("wood2", start + (n + 1) * each - 0.012, 0.22, 0.6 if n % 2 == 0 else -0.6, tune=-5)
    signature(studio, tock, tonic)


def signature(studio, time, tonic):
    studio.hit("wood3", time, 0.55, 0.2)
    studio.note("marimba", tonic - 5, time, 0.7, -0.1, send=0.3)
    studio.note("marimba", tonic, time + 0.19, 0.85, 0.15, send=0.35)
    studio.note("glock", tonic + 12, time + 0.19, 0.16, 0.2, send=0.5)


def message(studio, time, mine=False):
    if mine:
        studio.put(whoosh(0.2, 600, 3200, 0.7, 9), time - 0.1, 0.16, 0.4)
        studio.put(blip(784, 1175, 0.08), time + 0.02, 0.24, 0.3, send=0.12)
    else:
        studio.put(blip(1175, 880), time, 0.42, -0.25, send=0.2)
        studio.hit("wood", time, 0.2, -0.25, tune=3)


def typing(studio, start, end, count, gain=0.4):
    at = np.sort(start + (end - start) * (np.arange(count) + dice.uniform(-0.3, 0.3, count)) / count)
    for n, time in enumerate(at):
        studio.put(key(100 + n), time, gain * dice.uniform(0.6, 1), dice.uniform(-0.35, 0.35), send=0.06)


def press(studio, time):
    studio.put(key(7), time, 0.75, 0, send=0.08)
    studio.hit("wood", time + 0.004, 0.3, tune=-7)


def answer(studio, cue_list):
    """Paper, then a little scale as the bars grow."""
    for cue in cue_list:
        if cue["type"] == "print":
            for n in range(2):
                half = cue["length"] / 2
                studio.put(printer(half * 0.92, 0.66, seed=50 + n), cue["t"] + n * half, 0.26, 0.35 if n else -0.35, send=0.08)
        if cue["type"] == "marker":
            studio.put(squeak(cue["length"]), cue["t"], 0.55, -0.1, send=0.08)
        if cue["type"] == "feed":
            studio.put(sheet(cue["length"], 12), cue["t"], 0.5, send=0.1)
            for n in range(11):
                studio.hit("wood", cue["t"] + cue["length"] * (n / 11) ** 0.8, 0.12, tune=-8 + n * 0.4)


# ---- One: "2.000 sipariş", 90 beats a minute, in A -------------------------------------------------------
def kareler():
    data = cues("kareler")
    studio = Studio(data["duration"])
    beat = 2 / 3
    six = beat / 4
    at = lambda b: b * beat
    A = [57, 64, 69, 71, 73, 76]
    chords = {4: (A, 33), 8: ([54, 61, 66, 69, 73, 76], 30), 12: ([50, 57, 66, 69, 73, 76], 38), 16: ([47, 59, 62, 66, 69, 74], 35), 20: ([52, 59, 64, 66, 68, 71], 28), 24: (A, 33)}

    # One square, one note.
    for b in (0, 1, 2, 3, 31):
        studio.note("marimba", 69, at(b), 0.8 if b != 31 else 0.6, 0, send=0.4)
        studio.hit("wood", at(b), 0.2, 0, tune=5)
    for cue in data["cues"]:
        if cue["type"] == "print":
            studio.put(printer(cue["length"], 0.75, seed=int(cue["t"] * 10)), cue["t"], 0.24, 0, send=0.08)
    # The camera pulls back and one note becomes hundreds.
    ladder = [57, 59, 61, 64, 66, 69, 71, 73, 76, 78, 81, 83, 85, 88]
    pull = np.cumsum(np.linspace(0.115, 0.028, 26))
    pull = at(3.1) + pull / pull[-1] * at(1.85)
    for n, time in enumerate(pull):
        studio.note("marimba", ladder[(n * 3) % 14] if n % 2 else ladder[min(13, n // 2)], time, 0.16 + 0.012 * n, np.sin(n) * 0.7, length=0.5)
    studio.put(whoosh(at(2), 180, 3800, 0.72, 3), at(3.05), 0.3)
    studio.hit("kick", at(4.45), 0.7)

    for start, (tones, root) in chords.items():
        quiet = start == 24
        arpeggio(studio, at(start), six, tones, 16 if not quiet else 20, 0.34 if not quiet else 0.26)
        for tone in tones[1:4]:
            studio.note("vibes", tone + (12 if tone < 56 else 0), human(at(start), 0.006), 0.16, dice.uniform(-0.6, 0.6), send=0.5)
        for b, step, gain in ((0, 0, 0.62), (0.75, 0, 0.3), (1.5, 7, 0.46), (2.5, 0, 0.56), (3.25, 12, 0.32), (3.5, 7, 0.4)):
            if quiet and b > 0:
                continue
            low = root + step
            studio.note("bass", low if low >= 28 else low + 12, human(at(start + b)), gain, 0, length=0.42 if not quiet else 1.8, send=0.03)
    for b in np.arange(4, 24, 0.25):
        if 21.2 <= b < 21.9 or 22.2 <= b < 23.4:
            continue
        place = b % 4
        studio.hit("shake" if (b * 4) % 2 == 0 else "shake2", human(at(b)), 0.2 if (b * 2) % 1 else 0.11, 0.4, send=0.03)
        if place in (0, 1.75, 2.5):
            studio.hit("kick", at(b), 0.62 if place == 0 else 0.42, send=0.02)
            studio.hit("cajon", at(b), 0.34)
        if place in (1, 3):
            studio.hit("clap" if place == 1 else "clap2", human(at(b)), 0.3, -0.12, send=0.16)
            studio.hit("slap", at(b), 0.26, 0.1)
        if place in (0.5, 1.5, 2.25, 3.5):
            studio.hit("bongo2", human(at(b)), 0.15, 0.55)
    # "Same squares." "New question."
    for b in (21.2, 22.2):
        studio.hit("kick", at(b), 0.8)
        studio.hit("clap", at(b), 0.36, send=0.25)
        for tone in (52, 59, 64, 68):
            studio.note("marimba", tone, at(b), 0.34, 0, length=0.35)

    # Every square that lands makes its own small sound, and every seventieth sings.
    scales = [[54, 57, 59, 61, 64, 66, 69, 71, 73, 76, 78, 81], [50, 54, 57, 59, 62, 64, 66, 69, 71, 74, 78, 81], [47, 50, 54, 57, 59, 62, 66, 69, 71, 74, 78, 83], [57, 61, 64, 69, 71, 73, 76, 81, 83, 85, 88, 93]]
    beads = [bead(f) for f in np.geomspace(1500, 5200, 14)]
    for cue in data["cues"]:
        if cue["type"] != "pour":
            continue
        order = sorted(cue["landings"])
        for time, x, rank in order:
            studio.put(beads[int(np.clip((1 - rank) * 11 + dice.integers(0, 3), 0, 13))], time, 0.045 * dice.uniform(0.5, 1), x * 1.6 - 0.8, send=0.05)
        scale = scales[cue["index"]]
        singers = order[:: max(1, len(order) // 30)]
        for n, (time, x, rank) in enumerate(singers):
            note = scale[min(len(scale) - 1, int(n / len(singers) * len(scale)))]
            studio.note("marimba", note + 12, round(time / (six / 2)) * six / 2, 0.2, x * 1.6 - 0.8, length=0.4, send=0.2)
        studio.put(whoosh(0.42, 250, 1500, 0.4, 30 + cue["index"]), cue["t"] - 0.06, 0.24)
    for cue in data["cues"]:
        if cue["type"] == "marker":
            studio.put(squeak(cue["length"]), cue["t"], 0.5, send=0.08)
        if cue["type"] == "word":
            studio.put(sheet(0.22, int(cue["t"] * 7)), cue["t"] - 0.02, 0.16)
    signature(studio, at(25.5), 81)
    studio.hit("kick", at(25.5), 0.5)
    # Everything lets go; only the first note is left.
    for n in range(22):
        studio.note("marimba", ladder[13 - n % 14] + (12 if n < 8 else 0), at(29.42) + n * 0.034, 0.24 * (1 - n / 30), np.cos(n) * 0.7, length=0.35)
    studio.put(whoosh(at(2.0), 3000, 240, 0.8, 8), at(29.95), 0.22)
    studio.mix(HERE / ".build/kareler.wav", {"music": 1.0, "drums": 0.9, "fx": 1.0, "hall": 0.32}, loop=True)


# ---- Two: "Formül", 120 beats a minute, from E minor to C ---------------------------------------------------
def formul():
    data = cues("formul")
    studio = Studio(data["duration"])
    at = lambda b: b * 0.5
    of = {cue["type"]: cue for cue in data["cues"]}

    # The question, and a clock that will not stop.
    for b in np.arange(0, 11.5, 0.5):
        studio.hit("wood" if b % 1 == 0 else "wood2", at(b), 0.2 if b % 1 == 0 else 0.1, 0.3 if b % 1 else -0.3, tune=-3)
    for tone in (40, 52, 59):
        studio.note("piano", tone, 0, 0.5, 0, length=1.4, send=0.3)
    # The harder the formula, the higher the strings climb.
    climb = [40, 40, 41, 40, 43, 43, 44, 43, 46, 46, 47, 46, 47, 48, 49, 50, 51, 52]
    for n, low in enumerate(climb):
        time = at(2 + n * 0.5)
        gain = 0.2 + 0.024 * n
        studio.note("pizz", low + 12, human(time, 0.003), gain, -0.3, length=0.3)
        if n > 5:
            studio.note("pizz", low + 19, human(time + 0.125, 0.003), gain * 0.7, 0.3, length=0.25)
        if n % 2 == 0:
            studio.note("bass", low - 0 if low < 46 else low - 12, time, 0.4 + 0.01 * n, 0, length=0.4)
    for n in range(28):
        studio.hit("ghost", at(8) + n * at(3.4) / 28, 0.04 + 0.4 * (n / 28) ** 2, 0.1, cut=0.2)
    swell = studio.one["swell"]
    peak = int(np.argmax(np.convolve(np.abs(swell).max(axis=1), np.ones(2400) / 2400, "same")))
    studio.put(swell[max(0, peak - int(1.9 * SR)) : peak], at(11.5) - min(peak / SR, 1.9), 0.42, bus="drums")
    for n, (time, letter) in enumerate(of["keys"]["keys"]):
        # Beyond a certain speed single keys blur; every third is enough.
        if time > 3.4 and n % 2 or time > 4.6 and n % 3:
            continue
        studio.put(key(n % 40, soft=letter.islower()), time, 0.36 * dice.uniform(0.65, 1), dice.uniform(-0.5, 0.5), send=0.05)
    studio.put(key(3), of["enter"]["t"], 0.9)
    studio.hit("cajon", of["enter"]["t"], 0.5)

    # The errors.
    horns = [92, 78, 104, 87, 69]
    for cue in data["cues"]:
        if cue["type"] != "error":
            continue
        n = cue["index"]
        big = n in (0, 2, 4)
        studio.hit("boom", cue["t"], 0.95 if big else 0.6, cut=0.45, send=0)
        studio.hit("snare", cue["t"], 0.5, 0.1, cut=0.2, send=0.02)
        studio.hit("whip", cue["t"], 0.35 if big else 0.2, -0.2, cut=0.2, send=0.02)
        studio.put(error(horns[n], 0.3 if n < 4 else 0.46), cue["t"], 0.6, send=0.02)
        for tone in (28, 40, 41, 46, 47):
            studio.note("piano", tone + n % 3, cue["t"], 0.3, 0, length=0.2 if n < 4 else 0.36, send=0.02)

    # A breath. Then the plain way.
    studio.hit("wood", at(17), 0.07, tune=4)
    for time, notes, gain in ((at(18), (48, 55, 64, 71), 0.5), (at(19), (45, 60, 64, 67, 72), 0.42), (at(20.5), (74,), 0.2), (at(21), (76,), 0.24)):
        for n, tone in enumerate(notes):
            studio.note("piano", tone, time + n * 0.012, gain, (n - 1.5) * 0.2, length=2.0, send=0.45)
    typing(studio, of["type"]["t"], of["type"]["end"], of["type"]["count"], 0.42)
    press(studio, of["press"]["t"])

    chords = {25: ([60, 64, 67, 71, 72, 76], 36), 27: ([57, 64, 67, 69, 72, 76], 33), 29: ([53, 60, 65, 69, 72, 76], 41), 31: ([55, 62, 65, 67, 71, 74], 43), 33: ([60, 64, 67, 71, 72, 76], 36)}
    for start, (tones, root) in chords.items():
        last = start == 33
        arpeggio(studio, at(start), 0.125, tones, 8 if not last else 6, 0.36, figure=(0, 2, 4, 1, 3, 5, 2, 4), accents=(0, 3, 6, 8, 11, 14))
        for b, step, gain in ((0, 0, 0.62), (0.75, 7, 0.36), (1.5, 12, 0.44)):
            if not last or b == 0:
                studio.note("bass", root + step if root + step < 50 else root, human(at(start + b)), gain, 0, length=0.3)
    for b in np.arange(25, 34, 0.25):
        place = (b - 25) % 2
        if b >= 33.5:
            break
        studio.hit("shake" if place * 4 % 2 == 0 else "shake2", human(at(b)), 0.16, 0.4, send=0.03)
        if place in (0, 0.75):
            studio.hit("kick", at(b), 0.6 if place == 0 else 0.36, send=0.02)
            studio.hit("cajon", at(b), 0.3)
        if place == 1:
            studio.hit("clap", at(b), 0.32, send=0.18)
            studio.hit("slap", at(b), 0.22)
    answer(studio, data["cues"])
    for cue in data["cues"]:
        if cue["type"] == "bar":
            studio.note("marimba", [84, 81, 79, 76, 74, 72][cue["index"]], cue["t"], 0.34, 0.1 * cue["index"] - 0.2, length=0.4, send=0.2)
    logo(studio, of["logo"]["t"], of["logo"]["length"], of["tock"]["t"], 84)
    for tone in (36, 48, 55, 64, 71):
        studio.note("piano", tone, at(34) + 0.19, 0.3, 0, send=0.4)
    for tone in (60, 67, 76):
        studio.note("vibes", tone, at(34.5) + 0.19, 0.16, 0.2, send=0.5)
    studio.mix(HERE / ".build/formul.wav", {"music": 0.95, "drums": 0.95, "fx": 1.0, "hall": 0.3})


# ---- Three: "Toplantı", 112.5 beats a minute, D minor outside, F on paper ----------------------------------------
def toplanti():
    data = cues("toplanti")
    studio = Studio(data["duration"])
    beat = 16 / 30
    at = lambda b: b * beat
    swing = lambda b: at(np.floor(b) + (0.62 if b % 1 == 0.5 else b % 1))
    every = lambda kind: [cue for cue in data["cues"] if cue["type"] == kind]

    def clock(start, end, gain=0.24):
        for b in np.arange(start, end):
            studio.hit("wood" if b % 2 == 0 else "wood2", at(b), gain, 0.15 if b % 2 else -0.15, tune=2 if b % 2 == 0 else -2, send=0.18)

    def sneak(start, end, high=True):
        """Tiptoe: double bass and fingers snapping."""
        riff = [(0, 38), (0.5, 41), (1, 43), (1.5, 44), (2, 45), (2.5, 41), (3, 40), (3.5, 37)]
        for bar in np.arange(start, end, 4):
            for b, tone in riff:
                if bar + b < end:
                    studio.note("bass", tone, human(swing(bar + b), 0.005), 0.6 if b % 1 == 0 else 0.42, 0, length=0.3, send=0.05)
                    if high and b in (0, 1.5, 3):
                        studio.note("pizz", tone + 24, swing(bar + b), 0.22, 0.35, length=0.25)
            for b in (1, 3):
                if bar + b < end:
                    studio.hit("snap", at(bar + b), 0.36, 0.25, send=0.3)
        for b in np.arange(start, end, 0.5):
            studio.hit("hat" if b % 1 == 0 else "hat2", human(swing(b)), 0.1 if b % 1 == 0 else 0.07, -0.4, cut=0.12)

    def paperland(start, end, first=0):
        """Indoors, where it is warm: the marimba of the other films."""
        chords = [([53, 60, 65, 69, 72, 76], 41), ([50, 60, 65, 69, 72, 74], 38), ([58, 62, 65, 69, 70, 77], 34), ([48, 58, 64, 67, 70, 74], 36)]
        for n, bar in enumerate(np.arange(start, end, 2)):
            tones, root = chords[(n + first) % 4]
            count = int(min(2, end - bar) * 4)
            arpeggio(studio, at(bar), beat / 4, tones, count, 0.34, figure=(0, 2, 4, 1, 3, 5, 2, 4))
            for b, step, gain in ((0, 0, 0.6), (0.75, 0, 0.34), (1.5, 7, 0.44)):
                if bar + b < end:
                    studio.note("bass", root + step, human(at(bar + b)), gain, 0, length=0.32)
            for tone in tones[2:5]:
                studio.note("vibes", tone, at(bar), 0.1, 0.4, length=1.0, send=0.4)
        for b in np.arange(start, end, 0.25):
            place = (b - start) % 2
            studio.hit("shake" if place * 4 % 2 == 0 else "shake2", human(at(b)), 0.15, 0.4, send=0.03)
            if place in (0, 1.25):
                studio.hit("kick", at(b), 0.5 if place == 0 else 0.32, send=0.02)
                studio.hit("cajon", at(b), 0.28)
            if place == 1:
                studio.hit("clap2", at(b), 0.28, send=0.18)
                studio.hit("slap2", at(b), 0.24)

    # 08.55
    clock(0, 7)
    sneak(0, 4.5)
    for cue in every("message"):
        message(studio, cue["t"])
    for cue in every("sent"):
        message(studio, cue["t"], mine=True)
    fall = every("fall")[0]["t"]
    studio.put(whoosh(0.36, 2600, 260, 0.85, 4), fall - 0.04, 0.34)
    thump = every("thump")[0]["t"]
    studio.hit("boom", thump, 0.8, cut=1.4, send=0.12)
    studio.hit("cajon", thump, 0.6)
    studio.put(flap(3, 0.8), thump, 0.9)
    for tone in (26, 38, 44, 50):
        studio.note("piano", tone + 12, thump, 0.34, 0, length=0.9, send=0.3)

    # A million rows.
    run = every("run")[0]
    start, length = run["t"], run["length"]
    size = int(length * SR)
    folds = np.array(run["folds"])
    stream = np.random.default_rng(6).standard_normal((size, 2))
    travel = np.linspace(0, 1, size)
    # Pages a second, from the folds the picture reports: the paper hisses louder the faster it runs.
    clock_ = start + travel * length
    pages = np.interp(clock_, np.concatenate([[start], folds]), np.arange(len(folds) + 1))
    speed = np.gradient(np.interp(np.arange(size), np.arange(0, size, 4800), pages[::4800]), 1 / SR)
    speed = np.clip(speed / speed.max(), 0, 1)
    flutter = 0.55 + 0.45 * np.cos(pages * 2 * np.pi) ** 8
    studio.put(band(stream, 700, 5200) * (flutter * speed)[:, None], start, 0.15, send=0.05)
    for n, time in enumerate(folds):
        studio.put(flap(60 + n % 9), time, 0.27, 0.5 * (-1) ** n, send=0.05)
    passes = int(length / 0.115)
    for n in range(passes):
        studio.put(printer(0.1, 0.85, seed=n, rate=780 + 9 * n), start + n * 0.115, 0.15 * min(1, (passes - n) / 4), 0.5 * (-1) ** n, send=0.05)
    beats = np.arange(7, 12.5, 0.25)
    for n, b in enumerate(beats):
        rise = n / len(beats)
        studio.hit(("bongo", "bongo2", "bongo2", "bongolow")[n % 4] if n % 7 else "bongo", human(at(b), 0.003), 0.2 + 0.26 * rise, 0.4 * (-1) ** n)
        if n % 2 == 0:
            studio.note("bass", 38 + [0, 0, 3, 0, 5, 0, 6, 0, 7, 9, 11][n // 2], at(b), 0.5 + 0.12 * rise, 0, length=0.2)
        if n % 4 == 0:
            studio.hit("kick", at(b), 0.62)
        if n % 4 == 2:
            studio.hit("snap", at(b), 0.36, 0.2, send=0.2)
            studio.hit("slap", at(b), 0.24)
    studio.hit("kick", at(7), 0.9)
    studio.hit("splash", at(7), 0.2, 0.3, cut=1.4, bus="drums")
    # The last row, and the paper folds itself up.
    fold = every("fold")[0]
    studio.hit("boom", fold["t"], 0.6, cut=0.5)
    studio.hit("cajon", fold["t"], 0.6)
    for tone in (53, 57, 62, 64):
        studio.note("pizz", tone, fold["t"], 0.32, 0, length=0.3)
    for n in range(fold["pages"] * 2):
        time = fold["t"] + 0.08 + fold["length"] * 0.94 * (n / (fold["pages"] * 2)) ** 0.72
        studio.put(flap(200 + n, 1.2), time, 0.34 + 0.012 * n, 0.45 * (-1) ** n, send=0.08)
        studio.note("marimba", [65, 67, 69, 72, 74, 77, 79, 81][n % 8] + 12 * (n // 16), time, 0.09 + 0.004 * n, 0.4 * (-1) ** n, length=0.25)
    studio.put(flap(5, 0.7), fold["t"] + fold["length"], 1.0)
    studio.hit("cajon2", fold["t"] + fold["length"], 0.6)

    # On paper, twice; in between, the boss.
    for n, cue in enumerate(every("sheet")):
        studio.put(sheet(0.46, 40 + n), cue["t"], 0.5, send=0.08)
    for cue in every("away"):
        studio.put(sheet(0.34, 47), cue["t"], 0.4, send=0.08)
        studio.hit("kick", cue["t"], 0.5)
    for cue in every("type"):
        typing(studio, cue["t"], cue["end"], cue["count"], 0.38)
    for cue in every("press"):
        press(studio, cue["t"])
    paperland(15, 24)
    clock(24, 28)
    sneak(24, 28)
    paperland(28.5, 35, 1)
    clock(35, 38.5)
    sneak(35, 38.5)
    answer(studio, data["cues"])
    for cue in every("bar"):
        studio.note("marimba", [89, 86, 84, 81, 79, 77][cue["index"]], cue["t"], 0.3, 0.1 * cue["index"] - 0.2, length=0.4, send=0.2)
    heat = every("heat")[0]
    for n in range(24):
        studio.put(bead(1500 + n * 130), heat["t"] + heat["length"] * n / 26, 0.16, n / 12 - 1, send=0.1)
        if n % 2 == 0:
            studio.note("marimba", [65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91][n // 2], heat["t"] + heat["length"] * n / 26, 0.2, n / 12 - 1, length=0.3)
    ring = every("tock")[0]["t"]
    studio.hit("wood3", ring, 0.45)
    studio.note("marimba", 89, ring, 0.4, 0.4, send=0.3)
    for cue in every("dots"):
        for n in range(3):
            studio.hit("wood", cue["t"] + n * cue["length"] / 3, 0.1, -0.3, tune=6 + n)
    # The clock turns to 08.56.
    minute = every("minute")[0]["t"]
    studio.hit("wood3", minute, 0.6, tune=-4, send=0.25)
    studio.put(flap(77, 1.3), minute, 0.6)

    # Coffee: the hurry is over.
    for start_, tones, root in ((38.5, (53, 60, 64, 69), 41), (40.5, (50, 60, 65, 69), 38), (42.5, (58, 62, 65, 69), 34)):
        for n, tone in enumerate(tones):
            studio.note("piano", tone, at(start_) + n * 0.016, 0.34, (n - 1.5) * 0.2, length=1.0, send=0.35)
        studio.note("bass", root, at(start_), 0.55, 0, length=0.9)
        for b in (0, 0.75, 1.5):
            if start_ < 42:
                studio.hit("shake", at(start_ + b), 0.2, 0.4)
                studio.hit("bongo2", at(start_ + b), 0.14, -0.4)
        if start_ < 42:
            studio.hit("snap", at(start_ + 1), 0.3, 0.2, send=0.3)
            for b, tone in ((0.75, 76), (1.25, 77), (1.5, 81)):
                studio.note("vibes", tone, at(start_ + b), 0.24, 0.3, length=1.2, send=0.4)
    cup = every("cup")[0]["t"]
    studio.put(ceramic(), cup, 0.72, 0.25, send=0.2)
    studio.put(whoosh(0.3, 500, 1800, 0.4, 17), every("lift")[0]["t"], 0.12, 0.2)
    printed, tock = every("logo")[0], every("tock")[1]["t"]
    logo(studio, printed["t"], printed["length"], tock, 77)
    for tone in (41, 53, 60, 64, 69):
        studio.note("piano", tone, tock + 0.19, 0.3, 0, send=0.4)
    for tone in (65, 72, 76):
        studio.note("vibes", tone, tock + 0.45, 0.15, 0.2, send=0.5)
    studio.mix(HERE / ".build/toplanti.wav", {"music": 0.95, "drums": 0.95, "fx": 1.0, "hall": 0.3})


if __name__ == "__main__":
    for name in sys.argv[1:] or ("kareler", "formul", "toplanti"):
        {"kareler": kareler, "formul": formul, "toplanti": toplanti}[name]()
        print(name, "scored")
