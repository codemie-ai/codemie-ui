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

import { act, render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { MCP_SEARCH_DEBOUNCE_MS } from '@/constants/mcp'

import MCPManagementPage from '../MCPManagementPage'

const { mockUserStore, mockMcpStore } = vi.hoisted(() => ({
  mockUserStore: { user: { isAdmin: true, isMaintainer: false } },
  mockMcpStore: {
    configs: [{ id: 'mcp-1', name: 'My MCP Server', categories: [] }] as unknown[],
    pagination: { page: 0, perPage: 10, totalPages: 3 },
    filters: { is_public: true } as Record<string, unknown>,
    loading: false,
    testingConfigIds: [] as string[],
    indexConfigs: vi.fn().mockResolvedValue([]),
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

const lastCall = () => mockMcpStore.indexConfigs.mock.calls.at(-1)

const advanceDebounce = async () => {
  await act(async () => {
    vi.advanceTimersByTime(MCP_SEARCH_DEBOUNCE_MS)
  })
}

const typeSearch = async (text: string) => {
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } })
  await advanceDebounce()
}

describe('MCPManagementPage - search', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockMcpStore.indexConfigs.mockClear()
    mockUserStore.user = { isAdmin: true, isMaintainer: false }
    mockMcpStore.configs = [{ id: 'mcp-1', name: 'My MCP Server', categories: [] }]
    mockMcpStore.loading = false
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('typing a search sends it as the search filter and clear removes it', async () => {
    render(<MCPManagementPage />)

    await typeSearch('git')
    expect(lastCall()).toEqual([{ search: 'git' }, 0, 10, { sortKey: 'name', sortOrder: 'asc' }])

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    await advanceDebounce()

    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(lastCall()).toEqual([{}, 0, 10, { sortKey: 'name', sortOrder: 'asc' }])
  })

  it('shows the clear button only while the search box has text', () => {
    render(<MCPManagementPage />)
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'g' } })

    expect(screen.getByRole('button', { name: 'Clear search' })).toBeInTheDocument()
  })

  it('never writes the search into the shared store filters', async () => {
    render(<MCPManagementPage />)

    await typeSearch('git')

    expect(mockMcpStore.setFilters).not.toHaveBeenCalled()
    expect(mockMcpStore.filters).toEqual({ is_public: true })
  })

  it('shows a no-matches message for an empty search and a catalog message when nothing is configured', async () => {
    mockMcpStore.configs = []
    render(<MCPManagementPage />)

    expect(screen.getByText('No MCP servers have been added yet.')).toBeInTheDocument()

    await typeSearch('zzz')

    expect(screen.getByText('No MCP servers match this search.')).toBeInTheDocument()
    expect(screen.queryByText('No MCP servers have been added yet.')).not.toBeInTheDocument()
  })

  it('keys the empty-state text off the applied search, not the unapplied box text', async () => {
    mockMcpStore.configs = []
    render(<MCPManagementPage />)

    // Debounce still pending: the list was requested with no search, so the message must not claim a search.
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zzz' } })

    expect(screen.getByText('No MCP servers have been added yet.')).toBeInTheDocument()
    expect(screen.queryByText('No MCP servers match this search.')).not.toBeInTheDocument()

    await advanceDebounce()

    expect(screen.getByText('No MCP servers match this search.')).toBeInTheDocument()
  })

  it('does not show the catalog-empty message while a load is in flight', () => {
    mockMcpStore.configs = []
    mockMcpStore.loading = true
    const { rerender } = render(<MCPManagementPage />)

    expect(screen.queryByText('No MCP servers have been added yet.')).not.toBeInTheDocument()
    expect(screen.queryByText('No MCP servers match this search.')).not.toBeInTheDocument()

    mockMcpStore.loading = false
    rerender(<MCPManagementPage />)

    expect(screen.getByText('No MCP servers have been added yet.')).toBeInTheDocument()
  })
})
