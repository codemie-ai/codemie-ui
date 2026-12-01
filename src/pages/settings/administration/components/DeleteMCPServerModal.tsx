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

import { FC, useState, useCallback, useRef } from 'react'

import DeleteSvg from '@/assets/icons/delete.svg?react'
import ConfirmationModal from '@/components/ConfirmationModal'
import { ButtonType } from '@/constants'
import { MCPConfig } from '@/types/entity/mcp'

interface DeleteMCPServerModalProps {
  server: MCPConfig
  visible: boolean
  onClose: () => void
  /** Resolves to `false` when the delete is refused, which keeps the dialog open. */
  onDelete: (server: MCPConfig) => void | Promise<unknown>
}

const DeleteMCPServerModal: FC<DeleteMCPServerModalProps> = ({
  server,
  visible,
  onClose,
  onDelete,
}) => {
  const [isDeleting, setIsDeleting] = useState(false)
  // Ref guard: state is not visible until the next render, so a rapid double click could pass it.
  const deletingRef = useRef(false)

  const confirmDelete = useCallback(async () => {
    if (deletingRef.current) return
    deletingRef.current = true
    setIsDeleting(true)
    try {
      const result = await onDelete(server)
      if (result !== false) onClose()
    } finally {
      deletingRef.current = false
      setIsDeleting(false)
    }
  }, [server, onDelete, onClose])

  return (
    <ConfirmationModal
      visible={visible}
      onCancel={onClose}
      header="Delete MCP Server?"
      message={`Are you sure you want to delete "${server.name}"?`}
      confirmText="Delete"
      confirmButtonType={ButtonType.DELETE}
      confirmButtonIcon={<DeleteSvg className="w-4 mr-px" />}
      onConfirm={confirmDelete}
      confirmDisabled={isDeleting}
    >
      <div className="mt-4 flex flex-col gap-2 text-sm text-text-quaternary">
        <p>
          This action cannot be undone. The MCP server entry will be permanently removed from the
          catalog.
        </p>
        <p>
          Disabled entries of this server are removed from other assets. Disabled custom copies stay
          but lose their link to the catalog.
        </p>
      </div>
    </ConfirmationModal>
  )
}

export default DeleteMCPServerModal
