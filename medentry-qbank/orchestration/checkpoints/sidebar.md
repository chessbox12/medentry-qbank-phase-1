# Remaining-sidebar checkpoint

Status: partial — Calendar, Learn, Skill Trainers, Analytics, inspected Live Teaching catalogues, Interviews access boundary and privacy-safe Community structure have evidence-bounded local shells; exact visual evidence and remaining bodies are pending

## Community structure continuation

- Inspected `/community` read-only at an authorised CSS viewport of 1280 × 720 (DPR 2). The live shell measured a 256 px sidebar, 56 px header, main x=256/width=1024, content x=312, Community heading y=112/height=28, Create Discussion x=785/y=164/191×50, and a first discussion block x=376/y=263/width=600. The right rail exposed social icons, Meme of the Month and Weekly Question.
- The live body contains user-generated posts, profile names, account-derived counts and media. None of those values, links, images or conversation text were copied into implementation, tests, reports or evidence. Posting, post/profile navigation, social links and connected media remain unavailable.
- Replaced the generic Community boundary with a structural shell using clearly generic local placeholders: four discussion rows, non-interactive visible action labels and a two-part right rail. A hidden semantic status associates every placeholder with the explicit connected-content boundary.
- At 1280 × 720 the local CSS targets the measured content, heading, create-label and first-row positions. At 1024/768/600/390 the layout reflows without claiming reference visual parity: the rail narrows, then moves below the discussion column, while all content remains contained.
- Added two Sidebar workflows covering privacy-safe content, measured 1280 geometry, zero Community-page actions/links/fields/tab stops, active navigation and five no-refresh viewport states. Chat with Mai remains the existing non-transmitting boundary; personal conversation history is not reproduced.
- Static verification is recorded below. Per the worker contract, Playwright execution remains with the integrator.

## Static catalogue accessibility correction

- Independent QA identified that the Learn, Skill Trainers and Interviews catalogue entries were represented as disabled buttons even though no local action or verified child route exists. Disabled controls are absent from sequential keyboard focus and made the page-level `aria-describedby` boundary a poor way to expose otherwise static content.
- Replaced the eight Learn cards, eight Skill Trainer cards and five Interview destination cards with non-interactive `article` elements named by their visible headings. Each article retains its association with the visible page-level local-access boundary, while all existing card classes, grid structure, padding and minimum dimensions remain unchanged.
- Removed only the native disabled-button presentation rules from these three card types. The entries now use a default cursor and cannot click, submit or navigate; no child functionality or route was added.
- Updated focused coverage to assert named article roles and accessible descriptions, readable headings/content, zero links/buttons/button roles/tab stops inside each catalogue, and repeated keyboard Tab traversal that never enters a catalogue card.
- Static verification passed: TypeScript, focused Sidebar ESLint and owned-path whitespace checks. Per the worker contract, Playwright was not run.
- This section supersedes the earlier `Catalogue control semantics continuation` and `Interviews dead-control continuation` decisions below; those disabled-control changes were subsequently rejected by independent QA.

## Catalogue control semantics continuation

- The authorised Learn and Skill Trainers catalogues expose their cards as controls, but the local evidence-bounded shells previously rendered visually similar non-semantic articles.
- Converted all eight Learn and eight Skill Trainer cards into explicitly disabled, accessibly named catalogue controls. Their observed labels, layout and local unavailable copy are unchanged; no uninspected lesson or trainer route was invented.
- Each control is associated with its page-level local-access boundary. Focusable dead controls remain absent, and CSS resets preserve the retained card proportions instead of applying native disabled opacity.
- Added focused assertions for exact control counts, disabled state and the accessible boundary association.
- Static verification: TypeScript, focused Sidebar ESLint and owned-path whitespace checks passed. Playwright execution remains with the integrator.

## Interviews dead-control continuation

- The five local Interviews destination cards looked actionable but were plain articles, while their child bodies remain uninspected and the authorised Home body exposed no reliable content.
- Converted that one catalogue surface into five explicitly disabled, accessibly named controls associated with the existing local-access boundary. The observed destination labels/routes remain as inert metadata; no trial, practice, teaching, tutoring or curriculum behavior was invented.
- Reset native button presentation so the existing two-column/one-column responsive card geometry is unchanged and disabled opacity does not create an unobserved visual state.
- Added focused assertions that every destination is disabled, boundary-associated and that no enabled action exists within the page.

