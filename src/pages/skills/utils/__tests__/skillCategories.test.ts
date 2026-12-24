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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { skillsStore } from '@/store/skills'

import { keepKnownSkillCategoryIds, skillCategorySource } from '../skillCategories'

const OPTIONS = [{ value: 'a' }, { value: 'b' }]

describe('keepKnownSkillCategoryIds', () => {
  it('drops unknown ids once the list is ready, keeping the order', () => {
    expect(keepKnownSkillCategoryIds(['x', 'b', 'a'], OPTIONS, 'ready')).toEqual(['b', 'a'])
  })

  it('drops everything when the ready list holds none of them', () => {
    expect(keepKnownSkillCategoryIds(['x'], OPTIONS, 'ready')).toEqual([])
  })

  it.each(['pending', 'failed'] as const)('returns the ids untouched while %s', (status) => {
    const ids = ['x', 'a']

    expect(keepKnownSkillCategoryIds(ids, OPTIONS, status)).toBe(ids)
  })
})

describe('skillCategorySource', () => {
  let fetchCategories: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    skillsStore.skillCategories = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ]
    fetchCategories = vi.spyOn(skillsStore, 'fetchSkillCategories').mockResolvedValue([])
  })

  afterEach(() => {
    fetchCategories.mockRestore()
    skillsStore.skillCategories = []
  })

  it('lists the cached skill categories by id', () => {
    expect(skillCategorySource.list()).toEqual([{ id: 'a' }, { id: 'b' }])
  })

  it('refreshes through the throwing fetch without an error toast', async () => {
    await skillCategorySource.refresh()

    expect(fetchCategories).toHaveBeenCalledWith({ skipErrorHandling: true })
  })

  it('lets a failed refresh reject', async () => {
    fetchCategories.mockRejectedValue(new Error('500'))

    await expect(skillCategorySource.refresh()).rejects.toThrow('500')
  })
})
