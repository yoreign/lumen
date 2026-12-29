# Anki import fixtures

All prompts, answers and the 2 × 2 checker image are original QA examples. Stock note layouts and archive metadata come from their respective exporters. No personal decks or external media are involved.

- [Anki 26.11](https://pypi.org/project/anki/26.11/) by the Anki team, AGPL-3.0-or-later, generated the two mixed decks. Each contains 11 notes, 14 cards and one checker image. The legacy export enables scheduling and deck configurations. The modern export uses Zstandard with an unknown output size. Both include an older compatibility placeholder.
- [genanki 0.13.1](https://pypi.org/project/genanki/0.13.1/) by Kerrick Staley, MIT, generated the Basic deck with three cards, one SQLite file and no package metadata.

To reproduce, use an isolated Python 3.12 environment with the above packages installed. Run `python generate.py generated-fixtures`. Each run creates its own temporary collection. Timestamps, identifiers and compressed bytes may vary. The expected card text and counts are in [the importer tests](../../anki.test.ts). No Python packages are needed to run those tests or the application.
