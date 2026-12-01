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

import { type FC } from 'react'

import AssistantSvg from '@/assets/icons/assistant-alt.svg?react'
import SkillsSvg from '@/assets/icons/lightning.svg?react'
import WorkflowSvg from '@/assets/icons/workflow.svg?react'
import { MCP_COUNT_VISIBILITY_NOTE } from '@/constants/mcp'
import { useVueRouter } from '@/hooks/useVueRouter'
import { MCPConfig } from '@/types/entity/mcp'
import { FILTERS_ONLY_PARAM } from '@/utils/filters'

import ResourceCounterBadge, { NULL_COUNT_LABEL } from '../projectsManagement/ResourceCounterBadge'

interface MCPResourceCountersProps {
  config: MCPConfig
}

const MCPResourceCounters: FC<MCPResourceCountersProps> = ({ config }) => {
  const router = useVueRouter()

  // The opened list must show everything behind the count, so saved filters are dropped.
  const buildTo = (routeName: string) => {
    const query = { mcp_config_ids: [config.id], [FILTERS_ONLY_PARAM]: 'true' }
    const { path, searchParamsString } = router.resolve({ name: routeName, query })
    return searchParamsString ? `${path}?${searchParamsString}` : path
  }

  // A count the backend did not send is unknown, the same as null, and never 0.
  const assistants = config.linked_assistants_count ?? null
  const skills = config.linked_skills_count ?? null
  const workflows = config.linked_workflows_count ?? null

  if (assistants === null && skills === null && workflows === null) {
    return <span className="text-xs text-text-quaternary">{NULL_COUNT_LABEL}</span>
  }

  const tooltipFor = (type: string, count: number | null) =>
    count === null ? type : `${type}: ${MCP_COUNT_VISIBILITY_NOTE}`

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <ResourceCounterBadge
        icon={AssistantSvg}
        count={assistants}
        tooltip={tooltipFor('Assistants', assistants)}
        to={buildTo('assistants-project')}
      />
      <ResourceCounterBadge
        icon={SkillsSvg}
        count={skills}
        tooltip={tooltipFor('Skills', skills)}
        to={buildTo('skills-project')}
      />
      <ResourceCounterBadge
        icon={WorkflowSvg}
        count={workflows}
        tooltip={tooltipFor('Workflows', workflows)}
        to={buildTo('workflows-all')}
      />
    </div>
  )
}

export default MCPResourceCounters
