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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { UnsavedChangesProvider } from '@/hooks/useUnsavedChangesWarning'
import { dataSourceStore } from '@/store/dataSources'
import { OAuthStatus } from '@/types/entity/dataSource'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

import DataSourceEditPage from '../DataSourceEditPage'

vi.mock('@/utils/helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/helpers')>()),
  navigateBack: vi.fn(),
}))

vi.mock('../components/DataSourceForm/hooks/useSharePointOAuth', () => ({
  useSharePointOAuth: ({ setValue }: { setValue: (name: string, value: string) => void }) => ({
    oauthStatus: OAuthStatus.SUCCESS,
    oauthUsername: '',
    oauthError: '',
    deviceCode: null,
    handleSignIn: async () => setValue('sharepointAccessToken', 'fresh-token'),
    stopPolling: vi.fn(),
    onAuthMethodChange: vi.fn(),
    initForEditMode: vi.fn(),
  }),
}))

const renderPage = () =>
  render(
    <UnsavedChangesProvider>
      <DataSourceEditPage />
    </UnsavedChangesProvider>
  )

const SITE_URL = 'https://contoso.sharepoint.com/sites/a'
const NEW_SITE_URL = 'https://contoso.sharepoint.com/sites/b'
const CONNECTION_ERROR = 'The request could not be completed. Check your connection and try again.'

const makeDetails = (overrides: Record<string, unknown> = {}) => ({
  id: 'ds-1',
  repo_name: 'sp-source',
  project_name: 'demo',
  description: 'SharePoint source',
  index_type: 'knowledge_base_sharepoint',
  project_space_visible: true,
  is_fetching: true,
  is_queued: false,
  completed: false,
  error: false,
  text: '',
  setting_id: '',
  guardrail_assignments: [],
  sharepoint: {
    site_url: SITE_URL,
    include_pages: true,
    include_documents: true,
    include_lists: true,
    auth_type: 'oauth_custom',
    oauth_client_id: '11111111-1111-1111-1111-111111111111',
    oauth_tenant_id: '22222222-2222-2222-2222-222222222222',
    files_filter: '',
  },
  ...overrides,
})

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const typeNewSiteUrl = async (user: ReturnType<typeof userEvent.setup>) => {
  const input = await screen.findByLabelText('SharePoint Site URL')
  // The form fills the loaded values in an effect after the field first renders.
  await waitFor(() => expect(input).toHaveValue(SITE_URL), { timeout: 5000 })
  await user.clear(input)
  await user.type(input, NEW_SITE_URL)
  return input
}

