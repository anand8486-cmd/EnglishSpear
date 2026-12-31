#!/usr/bin/env python3
"""Make voice/omnivoice/uk-female and uk-male: a saved clip of every fixed line the Tutor says.

The voices are made up by OmniVoice from a description ("female, middle-aged, moderate pitch,
british accent"), so they copy nobody. OmniVoice is for non-commercial use only.

First make one short clip as the voice's reference, so every line has the same voice. Then each line is
made up to 3 times (5 for a single word, where OmniVoice slips more). Words it says the American way
("bath", "lieutenant") are written in sounds. A speech recogniser checks that the
British sounds are there and that the pitch fits, and the best try is kept. Lines that stay
below the minimum scores are left out, and the app uses its other voice for them.

Needs: pip install omnivoice misaki[en] onnxruntime soxr praat-parselmouth huggingface_hub, and ffmpeg.
Usage: node tools/voice_lines.js uk lines.json
       python3 tools/build_voice.py lines.json female [part parts]
Running it again only makes the clips that are missing. On 4 CPU cores one voice takes hours.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import onnxruntime as ort
import parselmouth as pm
import soundfile as sf
import soxr
import torch
from huggingface_hub import hf_hub_download
from misaki import en, espeak
from omnivoice import OmniVoice

RATE = 24000
STEPS = 16
MIN_SCORE = -0.6
MIN_WORD = -0.4  # single words must be clearer
MIN_DRILL = -0.3  # and so must drills such as "ship, sheep, ship, sheep"
REF_TEXT = "Can't you ask your father after class?"
VOICES = {'female': 'female, middle-aged, moderate pitch, british accent', 'male': 'male, middle-aged, low pitch, british accent'}
RECOGNISER = 'onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'voice', 'omnivoice')

# British phonemes (misaki) -> the CMU symbols OmniVoice accepts, for words it gets wrong.
CMU = {'A': 'EY1', 'I': 'AY1', 'Q': 'OW1', 'W': 'AW1', 'Y': 'OY1', 'ʤ': 'JH', 'ʧ': 'CH', 'ɑː': 'AA1', 'ɒ': 'AA1', 'ɔː': 'AO1', 'æ': 'AE1', 'a': 'AE1',
       'ʌ': 'AH1', 'ə': 'AH0', 'ɐ': 'AH0', 'ᵊ': 'AH0', 'ɪ': 'IH1', 'i': 'IY0', 'iː': 'IY1', 'u': 'UW1', 'uː': 'UW1', 'ʊ': 'UH1', 'ɛ': 'EH1',
       'ɛː': 'EH1 R', 'ɜː': 'ER1', 'ɪə': 'IH1 R', 'ʊə': 'UH1 R', 'ɹ': 'R', 'ɡ': 'G', 'θ': 'TH', 'ð': 'DH', 'ʃ': 'SH', 'ʒ': 'ZH', 'ŋ': 'NG', 'j': 'Y', 'h': 'HH'}
# British phonemes -> what the recogniser may call them.
HEARD = {'A': 'eɪ', 'I': 'aɪ', 'Q': 'oʊ əʊ', 'W': 'aʊ ɑu5 ɑu', 'Y': 'ɔɪ oɪ', 'ʤ': 'dʒ', 'ʧ': 'tʃ', 'ɑː': 'ɑː ɑ ɑːɹ', 'ɒ': 'ɔ ɒ ɑː ɑ', 'ɔː': 'ɔː ɔːɹ oː oːɹ',
         'æ': 'æ a', 'a': 'a æ', 'ʌ': 'ʌ ɐ a', 'ə': 'ə ɚ ɐ ᵻ ɪ ʌ', 'ɪ': 'ɪ ᵻ', 'i': 'i iː ɪ', 'iː': 'iː i i5', 'u': 'uː u ʊ', 'uː': 'uː u ʉ u5', 'ɛ': 'ɛ e',
         'ɛː': 'ɛɹ ɛ eə ɛː', 'ɜː': 'ɜː ɚ ɜ', 'ɪə': 'ɪɹ iə ɪə iːɹ ɪ iː', 'ʊə': 'ʊɹ ʊə ɔːɹ ɔː uː', 'ɹ': 'ɹ r', 't': 't ɾ', 'd': 'd ɾ', 'l': 'l əl', 'ɐ': 'ɐ ə ʌ', 'ᵊ': 'ə əl ɐ'}


# Words that misaki or OmniVoice gets wrong, in misaki's British phonemes.
SPECIAL = {'lieutenant': 'lɛftˈɛnənt', 'southwark': 'sˈʌðək', 'marylebone': 'mˈɑːɹləbən', 'zebra': 'zˈɛbɹə', 'zebras': 'zˈɛbɹəz', 'mobile': 'mˈQbIl'}
STOPS = re.compile('[^.,?!:;]')


def clip_name(text):
    """The same as clipName in index.html."""
    data, a, b = text.strip().encode(), 0x811c9dc5, 0x811c9dc5
    for i in range(len(data)):
        a = ((a ^ data[i]) * 0x01000193) & 0xffffffff
        b = ((b ^ data[-1 - i]) * 0x01000193) & 0xffffffff
    return f'{a:08x}{b:08x}'


def split_phonemes(ph, table):
    ph, out, i = re.sub('[ˈˌ]', '', ph), [], 0
    while i < len(ph):
        s = ph[i:i + 2] if ph[i:i + 2] in table else ph[i]
        out.append(s)
        i += len(s)
    return out


def to_cmu(ph):
    return '[' + ' '.join(CMU.get(s, s.upper()) for s in split_phonemes(re.sub('[.,?!:;]', '', ph), CMU)) + ']'


def broad_a(word, ph):
    """"Bath", "class", "after": OmniVoice may say these with the short American a."""
    return 'ɑː' in ph and re.search('a(?!r)', word.lower()) is not None


def spell_out(text, ph):
    """The line with its tricky words written in sounds, and its corrected phonemes."""
    words, sounds = text.split(), ph.split()
    if len(words) != len(sounds):
        return text, ph
    for i, w in enumerate(words):
        key = re.sub("[^a-z']", '', w.lower())
        if key in SPECIAL:
            sounds[i] = SPECIAL[key] + STOPS.sub('', sounds[i])
        if key in SPECIAL or broad_a(w, sounds[i]):
            words[i] = to_cmu(sounds[i]) + STOPS.sub('', w)
    return ' '.join(words), ' '.join(sounds)


def with_linking_r(text, ph):
    """The same line said with its linking r's, as in "far-r-away"."""
    words, sounds = text.split(), ph.split()
    if len(words) != len(sounds):
        return ph
    for i in range(len(words) - 1):
        if re.search('(r|re)$', words[i].lower()) and re.match('[ˈˌ]?[aæɑɒɔəɐɛɜɪiʊuʌAIQWY]', sounds[i + 1]):
            sounds[i] += 'ɹ'
    return ' '.join(sounds)


