import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RightPanelRail from '../../src/ui/visual-designer/panels/RightPanelRail.jsx';

// Unit coverage for the collapsed ~44px rail on its own (Step 3,
// design-panel-consolidation sprint) — VisualDesignerInspectorOpen.test.jsx
// covers it wired into the real VisualDesigner; this file isolates the
// rail's own badge/tooltip/active-state logic against plain model fixtures.

afterEach(cleanup);

function baseModel(overrides = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
    causalLinks: [], backingLinks: [], referenceModes: [],
    graph: { nodes: {}, edges: {} }, experimentDefaults: {},
    ...overrides,
  };
}

describe('RightPanelRail', () => {
  test('renders an expand chevron and one icon per scope', () => {
    const onExpand = vi.fn();
    render(<RightPanelRail model={baseModel()} selectedId={null} selectedType={null} scope="model" onExpand={onExpand} />);
    expect(screen.getByLabelText('Expand panel')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Model/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Variable' })).toBeTruthy();
  });

  test('clicking the expand chevron expands into the currently-active scope', () => {
    const onExpand = vi.fn();
    render(<RightPanelRail model={baseModel()} selectedId={null} selectedType={null} scope="variable" onExpand={onExpand} />);
    fireEvent.click(screen.getByLabelText('Expand panel'));
    expect(onExpand).toHaveBeenCalledWith('variable');
  });

  test('clicking the Model or Variable icon expands into that scope specifically', () => {
    const onExpand = vi.fn();
    render(<RightPanelRail model={baseModel()} selectedId={null} selectedType={null} scope="model" onExpand={onExpand} />);
    fireEvent.click(screen.getByRole('button', { name: 'Variable' }));
    expect(onExpand).toHaveBeenCalledWith('variable');
    fireEvent.click(screen.getByRole('button', { name: /^Model/ }));
    expect(onExpand).toHaveBeenCalledWith('model');
  });

  test('the active scope icon is marked aria-pressed, the other is not', () => {
    render(<RightPanelRail model={baseModel()} selectedId={null} selectedType={null} scope="variable" onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Variable' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /^Model/ }).getAttribute('aria-pressed')).toBe('false');
  });

  test('Model icon has no warning badge on a model with no validation issues', () => {
    // A model with nothing in it validates clean — no stocks/flows to warn about.
    render(<RightPanelRail model={baseModel()} selectedId={null} selectedType={null} scope="model" onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Model' })).toBeTruthy(); // exact "Model", no ", N warnings" suffix
  });

  test('Model icon carries the same warning count ModelTab\'s Health section shows', () => {
    // A stock with no inflow/outflow is exactly the kind of thing ModelHealthPanel flags.
    const model = baseModel({ stocks: [{ id: 's1', name: 'Amount 1', units: '', initialEquation: '0', description: '' }] });
    render(<RightPanelRail model={model} selectedId={null} selectedType={null} scope="model" onExpand={() => {}} />);
    const modelBtn = screen.getByRole('button', { name: /^Model, \d+ warnings?$/ });
    expect(modelBtn.textContent).toMatch(/^M\d+$/); // "M" + the same digit the corner badge shows
  });

  test('Variable icon has a plain tooltip when nothing is selected', () => {
    render(<RightPanelRail model={baseModel()} selectedId={null} selectedType={null} scope="model" onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Variable' }).getAttribute('title')).toBe('Variable');
  });

  test('Variable icon tooltip mirrors the selected stock/flow/auxiliary/constant\'s name', () => {
    const model = baseModel({ stocks: [{ id: 's1', name: 'Reservoir', units: '', initialEquation: '0', description: '' }] });
    render(<RightPanelRail model={model} selectedId="s1" selectedType="stock" scope="variable" onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Variable: Reservoir' })).toBeTruthy();
  });

  test('Variable icon tooltip falls back to a kind label for non-variable selections (e.g. a sub-model)', () => {
    const model = baseModel({ subModels: [{ id: 'sm1', name: 'Supply chain' }] });
    render(<RightPanelRail model={model} selectedId="sm1" selectedType="sector" scope="variable" onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Variable: Supply chain' })).toBeTruthy();
  });

  test('Variable icon tooltip falls back to the raw kind when it has no NODE_LABELS entry of its own', () => {
    // 'feedbackLoop' isn't a key nodeLabels.js's NODE_LABELS defines
    // (only the core variable kinds + 'sector' are) — labelFor() falls
    // back to the kind string itself, which is still better than no
    // tooltip at all.
    const model = baseModel();
    render(<RightPanelRail model={model} selectedId="loop1" selectedType="feedbackLoop" scope="variable" onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Variable: feedbackLoop' })).toBeTruthy();
  });
});
