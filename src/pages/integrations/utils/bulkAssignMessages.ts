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

export type BulkAssignmentResponse = {
  message: string
  project_name: string
  total: number
  results: { user_id: string; action: string; is_default?: boolean }[]
}

const plural = (count: number, singular: string, pluralForm: string) =>
  `${count} ${count === 1 ? singular : pluralForm}`

export const buildAddedMessage = (results?: { action?: string }[]): string => {
  const added = results?.filter((r) => r.action === 'assigned').length ?? 0
  const updated = results?.filter((r) => r.action === 'updated').length ?? 0

  if (added === 0 && updated === 0) return 'Users added'

  const base = `${plural(added, 'user', 'users')} added`
  return updated > 0 ? `${base}, ${plural(updated, 'role', 'roles')} updated` : base
}

const REASON_TEXT: Record<string, string> = {
  not_found: 'user not found',
  deactivated: 'user deactivated',
}

type BulkAssignFailure = { user_id: string; label?: string | null; reason: string }

export const formatBulkAssignFailure = (
  parsedError: unknown,
  labelById: Record<string, string>,
  fallback = 'Failed to add users'
): string => {
  const error = parsedError as { failures?: unknown; message?: string } | null | undefined
  const failures = error?.failures

  if (Array.isArray(failures)) {
    const items = (failures as BulkAssignFailure[]).filter(Boolean).map((f) => {
      const label = f.label || labelById[f.user_id] || f.user_id
      return `${label} (${REASON_TEXT[f.reason] ?? f.reason})`
    })
    return `Could not add users<br>${items.join(', ')}`
  }
  return error?.message || fallback
}
