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

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useNewIntegrationPopup } from '@/hooks/useNewIntegrationPopup'

import NewIntegrationPopup from '../NewIntegrationPopup'

// The real Popup is used on purpose: these tests pin who owns focus when it opens and closes.
vi.mock('@/assets/icons/cross.svg?react', () => ({ default: () => null }))
vi.mock('@/store/userSettings', () => ({ userSettingsStore: { createUserSetting: vi.fn() } }))
vi.mock('@/store/settings', () => ({ settingsStore: { indexSettings: vi.fn() } }))

// SettingsForm dependency mocks (mirrors SettingsForm.oauth.test.tsx).
vi.mock('@/utils/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/settings')>()
  const { CREDENTIAL_UI_MAPPING } = await import('@/utils/settingsUIConfig')
  return {
    ...actual,
    generateDefaultAlias: vi.fn().mockImplementation((input: string) => `gen-${input}`),
    getAvailableCredentialsTypes: vi.fn().mockReturnValue(['jira']),
    getCredentialUIMapping: vi.fn().mockReturnValue(CREDENTIAL_UI_MAPPING),
  }
})
vi.mock('valtio', () => ({
  proxy: (v: unknown) => v,
  snapshot: (v: unknown) => v,
  subscribe: vi.fn(),
  useSnapshot: (store: unknown) => store,
}))
vi.mock('valtio/react', () => ({ useSnapshot: (store: unknown) => store }))
vi.mock('@/store/user', () => ({
  userStore: { user: { id: '1', role: 'admin', projects: [], username: 'test' } },
}))
vi.mock('@/store/appInfo', () => ({
  appInfoStore: {
    api: { BASE_URL: 'https://test' },
    fetchCustomerConfig: vi.fn().mockResolvedValue(null),
    toolFieldDefaults: {},
    toolFieldPlaceholders: {},
    // EPMCDME-14587: the OAuth toggle is gated on the provider's runtime feature flag; enable all
    // three so the popup renders the toggle (the flag gate is unit-tested in SettingsForm.oauth).
    isConfigFetched: true,
    configs: [
      { id: 'features:gitlabOauth', settings: { enabled: true } },
      { id: 'features:jiraOauth', settings: { enabled: true } },
      { id: 'features:confluenceOauth', settings: { enabled: true } },
    ],
  },
}))
vi.mock('@/utils/onboarding', () => ({ registerCredentialTypeCallback: vi.fn(() => () => {}) }))
vi.mock('@/hooks/useActiveHelpSegment', () => ({ useActiveHelpSegment: vi.fn() }))
vi.mock('@/components/ProjectSelector', () => ({ default: () => null }))
vi.mock('../../TestIntegration', () => ({ default: () => null }))
vi.mock('../../OAuthTestAction', () => ({ default: () => null }))
vi.mock('../../SettingFormMessage/SettingFormMessage', () => ({ default: () => null }))

const waitPast100ms = () =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 200)
    })
  })

const Harness = () => {
  const popup = useNewIntegrationPopup()
  return (
    <>
      <button onClick={() => popup.showNewIntegrationPopup('proj-a', 'jira')}>Open popup</button>
      <NewIntegrationPopup
        visible={popup.showNewIntegration}
        onHide={popup.hideNewIntegrationPopup}
        onSuccess={popup.onIntegrationSuccess}
        project={popup.selectedProject}
        credentialType={popup.selectedCredentialType}
        credentialValues={popup.selectedCredentialValues}
      />
    </>
  )
}

describe('NewIntegrationPopup focus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps Close focused, not the Alias input, after the 100ms window', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Open popup' }))
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await waitPast100ms()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    expect(document.activeElement).not.toBe(document.getElementById('settingAlias'))
  })

  it('restores focus to the programmatic opener after Close', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Open popup' })

    await user.click(trigger)
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await user.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })
})
