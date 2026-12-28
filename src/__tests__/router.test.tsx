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

import { matchRoutes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  COHORTS_MANAGEMENT,
  COHORTS_MANAGEMENT_CREATE,
  COHORTS_MANAGEMENT_EDIT,
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
  WOKRFLOW_EXECUTIONS,
} from '@/constants/routes'

type RouteNode = { id?: string; children?: RouteNode[] }

const findRouteById = <R extends RouteNode>(list: R[], id: string): R | undefined =>
  list.reduce<R | undefined>(
    (found, r) => found ?? (r.id === id ? r : findRouteById((r.children ?? []) as R[], id)),
    undefined
  )

// A test that imports the whole app cold gets a 300 s timeout: under istanbul coverage the cold
// import took about 150 to 185 s on a developer machine, past the earlier 120 s.

const mockAppInfoStore = vi.hoisted(() => ({
  configs: [] as any[],
  isConfigFetched: false,
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: mockAppInfoStore,
}))

beforeEach(() => {
  mockAppInfoStore.configs = []
  mockAppInfoStore.isConfigFetched = false
})

const importRoutes = async () => {
  const { router, routes } = await import('@/router')
  onTestFinished(() => router.dispose())
  return routes
}

describe('workflowRoutes - WOKRFLOW_EXECUTIONS optional executionId', () => {
  it('matches the bare executions-list path with no executionId param', async () => {
    const routes = await importRoutes()
    const matches = matchRoutes(routes, '/workflows/wf-123/workflow-executions')

    expect(matches?.at(-1)?.route.id).toBe(WOKRFLOW_EXECUTIONS)
    expect(matches?.at(-1)?.params.workflowId).toBe('wf-123')
    expect(matches?.at(-1)?.params.executionId).toBeUndefined()
  }, 300000)

  it('still matches the path with an executionId param', async () => {
    const routes = await importRoutes()
    const matches = matchRoutes(routes, '/workflows/wf-123/workflow-executions/exec-1')

    expect(matches?.at(-1)?.route.id).toBe(WOKRFLOW_EXECUTIONS)
    expect(matches?.at(-1)?.params.workflowId).toBe('wf-123')
    expect(matches?.at(-1)?.params.executionId).toBe('exec-1')
  }, 300000)
})

describe('router', () => {
  it('always registers dataSourceRoutes in the route table regardless of config fetch timing', async () => {
    // Config has not been fetched yet — this is the real app's state when router.tsx is first
    // imported, since appInfoStore.fetchCustomerConfig() only runs after mount. Route ids must
    // still be registered so router.resolve({ name: 'data-sources' }) never throws; the actual
    // flag gate is enforced reactively by FeatureGuard at render time, not by omitting the route.
    mockAppInfoStore.configs = []
    mockAppInfoStore.isConfigFetched = false
    const routes = await importRoutes()
    const ids = routes.find((r) => r.id === 'root')!.children!.map((r) => r.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'data-sources',
        'data-source-details',
        'edit-data-source',
        'create-data-source',
      ])
    )
  }, 300000)

  it('guards the new CodeMinion route with features:codeminions', async () => {
    // Integration tests bypass FeatureGuard globally, so the route wiring is pinned here
    const routes = await importRoutes()
    const { FeatureGuard } = await import('@/components/FeatureGuard')
    type AppRoute = (typeof routes)[number]
    const findRoute = (list: AppRoute[], id: string): AppRoute | undefined =>
      list.reduce<AppRoute | undefined>(
        (found, r) => found ?? (r.id === id ? r : findRoute(r.children ?? [], id)),
        undefined
      )
    const route = findRoute(routes, 'new-codeminion')
    const element = route?.element as { type: unknown; props: { featureFlags: unknown } }

    expect(route?.path).toBe('assistants/codeminion/new')
    expect(element.type).toBe(FeatureGuard)
    expect(element.props.featureFlags).toBe(FEATURE_FLAGS.CODEMINIONS)
  }, 300000)

  it('guards every cohort route with the cohorts flag and platform-admin access', async () => {
    const { routes } = await import('@/router')
    const { FeatureGuard } = await import('@/components/FeatureGuard')
    const { PlatformAdminGuard } = await import('@/components/PlatformAdminGuard')
    const ids = [
      COHORTS_MANAGEMENT,
      COHORTS_MANAGEMENT_CREATE,
      COHORTS_MANAGEMENT_EDIT,
      COHORTS_MANAGEMENT_OVERVIEW,
      COHORTS_MANAGEMENT_MEMBERS,
      COHORTS_MANAGEMENT_MODELS,
    ]
    ids.forEach((id) => {
      const element = findRouteById(routes, id)?.element as {
        type: unknown
        props: { featureFlags: unknown; children: { type: unknown } }
      }
      expect(element.type).toBe(FeatureGuard)
      expect(element.props.featureFlags).toBe(FEATURE_FLAGS.COHORTS)
      expect(element.props.children.type).toBe(PlatformAdminGuard)
    })
  }, 120000)

  it('registers CODEMINIONS_ADMIN_PATH without FeatureGuard', async () => {
    const routes = await importRoutes()
    const { CODEMINIONS_ADMIN_PATH } = await import('@/constants/routes')
    const { SettingsTab } = await import('@/constants')
    const { FeatureGuard } = await import('@/components/FeatureGuard')
    type AppRoute = (typeof routes)[number]
    const findPath = (list: AppRoute[], path: string): AppRoute | undefined =>
      list.reduce<AppRoute | undefined>(
        (found, r) => found ?? (r.path === path ? r : findPath(r.children ?? [], path)),
        undefined
      )
    const route = findPath(routes, CODEMINIONS_ADMIN_PATH)
    expect(route).toBeDefined()
    expect(route?.id).toBe(SettingsTab.CODEMINIONS)
    expect(route?.Component).toBeDefined()
    expect((route?.element as { type?: unknown } | undefined)?.type).not.toBe(FeatureGuard)
  }, 300000)

  describe('once the customer config is fetched', () => {
    beforeEach(() => vi.resetModules())
    afterEach(() => vi.resetModules())

    it('still registers dataSourceRoutes when no retrieval flag is enabled', async () => {
      mockAppInfoStore.configs = []
      mockAppInfoStore.isConfigFetched = true
      const routes = await importRoutes()
      const ids = routes.find((r) => r.id === 'root')!.children!.map((r) => r.id)
      expect(ids).toEqual(expect.arrayContaining(['data-sources', 'create-data-source']))
    }, 300000)

    it('registers dataSourceRoutes when one retrieval flag is enabled', async () => {
      mockAppInfoStore.configs = [{ id: 'features:datasources', settings: { enabled: true } }]
      mockAppInfoStore.isConfigFetched = true
      const routes = await importRoutes()
      const ids = routes.find((r) => r.id === 'root')!.children!.map((r) => r.id)
      expect(ids).toEqual(expect.arrayContaining(['data-sources', 'create-data-source']))
    }, 300000)
  })
})
