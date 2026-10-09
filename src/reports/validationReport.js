// Plain-text validation report — what the "Copy errors" buttons put on the
// clipboard. Written so it can be pasted straight back to the LLM that
// generated the model: errors first (they block the model from running),
// then warnings, then one line asking for the full corrected JSON.
// Pure and DOM-free so it is directly unit-testable.

const MAX_WARNINGS = 50;

export function formatValidationReport(errors = [], warnings = [], { modelName = '' } = {}) {
  const lines = [];
  const title = modelName ? `Loop model validation report — "${modelName}"` : 'Loop model validation report';
  lines.push(title);
  lines.push(`${errors.length} error${errors.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`);

  if (errors.length > 0) {
    lines.push('', 'ERRORS (the model cannot run until these are fixed):');
    errors.forEach((e, i) => lines.push(`${i + 1}. ${e}`));
  }
  if (warnings.length > 0) {
    lines.push('', 'WARNINGS (the model runs, but review these):');
    warnings.slice(0, MAX_WARNINGS).forEach((w, i) => lines.push(`${i + 1}. ${w}`));
    if (warnings.length > MAX_WARNINGS) lines.push(`…and ${warnings.length - MAX_WARNINGS} more warning(s) not shown.`);
  }

  if (errors.length > 0) {
    lines.push('', 'Please fix every error above and return the COMPLETE corrected model as a single JSON object (no commentary, no markdown fences), keeping everything that was not affected exactly as it was.');
  }
  return lines.join('\n');
}

// Clipboard write with a legacy fallback (insecure contexts / older browsers
// lack navigator.clipboard). Resolves true on success, false otherwise.
export async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}
