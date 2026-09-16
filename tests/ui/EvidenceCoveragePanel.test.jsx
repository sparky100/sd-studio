import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import EvidenceCoveragePanel from '../../src/ui/visual-designer/panels/EvidenceCoveragePanel.jsx';

// Focused coverage for the keyboard-access fix added in Step 5 (design-
// panel-consolidation sprint) — the rest of this component's behavior
// (filters, status pills, backing) is already exercised indirectly through
// RightPanel.test.jsx's Coverage-section tests.

afterEach(cleanup);

const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  causalLinks: [], backingLinks: [], referenceModes: [],
};

describe('EvidenceCoveragePanel keyboard access', () => {
  test('a row is a real tab stop (role=button, tabIndex=0)', () => {
    render(<EvidenceCoveragePanel model={model} onSelect={() => {}} />);
    const row = screen.getByText('reservoir').closest('[role="button"]');
    expect(row).toBeTruthy();
    expect(row.tabIndex).toBe(0);
  });

  test('Enter and Space both call onSelect, same as a click', () => {
    const onSelect = vi.fn();
    render(<EvidenceCoveragePanel model={model} onSelect={onSelect} />);
    const row = screen.getByText('reservoir').closest('[role="button"]');
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenCalledWith('s1', 'stock');
  });
});
