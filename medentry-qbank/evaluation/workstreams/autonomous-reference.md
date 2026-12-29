# Autonomous reference evidence

Last updated: 27 Dec 2026 (autonomous cycle 1 continuation)

Role: read-only reference-evidence worker. This cycle inspected retained PNG captures only. It did not start, continue, answer, submit, clear or consume any MedEntry attempt; it did not open a question database.

## Selected queue item

`P0-QS-001` / `EXAM-02`: complete the live-reference inventory for the Decision Making renderers. This was the highest-priority reference gap with newly available, already-authorised evidence.

## Evidence used

- Decision Making completed-attempt capture set: `/Users/leoooooshin/Downloads/UCAT-Kit/DM/data/DM/attempts/20261220-145426-974272/001.png` through `035.png`.
- Existing Verbal Reasoning comparison set: `/Users/leoooooshin/Downloads/UCAT-Kit/VR/source-screenshots/attempt-66862158/001.png` through `042.png`.
- Existing Quantitative Reasoning comparison set: `/Users/leoooooshin/Downloads/UCAT-Kit/QR/data/QR/attempts/20261222-113952-352121/001.png` through `035.png`.

The DM set identifies itself in the rendered title as MedEntry QBank Decision Making #37 with 35 questions. The PNG canvas is exactly 1800 × 1100 pixels. The archive does not retain the browser URL, device-pixel ratio or zoom setting, so the exact live route, CSS viewport and zoom cannot be independently recovered. `/attempt/:id` is the local mapping, not a verified live URL. Treat 1800 × 1100 as the exact capture canvas and the equivalent CSS viewport at 100% as a likely but unverified assumption.

The authorised Chrome session was visible in the computer inventory but access was not approved for this worker. No live state was changed. Confidence is therefore high for static pixels and low/unverified for interactions, transitions, URL, zoom and dynamic resizing.

## Shared active-question chrome

The DM and QR 1800 × 1100 captures use identical fixed bands:

| Region | Exact capture geometry | Sampled colour | Observed content |
| --- | --- | --- | --- |
| Header | y=0–51, 52 px | `#2b6ca5` | Attempt title left; timer and question position right |
| Separator | y=52, 1 px | `#ffffff` | White rule between header and utility bar |
| Utility bar | y=53–86, 34 px | `#80aee1` | Calculator left; Flag for review right |
| Question canvas | y=87–1064, 978 px | `#ffffff` | Renderer-specific content |
| Footer | y=1065–1099, 35 px | `#2b6ca5` | Quit left; Previous/Navigator/Next right |

Additional chrome observations:

- The first question omits `Previous`; it appears from question 2 onward.
- `Next` remains present on the final DM question 35, final QR question 35 and final VR question 42. The final static state does not replace it with a visible `Finish` action.
- `Next` text/arrow is white at rest and sampled as `#ffff00` in the repeated post-activation hover-like state. The other footer controls remain white.
- A floating Mai control is approximately 49 × 50 px, inset about 16 px from the right and bottom edges of the white canvas.
- The active captures show no Notes, Report or fullscreen controls in these two fixed bars.
- All inspected captures are unflagged and unanswered. Selected, corrected and flagged colours are not evidenced by this archive.

Apparent typography is an Arial-like sans-serif. The rendered sizes are approximately 24 px for the attempt title, 20 px for utility/footer labels, 18 px with roughly 22–24 px line height for question text/options, and 16 px for timer/position metadata. Font family and CSS declarations cannot be proven from raster pixels alone.

## Retained Next-control state sequence

A continuation pass inspected the footer colour sequence in these additional retained captures:

- DM #37: `DM/data/DM/attempts/20261220-145426-974272/001.png`–`035.png`.
- DM #168 capture runs: `20261227-032505-628664`, `20261227-032851-034109` and `20261227-033224-502388`.
- QR #68: `QR/data/QR/attempts/20261222-113952-352121/001.png`–`035.png`.
- VR #308: `VR/source-screenshots/attempt-66862158/001.png`–`042.png`.

The sequence is consistent across sections and repeated DM runs:

