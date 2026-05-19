import { buildModel } from './index.js'

let currentModel = null
let currentConfig = null
let isPaused = false
let pausePromise = null
let shouldStop = false

function runIntegrator(model, config) {
  const simModel = buildModel(model, config)
  return simModel.run()
}

self.onmessage = function(event) {
  const { type, modelSnapshot, config, batchSize } = event.data

  if (type === 'RUN') {
    try {
      const result = runIntegrator(modelSnapshot, config)
      self.postMessage({ type: 'RESULT', result })
    } catch (error) {
      self.postMessage({ type: 'ERROR', error: error.message })
    }
  }

  if (type === 'RUN_ANIMATED') {
    currentModel = modelSnapshot
    currentConfig = config
    isPaused = false
    shouldStop = false

    try {
      const simModel = buildModel(modelSnapshot, config)
      const stopTime = config.stopTime || 100
      const dt = config.dt || 0.25
      const totalSteps = Math.ceil(stopTime / dt)
      const actualBatchSize = batchSize || 10

      let stepsDone = 0
      const timeSeries = []

      while (stepsDone < totalSteps) {
        if (shouldStop) {
          self.postMessage({ type: 'STOPPED', stepsDone, totalSteps })
          return
        }

        if (isPaused) {
          if (pausePromise) {
            pausePromise.resolve()
            pausePromise = null
          }
          awaitPause()
          continue
        }

        const batchEnd = Math.min(stepsDone + actualBatchSize, totalSteps)
        const batchSeries = []

        while (stepsDone < batchEnd) {
          const snapshot = simModel.step()
          batchSeries.push(snapshot)
          stepsDone++
        }

        const currentTime = stepsDone * dt

        self.postMessage({
          type: 'PROGRESS',
          currentTime,
          partialTimeSeries: batchSeries,
          stepsDone,
          totalSteps,
        })

        timeSeries.push(...batchSeries)
      }

      const result = {
        timeSeries,
        stopTime,
        dt,
        integrationMethod: config.integrationMethod || 'rk4',
        modelSnapshot,
      }

      self.postMessage({ type: 'RESULT', result })
    } catch (error) {
      self.postMessage({ type: 'ERROR', error: error.message })
    }
  }

  if (type === 'PAUSE') {
    isPaused = true
    pausePromise = null
  }

  if (type === 'RESUME') {
    isPaused = false
  }

  if (type === 'STEP') {
    isPaused = true
  }

  if (type === 'STOP') {
    shouldStop = true
  }
}

function awaitPause() {
  return new Promise(resolve => {
    pausePromise = { resolve }
  })
}
