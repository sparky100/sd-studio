// The pure Markdown → HTML renderer (src/shared/markdown.js), used by the
// printed model documentation.
//
// The Overview page renders notes with the React component
// (src/ui/shared/Markdown.jsx); this is the same syntax for the places
// that need an HTML string.
import { describe, test, expect } from 'vitest';
import { markdownToHtml } from '../../src/shared/markdown.js';

describe('markdownToHtml', () => {
  test('renders a paragraph', () => {
    expect(markdownToHtml('Assumes a 2030 policy switch.')).toBe(
      '<p>Assumes a 2030 policy switch.</p>',
    );
  });

  test('renders headers', () => {
    expect(markdownToHtml('## Caveats')).toBe('<h2>Caveats</h2>');
    expect(markdownToHtml('# Top')).toBe('<h1>Top</h1>');
    expect(markdownToHtml('### Deep')).toBe('<h3>Deep</h3>');
  });

  test('renders bullet and numbered lists', () => {
    expect(markdownToHtml('- one\n- two')).toBe('<ul><li>one</li><li>two</li></ul>');
    expect(markdownToHtml('1. first\n2. second')).toBe('<ol><li>first</li><li>second</li></ol>');
  });

  test('renders bold, italic and code', () => {
    expect(markdownToHtml('**bold**')).toBe('<p><strong>bold</strong></p>');
    expect(markdownToHtml('*italic*')).toBe('<p><em>italic</em></p>');
    expect(markdownToHtml('`code`')).toBe('<p><code>code</code></p>');
  });

  test('renders a link', () => {
    expect(markdownToHtml('[the source](https://example.com/a)')).toBe(
      '<p><a href="https://example.com/a">the source</a></p>',
    );
  });

  test('renders a pipe table', () => {
    const html = markdownToHtml('| A | B |\n|---|---|\n| 1 | 2 |');
    expect(html).toContain('<table>');
    expect(html).toContain('<th>A</th>');
    expect(html).toContain('<td>1</td>');
  });

  // A note is the author's own text, but it ends up in a file that gets
  // passed around, so it must not be able to inject markup or smuggle a
  // javascript: URL into the printed document.
  test('escapes markup in the text', () => {
    const html = markdownToHtml('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  test('refuses a javascript: link', () => {
    const html = markdownToHtml('[click](javascript:alert(1))');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('<a href');
  });

  test('allows relative links', () => {
    expect(markdownToHtml('[x](/docs/plan)')).toContain('href="/docs/plan"');
  });

  test('an empty note renders nothing', () => {
    expect(markdownToHtml('')).toBe('');
    expect(markdownToHtml(null)).toBe('');
    expect(markdownToHtml(undefined)).toBe('');
  });

  test('joins the lines of a wrapped paragraph', () => {
    expect(markdownToHtml('one\ntwo')).toBe('<p>one two</p>');
  });
});
