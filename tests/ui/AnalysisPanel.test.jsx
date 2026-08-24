import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import AnalysisPanel from '../../src/ui/visual-designer/panels/AnalysisPanel.jsx';

afterEach(cleanup);

const onSelect = vi.fn();

const modelWithContent = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100', description: '' }],
  flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false, description: '' }],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1', description: '' }],
  constants: [{ id: 'c1', name: 'cap', units: '', value: 200, min: null, max: null, description: '' }],
  tableFunctions: [], causalLinks: [], backingLinks: [], referenceModes: [],
  graph: { nodes: {}, edges: {} }, experimentDefaults: {},
};

const emptyModel = {
  stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  annotations: [], causalLinks: [], backingLinks: [], referenceModes: [],
  graph: { nodes: {}, edges: {} }, experimentDefaults: {},
};

describe('AnalysisPanel', () => {
  test('renders a single Analysis pill, not separate Coverage/Leverage pills', () => {
    render(<AnalysisPanel model={modelWithContent} onSelect={onSelect} />);
    expect(screen.getByText(/^Analysis$/)).toBeTruthy();
    expect(screen.queryByText(/^Coverage$/)).toBeNull();
    expect(screen.queryByText(/^Leverage$/)).toBeNull();
  });

  test('hides entirely when neither audit has anything to show', () => {
    render(<AnalysisPanel model={emptyModel} onSelect={onSelect} />);
    expect(screen.queryByText(/^Analysis$/)).toBeNull();
  });

  test('opening the pill reveals both audits stacked, each under its own header', () => {
    render(<AnalysisPanel model={modelWithContent} onSelect={onSelect} />);
    fireEvent.click(screen.getByText(/^Analysis$/));
    // EvidenceCoveragePanel's type filter + LeveragePointsPanel's tiers.
    expect(screen.getByText('All types')).toBeTruthy();
    expect(screen.getByText('Numbers & parameters')).toBeTruthy();
    // Each stacked audit is labelled so a mobile user isn't dropped into
    // unexplained rows.
    expect(screen.getByText('Evidence & assumptions')).toBeTruthy();
    expect(screen.getByText('Leverage points')).toBeTruthy();
  });

  test('unbacked items surface as a badge on the pill', () => {
    render(<AnalysisPanel model={modelWithContent} onSelect={onSelect} />);
    expect(screen.getByText(/unbacked/)).toBeTruthy();
  });

  test('coverage rows still click through to a variable', () => {
    render(<AnalysisPanel model={modelWithContent} onSelect={onSelect} />);
    fireEvent.click(screen.getByText(/^Analysis$/));
    fireEvent.click(screen.getByText('reservoir'));
    expect(onSelect).toHaveBeenCalledWith('s1', 'stock');
  });

  // 3J (FN-18): the Model health scorecard inside the same pill.
  test('opening the pill shows the Model health section with categorised warnings', () => {
    render(<AnalysisPanel model={modelWithContent} onSelect={onSelect} />);
    fireEvent.click(screen.getByText(/^Analysis$/));
    expect(screen.getByText('Model health')).toBeTruthy();
    // Every variable in the fixture has empty units → W1 warnings, bucketed
    // under the Units category.
    expect(screen.getByText(/^Units: \d+ warnings?$/)).toBeTruthy();
  });

  test('validation errors surface as a badge on the pill without opening it', () => {
    const broken = {
      ...modelWithContent,
      auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '2 + * 3', description: '' }],
    };
    render(<AnalysisPanel model={broken} onSelect={onSelect} />);
    expect(screen.getByText(/1 error/)).toBeTruthy();
  });

  test('a clean model reports all-clear instead of hiding the health section', () => {
    const clean = {
      ...modelWithContent,
      stocks: [{ id: 's1', name: 'reservoir', units: 'litres', initialEquation: '100', description: '' }],
      flows: [{ id: 'f1', name: 'outflow', units: 'litres', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false, description: '' }],
      auxiliaries: [{ id: 'a1', name: 'rate', units: 'litres', equation: '0.1', description: '' }],
      constants: [],
    };
    render(<AnalysisPanel model={clean} onSelect={onSelect} />);
    fireEvent.click(screen.getByText(/^Analysis$/));
    expect(screen.getByText(/No issues found/)).toBeTruthy();
  });
});
