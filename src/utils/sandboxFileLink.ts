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

/**
 * The `sandbox:/v1/files/<id>` link format: pattern, share-token split, shape check and the two
 * id decoders. A leaf module — it imports nothing from `components/markdown`, so the markdown
 * renderer, the grant map and the file store can all share it without an import cycle.
 *
 * Which one to call: ids that come from model or message text (chip, disarm check, generated-files
 * list) go through `isSafeFileId` and the strict `decodeArtifactId`. Ids the product stored itself
 * (uploads, editor mentions, icons, download) go through the lenient `decodeFileName`. Every path
 * that carries a share token parses it with `splitShareToken` and `isSafeFileId`.
 */

export const FILES_PATH = '/v1/files/'
export const SANDBOX_FILE_PREFIX = `sandbox:${FILES_PATH}`

// Same terminators as the back end's SANDBOX_FILE_RE (`sandbox_links.py`): whitespace and
// `) ] > " '` and backtick. `?` is not one, so a `?share_token=` query stays inside the match.
const TOKEN = '[^\\s)\\]>"\'`]+'

// Factories, not constants: a shared `/g` RegExp keeps `lastIndex` between `.test()` calls
export const sandboxFileRegExp = (): RegExp => new RegExp(`${SANDBOX_FILE_PREFIX}${TOKEN}`, 'g')

/** Anchored on `](`; capture group 1 is the id with its optional share-token query */
export const inlineSandboxLinkRegExp = (): RegExp =>
  new RegExp(`\\]\\(${SANDBOX_FILE_PREFIX}(${TOKEN})`, 'g')

// The id is concatenated into an authenticated URL (`v1/files/${id}` at store/files.ts), so it is
// a trust boundary, not a path: anything outside the shape the back end emits is rejected rather
// than repaired. That shape is base64 (`artifact_storage.py:67`), so the alphabet must include
// `+`, `/` and `=`. The bare token still excludes `\`, `?`, `#`, `%` and control characters —
// EPMCDME-12556. The only query permitted after it is a single `share_token=<alnum>` grant.
const SAFE_FILE_ID_PATTERN = /^[A-Za-z0-9+/=._~-]+$/

// `/` is legal base64 and so can no longer be refused wholesale; traversal and absolute paths,
// which base64 never produces, are refused explicitly so widening the alphabet cannot reopen
// EPMCDME-12556.
const PATH_ESCAPE_PATTERN = /(?:^\/)|(?:\.\.\/)/

// The only query the seam lets through to the authenticated download URL. Alphabet of the back
// end's generate_share_token.
const SHARE_TOKEN_QUERY = /^share_token=[A-Za-z0-9]+$/

// No leading zero: the back end reads `08~` as a 1-digit head and slices one character short
const SEGMENT_HEAD = /^(0|[1-9]\d*)~/

/** The id split at its first `?`: `query` is what follows it, or `null` when there is none */
export const splitShareToken = (id: string): { bareId: string; query: string | null } => {
  const queryAt = id.indexOf('?')
  if (queryAt === -1) return { bareId: id, query: null }
  return { bareId: id.slice(0, queryAt), query: id.slice(queryAt + 1) }
}

/** Shape check for an id (bare, or with a share-token query) before it reaches a download URL */
export const isSafeFileId = (id: string): boolean => {
  const { bareId, query } = splitShareToken(id)
  if (query !== null && !SHARE_TOKEN_QUERY.test(query)) return false
  if (!SAFE_FILE_ID_PATTERN.test(bareId) || /^\.+$/.test(bareId)) return false
  return !PATH_ESCAPE_PATTERN.test(bareId)
}

/**
 * Reads a decoded id the way the back end's `StringSerializer.deserialize` does: `<len>~<value>`
 * segments, `len` counting code points (Python `len()`). `null` when it is not a clean run of them.
 */
const walkSegments = (data: string): string[] | null => {
  const parts: string[] = []
  let rest = Array.from(data)
  while (rest.length > 0) {
    const head = SEGMENT_HEAD.exec(rest.join(''))
    if (!head) return null
    const length = Number(head[1])
    rest = rest.slice(head[0].length)
    if (rest.length < length) return null
    parts.push(rest.slice(0, length).join(''))
    rest = rest.slice(length)
  }
  return parts
}

const decodeBase64 = (id: string, fatal: boolean): string =>
  new TextDecoder('utf-8', { fatal }).decode(
    Uint8Array.from(atob(id), (char) => char.charCodeAt(0))
  )

/**
 * Strict: `[mimeType, owner, name]` decoded out of a bare file id, or `null` for anything the back
 * end's deserializer would not read as exactly those three parts. A model-invented token must not
 * decode to a plausible name the back end then refuses with a 400.
 */
export const decodeArtifactId = (bareId: string): [string, string, string] | null => {
  // `atob` tolerates missing `=` padding; Python's b64decode refuses it, so the download would 400
  if (bareId.length % 4 !== 0) return null

  let data: string
  try {
    data = decodeBase64(bareId, true)
  } catch {
    return null
  }

  const parts = SEGMENT_HEAD.test(data) ? walkSegments(data) : data.split('_')
  return parts?.length === 3 ? (parts as [string, string, string]) : null
}

/**
 * Lenient: never throws. `[]` when the id is not base64, otherwise always exactly
 * `[mimeType, owner, name]` — a missing part is `''`, parts past the third are dropped. Falls back
 * to the legacy `_` format when there is no segment head or the walker cannot read the id.
 */
export const decodeFileName = (id: string): string[] => {
  if (!id) return []

  let data: string
  try {
    data = decodeBase64(id, false)
  } catch {
    return []
  }

  const parts = (SEGMENT_HEAD.test(data) && walkSegments(data)) || data.split('_')
  return [...parts, '', ''].slice(0, 3)
}
