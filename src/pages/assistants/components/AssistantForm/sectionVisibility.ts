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

import type { AssistantFeatures } from '@/pages/chat/hooks/useAssistantFeatures'

/** Which form sections an assistant type shows; every section of the form reads this one map. */
export const getSectionVisibility = (features: AssistantFeatures) => ({
  /** Slug, conversation starters and the Extra configuration accordion */
  assistantFields: features.assistantConfig,
  /** Conversation starters alone: a CodeMinion shows them though `assistantConfig` hides Slug and Extra configuration */
  conversationStarters: features.assistantConfig || features.codeminionConfig,
  /** The model next to the CodeMinion's agent instead of inside Extra configuration */
  modelInline: features.codeminionConfig,
  interactiveFeatures: features.assistantConfig,
  context: features.assistantConfig,
  // Chat-side keys turn these off for other types (AgentCore) too; the form hides them only here
  imageGeneration: features.assistantConfig,
  fileAttachments: features.assistantConfig,
  skills: features.assistantConfig,
  tools: features.assistantConfig,
  hedging: features.assistantConfig,
  codeminion: features.codeminionConfig,
  aiGeneration: features.aiGeneration,
})

export type SectionVisibility = ReturnType<typeof getSectionVisibility>
