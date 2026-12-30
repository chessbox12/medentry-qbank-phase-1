import { crc32 } from 'node:zlib';
import { expect, it } from 'vitest';

const { generateWorkbook } = await import('../../src/' + 'analyticsWorkbook.ts');
const { analyticsCsv } = await import('../../src/' + 'analytics.ts');

function unpack(bytes: Uint8Array) {
  const zip = Buffer.from(bytes);
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  let cursor = zip.readUInt32LE(end + 16);
  expect(cursor + zip.readUInt32LE(end + 12)).toBe(end);
  const parts = new Map<string, string>();
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    expect(zip.readUInt32LE(cursor)).toBe(0x02014b50);
    const local = zip.readUInt32LE(cursor + 42);
    expect(zip.readUInt32LE(local)).toBe(0x04034b50);
    expect(zip.readUInt16LE(local + 8)).toBe(0);
    const size = zip.readUInt32LE(cursor + 24);
    const length = zip.readUInt16LE(cursor + 28);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + length);
    const start = local + 30 + length;
    const content = zip.subarray(start, start + size);
    expect(crc32(content)).toBe(zip.readUInt32LE(cursor + 16));
    expect(crc32(content)).toBe(zip.readUInt32LE(local + 14));
    parts.set(name, content.toString('utf8'));
    cursor += 46 + length;
  }
  expect(cursor).toBe(end);
  return parts;
}

it('writes an empty Raw Results sheet with the same column order as CSV', () => {
  const parts = unpack(generateWorkbook([]));
  expect(parts.size).toBe(5);
  expect(parts.get('xl/workbook.xml')).toContain('name="Raw Results"');
  const xml = parts.get('xl/worksheets/sheet1.xml')!;
  expect(Array.from(xml.matchAll(/<t [^>]+>([^<]*)<\/t>/g), m => m[1])).toEqual(analyticsCsv([]).trim().split(','));
  expect(xml).toContain('ref="A1:J1"');
});

it('stores numeric marks and positions, literal text and no private annotations', () => {
  const item = {
    label: '=1+2', activityType: 'full', date: '2026-01-02', number: 1, section: 'DM',
    category: 'A&B <方法> ✨', outcome: 'partial', earned: 0.75, possible: 1, bookmarked: true,
    attemptId: 'private ID', reason: 'private reason', durationSeconds: 89897,
  };
  const parts = unpack(generateWorkbook([item, { ...item, label: '</t><f>1</f>', bookmarked: false }]));
  const xml = parts.get('xl/worksheets/sheet1.xml')!;
  expect(xml).toContain('r="C2" t="inlineStr"><is><t xml:space="preserve">=1+2</t>');
  expect(xml).toContain('A&amp;B &lt;方法&gt; ✨');
  expect(xml).toContain('r="D2" t="n"><v>1</v>');
  expect(xml).toContain('r="H2" t="n"><v>0.75</v>');
  expect(xml).toContain('r="I2" t="n"><v>1</v>');
  expect(xml).toContain('>Yes</t>');
  expect(xml).toContain('>No</t>');
  expect([...parts.values()].join('')).not.toMatch(/<f>|private|89897/);
});
