// Is this copy of the Loop MCP server out of date?
//
// A user installs the server once (the Claude Desktop extension, or the
// single loop-mcp.mjs file) and keeps that copy until they download it
// again — nothing updates it. So on start the server reads Loop's public
// version.json (written by pack.mjs alongside the downloads) and, if a
// newer version is out, tells the assistant, which tells the person.
//
// Ground rules:
//   - nothing is sent: a plain GET of a public file, no parameters;
//   - it never blocks or fails a tool: a short timeout, and offline or any
//     error simply means no notice;
//   - it can be switched off: LOOP_UPDATE_CHECK=false, or --no-update-check
//     (the desktop extension has a setting for it).

export const DEFAULT_UPDATE_URL = 'https://loop.simmodlr.app/downloads/version.json';
const TIMEOUT_MS = 3000;

// "0.10.1" > "0.9.3". Missing parts are 0; anything after a '-' is ignored.
export function isNewerVersion(candidate, current) {
  const parts = v => String(v || '').split('-')[0].split('.').map(n => Number.parseInt(n, 10) || 0);
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

export function updateCheckEnabled(env = process.env, argv = process.argv.slice(2)) {
  if (argv.includes('--no-update-check')) return false;
  const v = String(env.LOOP_UPDATE_CHECK ?? '').trim().toLowerCase();
  return !['false', '0', 'no', 'off'].includes(v);
}

/**
 * Reads version.json and compares it with `current`. Resolves to
 * { latest, notes } when a newer version is out, else null — and to null
 * on any failure, so the caller never has to handle an error.
 */
export async function checkForUpdate({ current, url = DEFAULT_UPDATE_URL, fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json' } });
    if (!res?.ok) return null;
    const info = await res.json();
    if (!info || typeof info.version !== 'string') return null;
    return isNewerVersion(info.version, current) ? { latest: info.version, notes: typeof info.notes === 'string' ? info.notes : '' } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// What the assistant is told — once per session, alongside a tool answer.
export function updateNotice(update, current) {
  return [
    `A newer version of the Loop MCP server is available: ${update.latest} (this one is ${current}).${update.notes ? ` What's new: ${update.notes}` : ''}`,
    'Tell the person, once: to update, open Loop → Model Library → Connect AI app and download it again (the Claude Desktop extension replaces the old one when installed).',
  ].join(' ');
}
