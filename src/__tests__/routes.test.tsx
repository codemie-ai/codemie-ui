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

import { render, screen } from '@testing-library/react'
import { LoaderFunction, matchRoutes, RouteObject } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  APPLICATION_FEDERATION,
  APPLICATION_IFRAME,
  APPLICATIONS,
  HOSTED_APPLICATION,
  HOSTED_APPLICATION_EDIT,
  HOSTED_APPLICATION_MANAGE,
  HOSTED_APPLICATION_PREVIEW,
  HOSTED_APPLICATION_SHARE,
  HOSTED_APPLICATION_VIEW,
  HOSTED_APPLICATIONS,
  HOSTED_APPLICATIONS_FAVORITES,
  HOSTED_APPLICATIONS_MARKETPLACE,
  HOSTED_APPLICATIONS_NEW,
  HOSTED_APPLICATIONS_PLATFORM,
  HOSTED_APPLICATIONS_PROJECT,
  HOSTED_APPLICATIONS_SHARED,
} from '@/constants/routes'
import { routes } from '@/router'
import { appInfoStore } from '@/store/appInfo'

// The real layout needs router context and the marketplace store; the gate is
// what is under test here, so the guarded child is stubbed.
vi.mock(
  '@/pages/settings/administration/marketplaceManagement/MarketplaceManagementLayout',
  () => ({
    default: () => <div data-testid="marketplace-management-layout" />,
  })
)

const flattenRoutes = (list: RouteObject[]): RouteObject[] =>
  list.flatMap((route) => [route, ...(route.children ? flattenRoutes(route.children) : [])])

const appId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const versionId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const leafRoute = (path: string) => matchRoutes(routes, path)?.at(-1)

describe('Applications area routes', () => {
  it.each([
    ['/apps', HOSTED_APPLICATIONS],
    ['/apps/project', HOSTED_APPLICATIONS_PROJECT],
    ['/apps/marketplace', HOSTED_APPLICATIONS_MARKETPLACE],
    ['/apps/shared', HOSTED_APPLICATIONS_SHARED],
    ['/apps/platform', HOSTED_APPLICATIONS_PLATFORM],
    ['/apps/favorites', HOSTED_APPLICATIONS_FAVORITES],
    ['/apps/new', HOSTED_APPLICATIONS_NEW],
    ['/apps/share/some-token', HOSTED_APPLICATION_SHARE],
    [`/apps/${appId}`, HOSTED_APPLICATION],
    [`/apps/${appId}/view`, HOSTED_APPLICATION_VIEW],
    [`/apps/${appId}/manage`, HOSTED_APPLICATION_MANAGE],
    [`/apps/${appId}/edit`, HOSTED_APPLICATION_EDIT],
    [`/apps/${appId}/preview/${versionId}`, HOSTED_APPLICATION_PREVIEW],
    ['/applications/sales-dashboard', APPLICATION_FEDERATION],
    ['/applications/iframe/sales-dashboard', APPLICATION_IFRAME],
  ])('%s is served by %s', (path, routeId) => {
    expect(leafRoute(path)?.route.id).toBe(routeId)
  })

  it('serves /apps/:id with the details page and /apps/:id/view with the viewer', () => {
    const details = leafRoute(`/apps/${appId}`)?.route.Component
    const viewer = leafRoute(`/apps/${appId}/view`)?.route.Component
    expect(details?.name).toBe('HostedApplicationDetails')
    expect(viewer?.name).toBe('HostedApplicationViewer')
    expect(leafRoute(`/apps/${appId}/preview/${versionId}`)?.route.Component).toBe(viewer)
  })

  it('redirects the former details path /apps/:id/manage to /apps/:id', async () => {
    const match = matchRoutes(routes, `/apps/${appId}/manage`)?.at(-1)
    expect(match?.route.Component).toBeUndefined()

    const result = await (match!.route.loader as LoaderFunction)({
      params: match?.params,
    } as Parameters<LoaderFunction>[0])

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(302)
    expect((result as Response).headers.get('Location')).toBe(`/apps/${appId}`)
  })

  it('redirects the former standalone path /apps/:id/standalone to the viewer', async () => {
    const match = matchRoutes(routes, `/apps/${appId}/standalone`)?.at(-1)
    expect(match?.route.Component).toBeUndefined()

    const result = await (match!.route.loader as LoaderFunction)({
      params: match?.params,
    } as Parameters<LoaderFunction>[0])

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(302)
    expect((result as Response).headers.get('Location')).toBe(`/apps/${appId}/view`)
  })

  it('reads the share token from the route param', () => {
    expect(leafRoute('/apps/share/some-token')?.params.token).toBe('some-token')
  })

  it('keeps the slug of platform application routes', () => {
    expect(leafRoute('/applications/iframe/sales-dashboard')?.params.slug).toBe('sales-dashboard')
    expect(leafRoute('/applications/sales-dashboard')?.params.slug).toBe('sales-dashboard')
  })

  it('redirects the former Applications list to the /apps catalog', async () => {
    const route = leafRoute('/applications')?.route
    expect(route?.id).toBe(APPLICATIONS)

    const result = await (route!.loader as LoaderFunction)({} as Parameters<LoaderFunction>[0])

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(302)
    expect((result as Response).headers.get('Location')).toBe('/apps')
  })
})

