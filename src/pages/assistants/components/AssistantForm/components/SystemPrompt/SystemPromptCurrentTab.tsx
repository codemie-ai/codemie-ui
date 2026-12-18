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

import { forwardRef, useContext, useRef } from 'react'

import AIFieldSVG from '@/assets/icons/ai-field.svg?react'
import AIGenerateSVG from '@/assets/icons/ai-generate.svg?react'
import ConfigureSVG from '@/assets/icons/configure.svg?react'
import ExpandSvg from '@/assets/icons/expand.svg?react'
import HistorySVG from '@/assets/icons/history.svg?react'
import Button from '@/components/Button'
import Textarea, { TextareaRef } from '@/components/form/Textarea'
import { SYSTEM_PROMPT_VARIABLES } from '@/constants'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useTheme } from '@/hooks/useTheme'
import { AssistantPromptVariable } from '@/types/entity/assistant'
import { humanize } from '@/utils/helpers'
import { cn } from '@/utils/utils'

import { AssistantFormContext } from '../../AssistantFormContext'

interface SystemPromptCurrentTabProps {
  customPromptVariables: AssistantPromptVariable[]
  isExpanded?: boolean
  isAIGenerated?: boolean
  showLabel?: boolean
  showAIGeneration?: boolean
  /** Marks the field as required in its placeholder */
  required?: boolean
  value: string
  error?: string
  onBlur: () => void
  onExpand?: () => void
  onShowVersionHistory?: () => void
  onManagePromptVariables?: () => void
  onPromptChange: (value: string) => void
  onShowGenAIPopup: () => void
}

const SystemPromptCurrentTab = forwardRef<TextareaRef, SystemPromptCurrentTabProps>(
  (
    {
      customPromptVariables,
      isExpanded,
      isAIGenerated,
      showLabel,
      showAIGeneration = true,
      required = true,
      value,
      error,
      onBlur,
      onExpand,
      onShowVersionHistory,
      onPromptChange,
      onShowGenAIPopup,
      onManagePromptVariables,
    },
    _ref
  ) => {
    const { isChatConfig } = useContext(AssistantFormContext)
    const isMobileLayout = useIsMobileLayout()
    // The chat configuration panel and phones are both too narrow for the side-by-side toolbar.
    const isCompactLayout = isChatConfig || isMobileLayout
    const { isDark } = useTheme()
    const textAreaRef = useRef<TextareaRef>(null)

    const handleVariableClick = (variable: string) => {
      if (!textAreaRef.current) return

      const selectionStart = textAreaRef.current.getCursor() ?? value.length
      const selectionEnd = textAreaRef.current.getSelectionEnd() ?? selectionStart
      const textToInsert = `{{${variable}}}`
      const newValue = value.slice(0, selectionStart) + textToInsert + value.slice(selectionEnd)

      onPromptChange(newValue)
      textAreaRef.current.focus()
      textAreaRef.current.setCursor(selectionStart + textToInsert.length)
    }

    return (
      <div className="flex flex-col h-full">
        <div
          className={cn(
            'flex justify-between items-center gap-2 mb-2.5',
            isCompactLayout && !isExpanded && 'flex-col items-end'
          )}
        >
          {showLabel && (
            <p className="text-sm font-ui-mono text-text-quaternary">System Instructions</p>
          )}
          <div
            className={cn('flex gap-2', isCompactLayout && !isExpanded ? 'flex-wrap' : 'ml-auto')}
          >
            {showAIGeneration && (
              <Button
                type="magical"
                size="medium"
                className="py-1 gap-2"
                onClick={onShowGenAIPopup}
              >
                <AIGenerateSVG />
                {value ? 'Refine with AI' : 'Generate with AI'}
              </Button>
            )}

            {onShowVersionHistory && (
              <Button
                type="secondary"
                size="medium"
                className="py-1 gap-2"
                onClick={onShowVersionHistory}
              >
                <HistorySVG />
                Version History
              </Button>
            )}

            {!isExpanded && (
              <Button type="secondary" onClick={onExpand}>
                <ExpandSvg /> Expand
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-col border border-border-primary rounded-lg overflow-hidden flex-1">
          <div
            className={cn('flex px-4 py-2 items-center bg-surface-base-quateary', {
              'bg-border-primary/10 border-b border-border-primary': !isDark,
            })}
          >
            <div
              className={cn(
                'flex gap-4 flex-1',
                isCompactLayout ? 'flex-col items-stretch' : 'items-center'
              )}
            >
              <div className="flex flex-wrap items-center gap-0.5 flex-1">
                {SYSTEM_PROMPT_VARIABLES.map((variable: string) => (
                  <button
                    type="button"
                    key={variable}
                    onClick={() => handleVariableClick(variable)}
                    className="cursor-pointer font-ui-mono font-semibold text-xs text-text-primary bg-surface-base-secondary py-0.5 px-2 h-7 rounded-lg hover:bg-surface-base-secondary/50 transition border border-border-primary select-none"
                  >
                    {humanize(variable)}
                  </button>
                ))}

                {!!customPromptVariables?.length &&
                  customPromptVariables.map((variable: AssistantPromptVariable) => (
                    <button
                      type="button"
                      key={variable.key}
                      onClick={() => handleVariableClick(variable.key)}
                      className="cursor-pointer font-ui-mono font-semibold text-xs py-0.5 px-2 h-7 rounded-lg transition border border-border-primary select-none text-in-progress-primary bg-in-progress-tertiary hover:bg-in-progress-tertiary/70"
                    >
                      {humanize(variable.key)}
                    </button>
                  ))}
              </div>

              <Button
                type="primary"
                onClick={onManagePromptVariables}
                className={cn(isCompactLayout && 'ml-auto')}
              >
                <ConfigureSVG />
                Manage Prompt Vars
              </Button>
            </div>
          </div>
          <Textarea
            ref={textAreaRef}
            rows={15}
            value={value}
            rootClass="h-full"
            className={cn(
              'resize-none min-h-full rounded-none leading-5 !border-0 !p-2',
              error && '!border !border-border-error !rounded-b-lg'
            )}
            placeholder={required ? 'System Instructions*' : 'System Instructions'}
            onBlur={onBlur}
            onChange={(e) => onPromptChange(e.target.value)}
          >
            {isAIGenerated && (
              <div className="absolute top-3 right-6">
                <AIFieldSVG />
              </div>
            )}
          </Textarea>
        </div>
        {error && <div className="mt-2 text-text-error text-sm">{error}</div>}
      </div>
    )
  }
)

export default SystemPromptCurrentTab
