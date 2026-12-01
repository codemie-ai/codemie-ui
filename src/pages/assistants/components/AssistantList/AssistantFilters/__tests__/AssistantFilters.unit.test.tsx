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
import { describe, expect, it, vi, beforeEach } from 'vitest'

import { FILTER_INITIAL_STATE, ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import { userStore } from '@/store/user'

import AssistantFilters from '../AssistantFilters'

const { mockLoadMcpServerOptions } = vi.hoisted(() => ({ mockLoadMcpServerOptions: vi.fn() }))
const mockUseMcpEnabled = vi.fn(() => [true, true])

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    assistantCategories: [],
    getAssistantCategories: vi.fn(),
  },
}))
vi.mock('@/store/user', () => ({
  userStore: { loadAssistantsUsers: vi.fn().mockResolvedValue([]) },
}))
vi.mock('@/hooks/useProjectOptions', () => ({
  useProjectOptions: () => ({ projectOptions: [], loadProjectOptions: vi.fn() }),
}))
vi.mock('@/hooks/useResolvedProjectOptions', () => ({
  useResolvedProjectOptions: () => [],
}))
vi.mock('@/hooks/useDebounceApply', () => ({
  useDebouncedApply: vi.fn(),
}))
vi.mock('@/hooks/useMcpServerOptions', () => {
  const stable = { mcpServerOptions: [], loadMcpServerOptions: mockLoadMcpServerOptions }
  return { useMcpServerOptions: () => stable }
})
vi.mock('@/hooks/useResolvedMcpOptions', () => ({
  useResolvedMcpOptions: (options: any) => options,
}))
vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => mockUseMcpEnabled(),
}))

const defaultFilters = { ...FILTER_INITIAL_STATE }

beforeEach(() => {
  mockLoadMcpServerOptions.mockClear()
  vi.mocked(userStore.loadAssistantsUsers).mockClear()
  mockUseMcpEnabled.mockReturnValue([true, true])
})

describe('AssistantFilters — Clear all visibility', () => {
  it('does NOT show "Clear all" when all user-visible filters are at their default state', () => {
    render(
      <AssistantFilters
        filters={defaultFilters}
        onFilterChange={vi.fn()}
        activeScope="visible_to_user"
      />
    )
    expect(screen.queryByText(/clear all/i)).not.toBeInTheDocument()
  })

  it('shows "Clear all" when the search filter is non-empty', () => {
    render(
      <AssistantFilters
        filters={{ ...defaultFilters, search: 'my assistant' }}
        onFilterChange={vi.fn()}
        activeScope="visible_to_user"
      />
    )
    expect(screen.getByText(/clear all/i)).toBeInTheDocument()
  })

  it('shows "Clear all" when a project filter is selected', () => {
    render(
      <AssistantFilters
        filters={{ ...defaultFilters, project: ['proj-1'] }}
        onFilterChange={vi.fn()}
        activeScope="visible_to_user"
      />
    )
    expect(screen.getByText(/clear all/i)).toBeInTheDocument()
  })

  it('hides "Clear all" again after all user-visible filters are cleared', () => {
    render(
      <AssistantFilters
        filters={{
          ...defaultFilters,
          search: '',
          project: [],
          categories: [],
          created_by: '',
          shared: null,
          is_global: null,
        }}
        onFilterChange={vi.fn()}
        activeScope="visible_to_user"
      />
    )
    expect(screen.queryByText(/clear all/i)).not.toBeInTheDocument()
  })
})

describe('AssistantFilters — MCP servers section', () => {
  it('shows "Clear all" when mcp_config_ids filter is selected', () => {
    render(
      <AssistantFilters
        filters={{ ...defaultFilters, mcp_config_ids: ['mcp-id-1'] }}
        onFilterChange={vi.fn()}
        activeScope={ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER}
      />
    )
    expect(screen.getByText(/clear all/i)).toBeInTheDocument()
  })

  const renderScope = (activeScope: string) =>
    render(
      <AssistantFilters
        filters={defaultFilters}
        onFilterChange={vi.fn()}
        activeScope={activeScope}
      />
    )

  it('loads MCP server options on mount for visible_to_user when MCP Connect is enabled', async () => {
    renderScope(ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER)
    await waitFor(() => expect(mockLoadMcpServerOptions).toHaveBeenCalledWith(''))
  })

  it('does not load MCP server options when MCP Connect is disabled', async () => {
    mockUseMcpEnabled.mockReturnValue([false, true])
    renderScope(ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER)
    await waitFor(() => expect(userStore.loadAssistantsUsers).toHaveBeenCalled())
    await Promise.resolve()
    expect(mockLoadMcpServerOptions).not.toHaveBeenCalled()
  })

  it('does not load MCP server options for non visible_to_user scopes', async () => {
    renderScope(ASSISTANT_INDEX_SCOPES.MARKETPLACE)
    await waitFor(() => expect(userStore.loadAssistantsUsers).toHaveBeenCalled())
    await Promise.resolve()
    expect(mockLoadMcpServerOptions).not.toHaveBeenCalled()
  })
})
