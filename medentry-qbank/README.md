# MedEntry QBank Phase 1 replica

Phase 1 reproduction of the signed-in MedEntry UCAT ANZ shell and the four QBank workflows. The repository is public at the owner’s request, while the app and API still bind to localhost by default. Phase 1 deliberately uses a small isolated fixture bank; no existing question database is imported, modified or processed.

Live Phase 1 preview: <https://chessbox12.github.io/medentry-qbank-phase-1/ucat/qbank/practice/subtest>

## Run locally

```bash
cd "/Users/leoooooshin/Documents/ChatGPT/UCAT SCRAPER MEDENTRY/medentry-qbank"
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. The API binds to `127.0.0.1:4173`; neither service listens on a public interface.

## Verification

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
npm run test:e2e:static
```

The browser suite uses its own `data/e2e.sqlite` database. Normal evaluation data is stored in `data/phase1.sqlite` and survives browser restarts.

## Architecture

- `src/` — React + TypeScript shell, setup screens, exam engine, results, History and review.
- `server/index.ts` — localhost-only Express API, attempt transitions, expiry and immutable submission.
- `server/db.ts` — SQLite schema with versioned question order, responses, flags, section locks, deadlines, score snapshots and review metadata.
- `server/fixtures.ts` — the only Phase 1 question source: 20 synthetic fixtures and five explicitly labelled rehearsal definitions.
- `server/scoring.ts` — server-only single-choice and partial five-statement scoring.
- `src/demoApi.ts` — GitHub Pages-only localStorage adapter for the synthetic Phase 1 live preview; local development and Phase 2 keep using the server API and SQLite.
- `tests/` — unit scoring tests and real-browser end-to-end workflows.
- `playwright.static.config.ts` — separate production-build smoke test for the GitHub Pages/localStorage deployment path.
- `evaluation/` — parity matrix plus redacted reference, local and visual-comparison evidence.

The client only receives public question fields during an active attempt. Correct answers, explanations and scoring remain on the local server. Submission writes an immutable score and review snapshot, so later retries cannot alter an earlier result. Phase 2 can replace `server/fixtures.ts` with a schema adapter implementing the same stable question/definition contract; the attempt engine and renderers do not need to change.

## Phase 1 fixture coverage

| Section | Questions | Renderers |
| --- | ---: | --- |
| VR | 8 | Shared passages, single choice, True/False/Can't Tell |
| DM | 5 | Two five-statement Yes/No sets, logic, probability, Venn/single choice |
| QR | 4 | Tables, large tabular chart, ratios, genuine percentage text |
| SJT | 3 | Appropriateness and importance scales |

Mocks: four subtest rehearsals (one per section) and one four-section full rehearsal. The observed 10/6/9/6 subtest catalog counts and full-mock catalog shells are reproduced, but official starts remain disabled until Phase 2 imports their definitions. Proprietary cohort/scaled-score services are shown as unavailable rather than fabricated.
