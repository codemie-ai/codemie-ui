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
import { Skill, SkillVisibility } from '@/types/entity/skill'

import SkillDetails from '../SkillDetails'

vi.mock('@/hooks/useProjectDisplayNames', () => ({
  useProjectDisplayNames: () => new Map([['my-project', 'My Display Name']]),
}))

let tagItems: { value: string }[] | null = null
vi.mock(
  '@/pages/assistants/components/AssistantDetails/components/sidebar_details/SidebarTags',
  () => ({
    default: ({ items }: { items: { value: string }[] }) => {
      tagItems = items
      return <div data-testid="category-tags">{items.map((item) => item.value).join(',')}</div>
    },
  })
)

let mockStatus: SkillCategoriesStatus = 'ready'
let mockOptions = [
  { label: 'Alpha', value: 'a' },
  { label: 'Beta', value: 'b' },
]
vi.mock('@/pages/skills/hooks/useSkillCategories', () => ({
  useSkillCategories: () => ({ options: mockOptions, status: mockStatus }),
}))

vi.mock('@/pages/assistants/components/ToolkitsViewList/ToolkitsViewList', () => ({
  default: () => null,
}))

vi.mock('@/pages/skills/components/SkillAssistantsModal', () => ({
  default: () => null,
}))

vi.mock('@/pages/skills/components/SkillDetailsActions', () => ({
  default: () => null,
}))

vi.mock('@/assets/icons/copy.svg?react', () => ({ default: () => null }))

const skill: Skill = {
  id: 's1',
  name: 'test-skill',
  description: 'desc',
  content: 'content',
  project: 'my-project',
  visibility: SkillVisibility.PRIVATE,
  categories: [],
  version: '1.0',
}

describe('SkillDetails — project name display', () => {
  it('renders project technical name', () => {
    const { getByText } = render(
      <SkillDetails skill={skill} onExport={vi.fn()} exporting={false} />
    )
    expect(getByText('my-project')).toBeInTheDocument()
  })

  it('shows the display name as a react-tooltip hint on the project name', () => {
    const { getByText } = render(
      <SkillDetails skill={skill} onExport={vi.fn()} exporting={false} />
    )
    const projectValue = getByText('my-project')
    expect(projectValue.getAttribute('data-tooltip-id')).toBe('react-tooltip')
    expect(projectValue.getAttribute('data-tooltip-content')).toBe('My Display Name')
  })
})

describe('SkillDetails — categories', () => {
  const renderWith = (categories: string[]) =>
    render(<SkillDetails skill={{ ...skill, categories }} onExport={vi.fn()} exporting={false} />)

  beforeEach(() => {
    tagItems = null
    mockStatus = 'ready'
    mockOptions = [
      { label: 'Alpha', value: 'a' },
      { label: 'Beta', value: 'b' },
    ]
  })

  it('shows the names of the resolved ids once the list is ready', () => {
    const { getByTestId, getByText } = renderWith(['a', 'b'])

    expect(getByText('CATEGORIES')).toBeInTheDocument()
    expect(getByTestId('category-tags')).toHaveTextContent('Alpha,Beta')
  })

  it.each(['pending', 'failed'] as const)('shows no Categories section while %s', (status) => {
    mockStatus = status
    const { queryByText } = renderWith(['a', 'b'])

    expect(queryByText('CATEGORIES')).not.toBeInTheDocument()
    expect(queryByText('No categories assigned')).not.toBeInTheDocument()
    expect(tagItems).toBeNull()
  })

  it('shows only the resolved name when the list lacks some ids, never a raw id', () => {
    mockOptions = [{ label: 'Alpha', value: 'a' }]
    const { getByTestId } = renderWith(['a', 'b'])

    expect(getByTestId('category-tags')).toHaveTextContent(/^Alpha$/)
  })

  it('shows no section when the list resolves none of the ids', () => {
    mockOptions = [{ label: 'Gamma', value: 'g' }]
    const { queryByText } = renderWith(['a', 'b'])

    expect(queryByText('CATEGORIES')).not.toBeInTheDocument()
    expect(queryByText('No categories assigned')).not.toBeInTheDocument()
  })

  it('shows no section for a skill without categories', () => {
    const { queryByText } = renderWith([])

    expect(queryByText('CATEGORIES')).not.toBeInTheDocument()
    expect(queryByText('No categories assigned')).not.toBeInTheDocument()
  })
})
