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

import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'
import { workflowsStore } from '@/store/workflows'
import { FilterDefinitionType } from '@/types/filters'
import { keepConfirmedCategoryIds } from '@/utils/categoryFilters'
import { removeFilterValues, setFilters } from '@/utils/filters'

import WorkflowsFilters from '../WorkflowsFilters'

let capturedOnProjectFilter: (value: string) => void = () => {}
let capturedFilterDefs: any[] = []
let capturedAreFiltersEmpty = true
let capturedOnApply: (filters: Record<string, unknown>) => void = () => {}

// Counts mounts: the real Filters keeps its values in state and reads props only when it mounts.
let filtersMounts = 0

vi.mock('@/components/Filters', async () => {
  const { useState } = await import('react')
  const MockFilters = ({
    filterDefinitions,
    areFiltersEmpty,
    onApply,
  }: {
    filterDefinitions: any[]
    areFiltersEmpty: boolean
    onApply: (filters: Record<string, unknown>) => void
  }) => {
    useState(() => {
      filtersMounts += 1
    })
    capturedFilterDefs = filterDefinitions ?? []
    capturedAreFiltersEmpty = areFiltersEmpty
    capturedOnApply = onApply
    const projectDef = filterDefinitions?.find((d: any) => d.name === 'project')
    if (projectDef?.config?.onFilter) capturedOnProjectFilter = projectDef.config.onFilter
    return null
  }
  return { default: MockFilters }
})

vi.mock('@/components/UserFilter', () => ({ default: () => null }))

const mockLoadProjectOptions = vi.fn().mockResolvedValue(undefined)
vi.mock('@/hooks/useProjectOptions', () => ({
  useProjectOptions: () => ({ projectOptions: [], loadProjectOptions: mockLoadProjectOptions }),
}))

const mockLoadMcpServerOptions = vi.fn().mockResolvedValue(undefined)
vi.mock('@/hooks/useMcpServerOptions', () => ({
  useMcpServerOptions: () => ({
    mcpServerOptions: [],
    loadMcpServerOptions: mockLoadMcpServerOptions,
  }),
}))

let mockMcpEnabled = true
let mockFlagsLoaded = true
vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => [mockMcpEnabled, mockFlagsLoaded],
}))

vi.mock('@/hooks/useProjectDisplayNames', () => ({
  useProjectDisplayNames: () => new Map(),
}))

const mockPush = vi.fn()
let mockRouteQuery: Record<string, unknown> = {}
vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({ push: mockPush }),
  useVueRoute: () => ({ query: mockRouteQuery, path: '/' }),
}))

vi.mock('valtio', () => ({
  proxy: (obj: unknown) => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    assistantCategories: [],
    assistantCategoriesLoaded: false,
    getAssistantCategories: vi.fn(),
  },
}))

