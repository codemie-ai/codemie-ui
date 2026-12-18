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

import {
  decodeArtifactId,
  decodeFileName,
  inlineSandboxLinkRegExp,
  isSafeFileId,
  sandboxFileRegExp,
  splitShareToken,
} from '../sandboxFileLink'

const UUID = '3f2b8c1e-9d4a-4e6b-8a7c-1d2e3f4a5b6c'

const encodedId = (name: string, mimeType = 'text/csv', owner = UUID) => {
  const part = (value: string) => `${value.length}~${value}`
  const payload = `${part(mimeType)}${part(owner)}${part(name)}`
  return btoa(String.fromCharCode(...new TextEncoder().encode(payload)))
}

/** Like `encodedId`, but `len` counts code points, as the back end's Python `len()` does */
const codePointId = (parts: string[]) => {
  const payload = parts.map((p) => `${[...p].length}~${p}`).join('')
  return btoa(String.fromCharCode(...new TextEncoder().encode(payload)))
}

describe('sandboxFileRegExp / inlineSandboxLinkRegExp', () => {
  it.each([
    ['space', ' '],
    ['newline', '\n'],
    [')', ')'],
    [']', ']'],
    ['>', '>'],
    ['"', '"'],
    ["'", "'"],
    ['backtick', '`'],
  ])('ends the match at %s', (_, terminator) => {
    const match = `see sandbox:/v1/files/ABC123${terminator}tail`.match(sandboxFileRegExp())
    expect(match).toEqual(['sandbox:/v1/files/ABC123'])
  })

  it('keeps ?share_token= inside the match', () => {
    expect('x sandbox:/v1/files/ABC?share_token=abc y'.match(sandboxFileRegExp())).toEqual([
      'sandbox:/v1/files/ABC?share_token=abc',
    ])
  })

  it('captures the id of an inline link', () => {
    const matches = [
      ...'[a](sandbox:/v1/files/ABC?share_token=x) bare sandbox:/v1/files/NO'.matchAll(
        inlineSandboxLinkRegExp()
      ),
    ]
    expect(matches.map((m) => m[1])).toEqual(['ABC?share_token=x'])
  })

  it('returns a fresh RegExp each call', () => {
    expect(sandboxFileRegExp()).not.toBe(sandboxFileRegExp())
    expect(inlineSandboxLinkRegExp()).not.toBe(inlineSandboxLinkRegExp())
  })
})

describe('splitShareToken', () => {
  it('splits the query off the bare id', () => {
    expect(splitShareToken('A?share_token=x')).toEqual({ bareId: 'A', query: 'share_token=x' })
  })

  it('returns a null query when there is none', () => {
    expect(splitShareToken('')).toEqual({ bareId: '', query: null })
    expect(splitShareToken('A')).toEqual({ bareId: 'A', query: null })
  })
})

describe('isSafeFileId', () => {
  it.each([
    ['a UUID', UUID],
    ['base64', encodedId('report.csv')],
    ['a plain name', 'README'],
    ['an id with a share token', `${UUID}?share_token=abc123`],
  ])('accepts %s', (_, id) => expect(isSafeFileId(id)).toBe(true))

  it.each([
    ['a space', 'my report.pdf'],
    ['all dots', '..'],
    ['a leading slash', '/x'],
    ['a path escape', '../x'],
    ['a non-share query', 'A?x=1'],
    ['two queries', 'A?share_token=a?b'],
  ])('rejects %s', (_, id) => expect(isSafeFileId(id)).toBe(false))
})

