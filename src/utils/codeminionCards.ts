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

import { UPDATE_COMPONENTS } from '@/a2ui/config'
import type { A2uiDataModel, A2uiEnvelope } from '@/a2ui/types'

const ANSWER_PATH = /^\/answers\/(\d+)$/
/** No card asks this many questions: a larger answer index is ignored, not allocated */
const MAX_QUESTIONS = 50
const SHORT_SHA_LENGTH = 7
const BRANCH_PREFIX = 'refs/heads/'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A scalar as text; anything else (an object, null, undefined) as an empty string */
const asText = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : ''

const answerText = (value: unknown): string =>
  (Array.isArray(value) ? value : [value])
    .filter((pick) => pick !== null && pick !== undefined && pick !== '')
    .map(String)
    .join(', ')

/**
 * The answer text the session's `/answers` takes: the picks of a single question, comma-separated,
 * or one `Header: picks` line per question when there are several.
 */
export const buildCodeMinionAnswer = (
  headers: string[],
  dataModel: A2uiDataModel | null | undefined
): string => {
  const picked = dataModel?.answers
  const answers: unknown[] = Array.isArray(picked) ? picked : []
  if (answers.length <= 1) return answerText(answers[0])
  return answers
    .map((value, index) => {
      const header = headers[index] ?? 'Question ' + (index + 1)
      return `${header}: ${answerText(value)}`
    })
    .join('\n')
}

/** The label of each question of a surface, by the `/answers/<index>` path its input binds */
export const findQuestionHeaders = (
  envelopes: readonly A2uiEnvelope[] | null | undefined,
  surfaceId: string
): string[] => {
  const headers: string[] = []
  envelopes?.forEach((envelope) => {
    const update = envelope[UPDATE_COMPONENTS]
    if (!isRecord(update) || update.surfaceId !== surfaceId) return
    if (!Array.isArray(update.components)) return
    update.components.forEach((component) => {
      if (!isRecord(component) || !isRecord(component.value)) return
      const match = ANSWER_PATH.exec(asText(component.value.path))
      const index = match ? Number(match[1]) : MAX_QUESTIONS
      if (index < MAX_QUESTIONS) headers[index] = asText(component.label)
    })
  })
  return Array.from(headers, (header) => header ?? '')
}

const refLines = (ref: string, sha: unknown): string[] => {
  const name = ref.startsWith(BRANCH_PREFIX) ? ref.slice(BRANCH_PREFIX.length) : ref
  const lines = [ref.startsWith(BRANCH_PREFIX) ? `Branch: ${name}` : `Ref: ${name}`]
  if (sha) lines.push(`Commit: ${asText(sha).slice(0, SHORT_SHA_LENGTH)}`)
  return lines
}

/**
 * The approval scope as the card shows it in place of the raw input: the repository, each branch
 * and its short SHA for a git push, the method and URL for an http write; null when unreadable.
 */
export const formatApprovalScope = (scope: unknown): string | null => {
  if (!isRecord(scope)) return null

  if (scope.binding_kind === 'http_write' || scope.method || scope.url) {
    const url = displayUrl(asText(scope.url))
    return [`Method: ${asText(scope.method)}`, `URL: ${url}`].join('\n')
  }

  const lines: string[] = []
  if (scope.repo) lines.push(`Repository: ${asText(scope.repo)}`)
  if (isRecord(scope.refs)) {
    Object.entries(scope.refs).forEach(([ref, sha]) => lines.push(...refLines(ref, sha)))
  }
  if (Array.isArray(scope.deletes) && scope.deletes.length) {
    lines.push(`Deletes: ${scope.deletes.map(String).join(', ')}`)
  }
  return lines.length ? lines.join('\n') : null
}

/** A git ref as the card names it: a branch by its name, any other ref in full */
const refName = (ref: string): string =>
  ref.startsWith(BRANCH_PREFIX) ? ref.slice(BRANCH_PREFIX.length) : ref

export interface GitPushChanges {
  repo: string
  updates: { ref: string; sha: string; shortSha: string }[]
  deletes: string[]
}