vi.mock('@/store/user', () => ({
  userStore: { user: null, loadWorkflowsUsers: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@/store/workflows', () => ({
  workflowsStore: {
    workflowTemplates: [],
    workflowsTemplatesLoaded: false,
    workflowsTemplatesLoading: false,
    setWorkflowsFilters: vi.fn(),
    setWorkflowsPagination: vi.fn(),
    indexWorkflows: vi.fn(),
    indexWorkflowTemplates: vi.fn(),
  },
}))

let mockGetFiltersReturn: Record<string, unknown> = {}
// The fresh-list check: the fresh list is the (mocked) store's list.
vi.mock('@/utils/categoryFilters', async () => {
  const { assistantsStore: store } = await import('@/store/assistants')
  return {
    categoryIdsKey: (categories: { id: string }[]) => categories.map(({ id }) => id).join(','),
    keepConfirmedCategoryIds: vi.fn(async (ids: string[]) => {
      const known = new Set(store.assistantCategories.map(({ id }) => id))
      return ids.filter((id) => known.has(id))
    }),
  }
})

vi.mock('@/utils/filters', () => ({
  getFilters: () => mockGetFiltersReturn,
  setFilters: vi.fn(),
  removeFilterValues: vi.fn(),
  updateUrlWithFilters: vi.fn(),
  checkEmptyFilters: () => true,
  FILTER_ENTITY: { WORKFLOWS: 'workflows' },
  FILTERS_ONLY_PARAM: 'filters_only',
  WORKFLOWS_FILTER_KEYS: { simple: [], boolean: [], multiple: ['mcp_config_ids'] },
}))

describe('WorkflowsFilters — categories filter visibility', () => {
  beforeEach(() => {
    capturedFilterDefs = []
    vi.clearAllMocks()
  })

  it('shows categories filter for "my" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="my" />)
    })
    expect(capturedFilterDefs.some((d: any) => d.name === 'categories')).toBe(true)
  })

  it('shows categories filter for "all" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })
    expect(capturedFilterDefs.some((d: any) => d.name === 'categories')).toBe(true)
  })

  it('hides categories filter for "favorites" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="favorites" />)
    })
    expect(capturedFilterDefs.some((d: any) => d.name === 'categories')).toBe(false)
  })

  it('calls getAssistantCategories for "my" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="my" />)
    })
    expect(assistantsStore.getAssistantCategories).toHaveBeenCalled()
  })

  it('calls getAssistantCategories for "all" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })
    expect(assistantsStore.getAssistantCategories).toHaveBeenCalled()
  })
})

describe('WorkflowsFilters — integration_type filter', () => {
  afterEach(() => {
    vi.clearAllMocks()
    capturedFilterDefs = []
  })

  it('includes integration_type Multiselect definition for "all" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })
    const integrationDef = capturedFilterDefs.find((d: any) => d.name === 'integration_type')
    expect(integrationDef).toBeDefined()
    expect(integrationDef.type).toBe(FilterDefinitionType.Multiselect)
  })

  it('includes integration_type for "my" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="my" onApply={vi.fn()} />)
    })
    const integrationDef = capturedFilterDefs.find((d: any) => d.name === 'integration_type')
    expect(integrationDef).toBeDefined()
  })

  it('excludes integration_type from TEMPLATES scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="templates" onApply={vi.fn()} />)
    })
    expect(capturedFilterDefs.find((d: any) => d.name === 'integration_type')).toBeUndefined()
  })

  it('excludes integration_type from marketplace scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="marketplace" onApply={vi.fn()} />)
    })
    expect(capturedFilterDefs.find((d: any) => d.name === 'integration_type')).toBeUndefined()
  })

  it('excludes Plugin option from integration_type options for "all" scope', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })
    const integrationDef = capturedFilterDefs.find((d: any) => d.name === 'integration_type')
    expect(integrationDef).toBeDefined()
    expect(integrationDef.options.some((opt: any) => opt.value === 'Plugin')).toBe(false)
  })
})

describe('WorkflowsFilters — project search debounce', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
    capturedOnProjectFilter = () => {}
  })

  it('debounces project search: rapid keystrokes produce a single request after 1 second', async () => {
    vi.useFakeTimers()

    render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)

    // Let initial effects settle (initial loadProjectOptions('') call on mount)
    await act(async () => {})

    // Reset — only count debounce-triggered calls from here
    mockLoadProjectOptions.mockClear()

    // Simulate rapid typing: 3 keystrokes within debounce window
    act(() => {
      capturedOnProjectFilter('a')
    })
    act(() => {
      capturedOnProjectFilter('ab')
    })
    act(() => {
      capturedOnProjectFilter('abc')
    })

    // No request fired yet (all within 1000ms debounce window)
    expect(mockLoadProjectOptions).not.toHaveBeenCalled()

    // Advance past the 1000ms debounce
    await act(async () => {
      vi.advanceTimersByTime(1100)
    })

    // Exactly one request with the final search term
    expect(mockLoadProjectOptions).toHaveBeenCalledTimes(1)
    expect(mockLoadProjectOptions).toHaveBeenCalledWith('abc')
  })
})