## Analytics scope-feedback continuation

- Audited the Analytics Performance controls. Export, Mai, Scaled Score and question-type scope controls remain explicitly disabled because their connected outcomes were not inspected; section tabs already update a truthful local unavailable panel.
- The `7 D`/`30 D`/`90 D`/`1 Y` range control previously changed only its selected styling. It now changes the visible unavailable-state sentence to name the selected period, without creating a score, metric or chart.
- The unavailable tab panels are polite atomic live regions, so tab and range changes expose the same truthful feedback to assistive technology.
- Added focused assertions for combined section/range feedback and live-region semantics. Responsive geometry and data boundaries are unchanged.

Completed:

- Observed five direct signed-in sidebar routes: Calendar, Chat with Mai, Learn, Skill Trainers and Community.
- Recorded button-only/unverified destinations separately instead of inventing routes.
- Recorded the Calendar initial accessibility model at `/ucat/calendar`: previous/next, disabled Today, selected Month/unselected Week, six-row Sun–Sat table and Resources controls. Rejected a stale Practice screenshot and kept Calendar visual parity unverified.
- Replaced only the Calendar generic boundary with a semantic six-row month grid, functional month/Today controls, truthful unavailable Week body, empty personal-event state and unavailable resource data.
- Retained isolated, truthful boundary pages for Chat with Mai, Learn, Skill Trainers and Community.
- Expanded responsive/keyboard-focused Playwright coverage to four workflows.

Verification: TypeScript passed; focused ESLint passed. Tests authored but not executed by this worker: `tests/e2e/sidebar.spec.ts` (4 workflows), because the integrator owns Playwright/shared runtime state.

Integration state:

- The five shared routes, sidebar stylesheet and evidenced shell links are already wired.
- Live Teaching, Analytics, Interviews and University Admissions remain unavailable until direct routes/body states are observed.

Restart point: have the integrator execute the four focused sidebar workflows. Then obtain a stable Calendar screenshot with exact CSS viewport/DPR/zoom before visual changes; inspect Week/resources/scheduling without creating or editing an event. Continue inspecting the other authorised destinations before replacing their boundary pages.

## Learn / Skill Trainers continuation

- Recovered the authorised signed-in Chrome session and inspected `/ucat/learn` plus adjacent `/ucat/skill-trainers` read-only. No lesson, video or trainer was opened; no content was launched, no message or account data was changed, and no attempt was consumed.
- Captured full-window native screenshots and accessibility trees at Chrome zoom 67%. The native capture was 2786 × 2048 px; CSS viewport/DPR were unavailable and remain unclaimed.
- Learn evidence: heading plus Introduction and Modules 1–7, with exact visible titles/durations and a three-column desktop catalogue. Personal progress was exposed as 0% in the reference but is intentionally not copied.
- Skill Trainer evidence: heading plus eight ordered card links in two desktop columns, with section, title, description and account level. Level remains unavailable locally rather than copying the reference account's N/A state.
- Replaced only these two generic boundaries with observed catalogue shells. Nested content/session launches remain disabled through non-interactive cards and explicit unavailable states until their bodies are safely inspected.
- Extended `tests/e2e/sidebar.spec.ts` from four to seven workflows: exact Learn/Trainer catalogue assertions plus no-refresh grid/overflow checks at 1440, 1024, 768 and 390 px. Calendar's existing dynamic resize now includes 1440 too.
- Static verification passed: `npm run typecheck`, focused Sidebar ESLint, Playwright discovery (`7` tests), and the owned-path diff check. Playwright was not executed from this worker.

Integrator command: `npx playwright test tests/e2e/sidebar.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome`.

Remaining evidence: direct module/trainer body states and interactions; same-CSS-viewport reference screenshots; responsive reference layouts; Calendar Week/resources. Chat with Mai and Community remain truthful unverified boundaries.

## Combined Sidebar + QA execution