/** A git push approval as its repository, the refs it moves to new commits and those it deletes */
export const gitPushChanges = (scope: unknown): GitPushChanges | null => {
  if (!isRecord(scope) || (!scope.repo && !isRecord(scope.refs))) return null
  const updates = isRecord(scope.refs)
    ? Object.entries(scope.refs).map(([ref, sha]) => ({
        ref: refName(ref),
        sha: asText(sha),
        shortSha: asText(sha).slice(0, SHORT_SHA_LENGTH),
      }))
    : []
  const deletes = Array.isArray(scope.deletes)
    ? scope.deletes.map((ref) => refName(String(ref)))
    : []
  return { repo: asText(scope.repo), updates, deletes }
}

const TRUNCATED_MARK = '… (cut off by the gateway)'
/** What the card says when the gateway saw only part of the body and so sends none */
export const BODY_NOT_SEEN = 'Body not shown: the gateway saw only part of it'

/** True when the gateway saw only part of the request body and sent none of it */
export const isBodyNotSeen = (request: unknown): boolean =>
  isRecord(request) &&
  !!request.body_truncated &&
  !(typeof request.body === 'string' && request.body)

const prettyBody = (body: string): string => {
  try {
    return JSON.stringify(JSON.parse(body), null, 2)
  } catch {
    return body
  }
}

/**
 * An http write approval as an HTTP exchange's text (request line, headers, a blank line, the body)
 * for the gateway's `HttpExchange` view. The body is the gateway's `request.body`: JSON pretty-printed,
 * anything else as it is, marked when the gateway cut it off; with no body (none sent, or the gateway saw
 * only part of it, see `isBodyNotSeen`) or no `request`, the head alone.
 */
export const approvalHttpText = (scope: unknown, request: unknown): string => {
  const scoped = isRecord(scope) ? scope : {}
  const sent = isRecord(request) ? request : {}
  const method = asText(scoped.method ?? sent.method)
  const url = displayUrl(asText(scoped.url ?? sent.url))
  const headers = isRecord(sent.headers)
    ? Object.entries(sent.headers).map(([name, value]) => `${name}: ${String(value)}`)
    : []
  const head = [`${method} ${url}`.trim(), ...headers].join('\n')
  if (typeof sent.body !== 'string' || !sent.body) return head
  const body = prettyBody(sent.body) + (sent.body_truncated ? `\n${TRUNCATED_MARK}` : '')
  return `${head}\n\n${body}`
}

/**
 * A URL as the gateway shows it in a request preview: userinfo dropped, query values dropped with
 * their names kept (`?service=x&y=1` reads `?service&y`)
 */
export const displayUrl = (url: string): string => {
  const [base, query] = url.split(/\?(.*)/s, 2)
  // Up to the authority's last @: a password may itself hold an @
  const noUserinfo = base.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/]*@/i, '$1')
  if (query === undefined) return noUserinfo
  const names = query
    .split('&')
    .map((param) => param.split('=')[0])
    .filter(Boolean)
  return names.length ? `${noUserinfo}?${names.join('&')}` : noUserinfo
}

export interface GatewayRecordRequest {
  method: string
  url: string
  reason?: string
}

const UPPERCASE_WORD = /^[A-Z]+$/
const REASON_SEPARATOR = ' — '

/** A record message's request line (`` `METHOD URL — reason` ``, backticks and reason optional) */
export const parseRecordLine = (line: string): GatewayRecordRequest | null => {
  const start = line.startsWith('`') ? 1 : 0
  const end = line.length > start && line.endsWith('`') ? line.length - 1 : line.length
  const text = line.slice(start, end)
  const space = text.indexOf(' ')
  if (space <= 0) return null
  const method = text.slice(0, space)
  if (!UPPERCASE_WORD.test(method)) return null
  const rest = text.slice(space + 1)
  const separator = rest.indexOf(REASON_SEPARATOR)
  const url = separator === -1 ? rest : rest.slice(0, separator)
  if (!url || url.split('').some((char) => char.trim() === '')) return null
  if (separator === -1) return { method, url }
  const reason = rest.slice(separator + REASON_SEPARATOR.length)
  return reason ? { method, url, reason } : null
}

/**
 * The request a gateway record stands for: the gateway's own `metadata.request` when it sends one,
 * else the request line of the record's message (`` `METHOD URL — reason` ``)
 */
export const gatewayRecordRequest = (thought: {
  message?: string
  metadata?: Record<string, unknown>
}): GatewayRecordRequest | null => {
  const sent = thought.metadata?.request
  if (isRecord(sent) && typeof sent.method === 'string' && typeof sent.url === 'string')
    return { method: sent.method, url: sent.url }
  const line = thought.message?.trim()
  return line ? parseRecordLine(line) : null
}
