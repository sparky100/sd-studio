// HTML Report Generator - Sprint S7
// Creates print-friendly HTML that can be saved as PDF via browser print dialog

export function generateHTMLReport(model, run, results) {
  const safeName = (model.name || 'model').replace(/[^a-z0-9]/gi, '_')
  const timestamp = new Date(run.run_at || Date.now()).toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const filename = `${safeName}_${timestamp}_report.html`

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${model.name} - Analysis Report</title>
  <style>
    :root {
      --navy: #1E3A5F;
      --red: #DC2626;
      --amber: #D97706;
      --green: #16A34A;
      --gray: #6B7280;
      --lightBlue: #EEF4FB;
      --borderBlue: #2E5C8A;
    }
    
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      color: #1F2937;
      background: #F9FAFB;
    }
    
    .page {
      max-width: 210mm;
      margin: 0 auto;
      background: white;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }
    
    /* Cover Page */
    .cover {
      min-height: 297mm;
      padding: 80px 60px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      background: linear-gradient(135deg, var(--lightBlue) 0%, white 100%);
      border-bottom: 4px solid var(--borderBlue);
    }
    
    .cover h1 {
      font-size: 48px;
      color: var(--navy);
      margin-bottom: 16px;
      line-height: 1.2;
    }
    
    .cover .subtitle {
      font-size: 20px;
      color: var(--gray);
      margin-bottom: 40px;
    }
    
    .cover .meta {
      margin-top: auto;
      padding-top: 40px;
      border-top: 2px solid var(--borderBlue);
    }
    
    .cover .meta-item {
      display: flex;
      justify-content: space-between;
      padding: 12px 0;
      font-size: 14px;
    }
    
    .cover .meta-label {
      font-weight: 600;
      color: var(--navy);
    }
    
    /* Content Pages */
    .content {
      padding: 60px;
    }
    
    .section {
      margin-bottom: 48px;
      page-break-inside: avoid;
    }
    
    .section h2 {
      font-size: 28px;
      color: var(--navy);
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 3px solid var(--borderBlue);
    }
    
    .section h3 {
      font-size: 20px;
      color: var(--navy);
      margin: 24px 0 12px;
    }
    
    .narrative {
      font-size: 15px;
      line-height: 1.8;
      color: #374151;
      white-space: pre-wrap;
    }
    
    .info-box {
      background: var(--lightBlue);
      border-left: 4px solid var(--borderBlue);
      padding: 20px;
      margin: 20px 0;
      border-radius: 0 8px 8px 0;
    }
    
    .info-box dl {
      display: grid;
      grid-template-columns: 180px 1fr;
      gap: 12px;
    }
    
    .info-box dt {
      font-weight: 600;
      color: var(--navy);
    }
    
    .info-box dd {
      color: #374151;
    }
    
    /* Tables */
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 20px 0;
      font-size: 14px;
    }
    
    th, td {
      padding: 12px;
      text-align: left;
      border-bottom: 1px solid #E5E7EB;
    }
    
    th {
      background: var(--lightBlue);
      color: var(--navy);
      font-weight: 600;
    }
    
    tr:nth-child(even) {
      background: #F9FAFB;
    }
    
    /* Charts placeholder */
    .chart-placeholder {
      background: #F3F4F6;
      border: 2px dashed #D1D5DB;
      border-radius: 8px;
      padding: 40px;
      text-align: center;
      color: var(--gray);
      margin: 20px 0;
    }
    
    /* Footer */
    .footer {
      padding: 30px 60px;
      background: var(--navy);
      color: white;
      text-align: center;
      font-size: 13px;
    }
    
    .footer a {
      color: white;
      text-decoration: none;
    }
    
    /* Print Styles */
    @media print {
      body {
        background: white;
      }
      
      .page {
        box-shadow: none;
        max-width: none;
      }
      
      .cover {
        min-height: 100vh;
      }
      
      .no-print {
        display: none !important;
      }
      
      a[href] {
        text-decoration: none;
        color: inherit;
      }
    }
    
    /* Print button */
    .print-btn {
      position: fixed;
      bottom: 24px;
      right: 24px;
      padding: 16px 32px;
      background: var(--navy);
      color: white;
      border: none;
      border-radius: 8px;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      z-index: 1000;
    }
    
    .print-btn:hover {
      background: #1a365d;
    }
  </style>
