# Plan

Stack: plain ES modules, no framework and no build step, like the family's other apps (Daily Discoveries). Chosen over the spec's React default to keep running, previewing and fixing simple. Hosting: GitHub Pages via Actions.

## Milestones
1. Playable local app: setup, map, guide, album, five game types, hints, saved progress. **Built.**
2. Adaptive engine and weekly adult check. Engine **built** (rules + tests). Weekly check: next.
3. Content and audio: recording screen and ingest **built**; content studio for new items: later.
4. Polish: placement game, more content per batch, offline install, cloud sync if needed.

## Risks
- Audio is the bottleneck: nothing reaches the child until its clip is recorded and approved.
- Niqqud in the script is drafted by Claude; recording it aloud is the main check. A Hebrew teacher review is needed before any commercial use.
- Data lives on one tablet; a reset without a backup loses progress.
- Mastery thresholds are guesses to adjust from what the kids actually do.
