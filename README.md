# Stappenmethode Exam Trainer (Steps 1–4)

A static web app for **testing** (and practising) the transitions of the KNSB **Stappenmethode**:
Stap 1 → 2, Stap 2 → 3, Stap 3 → 4, Stap 4 → 5. Interface in **Nederlands / English / Русский**.

## Features

- **Home**: overview of Steps 1–4 with best exam score and a *Passed* badge (≥ 80%).
- **Exam mode**: 15 puzzles balanced across all topics of the step, optional 20-minute timer,
  no hints, first wrong move = puzzle incorrect (like a real exam). Opponent plays the setup move automatically.
- **Results**: PASSED / NOT YET with score, topic-by-topic accuracy bars, weak topics flagged,
  *Practice weak topics* and *Review missed puzzles* (step through the winning line, see your wrong move).
- **Practice mode**: filter by step and topic (all / one topic / weak topics), 3 progressive hints
  (topic → piece to move → exact move), retry after a wrong move, *Show solution* walkthrough.
- **Board**: responsive SVG board, built-in Staunton pieces (Chessnut set, Apache 2.0), click-to-move with
  legal-move dots, drag-and-drop, last-move highlight, coordinates, automatic orientation, promotion picker.
- **Progress** (exam history, best score per step, per-topic stats) is stored in `localStorage`.

## Puzzle data

`src/data/puzzles.json` contains 276 real puzzles from the official
[Lichess puzzle database](https://database.lichess.org/#puzzles), which is released under **CC0**.
Only puzzles with popularity ≥ 85 and ≥ 250 plays were considered, taken from the first 150,000 lines of the database.
Each puzzle keeps the original Lichess `fen` (position *before* the opponent's setup move) and `moves`
(`moves[0]` = setup move, then player / opponent alternating).

The puzzles are *grouped* by the topics of the Stappenmethode steps using Lichess theme tags; no positions
are taken from the Stappenmethode books.

| Step | Topic id | Lichess themes | Puzzles |
|---|---|---|---|
| 1 | mateIn1 | mateIn1 | 12 |
| 1 | hangingPiece | hangingPiece | 12 |
| 1 | fork | fork (≤ 2 solver moves) | 12 |
| 1 | backRankMate | backRankMate | 12 |
| 1 | oneMove | short, non-mate, material-winning tactics | 12 |
| 2 | fork / pin / discoveredAttack / mateIn2 / capturingDefender / intermezzo | same names | 12 each |
| 3 | skewer / discoveredAttack / deflection / trappedPiece / endgame / mateIn2 | skewer; doubleCheck+discoveredAttack; deflection+attraction; trappedPiece; pawnEndgame; mateIn2+mateIn3 | 12 each |
| 4 | interference / clearance / sacrifice / rookEndgame / mateIn3 / defensiveMove | interference; clearance+xRayAttack; sacrifice+kingsideAttack; rookEndgame; mateIn3; defensiveMove+quietMove | 12 each |

Regenerate: download the sample (`curl -sSL https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc | head -n 150000 > sample.csv`)
and run `npm run data -- sample.csv`.

## Development

```bash
npm install
npm run dev        # local dev server
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/
npm run verify     # validate puzzles, i18n completeness and build
```

## Deployment

`vite.config.ts` uses `base: './'`, so `dist/` can be served from any path:

- **Vercel / Cloudflare Pages**: build command `npm run build`, output directory `dist`.
- **GitHub Pages**: publish the contents of `dist/` (e.g. with the `actions/deploy-pages` workflow or to the `gh-pages` branch).

## Licences

- Puzzle data: Lichess, CC0 1.0.
- Chess pieces: Chessnut by Alexis Luengas, Apache 2.0.
- Move logic: chess.js (BSD-2-Clause).
