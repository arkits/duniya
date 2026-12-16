"""Bake the recorded sounds in public/audio from ElevenLabs sound effects.

Needs numpy and ffmpeg. <takes> is a folder of generated MP3s named
<sound>-<take>.mp3. The prompts are in docs/sounds.md.

  python3 scripts/sounds.py <takes>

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
PLACES = {"amb-market": 1, "amb-beach": 1, "amb-rain": 1}
# Takes to keep, and the longest each may ring on, in seconds.
SINGLE = {
    "engine-start": ([1, 2], 1.9),
    "door": ([1, 2, 3, 4], 0.6),
    "horn-auto": ([1, 2, 3], 0.6),
    "horn-bike": ([1, 2], 0.6),
    "horn-car": ([1, 2, 3], 0.6),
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
}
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


def resample(x, rate):
    at = np.arange(0, len(x) - 1, rate)
    return np.interp(at, np.arange(len(x)), x[:, 0])[:, None]


def loop(x, rms):
    x = x * min(rms / np.sqrt((x**2).mean()), 0.9 / abs(x).max())
    m = int(MARGIN * RATE)
    return np.concatenate([x[-m:], x, x[:m]])


def single(x, longest):
    peak = abs(x).max()
    loud = np.flatnonzero(abs(x).max(1) > 0.04 * peak)
    start = max(0, loud[0] - int(0.002 * RATE))
    return fade(x[start : start + int(longest * RATE)] * 0.85 / peak, 0.001, 0.06)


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


def skid(x):
    """The squeal runs over the take's own loop point. Cut the steady part."""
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


def start(turning, idle, drive, pitch):
    """An engine turned over until it catches, revs and settles to a tick."""
    t = np.arange(int(1.7 * RATE)) / RATE

    def run(x, rate):
        # Play a loop at a rate that changes as it goes.
        at = np.cumsum(rate) % (len(x) - 1)
        return np.interp(at, np.arange(len(x)), x[:, 0] / np.sqrt((x**2).mean()))

    revs = np.interp(t, (0, 0.18, 0.7, 1.7), (0.6, 1.25, 0.75, 0.62)) * pitch
    level = np.interp(t, (0, 0.03, 0.2, 0.75, 1.0), (0, 0.8, 1, 0.6, 0))
    tick = np.interp(t, (0.4, 0.9, 1.1, 1.7), (0, 0.6, 0.6, 0))
    running = run(drive, revs) * level + run(idle, np.full(len(t), pitch)) * tick
    lead = len(turning)
    y = np.zeros(lead + len(t))
    y[:lead] = turning[:, 0] / np.sqrt((turning**2).mean()) * 0.5
    # The last of the turning over is still heard as it catches.
    y[lead - int(0.04 * RATE) :][: len(t)] += running
    return y[:, None] * 0.85 / abs(y).max()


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


# The stretches of amb-street-1 without anyone speaking up, in seconds.
WORDLESS = [(0.9, 3.2), (5.9, 9.0), (9.9, 13.6)]
STREETS = 4  # variations


def muffle(x, hz):
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x, axis=0) / (1 + (f / hz) ** 4)[:, None], len(x), 0)


def plain(x):
    """Hold each band above a hum at one level, and make the top, which is
    only air, from noise. A squeak or a hiss that comes round several times a
    minute is all anyone would notice."""
    edges = (700, 1100, 1700, 2300, 3000, 3900, 5500, 8000, 12000)
    air = np.random.default_rng(0).standard_normal(x.shape)
    y = muffle(x, edges[0])
    n = RATE // 25
    for low, high in zip(edges, (*edges[1:], RATE)):
        band = muffle(x, high) - muffle(x, low)
        level = np.sqrt(np.convolve((band**2).mean(1), np.ones(n) / n, "same"))
        usual = np.median(level)
        if low < 2300:
            y += band * (usual / np.maximum(level, 1e-7))[:, None]
        else:
            hiss = muffle(air, high) - muffle(air, low)
            y += hiss * usual / hiss.std()
    return y


