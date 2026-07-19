// LLM API call via the shared llm-proxy Supabase Edge Function.
// ANTHROPIC_KEY (or whichever provider's key) is never exposed to the
// browser client — it lives server-side in platform_config / env secrets.
//
// SD Studio has no edge function of its own — it shares a Supabase project
// with the sibling DES Studio / Lens apps, and llm-proxy is DES Studio's
// deployed function (see
// docs/decisions/ADR-013-shared-llm-proxy-and-platform-config.md). The
// request/response shapes below match that function's actual contract
// (buildLlmRequest's {version, kind, messages, maxTokens, stream,
// responseFormat}, and a non-streaming Anthropic-Messages-shaped response)
// — a flat {prompt, max_tokens} body, which is what this file used to send,
// gets rejected with "At least one LLM message is required" by every call.

import { supabase } from '../db/supabase.js';
import { LLM_TASKS, LLM_RESPONSE_FORMATS, buildLlmRequest } from './contracts.js';

function getProxyUrl() {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  return `${supabaseUrl.replace(/\/$/, '')}/functions/v1/llm-proxy`;
}

// The proxy passes a non-streaming provider response through untouched, so
// this needs to handle whichever raw shape the configured provider returns
// — Anthropic's Messages API ({content: [{text}]}) by default, with plain
// {text}/{completion} fallbacks for other provider shapes.
function extractResponseText(payload) {
  if (Array.isArray(payload?.content)) return payload.content.map(part => part?.text || '').join('');
  return payload?.text || payload?.completion || '';
}

export async function callLLM(prompt, maxTokens = 450) {
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;

  const resp = await fetch(getProxyUrl(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    body: JSON.stringify(buildLlmRequest({
      kind: LLM_TASKS.NARRATIVE,
      messages: [{ role: 'user', content: prompt }],
      maxTokens,
      stream: false,
      responseFormat: LLM_RESPONSE_FORMATS.TEXT,
    })),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`LLM proxy returned ${resp.status}: ${err}`);
  }

  const payload = await resp.json();
  return extractResponseText(payload);
}

// GET diagnostics from the proxy itself — used by the admin AI Settings tab
// to show whether a provider key is configured (and a short, safe preview
// of it) without ever loading the real key into the browser.
export async function getLlmProxyStatus() {
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  const resp = await fetch(getProxyUrl(), {
    method: 'GET',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!resp.ok) throw new Error(`LLM proxy status returned ${resp.status}`);
  return resp.json();
}
