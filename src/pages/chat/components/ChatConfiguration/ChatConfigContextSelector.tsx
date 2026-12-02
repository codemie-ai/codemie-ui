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

import { FC } from 'react'

import InfoBox from '@/components/form/InfoBox'
import ContextSelector, {
  AssistantContextOption,
} from '@/pages/assistants/components/AssistantForm/components/ContextSelector'
import { ContextOverrideItem } from '@/utils/chatStorageUtils'

import { useChatContext } from '../../hooks/useChatContext'
import { useChatContextOverrideTarget } from '../../hooks/useChatContextOverrideTarget'

const ChatConfigContextSelector: FC = () => {
  const { contextOverride, setContextOverride } = useChatContext()
  const { isAvailable, activeAssistantId, assistant, defaultNames } = useChatContextOverrideTarget()

  if (!isAvailable) return null

  const selected = contextOverride ?? []
  const handleChange = (items: AssistantContextOption[]) =>
    setContextOverride(items.length ? (items as ContextOverrideItem[]) : null)

  return (
    <div className="mt-6" data-testid="chat-config-context-selector">
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs text-text-quaternary">Datasource Context</div>
        {selected.length > 0 ? (
          <button
            type="button"
            className="text-xs text-text-accent hover:underline"
            onClick={() => setContextOverride(null)}
          >
            Clear
          </button>
        ) : (
          <span
            data-testid="context-default-badge"
            className="px-2 py-0.5 rounded-full text-xs text-text-quaternary border border-border-subtle bg-not-started-tertiary"
          >
            Default{defaultNames.length > 0 && `: ${defaultNames.join(', ')}`}
          </span>
        )}
      </div>
      {(assistant || !activeAssistantId) && (
        <ContextSelector
          paginated
          withID
          hideHeader
          keepSelectedOutsideOptions
          completedOnly
          value={selected}
          onChange={handleChange}
        />
      )}
      <InfoBox className="mt-3">
        Choose datasources to use in this chat instead of the assistant&apos;s own. Clear the
        selection to go back to the default.
      </InfoBox>
    </div>
  )
}

ChatConfigContextSelector.displayName = 'ChatConfigContextSelector'

export default ChatConfigContextSelector
