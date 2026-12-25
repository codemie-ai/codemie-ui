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

import AwsSvg from '@/assets/icons/aws.svg?react'
import AdminTabSvg from '@/assets/icons/lightning.svg?react'
import ProfileTabSvg from '@/assets/icons/profile-tab.svg?react'
import { LayoutTab } from '@/components/Layouts/Layout/Layout'
import { SettingsTab } from '@/constants'
import {
  CODEMINIONS_ADMIN_PATH,
  COHORTS_PATH,
  MARKETPLACE_MANAGEMENT_PATH,
} from '@/constants/routes'
import type { User } from '@/types/entity/user'
import { isEnterpriseEdition } from '@/utils/enterpriseEdition'
import {
  isBudgetManagementEnabled,
  isCodeMinionsEnabled,
  isCohortsEnabled,
  isCostCentersEnabled,
  isMarketplaceManagementEnabled,
  isMcpEnabled,
} from '@/utils/featureFlags'
import { canAccessCodeMinionsAdminNav, canAccessUsersTab } from '@/utils/permissions'

export interface NavigationFeatureFlags {
  mcp: boolean
  costCenters: boolean
  cohorts: boolean
  budgetManagement: boolean
  marketplaceManagement: boolean
  codeMinions: boolean
  enterprise: boolean
}

export interface NavigationTabsOptions {
  user?: User | null
  awsSupported?: boolean
  flags?: Partial<NavigationFeatureFlags>
}

interface DeclarativeTab {
  visible: boolean
  tab: LayoutTab
}

