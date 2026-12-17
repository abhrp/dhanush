"""
Speak narration lines with Kokoro (kokoro-onnx), for tools/audio/voice.ts.

    python -I kokoro.py <job.json> <out-dir>

job.json: {"model", "voices", "voice", "speed", "lang", "lexicon", "lines": [{"id", "sentences"}]}.
Proper nouns found in the lexicon (IPA) are spoken from it; the rest goes
through espeak. Writes <out-dir>/<id>.wav (24 kHz mono, a short pause
between sentences) and prints {"<id>": [[start, end], ...]} (seconds, per
sentence) as JSON.
"""
import json
import re
import sys
import wave

import numpy as np
from kokoro_onnx import Kokoro
from kokoro_onnx.tokenizer import Tokenizer

GAP = 0.32  # seconds between sentences
EDGE = 0.15  # silence before the first and after the last


def phonemes(text, lexicon, tok, lang):
    names = sorted(lexicon, key=len, reverse=True)
    pattern = re.compile(r"\b(" + "|".join(map(re.escape, names)) + r")('s)?\b")
    out, at = [], 0
    for m in pattern.finditer(text):
        if m.start() > at:
            out.append(tok.phonemize(text[at : m.start()], lang).strip())
        out.append(lexicon[m.group(1)] + ("z" if m.group(2) else ""))
        at = m.end()
    if at < len(text):
        out.append(tok.phonemize(text[at:], lang).strip())
    ps = " ".join(p for p in out if p)
    return re.sub(r" +([,.;:!?])", r"\1", ps)  # punctuation sticks to the word before it


def main():
    job = json.load(open(sys.argv[1]))
    outdir = sys.argv[2]
    kokoro = Kokoro(job["model"], job["voices"])
    tok = Tokenizer()
    vocab = set(tok.vocab) if hasattr(tok, "vocab") else None
    if vocab:
        for name, ipa in job["lexicon"].items():
            bad = [c for c in ipa if c not in vocab]
            if bad:
                raise SystemExit(f"lexicon {name}: symbols {bad} not in Kokoro's vocabulary")
    cues = {}
    for line in job["lines"]:
        rate, parts, spans, t = 24000, [], [], EDGE
        for s in line["sentences"]:
            ps = phonemes(s, job["lexicon"], tok, job["lang"])
            audio, rate = kokoro.create(ps, voice=job["voice"], speed=job["speed"], lang=job["lang"], is_phonemes=True)
            parts.append(audio)
            spans.append([round(t, 3), round(t + len(audio) / rate, 3)])
            t += len(audio) / rate + GAP
        pad = lambda secs: np.zeros(int(secs * rate), dtype=np.float32)
        joined = [pad(EDGE)]
        for i, a in enumerate(parts):
            joined += [a, pad(GAP if i < len(parts) - 1 else EDGE)]
        pcm = np.clip(np.concatenate(joined), -1, 1)
        with wave.open(f"{outdir}/{line['id']}.wav", "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes((pcm * 32767).astype("<i2").tobytes())
        cues[line["id"]] = spans
        print(f"  {line['id']}: {t - GAP + EDGE:.1f}s", file=sys.stderr)
    print(json.dumps(cues))


main()
