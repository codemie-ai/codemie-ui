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

import { WorkflowConfiguration } from '@/types/workflowEditor/configuration'

import { updateAdvancedConfig } from '../updateAdvancedConfig'

const base = {
  states: [],
  max_concurrency: 3,
  retry_policy: { max_attempts: 5 },
} as WorkflowConfiguration

describe('updateAdvancedConfig', () => {
  it('keeps the old value of a key that is absent from the update', () => {
    const { config } = updateAdvancedConfig(base, { recursion_limit: 10 })
    expect(config.retry_policy).toEqual({ max_attempts: 5 })
    expect(config.max_concurrency).toBe(3)
  })

  it('removes a key that is explicitly undefined in the update', () => {
    const { config } = updateAdvancedConfig(base, { retry_policy: undefined })
    expect(config).not.toHaveProperty('retry_policy')
    expect(config.max_concurrency).toBe(3)
  })

  it('replaces a nested object wholesale', () => {
    const { config } = updateAdvancedConfig(base, { retry_policy: { initial_interval: 2 } })
    expect(config.retry_policy).toEqual({ initial_interval: 2 })
  })
})
