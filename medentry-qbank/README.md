# MedEntry QBank Phase 1 replica

Phase 1 reproduction of the signed-in MedEntry UCAT ANZ shell and the four QBank workflows. The repository is currently public from an earlier owner request, while the app and API bind to localhost by default. Committed tests and the existing public preview use a small isolated fixture bank. A separate ignored local adapter accepts only explicitly complete and human-validated VR, DM and QR records; source banks remain immutable and imported content is never committed or deployed. Further pushes/deployments are paused pending review of retained visual evidence already present in public history.

Live Phase 1 preview: <https://chessbox12.github.io/medentry-qbank-phase-1/ucat/qbank/practice/subtest>

## Run locally

```bash
cd "/Users/leoooooshin/Documents/ChatGPT/UCAT SCRAPER MEDENTRY/medentry-qbank"
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. The API binds to `127.0.0.1:4173`; neither service listens on a public interface. Do not expose the development or preview server through a tunnel, reverse proxy or external host: the local import-capable API deliberately has no public authentication boundary. Use only the synthetic, static GitHub Pages build for an approved public preview.

## Offline preview

Run `npm run build:offline` and open `dist-offline/UCAT-Practice.html` in a browser. The single file includes the eight Skill Trainers, the practice UI and the synthetic question bank. It uses hash navigation so a refresh stays on the same screen. Keep the file at the same path and use the same browser for local history. Some browsers limit storage for local files. Connected features and external resources still need their respective services.

## Persistent autonomous development

```bash
./run.sh       # bounded multi-agent development cycles
./status.sh    # read-only process, queue and verification summary
./stop.sh      # graceful checkpointed termination
```

The supervisor runs up to six concurrent Codex CLI workers selected from eight rotating roles, with explicit path ownership, resumable sessions, bounded retries/backoff, wall-clock and agent-run budgets, checkpoints, a localhost preview, sequential integration, Playwright regression and pixel comparison. Trusted runtime/configuration lives in a private per-repository directory outside the worker-writable project; `./status.sh` prints its exact path. Copy `orchestration/config.env.example` there as `config.env` to change limits. Configuration is parsed as allowlisted data and is never executed. See `orchestration/README.md` for ownership and recovery details.

## Verification

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
npm run test:e2e:static
npm run visual:compare
npm run test:regression
```

The browser suite uses its own `data/e2e.sqlite` database. Normal evaluation data is stored in `data/phase1.sqlite` and survives browser restarts.

## Architecture

- `src/` — React + TypeScript shell, setup screens, exam engine, results, History and review.
- `server/index.ts` — localhost-only Express API, attempt transitions, expiry and immutable submission.
- `server/db.ts` — SQLite schema with versioned question order, responses, flags, section locks, deadlines, score snapshots and review metadata.
- `server/fixtures.ts` — the committed/public question source: 20 synthetic fixtures and five explicitly labelled rehearsal definitions.
- `server/question-source.ts` — opt-in localhost provider for digest-validated ignored bundles; mock rehearsals remain isolated on fixtures.
- `server/scoring.ts` — server-only single-choice and partial five-statement scoring.
- `src/demoApi.ts` — GitHub Pages-only localStorage adapter for the synthetic Phase 1 live preview; local development and Phase 2 keep using the server API and SQLite.
- `tests/` — unit scoring tests and real-browser end-to-end workflows.
- `playwright.static.config.ts` — separate production-build smoke test for the GitHub Pages/localStorage deployment path.
- `evaluation/` — parity matrix plus redacted reference, local and visual-comparison evidence.
- `orchestration/` — agent roles, non-overlapping ownership, durable checkpoints and structured reports.
- `run.sh`, `stop.sh`, `status.sh` — bounded autonomous lifecycle and context recovery.

The client only receives public question fields during an active attempt. Correct answers, explanations and scoring remain on the local server. Submission writes an immutable score and review snapshot, so later retries cannot alter an earlier result. A validated local bundle implements the same stable question contract, so the attempt engine and renderers do not need to change.

## Private local question import

The import boundary is deliberately manual. The audit command creates a schema-2 digest-bound candidate **validation manifest** with every entry set to `validated: false`; it never promotes source records automatically. A human reviewer must approve the content and every media role before import. The importer converts that reviewed manifest into a schema-3 private bundle. Schema 3 retains the validation-manifest digest, approved source digests and transformed-question digests, and adds `bundleContentDigest`, a canonical seal over the complete bundle payload.

```bash
npm run questions:audit -- --source /absolute/read-only/source.json --section DM --assets-root /absolute/read-only/assets --output data/imported/dm-candidates.json
npm run questions:import -- --source /absolute/read-only/source.json --validation data/imported/dm-approved.json --section DM --assets-root /absolute/read-only/assets --assets-output data/imported/assets/dm --output data/imported/dm.bundle.json
MEDENTRY_IMPORTED_BANK_FILES=data/imported/dm.bundle.json MEDENTRY_TRUSTED_BUNDLE_DIGESTS=<trusted-bundle-digest-printed-by-import> npm run dev
```

The import command prints the schema-3 `bundleContentDigest` after writing the bundle. A human operator must copy that value into `MEDENTRY_TRUSTED_BUNDLE_DIGESTS`. For multiple comma-separated bundle files, provide one comma-separated digest in the same order. Startup fails on a missing, extra, reordered or mismatched value. The reviewed validation-manifest digest remains provenance inside the sealed bundle; it is **not** the runtime trust token. Legacy schema-2 bundles and the former `MEDENTRY_TRUSTED_VALIDATION_DIGESTS`-only configuration fail with migration guidance and must be regenerated through the importer. Do not carry an old approval into a regenerated candidate manifest automatically.

This out-of-band bundle digest detects a replaced or locally resealed bundle whose full canonical content no longer matches the operator-approved value. It is not a private-key signature: operators who can deliberately rewrite both private files and environment settings remain trusted because they can recompute the seal and replace the configured digest. Use an authenticated external signing/configuration authority if that operator model is not sufficient for production.

Every candidate media review also contains the SHA-256 digest of the reviewed file bytes. Setting `mediaReviewed: true` approves that exact digest, not merely its path. Import rejects a file changed after review. Approved private media filenames include the full content digest, so identical bytes keep a stable path while a separately reviewed revision receives a new path. Older content-addressed files are not overwritten or removed; retain them while submitted Review snapshots may reference them.

All bundle/asset outputs are Git-ignored and path-confined. The provider refuses private bundles in production or GitHub Pages builds. Practice may use an approved local section bundle; Subtest and Full Mock rehearsals always remain on isolated synthetic fixtures. Active attempts receive only explicitly classified `question` media; submitted Review may receive `question` and `explanation` media; raw `source-capture` files are excluded from client payloads and the asset-serving allowlist. Current source metadata contains no explicit human validation, so no proprietary record has been imported. Importer/provider regression tests generate non-proprietary temporary records and assets only; they never read or copy the user's existing question databases.

## Phase 1 fixture coverage

| Section | Questions | Renderers |
| --- | ---: | --- |
| VR | 8 | Shared passages, single choice, True/False/Can't Tell |
| DM | 5 | Two five-statement Yes/No sets, logic, probability, Venn/single choice |
| QR | 4 | Tables, large tabular chart, ratios, genuine percentage text |
| SJT | 3 | Appropriateness and importance scales |

Mocks: four subtest rehearsals (one per section) and one four-section full rehearsal. The observed 10/6/9/6 subtest catalog counts and full-mock catalog shells are reproduced, but official starts remain disabled until Phase 2 imports their definitions. Proprietary cohort/scaled-score services are shown as unavailable rather than fabricated.
