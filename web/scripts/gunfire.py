"""Bake the firearm sounds in public/audio from CC0 field recordings.

Needs numpy and ffmpeg. Sources (links in public/credits.txt):
  <library>  the extracted "Prepared SFX Library" folder
  <reloads>  a folder with reload.wav and assaultriflereload1_0.wav

  python3 scripts/gunfire.py <library> <reloads>

A close microphone alone records a thin snap: it falls 40 dB in 30 ms. Each
shot here layers the close take, the blast from the mid-distance microphone
and the close take an octave down, then evens the decay out so the report has
the body it has in person.
"""

import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 48000
OUT = Path(__file__).resolve().parent.parent / "public" / "audio"

# Decay curves: seconds after the peak, level in dB.
PISTOL_DECAY = (
    [0, 0.006, 0.025, 0.06, 0.12, 0.3, 0.7, 1.15],
    [0, -1, -6, -12, -19, -29, -43, -64],
)
SMG_DECAY = (
    [0, 0.005, 0.02, 0.05, 0.1, 0.25, 0.5, 0.7],
    [0, -1, -7, -15, -23, -34, -47, -64],
)


def load(path):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2"]
        + ["-ar", str(RATE), "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2).astype(float)


def save(name, sound):
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2"]
        + ["-ar", str(RATE), "-i", "-", "-map_metadata", "-1"]
        + ["-c:a", "libmp3lame", "-b:a", "160k", OUT / f"{name}.mp3"],
        input=sound.astype("<f4").tobytes(),
        check=True,
    )


def band(sound, low=0, high=RATE, slope=2):
    """Zero-phase band-pass with Butterworth-like shoulders."""
    n = len(sound)
    f = np.fft.rfftfreq(2 * n, 1 / RATE)
    curve = np.ones_like(f)
    if low:
        curve *= 1 / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** (2 * slope))
    if high < RATE:
        curve *= 1 / np.sqrt(1 + (f / high) ** (2 * slope))
    spectrum = np.fft.rfft(sound, 2 * n, axis=0)
    return np.fft.irfft(spectrum * curve[:, None], 2 * n, axis=0)[:n]


def take(sound, near_time, seconds):
    """Cut one shot, starting 1.5 ms before its first strong sample."""
    start = int((near_time - 0.03) * RATE)
    window = np.abs(sound[start : start + int(0.08 * RATE)]).max(1)
    onset = start + int(np.argmax(window > 0.2 * window.max()))
    begin = onset - int(0.0015 * RATE)
    cut = sound[begin : begin + int(seconds * RATE)]
    cut = np.pad(cut, ((0, int(seconds * RATE) - len(cut)), (0, 0)))
    return cut / np.abs(cut).max()


def level(sound, seconds):
    n = int(seconds * RATE)
    power = (sound**2).mean(1)
    return np.sqrt(np.convolve(power, np.hanning(n) / np.hanning(n).sum(), "same"))


def octave_down(sound):
    n = len(sound)
    at = np.arange(n) / 2
    return np.stack([np.interp(at, np.arange(n), sound[:, c]) for c in (0, 1)], 1)


def shot(near, mid, decay, weight, lift=26):
    n = len(near)
    t = np.arange(n) / RATE
    # The mid microphone also hears the range's own echo: keep its blast only.
    blast = mid * np.interp(t, [0, 0.045, 0.085], [1, 1, 0])[:, None]
    low = band(octave_down(near), 45, 260)
    low *= weight / np.abs(low).max()
    sound = near + 0.75 * blast + low
    sound += 0.8 * band(sound, 0, 180) + 0.9 * band(sound, 1800)
    sound = band(sound, 38, 15000)
    sound /= np.abs(sound).max()
    # Ride the level along the decay curve, following the recording's grain.
    now = level(sound, 0.012)
    peak = int(np.argmax(now))
    want = now[peak] * 10 ** (np.interp(t - t[peak], *decay) / 20)
    gain = np.minimum(want / np.maximum(now, 1e-6), 10 ** (lift / 20))
    gain = np.where(np.arange(n) < peak, 1, gain)
    smooth = np.hanning(int(0.006 * RATE))
    gain = np.convolve(np.pad(gain, 200, "edge"), smooth / smooth.sum(), "same")
    sound = sound * gain[200:-200, None]
    # Distance takes the treble out of the tail.
    dark = band(sound, 0, 3200, 1)
    mix = np.interp(t, [0.05, 0.35], [0, 0.8])[:, None]
    sound = sound * (1 - mix) + dark * mix
    sound = np.tanh(2.6 * sound / np.abs(sound).max())
    fade = np.interp(t, [0, 0.0008, t[-1] - 0.12, t[-1]], [0, 1, 1, 0])
    sound *= fade[:, None]
    return 0.89 * sound / np.abs(sound).max()


def shots(name, near, mid, pairs, decay, seconds, weight):
    near = {k: load(v) for k, v in near.items()}
    mid = load(mid)
    for i, ((file, at), other) in enumerate(pairs, 1):
        a, b = take(near[file], at, seconds), take(mid, other, seconds)
        save(f"{name}-{i}", shot(a, b, decay, weight))


def reload(name, source, pieces, seconds):
    """Place (from, to, at, gain) pieces of a recording on the game's timing."""
    sound = load(source)
    out = np.zeros((int(seconds * RATE), 2))
    for start, end, at, gain in pieces:
        piece = gain * sound[int(start * RATE) : int(end * RATE)]
        edge = int(0.006 * RATE)
        piece[:edge] *= np.linspace(0, 1, edge)[:, None]
        piece[-edge * 4 :] *= np.linspace(1, 0, edge * 4)[:, None]
        i = int(at * RATE)
        piece = piece[: len(out) - i]
        out[i : i + len(piece)] += piece
    out = np.tanh(1.8 * band(out, 90) / np.abs(out).max())
    out[-2400:] *= np.linspace(1, 0, 2400)[:, None]
    save(name, 0.8 * out / np.abs(out).max())


if __name__ == "__main__":
    library, reloads = map(Path, sys.argv[1:3])
    pistol, smg = library / "1911", library / "Carl Gustav M45"
    shots(
        "pistol",
        {"one": pistol / "A_42P.wav"},
        pistol / "A_34P.wav",
        [
            (("one", 0.94), 1.54),
            (("one", 5.0), 6.655),
            (("one", 0.94), 6.655),
            (("one", 5.0), 1.54),
        ],
        PISTOL_DECAY,
        1.2,
        0.4,
    )
    shots(
        "smg",
        {"one": smg / "G_31P.wav", "burst": smg / "G_35P.wav"},
        smg / "G_20P.wav",
        [
            (("one", 0.31), 0.345),
            (("one", 3.5), 2.255),
            (("one", 6.725), 5.265),
            (("burst", 1.06), 0.345),
            (("burst", 6.245), 2.255),
        ],
        SMG_DECAY,
        0.75,
        0.25,
    )
    # Magazine out, magazine in, slide. The lengths match `reload` in
    # src/gameplay/shooting.ts, plus the ring of the last part.
    reload(
        "pistol-reload",
        reloads / "reload.wav",
        [(0.09, 0.24, 0.04, 2), (0.56, 0.86, 0.4, 1.5), (1.025, 1.5, 0.76, 1)],
        1.25,
    )
    reload(
        "smg-reload",
        reloads / "assaultriflereload1_0.wav",
        [(0.13, 0.48, 0.05, 2), (1.04, 1.2, 0.62, 1.2), (1.195, 1.55, 1.1, 1)],
        1.5,
    )
