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

import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { favoritesStore } from '@/store/favorites'
import { mcpStore } from '@/store/mcp'
import { preferencesStore } from '@/store/preferences'
import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { skillsStore } from '@/store/skills'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { SkillVisibility } from '@/types/entity/skill'

describe('SkillsListPage - Integration', () => {
  describe('Favorites', () => {
    afterEach(() => {
      preferencesStore.preferences = null
    })

    it('fills the favorite button when preferences arrive after the list, without refetching it', async () => {
      const countSkillListCalls = () =>
        (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
          ([url, init]) => String(url).includes('v1/skills') && (init?.method ?? 'GET') === 'GET'
        ).length
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/skills', {
        data: [
          {
            id: 'skill-1',
            name: 'Test Skill',
            description: 'A test skill',
            content: 'Skill content',
            project: 'test-project',
            visibility: SkillVisibility.PROJECT,
            categories: [],
            version: '1.0.0',
          },
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })

      renderPage('/skills')

      await waitFor(() => {
        expect(screen.getByText('Test Skill')).toBeInTheDocument()
      })
      expect(await screen.findByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      const listCallsBefore = countSkillListCalls()

      act(() => {
        preferencesStore.preferences = {
          user_id: 'test-user-id',
          pinned_assistants: [],
          favorites: { assistants: [], skills: ['skill-1'], workflows: [] },
        }
      })

      expect(
        await screen.findByRole('button', { name: 'Remove from favorites' })
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
      expect(countSkillListCalls()).toBe(listCallsBefore)
    })
  })

  describe('Project filter display name', () => {
    beforeEach(() => {
      projectDisplayNamesStore.cache = {}
      localStorage.clear()
    })

    it('shows project display name in filter chip on refresh (resolved state)', async () => {
      // Filter key: `test-user-id_filters_skills.project`
      // (FILTERS_PREFIX = 'filters', FILTER_ENTITY.SKILLS = 'skills',
      //  default tab = SkillTab.PROJECT → scope = 'project')
      localStorage.setItem(
        'test-user-id_filters_skills.project',
        JSON.stringify({ project: ['non-roster-proj'] })
      )

      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 'test@example.com',
        name: 'Test User',
        username: 'testuser',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: [],
        projects: [],
      })

      mockAPI('GET', 'v1/skills', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      mockAPI('GET', 'v1/projects/non-roster-proj', {
        name: 'non-roster-proj',
        display_name: 'Non Roster Project',
      })

      renderPage('/skills')

      await waitFor(() => {
        expect(screen.getByText('non-roster-proj (Non Roster Project)')).toBeInTheDocument()
      })
    })
  })

  describe('Created by filter', () => {
    const getRequestedUrls = () =>
      (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.map(([url]) =>
        decodeURIComponent(String(url))
      )
    const getRequestedCreators = () =>
      getRequestedUrls()
        .filter((url) => url.includes('v1/skills?'))
        .map((url) => /"created_by":"([^"]*)"/.exec(url)?.[1] ?? '')

    beforeEach(() => {
      localStorage.clear()
      mockAPI('GET', 'v1/skills', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })
      mockAPI('GET', 'v1/skills/users', [
        { id: 'test-user-id', name: 'Test User', username: 'testuser' },
      ])
      mockAPI('GET', 'v1/skills/categories', [{ label: 'Testing', value: 'testing' }])
      mockAPI('GET', 'v1/mcp-configs', { configs: [], page: 0, per_page: 50, total: 0 })
      mcpStore.clearCache()
    })

    it.each(['/skills/project', '/skills/marketplace'])(
      'requests the list once per "Me" toggle on %s after the categories are loaded again',
      async (path) => {
        const user = userEvent.setup()
        renderPage(path)
        const me = await screen.findByRole('checkbox', { name: 'Me' })
        // The MCP servers load last: a render after the second categories load would hide the loop.
        await waitFor(() =>
          expect(getRequestedUrls().some((url) => url.includes('v1/mcp-configs'))).toBe(true)
        )
        await act(
          () =>
            new Promise((resolve) => {
              setTimeout(resolve)
            })
        )
        await act(async () => {
          await skillsStore.fetchSkillCategories()
        })
        const callsBefore = getRequestedCreators().length

        await user.click(me)
        await waitFor(() => expect(me).toBeChecked())
        await user.click(me)
        await waitFor(() => expect(me).not.toBeChecked())

        expect(getRequestedCreators().slice(callsBefore)).toEqual(['Test User', ''])
      }
    )
  })

  describe('MCP filter hydration and validation', () => {
    const originalLocation = window.location

    beforeEach(() => {
      localStorage.clear()
      mcpStore.clearCache()
    })

    afterEach(() => {
      window.history.pushState({}, '', originalLocation.pathname)
    })

    it('hydrates mcp_config_ids from the URL into the Skills query', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 't@e.com',
        name: 'T',
        username: 't',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: [],
        projects: [],
      })
      mockAPI('GET', 'v1/mcp-configs/mcp-1', { id: 'mcp-1', name: 'GitHub MCP' })
      mockAPI('GET', 'v1/skills', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      // getFiltersFromUrl (src/utils/filters.ts) reads window.location.search directly — it is
      // not synchronized by react-router's in-memory test history, so it must be set explicitly.
      window.history.pushState({}, '', '/skills/project?mcp_config_ids=mcp-1')
      renderPage('/skills/project?mcp_config_ids=mcp-1')

      await waitFor(() => {
        const { calls } = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock
        const skillsCall = calls.find(([input]) => String(input).includes('v1/skills?'))
        expect(skillsCall).toBeDefined()
        expect(decodeURIComponent(String(skillsCall?.[0]))).toContain('"mcp_config_ids":["mcp-1"]')
      })
    })

    it('shows a distinct message when mcp_config_ids references an unknown or inaccessible MCP', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 't@e.com',
        name: 'T',
        username: 't',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: [],
        projects: [],
      })
      mockAPI('GET', 'v1/mcp-configs/unknown-id', { message: 'Not found' }, 404)
      mockAPI('GET', 'v1/skills', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      window.history.pushState({}, '', '/skills/project?mcp_config_ids=unknown-id')
      renderPage('/skills/project?mcp_config_ids=unknown-id')

      await waitFor(() => {
        expect(screen.getByText('This MCP server could not be found.')).toBeInTheDocument()
      })
      expect(screen.queryByText('No skills found.')).not.toBeInTheDocument()
    })

    it('does not leak the MCP-invalid message into the Favorites tab empty state', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 't@e.com',
        name: 'T',
        username: 't',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: [],
        projects: [],
      })
      mockAPI('GET', 'v1/mcp-configs/unknown-id', { message: 'Not found' }, 404)
      mockAPI('GET', 'v1/mcp-configs', { configs: [], page: 0, per_page: 100, total: 0 })
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/skills', {
        data: [],
        page: 0,
        per_page: 12,
        pages: 0,
        total: 0,
      })

      window.history.pushState({}, '', '/skills/favorites?mcp_config_ids=unknown-id')
      renderPage('/skills/favorites?mcp_config_ids=unknown-id')

      await waitFor(() => {
        expect(favoritesStore.skillsPagination.totalCount).toBe(0)
      })

      expect(screen.queryByText('This MCP server could not be found.')).not.toBeInTheDocument()
      expect(screen.getByText('No skills found.')).toBeInTheDocument()
    })
  })
})
