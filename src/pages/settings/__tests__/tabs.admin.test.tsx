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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SettingsTab } from '@/constants'
import type { User } from '@/types/entity/user'

const flags = vi.hoisted(() => ({
  budget: true,
  enterprise: false,
  cohorts: false,
  codeMinions: false,
}))

vi.mock('@/utils/featureFlags', () => ({
  isBudgetManagementEnabled: () => flags.budget,
  isMcpEnabled: () => false,
  isCostCentersEnabled: () => false,
  isCohortsEnabled: () => flags.cohorts,
  isTeamsEnabled: () => false,
  isMarketplaceManagementEnabled: () => false,
  isCodeMinionsEnabled: () => flags.codeMinions,
}))

vi.mock('@/utils/enterpriseEdition', () => ({
  isEnterpriseEdition: () => flags.enterprise,
}))

vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/profile-tab.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/aws.svg?react', () => ({ default: () => null }))

const adminChildIds = async (): Promise<string[]> => {
  const { getNavigationTabs } = await import('@/pages/settings/tabs')
  const tabs = getNavigationTabs({
    user: { isAdmin: true } as User,
    flags: {
      budgetManagement: flags.budget,
      enterprise: flags.enterprise,
      cohorts: flags.cohorts,
      codeMinions: flags.codeMinions,
      mcp: false,
      costCenters: false,
      marketplaceManagement: false,
    },
  })
  return tabs.find((t) => t.id === SettingsTab.ADMINISTRATION)?.children?.map((c) => c.id) ?? []
}

describe('getNavigationTabs — admin role Budget Management visibility', () => {
  beforeEach(() => {
    flags.budget = true
    flags.enterprise = false
    flags.cohorts = false
    flags.codeMinions = false
  })

  it('admin sees Budgets management without Enterprise Edition', async () => {
    expect(await adminChildIds()).toContain('budgets_management')
  })

  it('admin does not see Categories or Providers management without Enterprise Edition', async () => {
    const childIds = await adminChildIds()
    expect(childIds).not.toContain('categories_management')
    expect(childIds).not.toContain('providers_management')
  })

  it('admin sees Categories and Providers management with Enterprise Edition', async () => {
    flags.enterprise = true
    const childIds = await adminChildIds()
    expect(childIds).toContain('categories_management')
    expect(childIds).toContain('providers_management')
  })

  it('admin does not see Budgets management when the feature flag is off', async () => {
    flags.budget = false
    expect(await adminChildIds()).not.toContain('budgets_management')
  })

  it('admin sees CodeMinions tab only when the feature flag is on', async () => {
    expect(await adminChildIds()).not.toContain(SettingsTab.CODEMINIONS)

    flags.codeMinions = true
    expect(await adminChildIds()).toContain(SettingsTab.CODEMINIONS)
  })

  it('shows Cohorts management under administration only when isCohortsEnabled', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const adminChildren = (user: Partial<User>) =>
      getNavigationTabs({
        user: user as User,
        flags: { cohorts: flags.cohorts },
      }).find((t) => t.id === SettingsTab.ADMINISTRATION)?.children ?? []

    expect(adminChildren({ isAdmin: true }).map((c) => c.name)).not.toContain('Cohorts management')

    flags.cohorts = true
    const names = adminChildren({ isAdmin: true }).map((c) => c.name)
    const cohorts = adminChildren({ isAdmin: true }).find((c) => c.name === 'Cohorts management')
    expect(cohorts?.id).toBe('cohorts_management')
    expect(cohorts?.url).toBe('/settings/administration/cohorts')
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    expect(adminChildren({ isAuditor: true }).map((c) => c.name)).not.toContain(
      'Cohorts management'
    )
  })

  it('shows Cohorts management to platform admins only, not to maintainers', async () => {
    flags.cohorts = true
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const names = (user: Partial<User>) =>
      (
        getNavigationTabs({
          user: user as User,
          flags: { cohorts: true },
        }).find((t) => t.id === SettingsTab.ADMINISTRATION)?.children ?? []
      ).map((c) => c.name)

    expect(names({ isAdmin: true })).toContain('Cohorts management')
    expect(names({ isMaintainer: true })).not.toContain('Cohorts management')
    expect(names({ isAdmin: true, isMaintainer: true })).toContain('Cohorts management')
  })
})
