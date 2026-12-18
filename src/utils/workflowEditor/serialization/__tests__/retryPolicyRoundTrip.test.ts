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
import * as jsYaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

import { buildCommonStateConfig } from '@/pages/workflows/editor/configPanels/utils/formUtils'
import { updateAdvancedConfig } from '@/utils/workflowEditor/actions/config/updateAdvancedConfig'
import { updateStateConfigurationAction } from '@/utils/workflowEditor/actions/states/updateState'

import { deserialize, serialize } from '..'

const YAML = `retry_policy:
  max_attempts: 5
  initial_interval: 2
assistants:
  - id: a1
    model: gpt-4o
    system_prompt: hi
states:
  - id: s1
    assistant_id: a1
    retry_policy:
      max_attempts: 4
      backoff_factor: 3
    next:
      state_id: end
`

const dump = (config: ReturnType<typeof deserialize>) => serialize(config)

describe('retry policy clear round trip', () => {
  it('workflow level: clearing one key keeps the others, clearing all drops the block', () => {
    const loaded = deserialize(YAML)

    const partial = updateAdvancedConfig(loaded, { retry_policy: { initial_interval: 2 } }).config
    const partialYaml = dump(partial)
    expect(partialYaml).not.toContain('max_attempts: 5')
    expect(partialYaml).not.toContain('null')
    expect((jsYaml.load(partialYaml) as any).retry_policy).toEqual({ initial_interval: 2 })

    const cleared = updateAdvancedConfig(deserialize(partialYaml), {
      retry_policy: undefined,
    }).config
    const clearedYaml = dump(cleared)
    expect((jsYaml.load(clearedYaml) as any).retry_policy).toBeUndefined()
    expect(clearedYaml).not.toContain('null')
  })

  it('node level: a cleared key is absent after merge, clearing all drops the block', () => {
    const loaded = deserialize(YAML)
    const state = loaded.states[0]

    const partialData = buildCommonStateConfig({
      id: 's1',
      retry_policy: { max_attempts: 4, backoff_factor: null, initial_interval: null },
    })
    const partial = updateStateConfigurationAction(loaded, {
      state: { id: 's1', data: partialData },
    }).config
    const partialYaml = dump(partial)
    expect((jsYaml.load(partialYaml) as any).states[0].retry_policy).toEqual({ max_attempts: 4 })
    expect(partialYaml).not.toContain('backoff_factor')
    expect(partialYaml).not.toContain('null')

    const clearedData = buildCommonStateConfig({
      id: state.id,
      retry_policy: { max_attempts: null },
    })
    const cleared = updateStateConfigurationAction(deserialize(partialYaml), {
      state: { id: 's1', data: clearedData },
    }).config
    const clearedYaml = dump(cleared)
    expect((jsYaml.load(clearedYaml) as any).states[0]).not.toHaveProperty('retry_policy')
    expect(clearedYaml).not.toContain('null')
  })
})
