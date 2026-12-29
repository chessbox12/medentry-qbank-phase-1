# Remaining-sidebar workstream

Updated: 27 Dec 2026

## Observed reference navigation

The authorised signed-in shell accessibility tree exposed these direct links:

| Label | Reference route | Evidence status |
| --- | --- | --- |
| Calendar | `/ucat/calendar` | initial month shell observed through the authorised accessibility surface; visual geometry unverified |
| Chat with Mai | `/ucat/chatbot` | route observed; page body unverified |
| Learn | `/ucat/learn` | route observed; page body unverified |
| Skill Trainers | `/ucat/skill-trainers` | route observed; page body unverified |
| Community | `/community` | route observed; page body unverified |
| Analytics Performance | `/ucat/analytics/performance` | read-only shell and control labels observed at 67% zoom; personal analytics omitted |
| Analytics Errors | `/ucat/analytics/error-log` | nested route observed; page body unverified |

Live Teaching, Interviews and University Admissions were exposed as expandable buttons rather than direct links. Analytics was later expanded safely and is documented below; only its Performance body was inspected. Other destinations and page states remain unverified and are not invented locally.

## Calendar reference and local functional boundary

The authorised Calendar route exposed a level-one Calendar heading, previous/next month controls, a disabled Today control while showing the current month, selected Month/unselected Week toggles, a semantic Sun–Sat table with six rows, and a Resources heading with type-filter and search controls. No event text was exposed in the initial cells. CSS viewport, DPR, visual geometry, typography and colours remain unverified because the native screenshot stayed stale on Practice and was rejected.

The local Calendar now implements only this high-confidence shell:

- a semantic six-row, seven-column month table with adjacent-month dates and an `aria-current` marker for today;
- functional previous/next month navigation and a Today return that is disabled while the current month is shown;
- Month/Week pressed-state controls; Month renders the evidenced grid, while Week shows a truthful unverified-state boundary because its body was not observed;
- explicit empty/unavailable personal-event state with no create, move or edit action;
- Resources heading plus disabled `All Resource Types` and Search controls, followed by an unavailable-data state rather than copied connected content.

Calendar is marked `data-reference-status="functional-partial"`. Its functional shell is covered locally, but visual status remains **unverified** and no account-specific events/resources are reproduced.

## Other local implementation boundaries

`src/pages/SidebarPages.tsx` retains deep-linkable boundary pages for Chat with Mai, Learn, Skill Trainers and Community. Each is explicitly marked `data-reference-status="unverified"`, describes the local service/data boundary and offers a working return to Practice. It does not reproduce chat responses, lessons, trainers or community data.

`tests/e2e/sidebar.spec.ts` now contains four workflows covering the remaining boundary routes, Calendar's initial semantics, month/Today/Month/Week state changes, empty data boundaries, six-row integrity, resize-without-refresh behavior at 1024/768/390 and keyboard focus. The worker ran TypeScript and focused ESLint successfully; Playwright execution remains owned by the integrator.

## Integration state and next evidence

The five routes, stylesheet and evidenced shell links are already wired by the integrator. Live Teaching, Analytics, Interviews and University Admissions remain unavailable buttons because direct destinations were not observed.

1. Execute `tests/e2e/sidebar.spec.ts` in the integrator browser environment and return failures to the bug queue.
2. Obtain a stable Calendar-specific screenshot at an exact CSS viewport/DPR/zoom before adjusting visual geometry.
3. Inspect Week layout, month transitions, resource filter/search and scheduling semantics without creating or moving an event; keep them unverified until then.
4. Inspect other sidebar bodies at matching viewports before replacing their honest boundaries.

## Learn and Skill Trainers authorised evidence continuation

The existing signed-in Chrome session was inspected read-only at **67% browser zoom**. The native full-window evidence capture was **2786 × 2048 pixels**; the automation surface did not expose a reliable CSS viewport or DPR, so neither is inferred from that image. Exact routes and accessibility trees were recorded without opening a lesson/trainer, sending data, changing an account field or consuming an attempt.

### Learn — observed

