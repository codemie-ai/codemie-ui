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

import { getSetupAccessHint, isSetupSeparate } from '../setupAccessHint'

const DENIED = 'Writes are always denied during setup.'

describe('getSetupAccessHint', () => {
  it.each([
    [[], [], 'Setup has no network access: nothing will be cloned and no packages will install.'],
    [['git-1'], [], 'Public packages may need a public host.'],
    [[], ['npm'], 'Private repositories and packages need an integration.'],
    [['git-1'], ['npm'], ''],
  ])('integrations %j, hosts %j', (integrations, hosts, lead) => {
    const hint = getSetupAccessHint(integrations, hosts)
    expect(hint).toContain(DENIED)
    expect(hint.endsWith(DENIED)).toBe(true)
    expect(hint).toBe(lead ? `${lead} ${DENIED}` : DENIED)
  })
})

describe('isSetupSeparate', () => {
  it.each([
    [null, [], false],
    [[], [], true],
    [['git-1'], [], true],
    [null, ['npm'], true],
  ])('integrations %j, hosts %j is %s', (integrations, hosts, expected) => {
    expect(isSetupSeparate(integrations, hosts)).toBe(expected)
  })
})
