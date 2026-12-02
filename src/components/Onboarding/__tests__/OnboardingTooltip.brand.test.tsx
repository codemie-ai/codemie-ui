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

import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { firstIntegrationFlow } from '@/configs/onboarding/firstIntegration'
import { HighlightStep } from '@/types/onboarding'
import { resetBrandErrorLog } from '@/utils/brand'

import { OnboardingTooltip } from '../OnboardingTooltip'

vi.mock('@/store/onboarding', () => ({ onboardingStore: {} }))
vi.mock('@/hooks/useVueRouter', () => ({ router: { push: vi.fn() } }))
vi.mock('@/store/appInfo', () => ({ appInfoStore: {} }))
vi.mock('@/store/user', () => ({ userStore: { user: null } }))
vi.mock('@/store/dataSources', () => ({ dataSourceStore: {} }))
vi.mock('@/utils/enterpriseEdition', () => ({ isEnterpriseEdition: vi.fn(() => false) }))
vi.mock('@/utils/onboarding', () => ({
  findNavLinkByText: vi.fn(() => null),
  findOnboardingElement: vi.fn(() => null),
  setCredentialType: vi.fn(),
  setIndexType: vi.fn(),
}))

const setBrandName = (name?: string) => {
  resetBrandErrorLog()
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = name
    ? { BRAND: { product: { name, shortName: 'AR' }, assets: {} } }
    : undefined
}

describe('OnboardingTooltip brand name', () => {
  afterEach(() => setBrandName())

  it('shows a punctuated brand name as plain text without backslashes', () => {
    setBrandName('Acme AI/Run')
    const step = firstIntegrationFlow.steps.find((s) => s.id === 'welcome') as HighlightStep

    const { container } = render(
      <OnboardingTooltip
        step={step}
        currentStepNumber={1}
        totalSteps={3}
        isFirstStep
        isLastStep={false}
      />
    )

    const description = container.querySelector('#onboarding-description')?.textContent ?? ''
    expect(description).toContain('Acme AI/Run')
    expect(description).not.toContain('\\')
  })
})
