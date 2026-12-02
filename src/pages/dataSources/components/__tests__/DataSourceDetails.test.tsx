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

import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { ABSENT_VALUE_MARKER } from '@/constants'
import { INDEX_TYPES, SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { dataSourceStore } from '@/store/dataSources'
import { userStore } from '@/store/user'
import { DataSourceDetailsResponse } from '@/types/entity/dataSource'

import DataSourceDetails from '../DataSourceDetails'

vi.mock('@/hooks/useProjectDisplayNames', () => ({
  useProjectDisplayNames: () => new Map([['my-project', 'My Display Name']]),
}))

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({ push: pushMock }),
}))

vi.mock('valtio', () => ({
  proxy: (obj: unknown) => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
}))

vi.mock('@/store/dataSources', () => ({
  dataSourceStore: {
    reindexProviderIndex: vi.fn(),
    updateKBIndex: vi.fn(),
    reIndexKBIndex: vi.fn(),
    updateApplicationIndex: vi.fn(),
    reindexMarketplace: vi.fn(),
    getProviderIndexSchemas: vi.fn(),
    indexProviderSchemas: [],
  },
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: { findLLMLabel: () => null, findEmbeddingLabel: () => null },
}))

vi.mock('@/components/guardrails/GuardrailAssignmentsDetails/GuardrailAssignmentsDetails', () => ({
  default: () => null,
}))

vi.mock('@/components/TabsMenu/TabsMenu', () => ({ default: () => null }))

vi.mock('../DataSourceDetails/DetaSourceDetailsProvider', () => ({ default: () => null }))

vi.mock('../DataSourceDeleteModal', () => ({ default: () => null }))

vi.mock('../SharePointReindexAuthPopup', () => ({
  default: ({ onSuccess }: { onSuccess: (token: string) => void }) => (
    <button onClick={() => onSuccess('token-123')}>SP Reauth Success</button>
  ),
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: vi.fn().mockReturnValue([true, true]),
}))

vi.mock('@/pages/dataSources/components/DataSourceTypeIcon', () => ({ default: () => null }))

vi.mock('@/assets/icons/copy.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/delete.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/edit.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/info.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/reindex.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/shared-no.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/shared-yes.svg?react', () => ({ default: () => null }))

const dataSource: DataSourceDetailsResponse = {
  id: 'ds1',
  name: 'Test DS',
  date: '2024-01-01',
  update_date: '2024-01-01',
  project_name: 'my-project',
  description: '',
  repo_name: '',
  index_type: 'git',
  prompt: null,
  embeddings_model: '',
  summarization_model: '',
  current_state: 0,
  complete_state: 100,
  current__chunks_state: 0,
  processed_files: [],
  uploaded_files: [],
  error: false,
  completed: true,
  text: '',
  full_name: '',
  created_by: { id: '1', name: 'User', username: 'user', email: '' },
  project_space_visible: false,
  docs_generation: false,
  branch: '',
  link: '',
  files_filter: '',
  google_doc_link: '',
  user_abilities: [],
  confluence: null,
  jira: null,
  xray: null,
  azure_devops_wiki: null,
  azure_devops_work_item: null,
  is_fetching: false,
  is_queued: false,
  setting_id: '',
  tokens_usage: { input_tokens: 0, output_tokens: 0, money_spent: 0 },
  processing_info: { unique_extensions: [] },
  provider_fields: null,
  guardrail_assignments: [],
}

describe('DataSourceDetails — project name display', () => {
  it('renders project technical name', () => {
    const { getByText } = render(<DataSourceDetails dataSource={dataSource} />)
    expect(getByText('my-project')).toBeInTheDocument()
  })

  it('shows the display name as a react-tooltip hint on the project name', () => {
    const { getByText } = render(<DataSourceDetails dataSource={dataSource} />)
    const projectValue = getByText('my-project')
    expect(projectValue.getAttribute('data-tooltip-id')).toBe('react-tooltip')
    expect(projectValue.getAttribute('data-tooltip-content')).toBe('My Display Name')
  })
})

