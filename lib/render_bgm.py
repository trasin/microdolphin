#!/usr/bin/env python3
"""Synthesize a soft, license-free ambient pad for the video soundtrack."""
import math
import sys
import wave

RATE = 44100
CHORDS = [
    (196.00, 293.66, 392.00),   # G
    (220.00, 329.63, 440.00),   # Am
    (174.61, 261.63, 349.23),   # F
    (196.00, 246.94, 392.00),   # Gsus-ish
]


def synth(duration, out_path):
    import array
    n = int(duration * RATE)
    data = array.array("h")
    seg_len = 4.0
    start = 0
    seg_index = 0
    # generate per-sample using active chord; crossfade between chords over 0.6s
    samples = [0.0] * n
    for seg_index in range(int(math.ceil(duration / seg_len)) + 1):
        chord = CHORDS[seg_index % len(CHORDS)]
        t0 = seg_index * seg_len
        t1 = min(duration, t0 + seg_len + 0.6)
        begin = max(0, int(t0 * RATE))
        end = min(n, int(t1 * RATE))
        for i in range(begin, end):
            t = i / RATE
            env = 1.0
            if t < t0 + 0.6:
                env = min(1.0, (t - t0) / 0.6)
            if t > t0 + seg_len:
                env *= max(0.0, 1.0 - (t - (t0 + seg_len)) / 0.6)
            val = 0.0
            for k, f in enumerate(chord):
                val += math.sin(2 * math.pi * f * t + k * 0.7) * (0.035 - k * 0.006)
            samples[i] += val * max(0.0, env)
    # gentle global fades
    fade_in = int(1.0 * RATE)
    fade_out = int(1.5 * RATE)
    for i in range(min(fade_in, n)):
        samples[i] *= i / fade_in
    for i in range(min(fade_out, n)):
        samples[n - 1 - i] *= i / fade_out
    for i in range(n):
        left = samples[i] * (1.0 + 0.08 * math.sin(2 * math.pi * 0.11 * i / RATE))
        right = samples[i] * (1.0 + 0.08 * math.sin(2 * math.pi * 0.11 * i / RATE + 0.9))
        data.append(max(-32767, min(32767, int(left * 32767))))
        data.append(max(-32767, min(32767, int(right * 32767))))
    with wave.open(out_path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(data.tobytes())


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("usage: render_bgm.py <duration_seconds> <out.wav>", file=sys.stderr)
        raise SystemExit(2)
    synth(float(sys.argv[1]), sys.argv[2])
    print("ok")
