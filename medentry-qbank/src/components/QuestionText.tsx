import { createElement, Fragment, memo, type ReactNode } from 'react';
import { decodeHTMLStrict } from 'entities';
import { parseDocument } from 'htmlparser2';
import katex from 'katex';
import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({ html: true, breaks: true });

// Protect TeX before Markdown interprets its underscores, brackets or escapes.
// A single dollar must hug the expression and cannot close before a price.
const formula = /\\\(([\s\S]{1,4096}?)\\\)|\\\[([\s\S]{1,4096}?)\\\]|\$\$([\s\S]{1,4096}?)\$\$|\$(?![\s$])([^$\n]{1,4096}?)(?<!\s)\$(?![\d$])/y;
const bareCommand = /\\(?:[dt]?frac\s*\{(?:[^{}]|\{[^{}]*\})*\}\s*\{(?:[^{}]|\{[^{}]*\})*\}|sqrt(?:\[\d+\])?\s*\{(?:[^{}]|\{[^{}]*\})*\}|(?:times|div|pm|neq|leq?|geq?|pi|approx|degree|infty|cdot)\b)/y;
markdown.inline.ruler.before('escape', 'equation', (state, silent) => {
  if (state.src[state.pos] !== '\\' && state.src[state.pos] !== '$') return false;
  formula.lastIndex = bareCommand.lastIndex = state.pos;
  const match = formula.exec(state.src) ?? bareCommand.exec(state.src);
  if (!match || state.pos + match[0].length > state.posMax) return false;
  if (!silent) {
    const token = state.push('equation', '', 0);
    token.content = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[0];
    token.block = Boolean(match[2] || match[3]);
  }
  state.pos += match[0].length;
  return true;
});
markdown.inline.ruler.before('emphasis', 'multiplication', (state, silent) => {
  if (state.src[state.pos] !== '*' || !/[A-Za-z0-9]\*[A-Za-z0-9]/.test(state.src.slice(state.pos - 1, state.pos + 2))) return false;
  if (!silent) state.pending += '*';
  state.pos++;
  return true;
});
markdown.renderer.rules.equation = (tokens, index) => {
  const { block, content } = tokens[index];
  const tag = block ? 'display-tex' : 'inline-tex';
  return '<' + tag + '>' + markdown.utils.escapeHtml(decodeHTMLStrict(content)) + '</' + tag + '>';
};

const inlineTags = new Set(['strong', 'em', 'u', 's', 'del', 'sub', 'sup', 'code', 'mark', 'small']);
const blocks = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ol', 'ul', 'li',
  'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td']);
const ignored = new Set(['iframe', 'object', 'embed', 'svg', 'form', 'button', 'template', 'annotation', 'annotation-xml']);
const mathTags = new Set(['math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'mtext', 'mspace', 'mstyle',
  'mfrac', 'msqrt', 'mroot', 'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover', 'mpadded',
  'mphantom', 'mtable', 'mtr', 'mtd', 'menclose']);
const mathAttributes = new Set(['display', 'mathvariant', 'fence', 'stretchy', 'accent', 'accentunder',
  'columnalign', 'columnspacing', 'rowspacing', 'displaystyle', 'scriptlevel', 'linethickness', 'lspace', 'rspace']);

type Nodes = ReturnType<typeof parseDocument>['children'];

function equation(tex: string, displayMode: boolean): ReactNode {
  if (tex.length > 4096) return tex;
  try {
    const markup = katex.renderToString(tex, {
      displayMode, output: 'mathml', trust: false, maxExpand: 200, maxSize: 20, strict: 'ignore',
    });
    return renderNodes(parseDocument(markup).children, false);
  } catch {
    // A malformed formula must never prevent a student from answering.
    return tex;
  }
}

