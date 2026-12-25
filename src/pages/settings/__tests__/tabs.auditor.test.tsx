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

import { describe, expect, it, vi } from 'vitest'

import { SettingsTab } from '@/constants'
import type { User } from '@/types/entity/user'

vi.mock('@/utils/featureFlags', () => ({
  isBudgetManagementEnabled: () => true,
  isMcpEnabled: () => false,
  isCostCentersEnabled: () => false,
  isCohortsEnabled: () => false,
  isTeamsEnabled: () => false,
  isMarketplaceManagementEnabled: () => true,
  isCodeMinionsEnabled: () => false,
}))

vi.mock('@/utils/enterpriseEdition', () => ({
  isEnterpriseEdition: () => false,
}))

vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/profile-tab.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/aws.svg?react', () => ({ default: () => null }))

describe('getNavigationTabs — auditor role', () => {
  it('auditor sees Projects, Users, and Budgets under Administration', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const tabs = getNavigationTabs({ user: { isAuditor: true } as User })
    const adminTab = tabs.find((t) => t.id === 'administration')
    expect(adminTab).toBeDefined()
    const childIds = adminTab!.children?.map((c) => c.id) ?? []
    expect(childIds).toContain('projects_management')
    expect(childIds).toContain('users_management')
    expect(childIds).toContain('budgets_management')
  })

  it('auditor does not see Activity Events', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const tabs = getNavigationTabs({ user: { isAuditor: true } as User })
    const adminTab = tabs.find((t) => t.id === 'administration')
    const childIds = adminTab?.children?.map((c) => c.id) ?? []
    expect(childIds).not.toContain('activity_events')
  })

  it('regular user without any role does not see Users or Budgets tabs', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const tabs = getNavigationTabs({ user: {} as User })
    const adminTab = tabs.find((t) => t.id === 'administration')
    const childIds = adminTab?.children?.map((c) => c.id) ?? []
    expect(childIds).not.toContain('users_management')
    expect(childIds).not.toContain('budgets_management')
  })

  it('admin sees Users management even without Enterprise Edition', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const tabs = getNavigationTabs({ user: { isAdmin: true } as User })
    const adminTab = tabs.find((t) => t.id === 'administration')
    const childIds = adminTab?.children?.map((c) => c.id) ?? []
    expect(childIds).toContain('projects_management')
    expect(childIds).toContain('users_management')
  })

  it('maintainer sees Users management even without Enterprise Edition', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const tabs = getNavigationTabs({ user: { isMaintainer: true } as User })
    const adminTab = tabs.find((t) => t.id === 'administration')
    const childIds = adminTab?.children?.map((c) => c.id) ?? []
    expect(childIds).toContain('users_management')
  })

  describe('Cost centers tab (EPMCDME-17380)', () => {
    const loadChildIds = async (costCenters: boolean, user: Partial<User>) => {
      const { getNavigationTabs } = await import('@/pages/settings/tabs')
      const tabs = getNavigationTabs({
        user: user as User,
        flags: { costCenters, budgetManagement: true },
      })
      return tabs.find((t) => t.id === 'administration')?.children?.map((c) => c.id) ?? []
    }

    it('auditor sees Cost centers management when the feature flag is on', async () => {
      const childIds = await loadChildIds(true, { isAuditor: true })
      expect(childIds).toContain('cost_centers_management')
    })

    it('auditor sees Cost centers management in the same order as admin', async () => {
      const auditorIds = await loadChildIds(true, { isAuditor: true })
      const adminIds = await loadChildIds(true, { isAdmin: true })
      const auditorOrder = auditorIds.filter((id) =>
        ['cost_centers_management', 'projects_management', 'users_management'].includes(id)
      )
      const adminOrder = adminIds.filter((id) =>
        ['cost_centers_management', 'projects_management', 'users_management'].includes(id)
      )
      expect(auditorOrder).toEqual(adminOrder)
    })

    it('auditor does not see Cost centers management when the feature flag is off', async () => {
      const childIds = await loadChildIds(false, { isAuditor: true })
      expect(childIds).not.toContain('cost_centers_management')
    })

    it('admin still sees Cost centers management', async () => {
      const childIds = await loadChildIds(true, { isAdmin: true })
      expect(childIds).toContain('cost_centers_management')
    })

    it('user with no admin, maintainer or auditor role does not see Cost centers management', async () => {
      const childIds = await loadChildIds(true, {})
      expect(childIds).not.toContain('cost_centers_management')
    })
  })

  it('auditor and maintainer see CodeMinions only when the feature flag is enabled', async () => {
    const { getNavigationTabs } = await import('@/pages/settings/tabs')
    const childIds = (user: Partial<User>, codeMinions: boolean) =>
      getNavigationTabs({ user: user as User, flags: { codeMinions } })
        .find((t) => t.id === SettingsTab.ADMINISTRATION)
        ?.children?.map((c) => c.id) ?? []

    expect(childIds({ isAuditor: true }, false)).not.toContain(SettingsTab.CODEMINIONS)
    expect(childIds({ isMaintainer: true }, false)).not.toContain(SettingsTab.CODEMINIONS)
    expect(childIds({ isAuditor: true }, true)).toContain(SettingsTab.CODEMINIONS)
    expect(childIds({ isMaintainer: true }, true)).toContain(SettingsTab.CODEMINIONS)
    expect(childIds({}, true)).not.toContain(SettingsTab.CODEMINIONS)
  })
})
