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

export interface AgentWorkspace {
  id: string
  conversation_id: string
  user_id: string
  name?: string | null
  status: string
  date: string
  update_date: string
}

export interface AgentWorkspaceFile {
  path: string
  mime_type: string
  checksum: string
  size: number
  version: number
  update_date: string
  /** The user uploaded the file to the chat; the agent did not make it. */
  uploaded_to_chat?: boolean
}

export interface AgentWorkspaceFileContent extends AgentWorkspaceFile {
  is_binary: boolean
  content: string | null
}
