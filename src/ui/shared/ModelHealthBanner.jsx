import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { IconCircleX } from './Icon.jsx';

// Only validation errors block execution. Warnings and advisory findings live
// in Model Health and Overview's Model Assessment, without a cross-tab banner.
export default function ModelHealthBanner({ errors = [], onReviewHealth }) {
  const { C: d } = useTheme();
  if (errors.length === 0) return null;
  function onKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onReviewHealth?.(); }
  }
  return (
    <div onClick={onReviewHealth} onKeyDown={onKeyDown} role="button" tabIndex={0}
      style={{ borderRadius: t.radius.md, border: `1px solid ${d.danger}44`, background: t.alpha(d.danger, 0.14), marginBottom: t.space.sm,
        padding: '8px 14px', fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: d.danger,
        display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}>
      <IconCircleX size={14} />
      <span style={{ flex: 1 }}>{`${errors.length} error${errors.length === 1 ? '' : 's'} — model cannot run — review in Model panel`}</span>
    </div>
  );
}
