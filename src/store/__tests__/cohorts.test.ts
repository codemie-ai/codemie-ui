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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cohortsStore } from '@/store/cohorts'
import toaster from '@/utils/toaster'

vi.mock('@/store/appInfo', () => ({
  mapLlmModel: (m: any) => ({
    value: m.base_name,
    label: m.label,
    cliOnly: m.forbidden_for_web,
  }),
  mapLlmRouter: (r: any) => ({
    value: r.base_name,
    label: r.label,
    tiers: r.tiers,
    classifierModel: r.classifier_model,
    cliOnly: r.forbidden_for_web,
  }),
}))

vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }))

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()
const mockPatch = vi.fn()
const mockDelete = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

const reply = (data: unknown) => ({ json: () => Promise.resolve(data) })

const cohortRow = (id: string, status: string) => ({
  id,
  name: id,
  type: 'custom',
  attributes: {},
  member_count: 1,
  models: null,
  status,
  failure_reason: null,
})

const deferred = <T>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('cohortsStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.creatingIds.clear()
    // Every field the load actions write, back to its initial value.
    Object.assign(cohortsStore, {
      list: [],
      listTotal: 0,
      orphaned: [],
      listLoading: true,
      listError: null,
      users: [],
      usersTotal: 0,
      usersInCohortTotal: 0,
      usersLoading: true,
      usersError: null,
      members: [],
      membersTotal: 0,
      membersError: null,
      membersLoaded: null,
      catalog: [],
      catalogLoading: true,
      catalogError: null,
      detail: { id: null, cohort: null, loading: false, error: null },
    })
  })

  it('seeds creatingIds from list rows with status Creating', async () => {
    mockGet.mockResolvedValue(
      reply({
        items: [cohortRow('a', 'Creating'), cohortRow('b', 'Ready')],
        total: 2,
        page: 0,
        per_page: 25,
        orphaned: [{ id: 'o', attribute: 'country', value: 'X', models: ['m'] }],
      })
    )
    await cohortsStore.loadCohorts({ page: 0, per_page: 25 })
    expect(cohortsStore.list).toHaveLength(2)
    expect(cohortsStore.listTotal).toBe(2)
    expect(cohortsStore.orphaned).toHaveLength(1)
    expect(cohortsStore.creatingIds.has('a')).toBe(true)
    expect(cohortsStore.creatingIds.has('b')).toBe(false)
  })

  it('adds the 202 id to creatingIds on createCohort', async () => {
    mockPost.mockResolvedValue(
      reply({ id: 'new1', name: 'n', status: 'Creating', failure_reason: null, member_count: 0 })
    )
    const body = { name: 'n', filters: {}, exceptions: [], chosen_ids: ['u1'] }
    const res = await cohortsStore.createCohort(body)
    expect(res.id).toBe('new1')
    expect(cohortsStore.creatingIds.has('new1')).toBe(true)
    expect(mockPost).toHaveBeenCalledWith('v1/admin/cohorts', body, expect.anything())
  })

  it('ignores a stale loadEnrichmentUsers response', async () => {
    const first = deferred<any>()
    mockGet
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(reply({ items: [{ email: 'new' }], total: 1, page: 0, per_page: 25 }))
    const p1 = cohortsStore.loadEnrichmentUsers({ q: 'a' })
    const p2 = cohortsStore.loadEnrichmentUsers({ q: 'ab' })
    await p2
    first.resolve(reply({ items: [{ email: 'old' }], total: 9, page: 0, per_page: 25 }))
    await p1
    expect(cohortsStore.users.map((u: any) => u.email)).toEqual(['new'])
    expect(cohortsStore.usersTotal).toBe(1)
  })

  it('keeps how many of the matching users are members, 0 when the response has no such count', async () => {
    mockGet.mockResolvedValueOnce(
      reply({ items: [], total: 40, in_cohort_total: 12, page: 0, per_page: 20 })
    )
    await cohortsStore.loadEnrichmentUsers({ cohort_id: 'c1' })
    expect(cohortsStore.usersInCohortTotal).toBe(12)

    mockGet.mockResolvedValueOnce(reply({ items: [], total: 40, page: 0, per_page: 20 }))
    await cohortsStore.loadEnrichmentUsers({})
    expect(cohortsStore.usersInCohortTotal).toBe(0)
  })

  describe('updateCohort', () => {
    const body = { filters: {}, exceptions: ['a@x.com'], chosen_ids: [] }
    const openCohort = async (id: string) => {
      mockGet.mockResolvedValueOnce(reply(cohortRow(id, 'Ready')))
      await cohortsStore.loadCohortDetail(id)
      cohortsStore.membersLoaded = { cohortId: id, query: '{}' }
    }

    it('sends the changes, confirms them and drops what is cached for that cohort', async () => {
      await openCohort('c1')
      mockPatch.mockResolvedValue(
        reply({ id: 'c1', name: 'Team', status: 'Ready', failure_reason: null, member_count: 3 })
      )

      await cohortsStore.updateCohort('c1', body)

      expect(mockPatch).toHaveBeenCalledWith('v1/admin/cohorts/c1', body, {
        skipErrorHandling: true,
      })
      expect(toaster.success).toHaveBeenCalledWith('Cohort "Team" was updated')
      expect(cohortsStore.detail).toMatchObject({ id: null, cohort: null })
      expect(cohortsStore.membersLoaded).toBeNull()
    })

    it('keeps what is cached for another cohort', async () => {
      await openCohort('c2')
      mockPatch.mockResolvedValue(reply({ id: 'c1', name: 'Team', status: 'Ready' }))

      await cohortsStore.updateCohort('c1', body)

      expect(cohortsStore.detail.cohort?.id).toBe('c2')
      expect(cohortsStore.membersLoaded?.cohortId).toBe('c2')
    })

    it('passes a refusal to the caller without a success toast', async () => {
      await openCohort('c1')
      mockPatch.mockRejectedValue(new Error('Name taken'))

      await expect(cohortsStore.updateCohort('c1', body)).rejects.toThrow('Name taken')

      expect(toaster.success).not.toHaveBeenCalled()
      expect(cohortsStore.detail.cohort?.id).toBe('c1')
    })
  })

  it('sets errors and skips global handling on failed loads', async () => {
    mockGet.mockRejectedValue(new Error('boom'))
    await cohortsStore.loadCohorts({})
    await cohortsStore.loadEnrichmentUsers({})
    await cohortsStore.loadMembers('c1', {})
    expect(cohortsStore.listError).toBeTruthy()
    expect(cohortsStore.usersError).toBeTruthy()
    expect(cohortsStore.membersError).toBeTruthy()
    mockGet.mock.calls.forEach((call) => {
      expect(call[1]).toMatchObject({ skipErrorHandling: true })
    })
  })

  it('records catalogError when loadModelCatalog fails and loads the catalog otherwise', async () => {
    mockGet.mockRejectedValueOnce(new Error('nope'))
    await cohortsStore.loadModelCatalog()
    expect(cohortsStore.catalogError).toBeTruthy()

    mockGet.mockResolvedValueOnce(reply([{ base_name: 'gpt', label: 'GPT' }]))
    await cohortsStore.loadModelCatalog()
    expect(cohortsStore.catalogError).toBeNull()
    expect(cohortsStore.catalog).toEqual([{ value: 'gpt', label: 'GPT', forbiddenForWeb: false }])
    // include_all: the allowlist also applies to LLM proxy clients, so CLI-only models count.
    expect(mockGet).toHaveBeenLastCalledWith('v1/llm_models', {
      params: { include_all: true, apply_cohort_limit: false },
      skipErrorHandling: true,
    })
  })

  it('keeps the backend message from an API Response rejection on every load', async () => {
    mockGet.mockRejectedValue(
      Object.assign(new Response(null, { status: 403 }), {
        parsedError: { message: 'Not allowed here' },
      })
    )
    await cohortsStore.loadCohorts({})
    await cohortsStore.loadEnrichmentUsers({})
    await cohortsStore.loadMembers('c1', {})
    await cohortsStore.loadModelCatalog()
    expect(cohortsStore.listError).toBe('Not allowed here')
    expect(cohortsStore.usersError).toBe('Not allowed here')
    expect(cohortsStore.membersError).toBe('Not allowed here')
    expect(cohortsStore.catalogError).toBe('Not allowed here')
  })

  it('lists both router kinds as CLI only or not', async () => {
    const tiers = (low: string, high: string) => ({
      simple: { model: low },
      medium: { model: low },
      complex: { model: high },
      reasoning: { model: high },
    })
    mockGet.mockResolvedValueOnce(
      reply([
        { base_name: 'claude', label: 'Claude' },
        {
          base_name: 'auto',
          label: 'Auto',
          is_router: true,
          router_type: 'litellm_auto',
          forbidden_for_web: true,
          tiers: tiers('haiku', 'claude'),
          classifier_model: 'gpt',
        },
        {
          base_name: 'sy',
          label: 'Switchyard',
          is_router: true,
          router_type: 'switchyard',
          tiers: tiers('haiku', 'claude'),
        },
        { base_name: 'bare', label: 'Bare', is_router: true, router_type: 'litellm_auto' },
      ])
    )
    await cohortsStore.loadModelCatalog()
    expect(
      cohortsStore.catalog.map((m) => [m.value, !!m.isRouter, !!m.cliOnly, m.forbiddenForWeb])
    ).toEqual([
      ['claude', false, false, false],
      ['auto', true, true, true],
      ['sy', true, false, false],
      ['bare', true, false, false],
    ])
  })

  it('marks a model hidden from web chat as CLI only, but not an image model, which stays off the web', async () => {
    mockGet.mockResolvedValueOnce(
      reply([
        { base_name: 'cli', forbidden_for_web: true },
        { base_name: 'image', forbidden_for_web: true, supports_image_generation: true },
      ])
    )
    await cohortsStore.loadModelCatalog()
    expect(cohortsStore.catalog.map((m) => [m.value, m.cliOnly, m.forbiddenForWeb])).toEqual([
      ['cli', true, true],
      ['image', false, true],
    ])
  })

  it('marks the catalog loading until its newest load settles', async () => {
    let resolveFirst: (value: unknown) => void = () => {}
    mockGet.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )
    const first = cohortsStore.loadModelCatalog()
    expect(cohortsStore.catalogLoading).toBe(true)

    mockGet.mockResolvedValueOnce(reply([{ base_name: 'gpt', label: 'GPT' }]))
    await cohortsStore.loadModelCatalog()
    expect(cohortsStore.catalogLoading).toBe(false)

    resolveFirst(reply([{ base_name: 'old', label: 'Old' }]))
    await first
    expect(cohortsStore.catalog).toEqual([{ value: 'gpt', label: 'GPT', forbiddenForWeb: false }])
    expect(cohortsStore.catalogLoading).toBe(false)
  })

  it('keeps a loaded catalog usable while it refreshes', async () => {
    mockGet.mockResolvedValueOnce(reply([{ base_name: 'gpt', label: 'GPT' }]))
    await cohortsStore.loadModelCatalog()
    const pending = deferred<unknown>()
    mockGet.mockReturnValueOnce(pending.promise)

    const refresh = cohortsStore.loadModelCatalog()

    expect(cohortsStore.catalogLoading).toBe(false)
    pending.resolve(reply([{ base_name: 'claude', label: 'Claude' }]))
    await refresh
    expect(cohortsStore.catalog.map((m) => m.value)).toEqual(['claude'])
  })

  it('returns no values when the enrichment-values response has none', async () => {
    mockGet.mockResolvedValueOnce(reply({ attribute: 'country' }))
    expect(await cohortsStore.getEnrichmentValues('country', '')).toEqual([])
  })

  it('loads the routed cohort into detail, clearing the old error while a retry runs', async () => {
    mockGet.mockRejectedValueOnce(new Error('down'))
    await cohortsStore.loadCohortDetail('c1')
    expect(cohortsStore.detail).toMatchObject({ id: 'c1', cohort: null, loading: false })
    expect(cohortsStore.detail.error).toBeTruthy()

    const pending = deferred<unknown>()
    mockGet.mockReturnValueOnce(pending.promise)
    const retry = cohortsStore.loadCohortDetail('c1')
    expect(cohortsStore.detail).toMatchObject({ loading: true, error: null })
    pending.resolve(reply(cohortRow('c1', 'Ready')))
    await retry
    expect(cohortsStore.detail).toMatchObject({ loading: false, error: null })
    expect(cohortsStore.detail.cohort?.id).toBe('c1')
  })

  it("never shows one cohort's detail under another, and keeps only the newest load", async () => {
    mockGet.mockResolvedValueOnce(reply(cohortRow('c1', 'Ready')))
    await cohortsStore.loadCohortDetail('c1')

    const slow = deferred<unknown>()
    mockGet.mockReturnValueOnce(slow.promise)
    const old = cohortsStore.loadCohortDetail('c2')
    expect(cohortsStore.detail).toMatchObject({ id: 'c2', cohort: null, loading: true })

    mockGet.mockResolvedValueOnce(reply(cohortRow('c3', 'Ready')))
    await cohortsStore.loadCohortDetail('c3')
    slow.resolve(reply(cohortRow('c2', 'Ready')))
    await old
    expect(cohortsStore.detail).toMatchObject({ id: 'c3', loading: false })
    expect(cohortsStore.detail.cohort?.id).toBe('c3')
  })

  it('shows saved and cleared models on the open cohort only', async () => {
    mockGet.mockResolvedValueOnce(reply(cohortRow('c1', 'Ready')))
    await cohortsStore.loadCohortDetail('c1')
    mockPut.mockResolvedValue(reply({ id: 'c1', models: ['gpt'], default_model: 'gpt' }))
    mockDelete.mockResolvedValue({})

    await cohortsStore.setCohortModels('c1', ['gpt', 'retired'], 'gpt')
    expect(cohortsStore.detail.cohort).toMatchObject({ models: ['gpt'], default_model: 'gpt' })
    await cohortsStore.setCohortModels('other', ['claude'], 'claude')
    expect(cohortsStore.detail.cohort?.models).toEqual(['gpt'])
    await cohortsStore.clearCohortModels('c1')
    expect(cohortsStore.detail.cohort).toMatchObject({ models: null, default_model: null })
  })

  it('does not bring cleared models back from a load that started before the clear', async () => {
    mockGet.mockResolvedValueOnce(reply({ ...cohortRow('c1', 'Ready'), models: ['gpt'] }))
    await cohortsStore.loadCohortDetail('c1')
    const slow = deferred<unknown>()
    mockGet.mockReturnValueOnce(slow.promise)
    const reload = cohortsStore.loadCohortDetail('c1')
    mockDelete.mockResolvedValue({})

    await cohortsStore.clearCohortModels('c1')
    slow.resolve(reply({ ...cohortRow('c1', 'Ready'), models: ['gpt'] }))
    await reload

    expect(cohortsStore.detail).toMatchObject({ loading: false, error: null })
    expect(cohortsStore.detail.cohort?.models).toBeNull()
  })

  it('watches a Creating cohort opened directly', async () => {
    mockGet.mockResolvedValueOnce(reply(cohortRow('c9', 'Creating')))
    await cohortsStore.loadCohortDetail('c9')
    expect(cohortsStore.creatingIds.has('c9')).toBe(true)
    mockGet.mockResolvedValueOnce(reply(cohortRow('c8', 'Ready')))
    await cohortsStore.loadCohortDetail('c8')
    expect(cohortsStore.creatingIds.has('c8')).toBe(false)
  })

  it('shows a settled cohort everywhere, and an older Creating response cannot undo it', async () => {
    cohortsStore.list = [cohortRow('c1', 'Creating'), cohortRow('c2', 'Creating')] as any
    cohortsStore.membersLoaded = { cohortId: 'c1', query: '{}' }
    cohortsStore.creatingIds.add('c1')
    const slow = deferred<unknown>()
    mockGet.mockReturnValueOnce(slow.promise)
    const load = cohortsStore.loadCohortDetail('c1')

    cohortsStore.settleCohort(cohortRow('c1', 'Ready') as any)
    slow.resolve(reply(cohortRow('c1', 'Creating')))
    await load

    expect(cohortsStore.list.map((row) => row.status)).toEqual(['Ready', 'Creating'])
    expect(cohortsStore.detail).toMatchObject({ loading: false, cohort: { status: 'Ready' } })
    expect(cohortsStore.membersLoaded).toBeNull()
    expect(cohortsStore.creatingIds.has('c1')).toBe(false)
  })

  it('passes array params through for repeated-key serialization', async () => {
    mockGet.mockResolvedValue(reply({ items: [], total: 0, page: 0, per_page: 25, orphaned: [] }))
    await cohortsStore.loadCohorts({ type: ['custom'], country: ['A', 'B'], page: 1 })
    const opts = mockGet.mock.calls[0][1]
    expect(mockGet.mock.calls[0][0]).toBe('v1/admin/cohorts')
    expect(opts.params).toMatchObject({ type: ['custom'], country: ['A', 'B'], page: 1 })
    expect(opts.queryParamArrayHandling).not.toBe('compact')
  })

  it('getEnrichmentValues returns values', async () => {
    mockGet.mockResolvedValueOnce(reply({ attribute: 'country', values: ['A'] }))
    expect(await cohortsStore.getEnrichmentValues('country', 'a')).toEqual(['A'])
  })

  it('models and delete endpoints', async () => {
    mockPut.mockResolvedValue(reply({ id: 'c1', models: ['m'], default_model: 'm' }))
    mockDelete.mockResolvedValue({})
    await cohortsStore.setCohortModels('c1', ['m'], 'm')
    expect(mockPut).toHaveBeenCalledWith(
      'v1/admin/cohorts/c1/models',
      { models: ['m'], default_model: 'm' },
      expect.anything()
    )
    await cohortsStore.clearCohortModels('c1')
    expect(mockDelete.mock.calls[0][0]).toBe('v1/admin/cohorts/c1/models')
    await cohortsStore.deleteCohort({ id: 'c1', name: 'Team' })
    expect(mockDelete.mock.calls[1][0]).toBe('v1/admin/cohorts/c1')
    expect(toaster.info).toHaveBeenCalledWith('Cohort Team deleted successfully')
  })

  it('reports a failed delete or orphan clear with a toast and rethrows', async () => {
    mockDelete.mockRejectedValue(new Error('Cohort is in use'))
    await expect(cohortsStore.deleteCohort({ id: 'c1', name: 'Team' })).rejects.toThrow()
    expect(toaster.error).toHaveBeenLastCalledWith('Cohort is in use')
    await expect(cohortsStore.clearOrphanedAssignment('p.x')).rejects.toThrow()
    expect(toaster.error).toHaveBeenCalledTimes(2)
    expect(toaster.info).not.toHaveBeenCalled()
  })

  it('announces a created cohort', async () => {
    mockPost.mockResolvedValue(reply({ id: 'n1', name: 'Team', status: 'Creating' }))
    await cohortsStore.createCohort({ name: 'Team', filters: {}, exceptions: [], chosen_ids: [] })
    expect(toaster.info).toHaveBeenCalledWith('Cohort Team is being created')
  })

  it('settles a watched cohort once, with a toast for Ready or Failed', () => {
    cohortsStore.creatingIds.add('c1')
    cohortsStore.creatingIds.add('c2')
    const ready = { ...cohortRow('c1', 'Ready'), name: 'Alpha' } as any
    expect(cohortsStore.settleCohort(ready)).toBe(true)
    expect(cohortsStore.settleCohort(ready)).toBe(false)
    expect(toaster.success).toHaveBeenCalledTimes(1)
    expect(toaster.success).toHaveBeenCalledWith('Cohort "Alpha" is ready')
    const failed = { ...cohortRow('c2', 'Failed'), name: 'Beta', failure_reason: 'Too many' } as any
    expect(cohortsStore.settleCohort(failed)).toBe(true)
    expect(toaster.error).toHaveBeenCalledWith('Cohort "Beta" could not be created: Too many')
    expect(cohortsStore.creatingIds.size).toBe(0)
  })

  it('sets loading and clears the old error while a load runs; only the newest load settles it', async () => {
    cohortsStore.listError = 'old'
    const first = deferred<unknown>()
    const second = deferred<unknown>()
    mockGet.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const a = cohortsStore.loadCohorts({})
    const b = cohortsStore.loadCohorts({})
    expect(cohortsStore.listLoading).toBe(true)
    expect(cohortsStore.listError).toBeNull()
    first.resolve(reply({ items: [], total: 0, orphaned: [] }))
    await a
    expect(cohortsStore.listLoading).toBe(true)
    second.resolve(reply({ items: [], total: 0, orphaned: [] }))
    await b
    expect(cohortsStore.listLoading).toBe(false)
  })
})
