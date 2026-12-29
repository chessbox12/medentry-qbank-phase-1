// Each runtime measures its own elapsed time. No timing decision here depends
// on a timestamp supplied by a browser or on another attempt's clock.
export function newPracticeClock(observedAt?: number) {
  const wall = Date.now();
  const floor = typeof observedAt === 'number' && Number.isSafeInteger(observedAt) ? observedAt : wall;
  let origin = Math.max(wall, floor) - Math.floor(performance.now());
  return () => {
    const elapsed = Math.floor(performance.now());
    origin = Math.max(origin, Date.now() - elapsed);
    return origin + elapsed;
  };
}

// These anchors live only for the running adapter. A restart falls back to the
// stored wall-clock deadline. Finished attempts do not need a clock.
export function practiceClocks() {
  const clocks = new Map<string, () => number>();
  return {
    now(id: string) {
      let clock = clocks.get(id);
      if (!clock) {
        clock = newPracticeClock();
        clocks.set(id, clock);
      }
      return clock();
    },
    release(id: string) { clocks.delete(id); },
    clear() { clocks.clear(); },
  };
}
