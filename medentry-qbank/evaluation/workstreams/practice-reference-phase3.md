# Practice reference audit — phase 3

Date: 27 Dec 2026

Scope: authorised, read-only inspection of the signed-in Practice setup flow. This report intentionally excludes account values, identity, credentials, question content and screenshots. No official mock was opened and `START PRACTICE` was not invoked.

## Environment and routes

- Baseline CSS viewport: 1280 × 720.
- Device pixel ratio: 2.
- Root font size: 16 px.
- Subtest: `/ucat/qbank/practice/subtest`.
- Selecting a subtest opens `/ucat/qbank/practice/category`.
- Selecting a category opens `/ucat/qbank/practice/time`.
- The inspected VR category labels were `All Verbal Reasoning Question Types`, `Reading Comprehension` and `T/F/CT`. Category labels for the other sections were not recorded in this pass.

## Timing controls

The Time screen asks whether the attempt should be timed or untimed. It presents a two-tab `TIMED` / `UNTIMED` control; `TIMED` is selected by default.

At the 1440 × 900 CSS viewport, the tab group was x 568, y 262, width 206.820 px and height 50 px. The selected `TIMED` control was 93.250 px wide and its inner element carried the 1 px red border and 6 px radius. The first timed card began at x 568, y 376. The surrounding grid was 816 px wide with four 192 px columns and 16 px gaps.

Timed cards show an approximate duration and question count. The first card is selected by default. Each card has a 1 px border, 6 px radius and a 300 ms visual transition. The exact observed arrays were:

| Section | Questions | Duration |
| --- | ---: | --- |
| VR | 4 | 2 mins, 0 seconds |
| VR | 8 | 4 mins, 0 seconds |
| VR | 12 | 6 mins, 0 seconds |
| VR | 16 | 8 mins, 0 seconds |
| VR | 20 | 10 mins, 0 seconds |
| VR | 24 | 12 mins, 0 seconds |
| VR | 28 | 14 mins, 0 seconds |
| VR | 32 | 16 mins, 0 seconds |
| VR | 36 | 18 mins, 0 seconds |
| VR | 40 | 20 mins, 0 seconds |
| VR | 44 | 22 mins, 0 seconds |
| DM | 5 | 5 mins, 17 seconds |
| DM | 10 | 10 mins, 34 seconds |
| DM | 15 | 15 mins, 51 seconds |
| DM | 20 | 21 mins, 9 seconds |
| DM | 25 | 26 mins, 26 seconds |
| DM | 30 | 31 mins, 43 seconds |
| DM | 35 | 37 mins, 0 seconds |
| QR | 4 | 2 mins, 53 seconds |
| QR | 8 | 5 mins, 47 seconds |
| QR | 12 | 8 mins, 40 seconds |
| QR | 16 | 11 mins, 33 seconds |
| QR | 20 | 14 mins, 27 seconds |
| QR | 24 | 17 mins, 20 seconds |
| QR | 28 | 20 mins, 13 seconds |
| QR | 32 | 23 mins, 7 seconds |
| QR | 36 | 26 mins, 0 seconds |
| SJT | 5 | 1 min, 53 seconds |
| SJT | 10 | 3 mins, 46 seconds |
| SJT | 15 | 5 mins, 39 seconds |
| SJT | 20 | 7 mins, 32 seconds |
| SJT | 25 | 9 mins, 25 seconds |
| SJT | 30 | 11 mins, 18 seconds |
| SJT | 35 | 13 mins, 11 seconds |

The Untimed tab exposes:

- a recommendation to use timed practice for live-UCAT simulation and more accurate feedback;
- the heading `How many questions / units would you like to practice?`;
- a `Number of units` spinbutton;
- a derived question count beneath the input; and
- `START PRACTICE`.

For the inspected VR state, the default was one unit and four questions. The Start action and resulting official question state were deliberately not invoked.

### Exact 1280 × 720 timed and untimed geometry

A second no-refresh measurement was taken at a 1280 × 720 CSS viewport and device-pixel ratio 1. The signed-in sidebar was 256 px wide and the Practice content began at x 568 px. This pass measured both modes in the same selected VR state and compared them with the local implementation at the identical CSS viewport.

