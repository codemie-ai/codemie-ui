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

import type { SessionStatus, SnapshotRowState } from '@/types/entity/codeminionAdmin'

export type CodeMinionsAdminTab = 'sessions' | 'snapshots'

export const DEFAULT_ADMIN_TAB: CodeMinionsAdminTab = 'sessions'
export const DEFAULT_PAGE = 0
export const DEFAULT_PER_PAGE = 20
export const MIN_PER_PAGE = 1
export const MAX_PER_PAGE = 100

export const VALID_SESSION_STATUSES: readonly SessionStatus[] = [
  'starting',
  'working',
  'falling_asleep',
  'sleeping',
  'waking',
  'recovering',
  'stopping',
  'stopped',
  'failed',
] as const

export const VALID_SNAPSHOT_STATES: readonly SnapshotRowState[] = [
  'taking',
  'pending',
  'ready',
  'failed',
  'uncertain',
  'delete_failed',
  'deleted',
] as const

const SESSION_STATUS_SET = new Set<string>(VALID_SESSION_STATUSES)
const SNAPSHOT_STATE_SET = new Set<string>(VALID_SNAPSHOT_STATES)

export interface SessionsUrlFilterState {
  page: number
  per_page: number
  status: SessionStatus[]
  revoked?: boolean
  project?: string
  unassigned?: boolean
  initiator?: string
  codeminion?: string
  session_id?: string
  started_from?: string
  started_to?: string
}

export interface SnapshotsUrlFilterState {
  page: number
  per_page: number
  project?: string
  unassigned?: boolean
  initiator?: string
  session_id?: string
  state: SnapshotRowState[]
}

export interface SerializeUrlFilterOptions {
  includeTab?: boolean
}

const readTrimmedString = (params: URLSearchParams, key: string): string | undefined => {
  const raw = params.get(key)
  if (raw === null) return undefined
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

const readValidDateString = (params: URLSearchParams, key: string): string | undefined => {
  const raw = readTrimmedString(params, key)
  if (raw === undefined) return undefined
  return Number.isFinite(Date.parse(raw)) ? raw : undefined
}

const isValidDateString = (value?: string): value is string =>
  typeof value === 'string' && value.trim().length > 0 && Number.isFinite(Date.parse(value.trim()))

const readOptionalBoolean = (params: URLSearchParams, key: string): boolean | undefined => {
  const raw = params.get(key)
  if (raw === 'true') return true
  if (raw === 'false') return false
  return undefined
}

const readMultiEnum = <T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: ReadonlySet<string>
): T[] => {
  const rawValues = [...params.getAll(key), ...params.getAll(`${key}[]`)]
  const result: T[] = []
  const seen = new Set<string>()

  for (const entry of rawValues) {
    for (const part of entry.split(',')) {
      const value = part.trim()
      if (allowed.has(value) && !seen.has(value)) {
        seen.add(value)
        result.push(value as T)
      }
    }
  }

  return result
}

export const normalizePage = (raw: string | number | null | undefined): number => {
  if (raw === null || raw === undefined || raw === '') return DEFAULT_PAGE
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_PAGE
  return Math.floor(parsed)
}

export const normalizePerPage = (raw: string | number | null | undefined): number => {
  if (raw === null || raw === undefined || raw === '') return DEFAULT_PER_PAGE
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_PER_PAGE
  return Math.min(MAX_PER_PAGE, Math.max(MIN_PER_PAGE, Math.floor(parsed)))
}

export const parseAdminTab = (params: URLSearchParams): CodeMinionsAdminTab => {
  return params.get('tab') === 'snapshots' ? 'snapshots' : DEFAULT_ADMIN_TAB
}

export const parseSessionsUrlFilters = (params: URLSearchParams): SessionsUrlFilterState => {
  const state: SessionsUrlFilterState = {
    page: normalizePage(params.get('page')),
    per_page: normalizePerPage(params.get('per_page')),
    status: readMultiEnum<SessionStatus>(params, 'status', SESSION_STATUS_SET),
  }

  const revoked = readOptionalBoolean(params, 'revoked')
  if (revoked !== undefined) state.revoked = revoked

  const unassigned = readOptionalBoolean(params, 'unassigned')
  if (unassigned === true) {
    state.unassigned = true
  } else {
    const project = readTrimmedString(params, 'project')
    if (project !== undefined) state.project = project
  }

  const initiator = readTrimmedString(params, 'initiator')
  if (initiator !== undefined) state.initiator = initiator

  const codeminion = readTrimmedString(params, 'codeminion')
  if (codeminion !== undefined) state.codeminion = codeminion

  const sessionId = readTrimmedString(params, 'session_id')
  if (sessionId !== undefined) state.session_id = sessionId

  const startedFrom = readValidDateString(params, 'started_from')
  if (startedFrom !== undefined) state.started_from = startedFrom

  const startedTo = readValidDateString(params, 'started_to')
  if (startedTo !== undefined) state.started_to = startedTo

  return state
}

const appendUniqueEnumParams = (
  params: URLSearchParams,
  key: string,
  values: readonly string[] | undefined,
  allowed: ReadonlySet<string>
): void => {
  if (!values) return
  const seen = new Set<string>()
  for (const value of values) {
    if (allowed.has(value) && !seen.has(value)) {
      seen.add(value)
      params.append(key, value)
    }
  }
}

