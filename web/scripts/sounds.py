"""Bake the recorded sounds in public/audio from ElevenLabs sound effects.

Needs numpy and ffmpeg. <takes> is a folder of generated MP3s named
<sound>-<take>.mp3. The prompts are in docs/sounds.md.

  python3 scripts/sounds.py <takes> [sound...]

Named sounds are the only ones baked, and the only ones that need takes.

Single sounds are trimmed to their start and levelled. Walks are cut into
single steps. Loops get MARGIN of themselves on both ends, because browsers
disagree about the silence an MP3 starts with: any window one period long
inside the file repeats cleanly (src/gameplay/recorded-audio.ts).
"""

import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 48000
MARGIN = 0.1  # s
OUT = Path(__file__).resolve().parent.parent / "public" / "audio"

# The best take of each loop.
ENGINES = {
    "auto-idle": 1,
    "auto-drive": 1,
    "bike-idle": 2,
    "bike-drive": 1,
    "car-idle": 1,
    "car-drive": 2,
    "truck-idle": 1,
    "truck-drive": 2,
}
# Places, as the takes each is modelled on. What is heard is noise: breathe().
PLACES = {"amb-street-1": "amb-street-11", "amb-street-2": "amb-street-12"}
PLACES |= {"amb-beach": "amb-beach-1", "amb-rain": "amb-rain-1"}
# A vehicle going by at the end of the street: its engine, the pitch to play it
# at, metres a second, metres away at its closest, and how loud its tyres are.
PASSING = [
    ("car-drive", 0.85, 11, 12, 0.9),
    ("car-drive", 1.05, 15, 15, 1.1),
    ("auto-drive", 0.95, 9, 12, 0.3),
    ("auto-drive", 1.1, 11, 14, 0.3),
    ("bike-drive", 0.9, 11, 12, 0.3),
    ("bike-drive", 1.15, 14, 14, 0.3),
    ("truck-drive", 0.8, 8, 14, 1.0),
    ("truck-drive", 0.95, 10, 16, 1.0),
]
# Takes to keep, and the longest each may ring on, in seconds.
SINGLE = {
    "engine-start": ([1, 2], 1.9),
    "door": ([1, 2, 3, 4], 0.6),
    "horn-auto": ([1, 2, 3], 0.6),
    "horn-bike": ([1, 2], 0.6),
    "horn-car": ([2, 3], 0.6),
    "horn-truck": ([1, 2, 3], 1.9),
    "crash": ([1, 2, 3], 1.6),
    "bump": ([1, 2], 0.7),
    "punch": ([1, 2, 3], 0.4),
    "punch-heavy": ([1, 2, 3], 0.5),
    "body-fall": ([1, 2], 0.5),
    "splash": ([1, 2], 2.8),
    "explosion": ([1, 2, 3], 3.9),
    "glass": ([1, 2, 3], 1.5),
    "fare-paid": ([3], 1),
    "whoosh": ([1], 1.2),
    "horn-bicycle": ([1, 2, 3], 1.2),
    "hit-person": ([1, 2, 3], 0.8),
    "smash-wood": ([1, 2, 3], 1.6),
    "smash-stone": ([1, 2, 3], 1.9),
    "smash-plastic": ([1, 2, 3], 1.2),
    "pole": ([1, 2, 3], 1.6),
    "pole-fall": ([1, 2, 3], 2.2),
    "tree": ([1, 2, 3], 0.6),
    "tree-fall": ([1, 2, 3], 1.8),
    "meow": ([1, 2], 1.25),
    "bark": ([1, 2], 1.35),
    "crow": ([1, 2, 3, 4], 1.5),
    "crows": ([1, 2], 3.5),
    "train-horn": ([1, 2, 3], 2.5),
    "menu-open": ([3], 0.7),
    "menu-close": ([3], 0.6),
    "map-open": ([1, 4], 0.6),
    "map-close": ([2, 3], 0.6),
    "bullet-body": ([1, 2, 3, 4], 0.45),
    "bullet-car": ([1, 2, 3, 4], 0.4),
    "bite": ([1, 2, 3, 4], 1.3),
    "slurp": ([1, 2, 3, 4], 1.1),
    "gurgle": ([1, 2, 3], 3.2),
    "retch": ([1, 2, 3, 4], 1.5),
    "talwar": ([2, 4], 0.5),
    "blade-hit": ([2, 3, 4], 0.5),
    "claws": ([1, 2, 4], 0.4),
    "claws-hit": ([1, 2, 3], 0.4),
    "whip": ([1, 2, 3, 4], 0.7),
    "draw": ([1, 2], 1.0),
    "shop-bell": ([1, 2], 1.4),
    "shop-buy": ([1, 2], 1.4),
}
# Gunshots, as the takes to keep, where the shot is in each, and how soon it is
# 20 dB down. The takes go on for two seconds, some with a second shot in them:
# the street answers in the game (render/shot-effects.ts).
SHOTS = {
    "ak": ([(1, 0), (2, 0.08), (3, 0.17), (4, 0.26)], 0.2),
    "m4": ([(2, 0), (3, 0), (4, 0)], 0.16),
    "katta": ([(1, 0.13), (3, 0), (4, 0)], 0.42),
    "revolver": ([(2, 0), (3, 0), (4, 0)], 0.34),
    "rocket": ([(1, 0.14), (2, 0.05), (4, 0.08)], 1.5),
}
# Working the action, as the take, where it starts and ends.
RELOADS = {
    "ak-reload": (1, 0.08, 1.85),
    "m4-reload": (1, 0, 1.6),
    "katta-reload": (1, 0.03, 1.66),
    "revolver-reload": (2, 0.25, 1.45),
    "rocket-reload": (1, 0.1, 1.5),
}
# What the police shout, as the takes that go through the loudspeaker.
SHOUTS = {
    "police-driver": ["pull-over-1", "side-1", "hero-2", "stop-1", "pull-over-2"],
    "police-anyone": ["gaya-1", "ruk-1", "poori-2", "haath-1", "gaya-3"],
}
# Where the shop's radio cuts into its song, for how long and the join, s.
RADIO = (2.6, 41.739, 0.12)
# Starts give way to the engine's own loop, so they fade out slowly. The takes,
# and how long they are.
STARTS = {
    "bike-start": ([4, 6], 2),
    "scooter-start": ([4, 5], 2),
    "heli-start": ([2], 4),
    "cessna-start": ([1], 3.2),
}
HELICOPTER = {"heli-rotor": 1, "heli-turbine": 4}
# The stretch of the rotor where the blades slap hardest, from beat to beat: its
# start, length and join, s.
CHOP = (3.0, 5.35, 0.07)
# Loops of the planes' engines, as the takes laid over each other: the take, the
# stretch of it to scatter over the loop (None for all of it, as it is), how loud
# it is and what to keep below, Hz. The best jets fly past, which must not be
# heard every time round.
PLANES = {
    "cessna-idle": [(1, None, 1, None)],
    "cessna-drive": [(3, None, 1, None)],
    "turboprop": [(2, None, 1, None)],
    "jet-idle": [(6, (1.9, 5.8), 1, None), (3, None, 0.7, None)],
    "jet-roar": [(5, (1.9, 6), 1, None), (1, None, 1, 500)],
}
TRAINS = [1, 2, 3]
# Where the quiet before these is cut, so that they answer at once.
PROMPT = {"menu-open", "menu-close", "map-open", "map-close"}
PROMPT |= {"bullet-body", "bullet-car", "blade-hit", "claws-hit", "whip"}
STEREO = {"whoosh"}  # single sounds that move across; the rest are mono
# Seconds before and after the loudest moment of a step.
STEPS = {"steps-pavement": (0.05, 0.22), "steps-sand": (0.14, 0.24)}
STEPS_KEPT = 8


