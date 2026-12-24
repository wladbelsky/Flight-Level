# The vocabulary of the controllers and the crew

Batch 1 of `voice-list/vocabulary.json` (branch `atc-voice-list`), made on 2026-12-24: `controller/` 196 files, `crew/` 162. Clean, levelled, 24 kHz
mono 16 bit. The voices, the model (Ming-3.0-tts, MIT) and what they were made from: `voice-trial/sources.md`. 58 files are those of the accepted trial.

Spoken in rows of up to six with pauses between, cut in the pauses; a take is kept only if it is quiet at both ends, and of several the one is taken that
two recognisers read best (`voice-trial/made-by/voc.py`, `voc_pick.py`). Not checked by ear. `doubtful.txt`: what they did not read as written (names that
are invented, for the most part). Fifteen lines put together of the pieces were read back rightly by Whisper.

Gaps in the lines the user accepted: 45 ms between pieces, 260 ms at a comma.

## The cities (batch 2)

`cities/<key, spaces as "-">.flac`: the 1098 busiest, the controller's voice alone, 16 kHz mono 16 bit FLAC, made on 2026-12-24 in the same way
(`voice-trial/made-by/voc_city.py`). Each is there; none was checked by ear. For every take Whisper's likelihood of its own name was held against
that of 120 others, the 60 spelt most like it among them (`voc_rank.py`): of the 1094 names the first round had, 1084 came first.

Some 150 names were spoken from another spelling, because their own misleads an English voice (`say2.py`; `voc_city3.py` for the last twenty): Hue, Male, Iasi, Xi'an.
**A few of these are said by their English name and not as the key is written**: Koln - Cologne, Goteborg - Gothenburg, Genova - Genoa, Venezia -
Venice, Napoli - Naples, Bale - Basel, Oostende - Ostend, Suhaj - Sohag, Enegu - Enugu, Guyana City - Guayana City, Chisinau - Kishinau, Ad Dammam -
Dammam, Ahl Angad - Angad.
