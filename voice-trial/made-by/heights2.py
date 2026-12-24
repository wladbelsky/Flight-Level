"""Height callouts of a cockpit for Flight Level (its session's request, 2026-12-24): three invented voices, nine phrases each.
   Ming-3.0-tts (MIT), designed from descriptions; no recording of a real unit or person used. Each phrase is the second
   sentence of a pair, cut out by the CTC model, so that its tone falls. -> out/heights/<voice>/<phrase>.wav, <voice>-all.wav"""
import subprocess
src = open("D:/ace_step/atc_trial/gen.py", encoding="utf8").read().replace("\nmain()\n", "\n")
exec(src)
FF = "D:/ace_step/pytools/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe"
D = OUT + "heights2/"
torch.set_num_threads(3)
HOW = " He reads single words for an automatic announcement: slowly, each word given its full length, then a long pause; low, flat, even, the same loudness throughout, falling tone at the end of each word, no emotion, clean sound, close to the microphone, no echo."
HEIGHT = {
    "low": "A man of about fifty with a deep, heavy, steady voice." + HOW,
    "dry": "A man of about forty-five with a low, dry, hard voice, crisp consonants." + HOW,
    "old": "A man of about sixty with a low, slightly rough, stern voice." + HOW,
}
REF = "Attention, please. One thousand. Five hundred. One hundred. Fifty. Forty. Thirty. Twenty. Ten. Minimums."
WORDS = {"one thousand": 0.98, "five hundred": 0.98, "one hundred": 0.98, "fifty": 0.59, "forty": 0.59, "thirty": 0.59, "twenty": 0.59, "ten": 0.59, "minimums": 0.98}
log, t0 = {}, time.time()
for v, style in HEIGHT.items():
    best = None
    for k in range(3):
        torch.manual_seed(840 + k)
        y = m.synthesize(task="VOICE_DESIGN", text=REF, language_id="English", controls={"style": style}, use_zero_spk_emb=True, temperature=0.6, raw_text=True,
                         max_decode_steps=190).detach().float().cpu().numpy().reshape(-1)
        s = find(y, REF)[1]
        if best is None or s > best[0]:
            best = (s, y, 840 + k)
    sf.write(f"{OUT}voices/h2-{v}.wav", best[1], SR)
    log[v] = dict(style=style, seed=best[2], sure=round(best[0], 2), sec=round(len(best[1]) / SR, 1), words={})
    os.makedirs(D + v, exist_ok=True)
    row = np.zeros(int(9.6 * HZ))
    for n, (w, most) in enumerate(WORDS.items()):
        took = []
        for k in range(3):
            text = f"Attention. {w.capitalize()}."
            y = say(text, "h2-" + v, 900 + 10 * n + k, 0.5)
            try:
                ws = find(y, text)[0]
            except Exception:
                continue
            s = min(q[3] for q in ws[1:])
            a = max(quiet(y, (ws[0][2] + ws[1][1]) / 2, 0.12), int((ws[1][1] - 0.09) * SR))
            z = y[a : min(len(y), int((ws[-1][2] + 0.25) * SR))]
            # trimmed to the speech: 5 ms windows over 3.5 % of the loudest
            r = np.sqrt(np.convolve(z**2, np.ones(220) / 220, "same"))
            on = np.flatnonzero(r > 0.035 * r.max())
            z = z[max(0, on[0] - 200) : on[-1] + 400]
            took.append((s, len(z) / SR, z))
        good = [t for t in took if t[0] > -0.7] or took
        s, sec, z = min(good, key=lambda t: abs(t[1] - most * 0.8) - min(0, t[0] + 0.1))
        was = sec
        if sec > most:
            sf.write(D + "_.wav", z, SR, subtype="FLOAT")
            subprocess.run([FF, "-v", "error", "-y", "-i", D + "_.wav", "-af", f"rubberband=tempo={sec / (most - 0.01)}:formant=preserved", D + "__.wav"], check=True)
            z = sf.read(D + "__.wav")[0]
            z = z[: int(most * SR)]
        z = resample_poly(edge(level(z, 0.16), 0.003, 0.02), 80, 147)
        if np.abs(z).max() > 0.95:
            z = np.tanh(z * 1.1) / np.tanh(1.1 * np.abs(z).max()) * 0.95
        sf.write(f"{D}{v}/{w.replace(' ', '-')}.wav", z.astype(np.float32), HZ, subtype="PCM_16")
        row[int((0.2 + n) * HZ) :][: len(z)] += z
        log[v]["words"][w] = dict(sure=round(s, 2), sec=round(len(z) / HZ, 2), spoken=round(was, 2))
    x = sosfilt(butter(4, [300, 3800], "bandpass", fs=HZ, output="sos"), row)
    x = np.tanh(x / np.abs(x).max() * 1.9)
    x = sosfilt(butter(4, [300, 3800], "bandpass", fs=HZ, output="sos"), x)
    sf.write(f"{D}{v}-all.wav", (0.85 * x / np.abs(x).max()).astype(np.float32), HZ, subtype="PCM_16")
    print(v, json.dumps(log[v]["words"]), round(time.time() - t0), "s", flush=True)
for f in ("_.wav", "__.wav"):
    if os.path.exists(D + f):
        os.remove(D + f)
json.dump(log, open(D + "log.json", "w"), indent=1)
print("heights done", round(time.time() - t0), "s")
