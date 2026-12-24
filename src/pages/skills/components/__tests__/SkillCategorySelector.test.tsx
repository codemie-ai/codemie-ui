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

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SkillCategoriesStatus } from '@/pages/skills/utils/skillCategories'

import SkillCategories from '../SkillCategories'
import SkillCategorySelector from '../SkillCategorySelector'

interface CapturedProps {
  options: { label: string; value: string }[]
  value: string[]
  loading: boolean
  onChange: (event: { value: string[] }) => void
}

let captured: CapturedProps
vi.mock('@/components/form/MultiSelect', () => ({
  default: (props: CapturedProps) => {
    captured = props
    return null
  },
}))

const PLATFORM = [
  { label: 'Data and AI', value: 'id-data' },
  { label: 'Security', value: 'id-sec' },
  { label: 'Testing', value: 'id-test' },
  { label: 'Docs', value: 'id-docs' },
]
let mockStatus: SkillCategoriesStatus = 'ready'
vi.mock('@/pages/skills/hooks/useSkillCategories', () => ({
  useSkillCategories: () => ({ options: PLATFORM, status: mockStatus }),
}))

describe('skill category pickers', () => {
  beforeEach(() => {
    mockStatus = 'ready'
  })

  it('offer exactly the platform categories: names shown, ids stored', () => {
    const onCategoriesChange = vi.fn()
    render(
      <SkillCategorySelector selectedCategories={[]} onCategoriesChange={onCategoriesChange} />
    )

    expect(captured.options).toEqual(PLATFORM)

    captured.onChange({ value: ['id-sec'] })
    expect(onCategoriesChange).toHaveBeenCalledWith(['id-sec'])
  })

  it('the selector ignores a fourth category', () => {
    const onCategoriesChange = vi.fn()
    render(
      <SkillCategorySelector
        selectedCategories={['id-data', 'id-sec', 'id-test']}
        onCategoriesChange={onCategoriesChange}
      />
    )

    captured.onChange({ value: ['id-data', 'id-sec', 'id-test', 'id-docs'] })

    expect(onCategoriesChange).not.toHaveBeenCalled()
  })

  it('the form picker offers the platform categories and submits ids', () => {
    const onChange = vi.fn()
    render(<SkillCategories value={[]} onChange={onChange} />)

    expect(captured.options).toEqual(PLATFORM)

    captured.onChange({ value: ['id-data', 'id-test'] })
    expect(onChange).toHaveBeenCalledWith(['id-data', 'id-test'])
  })

  it('the form picker refuses a fourth category with a message', () => {
    const onChange = vi.fn()
    render(<SkillCategories value={[]} onChange={onChange} />)

    captured.onChange({ value: ['id-data', 'id-sec', 'id-test', 'id-docs'] })

    expect(onChange).not.toHaveBeenCalled()
  })

  it.each([
    ['pending', true],
    ['ready', false],
    ['failed', false],
  ] as const)('shows loading only while the list is %s', (status, loading) => {
    mockStatus = status
    render(<SkillCategorySelector selectedCategories={[]} onCategoriesChange={vi.fn()} />)
    expect(captured.loading).toBe(loading)

    render(<SkillCategories value={[]} onChange={vi.fn()} />)
    expect(captured.loading).toBe(loading)
  })
})
