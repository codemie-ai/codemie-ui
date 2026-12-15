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

import { renderHook, act } from '@testing-library/react'
import { useSnapshot } from 'valtio'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { mcpStore } from '@/store/mcp'
import { userStore } from '@/store/user'
import { MCPConfig, MCPFilters } from '@/types/entity/mcp'
import toaster from '@/utils/toaster'

import { useMCPManagement } from '../useMCPManagement'

const serverA = { id: 'a', name: 'Server A' } as MCPConfig
const serverB = { id: 'b', name: 'Server B' } as MCPConfig

vi.mock('valtio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('valtio')>()
  return {
    ...actual,
    useSnapshot: vi.fn(),
  }
})

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    pagination: { page: 0, perPage: 10, totalPages: 0, totalCount: 0 },
    indexConfigs: vi.fn().mockResolvedValue([]),
    cloneConfigFromForm: vi.fn(),
    updateConfig: vi.fn(),
    createConfig: vi.fn(),
    deleteConfig: vi.fn(),
    refreshConfigs: vi.fn(),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const mockUseSnapshot = vi.mocked(useSnapshot)

const nameAsc = { sortKey: 'name', sortOrder: 'asc' }

const baseServer: MCPConfig = {
  id: 'server-1',
  name: 'Server One',
  categories: [],
  required_env_vars: [],
  user_id: 'user-1',
  project: 'project-1',
  is_public: false,
  is_system: false,
  is_active: true,
  linked_assistants_count: null,
  linked_skills_count: null,
  linked_workflows_count: null,
}

describe('useMCPManagement - clone flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('opens the modal in clone mode immediately, with no record created and no store call', () => {
    const { result } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleCloneMenuClick(baseServer)
    })

    expect(mcpStore.cloneConfigFromForm).not.toHaveBeenCalled()
    expect(result.current.showModal).toBe(true)
    expect(result.current.modalMode).toBe('clone')
    expect(result.current.cloneSource).toEqual(baseServer)
  })

  it('sets activeCloneId to the open row and clears it on close, leaving other rows unaffected', () => {
    const otherServer: MCPConfig = { ...baseServer, id: 'server-2' }
    const { result } = renderHook(() => useMCPManagement())

    expect(result.current.activeCloneId).toBeNull()

    act(() => {
      result.current.handleCloneMenuClick(baseServer)
    })

    expect(result.current.activeCloneId).toBe('server-1')
    expect(result.current.activeCloneId).not.toBe(otherServer.id)

    act(() => {
      result.current.handleModalClose()
    })

    expect(result.current.activeCloneId).toBeNull()
  })

  it('submits via cloneConfigFromForm exactly once in clone mode, not createConfig/updateConfig', async () => {
    vi.mocked(mcpStore.cloneConfigFromForm).mockResolvedValue({ ...baseServer, id: 'server-2' })
    const { result } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleCloneMenuClick(baseServer)
    })

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'My Clone' })
    })

    expect(mcpStore.cloneConfigFromForm).toHaveBeenCalledTimes(1)
    expect(mcpStore.cloneConfigFromForm).toHaveBeenCalledWith('server-1', {
      name: 'My Clone',
    })
    expect(mcpStore.createConfig).not.toHaveBeenCalled()
    expect(mcpStore.updateConfig).not.toHaveBeenCalled()
  })
})

