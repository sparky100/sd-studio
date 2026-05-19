import React, { useState, useEffect } from 'react'
import '@xyflow/react/dist/style.css'
import ModelDetail from './ModelDetail.jsx'
import ModelLibrary from './library/ModelLibrary.jsx'
import SharedRunView from './shared/SharedRunView.jsx'
import OnboardingModal from './shared/OnboardingModal.jsx'
import { getReferenceModel } from '../data/referenceModels.js'

const initialModel = {
  id: 'demo-model-1',
  name: 'Population Growth',
  description: 'Simple exponential population growth model',
  stocks: [
    {
      id: 'stock-population',
      name: 'Population',
      units: 'people',
      initialEquation: '1000',
      nonNegative: true,
      description: 'Total population',
    },
  ],
  flows: [
    {
      id: 'flow-births',
      name: 'Births',
      units: 'people/year',
      equation: 'Population * birthRate',
      sourceStockId: null,
      destStockId: 'stock-population',
      biflow: false,
    },
  ],
  auxiliaries: [
    {
      id: 'aux-birthRate',
      name: 'birthRate',
      units: '1/year',
      equation: '0.02',
      description: 'Annual birth rate',
    },
  ],
  constants: [
    {
      id: 'const-default',
      name: 'Default Constant',
      units: '',
      value: 1,
      min: null,
      max: null,
      description: '',
    },
  ],
  tableFunctions: [],
  causalLinks: [],
  goals: [],
  graph: {
    nodes: {
      'stock-population': { x: 400, y: 200 },
      'flow-births': { x: 400, y: 100 },
      'aux-birthRate': { x: 200, y: 400 },
      'const-default': { x: 100, y: 520 },
    },
  },
  experimentDefaults: {
    stopTime: 100,
    dt: 0.25,
    integrationMethod: 'rk4',
    warmupPeriod: 0,
    seed: 42,
    stochasticTerms: false,
  },
}

export default function App() {
  const [currentView, setCurrentView] = useState('list')
  const [model, setModel] = useState(initialModel)
  const [sharedRunId, setSharedRunId] = useState(null)
  const [showOnboarding, setShowOnboarding] = useState(false)

  useEffect(() => {
    const path = window.location.pathname
    const match = path.match(/^\/shared\/run\/(.+)$/)
    if (match) {
      setSharedRunId(match[1])
      return
    }

    const onboarded = localStorage.getItem('sd_studio_onboarded')
    if (!onboarded) {
      setShowOnboarding(true)
    }
  }, [])

  const handleModelChange = (updatedModel) => {
    setModel(updatedModel)
  }

  const handleBack = () => {
    setCurrentView('list')
  }

  const handleCreateModel = () => {
    const newModel = {
      id: `model-${Date.now()}`,
      name: 'Untitled Model',
      description: '',
      stocks: [],
      flows: [],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] },
      experimentDefaults: {
        stopTime: 100,
        dt: 0.25,
        integrationMethod: 'rk4',
        warmupPeriod: 0,
        seed: 42,
        stochasticTerms: false,
      },
    }
    setModel(newModel)
    setCurrentView('model')
  }

  const handleUseReferenceModel = (refModel) => {
    const fullModel = getReferenceModel(refModel.id)
    if (fullModel) {
      const forkedModel = {
        ...fullModel,
        id: `fork-${refModel.id}-${Date.now()}`,
        name: `${fullModel.name} (Copy)`,
      }
      setModel(forkedModel)
      setCurrentView('model')
    }
  }

  if (sharedRunId) {
    return <SharedRunView runId={sharedRunId} />
  }

  if (currentView === 'model') {
    return (
      <>
        <ModelDetail model={model} onChange={handleModelChange} onBack={handleBack} />
        {showOnboarding && <OnboardingModal onComplete={() => setShowOnboarding(false)} />}
      </>
    )
  }

  return (
    <>
      <ModelLibrary
        onCreateModel={handleCreateModel}
        onUseReferenceModel={handleUseReferenceModel}
      />
      {showOnboarding && <OnboardingModal onComplete={() => setShowOnboarding(false)} />}
    </>
  )
}