const buildAdministrationChildren = (
  user: User | null | undefined,
  flags: NavigationFeatureFlags
): LayoutTab[] => {
  const isPlatformAdmin = !!user?.isAdmin
  const isMaintainer = !!user?.isMaintainer
  const isAdminOrMaintainer = isPlatformAdmin || isMaintainer
  const isAuditor = !!user?.isAuditor

  const items: DeclarativeTab[] = [
    {
      visible: isMaintainer,
      tab: {
        id: SettingsTab.ACTIVITY_EVENTS,
        name: 'Activity events',
        title: 'Activity events',
        url: '/settings/administration/activity-events',
      },
    },
    {
      visible: flags.budgetManagement && (isAdminOrMaintainer || isAuditor),
      tab: {
        id: SettingsTab.BUDGETS_MANAGEMENT,
        name: 'Budgets management',
        title: 'Budgets management',
        url: '/settings/administration/budgets',
      },
    },
    {
      visible: flags.enterprise && isAdminOrMaintainer,
      tab: {
        id: SettingsTab.CATEGORIES_MANAGEMENT,
        name: 'Categories management',
        title: 'Categories management',
        url: '/settings/administration/categories',
      },
    },
    {
      visible: flags.codeMinions && canAccessCodeMinionsAdminNav(user),
      tab: {
        id: SettingsTab.CODEMINIONS,
        name: 'CodeMinions',
        title: 'CodeMinions',
        url: CODEMINIONS_ADMIN_PATH,
      },
    },
    // Personal data: platform admins only, not maintainers.
    {
      visible: flags.cohorts && isPlatformAdmin,
      tab: {
        id: SettingsTab.COHORTS_MANAGEMENT,
        name: 'Cohorts management',
        title: 'Cohorts management',
        url: COHORTS_PATH,
      },
    },
    {
      visible: flags.costCenters && (isAdminOrMaintainer || isAuditor),
      tab: {
        id: SettingsTab.COST_CENTERS_MANAGEMENT,
        name: 'Cost centers management',
        title: 'Cost centers management',
        url: '/settings/administration/cost-centers',
      },
    },
    {
      visible: isAdminOrMaintainer,
      tab: {
        id: SettingsTab.CUSTOMER_CONFIGURATION,
        name: 'Customer Configuration',
        title: 'Customer Configuration',
        url: '/settings/administration/customer-configuration',
      },
    },
    {
      visible: flags.marketplaceManagement && isAdminOrMaintainer,
      tab: {
        id: SettingsTab.MARKETPLACE_MANAGEMENT_OVERVIEW,
        name: 'Marketplace management',
        title: 'Marketplace management',
        // Sub-navigation lives in the in-page MarketplaceTabsBar, which
        // also carries the pending/cleanup counts. Duplicating it as
        // sidebar `children` gave two controls for the same three URLs,
        // and the sidebar's prefix matching highlighted "Overview" on all
        // three routes.
        url: MARKETPLACE_MANAGEMENT_PATH,
      },
    },
    {
      visible: flags.enterprise && flags.mcp && isAdminOrMaintainer,
      tab: {
        id: SettingsTab.MCP_MANAGEMENT,
        name: 'MCPs management',
        title: 'MCPs catalog management',
        url: '/settings/administration/mcps',
      },
    },
    {
      visible: isAdminOrMaintainer,
      tab: {
        id: SettingsTab.MODELS_MANAGEMENT,
        name: 'Model management',
        title: 'Model management',
        url: '/settings/administration/models',
      },
    },
    {
      visible: true,
      tab: {
        id: SettingsTab.PROJECTS_MANAGEMENT,
        name: 'Projects management',
        title: 'Projects management',
        url: '/settings/administration/projects',
      },
    },
    {
      visible: flags.enterprise && isAdminOrMaintainer,
      tab: {
        id: SettingsTab.PROVIDERS_MANAGEMENT,
        name: 'Providers management',
        title: 'Providers management',
        url: '/settings/administration/providers',
      },
    },
    // Available to Admin, Maintainer, and Auditor regardless of Enterprise Edition.
    {
      visible: canAccessUsersTab(user),
      tab: {
        id: SettingsTab.USERS_MANAGEMENT,
        name: 'Users management',
        title: 'Users management',
        url: '/settings/administration/users',
      },
    },
  ]

  return items
    .filter((entry) => entry.visible)
    .map((entry) => entry.tab)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const getNavigationTabs = ({
  user,
  awsSupported = false,
  flags,
}: NavigationTabsOptions = {}): LayoutTab[] => {
  const resolvedFlags: NavigationFeatureFlags = {
    mcp: flags?.mcp ?? isMcpEnabled(),
    costCenters: flags?.costCenters ?? isCostCentersEnabled(),
    cohorts: flags?.cohorts ?? isCohortsEnabled(),
    budgetManagement: flags?.budgetManagement ?? isBudgetManagementEnabled(),
    marketplaceManagement: flags?.marketplaceManagement ?? isMarketplaceManagementEnabled(),
    codeMinions: flags?.codeMinions ?? isCodeMinionsEnabled(),
    enterprise: flags?.enterprise ?? isEnterpriseEdition(),
  }

  const administrationChildren = buildAdministrationChildren(user, resolvedFlags)

  const administrationTab: LayoutTab = {
    id: SettingsTab.ADMINISTRATION,
    name: 'Administration',
    title: 'Administration',
    url: '/settings/administration',
    icon: <AdminTabSvg />,
    children: administrationChildren,
  }

  // Build AWS children and sort alphabetically
  const awsChildren = [
    {
      id: SettingsTab.AWS_ASSISTANTS,
      name: 'Agents',
      title: 'AWS Integration',
      url: '/settings/aws/assistants',
    },
    {
      id: SettingsTab.AWS_WORKFLOWS,
      name: 'Flows',
      title: 'AWS Integration',
      url: '/settings/aws/workflows',
    },
    {
      id: SettingsTab.AWS_DATA_SOURCES,
      name: 'Knowledge Bases',
      title: 'AWS Integration',
      url: '/settings/aws/data-sources',
    },
    {
      id: SettingsTab.AWS_GUARDRAILS,
      name: 'Guardrails',
      title: 'AWS Integration',
      url: '/settings/aws/guardrails',
    },
    {
      id: SettingsTab.AWS_AGENTCORE_RUNTIMES,
      name: 'AgentCore Runtimes',
      title: 'AWS Integration',
      url: '/settings/aws/agentcore-runtimes',
    },
  ].sort((a, b) => a.name.localeCompare(b.name))

  return [
    {
      id: SettingsTab.PROFILE,
      name: 'Profile',
      title: 'Profile',
      url: '/settings/profile',
      icon: <ProfileTabSvg />,
    },
    ...(administrationTab.children?.length ? [administrationTab] : []),
    ...(awsSupported
      ? [
          {
            id: 'aws',
            name: 'AWS Integration',
            title: '',
            section: 'External Vendors',
            url: '/settings/aws',
            icon: <AwsSvg />,
            children: awsChildren,
          },
        ]
      : []),
  ]
}