The timed grid was x 568, y 376, width 656 and height 338 px. It used four 152 px columns with 16 px gaps. The first card was 152 × 102 px with 16 px vertical and 24 px horizontal padding. The selected card used a 1 px `rgb(242, 71, 58)` border, the observed two-layer shadow and a 300 ms cubic-bezier transition. The local boxes and styles match those measurements.

The untimed reference and local boxes also match at this viewport:

| Element | Reference and local box |
| --- | --- |
| Recommendation | x 568, y 328, 656 × 48 px |
| Question/unit heading | x 568, y 416, 656 × 24 px |
| Number-of-units label | x 568, y 456, 20 px high |
| Unit input | x 568, y 480, 160 × 50 px |
| Derived `4 Questions` text | x 568, y 534, 20 px high |
| `START PRACTICE` | x 568, y 594, 194 × 48 px |

The input uses a 1 px `rgb(160, 160, 160)` border, 12 × 16 px padding and 16/24 typography. The derived count uses 14/20 typography and the same grey. The Start control uses 12/16 typography, 16 × 24 px padding and no border. These invariants are now asserted by the browser regression. No reference screenshot was retained and `START PRACTICE` was not pressed.

### SJT untimed constraints

A separate authorised SJT untimed inspection was performed in Chrome at browser zoom 67%. It establishes control values and validation behavior only; it is not a CSS-box or viewport measurement.

- Default value: 1 unit.
- Minimum: 1 unit.
- Maximum: 7 units / 35 questions.
- Step: 1 unit.
- Unit size: 5 questions.
- Setting the value to 2 displayed 10 questions.
- A value below the minimum disabled `START PRACTICE` and exposed the observed invalid-value validation state.
- A value above the maximum disabled `START PRACTICE` and exposed the observed invalid-value validation state.
- The input was restored after inspection.
- `START PRACTICE` was never clicked.

## Responsive geometry

The same SJT Time state was resized dynamically without refreshing. Document scroll width always equalled the CSS viewport width; no horizontal document overflow was observed.

| CSS viewport | Sidebar | Main | Card grid | Columns | First card | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| 1920 × 1080 | x 0, width 256 | x 256, width 1664 | x 568, width 1296 | 5 × 246.398 px | 246.398 × 78 px | 16 px |
| 1440 × 900 | x 0, width 256 | x 256, width 1184 | x 568, width 816 | 4 × 192 px | 192 × 78 px | 16 px |
| 1280 × 800 | x 0, width 256 | x 256, width 1024 | x 568, width 656 | 4 × 152 px | 152 × 102 px | 16 px |
| 1024 × 768 | x 0, width 256 | x 256, width 768 | x 568, width 400 | 3 × 122.664 px | 122.664 × 126 px | 16 px |
| 768 × 900 | hidden | x 0, width 768 | x 40, width 688 | 2 × 336 px | 336 × 78 px | 16 px |
| 600 × 800 | hidden | x 0, width 600 | x 40, width 520 | 2 × 252 px | 252 × 78 px | 16 px |

The desktop sidebar remained 256 px wide through the 1024 px viewport and was hidden at 768 px and 600 px. Card height grows when constrained text wraps at the 1280 px and 1024 px states; the grid remains contained rather than scaling the complete interface.

### Compact setup navigation

The same live Time state established the setup-navigation breakpoint without refreshing:

- At 769 px, the desktop sidebar and vertical Practice setup rail remained visible.
- At 768 px and below, both the full sidebar and the complete numbered Practice setup rail were hidden.
- The compact content exposed a single back control naming the prior setup step (`Category` on Time and `Subtest` on Category), followed by the current page heading.
- The compact layout did not replace the desktop rail with a horizontal numbered stepper.

The local responsive regression now asserts this exact visibility change at 769/768/767 px while preserving the measured card widths and zero horizontal overflow.

## Evidence boundary

- No account-specific count, identity or progress value is retained here.
- No question or explanation content was inspected or copied.
- No screenshot was retained by this phase.
- No official Practice attempt, Subtest Mock or Full Mock was started.
- The 67%-zoom SJT untimed observation is used only for input constraints and validation; no CSS geometry is inferred from it.
- Immediate post-Start behavior remains unverified by this audit. A separate 27 Dec read-only pass of an already-existing in-progress Practice attempt established the non-destructive Navigator, Quit confirmation, final Next, prescore and End Review confirmation sequence in `evaluation/workstreams/reference-question-ui.md`; successful Quit/submit outcomes were not invoked.
