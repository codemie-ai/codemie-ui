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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SkillCategoriesStatus } from '@/pages/skills/utils/skillCategories'
import { skillsStore } from '@/store/skills'
import { Skill } from '@/types/entity/skill'

import PublishToMarketplaceModal from '../PublishToMarketplaceModal'

vi.mock('@/components/Popup', () => ({
  default: ({
    visible,
    children,
    footerContent,
  }: {
    visible: boolean
    children: React.ReactNode
    footerContent: React.ReactNode
  }) =>
    visible ? (
      <div>
        {children}
        {footerContent}
      </div>
    ) : null,
}))

let selectorProps: {
  selectedCategories: string[]
  error?: string
  onCategoriesChange: (categories: string[]) => void
}
vi.mock('../SkillCategorySelector', () => ({
  default: (props: typeof selectorProps) => {
    selectorProps = props
    return null
  },
}))

let mockStatus: SkillCategoriesStatus = 'ready'
const mockUseSkillCategories = vi.fn()
vi.mock('@/pages/skills/hooks/useSkillCategories', () => ({
  useSkillCategories: (options?: { enabled?: boolean }) => {
    mockUseSkillCategories(options)
    return { options: [{ label: 'One', value: 'id1' }], status: mockStatus }
  },
}))

vi.mock('@/store/skills', () => ({
  skillsStore: { publishToMarketplace: vi.fn().mockResolvedValue(undefined) },
}))

const renderModal = (categories: string[], isOpen = true) =>
  render(
    <PublishToMarketplaceModal
      isOpen={isOpen}
      skill={{ id: 'skill-1', categories } as Skill}
      onClose={vi.fn()}
      onSuccess={vi.fn()}
    />
  )

describe('PublishToMarketplaceModal category seed', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockStatus = 'ready'
  })

  it('does not ask for the category list while the modal is closed', () => {
    renderModal(['id1'], false)

    expect(mockUseSkillCategories).toHaveBeenCalledWith({ enabled: false })
    expect(mockUseSkillCategories).not.toHaveBeenCalledWith({ enabled: true })
  })

  it('keeps only ids the platform list knows and publishes just those', async () => {
    renderModal(['x', 'id1'])

    await waitFor(() => expect(selectorProps.selectedCategories).toEqual(['id1']))
    fireEvent.click(screen.getByText('Publish'))

    await waitFor(() =>
      expect(skillsStore.publishToMarketplace).toHaveBeenCalledWith('skill-1', ['id1'])
    )
  })

  it('fails the at-least-one check when the seed holds only unknown ids', async () => {
    renderModal(['x', 'y'])

    await waitFor(() => expect(selectorProps.selectedCategories).toEqual([]))
    fireEvent.click(screen.getByText('Publish'))

    await waitFor(() => expect(selectorProps.error).toBe('Please select at least one category'))
    expect(skillsStore.publishToMarketplace).not.toHaveBeenCalled()
  })

  it.each(['pending', 'failed'] as const)('drops nothing while the list is %s', async (status) => {
    mockStatus = status
    renderModal(['x', 'id1'])

    expect(selectorProps.selectedCategories).toEqual(['x', 'id1'])
    fireEvent.click(screen.getByText('Publish'))

    await waitFor(() =>
      expect(skillsStore.publishToMarketplace).toHaveBeenCalledWith('skill-1', ['x', 'id1'])
    )
  })
})
