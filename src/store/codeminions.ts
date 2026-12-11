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

import type {
  CodeMinionAdminProject,
  CodeMinionProjectEnablement,
  PublicHostGroup,
} from '@/types/entity/codeminion'
import api from '@/utils/api'

import { createMockCodeMinionsClient } from './codeminionsMock'

/**
 * The CodeMinion project endpoints. A CodeMinion chat needs none of its own: it sends, listens,
 * decides and stops through the conversation's endpoints, as every chat does. Errors from `api`
 * propagate untouched, so callers can read `parsedError.details.reason`.
 */
export interface CodeMinionsClient {
  getProjectEnablement(project: string): Promise<CodeMinionProjectEnablement>
  /** Global admin: the projects that are enabled or were switched off */
  listEnabledProjects(): Promise<CodeMinionAdminProject[]>
  /** Global admin: switches CodeMinions on or off for a project */
  setProjectEnabled(project: string, enabled: boolean): Promise<CodeMinionAdminProject>
  /** The public host groups a CodeMinion phase can be allowed to reach */
  listPublicHostGroups(assistantId?: string): Promise<PublicHostGroup[]>
}

const ADMIN_PROJECTS = 'v1/admin/codeminions/projects'
const options = { skipErrorHandling: true }

export const createCodeMinionsClient = (): CodeMinionsClient => ({
  getProjectEnablement: async (project) =>
    (await api.get(`v1/codeminions/projects/${encodeURIComponent(project)}`, options)).json(),

  listEnabledProjects: async () => (await api.get(ADMIN_PROJECTS, options)).json(),

  setProjectEnabled: async (project, enabled) =>
    (
      await api.put(`${ADMIN_PROJECTS}/${encodeURIComponent(project)}`, { enabled }, options)
    ).json(),

  listPublicHostGroups: async (assistantId) =>
    (
      await api.get('v1/codeminions/public-host-groups', {
        ...options,
        ...(assistantId ? { params: { assistant_id: assistantId } } : {}),
      })
    ).json(),
})

export const isCodeMinionsMock = import.meta.env.VITE_CODEMINIONS_MOCK === 'true'

export const codeminionsClient: CodeMinionsClient = isCodeMinionsMock
  ? createMockCodeMinionsClient()
  : createCodeMinionsClient()
