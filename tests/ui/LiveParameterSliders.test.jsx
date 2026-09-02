import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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

describe('LiveParameterSliders', () => {
  test('renders all parameter sliders by default', () => {
    setup();
    expect(screen.getByRole('slider', { name: 'Growth rate' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Initial population' })).toBeTruthy();
  });

  test('header toggle collapses and expands the parameter list', () => {
    setup();
    const toggle = screen.getByRole('button', { expanded: true });
    fireEvent.click(toggle);
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole('slider', { name: 'Growth rate' })).toBeTruthy();
  });

  test('returns null when there are no overridable constants', () => {
    const { container } = render(<LiveParameterSliders model={{ ...model, constants: [] }} onRunWithOverrides={vi.fn()} />);
    expect(container.firstChild).toBeNull();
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
    render(<LiveParameterSliders model={withDescription} onRunWithOverrides={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'About Growth rate' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'About Initial population' })).toBeNull();
  });

  test('the info affordance surfaces the description text (hover tooltip)', () => {
    render(<LiveParameterSliders model={withDescription} onRunWithOverrides={vi.fn()} />);
    const info = screen.getByRole('button', { name: 'About Growth rate' });
    expect(info.getAttribute('title')).toBe('Fraction of population added per period.');
  });

  test('clicking the info affordance toggles the description inline (tap-reveal path for touch/no-hover)', () => {
    render(<LiveParameterSliders model={withDescription} onRunWithOverrides={vi.fn()} />);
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
    render(<LiveParameterSliders model={boolModel} onRunWithOverrides={vi.fn()} />);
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
    render(<LiveParameterSliders model={withBounds} onRunWithOverrides={vi.fn()} />);
    const slider = screen.getByRole('slider', { name: 'Priority dial' });
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('1');
  });

  test('falls back to a synthetic range when the constant has no min/max', () => {
    const withoutBounds = {
      ...model,
      constants: [{ id: 'c1', name: 'Unbounded rate', value: 100, units: '1/year' }],
    };
    render(<LiveParameterSliders model={withoutBounds} onRunWithOverrides={vi.fn()} />);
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
    render(<LiveParameterSliders model={model} onRunWithOverrides={vi.fn()} />);
    const slider = screen.getByRole('slider', { name: 'Growth rate' });
    expect(slider.style.minWidth).toBe('0');
    expect(slider.parentElement.style.flexWrap).toBe('wrap');
  });

  test('the value readout narrows on mobile instead of keeping a fixed width', () => {
    setMobile(true);
    render(<LiveParameterSliders model={model} onRunWithOverrides={vi.fn()} />);
    const slider = screen.getByRole('slider', { name: 'Growth rate' });
    const valueSpan = slider.nextSibling;
    expect(valueSpan.style.minWidth).toBe('48px');
  });

  test('the boolean-param row also allows wrapping', () => {
    const boolModel = { ...model, constants: [{ id: 'b1', name: 'Subsidy active', value: 0, isBoolean: true }] };
    render(<LiveParameterSliders model={boolModel} onRunWithOverrides={vi.fn()} />);
    const checkbox = screen.getByRole('checkbox', { name: 'Subsidy active' });
    // The checkbox's <label> is a sibling of the name <span> inside the wrapping row.
    expect(checkbox.closest('label').parentElement.style.flexWrap).toBe('wrap');
  });
});
