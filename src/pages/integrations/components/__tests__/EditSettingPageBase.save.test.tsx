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
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import toaster from '@/utils/toaster'

import EditSettingPageBase, { EditableSetting } from '../EditSettingPageBase'

import type { ReactNode } from 'react'

// Mirrors the mocking strategy already used by SettingsForm.autoFill.test.tsx so the real
// SettingsForm (and therefore the real convertCredsToKeyValue save path) renders for the
// webhook credential type without pulling in unrelated store wiring.
vi.mock('@/utils/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/settings')>()
  const { CREDENTIAL_UI_MAPPING } = await import('@/utils/settingsUIConfig')
  return {
    ...actual,
    generateDefaultAlias: vi.fn().mockImplementation((input: string) => `gen-${input}`),
    getAvailableCredentialsTypes: vi.fn().mockReturnValue(['webhook']),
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
    configs: [],
    toolFieldDefaults: {},
  },
}))
vi.mock('@/utils/onboarding', () => ({ registerCredentialTypeCallback: vi.fn(() => () => {}) }))
vi.mock('@/hooks/useActiveHelpSegment', () => ({ useActiveHelpSegment: vi.fn() }))
vi.mock('@/components/ProjectSelector', () => ({ default: () => null }))
vi.mock('../TestIntegration', () => ({ default: () => null }))
vi.mock('../SettingsForm/GoogleOAuthField', () => ({ default: () => null }))
vi.mock('../SettingFormMessage/SettingFormMessage', () => ({ default: () => null }))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({
    currentRoute: {
      value: {
        query: { project_name: 'proj', credential_type: 'webhook', alias: 'webhook-1' },
      },
    },
  }),
}))

vi.mock('@/utils/helpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/helpers')>()
  return {
    ...actual,
    navigateBack: vi.fn(),
  }
})

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn() },
}))

vi.mock('@/components/Sidebar', () => ({ default: () => null }))
vi.mock('@/components/Layouts/Layout', () => ({
  default: ({ children, rightContent }: { children?: ReactNode; rightContent?: ReactNode }) => (
    <div>
      {rightContent}
      {children}
    </div>
  ),
}))

const savedSetting: EditableSetting = {
  id: 'setting-1',
  project_name: 'proj',
  alias: 'webhook-1',
  credential_type: 'webhook',
  credential_key: 'webhook',
  credential_values: [
    { key: 'webhook_id', value: 'hook-1' },
    { key: 'github_json_path_filter', value: '$.pull_request.draft' },
  ],
}

const baseProps = {
  title: 'Edit webhook',
  sidebarTitle: 'Webhooks',
  sidebarDescription: 'Manage webhooks',
  backRoute: '/integrations',
  successMessage: 'Saved',
  settingType: 'user' as const,
  fetchSetting: vi.fn().mockResolvedValue(savedSetting),
}

describe('EditSettingPageBase — save round-trip and 422 error surfacing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    baseProps.fetchSetting.mockResolvedValue(savedSetting)
  })

  it('serializes github_json_path_filter through convertCredsToKeyValue when saving', async () => {
    const user = userEvent.setup()
    const updateSetting = vi.fn().mockResolvedValue({})

    render(<EditSettingPageBase {...baseProps} updateSetting={updateSetting} />)

    await screen.findByRole('button', { name: /save/i })
    await user.click(screen.getByRole('button', { name: /save/i }))

    await waitFor(() => expect(updateSetting).toHaveBeenCalledTimes(1))

    const [, values] = updateSetting.mock.calls[0]
    expect(values.credential_values).toEqual(
      expect.arrayContaining([{ key: 'github_json_path_filter', value: '$.pull_request.draft' }])
    )
  })

  it('surfaces a 422 save error (message + details) via the toaster', async () => {
    const user = userEvent.setup()
    const updateSetting = vi.fn().mockRejectedValue({
      parsedError: {
        message: 'Invalid webhook settings',
        details: 'github_json_path_filter: invalid jsonpath-ng expression',
      },
    })

    render(<EditSettingPageBase {...baseProps} updateSetting={updateSetting} />)

    await screen.findByRole('button', { name: /save/i })
    await user.click(screen.getByRole('button', { name: /save/i }))

    await waitFor(() =>
      expect(toaster.error).toHaveBeenCalledWith(
        'Invalid webhook settings<br>github_json_path_filter: invalid jsonpath-ng expression'
      )
    )
  })
})
