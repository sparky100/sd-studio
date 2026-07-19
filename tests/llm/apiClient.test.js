import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/db/supabase.js', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'test-token' } } }),
    },
  },
}));

import { callLLM, getLlmProxyStatus } from '../../src/llm/apiClient.js';

function jsonResponse(body, ok = true, status = 200) {
  return { ok, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) };
}

describe('callLLM', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  test('POSTs a request matching the modern llm-proxy contract, not the old {prompt, max_tokens} shape', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ content: [{ type: 'text', text: 'hello back' }] }));
    global.fetch = fetchMock;

    await callLLM('describe this model', 700);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toContain('/functions/v1/llm-proxy');
    expect(opts.method).toBe('POST');
    expect(opts.headers.Authorization).toBe('Bearer test-token');

    const body = JSON.parse(opts.body);
    expect(body.messages).toEqual([{ role: 'user', content: 'describe this model' }]);
    expect(body.maxTokens).toBe(700);
    expect(body.stream).toBe(false);
    expect(body.responseFormat).toBe('text');
    expect(body.kind).toBe('narrative');
    // The old broken shape must not be sent.
    expect(body.prompt).toBeUndefined();
    expect(body.max_tokens).toBeUndefined();
  });

  test('parses a non-streaming Anthropic Messages-shaped response', async () => {
    global.fetch = vi.fn().mockResolvedValue(jsonResponse({
      content: [{ type: 'text', text: 'part one ' }, { type: 'text', text: 'part two' }],
    }));
    const text = await callLLM('hi', 100);
    expect(text).toBe('part one part two');
  });

  test('falls back to a flat {text} response shape', async () => {
    global.fetch = vi.fn().mockResolvedValue(jsonResponse({ text: 'flat shape' }));
    expect(await callLLM('hi', 100)).toBe('flat shape');
  });

  test('falls back to a flat {completion} response shape', async () => {
    global.fetch = vi.fn().mockResolvedValue(jsonResponse({ completion: 'legacy completion shape' }));
    expect(await callLLM('hi', 100)).toBe('legacy completion shape');
  });

  test('throws with the proxy status and error text on a non-ok response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false, status: 400, text: () => Promise.resolve('At least one LLM message is required'),
    });
    await expect(callLLM('hi', 100)).rejects.toThrow('LLM proxy returned 400: At least one LLM message is required');
  });
});

describe('getLlmProxyStatus', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  test('GETs the proxy diagnostic endpoint and returns its JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ provider: 'anthropic', hasApiKey: true, apiKeyPreview: 'sk-ant-api0...' }));
    global.fetch = fetchMock;
    const status = await getLlmProxyStatus();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toContain('/functions/v1/llm-proxy');
    expect(opts.method).toBe('GET');
    expect(status.hasApiKey).toBe(true);
  });
});
