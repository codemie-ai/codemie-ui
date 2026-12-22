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

import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

vi.mock('@/utils/featureFlags', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/utils/featureFlags')>()
  return { ...original, isMarketplaceManagementEnabled: vi.fn(() => false) }
})

// App-level chrome has dedicated tests; Popup and PageLayout stay real here on purpose.
vi.mock('@/components/Navigation/Navigation', () => ({ default: () => null }))
vi.mock('@/components/appLevel/AutoPopupManager', () => ({ default: () => null }))
vi.mock('@/components/FloatingKataWindow', () => ({ default: () => null }))
vi.mock('@/components/HelpLauncher', () => ({ HelpPanel: () => null }))

const sleep = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms)
    })
  })

const getDialog = () => screen.getByRole('dialog')
const getBack = () => screen.getByRole('button', { name: 'Back' })

describe('NewAssistantPage - focus around the auto-open Generate Assistant modal', () => {
  let user: ReturnType<typeof userEvent.setup>

  const openPage = async () => {
    renderPage('/assistants/new')
    await waitFor(() => expect(screen.getByText('Create Assistant')).toBeInTheDocument(), {
      timeout: 15000,
    })
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument(), {
      timeout: 15000,
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(getDialog()).getByRole('button', { name: 'Close' })
      )
    })
  }

  const expectBackFocusedAfterClose = async () => {
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(document.activeElement).toBe(getBack()))
  }

  beforeEach(() => {
    user = userEvent.setup()
    mockRouterState.currentRoute.value = {
      path: '/assistants/new',
      name: 'new-assistant',
      params: {},
      query: {},
      hash: '',
    }
    appInfoStore.llmModels = []
    localStorage.removeItem('codemie-new-asst-ai-popup')
    localStorage.setItem('test-user-id_onboarding-visited-pages', JSON.stringify(['assistants']))
    mockAPI('GET', 'v1/assistants/tools', [])
    mockAPI('GET', 'v1/codeminions/public-host-groups', [])
  })

  it('focuses Close on mount and keeps it past the 100ms window', async () => {
    await openPage()
    await sleep(150)

    const close = within(getDialog()).getByRole('button', { name: 'Close' })
    expect(document.activeElement).toBe(close)
    expect(document.activeElement).not.toBe(
      within(getDialog()).getByRole('textbox', { name: /What should your assistant do/i })
    )
  })

  it('returns focus to Back when closed with the Close button', async () => {
    await openPage()

    await user.click(within(getDialog()).getByRole('button', { name: 'Close' }))

    await expectBackFocusedAfterClose()
  })

  it('returns focus to Back when closed with Escape', async () => {
    await openPage()

    await user.keyboard('{Escape}')

    await expectBackFocusedAfterClose()
  })

  it('returns focus to Back after a successful generate', async () => {
    mockAPI('POST', 'v1/assistants/generate', {
      name: 'Smart Bot',
      description: 'I help with tasks',
      system_prompt: 'You are a smart assistant',
      conversation_starters: [],
      toolkits: [],
      categories: [],
    })
    await openPage()

    await user.type(
      within(getDialog()).getByRole('textbox', { name: /What should your assistant do/i }),
      'A project management assistant'
    )
    await user.click(within(getDialog()).getByRole('button', { name: 'Generate with AI' }))

    await expectBackFocusedAfterClose()
  })

  it('returns focus to the "Generate with AI" button, not Back, when reopened from it', async () => {
    await openPage()
    await user.click(within(getDialog()).getByRole('button', { name: 'Close' }))
    await expectBackFocusedAfterClose()

    const trigger = document.querySelector<HTMLElement>(
      '[data-onboarding="assistant-generate-ai-btn"]'
    ) as HTMLElement
    trigger.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(getDialog()).getByRole('button', { name: 'Close' })
      )
    })
    await user.click(within(getDialog()).getByRole('button', { name: 'Close' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    await sleep(200)
    expect(document.activeElement).toBe(trigger)
  })
})
