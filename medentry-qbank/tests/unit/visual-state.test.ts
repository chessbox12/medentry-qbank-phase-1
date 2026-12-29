import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { captureStateErrors } from '../../scripts/visual-state.js';

const probes = [
  { name: 'resting All card top', x: 986, y: 214, rgb: [224, 224, 224] },
  { name: 'hovered second card top', x: 986, y: 302, rgb: [220, 38, 38] },
];

function syntheticImage(offset = 0) {
  const width = 1440, height = 1130;
  const data = new Uint8Array(width * height * 4);
  for (const probe of probes) data.set([...probe.rgb, 255], 4 * (width * (probe.y + offset) + probe.x));
  return { data, width, height };
}

test('Category requires both measured landmarks in the reference and new capture', () => {
  const manifest = JSON.parse(readFileSync('evaluation/visual-manifest.json', 'utf8'));
  expect(manifest.comparisons.find((entry: { id: string }) => entry.id === 'practice-category').stateProbes).toEqual(probes);
  const current = syntheticImage();
  expect(captureStateErrors(current, current, probes)).toEqual([]);
  expect(captureStateErrors(syntheticImage(4), current, probes)).toEqual(probes.map(p => 'reference ' + p.name));
  const resting = syntheticImage();
  resting.data.set([224, 224, 224, 255], (302 * resting.width + 986) * 4);
  expect(captureStateErrors(current, resting, probes)).toEqual(['actual hovered second card top']);
});

test('invalid coordinates cannot wrap to another row or match a transparent pixel', () => {
  const image = syntheticImage();
  const invalid = [{ ...probes[0], x: 1440 + 986, y: 213 }];
  expect(captureStateErrors(image, image, invalid)).toHaveLength(2);
  image.data[4 * (214 * image.width + 986) + 3] = 0;
  expect(captureStateErrors(image, image, probes)).toHaveLength(2);
});

test('identically resized images still have to match the recorded viewport', () => {
  const manifest = JSON.parse(readFileSync('evaluation/visual-manifest.json', 'utf8'));
  for (const { id, expectedDimensions } of manifest.comparisons) {
    expect(expectedDimensions).toEqual([1440, id === 'practice-category' ? 1130 : 900]);
    const image = { width: 1200, height: 900, data: new Uint8Array() };
    expect(captureStateErrors(image, image, [], expectedDimensions)).toHaveLength(2);
    const valid = { ...image, width: expectedDimensions[0], height: expectedDimensions[1] };
    expect(captureStateErrors(valid, valid, [], expectedDimensions)).toEqual([]);
  }
});
