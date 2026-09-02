import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsSubGroup from '../../src/ui/execute/ResultsSubGroup.jsx';

afterEach(cleanup);

describe('ResultsSubGroup', () => {
  test('renders the sub-model\'s name, and its children when open by default', () => {
    render(
      <ResultsSubGroup subModel={{ id: 'sm1', name: 'Supply Chain', color: '#3498DB' }} count={3}>
        <div>child content</div>
      </ResultsSubGroup>,
    );
    expect(screen.getByText('Supply Chain')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('child content')).toBeTruthy();
  });

  test('a null subModel renders as "Ungrouped"', () => {
    render(<ResultsSubGroup subModel={null} count={2}><div>x</div></ResultsSubGroup>);
    expect(screen.getByText('Ungrouped')).toBeTruthy();
  });

  test('clicking the header toggles children visibility', () => {
    render(
      <ResultsSubGroup subModel={{ id: 'sm1', name: 'Sub A' }}>
        <div>child content</div>
      </ResultsSubGroup>,
    );
    const header = screen.getByRole('button', { name: /Sub A/ });
    expect(screen.getByText('child content')).toBeTruthy();
    fireEvent.click(header);
    expect(screen.queryByText('child content')).toBeNull();
    fireEvent.click(header);
    expect(screen.getByText('child content')).toBeTruthy();
  });

  test('defaultOpen={false} starts collapsed', () => {
    render(
      <ResultsSubGroup subModel={{ id: 'sm1', name: 'Sub A' }} defaultOpen={false}>
        <div>child content</div>
      </ResultsSubGroup>,
    );
    expect(screen.queryByText('child content')).toBeNull();
  });
});
