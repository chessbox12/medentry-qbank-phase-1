import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

const { QuestionText } = await import('../../src/components/' + 'QuestionText.tsx');
const render = (text: string, block = false) =>
  renderToStaticMarkup(createElement(QuestionText, { text, block }));

describe('question and review text', () => {
  it('preserves literal prices, calculations, identifiers and paragraph boundaries', () => {
    const text = 'A_B_C costs $4,000. $120 − $30 = $90. 3 * 4 * 5 = 60.';
    expect(render(text)).toBe(text);
    expect(render('First.\r\n\r\nSecond.', true)).toBe('<p>First.</p><p></p><p>Second.</p>');
    expect(render('1 < x > 0 & y ≤ 2')).toBe('1 &lt; x &gt; 0 &amp; y ≤ 2');
    expect(render('A  B')).toBe('A  B');
    expect(render('3*4*5 and x<y>z or 3<a>1')).toBe('3*4*5 and x&lt;y&gt;z or 3&lt;a&gt;1');
    expect(render('A<b>B</b>C')).toBe('A<strong>B</strong>C');
  });

  it('keeps emphasis, breaks and decoded symbols on the same text run', () => {
    expect(render('**Choose** the _least_ <u>likely</u>.<br />H<sub>2</sub>O'))
      .toBe('<strong>Choose</strong> the <em>least</em> <u>likely</u>.<br/>H<sub>2</sub>O');
    expect(render('<p><b>Only</b> <i>one</i></p><p>x<sup>2</sup> &le; &#x3c0; &times; 2</p>', true))
      .toBe('<p><strong>Only</strong> <em>one</em></p><p>x<sup>2</sup> ≤ π × 2</p>');
    expect(render('A &amp; B, 5 &lt; 6, 10 &gt; 8')).toBe('A &amp; B, 5 &lt; 6, 10 &gt; 8');
    expect(render(String.raw`\*literal\* and \$25`)).toBe('*literal* and $25');
    expect(render('&lt;strong&gt;A&lt;/strong&gt; &amp;lt; B')).toBe('<strong>A</strong> &lt; B');
    expect(render('<span style="text-decoration:underline; font-weight:700">Only</span>'))
      .toBe('<u><strong>Only</strong></u>');
    expect(render('<p>One</p>\n<p>Two</p>', true)).toBe('<p>One</p><p>Two</p>');
  });

  it('renders table and list structures without wrapping them in a paragraph', () => {
    const output = render('<ul><li>Blue</li><li>Red</li></ul><table><tbody><tr><td>6</td></tr></tbody></table>', true);
    expect(output).toContain('<ul><li>Blue</li><li>Red</li></ul>');
    expect(output).toContain('<table><tbody><tr><td>6</td></tr></tbody></table>');
    expect(output).not.toMatch(/<p><(?:table|ul)>/);
    expect(render('- **First**\n- Second', true)).toBe('<ul><li><strong>First</strong></li><li>Second</li></ul>');
    expect(render('| A | B |\n|---|---|\n| 1 | 2 |', true)).toContain('<tr><td>1</td><td>2</td></tr>');
  });

  it('preserves HTML line wrapping, paragraph indentation and numbered lists', () => {
    expect(render('<p>Word\nwrapped <em>over</em>\ntwo lines</p>\n<p>New<br>\nline</p>', true))
      .toBe('<p>Word wrapped <em>over</em> two lines</p><p>New<br/>line</p>');
    expect(render('<p style="text-indent: 2em; text-align: CENTER; color:red">First</p>', true))
      .toBe('<p style="text-align:center;text-indent:min(2em, 50%)">First</p>');
    expect(render('<ol start="3"><li>Three</li><li value="7">Seven</li></ol>', true))
      .toBe('<ol start="3"><li>Three</li><li value="7">Seven</li></ol>');
    expect(render('<p style="text-indent:url(https://invalid.example)">Body</p>', true)).toBe('<p>Body</p>');
    expect(render('\\\\(x^2 + \\\\frac{3}{4}\\\\)')).toContain('<mfrac>');
  });

  it('uses native math for TeX without interpreting money as algebra', () => {
    const output = render(String.raw`$150 − $25 = $125. \(a_1=\frac{3}{4}\) and $x^2$ and \[\sqrt{5}\]`);
    expect(output).toContain('$150 − $25 = $125.');
    expect(output).toContain('<mfrac>');
    expect(output).toContain('<msub>');
    expect(output).toContain('<msup>');
    expect(output).toContain('<math display="block">');
    expect(output).toContain('<msqrt>');
    expect(output).not.toMatch(/\\frac|\\sqrt|annotation/);
    expect(render(String.raw`\(\href{https://invalid.example}{X}\)`)).not.toMatch(/<a |https:/);
    expect(render(String.raw`An incomplete \(\frac{3}\) remains readable.`)).toContain('remains readable.');
    expect(render(String.raw`\frac{a}{b}`)).toContain('<mfrac>');
    expect(render('\\[\nx^2\n\\]', true)).toContain('<math display="block">');
  });

  it('does not expose source tags, links, attributes or embedded content to the browser', () => {
    const output = render('<p style="background:url(https://invalid.example)" onclick="bad()">OK ' +
      '<a href="https://invalid.example">here</a><img src="https://invalid.example" onerror="bad()"/>' +
      '<script>bad()</script><svg onload="bad()"></svg></p>', true);
    expect(output).toContain('OK here');
    expect(output).not.toMatch(/bad\(\)|https:|onload|onerror|<script|<a |<img|<svg|style=/);
  });
});
