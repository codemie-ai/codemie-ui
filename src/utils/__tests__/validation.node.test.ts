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

import { createSignUpSchema, validatePassword } from '@/utils/validation'

// Builds a mixed-case password with a digit of the given length
const pw = (length: number) => 'Aa1'.padEnd(length, 'x')

describe('validatePassword with a configured minimum', () => {
  it('rejects a password shorter than the minimum', () => {
    expect(validatePassword(pw(9), { minLength: 12 }).hasMinLength).toBe(false)
  })

  it('accepts a password of exactly the minimum length', () => {
    expect(validatePassword(pw(12), { minLength: 12 }).hasMinLength).toBe(true)
  })

  it('counts an emoji as one character, like the backend', () => {
    // 11 code points, 12 UTF-16 units
    const short = `${pw(10)}😀`
    expect(short.length).toBe(12)
    expect(validatePassword(short, { minLength: 12 }).hasMinLength).toBe(false)
    expect(validatePassword(`${pw(11)}😀`, { minLength: 12 }).hasMinLength).toBe(true)
  })

  it('reports the length rule unmet when the minimum is unknown', () => {
    expect(validatePassword(pw(30), { minLength: null }).hasMinLength).toBe(false)
  })
})

describe('createSignUpSchema', () => {
  const base = { username: 'John Doe', email: 'test@example.com' }

  it('rejects 12 and 13 characters and accepts 14 when the minimum is 14', async () => {
    const schema = createSignUpSchema({ minLength: 14 })

    await expect(schema.validate({ ...base, password: pw(12) })).rejects.toThrow(
      'at least 14 characters'
    )
    await expect(schema.validate({ ...base, password: pw(13) })).rejects.toThrow(
      'at least 14 characters'
    )
    await expect(schema.validate({ ...base, password: pw(14) })).resolves.toBeTruthy()
  })

  it('counts code points: rejects 11 with an emoji at minimum 12 and accepts 12', async () => {
    const schema = createSignUpSchema({ minLength: 12 })

    await expect(schema.validate({ ...base, password: `${pw(10)}😀` })).rejects.toThrow(
      'at least 12 characters'
    )
    await expect(schema.validate({ ...base, password: `${pw(11)}😀` })).resolves.toBeTruthy()
  })

  it('skips the length test when the minimum is unknown', async () => {
    const schema = createSignUpSchema({ minLength: null })

    await expect(schema.validate({ ...base, password: 'Abc1' })).resolves.toBeTruthy()
  })
})
