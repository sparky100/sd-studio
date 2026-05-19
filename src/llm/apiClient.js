import { supabase } from '../db/supabase.js'

export async function callLLM(prompt, systemPrompt, options = {}) {
  const maxTokens = options.maxTokens || 400
  
  try {
    const { data: { session } } = await supabase.auth.getSession()
    
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/llm-proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token || ''}`,
      },
      body: JSON.stringify({
        prompt,
        systemPrompt,
        max_tokens: maxTokens,
      }),
    })
    
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(error.error || `LLM API error: ${response.status}`)
    }
    
    const result = await response.json()
    return result.text || ''
  } catch (error) {
    console.error('LLM call failed:', error)
    throw error
  }
}

export async function callLLMWithRetry(prompt, systemPrompt, options = {}, maxRetries = 2) {
  let lastError
  
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await callLLM(prompt, systemPrompt, options)
    } catch (error) {
      lastError = error
      if (i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)))
      }
    }
  }
  
  throw lastError
}
