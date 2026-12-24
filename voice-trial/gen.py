"""Trial of a controller's and a crew's voices for Flight Level (its session's brief, 2026-12-24). Ming-3.0-tts (MIT): four
   voices designed from descriptions — no real person's, no recording of real traffic —, each then cloned from its own take.
   A: every line said whole. B: the same lines put together of pieces, each cut out of a longer phrase (so that it has the
   tone of the middle of a row, or of an end), the words found by a CTC model. Then the radio, light and strong.
   -> D:/ace_step/atc_trial/out. gen.py; app/python_embeded/python.exe, PYTHONIOENCODING=utf-8"""
import sys, os, json, re, time, zlib

sys.argv = sys.argv[:1]
sys.path.insert(0, "D:/ace_step/ming")
sys.path.insert(0, "D:/ace_step/pylib_ming_tf")
sys.path.append("D:/ace_step/pylib_ming")
os.environ["HF_HUB_OFFLINE"] = "1"
import numpy as np, soundfile as sf, torch, torchaudio
from scipy.signal import butter, sosfilt, resample_poly
from ming_tts import MingTTS
from transformers import Wav2Vec2ForCTC

OUT = "D:/ace_step/atc_trial/out/"
SR, HZ = 44100, 24000
for d in ("voices", "whole", "pieces", "tracks"):
    os.makedirs(OUT + d, exist_ok=True)

RADIO = "Even pace and brisk, words run together, flat and routine, no acting, no emotion, close to the microphone."
VOICES = {
    "ctl-m1": "A man of about forty, an air traffic controller at work. Medium-pitched, clear, dry voice. " + RADIO,
    "ctl-f": "A woman of about thirty-five, an air traffic controller at work. Clear, firm, rather low voice. " + RADIO,
    "ctl-m2": "A man of about fifty-five, an air traffic controller at work. Deep, slightly hoarse voice. " + RADIO,
    "crew": "A man of about forty-five, an airline captain on the radio. Low, calm, relaxed voice. " + RADIO,
}
REF = "Radar contact, climb flight level one two zero, report passing eight thousand feet, traffic at your two o'clock."
CS = "tango alpha november, four one seven"
# C: controller, E: crew; pieces between "|", a comma after a piece: the end of a row and a short rest
LINES = [
    ("C", "tango|alpha|november,|four|one|seven,|taxi to holding point|charlie|six,|runway|two|seven|right,|via|bravo,|november,|charlie,"),
    ("E", "holding point|charlie|six,|via|bravo,|november,|charlie,|four|one|seven,"),
    ("C", "tango|alpha|november,|four|one|seven,|wind|two|six|one|degrees,|one|niner|knots,|runway|two|seven|right,|cleared for take off,"),
    ("E", "cleared for take off,|two|seven|right,|four|one|seven,"),
    ("C", "tango|alpha|november,|four|one|seven,|contact|paris control,|one|three|four|decimal|five|seven|five,"),
    ("E", "one|three|four|decimal|five|seven|five,|four|one|seven,"),
    ("C", "tango|alpha|november,|four|one|seven,|radar contact,|climb flight level|three|five|zero,"),
    ("E", "four|one|seven,|request|one|zero|miles right of track due weather,"),
    ("C", "tango|alpha|november,|four|one|seven,|deviation right approved,|report clear of weather,"),
    ("C", "tango|alpha|november,|four|one|seven,|descend to|three|thousand feet,|q n h|one|zero|one|niner,|expect i l s|runway|one|zero|right,"),
    ("C", "saint petersburg tower,|tango|alpha|november,|four|one|seven,|wind|zero|eight|four|degrees,|four|knots,|runway|one|zero|right,|cleared to land,"),
    ("E", "cleared to land,|one|zero|right,|four|one|seven,"),
]


def spoken(line):
    """the pieces as a sentence for the model"""
    t = line.replace(",|", ", ").replace("|", " ").rstrip(",") + "."
    t = t.replace("q n h", "Q N H").replace("i l s", "I L S").replace("paris", "Paris").replace("saint petersburg", "Saint Petersburg")
    return t[0].upper() + t[1:]


m = MingTTS("D:/ace_step/hf/ming-3.0-tts-0.5b", text_normalization=False)
CTC = Wav2Vec2ForCTC.from_pretrained("D:/ace_step/hf/ctc").cuda().eval().half()
V = json.load(open("D:/ace_step/hf/ctc/vocab.json"))
BLANK = CTC.config.pad_token_id