- Question 1, before the first recorded Next activation, renders the Next label and arrow white.
- In DM #37, two complete DM #168 runs and QR #68, questions 2 through the final question render the same glyphs exact yellow `#ffff00`.
- VR #308 shows the same white question-1 state and yellow questions 2–42 state. The yellow raster contains 269 pixels rather than 271 because the 1600 px capture rasterises the glyphs slightly differently.
- One DM #168 run briefly returned to white on questions 3 and 4, then returned to yellow from question 5 onward. This is consistent with the pointer moving away and back, not with an answered/current/final state.
- At 1800 × 1100, the exact yellow glyph bounding box is x=1723–1784 and y=1075–1092 (62 × 18 px, 271 exact-yellow pixels). At 1600 × 1000 it is x=1523–1584 and y=975–992 (62 × 18 px, 269 exact-yellow pixels). Both are 15 px from the right capture edge.
- `Previous` and `Navigator` remain white while Next is yellow. No visited/current-question colour is applied to them.
- The final DM/QR question 35 and VR question 42 preserve the yellow hover-like `Next` label; there is still no visible relabel to Finish.

Because these are static capture sequences rather than a live replay, the trigger cannot be proven independently. The question-1/rest versus post-click persistence pattern makes pointer hover high confidence, while keyboard-focus styling remains unverified. The yellow state must not be treated as a permanent active, answered or final-question state.

The primary DM archive contains 139 timestamped capture directories: 136 have exactly 35 numeric question PNGs, one has 34, one has 30 and one is empty. None contains an extra named navigator, confirmation, finish or submission PNG. A filename search in the known UCAT-Kit reference structure found no retained SJT or navigator capture. This establishes an evidence absence only; it is not reference behaviour.

## Decision Making renderer inventory

The 35-screen set contains exactly two visible response renderers:

- 25 single-choice screens: questions 1, 2, 4, 8–13, 15, 17–26, 28–31 and 35.
- 10 five-statement Yes/No screens: questions 3, 5–7, 14, 16, 27, 32–34.

This classification was checked from the rendered response-slot colour and visually sampled at questions 1, 3, 5, 6, 10, 14, 15, 20, 25, 30, 34 and 35.

### Single-choice DM

- The renderer is one full-width white canvas rather than a split-pane layout.
- Main content begins at x=20 with about 24 px top padding beneath the utility bar.
- Observed examples use plain radio rows labelled A–D. They have no surrounding card or shaded row container.
- Radio centres and labels form a compact vertical list with approximately 43 px between option centres.
- Text-only, numeric, logic and diagram stems all use the same response-row treatment.
- Diagrams are placed inline above the question and response list; they do not open a separate panel.

### Five-statement DM

Question 5 gives a clean geometry sample:

- Statement cards: x=20–529, exactly 510 px wide.
- Response targets: x=546–627, exactly 82 px wide, leaving a 16 px gap after each statement.
- Target fill: `#bab1b1`; card/target borders are black or dark grey in the raster.
- Rows are content-sized: observed outer heights are 45 px for one-line rows and 67 px for wrapped rows, with a 16 px vertical gap.
- In question 5 the first row begins at y=253; its five row bounds are y=253–297, 314–380, 397–441, 457–501 and 518–584.
- The shared answer bank is x=650–751 and y=299–434, 102 × 136 px. Its panel fill is `#dfdfdf`.
- The answer-bank buttons are x=661–740: `Yes` at y=310–359 and `No` at y=374–423, each 80 × 50 px.
- The bank starts 46 px below the first statement row's top. Other five-statement captures preserve the same horizontal geometry while the whole block moves vertically with stem length.
- The static layout visually presents a shared Yes/No answer bank and one grey target per statement. Whether answers are dragged, clicked, keyboard-assigned or support multiple methods is unverified and must not be inferred from the pixels.

No screenshot in this set contains a populated target, corrected response, keyboard focus, hover, flag, calculator, navigator or finish dialog. Row-state colours and correction behaviour therefore remain unverified.

## Collateral VR and QR renderer evidence

The retained VR set is 1600 × 1000 and confirms a persistent split layout: white left pane x=0–955, an exact 8 px divider x=956–963 sampled as `#006daa`, and white right pane x=964–1599. It includes three-option True/False/Can't Tell and four-option comprehension examples. The same 52/1/34 px top bands and 35 px footer are used; the body is y=87–964.

The retained QR set is 1800 × 1100 and uses the same single full-width canvas as DM. Observed variants include text-only arithmetic, bordered data tables, a table plus diagram, and a line graph, all followed by plain A–E radio rows. The archive does not show the calculator open, answer selection, flag state or scroll interaction.

These observations strengthen the section-specific layout rule: VR is split-pane with an 8 px divider; DM and QR are single-canvas. They do not provide SJT evidence.

## Behaviour and transition confidence

High-confidence static facts:

- fixed band dimensions and sampled colours;
- DM single-choice and five-statement renderer geometry;
- VR split versus DM/QR single-canvas structure;
- first-question Previous omission and final-question Next presence;
- timer/position/title placement and unanswered/unflagged initial appearance.