def load(path, channels):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "f32le"]
        + ["-ac", str(channels), "-ar", str(RATE), "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).astype(float)


def save(name, x, bitrate):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", str(x.shape[1])]
        + ["-ar", str(RATE), "-i", "-", "-map_metadata", "-1", "-b:a", bitrate]
        + [OUT / f"{name}.mp3"],
        input=x.astype(np.float32).tobytes(),
        check=True,
    )


def fade(x, start, end):
    """Ease the ends to silence over start and end seconds."""
    x = x.copy()
    for seconds, part in ((start, slice(None)), (end, slice(None, None, -1))):
        n = min(len(x), int(seconds * RATE))
        x[part][:n] *= np.linspace(0, 1, n)[:, None]
    return x


def loop(x, rms):
    x = x * min(rms / np.sqrt((x**2).mean()), 0.9 / abs(x).max())
    m = int(MARGIN * RATE)
    return np.concatenate([x[-m:], x, x[:m]])


def single(x, longest, floor=0.04):
    peak = abs(x).max()
    loud = np.flatnonzero(abs(x).max(1) > floor * peak)
    start = max(0, loud[0] - int(0.002 * RATE))
    return fade(x[start : start + int(longest * RATE)] * 0.85 / peak, 0.001, 0.06)


def carried(x):
    """Less of the bass that laptops and phones cannot play, so that the rest
    of a thud is louder."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)[:, None]
    gain = 0.35 + 0.65 * f**4 / (f**4 + 130**4)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * gain, len(x), axis=0)


def above(x, hz):
    """Without the rumble below `hz`."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)[:, None]
    return np.fft.irfft(np.fft.rfft(x, axis=0) * f**4 / (f**4 + hz**4), len(x), axis=0)


