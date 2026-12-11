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

import { proxy } from 'valtio'

import type { CodeMinionAdminProject } from '@/types/entity/codeminion'
import toaster from '@/utils/toaster'

import { codeminionsClient } from './codeminions'

interface CodeMinionsAdminStore {
  rows: CodeMinionAdminProject[]
  loading: boolean
  /** Why the last load or save failed; null while the last one succeeded */
  error: string | null
  /** A save is in flight */
  saving: boolean
  reset: () => void
  /** Resolves true when the rows were read */
  load: () => Promise<boolean>
}

const errorText = (error: unknown, fallback: string): string =>
  (error as { parsedError?: { message?: string } })?.parsedError?.message || fallback

export const codeminionsAdminStore = proxy<CodeMinionsAdminStore>({
  rows: [],
  loading: false,
  error: null,
  saving: false,

  reset() {
    codeminionsAdminStore.rows = []
    codeminionsAdminStore.loading = false
    codeminionsAdminStore.error = null
    codeminionsAdminStore.saving = false
  },

  async load() {
    codeminionsAdminStore.loading = true
    codeminionsAdminStore.error = null
    try {
      codeminionsAdminStore.rows = await codeminionsClient.listEnabledProjects()
      return true
    } catch (error) {
      const message = errorText(error, 'Failed to load CodeMinions projects')
      codeminionsAdminStore.error = message
      toaster.error(message)
      return false
    } finally {
      codeminionsAdminStore.loading = false
    }
  },
})

/** Switches a project's CodeMinions on or off; resolves false when the save failed (already toasted) */
export async function save(project: string, enabled: boolean): Promise<boolean> {
  codeminionsAdminStore.saving = true
  codeminionsAdminStore.error = null
  try {
    const record = await codeminionsClient.setProjectEnabled(project, enabled)
    const { rows } = codeminionsAdminStore
    codeminionsAdminStore.rows = rows.some((row) => row.project === record.project)
      ? rows.map((row) => (row.project === record.project ? record : row))
      : [...rows, record]
    return true
  } catch (error) {
    const message = errorText(error, 'Failed to save the CodeMinions setting')
    codeminionsAdminStore.error = message
    toaster.error(message)
    return false
  } finally {
    codeminionsAdminStore.saving = false
  }
}
