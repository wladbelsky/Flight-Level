"""The pieces that were cut off at an edge (the user: "alpha", "November"), again: spoken between pauses or beside a "t" and a "d", cut
   in the pause itself, the take kept that is quiet at both ends. pieces5.py <part> <parts>"""
import sys
PART, PARTS = int(sys.argv[1]), int(sys.argv[2])
src = open("D:/ace_step/atc_trial/gen.py", encoding="utf8").read().replace("\nmain()\n", "\n")
exec(src)
C = "D:/ace_step/tts_cast/"
WHO = {"controller": (C + "ctrl_03.wav", "Survey drone is out. Signal's weak, but readable."), "crew": (C + "ctrl_free_06.wav", "Roger. Course is set, burn in two minutes.")}
W = {v: k for k, v in V.items()}
LIM = -26


def db(z):
    return 20 * np.log10(np.sqrt((z**2).mean()) + 1e-5)


def edges(y, sr, skip):
    """how far under its loudest the piece is at its two ends"""
    n, g = int(0.015 * sr), int(skip * sr)
    k = max(db(y[i : i + n]) for i in range(0, len(y) - n, n))
    return max(db(y[g : g + n]), db(y[len(y) - g - n : len(y) - g])) - k


def heard(y):
    x = np.concatenate([np.zeros(4000), resample_poly(y, 160, 441), np.zeros(4000)]).astype(np.float32)
    with torch.inference_mode():
        a = CTC(torch.tensor(((x - x.mean()) / x.std())[None]).cuda().half()).logits[0].argmax(-1).tolist()
    return "".join(W[p] for p, q in zip(a, [-1] + a) if p != q and p != BLANK).replace("|", " ").strip()


def still(y, a, b):
    """the quietest 12 ms between two moments"""
    a, b = max(0, int(a * SR)), min(len(y), int(b * SR))
    if b - a < 700:
        return (a + b) // 2
    e = np.convolve(y[a:b] ** 2, np.ones(530) / 530, "valid")
    return a + int(e.argmin()) + 265


P = OUT + "pieces2/controller/"
jobs = [("controller", "charlie", False, P + "charlie_mid.wav"), ("controller", "four", False, P + "four_mid.wav")]
WAV, REF = WHO["controller"]
os.makedirs(OUT + "qnh", exist_ok=True)
for n, t in enumerate(["Q N H, one zero one niner.", "Q-N-H, one zero one niner.", "Cue en aitch, one zero one niner.", "Kew, en, aitch, one zero one niner."]):
    for k in range(2):
        torch.manual_seed(60 + k)
        y = m.synthesize(task="TTS", text=t, language_id="English", prompt_wav_path=WAV, prompt_text=REF, use_spk_emb=True, temperature=0.8, raw_text=True, max_decode_steps=110).detach().float().cpu().numpy().reshape(-1)
        sf.write(f"{OUT}qnh/{n}{k}.wav", y, SR)
        print("piece qnh", t, "->", heard(y), round(len(y) / SR, 1), flush=True)
for v, w, end, f in jobs[PART::PARTS]:
    n = len(w.split())
    say_as = lambda t: t.replace("q n h", "Q N H").replace("i l s", "I L S").replace("paris", "Paris").replace("saint petersburg", "Saint Petersburg")
    forms = [f"Delta, {w}.", f"Flight, {w}."] if end else [f"Seven, {w}, delta.", f"Flight, {w}, two.", f"Flight {w} delta."]
    took = []
    for k in range(12):
        text = forms[k % len(forms)]
        torch.manual_seed(zlib.crc32(f"6{v}{w}{end}{k}".encode()) % 99991)
        y = m.synthesize(task="TTS", text=say_as(text), language_id="English", prompt_wav_path=WHO[v][0], prompt_text=WHO[v][1], use_spk_emb=True, temperature=0.8,
                         raw_text=True, max_decode_steps=max(40, int(20 + 3 * len(text)))).detach().float().cpu().numpy().reshape(-1)
        try:
            ws, _ = find(y, text)
        except Exception:
            continue
        # (the CTC model's word is a little shorter than the word: the cut is looked for from outside)
        a = still(y, ws[0][2] - 0.02, ws[1][1] + 0.02)
        b = still(y, ws[n][2] + 0.02, ws[n + 1][1] + 0.02) if len(ws) > n + 1 else min(len(y), int((ws[n][2] + 0.3) * SR))
        z = y[a:b]
        r = np.sqrt(np.convolve(z**2, np.ones(441) / 441, "same"))
        on = np.flatnonzero(r > 0.03 * r.max())
        z = z[max(0, on[0] - 440) : on[-1] + 700]
        z = edge(level(z), 0.006, 0.02)
        took.append(dict(e=edges(z, SR, 0.0), s=min(q[3] for q in ws[1 : 1 + n]), l=len(z) / SR, h=heard(z), z=z, k=k))
        if k >= 3 and sum(t["e"] < LIM and t["s"] > -0.3 for t in took) >= 2:
            break
    ok = [t for t in took if t["e"] < LIM] or sorted(took, key=lambda t: t["e"])[:2]
    ok = [t for t in ok if t["h"] == w] or ok
    top = max(t["s"] for t in ok)
    mid = np.median([t["l"] for t in took])
    t = max([t for t in ok if t["s"] > top - 0.15], key=lambda t: -abs(t["l"] / mid - 1.05))
    sf.write(f, resample_poly(t["z"], 80, 147).astype(np.float32), HZ, subtype="PCM_16")
    print("piece", v, w, "end" if end else "mid", f"edge {t['e']:.0f} sure {t['s']:.2f} sec {t['l']:.2f} hears '{t['h']}' takes {len(took)}", flush=True)
print("piece done", PART, "of", len(jobs), "jobs")
