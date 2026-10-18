// Keeps React Flow node and edge objects the same object from one render to
// the next when nothing about them changed. VisualDesigner rebuilds its node
// and edge lists on every render; React Flow only skips re-rendering a node
// or edge whose object is identical to last time, so without this every
// click (a selection, a hover highlight) re-rendered every node and edge.
// On a model with ~850 nodes and ~900 edges that took seconds.

import { useRef } from 'react';

function shallowEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || a[k] !== b[k]) return false;
  }
  return true;
}

// One level deeper than shallowEqual: a node's own fields are compared by
// value, and its object-valued fields (data, style, position, measured,
// markerEnd...) shallowly. Callbacks inside `data` must be stable for this to
// match — see useStableCallbacks.
export function sameRenderItem(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    const va = a[k], vb = b[k];
    if (va === vb) continue;
    if (va && vb && typeof va === 'object' && typeof vb === 'object' && !Array.isArray(va) && shallowEqual(va, vb)) continue;
    return false;
  }
  return true;
}

// Returns `items` with every item that matches last render's item of the
// same id replaced by last render's object.
export function useStableItems(items) {
  const prevRef = useRef(new Map());
  const prev = prevRef.current;
  const next = new Map();
  const out = items.map(item => {
    const old = prev.get(item.id);
    const kept = old && sameRenderItem(old, item) ? old : item;
    next.set(item.id, kept);
    return kept;
  });
  prevRef.current = next;
  return out;
}

// stable(key, fn) returns the same function for the same key on every
// render, which calls the latest `fn` given for that key. Lets per-node
// callbacks (rename, toggle, …) be built inline each render without making
// every node look changed. A key not asked for in a render is dropped.
export function useStableCallbacks() {
  const ref = useRef({ entries: new Map(), seen: new Set() });
  const state = ref.current;
  // Prune keys from the previous render that weren't asked for again.
  if (state.seen.size) {
    for (const k of state.entries.keys()) if (!state.seen.has(k)) state.entries.delete(k);
    state.seen = new Set();
  }
  return function stable(key, fn) {
    state.seen.add(key);
    let entry = state.entries.get(key);
    if (!entry) {
      entry = { fn, call: (...args) => entry.fn(...args) };
      state.entries.set(key, entry);
    } else {
      entry.fn = fn;
    }
    return entry.call;
  };
}
