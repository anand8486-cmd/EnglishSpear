#!/usr/bin/env python3
"""Make sounds/*.mp3: one short clip for each of the 44 RP sounds in the RP Guide,
and sounds/us/*.mp3: the key American sounds in the US Guide.

The clips are cut from speech made with Kokoro-82M (Apache-2.0), a free
text-to-speech model that takes phonetic symbols as input and has British and
American voices.
Each sound is spoken inside a carrier phrase, cut out using the model's own
timing, and lengthened a little so it is easy to hear.

Needs: pip install onnx onnxruntime numpy praat-parselmouth, and ffmpeg.
Model and voice (both on npm):
  npm pack kokoro-q8-shards kokoro-js   (join the six .bin parts into model.onnx)

Usage: python3 tools/build_sounds.py model.onnx path/to/voices/bf_emma.bin
       python3 tools/build_sounds.py model.onnx path/to/voices/af_heart.bin us
"""
import os
import subprocess
import sys

import numpy as np
import onnx
import onnxruntime as ort
import parselmouth as pm

RATE = 24000
FRAME = 600  # samples per duration step (25 ms)
SPEED = 0.65  # slow, clear speech
TIMING = '/encoder/Clip_output_0'  # where the model keeps each symbol's length
LEAD = 3  # the model speaks about this many steps ahead of its own timing
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sounds')
IDS = {',': 3, '.': 4, ' ': 16, 'A': 24, 'I': 25, 'O': 31, 'Q': 33, 'W': 39, 'Y': 41, 'b': 44, 'd': 46, 'f': 48, 'h': 50,
       'i': 51, 'j': 52, 'k': 53, 'l': 54, 'm': 55, 'n': 56, 'p': 58, 's': 61, 't': 62, 'u': 63, 'v': 64, 'w': 65,
       'z': 68, 'ɑ': 69, 'ɒ': 71, 'æ': 72, 'ɔ': 76, 'ð': 81, 'ʤ': 82, 'ə': 83, 'ɛ': 86, 'ɜ': 87, 'ɡ': 92, 'ɪ': 102,
       'ŋ': 112, 'θ': 119, 'ɹ': 123, 'ɾ': 125, 'ʃ': 131, 'ʧ': 133, 'ʊ': 135, 'ʌ': 138, 'ʒ': 147, 'ˈ': 156, 'ː': 158}

# Sound: (file name, text before, the part we keep, text after, how to cut it, length in seconds)
#   vowel  the vowel between two consonants, lengthened a little
#   hold   a sound you can hum (m, n, l), lengthened
#   hiss   a breathy sound (f, s, sh), lengthened
#   glide  a sound that moves (go), or a consonant between two vowels: kept whole
#   pop    a sound that needs a vowel after it (p, b, v, w): kept with a very short "uh"
SOUNDS = {}
for sym, name, ph, secs in [
        ('ɪ', 'i-short', 'ɪ', .26), ('e', 'e', 'ɛ', .27), ('æ', 'a', 'æ', .3), ('ʌ', 'u-cup', 'ʌ', .26),
        ('ɒ', 'o', 'ɒ', .27), ('ʊ', 'u-put', 'ʊ', .26),
        ('iː', 'ee', 'iː', .5), ('ɑː', 'ah', 'ɑː', .5), ('ɔː', 'aw', 'ɔː', .5), ('uː', 'oo', 'uː', .5), ('ɜː', 'er', 'ɜː', .5),
        ('eɪ', 'ay', 'A', .48), ('aɪ', 'eye', 'I', .48), ('ɔɪ', 'oy', 'Y', .48), ('əʊ', 'oh', 'Q', .48), ('aʊ', 'ow', 'W', .48),
        ('ɪə', 'ear', 'ɪə', .5), ('eə', 'air', 'ɛː', .5), ('ʊə', 'ure', 'ʊə', .5)]:
    SOUNDS[sym] = (name, 'sˈA h', 'ˈ' + ph, 'd əɡˈɛn.', 'vowel', secs)
SOUNDS['ə'] = ('schwa', 'sˈA hˈɑːd', 'ə', ' nˈW.', 'vowel', .22)
for sym, name, ph in [('p', 'p', 'p'), ('b', 'b', 'b'), ('t', 't', 't'), ('d', 'd', 'd'), ('k', 'k', 'k'), ('ɡ', 'g', 'ɡ'),
                      ('tʃ', 'ch', 'ʧ'), ('dʒ', 'j', 'ʤ'), ('h', 'h', 'h'), ('r', 'r', 'ɹ'), ('j', 'y', 'j'), ('w', 'w', 'w')]:
    SOUNDS[sym] = (name, 'sˈA ', ph + 'ɜː', ' nˈW.', 'pop', .27)
# Some are written twice, so the model says them longer.
for sym, name, ph in [('v', 'v', 'vv'), ('ð', 'th-this', 'ðð'), ('z', 'z', 'zz'), ('ʒ', 'zh', 'ʒʒ')]:
    SOUNDS[sym] = (name, 'sˈA ', ph + 'ɜː', ' nˈW.', 'pop', .36)
for sym, name, ph, kind in [('f', 'f', 'ff', 'hiss'), ('θ', 'th-thin', 'θ', 'hiss'), ('s', 's', 'ss', 'hiss'), ('ʃ', 'sh', 'ʃʃ', 'hiss'),
                            ('m', 'm', 'mm', 'hold'), ('n', 'n', 'nn', 'hold'), ('l', 'l', 'll', 'hold')]:
    SOUNDS[sym] = (name, 'sˈA ə', ph, 'ˈɑː nˈW.', kind, .42)
