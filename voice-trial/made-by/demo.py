"""lines put together of the vocabulary's pieces, on the light radio -> listen/D_vocabulary.mp3"""
import os, subprocess, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
HZ = 24000; O = "D:/ace_step/atc_trial/"
s = open(O + "gen.py", encoding="utf8").read(); exec(s[s.index("def radio("):s.index("def main():")])
N = "nordvik|four|one|seven,"
T = [("C", N + "|push and start approved,|runway|two|seven|left,|q n h|one|zero|one|niner,"), ("E", "push and start approved,|" + N),
     ("C", N + "|taxi to holding point|bravo|two,|via|alpha,|echo,"), ("E", "holding point|bravo|two,|via|alpha,|echo,|" + N),
     ("C", N + "|line up and wait,|traffic on the runway,"), ("E", "line up and wait,|" + N),
     ("C", N + "|wind|three|one|zero|degrees,|eight|knots,|runway|two|seven|left,|cleared for take-off,"), ("E", "cleared for take-off,|" + N),
     ("C", N + "|radar contact,|climb flight level|three|six|zero,"), ("E", "climbing flight level|three|six|zero,|" + N),
     ("C", N + "|traffic|two|o'clock,|five|miles,|opposite direction,"), ("E", "looking out,|" + N),
     ("C", N + "|descend flight level|two|four|zero,|when ready,|reduce speed|two|five|zero|knots,"), ("E", "descending flight level|two|four|zero,|speed|two|five|zero,|" + N),
     ("C", N + "|vectors for i l s|runway|two|seven|right,"), ("C", N + "|go around,|i say again,|go around,|disabled aircraft on the runway,"), ("E", "going around,|" + N)]
for flt in ("light", "clean"):
    rng = np.random.default_rng(5); out = []
    for w, l in T:
        q = []
        for p in l.split("|"):
            e = p.endswith(","); d = f"{O}out/voc/full/{'crew' if w == 'E' else 'controller'}/{p.rstrip(',').replace(' ', '-')}_"
            f = d + ("end" if e else "mid") + ".wav"
            if not os.path.exists(f):
                f = d + ("mid" if e else "end") + ".wav"
                if flt == "light": print("other tone:", w, p)
            q += [sf.read(f)[0], np.zeros(int((0.26 if e else 0.045) * HZ))]
        y = np.concatenate(q); out += [radio(y, False, rng) if flt == "light" else y, np.zeros(int(0.9 * HZ))]
    x = np.concatenate(out); sf.write(f"{O}out/voc/demo_{flt}.wav", (0.85 * x / np.abs(x).max()).astype("float32"), HZ, subtype="PCM_16")
subprocess.run(["D:/ace_step/pytools/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe", "-v", "error", "-y", "-i", O + "out/voc/demo_light.wav", "-b:a", "96k", O + "listen/D_vocabulary.mp3"], check=True)
print("demo", round(len(x) / HZ), "s")
