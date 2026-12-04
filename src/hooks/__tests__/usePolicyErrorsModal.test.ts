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
import { describe, expect, it } from 'vitest'

import { AssistantToolkit } from '@/types/entity/assistant'

import { usePolicyErrorsModal } from '../usePolicyErrorsModal'

const tool = (name: string): AssistantToolkit['tools'][number] => ({
  name,
  label: name,
  settings_config: false,
  tool: undefined,
})

const toolkit = (id: string, tools: string[], isExternal = false): AssistantToolkit => ({
  toolkit: id as never,
  label: id,
  settings_config: false,
  is_external: isExternal,
  tools: tools.map(tool),
})

interface FormValues {
  toolkits: AssistantToolkit[]
  name: string
}

describe('usePolicyErrorsModal', () => {
  it('resolves immediately with the same values when disabled', async () => {
    const { result } = renderHook(() =>
      usePolicyErrorsModal<FormValues>({ internalCatalog: [], enabled: false })
    )
    const values: FormValues = { toolkits: [toolkit('Git', ['clone'])], name: 'A' }

    const resolved = await result.current.resolvePolicyErrors(values)

    expect(resolved).toBe(values)
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('resolves immediately when nothing selected is blocked', async () => {
    const catalog = [toolkit('Git', ['clone'])]
    const { result } = renderHook(() =>
      usePolicyErrorsModal<FormValues>({ internalCatalog: catalog, enabled: true })
    )
    const values: FormValues = { toolkits: [toolkit('Git', ['clone'])], name: 'A' }

    const resolved = await result.current.resolvePolicyErrors(values)

    expect(resolved).toBe(values)
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('opens the modal with blocked items and stays pending until a decision is made', async () => {
    const { result } = renderHook(() =>
      usePolicyErrorsModal<FormValues>({ internalCatalog: [], enabled: true })
    )
    const values: FormValues = { toolkits: [toolkit('Git', ['clone'])], name: 'A' }

    let settled = false
    act(() => {
      result.current.resolvePolicyErrors(values).then(() => {
        settled = true
      })
    })

    expect(result.current.policyErrorsState.isModalVisible).toBe(true)
    expect(result.current.policyErrorsState.blockedItems).toEqual([
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        reason: "Toolkit 'Git' is not approved by platform policy.",
      },
    ])
    expect(settled).toBe(false)
  })

  it('resolves with null and closes the modal on cancel', async () => {
    const { result } = renderHook(() =>
      usePolicyErrorsModal<FormValues>({ internalCatalog: [], enabled: true })
    )
    const values: FormValues = { toolkits: [toolkit('Git', ['clone'])], name: 'A' }

    let pending!: Promise<FormValues | null>
    act(() => {
      pending = result.current.resolvePolicyErrors(values)
    })
    act(() => {
      result.current.handleCancelPolicyErrors()
    })

    expect(await pending).toBeNull()
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('strips the blocked toolkit and resolves with sanitized values on remove-and-save', async () => {
    const { result } = renderHook(() =>
      usePolicyErrorsModal<FormValues>({ internalCatalog: [], enabled: true })
    )
    const external = toolkit('External', ['run'], true)
    const values: FormValues = { toolkits: [toolkit('Git', ['clone']), external], name: 'A' }

    let pending!: Promise<FormValues | null>
    act(() => {
      pending = result.current.resolvePolicyErrors(values)
    })
    act(() => {
      result.current.handleRemoveBlockedAndSave()
    })

    expect(await pending).toEqual({ toolkits: [external], name: 'A' })
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })
})
