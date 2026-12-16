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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { clearUnresolvedSendKeys, settleSendKey, unresolvedSendKey } from '../workspaceSendKeys'

describe('workspaceSendKeys', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    clearUnresolvedSendKeys()
  })

  it('replays the key of the same payload', async () => {
    expect(await unresolvedSendKey('u1', 'A')).toBe(await unresolvedSendKey('u1', 'A'))
  })

  it('keeps the key of A across a send of B and a retry of A', async () => {
    const keyA = await unresolvedSendKey('u1', 'A')
    const keyB = await unresolvedSendKey('u1', 'B')

    expect(keyB).not.toBe(keyA)
    expect(await unresolvedSendKey('u1', 'A')).toBe(keyA)
  })

  it('clears only the settled entry', async () => {
    const keyA = await unresolvedSendKey('u1', 'A')
    const keyB = await unresolvedSendKey('u1', 'B')

    await settleSendKey('u1', 'B')

    expect(await unresolvedSendKey('u1', 'A')).toBe(keyA)
    expect(await unresolvedSendKey('u1', 'B')).not.toBe(keyB)
  })

  it('never shares a key between users', async () => {
    const first = await unresolvedSendKey('u1', 'A')

    expect(await unresolvedSendKey('u2', 'A')).not.toBe(first)
    await settleSendKey('u2', 'A')
    expect(await unresolvedSendKey('u1', 'A')).toBe(first)
  })

  it('does not confuse a user id with payload text', async () => {
    expect(await unresolvedSendKey('u1', '2|A')).not.toBe(await unresolvedSendKey('u1|2', 'A'))
  })

  it('replays the key after a simulated page reload', async () => {
    const key = await unresolvedSendKey('u1', 'A')

    vi.resetModules()
    const reloaded = await import('../workspaceSendKeys')

    expect(await reloaded.unresolvedSendKey('u1', 'A')).toBe(key)
    expect(await reloaded.unresolvedSendKey('u1', 'B')).not.toBe(key)
    expect(await reloaded.unresolvedSendKey('u2', 'A')).not.toBe(key)
  })

  it('forgets the key after a confirmed success, also across a reload', async () => {
    const key = await unresolvedSendKey('u1', 'A')
    await settleSendKey('u1', 'A')

    vi.resetModules()
    const reloaded = await import('../workspaceSendKeys')

    expect(await reloaded.unresolvedSendKey('u1', 'A')).not.toBe(key)
  })

  it('stores a fingerprint, never the payload or the user id', async () => {
    await unresolvedSendKey('user-secret', 'payload-secret')

    const stored = sessionStorage.getItem('workspaceSendKeys') ?? ''
    expect(stored).not.toContain('payload-secret')
    expect(stored).not.toContain('user-secret')
  })

  it('starts over when the stored value is not a key map', async () => {
    sessionStorage.setItem('workspaceSendKeys', '{broken')
    const first = await unresolvedSendKey('u1', 'A')
    expect(await unresolvedSendKey('u1', 'A')).toBe(first)

    sessionStorage.setItem('workspaceSendKeys', JSON.stringify({ x: 1 }))
    expect(await unresolvedSendKey('u1', 'A')).toEqual(expect.any(String))
  })

  it('still replays within the page when sessionStorage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    const key = await unresolvedSendKey('u1', 'A')

    expect(await unresolvedSendKey('u1', 'A')).toBe(key)
    await expect(settleSendKey('u1', 'A')).resolves.toBeUndefined()
    expect(await unresolvedSendKey('u1', 'A')).not.toBe(key)
  })

  it('keeps only the most recent entries', async () => {
    const first = await unresolvedSendKey('u1', 'payload-0')
    await Promise.all(
      Array.from({ length: 25 }, (_, i) => unresolvedSendKey('u1', `payload-${i + 1}`))
    )

    expect(
      Object.keys(JSON.parse(sessionStorage.getItem('workspaceSendKeys') ?? '{}'))
    ).toHaveLength(20)
    expect(await unresolvedSendKey('u1', 'payload-0')).not.toBe(first)
  })
})
