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

import type { Thought } from '@/types/entity/conversation'

import { parseRecordLine } from './codeminionCards'
import { splitGatewayMark } from './codeminionSteps'

/** More summarizable gateway records than this, per host and step, fold into one summary row */
export const GATEWAY_SUMMARY_THRESHOLD = 5

export interface GatewaySummaryRow {
  kind: 'summary'
  key: string
  host: string
  /** Allowed read requests folded into the summary */
  count: number
  /** Denied requests to this host, left as individual rows */
  denied: number
  thoughts: Thought[]
}

export type GatewayChildRow = Thought | GatewaySummaryRow

interface Classification {
  host: string
  mark: string
  /** An allowed, plain read: eligible to fold */
  summarizable: boolean
}

const READ_METHODS = new Set(['GET', 'HEAD'])

/** The host of an absolute http(s) URL; null for a path, an unparsable URL or another scheme */
const hostOf = (url: string): string | null => {
  try {
    const parsed = new URL(url)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host
      ? parsed.host
      : null
  } catch {
    return null
  }
}

const classifyRecord = (thought: Thought): Classification | null => {
  if (thought.source !== 'gateway' || thought.metadata?.kind !== 'gateway_verified') return null
  const mark = splitGatewayMark(thought.author_name ?? '')?.mark
  const request = parseRecordLine(thought.message?.trim() ?? '')
  const host = request ? hostOf(request.url) : null
  if (!mark || !request || !host) return null
  const summarizable =
    mark === '✓' && READ_METHODS.has(request.method) && !thought.error && !thought.children?.length
  return { host, mark, summarizable }
}

// Records never change once stored or streamed, so each is classified once
const classifications = new WeakMap<Thought, Classification | null>()

const classify = (thought: Thought): Classification | null => {
  if (!classifications.has(thought)) classifications.set(thought, classifyRecord(thought))
  return classifications.get(thought) ?? null
}

export const isGatewaySummary = (row: GatewayChildRow): row is GatewaySummaryRow =>
  'kind' in row && row.kind === 'summary'

/**
 * The rows a step's children render as. Allowed plain reads to one host past the threshold fold into
 * one summary row, placed where the first of them stood; denied requests to that host stay individual.
 */
export const groupGatewayChildren = (
  children: readonly Thought[],
  parentId: string
): GatewayChildRow[] => {
  const classified = children.map(classify)
  const counts = new Map<string, number>()
  const denied = new Map<string, number>()
  const folded = new Map<string, Thought[]>()
  classified.forEach((info, index) => {
    if (!info) return
    if (info.mark === '✗') denied.set(info.host, (denied.get(info.host) ?? 0) + 1)
    if (!info.summarizable) return
    counts.set(info.host, (counts.get(info.host) ?? 0) + 1)
    const list = folded.get(info.host) ?? []
    list.push(children[index])
    folded.set(info.host, list)
  })

  const rows: GatewayChildRow[] = []
  const placed = new Set<string>()
  children.forEach((child, index) => {
    const info = classified[index]
    const host = info?.summarizable ? info.host : null
    if (host === null || (counts.get(host) ?? 0) <= GATEWAY_SUMMARY_THRESHOLD) {
      rows.push(child)
      return
    }
    if (placed.has(host)) return
    placed.add(host)
    rows.push({
      kind: 'summary',
      key: `gwsum:${parentId}:${host}`,
      host,
      count: counts.get(host) ?? 0,
      denied: denied.get(host) ?? 0,
      thoughts: folded.get(host) ?? [],
    })
  })
  return rows
}
