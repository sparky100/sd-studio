import { describe, test, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import FormsEditor from '../../src/ui/editors/FormsEditor.jsx';

afterEach(cleanup);

// useMediaQuery reads window.matchMedia; jsdom has none by default, so the
// component sees desktop. This lets a test force the phone layout.
const originalMatchMedia = window.matchMedia;
function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: isMobile && query.includes('640px'),
    media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}
afterEach(() => { window.matchMedia = originalMatchMedia; });

// FormsEditor defaults to the 'stocks' tab (no focusVariableId), and the
// Name field sits in the card's always-visible header row (not gated behind
// expanding the card) — see FormsEditor.jsx's renderCards. One stock keeps
// exactly one "Name"-labelled input on screen at a time.
function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100', nonNegative: false, description: '' }],
    flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false, description: '' }],
    auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1', description: '' }],
    constants: [],
    tableFunctions: [],
    subscriptRanges: [],
    sectors: [],
    causalLinks: [],
  };
}

describe('FormsEditor Name field', () => {
  test('typing a new name does not commit until blur/Enter (no live rename-on-keystroke)', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'r' } }); // intermediate keystroke, not committed
    expect(calls).toHaveLength(0); // draft updates locally without touching the model
    expect(input.value).toBe('r');
  });

  test('committing a name that collides with another existing variable is rejected with an inline error', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'rate' } }); // collides with the existing auxiliary 'rate'
    fireEvent.blur(input);
    expect(calls).toHaveLength(0);
    expect(screen.getByLabelText('Name').value).toBe('reservoir'); // reverted
    expect(screen.getByText(/already used by another variable/)).toBeTruthy();
  });

  test('committing a non-colliding rename propagates to referencing equations', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'tank' } });
    fireEvent.blur(input);
    expect(calls).toHaveLength(1);
    const updated = calls[0];
    expect(updated.stocks[0].name).toBe('tank');
    expect(updated.flows.find(f => f.id === 'f1').equation).toBe('tank * rate');
  });

  test('Escape reverts the draft without committing', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'tank' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(calls).toHaveLength(0);
    expect(screen.getByLabelText('Name').value).toBe('reservoir');
  });

  test('an empty name is rejected with an inline error', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(calls).toHaveLength(0);
    expect(screen.getByText(/Name can't be empty/)).toBeTruthy();
    expect(screen.getByLabelText('Name').value).toBe('reservoir');
  });
});

