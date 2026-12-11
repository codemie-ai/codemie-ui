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

import { ThoughtAuthorType, type Thought as ThoughtType } from '@/types/entity/conversation'

import Thought from '../Thought'

vi.mock('@/utils/api', async () => {
  const actual = await vi.importActual<typeof import('@/utils/api')>('@/utils/api')
  return {
    ...actual,
    default: { BASE_URL: 'https://api.example.com', get: vi.fn(), post: vi.fn() },
  }
})
vi.mock('@/store/appInfo', () => ({ appInfoStore: { getAllowedImageDomains: () => '' } }))
vi.mock('@/store/files', () => ({
  filesStore: { downloadFile: vi.fn(), getFileURL: vi.fn((url: string) => url) },
}))
vi.mock('@/hooks/useFeatureFlags', () => ({ useMermaidEnabled: () => [true, true] }))

const part = (value: string) => `${value.length}~${value}`
// A file the turn would have published: owner `workspace-…`, name under `artifacts/`
const FILE_ID = btoa(`${part('text/csv')}${part('workspace-1')}${part('artifacts/report.csv')}`)
const MESSAGE = `Wrote [the report](sandbox:/v1/files/${FILE_ID})`

const thought = {
  id: 'agent:1',
  author_name: 'Agent',
  author_type: ThoughtAuthorType.Tool,
  message: MESSAGE,
  in_progress: false,
} as ThoughtType

describe('an agent text between steps', () => {
  it('keeps a turn file the chat never published as plain text', () => {
    render(
      <Thought thought={thought} getView={() => ({ asText: true, listedArtifactIds: new Set() })} />
    )

    expect(screen.queryByText('report.csv')).not.toBeInTheDocument()
    expect(screen.getByText(/the report/)).toBeInTheDocument()
  })

  it('offers the download once the chat lists the file', () => {
    render(
      <Thought
        thought={thought}
        getView={() => ({ asText: true, listedArtifactIds: new Set([FILE_ID]) })}
      />
    )

    expect(screen.getByText('report.csv')).toBeInTheDocument()
  })
})
