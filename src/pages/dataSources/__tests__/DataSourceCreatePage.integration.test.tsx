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
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { routes } from '@/router'
import { appInfoStore } from '@/store/appInfo'
import { userSettingsStore } from '@/store/userSettings'
import {
  getAutocomplete,
  openAutocompleteDropdown,
  selectAutocompleteOption,
  selectDropdownOption,
} from '@/tests/component-interactions'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { navigateBack } from '@/utils/helpers'
import toaster from '@/utils/toaster'

// fetch is typed as RequestInfo | URL. String() on a Request yields
// '[object Object]', so an .includes() match would silently never fire.
const requestUrl = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

vi.mock('@/utils/helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/helpers')>()),
  navigateBack: vi.fn(),
}))

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const suppressUnhandledRejection = () => {
  const vitestHandlers = process.listeners('unhandledRejection')
  process.removeAllListeners('unhandledRejection')
  process.on('unhandledRejection', () => {})
  return () => {
    process.removeAllListeners('unhandledRejection')
    for (const h of vitestHandlers) {
      process.on('unhandledRejection', h)
    }
  }
}

// FeatureGuard reads appInfoStore.configs to gate the Data Sources route. Enable one of the
// retrieval flags so FeatureGuard renders <DataSourceCreatePage /> instead of throwing a 404.
// isConfigFetched = true also prevents fetchCustomerConfig() from fetching GET:v1/config and
// overwriting configs with [] after the initial render. Applies to every describe block below.
beforeEach(() => {
  appInfoStore.configs = [
    { id: 'features:datasources', settings: { enabled: true } },
  ] as typeof appInfoStore.configs
  appInfoStore.isConfigFetched = true
})

const mockFormInitAPIs = () => {
  mockAPI('GET', 'v1/providers/datasource_schemas', [])
}

const waitForFormReady = async () => {
  await waitFor(
    () => {
      expect(screen.getByText('Datasource Type')).toBeInTheDocument()
    },
    { timeout: 10000 }
  )
}

const selectGoogleDocsType = async (user: ReturnType<typeof userEvent.setup>) => {
  await selectAutocompleteOption('Datasource Type', 'Google', { user })
}

const paste = async (
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  text: string
) => {
  await user.click(field)
  await user.paste(text)
}

const selectConfluenceType = async (user: ReturnType<typeof userEvent.setup>) => {
  await selectAutocompleteOption('Datasource Type', 'Confluence', { user })
}

// Pre-mark the data sources page as visited so AutoPopupManager does not open the
// "Guided Tour Available" first-time popup mid-test: it takes focus, and text entered
// next goes to its Close button. Key format: {userId}_{VISITED_PAGES_KEY}
beforeEach(() => {
  localStorage.setItem('test-user-id_onboarding-visited-pages', JSON.stringify(['datasources']))
})

describe('DataSourceCreatePage - Google Docs Integration', () => {
  let restoreUnhandledRejection: (() => void) | null = null

  beforeEach(() => {
    mockFormInitAPIs()
  })

  afterEach(() => {
    restoreUnhandledRejection?.()
    restoreUnhandledRejection = null
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('shows Google Auth Integration section after selecting Google Docs datasource type', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectGoogleDocsType(user)
    await waitFor(() => {
      expect(screen.getByText('Google Docs Link')).toBeInTheDocument()
    })
  })

  it('shows integration required error when saving Google Docs without selecting an integration', async () => {
    restoreUnhandledRejection = suppressUnhandledRejection()
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectGoogleDocsType(user)

    const nameInput = screen.getByRole('textbox', { name: 'Name' })
    await user.clear(nameInput)
    await paste(user, nameInput, 'My Google Source')

    const descInput = screen.getByRole('textbox', { name: 'Description' })
    await user.clear(descInput)
    await paste(user, descInput, 'A Google Docs datasource')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(
        screen.getByText('Integration is required for this data source type')
      ).toBeInTheDocument()
    })
  })
})

