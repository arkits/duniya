"""Run blender -b -P scripts/railway.py from web."""

import os, sys
from mathutils import Vector
from math import cos, sin, pi

sys.path.insert(0, os.path.dirname(__file__))
from local_train import Mesh, save, cream, iron, steel, black, gold, red, sides

lights = {}


def lamp(m, name, y, z, c, x, end, r):
    lights[name] = c
    m.child(name, None, name).rod((x, y, z), (end, y, z), r, c, 20)


gate = Mesh("CrossingGate")
gate.box(0, 0.08, 0, 0.67, 0.16, 0.67, "979386", 0.055, axis=1)
gate.box(-0.122, 0.64, 0, 0.405, 0.98, 0.58, gold, 0.04)
gate.rod((-0.11, 1, 0), (-0.11, 2.78, 0), 0.057, iron)
for s in sides:
    gate.box(-0.11, 1.98, 0.165 * s, 0.14, 0.28, 0.31, black, 0.065, axis=0)
    lamp(
        gate,
        "CrossingLamp_" + ("A" if s < 0 else "B"),
        1.98,
        0.165 * s,
        "ff2313",
        -0.2,
        -0.02,
        0.106,
    )
    gate.rod(
        (-0.11 + s * 0.05, 2.46, -s * 0.302),
        (-0.11 + s * 0.05, 2.92, s * 0.302),
        0.063,
        cream,
        4,
    )
gate.rod((-0.11, 2.21, 0), (-0.11, 2.32, 0), 0.145, iron, 16)
boom = Mesh("CrossingBoom")
for i in range(10):
    boom.box(0.2, 0, 0.25 + i * 0.5, 0.09, 0.133, 0.5, cream if i % 2 else red)
    boom.rod((0.2, -0.06, 0.25 + i * 0.5), (0.2, -0.48, 0.25 + i * 0.5), 0.011, iron)
boom.box(0.2, -0.48, 2.5, 0.026, 0.04, 4.6, red)
boom.box(0.2, 0, -0.4, 0.19, 0.26, 0.8, iron, 0.04)
boom.rod((0, 0, 0), (0.34, 0, 0), 0.11, gold, 16)
signal = Mesh("SignalPost")
signal.box(0, 0.15, 0, 0.48, 0.3, 0.48, "928d82")
signal.rod((0, 0.3, 0), (0, 3.65, 0), 0.077, steel, 12)
signal.box(-0.05, 3.95, 0, 0.21, 1.3, 0.46, black, 0.12, axis=0)
for s in sides:
    signal.rod((0.22, 0.05, s * 0.175), (0.22, 4.5, s * 0.175), 0.018, iron)
for i in range(15):
    signal.rod(
        (0.22, 0.27 + i * 0.29, -0.175), (0.22, 0.27 + i * 0.29, 0.175), 0.014, iron
    )
for i, (k, c) in enumerate(
    [("red", "ff2211"), ("yellow", "ffbb00"), ("green", "29ed83")]
):
    lamp(signal, "Signal_" + k, 3.55 + i * 0.4, 0, c, -0.15, -0.186, 0.124)
station = Mesh("StationSign")
station.box(0, 2.075, 0, 3.4, 1.15, 0.12, "ffc522", 0.035)
indicator = Mesh("Indicator")
indicator.box(0, -0.925, 0, 1.7, 0.45, 0.214, black, 0.04)
for s in sides:
    station.box(1.41 * s, 0.77, 0, 0.16, 1.54, 0.22, "bcb8aa")
    indicator.rod((0.6 * s, 0, 0), (0.6 * s, -0.7, 0), 0.018, iron)
    k = "A" if s > 0 else "B"
    station.sign("SignFace_" + k, 0, 2.075, 0.067 * s, 3.29, 1.04, s)
    indicator.sign("IndicatorFace_" + k, 0, -0.925, 0.11 * s, 1.6, 0.36, s)
ticket = Mesh("TicketMachine")
ticket.box(0, 0.8, 0, 0.7, 1.6, 0.48, "286683", 0.045)
ticket.box(0, 1.16, 0.25, 0.56, 0.47, 0.038, black, 0.035)
ticket.box(0, 1.16, 0.27, 0.48, 0.37, 0.008, "7cb3c3")
ticket.box(0, 0.66, 0.25, 0.36, 0.115, 0.035, black)
bench = Mesh("PlatformBench")
bench.box(0, 0.355, 0, 1.56, 0.09, 0.13, iron)
for s in sides:
    bench.box(0.58 * s, 0.17, 0, 0.08, 0.34, 0.39, steel, 0.025, axis=0)
for i in (-1, 0, 1):
    bench.box(0.52 * i, 0.423, 0, 0.495, 0.049, 0.48, steel, 0.042, axis=1)
    bench.box(0.52 * i, 0.64, -0.22, 0.495, 0.49, 0.05, steel, 0.052)
# Gate service hatch, warning stripes and pivot bearings
for i in range(3):
    gate.box(0.088, 0.36 + i * 0.23, 0, 0.018, 0.088, 0.58, black)
