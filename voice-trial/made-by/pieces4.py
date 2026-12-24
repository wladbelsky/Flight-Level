"""The pieces again, by the controller and the crew the user chose (ctrl_03, ctrl_free_06), temperature 0.8: of the good takes the calmer.
   -> out/pieces2/<voice>. pieces2.py <voice> <part> <parts>"""
import sys
V0, PART, PARTS = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
src = open("D:/ace_step/atc_trial/gen.py", encoding="utf8").read().replace("\nmain()\n", "\n")
exec(src)
C = "D:/ace_step/tts_cast/"
WAV, REF = {"controller": (C + "ctrl_03.wav", "Survey drone is out. Signal's weak, but readable."), "crew": (C + "ctrl_free_06.wav", "Roger. Course is set, burn in two minutes.")}[V0]
who = "E" if V0 == "crew" else "C"
need = [("eight", False), ("via", False), ("wind", False)]
os.makedirs(f"{OUT}pieces2/{V0}", exist_ok=True)
W = {v: k for k, v in V.items()}


def heard(y):
    x = np.concatenate([np.zeros(4000), resample_poly(y, 160, 441), np.zeros(4000)]).astype(np.float32)
    with torch.inference_mode():
        a = CTC(torch.tensor(((x - x.mean()) / x.std())[None]).cuda().half()).logits[0].argmax(-1).tolist()
    return "".join(W[p] for p, q in zip(a, [-1] + a) if p != q and p != BLANK).replace("|", " ").strip()


for w, end in need:
    text, i, n = {"eight": ("Seven, eight, four.", 1, 1), "via": ("Charlie six, via bravo.", 2, 1), "wind": ("Delta, wind two six.", 1, 1)}[w]
    said = (text[0].upper() + text[1:]).replace("q n h", "Q N H").replace("i l s", "I L S").replace("paris", "Paris").replace("saint petersburg", "Saint Petersburg")
    took = []
    for k in range(20, 30):
        torch.manual_seed(zlib.crc32(f"{V0}{w}{end}{k}".encode()) % 99991)
        y = m.synthesize(task="TTS", text=said, language_id="English", prompt_wav_path=WAV, prompt_text=REF, use_spk_emb=True, temperature=0.8, raw_text=True,
                         max_decode_steps=max(40, int(20 + 3 * len(said)))).detach().float().cpu().numpy().reshape(-1)
        try:
            ws, _ = find(y, text)
        except Exception:
            continue
        a = quiet(y, (ws[i - 1][2] + ws[i][1]) / 2)
        b = quiet(y, (ws[i + n - 1][2] + ws[i + n][1]) / 2) if i + n < len(ws) else min(len(y), int((ws[-1][2] + 0.16) * SR))
        a = max(a, int((ws[i][1] - 0.07) * SR))
        b = min(b, int((ws[i + n - 1][2] + (0.16 if end else 0.05)) * SR))
        took.append((min(q[3] for q in ws[i : i + n]), b - a, y[a:b]))
    h = [heard(edge(level(t[2]))) for t in took]
    print("piece hears", w, h, flush=True)
    took = [t for t, q in zip(took, h) if q == w] or took
    top, mid = max(t[0] for t in took), np.median([t[1] for t in took])
    s, l, y = max([t for t in took if t[0] > top - 0.15 and t[1] < 1.5 * mid], key=lambda t: t[1], default=max(took, key=lambda t: t[0]))
    f = w.replace(" ", "-") + ("_end" if end else "_mid")
    sf.write(f"{OUT}pieces2/{V0}/{f}.wav", resample_poly(edge(level(y)), 80, 147).astype(np.float32), HZ, subtype="PCM_16")
    print("piece", V0, f, "sure", round(s, 2), "sec", round(l / SR, 2), "of", sorted(round(t[1] / SR, 2) for t in took), flush=True)
print("piece done", V0, PART)