Still unverified:

- exact live URL, CSS viewport, DPR and zoom for the archived captures;
- answer selection, replacement/correction, drag/drop and focus styles;
- keyboard shortcuts and tab order;
- calculator, navigator, quit, finish, incomplete and final-submit sequences;
- pane/body scroll limits and scroll-position persistence;
- question-to-question transition duration or animation;
- SJT renderer, selected states and instructions;
- responsive behaviour below these two capture canvases.

## Queue recommendations for the integrator

1. Add the DM capture set to the persistent reference inventory and change `EXAM-02` from `unverified` to an observed-static/`partial` state. Do not mark it `matched` until a same-state local screenshot and interaction pass exist.
2. Give the question-interface worker a focused DM parity target at 1800 × 1100: single full-width canvas, plain A–D rows, and the measured 510/82/16 px five-statement grid with the 102 × 136 px shared answer bank.
3. Add a same-viewport local capture for both DM renderer classes. Assert the exact 52/1/34/35 px shell bands and ensure the active screen does not introduce controls absent from the reference captures.
4. Keep answer-bank input semantics, selected/corrected colours and keyboard support explicitly `unverified`; inspect those states live before changing behaviour.
5. Route the final-question `Next` observation into `P0-QS-003`: verify what it opens before implementing or relabelling the final action.
6. Keep SJT at `unverified`. No retained SJT PNG was found, and no official mock should be started to obtain it.
7. Add a focused footer assertion for white default Next and `#ffff00` pointer hover at both 1600 × 1000 and 1800 × 1100. Keep keyboard focus as a separate unverified state rather than reusing the hover colour without evidence.

## Practice live-access continuation

Date: 27 Dec 2026

Selected queue item: `P0-PRA-001`, specifically the missing paired reference evidence for Practice Time / timed, Time / untimed and the Start transition.

### Safely observed live facts

- The authorised signed-in page loaded at `https://masterucat.medentry.edu.au/ucat/qbank/practice/subtest` after one ordinary reload.
- Chrome explicitly reported page zoom as **67%**. The browser did not expose a reliable CSS viewport or device-pixel ratio through the native accessibility surface, so neither is inferred from the physical desktop image.
- The Practice setup rail was exposed in this order: `1 Subtest`, `2 Category`, `3 Time`.
- The initial content exposed heading `Practice`, heading `Subtest`, the link `View previous attempts` targeting `/ucat/qbank/history`, and the prompt `Which subtest would you like to practice?`.
- The signed-in shell exposed direct QBank links for Practice, Subtest Mocks, Full Mocks and History, plus the account role `Student`.
- No card, answer, timer, Start control or attempt was activated. No official mock was started or consumed; no active attempt was continued, submitted or cleared.

### Evidence blocker

After the initial state was read, the shared native Chrome session changed window focus and the MedEntry window binding became unavailable (`cgWindowNotFound`). A screenshot request returned a different Chrome window, so that image was rejected rather than retained as Practice evidence. The accessibility tree did not expose the custom subtest cards as actionable elements, preventing safe progression to Category/Time without a trustworthy matching window image.

Timed, untimed and Start-transition visual evidence therefore remains **unverified**. The local screenshots must not be promoted to `matched` from this pass.

### Confidence and next action

- High confidence: live route, reported Chrome zoom, visible text, link targets and the fact that no attempt/start action occurred.
- Unverified: card geometry at this session's window, selected Category state, timed/untimed controls, durations/counts, hover/focus styling, animation timing, responsive reflow and the Start result.
- Next inspector: obtain a stable dedicated MedEntry window, record both the CSS viewport and browser zoom before interaction, then retain paired screenshots for timed, untimed and the immediate pre-Start state. Do not press Start merely to acquire transition evidence unless an ordinary non-mock practice launch is explicitly within that inspection's scope.

## Calendar read-only inspection

Date: 27 Dec 2026

Route: `https://masterucat.medentry.edu.au/ucat/calendar`

This bounded pass navigated from the already-authorised signed-in Practice page by activating the existing Calendar link. It did not activate a date cell, change month/view, search, load resources, create or modify an event, or change any account data.

### Browser evidence and limitation

- Chrome reported page zoom **67%**.
- The native browser capture surface measured **2582 × 2168 physical pixels**.
- The accessibility surface did not expose CSS viewport size or device-pixel ratio, so neither is inferred from the physical capture.
- After the Calendar accessibility tree loaded, the native screenshot and visible address bar continued to show the previous Practice state. That inconsistent image was rejected and is not retained or treated as Calendar visual evidence.
- Confidence is high for route, accessible structure, labels, enabled/selected states and table semantics; visual geometry, typography, colours and responsive layout remain unverified.

