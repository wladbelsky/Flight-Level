# A trial of the controller's and the crew's voices

Synthetic speech, made on 2026-12-24 on a PC with an RTX 5080. Not a part of the wallpaper yet.

- Model: Ming-3.0-tts, 0.5B (inclusionAI), licence MIT. Package text normalisation off; temperature 0.6.
- The voices are designed from descriptions in words. No recording of a real person or of real radio traffic was used.
- Each voice was designed once (5.6–6.4 s of speech), and all that it says was then spoken after that take.

| Voice | Description | Seed |
|---|---|---|
| `ctl-m1` | a man of about forty, a controller at work; medium-pitched, clear, dry | 501 |
| `ctl-f` | a woman of about thirty-five, a controller at work; clear, firm, rather low | 500 |
| `ctl-m2` | a man of about fifty-five, a controller at work; deep, slightly hoarse | 503 |
| `crew` | a man of about forty-five, a captain on the radio; low, calm, relaxed | 502 |

To each description was added: "Even pace and brisk, words run together, flat and routine, no acting, no emotion, close to
the microphone."

## Files (24 kHz, mono)
- `tracks/<A|B>_<controller>_<clean|light|strong>.flac`: the same twelve lines, the crew answering.
  - `A`: every line spoken whole. `B`: put together of the pieces, 12 ms between them, 130 ms at a comma.
  - `clean`: as spoken. `light`: 300–3100 Hz, a soft compressor, a little hiss. `strong`: 340–2850 Hz, overdriven, more hiss.
    Both with a click as the key is pressed and let go.
- `pieces/<voice>/<words>_<mid|end>.wav`: clean, levelled; `_mid` has the tone of the middle of a row, `_end` of its end. Each
  is cut out of a longer phrase.
- `gen.py`: how it was made (paths are of that PC).

## Known
- A speech recogniser read all lines of `A` as written, but for "QNH", which it does not know as a word: listen to it.
- "Niner" is heard by it as "nine", in the lines and in the pieces alike. `ctl-f/knots_end` is heard as "not".
- 45 minutes for four voices, 26 lines (three takes each) and 148 pieces (two to four takes each).
