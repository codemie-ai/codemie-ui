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

import { render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'

import EditAssistantPage from '../EditAssistantPage'

vi.mock('@/components/Sidebar', () => ({ default: () => null }))
vi.mock('../components/AssistantsNavigation', () => ({ default: () => null }))
vi.mock('@/components/Layouts/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('../components/AssistantForm/AssistantForm', () => ({
  default: () => <div data-testid="assistant-form" />,
}))
vi.mock('@/pages/integrations/components/NewIntegrationPopup', () => ({ default: () => null }))
vi.mock('../AssistantActions/components/PublishGateFindingsModal', () => ({ default: () => null }))
vi.mock('../AssistantActions/components/SubmittedForReviewModal', () => ({ default: () => null }))

class Boundary extends React.Component<{ children: React.ReactNode }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  render() {
    return this.state.error ? <div data-testid="caught" /> : this.props.children
  }
}

describe('EditAssistantPage — CodeMinions feature flag', () => {
  const codeminion = { id: 'asst-1', name: 'Minion', type: AssistantType.CODEMINION }

  beforeEach(() => {
    const route = mockRouterState.currentRoute.value as { params: Record<string, string> }
    route.params = { id: 'asst-1' }
    vi.spyOn(assistantsStore, 'getAssistant').mockResolvedValue(codeminion as never)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    appInfoStore.configs = []
    vi.restoreAllMocks()
  })

  const renderPage = () =>
    render(
      <Boundary>
        <EditAssistantPage />
      </Boundary>
    )

  it('throws a 404 for a CodeMinion when the flag is off', async () => {
    appInfoStore.configs = []
    const caught = vi.spyOn(Boundary, 'getDerivedStateFromError')

    renderPage()

    expect(await screen.findByTestId('caught')).toBeInTheDocument()
    expect(caught).toHaveReturnedWith({
      error: expect.objectContaining({ status: 404, message: 'Not Found' }),
    })
  })

  it('opens the edit form for a CodeMinion when the flag is on', async () => {
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
    ] as typeof appInfoStore.configs

    renderPage()

    await waitFor(() => expect(screen.getByTestId('assistant-form')).toBeInTheDocument())
    expect(screen.queryByTestId('caught')).not.toBeInTheDocument()
  })
})
