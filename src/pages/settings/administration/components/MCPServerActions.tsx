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

import { FC, useState, useCallback } from 'react'

import ClipboardSvg from '@/assets/icons/clipboard.svg?react'
import ConnectionSvg from '@/assets/icons/connection.svg?react'
import CopySvg from '@/assets/icons/copy.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import InfoSvg from '@/assets/icons/info.svg?react'
import NavigationMore from '@/components/NavigationMore'
import { MCPConfig } from '@/types/entity/mcp'
import { mcpServerNameId } from '@/utils/ariaIds'
import { copyToClipboard } from '@/utils/utils'

import DeleteMCPServerModal from './DeleteMCPServerModal'

interface MCPServerActionsProps {
  server: MCPConfig
  onViewDetails: (server: MCPConfig) => void
  onEdit: (server: MCPConfig) => void
  onDelete: (server: MCPConfig) => void | Promise<unknown>
  onCloneClick: (server: MCPConfig) => void
  canClone: boolean
  cloneDisabled: boolean
  onTest: (server: MCPConfig) => void
  isTesting: boolean
}

const MCPServerActions: FC<MCPServerActionsProps> = ({
  server,
  onViewDetails,
  onEdit,
  onDelete,
  onCloneClick,
  canClone,
  cloneDisabled,
  onTest,
  isTesting,
}) => {
  const [isDeleteConfirmationVisible, setIsDeleteConfirmationVisible] = useState(false)

  const showDeleteConfirmation = useCallback(() => {
    setIsDeleteConfirmationVisible(true)
  }, [])

  const hideDeleteConfirmation = useCallback(() => {
    setIsDeleteConfirmationVisible(false)
  }, [])

  const handleCloneClick = useCallback(() => {
    onCloneClick(server)
  }, [server, onCloneClick])

  const copyServerId = useCallback(() => {
    copyToClipboard(server.id, 'MCP Server ID copied to clipboard')
  }, [server.id])

  const menuActions = [
    {
      title: 'View Details',
      icon: <InfoSvg />,
      onClick: () => onViewDetails(server),
    },
    {
      title: 'Test Integration',
      icon: <ConnectionSvg className="w-[18px] h-[18px]" />,
      onClick: () => onTest(server),
      disabled: isTesting,
    },
    {
      title: 'Edit',
      icon: <EditSvg />,
      onClick: () => onEdit(server),
    },
    {
      title: 'Clone',
      icon: <CopySvg className="w-[18px] h-3.5" />,
      onClick: handleCloneClick,
      disabled: cloneDisabled,
      hidden: !canClone,
    },
    {
      title: 'Copy ID',
      icon: <ClipboardSvg className="w-[18px] h-3.5" />,
      onClick: copyServerId,
    },
    {
      title: 'Delete',
      icon: <DeleteSvg />,
      onClick: showDeleteConfirmation,
    },
  ]

  const serverNameId = mcpServerNameId(server.id)

  return (
    <div className="flex justify-end">
      <NavigationMore hideOnClickInside renderInRoot items={menuActions} contextId={serverNameId} />

      <DeleteMCPServerModal
        server={server}
        visible={isDeleteConfirmationVisible}
        onClose={hideDeleteConfirmation}
        onDelete={onDelete}
      />
    </div>
  )
}

export default MCPServerActions
