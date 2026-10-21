import { useState, useEffect, useMemo } from 'react';
import {
  getSimulatorSettings,
  saveSimulatorSettings,
  deleteSimulatorSettings,
  simulatorUrl,
  simulatorEmbedSnippet,
} from '../../db/publishedSimulators.js';
import { listOverridableVariables, parseOverrideKey } from '../../engine/applyOverrides.js';
import { MAX_DISTINGUISHABLE_COMPARISONS } from '../execute/resultsSeries.js';
import { getScenarios } from '../../db/models.js';
import { validateModel } from '../../engine/validator.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// The owner's controls for a published simulator.
//
// The two decisions this panel exists to capture:
//
// 1. **Whether to publish at all.** Publishing is a deliberate act with a
//    consequence the owner should be told about: the model's equations
//    become readable by anyone with the link. That is the point — it is
//    what Vensim's Model Reader and isee's Player do — but it is not
//    something to do by accident.
// 2. **What is exposed.** A model with thirty constants does not hand all
//    thirty to a client. The owner picks the parameters a client may move
//    and the outputs they see.
//
// The settings are stored as variable IDs, not names, so a rename in the
// model does not silently change what the simulator exposes.

function VariablePicker({ label, hint, items, selected, onChange }) {
  const { C: d } = useTheme();
  const [filter, setFilter] = useState('');

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return items;
    return items.filter(i => i.name.toLowerCase().includes(q));
  }, [items, filter]);

  const selectedSet = new Set(selected);

  function toggle(id) {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange([...next]);
  }

  return (
    <div style={{ marginBottom: t.space.md }}>
      <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 2 }}>{label}</div>
      {hint && <div style={{ fontSize: '11px', color: d.textMuted, marginBottom: 6 }}>{hint}</div>}
      {items.length === 0 ? (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Nothing to choose from.</div>
      ) : (
        <>
          {items.length > 6 && (
            <input
              type="text"
              value={filter}
              onChange={e => setFilter(e.target.value)}
              placeholder="Filter…"
              aria-label={`Filter ${label.toLowerCase()}`}
              style={{ width: '100%', padding: '5px 8px', marginBottom: 6, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text }}
            />
          )}
          <div style={{ maxHeight: 150, overflowY: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '4px 0' }}>
            {shown.map(item => (
              <label key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}>
                <input type="checkbox" checked={selectedSet.has(item.id)} onChange={() => toggle(item.id)} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.name}>{item.name}</span>
                {item.units && <span style={{ color: d.textMuted }}>{item.units}</span>}
              </label>
            ))}
            {shown.length === 0 && (
              <div style={{ padding: '4px 8px', fontSize: t.fontSize.xs, color: d.textMuted }}>Nothing matches that filter.</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// The published cases. A scenario the owner saves in the Scenario tab —
// "High demand", "Policy shock" — becomes a case a visitor can select on
// the public page.
//
// The honest warning matters here. A scenario sets specific parameters. If
// one of them is not exposed, the visitor sees the results change in a
// way they cannot attribute or control — the worst behaviour a published
// model can have, and the kind that gets a model disbelieved in a
// meeting. So the owner is told, with the option to fix it in one click.
function CasePicker({ label, hint, cases, selected, exposedIds, onChange, onExpose }) {
  const { C: d } = useTheme();
  const selectedSet = new Set(selected);
  // A published case is drawn as a line on every chart, and the line
  // styles run out at six — past that, two cases would be drawn with the
  // SAME dash and opacity, and the reader could not tell them apart. So
  // the seventh is refused here, where the owner can see why, rather
  // than silently producing a chart that lies.
  const atLimit = selected.length >= MAX_DISTINGUISHABLE_COMPARISONS;

  function toggle(id) {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange([...next]);
  }

  if (cases.length === 0) {
    return (
      <div style={{ marginBottom: t.space.md }}>
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 2 }}>{label}</div>
        {hint && <div style={{ fontSize: '11px', color: d.textMuted, marginBottom: 6 }}>{hint}</div>}
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          No saved scenarios yet. Save one in the Run tab&rsquo;s Scenarios panel and it
          will be offered here.
        </div>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: t.space.md }}>
      <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 2 }}>{label}</div>
      {hint && <div style={{ fontSize: '11px', color: d.textMuted, marginBottom: 6 }}>{hint}</div>}
      <div style={{ maxHeight: 190, overflowY: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '4px 0' }}>
        {cases.map(c => {
          const checked = selectedSet.has(c.id);
          const disabled = !checked && atLimit;
          return (
          <div key={c.id} style={{ padding: '4px 8px', borderBottom: `1px solid ${d.border}` }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 6, cursor: disabled ? 'default' : 'pointer', fontSize: t.fontSize.xs, color: disabled ? d.textMuted : d.text }}>
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggle(c.id)}
                style={{ marginTop: 2 }}
              />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: t.fontWeight.semibold }}>{c.name}</span>
                {c.description && (
                  <span style={{ display: 'block', color: d.textMuted, fontSize: '11px', lineHeight: 1.4 }}>{c.description}</span>
                )}
              </span>
            </label>
            {c.missing.length > 0 && (
              <p style={{ margin: '2px 0 0 20px', fontSize: '11px', color: d.warning, lineHeight: 1.4 }}>
                {`Sets ${c.missing.map(m => m.name).join(', ')} — not exposed, so a visitor would see the results change without being able to see why.`}
                {' '}
                <button
                  type="button"
                  onClick={() => onExpose(c.missing.flatMap(m => m.idsToAdd))}
                  style={{ background: 'none', border: 'none', padding: 0, color: d.accent, cursor: 'pointer', fontSize: '11px', textDecoration: 'underline' }}
                >
                  Expose {c.missing.length === 1 ? 'it' : 'them'}
                </button>
              </p>
            )}
          </div>
          );
        })}
      </div>
      {atLimit && (
        <p style={{ margin: '4px 0 0', fontSize: '11px', color: d.warning, lineHeight: 1.4 }}>
          {`Up to ${MAX_DISTINGUISHABLE_COMPARISONS} cases can be compared at once — past that two cases would be drawn on the chart identically. Untick one to publish another.`}
        </p>
      )}
    </div>
  );
}

