# Phase 1 QBank parity matrix

Status vocabulary: **matched** = observed and tested; **partial** = working Phase 1 equivalent with a documented data/analytics difference; **unverified** = implemented from supplied evidence but not observed live in the same state; **blocked** = requires Phase 2 data or a proprietary service.

Reference was inspected at 1440 × 900 through the approved profile without starting or changing a real attempt. Personal account details were masked in retained images. Local responsive checks used 1440 × 900, 1280 × 720 and 390 × 844.

| Screen/state | Action | Observed reference outcome | Local route/test | Status |
| --- | --- | --- | --- | --- |
| Signed-in shell | Open QBank Practice | 56 px header, 256 px sidebar, UCAT ANZ grouping, QBank expanded | `/ucat/qbank/practice/subtest`; shell E2E | matched |
| Sidebar order | Read top to bottom | Calendar → Chat with Mai → Live Teaching → Learn → QBank → Analytics → Skill Trainers → Interviews → University Admissions → Community | Shell assertions for every label | matched |
| Sidebar selected state | Move among four QBank routes | Red text and right-edge red indicator | Route navigation E2E | matched |
| Sidebar collapse | Press round chevron | Sidebar contracts while content remains usable | Manual browser pass | matched |
| Non-QBank destinations | Observe chrome | Icons, labels, chevrons and Free Trial badge | Static shell controls | matched |
| Practice: Subtest | Open Practice | Four progress cards, setup rail, prior-attempt link, optional unfinished banner | Practice E2E and [comparison](diffs/practice-side-by-side.png) | matched |
| Practice: Category | Select a subtest | Rail advances; All and category cards; selection gates Continue | Practice and DM/QR E2E | matched |
| Practice: Time | Continue with categories | Timed/untimed choice and supported sizes | Timed 8 VR and untimed 4 QR E2E | matched |
| Practice unfinished banner | Leave an active local attempt | Count, Continue and Clear with confirmation | Manual browser pass; delete API guarded | matched |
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
| Attempt Details | Review live completion | Date, time, subtest, grade, chart and performance bars | `/results/:id`; manual and E2E | matched |
| Answer review shell | Review Questions | Compact rail, controls, split panes, draggable divider and pagination | `/review/:id/:question`; [comparison](diffs/answer-review-side-by-side.png) | partial |
| Answer review content | Review unanswered/correct item | Selected answer, Correct Answer badge, feedback, explanation, polls | Practice E2E | matched |
| DM review explanations | Review five-statement item | Five independently aligned explanations including last below fold | DM E2E checks fifth explanation | matched |
| Review notes/bookmark | Add note/bookmark and reload | Metadata survives without mutating submitted answers | Manual browser pass | matched |
| Cohort analytics | Read poll/cohort values | Live product shows proprietary percentages and averages | Honest unavailable state for fixture averages; fixture-only polls labelled by context | blocked |
| Official scaled marks | Read mock analytics | Live product shows proprietary scaled-score views | Explicit unavailable copy; no fabricated score | blocked |
| Subtest Mocks catalogue | Open route | Subtest rail, performance panel, filters and mock cards | `/ucat/qbank/subtest-mocks`; [comparison](diffs/subtest-mocks-side-by-side.png) | partial |
| Subtest manual submission | Start from own route and submit | Identity retained through results/History | Subtest E2E | matched |
| Subtest expiry | Expire a second attempt | One reopenable result with same mock identity | Subtest E2E | matched |
| Official subtest definitions | Compare live catalogue | Live account exposes multiple official mocks | One labelled rehearsal per section until Phase 2 | blocked |
| Full Mocks catalogue | Open route | Performance tabs, chart/launch panel, filters and mock cards | `/ucat/qbank/full-exam-mocks`; [comparison](diffs/full-mocks-side-by-side.png) | partial |
| Missing official data | Read catalogue | Official definitions exist live | Explicit Phase 2 unavailable card before start | matched |
| Full Mock parent attempt | Start rehearsal | One attempt holds ordered VR → DM → QR → SJT | Full Mock E2E | matched |
| Section handoff | End VR/DM/QR | Section locks and transition names next section | Full Mock E2E | matched |
| Transition recovery | Refresh transition | Locked section stays locked; transition persists | Full Mock E2E | matched |
| Final full submission | Finish SJT | One result with per-section breakdown | Full Mock E2E | matched |
| Double submission | POST finalisation twice | Same immutable submission timestamp/result | Full Mock E2E API assertion | matched |
| Official full-mock timings/breaks | Compare against real definitions | Requires verified official definitions | Rehearsal timings are explicitly local fixtures | blocked |
| History list | Open History | Activity tabs, attempts/questions view, cards and right filter rail | `/ucat/qbank/history`; manual and E2E | matched |
| History persistence | Open in a new browser context | Practice, Subtest and Full results reopen | History E2E | matched |
| History retry | Retry completed non-full attempt | New attempt; old result stays immutable | API + manual pass | matched |
| Empty History/filter state | Choose unmatched filter | Honest empty state | Component/manual path | matched |
| Back/direct link/refresh | Navigate routes and attempt URLs | State and selected navigation survive | BrowserRouter + E2E reload/direct routes | matched |
| 1280 × 720 desktop | Run core UI | No clipped fixed controls | Manual integrated-browser pass | matched |
| 390 × 844 mobile | Open Practice | Sidebar collapses; cards stack; horizontal clipping avoided | Mobile E2E screenshot | partial |

## Visual comparison notes

Equal-width 1440 px comparisons are in `evaluation/diffs/`. The top 900 px pixel samples measured:

| State | Mean absolute RGB difference | Pixels sampled above 20-level difference |
| --- | ---: | ---: |
| Practice | 4.21 | 5.84% |
| Subtest Mocks | 3.88 | 5.58% |
| Full Mocks | 7.59 | 8.34% |
| Answer review | 18.81 | 29.50% |

Practice/mock differences are primarily dynamic user progress, the intentionally smaller rehearsal catalogue and icon substitutions. Answer-review difference is larger because the reference uses a long authorised review item while the local screen uses synthetic fixture text and different answer length. No masks were applied to local images; the retained live top-bar identity region was masked.

## Verification summary

- Browser E2E: **7 passed, 0 failed**.
- Unit scoring: **2 passed, 0 failed**.
- TypeScript: passed.
- ESLint: passed.
- Production build: passed.
- Dependency audit: 0 known vulnerabilities.
- Existing question databases: **not opened, imported, transformed or modified**.
