import { describe, test, expect } from 'vitest';
import { viewPresetState, viewPresetLabel, ALL_KINDS } from '../../src/ui/visual-designer/viewPresets.js';

describe('viewPresetState (C6)', () => {
  test('everything shows every kind, causal links, and no hidden sub-models', () => {
    expect(viewPresetState('everything')).toMatchObject({ structureView: false, visibleTypes: ALL_KINDS, showCausalLinks: true, hiddenSubModelIds: [] });
  });

  test('stocks and flows switches to the backbone view and turns links off', () => {
    expect(viewPresetState('stocksFlows')).toMatchObject({ structureView: true, showCausalLinks: false });
  });

  test('one sub-model hides every other sub-model and keeps its own', () => {
    const state = viewPresetState('oneSubModel', { subModelIds: ['a', 'b', 'c'], subModelId: 'b' });
    expect(state.hiddenSubModelIds).toEqual(['a', 'c', null]);
    expect(state.structureView).toBe(false);
  });

  test('one sub-model without an id falls back to everything', () => {
    expect(viewPresetState('oneSubModel', { subModelIds: ['a'] }).hiddenSubModelIds).toEqual([]);
  });

  test('presets never hide individual elements, and always return fresh arrays', () => {
    const state = viewPresetState('everything');
    expect(state.hiddenElementIds).toEqual([]);
    state.visibleTypes.push('x');
    expect(viewPresetState('everything').visibleTypes).toEqual(ALL_KINDS);
  });
});

describe('viewPresetLabel (C6)', () => {
  test('labels each preset for the menu', () => {
    expect(viewPresetLabel('everything')).toBe('Everything');
    expect(viewPresetLabel('stocksFlows')).toBe('Stocks and flows only');
    expect(viewPresetLabel('oneSubModel', 'Growth')).toBe('Only Growth');
    expect(viewPresetLabel('oneSubModel')).toBe('Only this sub-model');
  });
});
