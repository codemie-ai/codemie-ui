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

import { keepsSendKey, toHostedSendFailure } from '../hostedSend'

const ID = '0b9f3a52-6a3c-4d0e-9d57-1f2c3b4a5d6e'
const failure = (message: string) => toHostedSendFailure({ parsedError: { message } })

describe('toHostedSendFailure', () => {
  it.each([
    `The send failed and the new application ${ID} could not be removed; delete it manually`,
    `The send failed after the application ${ID} was created; open or delete it manually`,
    `Storage quota exceeded. The application ${ID} that an earlier attempt of this send created is still in your catalog.`,
  ])('extracts the leftover application id from "%s"', (message) => {
    expect(failure(message).createdAppId).toBe(ID)
  })

  it('leaves the id empty for other failures', () => {
    expect(failure('Name is required').createdAppId).toBeUndefined()
  })

  it('ignores an id that the message does not name as a leftover application', () => {
    expect(failure(`Project ${ID} not found`).createdAppId).toBeUndefined()
    expect(failure(`The application ${ID} is archived`).createdAppId).toBeUndefined()
  })
})

describe('keepsSendKey', () => {
  const coded = (code: unknown) => ({ parsedError: { message: 'x', details: { code } } })

  it.each([
    ['a network failure with no response', new TypeError('Failed to fetch')],
    ['SEND_IN_PROGRESS', coded('SEND_IN_PROGRESS')],
    ['SEND_CLEANUP_FAILED', coded('SEND_CLEANUP_FAILED')],
    ['a gateway timeout without a code', new Response(null, { status: 504 })],
  ])('keeps the key after %s', (_name, error) => {
    expect(keepsSendKey(error)).toBe(true)
  })

  it.each([
    ['QUOTA_EXCEEDED', coded('QUOTA_EXCEEDED')],
    ['NOT_FOUND', coded('NOT_FOUND')],
    ['a coded 500', coded('STORAGE_ERROR')],
    ['a 422 without a code', new Response(null, { status: 422 })],
  ])('settles the key after %s', (_name, error) => {
    expect(keepsSendKey(error)).toBe(false)
  })
})