describe('DataSourceEditPage - SharePoint failed save', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRouterState.currentRoute.value.params = { id: 'ds-1' }
    vi.spyOn(dataSourceStore, 'healthCheckDatasource').mockResolvedValue({ implemented: false })
  })

  it('keeps typed values and the token after a failed save and offers Save & Reindex', async () => {
    const user = userEvent.setup()
    const getDetails = vi
      .spyOn(dataSourceStore, 'getIndexDetails')
      .mockResolvedValueOnce(makeDetails() as any)
      .mockResolvedValue(makeDetails({ is_fetching: false, error: true, text: 'bad site' }) as any)
    const put = vi
      .spyOn(api, 'put')
      .mockRejectedValue(jsonResponse({ details: 'Site not found' }, 422))

    renderPage()
    const input = await typeNewSiteUrl(user)
    expect(screen.queryByText('Save & Reindex')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Re-authenticate' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1].access_token).toBe('fresh-token')

    expect(await screen.findByText('Save & Reindex')).toBeInTheDocument()
    expect(getDetails).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('SharePoint Site URL')).toBe(input)
    expect(input).toHaveValue(NEW_SITE_URL)

    // The token is still in the form: a second save needs no new sign-in
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
    expect(put.mock.calls[1][1].access_token).toBe('fresh-token')
  })

  it('shows one info toast and no error toast on a successful recovery save', async () => {
    const user = userEvent.setup()
    vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(makeDetails() as any)
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue(
        jsonResponse({ message: 'Saved. Fetching restarted with the updated details.' })
      )

    renderPage()
    await typeNewSiteUrl(user)
    await user.click(screen.getByRole('button', { name: 'Re-authenticate' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][0]).toContain('full_reindex=false')
    await waitFor(() => expect(toaster.info).toHaveBeenCalledTimes(1))
    expect(toaster.info).toHaveBeenCalledWith('Saved. Fetching restarted with the updated details.')
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('shows the error and keeps typed values when the save loses its connection', async () => {
    const user = userEvent.setup()
    vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(makeDetails() as any)
    const put = vi.spyOn(api, 'put').mockRejectedValue(new TypeError('Failed to fetch'))

    renderPage()
    const input = await typeNewSiteUrl(user)
    await user.click(screen.getByRole('button', { name: 'Re-authenticate' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(toaster.error).toHaveBeenCalledTimes(1))
    expect(toaster.error).toHaveBeenCalledWith(CONNECTION_ERROR)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled())
    expect(input).toHaveValue(NEW_SITE_URL)
  })

  it('shows the error and sends no save when the connection is down before it', async () => {
    const user = userEvent.setup()
    vi.mocked(dataSourceStore.healthCheckDatasource).mockRestore()
    vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(makeDetails() as any)
    vi.spyOn(api, 'post').mockRejectedValue(new TypeError('Failed to fetch'))
    const put = vi.spyOn(api, 'put').mockResolvedValue(jsonResponse({ message: 'ok' }))

    renderPage()
    const input = await typeNewSiteUrl(user)
    await user.click(screen.getByRole('button', { name: 'Re-authenticate' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toaster.error).toHaveBeenCalledTimes(1))
    expect(toaster.error).toHaveBeenCalledWith(CONNECTION_ERROR)
    expect(put).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled())
    expect(input).toHaveValue(NEW_SITE_URL)
  })

  it('does not re-read details after a failed save of a non-SharePoint datasource', async () => {
    const user = userEvent.setup()
    const getDetails = vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(
      makeDetails({
        index_type: 'knowledge_base_confluence',
        is_fetching: false,
        completed: true,
        sharepoint: undefined,
        confluence: { cql: 'space = A' },
        setting_id: 'setting-1',
      }) as any
    )
    const put = vi.spyOn(api, 'put').mockRejectedValue(jsonResponse({ details: 'nope' }, 422))

    renderPage()
    await screen.findByDisplayValue('space = A')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled())
    expect(getDetails).toHaveBeenCalledTimes(1)
  })

  describe('recovery sign-in requirement', () => {
    const SIGN_IN_ERROR = 'Please sign in with Microsoft before saving'

    it('blocks Save and shows the sign-in error when a fetch-relevant field changes without re-authenticating', async () => {
      const user = userEvent.setup()
      vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(makeDetails() as any)
      const put = vi.spyOn(api, 'put').mockResolvedValue(jsonResponse({ message: 'ok' }))

      renderPage()
      await typeNewSiteUrl(user)
      await user.click(screen.getByRole('button', { name: 'Save' }))

      expect(await screen.findByText(SIGN_IN_ERROR)).toBeInTheDocument()
      expect(put).not.toHaveBeenCalled()
    })

    it('saves a description-only change of a fetching datasource without a sign-in', async () => {
      const user = userEvent.setup()
      vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(makeDetails() as any)
      const put = vi.spyOn(api, 'put').mockResolvedValue(jsonResponse({ message: 'ok' }))

      renderPage()
      const description = await screen.findByLabelText('Description')
      await user.type(description, ' more')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
      expect(screen.queryByText(SIGN_IN_ERROR)).not.toBeInTheDocument()
    })

    it('requires a fresh sign-in again when the re-read after a failed save reports fetching', async () => {
      const user = userEvent.setup()
      const getDetails = vi
        .spyOn(dataSourceStore, 'getIndexDetails')
        .mockResolvedValueOnce(makeDetails({ is_fetching: false, error: true, text: 'bad' }) as any)
        .mockResolvedValue(makeDetails({ is_fetching: true }) as any)
      const put = vi
        .spyOn(api, 'put')
        .mockRejectedValue(jsonResponse({ details: 'Site not found' }, 422))

      renderPage()
      await typeNewSiteUrl(user)
      await user.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(getDetails).toHaveBeenCalledTimes(2))

      // The token was never provided; the refreshed flag now demands one
      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(await screen.findByText(SIGN_IN_ERROR)).toBeInTheDocument()
      expect(put).toHaveBeenCalledTimes(1)
    })
  })
})

describe('DataSourceEditPage - stored mp4 in a File datasource', () => {
  const MP4_MESSAGE =
    'Unsupported file type: old.mp4. Files with extension .mp4 cannot be indexed. Remove them and try again.'

  beforeEach(() => {
    vi.clearAllMocks()
    mockRouterState.currentRoute.value.params = { id: 'ds-1' }
    vi.spyOn(dataSourceStore, 'healthCheckDatasource').mockResolvedValue({ implemented: false })
    vi.spyOn(dataSourceStore, 'getIndexDetails').mockResolvedValue(
      makeDetails({
        index_type: 'knowledge_base_file',
        is_fetching: false,
        completed: true,
        sharepoint: undefined,
        uploaded_files: ['old.mp4', 'keep.pdf'],
      }) as any
    )
  })

  it('blocks the save with the unsupported-type message until the stored mp4 is removed', async () => {
    const user = userEvent.setup()
    const put = vi
      .spyOn(dataSourceStore, 'updateKBIndexFiles')
      .mockResolvedValue({ message: 'ok' } as any)

    renderPage()
    await screen.findByText('old.mp4')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText(MP4_MESSAGE)).toBeInTheDocument()
    expect(put).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete uploaded file old.mp4' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(MP4_MESSAGE)).not.toBeInTheDocument()
  })
})
