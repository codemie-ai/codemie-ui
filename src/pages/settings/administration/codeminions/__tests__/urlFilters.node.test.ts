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

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  buildSessionSnapshotsJumpParams,
  buildTabSwitchParams,
  DEFAULT_PAGE,
  DEFAULT_PER_PAGE,
  getSessionsFilterKey,
  getSnapshotsFilterKey,
  MAX_PER_PAGE,
  MIN_PER_PAGE,
  parseAdminTab,
  parseSessionsUrlFilters,
  parseSnapshotsUrlFilters,
  serializeSessionsUrlFilters,
  serializeSnapshotsUrlFilters,
  VALID_SESSION_STATUSES,
  VALID_SNAPSHOT_STATES,
} from '../urlFilters'

describe('codeminions admin urlFilters', () => {
  it('does not reference sessionStorage anywhere in urlFilters.ts', () => {
    const source = readFileSync(resolve(__dirname, '../urlFilters.ts'), 'utf8')
    expect(source).not.toContain('sessionStorage')
  })

  describe('parseAdminTab', () => {
    it('defaults to sessions when tab param is missing or invalid', () => {
      expect(parseAdminTab(new URLSearchParams())).toBe('sessions')
      expect(parseAdminTab(new URLSearchParams('tab=unknown'))).toBe('sessions')
      expect(parseAdminTab(new URLSearchParams('tab=sessions'))).toBe('sessions')
      expect(parseAdminTab(new URLSearchParams('tab=snapshots'))).toBe('snapshots')
    })
  })

  describe('pagination normalization', () => {
    it('normalizes invalid, negative, and NaN page values to 0', () => {
      expect(parseSessionsUrlFilters(new URLSearchParams()).page).toBe(DEFAULT_PAGE)
      expect(parseSessionsUrlFilters(new URLSearchParams('page=-3')).page).toBe(0)
      expect(parseSessionsUrlFilters(new URLSearchParams('page=NaN')).page).toBe(0)
      expect(parseSessionsUrlFilters(new URLSearchParams('page=abc')).page).toBe(0)
      expect(parseSessionsUrlFilters(new URLSearchParams('page=2.9')).page).toBe(2)
      expect(parseSnapshotsUrlFilters(new URLSearchParams('page=-1')).page).toBe(0)
      expect(parseSnapshotsUrlFilters(new URLSearchParams('page=Infinity')).page).toBe(0)
    })

    it('normalizes invalid per_page to default 20 and clamps valid values to 1..100', () => {
      expect(parseSessionsUrlFilters(new URLSearchParams()).per_page).toBe(DEFAULT_PER_PAGE)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=abc')).per_page).toBe(20)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=NaN')).per_page).toBe(20)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=0')).per_page).toBe(20)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=-10')).per_page).toBe(20)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=1')).per_page).toBe(MIN_PER_PAGE)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=50')).per_page).toBe(50)
      expect(parseSessionsUrlFilters(new URLSearchParams('per_page=500')).per_page).toBe(
        MAX_PER_PAGE
      )
      expect(parseSnapshotsUrlFilters(new URLSearchParams('per_page=999')).per_page).toBe(100)
    })
  })

  describe('Sessions codec', () => {
    it('parses all supported session filters, enforces unassigned/project mutual exclusion, and drops malformed dates', () => {
      const params = new URLSearchParams()
      params.set('page', '3')
      params.set('per_page', '50')
      for (const s of VALID_SESSION_STATUSES) {
        params.append('status', s)
      }
      params.append('status', 'invalid_status')
      params.append('status[]', 'working') // duplicate should be deduplicated
      params.set('revoked', 'true')
      params.set('project', 'proj-alpha')
      params.set('unassigned', 'true')
      params.set('initiator', 'user@example.com')
      params.set('codeminion', 'minion-1')
      params.set('session_id', 'sess-999')
      params.set('started_from', '2026-01-01T00:00:00Z')
      params.set('started_to', '2026-01-31T23:59:59Z')
      // Snapshot-only params must be ignored by Sessions parser
      params.set('state', 'ready')

      const parsed = parseSessionsUrlFilters(params)

      expect(parsed).toEqual({
        page: 3,
        per_page: 50,
        status: [...VALID_SESSION_STATUSES],
        revoked: true,
        unassigned: true,
        initiator: 'user@example.com',
        codeminion: 'minion-1',
        session_id: 'sess-999',
        started_from: '2026-01-01T00:00:00Z',
        started_to: '2026-01-31T23:59:59Z',
      })
      expect(parsed.project).toBeUndefined()
      expect(parsed.status).toHaveLength(9)
    })

    it('drops malformed started_from and started_to date params instead of passing invalid dates (CR-024)', () => {
      const params = new URLSearchParams('started_from=not-a-date&started_to=2026-99-99')
      const parsed = parseSessionsUrlFilters(params)
      expect(parsed.started_from).toBeUndefined()
      expect(parsed.started_to).toBeUndefined()
    })

    it('round-trips sessions filters through serializeSessionsUrlFilters', () => {
      const serialized = serializeSessionsUrlFilters(
        {
          page: 2,
          per_page: 25,
          status: ['working', 'failed'],
          revoked: false,
          project: 'proj-1',
          initiator: 'alice',
          codeminion: 'assistant-7',
          session_id: 'sess-timeout',
          started_from: '2026-05-01',
          started_to: '2026-05-10',
        },
        { includeTab: true }
      )

      expect(serialized.get('tab')).toBe('sessions')
      expect(serialized.get('page')).toBe('2')
      expect(serialized.get('per_page')).toBe('25')
      expect(serialized.getAll('status')).toEqual(['working', 'failed'])
      expect(serialized.get('revoked')).toBe('false')
      expect(parseSessionsUrlFilters(serialized)).toEqual({
        page: 2,
        per_page: 25,
        status: ['working', 'failed'],
        revoked: false,
        project: 'proj-1',
        initiator: 'alice',
        codeminion: 'assistant-7',
        session_id: 'sess-timeout',
        started_from: '2026-05-01',
        started_to: '2026-05-10',
      })
    })

    it('produces a stable filterKey that ignores page and per_page', () => {
      const a = parseSessionsUrlFilters(new URLSearchParams('page=0&per_page=20&status=working'))
      const b = parseSessionsUrlFilters(new URLSearchParams('page=4&per_page=50&status=working'))
      const c = parseSessionsUrlFilters(new URLSearchParams('page=0&per_page=20&status=sleeping'))

      expect(getSessionsFilterKey(a)).toBe(getSessionsFilterKey(b))
      expect(getSessionsFilterKey(a)).not.toBe(getSessionsFilterKey(c))
    })
  })

  describe('Snapshots codec (AC11)', () => {
    it('parses snapshot filters and never includes codeminion', () => {
      const params = new URLSearchParams()
      params.set('page', '1')
      params.set('per_page', '40')
      params.set('project', 'proj-beta')
      params.set('unassigned', 'true')
      params.set('initiator', 'bob')
      params.set('session_id', 'sess-123')
      for (const st of VALID_SNAPSHOT_STATES) {
        params.append('state', st)
      }
      params.append('state', 'bogus_state')
      // Session-only params (including codeminion per AC11) must be ignored
      params.set('codeminion', 'minion-forbidden')
      params.set('status', 'working')
      params.set('revoked', 'true')
      params.set('search', 'abc')

      const parsed = parseSnapshotsUrlFilters(params)

      expect(parsed).toEqual({
        page: 1,
        per_page: 40,
        unassigned: true,
        initiator: 'bob',
        session_id: 'sess-123',
        state: [...VALID_SNAPSHOT_STATES],
      })
      expect(parsed.project).toBeUndefined()
      expect('codeminion' in parsed).toBe(false)
    })

    it('round-trips snapshots filters through serializeSnapshotsUrlFilters without codeminion', () => {
      const serialized = serializeSnapshotsUrlFilters(
        {
          page: 0,
          per_page: 20,
          project: 'proj-beta',
          initiator: 'bob',
          session_id: 'sess-42',
          state: ['ready', 'delete_failed'],
        },
        { includeTab: true }
      )

      expect(serialized.get('tab')).toBe('snapshots')
      expect(serialized.has('codeminion')).toBe(false)
      expect(parseSnapshotsUrlFilters(serialized)).toEqual({
        page: 0,
        per_page: 20,
        project: 'proj-beta',
        initiator: 'bob',
        session_id: 'sess-42',
        state: ['ready', 'delete_failed'],
      })
    })

    it('produces a stable filterKey that ignores page and per_page', () => {
      const a = parseSnapshotsUrlFilters(new URLSearchParams('page=0&state=ready'))
      const b = parseSnapshotsUrlFilters(new URLSearchParams('page=3&per_page=50&state=ready'))
      const c = parseSnapshotsUrlFilters(new URLSearchParams('page=0&state=failed'))

      expect(getSnapshotsFilterKey(a)).toBe(getSnapshotsFilterKey(b))
      expect(getSnapshotsFilterKey(a)).not.toBe(getSnapshotsFilterKey(c))
    })
  })

  describe('tab switching', () => {
    it('drops session-only params (including codeminion) when switching from sessions to snapshots and resets page to 0', () => {
      const current = new URLSearchParams(
        'tab=sessions&page=4&per_page=50&project=proj-a&unassigned=true&initiator=alice&status=working&revoked=true&codeminion=m-1&session_id=foo&started_from=2026-01-01&started_to=2026-01-02'
      )

      const next = buildTabSwitchParams(current, 'snapshots')

      expect(next.get('tab')).toBe('snapshots')
      expect(next.get('page')).toBe('0')
      expect(next.get('per_page')).toBe('50')
      expect(next.has('project')).toBe(false)
      expect(next.get('unassigned')).toBe('true')
      expect(next.get('initiator')).toBe('alice')
      expect(next.has('status')).toBe(false)
      expect(next.has('revoked')).toBe(false)
      expect(next.has('codeminion')).toBe(false)
      expect(next.has('session_id')).toBe(false)
      expect(next.has('started_from')).toBe(false)
      expect(next.has('started_to')).toBe(false)
    })

    it('drops snapshot-only params when switching from snapshots to sessions and resets page to 0', () => {
      const current = new URLSearchParams(
        'tab=snapshots&page=3&per_page=30&project=proj-b&initiator=bob&session_id=sess-1&state=delete_failed'
      )

      const next = buildTabSwitchParams(current, 'sessions')

      expect(next.get('tab')).toBe('sessions')
      expect(next.get('page')).toBe('0')
      expect(next.get('per_page')).toBe('30')
      expect(next.get('project')).toBe('proj-b')
      expect(next.get('initiator')).toBe('bob')
      expect(next.has('session_id')).toBe(false)
      expect(next.has('state')).toBe(false)
    })
  })

  describe('AC4 jump to Snapshots by session_id', () => {
    it('isolates session_id, resets page to 0, and clears incompatible/previous filters', () => {
      const current = new URLSearchParams(
        'tab=sessions&page=5&per_page=50&project=proj-a&unassigned=true&initiator=alice&status=working&revoked=true&codeminion=m-1&search=foo&created_from=2026-01-01&state=failed'
      )

      const jumped = buildSessionSnapshotsJumpParams('sess-target-99', current)

      expect(jumped.get('tab')).toBe('snapshots')
      expect(jumped.get('session_id')).toBe('sess-target-99')
      expect(jumped.get('page')).toBe('0')
      expect(jumped.get('per_page')).toBe('50')
      expect(jumped.has('project')).toBe(false)
      expect(jumped.has('unassigned')).toBe(false)
      expect(jumped.has('initiator')).toBe(false)
      expect(jumped.has('status')).toBe(false)
      expect(jumped.has('revoked')).toBe(false)
      expect(jumped.has('codeminion')).toBe(false)
      expect(jumped.has('search')).toBe(false)
      expect(jumped.has('created_from')).toBe(false)
      expect(jumped.has('state')).toBe(false)
    })
  })
})
