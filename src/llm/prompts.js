const SYSTEM_INSTRUCTION = "You are an expert System Dynamics modeller. You are helping a practitioner using SD Studio, a browser-based modelling tool. Be precise, grounded in the data provided, and concise."

function formatModelSummary(model) {
  const parts = []
  if (model.name) parts.push(`Model: ${model.name}`)
  if (model.description) parts.push(`Description: ${model.description}`)
  
  if (model.stocks?.length) {
    parts.push('Stocks: ' + model.stocks.map(s => `${s.name} (${s.units || 'units'})`).join(', '))
  }
  if (model.flows?.length) {
    parts.push('Flows: ' + model.flows.map(f => f.name).join(', '))
  }
  if (model.auxiliaries?.length) {
    parts.push('Auxiliaries: ' + model.auxiliaries.map(a => a.name).join(', '))
  }
  if (model.constants?.length) {
    parts.push('Constants: ' + model.constants.map(c => `${c.name}=${c.value}`).join(', '))
  }
  if (model.goals?.length) {
    parts.push('Goals: ' + model.goals.map(g => g.label).join(', '))
  }
  
  return parts.join('\n')
}

function formatTimeSeriesSummary(timeSeries) {
  if (!timeSeries || timeSeries.length === 0) return 'No time-series data.'
  
  const summaries = []
  const stockNames = new Set()
  timeSeries.forEach(ts => {
    ts.stocks?.forEach(s => stockNames.add(s.name))
  })
  
  stockNames.forEach(name => {
    const values = timeSeries
      .map(ts => ts.stocks?.find(s => s.name === name)?.value)
      .filter(v => v !== undefined && !isNaN(v))
    
    if (values.length > 0) {
      const min = Math.min(...values)
      const max = Math.max(...values)
      const mean = values.reduce((a, b) => a + b, 0) / values.length
      const final = values[values.length - 1]
      summaries.push(`${name}: min=${min.toFixed(2)}, max=${max.toFixed(2)}, mean=${mean.toFixed(2)}, final=${final.toFixed(2)}`)
    }
  })
  
  return summaries.join('\n')
}

export function buildModelDescriptionPrompt(model) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Describe the following SD model in 120-180 words of plain English for a non-technical client audience. Do not use the words 'stock', 'flow', 'auxiliary', 'DT', 'integration method', 'variable', or 'parameter'. Describe what real-world system the model represents, what accumulates, what drives change, and what the key feedback mechanisms are.`

  const userPrompt = formatModelSummary(model)
  
  return { system: systemPrompt, user: userPrompt, maxTokens: 400 }
}

export function buildNarrativePrompt(model, config, results) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Interpret the following System Dynamics simulation results in 150-200 words. Identify the key dynamics: any oscillations, overshoot, equilibria, or S-curves. Reference specific variable names and time periods. Be grounded in the numbers. Do not speculate beyond the data.`

  const loops = results.detectedLoops?.reinforcing?.map(l => l.label).concat(results.detectedLoops?.balancing?.map(l => l.label) || []) || []
  
  const userPrompt = `Model: ${model.name}
Method: ${config?.integrationMethod || 'rk4'}, stopTime=${config?.stopTime || 100}, dt=${config?.dt || 0.25}

Goals:
${model.goals?.map(g => `- ${g.label}: ${g.operator} ${g.target} (${g.metric})`).join('\n') || 'None defined'}

Time-series summary:
${formatTimeSeriesSummary(results.timeSeries)}

Detected loops: ${loops.join(', ') || 'None'}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 450 }
}

export function buildLoopAnalysisPrompt(model, results) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Analyse which feedback loops in this model are dominating at different phases of the simulation. For each detected loop (labelled R1, B1, etc.), describe when it dominates and what behaviour it produces. Reference specific time periods and variable values.`

  const loopsInfo = []
  if (results.detectedLoops?.reinforcing?.length) {
    results.detectedLoops.reinforcing.forEach(l => {
      loopsInfo.push(`R${l.label}: members=[${l.nodeIds.join(', ')}]`)
    })
  }
  if (results.detectedLoops?.balancing?.length) {
    results.detectedLoops.balancing.forEach(l => {
      loopsInfo.push(`B${l.label}: members=[${l.nodeIds.join(', ')}]`)
    })
  }

  const userPrompt = `Model: ${model.name}

Detected loops:
${loopsInfo.join('\n') || 'None'}

Causal links:
${model.causalLinks?.map(c => `${c.fromId} → ${c.toId} (${c.polarity})`).join('\n') || 'None'}

Time-series:
${formatTimeSeriesSummary(results.timeSeries)}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 500 }
}

export function buildSensitivityPrompt(model, results, sensitivityResults) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Explain the sensitivity of this model to parameter variation. For each parameter varied, describe the direction and magnitude of its effect on the key output. Identify which parameter has the largest effect.`

  const envelopeData = sensitivityResults.map(r => {
    const finalStocks = r.timeSeries?.[r.timeSeries.length - 1]?.stocks || []
    return finalStocks
  })

  const userPrompt = `Model: ${model.name}

Sensitivity config:
- Parameter: ${sensitivityResults.parameterName || 'N/A'}
- Range: ${sensitivityResults.min} to ${sensitivityResults.max}
- Steps: ${sensitivityResults.steps}
- Output: ${sensitivityResults.outputVariable}

Envelope at final time step:
${envelopeData.length > 0 ? `Values range from ${Math.min(...envelopeData.flat().map(s => s.value))?.toFixed(2)} to ${Math.max(...envelopeData.flat().map(s => s.value))?.toFixed(2)}` : 'No data'}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 450 }
}

export function buildComparisonPrompt(modelName, runA, runB) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Compare these two simulation runs and identify the most meaningful differences. What changed in the system behaviour? What are the practical implications for the decision being modelled?`

  const formatRun = (run) => {
    const summary = formatTimeSeriesSummary(run.timeSeries)
    return `Scenario: ${run.scenarioName || 'Base'}\n${summary}`
  }

  const userPrompt = `Model: ${modelName}

Run A:
${formatRun(runA)}

Run B:
${formatRun(runB)}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 550 }
}

export function buildResultsQueryPrompt(model, results, question) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Answer the following question about this simulation run precisely and concisely. Reference specific numbers from the results.`

  const userPrompt = `Model: ${model.name}

${formatModelSummary(model)}

Time-series summary:
${formatTimeSeriesSummary(results.timeSeries)}

Question: ${question}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 450 }
}

export function buildReportRecommendationsPrompt(model, results) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

Generate exactly 3 prioritised recommendations based on this simulation. Each recommendation must be grounded in the results data. Respond ONLY with a JSON array, no preamble, no markdown fences.

JSON schema:
[{
  "priority": 1|2|3,
  "headline": "string (≤10 words)",
  "finding": "string (1-2 sentences with numbers)",
  "action": "string (1-2 sentences, concrete)",
  "expectedImpact": "string (1 sentence)",
  "confidence": "HIGH"|"MEDIUM"|"LOW"
}]

confidence: HIGH if finding supported by clear trend in time-series, MEDIUM if directional but uncertain, LOW if inferred.`

  const userPrompt = `Model: ${model.name}

${formatModelSummary(model)}

Results summary:
${formatTimeSeriesSummary(results.timeSeries)}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 700 }
}

export function buildAIDesignerPrompt(userMessage, currentModel, conversationHistory) {
  const systemPrompt = `${SYSTEM_INSTRUCTION}

