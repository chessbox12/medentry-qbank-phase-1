# MedEntry QBank Phase 1 replica

Private localhost reproduction of the signed-in MedEntry UCAT ANZ shell and the four QBank workflows. Phase 1 deliberately uses a small isolated fixture bank; no existing question database is imported, modified or processed.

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
```

The browser suite uses its own `data/e2e.sqlite` database. Normal evaluation data is stored in `data/phase1.sqlite` and survives browser restarts.

## Architecture

- `src/` — React + TypeScript shell, setup screens, exam engine, results, History and review.
- `server/index.ts` — localhost-only Express API, attempt transitions, expiry and immutable submission.
- `server/db.ts` — SQLite schema with versioned question order, responses, flags, section locks, deadlines, score snapshots and review metadata.
- `server/fixtures.ts` — the only Phase 1 question source: 20 synthetic fixtures and five explicitly labelled rehearsal definitions.
- `server/scoring.ts` — server-only single-choice and partial five-statement scoring.
- `tests/` — unit scoring tests and real-browser end-to-end workflows.
- `evaluation/` — parity matrix plus redacted reference, local and visual-comparison evidence.

The client only receives public question fields during an active attempt. Correct answers, explanations and scoring remain on the local server. Submission writes an immutable score and review snapshot, so later retries cannot alter an earlier result. Phase 2 can replace `server/fixtures.ts` with a schema adapter implementing the same stable question/definition contract; the attempt engine and renderers do not need to change.

## Phase 1 fixture coverage

| Section | Questions | Renderers |
| --- | ---: | --- |
| VR | 8 | Shared passages, single choice, True/False/Can't Tell |
| DM | 5 | Two five-statement Yes/No sets, logic, probability, Venn/single choice |
| QR | 4 | Tables, large tabular chart, ratios, genuine percentage text |
| SJT | 3 | Appropriateness and importance scales |

Mocks: four subtest rehearsals (one per section) and one four-section full rehearsal. Official mock definitions and proprietary cohort/scaled-score services are intentionally shown as unavailable until Phase 2.
