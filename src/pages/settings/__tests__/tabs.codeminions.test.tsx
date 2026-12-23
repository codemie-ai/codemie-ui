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

import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { LayoutTab } from '@/components/Layouts/Layout/Layout'
import { userStore } from '@/store/user'

const captured = vi.hoisted(() => ({ tabs: [] as unknown[] }))

vi.mock('@/utils/featureFlags', () => ({
  isBudgetManagementEnabled: () => false,
  isMcpEnabled: () => false,
  isCostCentersEnabled: () => false,
  isCohortsEnabled: () => false,
  isTeamsEnabled: () => false,
  isMarketplaceManagementEnabled: () => true,
}))

vi.mock('@/utils/enterpriseEdition', () => ({
  isEnterpriseEdition: () => false,
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: { configs: [], fetchCustomerConfig: vi.fn() },
}))

vi.mock('@/components/Layouts/Layout', () => ({
  Layout: ({ tabs }: { tabs: unknown[] }) => {
    captured.tabs = tabs
    return null
  },
}))

// tests/setup/moduleMocks.tsx stubs SettingsLayout globally; this file needs the real one
vi.unmock('@/pages/settings/components/SettingsLayout')

vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/profile-tab.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/aws.svg?react', () => ({ default: () => null }))

const renderedAdminChildIds = async (user: Record<string, boolean>): Promise<string[]> => {
  userStore.user = user as unknown as typeof userStore.user
  const { default: SettingsLayout } = await import('../components/SettingsLayout')
  render(
    <MemoryRouter>
      <SettingsLayout />
    </MemoryRouter>
  )
  const adminTab = (captured.tabs as LayoutTab[]).find((t) => t.id === 'administration')
  return adminTab?.children?.map((c) => c.id) ?? []
}

describe('SettingsLayout — no CodeMinions tab', () => {
  beforeEach(() => {
    captured.tabs = []
  })

  it('a maintainer has no CodeMinions tab but keeps Marketplace, Models and Customer config', async () => {
    const ids = await renderedAdminChildIds({ isMaintainer: true })

    expect(ids).not.toContain('codeminions_enablement')
    expect(ids).toEqual(
      expect.arrayContaining([
        'marketplace-management-overview',
        'models_management',
        'customer_configuration',
      ])
    )
  })

  it('a global admin has no CodeMinions tab either: the switch lives in the project modal', async () => {
    const ids = await renderedAdminChildIds({ isAdmin: true })

    expect(ids).not.toContain('codeminions_enablement')
  })
})
