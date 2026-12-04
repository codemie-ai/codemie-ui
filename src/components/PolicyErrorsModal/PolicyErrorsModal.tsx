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

import React from 'react'

import Button from '@/components/Button'
import Popup from '@/components/Popup'
import { ButtonType } from '@/constants'
import { PolicyBlockedItem } from '@/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits'

export interface PolicyErrorsModalProps {
  visible: boolean
  blockedItems: PolicyBlockedItem[]
  onCancel: () => void
  onConfirm: () => void
  isSubmitting?: boolean
  // False when at least one blocked item can't be auto-stripped (e.g. the workflow editor's
  // standalone tool nodes, which states reference by id — removing them could orphan the
  // graph). Hides "Remove Blocked & Save" so Cancel is the only way out.
  canAutoFix?: boolean
}

const PolicyErrorsModal: React.FC<PolicyErrorsModalProps> = ({
  visible,
  blockedItems,
  onCancel,
  onConfirm,
  isSubmitting = false,
  canAutoFix = true,
}) => {
  const footerContent = (
    <div className="flex justify-end gap-4">
      <Button variant={ButtonType.SECONDARY} onClick={onCancel} disabled={isSubmitting}>
        Cancel
      </Button>
      {canAutoFix && (
        <Button variant={ButtonType.PRIMARY} onClick={onConfirm} disabled={isSubmitting}>
          Remove Blocked & Save
        </Button>
      )}
    </div>
  )

  return (
    <Popup
      className="w-[600px]"
      overlayClassName="z-60"
      hideClose
      header="Policy Errors"
      visible={visible}
      onHide={onCancel}
      withBorder
      footerContent={footerContent}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">
          The following toolkits/tools are not approved by platform policy. They must be removed
          before this save can continue.
        </p>

        {!canAutoFix && (
          <p className="text-sm text-text-secondary">
            Some of them belong to a tool node used elsewhere in the workflow and can&apos;t be
            removed automatically — remove or reconnect that node on the canvas, then save again.
          </p>
        )}

        <div className="flex flex-col gap-2">
          {blockedItems.map((item, index) => (
            <div
              key={`${item.toolkitId}::${item.toolName ?? ''}::${index}`}
              className="flex flex-col gap-1 rounded-lg border border-border-structural bg-surface-base-secondary p-3"
            >
              <span className="text-xs text-text-tertiary font-semibold">
                {item.toolName ? `${item.toolkitLabel} — ${item.toolLabel}` : item.toolkitLabel}
              </span>
              <span className="text-xs text-text-secondary">{item.reason}</span>
              {item.fixable === false && (
                <span className="text-xs text-text-status-error">
                  Remove this node manually to save.
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Popup>
  )
}

export default PolicyErrorsModal
