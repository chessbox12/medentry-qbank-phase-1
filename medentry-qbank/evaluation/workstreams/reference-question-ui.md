# Reference workstream: question solving, results and review

Last inspection: 26 Dec 2026

Scope: read-only inspection of completed/retained MedEntry states. No practice or mock attempt was started, submitted, cleared or consumed. The authenticated in-app browser surface was unavailable to this subagent and the native Chrome surface was being changed concurrently, so this pass used the repository's retained authorised reference captures as the stable visual evidence. A fresh live interaction pass is still required for the unverified states listed below.

## Evidence inventory

- `evaluation/reference/attempt-details-live.png`: completed Verbal Reasoning Practice result, 1440 × 900 capture.
- `evaluation/reference/answer-review-live.png`: completed Verbal Reasoning answer review, 1440 × 900 capture.
- `evaluation/local/practice-results.png`: local result comparison state.
- `evaluation/local/answer-review.png`: local answer-review comparison state.
- `evaluation/local/exam-rebuild.png`: local active-question state only; no matching retained live capture exists.
- `evaluation/diffs/answer-review-side-by-side.png` and `evaluation/diffs/answer-review-overlay.png`: earlier matched-width visual evidence.

## Completed attempt details — observed reference

Reference route/state: completed Practice attempt (`History / Verbal Reasoning #321`).

- Standard signed-in shell remains visible: 56 px top bar, 256 px sidebar, 32 px grey workspace gutter and white page surface.
- Page title starts at x=312, y≈153. Breadcrumb starts at x=312, y≈116.
- Attempt details column starts at x=312 and is separated from the chart by a vertical rule at x≈573.
- Detail order is Date, Time Taken, Subtest, Grade, then `Retry Incorrect Questions`.
- The activity descriptor is labelled **Subtest**, with value `Verbal Reasoning`. The local result currently labels this field **Activity**.
- Primary `REVIEW QUESTIONS` and outlined `KEEP PRACTICING` controls are each approximately 237 × 49 px.
- The chart mode control is top-right and contains `QUESTION` and `GROUP BY UNIT` in a two-segment 248 × 35 px control.
- Reference question chart uses a 0–70 second y-axis, numbered question x-axis, grey average-time marks, a 30-second dashed reference line and outcome colour marks.
- Legend order is Correct, Partially Correct, Incorrect, Average Time.
- Performance has `My Performance` and `Average` horizontal bars. The retained live state shows 0% and 53% respectively.

### Attempt-detail discrepancies / actions

1. **RESULT-001 — field label mismatch (high confidence):** for Practice, change local `Activity` label to `Subtest`; preserve activity-specific labelling for mock result variants if observed.
2. **RESULT-002 — chart visual parity (blocked by fixture timing/cohort data):** local correctly avoids fabricating timing, but its outcome-bar chart is not the reference chart structure. Keep honest unavailable copy; when per-question timing is available, render the exact axis, average marks and 30-second guide.
3. **RESULT-003 — matching-state screenshot needed:** capture a local 44-question unanswered/timed result only if an isolated fixture can produce it; do not alter real MedEntry data.

## Answer review — observed reference

Reference route/state: `History / Practice Review / MedEntry QBank (Verbal Reasoning #321) - 44 Questions`.

- Review uses a dedicated compact shell: 56 px top bar, 48 px fixed icon rail and 32 px workspace gutter. The white review surface begins at x=80, y=88.
- Review heading is approximately 108 px tall. Breadcrumb is above a 25–26 px semibold title.
- Right-side controls are: `UCAT View` switch, `Hide Answers` with eye icon, and a select-like `Filters (0)` control.
- Question utility bar is 42 px high and contains `Question 1`, bookmark, calculator, `My Notes`, `Report` and fullscreen.
- Content is a resizable two-pane layout. The retained reference is about 62% passage / 38% answer, with a narrow draggable divider handle displaying `Ⅱ`.
- Passage and answer panes scroll independently. Passage typography is about 16 px / 20 px.
- Answer options are full-width rows separated by light rules, with radio at the left and response percentage/right-side poll bar.
- The green `Correct Answer` pill is placed directly beneath the correct option's text, not floated before the percentage column.
- Unanswered feedback is bold red: `You did not answer the question`.
- `Need help with this question or solution?` is a bordered card with a red left accent, a circular Mai avatar at the left and red `ASK MAI` at the right.
- `Explain Answer` follows below the feedback card in the same independently scrolling answer pane.
- Footer is fixed within the review surface, approximately 53 px high. It contains Prev, individually outlined question buttons, Next and a horizontally scrollable question strip.
- The live reference shows enough numbered controls to continue beyond 25; the local Phase 1 fixture legitimately has fewer questions.

### Answer-review discrepancies / actions

1. **REVIEW-001 — Mai avatar absent (visual, high confidence):** local Ask Mai card lacks the reference's circular avatar.
2. **REVIEW-002 — correct-answer badge placement (visual, high confidence):** local pill is in the right-side row flow before polls; place it under the correct option label as observed.
3. **REVIEW-003 — filter control styling (visual, medium confidence):** local adds a leading funnel icon and trailing chevron; reference is a select-like field with label and down-chevron only.
4. **REVIEW-004 — compact top-left branding (visual, high confidence):** reference shows a circular timer/profile mark with red notification dot and small circular chevron; local shows the text `ME`.
5. **REVIEW-005 — matching answer-state comparisons required:** retained reference is unanswered while current local evidence is correctly answered. Capture unanswered, correct and incorrect local review states independently before making selection-style conclusions.
6. **REVIEW-006 — UCAT View sequence needs fresh live verification:** local now keeps controls available while collapsing the title. Fresh reference interaction is required to verify the exact compact state and exit mechanism.

## Active question-solving interface

No matching authorised live active-question capture is retained. The local evidence currently shows:

- blue 46 px fixed header and 56 px footer;
- question/flag/calculator left controls, activity title, timer/notes/report/fullscreen right controls;
- split passage and answer panes with blue divider;
- Prev, Navigator, position, Finish and Next footer controls.

These must remain **unverified**, not matched, until the live interface is inspected at the same viewport and state. Required fresh observations:

1. VR timed and untimed question screens, including timer semantics and expiry.
2. Divider drag limits and persistence between questions.
3. Answer selection, correction, flagged/unanswered visual states and keyboard shortcuts.
4. Navigator initial, answered, flagged, incomplete and review modes.
5. Finish, End Review, incomplete warning, quit/return and final submit sequence.
6. DM five-statement, DM single-choice, QR table/diagram/calculator and SJT scale renderers.
7. Question-to-question transition duration and whether panes preserve scroll position.

## Confidence and next inspection route

- High-confidence evidence: static geometry and content from the two retained 1440 × 900 reference captures.
- Medium-confidence evidence: earlier side-by-side/overlay comparisons.
- Unverified: live active-question behaviour, keyboard shortcuts, UCAT View transition, notes/report modal details and every mock-only question state.
- Next safe live route: open an already-completed History row, then `REVIEW QUESTIONS`; do not press retry, continue, clear, attempt or start. Capture unanswered/correct/incorrect review questions and UCAT View before returning to History.
