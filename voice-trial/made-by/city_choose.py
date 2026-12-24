"""the take of each city that goes to the game: out/voc/full/cities/<key>.wav; its doubtful -> out/voc/cities_doubtful.json"""
import json, glob, os, shutil, numpy as np
exec(open("say2.py", encoding="utf8").read())
O = "out/voc/"; H = json.load(open(O + "heard.json")); by = {}
for v in ("cities2", "citiesfix2"):
    R = json.load(open(f"{O}rank_{v}.json"))
    for f in glob.glob(f"{O}cand/{v}/_*.json"):
        for t in json.load(open(f)): by.setdefault(t["w"], []).append(dict(t, v=v, r=R[t["f"]], wh=H[v + "/" + t["f"]]))
K = [c["key"] for c in json.load(open("list/vocabulary.json", encoding="utf8"))["cities"] if c["batch"] == 2]
shutil.rmtree(O + "full/cities", ignore_errors=True); os.makedirs(O + "full/cities"); bad, fix, none = [], [], []
B = lambda t: t["w"][0] not in "bp" or t["wh"][:1].lower() not in "vwrd" 
for k in K:
    ts = by.get(k, [])
    if k in SAY and any(t["v"] == "citiesfix2" for t in ts): ts = [t for t in ts if t["v"] == "citiesfix2"]
    if not ts: none.append(k); continue
    mid = np.median([t["l"] for t in ts])
    b = max(ts, key=lambda t: -3 * t["r"][0] + min(6, t["r"][1]) - 4 * abs(t["l"] / mid - 1.03) + max(-1.5, t["s"]) + 1.5 * B(t))
    shutil.copy(f"{O}cand/{b['v']}/{b['f']}.wav", f"{O}full/cities/{k.replace(' ', '-')}.wav")
    if b["r"][0] or b["r"][1] < 0.7: bad.append((k, b["wh"], b["r"]))
    if k in SAY or k in AGAIN: fix.append(f"{k}={b['wh']}{'' if b['v'] == 'citiesfix2' else '(old)'}")
json.dump(bad, open(O + "cities_doubtful.json", "w")); print("have", len(os.listdir(O + "full/cities")), "of", len(K), "none", none); print("doubtful", len(bad), bad); print(" | ".join(fix))
# chosen by reading what was heard in every take
PICK = dict(p.split("=") for p in "hue=hue_b~0|male=male_a~0|hail=hail_a~2|nis=nis_a~2|iasi=iasi_b~4|reus=reus_a~1|jieyang=jieyang_c~1|bissau=bissau_b~0|rayong=rayong_b~0|bauchi=bauchi_b~1|bata=bata_b~0|basra=basra_b~1|bulawayo=bulawayo_a~0|seoul=seoul_b~4|seville=seville_c~1|natal=natal_a~0|broome=broome_b~1|perth=perth_a~0".split("|"))
for k, f in PICK.items(): shutil.copy(f"{O}cand/citiesalt2/{f}.wav", f"{O}full/cities/{k}.wav")
OLD = "sao paulo|florianopolis|pointe noire|pointe-a-pitre|al aaroui|nouakchott|colombier-saugnieu|caselle torinese|plaine magnien|pardubice|joao pessoa|craiova|otopeni|ouarzazate|foz do iguacu|hat yai|huangshan|maiquetia|shijiazhuang|ceske budejovice".split("|")
for k in OLD:
    b = min((t for t in by[k] if t["v"] == "cities2"), key=lambda t: (t["r"][0], -t["r"][1])); shutil.copy(f"{O}cand/cities2/{b['f']}.wav", f"{O}full/cities/{k.replace(' ', '-')}.wav"); print(k, "<-", b["wh"], b["r"])
