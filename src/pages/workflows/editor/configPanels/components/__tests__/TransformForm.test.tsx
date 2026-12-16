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

import { render, act } from '@testing-library/react'
import { createRef } from 'react'
import { describe, it, expect, vi } from 'vitest'

import { TransformMappingType } from '@/types/workflowEditor/configuration'
import { InvalidJsonDraft } from '@/utils/workflowEditor/structuredValue'

import TransformForm, { TransformFormRef } from '../TransformForm'

let capturedChange: ((v: any) => void) | undefined

vi.mock('../MappingBuilder', () => ({
  default: ({ onChange }: any) => {
    capturedChange = onChange
    return null
  },
}))

const original = [{ x: 'first' }, { x: 'second' }]

const setup = (mapping: any) => {
  const ref = createRef<TransformFormRef>()
  render(<TransformForm ref={ref} stateId="s1" transformConfig={{ mappings: [mapping] } as any} />)
  return ref
}

describe('TransformForm structured values', () => {
  it('returns an untouched array-of-objects value deep-equal after validate', async () => {
    const ref = setup({ output_field: 'o', type: TransformMappingType.CONSTANT, value: original })
    let ok = false
    await act(async () => {
      ok = await ref.current!.validate()
    })
    expect(ok).toBe(true)
    expect(ref.current!.getValues().mappings[0].value).toEqual(original)
  })

  it('fails validate and getValues when a mapping holds an invalid JSON marker', async () => {
    const ref = setup({ output_field: 'o', type: TransformMappingType.CONSTANT, value: original })
    const bad = {
      output_field: 'o',
      type: TransformMappingType.CONSTANT,
      value: new InvalidJsonDraft('{bad'),
    }
    await act(async () => capturedChange!([bad]))
    let ok = true
    await act(async () => {
      ok = await ref.current!.validate()
    })
    expect(ok).toBe(false)
    expect(() => ref.current!.getValues()).toThrow()
  })

  it.each([
    ['array', []],
    ['object', {}],
  ])('accepts an empty %s constant value through the resolver', async (_name, value) => {
    const ref = setup({ output_field: 'o', type: TransformMappingType.CONSTANT, value })
    let ok = false
    await act(async () => {
      ok = await ref.current!.validate()
    })
    expect(ok).toBe(true)
  })
})
