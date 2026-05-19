import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  ImageRun,
  Header,
  Footer,
  PageNumber,
} from 'docx'
import { detectLoops } from '../engine/loops.js'
import { getModelImageDataUrl } from '../ui/visual-designer/canvasExport.js'
import { callLLMWithRetry } from '../llm/apiClient.js'
import { buildReportRecommendationsPrompt, parseReportRecommendations } from '../llm/prompts.js'

const COLORS = {
  navy: '#1E3A5F',
  red: '#DC2626',
  amber: '#D97706',
  green: '#16A34A',
  gray: '#6B7280',
  lightBlue: '#EEF4FB',
  borderBlue: '#2E5C8A',
}

function formatDate(dateString) {
  const date = new Date(dateString)
  const options = { day: 'numeric', month: 'long', year: 'numeric' }
  return date.toLocaleDateString('en-GB', options)
}

function createCoverSection(model, runMeta) {
  return [
    new Paragraph({
      children: [
        new TextRun({
          text: model.name || 'Untitled Model',
          size: 72,
          bold: true,
          color: COLORS.navy,
          break: 1,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'Simulation Analysis Report',
          size: 36,
          color: COLORS.gray,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: runMeta.runLabel || 'Run Record',
          size: 28,
          bold: true,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: formatDate(runMeta.runTimestamp || new Date()),
          size: 24,
          color: COLORS.gray,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Prepared using SD Studio v${runMeta.engineVersion || '0.1.0'}`,
          size: 20,
          color: COLORS.gray,
          italics: true,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'CONFIDENTIAL',
          size: 28,
          bold: true,
          color: COLORS.red,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
  ]
}

function createModelSummarySection(model, modelDescriptionText, imageDataUrl, loops) {
  const sections = []

  sections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'What this model represents',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: modelDescriptionText || model.description || 'No description available.',
          size: 24,
        }),
      ],
      spacing: { after: 400 },
    })
  )

  sections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'Model Structure',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    })
  )

  const structureTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Stocks', bold: true }] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `${model.stocks?.length || 0}` }] })] }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Flows', bold: true }] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `${model.flows?.length || 0}` }] })] }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Auxiliaries', bold: true }] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `${model.auxiliaries?.length || 0}` }] })] }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Constants', bold: true }] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `${model.constants?.length || 0}` }] })] }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Integration method', bold: true }] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: model.experimentDefaults?.integrationMethod || 'rk4' }] })] }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'DT', bold: true }] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(model.experimentDefaults?.dt || 0.25) }] })] }),
        ],
      }),
    ],
  })

  sections.push(structureTable)

  sections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'Model Diagram',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    })
  )

  if (imageDataUrl) {
    const base64Data = imageDataUrl.split(',')[1]
    sections.push(
      new Paragraph({
        children: [
          new ImageRun({
            data: Buffer.from(base64Data, 'base64'),
            transformation: { width: 500, height: 350 },
          }),
        ],
        spacing: { after: 200 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: 'Figure 1: Model structure diagram',
            size: 20,
            italics: true,
            color: COLORS.gray,
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
      })
    )
  } else {
    sections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'Model diagram not available.',
            size: 20,
            italics: true,
            color: COLORS.gray,
          }),
        ],
        spacing: { after: 400 },
      })
    )
  }

  sections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'Feedback Loops',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    })
  )

  if (loops.reinforcing.length > 0 || loops.balancing.length > 0) {
    const loopText = [
      ...loops.reinforcing.map(l => `R${l.label}: ${l.nodeIds.join(' → ')}`),
      ...loops.balancing.map(l => `B${l.label}: ${l.nodeIds.join(' → ')}`),
    ]
    sections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: loopText.join('\n'),
            size: 24,
          }),
        ],
        spacing: { after: 400 },
      })
    )
  } else {
    sections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'No feedback loops detected.',
            size: 20,
            italics: true,
            color: COLORS.gray,
          }),
        ],
        spacing: { after: 400 },
      })
    )
  }

  return sections
}

function createExperimentConfigSection(experimentConfig) {
  return [
    new Paragraph({
      children: [
        new TextRun({
          text: 'Experiment Configuration',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Stop time', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(experimentConfig.stopTime || 100) }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'DT', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(experimentConfig.dt || 0.25) }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Integration method', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: experimentConfig.integrationMethod || 'rk4' }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Warmup period', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(experimentConfig.warmupPeriod || 0) }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Seed', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(experimentConfig.seed || 'N/A') }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'PRNG algorithm', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: experimentConfig.prnAlgorithm || 'mulberry32' }] })] }),
          ],
        }),
      ],
    }),
  ]
}

function createResultsSection(result, model) {
  const sections = []

  sections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'Results',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    })
  )

  if (result?.timeSeries && result.timeSeries.length > 0) {
    const stockNames = new Set()
    result.timeSeries.forEach(ts => {
      ts.stocks?.forEach(s => stockNames.add(s.name))
    })

    stockNames.forEach(stockName => {
      const values = result.timeSeries
        .map(ts => {
          const stock = ts.stocks?.find(s => s.name === stockName)
          return { time: ts.time, value: stock?.value }
        })
        .filter(v => v.value !== undefined)

      const minValue = Math.min(...values.map(v => v.value))
      const maxValue = Math.max(...values.map(v => v.value))
      const finalValue = values[values.length - 1]?.value

      sections.push(
        new Paragraph({
          children: [
            new TextRun({
              text: stockName,
              size: 28,
              bold: true,
              color: COLORS.navy,
            }),
          ],
          spacing: { before: 300, after: 100 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Min: ${minValue.toFixed(4)} | Max: ${maxValue.toFixed(4)} | Final: ${finalValue.toFixed(4)}`,
              size: 22,
              color: COLORS.gray,
            }),
          ],
          spacing: { after: 200 },
        })
      )
    })
  }

  if (model.goals && model.goals.length > 0 && result?.timeSeries) {
    sections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'Goal Status',
            size: 28,
            bold: true,
            color: COLORS.navy,
          }),
        ],
        spacing: { before: 400, after: 200 },
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Goal', bold: true }] })] }),
              new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Target', bold: true }] })] }),
              new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Status', bold: true }] })] }),
            ],
          }),
          ...model.goals.map(goal => {
            const finalValue = result.timeSeries[result.timeSeries.length - 1]?.stocks?.find(s => s.name === goal.metric)?.value || 0
            const met = goal.operator === '>=' ? finalValue >= goal.target :
                        goal.operator === '<=' ? finalValue <= goal.target :
                        goal.operator === '>' ? finalValue > goal.target :
                        goal.operator === '<' ? finalValue < goal.target :
                        finalValue === goal.target

            return new TableRow({
              children: [
                new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: goal.label }] })] }),
                new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `${goal.operator} ${goal.target}` }] })] }),
                new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: met ? '✓ Met' : '✗ Missed', color: met ? COLORS.green : COLORS.red, bold: true }] })] }),
              ],
            })
          }),
        ],
      })
    )
  }

  return sections
}

