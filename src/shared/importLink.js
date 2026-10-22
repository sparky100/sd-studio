// "Open in Loop" links, made by the Loop MCP's loop_open_in_app:
// `#import?z=<model JSON, deflate-raw, base64url>&target=<model id>`.
// The model travels in the URL fragment, which the browser never sends to a
// server. `target` names the model the file was exported from, so the app
// can offer to update it instead of adding a copy. Shared by the app (which
// reads links) and the MCP server (which writes them).

export const IMPORT_HASH = '#import';

function bytesToBase64url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlToBytes(b64u) {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const rem = padded.length % 4;
  const binary = atob(rem ? padded + '='.repeat(4 - rem) : padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function pipeBytes(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function isImportLink(hash) {
  return typeof hash === 'string' && hash.startsWith(IMPORT_HASH);
}

export async function buildImportLink(model, { baseUrl = '', targetId = null } = {}) {
  const json = typeof model === 'string' ? model : JSON.stringify(model);
  const packed = await pipeBytes(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  const params = new URLSearchParams({ z: bytesToBase64url(packed) });
  if (targetId) params.set('target', String(targetId));
  return `${String(baseUrl).replace(/\/+$/, '')}/${IMPORT_HASH}?${params.toString()}`;
}

// A link (or just its fragment) → { model, targetId }. Throws on a link
// that isn't an import link or doesn't decode.
export async function parseImportLink(link) {
  const at = link.indexOf(IMPORT_HASH);
  if (at === -1) throw new Error('Not an import link.');
  const after = link.slice(at + IMPORT_HASH.length);
  const params = new URLSearchParams(after.startsWith('?') ? after.slice(1) : after);
  const z = params.get('z');
  if (!z) throw new Error('No model in this link.');
  const bytes = await pipeBytes(base64urlToBytes(z), new DecompressionStream('deflate-raw'));
  const model = JSON.parse(new TextDecoder().decode(bytes));
  if (!model || typeof model !== 'object' || Array.isArray(model)) throw new Error('The link does not hold a Loop model.');
  return { model, targetId: params.get('target') || null };
}
