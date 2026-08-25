import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MarkdownContent } from '../../src/ui/shared/HelpAssistant.jsx';

// Regression: the Help Assistant's own minimal markdown renderer only
// recognised numbered/bulleted lists and **bold** — a "## Heading" line
// (something longer AI answers reach for even though the system prompt
// doesn't ask for it) rendered as a literal "## Heading" paragraph instead
// of a heading. See src/ui/shared/HelpAssistant.jsx's MarkdownContent.

const d = { text: '#111', accent: '#2E5C8A' };

afterEach(cleanup);

describe('HelpAssistant MarkdownContent — headers', () => {
  test('a "## " line renders as a heading, not literal hashes', () => {
    render(<MarkdownContent text="## Getting started" d={d} />);
    expect(screen.getByText('Getting started')).toBeTruthy();
    expect(screen.queryByText(/##/)).toBeNull();
  });

  test('#, ##, and ### all strip their hashes and render the heading text', () => {
    render(<MarkdownContent text={'# One\n## Two\n### Three'} d={d} />);
    expect(screen.getByText('One')).toBeTruthy();
    expect(screen.getByText('Two')).toBeTruthy();
    expect(screen.getByText('Three')).toBeTruthy();
  });

  test('heading levels get distinct font sizes (largest for #, smallest for ###)', () => {
    render(<MarkdownContent text={'# One\n## Two\n### Three'} d={d} />);
    const h1 = screen.getByText('One').closest('div');
    const h2 = screen.getByText('Two').closest('div');
    const h3 = screen.getByText('Three').closest('div');
    const px = (el) => parseFloat(el.style.fontSize);
    expect(px(h1)).toBeGreaterThan(px(h2));
    expect(px(h2)).toBeGreaterThan(px(h3));
  });

  test('a header line can still contain **bold** inline formatting', () => {
    render(<MarkdownContent text="## The **Run** tab" d={d} />);
    const strong = screen.getByText('Run');
    expect(strong.tagName).toBe('STRONG');
  });

  test('a bare "#" without a following space is left as ordinary text (not misdetected as a header)', () => {
    render(<MarkdownContent text="#hashtag not a header" d={d} />);
    expect(screen.getByText('#hashtag not a header')).toBeTruthy();
  });

  test('lists and bold text still render correctly alongside headers', () => {
    render(<MarkdownContent text={'## Steps\n1. First step\n- A bullet\n**bold** text'} d={d} />);
    expect(screen.getByText('Steps')).toBeTruthy();
    expect(screen.getByText('1.')).toBeTruthy();
    expect(screen.getByText('First step')).toBeTruthy();
    expect(screen.getByText('A bullet')).toBeTruthy();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });
});
