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
import { describe, it, expect, vi } from 'vitest'

import { BudgetDetailCard } from '../ProjectBudgetsSection'

// helpers.ts imports @/router which cascades into the a2ui build-time failure.
vi.mock('@/utils/helpers', () => ({
  formatDateTime: (d: string | null) => d ?? '',
  formatCurrency: (v: number | null) => (v == null ? '—' : `$${v.toFixed(2)}`),
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({ push: vi.fn() }),
}))

const assignedData = {
  id: 'b-1',
  category: 'platform' as const,
  maxBudget: 100,
  softBudget: 80,
  spent: 40,
  usagePercentage: 40,
  remaining: 60,
  overrideCount: 2,
  zeroLimitMemberCount: 0,
  memberCount: 3,
  allocatedMemberBudgetTotal: 90,
  unassignedSpend: null,
}

describe('BudgetDetailCard (readOnly)', () => {
  it('shows spend over hard limit without overrides or any reset text', () => {
    const { container } = render(<BudgetDetailCard data={assignedData} readOnly />)

    expect(screen.getByText('Spend / hard limit')).toBeInTheDocument()
    expect(screen.getByText('$40.00')).toBeInTheDocument()
    expect(screen.getByText(/\/ \$100\.00/)).toBeInTheDocument()
    expect(screen.queryByText(/user overrides/)).not.toBeInTheDocument()
    expect(screen.queryByText('No user overrides')).not.toBeInTheDocument()
    expect(container.textContent).not.toMatch(/reset/i)
  })

  it('still renders overrides summary when not read-only', () => {
    render(<BudgetDetailCard data={assignedData} projectName="p1" />)

    expect(screen.getByText('2 user overrides')).toBeInTheDocument()
  })

  it('requires projectName at compile time unless readOnly is true (CR-003, verified by tsc --noEmit)', () => {
    // @ts-expect-error - projectName is required when readOnly is omitted/false
    const element = <BudgetDetailCard data={assignedData} />

    expect(element).toBeDefined()
  })
})
