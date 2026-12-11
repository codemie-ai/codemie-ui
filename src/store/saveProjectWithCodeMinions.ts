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

import type { Project, ProjectRequest } from '@/types/entity/project'
import toaster from '@/utils/toaster'

import { save as saveCodeMinionsEnablement } from './codeminionsAdmin'
import { projectsStore } from './projects'

export type ProjectSaveRequest = ProjectRequest & { codeminions_enabled?: boolean }

export interface ProjectSaveOutcome {
  /** False when the project was saved but its CodeMinions switch was not */
  ok: boolean
  /** The project as saved, under its new name when it was renamed */
  savedProject: Project
}

/** The project write a failed switch save left committed, so a retry of the same form repeats only the switch */
let committed: { projectName: string; requestKey: string; savedProject: Project } | null = null

/**
 * Saves the project first, then its CodeMinions switch under the saved name. A failed project
 * save throws and makes no CodeMinions call; a failed switch save resolves with `ok: false`, and
 * the same form submitted again retries only the switch (the project write is not repeated).
 */
export const saveProjectWithCodeMinions = async (
  projectName: string,
  data: ProjectSaveRequest
): Promise<ProjectSaveOutcome> => {
  const { codeminions_enabled: enabled, ...request } = data
  const requestKey = JSON.stringify(request)
  const previous =
    committed?.projectName === projectName && committed.requestKey === requestKey ? committed : null
  const savedProject = previous
    ? previous.savedProject
    : await projectsStore.updateProject(projectName, request)
  committed = null
  if (enabled === undefined) return { ok: true, savedProject }

  const ok = await saveCodeMinionsEnablement(savedProject.name, enabled)
  if (!ok) {
    committed = { projectName: savedProject.name, requestKey, savedProject }
    toaster.error('Project saved, CodeMinions not')
  }
  return { ok, savedProject }
}
