export function validateModel(modelJson) {
  const errors = []
  const warnings = []

  // Check required top-level fields
  const requiredFields = ['stocks', 'flows', 'auxiliaries', 'constants']
  for (const field of requiredFields) {
    if (!Array.isArray(modelJson[field])) {
      errors.push(`Missing or invalid '${field}' array`)
    }
  }

  // Validate stocks
  const stocks = modelJson.stocks || []
  const stockIds = new Set()
  stocks.forEach((stock, idx) => {
    if (!stock.id) {
      errors.push(`Stock #${idx + 1} missing id`)
    } else {
      if (stockIds.has(stock.id)) {
        errors.push(`Duplicate stock id: ${stock.id}`)
      }
      stockIds.add(stock.id)
    }
    if (!stock.name) {
      warnings.push(`Stock #${idx + 1} missing name`)
    }
    if (!stock.initialEquation) {
      errors.push(`Stock '${stock.name || stock.id}' missing initial equation`)
    }
  })

  // Validate flows
  const flows = modelJson.flows || []
  const flowIds = new Set()
  flows.forEach((flow, idx) => {
    if (!flow.id) {
      errors.push(`Flow #${idx + 1} missing id`)
    } else {
      if (flowIds.has(flow.id)) {
        errors.push(`Duplicate flow id: ${flow.id}`)
      }
      flowIds.add(flow.id)
    }
    if (!flow.name) {
      warnings.push(`Flow #${idx + 1} missing name`)
    }
    if (!flow.equation) {
      errors.push(`Flow '${flow.name || flow.id}' missing equation`)
    }
    // Check source/dest stock references
    if (flow.sourceStockId && !stockIds.has(flow.sourceStockId)) {
      errors.push(`Flow '${flow.name || flow.id}' references non-existent source stock: ${flow.sourceStockId}`)
    }
    if (flow.destStockId && !stockIds.has(flow.destStockId)) {
      errors.push(`Flow '${flow.name || flow.id}' references non-existent destination stock: ${flow.destStockId}`)
    }
  })

  // Validate auxiliaries
  const auxiliaries = modelJson.auxiliaries || []
  const auxIds = new Set()
  auxiliaries.forEach((aux, idx) => {
    if (!aux.id) {
      errors.push(`Auxiliary #${idx + 1} missing id`)
    } else {
      if (auxIds.has(aux.id)) {
        errors.push(`Duplicate auxiliary id: ${aux.id}`)
      }
      auxIds.add(aux.id)
    }
    if (!aux.name) {
      warnings.push(`Auxiliary #${idx + 1} missing name`)
    }
    if (!aux.equation) {
      errors.push(`Auxiliary '${aux.name || aux.id}' missing equation`)
    }
  })

  // Validate constants
  const constants = modelJson.constants || []
  const constIds = new Set()
  constants.forEach((c, idx) => {
    if (!c.id) {
      errors.push(`Constant #${idx + 1} missing id`)
    } else {
      if (constIds.has(c.id)) {
        errors.push(`Duplicate constant id: ${c.id}`)
      }
      constIds.add(c.id)
    }
    if (!c.name) {
      warnings.push(`Constant #${idx + 1} missing name`)
    }
    if (c.value === undefined || c.value === null) {
      errors.push(`Constant '${c.name || c.id}' missing value`)
    }
  })

  // Validate table functions
  const tableFunctions = modelJson.tableFunctions || []
  const tfIds = new Set()
  tableFunctions.forEach((tf, idx) => {
    if (!tf.id) {
      errors.push(`TableFunction #${idx + 1} missing id`)
    } else {
      if (tfIds.has(tf.id)) {
        errors.push(`Duplicate table function id: ${tf.id}`)
      }
      tfIds.add(tf.id)
    }
    if (!tf.points || !Array.isArray(tf.points) || tf.points.length < 2) {
      errors.push(`TableFunction '${tf.name || tf.id}' must have at least 2 points`)
    }
  })

  // Check for orphaned causal links
  const causalLinks = modelJson.causalLinks || []
  const allVariableIds = new Set([...stockIds, ...flowIds, ...auxIds, ...constIds])
  causalLinks.forEach((link, idx) => {
    if (!link.sourceId || !link.targetId) {
      errors.push(`Causal link #${idx + 1} missing source or target`)
    } else {
      if (!allVariableIds.has(link.sourceId)) {
        errors.push(`Causal link #${idx + 1} references non-existent source: ${link.sourceId}`)
      }
      if (!allVariableIds.has(link.targetId)) {
        errors.push(`Causal link #${idx + 1} references non-existent target: ${link.targetId}`)
      }
    }
  })

  // Check for empty model
  if (stocks.length === 0 && flows.length === 0) {
    warnings.push('Model has no stocks or flows — this may be incomplete')
  }

  return { errors, warnings }
}
