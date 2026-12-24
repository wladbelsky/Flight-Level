"""The controller as Earth Fleet Task Force's radio was made: a relaxed voice with a natural rise and fall, temperature 0.8, short phrases each
   spoken by itself, the calmest good take of several kept; nothing stretched. -> out/fleet/<voice>_<clean|light|strong>.wav
   fleet.py crew | a voice's name …"""
import sys
WHO = sys.argv[1:]
src = open("D:/ace_step/atc_trial/gen.py", encoding="utf8").read().replace("\nmain()\n", "\n")
exec(src)
D = OUT + "fleet/"
os.makedirs(D + "say", exist_ok=True)
C = "D:/ace_step/tts_cast/"
NUM = "zero one two three four five six seven eight nine niner decimal".split()
STYLE = " Relaxed and conversational, in no hurry at all, natural rise and fall in pitch, leans on the key words, short pauses between phrases."
FIRST = "Good evening, radar contact. Continue on present heading. I'll call you back in two minutes."
NEW = {"new-3": ("A man of about fifty-five, an air traffic controller on the radio. Deep, warm voice." + STYLE, dict(prompt_wav_path=OUT + "voices/ctl-m2.wav", use_spk_emb=True)),
       "new-4": ("A middle-aged man, an air traffic controller on the radio. Deep, warm, slightly gravelly voice." + STYLE, dict(use_zero_spk_emb=True))}
REFS = {"ctrl_03": (C + "ctrl_03.wav", "Survey drone is out. Signal's weak, but readable."),
        "ctrl_04": (C + "ctrl_04.wav", "All stations, next burn is in twenty minutes. Secure for thrust."),
        "crew": (C + "ctrl_free_06.wav", "Roger. Course is set, burn in two minutes.")}
SAY = {4: ["Tango Alpha November, four one seven.", "Contact Paris Control, one three four decimal five seven five."],
       5: ["One three four decimal five seven five. Four one seven."],
       6: ["Tango Alpha November, four one seven.", "Radar contact.", "Climb flight level three five zero."],
       7: ["Four one seven. Request one zero miles right of track, due weather."],
       8: ["Tango Alpha November, four one seven.", "Deviation right approved.", "Report clear of weather."],
       10: ["Saint Petersburg Tower.", "Tango Alpha November, four one seven.", "Wind, zero eight four degrees, four knots.", "Runway one zero right, cleared to land."],
       11: ["Cleared to land, one zero right. Four one seven."]}
plain = lambda t: t.replace("take-off", "take off")


def speed(ws):
    d = [b[1] - a[1] for a, b in zip(ws, ws[1:]) if a[0].lower() in NUM and b[0].lower() in NUM]
    return 60 * len(ws) / (ws[-1][2] - ws[0][1]), float(np.mean(d or [0]))


def cut(y, ws):
    return y[max(0, int((ws[0][1] - 0.06) * SR)) : int((ws[-1][2] + 0.18) * SR)]


for v in WHO:
    if v in NEW:
        took = []
        for k in range(6):
            torch.manual_seed(k + 1)
            y = m.synthesize(task="VOICE_DESIGN", text=FIRST, language_id="English", controls={"style": NEW[v][0]}, temperature=0.8, raw_text=True, max_decode_steps=190,
                             **NEW[v][1]).detach().float().cpu().numpy().reshape(-1)
            ws, s = find(y, FIRST)
            took.append((s, speed(ws)[0], cut(y, ws), k + 1))
            print(v, "first", k + 1, "sure", round(s, 2), "wpm", round(took[-1][1]), flush=True)
        s, w, y, k = min([t for t in took if t[0] > -0.25] or took, key=lambda t: t[1])
        sf.write(f"{OUT}voices/{v}.wav", y, SR)
        REFS[v] = (f"{OUT}voices/{v}.wav", FIRST)
        print(v, "chosen", k, round(w), flush=True)
    wav, REF = REFS[v]
    for i, parts in SAY.items():
        if (v == "crew") != (LINES[i][0] == "E"):
            continue
        out = []
        for j, t in enumerate(parts):
            took = []
            for k in range(4):
                torch.manual_seed(100 * i + 10 * j + k)
                y = m.synthesize(task="TTS", text=t, language_id="English", prompt_wav_path=wav, prompt_text=REF, use_spk_emb=True, temperature=0.8, raw_text=True,
                                 max_decode_steps=max(40, int(20 + 3 * len(t)))).detach().float().cpu().numpy().reshape(-1)
                try:
                    ws, s = find(y, plain(t))
                except Exception:
                    continue
                took.append((s, *speed(ws), cut(y, ws)))
            top = max(q[0] for q in took)
            s, w, d, y = min([q for q in took if q[0] > top - 0.12], key=lambda q: q[1])
            print(v, i, j, "sure", round(s, 2), "wpm", round(w), "digits", round(d, 2), "of", sorted(round(q[1]) for q in took), flush=True)
            out += [level(y), np.zeros(int(0.32 * SR))]
        sf.write(f"{D}say/{v}_{i}.wav", np.concatenate([edge(q) if q.any() else q for q in out[:-1]]).astype(np.float32), SR, subtype="FLOAT")
print("done", WHO)