</head>
<body>
  <button class="print-btn no-print" onclick="window.print()">📄 Print / Save as PDF</button>
  
  <div class="page">
    <!-- Cover Page -->
    <div class="cover">
      <div>
        <h1>${model.name || 'Untitled Model'}</h1>
        <p class="subtitle">${model.description || 'System Dynamics Analysis Report'}</p>
      </div>
      
      <div class="meta">
        <div class="meta-item">
          <span class="meta-label">Run Label</span>
          <span>${run.run_label || 'N/A'}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Date</span>
          <span>${formatDate(run.run_at)}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Engine Version</span>
          <span>SD Studio v${run.engine_version || '1.0'}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Run ID</span>
          <span style="font-family: monospace; font-size: 12px;">${run.id || 'N/A'}</span>
        </div>
      </div>
    </div>
    
    <!-- Content Pages -->
    <div class="content">
      ${run.narrative_text ? `
      <div class="section">
        <h2>Executive Summary</h2>
        <div class="narrative">${escapeHtml(run.narrative_text)}</div>
      </div>
      ` : ''}
      
      ${run.model_description_text ? `
      <div class="section">
        <h2>About This Model</h2>
        <div class="narrative">${escapeHtml(run.model_description_text)}</div>
      </div>
      ` : ''}
      
      <div class="section">
        <h2>Model Structure</h2>
        <div class="info-box">
          <dl>
            <dt>Stocks</dt>
            <dd>${model.stocks?.length || 0} variables</dd>
            <dt>Flows</dt>
            <dd>${model.flows?.length || 0} variables</dd>
            <dt>Auxiliaries</dt>
            <dd>${model.auxiliaries?.length || 0} variables</dd>
            <dt>Constants</dt>
            <dd>${model.constants?.length || 0} parameters</dd>
          </dl>
        </div>
        
        <h3>Stocks</h3>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Units</th>
              <th>Initial Value</th>
            </tr>
          </thead>
          <tbody>
            ${(model.stocks || []).map(s => `
            <tr>
              <td>${escapeHtml(s.name)}</td>
              <td>${escapeHtml(s.units || '—')}</td>
              <td><code>${escapeHtml(s.initialEquation || '—')}</code></td>
            </tr>
            `).join('')}
          </tbody>
        </table>
        
        <h3>Flows</h3>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Equation</th>
            </tr>
          </thead>
          <tbody>
            ${(model.flows || []).map(f => `
            <tr>
              <td>${escapeHtml(f.name)}</td>
              <td><code>${escapeHtml(f.equation || '—')}</code></td>
            </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      
      <div class="section">
        <h2>Experiment Configuration</h2>
        <div class="info-box">
          <dl>
            <dt>Simulation Time</dt>
            <dd>${results.stopTime || run.experiment_config?.stopTime || 'N/A'} time units</dd>
            <dt>Time Step (DT)</dt>
            <dd>${results.dt || run.experiment_config?.dt || 'N/A'}</dd>
            <dt>Integration Method</dt>
            <dd>${results.integrationMethod || run.experiment_config?.integrationMethod || 'N/A'}</dd>
            <dt>Time Steps</dt>
            <dd>${results.timeSeries?.length || 0}</dd>
            <dt>Base Seed</dt>
            <dd>${run.base_seed || 'N/A'}</dd>
          </dl>
        </div>
      </div>
      
      <div class="section">
        <h2>Results Summary</h2>
        <div class="chart-placeholder">
          <p>📊 Time series charts would appear here when viewed in SD Studio.</p>
          <p style="margin-top: 12px; font-size: 13px;">
            For interactive visualization, open this run in SD Studio or export data as CSV/JSON.
          </p>
        </div>
        
        <h3>Key Variables</h3>
        <table>
          <thead>
            <tr>
              <th>Variable</th>
              <th>Type</th>
              <th>Initial</th>
              <th>Final</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            ${generateVariableRows(results, model)}
          </tbody>
        </table>
      </div>
      
      <div class="section">
        <h2>Technical Notes</h2>
        <div class="info-box">
          <p style="margin-bottom: 12px;"><strong>Reproducibility:</strong> This run can be exactly reproduced using:</p>
          <dl>
            <dt>Run ID</dt>
            <dd style="font-family: monospace; font-size: 12px;">${run.id || 'N/A'}</dd>
            <dt>Engine Version</dt>
            <dd>SD Studio v${run.engine_version || '1.0'}</dd>
            <dt>PRNG Algorithm</dt>
            <dd>${run.prn_algorithm || 'mulberry32'}</dd>
            <dt>Seed</dt>
            <dd>${run.base_seed || 'N/A'}</dd>
          </dl>
        </div>
      </div>
    </div>
    
    <!-- Footer -->
    <div class="footer">
      <p>Generated with <strong>SD Studio</strong> · Professional System Dynamics Modeling Environment</p>
      <p style="margin-top: 8px; opacity: 0.8;">
        <a href="https://sd-studio.dev">sd-studio.dev</a> · 
        Report ID: ${run.id || 'N/A'}
      </p>
    </div>
  </div>
  
  <script>
    // Auto-print on load (optional - can be disabled)
    // window.addEventListener('load', () => {
    //   setTimeout(() => window.print(), 500);
    // });
  </script>
</body>
</html>`

  return { html, filename }
}

function formatDate(dateString) {
  if (!dateString) return 'N/A'
  const date = new Date(dateString)
  return date.toLocaleDateString('en-GB', { 
    day: 'numeric', 
    month: 'long', 
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function escapeHtml(text) {
  if (!text) return ''
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function generateVariableRows(results, model) {
  if (!results?.timeSeries || results.timeSeries.length === 0) {
    return '<tr><td colspan="5">No results available</td></tr>'
  }
  
  const first = results.timeSeries[0]
  const last = results.timeSeries[results.timeSeries.length - 1]
  
  const rows = []
  
  // Stock rows
  first.stocks.forEach(stock => {
    const lastStock = last.stocks.find(s => s.id === stock.id)
    const initial = stock.value
    const final = lastStock ? lastStock.value : 0
    const change = ((final - initial) / initial * 100) || 0
    const changeFormatted = change >= 0 ? `+${change.toFixed(1)}%` : `${change.toFixed(1)}%`
    
    rows.push(`
      <tr>
        <td><strong>${escapeHtml(stock.name)}</strong></td>
        <td>Stock</td>
        <td>${initial.toFixed(4)}</td>
        <td>${final.toFixed(4)}</td>
        <td style="color: ${change >= 0 ? 'var(--green)' : 'var(--red)'}">${changeFormatted}</td>
      </tr>
    `)
  })
  
  // Flow rows
  first.flows.forEach(flow => {
    const lastFlow = last.flows.find(f => f.id === flow.id)
    const initial = flow.value
    const final = lastFlow ? lastFlow.value : 0
    
    rows.push(`
      <tr>
        <td>${escapeHtml(flow.name)}</td>
        <td>Flow</td>
        <td>${initial.toFixed(4)}</td>
        <td>${final.toFixed(4)}</td>
        <td>—</td>
      </tr>
    `)
  })
  
  return rows.join('')
}

export function downloadHTMLReport(model, run, results) {
  const { html, filename } = generateHTMLReport(model, run, results)
  const blob = new Blob([html], { type: 'text/html' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