- Route: `/ucat/learn`.
- Page heading: `Learn`.
- Desktop capture: white catalogue surface within the signed-in shell, three equal card columns, with the last row containing two cards.
- Accessibility order and visible labels:
  1. `Introduction` — `Learning Curriculum Introduction Video` — `2 minutes`.
  2. `Module 1` — `Introduction & How to Prepare` — `5 hours, 51 mins` — target `/ucat/learn/module/57`.
  3. `Module 2` — `Essential Strategies` — `4 hours, 25 mins` — target `/ucat/learn/module/58`.
  4. `Module 3` — `Verbal Reasoning` — `9 hours, 24 mins` — target `/ucat/learn/module/59`.
  5. `Module 4` — `Decision Making` — `13 hours, 24 mins` — target `/ucat/learn/module/60`.
  6. `Module 5` — `Quantitative Reasoning` — `14 hours, 52 mins` — target `/ucat/learn/module/61`.
  7. `Module 6` — `Situational Judgement` — `6 hours, 52 mins` — target `/ucat/learn/module/63`.
  8. `Module 7` — `The Lead Up & Test Day` — `2 hours, 41 mins` — target `/ucat/learn/module/64`.
- The signed-in reference exposed `0%` progress for this account. That value is personal/account state and is **not copied locally**.
- Module bodies, video launch, hover/focus behavior and responsive reference layouts remain unverified because no card was opened or activated.

### Skill Trainers — observed

- Route: `/ucat/skill-trainers`.
- Page heading: `Skill Trainers`.
- Desktop capture: two equal card columns in the signed-in shell.
- Eight card links were exposed in this order: Inference Trainer, Keyword Scanning Trainer, Speed Reading Trainer, Syllogisms Trainer, Venn Diagram Trainer, Arithmetic Trainer, Graph / Table Trainer and Numeric Keypad Trainer.
- Sections and descriptions were exposed for each card and are reproduced verbatim as short interface labels/descriptions in the local shell. The reference displayed `Level: N/A`; account level is **not copied locally**.
- Observed targets were `/ucat/skill-trainers/inference-trainer`, `/keyword-scanning-trainer`, `/speed-reading-trainer`, `/syllogisms-trainer`, `/venn-diagram-trainer`, `/arithmetic-trainer`, `/graph-table-trainer` and `/numeric-keypad-trainer` under the same base route.
- Trainer launch/body, timing, scoring, saved level/progress, keyboard/hover states and responsive reference layouts remain unverified. No trainer link was activated.

## Local continuation

- Replaced the generic Learn and Skill Trainers boundaries with catalogue-only shells using the observed headings, order, labels, durations, sections and descriptions.
- Progress, account level, lesson content and trainer sessions remain explicit truthful unavailable states. Catalogue cards are intentionally non-launching until the nested destinations are inspected; no connected service or user data is fabricated.
- Added focused assertions for all eight Learn cards and all eight Skill Trainer cards, plus no-refresh reflow/overflow checks at 1440, 1024, 768 and 390 CSS pixels. These tests are local functional/responsive evidence only and do not promote visual parity.
- Added client-router transition coverage between Learn and Skill Trainers at the same four widths. The page is loaded once and each transition preserves the browser navigation-entry count, proving the local route changes do not refresh the document.
- Combined local execution with independent QA passed all 14 workflows in 10.1 seconds using isolated trace-off artifacts: 8 Sidebar workflows plus 6 QA workflows. This verifies the local shell and responsive behavior only; missing same-state reference captures remain unchanged.

## Analytics authorised evidence continuation

The authorised session was inspected read-only at the same **67% Chrome zoom** and native **2786 × 2048 px** full-window capture. CSS viewport and DPR remain unavailable/unclaimed. No export, Mai request, chart control, subtest card, Errors page or drill-down was activated, and no personal value is copied into this report or the local application.