function createStatisticalNotesSection(experimentConfig, runMeta) {
  return [
    new Paragraph({
      children: [
        new TextRun({
          text: 'Statistical Notes',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Integration method: ${experimentConfig.integrationMethod || 'rk4'} with DT=${experimentConfig.dt || 0.25}`,
          size: 22,
        }),
      ],
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Warmup period: ${experimentConfig.warmupPeriod || 0} time units`,
          size: 22,
        }),
      ],
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `PRNG: ${runMeta.prnAlgorithm || 'mulberry32'} with seed=${runMeta.seed || 'N/A'}`,
          size: 22,
        }),
      ],
      spacing: { after: 100 },
    }),
    ...(runMeta.validationWarnings?.length > 0 ? [
      new Paragraph({
        children: [
          new TextRun({
            text: `Validation warnings at run time: ${runMeta.validationWarnings.join(', ')}`,
            size: 22,
            color: COLORS.amber,
          }),
        ],
        spacing: { after: 100 },
      }),
    ] : []),
  ]
}

function createRecommendationsSection(recommendations) {
  const sections = []

  sections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'Recommendations',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    })
  )

  if (recommendations && recommendations.length > 0) {
    recommendations.forEach((rec, idx) => {
      sections.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Priority ${rec.priority}: ${rec.headline}`,
              size: 24,
              bold: true,
              color: COLORS.navy,
            }),
          ],
          spacing: { top: 300, bottom: 100 },
          shading: { fill: COLORS.lightBlue },
          border: { left: { color: COLORS.borderBlue, size: 4, style: BorderStyle.SINGLE } },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: 'Finding: ', bold: true, size: 22 }),
            new TextRun({ text: rec.finding, size: 22 }),
          ],
          spacing: { after: 100 },
          shading: { fill: COLORS.lightBlue },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: 'Recommended action: ', bold: true, size: 22 }),
            new TextRun({ text: rec.action, size: 22 }),
          ],
          spacing: { after: 100 },
          shading: { fill: COLORS.lightBlue },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: 'Expected impact: ', bold: true, size: 22 }),
            new TextRun({ text: rec.expectedImpact, size: 22 }),
          ],
          spacing: { after: 100 },
          shading: { fill: COLORS.lightBlue },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Confidence: ${rec.confidence}`,
              size: 18,
              italics: true,
              color: COLORS.gray,
            }),
          ],
          shading: { fill: COLORS.lightBlue },
          spacing: { after: 300 },
        })
      )
    })
  } else {
    sections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'No recommendations generated. Run the AI analysis to generate recommendations.',
            size: 22,
            italics: true,
            color: COLORS.gray,
          }),
        ],
        spacing: { after: 400 },
      })
    )
  }

  return sections
}

