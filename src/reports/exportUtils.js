// Report export utilities - Sprint S7
// Provides CSV and JSON export without docx bundling issues

export function exportResultsToCSV(results, model) {
  if (!results?.timeSeries || results.timeSeries.length === 0) {
    return ''
  }

  const headers = ['Time']
  const stockIds = results.timeSeries[0].stocks.map(s => s.id)
  const flowIds = results.timeSeries[0].flows.map(f => f.id)
  
  stockIds.forEach(id => headers.push(`Stock_${id}`))
  flowIds.forEach(id => headers.push(`Flow_${id}`))

  const rows = results.timeSeries.map(snapshot => {
    const values = [snapshot.time]
    stockIds.forEach(id => {
      const stock = snapshot.stocks.find(s => s.id === id)
      values.push(stock ? stock.value.toFixed(6) : '')
    })
    flowIds.forEach(id => {
      const flow = snapshot.flows.find(f => f.id === id)
      values.push(flow ? flow.value.toFixed(6) : '')
    })
    return values.join(',')
  })

  return [headers.join(','), ...rows].join('\n')
}

export function exportResultsToJSON(results, model, run) {
  return JSON.stringify({
    model: {
      id: model.id,
      name: model.name,
      description: model.description,
    },
    run: {
      id: run?.id,
      label: run?.run_label,
      runAt: run?.run_at,
      engineVersion: run?.engine_version,
    },
    experiment: {
      stopTime: results.stopTime,
      dt: results.dt,
      integrationMethod: results.integrationMethod,
    },
    timeSeries: results.timeSeries.map(snapshot => ({
      time: snapshot.time,
      stocks: snapshot.stocks.map(s => ({ id: s.id, name: s.name, value: s.value })),
      flows: snapshot.flows.map(f => ({ id: f.id, name: f.name, value: f.value })),
    })),
  }, null, 2)
}

export function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function handleExportResults(results, model, run) {
  const safeName = (model.name || 'model').replace(/[^a-z0-9]/gi, '_')
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  
  // Export CSV
  const csvContent = exportResultsToCSV(results, model)
  downloadFile(csvContent, `${safeName}_${timestamp}_results.csv`, 'text/csv')
  
  // Export JSON
  const jsonContent = exportResultsToJSON(results, model, run)
  downloadFile(jsonContent, `${safeName}_${timestamp}_data.json`, 'application/json')
}
