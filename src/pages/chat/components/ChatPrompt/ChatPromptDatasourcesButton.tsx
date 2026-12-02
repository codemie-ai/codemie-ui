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

import { FC, useState } from 'react'

import DatasourceSvg from '@/assets/icons/datasource.svg?react'
import { ContextOverrideItem } from '@/utils/chatStorageUtils'
import { cn } from '@/utils/utils'

import { useChatContext } from '../../hooks/useChatContext'
import { useChatContextOverrideTarget } from '../../hooks/useChatContextOverrideTarget'
import ChatDatasourcesSelector from '../ChatDatasourcesSelector'

interface ChatPromptDatasourcesButtonProps {
  disabled?: boolean
}

const ChatPromptDatasourcesButton: FC<ChatPromptDatasourcesButtonProps> = ({
  disabled = false,
}) => {
  const { contextOverride, setContextOverride } = useChatContext()
  // The toolbar is the one caller that clears a stored selection when the project has no datasources
  const { isAvailable, defaultNames } = useChatContextOverrideTarget({
    resetSelectionWhenEmpty: true,
  })

  const [isModalOpen, setIsModalOpen] = useState(false)

  // Same visibility rules as the Datasource Context field in the configuration panel
  if (!isAvailable) {
    return null
  }

  const selected = contextOverride ?? []
  const selectedCount = selected.length

  const handleOpenModal = () => {
    if (disabled) return
    setIsModalOpen(true)
  }

  // Applied when the modal is confirmed. An empty selection means "back to the default",
  // the same as Clear in the panel
  const handleChange = (items: ContextOverrideItem[]) =>
    setContextOverride(items.length ? items : null)

  const defaultHint = defaultNames.length > 0 ? ` Default: ${defaultNames.join(', ')}.` : ''

  return (
    <>
      <button
        type="button"
        onClick={handleOpenModal}
        disabled={disabled}
        data-tooltip-id="react-tooltip"
        data-onboarding="chat-datasources-button"
        data-tooltip-content={
          'Choose datasources to use in this chat instead of the assistant’s own.' +
          (selectedCount === 0 ? defaultHint : '')
        }
        className={cn(
          'flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors max-lg:shrink-0',
          'text-text-quaternary hover:text-text-primary hover:bg-surface-elevated',
          disabled && 'opacity-50 cursor-not-allowed hover:bg-transparent'
        )}
      >
        <DatasourceSvg className="w-4 h-4" />
        <span className="text-xs font-medium max-lg:sr-only">Datasources</span>
        {selectedCount > 0 && (
          <span
            data-testid="datasources-count"
            className="flex items-center justify-center min-w-5 h-5 px-1.5 text-xs font-medium rounded-full bg-action-primary-solid text-text-on-primary"
          >
            {selectedCount}
          </span>
        )}
      </button>

      <ChatDatasourcesSelector
        visible={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        selected={selected}
        defaultNames={defaultNames}
        onChange={handleChange}
      />
    </>
  )
}

ChatPromptDatasourcesButton.displayName = 'ChatPromptDatasourcesButton'

export default ChatPromptDatasourcesButton
