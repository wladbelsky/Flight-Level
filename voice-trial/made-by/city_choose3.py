"""batch 3: the take of each city that goes to the game -> out/voc/full/cities_b3/<key>.wav; what is doubtful is printed"""
import json, glob, os, shutil, sys, re, unicodedata, numpy as np
from difflib import SequenceMatcher as SM
z = lambda s: re.sub("[^a-z]", "", unicodedata.normalize("NFKD", s.lower()))
like = lambda t, k: max(SM(None, z(t["wh"]), z(x)).ratio() for x in (k, SAY.get(k, k)))
exec(open("say3.py", encoding="utf8").read())
O = "out/voc/"; H = json.load(open(O + "heard.json")); by = {}; D = O + "full/cities_b3/"
VO = [v for v in ("cities3", "citiesfix3", "citiesalt3") if os.path.exists(f"{O}rank_{v}.json")]
for v in VO:
    R = json.load(open(f"{O}rank_{v}.json"))
    for f in glob.glob(f"{O}cand/{v}/_*.json"):
        for t in json.load(open(f)):
            if t["f"] in R: by.setdefault(t["w"].split("_")[0], []).append(dict(t, v=v, r=R[t["f"]], wh=H.get(v + "/" + t["f"], "")))
C = {c["key"]: c["text"] for c in json.load(open("list/vocabulary.json", encoding="utf8"))["cities"] if c["batch"] == 3}
PICK = json.load(open("pick3.json")) if os.path.exists("pick3.json") else {}
B = lambda t: t["w"][0] not in "bp" or t["wh"][:1].lower() not in "vwrd"
shutil.rmtree(D, ignore_errors=True); os.makedirs(D); none, bad, n = [], [], {}
for k in C:
    ts = by.get(k, [])
    if not ts: none.append(k); continue
    mid = np.median([t["l"] for t in ts])
    # one written as spoken wins over the plain spelling unless its own name is clearly less in it
    q = lambda t: -3 * min(4, t["r"][0]) + min(6, t["r"][1]) - 4 * abs(t["l"] / mid - 1.03) + max(-1.5, t["s"]) + 1.5 * B(t) + 3 * (t["v"] != "cities3") + 5 * like(t, k)
    b = max(ts, key=q)
    if k in PICK: b = next(t for t in by[k] if t["v"] + "/" + t["f"] == PICK[k])
    n[b["v"]] = n.get(b["v"], 0) + 1
    shutil.copy(f"{O}cand/{b['v']}/{b['f']}.wav", f"{D}{k.replace(' ', '-')}.wav")
    if b["r"][0] or b["r"][1] < 0.7: bad.append((k, b, ts))
print("have", len(os.listdir(D)), "of", len(C), n, "none", none, "doubtful", len(bad))
json.dump([[k, b["wh"], b["r"]] for k, b, _ in bad], open(O + "cities_doubtful3.json", "w"))
for k, b, ts in bad:
    print(f"{k} [{SAY.get(k, '-')}] <- {b['wh']} {b['r']}  || " + " | ".join(f"{t['v'][6:9]}~{t['f'].split('~')[1]} {t['wh']} {t['r'][0]},{t['r'][1]}" for t in ts if t is not b))
if "-r" in sys.argv:
    done = {k for k, _, _ in bad}; a, c = [], []
    for k in C:
        if k in done or k not in by: continue
        f = f"{D}{k.replace(' ', '-')}.wav"; sz = os.path.getsize(f)
        b = next(t for t in by[k] if os.path.getsize(f"{O}cand/{t['v']}/{t['f']}.wav") == sz and open(f"{O}cand/{t['v']}/{t['f']}.wav", "rb").read() == open(f, "rb").read())
        s = max(SM(None, z(b["wh"]), z(k)).ratio(), SM(None, z(b["wh"]), z(SAY.get(k, k))).ratio())
        if b["v"] == "cities3" and k in SAY: a.append(f"{k}[{SAY[k]}]<-{b['wh']} {b['r'][0]},{b['r'][1]} || " + ", ".join(t["wh"] + " " + str(t["r"][1]) for t in by[k] if t["v"] != "cities3"))
        elif s < 0.62: c.append(f"{k}{'[' + SAY[k] + ']' if k in SAY else ''}<-{b['wh']} {b['r'][1]} || " + ", ".join(("*" if t["v"] != "cities3" else "") + t["wh"] for t in by[k] if t is not b))
    print("\nRESPELLED BUT PLAIN TAKEN", len(a)); print("\n".join(a)); print("\nHEARD OTHERWISE", len(c)); print("\n".join(c))
