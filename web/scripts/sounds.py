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
# The street has several, and the game drifts from one to another.
STREETS = [7, 9, 11, 12]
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
    "horn-bicycle": ([1, 2, 3], 1.2),
    "hit-person": ([1, 2, 3], 0.8),
    "smash-wood": ([1, 2, 3], 1.6),
    "smash-stone": ([1, 2, 3], 1.9),
    "smash-plastic": ([1, 2, 3], 1.2),
    "pole": ([1, 2, 3], 1.6),
    "pole-fall": ([1, 2, 3], 2.2),
    "tree": ([1, 2, 3], 0.6),
    "tree-fall": ([1, 2, 3], 1.8),
    "crow": ([1, 2, 3, 4], 1.5),
    "crows": ([1, 2], 3.5),
    "train-horn": ([1, 2, 3], 2.5),
}
# Starts give way to the engine's own loop, so they fade out slowly.
STARTS = {"bike-start": [4, 6], "scooter-start": [4, 5, 6]}
TRAINS = [1, 2, 3]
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


def hold(x):
    """Keep what stands out, a horn or a lorry, within 9 dB of the rest. It
    comes round every 20 s."""
    n = RATE // 20
    level = np.sqrt(np.convolve((x**2).mean(1), np.ones(n) / n, "same"))
    gain = np.minimum(1, 2.8 * np.median(level) / np.maximum(level, 1e-7))
    return x * np.convolve(gain, np.ones(n) / n, "same")[:, None]


def single(x, longest, floor=0.04):
    peak = abs(x).max()
    loud = np.flatnonzero(abs(x).max(1) > floor * peak)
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


def main(takes):
    takes = Path(takes)
    for name, take in ENGINES.items():
        save(name, loop(load(takes / f"{name}-{take}.mp3", 1), 0.14), "96k")
    for name, take in PLACES.items():
        save(name, loop(load(takes / f"{name}-{take}.mp3", 2), 0.1), "96k")
    for i, take in enumerate(STREETS, 1):
        x = hold(load(takes / f"amb-street-{take}.mp3", 2))
        save(f"amb-street-{i}", loop(x, 0.1), "96k")
    save("wind", loop(hiss(12, *WIND, 1), 0.1), "96k")
    save("road", loop(hiss(8, *ROAD, 2), 0.1), "96k")
    for name, take in (("skid", 1), ("scrape", 2)):
        y = steady(load(takes / f"{name}-{take}.mp3", 1))
        save(name, loop(y, 0.14), "96k")
        print(f"{name} loop: {len(y) / RATE:.3f} s")
    for name, (kept, longest) in SINGLE.items():
        for i, take in enumerate(kept, 1):
            channels = 2 if name in STEREO else 1
            x = single(load(takes / f"{name}-{take}.mp3", channels), longest)
            save(f"{name}-{i}", x, "96k")
    for name, kept in STARTS.items():
        for i, take in enumerate(kept, 1):
            x = single(load(takes / f"{name}-{take}.mp3", 1), 2, 0.12)
            save(f"{name}-{i}", fade(x, 0, 0.7), "96k")
    for i, take in enumerate(TRAINS, 1):
        # All of it: a train is heard long before it is loud.
        x = load(takes / f"train-{take}.mp3", 1)
        save(f"train-{i}", fade(x * 0.85 / abs(x).max(), 0.5, 1), "64k")
    for name, (before, after) in STEPS.items():
        cut = []
        for take in (1, 2):
            cut += steps(load(takes / f"{name}-{take}.mp3", 1), before, after)
        print(f"{name}: {len(cut)} steps")
        for i, x in enumerate(cut[:STEPS_KEPT], 1):
            save(f"{name}-{i}", x, "96k")


main(sys.argv[1])