export default function PublishedSimulatorSection({ modelId, model }) {
  const { C: d } = useTheme();
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(null);
  // The working copy of the settings — edited locally, saved explicitly.
  // Publishing settings is a deliberate act, so it is saved, not
  // auto-saved on every keystroke. It starts non-null because the pickers
  // are shown from the first render, before the simulator's own settings
  // have loaded.
  const [draft, setDraft] = useState({
    title: '', description: '', exposedParams: [], exposedOutputs: [], exposedScenarios: [], enabled: true,
  });
  // The model's saved scenarios — the candidates for the published cases.
  const [scenarios, setScenarios] = useState([]);

  // The model's own variables — the stocks, flows, auxiliaries and
  // constants the pickers list.
  //
  // ModelDetail hands this panel the IN-MEMORY MODEL OBJECT: the model
  // JSON spread at the top level, with the row's id, name, description,
  // is_public and is_locked merged in (ModelDetail.jsx's load path). So
  // the variables are at the top level of `model` — there is no
  // `model.model_json` to read. A database row is accepted too, for the
  // case where a caller has one: its model lives under `model_json`.
  const modelJson = useMemo(() => {
    if (!model) return null;
    return (model.model_json && typeof model.model_json === 'object') ? model.model_json : model;
  }, [model]);

  // The candidates for each picker, and the selection the model's own
  // settings imply.
  //
  // The author has already told Loop which parameters matter (the Slider
  // Parameters list in Run → Settings) and which outputs are worth
  // watching (the Output Variables list). Asking them to choose all over
  // again, from every variable in the model, would be asking a question
  // they have already answered — so the panel shows every candidate, with
  // the settings' answer already ticked, and lets them narrow it.
  //
  // Parameters: every constant. Ticked = the ones the Run tab shows as
  // sliders, i.e. all but the ones the author hid in Settings.
  const paramChoices = useMemo(() => {
    if (!modelJson) return [];
    const unitsById = new Map((modelJson.constants || []).map(c => [c.id, c.units]));
    return listOverridableVariables(modelJson)
      .filter(p => p.kind === 'constant')
      .map(p => ({ ...p, units: unitsById.get(p.baseId || p.id) || '' }));
  }, [modelJson]);

  // Outputs: every stock, flow and auxiliary — the same list Run →
  // Settings offers.
  const outputChoices = useMemo(
    () => (modelJson ? [
      ...(modelJson.stocks || []).map(s => ({ id: s.id, name: s.name, units: s.units })),
      ...(modelJson.flows || []).map(f => ({ id: f.id, name: f.name, units: f.units })),
      ...(modelJson.auxiliaries || []).map(a => ({ id: a.id, name: a.name, units: a.units })),
    ] : []),
    [modelJson],
  );

  // The selection the model's own settings imply — what the Run tab
  // shows today. It is what the panel starts from, before the first
  // publish and after a reopen, so the owner sees their own answer rather
  // than an empty list they have to rebuild.
  //
  // Parameters: the constants the Run tab shows as sliders — all but the
  // ones the author hid in Settings.
  // Outputs: the author's curated Output Variables, or every output if
  // they have curated none (an empty list means "show everything" in the
  // Run tab, and means the same here).
  const settingsSelection = useMemo(() => {
    if (!modelJson) return { params: [], outputs: [] };
    const hidden = new Set(modelJson.experimentDefaults?.hiddenSliderParams || []);
    const params = listOverridableVariables(modelJson)
      .filter(p => p.kind === 'constant' && !hidden.has(p.id))
      .map(p => p.id);
    const curated = modelJson.experimentDefaults?.outputVariables || [];
    const allOutputs = [
      ...(modelJson.stocks || []).map(s => s.id),
      ...(modelJson.flows || []).map(f => f.id),
      ...(modelJson.auxiliaries || []).map(a => a.id),
    ];
    return { params, outputs: curated.length > 0 ? curated : allOutputs };
  }, [modelJson]);

  // The model's saved scenarios — the candidates for the published cases.
  useEffect(() => {
    let cancelled = false;
    getScenarios(modelId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { setError(error.message || 'Could not load the saved scenarios.'); return; }
        setScenarios(data || []);
      })
      .catch(() => { if (!cancelled) setScenarios([]); });
    return () => { cancelled = true; };
  }, [modelId]);

  // The expanded constant rows, grouped by their base variable. A
  // subscripted constant is one variable to the modeller and several rows
  // to the sliders, and a scenario's override key can name either.
  const constantRowsByBase = useMemo(() => {
    const map = new Map();
    if (!modelJson) return map;
    for (const p of listOverridableVariables(modelJson)) {
      if (p.kind !== 'constant') continue;
      if (!map.has(p.baseId)) map.set(p.baseId, []);
      map.get(p.baseId).push(p.id);
    }
    return map;
  }, [modelJson]);

  const constantNameById = useMemo(() => {
    const map = new Map();
    for (const c of modelJson?.constants || []) map.set(c.id, c.name);
    return map;
  }, [modelJson]);

  // The cases, each with the parameters it sets that are NOT exposed. A
  // case that changes something the visitor cannot see is a result they
  // cannot explain, so the owner is told — with a one-click fix.
  const caseChoices = useMemo(() => {
    const exposed = new Set(draft.exposedParams);
    return scenarios.map(sc => {
      const missing = [];
      const seen = new Set();
      for (const key of Object.keys(sc.overrides || {})) {
        const { id, element } = parseOverrideKey(key);
        if (seen.has(id)) continue;
        // Covered when the exact row is exposed, or — for a uniform
        // override on a subscripted variable — when every one of its
        // elements is exposed.
        const rows = constantRowsByBase.get(id);
        const covered = element
          ? exposed.has(key)
          : exposed.has(id) || (!!rows && rows.length > 0 && rows.every(r => exposed.has(r)));
        if (covered) continue;
        seen.add(id);
        missing.push({
          id,
          name: constantNameById.get(id) || id,
          idsToAdd: rows && rows.length > 0 ? rows : [id],
        });
      }
      return { id: sc.id, name: sc.name, description: sc.description || '', missing };
    });
  }, [scenarios, draft.exposedParams, constantRowsByBase, constantNameById]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getSimulatorSettings(modelId).then(({ data, error }) => {
      if (cancelled) return;
      setSettings(data);
      // The draft always starts from something meaningful. Before the
      // first publish there is no saved selection, so it starts from the
      // model's own settings — the parameters the Run tab shows and the
      // outputs the author marked. After a publish it starts from what
      // was saved, unless that is empty (a simulator published before the
      // panel could read the model), in which case it starts from the
      // settings too, so the owner is shown what should be exposed rather
      // than an empty list.
      const savedParams = data?.exposed_params || [];
      const savedOutputs = data?.exposed_outputs || [];
      setDraft({
        title: data ? (data.title || '') : (modelJson?.name || ''),
        description: data ? (data.description || '') : (modelJson?.description || ''),
        exposedParams: savedParams.length > 0 ? savedParams : settingsSelection.params,
        exposedOutputs: savedOutputs.length > 0 ? savedOutputs : settingsSelection.outputs,
        exposedScenarios: data?.exposed_scenarios || [],
        enabled: data ? data.enabled !== false : true,
      });
      setError(error || null);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [modelId, modelJson, settingsSelection]);

  const url = simulatorUrl(modelId);
  const embed = simulatorEmbedSnippet(modelId);

  // A model with blocking validation errors cannot run. Publishing one
  // would put a raw engine error in front of a client — the simulator
  // would load, and then fail, with "Model has validation errors" and a
  // list of developer-speak. So the model is checked here, before
  // publishing, and the errors are shown to the owner to fix.
  const validation = useMemo(
    () => (modelJson ? validateModel(modelJson) : { errors: [], warnings: [] }),
    [modelJson],
  );
  const blockingErrors = validation.errors || [];

  async function handleSave() {
    setSaving(true);
    setError(null);
    const { data, error } = await saveSimulatorSettings(modelId, {
      title: draft.title,
      description: draft.description,
      exposedParams: draft.exposedParams,
      exposedOutputs: draft.exposedOutputs,
      exposedScenarios: draft.exposedScenarios,
      enabled: draft.enabled,
    });
    setSaving(false);
    if (error) { setError(error.message || 'Could not save the simulator settings.'); return; }
    setSettings(data);
  }

  async function handlePublish() {
    if (blockingErrors.length > 0) {
      setError('This model has validation errors, so it cannot run. Fix them before publishing.');
      return;
    }
    setSaving(true);
    setError(null);
    // Publishing uses what the panel shows — the owner can narrow the
    // selection before they publish, and what they see is what is
    // published. The draft starts from the model's own settings.
    const { data, error } = await saveSimulatorSettings(modelId, {
      title: draft.title,
      description: draft.description,
      exposedParams: draft.exposedParams,
      exposedOutputs: draft.exposedOutputs,
      exposedScenarios: draft.exposedScenarios,
      enabled: true,
    });
    setSaving(false);
    if (error) { setError(error.message || 'Could not publish the simulator.'); return; }
    setSettings(data);
    setDraft({
      title: data.title || '',
      description: data.description || '',
      exposedParams: data.exposed_params || [],
      exposedOutputs: data.exposed_outputs || [],
      exposedScenarios: data.exposed_scenarios || [],
      enabled: data.enabled !== false,
    });
  }

  async function handleUnpublish() {
    setSaving(true);
    setError(null);
    const { error } = await deleteSimulatorSettings(modelId);
    setSaving(false);
    if (error) { setError(error.message || 'Could not remove the simulator.'); return; }
    setSettings(null);
    // The draft falls back to the model's own settings, so the panel is
    // immediately ready to publish again with the same selection.
    setDraft({
      title: modelJson?.name || '',
      description: modelJson?.description || '',
      exposedParams: settingsSelection.params,
      exposedOutputs: settingsSelection.outputs,
      exposedScenarios: [],
      enabled: true,
    });
  }

  async function copy(text, which) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    } catch (_) {
      setError('Could not copy to the clipboard — select the text and copy it manually.');
    }
  }

  const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 9px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm, color: d.text };
  const buttonStyle = { padding: '7px 14px', minHeight: '36px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.sm, whiteSpace: 'nowrap' };
  const quietButton = { ...buttonStyle, background: 'none', color: d.text, border: `1px solid ${d.border}`, fontWeight: t.fontWeight.medium };

  if (loading) {
    return <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>Loading…</p>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.md }}>
      <p style={{ margin: 0, fontSize: t.fontSize.sm, color: d.textMuted, lineHeight: 1.5 }}>
        A public page where anyone — no account needed — can open this model, move the
        parameters you choose, and watch what happens. Put it in a client&rsquo;s email, or
        embed it in a deck.
      </p>

      {error && <p role="alert" style={{ margin: 0, fontSize: t.fontSize.xs, color: d.danger }}>{error}</p>}

      {/* The model cannot run — so it cannot be published. The errors are
          shown, because the owner needs to fix them, and because a
          simulator that loads and then fails is the worst outcome. */}
      {blockingErrors.length > 0 && (
        <div style={{ margin: 0, padding: t.space.sm, border: `1px solid ${d.danger}`, borderRadius: t.radius.sm, background: t.alpha(d.danger, 0.08) }}>
          <p style={{ margin: '0 0 4px', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.danger }}>
            {`This model cannot run yet — ${blockingErrors.length} validation error${blockingErrors.length === 1 ? '' : 's'}.`}
          </p>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: '11px', color: d.text }}>
            {blockingErrors.slice(0, 5).map((e, i) => <li key={i} style={{ marginBottom: 2 }}>{e}</li>)}
          </ul>
          {blockingErrors.length > 5 && (
            <p style={{ margin: '4px 0 0', fontSize: '11px', color: d.textMuted }}>{`…and ${blockingErrors.length - 5} more.`}</p>
          )}
        </div>
      )}

      {/* The publish warning and button. The pickers below are always
          shown, so the owner can see — and narrow — exactly what will be
          exposed BEFORE publishing, not only afterwards. */}
      {!settings && (
        <>
          <p style={{ margin: 0, padding: t.space.sm, border: `1px solid ${d.warning}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, background: t.alpha(d.warning, 0.08) }}>
            <strong style={{ color: d.warning }}>Before you publish.</strong>{' '}
            Anyone with the link can read this model&rsquo;s equations, values, goals and
            run settings, and run it. The simulator runs in their browser, so the model
            itself has to be sent to them. Your notes, evidence, assumptions and model
            tests are not sent. Publish only what you are willing to share.
          </p>
        </>
      )}

      {settings && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: t.fontSize.sm, color: d.text }}>
              <input
                type="checkbox"
                aria-label="Publish this simulator"
                checked={draft.enabled}
                onChange={e => setDraft({ ...draft, enabled: e.target.checked })}
              />
              {draft.enabled ? 'Published — the link below is live' : 'Switched off — the link below does not work'}
            </label>
          </div>

          {/* Published before the model broke. The simulator is live but
              cannot run, so the owner is told here rather than finding
              out from a client. */}
          {blockingErrors.length > 0 && (
            <p style={{ margin: 0, padding: t.space.sm, border: `1px solid ${d.danger}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, background: t.alpha(d.danger, 0.08) }}>
              <strong style={{ color: d.danger }}>The published simulator will not run.</strong>{' '}
              {`This model has ${blockingErrors.length} validation error${blockingErrors.length === 1 ? '' : 's'} — the errors are listed above. Fix them, and the link starts working again.`}
            </p>
          )}
        </>
      )}

      <div>
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 4 }}>Title</div>
        <input
          type="text"
          value={draft.title}
          onChange={e => setDraft({ ...draft, title: e.target.value })}
          placeholder={modelJson?.name || 'What this model shows'}
          style={inputStyle}
        />
      </div>

      <div>
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 4 }}>Description</div>
        <textarea
          value={draft.description}
          onChange={e => setDraft({ ...draft, description: e.target.value })}
          rows={3}
          placeholder="What the client should look at."
          style={{ ...inputStyle, resize: 'vertical' }}
        />
      </div>

      <VariablePicker
        label="Parameters they can move"
        hint="The sliders a visitor gets. Ticked by default: the parameters the Run tab shows as sliders — the same list as Run → Settings → Slider Parameters. Leave empty for a read-only simulator."
        items={paramChoices}
        selected={draft.exposedParams}
        onChange={ids => setDraft({ ...draft, exposedParams: ids })}
      />

      <VariablePicker
        label="Outputs to show"
        hint="Charted for the visitor. Ticked by default: the variables marked in Run → Settings → Output Variables — or all of them, if you have not marked any."
        items={outputChoices}
        selected={draft.exposedOutputs}
        onChange={ids => setDraft({ ...draft, exposedOutputs: ids })}
      />

      <CasePicker
        label="Cases to publish"
        hint="Your saved scenarios, as named cases a visitor can select. Save them in the Run tab → Scenarios. The case's name and description are what they read, so write them for the client."
        cases={caseChoices}
        selected={draft.exposedScenarios}
        exposedIds={draft.exposedParams}
        onChange={ids => setDraft({ ...draft, exposedScenarios: ids })}
        onExpose={ids => setDraft({ ...draft, exposedParams: [...new Set([...draft.exposedParams, ...ids])] })}
      />

      {/* Nothing exposed — either a deliberate read-only simulator, or a
          simulator published before the panel could read the model. The
          draft is seeded from the model's settings in both cases, so what
          is ticked here is what would be exposed; what is LIVE is what
          was saved. */}
      {settings && settings.exposed_params?.length === 0 && settings.exposed_outputs?.length === 0 && (
        <p style={{ margin: 0, padding: t.space.sm, border: `1px solid ${d.warning}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, background: t.alpha(d.warning, 0.08) }}>
          <strong style={{ color: d.warning }}>Nothing is exposed yet.</strong>{' '}
          A visitor can open the link but has nothing to move and nothing to see.
          The selection above is what your model&rsquo;s settings say — press Save to
          apply it.
        </p>
      )}

      <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap' }}>
        {!settings ? (
          <button onClick={handlePublish} disabled={saving || blockingErrors.length > 0} style={{ ...buttonStyle, opacity: blockingErrors.length > 0 ? 0.6 : 1 }}>
            {saving ? 'Publishing…' : 'Publish simulator'}
          </button>
        ) : (
          <>
            <button onClick={handleSave} disabled={saving} style={buttonStyle}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button onClick={handleUnpublish} disabled={saving} style={quietButton}>
              Remove simulator
            </button>
          </>
        )}
      </div>

      {settings && (
        <>
          <div>
            <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 4 }}>Link</div>
            <div style={{ display: 'flex', gap: t.space.sm, alignItems: 'center', flexWrap: 'wrap' }}>
              <input readOnly value={url} aria-label="Simulator link" style={{ ...inputStyle, flex: '1 1 240px', fontFamily: t.fontMono, fontSize: t.fontSize.xs }} />
              <button onClick={() => copy(url, 'link')} style={quietButton}>{copied === 'link' ? 'Copied ✓' : 'Copy'}</button>
            </div>
          </div>

          <div>
            <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: 4 }}>Embed in a page</div>
            <textarea readOnly value={embed} aria-label="Embed snippet" rows={3} style={{ ...inputStyle, resize: 'vertical', fontFamily: t.fontMono, fontSize: t.fontSize.xs }} />
            <div style={{ marginTop: 6 }}>
              <button onClick={() => copy(embed, 'embed')} style={quietButton}>{copied === 'embed' ? 'Copied ✓' : 'Copy snippet'}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
