# Skill Trainers checkpoint

## Leaderboard and outstanding comparisons, 30 December 2026

The trophy on the original Syllogisms setup opens Leaderboard - ANZ. Its Points hint explains the ten-attempt mean. At 1280 × 720 the white dialog was 762px wide with a 650px content column. At 390 × 844 the content column was 310px within a 358px dialog. The heading used 24px text at weight 600. Ten 32px rows had a 48px pitch. The outlined close button measured 94 × 50. No student names, photographs or scores were retained.

The local dialog shows only the learner's average from up to ten recent completed scores for this trainer. Before ten attempts, averaging all available results is a local choice. With none, the value is N/A. Unfinished drafts do not change the mean. No ranking is assigned without a connected cohort. The live multi-user rows, other seven leaderboard screens, exact promotion criteria and locally rendered visual comparison remain open.

| Trainer | Local checks | Remaining reference checks |
| --- | --- | --- |
| Inference | Both evidence sentences, order independence, missed selections | Wrapped selection targets and results at higher levels |
| Keyword Scanning | Whole phrases, plurals, repeated hits, penalties | Partial-credit scoring, final feedback and phone selection |
| Speed Reading | Last partial frame, saved position, four questions | Advanced pacing and transition into comprehension |
| Syllogisms | Valid premises, counterexamples, skipped answers | Higher levels, diagram interaction and rank eligibility |
| Venn Diagram | Region placement, highlighted sets, distinct answers | Advanced overlaps, calculator and feedback on phones |
| Arithmetic | Integer equations, zero, skips and restored inputs | Mistype handling, auto-advance and score breakdown |
| Graph Table | Relevant cells, ratios, step clocks and overtime | Scoring after a missed first step and advanced chart layouts |
| Numeric Keypad | Operator mapping, errors, corrections, key counts | Decimal input, keyboard focus and post-round accuracy |

For each row retain separate checks of setup, active, paused and completed states, narrow and desktop widths, reload and review. Use only approved existing reference states. Re-run the current browser cases before upgrading any parity status.

## Level progression and recovery, 30 December 2026

The progression guide has seven named levels from Beginner to Legend. The visible controls use levels 1–7. Legacy drafts keep their original generator difficulty and seed so previously saved answers remain meaningful. The independent practice rubric still uses 80% within the target for automatic promotion.

Tested the real React setup, paused state and storage failure notice on all eight routes. Rendered active exercises, feedback and restored results for each of the 168 combinations of trainer, level and time allowance. Independent checks covered three seeds per combination. A malformed record now leaves work in memory while preserving the original bytes. The trainer exit flow provides recovery if the last save fails.

New browser checks cover reloading a chosen level, recovering from a full store and leaving without overwriting an unreadable save. They require a host with a working local server. No new official attempt was used in this pass.

## Performance Graph and saved attempts, 30 December 2026

Read-only checks covered the eight setup screens, the empty Arithmetic graph and an existing Syllogisms graph. No new reference exercise or mock was started. After the Start button becomes available, Keyword Scanning and Numeric Keypad use attempts. The other six use total questions. Earlier loading labels can be misleading.

At 1280 × 720 the graph heading begins at (323, 64). The 634px content area has three cards in a four-column grid. The 182 × 46 range selector begins at (775, 274). The vertical scale spans 0–250, with the dashed objective near 160 and a single point centred. At 390 × 844 the 310px content area begins at x40 and the three cards stack. The range defaults to the last 10 attempts, offers 20 and resets to 10 after closing. The ANZ leaderboard needs an account service.

The local progress dialog uses these controls and retains access to all previous reviews below the graph. Reopening a result uses its position in saved history, even with tied or non-monotonic clock readings. Loading excludes repeat round identities, completed drafts and point totals inconsistent with recorded accuracy and elapsed time. A tab rechecks stored progress before writing a checkpoint. This guards against delayed storage events, though simultaneous writes across processes are not transactional. Seven visible stages map to ten original generator difficulties to keep previously saved exercises reproducible.

TypeScript, lint, the production static build and the offline build passed. All 74 trainer and calculator checks passed. A separate in-memory simulation graded, saved, attempted a stale overwrite and reopened 240 synthetic rounds across all eight trainers, ten saved difficulties and three time allowances. The full unit and import run passed 296 of 304 checks. Seven supervisor checks and one local bind failed on this host. Browser discovery listed 25 trainer tests. The host denied localhost binding and the browser did not permit local file navigation. Verify interactive graph switching, narrow layout, keyboard focus, history replay and cross-tab recovery in a browser before claiming visual parity.

## Earlier local checks

29 December 2026 · Local implementation verified in the browser · Reference parity partial

## Reference observations

Inspected the signed-in catalogue, all eight setups, instructions and active exercises. Completed one Syllogisms round to observe results, which recorded an attempt in the reference account. No official mock was started. The table describes the initial format. Local exercises and worked answers are independently generated.

| Trainer | Observed task | Initial timing |
| --- | --- | --- |
| Inference | Select two pieces of evidence for each of three conclusions | 4 min 30 s |
| Keyword Scanning | Find words and phrases throughout a passage | 30 s |
| Speed Reading | Follow moving groups of words, then answer four questions | Elapsed time during comprehension |
| Syllogisms | Evaluate three Yes or No statements against premises | 2 min |
| Venn Diagram | Read overlapping sets and answer three questions | 90 s |
| Arithmetic | Enter ten answers with automatic advance | 50 s |
| Graph Table | Identify relevant data, then calculate and select an answer | 30 s per step |
| Numeric Keypad | Enter a sequence on the calculator with live accuracy | 17 s |

At 1280 × 720 the reference catalogue starts at x312 with two 448px columns and a 16px gap. Setup places the heading at y112, statistics at y248 and the exercise at y358. Active exercises move up as statistics collapse. The board is 912px wide with a two-to-one split where applicable. The local layout was adjusted against these measurements. Phone layouts stack content and keep controls accessible.

## Local behaviour and evidence

Each exercise supports level and time settings, keyboard or pointer input, pause, save on exit, resume, restart confirmation, new rounds, review and reopening a previous result. The browser stores each trainer separately. The local rubric awards up to 250 points. Automatic progression requires at least 80% accuracy within the target. The original ten levels have since been mapped to seven visible stages. The thresholds are local practice decisions pending comparison with later reference levels.

In the local static preview all eight exercises reached results. Saved results reopened after reload. A second round in each verified pause, reload, resume, restart, discard and return to setup without losing the earlier result. Each setup and its progress dialog fit a 390 × 844 viewport without horizontal page overflow. Checked navigation back through Practice, Subtest Mocks, Full Mocks, History and Skill Trainers.

Unit coverage includes reproducible generation, reasoning checks, diagram regions, calculator input, reading frames, timing, points, levels, invalid storage and duplicate completion. Browser cases live in tests/e2e/trainer-session.spec.ts and tests/e2e/trainer-exercises.spec.ts. Test discovery succeeded. The full browser runner needs permission to bind its loopback test servers.

## Remaining checks

At phone width the Graph Table timer was observed counting additional seconds and resetting on the next step. The checked ratio and frozen time survived pause, reload and resume, and the subsequent question started with a fresh target. Wrapped inference selections are tested against a visible line of the sentence because the centre of its enclosing rectangle can be over adjacent text.

Compare the other seven result layouts and higher levels, verify official timing and scoring behaviour, and exercise every phone breakpoint. Verify connected account persistence and any cross-user ranking with a supported backend. Keep reference material and account records out of version control.
