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

import { describe, it, expect, afterEach, vi } from 'vitest'

import { DATE_FORMAT_KEY } from '@/constants'
import { DEFAULT_DATE_FORMAT_ID } from '@/constants/dateFormats'

type Module = typeof import('@/utils/dateFormatPreference')

const load = async (stored?: string): Promise<Module> => {
  localStorage.clear()
  if (stored !== undefined) localStorage.setItem(DATE_FORMAT_KEY, stored)
  vi.resetModules()
  return import('@/utils/dateFormatPreference')
}

describe('dateFormatPreference', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('falls back to the default when nothing is stored', async () => {
    const mod = await load()
    expect(mod.getDateFormat().id).toBe(DEFAULT_DATE_FORMAT_ID)
  })

  it.each([['unknown-id'], ['{"junk":true}'], ['']])(
    'falls back to the default for stored value %j',
    async (stored) => {
      const mod = await load(stored)
      expect(mod.getDateFormat().id).toBe(DEFAULT_DATE_FORMAT_ID)
    }
  )

  it('falls back to the default when getItem throws', async () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.resetModules()
    const mod = await import('@/utils/dateFormatPreference')
    expect(mod.getDateFormat().id).toBe(DEFAULT_DATE_FORMAT_ID)
  })

  it('reads a valid stored id', async () => {
    const mod = await load('dmy-dot')
    expect(mod.getDateFormat().id).toBe('dmy-dot')
  })

  it('persists a valid id and returns true', async () => {
    const mod = await load()
    expect(mod.setDateFormat('ymd-dash')).toBe(true)
    expect(mod.getDateFormat().id).toBe('ymd-dash')
    expect(localStorage.getItem(DATE_FORMAT_KEY)).toBe('ymd-dash')
  })

  it('returns false when setItem throws but keeps the in-memory value', async () => {
    const mod = await load()
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(mod.setDateFormat('dmy-slash')).toBe(false)
    expect(mod.getDateFormat().id).toBe('dmy-slash')
  })

  it('ignores an unknown id and returns false', async () => {
    const mod = await load('dmy-dot')
    const cb = vi.fn()
    mod.subscribeDateFormat(cb)
    expect(mod.setDateFormat('nope')).toBe(false)
    expect(mod.getDateFormat().id).toBe('dmy-dot')
    expect(cb).not.toHaveBeenCalled()
  })

  it('notifies subscribers and stops after unsubscribe', async () => {
    const mod = await load()
    const cb = vi.fn()
    const unsubscribe = mod.subscribeDateFormat(cb)
    mod.setDateFormat('dmy-slash')
    expect(cb).toHaveBeenCalledTimes(1)
    unsubscribe()
    mod.setDateFormat('dmy-dot')
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('never re-reads storage after load', async () => {
    const mod = await load('dmy-dot')
    const getItem = vi.spyOn(localStorage, 'getItem')
    localStorage.setItem(DATE_FORMAT_KEY, 'ymd-dash')
    mod.getDateFormat()
    mod.getDateFormat()
    expect(getItem).not.toHaveBeenCalled()
    expect(mod.getDateFormat().id).toBe('dmy-dot')
  })
})
