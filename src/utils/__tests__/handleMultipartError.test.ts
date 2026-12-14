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

import { describe, it, expect, vi, beforeEach } from 'vitest'

import toaster from '@/utils/toaster'

import { HttpError, handleMultipartError } from '../handleMultipartError'

vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn() } }))

const makeError = (body: unknown, parsedError?: HttpError['parsedError']) => {
  const err = new HttpError({ status: 422, json: async () => body } as unknown as Response)
  err.parsedError = parsedError
  return err
}

describe('handleMultipartError', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps the data.detail string path', async () => {
    const result = await handleMultipartError(makeError({ detail: 'bad' }), 'fallback')

    expect(toaster.error).toHaveBeenCalledWith('bad')
    expect(result).toEqual({ error: 'bad' })
  })

  it('shows details[0].msg from the error envelope', async () => {
    const msg = 'Unsupported file type: a.mp4. Files with extension .mp4 cannot be indexed.'
    const result = await handleMultipartError(
      makeError({}, { message: 'Validation', details: [{ msg }] }),
      'fallback'
    )

    expect(toaster.error).toHaveBeenCalledWith(msg)
    expect(result).toEqual({ error: msg })
  })

  it('uses string details, then message', async () => {
    expect(await handleMultipartError(makeError({}, { message: 'm', details: 'd' }), 'fb')).toEqual(
      { error: 'd' }
    )
    expect(await handleMultipartError(makeError({}, { message: 'm' }), 'fb')).toEqual({
      error: 'm',
    })
  })
})
