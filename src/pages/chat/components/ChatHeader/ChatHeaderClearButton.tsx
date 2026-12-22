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

import { FC, useEffect, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import ClearSvg from '@/assets/icons/clear.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import { ButtonType } from '@/constants'
import { ClearPolicy, REGULAR_CLEAR_POLICY } from '@/pages/chat/hooks/chatKindPolicy'
import { chatsStore } from '@/store/chats'

interface ChatHeaderClearButtonProps {
  /** What Clear says for this chat */
  policy?: ClearPolicy
}

const ChatHeaderClearButton: FC<ChatHeaderClearButtonProps> = ({
  policy = REGULAR_CLEAR_POLICY,
}) => {
  const { currentChat, clearChatHistory } = useSnapshot(chatsStore)
  const [isPopupVisible, setIsPopupVisible] = useState(false)
  const chatId = currentChat?.id

  const handleConfirm = () => {
    setIsPopupVisible(false)
    if (!chatId) return
    clearChatHistory(chatId).catch((error) => {
      console.error('Chat history not cleared:', error)
    })
  }

  // The dialog is about the chat it was opened in: another chat shown closes it
  const openedForRef = useRef(chatId)
  useEffect(() => {
    if (openedForRef.current !== chatId) setIsPopupVisible(false)
    openedForRef.current = chatId
  }, [chatId])

  return (
    <>
      <Button
        type="secondary"
        className="target-tooltip"
        data-tooltip-id="react-tooltip"
        data-tooltip-content="Clear Chat"
        aria-label="Clear Chat"
        onClick={() => setIsPopupVisible(true)}
      >
        <ClearSvg aria-hidden="true" />
      </Button>

      <ConfirmationModal
        limitWidth
        visible={isPopupVisible}
        header="Clear conversation"
        message={policy.message}
        confirmText="Clear"
        onCancel={() => setIsPopupVisible(false)}
        onConfirm={handleConfirm}
        confirmButtonType={ButtonType.DELETE}
      >
        {policy.points.length > 0 && (
          <ul className="mb-2 list-disc pl-5 text-sm text-text-quaternary">
            {policy.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        )}
      </ConfirmationModal>
    </>
  )
}

export default ChatHeaderClearButton