You are an SD Studio model generator. The user will describe a system in natural language. You must respond ONLY with a valid SD Studio model JSON object matching the schema below. No preamble, no explanation, no markdown fences. If the user asks a question rather than requesting a model, respond with { "error": "Please describe the system you want to model." }.

Required schema:
{
  "name": string,
  "description": string,
  "stocks": [{ "id": string, "name": string, "units": string, "initialEquation": string, "nonNegative": boolean, "description": string }],
  "flows": [{ "id": string, "name": string, "units": string, "equation": string, "sourceStockId": string|null, "destStockId": string|null, "biflow": boolean }],
  "auxiliaries": [{ "id": string, "name": string, "units": string, "equation": string, "description": string }],
  "constants": [{ "id": string, "name": string, "units": string, "value": number, "min": number|null, "max": number|null, "description": string }],
  "tableFunctions": [],
  "causalLinks": [{ "id": string, "fromId": string, "toId": string, "polarity": "+"|"-" }],
  "goals": [],
  "graph": { "nodes": {}, "edges": [] },
  "experimentDefaults": { "stopTime": number, "dt": number, "integrationMethod": "rk4"|"euler", "warmupPeriod": number, "seed": null, "stochasticTerms": false, "outputVariables": string[] }
}

Rules:
- All id fields must be unique strings (use descriptive names like 'stock_prey')
- All equations must use only variables defined in the model or TIME
- Flow sourceStockId and destStockId must be valid stock ids or null
- CausalLink fromId and toId must be valid variable ids
- outputVariables in experimentDefaults must list all stock ids`

  const historyText = conversationHistory?.map(h => `${h.role}: ${h.content}`).join('\n') || ''
  
  const userPrompt = `${historyText ? `Conversation history:\n${historyText}\n\n` : ''}User: ${userMessage}`

  return { system: systemPrompt, user: userPrompt, maxTokens: 2000 }
}

export function parseReportRecommendations(text) {
  if (!text) return []
  
  try {
    let jsonText = text.trim()
    
    if (jsonText.startsWith('```json')) {
      jsonText = jsonText.replace(/^```json\s*/, '').replace(/\s*```$/, '')
    } else if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/^```\s*/, '').replace(/\s*```$/, '')
    }
    
    const parsed = JSON.parse(jsonText)
    
    if (Array.isArray(parsed)) {
      return parsed
    }
    
    return []
  } catch (e) {
    return []
  }
}
