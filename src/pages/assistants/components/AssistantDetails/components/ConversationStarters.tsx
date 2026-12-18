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

interface ConversationStartersProps {
  items?: string[]
}

const ConversationStarters = ({ items }: ConversationStartersProps) => {
  const visible = (items ?? []).filter((i) => !!i.trim())
  if (!visible.length) return null

  return (
    <div className="flex flex-col gap-2">
      <h5 className="mb-1 text-xs font-bold">Conversation Starters:</h5>
      {/* biome-ignore lint/a11y/noRedundantRoles: Tailwind list-none strips the implicit list role in Safari/VoiceOver */}
      <ul role="list" aria-label="Conversation starters" className="flex flex-col gap-2">
        {visible.map((item, index) => (
          <li
            className="w-fit rounded-lg rounded-br-sm px-4 py-2 text-xs bg-gradient1"
            key={`${index}-${item}`}
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default ConversationStarters
