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

import { useEffect, useState } from 'react'
import { useSnapshot } from 'valtio'

import Spinner from '@/components/Spinner'
import { assistantsStore } from '@/store/assistants'
import { chatsStore } from '@/store/chats'
import { Assistant } from '@/types/entity/assistant'

import ChatConfigAssistantCard from './ChatConfigAssistantCard'

const ChatConfigAssistants = () => {
  const { currentChat } = useSnapshot(chatsStore) as typeof chatsStore
  const { getAssistant } = useSnapshot(assistantsStore)

  const [isLoading, setIsLoading] = useState(false)
  const [assistants, setAssistants] = useState<Assistant[]>([])

  const fetchAssistants = async () => {
    // Don't fetch assistants for workflow chats
    if (currentChat?.isWorkflow) {
      setAssistants([])
      setIsLoading(false)
      return
    }

    const data = currentChat?.assistantData ?? []
    setIsLoading(true)

    Promise.all(data.map((a) => getAssistant(a.id)))
      .then((results) => {
        setAssistants(results)
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  useEffect(() => {
    fetchAssistants()
  }, [currentChat?.assistantData, currentChat?.isWorkflow])

  if (!assistants.length && !isLoading) return null

  return (
    <>
      <h4 className="font-semibold mt-6 mb-4">Connected Assistants</h4>
      {isLoading && <Spinner inline className="mx-auto mt-5" />}
      {!!assistants.length && !isLoading && (
        <div className="flex flex-col gap-4">
          {assistants.map((assistant) => (
            <ChatConfigAssistantCard key={assistant.id} assistant={assistant} />
          ))}
        </div>
      )}
    </>
  )
}

export default ChatConfigAssistants
