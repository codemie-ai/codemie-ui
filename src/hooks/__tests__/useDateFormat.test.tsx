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

import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

const loadHook = async () => {
  localStorage.clear()
  vi.resetModules()
  const { useDateFormat } = await import('@/hooks/useDateFormat')
  const pref = await import('@/utils/dateFormatPreference')
  return { useDateFormat, pref }
}

describe('useDateFormat', () => {
  it('returns the current format', async () => {
    const { useDateFormat } = await loadHook()
    const { result } = renderHook(() => useDateFormat())
    expect(result.current.format.id).toBe('mdy-slash')
  })

  it('re-renders when the format changes through setFormat', async () => {
    const { useDateFormat } = await loadHook()
    const { result } = renderHook(() => useDateFormat())
    act(() => {
      result.current.setFormat('dmy-dot')
    })
    expect(result.current.format.id).toBe('dmy-dot')
  })

  it('re-renders when the preference module is updated elsewhere', async () => {
    const { useDateFormat, pref } = await loadHook()
    const { result } = renderHook(() => useDateFormat())
    act(() => {
      pref.setDateFormat('ymd-dash')
    })
    expect(result.current.format.id).toBe('ymd-dash')
  })
})
