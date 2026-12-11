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

import { render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import UnifiedProjectBudgetModal from '../UnifiedProjectBudgetModal'
import { activePlan } from './budgetModalTestUtils'

vi.mock('@/hooks/useFeatureFlags', () => ({
  useProjectChargebackEnabled: () => [false, true],
  useFeatureFlag: () => [false, true],
  useBudgetSoftLimitNotificationEnabled: () => [true, true],
  useBudgetSoftLimitEmailEnabled: () => [true, true],
}))

vi.mock('@/store/projects', () => ({
  projectsStore: { updateProject: vi.fn() },
}))

const listProjectBudgetGroups = vi.fn()
const getProjectBudgetGroup = vi.fn()
vi.mock('@/store/projectBudgets', () => ({
  projectBudgetsStore: {
    listProjectBudgetGroups: (...a: unknown[]) => listProjectBudgetGroups(...a),
    getProjectBudgetGroup: (...a: unknown[]) => getProjectBudgetGroup(...a),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))

vi.mock('../UnifiedBudgetDragBar', () => ({ default: () => <div /> }))
vi.mock('../BudgetCategoryTable', () => ({ default: () => <div /> }))

vi.mock('@/components/Popup', async () => ({
  default: (await import('./budgetModalTestUtils')).MockPopup,
}))

describe('UnifiedProjectBudgetModal — Budget Name prefill (EPMCDME-18148)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listProjectBudgetGroups.mockResolvedValue([{ group_id: 'g1', deleted_at: null }])
    getProjectBudgetGroup.mockResolvedValue(activePlan)
  })

  it('starts the create-mode Budget Name with the prefill', async () => {
    render(
      <UnifiedProjectBudgetModal
        visible
        onHide={vi.fn()}
        projectName="p1"
        canManageBudgets
        forceCreate
        prefillName="My Team Project"
      />
    )

    await waitFor(() => expect(screen.getByLabelText(/Name/)).toHaveValue('My Team Project'))
  })

  it('leaves the create-mode Budget Name blank without a prefill', () => {
    render(
      <UnifiedProjectBudgetModal
        visible
        onHide={vi.fn()}
        projectName="p1"
        canManageBudgets
        forceCreate
      />
    )

    expect(screen.getByLabelText(/Name/)).toHaveValue('')
  })

  it('does not apply the prefill when editing an existing budget', async () => {
    render(
      <UnifiedProjectBudgetModal
        visible
        onHide={vi.fn()}
        projectName="p1"
        canManageBudgets
        prefillName="My Team Project"
      />
    )

    await waitFor(() => expect(screen.getByDisplayValue('My Budget')).toBeInTheDocument())
  })
})
