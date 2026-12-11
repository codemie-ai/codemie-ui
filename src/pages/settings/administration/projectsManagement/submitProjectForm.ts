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

import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { projectsStore } from '@/store/projects'
import { saveProjectWithCodeMinions } from '@/store/saveProjectWithCodeMinions'
import { userStore } from '@/store/user'
import { Project } from '@/types/entity/project'
import toaster from '@/utils/toaster'

import type { ProjectFormData } from './ProjectModal'

export type ProjectFormOutcome =
  | { status: 'saved' }
  /** The project was saved but its CodeMinions switch was not: the modal stays open on the saved project */
  | { status: 'partial'; savedProject: Project }
  | { status: 'failed' }

/** Creates or edits a project from the projects list modal. Reports its own errors; the caller reacts to the outcome. */
export const submitProjectForm = async (
  editing: { name: string } | null,
  data: ProjectFormData
): Promise<ProjectFormOutcome> => {
  try {
    if (!editing) {
      await projectsStore.createProject(data)
      toaster.info('Project created successfully')
      await userStore.getCurrentUser()
      return { status: 'saved' }
    }
    const { ok, savedProject } = await saveProjectWithCodeMinions(editing.name, data)
    if (!ok) return { status: 'partial', savedProject }
    toaster.info(`Project ${savedProject.name} updated successfully`)
    projectDisplayNamesStore.invalidate(editing.name)
    await userStore.getCurrentUser()
    return { status: 'saved' }
  } catch (error: any) {
    console.error(editing ? 'Failed to update project:' : 'Failed to create project:', error)
    const errorMessage =
      error?.parsedError?.message ||
      error?.message ||
      (editing ? 'Failed to update project' : 'Failed to create project')
    toaster.error(errorMessage)
    return { status: 'failed' }
  }
}
