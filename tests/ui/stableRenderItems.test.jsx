import { describe, test, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { sameRenderItem, useStableItems, useStableCallbacks } from '../../src/ui/visual-designer/stableRenderItems.js';

// VisualDesigner rebuilds every node and edge on each render; these keep an
// unchanged one the same object so React Flow skips re-rendering it.
describe('sameRenderItem', () => {
  const fn = () => {};
  const node = { id: 'a', type: 'stock', position: { x: 1, y: 2 }, data: { name: 'a', onRename: fn }, style: { opacity: 1 } };

  test('matches a rebuilt copy with equal fields one level down', () => {
    expect(sameRenderItem(node, { ...node, position: { x: 1, y: 2 }, data: { ...node.data }, style: { opacity: 1 } })).toBe(true);
  });

  test('a moved, restyled, reselected or re-labelled node differs', () => {
    expect(sameRenderItem(node, { ...node, position: { x: 5, y: 2 } })).toBe(false);
    expect(sameRenderItem(node, { ...node, style: { opacity: 0.1 } })).toBe(false);
    expect(sameRenderItem(node, { ...node, selected: true })).toBe(false);
    expect(sameRenderItem(node, { ...node, data: { ...node.data, name: 'b' } })).toBe(false);
    expect(sameRenderItem(node, { ...node, data: { ...node.data, onRename: () => {} } })).toBe(false);
  });
});

describe('useStableItems', () => {
  test('keeps the previous object for unchanged items and takes the new one for changed items', () => {
    const { result, rerender } = renderHook(({ items }) => useStableItems(items), {
      initialProps: { items: [{ id: 'a', data: { v: 1 } }, { id: 'b', data: { v: 1 } }] },
    });
    const [a1, b1] = result.current;
    rerender({ items: [{ id: 'a', data: { v: 1 } }, { id: 'b', data: { v: 2 } }] });
    const [a2, b2] = result.current;
    expect(a2).toBe(a1);
    expect(b2).not.toBe(b1);
    expect(b2.data.v).toBe(2);
  });
});

describe('useStableCallbacks', () => {
  test('returns the same function per key, calling the latest one given', () => {
    const calls = [];
    const { result, rerender } = renderHook(({ tag }) => {
      const stable = useStableCallbacks();
      return stable('k', x => calls.push(`${tag}:${x}`));
    }, { initialProps: { tag: 'first' } });
    const f1 = result.current;
    rerender({ tag: 'second' });
    expect(result.current).toBe(f1);
    f1(1);
    expect(calls).toEqual(['second:1']);
  });
});
