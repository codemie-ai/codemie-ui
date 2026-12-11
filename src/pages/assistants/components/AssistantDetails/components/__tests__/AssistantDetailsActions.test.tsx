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
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { Assistant } from '@/types/entity/assistant'

import AssistantDetailsActions from '../AssistantDetailsActions'

const { mockEditable, mockCanStart } = vi.hoisted(() => ({
  mockEditable: { value: true },
  mockCanStart: { value: true },
}))

vi.mock('@/pages/chat/hooks/useAssistantEditable', () => ({
  useIsAssistantEditable: vi.fn(() => mockEditable.value),
  useCanStartAssistantChat: vi.fn(() => mockCanStart.value),
}))
vi.mock('@/hooks/useVueRouter', () => ({ useVueRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/hooks/useFeatureFlags', () => ({
  useFavoritesEnabled: () => [false],
  usePinnedAssistantsEnabled: () => [false],
}))
vi.mock('@/hooks/useAssistantPreferenceFlags', () => ({
  useIsAssistantFavorited: () => false,
  useIsAssistantPinned: () => false,
}))
vi.mock('@/store', () => ({ assistantsStore: { getUserReactions: vi.fn(async () => ({})) } }))
vi.mock('@/store/favorites', () => ({ favoritesStore: {} }))
vi.mock('@/utils/entity', () => ({ canEdit: vi.fn(() => true) }))
vi.mock('@/components/FavoriteButton/FavoriteButton', () => ({ default: () => null }))
vi.mock('@/components/FavoriteButton/RemoveFavoriteConfirmPopup', () => ({ default: () => null }))
vi.mock('@/components/PinAssistantButton/PinAssistantButton', () => ({ default: () => null }))
vi.mock('@/components/PinAssistantButton/UnpinAssistantConfirmPopup', () => ({
  default: () => null,
}))
vi.mock('../../../../AssistantActions/AssistantActions', () => ({ default: () => null }))

const assistant = { id: 'a-1', name: 'CM', type: 'codeminion' } as unknown as Assistant

describe('AssistantDetailsActions edit gate', () => {
  beforeEach(() => {
    mockEditable.value = true
    mockCanStart.value = true
  })

  it('hides Chat Now when new chats cannot start with the assistant', () => {
    mockCanStart.value = false
    render(
      <AssistantDetailsActions assistant={assistant} createChat={vi.fn()} loadAssistant={vi.fn()} />
    )
    expect(screen.queryByRole('button', { name: /Chat Now/ })).not.toBeInTheDocument()
  })

  it('shows Chat Now otherwise', () => {
    render(
      <AssistantDetailsActions assistant={assistant} createChat={vi.fn()} loadAssistant={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /Chat Now/ })).toBeInTheDocument()
  })

  it('shows Edit when the assistant edit form is available', () => {
    render(
      <AssistantDetailsActions assistant={assistant} createChat={vi.fn()} loadAssistant={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /Edit/ })).toBeInTheDocument()
  })

  it('hides Edit when the assistant edit form is unavailable', () => {
    mockEditable.value = false
    render(
      <AssistantDetailsActions assistant={assistant} createChat={vi.fn()} loadAssistant={vi.fn()} />
    )
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
  })
})
