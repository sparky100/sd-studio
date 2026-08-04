import { useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import Markdown from '../shared/Markdown.jsx';

export default function OverviewTab({ model, onChange }) {
  const { C: d } = useTheme();
  const readOnly = !!model?.is_locked;
  const [notesEditing, setNotesEditing] = useState(false);

  function updateField(field, value) {
    if (readOnly || !model) return;
    onChange({ ...model, [field]: value });
  }

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '10px 12px',
    background: d.inputBg,
    border: `1px solid ${d.inputBorder}`,
    borderRadius: t.radius.md,
    fontFamily: t.fontFamily,
    fontSize: t.fontSize.base,
    color: d.text,
    outline: 'none',
  };

  const labelStyle = {
    display: 'block',
    fontSize: t.fontSize.xs,
    fontWeight: t.fontWeight.bold,
    marginBottom: t.space.sm,
    color: d.textMuted,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: `${t.space.xl} ${t.space.lg}` }}>
      <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: t.space.lg }}>

        <div>
          <label style={labelStyle}>Label</label>
          {readOnly ? (
            <div style={{ fontSize: t.fontSize.xxl, fontWeight: t.fontWeight.bold, color: d.text }}>{model.name || 'Untitled model'}</div>
          ) : (
            <input
              type="text"
              value={model.name || ''}
              placeholder="Model name"
              onChange={e => updateField('name', e.target.value)}
              style={{ ...inputStyle, fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold }}
            />
          )}
        </div>

        <div>
          <label style={labelStyle}>Description</label>
          {readOnly ? (
            <div style={{ fontSize: t.fontSize.base, color: d.text, lineHeight: t.lineHeight.loose, whiteSpace: 'pre-wrap' }}>{model.description || 'No description.'}</div>
          ) : (
            <textarea
              value={model.description || ''}
              placeholder="Describe what this model represents — context, scope, key assumptions…"
              rows={6}
              onChange={e => updateField('description', e.target.value)}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: t.lineHeight.loose }}
            />
          )}
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm }}>
            <label style={labelStyle}>Notes</label>
            {!readOnly && model?.notes && (
              <button
                onClick={() => setNotesEditing(v => !v)}
                style={{ background: 'none', border: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold }}
              >
                {notesEditing ? 'Preview' : 'Edit'}
              </button>
            )}
          </div>
          {readOnly || (!notesEditing && model?.notes) ? (
            <div
              onClick={() => !readOnly && setNotesEditing(true)}
              style={{ cursor: readOnly ? 'default' : 'text' }}
            >
              {model?.notes ? (
                <Markdown text={model.notes} d={d} style={{ fontSize: t.fontSize.base, lineHeight: t.lineHeight.loose }} />
              ) : (
                <div style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No notes yet.</div>
              )}
            </div>
          ) : (
            <textarea
              value={model.notes || ''}
              placeholder="Internal notes — assumptions, caveats, context for collaborators. Markdown supported."
              rows={8}
              autoFocus
              onChange={e => updateField('notes', e.target.value)}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: t.lineHeight.loose }}
            />
          )}
          {!readOnly && (
            <div style={{ marginTop: t.space.xs, fontSize: t.fontSize.xs, color: d.textMuted }}>
              Markdown is supported: # headers, **bold**, *italic*, `code`, lists.
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
