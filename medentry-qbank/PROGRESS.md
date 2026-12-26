# Progress and restart checkpoint

Updated: 26 Dec 2026

## Current deployed checkpoint

- Branch: `main`
- Commit: `a1a717b` — Match Review shell to reference geometry
- Repository: https://github.com/chessbox12/medentry-qbank-phase-1
- Live site: https://chessbox12.github.io/medentry-qbank-phase-1/ucat/qbank/practice/subtest
- GitHub Pages deployment run: `51894708279` — passed
- Deployed route verified in-browser with the current asset; the Navigator focus loop, Escape dismissal and trigger restoration all passed on GitHub Pages.

## Latest completed cycle

- Measured the live Practice page at 1920, 1440, 1280, 1024, 900, 800, 769/768/767, 640, 500 and 390 CSS pixel widths.
- Removed the incorrect 1280 px page cap and matched the 32 px desktop workspace gutters.
- Matched the 256 px ≥1024 setup rail, 160 px 769–1023 rail and exact 768 px mobile shell breakpoint.
- Replaced the fixed two-column Subtest grid with the live 256 × 158 wrapping-card system.
- Matched local QBank section SVGs to the observed MedEntry assets.
- Fixed mobile History overflow.
- Completed Review shell controls, notes/bookmark persistence, hide/show answers, UCAT View recovery and draggable divider tests.
- Verified deployed 1280 × 720 geometry: page x=288/w=960, cards 256 × 158 at x=568/848, no horizontal overflow.

## Current tested worktree cycle

- Rebuilt the active question interface from the supplied 1600 × 1000 VR and QR reference captures: 52 px header, 35 px utility bar, fixed 35 px footer, 8 px draggable VR divider, full-width QR canvas, plain radio rows, calculator, flag, quit, navigator and Mai safeguard.
- Fixed no-refresh active-question resize at 768/560 px by collapsing split panes and removing the desktop divider.
- Added ordered finalisation: queued answer saves and the current untimed elapsed value are persisted before submit/section lock. A deliberately delayed final PATCH is covered in E2E.
- Made Category selection filter questions at the server/static adapter boundary and made Retry Incorrect use only missed questions from immutable submitted attempts.
- Marked Power Up with AI truthfully unavailable in the isolated Phase 1 build.
- Prevented duplicate active Full Mock attempts in both UI and API/static adapters.
- Fixed clipped Review regions at 640/390 px and aligned the compact session mark, filter control, correct-answer badge placement and Mai help card more closely with the retained reference.
- Added partial-answer Review filtering and corrected the Results label from Activity to Subtest for Practice.
- Full local gate now passes: 2 unit, 9 server browser E2E and 1 static Pages E2E.
- Added visible recovery paths for failed History, Results, Review and Mock requests; a forced 503 regression proves the launch control recovers without an unhandled rejection.
- Added named dialog semantics and Escape dismissal for the active-question navigator/confirmation flow.
- Converted QBank-adjacent shell and Review controls without implemented Phase 1 destinations into truthful disabled controls.
- Added independent focus containment/restoration for the Navigator, finish confirmation and Mai dialogs; stacked cancellation returns focus to the Navigator action and closing Navigator returns focus to its original trigger.
- Regenerated Answer Review at the reference 1440 × 900 viewport before divider interaction and added exact 61/39 geometry assertions.
- Matched the reference Review workspace and question-strip colours plus the 40 px question strip, two-pixel footer rule and 54 px pagination row at sampled pixels; the visual difference fell from 18.81/29.50% to 15.90/12.17%.
- Regenerated Attempt Details at the actual 1440 × 900 viewport after page entry, matched the 288 × 1120 shell surface and 248 × 35 view selector, and recorded a 6.43 mean RGB difference / 11.39% changed-pixel baseline.
- Latest local gate: 2 unit, 10 server browser E2E and 1 static Pages E2E.

## Completed evaluation workstreams

- `reference_question_ui`: retained-results/review inspection in `evaluation/workstreams/reference-question-ui.md`.
- `independent_qa`: discrepancy and integrity audit in `evaluation/workstreams/independent-qa.md`.
- `persistent_inventory`: `REFERENCE_INVENTORY.md` and `PARITY_MATRIX.json`.
- `root`: integrated the P0/P1 corrections and regression coverage.

## Immediate next actions

1. Inspect remaining active DM/SJT and navigator/keyboard states against authorised reference evidence.
2. Regenerate matched-state Results/Review comparisons after deployment.
3. Continue the next highest-evidence open item in `BUG_QUEUE.json`.

## Safety state

- Existing user question databases have not been opened, imported, transformed or modified.
- Only isolated Phase 1 fixtures/test SQLite files are used by automated tests.
- Official mock launches remain disabled; the labelled rehearsal flow is separate.
