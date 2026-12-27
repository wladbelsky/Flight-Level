"""The vocabulary of Flight Level's controllers and crew (its list: atc_trial/list/vocabulary.json), several words an utterance: a row of six
   with pauses between them ("mid": commas; "end": full stops), other neighbours each round, each word cut in its two pauses. A take is a
   candidate if it is quiet at both ends; rounds go on till each word has enough of them. -> out/voc/cand/<voice>/<name>~<n>.wav + .json
   voc.py <controller|crew> <part> <parts> [seconds]"""
import sys
VOICE, PART, PARTS = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
LIMIT = float(sys.argv[4]) if len(sys.argv) > 4 else 3000
src = open("D:/ace_step/atc_trial/gen.py", encoding="utf8").read().replace("\nmain()\n", "\n")
exec(src)
s5 = open("D:/ace_step/atc_trial/pieces5.py", encoding="utf8").read()
exec(s5[s5.index('C = "D:'):s5.index("jobs = []")])
t0 = time.time()
CAND = f"{OUT}voc/cand/{VOICE}/"
os.makedirs(CAND, exist_ok=True)
L = json.load(open("D:/ace_step/atc_trial/list/vocabulary.json", encoding="utf8"))["cities"]
WAV, REF = WHO["controller"]
BATCH = int(VOICE[-1])
exec(open("D:/ace_step/atc_trial/say3.py", encoding="utf8").read())
FIX = VOICE.startswith("citiesfix")
GOOD, MOST = (3, 5) if FIX else (2, 4)
TEXT = {c["key"]: SAY[c["key"]] if FIX else c["text"] for c in L if c["batch"] == BATCH and (not FIX or c["key"] in SAY)}
OLD = f"{OUT}pieces2/{VOICE}/"
name = lambda w, end: w.replace(" ", "-")
toks = lambda w: re.sub(r"[^A-Z' ]", " ", w.upper()).split()


def written(w):
    return TEXT[w]


need = [(w, False) for w in TEXT][PART::PARTS]
total = len(TEXT)
got = {q: [] for q in need}
print("voc", VOICE, PART, "of", total, "files,", len(need), "to make here", flush=True)
R = np.random.default_rng(100 + PART)
for rnd in range(14):
    for end in (False,):
        left = [q for q in need if q[1] == end and len([t for t in got[q] if t["s"] > -0.9]) < GOOD and len(got[q]) < MOST]
        left = [left[i] for i in R.permutation(len(left))]
        # rows of about as many words each
        rows, row, k = [], [], 0
        for q in left:
            row.append(q)
            k += len(toks(TEXT[q[0]]))
            if k >= 7 or len(row) >= 6:
                rows.append(row)
                row, k = [], 0
        rows += [row] if row else []
        for i, row in enumerate(rows):
            if time.time() - t0 > LIMIT:
                break
            sep = ". " if end else ", "
            up = (lambda w: w[0].upper() + w[1:]) if end else (lambda w: w)
            words = ["seven"] + [w for w, _ in row] + (["delta"] if not end else [])
            text = sep.join((TEXT.get(w, w)) for w in words) + "."
            text = text[0].upper() + text[1:]
            torch.manual_seed(int(R.integers(1 << 30)))
            y = m.synthesize(task="TTS", text=text, language_id="English", prompt_wav_path=WAV, prompt_text=REF, use_spk_emb=True, temperature=0.8, raw_text=True,
                             max_decode_steps=max(60, int(30 + 3 * len(text)))).detach().float().cpu().numpy().reshape(-1)
            try:
                ws, _ = find(y, text)
            except Exception:
                continue
            at = 1
            for q in row:
                n = len(toks(TEXT[q[0]]))
                first, last = ws[at], ws[at + n - 1]
                a = still(y, ws[at - 1][2] - 0.02, first[1] + 0.02)
                b = still(y, last[2] + 0.02, ws[at + n][1] + 0.02) if at + n < len(ws) else min(len(y), int((last[2] + 0.3) * SR))
                sure = min(p[3] for p in ws[at : at + n])
                at += n
                z = y[a:b]
                if len(z) < 0.08 * SR:
                    continue
                r = np.sqrt(np.convolve(z**2, np.ones(441) / 441, "same"))
                on = np.flatnonzero(r > 0.03 * r.max())
                on1 = np.flatnonzero(r > 0.012 * r.max())
                z = edge(level(z[max(0, on[0] - 1900, on1[0] - 440) : on[-1] + 700]), 0.004, 0.02)
                if len(z) < 0.08 * SR or edges(z, SR, 0.0) > -20:
                    continue
                f = f"{name(*q)}~{len(got[q])}"
                sf.write(CAND + f + ".wav", resample_poly(z, 80, 147).astype(np.float32), HZ, subtype="PCM_16")
                got[q].append(dict(f=f, w=q[0], s=round(sure, 2), e=round(edges(z, SR, 0.0)), l=round(len(z) / SR, 3), h=heard(z)))
    json.dump([t for v in got.values() for t in v], open(f"{CAND}_{PART}.json", "w"))
    n = [len(v) for v in got.values()]
    print("voc", VOICE, PART, "round", rnd, "none yet", n.count(0), "takes", sum(n), round(time.time() - t0), "s", flush=True)
    if not any(len([t for t in got[q] if t["s"] > -0.9]) < GOOD and len(got[q]) < MOST for q in need) or time.time() - t0 > LIMIT:
        break
print("voc done", VOICE, PART, "none:", [name(*q) for q in need if not got[q]], flush=True)
