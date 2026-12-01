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
import { describe, it, expect, vi, beforeEach } from 'vitest'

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
  default: ({ columnDefinitions, sort, onSort, onPaginationChange }: any) => (
    <div>
      {columnDefinitions.map((col: any) =>
        col.sortable ? (
          <button key={col.key} onClick={() => onSort(col.key)}>
            sort-{col.key}
          </button>
        ) : null
      )}
      <span data-testid="sort-state">{sort ? sort.sortOrder ?? 'none' : 'off'}</span>
      <span data-testid="sort-key">{sort?.sortKey ?? ''}</span>
      <button onClick={() => onPaginationChange(2, 10)}>page-3</button>
    </div>
  ),
}))

vi.mock('../components/MCPServerModal', () => ({ default: () => null }))
vi.mock('../components/MCPServerDetails', () => ({ default: () => null }))
vi.mock('@/assets/icons/plus-filled.svg?react', () => ({ default: () => <span /> }))

const lastCall = () => mockMcpStore.indexConfigs.mock.calls.at(-1)

describe('MCPManagementPage - Assignments sort', () => {
  beforeEach(() => {
    mockMcpStore.indexConfigs.mockClear()
    mockUserStore.user = { isAdmin: true, isMaintainer: false }
  })

  it('cycles asc -> desc -> none, resets to page 0, and never touches shared filters', async () => {
    render(<MCPManagementPage />)

    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    expect(lastCall()).toEqual([{ sort_by_usage: 'asc' }, 0, 10])

    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    expect(lastCall()).toEqual([{ sort_by_usage: 'desc' }, 0, 10])

    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    expect(lastCall()).toEqual([{}, 0, 10])

    expect(mockMcpStore.setFilters).not.toHaveBeenCalled()
    expect(mockMcpStore.filters).not.toHaveProperty('sort_by_usage')
  })

  it('keeps the sort when paginating', async () => {
    render(<MCPManagementPage />)
    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    await act(async () => fireEvent.click(screen.getByText('page-3')))
    expect(lastCall()).toEqual([{ sort_by_usage: 'asc' }, 2, 10])
  })

  it('shows Name as the active (default) order until a usage sort is set', async () => {
    render(<MCPManagementPage />)
    expect(screen.getByTestId('sort-state')).toHaveTextContent('asc')
    expect(screen.getByTestId('sort-key')).toHaveTextContent('name')

    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    expect(screen.getByTestId('sort-key')).toHaveTextContent('assignments')
  })

  it('Name returns to the default order from a usage sort and resets to page 0', async () => {
    render(<MCPManagementPage />)
    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    await act(async () => fireEvent.click(screen.getByText('sort-assignments')))
    expect(lastCall()).toEqual([{ sort_by_usage: 'desc' }, 0, 10])

    await act(async () => fireEvent.click(screen.getByText('sort-name')))
    expect(lastCall()).toEqual([{}, 0, 10])
    expect(screen.getByTestId('sort-key')).toHaveTextContent('name')
  })

  it('Name click does nothing when the default order is already active', async () => {
    render(<MCPManagementPage />)
    mockMcpStore.indexConfigs.mockClear()
    await act(async () => fireEvent.click(screen.getByText('sort-name')))
    expect(mockMcpStore.indexConfigs).not.toHaveBeenCalled()
  })

  it('has no sortable headers for non-admin non-maintainer', () => {
    mockUserStore.user = { isAdmin: false, isMaintainer: false }
    render(<MCPManagementPage />)
    expect(screen.queryByText('sort-assignments')).not.toBeInTheDocument()
    expect(screen.queryByText('sort-name')).not.toBeInTheDocument()
    expect(screen.getByTestId('sort-state')).toHaveTextContent('off')
  })

  it('shows the Assignments and Name sorts for a maintainer', () => {
    mockUserStore.user = { isAdmin: false, isMaintainer: true }
    render(<MCPManagementPage />)
    expect(screen.getByText('sort-assignments')).toBeInTheDocument()
    expect(screen.getByText('sort-name')).toBeInTheDocument()
  })
})
