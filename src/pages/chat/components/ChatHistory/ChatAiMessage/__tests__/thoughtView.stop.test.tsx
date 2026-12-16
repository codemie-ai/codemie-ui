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

import { describe, expect, it, vi } from 'vitest'

import { WAITING_THOUGHT_STATUS } from '@/components/Thought/ThoughtHeader'
import { ChatMessage, Thought, ThoughtAuthorType } from '@/types/entity/conversation'

import { createThoughtView } from '../thoughtView'

vi.mock('@/store/chatGeneration', () => ({ chatGenerationStore: {} }))

// The backend names a step thought agent_name.replace('_', ' ').title(); the stop payload has the raw node name
const step = (id: string, name: string, extra: Partial<Thought> = {}): Thought => ({
  id,
  author_name: name,
  author_type: 'WorkflowState' as ThoughtAuthorType, // the backend sends it as a string, not in the FE enum,
  message: 'done',
  in_progress: false,
  ...extra,
})

const view = (thoughts: Thought[], stoppedStepName?: string | null) =>
  createThoughtView({
    message: { thoughts, inProgress: false } as unknown as ChatMessage,
    hideToolOutputs: false,
    canShowDecision: false,
    choices: {},
    stoppedStepName,
  })

describe('createThoughtView — step of a run waiting for sign-in', () => {
  const thoughts = [step('1', 'Load Config'), step('2', 'Fetch Data')]

  it('matches the raw node_name to the title-cased thought name and marks that step Waiting', () => {
    const getView = view(thoughts, 'fetch_data')
    expect(getView(thoughts[0]).status).toBeUndefined()
    expect(getView(thoughts[1]).status).toEqual(WAITING_THOUGHT_STATUS)
  })

  it('matches a reloaded thought whose name is the raw state id', () => {
    const reloaded = [step('1', 'load_config'), step('2', 'fetch_data')]
    const getView = view(reloaded, 'fetch_data')
    expect(getView(reloaded[0]).status).toBeUndefined()
    expect(getView(reloaded[1]).status).toEqual(WAITING_THOUGHT_STATUS)
  })

  it('marks the last step when the node repeats in one turn', () => {
    const repeated = [step('1', 'Fetch Data'), step('2', 'Other'), step('3', 'Fetch Data')]
    const getView = view(repeated, 'fetch_data')
    expect(getView(repeated[0]).status).toBeUndefined()
    expect(getView(repeated[2]).status).toEqual(WAITING_THOUGHT_STATUS)
  })

  it('marks nothing when no step has the name', () => {
    const getView = view(thoughts, 'missing_node')
    expect(getView(thoughts[0]).status).toBeUndefined()
    expect(getView(thoughts[1]).status).toBeUndefined()
  })

  it('marks nothing when the payload names no step', () => {
    expect(view(thoughts, '')(thoughts[1]).status).toBeUndefined()
    expect(view(thoughts, null)(thoughts[1]).status).toBeUndefined()
  })

  it('keeps the own status of a failed stopped step', () => {
    const failed = [step('1', 'Fetch Data', { error: true })]
    expect(view(failed, 'fetch_data')(failed[0]).status).toBeUndefined()
  })
})
