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

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, vi } from 'vitest'

import type { PaginatedResponse } from '@/types/common'
import type { Workflow } from '@/types/entity/workflow'

export const setupUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

export const waitForWorkflowLoaded = (name: string) =>
  waitFor(() => {
    expect(screen.getByText(name)).toBeInTheDocument()
  })

export const submitFilterViaSearch = async (user: ReturnType<typeof userEvent.setup>) => {
  const searchInput = screen.getByPlaceholderText('Search')
  await user.click(searchInput)
  await user.keyboard('{Enter}')
}

export const createWorkflowFixture = (overrides: Partial<Workflow> = {}): Workflow => ({
  id: 'workflow-1',
  name: 'Test Workflow',
  slug: 'test-workflow',
  description: 'Test workflow description',
  is_global: false,
  shared: false,
  is_favorited: false,
  update_date: '2024-01-01T00:00:00Z',
  yaml_config: 'test: config',
  yaml_config_history: [],
  user_abilities: ['read', 'write', 'delete'],
  unique_users_count: 5,
  ...overrides,
})

export const createWorkflowsResponse = (
  workflows: Workflow[] = [createWorkflowFixture()]
): PaginatedResponse<Workflow> => ({
  data: workflows,
  pagination: {
    page: 0,
    per_page: 12,
    pages: 1,
    total: workflows.length,
  },
})

export const createWorkflows = (count: number, namePrefix: string) =>
  Array.from({ length: count }, (_, i) =>
    createWorkflowFixture({
      id: `${namePrefix.toLowerCase()}-${i + 1}`,
      name: `${namePrefix} ${i + 1}`,
    })
  )
