import { expect, it } from 'vitest';
import { reportDocument, reportImage } from '../../src/chatReport.js';

it('exports only the supplied message as text, with no remote resources', () => {
  const html = reportDocument('  <script>hi</script> & "hi"  ');
  expect(html).toContain('&lt;script&gt;hi&lt;/script&gt; &amp; "hi"');
  expect(html).not.toMatch(/<script|<img|https?:/i);
  expect(html).toContain("default-src 'none'");
  expect(() => reportDocument('  ')).toThrow();
});

it('limits attachments to local JPG and PNG image data', () => {
  expect(reportDocument('issue','data:image/png;base64,QUJD')).toContain('src="data:image/png;base64,QUJD"');
  for (const value of ['data:image/svg+xml;base64,QUJD','data:image/jpeg;base64,abc" onload="a','https://example.org/']) {
    expect(() => reportDocument('issue', value)).toThrow();
  }
});

it('rejects empty, oversized and mislabelled files before decoding', async () => {
  for (const content of ['', new Uint8Array(2500001), 'not an image']) {
    const file = new File([content], 'test.jpg', { type: 'image/jpeg' });
    await expect(reportImage(file)).rejects.toThrow(/JPG or PNG/);
  }
});