### Initial signed-in shell and Calendar body

The signed-in shell retained the same navigation hierarchy: Home; UCAT ANZ; Calendar; Chat with Mai; Live Teaching; Learn; expanded QBank with Practice, Subtest Mocks, Full Mocks and History; Analytics; Skill Trainers; Interviews; University Admissions; Community; bookmarks/help/notification controls; and the Student account menu. The accessibility tree did not expose a reliable active-style attribute for Calendar.

The Calendar body exposed:

- level-one heading `Calendar`;
- `Previous month` and `Next month` toggle buttons;
- month heading `December 2026`;
- a disabled `TODAY` control with help text `This month`, consistent with already showing the current month;
- a selected `MONTH` toggle and unselected `WEEK` toggle;
- a seven-column semantic table labelled Sunday through Saturday and rendered with abbreviated headers Sun–Sat;
- six calendar rows spanning 29 November 2026 through 9 January 2027;
- no event text in the exposed initial cells;
- a `Resources` heading, `All Resource Types` pop-up filter and Search text field;
- resource groups for Modules, QBank Attempts, Full Mocks, Subtest Mocks, Official UCAT Practice Exams and Skills Trainers, each exposing three initial item labels and a `Load More` button.

The resource entries appeared as image-plus-text content rather than links/buttons in the native accessibility tree, so click, drag/drop, scheduling and keyboard semantics are not inferred. Two additional unnamed buttons were present between the calendar grid and Resources; their purpose is unverified. No clearly labelled add/create-event control was exposed in the initial tree.

### Calendar handoff

1. Implement only the evidenced initial month shell and semantic control states; keep date interaction, event creation/editing, resource scheduling and week-view layout unverified.
2. Obtain a stable Calendar-specific screenshot before attempting visual parity. Record CSS viewport, DPR and zoom together; do not reuse the rejected stale Practice image.
3. Inspect MONTH → WEEK, previous/next month, resource filter/search and any scheduling interaction in a later read-only-safe pass. Do not create or move an event merely to infer behaviour.

## Learn initial-page inspection blocker

Date: 27 Dec 2026

Target route: `/ucat/learn`

The bounded read-only pass stopped before navigation because the native Google Chrome binding returned a different, non-MedEntry window. Per the stable-window requirement, no tab, address field, sidebar link or Learn control was activated. No lesson was opened and no progress or account data changed.

No screenshot was captured or retained, and no content from the mismatched window is used as reference evidence. The Learn route remains known from the authorised signed-in sidebar link, but its initial page headings, controls, content/loading boundaries, zoom, CSS viewport, DPR, visual geometry and interaction semantics remain **unverified**.

Restart point: obtain a dedicated stable MedEntry window already bound to the authenticated site, verify its URL before any action, then open `/ucat/learn` and record only the initial state. Stop without opening a module or lesson.

## History Questions and completed Review read-only inspection

Date: 27 Dec 2026

This authorised pass used the signed-in in-app browser at a measured 1280 × 720 CSS viewport and DPR 2. It opened the existing Practice History page, switched from `ATTEMPTS` to `QUESTIONS`, and followed one already-completed question into Review. It did not start, resume, retry, submit, delete or modify an attempt; it did not add a note, report a question, change an answer or consume a mock. No proprietary question text, account values, attempt identifiers or screenshots are retained in this report.

### History geometry and behavior

- The desktop application sidebar is 264 px wide. History content starts at x=312.
- `History` is at x=312, y=112 and uses 600 24 px / 32 px Museo Sans.
- The activity tabs start at y=171: Practice x=312/w=53.61, Subtest Mocks x=381.61/w=92.64 and Full Mocks x=490.25/w=67.58.
- `QBank History` begins at x=312, y=234. The `ATTEMPTS`/`QUESTIONS` segmented tabs are x=727.21/y=225 with widths 120.20/129.56 and height 50.
- The right filter panel begins at x=1001; its inner content starts near x=1026. Attempt filters use Subtest, Attempt State (`All`, `In Progress`, `Complete`) and Date Range.
- Questions uses the same shell but changes the state radios to `All`, `Reviewed` and `Not Reviewed`. Its rows are full-row review links with a question icon, 600 16 px / 24 px subtest title, an outlined `Attempt: n` pill, and `subtest / category / date` metadata. Rows are separated by horizontal rules.
- The `To` date field is disabled until a `From` value exists. `CLEAR` remains available in the filter panel.

### Completed Review controls and responsive behavior

