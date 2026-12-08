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

import { autoGitProvider, gitProviderFromUrl, gitProviderLabel } from '../gitProvider'

describe('gitProviderFromUrl', () => {
  it.each([
    ['https://github.com/org/app.git', 'github'],
    ['https://GitHub.example.com/x', 'github'],
    ['https://gitlab.com/grp/app.git', 'gitlab'],
    ['https://gitbud.epam.com/grp/app.git', 'gitlab'],
    ['', 'gitlab'],
    [undefined, 'gitlab'],
  ])('reads %s as %s', (url, provider) => {
    expect(gitProviderFromUrl(url)).toBe(provider)
  })
})

describe('autoGitProvider', () => {
  it('follows the URL while the provider is the one it picked', () => {
    expect(
      autoGitProvider({ url: 'https://github.com/x', provider: 'gitlab', picked: 'gitlab' })
    ).toBe('github')
  })

  it('picks from the URL when there is no provider yet', () => {
    expect(autoGitProvider({ url: 'https://github.com/x', provider: undefined })).toBe('github')
  })

  it('keeps a provider the user chose or the integration saved', () => {
    expect(
      autoGitProvider({ url: 'https://github.com/x', provider: 'gitlab', picked: undefined })
    ).toBe(null)
    expect(
      autoGitProvider({ url: 'https://github.com/x', provider: 'gitlab', picked: 'github' })
    ).toBe(null)
  })

  it('changes nothing when the URL agrees', () => {
    expect(
      autoGitProvider({ url: 'https://gitlab.com/x', provider: 'gitlab', picked: 'gitlab' })
    ).toBe(null)
  })
})

describe('gitProviderLabel', () => {
  it('names the saved provider, else the one the URL implies', () => {
    expect(
      gitProviderLabel([
        { key: 'url', value: 'https://gitlab.com/x' },
        { key: 'provider', value: 'github' },
      ])
    ).toBe('GitHub')
    expect(gitProviderLabel([{ key: 'url', value: 'https://github.com/x' }])).toBe('GitHub')
    expect(gitProviderLabel([{ key: 'url', value: 'https://gitbud.epam.com/x' }])).toBe('GitLab')
  })
})