describe('useMCPManagement - sort', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
  })

  it('loads on mount with the default name ascending sort', () => {
    const { result } = renderHook(() => useMCPManagement())

    expect(mcpStore.indexConfigs).toHaveBeenCalledWith({}, 0, 10, {
      sortKey: 'name',
      sortOrder: 'asc',
    })
    expect(result.current.sort).toEqual({ sortKey: 'name', sortOrder: 'asc' })
  })

  it('resets to the default page on mount when the store holds a stale page', () => {
    mockUseSnapshot.mockReturnValue({
      ...mcpStore,
      pagination: { ...mcpStore.pagination, page: 3 },
    } as unknown as typeof mcpStore)

    renderHook(() => useMCPManagement())

    expect(mcpStore.indexConfigs).toHaveBeenCalledTimes(1)
    expect(mcpStore.indexConfigs).toHaveBeenCalledWith({}, 0, 10, {
      sortKey: 'name',
      sortOrder: 'asc',
    })
  })

  it('cycles the name sort asc -> desc -> none -> asc, always requesting page 0', () => {
    const { result } = renderHook(() => useMCPManagement())
    vi.mocked(mcpStore.indexConfigs).mockClear()

    act(() => {
      result.current.onSort('name')
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, {
      sortKey: 'name',
      sortOrder: 'desc',
    })
    expect(result.current.sort).toEqual({ sortKey: 'name', sortOrder: 'desc' })

    act(() => {
      result.current.onSort('name')
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, {
      sortKey: undefined,
      sortOrder: undefined,
    })
    expect(result.current.sort.sortKey).toBeUndefined()
    expect(result.current.sort.sortOrder).toBeUndefined()

    act(() => {
      result.current.onSort('name')
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, {
      sortKey: 'name',
      sortOrder: 'asc',
    })
    expect(result.current.sort).toEqual({ sortKey: 'name', sortOrder: 'asc' })
  })

  it('keeps the active sort when the page changes', () => {
    const { result } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.onSort('name')
    })
    vi.mocked(mcpStore.indexConfigs).mockClear()

    act(() => {
      result.current.handlePageChange(2)
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 2, 10, {
      sortKey: 'name',
      sortOrder: 'desc',
    })

    act(() => {
      result.current.handlePageChange(0, 50)
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 50, {
      sortKey: 'name',
      sortOrder: 'desc',
    })
  })
})

describe('useMCPManagement - submit warnings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
  })

  it('shows a toaster info when the update response has a placeholder_value_present warning', async () => {
    const server: MCPConfig = { ...baseServer }
    vi.mocked(mcpStore.updateConfig).mockResolvedValue({
      ...server,
      warnings: [{ code: 'placeholder_value_present', message: 'Re-enter the token' }],
    })

    const { result } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleEditServer(server)
    })

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'Server One' })
    })

    expect(toaster.info).toHaveBeenCalledWith('Re-enter the token')
  })

  it('does not show a toaster info when the update response has no warnings', async () => {
    const server: MCPConfig = { ...baseServer }
    vi.mocked(mcpStore.updateConfig).mockResolvedValue({
      ...server,
      warnings: [],
    })

    const { result } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleEditServer(server)
    })

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'Server One' })
    })

    expect(toaster.info).not.toHaveBeenCalled()
  })
})

describe('useMCPManagement - refetch after save', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
  })

  it('refetches with the active sort after create', async () => {
    vi.mocked(mcpStore.createConfig).mockResolvedValue({ ...baseServer })
    const { result } = renderHook(() => useMCPManagement())
    vi.mocked(mcpStore.indexConfigs).mockClear()

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'New' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, nameAsc)
  })

  it('refetches with the active sort after clone', async () => {
    vi.mocked(mcpStore.cloneConfigFromForm).mockResolvedValue({ ...baseServer, id: 'server-2' })
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.handleCloneMenuClick(baseServer)
    })
    vi.mocked(mcpStore.indexConfigs).mockClear()

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'My Clone' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, nameAsc)
  })

  it('reloads the current page through the store refresh after edit', async () => {
    vi.mocked(mcpStore.updateConfig).mockResolvedValue({ ...baseServer })
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.handleEditServer(baseServer)
    })
    vi.mocked(mcpStore.indexConfigs).mockClear()

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'Server One' })
    })

    expect(mcpStore.refreshConfigs).toHaveBeenLastCalledWith({ search: undefined }, nameAsc)
    expect(mcpStore.indexConfigs).not.toHaveBeenCalled()
  })

  it('refetches with the changed sort after a sort change', async () => {
    vi.mocked(mcpStore.createConfig).mockResolvedValue({ ...baseServer })
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.onSort('name')
    })
    vi.mocked(mcpStore.indexConfigs).mockClear()

    await act(async () => {
      await result.current.handleModalSubmit({ name: 'New' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, {
      sortKey: 'name',
      sortOrder: 'desc',
    })
  })

  it('still resolves and closes the modal when the refetch fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(mcpStore.createConfig).mockResolvedValue({ ...baseServer })
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.handleAddMCPServer()
    })
    expect(result.current.showModal).toBe(true)
    vi.mocked(mcpStore.indexConfigs).mockRejectedValueOnce(new Error('network'))

    await act(async () => {
      await expect(result.current.handleModalSubmit({ name: 'New' })).resolves.toBeUndefined()
    })

    expect(result.current.showModal).toBe(false)
  })
})