function createRunProvenanceSection(model, runMeta) {
  return [
    new Paragraph({
      children: [
        new TextRun({
          text: 'Run Provenance',
          size: 32,
          bold: true,
          color: COLORS.navy,
        }),
      ],
      spacing: { before: 400, after: 200 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Run ID', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: runMeta.runId || 'N/A' }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Model name', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: model.name || 'N/A' }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Run label', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: runMeta.runLabel || 'N/A' }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Run date/time', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: formatDate(runMeta.runTimestamp || new Date()) }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Engine version', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: runMeta.engineVersion || 'N/A' }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'PRNG algorithm', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: runMeta.prnAlgorithm || 'N/A' }] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Seed', bold: true }] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(runMeta.seed || 'N/A') }] })] }),
          ],
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'This report was generated from a run record stored in SD Studio. The model definition, experiment configuration, and results used to produce this report are preserved in the run record identified above and can be reproduced exactly using the Reproduce Run function.',
          size: 20,
          italics: true,
          color: COLORS.gray,
        }),
      ],
      spacing: { before: 300 },
    }),
  ]
}

export async function generateReport(model, result, experimentConfig, runMeta) {
  try {
    const imageDataUrl = await getModelImageDataUrl()

    let recommendations = []
    try {
      const promptData = buildReportRecommendationsPrompt(model, result)
      const response = await callLLMWithRetry(promptData.user, promptData.system, { maxTokens: promptData.maxTokens })
      recommendations = parseReportRecommendations(response)
    } catch (e) {
      console.warn('Failed to generate recommendations:', e)
      recommendations = []
    }

    const loops = detectLoops(model)
    const modelDescriptionText = runMeta.modelDescriptionText || model.description

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: [
            ...createCoverSection(model, runMeta),
            new Paragraph({ children: [new TextRun({ break: 1 })] }),
            ...createModelSummarySection(model, modelDescriptionText, imageDataUrl, loops),
            new Paragraph({ children: [new TextRun({ break: 1 })] }),
            ...createExperimentConfigSection(experimentConfig),
            new Paragraph({ children: [new TextRun({ break: 1 })] }),
            ...createResultsSection(result, model),
            new Paragraph({ children: [new TextRun({ break: 1 })] }),
            ...createStatisticalNotesSection(experimentConfig, runMeta),
            new Paragraph({ children: [new TextRun({ break: 1 })] }),
            ...createRecommendationsSection(recommendations),
            new Paragraph({ children: [new TextRun({ break: 1 })] }),
            ...createRunProvenanceSection(model, runMeta),
          ],
        },
      ],
    })

    const blob = await Packer.toBlob(doc)
    return blob
  } catch (error) {
    console.error('Report generation failed:', error)
    throw error
  }
}
