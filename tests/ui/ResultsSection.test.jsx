import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsSection from '../../src/ui/execute/ResultsSection.jsx';

afterEach(cleanup);

describe('ResultsSection (fill omitted/false) — unchanged collapsible behavior', () => {
  test('renders open by default and content is visible', () => {
    render(<ResultsSection id="s1" label="Section"><div>content</div></ResultsSection>);
    expect(screen.getByText('content')).toBeTruthy();
  });

  test('clicking the header toggles content visibility', () => {
    render(<ResultsSection id="s1" label="Section"><div>content</div></ResultsSection>);
    fireEvent.click(screen.getByText('Section'));
    expect(screen.queryByText('content')).toBeNull();
    fireEvent.click(screen.getByText('Section'));
    expect(screen.getByText('content')).toBeTruthy();
  });

  test('defaultOpen={false} starts collapsed', () => {
    render(<ResultsSection id="s1" label="Section" defaultOpen={false}><div>content</div></ResultsSection>);
    expect(screen.queryByText('content')).toBeNull();
  });

  test('no flex/minHeight inline styles present on either wrapper (fill omitted)', () => {
    const { container } = render(<ResultsSection id="s1" label="Section"><div>content</div></ResultsSection>);
    const outer = container.firstChild;
    expect(outer.style.flex).toBe('');
    expect(outer.style.display).toBe('');
    const content = container.querySelector('#results-section-s1');
    expect(content.style.flex).toBe('');
    expect(content.style.minHeight).toBe('');
  });

  test('fill={false} explicit behaves identically to omitted', () => {
    const { container } = render(<ResultsSection id="s1" label="Section" fill={false}><div>content</div></ResultsSection>);
    fireEvent.click(screen.getByText('Section'));
    expect(screen.queryByText('content')).toBeNull();
    expect(container.firstChild.style.display).toBe('');
  });
});

describe('ResultsSection fill={true}', () => {
  test('content always renders even with defaultOpen={false}', () => {
    render(<ResultsSection id="s1" label="Section" fill defaultOpen={false}><div>content</div></ResultsSection>);
    expect(screen.getByText('content')).toBeTruthy();
  });

  test('clicking the header does not hide content (no toggle, no chevron)', () => {
    const { container } = render(<ResultsSection id="s1" label="Section" fill><div>content</div></ResultsSection>);
    fireEvent.click(screen.getByText('Section'));
    expect(screen.getByText('content')).toBeTruthy();
    // No chevron span — nothing to indicate a toggle that doesn't exist.
    expect(container.querySelector('button span')?.textContent).not.toBe('▶');
  });

  test('outer wrapper is a flex column filling its parent', () => {
    const { container } = render(<ResultsSection id="s1" label="Section" fill><div>content</div></ResultsSection>);
    const outer = container.firstChild;
    expect(outer.style.display).toBe('flex');
    expect(outer.style.flexDirection).toBe('column');
    expect(outer.style.flexGrow).toBe('1');
    expect(outer.style.minHeight).toBe('0');
  });

  test('inner content wrapper is also a flex column filling remaining space', () => {
    const { container } = render(<ResultsSection id="s1" label="Section" fill><div>content</div></ResultsSection>);
    const content = container.querySelector('#results-section-s1');
    expect(content.style.display).toBe('flex');
    expect(content.style.flexDirection).toBe('column');
    expect(content.style.flexGrow).toBe('1');
    expect(content.style.minHeight).toBe('0');
  });
});
