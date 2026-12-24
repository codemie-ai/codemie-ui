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

import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SkillCategoriesStatus } from '@/pages/skills/utils/skillCategories'
import {
  FieldRecommendation,
  RecommendationAction,
  RecommendationSeverity,
} from '@/types/entity/assistant'

import { useRefineSkillRecommendations } from '../useRefineSkillRecommendations'

const recommendation = (recommended: string[]): FieldRecommendation => ({
  name: 'categories',
  action: RecommendationAction.CHANGE,
  recommended,
  severity: RecommendationSeverity.OPTIONAL,
})

describe('useRefineSkillRecommendations categories', () => {
  const setValue = vi.fn()
  const setMarkers = vi.fn()
  const options = [{ value: 'id1' }, { value: 'id2' }]

  const apply = (recommended: string[], status: SkillCategoriesStatus) => {
    const { result } = renderHook(() =>
      useRefineSkillRecommendations({
        toolkits: [],
        setValue,
        setAiGeneratedFieldMarkers: setMarkers,
        categoryOptions: options,
        categoriesStatus: status,
      })
    )
    result.current.applyFieldRecommendations([recommendation(recommended)])
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('applies only the ids the platform list knows and marks the field', () => {
    apply(['x', 'id2'], 'ready')

    expect(setValue).toHaveBeenCalledWith('categories', ['id2'], {
      shouldValidate: true,
      shouldDirty: true,
    })
    const update = setMarkers.mock.calls[0][0]
    expect(update({ name: false })).toEqual({ name: false, categories: true })
  })

  it('applies nothing and sets no marker when no id is known', () => {
    apply(['x', 'y'], 'ready')

    expect(setValue).not.toHaveBeenCalled()
    expect(setMarkers).not.toHaveBeenCalled()
  })

  it.each(['pending', 'failed'] as const)('drops nothing while the list is %s', (status) => {
    apply(['x', 'id1'], status)

    expect(setValue).toHaveBeenCalledWith('categories', ['x', 'id1'], expect.any(Object))
    expect(setMarkers).toHaveBeenCalledTimes(1)
  })
})
