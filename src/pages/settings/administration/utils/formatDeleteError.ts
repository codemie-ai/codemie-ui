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

const GENERIC_DELETE_ERROR = 'Failed to delete MCP server'

const LINKED_TYPES: [string, string][] = [
  ['linked_assistants_count', 'assistants'],
  ['linked_skills_count', 'skills'],
  ['linked_workflows_count', 'workflows'],
]

interface ParsedDeleteError {
  message?: string
  details?: string | object | null
  help?: string | null
}

/**
 * Builds a plain-text message for a refused MCP delete (409). Counts come from numbers only.
 */
export const formatDeleteError = (error: unknown): string => {
  const parsed = (error as { parsedError?: ParsedDeleteError } | null | undefined)?.parsedError
  const details = parsed?.details

  if (details !== null && typeof details === 'object') {
    const record = details as Record<string, unknown>
    const parts = LINKED_TYPES.flatMap(([key, label]) =>
      typeof record[key] === 'number' ? [`${record[key]} ${label}`] : []
    )
    if (parts.length > 0) return `Cannot delete: used by ${parts.join(', ')}`
  }

  return parsed?.message || parsed?.help || GENERIC_DELETE_ERROR
}
