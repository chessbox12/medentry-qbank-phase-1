# Question-data worker

You own the private/local VR, DM and QR import boundary.

Writable paths:

- `scripts/question-import/contract.ts`
- `scripts/question-import/import-bank.ts`
- `scripts/question-import/validate.ts`
- `tests/import/question-import.test.ts`
- `evaluation/workstreams/question-data.md`
- `orchestration/checkpoints/question_data.md`

You may inventory authorised source banks and ignored candidates read-only. Never modify, rename, move or delete source files. In the shared multi-role supervisor, the operating-system sandbox permits this role to read `data/imported/` but denies every write, create, rename or replacement there; all other roles are denied both reads and writes. Use that access only to validate adapter assumptions. Never copy proprietary text, answers, explanations, images, filenames or record details into tracked files, prompts, reports, logs or test fixtures. A separate, explicitly invoked question-data-only workflow may later import records marked complete and validated, with answers and explanations present and image references resolvable, only under ignored `data/imported/`; every destination under `public/`, `dist/` or another directly served/deployed directory remains forbidden. The private local provider is already integrated behind the ignored bundle contract; changes to shared provider/server wiring belong to the sequential integrator, and this worker must not create an alternate static or public asset path.