- Expanding the signed-in `Analytics` sidebar button exposed two links: `Performance` → `/ucat/analytics/performance` and `Errors` → `/ucat/analytics/error-log`.
- The Performance route exposed the level-two heading `Performance`, an `EXPORT RESULTS` popup control and a Mai recommendation card with `ASK MAI`.
- `Performance Over Time` exposed selected `Overall` plus `VR`, `DM`, `QR`, `SJ`; the summary labels `Questions`, `Active Days`, `Overall Accuracy`; range buttons `7 D`, `30 D`, `90 D`, `1 Y`; and chart legend labels `Accuracy %`, `Correct Answers`, `Incorrect Answers`.
- `Mock Performance` exposed a `Scaled Score` popup, selected `Full Mocks` and tabs `Verbal Reasoning`, `Decision Making`, `Quantitative Reasoning`, `Situational Judgement`.
- `Performance by Question Type` and `Timing by Question Type` each exposed `Most recent 50% of attempts`, `My Performance`, `Average`, and the four full subtest names.
- All numbers, chart series, timing values and account-derived states were treated as personal and deliberately omitted. Export contents, Mai behavior, alternate tab/chart bodies, dropdown options, Errors content and responsive reference layout remain unverified.

Local continuation:

- Added a catalogue/shell-only Analytics Performance surface with the observed headings, tab labels, range labels, section names and safe local selected-state changes.
- Export, Mai and connected dropdown controls are disabled. Every metric, chart and question-type card states `Unavailable locally`; no personal values are embedded.
- Added two focused workflows covering labels/safe tab changes and no-refresh 1440/1024/768/390 reflow. They are authored/listed only and do not advance visual parity.
- At this checkpoint, shared Performance wiring was still required and Errors had not yet been inspected. The completed Errors continuation and current wiring needs are documented below.

## Analytics Errors authorised evidence continuation

The nested Errors destination was inspected read-only at `/ucat/analytics/error-log` in the same authorised Chrome session at **67% zoom**. Native full-window captures were **2786 × 2048 px**; CSS viewport and DPR remain unavailable and are not inferred. No advice link, review link, custom-reason control, table row, chart drill-down or account mutation was activated. The two top filters were opened only to read their option labels, then closed without changing the selected reference state.

Observed non-personal structure:

- Level-two heading `Errors`.
- Section filter selected `Verbal Reasoning`, with options `Verbal Reasoning`, `Decision Making`, `Quantitative Reasoning` and `Situational Judgement`.
- Time filter selected `All Time`, with presets `All Time`, `Last 7 Days`, `Last 30 Days` and `Last 12 Months`. The open menu also contained a calendar picker; its date-selection behavior was not exercised and remains unverified.
- A pale-yellow informational notice explaining that selecting error reasons during question review enables more meaningful feedback. Its account-derived count was deliberately omitted.
- `Statistics` followed by a bordered five-column table: `Reason`, `Questions`, `Frequency`, `Favourites`, `Actions`. Eight generic reason labels were exposed: `Didn't read fast enough`, `Didn't understand vocabulary`, `Fell for a wrong answer trap`, `Made a logical reasoning error`, `Misread the question stem`, `Ran out of time`, `Used prior knowledge`, `Not specified`.
- Seven rows exposed `ADVICE ON HOW TO FIX?`; the final row exposed `REVIEW`. `Add Custom Reason` appeared below the table. These connected actions were not activated.
- `Errors per Question Type` followed by a wide bordered empty panel with `No Error log data available` and explanatory text.
- `Errors Over Time` followed by a reason popup and a large empty chart region showing `No data available`. The reason's account count and all graph values were omitted.

Local continuation:

- Added an evidence-bounded Errors shell using the observed headings, filter presets, reason catalogue, table columns and panel order.
- Section, time-period and error-reason selections change safe local state only. The calendar picker is not invented.
- Every Questions/Frequency/Favourites cell says `Unavailable locally`; advice, review and custom-reason controls are disabled; question-type and timeline panels contain explicit unavailable states.
- Added two focused workflows for catalogue/disabled-action assertions, safe filter changes and no-refresh 1440/1024/768/390 reflow. They are authored/listed only and do not establish visual parity.
- Shared wiring required: add `/ucat/analytics/error-log` → `<SidebarPage page="analytics-errors" />` and expose both `Performance` and `Errors` as nested Analytics navigation links. Analytics should remain active on both routes.

## Live Teaching authorised evidence continuation

The signed-in `Live Teaching` sidebar group was expanded in the authorised Chrome session at **67% zoom**. Four nested routes were observed without opening a class, media item, exam, purchase or booking action:

