// Copyright 2026 EPAM Systems, Inc. ("EPAM")
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ModalStep } from '@/types/onboarding'
import { resetBrandErrorLog } from '@/utils/brand'

import FirstTimeWelcomeContent from '../FirstTimeWelcomeContent'
import { OnboardingModal } from '../OnboardingModal'

vi.mock('@/store/onboarding', () => ({
  onboardingStore: { skipFlow: vi.fn(), completeFlow: vi.fn(), startFlow: vi.fn() },
}))
vi.mock('@/store/appInfo', () => ({ appInfoStore: { configs: [] } }))
vi.mock('@/store/assistants', () => ({ assistantsStore: { doesAssistantBySlugExist: vi.fn() } }))
vi.mock('@/hooks/useVueRouter', () => ({ useVueRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: false }) }))
// The popup is a PrimeReact dialog; only its body matters here.
vi.mock('@/components/Popup', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

const setBrand = (brand?: Record<string, unknown>) => {
  resetBrandErrorLog()
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = brand
    ? { BRAND: brand }
    : undefined
}

const step: ModalStep = {
  id: 'welcome',
  actionType: 'Modal',
  title: 'Welcome',
  description: 'Start here',
}

const renderModal = () =>
  render(
    <OnboardingModal
      step={step}
      currentStepNumber={1}
      totalSteps={3}
      isFirstStep
      isLastStep={false}
    />
  )

describe('OnboardingModal brand logo', () => {
  afterEach(() => setBrand())

  it('shows the two bundled logos when no brand is set', () => {
    renderModal()

    const logos = screen.getAllByRole('img', { name: 'CodeMie' })
    expect(logos).toHaveLength(2)
    expect(logos.every((img) => !(img as HTMLImageElement).src.includes('/brand/'))).toBe(true)
  })

  it('shows only the brand logo, not the bundled ones, when a brand has logos', () => {
    setBrand({
      product: { name: 'Acme AI', shortName: 'AC' },
      assets: { logoLight: 'acme-light.svg', logoDark: 'acme-dark.svg' },
    })

    renderModal()

    const logos = screen.getAllByRole('img', { name: 'Acme AI' })
    expect(logos).toHaveLength(1)
    expect((logos[0] as HTMLImageElement).src).toMatch(/\/brand\/acme-(light|dark)\.svg$/)
  })

  it('keeps the bundled logos when a brand has no logo files', () => {
    setBrand({ product: { name: 'Acme AI', shortName: 'AC' }, assets: {} })

    renderModal()

    expect(screen.getAllByRole('img', { name: 'Acme AI' })).toHaveLength(2)
  })
})

describe('FirstTimeWelcomeContent brand name', () => {
  afterEach(() => setBrand())

  it('keeps the original wording of the heading and of the first sentence without a brand', () => {
    const { container } = render(<FirstTimeWelcomeContent />)

    expect(container.textContent).toContain('Welcome to CodeMie!')
    expect(container.textContent).toContain('To start using AI/Run, navigate to Explore Assistants')
  })

  it('uses the brand name in the heading and in the first sentence', () => {
    setBrand({ product: { name: 'Acme AI', shortName: 'AC' }, assets: {} })

    const { container } = render(<FirstTimeWelcomeContent />)

    expect(container.textContent).toContain('Welcome to Acme AI!')
    expect(container.textContent).toContain(
      'To start using Acme AI, navigate to Explore Assistants'
    )
    expect(container.textContent).not.toContain('To start using AI/Run')
  })
})
