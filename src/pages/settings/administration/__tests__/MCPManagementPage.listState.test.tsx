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

import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { MCP_SEARCH_DEBOUNCE_MS } from '@/constants/mcp'

import MCPManagementPage from '../MCPManagementPage'

const { mockUserStore, mockMcpStore } = vi.hoisted(() => ({
  mockUserStore: { user: { isAdmin: true, isMaintainer: false } },
  mockMcpStore: {
    configs: [] as unknown[],
    pagination: { page: 0, perPage: 10, totalPages: 1 },
    filters: { is_public: true } as Record<string, unknown>,
    loading: false,
    listError: null as string | null,
    testingConfigIds: [] as string[],
    indexConfigs: vi.fn().mockResolvedValue([]),
    retryConfigs: vi.fn().mockResolvedValue([]),
    setFilters: vi.fn(),
  },
}))

vi.mock('@/store/user', () => ({ userStore: mockUserStore }))
vi.mock('@/store/mcp', () => ({ mcpStore: mockMcpStore }))
vi.mock('@/hooks/useFeatureFlags', () => ({ useMcpEnabled: () => [true, true] }))

vi.mock('valtio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('valtio')>()
  return { ...actual, useSnapshot: (store: any) => store }
})

vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ content }: any) => <div>{content}</div>,
}))

vi.mock('@/components/Table', () => ({
  default: ({ items, emptyState }: any) => (
    <div>
      {items.map((item: any) => (
        <span key={item.id}>{item.name}</span>
      ))}
      {items.length === 0 ? emptyState : null}
    </div>
  ),
}))

vi.mock('../components/MCPServerModal', () => ({ default: () => null }))
vi.mock('../components/MCPServerDetails', () => ({ default: () => null }))
vi.mock('@/assets/icons/plus-filled.svg?react', () => ({ default: () => <span /> }))

const typeSearch = async (text: string) => {
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } })
  await act(async () => {
    vi.advanceTimersByTime(MCP_SEARCH_DEBOUNCE_MS)
  })
}

// The polite live region sits next to the search field and is always mounted.
const liveRegion = () => document.querySelector('[aria-live="polite"]') as HTMLElement

describe('MCPManagementPage - list error state', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mockMcpStore.configs = []
    mockMcpStore.loading = false
    mockMcpStore.listError = null
    mockUserStore.user = { isAdmin: true, isMaintainer: false }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the error banner instead of the no-match text for a failed search, and retries it', async () => {
    mockMcpStore.listError = 'Server returned 500'
    render(<MCPManagementPage />)

    await typeSearch('zzz')

    expect(screen.getByTestId('mcp-list-error')).toHaveTextContent('Failed to load MCP servers.')
    expect(screen.getByTestId('mcp-list-error')).toHaveTextContent('Server returned 500')
    expect(screen.queryByText('No MCP servers match this search.')).not.toBeInTheDocument()
    expect(screen.queryByText('No MCP servers have been added yet.')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(mockMcpStore.retryConfigs).toHaveBeenCalledTimes(1)
  })

  it('hides the rows while the list is in error, even if older configs are still in the store', async () => {
    mockMcpStore.configs = [{ id: 'old', name: 'Stale Row' }]
    mockMcpStore.listError = 'Server returned 500'
    render(<MCPManagementPage />)

    expect(screen.getByTestId('mcp-list-error')).toBeInTheDocument()
    expect(screen.queryByText('Stale Row')).not.toBeInTheDocument()
  })

  it('does not show the error banner when the list loads', () => {
    mockMcpStore.configs = [{ id: 'a', name: 'Alpha' }]
    render(<MCPManagementPage />)

    expect(screen.queryByTestId('mcp-list-error')).not.toBeInTheDocument()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
  })
})

describe('MCPManagementPage - search live region', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mockMcpStore.configs = []
    mockMcpStore.loading = false
    mockMcpStore.listError = null
    mockUserStore.user = { isAdmin: true, isMaintainer: false }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('announces a completed search with no matches, and clears it when the search is cleared', async () => {
    render(<MCPManagementPage />)
    expect(liveRegion()).toBeInTheDocument()
    expect(liveRegion().textContent).toBe('')

    await typeSearch('zzz')
    expect(liveRegion().textContent).toBe('No MCP servers match "zzz".')

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    await act(async () => {
      vi.advanceTimersByTime(MCP_SEARCH_DEBOUNCE_MS)
    })
    expect(liveRegion().textContent).toBe('')
  })

  it('clears the announcement when the search returns matches', async () => {
    render(<MCPManagementPage />)
    await typeSearch('zzz')
    expect(liveRegion().textContent).toBe('No MCP servers match "zzz".')

    mockMcpStore.configs = [{ id: 'x', name: 'Zzz Server' }]
    await typeSearch('zzz server')

    expect(liveRegion().textContent).toBe('')
  })

  it('does not announce while the search is loading or after it failed', async () => {
    mockMcpStore.loading = true
    render(<MCPManagementPage />)
    await typeSearch('zzz')
    expect(liveRegion().textContent).toBe('')

    mockMcpStore.loading = false
    mockMcpStore.listError = 'Server returned 500'
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zzzz' } })
    await act(async () => {
      vi.advanceTimersByTime(MCP_SEARCH_DEBOUNCE_MS)
    })
    expect(liveRegion().textContent).toBe('')
  })
})
