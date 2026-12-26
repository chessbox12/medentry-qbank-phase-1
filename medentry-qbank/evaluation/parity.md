# Phase 1 QBank parity matrix

Status vocabulary: **matched** = observed and tested; **partial** = working Phase 1 equivalent with a documented data/analytics difference; **unverified** = implemented from supplied evidence but not observed live in the same state; **blocked** = requires Phase 2 data or a proprietary service.

Reference was inspected through the approved profile without starting or changing a real attempt. Practice layout measurements were captured at 1920 × 1080, 1440 × 900, 1280 × 800, 1024 × 768, 900 × 700, 800 × 700, 769/768/767 × 700, 640 × 700, 500 × 700 and 390 × 700. The local resize-without-refresh regression covers the corresponding desktop, breakpoint and small-window states. Personal account details were masked in retained images.

| Screen/state | Action | Observed reference outcome | Local route/test | Status |
| --- | --- | --- | --- | --- |
| Signed-in shell | Open QBank Practice | 56 px header, 256 px sidebar, UCAT ANZ grouping, QBank expanded | `/ucat/qbank/practice/subtest`; shell E2E | matched |
| Sidebar order | Read top to bottom | Calendar → Chat with Mai → Live Teaching → Learn → QBank → Analytics → Skill Trainers → Interviews → University Admissions → Community | Shell assertions for every label | matched |
| Sidebar selected state | Move among four QBank routes | Red text and right-edge red indicator | Route navigation E2E | matched |
| Sidebar collapse | Press round chevron | Sidebar contracts while content remains usable | Manual browser pass | matched |
| Non-QBank destinations | Observe chrome | Icons, labels, chevrons and Free Trial badge | Static shell controls | matched |
| Practice: Subtest | Open Practice | Four 256 × 158 progress cards wrap 4/3/2/1 across the measured desktop widths; 256/160 px setup rail, prior-attempt link and optional unfinished banner | Dynamic nine-viewport Practice E2E and [comparison](diffs/practice-side-by-side.png) | matched |
| Practice: Category | Select a subtest | Rail advances; All and category cards move directly to Time | Practice and DM/QR E2E | matched |
| Practice: Time | Choose a category | Compact timed/untimed tabs; four-column 4–44 VR timing grid; untimed unit-count form | Exact grid/height assertions, timed 8 VR and untimed 4 QR E2E; settled screenshots | matched |
| Practice transitions | Move between setup steps and timing modes | Main content fades in; the start action follows the mode content | 300/280 ms opacity transitions with reduced-motion fallback | matched |
| Practice unfinished banner | Leave an active local attempt | Count, responsive inline/stacked placement, Continue and Clear with confirmation | 1000 px layout/Continue E2E; delete API guarded | matched |
| Active VR question | Start eight VR questions | Blue fixed header/footer, split independent panes, controls and timer | Eight-question Practice E2E | matched |
| VR passage grouping | Jump from question 1 to 5 | Passage changes at question 5 | Practice E2E assertion | matched |
| Answer/flag persistence | Answer, flag, Next, reload, Previous | Exact position, response, flag and absolute timer recover | Practice E2E | matched |
| Calculator | Open during QR | Floating usable arithmetic calculator | QR E2E verifies 44 − 31 = 13 | matched |
| DM five-statement renderer | Change two row responses | Per-row Yes/No, correction and partial completion | Two fixture categories; rapid-change regression E2E | matched |
| DM single choice | Navigate to logic item | Standard selection persists on return | DM E2E | matched |
| QR tables and percentages | Open table then percentage item | Unclipped table, scrollable content and literal percentage | QR E2E | matched |
| SJT scale | Enter full-mock SJT | Scenario plus appropriateness/importance scale | Full Mock E2E | matched |
| Navigator | Press Navigator | Current/answered/incomplete/flagged grid and review filters | Practice/DM E2E | matched |
| End Review confirmation | End with blanks | Exact incomplete count; Cancel returns to same navigator state | Practice E2E | matched |
| Submission isolation | Submit attempt | Answer key only appears after server finalisation | API/client boundary plus Practice E2E | matched |
| Timer expiry | Force a deadline into the past | Exactly one result is finalised | Subtest E2E expiry hook | matched |
| Untimed elapsed mode | Start untimed QR | Elapsed timer with periodic persistence | QR E2E | matched |
| Practice results | Submit | Attempt Details, grade, timing chart, performance and actions | Practice E2E and local evidence | matched |
| Attempt Details | Review live completion | Date, time, subtest, grade, chart and performance bars | `/results/:id`; outcome chart/details E2E and [comparison](diffs/attempt-details-side-by-side.png) | partial |
| Result grouping | Switch Question / Group by Unit | Per-question chart changes to unit summaries | Result grouping E2E | matched |
| Per-question timing | Inspect timing chart and review metadata | Live product reports measured question timing | Honest unavailable state; actual outcome states shown instead of fabricated timing | blocked |
| Answer review shell | Review Questions | Complete compact navigation rail, header controls, 61/39 split panes, draggable divider and pagination | `/review/:id/:question`; rail-count/interaction E2E and [comparison](diffs/answer-review-side-by-side.png) | partial |
| Answer review content | Review unanswered/correct item | Selected answer, Correct Answer badge, feedback, explanation, polls | Practice E2E | matched |
| DM review explanations | Review five-statement item | Five independently aligned explanations including last below fold | DM E2E checks fifth explanation | matched |
| Review notes/bookmark | Add note/bookmark and reload | Metadata survives without mutating submitted answers | Reload persistence E2E | matched |
| Review controls | Use filters, calculator, Report and Ask Mai | Filters change pagination; calculator opens; external services open their flows | Filter/calculator E2E; isolated-service dialogs explicitly send nothing | partial |
| Cohort analytics | Read poll/cohort values | Live product shows proprietary percentages and averages | Honest unavailable state for fixture averages; fixture-only polls labelled by context | blocked |
| Official scaled marks | Read mock analytics | Live product shows proprietary scaled-score views | Explicit unavailable copy; no fabricated score | blocked |
| Subtest Mocks catalogue | Open route | Subtest rail, observed 10/6/9/6 counts, performance panel, filters and catalog cards | `/ucat/qbank/subtest-mocks`; current 1440 px local evidence plus [earlier comparison](diffs/subtest-mocks-side-by-side.png) | partial |
| Mock help and analytics controls | Open help; change metric and section | Help dialog and selected performance view change | Interaction E2E; unavailable proprietary data is labelled | partial |
| Subtest manual submission | Start from own route and submit | Identity retained through results/History | Subtest E2E | matched |
| Subtest expiry | Expire a second attempt | One reopenable result with same mock identity | Subtest E2E | matched |
| Official subtest definitions | Compare live catalogue | Live account exposes multiple official mocks | Complete observed shell catalogue; official starts disabled, one labelled rehearsal per section remains functional | blocked |
| Full Mocks catalogue | Open route | Performance tabs, two-part chart/launch panel, filters, diagnostic, 25 numbered mocks and four Official VUE Practice Test rows | `/ucat/qbank/full-exam-mocks`; row-count/action E2E and current local evidence | partial |
| Missing official data | Read catalogue | Official definitions exist live | Observed official shells are visible but disabled; rehearsal is explicitly separate | matched |
| Full Mock parent attempt | Start rehearsal | One attempt holds ordered VR → DM → QR → SJT | Full Mock E2E | matched |
| Section handoff | End VR/DM/QR | Section locks and transition names next section | Full Mock E2E | matched |
| Transition recovery | Refresh transition | Locked section stays locked; transition persists | Full Mock E2E | matched |
| Final full submission | Finish SJT | One result with per-section breakdown | Full Mock E2E | matched |
| Double submission | POST finalisation twice | Same immutable submission timestamp/result | Full Mock E2E API assertion | matched |
| Official full-mock timings/breaks | Compare against real definitions | Requires verified official definitions | Rehearsal timings are explicitly local fixtures | blocked |
| History list | Open History | Activity tabs, attempts/questions view, cards and right filter rail | `/ucat/qbank/history`; manual and E2E | matched |
| History persistence | Open in a new browser context | Practice, Subtest and Full results reopen | History E2E | matched |
| History retry | Retry completed non-full attempt | New attempt; old result stays immutable | API + manual pass | matched |
| History Questions view | Switch to Questions; filter by date; reopen a row | Question outcomes appear and reopen the exact review question | History E2E | matched |
| Empty History/filter state | Choose unmatched filter | Honest empty state | Component/manual path | matched |
| Back/direct link/refresh | Navigate routes and attempt URLs | State and selected navigation survive | BrowserRouter + E2E reload/direct routes | matched |
| Responsive desktop shell | Resize through 1920, 1440, 1280, 1024 and 800 widths without refresh | Content remains fluid with 32 px workspace gutters; sidebar stays 256 px; setup rail changes from 256 to 160 px below 1024 | Exact page/card geometry and zero-overflow E2E | matched |
| 768 px shell breakpoint | Resize from 769 to 768 px without refresh | Sidebar disappears, workspace becomes 16 px, setup rail becomes a horizontal step row and cards reflow to two columns | Exact breakpoint E2E | matched |
| 640/500/390 px small windows | Continue resizing without refresh | Two 256 px cards fit at 640; below 640 cards fill the inner content width; all QBank routes avoid document-level clipping | Dynamic geometry, navigation and overflow E2E plus screenshot | matched |

