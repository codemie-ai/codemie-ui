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

import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSkillsFilters } from '@/pages/skills/hooks/useSkillsFilters'
import { skillsStore } from '@/store/skills'
import { resetCategoriesRefresh } from '@/utils/categoryFilters'
import { getFilters, removeFilterValues, setFilters } from '@/utils/filters'

let mockFlag: [boolean, boolean] = [true, true]
vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => mockFlag,
}))

vi.mock('@/utils/filters', () => ({
  FILTER_ENTITY: { SKILLS: 'skills' },
  getFilters: vi.fn(),
  setFilters: vi.fn(),
  removeFilterValues: vi.fn(),
}))

vi.mock('@/store/skills', async () => {
  const { proxy } = await import('valtio')
  return {
    skillsStore: proxy({ skillCategories: [] as unknown[], fetchSkillCategories: vi.fn() }),
  }
})

const setCachedCategories = (...ids: string[]) => {
  skillsStore.skillCategories = ids.map((id) => ({ value: id, label: id }))
}

describe('useSkillsFilters and the MCP Connect flag', () => {
  const render = () => renderHook(() => useSkillsFilters({ scope: 'project' }))

  beforeEach(() => {
    vi.clearAllMocks()
    mockFlag = [true, true]
    vi.mocked(getFilters).mockReturnValue({ search: 'a', mcp_config_ids: ['mcp-1'] })
  })

  it('keeps the saved MCP filter while MCP Connect is on', () => {
    const { result } = render()

    expect(result.current.filters.mcp_config_ids).toEqual(['mcp-1'])
    expect(setFilters).not.toHaveBeenCalled()
  })

  it('keeps the saved MCP filter until the flags are loaded', () => {
    mockFlag = [false, false]

    const { result } = render()

    expect(result.current.filters.mcp_config_ids).toEqual(['mcp-1'])
    expect(setFilters).not.toHaveBeenCalled()
  })

  it('ignores and removes the saved MCP filter when MCP Connect is off', () => {
    mockFlag = [false, true]

    const { result } = render()

    expect(result.current.filters.mcp_config_ids).toEqual([])
    expect(result.current.filters.search).toBe('a')
    expect(setFilters).toHaveBeenCalledWith('skills.project', { search: 'a' })
  })
})

describe('useSkillsFilters stale category cleanup', () => {
  const render = () => renderHook(() => useSkillsFilters({ scope: 'project' }))
  const fetchCategories = vi.mocked(skillsStore.fetchSkillCategories)
  let saved: Record<string, unknown>

  beforeEach(() => {
    vi.clearAllMocks()
    resetCategoriesRefresh()
    mockFlag = [true, true]
    setCachedCategories()
    saved = { categories: ['gone', 'ok'] }
    vi.mocked(getFilters).mockImplementation(() => saved as never)
    vi.mocked(removeFilterValues).mockImplementation((_key, _field, values) => {
      saved = {
        ...saved,
        categories: (saved.categories as string[]).filter((id) => !values.includes(id)),
      }
    })
  })

  it('removes only the id a fresh list also lacks and re-syncs the list filters', async () => {
    fetchCategories.mockImplementation(async () => {
      setCachedCategories('ok')
      return []
    })

    const { result } = render()

    await waitFor(() =>
      expect(removeFilterValues).toHaveBeenCalledWith('skills.project', 'categories', ['gone'])
    )
    await waitFor(() => expect(result.current.filters.categories).toEqual(['ok']))
    expect(fetchCategories).toHaveBeenCalledWith({ skipErrorHandling: true })
  })

  it('removes nothing when the fetch fails or returns no list', async () => {
    fetchCategories.mockRejectedValue(new Error('no list'))

    const { result } = render()

    await waitFor(() => expect(fetchCategories).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(removeFilterValues).not.toHaveBeenCalled()
    expect(result.current.filters.categories).toEqual(['gone', 'ok'])
  })

  it('confirms with one fetch when the startup cache loaded without the id, and keeps it', async () => {
    setCachedCategories('ok')
    saved = { categories: ['new', 'ok'] }
    fetchCategories.mockImplementation(async () => {
      setCachedCategories('ok', 'new')
      return []
    })

    const { result } = render()

    await waitFor(() => expect(fetchCategories).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(removeFilterValues).not.toHaveBeenCalled()
    expect(result.current.filters.categories).toEqual(['new', 'ok'])
  })

  it('does not fetch when every saved id is already known', async () => {
    setCachedCategories('gone', 'ok')

    render()

    await Promise.resolve()
    expect(fetchCategories).not.toHaveBeenCalled()
    expect(removeFilterValues).not.toHaveBeenCalled()
  })
})
