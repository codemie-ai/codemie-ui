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

import { describe, it, expect } from 'vitest'

import { TransformMappingType } from '@/types/workflowEditor/configuration'
import {
  InvalidJsonDraft,
  INVALID_JSON_MESSAGE,
  SCALAR_JSON_MESSAGE,
} from '@/utils/workflowEditor/structuredValue'

import { mappingValidationSchema } from '../transformFormSchemas'

const FIELDS = ['value', 'then_value', 'else_value', 'default'] as const
const base = { output_field: 'out', type: TransformMappingType.CONSTANT, value: 'x' }

describe('mappingValidationSchema structured values', () => {
  it.each(FIELDS)('rejects an invalid JSON marker in %s with the syntax message', async (field) => {
    await expect(
      mappingValidationSchema.validate({ ...base, [field]: new InvalidJsonDraft('{bad') })
    ).rejects.toThrow(INVALID_JSON_MESSAGE)
  })

  it.each(FIELDS)('rejects a scalar marker in %s with the scalar message', async (field) => {
    await expect(
      mappingValidationSchema.validate({ ...base, [field]: new InvalidJsonDraft('42', true) })
    ).rejects.toThrow(SCALAR_JSON_MESSAGE)
  })

  it.each([[[]], [{}], [[{ x: 'first' }]]])('accepts constant value %j', async (value) => {
    await expect(mappingValidationSchema.validate({ ...base, value })).resolves.toBeTruthy()
  })

  it('accepts a saved null default', async () => {
    await expect(
      mappingValidationSchema.validate({
        output_field: 'o',
        type: TransformMappingType.EXTRACT,
        source_path: 'a.b',
        default: null,
      })
    ).resolves.toBeTruthy()
  })

  it('accepts a missing default', async () => {
    await expect(
      mappingValidationSchema.validate({
        output_field: 'o',
        type: TransformMappingType.EXTRACT,
        source_path: 'a.b',
      })
    ).resolves.toBeTruthy()
  })
})
