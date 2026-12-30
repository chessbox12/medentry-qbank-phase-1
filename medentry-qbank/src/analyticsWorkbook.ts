import type { AnalyticsRow } from './analytics.js';

const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

// ZIP method 0 stores each UTF-8 XML part directly. The central directory
// repeats its size and checksum and points back to its local header.
function archive(parts: Record<string, string>) {
  const files = Object.entries(parts).map(([name, xml]) => ({
    name: encoder.encode(name), bytes: encoder.encode(xml),
  }));
  const size = files.reduce((n, f) => n + 30 + 46 + 2 * f.name.length + f.bytes.length, 22);
  if (size > 0xffffffff) throw new RangeError('Workbook exceeds the ZIP size limit.');
  const output = new Uint8Array(size);
  const view = new DataView(output.buffer);
  let offset = 0;
  const u16 = (n: number) => { view.setUint16(offset, n, true); offset += 2; };
  const u32 = (n: number) => { view.setUint32(offset, n, true); offset += 4; };
  const write = (bytes: Uint8Array) => { output.set(bytes, offset); offset += bytes.length; };
  const directory = files.map(({ name, bytes }) => {
    const start = offset;
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    function fields() {
      u16(20); u16(0); u16(0); u16(0); u16(33); // stored, 1980-01-01
      u32(~crc); u32(bytes.length); u32(bytes.length); u16(name.length); u16(0);
    }
    u32(0x04034b50); fields(); write(name); write(bytes);
    return () => {
      u32(0x02014b50); u16(20); fields();
      u16(0); u16(0); u16(0); u32(0); u32(start); write(name);
    };
  });
  const start = offset;
  for (const entry of directory) entry();
  const length = offset - start;
  u32(0x06054b50); u16(0); u16(0); u16(files.length); u16(files.length);
  u32(length); u32(start); u16(0);
  return output;
}

function literal(text: string) {
  return text.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/_x[0-9a-f]{4}_/gi, match => '_x005F' + match)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\r', '&#13;');
}

function row(number: number, fields: (string | number)[]) {
  const cells = fields.map((value, column) => {
    const ref = String.fromCharCode(65 + column) + number;
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}" t="n"><v>${value}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${literal(String(value))}</t></is></c>`;
  });
  return `<row r="${number}">${cells.join('')}</row>`;
}

export function generateWorkbook(rows: AnalyticsRow[]): Uint8Array<ArrayBuffer> {
  if (rows.length >= 1_048_576) throw new RangeError('Too many results for one worksheet.');
  const ns = 'http://schemas.openxmlformats.org/';
  const sheet = ns + 'spreadsheetml/2006/main';
  const rel = ns + 'officeDocument/2006/relationships';
  const pkg = ns + 'package/2006/';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const links = (type: string, target: string) =>
    `<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;
  const header = row(1, ['Date', 'Activity', 'Label', 'Question', 'Section', 'Category', 'Outcome', 'Earned', 'Possible', 'Bookmarked']);
  const body = rows.map((r, i) => row(i + 2, [r.date, r.activityType, r.label, r.number, r.section,
    r.category, r.outcome, r.earned, r.possible, r.bookmarked ? 'Yes' : 'No'])).join('');
  return archive({
    '[Content_Types].xml': `<Types xmlns="${pkg}content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}worksheet+xml"/>
    </Types>`,
    '_rels/.rels': links('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Raw Results" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': links('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${sheet}"><cols><col min="1" max="3" width="28" customWidth="1"/><col min="4" max="10" width="18" customWidth="1"/></cols><sheetData>${header}${body}</sheetData><autoFilter ref="A1:J${rows.length + 1}"/></worksheet>`,
  });
}
