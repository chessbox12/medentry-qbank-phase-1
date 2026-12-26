# MedEntry QBank replication plan

## Goal

Deliver an independently verified Phase 1 reproduction of the complete observable QBank shell and workflows while keeping the temporary fixture bank isolated behind stable data interfaces for Phase 2 import.

## Current architecture

- React route shell: `src/App.tsx`, `src/components/Shell.tsx`
- Practice configuration: `src/pages/Practice.tsx`
- Question engine: `src/pages/Exam.tsx`
- Results/review: `src/pages/Results.tsx`, `src/pages/Review.tsx`
- Mocks/history: `src/pages/Mocks.tsx`, `src/pages/History.tsx`
- Client/API boundary: `src/api.ts`, `server/index.ts`
- Attempt persistence/scoring: `server/db.ts`, `server/scoring.ts`
- Isolated development fixtures: `server/fixtures.ts`
- Browser regression: `tests/e2e/qbank.spec.ts`, `tests/static/static-preview.spec.ts`

## Execution order

### P0 — Actual question-solving interface

1. Inspect live completed/reviewable VR, DM, QR and SJT question states without consuming new attempts.
2. Inventory every renderer, header/footer control, panel behaviour, scroll region, keyboard action and timer state.
3. Replace generic assumptions with renderer-specific verified components.
4. Verify answer selection, correction, flags, navigator states, reload persistence, finish/quit and submission sequences.
5. Add matching-state screenshots and automated interactions.

### P0 — Complete Practice workflow

1. Preserve the measured responsive Subtest grid and 768 px shell breakpoint.
2. Verify Category, timed and untimed configuration at every relevant width.
3. Verify configuration dependencies, transitions and Start Practice behaviour.
4. Verify the full submission sequence into Results and Review.

### P0 — Results and Review Questions

1. Inspect the first post-submission screen and its navigation sequence.
2. Match summary, outcomes, grouping, actions, filters and question review.
3. Match user/correct answer styling, explanations, polls, notes, bookmarks and review navigation.
4. Keep unsupported official analytics explicitly unavailable.

### P1 — Subtest and Full Mocks

1. Inspect catalogues and completed attempts without consuming official attempts.
2. Match instructions, restrictions, timers and question flow.
3. Verify VR → DM → QR → SJT transitions, locking, breaks and recovery.
4. Match results and breakdowns while keeping official definitions disabled until Phase 2.

### P1 — History and persistence

1. Match attempt/question views, filters and empty states.
2. Verify reopening exact questions and every activity type after refresh/new context.
3. Verify retry semantics without mutating submitted results.

### P1 — Shell and visual regression

1. Finish logo, font, top-bar/avatar and remaining icon parity.
2. Verify expanded/collapsed and mobile navigation states.
3. Rebuild same-state reference/local screenshot pairs at all required viewports.
4. Automate geometry, overflow, console and route checks.

## Completion gate

A requirement is complete only when:

- live behaviour has been observed or its unavailability is documented;
- the local state is functional in a real browser;
- visual evidence uses matching viewport and state;
- automated coverage exercises the relevant control and resulting state;
- no console error, broken route, horizontal overflow or dead control remains;
- persistent tracking files are updated;
- `npm run test:all` passes;
- the deployed GitHub Pages build is verified.
