// Copyright 2026 EPAM Systems, Inc. ("EPAM")
// Licensed under the Apache License, Version 2.0

import { FC } from 'react'

import {
  PROJECTS_MANAGEMENT_BUDGETS,
  PROJECTS_MANAGEMENT_DETAIL,
  PROJECTS_MANAGEMENT_INTEGRATIONS,
  PROJECTS_MANAGEMENT_AUDIT,
  PROJECTS_MANAGEMENT_MEMBERS,
  PROJECTS_MANAGEMENT_MODELS,
  PROJECTS_MANAGEMENT_OVERVIEW,
} from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import { cn } from '@/utils/utils'

export enum ProjectDetailsTab {
  Overview = 'overview',
  Members = 'members',
  Models = 'models',
  Budgets = 'budgets',
  Integrations = 'integrations',
  Audit = 'audit',
}

/**
 * Sections of the Project Details page. A new project-level area (e.g. MCP) is one entry
 * here, one route in router.tsx and one branch in ProjectDetailsPage.
 */
export const PROJECT_DETAILS_TABS: ReadonlyArray<{
  id: ProjectDetailsTab
  label: string
  route: string
}> = [
  { id: ProjectDetailsTab.Overview, label: 'Overview', route: PROJECTS_MANAGEMENT_DETAIL },
  { id: ProjectDetailsTab.Members, label: 'Members', route: PROJECTS_MANAGEMENT_MEMBERS },
  { id: ProjectDetailsTab.Models, label: 'Models', route: PROJECTS_MANAGEMENT_MODELS },
  { id: ProjectDetailsTab.Budgets, label: 'Budgets', route: PROJECTS_MANAGEMENT_BUDGETS },
  {
    id: ProjectDetailsTab.Integrations,
    label: 'Integrations',
    route: PROJECTS_MANAGEMENT_INTEGRATIONS,
  },
  { id: ProjectDetailsTab.Audit, label: 'Audit', route: PROJECTS_MANAGEMENT_AUDIT },
]

const TAB_BY_ROUTE: Record<string, ProjectDetailsTab> = {
  [PROJECTS_MANAGEMENT_DETAIL]: ProjectDetailsTab.Overview,
  [PROJECTS_MANAGEMENT_OVERVIEW]: ProjectDetailsTab.Overview,
  [PROJECTS_MANAGEMENT_MEMBERS]: ProjectDetailsTab.Members,
  [PROJECTS_MANAGEMENT_MODELS]: ProjectDetailsTab.Models,
  [PROJECTS_MANAGEMENT_BUDGETS]: ProjectDetailsTab.Budgets,
  [PROJECTS_MANAGEMENT_INTEGRATIONS]: ProjectDetailsTab.Integrations,
  [PROJECTS_MANAGEMENT_AUDIT]: ProjectDetailsTab.Audit,
}

export const getProjectDetailsTab = (routeName: string): ProjectDetailsTab =>
  TAB_BY_ROUTE[routeName] ?? ProjectDetailsTab.Overview

interface Props {
  projectName: string
  activeTab: ProjectDetailsTab
  visibleTabs: ReadonlyArray<ProjectDetailsTab>
}

const ProjectDetailsNavigation: FC<Props> = ({ projectName, activeTab, visibleTabs }) => {
  const router = useVueRouter()
  const tabs = PROJECT_DETAILS_TABS.filter((tab) => visibleTabs.includes(tab.id))

  return (
    <nav
      aria-label="Project sections"
      className="sticky top-0 z-20 -mx-6 shrink-0 border-b border-border-structural bg-surface-base-primary px-6"
    >
      <div className="flex gap-1 overflow-x-auto" role="tablist">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={cn(
                'shrink-0 px-2 pt-2 pb-4 text-sm text-text-primary border-b-2 border-transparent transition-colors hover:border-text-secondary focus-visible:rounded-md focus-visible:border-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text-primary',
                isActive &&
                  'border-text-primary hover:border-text-primary font-semibold cursor-default focus-visible:border-text-primary'
              )}
              onClick={() => {
                if (!isActive) router.push({ name: tab.route, params: { projectName } })
              }}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export default ProjectDetailsNavigation