describe('DataSourceDetails — provider data source type display', () => {
  const PROVIDER_ID = 'test-provider-uuid'
  const providerDataSource: DataSourceDetailsResponse = {
    ...dataSource,
    index_type: 'provider',
    provider_fields: { provider_id: PROVIDER_ID, base_params: {}, create_params: {} },
  }

  beforeEach(() => {
    ;(dataSourceStore as any).indexProviderSchemas = [
      {
        id: PROVIDER_ID,
        provider_name: 'CodeAnalysisServiceProvider',
        name: 'CodeAnalysisServiceProvider - CodeAnalysisToolkit',
        base_schema: { parameters: [] },
        create_schema: { parameters: [] },
      },
    ]
  })

  afterEach(() => {
    ;(dataSourceStore as any).indexProviderSchemas = []
  })

  it('shows the specific provider_name resolved from indexProviderSchemas', () => {
    const { getByText, queryByText } = render(<DataSourceDetails dataSource={providerDataSource} />)
    expect(getByText('CodeAnalysisServiceProvider')).toBeInTheDocument()
    expect(queryByText('Provider')).not.toBeInTheDocument()
  })

  it('falls back to humanized index type when provider_id has no matching schema', () => {
    const { getByText } = render(
      <DataSourceDetails
        dataSource={{ ...providerDataSource, provider_fields: { provider_id: 'unknown-id' } }}
      />
    )
    expect(getByText('Provider')).toBeInTheDocument()
  })

  it('falls back to humanized index type when provider_fields is absent', () => {
    const { getByText } = render(
      <DataSourceDetails dataSource={{ ...providerDataSource, provider_fields: null }} />
    )
    expect(getByText('Provider')).toBeInTheDocument()
  })
})

describe('DataSourceDetails — xWiki properties', () => {
  const xwikiDataSource: DataSourceDetailsResponse = {
    ...dataSource,
    index_type: 'knowledge_base_xwiki',
    xwiki: { space: 'KB', wiki: 'xwiki' },
  }

  it('renders the space and wiki rows', () => {
    const { getByText } = render(<DataSourceDetails dataSource={xwikiDataSource} />)
    expect(getByText('Space:')).toBeInTheDocument()
    expect(getByText('KB')).toBeInTheDocument()
    expect(getByText('Wiki:')).toBeInTheDocument()
  })

  it('falls back to the default wiki name when none is stored', () => {
    const { getByText } = render(
      <DataSourceDetails dataSource={{ ...xwikiDataSource, xwiki: { space: 'KB' } }} />
    )
    expect(getByText('xwiki')).toBeInTheDocument()
  })
})

describe('DataSourceDetails — SharePoint auth method', () => {
  it('shows Integration for integration-auth data sources', () => {
    const { getByText } = render(
      <DataSourceDetails
        dataSource={
          {
            ...dataSource,
            index_type: 'knowledge_base_sharepoint',
            sharepoint: { site_url: 'https://x', auth_type: 'integration' },
          } as unknown as DataSourceDetailsResponse
        }
      />
    )
    expect(getByText('Auth Method:')).toBeInTheDocument()
    expect(getByText('Integration')).toBeInTheDocument()
  })
})

describe('DataSourceDetails — money spent state markers', () => {
  it('renders the settled figure with no marker when neither flag is set', () => {
    const { getByText, queryByText } = render(<DataSourceDetails dataSource={dataSource} />)
    expect(getByText('$0.0000')).toBeInTheDocument()
    expect(queryByText(/awaiting final cost/)).not.toBeInTheDocument()
    expect(queryByText(/final cost unavailable/)).not.toBeInTheDocument()
  })

  it('marks a pending figure as awaiting final cost', () => {
    const pendingDataSource = {
      ...dataSource,
      tokens_usage: {
        input_tokens: 0,
        output_tokens: 0,
        money_spent: 0.5,
        money_spent_pending: true,
      },
    }
    const { getByText, queryByText } = render(<DataSourceDetails dataSource={pendingDataSource} />)
    expect(getByText(`${ABSENT_VALUE_MARKER} (awaiting final cost)`)).toBeInTheDocument()
    expect(queryByText(/0\.5000/)).not.toBeInTheDocument()
    expect(queryByText(/final cost unavailable/)).not.toBeInTheDocument()
  })

  it('marks an unavailable figure as final cost unavailable, distinct from pending', () => {
    const unavailableDataSource = {
      ...dataSource,
      tokens_usage: {
        input_tokens: 0,
        output_tokens: 0,
        money_spent: 0.5,
        money_spent_unavailable: true,
      },
    }
    const { getByText, queryByText } = render(
      <DataSourceDetails dataSource={unavailableDataSource} />
    )
    expect(getByText(`${ABSENT_VALUE_MARKER} (final cost unavailable)`)).toBeInTheDocument()
    expect(queryByText(/0\.5000/)).not.toBeInTheDocument()
    expect(queryByText(/awaiting final cost/)).not.toBeInTheDocument()
  })

  // A zero flagged pending or unavailable is the placeholder written before any cost settled, not
  // an indexing run that cost nothing.
  it('renders a pending zero as the absent marker, never as a measured $0.0000', () => {
    const pendingZeroDataSource = {
      ...dataSource,
      tokens_usage: {
        input_tokens: 0,
        output_tokens: 0,
        money_spent: 0,
        money_spent_pending: true,
      },
    }
    const { getByText, queryByText } = render(
      <DataSourceDetails dataSource={pendingZeroDataSource} />
    )
    expect(getByText(`${ABSENT_VALUE_MARKER} (awaiting final cost)`)).toBeInTheDocument()
    expect(queryByText(/\$0\.0000/)).not.toBeInTheDocument()
  })

  it('renders an unavailable zero as the absent marker, never as a measured $0.0000', () => {
    const unavailableZeroDataSource = {
      ...dataSource,
      tokens_usage: {
        input_tokens: 0,
        output_tokens: 0,
        money_spent: 0,
        money_spent_unavailable: true,
      },
    }
    const { getByText, queryByText } = render(
      <DataSourceDetails dataSource={unavailableZeroDataSource} />
    )
    expect(getByText(`${ABSENT_VALUE_MARKER} (final cost unavailable)`)).toBeInTheDocument()
    expect(queryByText(/\$0\.0000/)).not.toBeInTheDocument()
  })
})

