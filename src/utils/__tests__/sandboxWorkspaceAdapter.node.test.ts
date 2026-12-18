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
  parseWorkspaceRefusal,
  toWorkspaceView,
  workspaceCapabilities,
} from '../sandboxWorkspaceAdapter'

describe('toWorkspaceView', () => {
  it('marks a sandbox-sourced list as sandbox-backed and keeps its order', () => {
    const raw = [
      { path: 'b.txt', mime_type: 'text/plain', size: 1 },
      { path: 'a.txt', mime_type: 'text/plain', size: 2 },
    ]
    expect(toWorkspaceView(raw, 'sandbox')).toEqual({
      sandboxBacked: true,
      files: [
        { path: 'b.txt', syncState: 'synced' },
        { path: 'a.txt', syncState: 'synced' },
      ],
    })
  })

  it('is not sandbox-backed when the source is chat, absent or unknown', () => {
    const raw = [{ path: 'a.txt' }]
    expect(toWorkspaceView(raw, 'chat').sandboxBacked).toBe(false)
    expect(toWorkspaceView(raw, undefined).sandboxBacked).toBe(false)
    expect(toWorkspaceView(raw, 'elsewhere' as 'chat').sandboxBacked).toBe(false)
  })

  it('gives an empty view for an envelope object, which is not the list contract', () => {
    const raw = { sandbox_backed: true, files: [{ path: 'a.txt' }] }
    expect(toWorkspaceView(raw, 'sandbox')).toEqual({ sandboxBacked: false, files: [] })
  })

  it('maps sync_state to the view, reading an unknown value as synced', () => {
    const raw = [
      { path: 'put.txt', sync_state: 'pending_put' },
      { path: 'delete.txt', sync_state: 'pending_delete' },
      { path: 'refused.txt', sync_state: 'refused', reason: 'sync_limit', limit_bytes: 500 },
      { path: 'other.txt', sync_state: 'something_new' },
      { path: 'none.txt' },
    ]
    expect(toWorkspaceView(raw, 'sandbox').files).toEqual([
      { path: 'put.txt', syncState: 'pending_put' },
      { path: 'delete.txt', syncState: 'pending_delete' },
      { path: 'refused.txt', syncState: 'refused', reason: 'sync_limit', limitBytes: 500 },
      { path: 'other.txt', syncState: 'synced' },
      { path: 'none.txt', syncState: 'synced' },
    ])
  })

  it('keeps the version and checksum of each record for the open preview', () => {
    const raw = [{ path: 'a.txt', version: 3, checksum: 'abc' }]
    expect(toWorkspaceView(raw, 'sandbox').files).toEqual([
      { path: 'a.txt', version: 3, checksum: 'abc', syncState: 'synced' },
    ])
  })

  it('returns an empty chat view for an unrecognised response', () => {
    expect(toWorkspaceView(null, 'sandbox')).toEqual({ sandboxBacked: false, files: [] })
    expect(toWorkspaceView('oops', 'sandbox')).toEqual({ sandboxBacked: false, files: [] })
  })
})

describe('workspaceCapabilities', () => {
  it('never allows edit', () => {
    expect(
      workspaceCapabilities({ sandboxBacked: true, files: [{ path: 'a', syncState: 'synced' }] })
        .canEdit
    ).toBe(false)
    expect(workspaceCapabilities({ sandboxBacked: false, files: [] }).canEdit).toBe(false)
  })

  it('offers no upload for a non-sandbox workspace', () => {
    expect(
      workspaceCapabilities({
        sandboxBacked: false,
        files: [{ path: 'a', syncState: 'synced' }],
      })
    ).toEqual({ canUpload: false, canEdit: false })
  })

  it('offers upload even when a sandbox-backed workspace is empty', () => {
    expect(workspaceCapabilities({ sandboxBacked: true, files: [] })).toEqual({
      canUpload: true,
      canEdit: false,
    })
  })

  it('offers upload for a sandbox-backed workspace with files', () => {
    expect(
      workspaceCapabilities({
        sandboxBacked: true,
        files: [{ path: 'a', syncState: 'pending_put' }],
      })
    ).toEqual({ canUpload: true, canEdit: false })
  })
})

describe('parseWorkspaceRefusal', () => {
  const oldRuntimeDetails = { reason: 'unsupported', refusal: 'old_runtime' }

  it('reads an old_runtime refusal at each of the three nesting paths of a 422', () => {
    expect(parseWorkspaceRefusal({ status: 422, details: oldRuntimeDetails })).toEqual({
      kind: 'old_runtime',
    })
    expect(parseWorkspaceRefusal({ status: 422, error: { details: oldRuntimeDetails } })).toEqual({
      kind: 'old_runtime',
    })
    expect(
      parseWorkspaceRefusal({ status: 422, parsedError: { details: oldRuntimeDetails } })
    ).toEqual({ kind: 'old_runtime' })
  })

  it('reads a size_limit refusal from limit_bytes', () => {
    expect(
      parseWorkspaceRefusal({
        status: 422,
        parsedError: { details: { reason: 'size_limit', limit_bytes: 104857600 } },
      })
    ).toEqual({ kind: 'size_limit', limit: 104857600 })
  })

  it('reads a sync_limit refusal with its limit and file', () => {
    expect(
      parseWorkspaceRefusal({
        status: 422,
        details: { reason: 'sync_limit', limit_bytes: 500, file_path: 'big.bin' },
      })
    ).toEqual({ kind: 'sync_limit', limit: 500, file: 'big.bin' })
  })

  it('returns null for a top-level refusal field, which is not the contract', () => {
    expect(parseWorkspaceRefusal({ status: 422, refusal: 'old_runtime' })).toBeNull()
    expect(
      parseWorkspaceRefusal({ parsedError: { refusal: 'size_limit', limit_bytes: 5 } })
    ).toBeNull()
  })

  it('returns null for a status other than 422', () => {
    expect(parseWorkspaceRefusal({ status: 409, details: oldRuntimeDetails })).toBeNull()
    expect(
      parseWorkspaceRefusal({
        status: 413,
        details: { reason: 'sync_limit', limit_bytes: 5, file_path: 'a' },
      })
    ).toBeNull()
  })

  it('returns null for a refusal missing limit_bytes or file_path where required', () => {
    expect(parseWorkspaceRefusal({ status: 422, details: { reason: 'size_limit' } })).toBeNull()
    expect(
      parseWorkspaceRefusal({ status: 422, details: { reason: 'sync_limit', limit_bytes: 5 } })
    ).toBeNull()
  })

  it('returns null for errors that are not workspace refusals', () => {
    expect(parseWorkspaceRefusal(new Error('network down'))).toBeNull()
    expect(parseWorkspaceRefusal({ status: 422, parsedError: { message: 'boom' } })).toBeNull()
    expect(parseWorkspaceRefusal(null)).toBeNull()
    expect(parseWorkspaceRefusal(undefined)).toBeNull()
  })
})
