import { describe, it, expect } from 'vitest';
import { formatTooltipValue, formatGoalValue } from '../../src/ui/shared/charts/formatValue.js';
import { describeGoalCondition } from '../../src/ui/published/PublishedCaseComparison.jsx';

describe('published page tooltips', () => {
  it('formats money tooltips in plain figures, not exponent form', () => {
    // Digit grouping follows the reader's locale, so compare with the goal
    // formatter's output rather than a fixed "20,345,678".
    expect(formatTooltipValue(20345678, '£')).toBe(formatGoalValue(20345678, '£'));
    expect(formatTooltipValue(20345678, '£')).not.toMatch(/e\+/);
  });
  it('keeps exponent form only for very large magnitudes', () => {
    expect(formatTooltipValue(3e13)).toBe('3.00e+13');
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
