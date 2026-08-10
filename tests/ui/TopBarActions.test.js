import { describe, test, expect } from 'vitest';
import { clampPopoverPosition, initials, displayName } from '../../src/ui/shared/TopBarActions.jsx';

const viewport = { width: 1000, height: 800 };

describe('clampPopoverPosition', () => {
  test('anchors to the trigger\'s right edge, just below its bottom edge', () => {
    const trigger = { top: 40, bottom: 76, left: 900, right: 936 };
    const popover = { width: 200, height: 120 };
    const pos = clampPopoverPosition(trigger, popover, viewport);
    expect(pos.left).toBe(936 - 200);
    expect(pos.top).toBe(76 + 8);
  });

  test('clamps left so the popover never runs off the right edge of the viewport', () => {
    // Trigger itself sits past the right edge (e.g. a narrow/zoomed viewport).
    const trigger = { top: 40, bottom: 76, left: 1014, right: 1050 };
    const popover = { width: 200, height: 120 };
    const pos = clampPopoverPosition(trigger, popover, viewport);
    expect(pos.left).toBe(viewport.width - popover.width - 8);
  });

  test('clamps left so the popover never runs off the left edge of the viewport', () => {
    const trigger = { top: 40, bottom: 76, left: 0, right: 10 };
    const popover = { width: 400, height: 120 };
    const pos = clampPopoverPosition(trigger, popover, viewport);
    expect(pos.left).toBeGreaterThanOrEqual(8);
  });

  test('clamps top so a popover near the bottom of a short viewport still fits', () => {
    const trigger = { top: 780, bottom: 800, left: 900, right: 936 };
    const popover = { width: 200, height: 300 };
    const pos = clampPopoverPosition(trigger, popover, viewport);
    expect(pos.top).toBe(viewport.height - popover.height - 8);
  });

  test('never produces a negative coordinate even for an oversized popover', () => {
    const trigger = { top: 0, bottom: 20, left: 0, right: 20 };
    const popover = { width: 2000, height: 2000 };
    const pos = clampPopoverPosition(trigger, popover, viewport);
    expect(pos.left).toBeGreaterThanOrEqual(8);
    expect(pos.top).toBeGreaterThanOrEqual(8);
  });
});

describe('initials', () => {
  test('returns the first letter of the real name', () => {
    expect(initials('Alice', 'alice@example.com')).toBe('A');
  });

  test('returns the first letter for a multi-word name (not first+last initials)', () => {
    expect(initials('Alice Smith', 'alice@example.com')).toBe('A');
  });

  test('uppercases a lowercase first letter', () => {
    expect(initials('simon', 'simon@example.com')).toBe('S');
  });

  test('ignores surrounding whitespace on the name', () => {
    expect(initials('  Bob  ', 'bob@example.com')).toBe('B');
  });

  test('falls back to the email local part when no name is set', () => {
    expect(initials(null, 'jsmith123@example.com')).toBe('JS');
    expect(initials('', 'jsmith123@example.com')).toBe('JS');
  });

  test('falls back to "?" when neither name nor email exist', () => {
    expect(initials(null, null)).toBe('?');
  });
});

describe('displayName', () => {
  test('returns the real name as stored', () => {
    expect(displayName('Alice Smith', 'alice@example.com')).toBe('Alice Smith');
  });

  test('ignores surrounding whitespace on the name', () => {
    expect(displayName('  Alice  ', 'alice@example.com')).toBe('Alice');
  });

  test('falls back to the capitalized email local part when no name is set', () => {
    expect(displayName(null, 'jsmith123@example.com')).toBe('Jsmith123');
  });

  test('falls back to "Account" when neither name nor email exist', () => {
    expect(displayName('', null)).toBe('Account');
  });
});
