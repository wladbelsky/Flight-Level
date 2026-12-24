"""does a take sound like its own name? Whisper's likelihood of the name given the take, less that given silence, against the 60 names spelt most
   like it and 60 others -> out/voc/rank_<voice>.json: {file: [place among them (0 = first), lead over the best other, the best other]}
   voc_rank.py <voice>"""
import sys; sys.path.insert(0, "D:/ace_step/pylib_ming_tf")
import os, json, glob, random, difflib, time, numpy as np, soundfile as sf, torch
from scipy.signal import resample_poly
from transformers import WhisperForConditionalGeneration as W, WhisperProcessor as WP
V = sys.argv[1]; FIX = "fix" in V; O = "D:/ace_step/atc_trial/out/voc/"
L = {c["key"]: c["text"] for c in json.load(open("D:/ace_step/atc_trial/list/vocabulary.json", encoding="utf8"))["cities"] if str(c["batch"]) == V[-1]}
exec(open("D:/ace_step/atc_trial/say2.py", encoding="utf8").read())
w = W.from_pretrained("D:/ace_step/hf/whisper", torch_dtype=torch.float16).cuda().eval(); p = WP.from_pretrained("D:/ace_step/hf/whisper"); tk = p.tokenizer
keys = list(L); random.seed(1)
start = [w.config.decoder_start_token_id, tk.convert_tokens_to_ids("<|notimestamps|>")]
ids = {k: tk(" " + L[k] + ".", add_special_tokens=False).input_ids for k in keys}
ids.update({"~" + k: tk(" " + v + ".", add_special_tokens=False).input_ids for k, v in SAY.items()})
near = {}
for k in keys:
    o = sorted((q for q in keys if q != k and L[q] != L[k]), key=lambda q: -difflib.SequenceMatcher(None, L[k].lower(), L[q].lower()).ratio()); near[k] = [k] + o[:60] + random.sample(o[60:], 60)
def enc(ys): return w.model.encoder(p(ys, sampling_rate=16000, return_tensors="pt").input_features.cuda().half()).last_hidden_state
@torch.no_grad()
def score(e, ks):
    n = max(len(ids[k]) for k in ks); t = torch.full((len(ks), n + 2), tk.eos_token_id); m = torch.zeros((len(ks), n + 2))
    for i, k in enumerate(ks): s = start + ids[k]; t[i, : len(s)] = torch.tensor(s); m[i, 2 : len(s)] = 1
    t, m = t.cuda(), m.cuda()
    lp = w(encoder_outputs=(e.expand(len(ks), -1, -1),), decoder_input_ids=t[:, :-1]).logits.float().log_softmax(-1)
    return (lp.gather(-1, t[:, 1:, None])[..., 0] * m[:, 1:]).sum(1)
with torch.no_grad():
    e0 = enc([np.random.default_rng(0).normal(0, 1e-4, 16000).astype(np.float32)]); base = {}
    allk = list(ids)
    for i in range(0, len(allk), 120): base.update(zip(allk[i:i + 120], score(e0, allk[i:i + 120]).tolist()))
    c = [t for f in glob.glob(f"{O}cand/{V}/_*.json") for t in json.load(open(f))]; out = {}; t0 = time.time()
    for i in range(0, len(c), 16):
        b = c[i:i + 16]; ys = []
        for t in b:
            y, sr = sf.read(f"{O}cand/{V}/{t['f']}.wav"); ys.append(np.concatenate([np.zeros(6400), resample_poly(y, 2, 3), np.zeros(6400)]).astype(np.float32))
        for t, e in zip(b, enc(ys)):
            ks = near[t["w"]] + (["~" + t["w"]] if FIX and t["w"] in SAY else []); s = score(e[None], ks).cpu().numpy() - 0.5 * np.array([base[k] for k in ks])
            if ks[-1][0] == '~': s[0] = max(s[0], s[-1]); s, ks = s[:-1], ks[:-1]
            j = 1 + int(s[1:].argmax())
            out[t["f"]] = [int((s[1:] > s[0]).sum()), round(float(s[0] - s[j]), 2), ks[j]]
        if i % 800 == 0: print(i, len(c), round(time.time() - t0), flush=True)
json.dump(out, open(f"{O}rank_{V}.json", "w"))
by = {}
for t in c: by.setdefault(t["w"], []).append((out[t["f"]][0], -out[t["f"]][1], out[t["f"]][2], t["f"]))
b = {k: min(v) for k, v in by.items()}
print("names", len(b), "first", sum(v[0] == 0 for v in b.values()), "2-3", sum(0 < v[0] < 3 for v in b.values()), "worse", sum(v[0] >= 3 for v in b.values()))
print([(k, L[k], v[0], v[2]) for k, v in sorted(b.items(), key=lambda q: -q[1][0]) if v[0] > 0])
