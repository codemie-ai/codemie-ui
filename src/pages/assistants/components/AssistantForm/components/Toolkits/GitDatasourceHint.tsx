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

import StatusBadge, { StatusEnum } from '@/components/StatusBadge'
import { TOOLKITS } from '@/constants/assistants'
import { AssistantContext, AssistantToolkit, ContextType } from '@/types/entity/assistant'

// Without a CODE datasource, Git tools act on the repository named in each call and need exactly
// one Git integration (on the toolkit, else on its tools): none selected, or different ones,
// leave the tools unusable. The backend applies the same rule.
const selectedGitIntegrationIds = (gitToolkits: AssistantToolkit[]): Set<string> => {
  const ids = new Set<string>()
  gitToolkits.forEach((toolkit) => {
    if (toolkit.settings?.id) {
      ids.add(toolkit.settings.id)
      return
    }
    toolkit.tools.forEach((tool) => {
      if (tool.settings?.id) ids.add(tool.settings.id)
    })
  })
  return ids
}

export type GitConfigurationHint = 'none' | 'conflicting' | null

const HINT_TEXT: Record<'none' | 'conflicting', string> = {
  none: 'Select a Git integration',
  conflicting: 'Select one Git integration',
}

// An undefined context means the form has not loaded it yet, so no hint is shown.
export const getGitConfigurationHint = (
  toolkits: AssistantToolkit[],
  context: AssistantContext[] | undefined
): GitConfigurationHint => {
  if (!Array.isArray(context)) return null
  if (context.some((c) => c.context_type === ContextType.CODE)) return null
  const gitToolkits = toolkits.filter(
    (tk) => tk.toolkit === TOOLKITS.Git && (tk.tools?.length ?? 0) > 0
  )
  if (gitToolkits.length === 0) return null
  const selected = selectedGitIntegrationIds(gitToolkits).size
  if (selected === 0) return 'none'
  return selected > 1 ? 'conflicting' : null
}

// Same warning badge as the premium-model marker, minus the state dot: the hint
// marks a missing configuration, not a live status.
interface GitDatasourceHintProps {
  reason: 'none' | 'conflicting'
}

export const GitDatasourceHint = ({ reason }: GitDatasourceHintProps) => (
  <StatusBadge status={StatusEnum.Warning} text={HINT_TEXT[reason]} showDot={false} />
)