gate.box(-0.33, 0.64, 0, 0.022, 0.74, 0.45, iron, 0.04, axis=0)
gate.box(-0.343, 0.64, 0, 0.006, 0.68, 0.41, gold, 0.03, axis=0)
for s in sides:
    gate.box(-0.11, 0.64, 0.293 * s, 0.31, 0.77, 0.013, iron, 0.035)
    for i in range(7):
        gate.box(-0.11, 0.59 + i * 0.05, 0.308 * s, 0.215, 0.02, 0.025, "696459")
    gate.rod(
        (-0.11 + s * 0.05, 2.46, -s * 0.302),
        (-0.11 + s * 0.05, 2.55, -s * 0.183),
        0.068,
        red,
        4,
    )
    gate.rod(
        (-0.11 + s * 0.05, 2.83, s * 0.183),
        (-0.11 + s * 0.05, 2.92, s * 0.302),
        0.068,
        red,
        4,
    )
    for t in sides:
        gate.rod(
            (0.262 * t, 0.16, 0.25 * s), (0.262 * t, 0.2, 0.25 * s), 0.031, iron, 6
        )
gate.rod((-0.11, 2.15, 0), (-0.11, 2.22, 0), 0.163, steel, 16)
boom.rod((0.32, 0, 0), (0.349, 0, 0), 0.065, iron, 12)
for j in range(3):
    boom.box(0.2, 0, -0.71 + j * 0.125, 0.227, 0.32, 0.088, "514e48", 0.03)
# Visors, ladder brackets, insulated mast bands
for i in range(3):
    y = 3.55 + 0.4 * i
    for j in range(12):
        a, b = pi * j / 12, pi * (j + 1) / 12

        def arc(t, r):
            return (y + sin(t) * r, r * cos(t))

        signal.prism(
            (-0.245, 0, 0),
            (-0.155, 0, 0),
            (
                Vector((0, 1, 0)),
                Vector((0, 0, 1)),
                [arc(a, 0.148), arc(b, 0.148), arc(b, 0.16), arc(a, 0.16)],
            ),
            iron,
        )
for j in range(4):
    y = 0.55 + j * 0.8
    signal.rod((0, y, 0), (0.22, y, 0), 0.023, iron)
    signal.rod((0, y, 0), (0, y + 0.23, 0), 0.081, black)
signal.box(0, 2.91, 0, 0.176, 0.26, 0.312, cream, 0.018, axis=0)
for s in sides:
    station.box(1.41 * s, 0.165, 0, 0.26, 0.33, 0.30, "777570", 0.023, axis=1)
    station.box(1.41 * s, 1.43, 0, 0.226, 0.14, 0.262, iron)
    station.box(0, 2.075, 0.061 * s, 3.35, 1.1, 0.004, black, 0.026)
    indicator.box(0.6 * s, -0.68, 0, 0.132, 0.04, 0.16, iron)
    indicator.box(0.6 * s, -0.019, 0, 0.12, 0.038, 0.124, steel)
    for j in range(5):
        indicator.box(0.846 * s, -0.815 - j * 0.046, 0, 0.008, 0.018, 0.167, iron)
    bench.box(0.58 * s, 0.029, 0, 0.164, 0.058, 0.52, iron, 0.03, axis=1)
    for t in sides:
        x = s * (0.512 + 0.26 * t)
        bench.rod((x, 0.37, 0.16), (x, 0.653, 0.16), 0.019, iron)
        bench.rod((x, 0.653, 0.16), (x, 0.653, -0.226), 0.019, iron)
        bench.rod((x, 0.653, -0.226), (x, 0.37, -0.226), 0.019, iron)
        bench.box(x, 0.662, 0, 0.056, 0.032, 0.305, "77736b", 0.013, axis=0)
for i in [-1, 0, 1]:
    for j in range(9):
        x = i * 0.52 - 0.188 + j * 0.047
        bench.box(x, 0.657, -0.193, 0.017, 0.324, 0.009, "717c7b", 0.008)
        bench.box(x, 0.4475, 0.022, 0.017, 0.005, 0.32, "717c7b")
ticket.box(0, 0.07, -0.0025, 0.694, 0.14, 0.545, iron, 0.025, axis=1)
ticket.box(0, 1.5, 0.248, 0.55, 0.086, 0.02, cream, 0.016)
ticket.box(0, 1.5, 0.262, 0.34, 0.04, 0.012, "286683")
ticket.box(0, 0.805, 0.245, 0.67, 0.16, 0.035, steel)
ticket.box(-0.14, 0.804, 0.265, 0.23, 0.043, 0.018, iron)
ticket.box(0.174, 0.8, 0.263, 0.145, 0.107, 0.021, black, 0.019)
ticket.box(0, 0.589, 0.25, 0.397, 0.025, 0.05, steel)
ticket.box(0, 0.344, 0.244, 0.59, 0.346, 0.019, "24516b", 0.028)
for j in range(4):
    ticket.box(0, 1.278 - j * 0.079, 0.274, 0.39, 0.049, 0.002, cream if j else gold)
    for s in sides:
        ticket.box(0.346 * s, 0.314 + j * 0.051, 0, 0.008, 0.021, 0.28, iron)
save("railway", [gate, boom, signal, station, indicator, ticket, bench], lights)