// Neither source markup nor parser output goes into the live DOM. Only
// whitelisted elements and presentation attributes are rebuilt in React.
function renderNodes(nodes: Nodes, block: boolean, depth = 0): ReactNode {
  if (depth > 64) return null;
  return nodes.map((node, key): ReactNode => {
    if (node.type === 'text') return node.data;
    if (node.type !== 'tag' || ignored.has(node.name)) return null;
    const { name, attribs } = node;
    if (name === 'br') return <br key={key} />;
    if (name === 'inline-tex' || name === 'display-tex') {
      const text = node.children.map(child => child.type === 'text' ? child.data : '').join('');
      return <Fragment key={key}>{equation(text, name === 'display-tex')}</Fragment>;
    }
    let children = renderNodes(node.children, block, depth + 1);
    if (mathTags.has(name)) {
      const attrs = Object.fromEntries(Object.entries(attribs).filter(([attr]) => mathAttributes.has(attr)));
      return createElement(name, { ...attrs, key }, children);
    }
    const tag = name === 'b' ? 'strong' : name === 'i' ? 'em' : name;
    // Some editors represent emphasis with spans. Never copy the style string.
    if (tag === 'span' && attribs.style) {
      if (/\bfont-weight:\s*(bold|[7-9]00)\b/i.test(attribs.style)) children = <strong>{children}</strong>;
      if (/\bfont-style:\s*italic\b/i.test(attribs.style)) children = <em>{children}</em>;
      if (/\btext-decoration(?:-line)?:\s*underline\b/i.test(attribs.style)) children = <u>{children}</u>;
    }
    if (inlineTags.has(tag)) return createElement(tag, { key }, children);
    if (blocks.has(tag)) {
      if (!block) return <Fragment key={key}>{key > 0 && <br />}{children}</Fragment>;
      const props: Record<string, unknown> = { key };
      const style = attribs.style ?? '';
      const align = (/(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)\b/i.exec(style)?.[1] ?? attribs.align)?.toLowerCase();
      const indent = /(?:^|;)\s*text-indent\s*:\s*((?:\d{1,3}(?:\.\d+)?|\.\d+)(?:px|em|rem|pt|%))\s*(?:;|$)/i.exec(style)?.[1];
      const presentation: { textAlign?: string; textIndent?: string } = {};
      if (align && /^(left|center|right|justify)$/.test(align)) presentation.textAlign = align;
      if (tag === 'p' && indent) presentation.textIndent = 'min(' + indent + ', 50%)';
      if (presentation.textAlign || presentation.textIndent) props.style = presentation;
      if (tag === 'ol' && /^-?\d{1,6}$/.test(attribs.start)) props.start = Number(attribs.start);
      if (tag === 'li' && /^-?\d{1,6}$/.test(attribs.value)) props.value = Number(attribs.value);
      if (tag === 'th' || tag === 'td') {
        if (/^[1-9]\d?$/.test(attribs.colspan)) props.colSpan = Number(attribs.colspan);
        if (/^[1-9]\d?$/.test(attribs.rowspan)) props.rowSpan = Number(attribs.rowspan);
      }
      return createElement(tag, props, children);
    }
    return <Fragment key={key}>{children}</Fragment>;
  });
}

type TextProps = { text: string | null | undefined; block?: boolean };

export const QuestionText = memo(function QuestionText({ text, block = false }: TextProps) {
  if (text == null) return null;
  const source = text.replace(/\r\n?/g, '\n')
    // Undo one extra export escape only inside paired, doubled TeX delimiters.
    .replace(/\\\\\([\s\S]{1,4096}?\\\\\)|\\\\\[[\s\S]{1,4096}?\\\\\]/g,
      run => run.replaceAll('\\\\', '\\'))
    .replace(/&amp;(?=(?:#\d+|#x[\da-f]+|[a-z]+);)/gi, '&')
    .replace(/&lt;(\/?(?:strong|em|b|i|u|sub|sup|p)|br\s*\/?)&gt;/gi, '<$1>')
    // A<B>C is a comparison, even though B alone is a valid HTML tag.
    .replace(/(?<=[a-z\d])<([a-z])>(?=[a-z\d])/gi, (tag, letter: string) =>
      text.includes('</' + letter + '>') ? tag : '&lt;' + letter + '&gt;');
  const htmlBlocks = /<(?:p|div|h[1-6]|table|ol|ul|blockquote)\b/i.test(source);
  const markdownBlocks = /^(?:#{1,6} |[-*+] |\d+\. .*\n\d+\. |\|.*\|\n\|[\s:|-]+\|)/m.test(source);
  if (block && markdownBlocks && !htmlBlocks) {
    return renderNodes(parseDocument(markdown.render(source).trimEnd().replace(/>\n(?=<)/g, '>')).children, true);
  }
  const inline = (line: string) => {
    if (!/[<&\\*_~`[$\n]/.test(line)) return line;
    // In HTML a source newline is a space. Preserve authored line breaks
    // and avoid inserting a spare text node between adjacent paragraphs.
    const formatted = markdown.renderInline(line);
    const markup = htmlBlocks ? formatted
      .replace(/(<\/(?:p|div|h[1-6]|li|tr|td|th)>|<br\s*\/?>)<br>\n/gi, '$1')
      .replaceAll('<br>\n', ' ') : formatted.replaceAll('<br>\n', '<br>');
    return renderNodes(parseDocument(markup).children, block);
  };
  if (!block || htmlBlocks) return inline(source);
  if (/(?:\\\[|\$\$)[\s\S]*\n[\s\S]*(?:\\\]|\$\$)/.test(source)) return <p>{inline(source)}</p>;
  return source.split('\n').map((line, index) => <p key={index}>{inline(line)}</p>);
});
