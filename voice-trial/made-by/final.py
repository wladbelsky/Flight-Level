"""The chosen voices' tracks for Flight Level: A (phrases spoken whole) and B (put together of pieces), clean and on the two radios.
   -> out/final"""
import os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly
HZ = 24000; O = "D:/ace_step/atc_trial/out/"
s = open("D:/ace_step/atc_trial/gen.py", encoding="utf8").read()
exec(s[s.index("LINES = ["):s.index("def spoken")]); exec(s[s.index("def radio("):s.index("def main():")])
os.makedirs(O + "final/lines", exist_ok=True); os.makedirs(O + "final/tracks", exist_ok=True)
A, B = [], []
for i, (w, line) in enumerate(LINES):
    y, sr = sf.read(f"{O}fleet/say/{'crew' if w == 'E' else 'ctrl_03'}_{i}.wav"); y = resample_poly(y, 80, 147); A.append(y)
    sf.write(f"{O}final/lines/{i + 1:02d}_{'crew' if w == 'E' else 'controller'}.wav", y.astype("float32"), HZ, subtype="PCM_16")
    q = []
    for p in line.split("|"):
        end = p.endswith(",")
        q += [sf.read(f"{O}pieces2/{'crew' if w == 'E' else 'controller'}/{p.rstrip(',').replace(' ', '-')}_{'end' if end else 'mid'}.wav")[0], np.zeros(int((0.26 if end else 0.045) * HZ))]
    B.append(np.concatenate(q))
for n, parts in (("A", A), ("B", B)):
    for f in ("clean", "light", "strong"):
        rng = np.random.default_rng(5)
        x = np.concatenate([q for y in parts for q in (y if f == "clean" else radio(y, f == "strong", rng), np.zeros(int(1.0 * HZ)))])
        sf.write(f"{O}final/tracks/{n}_{f}.wav", (0.85 * x / np.abs(x).max()).astype("float32"), HZ, subtype="PCM_16")
    print(n, round(len(x) / HZ, 1), "s")