def load_omnivoice():
    """The speaking part runs in bfloat16, which is about three times faster on recent CPUs."""
    model = OmniVoice.from_pretrained('k2-fsa/OmniVoice', device_map='cpu', dtype=torch.float32)
    model.llm.to(torch.bfloat16)
    forward = model.llm.forward

    def run(*args, **kw):
        kw = {k: v.to(torch.bfloat16) if torch.is_tensor(v) and v.is_floating_point() else v for k, v in kw.items()}
        out = forward(*args, **kw)
        out.last_hidden_state = out.last_hidden_state.float()
        return out
    model.llm.forward = run
    return model


class Checker:
    def __init__(self):
        self.vocab = json.load(open(hf_hub_download(RECOGNISER, 'vocab.json')))
        self.net = ort.InferenceSession(hf_hub_download(RECOGNISER, 'onnx/model_quantized.onnx'), providers=['CPUExecutionProvider'])

    def __call__(self, audio, ph):
        """0 when the recogniser hears just these sounds, lower for each sound that is wrong."""
        a = soxr.resample(np.asarray(audio, 'float32'), RATE, 16000)
        quiet = np.random.default_rng(0).normal(0, 1e-4, 8000)
        x = np.r_[quiet, a / (abs(a).max() + 1e-6) * .5, quiet].astype('float32')
        x = (x - x.mean()) / (x.std() + 1e-7)
        L = self.net.run(None, {self.net.get_inputs()[0].name: x[None]})[0][0]
        L = L - np.logaddexp.reduce(L, axis=1, keepdims=True)
        units = [[self.vocab[t] for t in HEARD.get(s, s).split() if t in self.vocab] for s in split_phonemes(ph, HEARD)]
        units = [u for u in units if u]
        n, m = len(units), 2 * len(units) + 1
        em = np.empty((len(L), m))
        em[:, 0::2] = L[:, [0]]
        for i, u in enumerate(units):
            em[:, 2 * i + 1] = np.logaddexp.reduce(L[:, u], axis=1)
        dp = np.full(m, -1e9)
        dp[:2] = em[0, :2]
        for t in range(1, len(L)):  # the best way to line the sounds up with the recording
            skip = np.full(m, -1e9)
            skip[3::2] = [-1e9 if units[i] == units[i - 1] else dp[2 * i - 1] for i in range(1, n)]
            dp = np.maximum(np.maximum(dp, np.r_[-1e9, dp[:-1]]), skip) + em[t]
        return float((max(dp[-1], dp[-2]) - L.max(1).sum()) / n)


