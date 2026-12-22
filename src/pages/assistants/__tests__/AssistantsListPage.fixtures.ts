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

export const createAssistantFixture = (overrides = {}) => ({
  id: 'assistant-1',
  name: 'Test Assistant',
  slug: 'test-assistant',
  description: 'Test description',
  is_global: false,
  shared: false,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  system_prompt: 'You are a helpful assistant',
  llm_model_type: 'gpt-4',
  mcp_servers: [],
  system_prompt_history: [],
  guardrail_assignments: [],
  is_liked: false,
  is_disliked: false,
  unique_likes_count: 0,
  unique_dislikes_count: 0,
  user_abilities: ['read', 'write'],
  ...overrides,
})

// The sidebar filters and the list each render their own aria-live region.
export const liveRegionTexts = () =>
  Array.from(document.querySelectorAll('output[aria-live]')).map((el) => el.textContent)

export const createAssistants = (count: number, namePrefix: string) =>
  Array.from({ length: count }, (_, i) =>
    createAssistantFixture({
      id: `${namePrefix.toLowerCase()}-${i + 1}`,
      name: `${namePrefix} ${i + 1}`,
    })
  )

// The global fetch mock in tests/setup/network.ts returns user_id: 'test-user-id' for v1/user.
export const ownedOverrides = { created_by: { id: 'test-user-id', name: 'Test User' } }
