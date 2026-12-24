"""lines with the cities' names, on the light radio -> listen/E_cities.mp3"""
import os, subprocess, numpy as np, soundfile as sf
HZ = 24000; O = "D:/ace_step/atc_trial/"
from scipy.signal import butter, sosfilt
s = open(O + "gen.py", encoding="utf8").read(); exec(s[s.index("def radio("):s.index("def main():")])
N = "nordvik|four|one|seven,"
T = [N + "|contact|@paris|control|one|two|eight|decimal|three|five,", N + "|cleared to|@tbilisi,|squawk|two|four|six|one,", "amberline|two|zero|six,|contact|@xi'an|approach|one|one|niner|decimal|seven,",
     "@koln|tower|to", N + "|cleared to|@reykjavik,|climb flight level|three|four|zero,", "halcyr|five|two,|proceed direct|@novosibirsk,", "isolde|eight|one|three,|contact|@rio-de-janeiro|radar|one|three|four|decimal|five,",
     N + "|cleared to|@almaty,", "veluna|six|six,|contact|@osaka|tower|one|one|eight|decimal|one,", "tolmin|three|zero|two,|cleared to|@chihuahua,"]
T = [t for t in T if not t.endswith("|to")]
G = "london moscow astana new-york singapore baghdad male wroclaw hue szczecin timisoara gqeberha ouagadougou reus bulawayo petropavlovsk-kamchatsky".split()
rng = np.random.default_rng(5); out = []; miss = []
def piece(p, e):
    if p[0] == "@": return O + "out/voc/full/cities/" + p[1:] + ".wav"
    for t in (("end", "mid") if e else ("mid", "end")):
        f = f"{O}out/voc/full/controller/{p}_{t}.wav"
        if os.path.exists(f): return f
    miss.append(p)
for l in T:
    q = []
    for p in l.split("|"):
        e = p.endswith(","); f = piece(p.rstrip(",").replace(" ", "-"), e)
        if f: q += [sf.read(f)[0], np.zeros(int((0.26 if e else 0.045) * HZ))]
    out += [radio(np.concatenate(q), False, rng), np.zeros(int(0.9 * HZ))]
q = []
for g in G: q += [sf.read(piece("@" + g, 0))[0], np.zeros(int(0.5 * HZ))]
out.append(radio(np.concatenate(q), False, rng))
x = np.concatenate(out); sf.write(O + "out/voc/demo_city.wav", (0.85 * x / np.abs(x).max()).astype("float32"), HZ, subtype="PCM_16")
subprocess.run(["D:/ace_step/pytools/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe", "-v", "error", "-y", "-i", O + "out/voc/demo_city.wav", "-b:a", "96k", O + "listen/E_cities.mp3"], check=True)
print("demo", round(len(x) / HZ), "s missing", miss)
