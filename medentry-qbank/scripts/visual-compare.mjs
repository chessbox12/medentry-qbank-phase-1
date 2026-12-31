import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { createHash } from 'node:crypto';
import { borderProbes, captureDiagnosis, captureStateErrors } from './visual-state.ts';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = resolve(projectRoot, process.env.MEDENTRY_VISUAL_MANIFEST ?? 'evaluation/visual-manifest.json');
const outputDir = resolve(projectRoot, 'evaluation/diffs/generated');
const reportPath = resolve(projectRoot, 'evaluation/diffs/latest-run.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
mkdirSync(outputDir, { recursive: true });

const results = [];
let failed = false;

for (const comparison of manifest.comparisons) {
  const referencePath = resolve(projectRoot, comparison.reference);
  const actualPath = resolve(projectRoot, comparison.actual);
  const sourcePaths = [...(manifest.sharedSources ?? []), ...(comparison.sources ?? [])]
    .map((path) => resolve(projectRoot, path));
  if (!existsSync(referencePath) || !existsSync(actualPath) || sourcePaths.some((path) => !existsSync(path))) {
    const missing = [referencePath, actualPath, ...sourcePaths].filter((path) => !existsSync(path));
    results.push({ id: comparison.id, status: 'failed', error: `Missing image or rendering source: ${missing.join(', ')}` });
    failed = true;
    continue;
  }

  const captureTime = statSync(actualPath).mtimeMs;
  const staleSources = sourcePaths.filter(path => statSync(path).mtimeMs > captureTime);
  // Report an obsolete reference on the first run, even when the local image
  // also needs to be regenerated. Never score either image in this state.
  const stale = staleSources.length > 0;
  const problems = stale ? [`Stale local image: ${comparison.actual} predates one or more rendering sources.`] : [];
  const newerSources = staleSources.map(path => path.slice(projectRoot.length + 1));
  function capture(path, side) {
    try { return PNG.sync.read(readFileSync(path)); }
    catch { problems.push(`Could not read the ${side} PNG.`); }
  }
  const reference = capture(referencePath, 'reference');
  const actual = capture(actualPath, 'local');
  if (!reference || !actual) {
    results.push({ id: comparison.id, status: 'failed', error: problems.join(' '), newerSources });
    failed = true;
    continue;
  }
  if (reference.width !== actual.width || reference.height !== actual.height) {
    problems.push(`Dimension mismatch: reference ${reference.width}x${reference.height}, actual ${actual.width}x${actual.height}.`);
  }
  const historical = comparison.historicalFrame && {
    ...comparison.historicalFrame,
    fileDigest: createHash('sha256').update(readFileSync(referencePath)).digest('hex'),
  };
  const landmarks = [...(comparison.stateProbes ?? []), ...borderProbes(comparison.settledBorders ?? [])];
  const stateErrors = captureStateErrors(reference, actual, landmarks, comparison.expectedDimensions, historical);
  if (stateErrors.length) problems.push(`Capture state mismatch: ${stateErrors.join(', ')}.`);
  if (problems.length) {
    const setup = comparison.id === 'practice-category'
      ? ' Use 1440 × 1130 with an unfinished VR practice attempt and hover Reading Comprehension.' : '';
    results.push({ id: comparison.id, status: 'failed',
      error: [...problems, historical && stateErrors.some(s => s.startsWith('reference '))
        ? 'Check the archived frame and its fingerprint.' : captureDiagnosis(stateErrors, stale)].filter(Boolean).join(' ') + setup, newerSources });
    failed = true;
    continue;
  }
  const masks = [...(manifest.identityMasks ?? []), ...(comparison.masks ?? [])];
  const differenceImage = new PNG({ width: reference.width, height: reference.height });
  let absoluteDifference = 0;
  let comparedChannels = 0;
  let changedPixels = 0;
  let comparedPixels = 0;

  for (let y = 0; y < reference.height; y += 1) {
    for (let x = 0; x < reference.width; x += 1) {
      const offset = (y * reference.width + x) * 4;
      const masked = masks.some((mask) => x >= mask.x && x < mask.x + mask.width && y >= mask.y && y < mask.y + mask.height);
      let pixelDifference = 0;
      if (masked) {
        for (const image of [reference, actual]) image.data.fill(255, offset, offset + 4);
      } else {
        for (let channel = 0; channel < 3; channel += 1) {
          const difference = Math.abs(reference.data[offset + channel] - actual.data[offset + channel]);
          absoluteDifference += difference;
          pixelDifference += difference;
          comparedChannels += 1;
        }
        comparedPixels += 1;
        if (pixelDifference / 3 > manifest.sampleDifferenceThreshold) changedPixels += 1;
      }

      const heat = Math.min(255, Math.round(pixelDifference / 3));
      differenceImage.data[offset] = masked ? 245 : 255;
      differenceImage.data[offset + 1] = masked ? 245 : 255 - heat;
      differenceImage.data[offset + 2] = masked ? 245 : 255 - heat;
      differenceImage.data[offset + 3] = 255;
    }
  }

  const meanAbsoluteDifference = absoluteDifference / comparedChannels;
  const changedPixelPercent = (changedPixels / comparedPixels) * 100;
  const status = meanAbsoluteDifference <= comparison.maxMeanAbsoluteDifference && changedPixelPercent <= comparison.maxChangedPixelPercent ? 'passed' : 'failed';
  if (status === 'failed') failed = true;
  const outputPath = resolve(outputDir, `${comparison.id}-difference.png`);
  writeFileSync(outputPath, PNG.sync.write(differenceImage));
  const pair = new PNG({ width: reference.width * 2, height: reference.height });
  PNG.bitblt(reference, pair, 0, 0, reference.width, reference.height, 0, 0);
  PNG.bitblt(actual, pair, 0, 0, actual.width, actual.height, reference.width, 0);
  const pairPath = resolve(outputDir, `${comparison.id}-side-by-side.png`);
  writeFileSync(pairPath, PNG.sync.write(pair));
  results.push({
    id: comparison.id,
    status,
    ...(historical && {
      comparisonScope: 'Historical frame drift only. Settled layout checked independently against live measurements.',
      settledLandmarks: landmarks.length,
      settledScreenshotParity: 'unverified',
    }),
    dimensions: [reference.width, reference.height],
    meanAbsoluteDifference: Number(meanAbsoluteDifference.toFixed(2)),
    maxMeanAbsoluteDifference: comparison.maxMeanAbsoluteDifference,
    changedPixelPercent: Number(changedPixelPercent.toFixed(2)),
    maxChangedPixelPercent: comparison.maxChangedPixelPercent,
    differenceImage: outputPath.slice(projectRoot.length + 1),
    sideBySide: pairPath.slice(projectRoot.length + 1),
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  manifest: manifestPath.slice(projectRoot.length + 1),
  status: failed ? 'failed' : 'passed',
  results,
};
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

for (const result of results) {
  if (result.comparisonScope) console.log(`${result.id}: ${result.comparisonScope} Checked ${result.settledLandmarks} landmarks.`);
  if (result.error) console.error(`FAIL ${result.id}: ${result.error}`);
  else console.log(`${result.status === 'passed' ? 'PASS' : 'FAIL'} ${result.id}: mean=${result.meanAbsoluteDifference}/${result.maxMeanAbsoluteDifference}, changed=${result.changedPixelPercent}%/${result.maxChangedPixelPercent}%`);
}

if (failed) process.exitCode = 1;