const setTrimmedParam = (params: URLSearchParams, key: string, value?: string): void => {
  const trimmed = value?.trim()
  if (trimmed) {
    params.set(key, trimmed)
  }
}

const setProjectOrUnassignedParam = (
  params: URLSearchParams,
  unassigned?: boolean,
  project?: string
): void => {
  if (unassigned === true) {
    params.set('unassigned', 'true')
  } else {
    setTrimmedParam(params, 'project', project)
  }
}

export const serializeSessionsUrlFilters = (
  state: Partial<SessionsUrlFilterState>,
  options: SerializeUrlFilterOptions = {}
): URLSearchParams => {
  const params = new URLSearchParams()

  if (options.includeTab) {
    params.set('tab', 'sessions')
  }

  params.set('page', String(normalizePage(state.page)))
  params.set('per_page', String(normalizePerPage(state.per_page)))

  appendUniqueEnumParams(params, 'status', state.status, SESSION_STATUS_SET)

  if (state.revoked !== undefined) {
    params.set('revoked', String(state.revoked))
  }

  setProjectOrUnassignedParam(params, state.unassigned, state.project)
  setTrimmedParam(params, 'initiator', state.initiator)
  setTrimmedParam(params, 'codeminion', state.codeminion)
  setTrimmedParam(params, 'session_id', state.session_id)

  if (isValidDateString(state.started_from)) {
    params.set('started_from', state.started_from.trim())
  }

  if (isValidDateString(state.started_to)) {
    params.set('started_to', state.started_to.trim())
  }

  return params
}

export const parseSnapshotsUrlFilters = (params: URLSearchParams): SnapshotsUrlFilterState => {
  const state: SnapshotsUrlFilterState = {
    page: normalizePage(params.get('page')),
    per_page: normalizePerPage(params.get('per_page')),
    state: readMultiEnum<SnapshotRowState>(params, 'state', SNAPSHOT_STATE_SET),
  }

  const unassigned = readOptionalBoolean(params, 'unassigned')
  if (unassigned === true) {
    state.unassigned = true
  } else {
    const project = readTrimmedString(params, 'project')
    if (project !== undefined) state.project = project
  }

  const initiator = readTrimmedString(params, 'initiator')
  if (initiator !== undefined) state.initiator = initiator

  const sessionId = readTrimmedString(params, 'session_id')
  if (sessionId !== undefined) state.session_id = sessionId

  return state
}

export const serializeSnapshotsUrlFilters = (
  state: Partial<SnapshotsUrlFilterState>,
  options: SerializeUrlFilterOptions = {}
): URLSearchParams => {
  const params = new URLSearchParams()

  if (options.includeTab) {
    params.set('tab', 'snapshots')
  }

  params.set('page', String(normalizePage(state.page)))
  params.set('per_page', String(normalizePerPage(state.per_page)))

  if (state.unassigned === true) {
    params.set('unassigned', 'true')
  } else if (state.project?.trim()) {
    params.set('project', state.project.trim())
  }

  if (state.initiator?.trim()) {
    params.set('initiator', state.initiator.trim())
  }

  if (state.session_id?.trim()) {
    params.set('session_id', state.session_id.trim())
  }

  if (state.state) {
    const seen = new Set<string>()
    for (const st of state.state) {
      if (SNAPSHOT_STATE_SET.has(st) && !seen.has(st)) {
        seen.add(st)
        params.append('state', st)
      }
    }
  }

  return params
}

export const buildTabSwitchParams = (
  currentParams: URLSearchParams,
  nextTab: CodeMinionsAdminTab
): URLSearchParams => {
  const isUnassigned = readOptionalBoolean(currentParams, 'unassigned') === true
  const shared = {
    page: DEFAULT_PAGE,
    per_page: normalizePerPage(currentParams.get('per_page')),
    project: isUnassigned ? undefined : readTrimmedString(currentParams, 'project'),
    unassigned: isUnassigned ? true : undefined,
    initiator: readTrimmedString(currentParams, 'initiator'),
  }

  if (nextTab === 'snapshots') {
    return serializeSnapshotsUrlFilters(shared, { includeTab: true })
  }

  return serializeSessionsUrlFilters(shared, { includeTab: true })
}

export const buildSessionSnapshotsJumpParams = (
  sessionId: string,
  currentParams?: URLSearchParams
): URLSearchParams => {
  return serializeSnapshotsUrlFilters(
    {
      page: DEFAULT_PAGE,
      per_page: normalizePerPage(currentParams?.get('per_page')),
      session_id: sessionId,
    },
    { includeTab: true }
  )
}

export const getSessionsFilterKey = (state: SessionsUrlFilterState): string => {
  return JSON.stringify({
    status: [...state.status].sort((a, b) => a.localeCompare(b)),
    revoked: state.revoked ?? null,
    project: state.project ?? null,
    unassigned: state.unassigned ?? false,
    initiator: state.initiator ?? null,
    codeminion: state.codeminion ?? null,
    session_id: state.session_id ?? null,
    started_from: state.started_from ?? null,
    started_to: state.started_to ?? null,
  })
}

export const getSnapshotsFilterKey = (state: SnapshotsUrlFilterState): string => {
  return JSON.stringify({
    project: state.project ?? null,
    unassigned: state.unassigned ?? false,
    initiator: state.initiator ?? null,
    session_id: state.session_id ?? null,
    state: [...state.state].sort((a, b) => a.localeCompare(b)),
  })
}
