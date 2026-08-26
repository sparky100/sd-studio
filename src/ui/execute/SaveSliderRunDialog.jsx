import { useState } from 'react';
import ConfirmDialog from '../shared/ConfirmDialog.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// C: prompts for a name before saving a slider preview as a permanent Run +
// Scenario (ExecutePanel.jsx's saveSliderRun) — replaces the old
// unconditional "Slider <time>" auto-name, which told a user nothing about
// what the saved preview actually contained ("saving as Slide[r] isn't
// helpful - perhaps ask for name", user report). Built on the shared
// ConfirmDialog shell (the established replacement for window.confirm/
// window.alert in this codebase) rather than a bare window.prompt(), same
// pattern ConfirmDeleteDialog.jsx uses for its own specialized content.
export default function SaveSliderRunDialog({ defaultName, onConfirm, onClose }) {
  const { C: d } = useTheme();
  const [name, setName] = useState(defaultName);
  const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text };

  function submit() {
    onConfirm(name.trim() || defaultName);
  }

  return (
    <ConfirmDialog title="Save this preview" confirmLabel="Save" onConfirm={submit} onClose={onClose}>
      <label style={{ fontSize: t.fontSize.sm, color: d.textMuted, display: 'block', marginBottom: t.space.xs }}>
        Name
        <input
          type="text" aria-label="Preview name" value={name} autoFocus
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { submit(); onClose(); } }}
          style={{ ...inputStyle, marginTop: t.space.xs }}
        />
      </label>
      <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm }}>
        Saved as a Scenario you can compare later, and a Run History entry.
      </p>
    </ConfirmDialog>
  );
}