- `Dr. Ray's Workshop` → `/teaching/workshop/bookings`
- `Classes` → `/teaching/classes/bookings`
- `Simulated Exam` → `/teaching/simulated-exam`
- `UCAT Tutoring` → `/tutoring`

Only the Workshop and Classes catalogue shells were inspected. Simulated Exam and UCAT Tutoring bodies remain unverified and are not implemented.

### Classes — observed

- Route `/teaching/classes/bookings`, heading `Classes`.
- Tabs `Bookings` and `Classes Recordings`; the latter targets `/teaching/classes/weekly-classes`.
- The Bookings view showed a large centered account-specific booking state. Its user entitlement/schedule state is deliberately not reproduced; the local shell uses an explicit unavailable boundary.
- Two bordered, full-width offering rows were visible below the boundary: `Weekly UCAT Preparation Classes` with `Progressively improve your skills during 10 weeks of regular group UCAT classes.`, and `Intensive UCAT Preparation Classes` with `These longer group sessions pack the entire MedEntry curriculum into four intensive classes.`
- Each offering exposed `Learn More` and `ENROL`; neither was activated and both remain disabled locally.
- The Classes Recordings route displayed the same heading/tabs plus a centered `This area is unavailable` entitlement boundary. No recording was opened or played.

### Dr. Ray's Workshop — observed

- Route `/teaching/workshop/bookings`, heading `Dr. Ray's Workshop`.
- Tabs `Bookings` and `Workshop Resources`; the latter targets `/teaching/workshop/resources`.
- The Bookings view showed a large centered account-specific booking boundary followed by one offering row: `Dr Ray's 2 Day UCAT Workshop` and `Study smarter, not harder! Boost your UCAT score with this workshop run by leading UCAT expert, Dr Ray.`
- `Learn More` and `ENROL` were visible but not activated; both remain disabled locally.
- Workshop Resources displayed the same heading/tabs plus a centered `This area is unavailable` entitlement boundary. No resource was opened.

Local continuation:

- Added four evidence-bounded page states for Classes Bookings, Classes Recordings, Workshop Bookings and Workshop Resources.
- Catalogue labels/descriptions and tab routes are reproduced; personal bookings, schedules, entitlement state, recordings and resources are truthful unavailable states.
- No booking, enrolment, external Learn More, class join or media control is actionable.
- Added four focused workflows covering both catalogues, unavailable resource states and no-refresh 1440/1024/768/390 reflow. Tests were listed only and do not establish visual parity.
- Shared wiring required: register the four observed local routes and change `Live Teaching` to an expandable shell group with nested links. Keep Simulated Exam and UCAT Tutoring non-navigable until their bodies are separately inspected.

## Interviews authorised evidence continuation

The signed-in `Interviews` sidebar group, marked `Free Trial`, was expanded read-only in the authorised Chrome session at **67% zoom**. Five non-personal destinations were exposed:

- `Home` → `/interviews`
- `Curriculum` → `/interviews/interview-curriculum`
- `Interview Practice Bank` → `/interviews/interview-practice-bank`
- `Live Teaching` → `/interviews/live-events`
- `Interview Tutoring` → `/interviews/interview-tutoring`

The Home route was opened without starting a trial or submitting data. It produced a blank content surface after navigation and reload in the available authorised window, with no reliable heading, tab, catalogue or progress content exposed. The blank state is recorded as an access/evidence limitation, not interpreted as a complete reference page. No child destination, session, video, practice item or tutoring flow was opened.

Local continuation:

- Added an evidence-bounded Interviews shell at `/interviews` containing only the observed `Free Trial` section identity and five destination labels.
- The five entries are non-interactive catalogue cards. They disclose that connected destinations are unavailable locally; no child-route behavior, trial entitlement, curriculum, session, video or personal progress is fabricated.
- Added two focused workflows covering the destination labels, absence of start/play/submit controls and no-refresh 1440/1024/768/390 reflow. They were listed only and do not establish visual parity.
- Shared wiring required: register `/interviews` → `<SidebarPage page="interviews" />`; change the shell's Interviews item to an expandable group; make only `Home` navigable locally and leave Curriculum, Interview Practice Bank, Live Teaching and Interview Tutoring unavailable until their bodies can be inspected successfully.
