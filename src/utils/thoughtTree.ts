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

import type { ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Thought } from '@/types/entity/conversation'

/** Walks a thought tree depth-first, passing each thought and its ancestor chain. */
export function walkThoughts(
  thoughts: readonly Thought[] | undefined,
  visitor: (thought: Thought, ancestors: readonly Thought[]) => void,
  ancestors: readonly Thought[] = []
): void {
  if (!thoughts?.length) return
  for (const thought of thoughts) {
    visitor(thought, ancestors)
    if (thought.children?.length) {
      walkThoughts(thought.children, visitor, [...ancestors, thought])
    }
  }
}

/** Collects every thought in the tree matching `predicate`, depth-first. */
export function collectThoughts(
  thoughts: readonly Thought[] | undefined,
  predicate: (thought: Thought) => boolean
): Thought[] {
  const out: Thought[] = []
  walkThoughts(thoughts, (thought) => {
    if (predicate(thought)) out.push(thought)
  })
  return out
}

/** Collects the ids of all ancestors of every thought matching `predicate`. */
export function collectAncestorIds(
  thoughts: readonly Thought[] | undefined,
  predicate: (thought: Thought) => boolean
): Set<string> {
  const out = new Set<string>()
  walkThoughts(thoughts, (thought, ancestors) => {
    if (!predicate(thought)) return
    for (const ancestor of ancestors) out.add(ancestor.id)
  })
  return out
}

export function findPath(thoughts: Thought[] | undefined, id: string | undefined): Thought[] {
  if (!thoughts || !id) return []
  for (const thought of thoughts) {
    if (thought.id === id) return [thought]
    const sub = findPath(thought.children, id)
    if (sub.length) return [thought, ...sub]
  }
  return []
}

export function findThought(thoughts: Thought[] | undefined, id: string): Thought | null {
  const path = findPath(thoughts, id)
  return path.length ? path[path.length - 1] : null
}

// The waiting steps of a pause (spec rule 1): every interrupted step at any depth, depth-first.
// The single source for the buttons, the scroll order, the batch body and the on-send update.
export function collectWaitingSteps(thoughts?: Thought[], out: Thought[] = []): Thought[] {
  walkThoughts(thoughts, (thought) => {
    if (thought.interrupted === true) out.push(thought)
  })
  return out
}

// The waiting steps the user decides: an agent (untrusted) step cannot make the chat wait on the
// user, whatever it claims, so it gets no Allow/Deny, locks no prompt and holds no pause open
export const collectDecidableSteps = (thoughts?: Thought[]): Thought[] =>
  collectWaitingSteps(thoughts).filter((step) => step.source !== 'agent')

// The next waiting step after `afterId` without a local choice, wrapping to the top (spec rule 3).
export function nextUndecidedStep(
  waiting: Thought[],
  choices: Record<string, ToolCallAction>,
  afterId: string
): Thought | null {
  const start = waiting.findIndex((step) => step.id === afterId)
  const rotated = [...waiting.slice(start + 1), ...waiting.slice(0, start + 1)]
  return rotated.find((step) => step.id !== afterId && !(step.id in choices)) ?? null
}

// The message waits on the user: it has a step the user decides, or it is the chat's latest entry
// while a question of the session is open (`openQuestion`, from the conversation state)
export const awaitsUser = (message: ChatMessage, openQuestion = false): boolean =>
  collectDecidableSteps(message.thoughts ?? []).length > 0 || openQuestion

// Allow/Deny are inactive only while this tab reads a live stream of the answer (`reading`) (spec rule 4); a
// running turn that waits on the user takes a decision.
export const canDecide = (message: ChatMessage, openQuestion = false): boolean =>
  !message.reading && (!message.inProgress || awaitsUser(message, openQuestion))