// Regression: the filter row (including the filter <input> itself) used to
// be gated on the FILTERED result count, so narrowing results down to 0 or
// 1 match unmounted the only control that could clear the filter — a dead
// end with no way back to the full list.
describe('FormsEditor filter box', () => {
  function multiConstantModel() {
    return {
      stocks: [], flows: [], auxiliaries: [],
      constants: [
        { id: 'c1', name: 'firm_capacity_priority', units: '', value: 0.35, min: null, max: null, description: '' },
        { id: 'c2', name: 'merit_order_discount_per_cfd_share', units: '', value: 1.85, min: null, max: null, description: '' },
      ],
      tableFunctions: [], subscriptRanges: [], sectors: [], causalLinks: [],
    };
  }

  // Each card's name renders as an <input aria-label="Name">, not a plain
  // text node, so match on input values via getAllByLabelText.
  function nameValues() {
    return screen.getAllByLabelText('Name').map(el => el.value);
  }

  test('stays mounted and clearable after narrowing results down to exactly one match', () => {
    render(<FormsEditor model={multiConstantModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Constants' }));
    const filterInput = screen.getByPlaceholderText('Filter by name…');
    fireEvent.change(filterInput, { target: { value: 'firm' } });
    expect(nameValues()).toEqual(['firm_capacity_priority']);
    // The bug: this input used to unmount here since only 1 item matched.
    const stillThere = screen.getByPlaceholderText('Filter by name…');
    fireEvent.change(stillThere, { target: { value: '' } });
    expect(nameValues().sort()).toEqual(['firm_capacity_priority', 'merit_order_discount_per_cfd_share']);
  });

  test('stays mounted and clearable after narrowing results down to zero matches', () => {
    render(<FormsEditor model={multiConstantModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Constants' }));
    const filterInput = screen.getByPlaceholderText('Filter by name…');
    fireEvent.change(filterInput, { target: { value: 'zzz-no-match' } });
    expect(screen.queryAllByLabelText('Name')).toHaveLength(0);
    const stillThere = screen.getByPlaceholderText('Filter by name…');
    fireEvent.change(stillThere, { target: { value: '' } });
    expect(nameValues().sort()).toEqual(['firm_capacity_priority', 'merit_order_discount_per_cfd_share']);
  });
});

// Regression: a freshly-added table function's "Outside range" dropdown
// displays "Hold endpoints" (the item.extrapolation || 'clamp' fallback),
// but that's only ever a DISPLAY default -- selecting it never touches the
// field since the option was already showing. Left untouched, the field
// stayed absent from the model (and every export of it) forever, even
// though the UI clearly showed a chosen value. Write it explicitly on
// creation so the model is self-documenting from the start.
// Regression: focusVariableId used to be focusTableFunctionId, hardcoded to
// always switch to the 'tableFunctions' tab regardless of what kind of
// variable was actually being focused (e.g. Table tab's "Edit in Define" on
// a flow row) — it now resolves to whichever tab actually holds the id.
describe('FormsEditor — formula reading', () => {
  test('an expanded card shows How this works under its equation', () => {
    const m = baseModel();
    m.flows = [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate + reservoir', sourceStockId: 's1', destStockId: null, biflow: false, description: '' }];
    render(<FormsEditor model={m} onChange={() => {}} focusVariableId="f1" onClearFocusVariable={() => {}} />);
    expect(screen.getByText('How this works')).toBeTruthy();
    expect(screen.queryByText('How this formula is built')).toBeNull();
  });

  test('a one-name formula still shows How this works', () => {
    render(<FormsEditor model={baseModel()} onChange={() => {}} focusVariableId="a1" onClearFocusVariable={() => {}} />);
    expect(screen.getByText('How this works')).toBeTruthy();
  });
});

describe('FormsEditor — focusVariableId (jump from Table/Draw)', () => {
  test('switches to the variable\'s own tab and expands its card, for a non-table-function variable', () => {
    render(<FormsEditor model={baseModel()} onChange={() => {}} focusVariableId="f1" onClearFocusVariable={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Flows' }).getAttribute('aria-selected')).toBe('true');
    // The equation field is only rendered for an expanded card — see
    // FormsEditor.jsx's `isExpanded && renderForm(...)`.
    expect(screen.getByDisplayValue('reservoir * rate')).toBeTruthy();
  });

  test('calls onClearFocusVariable once the jump is handled', () => {
    const onClearFocusVariable = vi.fn();
    render(<FormsEditor model={baseModel()} onChange={() => {}} focusVariableId="f1" onClearFocusVariable={onClearFocusVariable} />);
    expect(onClearFocusVariable).toHaveBeenCalledTimes(1);
  });
});

// focusTab (Design-panel-consolidation sprint, Step 2) — jump straight to
// one of FormsEditor's own tabs, for a caller with no single variable id to
// focus by (the canvas toolbar's Sub-models dropdown "Manage sub-models…"
// link, which wants the 'sectors' tab specifically). Distinct from
// focusVariableId above.
describe('FormsEditor — focusTab (jump to a FormsEditor tab with no variable id)', () => {
  test('switches straight to the given tab', () => {
    render(<FormsEditor model={baseModel()} onChange={() => {}} focusTab="sectors" onClearFocusTab={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Sub-models' }).getAttribute('aria-selected')).toBe('true');
  });

  test('calls onClearFocusTab once the jump is handled', () => {
    const onClearFocusTab = vi.fn();
    render(<FormsEditor model={baseModel()} onChange={() => {}} focusTab="sectors" onClearFocusTab={onClearFocusTab} />);
    expect(onClearFocusTab).toHaveBeenCalledTimes(1);
  });

  test('with no focusTab, defaults to the stocks tab as before', () => {
    render(<FormsEditor model={baseModel()} onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Stocks' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('FormsEditor — new table function defaults', () => {
  test('a new table function is created with extrapolation explicitly set to "clamp"', () => {
    let latest = null;
    render(<FormsEditor model={baseModel()} onChange={m => { latest = m; }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Table Functions' }));
    // Two "+ Add Table Function" buttons render when the list is empty (the
    // section header's and the empty-state panel's) -- either works.
    fireEvent.click(screen.getAllByText('+ Add Table Function')[0]);
    expect(latest).not.toBeNull();
    expect(latest.tableFunctions).toHaveLength(1);
    expect(latest.tableFunctions[0].extrapolation).toBe('clamp');
    expect(latest.tableFunctions[0].interpolation).toBe('linear');
  });
});

// Regression: a filter that matches nothing used to show the exact same
// "No X yet" / "Add one to get started" empty state as a tab with zero
// items total -- misleading (there IS data, the filter just hides all of
// it) and the "+ Add" button was a trap, since a freshly-added item's
// default name almost never matches the current filter text and would
// vanish from view the instant it's created. Applies uniformly to every
// tab, keyed off the shared items/lcFilter computation, not per-tab logic.
describe('FormsEditor — empty state distinguishes "no items" from "filter matched nothing"', () => {
  function twoConstantModel() {
    return {
      stocks: [], flows: [], auxiliaries: [],
      constants: [
        { id: 'c1', name: 'alpha', units: '', value: 1, min: null, max: null, description: '' },
        { id: 'c2', name: 'beta', units: '', value: 2, min: null, max: null, description: '' },
      ],
      tableFunctions: [], subscriptRanges: [], sectors: [], causalLinks: [],
    };
  }

  test('a genuinely empty tab still shows "No X yet" and the Add button', () => {
    render(<FormsEditor model={{ stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], subscriptRanges: [], sectors: [], causalLinks: [] }} onChange={() => {}} />);
    expect(screen.getByText('No stocks yet')).toBeTruthy();
    expect(screen.getByText(/Add a stock to get started/)).toBeTruthy();
  });

  test('a filter matching nothing shows "No X match" instead, with no Add button and no "yet" copy', () => {
    render(<FormsEditor model={twoConstantModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Constants' }));
    fireEvent.change(screen.getByPlaceholderText('Filter by name…'), { target: { value: 'zzz-no-match' } });
    expect(screen.getByText('No constants match "zzz-no-match"')).toBeTruthy();
    expect(screen.getByText(/clear the filter above/)).toBeTruthy();
    expect(screen.queryByText('No constants yet')).toBeNull();
    expect(screen.queryByText(/get started/)).toBeNull();
    // The header's own "+ Add Constant" button is always present; the
    // empty-state panel's copy of it must NOT be -- so there's exactly one.
    expect(screen.getAllByText('+ Add Constant')).toHaveLength(1);
  });

  test('clearing the filter back to empty restores the real list (regression stays fixed alongside this change)', () => {
    render(<FormsEditor model={twoConstantModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Constants' }));
    const filterInput = screen.getByPlaceholderText('Filter by name…');
    fireEvent.change(filterInput, { target: { value: 'zzz-no-match' } });
    expect(screen.getByText(/No constants match/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Filter by name…'), { target: { value: '' } });
    expect(screen.queryByText(/No constants match/)).toBeNull();
    expect(screen.getAllByLabelText('Name').map(el => el.value).sort()).toEqual(['alpha', 'beta']);
  });
});

// Evidence/Assumptions tabs (the record-centric flip side of
// InspectorPanel's BackingSection): create/edit a record, attach it to a
// model element from here (not just from Draw), and see the exact same
// backingLinks/evidence/assumptions shape BackingSection itself reads.
// Needs a stateful wrapper, not a one-shot render — adding a record only
// exists in the DOM once onChange's patch actually becomes the next model
// prop (real app behavior, ModelDetail.jsx's handleModelChange).
function ControlledFormsEditor({ initialModel, ...props }) {
  const [model, setModel] = useState(initialModel);
  return <FormsEditor model={model} onChange={setModel} {...props} />;
}

// Evidence/assumption cards open collapsed; open every one on screen.
function expandRecords() {
  for (const b of screen.queryAllByLabelText(/^Expand (evidence|assumption)$/)) fireEvent.click(b);
}

describe('FormsEditor — Evidence/Assumptions tabs', () => {
  function modelWithBackables() {
    return { ...baseModel(), evidence: [], assumptions: [], backingLinks: [] };
  }

  test('creating evidence, editing its description, and attaching it to a stock produces a matching backingLinks row', () => {
    render(<ControlledFormsEditor initialModel={modelWithBackables()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    // Two "+ Add Evidence" buttons render while the list is empty (the
    // section header's and the empty-state panel's) -- either works.
    fireEvent.click(screen.getAllByText('+ Add Evidence')[0]);

    const descInput = screen.getByPlaceholderText("What's the evidence?");
    fireEvent.change(descInput, { target: { value: 'Census figure' } });
    expect(screen.getByPlaceholderText("What's the evidence?").value).toBe('Census figure');

    expect(screen.getByText('Not attached to anything yet.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Attach to element'), { target: { value: 'stock:s1' } });
    expect(screen.queryByText('Not attached to anything yet.')).toBeNull();
    // baseModel()'s stock s1 is named 'reservoir' — the chip shows the
    // target's real label, not its raw id.
    expect(screen.getByText('reservoir')).toBeTruthy();
  });

  test('detaching a link removes the chip but leaves the evidence record itself (re-attachable orphan)', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [{ id: 'ev1', type: 'data', description: 'Census figure' }],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'stock', targetId: 's1' }],
    };
    render(<ControlledFormsEditor initialModel={model} onFocusVariable={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    expandRecords();
    expect(screen.getByLabelText('Locate reservoir on canvas')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Detach'));
    // The chip (and its jump icons) is gone -- 'reservoir' still legitimately
    // appears as a re-attach option in the picker now that it's unlinked,
    // so assert on the chip-only affordance rather than the text itself.
    expect(screen.queryByLabelText('Locate reservoir on canvas')).toBeNull();
    expect(screen.getByDisplayValue('Census figure')).toBeTruthy();
    expect(screen.getByText('Not attached to anything yet.')).toBeTruthy();
  });

  test('deleting an evidence record removes it and any backingLinks referencing it, not just the row', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [{ id: 'ev1', type: 'data', description: 'Census figure' }],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'stock', targetId: 's1' }],
    };
    let latest = null;
    render(<FormsEditor model={model} onChange={m => { latest = m; }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    fireEvent.click(screen.getByLabelText('Delete evidence'));
    expect(latest.evidence).toHaveLength(0);
    expect(latest.backingLinks).toHaveLength(0);
  });

  test('jump icons on a linked chip: "Locate on canvas" fires onFocusVariable, "Edit in Define" switches tabs locally', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [{ id: 'ev1', type: 'data', description: 'Census figure' }],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'stock', targetId: 's1' }],
    };
    const onFocusVariable = vi.fn();
    render(<ControlledFormsEditor initialModel={model} onFocusVariable={onFocusVariable} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    expandRecords();

    fireEvent.click(screen.getByLabelText('Locate reservoir on canvas'));
    expect(onFocusVariable).toHaveBeenCalledWith('s1');

    fireEvent.click(screen.getByLabelText('Edit reservoir in Define'));
    expect(screen.getByRole('tab', { name: 'Stocks' }).getAttribute('aria-selected')).toBe('true');
  });

  test('a causal-link target chip opens its details in the Causal Links category', () => {
    const model = {
      ...modelWithBackables(),
      flows: [{ id: 'f1', name: 'outflow', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null }],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'f1', polarity: '+' }],
      assumptions: [{ id: 'as1', text: 'Flow scales linearly', contested: false }],
      backingLinks: [{ id: 'bl1', recordType: 'assumption', recordId: 'as1', targetType: 'causal_link', targetId: 'cl1' }],
    };
    render(<ControlledFormsEditor initialModel={model} onFocusVariable={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Assumptions' }));
    expandRecords();
    expect(screen.getByLabelText(/^Locate .* on canvas$/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/^Edit .* in Define$/));
    expect(screen.getByRole('tab', { name: 'Causal Links' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('region', { name: 'Details reservoir to outflow' })).toBeTruthy();
  });

  test('the "Contested?" checkbox on an assumption patches the record', () => {
    const model = {
      ...modelWithBackables(),
      assumptions: [{ id: 'as1', text: 'Flow scales linearly', contested: false }],
    };
    let latest = null;
    render(<FormsEditor model={model} onChange={m => { latest = m; }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Assumptions' }));
    expandRecords();
    fireEvent.click(screen.getByLabelText('Contested?'));
    expect(latest.assumptions[0].contested).toBe(true);
  });

  test('editing the name field on an evidence record updates it', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [{ id: 'ev1', type: 'data', description: 'Census figure' }],
    };
    render(<ControlledFormsEditor initialModel={model} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    expandRecords();
    fireEvent.change(screen.getByLabelText('Evidence name'), { target: { value: 'Census 2023' } });
    // The collapsed card now shows the name instead of the id.
    fireEvent.click(screen.getByLabelText('Collapse evidence'));
    expect(screen.getByText('Census 2023')).toBeTruthy();
  });

  test('the filter box matches evidence by name or description', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [
        { id: 'ev1', name: 'Census name', type: 'data', description: 'Census figure' },
        { id: 'ev2', name: 'Industry name', type: 'literature', description: 'Industry report' },
      ],
    };
    render(<ControlledFormsEditor initialModel={model} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    // Filter by description still works.
    fireEvent.change(screen.getByPlaceholderText('Filter by description…'), { target: { value: 'census' } });
    expect(screen.getByText('Census name')).toBeTruthy();
    expect(screen.queryByText('Industry name')).toBeNull();
    // Filter by name also works.
    fireEvent.change(screen.getByPlaceholderText('Filter by description…'), { target: { value: 'industry' } });
    expect(screen.getByText('Industry name')).toBeTruthy();
    expect(screen.queryByText('Census name')).toBeNull();
  });

  test('a source is editable and its URL is a safe link, even folded', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [{ id: 'ev1', type: 'data', description: 'Census figure', source: 'ONS 2025; https://example.com/census' }],
    };
    render(<ControlledFormsEditor initialModel={model} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));

    // Visible before expanding: the citation can be opened straight from the list.
    let link = screen.getByRole('link', { name: 'https://example.com/census' });
    expect(link.getAttribute('href')).toBe('https://example.com/census');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer nofollow');

    expandRecords();
    fireEvent.change(screen.getByLabelText('Evidence source'), { target: { value: 'Updated: https://example.org/new' } });
    link = screen.getByRole('link', { name: 'https://example.org/new' });
    expect(link.getAttribute('href')).toBe('https://example.org/new');
  });

  test('editing the source field patches the evidence record and no unsafe scheme becomes a link', () => {
    const model = {
      ...modelWithBackables(),
      evidence: [{ id: 'ev1', type: 'data', description: 'Census figure', source: 'javascript:alert(1)' }],
    };
    let latest = null;
    render(<FormsEditor model={model} onChange={m => { latest = m; }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    expandRecords();
    expect(screen.queryAllByRole('link').some(a => /^javascript:/i.test(a.getAttribute('href') || ''))).toBe(false);
    fireEvent.change(screen.getByLabelText('Evidence source'), { target: { value: 'https://example.com/census' } });
    expect(latest.evidence[0].source).toBe('https://example.com/census');
  });
});

// Keeps the model in state so adds and edits show up, as in the app.
function Live({ initial }) {
  const [model, setModel] = useState(initial);
  return <FormsEditor model={model} onChange={setModel} />;
}

function cardNames() {
  return screen.getAllByLabelText('Name').map(i => i.value);
}

function withSubModels() {
  return {
    ...baseModel(),
    subModels: [{ id: 'sm1', name: 'Water', color: '#3498DB' }, { id: 'sm2', name: 'Demand', color: '#E74C3C' }],
    stocks: [
      { id: 's1', name: 'reservoir', units: '', initialEquation: '100', subModelId: 'sm1' },
      { id: 's2', name: 'customers', units: '', initialEquation: '10', subModelId: 'sm2' },
      { id: 's3', name: 'cash', units: '', initialEquation: '0' },
    ],
  };
}

describe('FormsEditor sub-model filter (pills, as in Flow)', () => {
  const pill = name => screen.getByRole('button', { name: new RegExp(`^${name}$`) });

  test('narrows the list to one or more sub-models, or to unassigned items', () => {
    render(<Live initial={withSubModels()} />);
    expect(screen.getByRole('group', { name: 'Filter by sub-model' })).toBeTruthy();
    expect(cardNames()).toEqual(['reservoir', 'customers', 'cash']);
    expect(pill('All').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(pill('Demand'));
    expect(cardNames()).toEqual(['customers']);
    expect(screen.getByText('1 of 3 items')).toBeTruthy();
    expect(pill('All').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pill('Water'));
    expect(cardNames()).toEqual(['reservoir', 'customers']);
    fireEvent.click(pill('Unassigned'));
    expect(cardNames()).toEqual(['cash']);
    expect(pill('Water').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pill('All'));
    expect(cardNames()).toHaveLength(3);
  });

  test('is not offered on the Sub-models tab, or when the model has no sub-models', () => {
    const { unmount } = render(<Live initial={withSubModels()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Sub-models/i }));
    expect(screen.queryByRole('group', { name: 'Filter by sub-model' })).toBeNull();
    unmount();
    render(<Live initial={{ ...baseModel(), stocks: [...baseModel().stocks, { id: 's2', name: 'b', initialEquation: '1' }] }} />);
    expect(screen.queryByRole('group', { name: 'Filter by sub-model' })).toBeNull();
  });

  test('a stock added while one sub-model is selected goes into it', () => {
    let latest;
    function Spy({ initial }) {
      const [model, setModel] = useState(initial);
      latest = model;
      return <FormsEditor model={model} onChange={setModel} />;
    }
    render(<Spy initial={withSubModels()} />);
    fireEvent.click(pill('Water'));
    fireEvent.click(screen.getByRole('button', { name: /^\+ Add Stock$/ }));
    expect(latest.stocks.at(-1).subModelId).toBe('sm1');
    expect(cardNames()).toEqual(['New Stock', 'reservoir']);
    // With two selected it can't tell which, so the new item is unassigned.
    fireEvent.click(pill('Demand'));
    fireEvent.click(screen.getByRole('button', { name: /^\+ Add Stock$/ }));
    expect(latest.stocks.at(-1).subModelId).toBeUndefined();
  });
});

describe('FormsEditor adding', () => {
  test('a new item appears at the top of the list, newest first, without reordering the model', () => {
    let latest;
    function Spy({ initial }) {
      const [model, setModel] = useState(initial);
      latest = model;
      return <FormsEditor model={model} onChange={setModel} />;
    }
    render(<Spy initial={withSubModels()} />);
    const add = screen.getByRole('button', { name: /^\+ Add Stock$/ });
    fireEvent.click(add);
    expect(cardNames()[0]).toBe('New Stock');
    // Rename the first new stock so the two new ones can be told apart.
    const first = screen.getAllByLabelText('Name')[0];
    fireEvent.focus(first);
    fireEvent.change(first, { target: { value: 'first_added' } });
    fireEvent.blur(first);
    fireEvent.click(add);
    expect(cardNames().slice(0, 2)).toEqual([latest.stocks.at(-1).name, 'first_added']);
    expect(cardNames().slice(2)).toEqual(['reservoir', 'customers', 'cash']);
    // The model's own order is unchanged: new stocks are appended.
    expect(latest.stocks.map(s => s.name).slice(0, 4)).toEqual(['reservoir', 'customers', 'cash', 'first_added']);
  });

  test('adding clears a text filter so the new item is not hidden', () => {
    render(<Live initial={withSubModels()} />);
    const filter = screen.getByPlaceholderText('Filter by name…');
    fireEvent.change(filter, { target: { value: 'cash' } });
    expect(cardNames()).toEqual(['cash']);
    fireEvent.click(screen.getByRole('button', { name: /^\+ Add Stock$/ }));
    expect(filter.value).toBe('');
    expect(cardNames()[0]).toBe('New Stock');
  });
});

// On a phone the pill row is a single-line horizontal scroll (no wrap), so it
// doesn't eat the space above the list; the long table explanation is dropped
// on mobile too. jsdom has no layout, so these pin the CSS contract.
describe('FormsEditor sub-model filter — mobile', () => {
  test('the strip does not wrap and scrolls horizontally below the breakpoint', () => {
    setMobile(true);
    render(<Live initial={withSubModels()} />);
    const group = screen.getByRole('group', { name: 'Filter by sub-model' });
    expect(group.style.flexWrap).toBe('nowrap');
    expect(group.style.overflowX).toBe('auto');
  });

  test('desktop keeps the wrapping strip', () => {
    render(<Live initial={withSubModels()} />);
    const group = screen.getByRole('group', { name: 'Filter by sub-model' });
    expect(group.style.flexWrap).toBe('wrap');
    expect(group.style.overflowX).toBe('visible');
  });

  test('the table explanation is hidden on mobile', () => {
    setMobile(true);
    render(<Live initial={withSubModels()} />);
    expect(screen.queryByText(/A stock is a quantity/)).toBeNull();
  });

  test('filtering still works on mobile', () => {
    setMobile(true);
    render(<Live initial={withSubModels()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Demand$/ }));
    expect(cardNames()).toEqual(['customers']);
  });
});

describe('FormsEditor evidence and assumption cards', () => {
  test('open collapsed, with a one-line preview and link count, and expand on click', () => {
    render(<Live initial={{ ...baseModel(), evidence: [{ id: 'e1', name: 'A study name', type: 'literature', description: 'A study' }], assumptions: [],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'e1', targetType: 'stock', targetId: 's1' }] }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    expect(screen.getByText('A study name')).toBeTruthy();
    expect(screen.getByText('1 link')).toBeTruthy();
    expect(screen.queryByLabelText('Evidence')).toBeNull();
    fireEvent.click(screen.getByLabelText('Expand evidence'));
    expect(screen.getByLabelText('Evidence').value).toBe('A study');
    fireEvent.click(screen.getByLabelText('Collapse evidence'));
    expect(screen.queryByLabelText('Evidence')).toBeNull();
  });

  test('"Open in Define" from a variable lands on the record, expanded', () => {
    render(<Live initial={{ ...baseModel(), evidence: [{ id: 'e1', name: 'A study name', type: 'literature', description: 'A study' }], assumptions: [],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'e1', targetType: 'stock', targetId: 's1' }] }} />);
    // The stock card's Evidence & assumptions section, from Define itself.
    fireEvent.click(screen.getAllByText('▸')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Evidence & assumptions/ }));
    expect(screen.getByRole('button', { name: /Evidence & assumptions/ }).textContent).toContain('1 evidence, 0 assumptions');
    fireEvent.click(screen.getByLabelText('Open evidence in Define'));
    expect(screen.getByRole('tab', { name: 'Evidence' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText('Evidence').value).toBe('A study');
  });

  test('a variable card can attach an existing record', () => {
    render(<Live initial={{ ...baseModel(), evidence: [{ id: 'e1', name: 'A study name', type: 'literature', description: 'A study' }], assumptions: [], backingLinks: [] }} />);
    fireEvent.click(screen.getAllByText('▸')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Evidence & assumptions/ }));
    fireEvent.change(screen.getByLabelText('Attach existing evidence'), { target: { value: 'e1' } });
    expect(screen.getByLabelText('Evidence').value).toBe('A study');
    expect(screen.queryByLabelText('Attach existing evidence')).toBeNull();
  });
});

describe('FormsEditor evidence and assumption text', () => {
  test('is a multi-line box, like a description', () => {
    render(<Live initial={{ ...baseModel(), evidence: [{ id: 'e1', name: 'A study name', type: 'literature', description: 'A study' }], assumptions: [{ id: 'as1', name: 'Linear assumption', text: 'Linear' }] }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Evidence' }));
    expandRecords();
    const ev = screen.getByLabelText('Evidence');
    expect(ev.tagName).toBe('TEXTAREA');
    expect(ev.getAttribute('rows')).toBe('4');
    fireEvent.click(screen.getByRole('tab', { name: 'Assumptions' }));
    expandRecords();
    expect(screen.getByLabelText('Assumption').tagName).toBe('TEXTAREA');
  });
});

describe('FormsEditor — arrayed table functions', () => {
  const model = () => ({
    ...baseModel(),
    tableFunctions: [{
      id: 'tf1', name: 'curve', inputVariableId: null, outputUnits: 'u', interpolation: 'linear', extrapolation: 'clamp',
      xyData: [{ x: 0, y: 0 }, { x: 10, y: 10 }],
      subscripts: ['r'],
      exceptTables: { East: [{ x: 0, y: 0 }, { x: 10, y: 20 }] },
      description: '',
    }],
    subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }],
  });

  test('chooses a curve per element and edits that curve', () => {
    const calls = [];
    render(<FormsEditor model={model()} onChange={m => calls.push(m)} focusVariableId="tf1" onClearFocusVariable={() => {}} />);
    const picker = screen.getByLabelText('Curve to edit');
    expect(picker.value).toBe('');
    fireEvent.change(picker, { target: { value: 'East' } });
    expect(screen.getByText('Use base curve')).toBeTruthy();
    expect(screen.getByDisplayValue('20')).toBeTruthy();
    const yInputs = document.querySelectorAll('input[type="number"]');
    // Last pair is the East curve's y value; changing it writes exceptTables.East.
    fireEvent.change(yInputs[yInputs.length - 1], { target: { value: '25' } });
    const latest = calls[calls.length - 1];
    expect(latest.tableFunctions[0].exceptTables.East.at(-1).y).toBe(25);
    expect(latest.tableFunctions[0].xyData.at(-1).y).toBe(10);
  });
});

describe('FormsEditor — per-element slider bounds', () => {
  const model = () => ({
    ...baseModel(),
    constants: [{ id: 'c1', name: 'rate', units: '1/year', value: { East: 1, West: 2 }, subscripts: ['r'], min: 0, max: 10, description: '' }],
    subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }],
  });

  test('sets a min for one element without changing the parent bound', () => {
    const calls = [];
    render(<FormsEditor model={model()} onChange={m => calls.push(m)} focusVariableId="c1" onClearFocusVariable={() => {}} />);
    fireEvent.click(screen.getByText('Use the same min/max for every element'));
    fireEvent.change(screen.getByLabelText('min for East'), { target: { value: '2' } });
    const latest = calls[calls.length - 1];
    expect(latest.constants[0].elementBounds).toEqual({ East: { min: 2 } });
    expect(latest.constants[0].min).toBe(0);
    expect(latest.constants[0].max).toBe(10);
  });
});

describe('FormsEditor — per-element descriptions', () => {
  const model = () => ({
    ...baseModel(),
    constants: [{ id: 'c1', name: 'rate', units: '1/year', value: { East: 1, West: 2 }, subscripts: ['r'], description: '', elementDescriptions: { East: 'East only.' } }],
    subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }],
  });

  test('sets one element\'s description without changing the parent', () => {
    const calls = [];
    render(<FormsEditor model={model()} onChange={m => calls.push(m)} focusVariableId="c1" onClearFocusVariable={() => {}} />);
    fireEvent.click(screen.getByText(/1 element with their own description/));
    const input = screen.getByLabelText('description for East');
    expect(input.value).toBe('East only.');
    fireEvent.change(input, { target: { value: 'East, described.' } });
    const latest = calls[calls.length - 1];
    expect(latest.constants[0].elementDescriptions).toEqual({ East: 'East, described.' });
  });
});

// Refinements: search must never mount every matching equation editor.
describe('independent compact filters', () => {
  const sample = { stocks: [{ id: 's', name: 'Customers', initialEquation: '1' }], flows: [], auxiliaries: [], constants: [], tableFunctions: [{ id: 'tf', name: 'Tariff curve', xyData: [{ x: 0, y: 0 }, { x: 1, y: 2 }] }], subModels: [] };
  test('one table function has a visible filter and does not inherit stock search', () => {
    render(<FormsEditor model={sample} onChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Filter Stocks'), { target: { value: 'Customers' } });
    expect(screen.queryByText('Initial Value')).toBeNull();
    fireEvent.click(screen.getByText('Table Functions'));
    expect(screen.getByLabelText('Filter Table Functions').value).toBe('');
    expect(screen.getByDisplayValue('Tariff curve')).toBeTruthy();
    expect(screen.queryByText('Curve preview')).toBeNull();
    fireEvent.change(screen.getByLabelText('Filter Table Functions'), { target: { value: 'missing' } });
    expect(screen.getByText(/No table functions match/i)).toBeTruthy();
    fireEvent.click(screen.getByText('Stocks'));
    expect(screen.getByLabelText('Filter Stocks').value).toBe('Customers');
    fireEvent.click(screen.getByLabelText('Clear filter'));
    expect(screen.getByLabelText('Filter Stocks').value).toBe('');
  });
});
