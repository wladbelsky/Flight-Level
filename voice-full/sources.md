# The vocabulary of the controllers and the crew

Batch 1 of `voice-list/vocabulary.json` (branch `atc-voice-list`), made on 2026-12-24: `controller/` 196 files, `crew/` 162. Clean, levelled, 24 kHz
mono 16 bit. The voices, the model (Ming-3.0-tts, MIT) and what they were made from: `voice-trial/sources.md`. 58 files are those of the accepted trial.

Spoken in rows of up to six with pauses between, cut in the pauses; a take is kept only if it is quiet at both ends, and of several the one is taken that
two recognisers read best (`voice-trial/made-by/voc.py`, `voc_pick.py`). Not checked by ear. `doubtful.txt`: what they did not read as written (names that
are invented, for the most part). Fifteen lines put together of the pieces were read back rightly by Whisper.

Gaps in the lines the user accepted: 45 ms between pieces, 260 ms at a comma.
