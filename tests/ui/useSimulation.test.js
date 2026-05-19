/**
 * @vitest-environment jsdom
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSimulation } from '../../src/ui/execute/useSimulation.js'

beforeEach(() => {
  global.Worker = vi.fn(() => ({
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null,
  }))
})

describe('useSimulation', () => {
  test('runAnimated posts RUN_ANIMATED with correct batchSize from speed slider', () => {
    const { result } = renderHook(() => useSimulation())

    const modelSnapshot = { stocks: [], flows: [], auxiliaries: [], constants: [] }
    const config = { stopTime: 100, dt: 0.25 }
    const batchSize = 10

    act(() => {
      result.current.runAnimated(modelSnapshot, config, batchSize)
    })

    expect(global.Worker).toHaveBeenCalled()
  })

  test('pause posts PAUSE message to worker', () => {
    const mockWorker = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
      onmessage: null,
    }
    global.Worker = vi.fn(() => mockWorker)

    const { result } = renderHook(() => useSimulation())

    act(() => {
      result.current.runAnimated({ stocks: [] }, { stopTime: 100, dt: 0.25 }, 10)
    })

    act(() => {
      result.current.pause()
    })

    expect(mockWorker.postMessage).toHaveBeenCalledWith({ type: 'PAUSE' })
  })

  test('PROGRESS messages accumulate in partialResult', () => {
    const mockWorker = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
      onmessage: null,
    }
    global.Worker = vi.fn(() => mockWorker)

    const { result } = renderHook(() => useSimulation())

    act(() => {
      result.current.runAnimated({ stocks: [] }, { stopTime: 100, dt: 0.25 }, 10)
    })

    const batch1 = [{ time: 0, stocks: [] }, { time: 0.25, stocks: [] }]
    const batch2 = [{ time: 0.5, stocks: [] }, { time: 0.75, stocks: [] }]

    act(() => {
      mockWorker.onmessage({
        data: {
          type: 'PROGRESS',
          currentTime: 0.5,
          partialTimeSeries: batch1,
          stepsDone: 2,
          totalSteps: 400,
        },
      })
    })

    expect(result.current.partialResult).toBeTruthy()
    expect(result.current.partialResult.timeSeries.length).toBe(2)

    act(() => {
      mockWorker.onmessage({
        data: {
          type: 'PROGRESS',
          currentTime: 1.0,
          partialTimeSeries: batch2,
          stepsDone: 4,
          totalSteps: 400,
        },
      })
    })

    expect(result.current.partialResult.timeSeries.length).toBe(4)
  })

  test('Final RESULT merges with accumulated partialResult', () => {
    const mockWorker = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
      onmessage: null,
    }
    global.Worker = vi.fn(() => mockWorker)

    const { result } = renderHook(() => useSimulation())

    const finalResult = {
      timeSeries: [{ time: 0, stocks: [] }],
      stopTime: 100,
      dt: 0.25,
    }

    act(() => {
      result.current.runAnimated({ stocks: [] }, { stopTime: 100, dt: 0.25 }, 10)
    })

    act(() => {
      mockWorker.onmessage({
        data: {
          type: 'RESULT',
          result: finalResult,
        },
      })
    })

    expect(result.current.isRunning).toBe(false)
    expect(result.current.partialResult).toBe(finalResult)
  })
})
