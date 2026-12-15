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

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'
import { dataSourceStore } from '@/store/dataSources'
import { OAuthStatus } from '@/types/entity/dataSource'

import { useSharePointOAuth } from '../useSharePointOAuth'

vi.mock('@/store/dataSources', () => ({
  dataSourceStore: {
    initiateSharePointDeviceCode: vi.fn(),
    pollSharePointDeviceCode: vi.fn(),
    initiateSharePointOAuth: vi.fn(),
    getSharePointOAuthStatus: vi.fn(),
  },
}))

const store = vi.mocked(dataSourceStore)

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

// A sign-in result that arrives after the sign-in was reset (the Read-only switch was toggled)
// belongs to the old access mode and must not be stored.
describe('useSharePointOAuth: result arriving after a reset', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const startDeviceCodeSignIn = async () => {
    const setValue = vi.fn()
    store.initiateSharePointDeviceCode.mockResolvedValue({
      user_code: 'ABCD',
      verification_uri: 'https://example.test/device',
      device_code: 'device-1',
      interval: 1,
      message: '',
    } as never)
    const poll = deferred<never>()
    store.pollSharePointDeviceCode.mockReturnValue(poll.promise)

    const { result } = renderHook(() =>
      useSharePointOAuth({
        setValue,
        initialAuthType: SHAREPOINT_AUTH_TYPES.INTEGRATION,
        authType: SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM,
        readOnly: false,
      })
    )
    await act(async () => {
      await result.current.handleSignIn('client', 'tenant')
    })
    // Fire the first poll; its request stays in flight.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(store.pollSharePointDeviceCode).toHaveBeenCalledTimes(1)
    return { result, setValue, poll }
  }

  it('drops a successful device-code result', async () => {
    const { result, setValue, poll } = await startDeviceCodeSignIn()

    act(() => result.current.resetSignIn())
    setValue.mockClear()
    await act(async () => {
      poll.resolve({ status: 'success', access_token: 'old-scope-token', username: 'u' } as never)
      await Promise.resolve()
    })

    expect(setValue).not.toHaveBeenCalled()
    expect(result.current.oauthStatus).toBe(OAuthStatus.IDLE)
    expect(result.current.oauthUsername).toBe('')
  })

  it('drops a failed device-code poll', async () => {
    const { result, poll } = await startDeviceCodeSignIn()

    act(() => result.current.resetSignIn())
    await act(async () => {
      poll.reject(new Error('network'))
      await Promise.resolve()
    })

    expect(result.current.oauthStatus).toBe(OAuthStatus.IDLE)
    expect(result.current.oauthError).toBe('')
  })

  it('drops a successful popup sign-in result', async () => {
    const setValue = vi.fn()
    store.initiateSharePointOAuth.mockResolvedValue({ auth_url: 'https://x.test', state: 's1' } as never)
    const status = deferred<never>()
    store.getSharePointOAuthStatus.mockReturnValue(status.promise)
    vi.spyOn(window, 'open').mockReturnValue({ closed: false, close: vi.fn() } as never)

    const { result } = renderHook(() =>
      useSharePointOAuth({
        setValue,
        initialAuthType: SHAREPOINT_AUTH_TYPES.INTEGRATION,
        authType: SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE,
        readOnly: false,
      })
    )
    await act(async () => {
      await result.current.handleSignIn()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(store.getSharePointOAuthStatus).toHaveBeenCalledTimes(1)

    act(() => result.current.resetSignIn())
    setValue.mockClear()
    await act(async () => {
      status.resolve({ status: 'success', access_token: 'old-scope-token', username: 'u' } as never)
      await Promise.resolve()
    })

    expect(setValue).not.toHaveBeenCalled()
    expect(result.current.oauthStatus).toBe(OAuthStatus.IDLE)
  })
})
