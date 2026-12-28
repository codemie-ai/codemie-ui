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

import { cohortErrorMessage } from '@/utils/cohortErrorMessage'

describe('cohortErrorMessage', () => {
  it('prefers the parsed backend message', () => {
    expect(cohortErrorMessage({ parsedError: { message: 'Backend says no' } }, 'Fallback')).toBe(
      'Backend says no'
    )
  })

  it('adds the reason the backend gives in details', () => {
    const refusal = (details: unknown) => ({
      parsedError: { message: 'Invalid cohort request', details },
    })
    expect(cohortErrorMessage(refusal('The selection resolves to no users'), 'Fallback')).toBe(
      'Invalid cohort request: The selection resolves to no users'
    )
    // A repeated title or a list of field errors is not a reason to show.
    expect(cohortErrorMessage(refusal('Invalid cohort request'), 'Fallback')).toBe(
      'Invalid cohort request'
    )
    expect(cohortErrorMessage(refusal([{ loc: ['body'] }]), 'Fallback')).toBe(
      'Invalid cohort request'
    )
  })

  it('falls back to Error.message', () => {
    expect(cohortErrorMessage(new Error('Boom'), 'Fallback')).toBe('Boom')
  })

  it('uses the fallback otherwise', () => {
    expect(cohortErrorMessage(null, 'Fallback')).toBe('Fallback')
    expect(cohortErrorMessage({}, 'Fallback')).toBe('Fallback')
  })
})
