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

import { isProcessStep, splitGatewayMark } from '../codeminionSteps'

describe('splitGatewayMark', () => {
  it('splits the ✓ or ✗ a gateway record title ends with', () => {
    expect(splitGatewayMark('POST git-receive-pack ✓')).toEqual({
      title: 'POST git-receive-pack',
      mark: '✓',
    })
    expect(splitGatewayMark('PUT /api/issues  ✗')).toEqual({ title: 'PUT /api/issues', mark: '✗' })
  })

  it('is null for a title with no mark at its end', () => {
    expect(splitGatewayMark('push ✓ allowed')).toBeNull()
    expect(splitGatewayMark('')).toBeNull()
  })
})

describe('isProcessStep', () => {
  it('matches only an agent process step id', () => {
    expect(isProcessStep({ id: 'agent:process:abc' })).toBe(true)
    expect(isProcessStep({ id: 'agent:process:abc:text:1' })).toBe(false)
    expect(isProcessStep({ id: 'agent:text:1' })).toBe(false)
  })
})
