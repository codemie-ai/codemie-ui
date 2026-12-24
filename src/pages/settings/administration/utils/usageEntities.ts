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

import { FC, SVGProps } from 'react'

import ApplicationsSvg from '@/assets/icons/applications.svg?react'
import AssistantSvg from '@/assets/icons/assistant-alt.svg?react'
import LightningSvg from '@/assets/icons/lightning.svg?react'
import MarketplaceApplicationsSvg from '@/assets/icons/marketplace-applications.svg?react'
import MarketplaceAssistantSvg from '@/assets/icons/marketplace-assistant.svg?react'
import MarketplaceSkillSvg from '@/assets/icons/marketplace-skill.svg?react'
import MarketplaceWorkflowSvg from '@/assets/icons/marketplace-workflow.svg?react'
import WorkflowSvg from '@/assets/icons/workflow.svg?react'
import { ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import {
  ASSISTANTS_MARKETPLACE,
  ASSISTANTS_PROJECT,
  HOSTED_APPLICATIONS_MARKETPLACE,
  HOSTED_APPLICATIONS_PROJECT,
  SKILLS_MARKETPLACE,
  SKILLS_PROJECT,
  WORKFLOWS_ALL,
  WORKFLOWS_MARKETPLACE,
} from '@/constants/routes'
import { SKILL_INDEX_SCOPES } from '@/constants/skills'
import { WORKFLOW_LIST_SCOPE } from '@/pages/workflows/constants'
import { Category } from '@/types/entity/category'
import { FILTER_ENTITY } from '@/utils/filters'

export const USAGE_SCOPES = ['project', 'marketplace'] as const
export type UsageScope = (typeof USAGE_SCOPES)[number]

export type UsageEntityId = 'assistants' | 'workflows' | 'hosted' | 'skills'

export interface UsageDestination {
  route: string
  /** Saved list filter the destination reads; set before navigating. */
  filterKey?: string
  /** Query the destination reads from the URL; the category is added to it. */
  query?: Record<string, string>
}

type SvgComponent = FC<SVGProps<SVGSVGElement>>

export type CategoryCountKey = Extract<keyof Category, `${UsageScope}${string}Count`>

export interface UsageEntityDef {
  id: UsageEntityId
  /** Plural noun for tooltips and copy: "Project <name>", "assistants, workflows ...". */
  name: string
  countKeys: Record<UsageScope, CategoryCountKey>
  icons: Record<UsageScope, SvgComponent>
  /** Where each count opens: the list it counts, filtered to the category. */
  destinations: Record<UsageScope, UsageDestination>
  /** Counts that open a list only when the user can view hosted apps. */
  gatedByHosted?: true
}

/**
 * Every kind of resource a category can be used by, in column order. The counts, the "all counts
 * present" rule, the Usage grid and the delete copy all derive from this one list, so a count
 * cannot be added to one of them and missed in another.
 */
export const USAGE_ENTITIES: readonly UsageEntityDef[] = [
  {
    id: 'assistants',
    name: 'assistants',
    countKeys: {
      project: 'projectAssistantCount',
      marketplace: 'marketplaceAssistantCount',
    },
    icons: { project: AssistantSvg, marketplace: MarketplaceAssistantSvg },
    destinations: {
      project: {
        route: ASSISTANTS_PROJECT,
        filterKey: `${FILTER_ENTITY.ASSISTANTS}.${ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER}`,
      },
      marketplace: {
        route: ASSISTANTS_MARKETPLACE,
        filterKey: `${FILTER_ENTITY.ASSISTANTS}.${ASSISTANT_INDEX_SCOPES.MARKETPLACE}`,
      },
    },
  },
  {
    id: 'workflows',
    name: 'workflows',
    countKeys: {
      project: 'projectWorkflowCount',
      marketplace: 'marketplaceWorkflowCount',
    },
    icons: { project: WorkflowSvg, marketplace: MarketplaceWorkflowSvg },
    destinations: {
      project: {
        route: WORKFLOWS_ALL,
        filterKey: `${FILTER_ENTITY.WORKFLOWS}.${WORKFLOW_LIST_SCOPE.ALL}`,
      },
      marketplace: {
        route: WORKFLOWS_MARKETPLACE,
        filterKey: `${FILTER_ENTITY.WORKFLOWS}.${WORKFLOW_LIST_SCOPE.MARKETPLACE}`,
      },
    },
  },
  {
    id: 'hosted',
    name: 'hosted apps',
    countKeys: {
      project: 'projectHostedAppCount',
      marketplace: 'marketplaceHostedAppCount',
    },
    icons: { project: ApplicationsSvg, marketplace: MarketplaceApplicationsSvg },
    destinations: {
      project: { route: HOSTED_APPLICATIONS_PROJECT, query: { is_global: 'false' } },
      marketplace: { route: HOSTED_APPLICATIONS_MARKETPLACE, query: {} },
    },
    gatedByHosted: true,
  },
  {
    id: 'skills',
    name: 'skills',
    countKeys: {
      project: 'projectSkillCount',
      marketplace: 'marketplaceSkillCount',
    },
    icons: { project: LightningSvg, marketplace: MarketplaceSkillSvg },
    destinations: {
      project: {
        route: SKILLS_PROJECT,
        filterKey: `${FILTER_ENTITY.SKILLS}.${SKILL_INDEX_SCOPES.PROJECT}`,
      },
      marketplace: {
        route: SKILLS_MARKETPLACE,
        filterKey: `${FILTER_ENTITY.SKILLS}.${SKILL_INDEX_SCOPES.MARKETPLACE}`,
      },
    },
  },
]

/** "assistants, workflows, hosted apps or skills" */
export const joinUsageEntityNames = (conjunction: 'and' | 'or'): string => {
  const names = USAGE_ENTITIES.map(({ name }) => name)
  return `${names.slice(0, -1).join(', ')} ${conjunction} ${names.at(-1)}`
}
