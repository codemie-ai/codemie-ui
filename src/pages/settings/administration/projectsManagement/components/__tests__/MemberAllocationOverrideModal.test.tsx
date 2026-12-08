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

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'

import { BudgetCategory } from '@/types/entity/budget'
import { ProjectBudget, ProjectBudgetMemberAllocation } from '@/types/entity/projectBudget'

import MemberAllocationOverrideModal from '../MemberAllocationOverrideModal'

const mockBudget: ProjectBudget = {
  budget_id: 'b1',
  name: 'Platform Budget',
  project_name: 'Test Project',
  budget_category: 'platform' as BudgetCategory,
  max_budget: 100,
  soft_budget: 80,
  budget_duration: 'monthly',
  provider_sync_status: null,
  member_count: 0,
  allocated_member_budget_total: 0,
  member_allocations: [],
}

const baseProps = {
  visible: true,
  userId: 'john_doe',
  userName: 'John Doe',
  budgets: [mockBudget],
  userAllocationsByCategory: null,
  initialCategory: null,
  onHide: vi.fn(),
  onSubmit: vi.fn(),
}

describe('MemberAllocationOverrideModal', () => {
  it('offers Cancel and Save Override but no Reset budget usage', () => {
    render(<MemberAllocationOverrideModal {...baseProps} />)
    expect(screen.queryByRole('button', { name: /Reset budget usage/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save Override/ })).toBeInTheDocument()
  })

  it('shows user display name in header instead of user id', () => {
    render(<MemberAllocationOverrideModal {...baseProps} />)
    expect(screen.getByText('Budget Override — John Doe')).toBeInTheDocument()
  })

  it('falls back to userId when userName is null', () => {
    render(<MemberAllocationOverrideModal {...baseProps} userName={null} />)
    expect(screen.getByText('Budget Override — john_doe')).toBeInTheDocument()
  })

  it('falls back to userId when userName is empty string', () => {
    render(<MemberAllocationOverrideModal {...baseProps} userName="" />)
    expect(screen.getByText('Budget Override — john_doe')).toBeInTheDocument()
  })

  it('caps the prefilled hard limit at the budget not reserved by other overrides', () => {
    const ownAllocation: ProjectBudgetMemberAllocation = {
      user_id: 'john_doe',
      allocation_mode: 'equal',
      allocated_soft_budget: 80,
      allocated_max_budget: 100,
      sync_status: null,
    }
    const budget: ProjectBudget = {
      ...mockBudget,
      member_allocations: [
        ownAllocation,
        {
          user_id: 'jane_doe',
          allocation_mode: 'fixed',
          allocated_soft_budget: 10,
          allocated_max_budget: 30,
          sync_status: null,
        },
      ],
    }

    render(
      <MemberAllocationOverrideModal
        {...baseProps}
        budgets={[budget]}
        userAllocationsByCategory={{ platform: ownAllocation }}
      />
    )

    expect(screen.getByLabelText('Hard Limit ($)')).toHaveValue('70')
  })

  describe('Use project allocation action', () => {
    const makeBudget = (category: BudgetCategory, id: string): ProjectBudget => ({
      ...mockBudget,
      budget_id: id,
      budget_category: category,
      member_allocations: [],
    })
    const alloc = (
      mode: 'fixed' | 'equal',
      max: number,
      soft: number,
      userId = 'john_doe'
    ): ProjectBudgetMemberAllocation => ({
      user_id: userId,
      allocation_mode: mode,
      allocated_max_budget: max,
      allocated_soft_budget: soft,
      sync_status: null,
    })

    const premiumAlloc = alloc('equal', 100, 80)
    const budgets: ProjectBudget[] = [
      makeBudget('platform', 'b-platform'),
      makeBudget('cli', 'b-cli'),
      {
        ...makeBudget('premium_models', 'b-premium'),
        member_allocations: [premiumAlloc, alloc('fixed', 30, 10, 'jane_doe')],
      },
    ]
    const fixedAllocations = {
      platform: alloc('fixed', 40, 20),
      cli: alloc('fixed', 40, 20),
      premium_models: premiumAlloc,
    }

    const renderModal = (overrides: Record<string, unknown> = {}) => {
      const onSubmit = vi.fn().mockResolvedValue(undefined)
      const onHide = vi.fn()
      render(
        <MemberAllocationOverrideModal
          {...baseProps}
          budgets={budgets}
          userAllocationsByCategory={fixedAllocations}
          onSubmit={onSubmit}
          onHide={onHide}
          {...overrides}
        />
      )
      return { onSubmit, onHide }
    }

    const hard = (index: number) => screen.getAllByLabelText('Hard Limit ($)')[index]
    const soft = (index: number) => screen.getAllByLabelText('Soft Limit ($)')[index]
    const useBtn = () => screen.getByRole('button', { name: 'Use project allocation' })

    it('shows one footer button when the member has a saved fixed override', () => {
      renderModal()
      expect(screen.getAllByRole('button', { name: 'Use project allocation' })).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    })

    it('shows one disabled footer button when there is nothing to reset', () => {
      renderModal({ userAllocationsByCategory: null })
      expect(screen.getAllByRole('button', { name: 'Use project allocation' })).toHaveLength(1)
      expect(useBtn()).toBeDisabled()
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    })

    it('enables the button once a member without saved overrides has unsaved edits', async () => {
      renderModal({ userAllocationsByCategory: null })
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '35')
      expect(useBtn()).toBeEnabled()
    })

    it('enables the button for a member with a saved fixed override', () => {
      renderModal()
      expect(useBtn()).toBeEnabled()
    })

    it('discards unsaved edits for a member without saved overrides', async () => {
      const { onSubmit } = renderModal({ userAllocationsByCategory: null })
      const original = hard(0).getAttribute('value')
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '35')
      await userEvent.click(useBtn())
      expect(hard(0)).toHaveValue(original)
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it('fills project values for overridden categories and keeps others, label becomes Undo', async () => {
      const { onSubmit } = renderModal()
      await userEvent.click(useBtn())
      expect(hard(0)).toHaveValue('100')
      expect(soft(0)).toHaveValue('80')
      expect(hard(1)).toHaveValue('100')
      expect(hard(2)).toHaveValue('70')
      expect(soft(2)).toHaveValue('80')
      expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it('Undo restores pre-click values including earlier edits', async () => {
      const { onSubmit, onHide } = renderModal()
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '35')
      await userEvent.click(useBtn())
      expect(hard(0)).toHaveValue('100')
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(hard(0)).toHaveValue('35')
      expect(useBtn()).toBeInTheDocument()
      expect(onSubmit).not.toHaveBeenCalled()
      expect(onHide).not.toHaveBeenCalled()
    })

    it('Cancel after click does not submit and closes the modal', async () => {
      const { onSubmit, onHide } = renderModal()
      await userEvent.click(useBtn())
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(onSubmit).not.toHaveBeenCalled()
      expect(onHide).toHaveBeenCalled()
    })

    it('Undo discards edits made after the click', async () => {
      renderModal()
      await userEvent.click(useBtn())
      await userEvent.clear(hard(1))
      await userEvent.type(hard(1), '60')
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(hard(1)).toHaveValue('40')
      expect(soft(1)).toHaveValue('20')
    })

    it('does not use a stale snapshot on a second reset cycle', async () => {
      renderModal()
      await userEvent.click(useBtn())
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '10')
      await userEvent.click(useBtn())
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(hard(0)).toHaveValue('10')
    })

    it('Save after click sends removeOverride only for overridden categories', async () => {
      const { onSubmit } = renderModal()
      await userEvent.click(useBtn())
      expect(screen.queryByText(/Maximum available/)).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: /Save Override/ }))
      expect(onSubmit).toHaveBeenCalledTimes(1)
      const updates = onSubmit.mock.calls[0][0]
      expect(updates.map((u: { budgetId: string }) => u.budgetId)).toEqual(['b-platform', 'b-cli'])
      expect(updates.every((u: { removeOverride: boolean }) => u.removeOverride === true)).toBe(
        true
      )
    })

    it('editing a cleared category sends it as a normal override and keeps Undo', async () => {
      const { onSubmit } = renderModal()
      await userEvent.click(useBtn())
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '55')
      await userEvent.clear(soft(0))
      await userEvent.type(soft(0), '50')
      expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: /Save Override/ }))
      const updates = onSubmit.mock.calls[0][0]
      const platform = updates.find((u: { budgetId: string }) => u.budgetId === 'b-platform')
      const cli = updates.find((u: { budgetId: string }) => u.budgetId === 'b-cli')
      expect(platform.removeOverride).toBe(false)
      expect(platform.payload.allocated_max_budget).toBe(55)
      expect(cli.removeOverride).toBe(true)
    })

    it('reverting both fields of a cleared category stops clearing it', async () => {
      const { onSubmit } = renderModal()
      await userEvent.click(useBtn())
      await userEvent.click(screen.getAllByRole('button', { name: 'Revert' })[0])
      await userEvent.click(screen.getAllByRole('button', { name: 'Revert' })[0])
      expect(hard(0)).toHaveValue('40')
      expect(soft(0)).toHaveValue('20')
      await userEvent.click(screen.getByRole('button', { name: /Save Override/ }))
      const updates = onSubmit.mock.calls[0][0]
      expect(updates.map((u: { budgetId: string }) => u.budgetId)).toEqual(['b-cli'])
    })

    it('reverting one field keeps the other at the project value', async () => {
      renderModal()
      await userEvent.click(useBtn())
      await userEvent.click(screen.getAllByRole('button', { name: 'Revert' })[0])
      expect(hard(0)).toHaveValue('40')
      expect(soft(0)).toHaveValue('80')
    })

    it('Undo works after every cleared category was edited or reverted', async () => {
      renderModal()
      await userEvent.click(useBtn())
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '5')
      await userEvent.clear(hard(1))
      await userEvent.type(hard(1), '5')
      expect(screen.queryByText(/will return to the project allocation/)).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(hard(0)).toHaveValue('40')
      expect(hard(1)).toHaveValue('40')
    })

    it('sends typed edits of a non-overridden category after Undo', async () => {
      const { onSubmit } = renderModal()
      await userEvent.click(useBtn())
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      await userEvent.clear(hard(2))
      await userEvent.type(hard(2), '50')
      await userEvent.clear(soft(2))
      await userEvent.type(soft(2), '40')
      await userEvent.click(screen.getByRole('button', { name: /Save Override/ }))
      const premium = onSubmit.mock.calls[0][0].find(
        (u: { budgetId: string }) => u.budgetId === 'b-premium'
      )
      expect(premium.removeOverride).toBe(false)
      expect(premium.payload.allocated_max_budget).toBe(50)
    })

    it('saves without the button as before', async () => {
      const { onSubmit } = renderModal()
      await userEvent.clear(hard(0))
      await userEvent.type(hard(0), '45')
      await userEvent.click(screen.getByRole('button', { name: /Save Override/ }))
      const updates = onSubmit.mock.calls[0][0]
      expect(updates).toHaveLength(1)
      expect(updates[0].removeOverride).toBe(false)
    })

    describe('reset note', () => {
      const note = (names: string) =>
        `${names} will return to the project allocation when you save. Final limits are confirmed after saving.`

      it('is absent before the click', () => {
        renderModal()
        expect(screen.queryByText(/will return to the project allocation/)).not.toBeInTheDocument()
      })

      it('names one category', async () => {
        renderModal({
          userAllocationsByCategory: { ...fixedAllocations, cli: alloc('equal', 100, 80) },
        })
        await userEvent.click(useBtn())
        expect(screen.getByText(note('Platform'))).toBeInTheDocument()
      })

      it('names two categories', async () => {
        renderModal()
        await userEvent.click(useBtn())
        expect(screen.getByText(note('Platform and CLI'))).toBeInTheDocument()
        expect(screen.getByText(note('Platform and CLI')).textContent).not.toMatch(/backend/i)
      })

      it('names three categories', async () => {
        renderModal({
          userAllocationsByCategory: {
            ...fixedAllocations,
            premium_models: alloc('fixed', 40, 20),
          },
          budgets: [budgets[0], budgets[1], makeBudget('premium_models', 'b-premium')],
        })
        await userEvent.click(useBtn())
        expect(screen.getByText(note('Platform, CLI and Premium Models'))).toBeInTheDocument()
      })
    })
  })
})
