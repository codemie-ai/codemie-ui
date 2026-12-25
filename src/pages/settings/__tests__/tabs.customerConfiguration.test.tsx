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
  isMarketplaceManagementEnabled: () => false,
  isCodeMinionsEnabled: () => false,
}))

vi.mock('@/utils/enterpriseEdition', () => ({
  isEnterpriseEdition: () => false,
}))

vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/profile-tab.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/aws.svg?react', () => ({ default: () => null }))

const adminChildIds = async (user: Partial<User>, codeMinions = false) => {
  const { getNavigationTabs } = await import('@/pages/settings/tabs')
  const tabs = getNavigationTabs({
    user: user as User,
    flags: { codeMinions },
  })
  const adminTab = tabs.find((t) => t.id === SettingsTab.ADMINISTRATION)
  return adminTab?.children?.map((c) => c.id) ?? []
}

describe('Customer Configuration tab visibility', () => {
  it('an admin sees the tab', async () => {
    expect(await adminChildIds({ isAdmin: true })).toContain('customer_configuration')
  })

  // the write guard admits maintainers, so navigation must too
  it('a maintainer who is not an admin sees the tab', async () => {
    expect(await adminChildIds({ isMaintainer: true })).toContain('customer_configuration')
  })

  it('a project admin does not see the tab', async () => {
    expect(await adminChildIds({ applicationsAdmin: ['proj-1'] })).not.toContain(
      'customer_configuration'
    )
  })

  it('a regular user does not see the tab', async () => {
    expect(await adminChildIds({})).not.toContain('customer_configuration')
  })

  it('a project admin sees CodeMinions when enabled without gaining Customer Configuration', async () => {
    const childIds = await adminChildIds({ applicationsAdmin: ['proj-1'] }, true)
    expect(childIds).toContain(SettingsTab.CODEMINIONS)
    expect(childIds).not.toContain('customer_configuration')
  })
})