def pitch(audio):
    p = pm.Sound(np.asarray(audio, 'float64'), RATE).to_pitch().selected_array['frequency']
    return float(np.median(p[p > 0])) if (p > 0).any() else 1.0


def save(audio, path):
    """Even loudness, with a short silence at each end."""
    level = np.sqrt(np.mean(audio[abs(audio) > .01] ** 2))
    audio = np.r_[np.zeros(1200), audio * min(.1 / level, .89 / abs(audio).max()), np.zeros(1200)]
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        sf.write(f.name, audio, RATE)
        subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-i', f.name, '-ac', '1', '-b:a', '48k', path], check=True)


def main():
    lines, gender = json.load(open(sys.argv[1])), sys.argv[2]
    part, parts = (int(x) for x in (sys.argv[3:5] or (0, 1)))
    folder = os.path.join(OUT, 'uk-' + gender)
    os.makedirs(folder, exist_ok=True)
    model, check = load_omnivoice(), Checker()
    g2p = en.G2P(trf=False, british=True, fallback=espeak.EspeakFallback(british=True))
    torch.manual_seed(1)
    ref = model.generate(text=REF_TEXT, instruct=VOICES[gender], language='English')[0]
    prompt, ref_pitch = model.create_voice_clone_prompt((torch.from_numpy(ref), RATE), REF_TEXT), pitch(ref)
    for text in lines[part::parts]:
        path = os.path.join(folder, clip_name(text) + '.mp3')
        if os.path.exists(path):
            continue
        said = text if re.search(r'[.!?]$', text) else text[0].upper() + text[1:] + '.'
        word, best = len(text.split()) == 1, (-9, None)
        spelt, ph = spell_out(said, g2p(said)[0])
        wanted, cmu_first = {ph, with_linking_r(said, ph)}, spelt != said
        for k, speed in enumerate([.75, .75, .85, .7, .8] if word else [.9, .85, .95]):
            torch.manual_seed(100 + k)
            use_cmu = (k % 2 == 1) != cmu_first if word else True
            audio = model.generate(text=(to_cmu(ph) + '.' if word else spelt) if use_cmu else said, language='English', num_step=STEPS, voice_clone_prompt=prompt, speed=speed)[0]
            if len(audio) < RATE / 5 or abs(audio).max() < .01:
                continue
            score = min(0, max(check(audio, p) for p in wanted)) - 4 * max(0, abs(np.log2(pitch(audio) / ref_pitch)) - .35)
            best = max(best, (score, audio), key=lambda b: b[0])
            if score > -.25:
                break
        parts_said = text.lower().strip('.').split(', ')
        least = MIN_WORD if word else MIN_DRILL if len(set(parts_said)) < len(parts_said) else MIN_SCORE
        if best[0] >= least:
            save(best[1], path)
        print(f'{best[0]:.2f}', text, flush=True)
    names = sorted(f[:-4] for f in os.listdir(folder) if f.endswith('.mp3'))
    json.dump(names, open(os.path.join(folder, 'list.json'), 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
