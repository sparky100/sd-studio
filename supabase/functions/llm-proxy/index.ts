// llm-proxy: the AI endpoint Loop calls (src/llm/apiClient.js posts to
// `${VITE_SUPABASE_URL}/functions/v1/llm-proxy`).
//
// SELF-HOSTING COPY. The hosted Loop shares a Supabase project with sibling
// apps and runs a larger shared proxy (it also does speech-to-text and URL
// import for those apps). This is the subset Loop needs: Anthropic's Messages
// API, streamed or not, for signed-in users only. Deploy it to YOUR OWN
// project. Deploying it to the hosted simmodlr project would replace the
// shared function and break the sibling apps.
//
// Config, first match wins:
//   1. platform_config row key 'llm' (Admin -> AI Settings in the app), read
//      with the service role key: {provider, model, apiKey, temperature,
//      rateLimitPerHour, maxTokensPerRun, buildModel, buildMaxTokensPerRun}
//   2. function secrets: ANTHROPIC_API_KEY, LLM_MODEL, LLM_BUILD_MODEL,
//      LLM_RATE_LIMIT, LLM_TEMPERATURE
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided
// to every edge function by Supabase.
//
// Request (src/llm/contracts.js buildLlmRequest):
//   {version, kind, messages:[{role, content}], maxTokens, stream, responseFormat, effort?}
// Response: the provider's response passed through (SSE when stream is true).
// GET returns the current config without the key, for Admin -> AI Settings.

const DEFAULT_MODEL = "claude-sonnet-4-6";
const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

type Effort = "low" | "medium" | "high" | "xhigh" | "max";
const VALID_EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];
type LlmMessage = { role: "user" | "assistant" | "system"; content: string };
type ProxyRequest = {
  kind: string; messages: LlmMessage[]; maxTokens: number; stream: boolean; effort?: Effort;
};
type Config = {
  provider: string; model: string; apiKey: string; temperature: number; rateLimitPerHour: number;
  maxTokensPerRun?: number; buildModel?: string; buildMaxTokensPerRun?: number;
};

// "model_builder" requests (a whole model generated as one JSON document)
// may use a stronger model and a larger output ceiling.
const MODEL_BUILDER_KIND = "model_builder";
const DEFAULT_BUILD_MAX_TOKENS = 16000;
const DEFAULT_MAX_TOKENS_PER_RUN = 16000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

// ── Caller authentication ──
// verify_jwt only proves the bearer is a JWT for this project, which the
// public anon key also is. Asking Supabase Auth for the user proves it is a
// real signed-in session. Fails closed.
async function verifyUser(authorization: string | null): Promise<{ id: string } | null> {
  const token = /^Bearer\s+(\S+)\s*$/i.exec(authorization ?? "")?.[1];
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !supabaseUrl || !anonKey) return null;
  try {
    const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    });
    if (res.status !== 200) return null;
    const body = await res.json();
    return typeof body?.id === "string" && body.id ? { id: body.id } : null;
  } catch {
    return null;
  }
}

// Soft per-user hourly limit, per warm isolate.
const requestCounts = new Map<string, { count: number; resetAt: number }>();
function isRateLimited(userId: string, maxPerHour: number) {
  const now = Date.now();
  const current = requestCounts.get(userId);
  if (!current || current.resetAt <= now) {
    requestCounts.set(userId, { count: 1, resetAt: now + 3600_000 });
    return false;
  }
  current.count += 1;
  return current.count > maxPerHour;
}

const num = (v: unknown) => (typeof v === "number" && v > 0 ? v : undefined);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