// Unit tests mock valtio's useSnapshot to a pass-through (see src/setupTests.unit.ts), so a raw
// mcpStore mutation does not itself trigger a re-render; rerender() forces the hook to re-read
// the store, which is enough to prove the derivation logic below.
describe('useMCPManagement details panel', () => {
  beforeEach(() => {
    vi.spyOn(mcpStore, 'indexConfigs').mockResolvedValue([])
    mcpStore.configs = [serverA, serverB]
  })

  it('retains the last-known server snapshot when its config leaves the list while the panel is open', () => {
    const { result, rerender } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleViewDetails(serverA)
    })
    expect(result.current.detailsServer?.id).toBe('a')

    act(() => {
      mcpStore.configs = [serverB]
    })
    rerender()

    expect(result.current.detailsServer?.id).toBe('a')
  })

  it('clears the retained snapshot once the panel is explicitly closed', () => {
    const { result, rerender } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleViewDetails(serverA)
    })
    act(() => {
      mcpStore.configs = [serverB]
    })
    rerender()
    act(() => {
      result.current.handleCloseDetails()
    })

    expect(result.current.detailsServer).toBeNull()
  })

  it('still reflects live updates (e.g. a renamed config) while the config stays in the list', () => {
    const { result, rerender } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.handleViewDetails(serverA)
    })
    act(() => {
      mcpStore.configs = [{ ...serverA, name: 'Renamed' } as MCPConfig, serverB]
    })
    rerender()

    expect(result.current.detailsServer?.name).toBe('Renamed')
  })
})

describe('useMCPManagement delete flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
  })

  it('shows exactly one toast on refusal, keeps the panel open and does not reject', async () => {
    vi.mocked(mcpStore.deleteConfig).mockRejectedValueOnce({
      parsedError: { message: 'conflict', details: { linked_assistants_count: 2 } },
    })
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.handleViewDetails(serverA)
    })

    let deleted: boolean | undefined
    await act(async () => {
      deleted = await result.current.handleDeleteFromDetails(serverA)
    })

    expect(deleted).toBe(false)
    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(toaster.error).toHaveBeenCalledWith('Cannot delete: used by 2 assistants')
    expect(result.current.detailsServer?.id).toBe('a')
  })

  it('closes the panel on success', async () => {
    vi.mocked(mcpStore.deleteConfig).mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.handleViewDetails(serverA)
    })

    await act(async () => {
      await result.current.handleDeleteFromDetails(serverA)
    })

    expect(toaster.error).not.toHaveBeenCalled()
    expect(result.current.detailsServer).toBeNull()
  })
})

