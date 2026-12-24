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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

let selectorProps: { selectedCategories: string[] }
vi.mock('../SkillCategorySelector', () => ({
  default: (props: typeof selectorProps) => {
    selectorProps = props
    return null
  },
}))

type Category = { label: string; value: string }
const CATEGORY_A: Category = { label: 'A', value: 'cat-a' }
const CATEGORY_B: Category = { label: 'B', value: 'cat-b' }

const deferredRequest = () => {
  let resolve!: (categories: Category[]) => void
  const promise = new Promise<Category[]>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const modal = (isOpen: boolean, categories: string[]) => (
  <PublishToMarketplaceModal
    isOpen={isOpen}
    skill={{ id: 'skill-1', categories } as Skill}
    onClose={vi.fn()}
    onSuccess={vi.fn()}
  />
)

describe('PublishToMarketplaceModal reopened with a category the cached list lacks', () => {
  beforeEach(() => {
    skillsStore.skillCategories = []
    vi.spyOn(skillsStore, 'publishToMarketplace').mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps the seeded category while the fresh list loads, and publishes it', async () => {
    const firstOpen = deferredRequest()
    const reopen = deferredRequest()
    const fetchCategories = vi
      .spyOn(skillsStore, 'fetchSkillCategories')
      .mockImplementationOnce(() => firstOpen.promise)
      .mockImplementationOnce(() => reopen.promise)

    const { rerender } = render(modal(true, [CATEGORY_A.value]))
    await act(async () => {
      skillsStore.skillCategories = [CATEGORY_A]
      firstOpen.resolve([CATEGORY_A])
    })
    await waitFor(() => expect(selectorProps.selectedCategories).toEqual([CATEGORY_A.value]))

    rerender(modal(false, [CATEGORY_A.value]))
    rerender(modal(false, [CATEGORY_A.value, CATEGORY_B.value]))
    expect(fetchCategories).toHaveBeenCalledTimes(1)

    rerender(modal(true, [CATEGORY_A.value, CATEGORY_B.value]))

    await waitFor(() => expect(fetchCategories).toHaveBeenCalledTimes(2))
    expect(selectorProps.selectedCategories).toEqual([CATEGORY_A.value, CATEGORY_B.value])

    await act(async () => {
      skillsStore.skillCategories = [CATEGORY_A, CATEGORY_B]
      reopen.resolve([CATEGORY_A, CATEGORY_B])
    })

    await waitFor(() =>
      expect(selectorProps.selectedCategories).toEqual([CATEGORY_A.value, CATEGORY_B.value])
    )
    fireEvent.click(screen.getByText('Publish'))

    await waitFor(() =>
      expect(skillsStore.publishToMarketplace).toHaveBeenCalledWith('skill-1', [
        CATEGORY_A.value,
        CATEGORY_B.value,
      ])
    )
  })
})