describe('decodeFileName', () => {
  it.each([
    ['non-base64', '!!not base64!!'],
    ['empty', ''],
  ])('returns [] for %s', (_, id) => expect(decodeFileName(id)).toEqual([]))

  it('decodes the current format', () => {
    expect(decodeFileName(encodedId('report.csv'))).toEqual(['text/csv', UUID, 'report.csv'])
  })

  it('truncates a legacy id with more than three parts', () => {
    expect(decodeFileName(btoa('a_b_c_d'))).toEqual(['a', 'b', 'c'])
  })

  it('pads a legacy id with fewer than three parts', () => {
    expect(decodeFileName(btoa('a_b'))).toEqual(['a', 'b', ''])
  })

  it('falls back to the legacy split when the walker fails', () => {
    expect(decodeFileName(btoa('8~text/csvowner_x_report.csv'))).toEqual([
      '8~text/csvowner',
      'x',
      'report.csv',
    ])
  })

  it('decodes a legacy three-part id', () => {
    expect(decodeFileName(btoa('part1_part2_part3'))).toEqual(['part1', 'part2', 'part3'])
  })

  it('decodes a multi-byte name in the current format', () => {
    // 5~part18~частина2
    expect(decodeFileName('NX5wYXJ0MTh+0YfQsNGB0YLQuNC90LAy')).toEqual(['part1', 'частина2', ''])
  })

  it('pads a single part with no separators', () => {
    expect(decodeFileName(btoa('singlepart'))).toEqual(['singlepart', '', ''])
  })
})

describe('decodeArtifactId', () => {
  it('decodes a new-format token', () => {
    expect(
      decodeArtifactId(encodedId('artifacts/t1/report.csv', 'text/csv', 'workspace-w1'))
    ).toEqual(['text/csv', 'workspace-w1', 'artifacts/t1/report.csv'])
  })

  it('accepts a name with an emoji', () => {
    expect(decodeArtifactId(codePointId(['text/csv', UUID, '📊 report.csv']))?.[2]).toBe(
      '📊 report.csv'
    )
  })

  it('accepts a legacy three-part token', () => {
    expect(decodeArtifactId(btoa('text/csv_owner1_report.csv'))).toEqual([
      'text/csv',
      'owner1',
      'report.csv',
    ])
  })

  it.each([
    [
      '53fea99f positions',
      'MTN+dGV4dC94bWFnbWVkaWF0YWZsZXMvZGVtbzIvc2FtcGxlZGlyL3NvbWUvdGVzdF9zYW1wbGVkaXIvc2FtcGxlZmlsZXMvY2xvc2VkX3Bvc2l0aW9uc19hbmFseXNpcy54bHN4',
    ],
    [
      'd605145e csv, length off by two',
      'MTN+dGV4dC94LXB5dGhvbjQ2fndvcmtzcGFjZS04NjYyZDRjYi0zNGNlLTRmNzEtYWNmYi01YzhiZDQ4ZTY2YjM3NH5hcnRpZmFjdHMvYjFjMzdiNjMtODQ0YS00ZmY3LWJiYTgtOTMxMDhjOTAxZjhhL2Nsb3NlZF9wb3NpdGlvbnNfYW5hbHlzaXMuY3N2',
    ],
    ['8956ef43 truncated with ...', 'NjV+YXBwbGljYXRpb24vdm5kLm9wZW54bWxmb3JtYXRzLW9mZm...'],
    ['mid-way legacy fallback', btoa('8~text/csvowner_x_report.csv')],
    ['two parts', btoa('8~text/csv6~owner1')],
    ['four parts', btoa('8~text/csv6~owner11~a1~b')],
    ['short final segment', btoa('8~text/csv6~owner120~report.csv')],
    ['legacy with four parts', btoa('text/csv_owner_my_report.csv')],
    // atob tolerates missing padding; Python's b64decode raises, so the back end answers 400
    ['padding stripped', btoa('8~text/csv6~owner110~report.csv').replace(/=+$/, '')],
    // the back end slices at len(str(int('08'))) + 1, one short of the head the UI reads
    ['length with a leading zero', btoa('08~text/csv6~owner110~report.csv')],
  ])('refuses %s', (_, id) => expect(decodeArtifactId(id)).toBeNull())
})

describe('names outside the basic plane (AC6)', () => {
  const id = 'OX5pbWFnZS9wbmcxMH51c2VyQHguY29tMTJ+cmVwb3J0IPCfmIAucG5n'
  const expected = ['image/png', 'user@x.com', 'report 😀.png']

  it('decodes under the strict decoder', () => expect(decodeArtifactId(id)).toEqual(expected))
  it('decodes under the lenient decoder', () => expect(decodeFileName(id)).toEqual(expected))
})
