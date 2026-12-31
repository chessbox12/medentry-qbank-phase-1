type Raster = { width: number; height: number; data: Uint8Array };
type Probe = { name: string; x: number; y: number; rgb: number[] };
type Border = Omit<Probe, 'name'> & { width: number; height: number; radius: number };

// Numeric measurements from the settled 1440 × 1130 view, not a replacement
// screenshot. Check every opaque pixel on all four straight edges.
export function borderProbes(borders: Border[]): Probe[] {
  const probes: Probe[] = [];
  for (const [i, { x, y, width, height, radius, rgb }] of borders.entries()) {
    if (![x, y, width, height, radius].every(Number.isInteger) || radius < 0 || Math.min(width, height) <= 2 * radius) {
      throw new Error('Invalid card dimensions');
    }
    const name = 'card ' + (i + 1);
    for (let dx = radius; dx < width - radius; ++dx) {
      probes.push({ name: name + ' top', x: x + dx, y, rgb }, { name: name + ' bottom', x: x + dx, y: y + height - 1, rgb });
    }
    for (let dy = radius; dy < height - radius; ++dy) {
      probes.push({ name: name + ' left', x, y: y + dy, rgb }, { name: name + ' right', x: x + width - 1, y: y + dy, rgb });
    }
  }
  return probes;
}

// A page-wide average can hide a displaced one-pixel border or a different
// hover state. Require both captures to show the same measured UI landmarks.
export function captureStateErrors(reference: Raster, actual: Raster, probes: Probe[] = [], expected?: [number, number],
  historical?: { sha256: string; probes: Probe[]; fileDigest: string }) {
  const errors = new Set<string>();
  if (historical && (historical.fileDigest !== historical.sha256 || !historical.probes?.length || !probes.length)) {
    errors.add('reference historical frame changed or lacks measurements');
  }
  for (const [side, image] of Object.entries({ reference, actual })) {
    if (expected && (image.width !== expected[0] || image.height !== expected[1])) {
      errors.add(`${side} must be ${expected.join('x')}`);
    }
    // Only the pinned entry-animation archive has a distinct set of landmarks.
    // New same-state PNG pairs must both pass all the settled measurements.
    const landmarks = side === 'reference' && historical ? historical.probes : probes;
    for (const { name, x, y, rgb } of landmarks) {
      const offset = 4 * (image.width * y + x);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= image.width || y < 0 || y >= image.height
        || rgb.length !== 3 || image.data[offset + 3] !== 255
        || rgb.some((channel, index) => image.data[offset + index] !== channel)) {
        errors.add(`${side} ${name}`);
      }
    }
  }
  return [...errors];
}

export function captureDiagnosis(errors: string[], stale = false) {
  const reference = errors.some(message => message.startsWith('reference '));
  const actual = errors.some(message => message.startsWith('actual '));
  if (stale && reference) return 'Recapture the reference privately and refresh the local image before comparing pixels.';
  if (stale) return 'Refresh the local image before judging the current layout.';
  if (reference && actual) return 'Both images miss the required state. Inspect both captures before comparing pixels.';
  if (reference) return 'The new capture meets the landmarks. Recapture the reference privately in the same state.';
  if (actual) return 'The reference meets the landmarks. Inspect the current layout and interaction state.';
  return '';
}