describe('DataSourceCreatePage - Confluence Refresh Button', () => {
  beforeEach(() => {
    mockFormInitAPIs()
    mockAPI('GET', 'v1/settings/user/available', [])
    userSettingsStore.isSettingsIndexed = false
    userSettingsStore.settings = {}
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows no-integrations helper text and Refresh button after selecting Confluence type', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectConfluenceType(user)

    await waitFor(() => {
      expect(
        screen.getByText(/create a user integration, or refresh the list after one is added/i)
      ).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /refresh/i })).toBeInTheDocument()
  })

  it('repopulates the dropdown after clicking Refresh when an integration becomes available', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectConfluenceType(user)

    await waitFor(() => {
      expect(
        screen.getByText(/create a user integration, or refresh the list after one is added/i)
      ).toBeInTheDocument()
    })

    mockAPI('GET', 'v1/settings/user/available', [
      {
        id: 's-1',
        alias: 'My Confluence',
        credential_type: 'confluence',
        setting_type: 'user',
        project_name: null,
        is_global: true,
      },
    ])

    await user.click(screen.getByRole('button', { name: /refresh/i }))

    await waitFor(() => {
      expect(
        screen.getByText(/choose an existing integration, or add a new one and refresh the list/i)
      ).toBeInTheDocument()
    })
  })
})

describe('DataSourceCreatePage — Unsaved Changes Guard', () => {
  beforeEach(() => {
    mockFormInitAPIs()
    mockAPI('GET', 'v1/settings/user/available', [])
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('does not show unsaved-changes popup when navigating away from an untouched form', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/data-sources/create'],
    })
    onTestFinished(() => router.dispose())
    render(<RouterProvider router={router} />)

    await waitForFormReady()

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('')

    // Navigate away without touching any form field
    await act(async () => {
      await router.navigate('/chats')
    })

    // The "Unsaved Changes" popup must NOT have appeared
    expect(screen.queryByRole('heading', { name: 'Unsaved Changes' })).not.toBeInTheDocument()
  })

  it('shows unsaved-changes popup when navigating away after editing the form', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(routes, {
      initialEntries: ['/data-sources/create'],
    })
    onTestFinished(() => router.dispose())
    render(<RouterProvider router={router} />)

    await waitForFormReady()

    // Edit the description field so the form is genuinely dirty
    const descInput = screen.getByRole('textbox', { name: 'Description' })
    await paste(user, descInput, 'user-entered description')

    // Navigate away with a dirty form
    await act(async () => {
      await router.navigate('/chats')
    })

    // The "Unsaved Changes" popup MUST have appeared
    expect(screen.queryByRole('heading', { name: 'Unsaved Changes' })).toBeInTheDocument()
  })
})

describe('DataSourceCreatePage - Datasource Name', () => {
  beforeEach(() => {
    mockFormInitAPIs()
    mockAPI('GET', 'v1/settings/user/available', [])
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('keeps datasource Name empty after selecting Confluence', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('')
    await selectConfluenceType(user)
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(''))
  })
})

const selectXWikiType = async (user: ReturnType<typeof userEvent.setup>) => {
  await selectAutocompleteOption('Datasource Type', 'xWiki', { user })
}

const userWithProject = {
  user_id: 'test-user-id',
  email: 'test@example.com',
  name: 'Test User',
  username: 'testuser',
  is_admin: false,
  is_maintainer: false,
  user_type: 'INTERNAL',
  applications: ['test-project'],
  projects: [{ name: 'test-project', display_name: null, is_project_admin: true }],
}

const mockXWikiCredential = () => {
  mockAPI('GET', 'v1/settings/user/available', [
    {
      id: 'xwiki-setting-1',
      alias: 'my-xwiki',
      credential_type: 'XWIKI',
      project_name: 'test-project',
      is_global: true,
    },
  ])
}

