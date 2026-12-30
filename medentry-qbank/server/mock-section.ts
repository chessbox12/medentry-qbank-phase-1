// A question index is relative to one section. A delayed action from a
// different tab must never be applied to the section that replaced it.
export class MockSectionConflict extends Error {
  constructor() {
    super('This mock section has changed. Reload the attempt to continue.');
  }
}

export function assertMockSection(expected: unknown, current: number, canWrite = true) {
  // Older clients and review annotations did not include a section index.
  if (expected !== undefined && (expected !== current || !canWrite)) throw new MockSectionConflict();
}