const guard = () =>
  flattenRoutes(routes).find((r) => !r.path && r.children?.some((c) => c.id === 'katas'))!

const setKatasFlag = (enabled: boolean | null) => {
  appInfoStore.configs = (
    enabled === null ? [] : [{ id: FEATURE_FLAGS.KATAS, settings: { enabled } }]
  ) as typeof appInfoStore.configs
  appInfoStore.isConfigFetched = true
}

describe('katas route gating', () => {
  beforeEach(() => setKatasFlag(null))

  it('guards all seven kata routes', () => {
    expect(guard().children?.map((c) => c.id)).toEqual([
      'katas',
      'new-kata',
      'edit-kata',
      'katas-in-progress',
      'katas-completed',
      'katas-leaderboard',
      'kata-detail',
    ])
  })

  it.each([null, false])('throws a 404 when the config is %s', (value) => {
    setKatasFlag(value)
    expect(() => render(<>{guard().element}</>)).toThrow(
      expect.objectContaining({ message: 'Not Found', status: 404 })
    )
  })

  it('renders when enabled', () => {
    setKatasFlag(true)
    expect(() => render(<>{guard().element}</>)).not.toThrow()
  })
})

const MARKETPLACE_PATH = '/settings/administration/marketplace-management'

const findRouteByPath = (list: RouteObject[], path: string): RouteObject | undefined =>
  flattenRoutes(list).find((route) => route.path === path)

const setMarketplaceFlag = (enabled: boolean): void => {
  appInfoStore.configs = [
    { id: FEATURE_FLAGS.MARKETPLACE_MANAGEMENT, settings: { enabled } },
  ] as typeof appInfoStore.configs
  appInfoStore.isConfigFetched = true
}

describe('marketplace management route gating', () => {
  beforeEach(() => {
    setMarketplaceFlag(false)
  })

  it('the route exists in the router', () => {
    expect(findRouteByPath(routes, MARKETPLACE_PATH)).toBeDefined()
  })

  it('the settings child route exists in the marketplace router', () => {
    const marketplaceRoute = findRouteByPath(routes, MARKETPLACE_PATH)
    const settingsRoute = marketplaceRoute?.children?.find((c) => c.path === 'settings')
    expect(settingsRoute).toBeDefined()
  })

  it('the settings route has the correct id', () => {
    const marketplaceRoute = findRouteByPath(routes, MARKETPLACE_PATH)
    const settingsRoute = marketplaceRoute?.children?.find((c) => c.path === 'settings')
    expect(settingsRoute?.id).toBe('marketplace-management-settings')
  })

  it('throws a 404 when the flag is off, so a direct URL cannot render the page', () => {
    setMarketplaceFlag(false)
    const route = findRouteByPath(routes, MARKETPLACE_PATH)!

    expect(() => render(<>{route.element}</>)).toThrow(
      expect.objectContaining({
        message: 'Not Found',
        status: 404,
        statusText: 'Not Found',
      })
    )
  })

  it('renders the marketplace layout when the flag is on', () => {
    setMarketplaceFlag(true)
    const route = findRouteByPath(routes, MARKETPLACE_PATH)!

    render(<>{route.element}</>)

    expect(screen.getByTestId('marketplace-management-layout')).toBeInTheDocument()
  })
})