def shot(x, at, down):
    """One round, dying away."""
    x = x[int(at * RATE) :]
    t = np.arange(len(x))[:, None] / RATE
    x = x * 10 ** (-np.maximum(0, t - 0.02) / down)
    x = x[: int(3 * down * RATE)]
    # Driven a little, as a loud noise is on tape.
    return single(np.tanh(1.8 * x / abs(x).max()), 3 * down, 0.12)


def stretch(x, *seconds):
    """Part of a take that repeats: where it starts, its length and the join."""
    start, length, blend = (round(t * RATE) for t in seconds)
    y = x[start : start + length].copy()
    s = np.linspace(0, np.pi / 2, blend)[:, None]
    y[:blend] = y[:blend] * np.sin(s) + x[start + length :][:blend] * np.cos(s)
    return y


def transistor(x):
    """A song on a small old radio, cut to 16 bars."""
    y = stretch(x, *RADIO)
    f = np.fft.rfftfreq(len(y), 1 / RATE)[:, None]
    band = 1 / np.sqrt((1 + (320 / np.maximum(f, 1)) ** 6) * (1 + (f / 3600) ** 6))
    y = np.fft.irfft(np.fft.rfft(y, axis=0) * band, len(y), axis=0)
    return np.tanh(1.5 * y / y.std() / 3)


def loudspeaker(x):
    """A voice from the horn on a police car's roof: no bass or top, driven
    until it breaks up, and thrown back by the buildings."""
    x = np.concatenate([x[:, 0], np.zeros(int(0.6 * RATE))])
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / RATE)

    def band(x, low, high):
        passed = 1 / np.sqrt(
            (1 + (low / np.maximum(f, 1)) ** 8) * (1 + (f / high) ** 8)
        )
        return np.fft.irfft(np.fft.rfft(x) * passed, n)

    x = band(x, 420, 3800)
    # The amplifier evens out the words, and leaves the gaps between them.
    level = np.sqrt(np.convolve(x**2, np.ones(1920) / 1920, "same"))
    x = x / np.maximum(level, 0.18 * level.max())
    x = np.tanh(1.6 * x)
    # What a horn of this size rings at.
    ring = 1 + sum(
        g * np.exp(-0.5 * ((f - hz) / (0.09 * hz)) ** 2)
        for hz, g in ((760, 0.7), (1650, 1.1), (2700, 0.9))
    )
    x = band(np.fft.irfft(np.fft.rfft(x) * ring, n), 420, 3600)
    echo = np.zeros(n)
    for after, gain in ((0.09, 0.22), (0.17, 0.15), (0.29, 0.1), (0.43, 0.05)):
        k = int(after * RATE)
        echo[k:] += gain * x[:-k]
    return (x + band(echo, 420, 1800))[:, None]


def adhan(x):
    """Haji Ali, a solo call through an outdoor horn."""
    # The first "as-salah" loses a syllable in this take. Join to the
    # second on the sibilant and back in the breath before the next line.
    start, repeat, length = (round(t * RATE) for t in (51.01, 54.55, 2.23))
    blend = fade(np.ones((length, 1)), 0.07, 0.13)
    first = x[start : start + length]
    first += blend * (x[repeat : repeat + length] - first)

    # Preserve the open-air decay already on the voice. A narrower passband
    # and a gentle presence peak give the horn its colour without clipping.
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    band = 1 / np.sqrt((1 + (235 / np.maximum(f, 1)) ** 6) * (1 + (f / 4600) ** 6))
    presence = 1 + 0.45 * np.exp(-0.5 * ((f - 1650) / 580) ** 2)
    voice = np.fft.irfft(np.fft.rfft(x[:, 0]) * band * presence, len(x))
    return loop(fade(np.tanh(voice * 2)[:, None], 0.3, 0.8), 0.13)


