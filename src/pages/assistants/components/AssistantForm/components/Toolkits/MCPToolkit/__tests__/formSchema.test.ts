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

import { createFormSchema } from '../formSchema'
import { capturedCatalogConfig } from './mcpFixtures'

const validBase = { name: 'test-server', description: 'desc', connectUrl: '' }

const validate = async (configJson: string, isCatalogRef?: boolean) => {
  const schema = createFormSchema({ nameUniqueValidator: () => true, isCatalogRef })
  try {
    await schema.validate({ ...validBase, configJson }, { abortEarly: false })
    return []
  } catch (error: any) {
    return error.errors as string[]
  }
}

const XOR_MESSAGE = 'Configuration must include exactly one of "command" or "url" (not both)'

describe('createFormSchema configJson (custom mode)', () => {
  it('rejects neither command nor url', async () => {
    expect(await validate('{}')).toContain(XOR_MESSAGE)
  })

  it('rejects both a usable command and a usable url', async () => {
    expect(await validate('{"command":"uvx","url":"https://mcp.example.com"}')).toContain(
      XOR_MESSAGE
    )
  })

  it('accepts command only', async () => {
    expect(await validate('{"command":"uvx"}')).toEqual([])
  })

  it('accepts url only', async () => {
    expect(await validate('{"url":"https://mcp.example.com"}')).toEqual([])
  })

  it('accepts a command with a null url', async () => {
    expect(await validate('{"command":"uvx","url":null}')).toEqual([])
  })

  it('accepts the captured catalog config', async () => {
    expect(await validate(JSON.stringify(capturedCatalogConfig))).toEqual([])
  })
})

describe('createFormSchema configJson (catalog reference)', () => {
  it('skips the command/url check', async () => {
    expect(await validate('{}', true)).toEqual([])
    expect(await validate('{"command":"uvx","url":"https://mcp.example.com"}', true)).toEqual([])
  })

  it('skips the streamable-http check', async () => {
    expect(await validate('{"type":"streamable-http"}', true)).toEqual([])
  })

  it('still rejects invalid JSON', async () => {
    expect(await validate('{oops', true)).toContain('Invalid JSON format')
  })
})
