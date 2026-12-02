import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import LiveParameterSliders from '../../src/ui/execute/LiveParameterSliders.jsx';

beforeAll(() => {
  window.matchMedia = query => ({
    matches: false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
});
afterEach(cleanup);

const originalMatchMedia = window.matchMedia;
function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: isMobile && query.includes('640px'),
    media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}
afterEach(() => { window.matchMedia = originalMatchMedia; });

const model = {
  constants: [
    { id: 'c1', name: 'Growth rate', value: 0.05, units: '1/year' },
    { id: 'c2', name: 'Initial population', value: 1000, units: 'people' },
  ],
  stocks: [], flows: [], auxiliaries: [], tableFunctions: [],
  subscriptRanges: [],
};

function setup(overrides = {}) {
  const onRunWithOverrides = vi.fn();
  render(<LiveParameterSliders model={model} onRunWithOverrides={onRunWithOverrides} {...overrides} />);
  return { onRunWithOverrides };
}

// Collapsed/expanded now lives on the parent — RunControls' "Parameters"
// button (same row as Settings) drives ExecutePanel's `expanded` prop, and
// the old full-width header toggle card is gone (it took too much of the
// Run view). Uncontrolled (no `expanded` prop, as most tests below render
// it) the list is simply open, so these tests need no expand click first.
function renderOpen(props) {
  return render(<LiveParameterSliders {...props} />);
}

describe('LiveParameterSliders', () => {
  test('uncontrolled, it renders the parameter list open', () => {
    setup();
    expect(screen.getByRole('slider', { name: 'Growth rate' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Initial population' })).toBeTruthy();
  });

  test('controlled closed (expanded={false}), it renders nothing', () => {
    const { container } = render(<LiveParameterSliders model={model} onRunWithOverrides={vi.fn()} expanded={false} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  test('controlled open (expanded={true}), it renders the list and the preview hint', () => {
    render(<LiveParameterSliders model={model} onRunWithOverrides={vi.fn()} expanded={true} />);
    expect(screen.getByRole('slider', { name: 'Growth rate' })).toBeTruthy();
    expect(screen.getByText(/Adjust parameters to preview/)).toBeTruthy();
  });

  test('returns null when there are no overridable constants', () => {
    const { container } = render(<LiveParameterSliders model={{ ...model, constants: [] }} onRunWithOverrides={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });
});

// "Go to slider" from the read-only Parameters list: clear the panel's own
// name filter, then scroll to and focus the requested row.
describe('LiveParameterSliders — reveal a parameter', () => {
  const wide = {
    ...model,
    constants: Array.from({ length: 8 }, (_, i) => ({ id: `c${i + 1}`, name: `Param ${i + 1}`, value: i + 1 })),
  };

  test('clears the filter and focuses the named slider', async () => {
    const { rerender } = render(<LiveParameterSliders model={wide} onRunWithOverrides={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Filter parameters…'), { target: { value: 'Param 1' } });
    expect(screen.queryByRole('slider', { name: 'Param 8' })).toBeNull();

    rerender(<LiveParameterSliders model={wide} onRunWithOverrides={vi.fn()} reveal={{ id: 'c8', nonce: 1 }} />);
    await waitFor(() => expect(screen.getByRole('slider', { name: 'Param 8' })).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('slider', { name: 'Param 8' })));
  });
});

// A constant's `description` (FormsEditor's "Description (optional)"
// field) now rides through listOverridableVariables — shown here as an
// info icon (hover tooltip on desktop, tap-to-expand for mobile/no-hover).
describe('LiveParameterSliders — parameter descriptions', () => {
  const withDescription = {
    ...model,
    constants: [
      { id: 'c1', name: 'Growth rate', value: 0.05, units: '1/year', description: 'Fraction of population added per period.' },
      { id: 'c2', name: 'Initial population', value: 1000, units: 'people' }, // no description
    ],
  };

  test('shows an info affordance only for a param with a description', () => {
    renderOpen({ model: withDescription, onRunWithOverrides: vi.fn() });
    expect(screen.getByRole('button', { name: 'About Growth rate' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'About Initial population' })).toBeNull();
  });

  test('the info affordance surfaces the description text (hover tooltip)', () => {
    renderOpen({ model: withDescription, onRunWithOverrides: vi.fn() });
    const info = screen.getByRole('button', { name: 'About Growth rate' });
    expect(info.getAttribute('title')).toBe('Fraction of population added per period.');
  });

  test('clicking the info affordance toggles the description inline (tap-reveal path for touch/no-hover)', () => {
    renderOpen({ model: withDescription, onRunWithOverrides: vi.fn() });
    expect(screen.queryByText('Fraction of population added per period.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'About Growth rate' }));
    expect(screen.getByText('Fraction of population added per period.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'About Growth rate' }));
    expect(screen.queryByText('Fraction of population added per period.')).toBeNull();
  });

  // Regression: the info icon's click must not also flip the boolean
  // checkbox it sits beside — a risk specifically because the row used to
  // be one big <label> wrapping everything, which forwards a click
  // anywhere inside it (including a nested icon) to the form control.
  test('clicking the info affordance next to a boolean param does not toggle its checkbox', () => {
    const boolModel = {
      ...model,
      constants: [{ id: 'b1', name: 'Subsidy active', value: 0, isBoolean: true, description: 'Whether the subsidy policy is on.' }],
    };
    renderOpen({ model: boolModel, onRunWithOverrides: vi.fn() });
    const checkbox = screen.getByRole('checkbox', { name: 'Subsidy active' });
    expect(checkbox.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'About Subsidy active' }));
    expect(checkbox.checked).toBe(false);
  });
});

// Regression: a constant's authored `min`/`max` (FormsEditor's "Min
// (optional)"/"Max (optional)" fields) used to be dropped by
// listOverridableVariables, so computeSliderRange always fell back to a
// synthetic ±50%-of-value range regardless of what was actually authored —
// e.g. a 0..1 dial at value 0.35 rendered as a 0.175..0.525 slider instead
// of the full 0..1 range.
describe('LiveParameterSliders — authored min/max bounds', () => {
  test('slider spans the constant\'s authored min/max, not a synthetic fallback range', () => {
    const withBounds = {
      ...model,
      constants: [{ id: 'c1', name: 'Priority dial', value: 0.35, units: 'dimensionless', min: 0, max: 1 }],
    };
    renderOpen({ model: withBounds, onRunWithOverrides: vi.fn() });
    const slider = screen.getByRole('slider', { name: 'Priority dial' });
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('1');
  });

  test('falls back to a synthetic range when the constant has no min/max', () => {
    const withoutBounds = {
      ...model,
      constants: [{ id: 'c1', name: 'Unbounded rate', value: 100, units: '1/year' }],
    };
    renderOpen({ model: withoutBounds, onRunWithOverrides: vi.fn() });
    const slider = screen.getByRole('slider', { name: 'Unbounded rate' });
    expect(slider.min).toBe('50');
    expect(slider.max).toBe('150');
  });
});

// Regression: the row had no flexWrap at all (defaults to CSS nowrap), the
// range input had no minWidth:0 to let it shrink, and the trailing value
// readout had a fixed, non-responsive minWidth -- together, on a narrow
// phone the row's min-content width exceeded the viewport and the value
// readout got clipped by an ancestor's overflow:hidden instead of wrapping
// to its own line.
describe('LiveParameterSliders — row wraps instead of overflowing on mobile', () => {
  test('the numeric-slider row allows wrapping and the range input can shrink to fit', () => {
    renderOpen({ model, onRunWithOverrides: vi.fn() });
    const slider = screen.getByRole('slider', { name: 'Growth rate' });
    expect(slider.style.minWidth).toBe('0');
    expect(slider.parentElement.style.flexWrap).toBe('wrap');
  });

  test('the value readout narrows on mobile instead of keeping a fixed width', () => {
    setMobile(true);
    renderOpen({ model, onRunWithOverrides: vi.fn() });
    const slider = screen.getByRole('slider', { name: 'Growth rate' });
    const valueSpan = slider.nextSibling;
    expect(valueSpan.style.minWidth).toBe('48px');
  });

  test('the boolean-param row also allows wrapping', () => {
    const boolModel = { ...model, constants: [{ id: 'b1', name: 'Subsidy active', value: 0, isBoolean: true }] };
    renderOpen({ model: boolModel, onRunWithOverrides: vi.fn() });
    const checkbox = screen.getByRole('checkbox', { name: 'Subsidy active' });
    // The checkbox's <label> is a sibling of the name <span> inside the wrapping row.
    expect(checkbox.closest('label').parentElement.style.flexWrap).toBe('wrap');
  });
});

// User report: "Add a filter so users can easily find a parameter to
// edit" — a model with many constants otherwise makes finding one to
// adjust a scroll-and-scan exercise. Same threshold/behavior as
// SeriesSelectList.jsx's own filter (shown once the list is long enough
// to need one; never touches which overrides are actually applied).
describe('LiveParameterSliders — filter', () => {
  function manyParams(n) {
    return {
      ...model,
      constants: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Param ${i}`, value: i })),
    };
  }

  test('no filter input for a short list (6 or fewer params)', () => {
    renderOpen({ model: manyParams(6), onRunWithOverrides: vi.fn() });
    expect(screen.queryByPlaceholderText('Filter parameters…')).toBeNull();
  });

  test('a filter input appears once the list is long, and narrows the shown params by name', () => {
    renderOpen({ model: manyParams(7), onRunWithOverrides: vi.fn() });
    expect(screen.getByRole('slider', { name: 'Param 0' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Param 5' })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Filter parameters…'), { target: { value: 'Param 3' } });
    expect(screen.getByRole('slider', { name: 'Param 3' })).toBeTruthy();
    expect(screen.queryByRole('slider', { name: 'Param 0' })).toBeNull();
  });

  test('a filter with no matches shows a message instead of an empty list', () => {
    renderOpen({ model: manyParams(7), onRunWithOverrides: vi.fn() });
    fireEvent.change(screen.getByPlaceholderText('Filter parameters…'), { target: { value: 'nonexistent' } });
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByText(/No parameters match/)).toBeTruthy();
  });

  // Filtering out a row must not lose whatever override it already has —
  // it's a display-only narrowing, not a reset.
  test('a param hidden by the filter keeps its override value when the filter is cleared', async () => {
    const onRunWithOverrides = vi.fn();
    renderOpen({ model: manyParams(7), onRunWithOverrides });
    // Param 3's value is 3, so its synthetic ±50% range is 1.5..4.5 (see
    // sliderUtils.js's computeSliderRange) — 4 is a valid in-range value.
    fireEvent.change(screen.getByRole('slider', { name: 'Param 3' }), { target: { value: '4' } });
    fireEvent.change(screen.getByPlaceholderText('Filter parameters…'), { target: { value: 'Param 0' } });
    expect(screen.queryByRole('slider', { name: 'Param 3' })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Filter parameters…'), { target: { value: '' } });
    expect(screen.getByRole('slider', { name: 'Param 3' }).value).toBe('4');
  });
});

describe('LiveParameterSliders — grouped by sub-model', () => {
  test('shows sub-model headings, in sub-model order then A-Z', () => {
    const grouped = {
      ...model,
      subModels: [{ id: 'sm_a', name: 'Pathway settings' }, { id: 'sm_b', name: 'Reform options' }],
      constants: [
        { id: 'c1', name: 'zeta_option', value: 1, subModelId: 'sm_b' },
        { id: 'c2', name: 'alpha_option', value: 1, subModelId: 'sm_b' },
        { id: 'c3', name: 'firm_priority', value: 0.15, subModelId: 'sm_a' },
      ],
    };
    render(<LiveParameterSliders model={grouped} onRunWithOverrides={() => {}} />);
    const text = document.body.textContent;
    expect(text.indexOf('Pathway settings')).toBeLessThan(text.indexOf('firm_priority'));
    expect(text.indexOf('firm_priority')).toBeLessThan(text.indexOf('Reform options'));
    expect(text.indexOf('alpha_option')).toBeLessThan(text.indexOf('zeta_option'));
  });
});
