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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, Mock, vi } from 'vitest'

import { BudgetCategory } from '@/types/entity/budget'
import { ProjectBudget } from '@/types/entity/projectBudget'
import { UserListItem } from '@/types/entity/user'

import { deferred } from '../../__tests__/budgetModalTestUtils'
import BulkBudgetOverrideModal from '../BulkBudgetOverrideModal'

const HARD_ERROR = 'Hard limit must be a non-negative number'
const SOFT_ERROR = 'Soft limit must be a non-negative number'

const users = [
  { id: 'u1', name: 'User One' },
  { id: 'u2', name: 'User Two' },
] as UserListItem[]

const buildBudget = (maxValues: number[], softValues: number[]): ProjectBudget => ({
  budget_id: 'b1',
  name: 'Platform Budget',
  project_name: 'Test Project',
  budget_category: 'platform' as BudgetCategory,
  max_budget: 1000,
  soft_budget: 800,
  budget_duration: 'monthly',
  provider_sync_status: null,
  member_count: users.length,
  allocated_member_budget_total: 0,
  member_allocations: users.map((user, index) => ({
    user_id: user.id,
    allocation_mode: 'equal',
    allocated_max_budget: maxValues[index],
    allocated_soft_budget: softValues[index],
    sync_status: null,
  })),
})

const renderModal = ({
  maxValues,
  softValues,
  onSubmit = vi.fn<(updates: any[]) => Promise<void>>().mockResolvedValue(undefined),
}: {
  maxValues: number[]
  softValues: number[]
  onSubmit?: Mock<(updates: any[]) => Promise<void>>
}) => {
  const props = {
    visible: true,
    users,
    budgets: [buildBudget(maxValues, softValues)],
    budgetAllocationLookup: null,
    onHide: vi.fn(),
    onSubmit,
  }
  const view = render(<BulkBudgetOverrideModal {...props} />)
  return { ...view, props, onSubmit }
}

const hardInput = () => screen.getByLabelText('Hard Limit ($)')
const softInput = () => screen.getByLabelText('Soft Limit ($)')
const saveButton = () => screen.getByRole('button', { name: 'Save Override' })
const revertButton = () => screen.queryByLabelText('Revert')

