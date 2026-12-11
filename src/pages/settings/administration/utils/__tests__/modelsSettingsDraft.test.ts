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

import { describe, it, expect } from 'vitest'

import { AdminModel } from '@/types/entity/adminModel'

import {
  isModelStatusEditable,
  rebaseModelsSettingsDraft,
  toModelsSettingsDraft,
} from '../modelsSettingsDraft'
import { MODEL_STATUS_DESCRIPTIONS } from '../modelStatusDescriptions'

const model = (over: Partial<AdminModel>): AdminModel => ({
  modelType: 'chat',
  base_name: 'm',
  label: 'M',
  enabled: true,
  status: 'enabled',
  ...over,
})

describe('retired model status', () => {
  it('has a non-empty description', () => {
    expect(MODEL_STATUS_DESCRIPTIONS.retired.length).toBeGreaterThan(0)
  })

  it('is not editable and is absent from the draft', () => {
    const retired = model({ base_name: 'old', status: 'retired' })
    const live = model({ base_name: 'live' })
    expect(isModelStatusEditable(retired)).toBe(false)
    expect(isModelStatusEditable(live)).toBe(true)
    const draft = toModelsSettingsDraft([retired, live], {
      effective_base_name: 'live',
      saved_base_name: null,
    } as never)
    expect(Object.keys(draft.statuses)).toEqual(['live'])
  })
})

describe('rebaseModelsSettingsDraft', () => {
  const initialDraft = {
    statuses: { a: 'enabled', b: 'enabled', c: 'deprecated', gone: 'enabled' } as const,
    defaultModel: 'a',
    usePlatformDefault: false,
  }
  // b and c were edited; a and gone were not.
  const draft = {
    ...initialDraft,
    statuses: { ...initialDraft.statuses, b: 'disabled', c: 'enabled' } as const,
  }

  it('takes server statuses, keeps edits and drops rows that left the catalog or retired', () => {
    const next = rebaseModelsSettingsDraft(draft, initialDraft, [
      model({ base_name: 'a', status: 'disabled' }),
      model({ base_name: 'b' }),
      model({ base_name: 'c', status: 'retired' }),
    ])
    expect(next.initialDraft.statuses).toEqual({ a: 'disabled', b: 'enabled' })
    expect(next.draft.statuses).toEqual({ a: 'disabled', b: 'disabled' })
    expect(next.draft.defaultModel).toBe('a')
    expect(next.initialDraft.defaultModel).toBe('a')
  })
})
