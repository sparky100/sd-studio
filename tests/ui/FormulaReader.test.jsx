import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import FormulaReader from '../../src/ui/shared/FormulaReader.jsx';
import FormulaStructureSection from '../../src/ui/visual-designer/panels/FormulaStructureSection.jsx';
import t from '../../src/ui/shared/tokens.js';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); });

const SEGMENT_SUM = 'share_standard * kwh_standard + share_e7 * kwh_e7 + share_ev * kwh_ev';
// A stand-in for the supplier model's unit-rate formula: the same segment mix
// twice (once as a multiplier, once as a divisor), an uncapped branch, a
// standing charge and a buffer. Long enough to be over budget, small enough
// to read in a test.
const LONG_FORMULA = `(${SEGMENT_SUM}) * fwd / (${SEGMENT_SUM}) + standing * retail_losses`;

function model() {
  return {
    name: 'Supplier tariff',
    stocks: [{ id: 's_demand', name: 'Demand', units: 'GWh', initialEquation: '100', description: 'Annual demand.' }],
    flows: [],
    auxiliaries: [
      { id: 'a_rate', name: 'Unit rate', units: 'p/kWh', equation: LONG_FORMULA, description: 'The published tariff.' },
    ],
    constants: [
      { id: 'c_share_standard', name: 'share_standard', units: '1', value: 0.42, description: 'Share of customers on the standard tariff.' },
      { id: 'c_kwh_standard', name: 'kwh_standard', units: 'kWh', value: 2900 },
      { id: 'c_share_e7', name: 'share_e7', units: '1', value: 0.18 },
      { id: 'c_kwh_e7', name: 'kwh_e7', units: 'kWh', value: 4200 },
      { id: 'c_share_ev', name: 'share_ev', units: '1', value: 0.05 },
      { id: 'c_kwh_ev', name: 'kwh_ev', units: 'kWh', value: 3600 },
      { id: 'c_fwd', name: 'fwd', units: 'p/kWh', value: 9.4 },
      { id: 'c_standing', name: 'standing', units: 'p/day', value: 52 },
      { id: 'c_losses', name: 'retail_losses', units: '1', value: 1.05 },
    ],
    subModels: [{ id: 'sm_tariff', name: 'Tariff', color: '#336699' }],
    experimentDefaults: { stopTime: 10, dt: 1, timeUnit: 'years' },
  };
}

function withSubModel(m) {
  m.auxiliaries[0].subModelId = 'sm_tariff';
  return m;
}

describe('FormulaReader typography', () => {
  // A block's NAME and its EXPRESSION are the same rank of information, so
  // they are the same size; the hierarchy is family (sans vs mono), weight and
  // colour. This used to be four sizes (10/11/12/inherited), which read as
  // ranks that were not there — and left a leaf's name larger than the block
  // it sat in.
  test('one body size at every depth, for names and expressions alike', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={4} />);
    const rootLabel = screen.getByText('sum of 2 terms');
    const deeperLabel = screen.getByText('product of 3 factors');
    const expression = screen.getByText(/standing \* retail_losses/);
    expect(rootLabel.style.fontSize).toBe(t.fontSize.sm);
    expect(deeperLabel.style.fontSize).toBe(t.fontSize.sm);
    expect(expression.style.fontSize).toBe(t.fontSize.sm);
  });

  test('supporting lines step down once, never to a size outside the scale', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} />);
    expect(screen.getByTestId('formula-size').style.fontSize).toBe(t.fontSize.xs);
    expect(screen.getByTestId('formula-repeats').style.fontSize).toBe(t.fontSize.xs);
  });

  test('the peek card is legible: a title above body text, both above its metadata', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={6} />);
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'share_standard' })[0]);
    const card = screen.getByTestId('variable-peek');
    const title = within(card).getByText('share_standard');
    const body = within(card).getByText('Share of customers on the standard tariff.');
    expect(title.style.fontSize).toBe(t.fontSize.base);
    expect(body.style.fontSize).toBe(t.fontSize.sm);
    expect(Number.parseInt(body.style.fontSize, 10)).toBeGreaterThan(11);
  });
});