describe('WorkflowsFilters — MCP Servers filter', () => {
  beforeEach(() => {
    capturedFilterDefs = []
    mockRouteQuery = {}
    mockGetFiltersReturn = {}
    mockMcpEnabled = true
    vi.clearAllMocks()
  })

  it('includes an MCP Servers multiselect between Integration Type and Created by for scope=all', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })
    const names = capturedFilterDefs.map((d: any) => d.name)
    const integrationIdx = names.indexOf('integration_type')
    const mcpIdx = names.indexOf('mcp_config_ids')
    const createdByIdx = names.indexOf('created_by')
    expect(integrationIdx).toBeGreaterThanOrEqual(0)
    expect(mcpIdx).toBeGreaterThan(integrationIdx)
    expect(createdByIdx).toBeGreaterThan(mcpIdx)
    const mcpDef = capturedFilterDefs.find((d: any) => d.name === 'mcp_config_ids')
    expect(mcpDef.label).toBe('MCP Servers')
    expect(mcpDef.type).toBe(FilterDefinitionType.Multiselect)
  })

  it('calls loadMcpServerOptions on mount for scope=all', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })
    expect(mockLoadMcpServerOptions).toHaveBeenCalledWith('')
  })

  it('hides the MCP Servers filter on Favorites, which never applies it', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="favorites" onApply={vi.fn()} />)
    })
    expect(capturedFilterDefs.map((d: any) => d.name)).not.toContain('mcp_config_ids')
  })

  it('hides the MCP Servers filter when the MCP feature flag is off', async () => {
    mockMcpEnabled = false
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })
    expect(capturedFilterDefs.map((d: any) => d.name)).not.toContain('mcp_config_ids')
  })

  it('deletes mcp_config_ids from the query before merging new filters in handleApply', async () => {
    mockRouteQuery = { mcp_config_ids: 'mcp-1', page: '2' }
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    await act(async () => {
      capturedOnApply({ categories: ['cat-1'] })
    })

    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.not.objectContaining({ mcp_config_ids: expect.anything() }),
      })
    )
  })

  it('does not carry the filters_only link marker into the applied query', async () => {
    mockRouteQuery = { filters_only: 'true' }
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    await act(async () => {
      capturedOnApply({ categories: ['cat-1'] })
    })

    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.not.objectContaining({ filters_only: expect.anything() }),
      })
    )
  })

  it('treats only-mcp_config_ids-selected as not empty', async () => {
    mockGetFiltersReturn = { mcp_config_ids: ['mcp-1'] }
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })
    expect(capturedAreFiltersEmpty).toBe(false)
  })
})

describe('WorkflowsFilters — saved MCP filter with MCP Connect off', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMcpEnabled = false
    mockFlagsLoaded = true
    mockRouteQuery = {}
    mockGetFiltersReturn = { name: 'a', mcp_config_ids: ['mcp-1'] }
  })

  afterEach(() => {
    mockMcpEnabled = true
    mockFlagsLoaded = true
    mockGetFiltersReturn = {}
  })

  it('ignores the filter and removes it from the saved filters', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    expect(workflowsStore.setWorkflowsFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({ mcp_config_ids: [] })
    )
    expect(setFilters).toHaveBeenCalledWith('workflows.all', { name: 'a' })
    // The list has not loaded yet at this point, so it needs no second request.
    expect(workflowsStore.indexWorkflows).not.toHaveBeenCalled()
  })

  it('reloads the list when the flags arrive after it was requested with the filter', async () => {
    mockFlagsLoaded = false
    let rerender: (ui: React.ReactElement) => void = () => {}
    await act(async () => {
      ;({ rerender } = render(<WorkflowsFilters scope="all" />))
    })
    expect(setFilters).not.toHaveBeenCalled()

    mockFlagsLoaded = true
    await act(async () => {
      rerender(<WorkflowsFilters scope="all" />)
    })

    expect(setFilters).toHaveBeenCalledWith('workflows.all', { name: 'a' })
    expect(workflowsStore.indexWorkflows).toHaveBeenCalledTimes(1)
  })

  it('keeps the filter while MCP Connect is on', async () => {
    mockMcpEnabled = true
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    expect(workflowsStore.setWorkflowsFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({ mcp_config_ids: ['mcp-1'] })
    )
    expect(setFilters).not.toHaveBeenCalled()
  })
})

