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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { showResponseReadyNotification } from '../responseReady'

const setEnv = (env: Record<string, unknown> | undefined) => {
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = env
}

describe('showResponseReadyNotification', () => {
  const NotificationMock = vi.fn()

  beforeEach(() => {
    NotificationMock.mockClear()
    vi.stubGlobal('Notification', NotificationMock)
    ;(window as unknown as { Notification: unknown }).Notification = NotificationMock
  })

  afterEach(() => {
    setEnv(undefined)
    vi.unstubAllGlobals()
  })

  it('uses the default product name as the title when no brand is set', () => {
    showResponseReadyNotification()

    expect(NotificationMock).toHaveBeenCalledWith('CodeMie', { body: 'AI response is ready' })
  })

  it('uses the brand product name as the title when a brand is set', () => {
    setEnv({ BRAND: { product: { name: 'Acme AI', shortName: 'Acme' }, assets: {} } })

    showResponseReadyNotification()

    expect(NotificationMock).toHaveBeenCalledWith('Acme AI', { body: 'AI response is ready' })
  })
})
