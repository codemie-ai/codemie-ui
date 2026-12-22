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

import { typedRefusal } from '@/utils/workspaceErrorDetails'

const refusal = (status: number, reason: string, message = 'Backend text.') => ({
  status,
  error: { message, details: { reason } },
})

describe('typedRefusal', () => {
  it.each([
    [409, 'stale_after_reset'],
    [422, 'model_not_allowed'],
  ])('reads %s %s with the backend text', (status, reason) => {
    expect(typedRefusal(refusal(status, reason))).toEqual({ code: reason, text: 'Backend text.' })
  })

  it.each([
    ['a code the backend no longer sends', 409, 'reset_in_progress'],
    ['a listed code with another status', 422, 'stale_after_reset'],
  ])('ignores %s', (_, status, reason) => {
    expect(typedRefusal(refusal(status, reason))).toBeNull()
  })

  it('ignores a message that only sits in details', () => {
    const error = {
      status: 409,
      error: { details: { reason: 'stale_after_reset', message: 'Old.' } },
    }

    expect(typedRefusal(error)).toBeNull()
  })
})
