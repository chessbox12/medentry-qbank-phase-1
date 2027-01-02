import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { borderProbes, captureDiagnosis, captureStateErrors } from '../../scripts/visual-state.js';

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

test('a transition archive must be pinned and cannot supply the settled landmarks', () => {
  const manifest = JSON.parse(readFileSync('evaluation/visual-manifest.json', 'utf8'));
  const category = manifest.comparisons.find((entry: { id: string }) => entry.id === 'practice-category');
  const historical = { ...category.historicalFrame, fileDigest: category.historicalFrame.sha256 };
  const edges = borderProbes(category.settledBorders);
  expect(edges).toHaveLength(5196);
  const landmarks = [...probes, ...edges];
  const archive = syntheticImage(700), current = syntheticImage();
  for (const p of historical.probes) archive.data.set([...p.rgb, 255], 4 * (archive.width * p.y + p.x));
  for (const p of edges) current.data.set([...p.rgb, 255], 4 * (current.width * p.y + p.x));
  const dimensions: [number, number] = [1440, 1130];
  expect(captureStateErrors(archive, current, landmarks, dimensions, historical)).toEqual([]);
  expect(captureStateErrors(archive, current, landmarks, dimensions)).toContain('reference resting All card top');
  expect(captureStateErrors(archive, archive, landmarks, dimensions, historical)).toContain('actual hovered second card top');
  expect(captureStateErrors(current, current, landmarks, dimensions, historical)).toHaveLength(3);
  expect(captureStateErrors(archive, current, landmarks, dimensions, { ...historical, fileDigest: 'changed' })).toHaveLength(1);
  current.data[4 * (1440 * 400 + 1383)] = 0;
  expect(captureStateErrors(archive, current, landmarks, dimensions, historical)).toEqual(['actual card 3 right']);
  expect(() => borderProbes([{ ...category.settledBorders[0], radius: 37 }])).toThrow();
});

test('distinguishes an obsolete reference from a regression without ignoring either', () => {
  const current = syntheticImage(), other = syntheticImage(4);
  expect(captureDiagnosis(captureStateErrors(other, current, probes))).toContain('Recapture the reference privately');
  expect(captureDiagnosis(captureStateErrors(current, other, probes))).toContain('Inspect the current layout');
  expect(captureDiagnosis(captureStateErrors(other, other, probes))).toContain('Both images');
  expect(captureDiagnosis(captureStateErrors(current, current, probes))).toBe('');
});

test('a stale local image cannot certify either the current layout or a new capture', () => {
  expect(captureDiagnosis(['reference card top'], true)).toContain('Recapture the reference privately');
  expect(captureDiagnosis(['actual card top'], true)).toContain('Refresh the local image');
  expect(captureDiagnosis([], true)).toContain('Refresh the local image');
});

test('all comparisons reject stale shell, theme or question data renders', () => {
  const manifest = JSON.parse(readFileSync('evaluation/visual-manifest.json', 'utf8'));
  expect(manifest.sharedSources).toEqual(expect.arrayContaining([
    'src/components/Shell.tsx', 'src/components/HeaderMenus.tsx', 'src/styles/header-menus.css',
    'src/theme.ts', 'src/theme-palette.ts', 'src/profile.ts', 'src/calendarResources.ts', 'src/studyTime.ts', 'vite.config.ts',
    'package-lock.json', 'src/admissions.ts', 'src/trainers/model.ts', 'server/index.ts', 'server/db.ts',
    'server/response-validation.ts', 'server/question-source.ts', 'server/scoring.ts', 'src/historyDate.ts',
    'src/fullMock/mock.css', 'src/adaptivePractice.ts', 'server/practice-clock.ts',
  ]));
});

test('changes to chart styles, review controls and Practice tiles invalidate their own captures', () => {
  const manifest = JSON.parse(readFileSync('evaluation/visual-manifest.json', 'utf8'));
  const sources = (id: string) => manifest.comparisons.find((entry: { id: string }) => entry.id === id).sources;
  expect(sources('attempt-details')).toContain('src/styles/question-timing.css');
  expect(sources('attempt-details')).toContain('src/historyReturn.ts');
  expect(sources('answer-review')).toEqual(expect.arrayContaining([
    'src/historyReturn.ts', 'src/components/QuestionText.tsx', 'src/components/QuestionTable.tsx',
    'src/reviewGuide.ts', 'src/studyGuide.ts',
    'src/components/PracticeChart.tsx', 'src/components/ReviewReport.tsx', 'src/components/ReviewGuide.tsx',
    'src/styles/review-report.css', 'src/styles/question-timing.css', 'src/trainers/calculator.ts',
  ]));
  expect(sources('practice-category')).toContain('src/pages/Practice.tsx');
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