describe('BulkBudgetOverrideModal — non-mixed fields', () => {
  const values = { maxValues: [10, 10], softValues: [5, 5] }

  it('keeps the values on focus without errors, Revert or enabling Save', async () => {
    renderModal(values)

    await userEvent.click(hardInput())
    await userEvent.click(softInput())

    expect(hardInput()).toHaveValue('10')
    expect(softInput()).toHaveValue('5')
    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(screen.queryByText(SOFT_ERROR)).not.toBeInTheDocument()
    expect(revertButton()).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('accepts a valid hard limit edit', async () => {
    renderModal(values)

    await userEvent.clear(hardInput())
    await userEvent.type(hardInput(), '20')

    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('accepts a valid soft limit edit', async () => {
    renderModal(values)

    await userEvent.clear(softInput())
    await userEvent.type(softInput(), '3')

    expect(screen.queryByText(SOFT_ERROR)).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it.each([
    ['empty', ''],
    ['a lone dot', '.'],
    ['unparseable', '1.2.3'],
  ])('rejects %s hard limit input', async (_label, input) => {
    renderModal(values)

    await userEvent.clear(hardInput())
    if (input) await userEvent.type(hardInput(), input)

    expect(screen.getByText(HARD_ERROR)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it.each([
    ['empty', ''],
    ['a lone dot', '.'],
    ['unparseable', '1.2.3'],
  ])('rejects %s soft limit input', async (_label, input) => {
    renderModal(values)

    await userEvent.clear(softInput())
    if (input) await userEvent.type(softInput(), input)

    expect(screen.getByText(SOFT_ERROR)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('treats a retyped original value as unchanged', async () => {
    renderModal(values)

    await userEvent.clear(hardInput())
    await userEvent.type(hardInput(), '10')

    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(revertButton()).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('drops the error once a cleared field gets a valid value', async () => {
    renderModal(values)

    await userEvent.clear(hardInput())
    expect(screen.getByText(HARD_ERROR)).toBeInTheDocument()

    await userEvent.type(hardInput(), '15')

    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })
})

describe('BulkBudgetOverrideModal — mixed fields', () => {
  const values = { maxValues: [10, 20], softValues: [5, 5] }

  it('clears the Mixed text on focus without editing the field and restores it on blur', async () => {
    renderModal(values)

    await userEvent.click(hardInput())

    expect(hardInput()).toHaveValue('')
    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(revertButton()).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()

    await userEvent.tab()

    expect(hardInput()).toHaveValue('Mixed')
  })

  it('marks the field edited once the user types', async () => {
    renderModal(values)

    await userEvent.type(hardInput(), '7')

    expect(hardInput()).toHaveValue('7')
    expect(revertButton()).toBeInTheDocument()
    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('treats an emptied field as unchanged and keeps each user value on submit', async () => {
    const { onSubmit } = renderModal(values)

    await userEvent.type(hardInput(), '7')
    await userEvent.clear(hardInput())

    expect(hardInput()).toHaveValue('')
    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(revertButton()).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()

    await userEvent.tab()
    expect(hardInput()).toHaveValue('Mixed')

    await userEvent.clear(softInput())
    await userEvent.type(softInput(), '3')
    await userEvent.click(saveButton())

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const updates = onSubmit.mock.calls[0][0]
    expect(updates.map(({ userId, payload }) => [userId, payload.allocated_max_budget])).toEqual([
      ['u1', 10],
      ['u2', 20],
    ])
    expect(updates.every(({ payload }) => payload.allocated_soft_budget === 3)).toBe(true)
  })

  it('restores Mixed on the hard field when tabbing into a mixed soft field', async () => {
    renderModal({ maxValues: [10, 20], softValues: [5, 8] })

    await userEvent.click(hardInput())
    await userEvent.tab()

    expect(hardInput()).toHaveValue('Mixed')
    expect(softInput()).toHaveValue('')
  })

  it('shows Mixed after reverting an edited field', async () => {
    renderModal(values)

    await userEvent.type(hardInput(), '7')
    await userEvent.click(screen.getByLabelText('Revert'))

    expect(hardInput()).toHaveValue('Mixed')
  })

  it('keeps a focused field blank for typing when a budgets refresh makes it Mixed', async () => {
    const { props, rerender } = renderModal({ maxValues: [10, 10], softValues: [5, 5] })

    await userEvent.click(hardInput())
    rerender(<BulkBudgetOverrideModal {...props} budgets={[buildBudget([10, 20], [5, 5])]} />)

    expect(hardInput()).toHaveValue('')

    await userEvent.keyboard('7')

    expect(hardInput()).toHaveValue('7')
    expect(screen.queryByText(HARD_ERROR)).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('shows Mixed after the modal is closed and reopened', async () => {
    const { props, rerender } = renderModal(values)

    await userEvent.click(hardInput())
    rerender(<BulkBudgetOverrideModal {...props} visible={false} />)
    rerender(<BulkBudgetOverrideModal {...props} visible />)

    expect(hardInput()).toHaveValue('Mixed')
  })
})

describe('BulkBudgetOverrideModal — use project allocation per budget', () => {
  const buildCategoryBudget = (
    category: BudgetCategory,
    budgetId: string,
    max: number,
    soft: number
  ): ProjectBudget => ({
    ...buildBudget([10, 10], [5, 5]),
    budget_id: budgetId,
    budget_category: category,
    max_budget: max,
    soft_budget: soft,
  })

  const fixed = { allocation_mode: 'fixed', allocated_max_budget: 10, allocated_soft_budget: 5 }
  const equal = { allocation_mode: 'equal', allocated_max_budget: 10, allocated_soft_budget: 5 }

  const renderOverridden = ({
    platform = [fixed, fixed],
    cli = [equal, equal],
  }: { platform?: object[]; cli?: object[] } = {}) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const lookup = Object.fromEntries(
      users.map((user, index) => [user.id, { platform: platform[index], cli: cli[index] }])
    )
    const view = render(
      <BulkBudgetOverrideModal
        visible
        users={users}
        budgets={[
          buildCategoryBudget('platform', 'b-platform', 1000, 800),
          buildCategoryBudget('cli', 'b-cli', 500, 400),
        ]}
        budgetAllocationLookup={lookup as any}
        onHide={vi.fn()}
        onSubmit={onSubmit}
      />
    )
    return { ...view, onSubmit }
  }

  const field = (category: string, kind: 'max' | 'soft') =>
    document.getElementById(`bulk-${category}-${kind}`) as HTMLInputElement
  const useAllocationButtons = () => screen.queryAllByLabelText('Use project allocation')

  it('renders one control per overridden section instead of a single footer button', () => {
    renderOverridden({ cli: [fixed, fixed] })

    const buttons = useAllocationButtons()
    expect(buttons).toHaveLength(2)
    const footer = screen.getByRole('button', { name: 'Save Override' })
      .parentElement as HTMLElement
    buttons.forEach((button) => expect(footer).not.toContainElement(button))
  })

  it('shows the control only for budgets where a selected member has an override', () => {
    renderOverridden({ platform: [fixed, equal] })

    expect(useAllocationButtons()).toHaveLength(1)
  })

  it('shows no control when nobody is overridden', () => {
    renderOverridden({ platform: [equal, equal] })

    expect(useAllocationButtons()).toHaveLength(0)
  })

  it('switches one section to project values, turns into Undo and enables Save', async () => {
    renderOverridden()

    await userEvent.click(useAllocationButtons()[0])

    expect(field('platform', 'max')).toHaveValue('1000')
    expect(field('platform', 'soft')).toHaveValue('800')
    expect(screen.getByLabelText('Undo')).toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('Undo restores the section and disables Save again', async () => {
    renderOverridden()

    await userEvent.click(useAllocationButtons()[0])
    await userEvent.click(screen.getByLabelText('Undo'))

    expect(field('platform', 'max')).toHaveValue('10')
    expect(field('platform', 'soft')).toHaveValue('5')
    expect(useAllocationButtons()).toHaveLength(1)
    expect(saveButton()).toBeDisabled()
  })

  it('Undo discards edits made before the section was marked', async () => {
    renderOverridden()

    await userEvent.clear(field('platform', 'max'))
    await userEvent.type(field('platform', 'max'), '20')
    await userEvent.click(useAllocationButtons()[0])
    await userEvent.click(screen.getByLabelText('Undo'))

    expect(field('platform', 'max')).toHaveValue('20')
  })

  it('Undo keeps the override reason edited after the section was marked', async () => {
    const { onSubmit } = renderOverridden()

    await userEvent.click(useAllocationButtons()[0])
    await userEvent.type(screen.getByLabelText('Override reason'), 'new reason')
    await userEvent.click(screen.getByLabelText('Undo'))
    await userEvent.clear(field('platform', 'max'))
    await userEvent.type(field('platform', 'max'), '20')
    await userEvent.click(saveButton())

    expect(screen.getByLabelText('Override reason')).toHaveValue('new reason')
    expect(onSubmit).toHaveBeenCalledWith(
      ['u1', 'u2'].map((userId) => ({
        budgetId: 'b-platform',
        userId,
        payload: {
          allocated_max_budget: 20,
          allocated_soft_budget: 5,
          override_reason: 'new reason',
        },
      }))
    )
  })

  it('submits only removals for the marked section, for overridden members only', async () => {
    const { onSubmit } = renderOverridden({ platform: [fixed, equal] })

    await userEvent.click(useAllocationButtons()[0])
    await userEvent.click(saveButton())

    expect(onSubmit).toHaveBeenCalledWith([
      { budgetId: 'b-platform', userId: 'u1', removeOverride: true },
    ])
  })

  it('submits removals for one budget and payload updates for another', async () => {
    const { onSubmit } = renderOverridden({ cli: [fixed, fixed] })

    // Platform is first in the DOM; mark it, then edit the CLI hard limit.
    await userEvent.click(useAllocationButtons()[0])
    await userEvent.clear(field('cli', 'max'))
    await userEvent.type(field('cli', 'max'), '30')
    await userEvent.click(saveButton())

    const updates = onSubmit.mock.calls[0][0]
    expect(updates.filter((update: any) => update.removeOverride)).toEqual([
      { budgetId: 'b-platform', userId: 'u1', removeOverride: true },
      { budgetId: 'b-platform', userId: 'u2', removeOverride: true },
    ])
    expect(
      updates
        .filter((update: any) => !update.removeOverride)
        .map((update: any) => [update.budgetId, update.userId, update.payload.allocated_max_budget])
    ).toEqual([
      ['b-cli', 'u1', 30],
      ['b-cli', 'u2', 30],
    ])
  })

  it('ignores typing in a marked section', async () => {
    renderOverridden()

    await userEvent.click(useAllocationButtons()[0])
    await userEvent.type(field('platform', 'max'), '99')

    expect(field('platform', 'max')).toHaveValue('1000')
  })

  it('resets pending sections when the modal is reopened', async () => {
    const { rerender } = renderOverridden()
    const element = (visible: boolean) => (
      <BulkBudgetOverrideModal
        visible={visible}
        users={users}
        budgets={[
          buildCategoryBudget('platform', 'b-platform', 1000, 800),
          buildCategoryBudget('cli', 'b-cli', 500, 400),
        ]}
        budgetAllocationLookup={
          Object.fromEntries(users.map((user) => [user.id, { platform: fixed, cli: equal }])) as any
        }
        onHide={vi.fn()}
        onSubmit={vi.fn()}
      />
    )

    await userEvent.click(useAllocationButtons()[0])
    expect(screen.getByLabelText('Undo')).toBeInTheDocument()

    rerender(element(false))
    rerender(element(true))

    expect(screen.queryByLabelText('Undo')).not.toBeInTheDocument()
    expect(useAllocationButtons()).toHaveLength(1)
  })
})

describe('BulkBudgetOverrideModal — in-flight save', () => {
  const values = { maxValues: [10, 20], softValues: [5, 5] }

  const renderPending = async () => {
    const save = deferred()
    const view = renderModal({
      ...values,
      onSubmit: vi.fn(async () => {
        await save.promise
      }),
    })
    await userEvent.type(hardInput(), '7')
    return { ...view, save }
  }

  it('sends a single request when Save fires twice in the same tick', async () => {
    const { onSubmit, save } = await renderPending()
    const save$ = saveButton()

    act(() => {
      fireEvent.click(save$)
      fireEvent.click(save$)
    })

    expect(onSubmit).toHaveBeenCalledTimes(1)
    await act(async () => save.resolve(undefined))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('locks every control and shows loading while the save is pending', async () => {
    const { save } = await renderPending()

    await userEvent.click(saveButton())

    await waitFor(() => expect(saveButton()).toBeDisabled())
    expect(saveButton()).toHaveClass('cursor-wait')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(hardInput()).toBeDisabled()
    expect(softInput()).toBeDisabled()
    expect(screen.getByLabelText('Override reason')).toBeDisabled()
    expect(screen.getByLabelText('Revert')).toBeDisabled()
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument()

    await act(async () => save.resolve(undefined))
  })

  it('does not dismiss on Escape while the save is pending', async () => {
    const { props, save } = await renderPending()

    await userEvent.click(saveButton())
    await waitFor(() => expect(saveButton()).toBeDisabled())
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape', keyCode: 27 })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape', keyCode: 27 })

    expect(props.onHide).not.toHaveBeenCalled()

    await act(async () => save.resolve(undefined))
  })

  it('enables the controls again once the save settles', async () => {
    const { save } = await renderPending()

    await userEvent.click(saveButton())
    await waitFor(() => expect(hardInput()).toBeDisabled())

    await act(async () => save.resolve(undefined))

    await waitFor(() => expect(hardInput()).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(screen.getByLabelText('Override reason')).toBeEnabled()
    expect(saveButton()).toBeEnabled()
  })
})
