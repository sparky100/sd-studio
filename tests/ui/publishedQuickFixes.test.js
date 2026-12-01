import { describe, it, expect } from 'vitest';
import { formatTooltipValue } from '../../src/ui/shared/charts/formatValue.js';
import { describeGoalCondition } from '../../src/ui/published/PublishedCaseComparison.jsx';

describe('published page tooltips', () => {
  it('shows a large money value compactly, never as an 11-digit integer', () => {
    expect(formatTooltipValue(202281871053, '£/year')).toBe('£202.3B/year');
    expect(formatTooltipValue(20345678, '£')).toBe('£20.3M');
    expect(formatTooltipValue(20345678, '£')).not.toMatch(/e\+/);
    expect(formatTooltipValue(202281871053, '£/year').length).toBeLessThan(15);
  });
  it('uses the same compact ladder as the axis for very large magnitudes', () => {
    expect(formatTooltipValue(3e13)).toBe('30T');
  });
  it('keeps an exact figure below a thousand', () => {
    expect(formatTooltipValue(500.4, '€')).toBe('€500');
    expect(formatTooltipValue(45.25, '%')).toBe('45%');
  });
  it('passes non-numbers through', () => {
    expect(formatTooltipValue(null)).toBe('—');
  });
});

describe('describeGoalCondition', () => {
  it('reads a goal in words, not engine codes', () => {
    expect(describeGoalCondition('auxiliary final', '>=', '250,000 accounts')).toBe('at the end ≥ 250,000 accounts');
    expect(describeGoalCondition('always', '>=', '1')).toBe('at all times ≥ 1');
    expect(describeGoalCondition('stock peak', '<', '5')).toBe('at its peak < 5');
  });
});
