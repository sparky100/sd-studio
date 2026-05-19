import { useState, useCallback, useEffect } from 'react'

const MAX_HISTORY = 50

export function useModelHistory(initialModel) {
  const [history, setHistory] = useState([initialModel])
  const [redoStack, setRedoStack] = useState([])
  const [currentIndex, setCurrentIndex] = useState(0)

  const pushChange = useCallback((updatedModel) => {
    setHistory(prev => {
      const newHistory = prev.slice(0, currentIndex + 1)
      newHistory.push(updatedModel)
      if (newHistory.length > MAX_HISTORY) {
        newHistory.shift()
      }
      return newHistory
    })
    setRedoStack([])
    setCurrentIndex(prev => Math.min(prev + 1, MAX_HISTORY - 1))
  }, [currentIndex])

  const undo = useCallback(() => {
    if (currentIndex > 0) {
      setRedoStack(prev => [history[currentIndex], ...prev])
      setCurrentIndex(prev => prev - 1)
      return history[currentIndex - 1]
    }
    return null
  }, [currentIndex, history])

  const redo = useCallback(() => {
    if (redoStack.length > 0) {
      const [next, ...rest] = redoStack
      setRedoStack(rest)
      setCurrentIndex(prev => prev + 1)
      setHistory(prev => [...prev, next])
      return next
    }
    return null
  }, [redoStack])

  const canUndo = currentIndex > 0
  const canRedo = redoStack.length > 0

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        if (canUndo) {
          const previousModel = undo()
          if (previousModel) {
            return previousModel
          }
        }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault()
        if (canRedo) {
          const nextModel = redo()
          if (nextModel) {
            return nextModel
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canUndo, canRedo, undo, redo])

  const model = history[currentIndex]

  return {
    model,
    pushChange,
    undo,
    redo,
    canUndo,
    canRedo,
  }
}