def steps(x, before, after):
    """The separate steps of a walk, evened out."""
    w = RATE // 100
    level = np.sqrt(np.add.reduceat((x**2).mean(1), np.arange(0, len(x), w)) / w)
    found = []
    while level.max() > 0:
        i = int(level.argmax())
        if found and level[i] < 0.2 * found[0][0]:
            break
        found.append((level[i], i * w))
        # A walker takes two steps a second at most.
        level[max(0, i - 35) : i + 35] = 0
    cut = []
    for _, at in found:
        a, b = at - int(before * RATE), at + int(after * RATE)
        if a < 0 or b > len(x):
            continue
        step = x[a:b]
        cut.append(fade(step * 0.8 / abs(step).max(), 0.012, 0.08))
    return cut


def steady(x):
    """The longest unbroken part of a take, which runs over its loop point."""
    x = np.concatenate([x, x])
    w = RATE // 50
    level = np.sqrt(np.add.reduceat((x**2).mean(1), np.arange(0, len(x), w)) / w)
    loud = [*(level > 0.25 * np.percentile(level, 90)), False]
    best, start = (0, 0), None
    for i, on in enumerate(loud):
        if on and start is None:
            start = i
        elif not on and start is not None:
            best, start = max(best, (i - start, start)), None
    length, start = best
    x = x[(start + 5) * w : (start + length - 5) * w]
    # Even out the swells, then fold the tail over the head.
    t = np.arange(len(x)) / RATE
    level = np.sqrt(np.convolve((x**2).mean(1), np.ones(4800) / 4800, "same"))
    x = x / np.maximum(level, 0.2 * level.max())[:, None]
    n = int(0.15 * RATE)
    s = t[:n, None] / 0.15 * np.pi / 2
    y = x[:-n].copy()
    y[:n] = y[:n] * np.sin(s) + x[-n:] * np.cos(s)
    return y


