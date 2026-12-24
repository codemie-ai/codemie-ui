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

import { act, render, renderHook } from '@testing-library/react'
import { createRef } from 'react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SkillCategoriesStatus } from '@/pages/skills/utils/skillCategories'
import { SkillAIGeneratedFields } from '@/types/entity/skill'

import SkillForm, { SkillFormRef } from '../SkillForm'

vi.mock(
  '@/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration',
  () => ({ default: () => null })
)

vi.mock('@/hooks/useUnsavedChangesWarning', () => ({
  useUnsavedChanges: () => ({
    attemptFormClose: vi.fn(),
    unblockTransition: vi.fn(),
    blockTransition: vi.fn(),
  }),
}))

let categoriesProps: { isAIGenerated?: boolean }
vi.mock('../SkillCategories', () => ({
  default: (props: typeof categoriesProps) => {
    categoriesProps = props
    return null
  },
}))

let mockStatus: SkillCategoriesStatus = 'ready'
vi.mock('@/pages/skills/hooks/useSkillCategories', () => ({
  useSkillCategories: () => ({
    options: [
      { label: 'One', value: 'id1' },
      { label: 'Two', value: 'id2' },
    ],
    status: mockStatus,
  }),
}))

const setup = (categories: string[]) => {
  const { result } = renderHook(() => useForm<any>({ defaultValues: { toolkits: [], categories } }))
  const ref = createRef<SkillFormRef>()
  render(
    <SkillForm
      ref={ref}
      form={result.current}
      onSubmit={vi.fn()}
      companionFiles={[]}
      bundleFolders={[]}
      onCompanionFilesChange={vi.fn()}
      onBundleFoldersChange={vi.fn()}
      showNewIntegrationPopup={vi.fn()}
    />
  )
  return { form: result.current, ref }
}

const generated = (categories: string[]): SkillAIGeneratedFields =>
  ({
    name: 'n',
    description: 'd',
    instructions: 'i',
    categories,
    toolkits: [],
  } as unknown as SkillAIGeneratedFields)

describe('SkillForm platform categories', () => {
  beforeEach(() => {
    mockStatus = 'ready'
  })

  it('drops a seeded id the platform list lacks once the list is ready', async () => {
    const { form } = setup(['x', 'id1'])

    await act(async () => {})

    expect(form.getValues('categories')).toEqual(['id1'])
  })

  it('leaves a seed of only unknown ids empty, so at-least-one fails', async () => {
    const { form } = setup(['x', 'y'])

    await act(async () => {})

    expect(form.getValues('categories')).toEqual([])
  })

  it.each(['pending', 'failed'] as const)(
    'drops nothing from the seed while %s',
    async (status) => {
      mockStatus = status
      const { form } = setup(['x', 'id1'])

      await act(async () => {})

      expect(form.getValues('categories')).toEqual(['x', 'id1'])
    }
  )

  it('applies only known ids from AI generate and marks the field', async () => {
    const { form, ref } = setup([])

    await act(async () => ref.current?.addAIGeneratedFields(generated(['x', 'id2'])))

    expect(form.getValues('categories')).toEqual(['id2'])
    expect(categoriesProps.isAIGenerated).toBe(true)
  })

  it('does not apply or mark categories when AI generate returns no known id', async () => {
    const { form, ref } = setup(['id1'])

    await act(async () => ref.current?.addAIGeneratedFields(generated(['x', 'y'])))

    expect(form.getValues('categories')).toEqual(['id1'])
    expect(categoriesProps.isAIGenerated).toBe(false)
  })

  it('applies AI generate ids untouched while the list is pending', async () => {
    mockStatus = 'pending'
    const { form, ref } = setup([])

    await act(async () => ref.current?.addAIGeneratedFields(generated(['x'])))

    expect(form.getValues('categories')).toEqual(['x'])
    expect(categoriesProps.isAIGenerated).toBe(true)
  })
})
