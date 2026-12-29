# Independent QA — latest integration cycle

Updated: 27 Dec 2026

## Verdict

One **P1 acceptance blocker** remains in the imported-VR Practice path: the API preserves whole passages, but the Practice setup advertises counts from totals rather than counts that can actually be composed from whole passage groups. The default isolated fixtures are not affected, but the private-import architecture is not yet safe to treat as integrated or `INT-006` as universally matched.

No new P0 credential, real-question-data or external-service exposure was found in the audited changes. The existing `P0-SEC-001` public-repository proprietary-evidence blocker remains unchanged and continues to block a public push/deployment. This audit did not open the live reference, run Playwright, mutate a database, inspect/import existing question banks, consume a mock attempt, push or deploy.

## Findings

### P1 — Practice exposes VR counts that the whole-passage selector may reject

The private-import server correctly builds complete VR groups and requires an exact whole-group sum (`server/index.ts:251-261`). The UI, however, receives only aggregate section/category counts and treats every multiple of the fixed VR unit size up to that aggregate as available (`src/pages/Practice.tsx:103-106`, `src/pages/Practice.tsx:259-264`, `src/pages/Practice.tsx:341-355`). `Bootstrap` exposes `fixtureCounts` and `categoryCounts`, but no reachable-count or passage-size contract (`src/types.ts:84-90`; `server/index.ts:401-403`).

This is observable whenever validated passages do not all contain exactly four eligible questions. For example, complete group sizes of 3 and 3 give an aggregate of 6; the setup enables 4 questions, while `selectExactPassageQuestions(..., 4)` returns `null` and Start fails. The helper tests intentionally support variable group sizes, but test only the helper (`tests/unit/practice-selection.test.ts:17-33`). The default-fixture browser workflows cannot exercise the `QUESTION_SOURCE === 'private-local-import'` wiring.

Required correction: either enforce the actual four-question passage contract during import, or expose reachable counts from the server and use those counts for timed buttons, untimed validation and Start enablement. Add a server/bootstrap/UI integration regression under a synthetic private import; helper-only tests are insufficient. Until then, `PARITY_MATRIX.json` `INT-006` functional `matched` is too broad.

### P2 — rapid Review bookmark toggles can persist the wrong final state

Review serialises metadata writes, but the bookmark click derives its next value from the last rendered `meta` and remains enabled while the write is pending (`src/pages/Review.tsx:129-147`, `src/pages/Review.tsx:219`). Two rapid clicks before the first response therefore enqueue the same value twice instead of toggling on and then off. The existing test covers one click, persistence and a later single toggle (`tests/e2e/review.spec.ts:481-494`, `tests/e2e/review.spec.ts:511-523`); it does not prove rapid-toggle semantics.

Use an optimistic per-question value or a pending-operation lock, and add a delayed first-PATCH double-click regression that asserts the durable final `aria-pressed` state after reload.

### P2 — Results validates less score data than History and Mocks

History and Mocks now require finite, in-range earned marks and a positive integral denominator. Results accepts any score whose `possible` value is greater than zero (`src/pages/Results.tsx:74-80`) and can therefore render an impossible grade and performance width for a malformed/legacy response such as `2 / 1`. The QA test covers a missing score only (`tests/e2e/qa.spec.ts:127-153`), while hostile score-shape coverage is confined to Mocks/History (`tests/e2e/mocks.spec.ts:724-763`).

Share one score validator across all three surfaces and add Results coverage for negative, non-finite-equivalent, zero-denominator and earned-greater-than-possible payloads. This is a truthful-unavailable-state issue, not evidence that the current scorer emits malformed values.

### P2 — disabled catalogue cards are not keyboard-discoverable controls

Learn, Skill Trainers and Interviews render catalogue entries as disabled buttons with `aria-describedby` (`src/pages/SidebarPages.tsx:197-200`, `src/pages/SidebarPages.tsx:284-292`, `src/pages/SidebarPages.tsx:318-320`). Disabled native buttons are removed from sequential keyboard focus, so the per-card unavailable label/description cannot be reached as an interactive control. The current tests prove only that cards are disabled/non-links and carry the attribute (`tests/e2e/sidebar.spec.ts:119-173`, `tests/e2e/sidebar.spec.ts:242-252`).

If no action exists, use semantic non-interactive catalogue articles/headings and keep the visible boundary; if the cards are meant to be controls, keep them focusable with an honest unavailable action. Add keyboard/accessibility-tree coverage rather than treating `aria-describedby` presence as proof of accessibility.

### P2 — expired Practice is UI-blocked, not mutation-blocked at the API boundary

Expired ordinary Practice remains `active` by design, and the generic PATCH route still accepts responses, flags and position changes after the deadline (`server/index.ts:423-466`). The visible client blocks those handlers once `timeExpiredOpen` is set (`src/pages/Exam.tsx:262-289`, `src/pages/Exam.tsx:299-328`), and the timeout E2E proves modal decisions and queued-save ordering, but it does not attempt an underlying keyboard/pointer mutation or a second-tab/direct PATCH while the decision is pending (`tests/e2e/questions.spec.ts:831-987`).

This is not a demonstrated single-tab failure, and late delivery of a save initiated before expiry must not be discarded. Add an explicit decision/version boundary or multi-client policy and a regression proving that a newly initiated post-expiry mutation cannot alter the durable attempt while the blocking modal is pending.

## Evidence and parity boundaries

- The fractional partial-credit defect found early in this audit was corrected during the cycle: History and Mocks now accept finite fractional earned marks, and the hostile partial-score workflow requires `0.2/5` plus Retry (`tests/e2e/mocks.spec.ts:724-763`). It is no longer a current blocker.
- The retained reference establishes the Time Expired modal, overtime display and two action labels, but explicitly says neither action's successful destination was observed (`evaluation/workstreams/reference-question-ui.md:82-88`). The new local durability tests are strong local evidence; they are not 1:1 reference evidence for those destinations.
- Practice transition tests assert local CSS properties and reduced-motion behavior (`tests/e2e/practice.spec.ts:201-240`). They do not independently establish perceptual transition parity. The current matrix keeps timed/untimed visual status partial; it must remain partial until same-state reference/local evidence exists.
- No supplied-credential marker was found in changed/untracked source files. No new real-bank, personal analytics, profile, lesson, trainer or connected-service data path was found in these diffs.

## Scope and method

Read-only static inspection covered timed Practice expiry/switching, save ordering, whole-passage VR selection, Practice responsive/transition CSS and tests, Results, Review, History, Mocks score display, and disabled sidebar catalogues. No implementation file, test, root tracker or reference artifact was edited. Only this report and the QA checkpoint were written.