- Added an eighth Sidebar-owned workflow that starts on Learn once, then activates the existing client-router anchors between Learn and Skill Trainers at 1440, 1024, 768 and 390 px. At every width it verifies the destination heading/URL, unchanged browser navigation-entry count and no horizontal overflow; no lesson or trainer is activated.
- Re-ran static verification after the transition coverage: TypeScript, focused Sidebar ESLint, 14-test discovery and owned-path diff check all passed.
- Executed the requested combined browser gate with one worker, tracing disabled and a unique `/tmp` output directory to avoid the prior shared-artifact race:
  `npx playwright test tests/e2e/sidebar.spec.ts tests/e2e/qa.spec.ts --project=desktop-chrome --trace=off --reporter=line --output=<isolated-temp-dir>`
- Exact result: **14 passed in 10.1s** — all **8 Sidebar** workflows and all **6 independent QA** workflows passed; zero failures, skips or retries.

## Analytics Performance continuation

- Inspected the authorised signed-in Analytics destination read-only at Chrome zoom 67%. The native full-window capture was 2786 × 2048 px; CSS viewport and DPR were unavailable and remain unclaimed.
- Expanding Analytics exposed `Performance` at `/ucat/analytics/performance` and `Errors` at `/ucat/analytics/error-log`. Only Performance was opened. No export, Mai request, chart/card drill-down, alternate page, account mutation or attempt action was activated.
- Recorded only non-personal shell evidence: `Performance`; `EXPORT RESULTS`; the Mai recommendation card and `ASK MAI`; `Performance Over Time` with Overall/VR/DM/QR/SJ, Questions/Active Days/Overall Accuracy, 7 D/30 D/90 D/1 Y, Accuracy %/Correct Answers/Incorrect Answers; `Mock Performance` with Scaled Score and five section tabs; and the Performance/Timing by Question Type headings with their shared range/legend/four section labels.
- Deliberately omitted all numeric performance values, chart series and account-derived states from evidence, implementation and tests.
- Added a catalogue/shell-only local Performance page. Safe local tab/range selection works; export, Mai and connected dropdowns are disabled; all account analytics are explicit `Unavailable locally` states.
- Added two focused workflows for control labels/selected states and dynamic 1440/1024/768/390 reflow without refresh. Sidebar discovery now lists **10 workflows**. Per the worker-port instruction, Playwright was **not executed** for this continuation.
- Static verification passed: `npm run typecheck`, focused ESLint for SidebarPages/sidebar tests, and Playwright discovery.

Integrator wiring required before browser execution:

1. Add `/ucat/analytics/performance` → `<SidebarPage page="analytics" />` in `App.tsx`.
2. Add `Analytics: '/ucat/analytics/performance'` to the shell's observed route mapping so the evidenced sidebar destination is active.
3. Keep `/ucat/analytics/error-log` unavailable until its body is separately inspected.

Integrator browser command after wiring: `npx playwright test tests/e2e/sidebar.spec.ts --project=desktop-chrome`.

## Honest Home and header controls

- Replaced the dead desktop Home row with a client-router link and added Home to the mobile navigation.
- `/` now opens an explicit local Home boundary instead of silently redirecting to Practice. This also makes the compact Review Home link truthful without changing Review-owned code.
- Converted the decorative Help, saved-items, notification and account chrome into disabled, accessibly named controls. Their connected behaviors remain explicitly unavailable and no external service is called.
- Preserved the retained header icon/avatar geometry through zero-padding controls and kept the local avatar non-personal.
- Extended Sidebar coverage for the Home boundary, Home navigation, mobile-menu focus and the four unavailable header controls.
- Static verification passed: TypeScript, focused ESLint, diff check, production build and Playwright discovery (**22 Sidebar workflows**). Playwright execution remains with the integrator.

## Interviews continuation

- Expanded the authorised `Interviews Free Trial` group read-only at 67% zoom and recorded five nested labels/routes: Home, Curriculum, Interview Practice Bank, Live Teaching and Interview Tutoring.
- Opened only Home. The authorised route remained a blank content surface after reload, so no body heading, tab, catalogue or progress claims are made. Did not start a trial, open child content, play video, enter a session, submit data or copy progress.
- Added an evidence-bounded `/interviews` shell with the five observed destination labels as non-interactive cards and an explicit local access boundary. No trial/session/practice controls are present.
- Added two Sidebar workflows for destination/disabled-scope assertions and dynamic 1440/1024/768/390 reflow without refresh.
- Static verification passed: TypeScript, focused Sidebar ESLint, Playwright discovery (**19 Sidebar workflows**) and diff integrity. Playwright was not executed by this worker.

