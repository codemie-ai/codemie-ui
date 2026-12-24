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

import { SkillsFilters } from '@/types/entity/skill'

import SkillsFiltersComponent from '../SkillsFilters'

let capturedOnProjectFilter: (value: string) => void = () => {}
let capturedFilterDefinitions: any[] = []

vi.mock('@/components/Filters', () => ({
  default: ({ filterDefinitions }: { filterDefinitions: any[] }) => {
    const projectDef = filterDefinitions?.find((d: any) => d.name === 'project')
    if (projectDef?.config?.onFilter) capturedOnProjectFilter = projectDef.config.onFilter
    capturedFilterDefinitions = filterDefinitions
    return null
  },
}))

vi.mock('@/components/UserFilter', () => ({ default: () => null }))

const mockLoadProjectOptions = vi.fn().mockResolvedValue(undefined)
vi.mock('@/hooks/useProjectOptions', () => ({
  useProjectOptions: () => ({ projectOptions: [], loadProjectOptions: mockLoadProjectOptions }),
}))

vi.mock('@/hooks/useProjectDisplayNames', () => ({
  useProjectDisplayNames: () => new Map(),
}))

const PLATFORM_CATEGORIES = [
  { value: 'cat-1', label: 'Platform one' },
  { value: 'cat-2', label: 'Platform two' },
]

vi.mock('@/store/skills', async () => {
  const { proxy } = await import('valtio')
  const store = proxy({
    skillCategories: [] as { value: string; label: string }[],
    fetchSkillCategories: vi.fn(),
  })
  store.fetchSkillCategories.mockImplementation(async () => {
    store.skillCategories = [
      { value: 'cat-1', label: 'Platform one' },
      { value: 'cat-2', label: 'Platform two' },
    ]
    return store.skillCategories
  })
  return { skillsStore: store }
})

vi.mock('@/store/user', () => ({
  userStore: { loadSkillsUsers: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@/utils/filters', () => ({
  checkEmptyFilters: () => true,
}))

describe('SkillsFilters — project search debounce', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
    capturedOnProjectFilter = () => {}
  })

  it('debounces project search: rapid keystrokes produce a single request after 1 second', async () => {
    vi.useFakeTimers()

    render(
      <SkillsFiltersComponent
        onFilterChange={vi.fn()}
        filters={{} as SkillsFilters}
        activeScope="all"
      />
    )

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

let mockMcpEnabled = true
vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => [mockMcpEnabled, true],
}))

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    searchConfigs: vi.fn().mockResolvedValue([
      { id: 'mcp-1', name: 'GitHub MCP' },
      { id: 'mcp-2', name: 'Jira MCP' },
    ]),
    getCachedConfig: vi.fn(),
    getConfig: vi.fn(),
  },
}))

describe('SkillsFilters — MCP Servers filter', () => {
  beforeEach(() => {
    mockMcpEnabled = true
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('includes an MCP SERVERS multiselect definition sourced from mcpStore, after categories', async () => {
    render(
      <SkillsFiltersComponent
        onFilterChange={vi.fn()}
        filters={{} as SkillsFilters}
        activeScope="all"
      />
    )
    await act(async () => {})

    const categoriesIndex = capturedFilterDefinitions.findIndex((d) => d.name === 'categories')
    const mcpIndex = capturedFilterDefinitions.findIndex((d) => d.name === 'mcp_config_ids')
    const createdByIndex = capturedFilterDefinitions.findIndex((d) => d.name === 'created_by')
    expect(mcpIndex).toBeGreaterThan(categoriesIndex)
    expect(mcpIndex).toBeLessThan(createdByIndex)
    expect(capturedFilterDefinitions[mcpIndex].options).toEqual([
      { label: 'GitHub MCP', value: 'mcp-1' },
      { label: 'Jira MCP', value: 'mcp-2' },
    ])
  })

  it.each(['favorites', 'marketplace'])(
    'hides the MCP SERVERS filter on the %s tab, which never applies it',
    async (scope) => {
      render(
        <SkillsFiltersComponent
          onFilterChange={vi.fn()}
          filters={{} as SkillsFilters}
          activeScope={scope as any}
        />
      )
      await act(async () => {})

      expect(capturedFilterDefinitions.map((d) => d.name)).not.toContain('mcp_config_ids')
    }
  )

  it('hides the MCP SERVERS filter when the MCP feature flag is off', async () => {
    mockMcpEnabled = false
    render(
      <SkillsFiltersComponent
        onFilterChange={vi.fn()}
        filters={{} as SkillsFilters}
        activeScope="all"
      />
    )
    await act(async () => {})

    expect(capturedFilterDefinitions.map((d) => d.name)).not.toContain('mcp_config_ids')
  })
})

describe('SkillsFilters — Categories filter', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it.each(['all', 'marketplace', 'favorites'])(
    'offers exactly the platform categories on the %s tab',
    async (scope) => {
      render(
        <SkillsFiltersComponent
          onFilterChange={vi.fn()}
          filters={{} as SkillsFilters}
          activeScope={scope as any}
        />
      )
      await act(async () => {})

      const categories = capturedFilterDefinitions.find((d) => d.name === 'categories')
      expect(categories.options).toEqual(PLATFORM_CATEGORIES)
    }
  )
})
