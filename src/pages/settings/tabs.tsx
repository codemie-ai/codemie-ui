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
import { MARKETPLACE_MANAGEMENT_PATH } from '@/constants/routes'
import { isEnterpriseEdition } from '@/utils/enterpriseEdition'
import {
  isBudgetManagementEnabled,
  isCohortsEnabled,
  isCostCentersEnabled,
  isMarketplaceManagementEnabled,
  isMcpEnabled,
  isTeamsEnabled,
} from '@/utils/featureFlags'

// Enterprise-only admin items. Users management is intentionally NOT part of this list —
// it is available to Admin, Maintainer, and Auditor regardless of Enterprise Edition
// (see `usersManagementTab` below).
const getEnterpriseAdminItems = (isMcpFeatureEnabled: boolean): LayoutTab[] => [
  {
    id: SettingsTab.CATEGORIES_MANAGEMENT,
    name: 'Categories management',
    title: 'Categories management',
    url: '/settings/administration/categories',
  },
  ...(isMcpFeatureEnabled
    ? [
        {
          id: SettingsTab.MCP_MANAGEMENT,
          name: 'MCPs management',
          title: 'MCPs catalog management',
          url: '/settings/administration/mcps',
        },
      ]
    : []),
  {
    id: SettingsTab.PROVIDERS_MANAGEMENT,
    name: 'Providers management',
    title: 'Providers management',
    url: '/settings/administration/providers',
  },
]

interface AdminChildrenContext {
  isAdmin: boolean
  isAuditor: boolean
  isMaintainer: boolean
  isPlatformAdmin: boolean
  isProjectAdmin: boolean
  isMcpFeatureEnabled: boolean
  isCostCentersFeatureEnabled: boolean
  isCohortsFeatureEnabled: boolean
  isTeamsBotEnabled: boolean
  isMarketplaceMgmtEnabled: boolean
  isEnterprise: boolean
  projectsTab: LayoutTab
  activityEventsTab: LayoutTab[]
  usersManagementTab: LayoutTab[]
  budgetsManagementTab: LayoutTab[]
}

const buildAdministrationChildren = (ctx: AdminChildrenContext): LayoutTab[] => {
  const customerConfigurationTab: LayoutTab = {
    id: SettingsTab.CUSTOMER_CONFIGURATION,
    name: 'Customer Configuration',
    title: 'Customer Configuration',
    url: '/settings/administration/customer-configuration',
  }
  const costCentersTab: LayoutTab[] = ctx.isCostCentersFeatureEnabled
    ? [
        {
          id: SettingsTab.COST_CENTERS_MANAGEMENT,
          name: 'Cost centers management',
          title: 'Cost centers management',
          url: '/settings/administration/cost-centers',
        },
      ]
    : []
  // Personal data: platform admins only, not maintainers.
  const cohortsTab: LayoutTab[] =
    ctx.isCohortsFeatureEnabled && ctx.isPlatformAdmin
      ? [
          {
            id: SettingsTab.COHORTS_MANAGEMENT,
            name: 'Cohorts management',
            title: 'Cohorts management',
            url: '/settings/administration/cohorts',
          },
        ]
      : []
  if (ctx.isAdmin) {
    return [
      ...ctx.activityEventsTab,
      customerConfigurationTab,
      ...costCentersTab,
      ...cohortsTab,
      ctx.projectsTab,
      ...ctx.usersManagementTab,
      ...ctx.budgetsManagementTab,
      ...(ctx.isMarketplaceMgmtEnabled
        ? [
            {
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
          ]
        : []),
      {
        id: SettingsTab.MODELS_MANAGEMENT,
        name: 'Model management',
        title: 'Model management',
        url: '/settings/administration/models',
      },
      ...(ctx.isEnterprise ? getEnterpriseAdminItems(ctx.isMcpFeatureEnabled) : []),
    ].sort((a, b) => a.name.localeCompare(b.name))
  }
  if (ctx.isAuditor) {
    return [
      ...costCentersTab,
      ctx.projectsTab,
      ...ctx.usersManagementTab,
      ...ctx.budgetsManagementTab,
    ].sort((a, b) => a.name.localeCompare(b.name))
  }
  return [
    ...ctx.activityEventsTab,
    // the write guard admits maintainers too, so the tab must reach them
    ...(ctx.isMaintainer ? [customerConfigurationTab] : []),
    ctx.projectsTab,
    ...(ctx.isMaintainer && ctx.isMarketplaceMgmtEnabled
      ? [
          {
            id: SettingsTab.MARKETPLACE_MANAGEMENT_OVERVIEW,
            name: 'Marketplace management',
            title: 'Marketplace management',
            url: MARKETPLACE_MANAGEMENT_PATH,
          },
        ]
      : []),
  ]
}

export const getNavigationTabs = (
  isAdmin: boolean, // admin or maintainer
  awsSupported = false,
  isMaintainer = false,
  isProjectAdmin = false,
  isAuditor = false,
  isPlatformAdmin = false
): LayoutTab[] => {
  const isMcpFeatureEnabled = isMcpEnabled()
  const isCostCentersFeatureEnabled = isCostCentersEnabled()
  const isCohortsFeatureEnabled = isCohortsEnabled()
  const isBudgetMgmtEnabled = isBudgetManagementEnabled()
  const isTeamsBotEnabled = isTeamsEnabled()
  const isMarketplaceMgmtEnabled = isMarketplaceManagementEnabled()
  const isEnterprise = isEnterpriseEdition()

  const budgetsManagementTab: LayoutTab[] =
    isBudgetMgmtEnabled && (isAdmin || isMaintainer || isAuditor)
      ? [
          {
            id: SettingsTab.BUDGETS_MANAGEMENT,
            name: 'Budgets management',
            title: 'Budgets management',
            url: '/settings/administration/budgets',
          },
        ]
      : []

  const usersManagementTab: LayoutTab[] =
    isAdmin || isMaintainer || isAuditor
      ? [
          {
            id: SettingsTab.USERS_MANAGEMENT,
            name: 'Users management',
            title: 'Users management',
            url: '/settings/administration/users',
          },
        ]
      : []

  const activityEventsTab: LayoutTab[] = isMaintainer
    ? [
        {
          id: SettingsTab.ACTIVITY_EVENTS,
          name: 'Activity events',
          title: 'Activity events',
          url: '/settings/administration/activity-events',
        },
      ]
    : []

  const projectsTab: LayoutTab = {
    id: SettingsTab.PROJECTS_MANAGEMENT,
    name: 'Projects management',
    title: 'Projects management',
    url: '/settings/administration/projects',
  }

  const administrationChildren = buildAdministrationChildren({
    isAdmin,
    isAuditor,
    isMaintainer,
    isPlatformAdmin,
    isProjectAdmin,
    isMcpFeatureEnabled,
    isCostCentersFeatureEnabled,
    isCohortsFeatureEnabled,
    isTeamsBotEnabled,
    isMarketplaceMgmtEnabled,
    isEnterprise,
    projectsTab,
    activityEventsTab,
    usersManagementTab,
    budgetsManagementTab,
  })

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