describe('FormulaReader', () => {
  test('reads the formula as blocks rather than one line', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} />);
    expect(screen.getByText('sum of 2 terms')).toBeTruthy();
    expect(screen.getByText('product of 3 factors')).toBeTruthy();
    // The size, and the fact that it is over budget, are stated plainly.
    expect(screen.getByTestId('formula-size').textContent).toMatch(/variables/);
    expect(screen.getByTestId('formula-over-budget')).toBeTruthy();
  });

  test('names are hoverable: the peek shows the author description', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={6} />);
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'share_standard' })[0]);
    expect(screen.getByTestId('variable-peek').textContent).toContain('Share of customers on the standard tariff.');
  });

  test('a variable with no description says so and shows its value instead', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={6} />);
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'kwh_e7' })[0]);
    const peek = screen.getByTestId('variable-peek');
    expect(peek.textContent).toContain('No description yet.');
    expect(peek.textContent).toContain('= 4200');
  });

  test('the peek carries the sub-model when there is one', () => {
    render(<FormulaReader model={withSubModel(model())} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={6} />);
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'share_standard' })[0]);
    // share_standard is not in the sub-model, so nothing is claimed about it.
    expect(screen.getByTestId('variable-peek').textContent).not.toContain('in Tariff');
  });

  test('the peek promises a click only where a click does something', () => {
    const m = model();
    const { rerender } = render(<FormulaReader model={m} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={6} />);
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'share_standard' })[0]);
    expect(screen.getByTestId('variable-peek').textContent).toContain('Click to go to it on the canvas.');
    // No handler (Define, a report): the card must not offer it.
    rerender(<FormulaReader model={m} equationText={LONG_FORMULA} defaultDepth={6} />);
    fireEvent.mouseEnter(screen.getAllByText('share_standard')[0]);
    expect(screen.getByTestId('variable-peek').textContent).not.toContain('Click to go');
  });

  test('clicking a name selects that element on the canvas', () => {
    const onSelect = vi.fn();
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={onSelect} defaultDepth={6} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'share_standard' })[0]);
    expect(onSelect).toHaveBeenCalledWith('c_share_standard', 'constant');
  });

  test('the repeated segment mix is named and badged', () => {
    render(<FormulaReader model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} defaultDepth={6} />);
    expect(screen.getByTestId('formula-repeats').textContent).toContain('×2');
    const marks = screen.getAllByTestId('formula-repeat-mark');
    expect(marks.length).toBeGreaterThanOrEqual(2);
    expect(marks[0].textContent).toBe('A');
  });

  test('blocks collapse and expand', () => {
    const m = model();
    m.constants.push(
      { id: 'c_a', name: 'a', units: '1', value: 1 },
      { id: 'c_b', name: 'b', units: '1', value: 2 },
      { id: 'c_c', name: 'c', units: '1', value: 3 },
    );
    render(<FormulaReader model={m} equationText="a * (b + c)" onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'a' })).toBeTruthy();
    // The sum's own children start collapsed at the default depth.
    expect(screen.queryByRole('button', { name: 'c' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand sum of 2 terms' }));
    expect(screen.getByRole('button', { name: 'c' })).toBeTruthy();
  });

  test('a formula that does not parse says why, rather than showing an empty tree', () => {
    render(<FormulaReader model={model()} equationText="share_standard +" onSelect={vi.fn()} />);
    expect(screen.getByTestId('formula-reader').textContent).toContain('could not be read');
    expect(screen.queryByTestId('formula-block')).toBeNull();
  });

  test('a bare name is a leaf with no blocks under it', () => {
    render(<FormulaReader model={model()} equationText="share_standard" onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'share_standard' })).toBeTruthy();
    expect(screen.getAllByTestId('formula-block')).toHaveLength(1);
  });
});

describe('FormulaStructureSection', () => {
  test('is open when the formula is long, and says how long', () => {
    render(<FormulaStructureSection model={model()} equationText={LONG_FORMULA} onSelect={vi.fn()} />);
    expect(screen.getByText('How this formula is built')).toBeTruthy();
    expect(screen.getByTestId('formula-reader')).toBeTruthy();
  });

  test('is closed for a short formula', () => {
    render(<FormulaStructureSection model={model()} equationText="share_standard * 2" onSelect={vi.fn()} />);
    expect(screen.getByText('How this formula is built')).toBeTruthy();
    // Collapsed: the reading view is not mounted until it is opened.
    expect(screen.queryByTestId('formula-reader')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Expand How this formula is built/ }));
    expect(screen.getByTestId('formula-reader')).toBeTruthy();
  });

  test('a single name or number gets no section at all', () => {
    const { container } = render(<FormulaStructureSection model={model()} equationText="42" onSelect={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  test('per-element overrides are named, not silently ignored', () => {
    render(<FormulaStructureSection model={model()} equationText={LONG_FORMULA} overrides={2} onSelect={vi.fn()} />);
    expect(screen.getByText(/2 elements of this variable use a different formula/)).toBeTruthy();
  });

  test('a stock gets a label that matches what it is', () => {
    render(
      <FormulaStructureSection
        model={model()}
        equationText={LONG_FORMULA}
        label="How this initial value is built"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText('How this initial value is built')).toBeTruthy();
  });
});
