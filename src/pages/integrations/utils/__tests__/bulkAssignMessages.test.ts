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

import { buildAddedMessage, formatBulkAssignFailure } from '../bulkAssignMessages'

describe('buildAddedMessage', () => {
  it('reports added users and updated roles', () => {
    const results = [
      { action: 'assigned' },
      { action: 'assigned' },
      { action: 'assigned' },
      { action: 'updated' },
    ]
    expect(buildAddedMessage(results)).toBe('3 users added, 1 role updated')
  })

  it('uses singular for one added user', () => {
    expect(buildAddedMessage([{ action: 'assigned' }])).toBe('1 user added')
  })

  it('states zero added users when only roles were updated', () => {
    expect(buildAddedMessage([{ action: 'updated' }, { action: 'updated' }])).toBe(
      '0 users added, 2 roles updated'
    )
  })

  it('uses singular for one updated role', () => {
    expect(buildAddedMessage([{ action: 'updated' }])).toBe('0 users added, 1 role updated')
  })

  it('falls back for empty or missing results', () => {
    expect(buildAddedMessage([])).toBe('Users added')
    expect(buildAddedMessage(undefined)).toBe('Users added')
  })
})

describe('formatBulkAssignFailure', () => {
  it('lists every failure in order after a single line break', () => {
    const parsedError = {
      failures: [
        { user_id: 'u1', label: 'Alice', reason: 'not_found' },
        { user_id: 'u2', label: 'Bob', reason: 'deactivated' },
        { user_id: 'u3', label: 'Carol', reason: 'other_reason' },
      ],
    }
    const result = formatBulkAssignFailure(parsedError, {})

    expect(result).toBe(
      'Could not add users<br>Alice (user not found), Bob (user deactivated), Carol (other_reason)'
    )
    expect(result.split('<br>')).toHaveLength(2)
  })

  it('uses labelById for a null label and the id otherwise', () => {
    const parsedError = {
      failures: [
        { user_id: 'u1', label: null, reason: 'not_found' },
        { user_id: 'u2', label: null, reason: 'not_found' },
      ],
    }

    expect(formatBulkAssignFailure(parsedError, { u1: 'Mapped User' })).toBe(
      'Could not add users<br>Mapped User (user not found), u2 (user not found)'
    )
  })

  it('skips malformed failure entries', () => {
    const parsedError = { failures: [null, { user_id: 'u2', reason: 'not_found' }] }

    expect(formatBulkAssignFailure(parsedError, {})).toBe(
      'Could not add users<br>u2 (user not found)'
    )
  })

  it('shows the message and ignores a string details value', () => {
    const result = formatBulkAssignFailure(
      {
        details: 'An unexpected error occurred while processing the request.',
        message: 'The member could not be assigned; nothing was saved.',
      },
      {}
    )

    expect(result).toBe('The member could not be assigned; nothing was saved.')
  })

  it('returns the message for a response without a failures array', () => {
    const result = formatBulkAssignFailure(
      { details: { foo: 'bar' }, message: 'Server said no' },
      {}
    )

    expect(result).toBe('Server said no')
    expect(result).not.toContain('[object Object]')
  })

  it('returns the default message when there is no message', () => {
    expect(formatBulkAssignFailure({}, {})).toBe('Failed to add users')
    expect(formatBulkAssignFailure(null, {})).toBe('Failed to add users')
    expect(formatBulkAssignFailure(undefined, {})).toBe('Failed to add users')
  })
})
