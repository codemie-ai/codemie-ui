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

import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSkillsFilters } from '@/pages/skills/hooks/useSkillsFilters'
import { getFilters, setFilters } from '@/utils/filters'

let mockFlag: [boolean, boolean] = [true, true]
vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => mockFlag,
}))

vi.mock('@/utils/filters', () => ({
  FILTER_ENTITY: { SKILLS: 'skills' },
  getFilters: vi.fn(),
  setFilters: vi.fn(),
}))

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
