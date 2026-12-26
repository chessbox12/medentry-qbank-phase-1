# Latest verification results

Date: 26 Dec 2026  
Commit under test: Attempt-Details parity worktree based on `a1a717b`

## Complete local gate

Command: `npm run test:all`

| Gate | Result |
| --- | --- |
| TypeScript | passed |
| ESLint | passed |
| Unit scoring | 2 passed, 0 failed |
| Production build | passed |
| Server browser E2E | 10 passed, 0 failed |
| Static GitHub Pages E2E | 1 passed, 0 failed |

The server E2E suite covers:

- all four QBank routes at desktop/mobile sizes;
- dynamic Practice resizing at 1920, 1440, 1280, 1024, 800, 768, 640, 500 and 390 widths without refresh;
- timed/untimed Practice, timer, answers, flags, navigator, submission, Results and Review;
- notes/bookmark persistence, UCAT View, answer visibility, divider, filters, calculator and isolated-service safeguards;
- DM statement/single-choice renderers, QR table/percentage renderer and calculator;
- Subtest Mock submission/expiry;
- Full Mock section locking/transitions/finalisation;
- History persistence and reopening across a new browser context.

New regression coverage in this cycle also proves:

- exact active-exam band geometry and dynamic split-pane resize without refresh;
- QR remains a single canvas and VR collapses safely at the mobile breakpoint;
- final answer saves cannot be overtaken by submission;
- untimed elapsed seconds are persisted at completion;
- Category and Retry Incorrect constrain the generated attempt IDs;
- Review children remain inside their clipped surface at 640 and 390 px;
- UI and direct API duplicate Full Mock starts reuse the same active attempt.
- forced Mock-start failure displays an alert, restores the button and succeeds on retry;
- the named Question Navigator dialog traps focus, wraps in both directions, closes with Escape and restores focus to its trigger;
- the stacked finish confirmation receives initial focus and restores focus to the Navigator action when cancelled.
- the 1440 × 900 Answer Review starts at the measured 61/39 split before drag interactions;
- the Review question strip and pagination boundaries align with the retained reference pixels.
- the 1440 × 900 Attempt Details surface is 1120 px wide at x=288 and its Question/Group selector is 248 × 35 px at the measured reference position.

## CI and deployment

- Workflow: `Deploy live preview`
- Run: `51893752981`
- Build/test job: passed
- GitHub Pages deploy job: passed
- Deployed geometry verification at 1280 × 720: passed
- Deployed horizontal overflow: 0 px

The build/test and GitHub Pages deployment jobs both passed. The deployed Practice route was then verified in the in-app browser: current asset loaded, four cards rendered, the new Phase 1 AI boundary was present and document overflow was 0 px.

## Known evidence limitations

- The existing RGB comparison metrics predate responsive commit `2dcdb77` and must be regenerated with matching data state.
- Official per-question timing, scaled marks, percentiles and cohort analytics are unavailable to isolated Phase 1 fixtures.
- Question-interface keyboard shortcuts and all live renderer variants remain under active reference inspection.
