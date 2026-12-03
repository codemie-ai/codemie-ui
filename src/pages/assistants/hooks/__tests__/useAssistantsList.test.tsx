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

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockReplace = vi.fn()
const mockPush = vi.fn()

const { mockHashRouter, mockSnapshot } = vi.hoisted(() => ({
  // Mutable so tests can change the pathname and live search mid-flight
  mockHashRouter: {
    state: { location: { pathname: '/assistants/templates', search: '' } },
    navigate: vi.fn(),
  },
  // Render-time snapshot of the query; may be stale relative to the live address
  mockSnapshot: { query: {} as Record<string, string> },
}))

vi.mock('@/hooks/useVueRouter', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useVueRouter')>(
    '@/hooks/useVueRouter'
  )
  return {
    parseSearchParams: actual.parseSearchParams,
    useVueRoute: () => ({ query: {} }),
    useVueRouter: () => ({
      replace: mockReplace,
      push: mockPush,
      currentRoute: { value: { query: mockSnapshot.query } },
    }),
    replace: vi.fn(),
    router: {},
  }
})

vi.mock('@/routerInstance', () => ({ getRouter: () => mockHashRouter }))

const mockLoadAssistants = vi.fn()
vi.mock('@/pages/assistants/hooks/useAssistants', () => ({
  useAssistants: () => ({
    loadAssistants: mockLoadAssistants,
    pagination: { page: 0, perPage: 12, totalPages: 1 },
    assistants: [],
    loading: false,
  }),
}))

const TEMPLATES_SCOPE = 'templates'
const FAVORITES_SCOPE = 'favorites'

function makeNavigationDuringLoad(navigateTo: string): {
  settle: () => void
  promise: Promise<void>
} {
  let settle!: () => void
  const promise = new Promise<void>((resolve) => {
    settle = () => {
      mockHashRouter.state.location.pathname = navigateTo
      resolve()
    }
  })
  return { settle, promise }
}

describe('useAssistantsList', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHashRouter.state.location.pathname = '/assistants/templates'
    mockHashRouter.state.location.search = ''
    mockSnapshot.query = {}
  })

  const getHook = async (scope = TEMPLATES_SCOPE) => {
    const { useAssistantsList } = await import('../useAssistantsList')
    return renderHook(() => useAssistantsList({ scope, filterValues: {} }))
  }

  describe('updateURL after fetch', () => {
    it('calls router.replace when pathname has not changed after fetch', async () => {
      mockLoadAssistants.mockResolvedValue(undefined)

      const { result } = await getHook()

      await act(async () => {
        await result.current.loadAssistantsList({ page: 0 })
      })

      expect(mockReplace).toHaveBeenCalledTimes(1)
    })

    it('skips router.replace when user navigates away during the API call', async () => {
      const { settle, promise } = makeNavigationDuringLoad('/assistants')
      mockLoadAssistants.mockReturnValue(promise)

      const { result } = await getHook()

      const loadPromise = result.current.loadAssistantsList()
      settle()
      await loadPromise

      expect(mockReplace).not.toHaveBeenCalled()
    })

    it('skips router.replace for favorites scope even when pathname is unchanged', async () => {
      mockLoadAssistants.mockResolvedValue(undefined)
      mockHashRouter.state.location.pathname = '/favorites'

      const { result } = await getHook(FAVORITES_SCOPE)

      await act(async () => {
        await result.current.loadAssistantsList()
      })

      expect(mockReplace).not.toHaveBeenCalled()
    })
  })

  describe('stale URL params do not bleed after quick tab switch', () => {
    it('does not write URL params when navigation away happens before API resolves', async () => {
      const originalPath = '/assistants/templates'
      const { settle, promise } = makeNavigationDuringLoad('/assistants')
      mockLoadAssistants.mockReturnValue(promise)

      const { result } = await getHook()
      expect(mockHashRouter.state.location.pathname).toBe(originalPath)

      const loadPromise = result.current.loadAssistantsList()
      settle()
      await loadPromise

      expect(mockReplace).not.toHaveBeenCalled()
    })
  })

  describe('updateURL reads the live address', () => {
    it('drops params that are only present in the stale render snapshot', async () => {
      mockLoadAssistants.mockResolvedValue(undefined)
      mockSnapshot.query = { mcp_config_ids: 'x' }
      mockHashRouter.state.location.search = ''

      const { result } = await getHook()
      await act(async () => {
        await result.current.loadAssistantsList({ page: 0 })
      })

      expect(mockReplace).toHaveBeenCalledWith({ query: {} })
    })

    it('keeps live params and adds page and per_page', async () => {
      mockLoadAssistants.mockResolvedValue(undefined)
      mockHashRouter.state.location.search = '?project=a&mcp_config_ids=b'

      const { result } = await getHook()
      await act(async () => {
        await result.current.loadAssistantsList({ page: 1, perPage: 24 })
      })

      expect(mockReplace).toHaveBeenCalledWith({
        query: { project: 'a', mcp_config_ids: 'b', page: '2', per_page: '24' },
      })
    })

    it('passes repeated live keys through as arrays', async () => {
      mockLoadAssistants.mockResolvedValue(undefined)
      mockHashRouter.state.location.search = '?mcp_config_ids=a&mcp_config_ids=b'

      const { result } = await getHook()
      await act(async () => {
        await result.current.loadAssistantsList({ page: 0 })
      })

      expect(mockReplace).toHaveBeenCalledWith({ query: { mcp_config_ids: ['a', 'b'] } })
    })

    it('removes live page and per_page when loading page 0 with default per page', async () => {
      mockLoadAssistants.mockResolvedValue(undefined)
      mockHashRouter.state.location.search = '?page=3&per_page=24'

      const { result } = await getHook()
      await act(async () => {
        await result.current.loadAssistantsList({ page: 0, perPage: 12 })
      })

      expect(mockReplace).toHaveBeenCalledWith({ query: {} })
    })
  })

  describe('overlapping loads', () => {
    const deferred = () => {
      let resolve!: () => void
      const promise = new Promise<void>((r) => {
        resolve = r
      })
      return { promise, resolve }
    }

    it('writes once, from the newer load, when the older one resolves last', async () => {
      const a = deferred()
      const b = deferred()
      mockLoadAssistants.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)

      const { result } = await getHook()
      let loadA!: Promise<void>
      let loadB!: Promise<void>
      await act(async () => {
        loadA = result.current.loadAssistantsList({ page: 0 })
        loadB = result.current.loadAssistantsList({ page: 1 })
        b.resolve()
        await loadB
        a.resolve()
        await loadA
      })

      expect(mockReplace).toHaveBeenCalledTimes(1)
      expect(mockReplace).toHaveBeenCalledWith({ query: { page: '2' } })
    })

    it('does not write for the older load when it resolves first', async () => {
      const a = deferred()
      const b = deferred()
      mockLoadAssistants.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)

      const { result } = await getHook()
      let loadA!: Promise<void>
      let loadB!: Promise<void>
      await act(async () => {
        loadA = result.current.loadAssistantsList({ page: 0 })
        loadB = result.current.loadAssistantsList({ page: 1 })
        a.resolve()
        await loadA
      })
      expect(mockReplace).not.toHaveBeenCalled()

      await act(async () => {
        b.resolve()
        await loadB
      })
      expect(mockReplace).toHaveBeenCalledTimes(1)
      expect(mockReplace).toHaveBeenCalledWith({ query: { page: '2' } })
    })
  })
})
