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

import { SEND_REFUSALS, sendRefusalText } from '@/store/sendRefusal'

describe('SEND_REFUSALS', () => {
  it('says why a second CodeMinion cannot join the chat', () => {
    expect(SEND_REFUSALS.other_codeminion?.({})).toBe(
      'This chat already has a CodeMinion. A chat can hold only one CodeMinion; start a new chat to talk to another one.'
    )
  })
})

describe('sendRefusalText typed refusals', () => {
  const refusal = (code: string, message: string) => ({
    status: 422,
    error: { message, details: { reason: code } },
  })

  it.each(['model_not_allowed'])('returns the backend message of %s unchanged', (code) => {
    const message = `Not <b>possible</b> (${code})`
    expect(sendRefusalText(refusal(code, message))).toBe(message)
  })

  it('reads the code from details.reason and the text from the error message, as the backend sends them', () => {
    const error = {
      status: 422,
      parsedError: {
        message: 'The model x is not available for this chat',
        details: { reason: 'model_not_allowed', model: 'x' },
      },
    }
    expect(sendRefusalText(error)).toBe('The model x is not available for this chat')
  })

  it('leaves an unlisted code to the ordinary error path', () => {
    expect(sendRefusalText(refusal('something_else', 'x'))).toBeNull()
  })
})
