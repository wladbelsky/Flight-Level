"""of each word's candidates (voc.py) the one two recognisers read best, of about the usual length -> out/voc/full/<voice>/; the doubtful are listed.
   what Whisper heard is kept (heard.json): voc_pick.py [voices]"""
import sys; sys.path.insert(0, "D:/ace_step/pylib_ming_tf")
import os, json, re, glob, shutil, difflib, numpy as np, soundfile as sf, torch
from scipy.signal import resample_poly
from transformers import WhisperForConditionalGeneration as W, WhisperProcessor as WP
O = "D:/ace_step/atc_trial/out/"
VO = sys.argv[1:] or ["controller", "crew"]
hp = O + "voc/heard.json"; H = json.load(open(hp)) if os.path.exists(hp) else {}
c = [t for v in VO for f in glob.glob(f"{O}voc/cand/{v}/_*.json") for t in [dict(q, v=v) for q in json.load(open(f))]]
new = [t for t in c if t["v"] + "/" + t["f"] not in H]
if new:
    w = W.from_pretrained("D:/ace_step/hf/whisper", torch_dtype=torch.float16).cuda().eval(); p = WP.from_pretrained("D:/ace_step/hf/whisper")
    for i in range(0, len(new), 48):
        b = new[i:i + 48]; ys = []
        for t in b:
            y, _ = sf.read(f"{O}voc/cand/{t['v']}/{t['f']}.wav"); ys.append(np.concatenate([np.zeros(6400), resample_poly(y, 2, 3), np.zeros(6400)]).astype(np.float32))
        f = p(ys, sampling_rate=16000, return_tensors="pt").input_features.cuda().half()
        for t, h in zip(b, p.batch_decode(w.generate(f, max_new_tokens=24), skip_special_tokens=True)): H[t["v"] + "/" + t["f"]] = h.strip()
    json.dump(H, open(hp, "w"))
DIG = dict(zip("0123456789", "zero one two three four five six seven eight nine".split()))
def norm(s):
    s = s.lower().replace("&", " and ")
    s = re.sub(r"\d", lambda m: " " + DIG[m[0]] + " ", s)
    for a, b in (("alfa", "alpha"), ("juliet ", "juliett "), ("x ray", "xray"), ("x-ray", "xray"), ("niner", "nine"), ("take-off", "takeoff"), ("take off", "takeoff"), ("center", "centre"), ("to ", "two "), ("for ", "four "), ("mock", "mach"), ("whisky", "whiskey"), ("i l s", "ils"), ("q n h", "qnh"), ("due", "do")): s = (s + " ").replace(a, b)
    return re.sub(r"[^a-z]", "", s)
like = lambda a, b: difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()
by = {}
for t in c:
    t["wh"] = H[t["v"] + "/" + t["f"]]; t["m"] = max(like(t["w"], t["wh"]), like(t["w"], t["h"])); t["both"] = (like(t["w"], t["wh"]) + like(t["w"], t["h"])) / 2
    by.setdefault((t["v"], t["f"].rsplit("~", 1)[0]), []).append(t)
bad = []
for v in VO: shutil.rmtree(f"{O}voc/full/{v}", ignore_errors=True); os.makedirs(f"{O}voc/full/{v}")
for (v, n), ts in sorted(by.items()):
    mid = np.median([t["l"] for t in ts])
    best = max(ts, key=lambda t: 2 * t["m"] + t["both"] + max(-1.5, t["s"]) * 0.4 - abs(t["l"] / mid - 1.03) * 0.7)
    shutil.copy(f"{O}voc/cand/{v}/{best['f']}.wav", f"{O}voc/full/{v}/{n}.wav")
    if best["m"] < 0.85: bad.append((round(best["m"], 2), v, n, best["wh"], best["h"], len(ts)))
L = json.load(open("D:/ace_step/atc_trial/list/vocabulary.json", encoding="utf8"))["pieces"]
for v in VO:
    if v not in L: continue
    want = {w.replace(" ", "-") + "_" + e for w, q in L[v].items() for e in ("mid", "end") if e in q and not (isinstance(q, dict) and not q[e])}
    for n in want:
        a, b = f"{O}pieces2/{v}/{n}.wav", f"{O}voc/full/{v}/{n}.wav"
        if os.path.exists(a): shutil.copy(a, b)
    have = {f[:-4] for f in os.listdir(f"{O}voc/full/{v}")}; print(v, "want", len(want), "have", len(have & want), "missing", want - have, "extra", have - want)
print("doubtful", len(bad))
for q in sorted(bad): print(q)
