# אי הסודות · Hebrew Literacy Adventure

A private family pilot: a reading and writing game in Hebrew for children who speak Hebrew but don't read it yet. Runs in the browser on each child's tablet. No accounts, no ads, no AI in the child's session, no text to speech.

Live: https://remocomp.github.io/hebrew-adventure/ · Recording screen: https://remocomp.github.io/hebrew-adventure/record.html

## How it works

- **Audio:** every sound is a recorded clip (`audio/`). The child's game uses only clips marked `approved` whose text hash matches the current script text. An item without such a clip never appears. Clips cut from a long file are `unchecked` until a parent listens to them.
- **Content:** `content/script/batch1.json` is the recording script. `scripts/make_content.py` builds `content/skills.json` (skill graph and teaching order) and `content/items.json` (letters, syllables, words, sentences) from it.
- **Engine:** `app/engine.js` decides each session from rules, not AI. A skill is "mastered" only from independent first try answers across at least two sessions; hints and revealed answers never count. Thresholds are in `CONFIG` and are pilot guesses, not validated cutoffs.
- **Island:** each session is a set of tasks spread over places on the island map (lake, forest, river, wizard's tower, station). The child picks where to go; the reading is the action in each place: fishing the heard letter or syllable, finding the thing whose name is on the sign, crossing the river on stones in spelling order, reading the wizard's sentence and picking the matching scene, loading words on the train. Every fourth session is a battle against the wizard.
- **Stages:** stage 1 (5 letters, 17 words), stage 2 (ת ר נ ג שׁ כּ ק, ם ן, 28 words, 12 sentences), stage 3 (soft ב כ פ, פּ, ח ט ז צ, ך ף ץ, 32 words with shva, 15 sentences, 4 short stories in the cave). A stage opens when its recordings exist and closes behind a gate when mastered; while closed, one short review a day.
- **Daily limit:** 3 sessions a day by default (parent can change); then the island sleeps until tomorrow.
- **Parent area:** behind a 4 digit PIN. Setup, known letters, next session and why, progress, independent vs assisted answers, audio status, preview session, backup.
- **Storage:** on the tablet only (localStorage). Back up from the parent area. No sync between devices yet.

## Adding recordings

1. Record on the phone at `record.html`, then "שמור קובץ ושלח ל־Claude".
2. `python3 -I scripts/ingest_audio.py --zip <file.zip>` trims, levels and adds the clips as approved.
3. Commit `audio/`; GitHub Actions tests and publishes.

## Local check

```
node --test tests/*.test.mjs
node scripts/build.mjs && cd site && python3 -m http.server 8765
```

## Not built yet

Weekly parent check, digital placement game, cloud sync, content studio for new items, more letters and vowels beyond batch 1 (final forms, shva, בּ/ב, כּ/כ, פּ/פ, שׁ/שׂ), handwriting prompts. The game does not assess oral reading or fluency and never claims to.

## Cost

Public repository with GitHub Pages and Actions: free.
