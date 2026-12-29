import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/import/**/*.test.ts'],
    environment: 'node',
    // Several security checks launch bounded child processes and the exhaustive
    // passage-selection oracle covers 1,365 synthetic combinations. Keep the
    // suite deterministic on a loaded workstation without removing those gates.
    // Running those files in parallel can starve the supervisor lifecycle
    // checks badly enough that their bounded child processes hit false timeouts.
    fileParallelism: false,
    // The workstation clock can jump while long browser/data capture jobs are
    // active. Child-process tests keep their own much tighter execution limits;
    // this outer allowance prevents a clock jump from misclassifying them.
    testTimeout: 120_000,
  },
});