def street(bed, engines, horns, seed):
    """20 s of a street that repeats: traffic wash, vehicles going by a few
    roads away and horns further off, in an order of its own."""
    rng = np.random.default_rng(seed)
    length = 20 * RATE
    y = np.zeros((length, 2))

    def lay(x, at, gain):
        # Whatever runs over the end carries on at the start.
        i = (int(at * RATE) + np.arange(len(x))) % length
        np.add.at(y, i, gain * x / np.sqrt((x**2).mean()))

    grains, overlap = 12, 0.6
    hop = 20 / grains
    n = int((hop + overlap) * RATE)
    ramp = np.sin(np.linspace(0, np.pi / 2, int(overlap * RATE)))[:, None]
    stretch = -1
    for k in range(grains):
        stretch = rng.choice([i for i in range(len(WORDLESS)) if i != stretch])
        a, b = WORDLESS[stretch]
        start = int(rng.uniform(a, b - hop - overlap) * RATE)
        x = bed[start : start + n, :: rng.choice([1, -1])].copy()
        x[: len(ramp)] *= ramp
        x[-len(ramp) :] *= ramp[::-1]
        lay(x, k * hop, 1)
    for k, engine in enumerate(rng.permutation(len(engines))):
        t = np.linspace(-1, 1, int(rng.uniform(5, 8) * RATE))
        # Coming, going, and a little lower once it has passed.
        at = np.cumsum(rng.uniform(0.85, 1.1) * (1 - 0.04 * np.tanh(5 * t)))
        x = engines[engine][:, 0]
        x = np.interp(at % (len(x) - 1), np.arange(len(x)), x)
        x *= np.exp(-((2.6 * t) ** 2))
        pan = (0.5 + 0.4 * np.tanh(2 * t) * rng.choice([1, -1])) * np.pi / 2
        x = np.stack([x * np.cos(pan), x * np.sin(pan)], 1)
        x = muffle(x, rng.uniform(600, 1100))
        lay(x, 5 * k + rng.uniform(0, 3), rng.uniform(0.35, 0.6))
    for k in range(3):
        x = horns[rng.integers(len(horns))][:, 0]
        # Far enough for the buildings to answer.
        t = np.arange(int(1.4 * RATE)) / RATE
        echo = rng.standard_normal((len(t), 2)) * np.exp(-5 * t)[:, None] * 0.02
        echo[0] = 1
        size = len(x) + len(t)
        x = np.fft.irfft(
            np.fft.rfft(x, size)[:, None] * np.fft.rfft(echo, size, 0), size, 0
        )
        pan = rng.uniform(0.25, 0.75) * np.pi / 2
        x = muffle(x * [np.cos(pan), np.sin(pan)], rng.uniform(900, 1800))
        lay(x, 6.7 * k + rng.uniform(0, 5), rng.uniform(0.2, 0.4))
    return y


def main(takes):
    takes = Path(takes)
    for name, take in ENGINES.items():
        save(name, loop(load(takes / f"{name}-{take}.mp3", 1), 0.14), "96k")
    for name, take in PLACES.items():
        save(name, loop(load(takes / f"{name}-{take}.mp3", 2), 0.1), "96k")
    bed = plain(load(takes / "amb-street-1.mp3", 2))
    engines = [
        load(takes / f"{name}-{ENGINES[name]}.mp3", 1)
        for name in ("auto-drive", "bike-drive", "car-drive", "truck-drive")
    ]
    horns = [
        single(load(takes / f"horn-{name}.mp3", 1), 0.6)
        for name in ("auto-1", "auto-2", "bike-1", "car-1", "car-2", "car-3")
    ]
    for i in range(1, STREETS + 1):
        save(f"amb-street-{i}", loop(street(bed, engines, horns, i), 0.1), "96k")
    save("wind", loop(hiss(12, *WIND, 1), 0.1), "96k")
    save("road", loop(hiss(8, *ROAD, 2), 0.1), "96k")
    y = skid(load(takes / "skid-1.mp3", 1))
    save("skid", loop(y, 0.14), "96k")
    print(f"skid loop: {len(y) / RATE:.3f} s")
    for name, (kept, longest) in SINGLE.items():
        for i, take in enumerate(kept, 1):
            channels = 2 if name in STEREO else 1
            x = single(load(takes / f"{name}-{take}.mp3", channels), longest)
            save(f"{name}-{i}", x, "96k")
    idle = load(takes / "bike-idle-2.mp3", 1)
    drive = load(takes / "bike-drive-1.mp3", 1)
    # One kick drags the engine round slowly; a scooter's starter whirrs.
    kick = resample(idle[: int(0.2 * RATE)], 0.5)
    whirr = resample(
        load(takes / "engine-start-1.mp3", 1)[int(0.08 * RATE) : int(0.8 * RATE)], 1.45
    )
    save("bike-start-1", start(fade(kick, 0.15, 0.03), idle, drive, 1), "96k")
    save("scooter-start-1", start(fade(whirr, 0.005, 0.03), idle, drive, 1.22), "96k")
    for name, (before, after) in STEPS.items():
        cut = []
        for take in (1, 2):
            cut += steps(load(takes / f"{name}-{take}.mp3", 1), before, after)
        print(f"{name}: {len(cut)} steps")
        for i, x in enumerate(cut[:STEPS_KEPT], 1):
            save(f"{name}-{i}", x, "96k")


main(sys.argv[1])
