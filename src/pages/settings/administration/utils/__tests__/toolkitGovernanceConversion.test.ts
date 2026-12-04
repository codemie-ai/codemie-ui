// src/pages/settings/administration/utils/__tests__/toolkitGovernanceConversion.test.ts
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

import { describe, expect, it } from 'vitest'

import { AssistantToolkit } from '@/types/entity/assistant'

import { policyToSelectedToolkits, selectedToolkitsToPolicy } from '../toolkitGovernanceConversion'

const tool = (name: string): AssistantToolkit['tools'][number] => ({
  name,
  label: name,
  settings_config: false,
  tool: undefined,
})

const toolkit = (id: string, tools: string[]): AssistantToolkit => ({
  toolkit: id as never,
  label: id,
  settings_config: false,
  is_external: false,
  tools: tools.map(tool),
})

const catalog: AssistantToolkit[] = [
  toolkit('Git', ['clone', 'push']),
  toolkit('FileSystem', ['read_file', 'write_file']),
]

describe('policyToSelectedToolkits', () => {
  it('selects every catalog tool for a toolkit approved with tools: null', () => {
    const result = policyToSelectedToolkits(
      { approved_toolkits: [{ toolkit: 'Git', tools: null }] },
      catalog
    )

    expect(result).toEqual([toolkit('Git', ['clone', 'push'])])
  })

  it('selects only the listed tools for a narrowed toolkit', () => {
    const result = policyToSelectedToolkits(
      { approved_toolkits: [{ toolkit: 'FileSystem', tools: ['read_file'] }] },
      catalog
    )

    expect(result).toEqual([toolkit('FileSystem', ['read_file'])])
  })

  it('selects nothing for an empty policy', () => {
    expect(policyToSelectedToolkits({ approved_toolkits: [] }, catalog)).toEqual([])
  })
})

describe('selectedToolkitsToPolicy', () => {
  it('emits tools: null for a fully-selected toolkit', () => {
    const result = selectedToolkitsToPolicy([toolkit('Git', ['clone', 'push'])], catalog, new Set())

    expect(result).toEqual({ approved_toolkits: [{ toolkit: 'Git', tools: null }] })
  })

  it('keeps an explicit list that covers every current tool from widening to tools: null', () => {
    const result = selectedToolkitsToPolicy(
      [toolkit('Git', ['clone', 'push'])],
      catalog,
      new Set(['Git'])
    )

    expect(result).toEqual({ approved_toolkits: [{ toolkit: 'Git', tools: ['clone', 'push'] }] })
  })

  it('emits the explicit tool list for a partially-selected toolkit', () => {
    const result = selectedToolkitsToPolicy(
      [toolkit('FileSystem', ['read_file'])],
      catalog,
      new Set()
    )

    expect(result).toEqual({
      approved_toolkits: [{ toolkit: 'FileSystem', tools: ['read_file'] }],
    })
  })

  it('omits an unselected toolkit entirely', () => {
    expect(selectedToolkitsToPolicy([], catalog, new Set())).toEqual({ approved_toolkits: [] })
  })
})
