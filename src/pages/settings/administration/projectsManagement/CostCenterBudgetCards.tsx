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

import { FC } from 'react'

import { useVueRouter } from '@/hooks/useVueRouter'
import { BudgetCategory } from '@/types/entity/budget'
import { hasUnknownSpend, LinkedProjectBudget } from '@/types/entity/costCenter'

import { formatCurrency, getSpendPercentage } from './components/spendPresentation'
import { BudgetCardData, BudgetDetailCard } from './ProjectBudgetsSection'

const BUDGET_CATEGORIES: BudgetCategory[] = ['platform', 'cli', 'premium_models']

const notAssignedCard = (category: BudgetCategory): BudgetCardData => ({
  id: category,
  category,
  maxBudget: null,
  softBudget: null,
  spent: null,
  usagePercentage: null,
  remaining: null,
  overrideCount: 0,
  zeroLimitMemberCount: 0,
  memberCount: null,
  allocatedMemberBudgetTotal: null,
  unassignedSpend: null,
})

// Unassigned rows carry zeros; they are never read, so they cannot render as "assigned, $0".
// A category whose budget is still syncing is listed with zeros too, even on an assigned project,
// and the project is "unassigned" when that is its only budget.
const toCardData = (category: BudgetCategory, row?: LinkedProjectBudget): BudgetCardData => {
  const item = row?.budgets.find((b) => b.budget_category === category)
  if (item && item.unsynced_count > 0) return { ...notAssignedCard(category), pendingSync: true }
  const budget = row?.budget_state === 'assigned' ? item : undefined
  if (!budget) return notAssignedCard(category)

  const spent = hasUnknownSpend(budget) ? null : budget.current_spending
  const maxBudget = budget.max_budget
  return {
    id: category,
    category,
    maxBudget,
    softBudget: budget.soft_budget,
    spent,
    usagePercentage: getSpendPercentage(spent, maxBudget),
    remaining: spent == null ? null : Math.max(maxBudget - spent, 0),
    overrideCount: 0,
    zeroLimitMemberCount: 0,
    memberCount: budget.member_count,
    allocatedMemberBudgetTotal: budget.allocated_member_budget_total,
    unassignedSpend: null,
  }
}

// Project spend not covered by an active category budget (the budget was removed or redistributed).
const getUncoveredSpend = (row?: LinkedProjectBudget): number => {
  if (!row || hasUnknownSpend(row)) return 0
  const covered = BUDGET_CATEGORIES.reduce((sum, category) => {
    const card = toCardData(category, row)
    return sum + (card.spent ?? 0)
  }, 0)
  return Math.max((row.current_spending ?? 0) - covered, 0)
}

interface CostCenterBudgetCardsProps {
  projectName: string
  row?: LinkedProjectBudget
  status: 'loading' | 'ready' | 'error'
}

/** Expanded-row content: the project's three read-only category cards. */
const CostCenterBudgetCards: FC<CostCenterBudgetCardsProps> = ({ projectName, row, status }) => {
  const router = useVueRouter()
  const uncoveredSpend = status === 'ready' ? getUncoveredSpend(row) : 0

  return (
    <div className="flex flex-col gap-3 p-4">
      {status === 'ready' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {BUDGET_CATEGORIES.map((category) => (
            <BudgetDetailCard key={category} data={toCardData(category, row)} readOnly />
          ))}
        </div>
      ) : (
        <div className="text-sm text-text-quaternary">
          {status === 'loading' ? 'Loading budgets…' : 'Budget unavailable'}
        </div>
      )}
      {uncoveredSpend > 0.005 && (
        <div className="text-xs text-text-quaternary">
          {formatCurrency(uncoveredSpend)} of this project&apos;s spend is from budgets that were
          removed or redistributed.
        </div>
      )}
      <div>
        <button
          type="button"
          className="text-sm text-text-accent-status hover:text-text-accent-status-hover"
          onClick={() =>
            router.push({ name: 'projects-management-budgets', params: { projectName } })
          }
        >
          View project budget
        </button>
      </div>
    </div>
  )
}

export default CostCenterBudgetCards