def even(x):
    """A loop without its slow swells, which still repeats without a seam."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)[:, None]
    slow = np.exp(-0.5 * (0.7 * f) ** 2)
    power = np.fft.irfft(np.fft.rfft(x**2, axis=0) * slow, len(x), axis=0)
    level = np.sqrt(np.maximum(power, 0))
    return x / np.maximum(level, 0.02 * level.max())


def scatter(x, n, seed):
    """`n` samples of loop out of pieces of `x`, laid over each other in no order
    that the ear could learn."""
    rng = np.random.default_rng(seed)
    half = round(0.4 * RATE)
    window = np.sin(np.pi * (np.arange(2 * half) + 0.5) / (2 * half))[:, None]
    y = np.zeros((n, x.shape[1]))
    last = -RATE
    for at in range(0, n, half):
        start = last
        while abs(start - last) < 0.15 * RATE:
            start = int(rng.integers(0, len(x) - 2 * half))
        y[(at + np.arange(2 * half)) % n] += x[start : start + 2 * half] * window
        last = start
    return y


def aeroplane(takes):
    """An engine out of one or more takes, (samples, stretch, gain, top) each."""
    out = 0
    for x, part, gain, top in takes:
        y = even(x)
        if part:
            start, end = (round(t * RATE) for t in part)
            y = scatter(y[start:end], len(x), 1)
        y = y / y.std()
        if top:
            f = np.fft.rfftfreq(len(y), 1 / RATE)[:, None]
            low = np.fft.rfft(y, axis=0) / np.sqrt(1 + (f / top) ** 4)
            y = np.fft.irfft(low, len(y), axis=0)
        out = out + gain * y
    return out


def hiss(seconds, shape, unsteady, seed):
    """Stereo noise that repeats without a seam. `shape` is the level in dB at
    each Hz, `unsteady` how far it swells, in dB, at each rate in Hz."""
    rng = np.random.default_rng(seed)
    n = int(seconds * RATE)

    def noise(shape):
        f = np.fft.rfftfreq(n, 1 / RATE)
        hz, db = zip(*shape)
        level = 10 ** (np.interp(np.log(f + 1e-9), np.log(hz), db) / 20)
        x = np.fft.irfft(level * np.exp(2j * np.pi * rng.random(len(f))), n)
        return x / x.std()

    both, left, right = (noise(shape) for _ in range(3))
    swell = np.zeros(n)
    for db, low, high in unsteady:
        # Whole waves only, so that the swells repeat as well.
        f = np.arange(np.ceil(low * seconds), high * seconds + 1)
        t = np.arange(n) / n
        w = sum(np.sin(2 * np.pi * (k * t + rng.random())) for k in f)
        swell += db * w / w.std()
    x = np.stack([both + 0.8 * left, both + 0.8 * right], 1)
    return x * 10 ** (swell / 20)[:, None]


def breathe(x, seed, rate, swell=1):
    """Noise that swells and fades as `x` does in each third of an octave, no
    faster than `rate` Hz. Speech is made of changes several times faster and
    of pitch, and neither gets through, so this cannot say anything, whatever
    was in `x`. A horn or a shout would be a puff of air: each band is held to
    twice its usual level. `swell` is how much of the rise and fall is kept."""
    rng = np.random.default_rng(seed)
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / RATE)
    octave = np.log2(np.maximum(f, 1) / 1000)
    slow = np.exp(-0.5 * (f / rate) ** 2)
    both = rng.standard_normal(n)
    out = np.zeros_like(x)
    for c in range(x.shape[1]):
        heard = np.fft.rfft(x[:, c])
        noise = np.fft.rfft(both + 0.8 * rng.standard_normal(n))
        for third in range(-15, 14):
            band = np.cos(np.clip((octave * 3 - third) * np.pi / 2, -1.5708, 1.5708))
            power = np.fft.irfft(heard * band, n) ** 2
            power = np.maximum(np.fft.irfft(np.fft.rfft(power) * slow, n), 0)
            usual = np.median(power)
            level = np.sqrt(usual * np.minimum(power / usual, 4) ** swell)
            carrier = np.fft.irfft(noise * band, n)
            out[:, c] += carrier / carrier.std() * level
    return out


def going_by(engine, pitch, v, closest, tyres, seed):
    """An engine's loop driven past: louder, brighter and higher in pitch as
    it comes, and echoing off the buildings."""
    seconds = 9
    t = np.arange(seconds * RATE) / RATE - seconds / 2
    r = np.hypot(v * t, closest)
    doppler = 1 / (1 + v * v * t / r / 343)
    at = np.cumsum(pitch * doppler) % len(engine)
    x = np.interp(at, np.arange(len(engine)), engine[:, 0], period=len(engine))
    x /= x.std()
    x += tyres * hiss(seconds, *TYRES, seed)[:, 0]
    near = closest / r
    # What is far off has lost its top.
    dull = np.fft.rfftfreq(len(x), 1 / RATE)
    dull = np.fft.irfft(np.fft.rfft(x) / (1 + (dull / 500) ** 2), len(x))
    x = near**1.3 * (dull + near**2 * (x - dull))
    tail = np.random.default_rng(seed).standard_normal(RATE)
    tail *= np.exp(-np.arange(RATE) / RATE * 9)
    size = 2 * len(x)
    echo = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(tail, size), size)[: len(x)]
    x = x + 0.35 * echo * x.std() / echo.std()
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    x = np.fft.irfft(np.fft.rfft(x) * f**2 / (f**2 + 90**2), len(x))  # no boom
    x = fade(x[:, None], 1.5, 1.5)
    return x * 0.8 / abs(x).max()


# Air over a moving vehicle, and tyres on asphalt. Nothing here is recorded.
WIND = (
    [(20, -30), (60, -6), (180, 0), (500, -5), (1500, -16), (5000, -32), (20000, -60)],
    [(1.6, 0.1, 0.8), (1.1, 2, 7)],
)
ROAD = (
    [(20, -30), (45, -4), (90, 0), (200, -5), (500, -17), (900, -15), (2500, -34)]
    + [(20000, -70)],
    [(0.8, 0.2, 2), (0.6, 8, 20)],
)
# Tyres from the pavement: less rumble, more rush.
TYRES = (
    [(20, -50), (100, -18), (300, -10), (800, 0), (1500, -3), (4000, -16)]
    + [(20000, -50)],
    [(0.5, 0.2, 2)],
)


def main(takes, *only):
    takes = Path(takes)

    def asked(table):
        return [(k, v) for k, v in table.items() if not only or k in only]

    for name, take in asked(ENGINES):
        save(name, loop(load(takes / f"{name}-{take}.mp3", 1), 0.14), "96k")
    if not only or "haji-ali" in only:
        save("haji-ali", adhan(load(takes / "haji-ali-1.mp3", 1)), "80k")
    for name, take in asked(PLACES):
        # Waves come and go. A city hums: swelling, it would sound like the sea.
        how = {"amb-beach": (1.5,), "amb-rain": (0.8,)}.get(name, (0.3, 0.35))
        x = breathe(load(takes / f"{take}.mp3", 2), 3, *how)
        save(name, loop(x, 0.1), "96k")
    for _, passing in asked({"passing": PASSING}):
        for i, (engine, *drive) in enumerate(passing, 1):
            x = load(takes / f"{engine}-{ENGINES[engine]}.mp3", 1)
            save(f"passing-{i}", going_by(x, *drive, i), "64k")
    for name, (seconds, shape, seed) in asked(
        {"wind": (12, WIND, 1), "road": (8, ROAD, 2)}
    ):
        save(name, loop(hiss(seconds, *shape, seed), 0.1), "96k")
    for name, take in asked({"skid": 1, "scrape": 2}):
        y = steady(load(takes / f"{name}-{take}.mp3", 1))
        save(name, loop(y, 0.14), "96k")
        print(f"{name} loop: {len(y) / RATE:.3f} s")
    for name, (kept, longest) in asked(SINGLE):
        for i, take in enumerate(kept, 1):
            x = load(takes / f"{name}-{take}.mp3", 2 if name in STEREO else 1)
            if name == "bullet-body":
                x = carried(x)
            if name == "talwar":
                x = above(x, 350)
            floor = 0.12 if name in PROMPT else 0.04
            save(f"{name}-{i}", single(x, longest, floor), "96k")
    for name, (kept, down) in asked(SHOTS):
        for i, (take, at) in enumerate(kept, 1):
            x = load(takes / f"{name}-{take}.mp3", 1)
            save(f"{name}-{i}", shot(x, at, down), "128k")
    for name, (take, start, end) in asked(RELOADS):
        x = load(takes / f"{name}-{take}.mp3", 1)[int(start * RATE) :]
        x = fade(x[: int((end - start) * RATE)], 0.004, 0.06)
        save(name, x * 0.85 / abs(x).max(), "96k")
    if not only or "shop-room" in only:
        save("shop-room", loop(load(takes / "shop-room-1.mp3", 1), 0.06), "64k")
    if not only or "shop-radio" in only:
        x = transistor(load(takes / "shop-radio-1.mp3", 1))
        save("shop-radio", loop(x, 0.12), "64k")
    for name, kept in asked(SHOUTS):
        for i, take in enumerate(kept, 1):
            x = loudspeaker(load(takes / f"{take}.mp3", 1))
            save(f"{name}-{i}", single(x, 4.5), "64k")
    for name, take in asked(HELICOPTER):
        x = load(takes / f"{name}-{take}.mp3", 1)
        if name == "heli-rotor":
            x = np.tanh(0.16 * stretch(x, *CHOP) / x.std())
        save(name, loop(x, 0.14), "96k")
    for name, layers in asked(PLANES):
        x = [(load(takes / f"{name}-{n}.mp3", 1), *how) for n, *how in layers]
        save(name, loop(aeroplane(x), 0.14), "96k")
    for name, (kept, longest) in asked(STARTS):
        for i, take in enumerate(kept, 1):
            x = single(load(takes / f"{name}-{take}.mp3", 1), longest, 0.12)
            save(f"{name}-{i}", fade(x, 0, 0.7), "96k")
    for _, kept in asked({"train": TRAINS}):
        for i, take in enumerate(kept, 1):
            # All of it: a train is heard long before it is loud.
            x = load(takes / f"train-{take}.mp3", 1)
            save(f"train-{i}", fade(x * 0.85 / abs(x).max(), 0.5, 1), "64k")
    for name, (before, after) in asked(STEPS):
        cut = []
        for take in (1, 2):
            cut += steps(load(takes / f"{name}-{take}.mp3", 1), before, after)
        print(f"{name}: {len(cut)} steps")
        for i, x in enumerate(cut[:STEPS_KEPT], 1):
            save(f"{name}-{i}", x, "96k")


main(*sys.argv[1:])
