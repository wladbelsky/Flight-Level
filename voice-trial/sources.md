# Voices for the controllers, the crew and the height callouts

Synthetic speech, made on 2026-12-24. Not a part of the wallpaper yet. This replaces the first trial (see the branch's
history), whose voices spoke too fast.

**Chosen by the user:** the controller `controller`, the height callouts `heights/low`. They listened to the controller on the
light radio.

- Model: Ming-3.0-tts, 0.5B, by inclusionAI (https://github.com/inclusionAI/Ming-3.0-tts), licence MIT. Temperature 0.8 for
  the controller and the crew.
- Every voice was designed by the model from a description in words, then spoke on after one take of its own. No recording of
  a real person, of real radio traffic or of a real callout unit was used.

| Voice | Description |
|---|---|
| `controller` | a middle-aged American man, a mission controller on a radio net; low, warm, slightly gravelly; relaxed and conversational, natural rise and fall (a voice first made for Earth Fleet Task Force) |
| `crew` | an experienced flight controller on the radio, calm but engaged, natural, varied intonation (from the same cast) |
| `heights/low` | a man of about fifty with a deep, heavy, steady voice; low, flat, even, falling tone |
| `heights/dry`, `heights/old` | not chosen: about forty-five, low, dry, hard; about sixty, low, slightly rough, stern |

## Files (24 kHz, mono, 16 bit)
- `tracks/<A|B>_<clean|light|strong>.flac`: the same twelve lines. `A`: phrases spoken whole, 0.32 s between them. `B`: put
  together of the pieces, 45 ms between them, 260 ms at a comma. `light`: 300–3100 Hz, a soft compressor, a little hiss;
  `strong`: 340–2850 Hz, overdriven, more hiss.
- `lines/`: the lines of `A`, clean, one file each.
- `pieces/<voice>/<words>_<mid|end>.wav`: clean, levelled; `_mid` has the tone of the middle of a row, `_end` of its end.
- `heights/<voice>/`: nine phrases, clean, trimmed; `heights/<voice>-all.wav`: a second apart, 300–3800 Hz, slightly
  saturated.
- `made-by/`: the scripts (paths are of the PC they ran on).

## Known
- Checked by two speech recognisers, not by ear. The second (Whisper) reads both tracks as written, "QNH" and "niner" too.
- A piece must be cut in a pause: the first ones were cut out of running speech, and the user heard "alpha" and "November" cut
  off. Now they are spoken between pauses, and a take is kept only if it is quiet at both ends (`made-by/pieces5.py`).
- Speech must not be slowed down by stretching: the user found it robotic and hoarse. Calm comes from short phrases, real
  pauses, and the calmest good take of several.
- Time: about 15 minutes for 28 phrases and 64 pieces, three processes at once on an RTX 5080.
