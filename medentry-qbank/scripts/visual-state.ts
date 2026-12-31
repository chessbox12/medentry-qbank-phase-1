type Raster = { width: number; height: number; data: Uint8Array };
type Probe = { name: string; x: number; y: number; rgb: number[] };

// A page-wide average can hide a displaced one-pixel border or a different
// hover state. Require both captures to show the same measured UI landmarks.
export function captureStateErrors(reference: Raster, actual: Raster, probes: Probe[] = [], expected?: [number, number]) {
  const errors: string[] = [];
  if (expected) {
    for (const [side, image] of Object.entries({ reference, actual })) {
      if (image.width !== expected[0] || image.height !== expected[1]) {
        errors.push(`${side} must be ${expected.join('x')}`);
      }
    }
  }
  for (const { name, x, y, rgb } of probes) {
    for (const [side, image] of Object.entries({ reference, actual })) {
      const offset = 4 * (image.width * y + x);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= image.width || y < 0 || y >= image.height
        || rgb.length !== 3 || image.data[offset + 3] !== 255
        || rgb.some((channel, index) => image.data[offset + index] !== channel)) {
        errors.push(`${side} ${name}`);
      }
    }
  }
  return errors;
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
