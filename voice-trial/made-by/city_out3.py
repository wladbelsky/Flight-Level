"""-> voice-full/cities/<key>.flac: 16 kHz, mono, 16 bit; checks every one"""
import sys, os, json, numpy as np, soundfile as sf
from scipy.signal import resample_poly
S, D = "out/voc/full/cities_b3/", sys.argv[1]; os.makedirs(D, exist_ok=True); n = 0; ls = []; rms = []; pk = 0; ends = []
db = lambda x: 20 * np.log10(np.sqrt((x**2).mean()) + 1e-9)
for f in sorted(os.listdir(S)):
    y, sr = sf.read(S + f); assert sr == 24000 and y.ndim == 1; z = resample_poly(y, 2, 3); pk = max(pk, abs(z).max()); z = np.clip(z, -0.999, 0.999)
    sf.write(D + "/" + f[:-4] + ".flac", z, 16000, subtype="PCM_16"); y, sr = sf.read(D + "/" + f[:-4] + ".flac"); n += os.path.getsize(D + "/" + f[:-4] + ".flac")
    k = max(db(y[i:i + 240]) for i in range(0, len(y) - 240, 240)); e = max(db(y[:240]), db(y[-240:])) - k; ls.append((round(len(y) / sr, 2), f)); rms.append(db(y)); ends.append((round(e), f))
K = {c["key"].replace(" ", "-") for c in json.load(open("list/vocabulary.json", encoding="utf8"))["cities"] if c["batch"] == 3}; H = {f[:-5] for f in os.listdir(D)}
print("want", len(K), "have", len(H), "missing", K - H, "extra", H - K, "MB", round(n / 1e6, 1), "peak", round(pk, 2)); print("length", min(ls), max(ls), "median", np.median([l for l, _ in ls]), "level", round(min(rms), 1), round(max(rms), 1), "loudest ends", sorted(ends)[-5:])
