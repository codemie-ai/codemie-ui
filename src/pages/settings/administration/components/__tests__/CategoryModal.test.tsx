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

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Category } from '@/types/entity/category'

import CategoryModal from '../CategoryModal'

vi.mock('@/components/Popup', () => ({
  default: ({ children }: any) => <div>{children}</div>,
}))

const WARNING =
  'This category is in use by assistants, workflows, hosted apps or skills. Changes may affect them.'

const makeCategory = (overrides: Partial<Category> = {}): Category => ({
  id: 'cat-1',
  name: 'Category',
  description: '',
  projectAssistantCount: 0,
  marketplaceAssistantCount: 0,
  projectWorkflowCount: 0,
  marketplaceWorkflowCount: 0,
  projectHostedAppCount: 0,
  marketplaceHostedAppCount: 0,
  projectSkillCount: 0,
  marketplaceSkillCount: 0,
  ...overrides,
})

const renderModal = (category: Category | null) =>
  render(<CategoryModal visible category={category} onHide={vi.fn()} onSubmit={vi.fn()} />)

describe('CategoryModal in-use warning (EPMCDME-18040)', () => {
  it.each([
    ['assistant-only', { marketplaceAssistantCount: 1 }],
    ['workflow-only', { projectWorkflowCount: 2 }],
    ['hosted-app-only', { marketplaceHostedAppCount: 3 }],
    ['project-skill-only', { projectSkillCount: 1 }],
    ['marketplace-skill-only', { marketplaceSkillCount: 2 }],
  ])('shows the warning for a %s category', (_label, usage) => {
    renderModal(makeCategory(usage))

    expect(screen.getByText(WARNING)).toBeInTheDocument()
  })

  it('shows the warning, naming skills, for a category used only by skills', () => {
    renderModal(makeCategory({ projectSkillCount: 2 }))

    expect(screen.getByText(WARNING)).toHaveTextContent(/skills/)
  })

  it('hides the warning when nothing uses the category', () => {
    renderModal(makeCategory())

    expect(screen.queryByText(WARNING)).not.toBeInTheDocument()
  })

  it('hides the warning when creating a category', () => {
    renderModal(null)

    expect(screen.queryByText(WARNING)).not.toBeInTheDocument()
  })
})
