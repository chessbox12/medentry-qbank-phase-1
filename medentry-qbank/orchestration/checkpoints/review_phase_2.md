# Results/Review correctness checkpoint

Updated: 27 Dec 2026

## Scope

Independent correctness audit of the current Results and Review implementation after attempt-scoped private media integration. No new live account state was inspected, no official attempt was consumed, and no server/provider/root-tracker/shared stylesheet was changed.

## Concrete fixes

- Results and Review loads now discard stale async completions when the route changes instead of allowing an older request to replace the newer attempt.
- Both routes redirect unfinished attempts back to their active question flow; Review no longer renders an unavailable dead end for an active attempt.
- Results retry has a same-tick lock, preventing two retry attempts before React can render the disabled state.
- Results grouping buttons now expose their selected state through `aria-pressed`.
- Review resets attempt-specific controls when the attempt id changes.
- Review metadata writes are serialized. A delayed earlier bookmark response can no longer overwrite a later mistake-reason or note update in local state.
- Metadata completion/error state is scoped to the active attempt, so an old request cannot surface an error on a newly opened review.
- Review divider listeners are removed on pointer up, pointer cancel, replacement drag and unmount.
- Report/Mai isolation dialogs now have accessible names, initial focus, one-control focus containment, Escape close and trigger focus restoration.
- My Notes receives initial textarea focus, supports Escape when not saving, and restores focus on close.
- Attempt-scoped question/explanation media remains strict: exact current attempt, role, section, filename and path grammar only; source captures, other attempts, queries, case changes, unscoped and external URLs remain hidden.

## Focused regression additions

- Results grouping `aria-pressed` state.
- Active Results/Review routes redirect to `/attempt/:id`.
- Notes focus entry/restoration and Report dialog name/focus/Tab/Escape/restoration.
- A deliberately delayed first metadata response followed immediately by a second mutation must preserve both final UI states.
- Existing media test now rejects other-attempt, query, wrong-case, role-mismatch and legacy unscoped URLs.

## Static verification

- `npm run typecheck` — passed.
- `npm test -- --run` — 25/25 passed.
- Focused ESLint for Results, Review and Review tests — passed.
- `npm run build` — passed.
- `npx playwright test tests/e2e/review.spec.ts --list` — passed; 4 workflows discovered.
- Owned-path diff check — passed.
- Playwright execution was not run from this worker, per the shared-port rule.

## Integrator handoff

Run:

```bash
npx playwright test tests/e2e/review.spec.ts --project=desktop-chrome --reporter=line --output=test-results/review-phase-2 --trace=off
```

All four workflows must pass. Then run the full regression gate and regenerate the matching 1440 × 900 Results/Review evidence before promoting visual parity. Per-question timing, cohort analytics, official scaled marks and unobserved selected-state styling remain deliberately unavailable/unverified.
