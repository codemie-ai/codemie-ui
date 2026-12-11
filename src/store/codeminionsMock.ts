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

import type { CodeMinionAdminProject, PublicHostGroup } from '@/types/entity/codeminion'

import type { CodeMinionsClient } from './codeminions'

/**
 * A mock of the CodeMinion project endpoints for working on the enablement pages without the backend
 * (`VITE_CODEMINIONS_MOCK=true`). The chat does not go through it: it uses the conversation's own
 * send, events, decide and stop endpoints for every kind of assistant.
 */

const PROJECTS_KEY = 'codeminions-mock:projects'
const MOCK_PROJECT = 'mock-project'
const MOCK_ADMIN = 'mock-admin'
/** Projects an admin can switch on in the mock besides the seeded one */
const DEMO_PROJECTS = new Set(['demo-project', 'sandbox-project', 'internal-tools'])

const MOCK_PUBLIC_HOST_GROUPS: PublicHostGroup[] = [
  {
    id: 'npm',
    label: 'npm',
    hosts: ['registry.npmjs.org', 'registry.yarnpkg.com'],
    available: true,
  },
  { id: 'pypi', label: 'PyPI', hosts: ['pypi.org', 'files.pythonhosted.org'], available: true },
]

export const mockUserName = (id: string) => (id === MOCK_ADMIN ? 'Mock Admin' : id)

const iso = () => new Date().toISOString()

const httpError = (status: number, reason: string, message: string) =>
  Object.assign(new Error(message), {
    status,
    parsedError: { message, details: { reason }, help: null },
  })

export const createMockCodeMinionsClient = (storage: Storage = localStorage): CodeMinionsClient => {
  const loadProjects = (): Record<string, CodeMinionAdminProject> => {
    const raw = storage.getItem(PROJECTS_KEY)
    if (raw) return JSON.parse(raw)
    const seeded = {
      [MOCK_PROJECT]: {
        project: MOCK_PROJECT,
        enabled: true,
        updated_by: MOCK_ADMIN,
        updated_at: iso(),
      },
    }
    storage.setItem(PROJECTS_KEY, JSON.stringify(seeded))
    return seeded
  }

  return {
    getProjectEnablement: async (project) => ({
      project,
      enabled: loadProjects()[project]?.enabled ?? false,
    }),

    listEnabledProjects: async () => Object.values(loadProjects()),

    setProjectEnabled: async (project, enabled) => {
      const projects = loadProjects()
      if (!projects[project] && !DEMO_PROJECTS.has(project))
        throw httpError(404, 'not_found', 'Project not found')
      const record = { project, enabled, updated_by: MOCK_ADMIN, updated_at: iso() }
      storage.setItem(PROJECTS_KEY, JSON.stringify({ ...projects, [project]: record }))
      return record
    },

    listPublicHostGroups: async () => MOCK_PUBLIC_HOST_GROUPS,
  }
}
