import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  // @xyflow/react measures nodes via ResizeObserver, which jsdom doesn't
  // implement — a no-op stub is enough for a render-only smoke test.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

// Two causal links onto the same target, plus one unbacked — enough to
// exercise picking the right one out of a list (not just "a" link) and the
// unbacked tooltip, without needing a full model.
const model = {
  stocks: [{ id: 's1', name: 'Population', units: '', initialEquation: '100' }],
  flows: [],
  auxiliaries: [
    { id: 'a1', name: 'births', units: '', equation: '0.1 * Population' },
    { id: 'a2', name: 'deaths', units: '', equation: '0.05 * Population' },
  ],
  constants: [], tableFunctions: [],
  causalLinks: [
    { id: 'cl1', fromId: 'a1', toId: 's1', polarity: '+' },
    { id: 'cl2', fromId: 'a2', toId: 's1', polarity: '-' },
  ],
  backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'causal_link', targetId: 'cl1' }],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

// LoopsPanel starts collapsed to just its 🔗 icon (title="Causal links (N)")
// -- expanding it swaps that title-bearing button out for a checkbox +
// plain-text label with no title of its own, so the checkbox itself has to
// be found by its role/type, not by title, same pattern
// VisualDesignerStructureView.test.jsx already uses.
function expandAndShowLinks(container, getByTitle) {
  fireEvent.click(getByTitle(/Causal links/i)); // expand from the collapsed icon
  fireEvent.click(container.querySelector('input[type="checkbox"]')); // turn the overlay on
}

// The unified right panel's Coverage section (Model tab, on by default)
// legitimately lists the same causal links by the same "X → Y" label text
// — scoping to LoopsPanel's own root (found via its resize handle's stable
// aria-label) is what makes "does LoopsPanel's list show X" an unambiguous
// question again, same as it was before Coverage's content was visible by
// default.
function loopsPanelRoot(container) {
  return container.querySelector('[aria-label="Resize causal links panel"]').parentElement;
}

describe('Individual causal links list (LoopsPanel) — mobile-friendly alternative to tapping a canvas edge', () => {
  test('lists every causal link by name, not just discovered loops', () => {
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    expandAndShowLinks(container, getByTitle);
    const panel = within(loopsPanelRoot(container));
    expect(panel.getByText('births → Population')).toBeTruthy();
    expect(panel.getByText('deaths → Population')).toBeTruthy();
  });

  test('clicking a specific link\'s delete button removes only that link', () => {
    const onChange = vi.fn();
    const { container, getByTitle } = render(<VisualDesigner model={model} onChange={onChange} />);
    expandAndShowLinks(container, getByTitle);
    fireEvent.click(getByTitle('Delete link: deaths → Population'));
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.causalLinks.map(l => l.id)).toEqual(['cl1']); // cl2 (deaths) gone, cl1 (births) untouched
  });

  test('an unbacked link (no evidence/assumption) includes the same warning the canvas edge uses, alongside its full name', () => {
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    expandAndShowLinks(container, getByTitle);
    const row = within(loopsPanelRoot(container)).getByText('deaths → Population').closest('div');
    expect(row.title).toBe('deaths → Population — no evidence or assumption backs this link yet');
  });

  test('the list is visible but delete buttons are absent in readOnly Flow/Replay', () => {
    const { container, getByTitle, getByText, queryByTitle } = render(<VisualDesigner model={model} readOnly />);
    // showCausalLinks defaults off everywhere, readOnly included (only the
    // node-kind filter, not the causal-link overlay, defaults differently
    // there) — same expand-then-check-the-box steps as Design mode.
    expandAndShowLinks(container, getByTitle);
    expect(getByText('births → Population')).toBeTruthy();
    expect(queryByTitle(/Delete link/)).toBeNull();
  });
});