def find(y, text):
    """each word of `text` in the sound (44.1 kHz) -> [(word, from s, to s)], how sure it is (mean log probability)"""
    x = resample_poly(y, 160, 441).astype(np.float32)
    x = (x - x.mean()) / (x.std() + 1e-6)
    with torch.inference_mode():
        e = torch.log_softmax(CTC(torch.tensor(x[None]).cuda().half()).logits.float(), -1)
    ws = re.sub(r"[^A-Z' ]", " ", text.upper()).split()
    ids, own = [], []
    for i, w in enumerate(ws):
        for c in w.lower():
            if c not in V:  # (an apostrophe)
                continue
            ids.append(V[c])
            own.append(i)
        ids.append(V["|"])
        own.append(-1)
    al, sc = torchaudio.functional.forced_align(e, torch.tensor([ids[:-1]]).cuda(), blank=BLANK)
    span, k, was = {}, -1, BLANK
    al, sc = al[0].tolist(), sc[0].tolist()
    f = len(x) / 16000 / len(al)
    tot = []
    for t, a in enumerate(al):
        if a != BLANK and a != was:
            k += 1
        was = a
        if a != BLANK and own[k] >= 0:
            s = span.setdefault(own[k], [t, t, []])
            s[1] = t
            s[2].append(sc[t])
            tot.append(sc[t])
    return [(w, span[i][0] * f, (span[i][1] + 1) * f, float(np.mean(span[i][2]))) for i, w in enumerate(ws)], float(np.mean(tot))


def say(text, voice, seed, temp=0.6):
    torch.manual_seed(seed)
    w = m.synthesize(task="TTS", text=text, language_id="English", prompt_wav_path=f"{OUT}voices/{voice}.wav", prompt_text=REF,
                     use_spk_emb=True, temperature=temp, raw_text=True, max_decode_steps=max(40, int(14 + 2.2 * len(text))))
    return w.detach().float().cpu().numpy().reshape(-1)


def quiet(y, at, reach=0.05):
    """the quietest moment near `at` (s) -> a sample's number"""
    a, b = max(0, int((at - reach) * SR)), min(len(y), int((at + reach) * SR))
    if b - a < 600:
        return int(np.clip(at * SR, 0, len(y)))
    e = np.convolve(y[a:b] ** 2, np.ones(441) / 441, "same")
    return a + int(e.argmin())


