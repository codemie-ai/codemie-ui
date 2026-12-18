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

import SkillCategoryBadge from '@/components/SkillCategoryBadge'
import StatusBadge, { StatusEnum } from '@/components/StatusBadge/StatusBadge'
import { MCPConfig } from '@/types/entity/mcp'
import { mcpServerNameId } from '@/utils/ariaIds'
import { displayValue } from '@/utils/utils'

import MCPResourceCounters from '../components/MCPResourceCounters'
import MCPServerActions from '../components/MCPServerActions'

// StatusBadge is bold by default; table pills are semibold. The `!` on the size keeps the 10px
// text: tailwind-merge reads StatusBadge's own text-xs-1 as a colour class and drops it in favour
// of the status text colour.
const BADGE_WEIGHT_CLASS = 'font-semibold !text-xs-1'

// Public takes the Warning status only for its amber colours; it does not mean a warning.
const VISIBILITY_STATUS = {
  public: StatusEnum.Warning,
  private: StatusEnum.NotStarted,
} as const

interface ColumnRenderersProps {
  handleEditServer: (server: MCPConfig) => void
  handleDeleteServer: (server: MCPConfig) => void | Promise<unknown>
  handleViewDetails: (server: MCPConfig) => void
  onCloneClick: (server: MCPConfig) => void
  canClone: boolean
  activeCloneId: string | null
  onTest: (server: MCPConfig) => void
  isTesting: (id: string) => boolean
}

export const createColumnRenderers = ({
  handleEditServer,
  handleDeleteServer,
  handleViewDetails,
  onCloneClick,
  canClone,
  activeCloneId,
  onTest,
  isTesting,
}: ColumnRenderersProps) => ({
  name: (item: MCPConfig) => (
    <button
      id={mcpServerNameId(item.id)}
      onClick={() => handleViewDetails(item)}
      className="text-left text-text-primary hover:text-electric-main transition-colors cursor-pointer font-medium"
    >
      {item.name}
    </button>
  ),

  categories: (item: MCPConfig) => (
    <div className="flex flex-wrap gap-1">
      {item.categories?.map((cat) => (
        <SkillCategoryBadge key={cat} category={cat} />
      ))}
    </div>
  ),

  description: (item: MCPConfig) => (
    <span className="text-text-quaternary line-clamp-2">{displayValue(item.description)}</span>
  ),

  assignments: (item: MCPConfig) => <MCPResourceCounters config={item} />,

  is_public: (item: MCPConfig) => (
    <StatusBadge
      status={item.is_public ? VISIBILITY_STATUS.public : VISIBILITY_STATUS.private}
      text={item.is_public ? 'Public' : 'Private'}
      className={BADGE_WEIGHT_CLASS}
      showDot={false}
      disableLiveRegion
    />
  ),

  is_active: (item: MCPConfig) => (
    <StatusBadge
      status={item.is_active ? StatusEnum.Success : StatusEnum.NotStarted}
      text={item.is_active ? 'Active' : 'Inactive'}
      className={BADGE_WEIGHT_CLASS}
      disableLiveRegion
    />
  ),

  actions: (item: MCPConfig) => (
    <MCPServerActions
      server={item}
      onEdit={handleEditServer}
      onDelete={handleDeleteServer}
      onViewDetails={handleViewDetails}
      onCloneClick={onCloneClick}
      canClone={canClone}
      cloneDisabled={activeCloneId === item.id}
      onTest={onTest}
      isTesting={isTesting(item.id)}
    />
  ),
})
