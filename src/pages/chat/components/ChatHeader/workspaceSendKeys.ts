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

// Keys of sends whose outcome is unknown. They outlive the dialog and, through sessionStorage, a page
// reload in the same tab, so retrying the same send replays it; a send of another payload in between
// does not discard them. Entries are keyed by a SHA-256 fingerprint of the signed-in user and the
// request body, so no payload text is stored and a key never crosses accounts or payloads.
const STORAGE_KEY = 'workspaceSendKeys'
const MAX_ENTRIES = 20

// Used when sessionStorage is unavailable (blocked, full, disabled): retries still work until reload.
let memoryKeys: Record<string, string> = {}

const isKeyMap = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((entry) => typeof entry === 'string')

const readKeys = (): Record<string, string> => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw === null) return memoryKeys
    const parsed: unknown = JSON.parse(raw)
    return isKeyMap(parsed) ? parsed : {}
  } catch {
    return memoryKeys
  }
}

const writeKeys = (keys: Record<string, string>) => {
  memoryKeys = keys
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(keys))
  } catch {
    // memoryKeys keeps the entries for this page load
  }
}

const fingerprintOf = async (userId: string, body: string): Promise<string> => {
  const bytes = new TextEncoder().encode(JSON.stringify([userId, body]))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const unresolvedSendKey = async (userId: string, body: string): Promise<string> => {
  const fingerprint = await fingerprintOf(userId, body)
  const keys = readKeys()
  const existing = keys[fingerprint]
  if (existing) return existing

  const key = crypto.randomUUID()
  const kept = Object.entries(keys).slice(-(MAX_ENTRIES - 1))
  writeKeys({ ...Object.fromEntries(kept), [fingerprint]: key })
  return key
}

export const settleSendKey = async (userId: string, body: string): Promise<void> => {
  const fingerprint = await fingerprintOf(userId, body)
  const { [fingerprint]: _settled, ...rest } = readKeys()
  writeKeys(rest)
}

export const clearUnresolvedSendKeys = () => {
  memoryKeys = {}
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // nothing stored
  }
}