Shared wiring required:

1. Add `/interviews` → `<SidebarPage page="interviews" />` in `App.tsx`.
2. Change Interviews from a disabled static button to an expandable group retaining the `Free Trial` tag.
3. Make `Home` → `/interviews` navigable locally. Display Curriculum, Interview Practice Bank, Live Teaching and Interview Tutoring as unavailable nested items until their bodies are successfully inspected; do not register their body routes yet.

Integrator browser command after wiring: `npx playwright test tests/e2e/sidebar.spec.ts --project=desktop-chrome`.

## Live Teaching continuation

- Expanded the authorised signed-in Live Teaching group read-only at 67% zoom. Observed nested routes for Dr. Ray's Workshop, Classes, Simulated Exam and UCAT Tutoring.
- Inspected only Workshop Bookings/Resources and Classes Bookings/Recordings. Did not join or open a class, play media, book/cancel, enrol, purchase, launch a simulated exam or open tutoring.
- Recorded non-personal headings, tab routes, catalogue names/descriptions, row layout and unavailable resource boundaries. Account booking/schedule/entitlement states were not copied.
- Added local page IDs and catalogue shells for `/teaching/classes/bookings`, `/teaching/classes/weekly-classes`, `/teaching/workshop/bookings` and `/teaching/workshop/resources`. Connected actions are disabled and account data is explicitly unavailable.
- Added four focused Sidebar workflows for catalogue structure, disabled actions, unavailable resources and dynamic 1440/1024/768/390 reflow without refresh.
- Static verification passed: TypeScript, focused Sidebar ESLint, Playwright discovery (**17 Sidebar workflows**, including a concurrent integrator Analytics transition workflow) and diff integrity. Playwright was not executed by this worker.

Shared wiring required:

1. Add the four routes above to `App.tsx`, mapping respectively to `live-classes`, `live-class-recordings`, `live-workshop` and `live-workshop-resources`.
2. Change Live Teaching from a disabled static button to an expandable group with nested `Dr. Ray's Workshop` and `Classes` links, active across their child tab routes.
3. Keep Simulated Exam and UCAT Tutoring visible as unavailable nested items until their bodies are inspected; do not add body routes for them yet.

Integrator browser command after wiring: `npx playwright test tests/e2e/sidebar.spec.ts --project=desktop-chrome`.

## Analytics Errors continuation

- Inspected `/ucat/analytics/error-log` read-only in the authorised Chrome session at 67% zoom. Native captures were 2786 × 2048 px; CSS viewport/DPR remain unclaimed.
- Opened only the section and time filter menus to record non-personal option labels, then closed them without selecting a new live state. Did not open advice/review drill-downs, add a custom reason, interact with chart data or mutate the account.
- Recorded the Errors heading; four section options; four time presets; informational notice geometry; Statistics five-column/eight-row catalogue; Add Custom Reason; Errors per Question Type empty panel; and Errors Over Time reason control/empty chart. Account counts, percentages, favourites, response content and chart series were omitted.
- Added `analytics-errors` as an evidence-bounded page ID and implemented the local Errors shell. Safe local select state works; connected actions are disabled; all account-derived table/chart data explicitly says unavailable.
- Added two Sidebar workflows covering the observed catalogue and dynamic 1440/1024/768/390 reflow without refresh. Playwright execution remains with the integrator.
- Static verification passed: TypeScript, focused Sidebar ESLint, Playwright discovery (**12 Sidebar workflows**) and diff integrity. The new workflows were listed but not executed by this worker.

Shared wiring required:

1. Add `/ucat/analytics/error-log` → `<SidebarPage page="analytics-errors" />` in `App.tsx`.
2. Change the shell's Analytics treatment from a single Performance link to an expandable Analytics group with nested `Performance` and `Errors` links, and ensure the group is active for both `/ucat/analytics/*` routes.
3. Do not add the uninspected advice/review nested routes.

Integrator browser command after wiring: `npx playwright test tests/e2e/sidebar.spec.ts --project=desktop-chrome`.
