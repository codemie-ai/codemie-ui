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

import { commonFolder, findSiblingReferences, isExcludedFromSend } from '../workspaceTree'

const files = ['site/index.html', 'site/theme.css', 'site/app.js'].map((path) => ({ path })) as any

describe('findSiblingReferences', () => {
  it.each([
    ['a quoted CSS import', '<style>@import "theme.css";</style>'],
    ['a single-quoted CSS import', "<style>@import 'theme.css';</style>"],
    ['a CSS import with url()', '<style>@import url("theme.css");</style>'],
    ['a link tag', '<link rel="stylesheet" href="theme.css">'],
  ])('finds a stylesheet pulled in by %s', (_label, html) => {
    expect(findSiblingReferences(html, 'site/index.html', files)).toEqual(['site/theme.css'])
  })

  describe('video poster', () => {
    const withCover = [...files, { path: 'site/cover.webp' }] as any

    it.each([
      ['double-quoted', '<video poster="cover.webp" controls></video>'],
      ['single-quoted', "<video poster='cover.webp' controls></video>"],
      ['unquoted', '<video controls poster=cover.webp></video>'],
      ['dot-relative', '<video poster="./cover.webp"></video>'],
    ])('finds a neighboring cover image in a %s poster', (_label, html) => {
      expect(findSiblingReferences(html, 'site/index.html', withCover)).toEqual(['site/cover.webp'])
    })

    it('ignores external and unknown poster URLs', () => {
      const html =
        '<video poster="https://cdn.example.com/c.webp"></video><video poster="missing.webp"></video>'
      expect(findSiblingReferences(html, 'site/index.html', withCover)).toEqual([])
    })
  })

  it('ignores imports of files that are not in the workspace', () => {
    expect(
      findSiblingReferences('<style>@import "other.css";</style>', 'site/index.html', files)
    ).toEqual([])
  })
})

describe('isExcludedFromSend', () => {
  it.each(['site/.env', 'site/app.js.map', 'site/__MACOSX/x', 'site/bundle.zip', 'site/A.ZIP'])(
    'keeps %s out of a folder send',
    (path) => {
      expect(isExcludedFromSend(path, 'site')).toBe(true)
    }
  )

  it('keeps regular files', () => {
    expect(isExcludedFromSend('site/app.js', 'site')).toBe(false)
  })
})

describe('commonFolder', () => {
  it('is the page folder when every reference is inside it', () => {
    expect(commonFolder(['pages/report.html', 'pages/img/a.png'])).toBe('pages')
  })

  it('widens to the root for a reference outside the page folder', () => {
    expect(commonFolder(['pages/report.html', 'assets/logo.svg'])).toBe('')
  })

  it('widens to the nearest shared ancestor', () => {
    expect(commonFolder(['site/pages/report.html', 'site/assets/logo.svg'])).toBe('site')
  })

  it('is the root for a root-level page and for no paths', () => {
    expect(commonFolder(['report.html', 'cover.webp'])).toBe('')
    expect(commonFolder([])).toBe('')
  })
})