describe('DataSourceCreatePage - xWiki', () => {
  beforeEach(() => {
    mockFormInitAPIs()
    mockXWikiCredential()
    mockAPI('GET', 'v1/user', userWithProject)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('shows Space, Wiki and the xWiki integration selector after selecting the xWiki type', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectXWikiType(user)

    await waitFor(
      () => {
        expect(screen.getByRole('textbox', { name: 'Space' })).toBeInTheDocument()
      },
      { timeout: 5000 }
    )
    expect(screen.getByRole('textbox', { name: 'Wiki (optional)' })).toBeInTheDocument()
    expect(screen.getByText('Integration for xWiki')).toBeInTheDocument()
  })

  it('shows the space required error when saving without a space', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectXWikiType(user)

    const descInput = screen.getByRole('textbox', { name: 'Description' })
    await user.clear(descInput)
    await paste(user, descInput, 'An xWiki datasource')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(
      () => {
        expect(screen.getByText('Space is required')).toBeInTheDocument()
      },
      { timeout: 5000 }
    )
  })
  it('posts space and wiki to the xwiki knowledge base endpoint', async () => {
    mockAPI('POST', 'v1/index/health', { implemented: false })
    mockAPI('POST', 'v1/index/knowledge_base/xwiki', { id: 'ds-xwiki-1' })

    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectXWikiType(user)

    await waitFor(() => {
      expect(screen.getByText('test-project')).toBeInTheDocument()
    })

    const nameInput = screen.getByRole('textbox', { name: 'Name' })
    await user.clear(nameInput)
    await paste(user, nameInput, 'my-xwiki-source')

    const descInput = screen.getByRole('textbox', { name: 'Description' })
    await user.clear(descInput)
    await paste(user, descInput, 'An xWiki datasource')

    await paste(user, screen.getByRole('textbox', { name: 'Space' }), 'KB')
    await paste(user, screen.getByRole('textbox', { name: 'Wiki (optional)' }), 'xwiki')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(
      () => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/index/knowledge_base/xwiki'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"space":"KB"'),
          })
        )
      },
      { timeout: 5000 }
    )

    const xwikiPost = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([url, init]) =>
          requestUrl(url).includes('v1/index/knowledge_base/xwiki') &&
          (init as RequestInit)?.method === 'POST'
      )
    const body = JSON.parse((xwikiPost![1] as RequestInit).body as string)
    expect(body).toMatchObject({
      name: 'my-xwiki-source',
      description: 'An xWiki datasource',
      space: 'KB',
      wiki: 'xwiki',
      setting_id: 'xwiki-setting-1',
    })
  })
  // shouldShowScheduling is a denylist (blockedReindexingIndexTypes) plus an
  // INDEX_TYPES membership test, so adding XWIKI enabled the cron field
  // implicitly. This pins that down.
  it('shows the schedule field for xWiki and sends the selected cron expression', async () => {
    mockAPI('POST', 'v1/index/health', { implemented: false })
    mockAPI('POST', 'v1/index/knowledge_base/xwiki', { id: 'ds-xwiki-2' })

    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectXWikiType(user)

    await waitFor(() => {
      expect(screen.getByText('test-project')).toBeInTheDocument()
    })
    expect(screen.getByText('Expression')).toBeInTheDocument()

    const nameInput = screen.getByRole('textbox', { name: 'Name' })
    await user.clear(nameInput)
    await paste(user, nameInput, 'scheduled-xwiki')

    const descInput = screen.getByRole('textbox', { name: 'Description' })
    await user.clear(descInput)
    await paste(user, descInput, 'A scheduled xWiki datasource')

    await paste(user, screen.getByRole('textbox', { name: 'Space' }), 'KB')

    await selectDropdownOption('Expression', 'Daily at midnight', { user })

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(
      () => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/index/knowledge_base/xwiki'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"cron_expression":"0 0 * * *"'),
          })
        )
      },
      { timeout: 5000 }
    )
  })

  // shouldShowScheduling must handle provider datasources whose indexType is a UUID
  // (the value DataSourceTypeSelector sets when the user picks a registered provider).
  // Using id='provider' would pass the old Object.values(INDEX_TYPES).includes() guard
  // accidentally — this test uses a real UUID to pin the correct code path.
  it('shows the schedule field for provider datasources', async () => {
    mockAPI('GET', 'v1/providers/datasource_schemas', [
      {
        id: 'b81dd4d5-81c3-4288-9e98-d5111ad14533',
        provider_name: 'test_provider',
        name: 'test_provider',
        base_schema: { description: '', parameters: [] },
        create_schema: { description: '', parameters: [] },
      },
    ])

    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()

    await selectAutocompleteOption('Datasource Type', 'Test Provider', { user }) // humanize('test_provider')

    await waitFor(
      () => {
        expect(screen.getByText('Expression')).toBeInTheDocument()
      },
      { timeout: 5000 }
    )
  })

  it('marks the xWiki option with a NEW badge in the type selector', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()

    const selector = await getAutocomplete('Datasource Type')
    await openAutocompleteDropdown(selector, user)

    const option = await screen.findByText('xWiki')
    expect(option.parentElement).toHaveTextContent('NEW')
  })

  it('does not mark X-ray, SharePoint, SVN, or Azure DevOps Work Item with a NEW badge', async () => {
    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()

    const selector = await getAutocomplete('Datasource Type')
    await openAutocompleteDropdown(selector, user)

    const options = await Promise.all(
      ['X-ray', 'SharePoint', 'SVN', 'Azure Devops Work Item'].map((label) =>
        screen.findByText(label)
      )
    )
    options.forEach((option) => expect(option.parentElement).not.toHaveTextContent('NEW'))
  })

  it('omits the wiki key entirely when the Wiki field is left empty', async () => {
    mockAPI('POST', 'v1/index/health', { implemented: false })
    mockAPI('POST', 'v1/index/knowledge_base/xwiki', { id: 'ds-xwiki-3' })

    const user = userEvent.setup()
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectXWikiType(user)

    await waitFor(() => {
      expect(screen.getByText('test-project')).toBeInTheDocument()
    })

    const nameInput = screen.getByRole('textbox', { name: 'Name' })
    await user.clear(nameInput)
    await paste(user, nameInput, 'blank-wiki-source')

    const descInput = screen.getByRole('textbox', { name: 'Description' })
    await user.clear(descInput)
    await paste(user, descInput, 'An xWiki datasource with no wiki set')

    await paste(user, screen.getByRole('textbox', { name: 'Space' }), 'KB')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(
      () => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/index/knowledge_base/xwiki'),
          expect.objectContaining({ method: 'POST' })
        )
      },
      { timeout: 5000 }
    )

    const createCall = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([url, init]) =>
          requestUrl(url).includes('v1/index/knowledge_base/xwiki') &&
          (init as RequestInit)?.method === 'POST'
      )
    const body = JSON.parse((createCall![1] as RequestInit).body as string)
    expect(body).not.toHaveProperty('wiki')
    expect(body.space).toBe('KB')

    // The health check must agree with the create request: a blank wiki is
    // omitted there too, never sent as an empty string.
    const healthCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => requestUrl(url).includes('v1/index/health'))
    const healthBody = JSON.parse((healthCall![1] as RequestInit).body as string)
    expect(healthBody).not.toHaveProperty('wiki')
  })
})

