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

import { afterEach, describe, expect, it } from 'vitest'

import { SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'

import { getAuthMethodOptions, getSharePointAuthLabel } from '../IndexTypeSharePoint'

const setEnv = (env: Record<string, unknown> | undefined) => {
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = env
}

const codemieOption = () =>
  getAuthMethodOptions().find((o) => o.value === SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE)!

describe('IndexTypeSharePoint brand labels', () => {
  afterEach(() => setEnv(undefined))

  it('uses the default name when no brand is set', () => {
    expect(codemieOption().label).toBe('Sign in with Microsoft (CodeMie Project)')
    expect(codemieOption().tooltip).toContain('via the CodeMie Azure app')
    expect(getSharePointAuthLabel(SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE)).toBe(
      'Sign in with Microsoft (CodeMie Project)'
    )
  })

  it('uses the brand name in label and description when a brand is set', () => {
    setEnv({ BRAND: { product: { name: 'Acme', shortName: 'AC' }, assets: {} } })
    expect(codemieOption().label).toBe('Sign in with Microsoft (Acme Project)')
    expect(codemieOption().tooltip).toContain('via the Acme Azure app')
    expect(getSharePointAuthLabel(SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE)).toBe(
      'Sign in with Microsoft (Acme Project)'
    )
  })
})
