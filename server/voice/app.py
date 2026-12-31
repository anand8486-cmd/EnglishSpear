"""Tutor voice server: turns text into an MP3 with Kokoro-82M (Apache-2.0).

POST { text, voice: male|female, accent: uk|us, speed: 1|0.75|0.5 } with the header X-Voice-Key.
Needs the environment variable VOICE_KEY. Text is spoken and forgotten: nothing is saved or logged.
"""
import hmac
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import lameenc
import numpy as np
import torch
from kokoro import KModel, KPipeline

RATE = 24000
MAX_CHARS = 1500
REPO = 'hexgrad/Kokoro-82M'
VOICES = {('uk', 'female'): 'bf_emma', ('uk', 'male'): 'bm_fable', ('us', 'female'): 'af_heart', ('us', 'male'): 'am_michael'}
PACE = {1: 0.9, 0.75: 0.7, 0.5: 0.55}  # Kokoro speaks quickly, so 1 is a little slower than its own pace
KEY = os.environ.get('VOICE_KEY', '')

torch.set_num_threads(os.cpu_count() or 1)
model = KModel(repo_id=REPO).eval()
pipelines = {'uk': KPipeline(lang_code='b', model=model, repo_id=REPO), 'us': KPipeline(lang_code='a', model=model, repo_id=REPO)}
for (accent, _), name in VOICES.items():
    pipelines[accent].load_voice(name)
one_at_a_time = threading.Lock()


def speak(text, voice='male', accent='uk', speed=1):
    text = text if re.search(r'[.!?]["\'”’)]?$', text) else text + '.'
    with one_at_a_time, torch.inference_mode():
        parts = [r.audio.numpy() for r in pipelines[accent](text, voice=VOICES[accent, voice], speed=PACE[speed]) if r.audio is not None]
    if not parts:
        return None
    audio = np.concatenate(parts)
    audio = audio * min(4, 0.8 / max(float(np.abs(audio).max()), 1e-6))
    enc = lameenc.Encoder()
    enc.set_bit_rate(48)
    enc.set_in_sample_rate(RATE)
    enc.set_channels(1)
    enc.silence()
    return bytes(enc.encode((audio * 32767).astype('<i2').tobytes()) + enc.flush())


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, kind='application/json'):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200, {'ok': True})

    def do_POST(self):
        if not KEY or not hmac.compare_digest(self.headers.get('X-Voice-Key', '').encode(), KEY.encode()):
            return self.reply(403, {'error': 'not allowed'})
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 20000:
                return self.reply(413, {'error': 'too long'})
            q = json.loads(self.rfile.read(size))
            text = str(q.get('text', '')).strip()
            voice, accent, speed = q.get('voice', 'male'), q.get('accent', 'uk'), q.get('speed', 1)
        except (ValueError, AttributeError):
            return self.reply(400, {'error': 'bad request'})
        if not text or len(text) > MAX_CHARS or (accent, voice) not in VOICES or speed not in PACE:
            return self.reply(400, {'error': 'bad request'})
        mp3 = speak(text, voice, accent, speed)
        return self.reply(200, mp3, 'audio/mpeg') if mp3 else self.reply(422, {'error': 'nothing to say'})

    def log_message(self, *args):
        pass  # never log what learners say


if __name__ == '__main__':
    ThreadingHTTPServer(('', int(os.environ.get('PORT', 8080))), Handler).serve_forever()
