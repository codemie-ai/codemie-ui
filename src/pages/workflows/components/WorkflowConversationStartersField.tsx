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

import ConversationStartersField from '@/pages/assistants/components/AssistantForm/components/AssistantSetup/ConversationStartersField'

import { MAX_CONVERSATION_STARTERS } from './workflowSchema'

export const STARTERS_LIMIT_NOTE = `You can add up to ${MAX_CONVERSATION_STARTERS} conversation starters.`
export const BLANK_STARTERS_NOTE = 'Empty conversation starters are not saved.'

interface WorkflowConversationStartersFieldProps {
  value: string[]
  onChange: (value: string[]) => void
  name?: string
  error?: string
  itemErrors?: Array<string | undefined>
}

// The starters field of both workflow forms. It says why Add stops adding at the limit, and that a
// blank row the author added will be dropped; the single blank placeholder means "no starters".
const WorkflowConversationStartersField = ({
  value,
  ...rest
}: Readonly<WorkflowConversationStartersFieldProps>) => {
  const atLimit = value.length >= MAX_CONVERSATION_STARTERS
  const hasAddedBlank = value.length > 1 && value.some((starter) => !starter.trim())

  return (
    <div>
      <ConversationStartersField
        value={value}
        hint="These will appear as suggestions to the user when they start a new chat with this workflow."
        {...rest}
      />
      {/* Always mounted, so a screen reader announces a note when it appears (Add does nothing at the limit) */}
      <output className="block" aria-live="polite" data-testid="starters-notes">
        {atLimit && (
          <span className="block mt-1 text-xs text-text-quaternary">{STARTERS_LIMIT_NOTE}</span>
        )}
        {hasAddedBlank && (
          <span className="block mt-1 text-xs text-text-quaternary">{BLANK_STARTERS_NOTE}</span>
        )}
      </output>
    </div>
  )
}

export default WorkflowConversationStartersField