describe('useMCPManagement search', () => {
  const delay = 300

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
    ;(mcpStore as unknown as { filters: object }).filters = { is_public: true }
    userStore.user = { isAdmin: true } as any
  })

  afterEach(() => {
    vi.useRealTimers()
    userStore.user = null
  })

  it('applies a debounced search as the per-call filter and resets to page 0', async () => {
    const { result } = renderHook(() => useMCPManagement())
    expect(mcpStore.indexConfigs).toHaveBeenCalledTimes(1)

    act(() => {
      result.current.setSearchText('abc')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    expect(mcpStore.indexConfigs).toHaveBeenCalledTimes(2)
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({ search: 'abc' }, 0, 10, nameAsc)
  })

  it('applies only the last text typed inside one debounce window', () => {
    const { result } = renderHook(() => useMCPManagement())

    act(() => {
      result.current.setSearchText('a')
    })
    act(() => {
      vi.advanceTimersByTime(100)
    })
    act(() => {
      result.current.setSearchText('ab')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    const searches = vi.mocked(mcpStore.indexConfigs).mock.calls.map((call) => call[0]?.search)
    expect(searches).toContain('ab')
    expect(searches).not.toContain('a')
  })

  it('returns to page 0 when a search is applied from a later page', async () => {
    const { result } = renderHook(() => useMCPManagement())
    await act(async () => {
      await result.current.handlePageChange(2, 10)
    })

    act(() => {
      result.current.setSearchText('abc')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({ search: 'abc' }, 0, 10, nameAsc)
  })

  it('sends no search when the text is whitespace only', () => {
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.setSearchText('abc')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    act(() => {
      result.current.setSearchText('   ')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    const last = vi.mocked(mcpStore.indexConfigs).mock.calls.at(-1)
    expect(last?.[0]?.search).toBeUndefined()
    expect(last?.[1]).toBe(0)
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, nameAsc)
  })

  it('sends search for a non-admin user and never sends sort_by_usage', () => {
    userStore.user = { isAdmin: false, isMaintainer: false } as any
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.setSearchText('abc')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    const last = vi.mocked(mcpStore.indexConfigs).mock.calls.at(-1)
    expect(last?.[0]?.search).toBe('abc')
    expect(last?.[0]).not.toHaveProperty('sort_by_usage')
  })

  it('keeps the active search when the usage sort changes', () => {
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.setSearchText('abc')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    act(() => {
      result.current.onSort('assignments')
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith(
      { sort_by_usage: 'asc', search: 'abc' },
      0,
      10,
      undefined
    )
  })

  it('leaves the shared store filters untouched while searching', () => {
    const before = structuredClone((mcpStore as unknown as { filters: object }).filters)
    const { result } = renderHook(() => useMCPManagement())
    act(() => {
      result.current.setSearchText('abc')
    })
    act(() => {
      vi.advanceTimersByTime(delay)
    })

    expect((mcpStore as unknown as { filters: object }).filters).toEqual(before)
  })
})

describe('useMCPManagement usage sort', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    vi.mocked(mcpStore.indexConfigs).mockResolvedValue([])
    userStore.user = { isAdmin: true } as any
  })

  afterEach(() => {
    userStore.user = null
  })

  it('sends sort_by_usage instead of sort_by for the assignments column, keeping it across pages', async () => {
    const { result } = renderHook(() => useMCPManagement())

    await act(async () => {
      result.current.onSort('assignments')
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith(
      { sort_by_usage: 'asc' },
      0,
      10,
      undefined
    )

    await act(async () => {
      result.current.handlePageChange(2)
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith(
      { sort_by_usage: 'asc' },
      2,
      10,
      undefined
    )
  })

  it('cycles assignments asc -> desc -> none', async () => {
    const { result } = renderHook(() => useMCPManagement())

    await act(async () => {
      result.current.onSort('assignments')
    })
    await act(async () => {
      result.current.onSort('assignments')
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith(
      { sort_by_usage: 'desc' },
      0,
      10,
      undefined
    )

    await act(async () => {
      result.current.onSort('assignments')
    })
    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, {
      sortKey: undefined,
      sortOrder: undefined,
    })
  })

  it('never sends sort_by_usage for a user who is neither admin nor maintainer', async () => {
    userStore.user = { isAdmin: false, isMaintainer: false } as any
    const { result } = renderHook(() => useMCPManagement())

    await act(async () => {
      result.current.onSort('assignments')
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 0, 10, undefined)
  })
})

describe('useMCPManagement post-mutation reload', () => {
  const perPage = 10
  const debounceDelay = 300
  let rows: MCPConfig[]

  const row = (id: string, name: string) => ({ ...baseServer, id, name } as MCPConfig)

  // Fake backend for GET /v1/mcp-configs: filters by name (case-insensitive) and pages the matches,
  // and reports the page count for those matches. The store's delete does not recompute it, so the
  // hook's reload is what must correct the page.
  const serveIndex = (filters: MCPFilters, page: number, size: number) => {
    const matching = rows.filter(
      (item) => !filters.search || item.name.toLowerCase().includes(filters.search.toLowerCase())
    )
    const slice = matching.slice(page * size, (page + 1) * size)
    mcpStore.configs = slice
    mcpStore.pagination = {
      page,
      perPage: size,
      totalPages: Math.ceil(matching.length / size),
      totalCount: matching.length,
    }
    return slice
  }

  const applySearchText = (
    result: { current: ReturnType<typeof useMCPManagement> },
    text: string
  ) => {
    act(() => {
      result.current.setSearchText(text)
    })
    act(() => {
      vi.advanceTimersByTime(debounceDelay)
    })
  }

  const numberedRows = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      row(`id-${index + 1}`, `Server ${String(index + 1).padStart(2, '0')}`)
    )

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    mockUseSnapshot.mockReturnValue(mcpStore as unknown as typeof mcpStore)
    userStore.user = { isAdmin: true } as any
    rows = []

    vi.mocked(mcpStore.indexConfigs).mockImplementation(async (filters, page, size) =>
      serveIndex(filters ?? {}, page ?? 0, size ?? perPage)
    )
    vi.mocked(mcpStore.createConfig).mockImplementation(async (data) => {
      const created = row(`new-${rows.length + 1}`, data.name ?? 'New')
      rows = [created, ...rows]
      return created
    })
    vi.mocked(mcpStore.cloneConfigFromForm).mockImplementation(async (_id, data) => {
      const cloned = row(`clone-${rows.length + 1}`, data.name ?? 'Clone')
      rows = [cloned, ...rows]
      return cloned
    })
    vi.mocked(mcpStore.updateConfig).mockImplementation(async (id, data) => {
      rows = rows.map((item) => (item.id === id ? ({ ...item, ...data } as MCPConfig) : item))
      return rows.find((item) => item.id === id) as MCPConfig
    })
    vi.mocked(mcpStore.deleteConfig).mockImplementation(async (id) => {
      rows = rows.filter((item) => item.id !== id)
    })
    // Mirrors the store action: reload the store's current page with the given filters.
    vi.mocked(mcpStore.refreshConfigs).mockImplementation((filters, sort) =>
      mcpStore.indexConfigs(
        filters ?? {},
        mcpStore.pagination.page,
        mcpStore.pagination.perPage,
        sort
      )
    )
  })

  it('reloads through the store refresh action, not by reading the raw page in the hook', async () => {
    rows = numberedRows(21)
    const { result } = renderHook(() => useMCPManagement())
    await act(async () => {
      await result.current.handlePageChange(1, perPage)
    })

    await act(async () => {
      await result.current.handleDeleteServer(mcpStore.configs[0])
    })

    expect(mcpStore.refreshConfigs).toHaveBeenCalledWith({ search: undefined }, nameAsc)
  })

  it('reloads the full catalog when the search is cleared while a delete is still in flight', async () => {
    rows = [row('1', 'GitHub Server'), row('2', 'Slack Bot')]
    const { result } = renderHook(() => useMCPManagement())
    applySearchText(result, 'git')
    expect(mcpStore.configs.map((item) => item.id)).toEqual(['1'])

    // The delete stays in flight until released below.
    let finishDelete!: () => void
    vi.mocked(mcpStore.deleteConfig).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishDelete = () => {
            rows = rows.filter((item) => item.id !== '1')
            resolve()
          }
        })
    )
    let deletion!: Promise<boolean>
    act(() => {
      deletion = result.current.handleDeleteServer(rows[0])
    })

    act(() => {
      result.current.clearSearch()
    })
    act(() => {
      vi.advanceTimersByTime(debounceDelay)
    })
    expect(result.current.activeSearch).toBeUndefined()

    await act(async () => {
      finishDelete()
      await deletion
    })

    expect(mcpStore.refreshConfigs).toHaveBeenLastCalledWith({ search: undefined }, nameAsc)
    expect(mcpStore.configs.map((item) => item.id)).toEqual(['2'])
  })

  it('skips the post-delete refresh when the admin leaves before the delete finishes', async () => {
    rows = [row('1', 'GitHub Server'), row('2', 'Slack Bot')]
    const { result, unmount } = renderHook(() => useMCPManagement())

    let finishDelete!: () => void
    vi.mocked(mcpStore.deleteConfig).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishDelete = resolve
        })
    )
    vi.mocked(mcpStore.refreshConfigs).mockClear()
    let deletion!: Promise<boolean>
    act(() => {
      deletion = result.current.handleDeleteServer(rows[0])
    })

    unmount()
    await act(async () => {
      finishDelete()
      await deletion
    })

    expect(mcpStore.refreshConfigs).not.toHaveBeenCalled()
  })

  it('clears the search and restores the full list after the debounce', async () => {
    rows = [row('1', 'GitHub Server'), row('2', 'Slack Bot')]
    const { result } = renderHook(() => useMCPManagement())
    applySearchText(result, 'git')
    expect(mcpStore.configs.map((item) => item.id)).toEqual(['1'])

    act(() => {
      result.current.clearSearch()
    })
    expect(result.current.searchText).toBe('')
    act(() => {
      vi.advanceTimersByTime(debounceDelay)
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith(
      { search: undefined },
      0,
      perPage,
      nameAsc
    )
    expect(mcpStore.configs.map((item) => item.id)).toEqual(['1', '2'])
    expect(result.current.activeSearch).toBeUndefined()
  })

  afterEach(() => {
    vi.useRealTimers()
    userStore.user = null
  })

  it('reloads with the active search after a create, so a non-matching row is dropped', async () => {
    rows = [row('1', 'GitHub Server'), row('2', 'Slack Bot')]
    const { result } = renderHook(() => useMCPManagement())
    applySearchText(result, 'git')
    vi.mocked(mcpStore.indexConfigs).mockClear()

    act(() => {
      result.current.handleAddMCPServer()
    })
    await act(async () => {
      await result.current.handleModalSubmit({ name: 'Slack Clone' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({ search: 'git' }, 0, perPage, nameAsc)
    expect(mcpStore.configs.map((item) => item.name)).toEqual(['GitHub Server'])
    expect(mcpStore.pagination.totalCount).toBe(1)
  })

  it('reloads with the active search and usage sort after a clone', async () => {
    rows = [row('1', 'GitHub Server'), row('2', 'Slack Bot')]
    const { result } = renderHook(() => useMCPManagement())
    applySearchText(result, 'git')
    act(() => {
      result.current.onSort('assignments')
    })
    vi.mocked(mcpStore.indexConfigs).mockClear()

    act(() => {
      result.current.handleCloneMenuClick(rows[0])
    })
    await act(async () => {
      await result.current.handleModalSubmit({ name: 'GitHub Clone' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith(
      { sort_by_usage: 'asc', search: 'git' },
      0,
      perPage,
      undefined
    )
    expect(mcpStore.configs.map((item) => item.name)).toEqual(['GitHub Clone', 'GitHub Server'])
    expect(mcpStore.pagination.totalCount).toBe(2)
  })

  it('drops a renamed server from the active search results after an edit', async () => {
    rows = [row('1', 'GitHub Server'), row('2', 'Slack Bot')]
    const { result } = renderHook(() => useMCPManagement())
    applySearchText(result, 'git')
    expect(mcpStore.configs.map((item) => item.id)).toEqual(['1'])

    act(() => {
      result.current.handleEditServer(rows[0])
    })
    await act(async () => {
      await result.current.handleModalSubmit({ name: 'Slack Server' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({ search: 'git' }, 0, perPage, nameAsc)
    expect(mcpStore.configs).toEqual([])
    expect(mcpStore.pagination.totalCount).toBe(0)
  })

  it('keeps the current page after an edit', async () => {
    rows = numberedRows(21)
    const { result } = renderHook(() => useMCPManagement())
    await act(async () => {
      await result.current.handlePageChange(1, perPage)
    })

    act(() => {
      result.current.handleEditServer(mcpStore.configs[0])
    })
    await act(async () => {
      await result.current.handleModalSubmit({ name: 'Renamed Server' })
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 1, perPage, nameAsc)
    expect(mcpStore.pagination.page).toBe(1)
    expect(mcpStore.configs.map((item) => item.name)).toContain('Renamed Server')
  })

  it('keeps the current page after a delete when rows remain on it', async () => {
    rows = numberedRows(25)
    const { result } = renderHook(() => useMCPManagement())
    await act(async () => {
      await result.current.handlePageChange(1, perPage)
    })

    await act(async () => {
      await result.current.handleDeleteServer(mcpStore.configs[0])
    })

    expect(mcpStore.indexConfigs).toHaveBeenLastCalledWith({}, 1, perPage, nameAsc)
    expect(mcpStore.pagination.page).toBe(1)
    expect(mcpStore.pagination.totalPages).toBe(3)
    expect(mcpStore.configs).toHaveLength(perPage)
  })
})
