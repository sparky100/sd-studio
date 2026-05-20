// LLM API call via Supabase Edge Function proxy.
// ANTHROPIC_KEY is never exposed to the browser client — it lives in the Edge Function.

import { supabase } from '../db/supabase.js';

export async function callLLM(prompt, maxTokens = 450) {
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;

  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/llm-proxy`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ prompt, max_tokens: maxTokens }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`LLM proxy error: ${err}`);
  }

  const { text } = await resp.json();
  return text;
}