def level(y, to=0.1):
    """as loud as the rest: by its loudest half"""
    n = max(1, len(y) // 882)
    r = np.sqrt((y[: n * 882].reshape(n, -1) ** 2).mean(1)) if len(y) > 882 else np.array([np.abs(y).mean()])
    k = np.sort(r)[len(r) // 2 :].mean()
    return y * (to / (k + 1e-6))


def edge(y, a=0.006, b=0.012):
    y = y.copy()
    i, j = min(len(y) // 3, int(a * SR)), min(len(y) // 3, int(b * SR))
    y[:i] *= np.linspace(0, 1, i)
    y[len(y) - j :] *= np.linspace(1, 0, j)
    return y


LETTERS = "tango alpha november bravo charlie".split()
DIGITS = "zero one two three four five six seven eight niner right decimal".split()


def carrier(w, end):
    """a phrase with w in the middle of a row, or at its end -> text, which of its words are w"""
    n = len(w.split())
    if w in LETTERS + DIGITS:
        a, b = ("echo", "delta") if w in ("bravo", "charlie") else ("bravo", "delta")
        return (f"{a} {b} {w}.", 2, n) if end else (f"{a} {w} {b}.", 1, n)
    return (f"delta, {w}.", 1, n) if end else (f"delta, {w} bravo.", 1, n)


def piece(w, end, voice):
    text, i, n = carrier(w, end)
    took = []
    for k in range(4):
        y = say(text[0].upper() + text[1:].replace("q n h", "Q N H").replace("i l s", "I L S"), voice, zlib.crc32(f"{voice}{w}{end}{k}".encode()) % 99991)
        try:
            ws, _ = find(y, text)
        except Exception:
            continue
        a = quiet(y, (ws[i - 1][2] + ws[i][1]) / 2 if i else 0)
        b = quiet(y, (ws[i + n - 1][2] + ws[i + n][1]) / 2) if i + n < len(ws) else min(len(y), int((ws[-1][2] + 0.16) * SR))
        # (the rest before and after it is not a part of it)
        a = max(a, int((ws[i][1] - 0.07) * SR))
        b = min(b, int((ws[i + n - 1][2] + (0.16 if end else 0.05)) * SR))
        took.append((min(q[3] for q in ws[i : i + n]), b - a, y[a:b]))
        if len(took) >= 2 and max(t[0] for t in took) > -0.35:
            break
    mid = np.median([t[1] for t in took])
    ok = [t for t in took if 0.6 < t[1] / mid < 1.6] or took
    best = max(ok, key=lambda t: t[0])
    return edge(level(best[2])), best[0]


def radio(y, strong, rng):
    """24 kHz: the set's band, its compressor, a little too much of it, hiss under the voice, the key pressed and let go"""
    lo, hi, drive, hiss, crack = (340, 2850, 4.2, 0.030, 0.35) if strong else (300, 3100, 1.8, 0.009, 0.16)
    f = lambda x: sosfilt(butter(4, [lo, hi], "bandpass", fs=HZ, output="sos"), x)
    pre, post = int(0.11 * HZ), int(0.16 * HZ)
    x = f(np.concatenate([np.zeros(pre), y, np.zeros(post)]))
    # the compressor: 5 ms up, 120 ms down
    env, e = np.zeros(len(x)), 0.0
    up, dn = np.exp(-1 / (0.005 * HZ)), np.exp(-1 / (0.12 * HZ))
    for i, v in enumerate(np.abs(x)):
        e = v + (e - v) * (up if v > e else dn)
        env[i] = e
    g = np.minimum(6 if strong else 3.5, (0.16 / np.maximum(env, 1e-4)) ** (0.8 if strong else 0.6))
    x = np.tanh(x * g * drive) / np.tanh(drive * 0.6) * 0.42
    x = f(x) + f(rng.normal(0, 1, len(x))) * hiss * 2.2
    for at, k in ((int(0.012 * HZ), 1.0), (len(x) - int(0.03 * HZ), 0.8)):
        n = int(0.012 * HZ)
        x[at : at + n] += f(rng.normal(0, 1, n) * np.exp(-np.arange(n) / (0.0022 * HZ)))[: len(x[at : at + n])] * crack * k * 2
    return x


def main():
    t0, log = time.time(), {"pieces": {}, "whole": {}, "voices": {}}
    for v, style in VOICES.items():
        best = None
        for k in range(4):
            torch.manual_seed(500 + k)
            w = m.synthesize(task="VOICE_DESIGN", text=REF, language_id="English", controls={"style": style}, use_zero_spk_emb=True,
                             temperature=0.6, raw_text=True, max_decode_steps=150)
            y = w.detach().float().cpu().numpy().reshape(-1)
            _, s = find(y, REF)
            if len(y) < 11 * SR and (best is None or s > best[0]):
                best = (s, y, 500 + k)
        sf.write(f"{OUT}voices/{v}.wav", best[1], SR)
        log["voices"][v] = dict(style=style, seed=best[2], sec=round(len(best[1]) / SR, 1), sure=round(best[0], 2))
        print(v, log["voices"][v]["sec"], "s, sure", log["voices"][v]["sure"], round(time.time() - t0), "s", flush=True)
    whole, pieces = {}, {}
    for v in VOICES:
        who = "E" if v == "crew" else "C"
        for i, (w, line) in enumerate(LINES):
            if w != who:
                continue
            text, took = spoken(line), []
            for k in range(3):
                y = say(text, v, 700 + 10 * i + k)
                ws, s = find(y, text)
                y = y[max(0, int((ws[0][1] - 0.06) * SR)) : int((ws[-1][2] + 0.18) * SR)]
                took.append((s, y))
            s, y = max(took, key=lambda t: t[0])
            whole[v, i] = edge(level(y))
            sf.write(f"{OUT}whole/{v}_{i + 1:02d}.wav", resample_poly(whole[v, i], 80, 147).astype(np.float32), HZ)
            log["whole"][f"{v}_{i + 1:02d}"] = dict(text=text, sure=round(s, 2), sec=round(len(y) / SR, 2))
        need = sorted({(p.rstrip(","), p.endswith(",")) for w, l in LINES if w == who for p in l.split("|")})
        os.makedirs(f"{OUT}pieces/{v}", exist_ok=True)
        for w, end in need:
            y, s = piece(w, end, v)
            pieces[v, w, end] = y
            n = w.replace(" ", "-") + ("_end" if end else "_mid")
            sf.write(f"{OUT}pieces/{v}/{n}.wav", resample_poly(y, 80, 147).astype(np.float32), HZ)
            log["pieces"][f"{v}/{n}"] = dict(sure=round(s, 2), sec=round(len(y) / SR, 2))
        print(v, "done:", len(need), "pieces,", round(time.time() - t0), "s", flush=True)
    log["seconds"] = round(time.time() - t0)
    # put together
    gap = lambda s: np.zeros(int(s * SR))
    for c in ("ctl-m1", "ctl-f", "ctl-m2"):
        for ver in "AB":
            parts = []
            for i, (w, line) in enumerate(LINES):
                v = "crew" if w == "E" else c
                if ver == "A":
                    y = whole[v, i]
                else:
                    y = np.concatenate([q for p in line.split("|") for q in (pieces[v, p.rstrip(","), p.endswith(",")], gap(0.13 if p.endswith(",") else 0.012))])
                parts.append(resample_poly(y, 80, 147))
            for f in ("clean", "light", "strong"):
                rng, out = np.random.default_rng(5), []
                for y in parts:
                    out += [y if f == "clean" else radio(y, f == "strong", rng), np.zeros(int(0.75 * HZ))]
                x = np.concatenate(out)
                sf.write(f"{OUT}tracks/{ver}_{c}_{f}.wav", (0.85 * x / np.abs(x).max()).astype(np.float32), HZ, subtype="PCM_16")
    json.dump(log, open(OUT + "log.json", "w"), indent=1)
    bad = [k for k, q in log["pieces"].items() if q["sure"] < -1.2]
    print("all in", log["seconds"], "s; unsure:", bad)


main()
