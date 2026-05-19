import { supabase } from './supabase.js'

const defaultModelJson = {
  stocks: [],
  flows: [],
  auxiliaries: [],
  constants: [],
  tableFunctions: [],
  causalLinks: [],
  goals: [],
  graph: { nodes: [], edges: [] },
  experimentDefaults: {
    stopTime: 100,
    dt: 0.25,
    integrationMethod: 'rk4',
    warmupPeriod: 0,
    seed: null,
    stochasticTerms: false
  }
}

export async function getModels(userId) {
  const { data, error } = await supabase
    .from('sd_models')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })

  return { data: data || [], error }
}

export async function getModel(id) {
  const { data, error } = await supabase
    .from('sd_models')
    .select('*')
    .eq('id', id)
    .single()

  return { data: data || null, error }
}

export async function createModel(userId, name, description) {
  const { data, error } = await supabase
    .from('sd_models')
    .insert({
      user_id: userId,
      name: name || 'Untitled Model',
      description: description || '',
      model_json: defaultModelJson
    })
    .select()
    .single()

  return { data, error }
}

export async function updateModel(id, updates) {
  const { data, error } = await supabase
    .from('sd_models')
    .update({
      ...updates,
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .select()
    .single()

  return { data, error }
}

export async function deleteModel(id) {
  const { error } = await supabase
    .from('sd_models')
    .delete()
    .eq('id', id)

  return { error }
}

export async function getRuns(modelId) {
  const { data, error } = await supabase
    .from('sd_runs')
    .select('id, run_label, run_at, engine_version, base_seed, experiment_config, meta')
    .eq('model_id', modelId)
    .order('run_at', { ascending: false })
    .limit(50)

  return { data: data || [], error }
}

export async function getRun(runId) {
  const { data, error } = await supabase
    .from('sd_runs')
    .select('*')
    .eq('id', runId)
    .single()

  return { data, error }
}

export async function createRun(runRecord) {
  const { data, error } = await supabase
    .from('sd_runs')
    .insert(runRecord)
    .select()
    .single()

  return { data, error }
}

export async function updateRun(runId, updates) {
  const allowedFields = ['narrative_text', 'model_description_text', 'run_label', 'notes', 'archived']
  const filteredUpdates = {}
  
  Object.keys(updates).forEach(key => {
    if (allowedFields.includes(key)) {
      filteredUpdates[key] = updates[key]
    }
  })
  
  const { data, error } = await supabase
    .from('sd_runs')
    .update(filteredUpdates)
    .eq('id', runId)
    .select()
    .single()

  return { data, error }
}