async function loadConfig(): Promise<Config> {
  let cfg: Record<string, unknown> = {};
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (supabaseUrl && serviceRoleKey) {
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/platform_config?key=eq.llm&select=value`, {
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
      });
      if (res.ok) cfg = (await res.json())?.[0]?.value ?? {};
    } catch (e) {
      console.error("[llm-proxy] platform_config read failed", e);
    }
  }
  return {
    provider: str(cfg.provider) ?? "anthropic",
    model: str(cfg.model) ?? Deno.env.get("LLM_MODEL") ?? DEFAULT_MODEL,
    apiKey: str(cfg.apiKey) ?? Deno.env.get("ANTHROPIC_API_KEY") ?? "",
    temperature: typeof cfg.temperature === "number" ? cfg.temperature : parseFloat(Deno.env.get("LLM_TEMPERATURE") || "0.3"),
    rateLimitPerHour: num(cfg.rateLimitPerHour) ?? parseInt(Deno.env.get("LLM_RATE_LIMIT") || "25", 10),
    maxTokensPerRun: num(cfg.maxTokensPerRun),
    buildModel: str(cfg.buildModel) ?? str(Deno.env.get("LLM_BUILD_MODEL")),
    buildMaxTokensPerRun: num(cfg.buildMaxTokensPerRun),
  };
}

function normalizeRequest(body: Record<string, unknown>, config: Config): ProxyRequest | Response {
  const messages: LlmMessage[] = (Array.isArray(body.messages) ? body.messages : [])
    .map((m: { role?: string; content?: unknown }) => ({
      role: m?.role === "assistant" || m?.role === "assistant-confirm" ? "assistant" as const
        : m?.role === "system" ? "system" as const : "user" as const,
      content: String(m?.content ?? ""),
    }))
    .filter(m => m.content.trim());
  if (!messages.length) return new Response("At least one LLM message is required", { status: 400, headers: CORS_HEADERS });
  const kind = String(body.kind || "narrative");
  const ceiling = kind === MODEL_BUILDER_KIND
    ? (config.buildMaxTokensPerRun ?? DEFAULT_BUILD_MAX_TOKENS)
    : (config.maxTokensPerRun ?? DEFAULT_MAX_TOKENS_PER_RUN);
  return {
    kind,
    messages,
    maxTokens: Math.min(Number(body.maxTokens) || 450, ceiling),
    stream: body.stream !== false,
    effort: VALID_EFFORTS.includes(body.effort as Effort) ? body.effort as Effort : undefined,
  };
}

// Which request fields a model accepts. Claude 4.6 and earlier take a
// temperature; later models reject a non-default one. 5.x models reason by
// default and that reasoning counts toward max_tokens, so they get headroom.
// output_config.effort exists from 4.6.
const REASONING_MIN_MAX_TOKENS = 4096;
function modelTraits(model: string) {
  const id = model.trim().toLowerCase();
  if (/^claude-(fable|mythos)-/.test(id)) return { temperature: false, reasons: true, effort: true };
  if (/^claude-[123]-/.test(id)) return { temperature: true, reasons: false, effort: false };
  const m = id.match(/^claude-(opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/);
  if (!m) return { temperature: false, reasons: true, effort: false };
  const version = Number(m[2]) + Number(m[3] || 0) / 10;
  return { temperature: version <= 4.6, reasons: version >= 5, effort: version >= 4.6 };
}

function callAnthropic(request: ProxyRequest, config: Config, model: string) {
  const traits = modelTraits(model);
  const system = request.messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");
  const body: Record<string, unknown> = {
    model,
    system: system || undefined,
    messages: request.messages.filter(m => m.role !== "system"),
    max_tokens: traits.reasons ? Math.max(request.maxTokens, REASONING_MIN_MAX_TOKENS) : request.maxTokens,
    stream: request.stream,
  };
  if (traits.temperature) body.temperature = config.temperature;
  let effort = request.effort ?? (traits.reasons ? "low" : undefined);
  if (effort === "xhigh" && /-4-6$/.test(model)) effort = "high";
  if (traits.effort && effort) body.output_config = { effort };
  return fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": config.apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(body),
  });
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const user = await verifyUser(req.headers.get("authorization"));
  if (!user) return json(401, { error: { message: "Sign in to use AI features." } });

  const config = await loadConfig();

  if (req.method === "GET") {
    return json(200, {
      provider: config.provider,
      model: config.model,
      hasApiKey: !!config.apiKey,
      temperature: config.temperature,
      rateLimitPerHour: config.rateLimitPerHour,
      maxTokensPerRun: config.maxTokensPerRun,
      buildModel: config.buildModel ?? null,
      buildMaxTokensPerRun: config.buildMaxTokensPerRun ?? DEFAULT_BUILD_MAX_TOKENS,
    });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });

  if (config.provider !== "anthropic") {
    return new Response(`Provider "${config.provider}" is not supported by this proxy`, { status: 503, headers: CORS_HEADERS });
  }
  if (!config.apiKey) return new Response("LLM provider is not configured", { status: 503, headers: CORS_HEADERS });
  if (isRateLimited(user.id, config.rateLimitPerHour)) {
    return new Response("Rate limit exceeded", { status: 429, headers: CORS_HEADERS });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return new Response("Invalid JSON", { status: 400, headers: CORS_HEADERS }); }

  const request = normalizeRequest(body, config);
  if (request instanceof Response) return request;
  const model = request.kind === MODEL_BUILDER_KIND && config.buildModel ? config.buildModel : config.model;

  const upstream = await callAnthropic(request, config, model);
  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    return new Response(`Upstream ${upstream.status}: ${detail || "no body"}`, { status: upstream.status, headers: CORS_HEADERS });
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": request.stream ? "text/event-stream" : "application/json",
      "Cache-Control": "no-cache",
    },
  });
});
