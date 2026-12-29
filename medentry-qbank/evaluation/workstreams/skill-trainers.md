# Skill Trainers checkpoint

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

Each exercise supports level and time settings, keyboard or pointer input, pause, save on exit, resume, restart confirmation, new rounds, review and reopening a previous result. The browser stores each trainer separately. The local rubric awards up to 250 points. Automatic progression requires at least 80% accuracy within the target and stops at level 10. Rank reflects local milestones. These rules are original practice decisions pending comparison with later reference levels.

In the local static preview all eight exercises reached results. Saved results reopened after reload. A second round in each verified pause, reload, resume, restart, discard and return to setup without losing the earlier result. Each setup and its progress dialog fit a 390 × 844 viewport without horizontal page overflow. Checked navigation back through Practice, Subtest Mocks, Full Mocks, History and Skill Trainers.

Unit coverage includes reproducible generation, reasoning checks, diagram regions, calculator input, reading frames, timing, points, levels, invalid storage and duplicate completion. Browser cases live in tests/e2e/trainer-session.spec.ts and tests/e2e/trainer-exercises.spec.ts. Test discovery succeeded. The full browser runner needs permission to bind its loopback test servers.

## Remaining checks

At phone width the Graph Table timer was observed counting additional seconds and resetting on the next step. The checked ratio and frozen time survived pause, reload and resume, and the subsequent question started with a fresh target. Wrapped inference selections are tested against a visible line of the sentence because the centre of its enclosing rectangle can be over adjacent text.

Compare the other seven result layouts and higher levels, verify official timing and scoring behaviour, and exercise every phone breakpoint. Verify connected account persistence and any cross-user ranking with a supported backend. Keep reference material and account records out of version control.
