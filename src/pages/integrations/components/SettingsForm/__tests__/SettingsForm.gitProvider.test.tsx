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
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import SettingsForm from '../SettingsForm'

// Mutable base credential types the picker offers. EPMCDME-14587: credentialType stays the base type
// ('git'/'jira'/'confluence'); OAuth is chosen via the in-form toggle (isOAuth), not by selecting a type.
const typesState = vi.hoisted(() => ({ available: [] as string[] }))
vi.mock('@/utils/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/settings')>()
  const { CREDENTIAL_UI_MAPPING } = await import('@/utils/settingsUIConfig')
  return {
    ...actual,
    generateDefaultAlias: vi.fn().mockImplementation((input: string) => `gen-${input}`),
    getAvailableCredentialsTypes: vi.fn(() => typesState.available),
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

const oauthFlagState = vi.hoisted(() => ({
  configs: [] as Array<{ id: string; settings: { enabled: boolean } }>,
}))
vi.mock('@/store/appInfo', () => ({
  appInfoStore: {
    api: { BASE_URL: 'https://test' },
    fetchCustomerConfig: vi.fn().mockResolvedValue(null),
    toolFieldDefaults: {},
    toolFieldPlaceholders: {},
    isConfigFetched: true,
    get configs() {
      return oauthFlagState.configs
    },
  },
}))
vi.mock('@/utils/onboarding', () => ({ registerCredentialTypeCallback: vi.fn(() => () => {}) }))
vi.mock('@/hooks/useActiveHelpSegment', () => ({ useActiveHelpSegment: vi.fn() }))
vi.mock('@/components/ProjectSelector', () => ({ default: () => null }))
// Render the footer test actions as markers exposing the credentialType they receive, so the
// create+toggle-on routing (OAuth action vs PAT action) is assertable.
vi.mock('../../TestIntegration', () => ({
  default: ({ credentialType }: { credentialType: string }) => (
    <div data-testid="pat-test" data-credential-type={credentialType} />
  ),
}))
vi.mock('../../OAuthTestAction', () => ({
  default: ({ credentialType }: { credentialType: string }) => (
    <div data-testid="oauth-test" data-credential-type={credentialType} />
  ),
}))
vi.mock('../../SettingFormMessage/SettingFormMessage', () => ({ default: () => null }))

describe('SettingsForm — Git provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    oauthFlagState.configs = []
    typesState.available = ['git']
  })

  const providerOf = (onSubmit: ReturnType<typeof vi.fn>) =>
    (onSubmit.mock.calls[0][0].credential_values as { key: string; value: unknown }[]).find(
      (cv) => cv.key === 'provider'
    )?.value

  const save = async (user: ReturnType<typeof userEvent.setup>) => {
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Save' }))
    })
  }

  const fillNew = async (user: ReturnType<typeof userEvent.setup>, url: string) => {
    await act(async () => {
      await user.type(screen.getByLabelText('Alias'), 'my-git')
      const urlInput = screen.getByLabelText('URL')
      await user.clear(urlInput)
      await user.type(urlInput, url)
      await user.type(screen.getByPlaceholderText('Token name'), 'oauth2')
      await user.type(screen.getByPlaceholderText('Token'), 'tok')
    })
  }

  const renderForm = (props: Record<string, unknown> = {}) => {
    const onSubmit = vi.fn()
    render(
      <SettingsForm
        credentialType="git"
        settingType="user"
        onSubmit={onSubmit}
        onClose={vi.fn()}
        submitText="Save"
        editing={false}
        {...props}
      />
    )
    return onSubmit
  }

  it('sends GitLab for a new integration whose URL does not say github', async () => {
    const user = userEvent.setup()
    const onSubmit = renderForm()
    await fillNew(user, 'https://gitbud.epam.com')
    await save(user)

    expect(providerOf(onSubmit)).toBe('gitlab')
  })

  it('sends GitHub for a new integration whose URL says github', async () => {
    const user = userEvent.setup()
    const onSubmit = renderForm()
    await fillNew(user, 'https://github.com')
    await save(user)

    expect(providerOf(onSubmit)).toBe('github')
  })

  it('keeps a saved provider even when the URL implies the other one', async () => {
    const user = userEvent.setup()
    const onSubmit = renderForm({
      editing: true,
      settingAlias: 'my-git',
      settingId: 's1',
      credentialValues: {
        url: 'https://github.example.com',
        name: 'oauth2',
        token: 't',
        provider: 'gitlab',
      },
    })
    await save(user)

    expect(providerOf(onSubmit)).toBe('gitlab')
  })

  it('saves the provider the URL implies for an integration saved without one', async () => {
    const user = userEvent.setup()
    const onSubmit = renderForm({
      editing: true,
      settingAlias: 'my-git',
      settingId: 's1',
      credentialValues: { url: 'https://github.com', name: 'oauth2', token: 't' },
    })
    await save(user)

    expect(providerOf(onSubmit)).toBe('github')
  })
})