describe('WorkflowsFilters — saved ids of a deleted category', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMcpEnabled = true
    mockFlagsLoaded = true
    mockRouteQuery = {}
    mockGetFiltersReturn = { name: 'a', categories: ['gone', 'keep'] }
    assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }]
    assistantsStore.assistantCategoriesLoaded = true
  })

  afterEach(() => {
    mockGetFiltersReturn = {}
    assistantsStore.assistantCategories = []
    assistantsStore.assistantCategoriesLoaded = false
  })

  it('removes only the deleted ids and reloads the list once', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    // Only the category field changes: a link's other filters are not copied into saved ones.
    expect(removeFilterValues).toHaveBeenCalledWith('workflows.all', 'categories', ['gone'])
    expect(setFilters).not.toHaveBeenCalled()
    expect(workflowsStore.setWorkflowsFilters).toHaveBeenCalledWith({ categories: ['keep'] })
    expect(workflowsStore.indexWorkflows).toHaveBeenCalledTimes(1)
  })

  it('remounts the filter form with the kept ids, so the next apply cannot bring the deleted id back', async () => {
    // Like localStorage: what the cleanup removes is gone from the next read.
    vi.mocked(removeFilterValues).mockImplementation((_key, field, values) => {
      const current = mockGetFiltersReturn[field] as string[]
      mockGetFiltersReturn = {
        ...mockGetFiltersReturn,
        [field]: current.filter((id) => !values.includes(id)),
      }
    })
    filtersMounts = 0

    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    const categoriesDef = capturedFilterDefs.find((d: any) => d.name === 'categories')
    expect(categoriesDef.value).toEqual(['keep'])
    expect(filtersMounts).toBe(2)
  })

  it('saves and queries nothing while the list has not loaded, even when it is empty', async () => {
    assistantsStore.assistantCategories = []
    assistantsStore.assistantCategoriesLoaded = false

    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    expect(removeFilterValues).not.toHaveBeenCalled()
    expect(workflowsStore.indexWorkflows).not.toHaveBeenCalled()
  })

  it('rewrites nothing when every saved id is known', async () => {
    mockGetFiltersReturn = { categories: ['keep'] }

    await act(async () => {
      render(<WorkflowsFilters scope="all" />)
    })

    expect(removeFilterValues).not.toHaveBeenCalled()
    expect(workflowsStore.indexWorkflows).not.toHaveBeenCalled()
  })

  it('keeps its check when a fetch stores the same categories in a new array', async () => {
    let finish: (kept: string[]) => void = () => {}
    vi.mocked(keepConfirmedCategoryIds).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )

    let view: ReturnType<typeof render>
    await act(async () => {
      view = render(<WorkflowsFilters scope="all" />)
    })
    // The fetch behind the check replaces the array; its ids are the same.
    assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }]
    await act(async () => {
      view.rerender(<WorkflowsFilters scope="all" />)
    })
    await act(async () => {
      finish(['keep'])
    })

    expect(keepConfirmedCategoryIds).toHaveBeenCalledTimes(1)
    expect(removeFilterValues).toHaveBeenCalledWith('workflows.all', 'categories', ['gone'])
  })

  it('leaves the saved filters alone when the filters are applied by a parent', async () => {
    await act(async () => {
      render(<WorkflowsFilters scope="all" onApply={vi.fn()} />)
    })

    expect(removeFilterValues).not.toHaveBeenCalled()
    expect(workflowsStore.indexWorkflows).not.toHaveBeenCalled()
  })
})
