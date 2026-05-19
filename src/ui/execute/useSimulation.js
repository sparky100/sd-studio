import { useState, useCallback, useRef, useEffect } from 'react'

export function useSimulation() {
  const [isRunning, setIsRunning] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [partialResult, setPartialResult] = useState(null)
  const [progress, setProgress] = useState({ stepsDone: 0, totalSteps: 0 })
  const workerRef = useRef(null)
  const resultRef = useRef(null)

  const initWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate()
    }
    workerRef.current = new Worker(new URL('../engine/worker.js', import.meta.url), {
      type: 'module',
    })
  }, [])

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate()
      }
    }
  }, [])

  const run = useCallback((modelSnapshot, config) => {
    return new Promise((resolve, reject) => {
      initWorker()

      workerRef.current.onmessage = (event) => {
        const { type, result, error } = event.data

        if (type === 'RESULT') {
          resultRef.current = result
          setIsRunning(false)
          setIsPaused(false)
          resolve(result)
        }

        if (type === 'ERROR') {
          setIsRunning(false)
          setIsPaused(false)
          reject(new Error(error))
        }
      }

      setIsRunning(true)
      setPartialResult(null)
      setCurrentTime(0)
      setProgress({ stepsDone: 0, totalSteps: 0 })

      workerRef.current.postMessage({
        type: 'RUN',
        modelSnapshot,
        config,
      })
    })
  }, [initWorker])

  const runAnimated = useCallback((modelSnapshot, config, batchSize = 10) => {
    return new Promise((resolve, reject) => {
      initWorker()

      const timeSeries = []

      workerRef.current.onmessage = (event) => {
        const { type, currentTime: ct, partialTimeSeries, stepsDone, totalSteps, result, error } = event.data

        if (type === 'PROGRESS') {
          setCurrentTime(ct)
          timeSeries.push(...partialTimeSeries)
          setPartialResult({ timeSeries: [...timeSeries] })
          setProgress({ stepsDone, totalSteps })
        }

        if (type === 'RESULT') {
          resultRef.current = result
          setIsRunning(false)
          setIsPaused(false)
          setPartialResult(result)
          resolve(result)
        }

        if (type === 'ERROR') {
          setIsRunning(false)
          setIsPaused(false)
          reject(new Error(error))
        }

        if (type === 'STOPPED') {
          setIsRunning(false)
        }
      }

      setIsRunning(true)
      setPartialResult(null)
      setCurrentTime(0)
      setProgress({ stepsDone: 0, totalSteps: Math.ceil(config.stopTime / config.dt) })

      workerRef.current.postMessage({
        type: 'RUN_ANIMATED',
        modelSnapshot,
        config,
        batchSize,
      })
    })
  }, [initWorker])

  const pause = useCallback(() => {
    if (workerRef.current && isRunning) {
      workerRef.current.postMessage({ type: 'PAUSE' })
      setIsPaused(true)
    }
  }, [isRunning])

  const resume = useCallback(() => {
    if (workerRef.current && isPaused) {
      workerRef.current.postMessage({ type: 'RESUME' })
      setIsPaused(false)
    }
  }, [isPaused])

  const step = useCallback(() => {
    if (workerRef.current && isPaused) {
      workerRef.current.postMessage({ type: 'STEP' })
    }
  }, [isPaused])

  const reset = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'STOP' })
      workerRef.current.terminate()
      workerRef.current = null
    }
    setIsRunning(false)
    setIsPaused(false)
    setCurrentTime(0)
    setPartialResult(null)
    setProgress({ stepsDone: 0, totalSteps: 0 })
  }, [])

  return {
    isRunning,
    isPaused,
    currentTime,
    partialResult,
    progress,
    run,
    runAnimated,
    pause,
    resume,
    step,
    reset,
  }
}
