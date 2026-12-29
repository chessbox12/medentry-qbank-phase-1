# Reference workstream: question solving, results and review

Last inspection: 27 Dec 2026 (including the naturally expired existing Practice attempt and completed History/Review routes)

Scope: retained completed-state evidence plus an authorised live inspection of an already-existing in-progress ordinary Practice attempt. No attempt was started, answered, flagged, submitted, graded, cleared, retried or consumed. The live pass navigated only between existing questions and non-destructive review/confirmation states, always chose the return/cancel action, and left the attempt in progress. No proprietary question text, answer text, identity, account value, attempt identifier or screenshot from the live pass is retained here.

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
- At a measured 960 × 627 CSS viewport (DPR 2), a completed VR T/F/CT review with an incorrect selection places a red `Your Answer` pill beneath the selected option and a green `Correct Answer` pill beneath the correct option. Both use white 12 px / 16 px, 400-weight copy, 4 px padding and a 6 px radius. The observed backgrounds are `#f2473a` and `#8ac34a` respectively; their approximate measured sizes are 76.55 × 22.5 px and 93.49 × 22.5 px.
- At the same viewport, an unanswered DM five-statement review places an approximately 93.49 × 24 px green `Correct Answer` pill beside the correct Yes/No value for every statement, followed by red `You did not answer the question` feedback in 16 px / 24 px, 600-weight copy with a 24 px left inset. Every statement exposes its own explanation.
- `Need help with this question or solution?` is a bordered card with a red left accent, a circular Mai avatar at the left and red `ASK MAI` at the right.
- `Explain Answer` follows below the feedback card in the same independently scrolling answer pane.
- Footer is fixed within the review surface, approximately 53 px high. It contains Prev, individually outlined question buttons, Next and a horizontally scrollable question strip.
- The live reference shows enough numbered controls to continue beyond 25; the local Phase 1 fixture legitimately has fewer questions.

### Answer-review discrepancies / actions

1. **REVIEW-001 — Mai avatar absent (visual, high confidence):** local Ask Mai card lacks the reference's circular avatar.
2. **REVIEW-002 — correct-answer badge placement (visual, high confidence):** local pill is in the right-side row flow before polls; place it under the correct option label as observed.
3. **REVIEW-003 — filter control styling (visual, medium confidence):** local adds a leading funnel icon and trailing chevron; reference is a select-like field with label and down-chevron only.
4. **REVIEW-004 — compact top-left branding (visual, high confidence):** reference shows a circular timer/profile mark with red notification dot and small circular chevron; local shows the text `ME`.
5. **REVIEW-005 — answer-state comparison remains partial:** completed VR T/F/CT wrong-selected/correct-option and DM five-statement unanswered/correct-option states are now directly measured. Selected DM states and all SJT review states remain unverified; do not infer their styling from VR.
6. **REVIEW-006 — UCAT View sequence needs fresh live verification:** local now keeps controls available while collapsing the title. Fresh reference interaction is required to verify the exact compact state and exit mechanism.

## Active question-solving interface

No matching authorised live active-question screenshot is retained. The local evidence currently shows:

- blue 46 px fixed header and 56 px footer;
- question/flag/calculator left controls, activity title, timer/notes/report/fullscreen right controls;
- split passage and answer panes with blue divider;
- Prev, Navigator, position, Finish and Next footer controls.

The 27 Dec live pass established the following interaction contract at 1280 × 720 without changing an answer:

- The active timed header exposes the attempt title, `Time remaining` and `n of N`. The footer exposes Quit Question Bank on the left and Previous, Navigator and Next on the right.
- Navigator opens a Close-only overlay titled `Navigator` with subtitle `- select a question to go to it`. Its table columns are `Question #`, `Status` and `Flagged - Review`; rows use `Question n` and statuses such as `Incomplete`; a summary reports `N Unseen/Incomplete`. Navigator does not contain End Review.
- Quit Question Bank opens a separate `Quit QBank Attempt` confirmation. Its explanatory copy states that quitting without grading leaves the attempt In Progress in Practice History and that those questions will not reappear in future attempts. It then asks whether the user is sure, with `Quit` and `Continue attempt` actions. `Continue attempt` returned without mutation; `Quit` was not invoked.
- Final-question Next remains labelled `Next`, is pointer-active, and opens a dedicated prescore page rather than directly submitting.
- The prescore page exposes `Instructions`, a `${section} Review Prescore` heading, a section row, `(N Unseen/Incomplete)`, question/status rows, `Review All`, `Review Incomplete` and `Review Flagged`, plus bottom Quit Question Bank and End Review actions.
- End Review opens a confirmation titled `End Review`. With incomplete questions it states: `You have chosen to end the current review, but have N incomplete questions. If you click Yes, you will NOT be able to return to this review.` It then asks `Are you sure you want to end this review?`, with `Yes` and `No`. `No` returned to prescore; `Yes` was not invoked.
- Selecting a question from Navigator or prescore returns to that existing question without grading the attempt.
- The already-existing timed Practice attempt later reached its deadline naturally. The active question stayed visible behind a blocking legacy-blue modal titled `Time Expired`; the header changed from remaining time to an increasing `Overtime mm:ss` value.
- The expiry modal stated `Your time has been reached.` and explained that the attempt had been completed under timed conditions before offering exactly two actions: `Switch to untimed mode` and `Submit for grading`. No close action was present. Neither decision was invoked on the reference, so their successful destinations remain unverified.
- A safe completed History row confirmed the Attempts card structure at the same live viewport, followed by the Attempt Details page and `REVIEW QUESTIONS` route. The completed answer-review state confirmed the desktop two-pane layout, bottom numbered rail, green `Correct Answer` badge and red unanswered feedback without starting or retrying an attempt.

This closes the structural sequence blocker for an ordinary Practice attempt, but the following still require fresh observations or same-state captures:

1. Untimed active-question timer semantics and the successful destination of each Time Expired action.
2. Divider drag limits and persistence between questions.
3. Answer selection, correction, flagged/unanswered visual states and keyboard shortcuts.
4. Navigator answered/flagged states and exact visual geometry at additional viewports.
5. Successful Quit and Yes/submit destinations, plus Full Mock section-boundary variants. Those destructive/final actions were deliberately not invoked.
6. DM five-statement, DM single-choice, QR table/diagram/calculator and SJT scale renderers.
7. Question-to-question transition duration and whether panes preserve scroll position.

## Confidence and next inspection route

- High-confidence evidence: static geometry and content from the two retained 1440 × 900 reference captures.
- Medium-confidence evidence: earlier side-by-side/overlay comparisons.
- Partially verified: ordinary-Practice Navigator, Quit confirmation, final Next, prescore, End Review confirmation and the timed-expiry decision boundary. Successful Quit/submit/expiry-action outcomes, keyboard shortcuts, selected/corrected styles, UCAT View transition, notes/report modal details and every mock-only question state remain unverified.
- Next safe live route: open an already-completed History row, then `REVIEW QUESTIONS`; do not press retry, continue, clear, attempt or start. Capture unanswered/correct/incorrect review questions and UCAT View before returning to History.
