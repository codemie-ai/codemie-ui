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

import { afterEach, describe, expect, it, vi } from 'vitest'

import { router } from '@/hooks/useVueRouter'
import { resetBrandErrorLog } from '@/utils/brand'

import { chatInterfaceBasicsFlow } from '../chatInterfaceBasics'
import { firstDataSourceFlow } from '../firstDataSource'
import { firstIntegrationFlow } from '../firstIntegration'
import { navigationIntroductionFlow } from '../navigationIntroduction'

vi.mock('@/hooks/useVueRouter', () => ({ router: { push: vi.fn() } }))
vi.mock('@/components/Onboarding/FirstTimeWelcomeContent', () => ({ default: () => null }))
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

const BRAND_NAME = "R&D 'Hub'"

const setBrand = (name?: string) => {
  resetBrandErrorLog()
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = name
    ? { BRAND: { product: { name, shortName: 'RH' }, assets: {} } }
    : undefined
}

const collectTexts = (flow: any): string[] => {
  const texts: string[] = [flow.name, flow.description]
  flow.steps.forEach((step: any) => {
    texts.push(step.title, step.description)
    ;(step.suggestedNextFlows ?? []).forEach((next: any) =>
      texts.push(next.title, next.description)
    )
  })
  return texts.filter((text) => typeof text === 'string')
}

describe('onboarding flows brand name', () => {
  afterEach(() => {
    setBrand(undefined)
  })

  it('uses the plain brand name in step descriptions', () => {
    setBrand(BRAND_NAME)
    const welcome = firstIntegrationFlow.steps.find((s) => s.id === 'welcome') as any
    expect(welcome.description).toContain(BRAND_NAME)
    expect(welcome.description).not.toContain('CodeMie')
  })

  it.each([
    ['firstIntegration', firstIntegrationFlow],
    ['firstDataSource', firstDataSourceFlow],
    ['navigationIntroduction', navigationIntroductionFlow],
  ])('shows no backslash in %s texts, which are plain text and not markdown', (_name, flow) => {
    setBrand(BRAND_NAME)
    collectTexts(flow).forEach((text) => expect(text).not.toContain('\\'))
  })

  it.each([
    ['firstIntegration', firstIntegrationFlow],
    ['firstDataSource', firstDataSourceFlow],
    ['navigationIntroduction', navigationIntroductionFlow],
  ])('shows no CodeMie text in %s when a brand is set', (_name, flow) => {
    setBrand(BRAND_NAME)
    collectTexts(flow).forEach((text) => expect(text).not.toContain('CodeMie'))
  })

  it('keeps CodeMie text when no brand is set', () => {
    setBrand(undefined)
    const welcome = firstIntegrationFlow.steps.find((s) => s.id === 'welcome') as any
    expect(welcome.description).toContain(
      'Integrations give CodeMie secure, encrypted access to external systems'
    )
    expect(collectTexts(navigationIntroductionFlow).join('\n')).toContain('Welcome to CodeMie!')
  })

  it('uses the plain brand name in the chat onboarding prompt', () => {
    setBrand(BRAND_NAME)
    const step = chatInterfaceBasicsFlow.steps.find((s) => s.id === 'start-onboarding-chat') as any
    step.execute()
    expect(vi.mocked(router.push).mock.calls[0][0]).toMatchObject({
      query: { prompt: "What are the simplest usecases I can try with R&D 'Hub'?" },
    })
  })
})
