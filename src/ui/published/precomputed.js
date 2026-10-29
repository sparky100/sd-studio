// Precomputed published results. At publish time the owner's browser runs the
// baseline and each case once, and stores each run as one gzipped JSON file in
// Supabase Storage. The visitor's page reads them instead of running them.
//
// A stored set is only used when its fingerprint matches what the page would
// run now: the model, the settings, and the cases. Anything that changed since
// publishing makes the page fall back to live runs, so it is never stale.

export const RESULTS_BUCKET = 'published-results';

// JSON with keys in sorted order, so the same value always gives the same text.
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

// A SHA-256 over everything a run depends on: pass the model, the run config
// and the cases, and anything else that changes the results.
export async function fingerprintOf(parts) {
  const bytes = new TextEncoder().encode(stableStringify(parts));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Where one run's file lives: <model>/<fingerprint>/<run>.json.gz. The run is
// 'baseline' or a case id.
export function resultPath(modelId, fingerprint, runKey) {
  return `${modelId}/${fingerprint}/${runKey}.json.gz`;
}

// Through Response rather than Blob.stream(), which not every runtime has.
export async function gzipJson(value) {
  const body = new Response(JSON.stringify(value)).body.pipeThrough(new CompressionStream('gzip'));
  return new Response(body).blob();
}

export async function gunzipJson(blob) {
  const bytes = await new Response(blob).arrayBuffer();
  const body = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(body).text());
}

