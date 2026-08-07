import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsSection from '../../src/ui/execute/ResultsSection.jsx';

afterEach(cleanup);

describe('ResultsSection', () => {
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

  // flexShrink:0 so a flex ancestor can never silently squash this section
  // below its content's height — the root cause of the chart-overlapping-
  // diagram bug (a fixed-pixel-height chart kept drawing at full size while
  // its shrunk container overflowed/overlapped whatever was above it).
  test('flexShrink:0 is always set', () => {
    const { container } = render(<ResultsSection id="s1" label="Section"><div>content</div></ResultsSection>);
    const outer = container.firstChild;
    expect(outer.style.flexShrink).toBe('0');
    expect(outer.style.display).toBe('');
    const content = container.querySelector('#results-section-s1');
    expect(content.style.display).toBe('');
    expect(content.style.minHeight).toBe('');
  });
});
