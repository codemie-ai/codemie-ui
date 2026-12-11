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

import { act, renderHook, waitFor } from '@testing-library/react'
import { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { UnsavedChangesProvider } from '@/hooks/useUnsavedChangesWarning'
import { adminModelsStore } from '@/store/adminModels'
import { appInfoStore } from '@/store/appInfo'
import { AdminModel } from '@/types/entity/adminModel'
import toaster from '@/utils/toaster'

import { useModelsSettingsDraft } from '../useModelsSettingsDraft'

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const base = (name: string, status: AdminModel['status']): AdminModel => ({
  modelType: 'chat',
  base_name: name,
  label: name,
  enabled: true,
  status,
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <UnsavedChangesProvider>{children}</UnsavedChangesProvider>
)

const defaultResponse = {
  saved_base_name: 'c',
  effective_base_name: 'c',
  source: 'admin',
  temporary_fallback: false,
  updated_by_id: null,
  updated_by_name: null,
  updated_at: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  adminModelsStore.models = [base('a', 'deprecated'), base('b', 'enabled'), base('c', 'enabled')]
  adminModelsStore.indexModels = vi.fn(async () => adminModelsStore.models)
  adminModelsStore.fetchGlobalDefault = vi.fn(async () => ({ ...defaultResponse }))
  appInfoStore.invalidateProjectLLMModels = vi.fn()
})

describe('useModelsSettingsDraft.reloadCatalog', () => {
  it('shows the new catalog while keeping other drafts and the default', async () => {
    const { result, rerender } = renderHook(() => useModelsSettingsDraft(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.changeStatuses([base('b', 'enabled')], 'disabled'))
    expect(result.current.changedModelNames.has('b')).toBe(true)

    adminModelsStore.indexModels = vi.fn(async () => {
      adminModelsStore.models = [base('a', 'retired'), base('b', 'enabled'), base('c', 'enabled')]
      return adminModelsStore.models
    })
    await act(async () => {
      await result.current.reloadCatalog()
    })

    // Unit tests mock useSnapshot without reactivity, so re-render by hand.
    rerender()
    expect(result.current.models.find((m) => m.base_name === 'a')?.status).toBe('retired')
    expect(result.current.models.find((m) => m.base_name === 'b')?.status).toBe('disabled')
    expect([...result.current.changedModelNames]).toEqual(['b'])
    expect(result.current.defaultModel).toBe('c')
    expect(appInfoStore.invalidateProjectLLMModels).toHaveBeenCalled()
  })

  it('takes server statuses for rows that were not edited', async () => {
    const { result, rerender } = renderHook(() => useModelsSettingsDraft(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.changeStatuses([base('b', 'enabled')], 'disabled'))

    // Another admin deprecates c while this page is open.
    adminModelsStore.indexModels = vi.fn(async () => {
      adminModelsStore.models = [
        base('a', 'retired'),
        base('b', 'enabled'),
        base('c', 'deprecated'),
      ]
      return adminModelsStore.models
    })
    await act(async () => {
      await result.current.reloadCatalog()
    })

    rerender()
    expect(result.current.models.find((m) => m.base_name === 'c')?.status).toBe('deprecated')
    expect(result.current.models.find((m) => m.base_name === 'b')?.status).toBe('disabled')
    expect([...result.current.changedModelNames]).toEqual(['b'])

    act(() => result.current.discardChanges())
    rerender()
    expect(result.current.models.find((m) => m.base_name === 'b')?.status).toBe('enabled')
    expect(result.current.models.find((m) => m.base_name === 'c')?.status).toBe('deprecated')
    expect(result.current.hasChanges).toBe(false)
  })

  it('resolves without throwing when the reload fails', async () => {
    const { result } = renderHook(() => useModelsSettingsDraft(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    adminModelsStore.indexModels = vi.fn().mockRejectedValue(new Error('boom'))

    await expect(result.current.reloadCatalog()).resolves.toBeUndefined()
    expect(spy).toHaveBeenCalled()
    expect(toaster.error).toHaveBeenCalledOnce()
    spy.mockRestore()
  })

  it('keeps an edit made while the reload is in flight', async () => {
    const { result, rerender } = renderHook(() => useModelsSettingsDraft(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))

    let finishReload: (models: AdminModel[]) => void = () => undefined
    adminModelsStore.indexModels = vi.fn(
      () =>
        new Promise<AdminModel[]>((resolve) => {
          finishReload = resolve
        })
    )
    let reload: Promise<void> = Promise.resolve()
    act(() => {
      reload = result.current.reloadCatalog()
    })
    act(() => result.current.changeStatuses([base('b', 'enabled')], 'disabled'))

    await act(async () => {
      adminModelsStore.models = [base('a', 'retired'), base('b', 'enabled'), base('c', 'enabled')]
      finishReload(adminModelsStore.models)
      await reload
    })

    rerender()
    expect(result.current.models.find((m) => m.base_name === 'a')?.status).toBe('retired')
    expect(result.current.models.find((m) => m.base_name === 'b')?.status).toBe('disabled')
    expect([...result.current.changedModelNames]).toEqual(['b'])
  })
})
