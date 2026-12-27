"""what Whisper hears in every take of the given voices -> out/voc/heard.json {voice/file: words}. hear4.py <voice>..."""
import sys; sys.path.insert(0, "D:/ace_step/pylib_ming_tf")
import json, glob, os, numpy as np, torch, soundfile as sf
from scipy.signal import resample_poly
from transformers import WhisperForConditionalGeneration as W, WhisperProcessor as WP
w = W.from_pretrained("D:/ace_step/hf/whisper", torch_dtype=torch.float16).cuda().eval(); p = WP.from_pretrained("D:/ace_step/hf/whisper"); O = "D:/ace_step/atc_trial/out/voc/"
H = json.load(open(O + "heard.json")) if os.path.exists(O + "heard.json") else {}
for v in sys.argv[1:]:
    F = sorted(glob.glob(f"{O}cand/{v}/*.wav"))
    for i in range(0, len(F), 16):
        ys = [np.concatenate([np.zeros(4800), resample_poly(sf.read(f)[0], 2, 3), np.zeros(4800)]).astype(np.float32) for f in F[i:i + 16]]
        with torch.no_grad(): t = p.batch_decode(w.generate(p(ys, sampling_rate=16000, return_tensors="pt").input_features.cuda().half(), max_new_tokens=24), skip_special_tokens=True)
        for f, s in zip(F[i:i + 16], t): H[v + "/" + os.path.basename(f)[:-4]] = s.strip()
    print(v, len(F), flush=True)
json.dump(H, open(O + "heard.json", "w"))
