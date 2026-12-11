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

import { describe, expect, it, vi, beforeEach } from 'vitest'

import type { Thought } from '@/types/entity/conversation'

import {
  GATEWAY_SUMMARY_THRESHOLD,
  GatewayChildRow,
  GatewaySummaryRow,
  groupGatewayChildren,
  isGatewaySummary,
} from '../gatewayGrouping'

// Counts the record lines the grouping parses, to prove a second pass parses nothing new
const parseSpy = vi.hoisted(() => ({ calls: 0 }))
vi.mock('@/utils/codeminionCards', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/codeminionCards')>()
  return {
    ...actual,
    parseRecordLine: (line: string) => {
      parseSpy.calls += 1
      return actual.parseRecordLine(line)
    },
  }
})

const GITHUB = 'https://github.com/codemie-ai/codemie-code/info/refs?service=git-upload-pack'

/** An allowed gateway record as the stream delivers it: the request line in the message */
const allowed = (id: string, line = `\`GET ${GITHUB}\``, extra: Partial<Thought> = {}): Thought =>
  ({
    id,
    parent_id: 'setup',
    message: line,
    in_progress: false,
    author_type: 'Tool',
    author_name: 'Gateway ✓',
    metadata: { kind: 'gateway_verified' },
    source: 'gateway',
    children: [],
    ...extra,
  } as Thought)

const denied = (id: string): Thought =>
  allowed(id, `\`GET ${GITHUB} — not on the allow list\``, { author_name: 'Gateway ✗' })

const reads = (n: number, prefix?: string, line?: string): Thought[] =>
  Array.from({ length: n }, (_, i) => allowed(`${prefix ?? 'g'}${i}`, line))

const summaries = (rows: GatewayChildRow[]): GatewaySummaryRow[] => rows.filter(isGatewaySummary)
const rowIds = (rows: GatewayChildRow[]) =>
  rows.map((row) =>
    isGatewaySummary(row)
      ? { key: row.key, count: row.count, denied: row.denied, ids: row.thoughts.map((t) => t.id) }
      : row.id
  )

describe('groupGatewayChildren', () => {
  beforeEach(() => {
    parseSpy.calls = 0
  })

  it('folds six allowed GETs of one host into one summary row', () => {
    const rows = groupGatewayChildren(reads(6), 'setup')

    expect(rows).toHaveLength(1)
    expect(summaries(rows)[0]).toMatchObject({
      key: 'gwsum:setup:github.com',
      host: 'github.com',
      count: 6,
      denied: 0,
    })
  })

  it('does not fold five: the threshold is strictly more than five', () => {
    expect(GATEWAY_SUMMARY_THRESHOLD).toBe(5)
    const rows = groupGatewayChildren(reads(5), 'setup')

    expect(rows).toHaveLength(5)
    expect(rows.some(isGatewaySummary)).toBe(false)
  })

  it.each([
    ['a denied request', denied('x')],
    ['a POST to git-upload-pack', allowed('x', `\`POST ${GITHUB}\``)],
    ['a PUT', allowed('x', `\`PUT ${GITHUB}\``)],
    ['a DELETE', allowed('x', `\`DELETE ${GITHUB}\``)],
    [
      'an approval card',
      allowed('x', 'Approve?', { metadata: { kind: 'codeminion_approval' }, author_name: 'Bash' }),
    ],
    ['an approval outcome frame', allowed('x', 'Allowed', { author_name: 'Approval' })],
    ['a record with an error', allowed('x', `\`GET ${GITHUB}\``, { error: true })],
    ['a path-only URL', allowed('x', '`GET /info/refs`')],
    ['an unparsable message', allowed('x', 'Gateway saw something')],
  ])('keeps %s individual and in order', (_, extra) => {
    const rows = groupGatewayChildren([...reads(6), extra], 'setup')

    const summary = summaries(rows)[0]
    expect(summary.count).toBe(6)
    expect(rows.at(-1)).toBe(extra)
  })

  it('shows the denied requests of a folded host as their own rows and counts them', () => {
    const rows = groupGatewayChildren([...reads(6), denied('d1'), denied('d2')], 'setup')

    expect(summaries(rows)[0]).toMatchObject({ count: 6, denied: 2 })
    expect(rowIds(rows).slice(1)).toEqual(['d1', 'd2'])
  })

  it('places the summary where its first record stood and keeps the other rows in order', () => {
    const before = allowed('before', '`GET https://gitbud.epam.com/a.git/info/refs`')
    const post = allowed('post', `\`POST ${GITHUB}\``)
    const children = [before, ...reads(3), post, ...reads(3, 'h')]

    const rows = groupGatewayChildren(children, 'setup')

    expect(rowIds(rows)).toEqual([
      'before',
      {
        key: 'gwsum:setup:github.com',
        count: 6,
        denied: 0,
        ids: ['g0', 'g1', 'g2', 'h0', 'h1', 'h2'],
      },
      'post',
    ])
  })

  it('separates hosts within one step, and the same host across steps', () => {
    const other = (n: number) => reads(n, 'o', '`GET https://gitbud.epam.com/x.git/info/refs`')
    const rows = groupGatewayChildren([...reads(6), ...other(6)], 'setup')
    expect(summaries(rows).map((s) => s.key)).toEqual([
      'gwsum:setup:github.com',
      'gwsum:setup:gitbud.epam.com',
    ])

    const stepB = groupGatewayChildren(reads(6), 'setup:plugins:x')
    expect(summaries(stepB)[0].key).toBe('gwsum:setup:plugins:x:github.com')
  })

  it('treats the stored form, without metadata.request, as the live form', () => {
    const live = reads(6).map((t) => ({
      ...t,
      metadata: { kind: 'gateway_verified', request: { method: 'GET', url: GITHUB } },
    }))
    const stored = reads(6).map((t) => ({ ...t, metadata: { kind: 'gateway_verified' } }))

    expect(rowIds(groupGatewayChildren(stored, 'setup'))).toEqual(
      rowIds(groupGatewayChildren(live, 'setup'))
    )
  })

  it('parses no record again on a second call with the same records', () => {
    const children = [...reads(6), denied('d1')]
    groupGatewayChildren(children, 'setup')
    const parsedAfterFirst = parseSpy.calls
    expect(parsedAfterFirst).toBeGreaterThan(0)

    groupGatewayChildren(children, 'setup')

    expect(parseSpy.calls).toBe(parsedAfterFirst)
  })

  it('parses only the new record when a live step grows by one', () => {
    const children = reads(600)
    groupGatewayChildren(children, 'setup')
    const parsed = parseSpy.calls

    const grown = [...children, allowed('g600')]
    const rows = groupGatewayChildren(grown, 'setup')

    expect(parseSpy.calls).toBe(parsed + 1)
    expect(summaries(rows)[0]).toMatchObject({ count: 601 })
  })
})
