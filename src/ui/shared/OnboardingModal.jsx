import React, { useState, useEffect } from 'react'
import { spacing, typography, colors, radii, shadows } from './tokens.js'

const onboardingSteps = [
  {
    title: 'Welcome to SD Studio',
    content: 'SD Studio is a professional system dynamics modeling environment. Build, simulate, and analyze feedback models with an intuitive visual editor.',
  },
  {
    title: 'Two Editing Modes',
    content: 'Switch between Forms Editor (tabular) and Visual Designer (canvas) modes. Both edit the same model data – choose what works best for you.',
  },
  {
    title: 'Build Models',
    content: 'Create stocks, flows, auxiliaries, and constants. Connect them with causal links to map feedback structure. Use the equation parser for mathematical relationships.',
  },
  {
    title: 'Run Simulations',
    content: 'Execute models with Euler or RK4 integration. Watch animated execution, compare scenarios, and run sensitivity analysis to understand behavior.',
  },
  {
    title: 'Reference Models',
    content: 'Start with canonical models like SIR Epidemic, Bass Diffusion, or Predator-Prey. Fork and modify them to learn system dynamics patterns.',
  },
]

export default function OnboardingModal({ onComplete }) {
  const [currentStep, setCurrentStep] = useState(0)

  const handleNext = () => {
    if (currentStep < onboardingSteps.length - 1) {
      setCurrentStep(currentStep + 1)
    } else {
      localStorage.setItem('sd_studio_onboarded', 'true')
      onComplete && onComplete()
    }
  }

  const handleSkip = () => {
    localStorage.setItem('sd_studio_onboarded', 'true')
    onComplete && onComplete()
  }

  const step = onboardingSteps[currentStep]
  const progress = ((currentStep + 1) / onboardingSteps.length) * 100

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
      }}
      onClick={handleSkip}
    >
      <div
        style={{
          backgroundColor: colors.white,
          borderRadius: radii.lg,
          padding: spacing.xl,
          maxWidth: '500px',
          width: '90%',
          boxShadow: shadows.lg,
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ marginBottom: spacing.lg }}>
          <div style={{ height: '4px', backgroundColor: colors.gray200, borderRadius: radii.full, overflow: 'hidden' }}>
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                backgroundColor: colors.blue600,
                transition: 'width 0.2s',
              }}
            />
          </div>
        </div>

        <h2 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeXl, color: colors.gray900 }}>
          {step.title}
        </h2>

        <p style={{ margin: `0 0 ${spacing.xl} 0`, fontSize: typography.fontSizeBase, color: colors.gray600, lineHeight: 1.6 }}>
          {step.content}
        </p>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            onClick={handleSkip}
            style={{
              padding: `${spacing.sm} ${spacing.md}`,
              fontSize: typography.fontSizeSm,
              backgroundColor: 'transparent',
              color: colors.gray600,
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Skip tutorial
          </button>

          <button
            onClick={handleNext}
            style={{
              padding: `${spacing.sm} ${spacing.lg}`,
              fontSize: typography.fontSizeSm,
              backgroundColor: colors.blue600,
              color: colors.white,
              border: 'none',
              borderRadius: radii.md,
              cursor: 'pointer',
            }}
          >
            {currentStep < onboardingSteps.length - 1 ? 'Next' : 'Get Started'}
          </button>
        </div>

        <div style={{ marginTop: spacing.lg, textAlign: 'center' }}>
          <a
            href="/docs/sd-methodology.md"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: typography.fontSizeXs,
              color: colors.blue600,
              textDecoration: 'none',
            }}
          >
            Learn more about System Dynamics methodology →
          </a>
        </div>
      </div>
    </div>
  )
}