SOUNDS['ŋ'] = ('ng', 'sˈA sˈɪ', 'ŋŋ', 'ɡə nˈW.', 'hold', .42)


# American. O is the vowel of "go" in the model's own symbols.
US_SOUNDS = {
    'ɑr': ('ar', 'sˈA h', 'ˈɑɹ', 'd əɡˈɛn.', 'glide', .55),
    'æ': ('a', 'sˈA h', 'ˈæ', 'b əɡˈɛn.', 'vowel', .4),
    'ɑ': ('o', 'sˈA h', 'ˈɑ', 'b əɡˈɛn.', 'vowel', .4),
    't̬': ('soft-t', 'sˈA h', 'ˈʌɾəɹ', ' nˈW.', 'glide', .6),
    'ɝ': ('er', 'sˈA h', 'ˈɜɹ', 'd əɡˈɛn.', 'glide', .5),
    'oʊ': ('oh', 'sˈA h', 'ˈO', 'd əɡˈɛn.', 'vowel', .48),
}


def load_model(path):
    """The model, set up to also report how long it makes each symbol."""
    model = onnx.load(path)
    model.graph.output.append(onnx.helper.make_empty_tensor_value_info(TIMING))
    return ort.InferenceSession(model.SerializeToString(), providers=['CPUExecutionProvider'])


def speak(model, voice, before, keep, after):
    ids = [IDS[c] for c in before + keep + after]
    audio, dur = model.run(None, {'input_ids': np.array([[0] + ids + [0]], dtype=np.int64), 'style': voice[len(ids)],
                                  'speed': np.array([SPEED], dtype=np.float32)})
    dur, a = dur.reshape(-1), 1 + len(before)
    start, end = (int((dur[:k].sum() - LEAD) * FRAME) for k in (a, a + len(keep)))
    return audio.reshape(-1).astype(np.float64), start, end


def clear_part(x):
    """The longest stretch where the vowel rings clearly (no consonant, closure or breath)."""
    step, win = 120, 480
    freqs = np.fft.rfftfreq(win, 1 / RATE)
    band = (freqs > 300) & (freqs < 5000)
    starts = range(0, len(x) - win, step)
    db = np.array([10 * np.log10(np.sum(np.abs(np.fft.rfft(x[i:i + win] * np.hanning(win)))[band] ** 2) + 1e-9) for i in starts])
    hnr = pm.Sound(x, RATE).to_harmonicity_cc(time_step=0.005, minimum_pitch=100)
    voiced = np.array([(hnr.get_value((i + win / 2) / RATE) or -200) > 5 for i in starts])
    good = (db > db[voiced].max() - 13) & voiced
    best, run = (0, 0), None
    for k, g in enumerate(list(good) + [False]):
        if g and run is None:
            run = k
        elif not g and run is not None:
            best, run = max(best, (run, k), key=lambda r: r[1] - r[0]), None
    return x[best[0] * step:best[1] * step + win]


def lengthen(x, secs):
    factor = secs * RATE / len(x)
    if factor <= 1:
        return x
    # Praat's pitch-aware stretch: longer, with the same pitch and tone.
    while factor > 1:
        by = min(factor, 2.5)
        x = pm.praat.call(pm.Sound(x, RATE), 'Lengthen (overlap-add)', 100, 500, by).values[0]
        factor /= by
    return x


def hiss(x, secs):
    """Overlap random pieces of the breath noise until it is long enough."""
    rng, size = np.random.default_rng(1), min(1200, len(x) // 2)
    hop, window = size // 2, np.sqrt(np.hanning(size))
    out = np.zeros(int(secs * RATE) + size)
    for i in range(0, len(out) - size, hop):
        k = rng.integers(0, len(x) - size)
        out[i:i + size] += x[k:k + size] * window
    return out


def cut(audio, start, end, kind, secs):
    if kind == 'vowel':
        return lengthen(clear_part(audio[start - 2 * FRAME:end + 2 * FRAME]), secs)
    x = audio[start:end]
    if kind == 'glide':
        return lengthen(x, secs)
    if kind == 'pop':
        return x[:int(secs * RATE)]
    edge = len(x) // 5  # leave out the glide from and into the vowels on each side
    return (hiss if kind == 'hiss' else lengthen)(x[edge:-edge], secs)


def polish(x, kind):
    fade_in, fade_out = int((0.05 if kind == 'hiss' else 0.012) * RATE), int(0.07 * RATE)
    x = x.copy()
    x[:fade_in] *= np.linspace(0, 1, fade_in)
    x[-fade_out:] *= np.linspace(1, 0, fade_out) ** 1.5
    loud = max(np.sqrt(np.mean(x[i:i + 1200] ** 2)) for i in range(0, max(1, len(x) - 1200), 300))
    target = 0.08 if kind == 'hiss' else 0.16
    x = x * min(target / loud, 0.9 / np.abs(x).max())
    return np.concatenate([np.zeros(int(0.03 * RATE)), x, np.zeros(int(0.1 * RATE))]).astype(np.float32)


def main():
    model = load_model(sys.argv[1])
    voice = np.fromfile(sys.argv[2], dtype=np.float32).reshape(-1, 1, 256)
    us = sys.argv[3:] == ['us']
    out, sounds = (os.path.join(OUT, 'us'), US_SOUNDS) if us else (OUT, SOUNDS)
    os.makedirs(out, exist_ok=True)
    for name, before, keep, after, kind, secs in sounds.values():
        x = polish(cut(*speak(model, voice, before, keep, after), kind, secs), kind)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                        '-b:a', '64k', os.path.join(out, name + '.mp3')], input=x.tobytes(), check=True)
    print(len(sounds), 'sounds written')


if __name__ == '__main__':
    main()