describe('DataSourceDetails — clone button', () => {
  beforeEach(() => {
    pushMock.mockClear()
    userStore.user = { isAdmin: false, applications: ['my-project'] } as typeof userStore.user
  })

  it('routes to the clone path for a view-only user', () => {
    const { getByRole } = render(
      <DataSourceDetails dataSource={{ ...dataSource, user_abilities: ['read'] }} />
    )
    fireEvent.click(getByRole('button', { name: 'Clone' }))
    expect(pushMock).toHaveBeenCalledWith('/data-sources/ds1/clone')
  })

  it('is absent for a Bedrock source', () => {
    const { queryByRole } = render(
      <DataSourceDetails dataSource={{ ...dataSource, index_type: 'bedrock_kb' }} />
    )
    expect(queryByRole('button', { name: 'Clone' })).not.toBeInTheDocument()
  })

  it('is absent when the user has no creatable project', () => {
    userStore.user = { isAdmin: false, applications: [] } as typeof userStore.user
    const { queryByRole } = render(<DataSourceDetails dataSource={dataSource} />)
    expect(queryByRole('button', { name: 'Clone' })).not.toBeInTheDocument()
  })
})

describe('DataSourceDetails — SharePoint reauth fallback', () => {
  const sharepointDataSource: DataSourceDetailsResponse = {
    ...dataSource,
    index_type: 'sharepoint',
    sharepoint: {},
  } as DataSourceDetailsResponse

  beforeEach(() => {
    vi.mocked(dataSourceStore.updateKBIndex).mockClear()
  })

  it('writes back INTEGRATION when sharepoint.auth_type is missing and PKCE is unavailable', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])
    render(<DataSourceDetails dataSource={sharepointDataSource} />)

    fireEvent.click(screen.getByText('SP Reauth Success'))

    expect(dataSourceStore.updateKBIndex).toHaveBeenCalledWith(
      INDEX_TYPES.SHAREPOINT,
      expect.objectContaining({ auth_type: SHAREPOINT_AUTH_TYPES.INTEGRATION }),
      true
    )
  })

  it('writes back OAUTH_CODEMIE when sharepoint.auth_type is missing and PKCE is available', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([true, true])
    render(<DataSourceDetails dataSource={sharepointDataSource} />)

    fireEvent.click(screen.getByText('SP Reauth Success'))

    expect(dataSourceStore.updateKBIndex).toHaveBeenCalledWith(
      INDEX_TYPES.SHAREPOINT,
      expect.objectContaining({ auth_type: SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE }),
      true
    )
  })

  it('writes back INTEGRATION when sharepoint.auth_type is missing and the flag is enabled but not yet loaded', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([true, false])
    render(<DataSourceDetails dataSource={sharepointDataSource} />)

    fireEvent.click(screen.getByText('SP Reauth Success'))

    expect(dataSourceStore.updateKBIndex).toHaveBeenCalledWith(
      INDEX_TYPES.SHAREPOINT,
      expect.objectContaining({ auth_type: SHAREPOINT_AUTH_TYPES.INTEGRATION }),
      true
    )
  })
})

describe('DataSourceDetails - SharePoint status', () => {
  const spError = {
    ...dataSource,
    index_type: 'knowledge_base_sharepoint',
    completed: false,
    error: true,
    text: 'Site not found. Check the URL, then use Save & Reindex.',
  }

  it('shows the status badge and the full error text for SharePoint', () => {
    render(<DataSourceDetails dataSource={spError} />)

    const badge = document.querySelector(
      '[data-onboarding="datasource-status-badge"]'
    ) as HTMLElement
    expect(within(badge).getByText('Error')).toBeInTheDocument()
    const text = screen.getByTestId('datasource-status-error-text')
    expect(text).toHaveTextContent(spError.text)
    expect(text).not.toHaveClass('line-clamp-2')
  })

  it('shows neither the badge nor the error text for another type', () => {
    render(
      <DataSourceDetails dataSource={{ ...spError, index_type: 'knowledge_base_confluence' }} />
    )

    expect(screen.queryByText('Error')).not.toBeInTheDocument()
    expect(screen.queryByTestId('datasource-status-error-text')).not.toBeInTheDocument()
  })
})
