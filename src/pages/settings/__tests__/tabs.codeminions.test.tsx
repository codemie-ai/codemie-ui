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
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Layout, { type LayoutTab } from '@/components/Layouts/Layout/Layout'
import { SettingsTab } from '@/constants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { CODEMINIONS_ADMIN_PATH } from '@/constants/routes'
import { getNavigationTabs } from '@/pages/settings/tabs'
import { userStore } from '@/store/user'
import type { ConfigItem } from '@/types/entity/configuration'
import type { User } from '@/types/entity/user'
import { canAccessCodeMinionsAdminNav } from '@/utils/permissions'

const mockState = vi.hoisted(() => ({
  configs: [] as ConfigItem[],
  currentPath: '/settings/profile',
  sidebarActiveId: null as string | null,
  capturedLayoutProps: null as { tabs: LayoutTab[]; allowUnmatchedRoute?: boolean } | null,
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: {
    get configs() {
      return mockState.configs
    },
    isConfigFetched: true,
    fetchCustomerConfig: vi.fn(),
  },
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({
    currentRoute: { value: { path: mockState.currentPath } },
  }),
}))

vi.mock('@/components/Sidebar', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('@/components/SidebarNavigation', () => ({
  default: ({ activeId }: { activeId: string }) => {
    mockState.sidebarActiveId = activeId
    return <div data-testid="sidebar-nav" data-active-id={activeId} />
  },
}))

vi.mock('@/components/Layouts/Layout/PageLayout', () => ({
  default: ({ title, children }: { title?: string; children?: React.ReactNode }) => (
    <div data-testid="page-layout" data-title={title}>
      {children}
    </div>
  ),
}))

vi.mock('@/components/Layouts/Layout', () => ({
  Layout: (props: { tabs: LayoutTab[]; allowUnmatchedRoute?: boolean }) => {
    mockState.capturedLayoutProps = props
    return null
  },
}))

// tests/setup/moduleMocks.tsx stubs SettingsLayout globally; this file needs the real one
vi.unmock('@/pages/settings/components/SettingsLayout')

vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/profile-tab.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/aws.svg?react', () => ({ default: () => null }))

const makeUser = (overrides: Partial<User> = {}): User => overrides as User

const configItem = (id: string, enabled: boolean): ConfigItem => ({
  id,
  settings: { enabled },
})

describe('canAccessCodeMinionsAdminNav', () => {
  it.each([
    ['global admin', makeUser({ isAdmin: true }), true],
    ['maintainer', makeUser({ isMaintainer: true }), true],
    ['project admin', makeUser({ applicationsAdmin: ['proj-1'] }), true],
    ['auditor', makeUser({ isAuditor: true }), true],
    ['auditor + project admin', makeUser({ isAuditor: true, applicationsAdmin: ['proj-1'] }), true],
    ['regular user', makeUser({}), false],
    ['user with empty applicationsAdmin', makeUser({ applicationsAdmin: [] }), false],
    ['null', null, false],
    ['undefined', undefined, false],
  ])('%s -> %s', (_label, user, expected) => {
    expect(canAccessCodeMinionsAdminNav(user)).toBe(expected)
  })
})

describe('getNavigationTabs — CodeMinions role and flag matrix', () => {
  const adminChildren = (user: User | null, codeMinions: boolean) =>
    getNavigationTabs({
      user,
      flags: { codeMinions },
    }).find((t) => t.id === SettingsTab.ADMINISTRATION)?.children ?? []

  it.each([
    ['global admin', makeUser({ isAdmin: true })],
    ['maintainer', makeUser({ isMaintainer: true })],
    ['project admin', makeUser({ applicationsAdmin: ['proj-1'] })],
    ['auditor', makeUser({ isAuditor: true })],
    ['auditor + project admin', makeUser({ isAuditor: true, applicationsAdmin: ['proj-1'] })],
  ])('shows CodeMinions tab for %s when feature is enabled', (_label, user) => {
    const children = adminChildren(user, true)
    const tab = children.find((c) => c.id === SettingsTab.CODEMINIONS)

    expect(tab).toMatchObject({
      id: SettingsTab.CODEMINIONS,
      name: 'CodeMinions',
      url: CODEMINIONS_ADMIN_PATH,
    })
    const names = children.map((c) => c.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })

  it.each([
    ['global admin', makeUser({ isAdmin: true })],
    ['maintainer', makeUser({ isMaintainer: true })],
    ['project admin', makeUser({ applicationsAdmin: ['proj-1'] })],
    ['auditor', makeUser({ isAuditor: true })],
  ])('hides CodeMinions tab for %s when feature is disabled', (_label, user) => {
    const childIds = adminChildren(user, false).map((c) => c.id)
    expect(childIds).not.toContain(SettingsTab.CODEMINIONS)
  })

  it('hides CodeMinions tab for a regular user even when feature is enabled', () => {
    const childIds = adminChildren(makeUser({}), true).map((c) => c.id)
    expect(childIds).not.toContain(SettingsTab.CODEMINIONS)
  })

  it('does not grant auditor-only tabs to a project admin without auditor role', () => {
    const childIds = getNavigationTabs({
      user: makeUser({ applicationsAdmin: ['proj-1'] }),
      flags: {
        codeMinions: true,
        budgetManagement: true,
        costCenters: true,
      },
    })
      .find((t) => t.id === SettingsTab.ADMINISTRATION)
      ?.children?.map((c) => c.id)

    expect(childIds).toContain(SettingsTab.CODEMINIONS)
    expect(childIds).toContain(SettingsTab.PROJECTS_MANAGEMENT)
    expect(childIds).not.toContain(SettingsTab.USERS_MANAGEMENT)
    expect(childIds).not.toContain(SettingsTab.BUDGETS_MANAGEMENT)
    expect(childIds).not.toContain(SettingsTab.COST_CENTERS_MANAGEMENT)
  })
})

describe('SettingsLayout — CodeMinions nav and allowUnmatchedRoute forwarding', () => {
  beforeEach(() => {
    mockState.configs = []
    mockState.capturedLayoutProps = null
  })

  const renderSettingsLayout = async (user: Partial<User>, allowUnmatchedRoute?: boolean) => {
    userStore.user = user as User
    const { default: SettingsLayout } = await import('../components/SettingsLayout')
    render(
      <MemoryRouter>
        <SettingsLayout allowUnmatchedRoute={allowUnmatchedRoute} />
      </MemoryRouter>
    )
    return mockState.capturedLayoutProps
  }

  it('resolves CodeMinions and Marketplace flags from appInfoStore.configs', async () => {
    mockState.configs = [
      configItem(FEATURE_FLAGS.CODEMINIONS, true),
      configItem(FEATURE_FLAGS.MARKETPLACE_MANAGEMENT, true),
    ]

    const props = await renderSettingsLayout({ isMaintainer: true })
    const ids =
      props?.tabs.find((t) => t.id === SettingsTab.ADMINISTRATION)?.children?.map((c) => c.id) ?? []

    expect(ids).toEqual(
      expect.arrayContaining([
        SettingsTab.CODEMINIONS,
        SettingsTab.MARKETPLACE_MANAGEMENT_OVERVIEW,
        SettingsTab.MODELS_MANAGEMENT,
        SettingsTab.CUSTOMER_CONFIGURATION,
      ])
    )
  })

  it('forwards allowUnmatchedRoute to Layout', async () => {
    const props = await renderSettingsLayout({ isAdmin: true }, true)
    expect(props?.allowUnmatchedRoute).toBe(true)
  })
})

describe('Layout — allowUnmatchedRoute', () => {
  const sampleTabs: LayoutTab[] = [
    {
      id: SettingsTab.PROFILE,
      name: 'Profile',
      title: 'Profile',
      url: '/settings/profile',
    },
  ]

  beforeEach(() => {
    mockState.currentPath = '/settings/administration/codeminions'
    mockState.sidebarActiveId = null
  })

  it('renders Not found by default when no tab matches the current route', () => {
    render(<Layout tabs={sampleTabs} content={<div>Admin content</div>} />)

    expect(screen.getByText('Not found')).toBeInTheDocument()
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument()
  })

  it('renders content with activeId="" when allowUnmatchedRoute is true', () => {
    render(
      <Layout
        tabs={sampleTabs}
        content={<div>Admin content</div>}
        contentTitle="CodeMinions"
        allowUnmatchedRoute
      />
    )

    expect(screen.getByText('Admin content')).toBeInTheDocument()
    expect(screen.getByTestId('sidebar-nav')).toHaveAttribute('data-active-id', '')
    expect(screen.getByTestId('page-layout')).toHaveAttribute('data-title', 'CodeMinions')
  })
})
