import { useState, useEffect, useMemo } from 'react';
import {
  getSimulatorSettings,
  saveSimulatorSettings,
  deleteSimulatorSettings,
  simulatorUrl,
  simulatorEmbedSnippet,
} from '../../db/publishedSimulators.js';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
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

export default function PublishedSimulatorSection({ modelId, model }) {
  const { C: d } = useTheme();
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(null);
  // The working copy of the settings — edited locally, saved explicitly.
  // Publishing settings is a deliberate act, so it is saved, not
  // auto-saved on every keystroke.
  const [draft, setDraft] = useState(null);

  const modelJson = model?.model_json || null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getSimulatorSettings(modelId).then(({ data, error }) => {
      if (cancelled) return;
      setSettings(data);
      setDraft(data
        ? {
          title: data.title || '',
          description: data.description || '',
          exposedParams: data.exposed_params || [],
          exposedOutputs: data.exposed_outputs || [],
          enabled: data.enabled !== false,
        }
        : null);
      setError(error || null);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [modelId]);

  const paramChoices = useMemo(
    () => (modelJson ? listOverridableVariables(modelJson).filter(p => p.kind === 'constant') : []),
    [modelJson],
  );  const outputChoices = useMemo(
    () => (modelJson ? [
      ...(modelJson.stocks || []).map(s => ({ id: s.id, name: s.name, units: s.units })),
      ...(modelJson.flows || []).map(f => ({ id: f.id, name: f.name, units: f.units })),
      ...(modelJson.auxiliaries || []).map(a => ({ id: a.id, name: a.name, units: a.units })),
    ] : []),
    [modelJson],
  );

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
    // The first publish exposes every constant and every stock: the
    // owner narrows it from there. Exposing nothing would publish a
    // simulator with nothing to play with.
    const { data, error } = await saveSimulatorSettings(modelId, {
      title: modelJson?.name || '',
      description: modelJson?.description || '',
      exposedParams: paramChoices.map(p => p.id),
      exposedOutputs: (modelJson?.stocks || []).map(s => s.id),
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
    setDraft(null);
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

      {!settings ? (
        <>
          <p style={{ margin: 0, padding: t.space.sm, border: `1px solid ${d.warning}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, background: t.alpha(d.warning, 0.08) }}>
            <strong style={{ color: d.warning }}>Before you publish.</strong>{' '}
            Anyone with the link can read this model&rsquo;s equations and run it. The
            simulator runs in their browser, so the model itself has to be sent to them.
            Publish only what you are willing to share.
          </p>
          <div>
            <button onClick={handlePublish} disabled={saving || blockingErrors.length > 0} style={{ ...buttonStyle, opacity: blockingErrors.length > 0 ? 0.6 : 1 }}>
              {saving ? 'Publishing…' : 'Publish simulator'}
            </button>
          </div>
        </>
      ) : (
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
          {settings && blockingErrors.length > 0 && (
            <p style={{ margin: 0, padding: t.space.sm, border: `1px solid ${d.danger}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, background: t.alpha(d.danger, 0.08) }}>
              <strong style={{ color: d.danger }}>The published simulator will not run.</strong>{' '}
              {`This model has ${blockingErrors.length} validation error${blockingErrors.length === 1 ? '' : 's'} — the errors are listed above. Fix them, and the link starts working again.`}
            </p>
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
            hint="The sliders a visitor gets. Leave empty for a read-only simulator."
            items={paramChoices}
            selected={draft.exposedParams}
            onChange={ids => setDraft({ ...draft, exposedParams: ids })}
          />

          <VariablePicker
            label="Outputs to show"
            hint="Charted for the visitor."
            items={outputChoices}
            selected={draft.exposedOutputs}
            onChange={ids => setDraft({ ...draft, exposedOutputs: ids })}
          />

          <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap' }}>
            <button onClick={handleSave} disabled={saving} style={buttonStyle}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button onClick={handleUnpublish} disabled={saving} style={quietButton}>
              Remove simulator
            </button>
          </div>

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
