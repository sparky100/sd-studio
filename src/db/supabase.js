import { createClient } from '@supabase/supabase-js';

// Lazy singleton: constructing the client eagerly at module load means a
// missing VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY throws the instant this
// file is imported — which happens transitively from nearly every module,
// so a misconfigured deploy (or a test that doesn't stub env vars) white-
// screens or crashes before any of our own error handling runs. Deferring
// construction to first real use lets callers (see App.jsx) catch a clear,
// actionable error instead.
let client = null;
let configError = null;

export function isSupabaseConfigured() {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
}

function getClient() {
  if (client) return client;
  if (configError) throw configError;
  if (!isSupabaseConfigured()) {
    configError = new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY ' +
        '(see .env.example) and reload.'
    );
    throw configError;
  }
  client = createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_ANON_KEY
  );
  return client;
}

// A Proxy keeps every existing call site (`supabase.from(...)`,
// `supabase.auth.getSession()`, `supabase.rpc(...)`) working unchanged —
// only the underlying client's creation moves from import time to first
// property access.
export const supabase = new Proxy(
  {},
  {
    get(_target, prop) {
      const c = getClient();
      const value = c[prop];
      return typeof value === 'function' ? value.bind(c) : value;
    },
  }
);

export default supabase;