## Visual comparison notes

Equal-width 1440 px baseline comparisons are in `evaluation/diffs/`. Practice and mock metrics predate the latest catalog-density corrections and remain reproducible historical baselines. Attempt Details and Answer Review were regenerated on 26 Dec 2026 from the current implementation at matching 1440 × 900 states:

| State | Mean absolute RGB difference | Pixels sampled above 20-level difference |
| --- | ---: | ---: |
| Practice | 4.21 | 5.84% |
| Subtest Mocks | 3.88 | 5.58% |
| Full Mocks | 7.59 | 8.34% |
| Attempt Details | 6.43 | 11.39% |
| Answer review | 15.90 | 12.17% |

The current local screenshots reproduce the observed mock counts and catalog density; official cards stay disabled because their Phase 2 definitions are not present. Remaining mock differences are dynamic user progress, graph data, icon substitutions and the separately labelled rehearsal. Attempt Details matches the 288/1120 px desktop surface and the 248 × 35 px view selector; its chart remains an honest fixture-outcome view because official per-question timing is unavailable. The regenerated Answer Review matches the reference workspace, strip, content, divider and footer boundaries at the sampled pixels; its residual difference is dominated by intentionally synthetic fixture text, question count, avatar and answer length. Metrics mask the account-specific top-right identity region in both images and no content regions.

## Verification summary

- Browser E2E: **10 passed, 0 failed**.
- Static GitHub Pages E2E: **1 passed, 0 failed**.
- Unit scoring: **2 passed, 0 failed**.
- TypeScript: passed.
- ESLint: passed.
- Production build: passed.
- Full `npm run test:all`: passed on 26 Dec 2026.
- Dependency audit: 0 known vulnerabilities.
- Existing question databases: **not opened, imported, transformed or modified**.
