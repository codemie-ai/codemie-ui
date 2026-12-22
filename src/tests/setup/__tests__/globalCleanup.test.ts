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

import { createMemoryRouter } from 'react-router'
import { describe, expect, it, onTestFinished } from 'vitest'

import { countOpenRouters, failOnOpenRouters, forgetSelectorResults } from '../globalCleanup'
import { getJsdomDocument } from '../jsdomInternals'

describe('failOnOpenRouters', () => {
  it('fails while a router is open and passes after dispose()', () => {
    const openBefore = countOpenRouters()
    const router = createMemoryRouter([{ path: '/' }])
    onTestFinished(() => router.dispose())

    expect(() => failOnOpenRouters(openBefore)).toThrow('This test file left 1 router(s) open')

    router.dispose()

    expect(() => failOnOpenRouters(openBefore)).not.toThrow()
  })
})

describe('forgetSelectorResults', () => {
  it('forgets elements found by selectors and still finds new ones', () => {
    document.body.innerHTML = '<p class="found"></p>'
    onTestFinished(() => document.body.replaceChildren())
    expect(document.querySelectorAll('.found')).toHaveLength(1)

    forgetSelectorResults()

    expect(getJsdomDocument()?._nwsapi?.selectResolvers).toEqual({})
    expect(document.querySelectorAll('.found')).toHaveLength(1)
  })
})
