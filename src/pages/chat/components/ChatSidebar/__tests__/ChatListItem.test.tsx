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

import { useDismiss } from '@floating-ui/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { mockRouter } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'
import { chatsStore } from '@/store/chats'
import { ChatListItem as ChatListItemType } from '@/types/entity/conversation'

import ChatListItem from '../ChatList/ChatListItem'

vi.hoisted(() => vi.resetModules())

vi.mock('@/store/appInfo', () => ({ appInfoStore: { configs: [] } }))

vi.mock('@/hooks/useVueRouter', () => ({ useVueRouter: () => mockRouter }))

vi.mock('@/store/chats', () => ({
  chatsStore: {
    openChat: { id: 'chat1' },
    renameChat: vi.fn().mockResolvedValue(undefined),
    pinChat: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('valtio', () => ({
  useSnapshot: vi.fn((store) => store),
  proxy: vi.fn((obj) => obj),
}))

vi.mock('@floating-ui/react', () => ({
  useFloating: vi.fn(() => ({
    refs: { setReference: vi.fn(), setFloating: vi.fn() },
    floatingStyles: {},
    context: {},
  })),
  useHover: vi.fn(() => ({})),
  useFocus: vi.fn(() => ({})),
  useDismiss: vi.fn(() => ({})),
  useRole: vi.fn(() => ({})),
  useInteractions: vi.fn(() => ({
    getReferenceProps: vi.fn(() => ({})),
    getFloatingProps: vi.fn(() => ({})),
  })),
  FloatingPortal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  offset: vi.fn(),
  flip: vi.fn(),
  shift: vi.fn(),
}))

vi.mock('@/components/Avatar/Avatar', () => ({
  default: ({ name }: { name?: string }) => <div data-testid="avatar">{name}</div>,
}))

vi.mock('@/components/Avatar/AvatarGroup', () => ({
  default: ({ names }: { names?: string[] }) => (
    <div data-testid="avatar-group">{names?.join(', ')}</div>
  ),
}))

vi.mock('@/assets/icons/delete.svg?react', () => ({
  default: () => <div data-testid="archive-icon">ArchiveIcon</div>,
}))

vi.mock('@/assets/icons/pin.svg?react', () => ({
  default: () => <div data-testid="pin-icon">PinIcon</div>,
}))

vi.mock('@/assets/icons/edit.svg?react', () => ({
  default: () => <div data-testid="edit-icon">EditIcon</div>,
}))

vi.mock('@/assets/icons/folder-move.svg?react', () => ({
  default: () => <div data-testid="folder-icon">FolderIcon</div>,
}))

vi.mock('@/components/NavigationMore/NavigationMore', () => ({
  default: ({ items }: { items: any[] }) => (
    <div data-testid="navigation-more">
      {items.map((item) => (
        <button
          key={item.title}
          data-testid={`menu-item-${item.title.toLowerCase().replace(' ', '-')}`}
          onClick={item.onClick}
        >
          {item.title}
        </button>
      ))}
    </div>
  ),
}))

const mockChat = {
  id: 'chat1',
  name: 'Test Chat',
  pinned: false,
  isGroup: false,
  date: new Date().toISOString(),
} as ChatListItemType

const mockActions = {
  moveChat: vi.fn(),
  removeChatFromFolder: vi.fn(),
  deleteChat: vi.fn(),
}

describe('ChatListItem', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders chat item correctly', () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    expect(screen.getByText('Test Chat')).toBeInTheDocument()
    expect(screen.getByTestId('navigation-more')).toBeInTheDocument()
  })

  it('renders avatar for non-group chats', () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    expect(screen.getByTestId('avatar')).toBeInTheDocument()
    expect(screen.queryByTestId('avatar-group')).not.toBeInTheDocument()
  })

  it('renders avatar group for group chats', () => {
    render(
      <ChatListItem
        chat={{ ...mockChat, isGroup: true, assistantNames: ['Bot A', 'Bot B'] }}
        actions={mockActions}
      />
    )

    expect(screen.getByTestId('avatar-group')).toBeInTheDocument()
    expect(screen.queryByTestId('avatar')).not.toBeInTheDocument()
  })

  it('renders pinned chat without a pinned badge icon', () => {
    render(<ChatListItem chat={{ ...mockChat, pinned: true }} actions={mockActions} />)

    const button = screen.getByRole('button', { name: 'Test Chat' })
    const description = screen.getByText('Pinned')

    expect(screen.queryByTestId('pinned-icon')).not.toBeInTheDocument()
    expect(button).toHaveAttribute('aria-describedby', description.getAttribute('id'))
    expect(screen.getByTestId('navigation-more')).toBeInTheDocument()
  })

  it('does not describe unpinned chats as pinned', () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    expect(screen.getByRole('button', { name: 'Test Chat' })).not.toHaveAttribute(
      'aria-describedby'
    )
  })

  it('uses CSS truncation while preserving the full chat name', () => {
    const longName = 'This is a very long chat name'.repeat(5)
    render(<ChatListItem actions={mockActions} chat={{ ...mockChat, name: longName }} />)

    const displayedName = screen.getByText(/This is a very long chat name/)
    expect(displayedName).toHaveTextContent(longName)
    expect(displayedName).toHaveClass('truncate')
  })

  it('dismisses the tooltip when its scroll container moves', () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    expect(vi.mocked(useDismiss)).toHaveBeenCalledWith(expect.anything(), {
      ancestorScroll: true,
    })
  })

  it('opens chat when clicked', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    const chatButton = screen.getAllByRole('button')[0]
    await userEvent.click(chatButton)

    expect(mockRouter.push).toHaveBeenCalled()
  })

  it('uses correct route name for avatar chats', async () => {
    render(<ChatListItem chat={{ ...mockChat, folder: 'avatar' }} actions={mockActions} />)

    const chatButton = screen.getByText('Test Chat')
    await userEvent.click(chatButton!)

    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'avatar-chat',
      params: { id: mockChat.id },
    })
  })

  it('calls moveChat when "Add to folder..." is clicked', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add to folder...' }))

    expect(mockActions.moveChat).toHaveBeenCalledWith(mockChat)
  })

  it('calls moveChat when "Move to folder..." is clicked', async () => {
    const chatInFolder = { ...mockChat, folder: 'Folder 1' }
    render(<ChatListItem chat={chatInFolder} actions={mockActions} />)

    await userEvent.click(screen.getByRole('button', { name: 'Move to folder...' }))

    expect(mockActions.moveChat).toHaveBeenCalledWith(chatInFolder)
  })

  it('calls removeChatFromFolder when "Remove from folder" is clicked', async () => {
    const chatInFolder = { ...mockChat, folder: 'Folder 1' }
    render(<ChatListItem chat={chatInFolder} actions={mockActions} />)

    await userEvent.click(screen.getByRole('button', { name: 'Remove from folder' }))

    expect(mockActions.removeChatFromFolder).toHaveBeenCalledWith(chatInFolder)
  })

  it('calls deleteChat when "Delete" is clicked', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-delete'))

    expect(mockActions.deleteChat).toHaveBeenCalledWith(mockChat)
  })

  it('calls pinChat when "Pin" is clicked', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-pin'))

    expect(chatsStore.pinChat).toHaveBeenCalledWith('chat1')
  })

  it('calls pinChat when "Unpin" is clicked on a pinned chat', async () => {
    render(<ChatListItem chat={{ ...mockChat, pinned: true }} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-unpin'))

    expect(chatsStore.pinChat).toHaveBeenCalledWith('chat1')
  })

  it('opens the assistant editor from a single-assistant chat', async () => {
    const singleAssistantChat = {
      ...mockChat,
      initialAssistantId: 'assistant-1',
      assistantIds: ['assistant-1', 'assistant-1'],
      folder: 'Custom folder',
      pinned: true,
    }
    render(<ChatListItem chat={singleAssistantChat} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-edit-assistant'))

    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'edit-assistant',
      params: { id: 'assistant-1' },
    })
  })

  describe('with a CodeMinion', () => {
    const codeminionChat = {
      ...mockChat,
      initialAssistantId: 'codeminion-1',
      assistantIds: ['codeminion-1'],
    }

    beforeEach(() => {
      assistantsStore.chatAssistants = [
        { id: 'codeminion-1', name: 'Minion', type: 'codeminion' },
      ] as typeof assistantsStore.chatAssistants
    })

    afterEach(() => {
      assistantsStore.chatAssistants = []
      appInfoStore.configs = []
    })

    it('does not offer "Edit assistant" when the CodeMinions flag is off', () => {
      appInfoStore.configs = []
      render(<ChatListItem chat={codeminionChat} actions={mockActions} />)

      expect(screen.queryByTestId('menu-item-edit-assistant')).not.toBeInTheDocument()
    })

    it('offers "Edit assistant" when the CodeMinions flag is on', () => {
      appInfoStore.configs = [
        { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
      ] as typeof appInfoStore.configs
      render(<ChatListItem chat={codeminionChat} actions={mockActions} />)

      expect(screen.getByTestId('menu-item-edit-assistant')).toBeInTheDocument()
    })
  })

  it('does not offer "Edit assistant" for a chat with several assistants', () => {
    const groupChat = {
      ...mockChat,
      isGroup: true,
      initialAssistantId: 'assistant-1',
      assistantIds: ['assistant-1', 'assistant-2'],
    }
    render(<ChatListItem chat={groupChat} actions={mockActions} />)

    expect(screen.queryByTestId('menu-item-edit-assistant')).not.toBeInTheDocument()
  })

  it('does not offer "Edit assistant" for a chat without an assistant or a workflow run', () => {
    const workflowChat = {
      ...mockChat,
      isWorkflow: true,
      initialAssistantId: 'workflow-1',
      assistantIds: ['workflow-1'],
    }
    const { unmount } = render(<ChatListItem chat={mockChat} actions={mockActions} />)
    expect(screen.queryByTestId('menu-item-edit-assistant')).not.toBeInTheDocument()
    unmount()

    render(<ChatListItem chat={workflowChat} actions={mockActions} />)
    expect(screen.queryByTestId('menu-item-edit-assistant')).not.toBeInTheDocument()
  })

  it('enters edit mode when "Rename" is clicked', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-rename'))

    const inputElement = screen.getByRole('textbox')
    expect(inputElement).toHaveValue('Test Chat')
    expect(inputElement).toHaveAttribute('type', 'text')
  })

  it('calls renameChat when edit is completed with enter key', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-rename'))

    const inputElement = screen.getByRole('textbox')
    await userEvent.type(inputElement, 'Updated Chat Name', {
      initialSelectionStart: 0,
      initialSelectionEnd: 10,
    })
    await userEvent.keyboard('{Enter}')

    expect(chatsStore.renameChat).toHaveBeenCalledWith('chat1', 'Updated Chat Name')
  })

  it('calls renameChat when edit is completed with blur event', async () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} />)

    await userEvent.click(screen.getByTestId('menu-item-rename'))

    const inputElement = screen.getByDisplayValue('Test Chat')
    await userEvent.type(inputElement, 'Updated Chat Name', {
      initialSelectionStart: 0,
      initialSelectionEnd: 10,
    })
    await userEvent.click(document.body)

    expect(chatsStore.renameChat).toHaveBeenCalledWith('chat1', 'Updated Chat Name')
  })

  it('shows default name when chat has no name', () => {
    const noNameChat = { ...mockChat, name: null }
    render(<ChatListItem chat={noNameChat} actions={mockActions} />)

    expect(screen.getByText('New chat')).toBeInTheDocument()
  })

  it('masks the optimistic name while the LLM-generated name is still pending', () => {
    const pendingRenameChat = {
      ...mockChat,
      name: 'raw truncated first message',
      pendingRename: true,
    }
    render(<ChatListItem chat={pendingRenameChat} actions={mockActions} />)

    expect(screen.queryByText('raw truncated first message')).not.toBeInTheDocument()
    expect(screen.getByText('New chat')).toBeInTheDocument()
  })

  it('sets data-chat-id attribute on the list item', () => {
    const { container } = render(<ChatListItem chat={mockChat} actions={mockActions} />)

    const li = container.querySelector('[data-chat-id="chat1"]')
    expect(li).toBeInTheDocument()
  })

  it('hides avatar when hideAvatar is true', () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} hideAvatar={true} />)

    expect(screen.queryByTestId('avatar')).not.toBeInTheDocument()
  })

  it('shows avatar when hideAvatar is false', () => {
    render(<ChatListItem chat={mockChat} actions={mockActions} hideAvatar={false} />)

    expect(screen.getByTestId('avatar')).toBeInTheDocument()
  })
})