describe('DataSourceCreatePage - File datasource mp4 rejection', () => {
  const MP4_MESSAGE =
    'Unsupported file type: clip.mp4. Files with extension .mp4 cannot be indexed and were not added.'

  beforeEach(() => {
    mockFormInitAPIs()
    mockAPI('GET', 'v1/user', userWithProject)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  const openFileForm = async (user: ReturnType<typeof userEvent.setup>) => {
    renderPage('/data-sources/create')
    await waitForFormReady()
    await selectAutocompleteOption('Datasource Type', 'File', { user })
    await waitFor(() => {
      expect(screen.getByLabelText('Select files to upload')).toBeInTheDocument()
    })
  }

  it('shows a toast and adds no file chip when an mp4 is selected', async () => {
    const user = userEvent.setup({ applyAccept: false })
    await openFileForm(user)

    await user.upload(
      screen.getByLabelText('Select files to upload'),
      new File(['x'], 'clip.mp4', { type: 'video/mp4' })
    )

    expect(toaster.error).toHaveBeenCalledWith(MP4_MESSAGE)
    expect(screen.queryByText('clip.mp4')).not.toBeInTheDocument()
  })

  it('shows the backend 422 message and keeps the form open', async () => {
    const msg = 'Unsupported file type: server.mp4. Files with extension .mp4 cannot be indexed.'
    mockAPI('POST', 'v1/index/health', { implemented: false })
    mockAPI(
      'POST',
      'v1/index/knowledge_base/file',
      { error: { message: 'Validation failed', details: [{ msg }] } },
      422
    )

    const user = userEvent.setup({ applyAccept: false })
    await openFileForm(user)

    await waitFor(() => {
      expect(screen.getByText('test-project')).toBeInTheDocument()
    })
    await paste(user, screen.getByRole('textbox', { name: 'Name' }), 'my-files')
    await paste(user, screen.getByRole('textbox', { name: 'Description' }), 'A file datasource')
    await user.upload(
      screen.getByLabelText('Select files to upload'),
      new File(['x'], 'doc.pdf', { type: 'application/pdf' })
    )
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toaster.error).toHaveBeenCalledWith(msg))
    expect(navigateBack).not.toHaveBeenCalled()
    expect(screen.getByText('Datasource Type')).toBeInTheDocument()
    expect(screen.getByLabelText('Select files to upload')).toBeInTheDocument()
  })
})