- At 1280 × 720 the compact icon rail is 48 px and `main` is x=48/y=56/w=1232/h=664. The review title begins at x=104/y=148 using 600 24 px / 32 px Museo Sans.
- The top controls are a grouped UCAT View switch and `Hide Answers` control followed by a 176 × 42 Filters control with a 1 px `#a0a0a0` border and 6 px radius.
- The filter menu contains exactly `Over-Time`, `Incorrect`, `Flagged` and `Not yet reviewed`.
- Desktop uses two independently scrollable content panes plus a persistent bottom question navigator.
- Dynamic resize to 1024 × 768 preserves the 48 px compact rail and split panes without horizontal document overflow.
- At 768 × 1024 the expanded navigation is absent while the compact rail and split panes persist.
- By 600 × 900 the shell changes to a mobile header, hides the UCAT View/Hide Answers/Filters group, and stacks passage then question content in one vertical reading flow. `My Notes` and the expand control move beneath the question toolbar; the Prev/Next footer remains present.
- At 390 × 844 the content card is x=16/w=358, the title wraps to two lines and the same single-column/mobile-footer contract holds without horizontal overflow.

### Completed Review filter-state follow-up

A later read-only pass reopened an already-completed Practice result at 1280 × 720. It did not retry, change an answer, add a note, report content or start/consume an attempt. The application may automatically persist its own reviewed-status metadata when an existing completed question is viewed; this pass therefore treats the exact timing of reviewed-status updates as an observed application behavior, not as a user-authored content change.

- Applying `Not yet reviewed` while the displayed question was already reviewed moved to the first item the server considered unreviewed.
- The resulting filtered numeric rail remained stable while moving to the next question and for at least two further seconds. Reopening Review later resumed the last question, and reapplying the filter rebuilt its destination from subsequently persisted server metadata. This supports a stable per-filter snapshot with authoritative refresh on reapplication; it does not support removing a question from the visible rail immediately after every navigation.
- The green `Correct Answer` badge used `rgb(138, 195, 74)`, white 12/16 Museo Sans text, 4 px padding and a 6 px radius.
- The unanswered status used `rgb(242, 71, 58)`, 600-weight 16/24 Museo Sans text and an 8 px top / 16 px left margin.

No question text, answer text, attempt identifier, account value or screenshot from this follow-up is retained.

### Confidence and handoff

The History Questions structure, filter labels, row navigation and completed Review filter/responsive contracts are now directly observed. Equivalent-content visual parity remains partial because the local synthetic fixtures cannot reproduce proprietary text or account statistics. Local assertions should cover the structural geometry, filter set, route behavior and no-refresh 1024/768/600/390 reflow without retaining reference question content.

## Chat and Community read-only inspection

Date: 27 Dec 2026

This authorised pass opened the existing signed-in `Chat with Mai` and `Community` destinations without sending a message, opening a discussion, creating content, reacting, following an external social link or changing account data. Conversation history and user-generated community text were observed only transiently and are not retained in screenshots, fixtures or reports.

### Chat with Mai

- At the 1280 × 720 CSS viewport, the standard 256 px signed-in rail and 56 px top bar remain visible. The body uses a `Chat` heading followed by a vertically scrollable conversation column.
- User messages are right-aligned pale-pink bubbles; Mai responses are left-aligned light-grey bubbles with an assistant avatar and helpful/not-helpful controls.
- A rounded composer stays at the bottom with a send control and the disclaimer `Mai can make mistakes. Check important info.`
- Because the observed messages are account history and sending would transmit data to a connected service, the local replica must use a generic empty/composer boundary and must not copy or enable the conversation.

### Community

- At 1280 × 720 (DPR 2), the main region is x=256, y=56, width=1024 with no document-level horizontal overflow. Content begins at x=312.
- The `Community` h2 is x=312, y=112 and 28 px high. The summary row contains a discussion count, `View all`, and a 191 × 50 `CREATE DISCUSSION` action at x=785, y=164.
- The central discussion stream begins at x=376. Visible discussion-summary bodies are approximately 600 × 100, followed by metadata and reaction/comment counts. The right rail contains social destinations, `Meme of the Month` and `Weekly Question` cards.
- Discussion names, authors, counts, excerpts, media and external social destinations are dynamic user/account content. The local replica should reproduce the observed layout with explicitly synthetic, non-interactive placeholders and a connected-content-unavailable notice; it must not copy content or expose posting/social actions.

These inspections promote both route bodies from unverified to partial structural evidence. Connected behavior and exact equivalent-content visual comparison remain intentionally unavailable.

