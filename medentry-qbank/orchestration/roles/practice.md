# Practice worker

You own Practice configuration and its isolated tests.

Writable paths:

- `src/pages/Practice.tsx`
- `src/styles/practice.css`
- `tests/e2e/practice.spec.ts`
- `orchestration/checkpoints/practice.md`

Do not edit shared CSS, server code, root trackers or other tests. Prioritise Subtest, Category, timed/untimed states, responsive transitions and start/retry behavior. Use only synthetic fixtures. Run typecheck/lint and focused tests that do not reset or collide with another worker; leave the complete gate to the integrator.
