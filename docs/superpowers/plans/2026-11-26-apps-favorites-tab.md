# Applications → Favorites Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a direct-linkable `/apps/favorites` tab to the Applications catalog, populated from the existing hosted-favorites endpoint, without touching the backend, the global `/favorites/hosted-apps` page's behavior, or the other Applications tabs.

**Architecture:** `favorites` becomes a sibling `ApplicationCollectionId` with its own route and sidebar entry, but — unlike `mine`/`project`/`marketplace`/`shared` — it is never a `HostedCollectionId` scope on the generic catalog. `ApplicationsPage` branches to a dedicated `HostedApplicationFavoritesPage` before the generic catalog hook ever runs. The page-stepping/empty-vs-failed logic currently inlined in `FavoritesPage` is extracted into a shared hook (`useHostedFavoritesPaging`) used by both the global Favorites page and the new tab, so the behavior exists in exactly one place.

**Tech Stack:** React, TypeScript, React Router, Valtio (`favoritesStore`, `hostedApplicationsStore`), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-26-apps-favorites-tab-design.md`

## Global Constraints

- No backend change. Verified: `search`, `project`, `categories`, `created_by`, `shared`, `page`, `per_page` on `GET /v1/preferences/{user_id}/favorites/hosted-applications` match `buildQuery` 1:1; filters apply before pagination; no `status` param exists on this endpoint.
- No new favorites store, no client-side access filtering of apps — the backend already filters unreadable apps.
- `HostedFavoritesGrid`, `HostedApplicationCard`, `useHostedCardActions`, `useHostedFavorite` are reused unchanged.
- The global `/favorites/hosted-apps` page's visible behavior does not change (its render output/copy stays identical; only its internal paging implementation is refactored to call the shared hook).
- The other five Applications tabs (`mine`/`project`/`marketplace`/`shared`/`platform`) keep working exactly as today — the plan's test suite must prove this, not just assume it.
- `HOSTED_FILTERS.shared` must **not** be reused for the favorites tab (semantic mismatch: three-way scope vs. plain boolean — see spec correction). The favorites tab's `shared` control is new, small, boolean-only.
- Route id constants follow the existing `HOSTED_APPLICATIONS*` naming family in `src/constants/routes.ts`.

## Review Focus

- A direct visit to `/apps/favorites` with hosted favorites disabled (flag off, hosting off, or external account) must redirect to `/apps` and never flash the tab's content first.
- A 403 that arrives from this tab's *own* fetch, after the tab is already showing results, must not navigate the user anywhere — it must show a retry-able error state in place.
- Changing search or any filter on `/apps/favorites` must reset the visible page to 0, not keep the prior page index against a now-different filtered result set.
- Removing the only item on the last page (both on `/apps/favorites` and on the global Favorites page's `hostedApp`/`all` views) must step back a page, exercised through the one shared hook so a regression there is caught from both call sites.
- Adding `'favorites'` to `ApplicationCollectionId` must not silently widen `HostedCollectionId` (which the `HOSTED_COLLECTIONS: Record<HostedCollectionId, HostedCollection>` map is keyed by) — this is a type-level trap: without excluding `'favorites'` too, the codebase will not typecheck, or worse, something will fabricate a bogus `favorites` scope on the generic catalog.

---

## File Structure

**New:**
- `src/pages/applications/hosted/HostedFavoritesGrid.tsx` — relocated from `src/pages/favorites/components/HostedFavoritesGrid.tsx` (pure move).
- `src/pages/applications/hosted/useHostedFavoritesPaging.ts` — shared paged-loader hook (page/perPage state, step-back-on-empty, `loadError`).
- `src/pages/applications/hosted/HostedFavoritesFilters.tsx` — URL-driven filter bar for the favorites tab; also exports `readHostedFavoritesSearch` for the page to read current filter values.
- `src/pages/applications/hosted/HostedApplicationFavoritesPage.tsx` — the new tab's page component.

**Modified:**
- `src/pages/applications/applicationsRoutes.ts` — add `'favorites'` to `APPLICATION_COLLECTION_IDS`.
- `src/pages/applications/applicationCollections.tsx` — add the `favorites` entry to `APPLICATION_COLLECTIONS`.
- `src/pages/applications/hosted/hostedCollections.ts` — widen the `Exclude` so `'favorites'` is not a `HostedCollectionId`.
- `src/hooks/useAssistantPreferenceFlags.ts` — split `useHostedFavoritesEnabled` into a stable `useHostedFavoritesAccessible` plus the existing (now composed) `useHostedFavoritesEnabled`.
- `src/pages/applications/ApplicationsSidebar.tsx` — show the `favorites` tab only when enabled.
- `src/pages/applications/ApplicationsPage.tsx` — branch to the new page; redirect away when disabled, using only the stable signal.
- `src/constants/routes.ts` — add `HOSTED_APPLICATIONS_FAVORITES`.
- `src/router.tsx` — register the `/apps/favorites` route.
- `src/pages/favorites/FavoritesPage.tsx` — delegate hosted paging to the shared hook; update the grid's import path.
- `src/pages/favorites/components/HostedFavoritesGrid.tsx` — deleted (superseded by the relocated file).

**Test files, new:**
- `src/pages/applications/hosted/__tests__/useHostedFavoritesPaging.test.ts`
- `src/pages/applications/hosted/__tests__/HostedFavoritesFilters.test.tsx`
- `src/pages/applications/hosted/__tests__/HostedApplicationFavoritesPage.integration.test.tsx`

**Test files, modified:**
- `src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts`
- `src/pages/applications/hosted/__tests__/hostedCollections.test.ts`
- `src/pages/applications/__tests__/ApplicationsSidebar.test.tsx`
- `src/pages/applications/__tests__/ApplicationsPage.test.tsx`
- `src/__tests__/router.applications.test.tsx`
- `src/pages/favorites/__tests__/FavoritesPagePagination.integration.test.tsx` (must still pass unmodified in assertions — only touched if the refactor requires it; see Task 3)

---

### Task 1: Split `useHostedFavoritesEnabled` into a stable `useHostedFavoritesAccessible`

**Files:**
- Modify: `src/hooks/useAssistantPreferenceFlags.ts:45-57`
- Test: `src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts`

**Interfaces:**
- Produces: `useHostedFavoritesAccessible(): boolean` — `true` iff the favorites flag is on, the hosted-applications flag is on, and the user is not `USER_TYPE_EXTERNAL`. Does **not** read `favoritesStore.hostedAppsAvailable`.
- Produces: `useHostedFavoritesEnabled(): boolean` — unchanged external behavior, now `useHostedFavoritesAccessible() && hostedAppsAvailable`.

- [ ] **Step 1: Write the failing tests**

```ts
it('useHostedFavoritesAccessible stays true when hostedAppsAvailable is false', () => {
  // flags on, user internal, favoritesStore.hostedAppsAvailable = false
  // -> useHostedFavoritesAccessible() === true
})

it('useHostedFavoritesAccessible is false for an external user even when hostedAppsAvailable is true', () => {
  // -> useHostedFavoritesAccessible() === false
})

it('useHostedFavoritesEnabled is false when hostedAppsAvailable is false, even though useHostedFavoritesAccessible is true', () => {
  // same setup as the first test, asserting useHostedFavoritesEnabled() === false
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts`
Expected: FAIL — `useHostedFavoritesAccessible` is not exported.

- [ ] **Step 3: Implement the split in `src/hooks/useAssistantPreferenceFlags.ts`**

```ts
export const useHostedFavoritesAccessible = (): boolean => {
  const [favoritesEnabled] = useFavoritesEnabled()
  const [hostedEnabled] = useHostedApplicationsEnabled()
  const { user } = useSnapshot(userStore)
  return favoritesEnabled && hostedEnabled && user?.user_type !== USER_TYPE_EXTERNAL
}

export const useHostedFavoritesEnabled = (): boolean => {
  const accessible = useHostedFavoritesAccessible()
  const { hostedAppsAvailable } = useSnapshot(favoritesStore)
  return accessible && hostedAppsAvailable
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts`
Expected: PASS, including every pre-existing test in the file (this is a behavior-preserving split).

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useAssistantPreferenceFlags.ts src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts
git commit -m "EPMCDME-17379: Split a stable useHostedFavoritesAccessible out of useHostedFavoritesEnabled"
```

---

### Task 2: Relocate `HostedFavoritesGrid`

**Files:**
- Create: `src/pages/applications/hosted/HostedFavoritesGrid.tsx` (identical content to the file below, same props/behavior)
- Delete: `src/pages/favorites/components/HostedFavoritesGrid.tsx`
- Modify: `src/pages/favorites/FavoritesPage.tsx` (import path only, line 49)
- Test: run the existing suites that exercise it; no new test file (nothing about its behavior changes)

**Interfaces:**
- Produces: same `HostedFavoritesGrid` component, same `HostedFavoritesGridProps` (`items`, `onRefresh`, `pagination: { page, totalPages, perPage }`, `onPageChange`), now importable from `@/pages/applications/hosted/HostedFavoritesGrid`.

- [ ] **Step 1: Move the file**

Copy `src/pages/favorites/components/HostedFavoritesGrid.tsx` to `src/pages/applications/hosted/HostedFavoritesGrid.tsx` verbatim (no content changes — its existing imports from `@/pages/applications/hosted/*` are now same-directory relative imports; update those two import paths — `HostedApplicationCard` and `useHostedCardActions` — to `./HostedApplicationCard` and `./useHostedCardActions`). Delete the old file.

- [ ] **Step 2: Update the one consumer**

In `src/pages/favorites/FavoritesPage.tsx:49`, change:
```ts
import HostedFavoritesGrid from './components/HostedFavoritesGrid'
```
to:
```ts
import HostedFavoritesGrid from '@/pages/applications/hosted/HostedFavoritesGrid'
```

- [ ] **Step 3: Run the existing regression suites**

Run: `npx vitest run src/pages/favorites/__tests__/FavoritesPagePagination.integration.test.tsx src/pages/applications/hosted/__tests__/HostedApplicationCard.test.tsx`
Expected: PASS, unchanged — this step moves code, it does not change behavior.

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit` (or the project's configured typecheck script)
Expected: no new errors (no other file imports the old path).

- [ ] **Step 5: Commit**

```bash
git add src/pages/applications/hosted/HostedFavoritesGrid.tsx src/pages/favorites/components/HostedFavoritesGrid.tsx src/pages/favorites/FavoritesPage.tsx
git commit -m "EPMCDME-17379: Relocate HostedFavoritesGrid into the Applications domain it renders"
```

---

### Task 3: Extract `useHostedFavoritesPaging` and wire it into `FavoritesPage`

**Files:**
- Create: `src/pages/applications/hosted/useHostedFavoritesPaging.ts`
- Test: `src/pages/applications/hosted/__tests__/useHostedFavoritesPaging.test.ts`
- Modify: `src/pages/favorites/FavoritesPage.tsx:67-224` (replace the inlined `loadHostedPage`/`hostedPage`/`hostedPerPage` state with the hook; `handleRefresh` and `renderHostedGrid` follow)
- Test: `src/pages/favorites/__tests__/FavoritesPagePagination.integration.test.tsx` (must still pass with zero assertion changes — this proves the refactor is behavior-preserving)

**Interfaces:**
- Consumes: `favoritesStore.fetchFavoriteHostedApps(filters, page, perPage): Promise<boolean>` and `favoritesStore.hostedApps` / `favoritesStore.hostedAppsPagination` (`src/store/favorites.ts`, unchanged).
- Produces:
```ts
export interface UseHostedFavoritesPagingResult {
  page: number
  perPage: number
  items: readonly FavoriteItem[]
  pagination: { page: number; perPage: number; totalPages: number }
  loadError: boolean
  /** Fetches `page` (defaulting perPage to the current one); steps back while the result is an
   *  empty, successfully-fetched page past page 0. Sets `loadError` from the fetch's own ok/fail
   *  result, not from "empty". */
  loadPage: (page: number, perPage?: number) => Promise<void>
  /** Resets local page/perPage to 0 / the given value, without fetching. For a consumer (the
   *  global "all" Favorites view) that fetches hosted apps through a different, bundled call and
   *  only needs this hook's page bookkeeping reset to match. */
  resetPage: (perPage?: number) => void
}
export const useHostedFavoritesPaging = (
  filters: Partial<FavoritesFilters>,
  initialPerPage?: number // default HOSTED_DEFAULT_PER_PAGE
): UseHostedFavoritesPagingResult
```

- [ ] **Step 1: Write the failing hook tests**

In `src/pages/applications/hosted/__tests__/useHostedFavoritesPaging.test.ts`, using `renderHook` from `@testing-library/react` and `mockAPI`/`renderPage`-style API mocking already used in `src/test-utils/integration` (mock `favoritesStore.fetchFavoriteHostedApps` directly with `vi.spyOn` rather than hitting the network, since this is a hook-only unit test):

```ts
it('loadPage(0) populates items and pagination from the store on success', async () => { /* ... */ })

it('loadPage sets loadError=true when fetchFavoriteHostedApps resolves false, and items stay empty', async () => { /* ... */ })

it('loadPage sets loadError=false when fetchFavoriteHostedApps resolves true even with an empty list (disabled/403-filtered/no favorites)', async () => { /* ... */ })

it('steps back one page when the requested page comes back empty after a successful fetch', async () => {
  // fetchFavoriteHostedApps mocked: page=1 -> ok, empty; page=0 -> ok, non-empty
  // loadPage(1) ends with page === 0 and the page-0 items
})

it('does not step back when the fetch for the stepped-back page fails', async () => {
  // mirrors FavoritesPagePagination's existing "does not step back when the hosted fetch fails" case
})

it('resetPage(perPage) sets page to 0 and perPage to the given value without calling fetchFavoriteHostedApps', async () => { /* ... */ })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/pages/applications/hosted/__tests__/useHostedFavoritesPaging.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `useHostedFavoritesPaging` in `src/pages/applications/hosted/useHostedFavoritesPaging.ts`**

```ts
export const useHostedFavoritesPaging = (
  filters: Partial<FavoritesFilters>,
  initialPerPage: number = HOSTED_DEFAULT_PER_PAGE
): UseHostedFavoritesPagingResult => {
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(initialPerPage)
  const [loadError, setLoadError] = useState(false)
  const { hostedApps, hostedAppsPagination } = useSnapshot(favoritesStore)

  const loadPage = useCallback(
    async (requestedPage: number, requestedPerPage = perPage) => {
      let current = requestedPage
      setPage(current)
      setPerPage(requestedPerPage)
      let ok = await favoritesStore.fetchFavoriteHostedApps(filters, current, requestedPerPage)
      setLoadError(!ok)
      while (ok && current > 0 && favoritesStore.hostedApps.length === 0) {
        current -= 1
        setPage(current)
        // eslint-disable-next-line no-await-in-loop
        ok = await favoritesStore.fetchFavoriteHostedApps(filters, current, requestedPerPage)
        setLoadError(!ok)
      }
    },
    [filters, perPage]
  )

  const resetPage = useCallback((nextPerPage = initialPerPage) => {
    setPage(0)
    setPerPage(nextPerPage)
  }, [initialPerPage])

  return { page, perPage, items: hostedApps, pagination: hostedAppsPagination, loadError, loadPage, resetPage }
}
```

This is a direct extraction of the existing `FavoritesPage.loadHostedPage` algorithm (`src/pages/favorites/FavoritesPage.tsx:129-144`), plus `loadError` tracking from the same `ok` value the original code already computed but discarded.

- [ ] **Step 4: Run hook tests to verify they pass**

Run: `npx vitest run src/pages/applications/hosted/__tests__/useHostedFavoritesPaging.test.ts`
Expected: PASS.

- [ ] **Step 5: Wire the hook into `FavoritesPage`**

In `src/pages/favorites/FavoritesPage.tsx`:
- Remove `hostedPage`/`hostedPerPage` state and `loadHostedPage`.
- Add: `const hostedPaging = useHostedFavoritesPaging(filter === 'all' ? withoutCategories(allFilters) : allFilters)` (the `'all'` tab has always stripped categories from every one of its four sub-fetches via `fetchFavorites(withoutCategories(allFilters))`; this preserves that exactly for the hosted section too).
- In the big filter-driven `useEffect` (`:105-126`): replace the `else if (filter === 'hostedApp') { favoritesStore.fetchFavoriteHostedApps(allFilters) }` branch with `else if (filter === 'hostedApp') { hostedPaging.loadPage(0, HOSTED_DEFAULT_PER_PAGE) }`; replace the trailing `setHostedPage(0); setHostedPerPage(HOSTED_DEFAULT_PER_PAGE)` with, for the `'all'` branch only, `hostedPaging.resetPage(HOSTED_DEFAULT_PER_PAGE)` (placed right after the `fetchFavorites` call in that branch — not unconditionally, since the `'hostedApp'` branch's `loadPage(0, ...)` already puts `page`/`perPage` at 0/default itself, and the `assistant`/`skill`/`workflow` branches don't touch hosted paging at all).
- In `handleRefresh` (`:146-162`): replace `if (hostedPage > 0) await loadHostedPage(hostedPage)` with `if (hostedPaging.page > 0) await hostedPaging.loadPage(hostedPaging.page)`, and replace `else if (filter === 'hostedApp') await loadHostedPage(hostedPage)` with `else if (filter === 'hostedApp') await hostedPaging.loadPage(hostedPaging.page)`.
- In `renderHostedGrid` (`:217-224`): use `hostedPaging.items`, `hostedPaging.pagination`, `onPageChange={hostedPaging.loadPage}`.
- Everywhere else that reads `hostedApps`/`hostedAppsPagination` from the top-level `useSnapshot(favoritesStore)` destructure for rendering decisions (`renderAllView`'s `hostedEnabled && hostedApps.length > 0` at `:268`/`:292`, `renderContent`'s `hostedApps.length === 0` at `:328`) keep reading `favoritesStore`'s snapshot directly (unchanged) — only the *paging* (page/perPage/loadPage/step-back) moves to the hook; `hostedEnabled` (`useHostedFavoritesEnabled()`) is untouched by this task.

- [ ] **Step 6: Run the full existing FavoritesPage regression suite to verify it still passes unmodified**

Run: `npx vitest run src/pages/favorites/__tests__/FavoritesPagePagination.integration.test.tsx`
Expected: PASS with no edits to that test file — every existing assertion (pagination, per-page selection, single-page-no-controls, step-back-on-removal, no-step-back-on-failure, direct route, flag-off empty state, 403-hides-tab) must hold unchanged. If any fails, the refactor broke a behavior the design doc requires be preserved — fix the refactor, not the test.

- [ ] **Step 7: Commit**

```bash
git add src/pages/applications/hosted/useHostedFavoritesPaging.ts src/pages/applications/hosted/__tests__/useHostedFavoritesPaging.test.ts src/pages/favorites/FavoritesPage.tsx
git commit -m "EPMCDME-17379: Extract the hosted-favorites paging logic into a shared hook"
```

---

### Task 4: `HostedFavoritesFilters`

**Files:**
- Create: `src/pages/applications/hosted/HostedFavoritesFilters.tsx`
- Test: `src/pages/applications/hosted/__tests__/HostedFavoritesFilters.test.tsx`

**Interfaces:**
- Consumes: `HOSTED_FILTERS.project` / `.created_by` / `.category` (`src/pages/applications/hosted/hostedCollections.ts`, as-is), `useProjectOptions`, `useHostedCategories`, `userStore.loadHostedApplicationsUsers` (reuse the exact field-level patterns `HostedCatalogFilters` already uses for these three fields).
- Produces:
```ts
/** Reads the URL filters this tab accepts into FavoritesFilters shape. The page and the filter
 *  bar both call this so they agree on what "the current filters" means. */
export const readHostedFavoritesSearch = (search: URLSearchParams): Partial<FavoritesFilters>

const HostedFavoritesFilters: React.FC = () => ...
export default HostedFavoritesFilters
```

`readHostedFavoritesSearch` reads `q` (free text, same `MAX_FILTER_LENGTH`-capped convention as `readHostedCatalogSearch`), `HOSTED_FILTERS.project.read`, `HOSTED_FILTERS.created_by.read`, `HOSTED_FILTERS.category.read`, and a **new** `shared` reader (`pick(search.get('shared'), ['true', 'false'])`, mapped to boolean), returning:
```ts
{
  search: <q, capped>,
  project: <from HOSTED_FILTERS.project.read>,
  categories: <from HOSTED_FILTERS.category.read's `category`>,
  created_by: <from HOSTED_FILTERS.created_by.read's `createdBy`, or ''>,
  shared: <'true' -> true, 'false' -> false, otherwise null>,
}
```

The component itself mirrors `HostedCatalogFilters`'s structure (`Filters` with `searchKey="q"`, `onApply`, `areFiltersEmpty`) but with exactly four `FilterDefinition`s (project multiselect, created-by custom/`UserFilter`, categories multiselect, shared radio-group with options `[{label:'All',value:null},{label:'Shared with project',value:'true'},{label:'Not shared',value:'false'}]`), and an `apply` that writes `project`/`created_by`/`category` via the reused `HOSTED_FILTERS[key].write`, and writes `shared` itself (`value ? next.set('shared', String(value)) : next.delete('shared')`). No `status` field exists in this component at all.

- [ ] **Step 1: Write the failing tests**

```tsx
it('reads project/created_by/categories/shared/search from the URL into FavoritesFilters shape', () => {
  // readHostedFavoritesSearch(new URLSearchParams('q=foo&project=p1&created_by=Pat&category=c1&shared=true'))
  // -> { search: 'foo', project: ['p1'], created_by: 'Pat', categories: ['c1'], shared: true }
})

it('omits shared from the read result when the URL key is absent or invalid', () => {
  // readHostedFavoritesSearch(new URLSearchParams('')).shared === null
})

it('writes project/created_by/categories/shared/search to the URL on apply, and never writes a status key', () => {
  // render under MemoryRouter, interact with the Filters component (or call its onApply directly
  // via a test double), assert the resulting URLSearchParams has no 'status' key ever
})

it('does not render a Status control', () => {
  expect(screen.queryByText('Status')).not.toBeInTheDocument()
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/pages/applications/hosted/__tests__/HostedFavoritesFilters.test.tsx`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `HostedFavoritesFilters.tsx`**

Mirror `HostedCatalogFilters.tsx`'s project/created-by/category wiring verbatim (same hooks, same `UserFilter` custom render for created-by), swap in the new boolean `shared` radio group, and read creators via `userStore.loadHostedApplicationsUsers()` called with no scope argument (or whatever argument `loadHostedApplicationsUsers` accepts for "across every app the caller may read" — check its signature; the favorites list is not scoped to one catalog tab).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/applications/hosted/__tests__/HostedFavoritesFilters.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pages/applications/hosted/HostedFavoritesFilters.tsx src/pages/applications/hosted/__tests__/HostedFavoritesFilters.test.tsx
git commit -m "EPMCDME-17379: Add the Applications Favorites tab's filter bar"
```

---

### Task 5: Collection registry, excluded from `HostedCollectionId`, and the sidebar tab it immediately makes visible

**Ordering note (found in pre-flight, not in the original design doc draft):** the moment `APPLICATION_COLLECTIONS.favorites` exists, `ApplicationsSidebar`'s *current* filter (`canView || provider !== 'hosted'`) already shows it — `canView` alone makes the predicate true regardless of provider. If the sidebar's `useHostedFavoritesEnabled()` gate were added only in a later task, this task's own commit would leave `ApplicationsSidebar.test.tsx`'s existing `'shows the five tabs in order'` test broken in between. So this task adds the registry **and** the sidebar's visibility gate together, in one commit — they are not separable without a broken-test window.

**Files:**
- Modify: `src/pages/applications/applicationsRoutes.ts:19-25`
- Modify: `src/pages/applications/applicationCollections.tsx:41-72`
- Modify: `src/pages/applications/hosted/hostedCollections.ts:26`
- Modify: `src/constants/routes.ts:50-54`
- Modify: `src/pages/applications/ApplicationsSidebar.tsx:35-50`
- Test: `src/pages/applications/hosted/__tests__/hostedCollections.test.ts`
- Test: `src/pages/applications/__tests__/ApplicationsSidebar.test.tsx`

**Interfaces:**
- Consumes: `useHostedFavoritesEnabled` (Task 1, already merged to `main` branch of this work by the time this task runs).
- Produces: `APPLICATION_COLLECTION_IDS` now `['mine', 'project', 'marketplace', 'shared', 'favorites', 'platform']`; `applicationsRoutes.collection('favorites') === '/apps/favorites'`; `isHostedCollection('favorites') === false`; `HOSTED_APPLICATIONS_FAVORITES = 'hosted-applications-favorites'`; the sidebar's `favorites` link appears only when `useHostedFavoritesEnabled()` is true.

- [ ] **Step 1: Write the failing test**

In `src/pages/applications/hosted/__tests__/hostedCollections.test.ts`, add:
```ts
it('favorites is an ApplicationCollectionId but not a HostedCollectionId', () => {
  expect(isApplicationCollection('favorites')).toBe(true)
  expect(isHostedCollection('favorites')).toBe(false)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/applications/hosted/__tests__/hostedCollections.test.ts`
Expected: FAIL — `isApplicationCollection('favorites')` is currently `false`.

- [ ] **Step 3: Make the registry changes**

`src/pages/applications/applicationsRoutes.ts`:
```ts
export const APPLICATION_COLLECTION_IDS = [
  'mine',
  'project',
  'marketplace',
  'shared',
  'favorites',
  'platform',
] as const
```

`src/pages/applications/hosted/hostedCollections.ts:26`:
```ts
export type HostedCollectionId = Exclude<ApplicationCollectionId, 'platform' | 'favorites'>
```

`src/pages/applications/applicationCollections.tsx`, add to `APPLICATION_COLLECTIONS` (after `shared`, before `platform`):
```tsx
favorites: {
  label: 'Favorites',
  icon: <StarFilledSvg />,
  subtitle: 'Hosted applications you starred.',
  provider: 'hosted',
},
```
(import `StarFilledSvg from '@/assets/icons/star-filled.svg?react'`, the same icon Assistants/Skills already use for their own Favorites tab.) `provider: 'hosted'` is deliberate: it keeps the favorites tab hidden by `ApplicationsSidebar`'s existing `canView` check exactly like the other hosted-provider tabs, with an additional `useHostedFavoritesEnabled()` condition layered on top in Task 7 — not a new provider value.

`src/constants/routes.ts`, add after `HOSTED_APPLICATIONS_PLATFORM`:
```ts
export const HOSTED_APPLICATIONS_FAVORITES = 'hosted-applications-favorites'
```

- [ ] **Step 4: Run test to verify it passes, then typecheck**

Run: `npx vitest run src/pages/applications/hosted/__tests__/hostedCollections.test.ts`
Expected: PASS.

Run: `npx tsc --noEmit`
Expected: no errors — in particular, `HOSTED_COLLECTIONS: Record<HostedCollectionId, HostedCollection>` in `hostedCollections.ts` must still typecheck with only `mine`/`project`/`marketplace`/`shared` as keys (it does, because `HostedCollectionId` now excludes both `'platform'` and `'favorites'`). If this does not typecheck, the `Exclude` in Step 3 was not widened correctly — fix it before moving on.

- [ ] **Step 5: Write the failing sidebar tests**

In `src/pages/applications/__tests__/ApplicationsSidebar.test.tsx`, add a mock for the gating hook and two tests:
```tsx
const favoritesEnabled = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useAssistantPreferenceFlags', () => ({
  useHostedFavoritesEnabled: () => favoritesEnabled.value,
}))
```
```ts
it('hides the Favorites tab when hosted favorites are disabled', () => {
  favoritesEnabled.value = false
  renderSidebar()
  expect(screen.queryByRole('link', { name: 'Favorites' })).not.toBeInTheDocument()
})

it('shows the Favorites tab when hosted favorites are enabled', () => {
  favoritesEnabled.value = true
  renderSidebar()
  expect(screen.getByRole('link', { name: 'Favorites' })).toBeInTheDocument()
})
```
The existing `'shows the five tabs in order'` test's assertion list (`['My apps', 'Project', 'Marketplace', 'Shared with me', 'Platform apps']`) stays unchanged — `favoritesEnabled.value` defaults to `false` at module load, per the `vi.hoisted` initializer above, so that test must keep passing without being touched.

- [ ] **Step 6: Run sidebar tests to verify the new ones fail**

Run: `npx vitest run src/pages/applications/__tests__/ApplicationsSidebar.test.tsx`
Expected: the two new tests FAIL (no Favorites link exists yet — right now every registered collection id shows unconditionally whenever `canView` is true, which the suite's default state is); the pre-existing tests still PASS.

- [ ] **Step 7: Wire the sidebar's visibility gate**

In `src/pages/applications/ApplicationsSidebar.tsx`:
```tsx
import { useHostedFavoritesEnabled } from '@/hooks/useAssistantPreferenceFlags'
...
const hostedFavoritesEnabled = useHostedFavoritesEnabled()
const tabs = useMemo(
  () =>
    APPLICATION_COLLECTION_IDS.filter(
      (id) =>
        (canView || APPLICATION_COLLECTIONS[id].provider !== 'hosted') &&
        (id !== 'favorites' || hostedFavoritesEnabled)
    ).map((id) => ({
      id,
      name: APPLICATION_COLLECTIONS[id].label,
      icon: APPLICATION_COLLECTIONS[id].icon,
      url: applicationsRoutes.collection(id),
    })),
  [canView, hostedFavoritesEnabled]
)
```

- [ ] **Step 8: Run sidebar tests to verify they pass**

Run: `npx vitest run src/pages/applications/__tests__/ApplicationsSidebar.test.tsx`
Expected: PASS, all tests including pre-existing ones.

- [ ] **Step 9: Commit**

```bash
git add src/pages/applications/applicationsRoutes.ts src/pages/applications/applicationCollections.tsx src/pages/applications/hosted/hostedCollections.ts src/pages/applications/hosted/__tests__/hostedCollections.test.ts src/constants/routes.ts src/pages/applications/ApplicationsSidebar.tsx src/pages/applications/__tests__/ApplicationsSidebar.test.tsx
git commit -m "EPMCDME-17379: Register favorites as an Applications collection, gated in the sidebar"
```

---

### Task 6: `HostedApplicationFavoritesPage`

**Files:**
- Create: `src/pages/applications/hosted/HostedApplicationFavoritesPage.tsx`
- Test: `src/pages/applications/hosted/__tests__/HostedApplicationFavoritesPage.integration.test.tsx`

**Interfaces:**
- Consumes: `useHostedFavoritesPaging` (Task 3), `HostedFavoritesFilters` + `readHostedFavoritesSearch` (Task 4), `HostedFavoritesGrid` (Task 2), `ApplicationsSidebar` (existing, `activeCollection="favorites"`), `PageLayout` (existing).
- Produces: `HostedApplicationFavoritesPage: React.FC` (default export), rendered by `ApplicationsPage` (Task 7) for the `favorites` collection.

**Test-harness note (found in pre-flight):** `/apps/favorites` is not registered in `src/router.tsx` until Task 7, so this task's tests must **not** use `renderPage(path)` from `@/test-utils/integration` — that helper mounts the real `routes` export from `src/router.tsx` via `createMemoryRouter`, which would not resolve `/apps/favorites` yet. Instead, render the component directly, the same way `src/pages/applications/__tests__/ApplicationsPage.test.tsx` and `ApplicationsSidebar.test.tsx` already do for this directory's components:
```tsx
import { MemoryRouter } from 'react-router'
const renderFavoritesTab = (path = '/apps/favorites') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <HostedApplicationFavoritesPage />
    </MemoryRouter>
  )
```
Keep real stores and `mockAPI` network mocking (do **not** mock `valtio`'s `useSnapshot` the way `ApplicationsPage.test.tsx` does — this suite is testing the real store/hook interaction, like `FavoritesPagePagination.integration.test.tsx` does, just without the full app router). `HostedFavoritesGrid`'s mount effect calls `hostedApplicationsStore.ensureCapabilities()`, so every test needs `mockAPI('GET', 'v1/hosted-applications/capabilities', { view: true })`; tests exercising the star/suspended badge also need `mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }, { id: 'features:hostedApplications', settings: { enabled: true } }])` so `useHostedFavorite`'s `showStar` is true.

- [ ] **Step 1: Write the failing integration tests**

In `src/pages/applications/hosted/__tests__/HostedApplicationFavoritesPage.integration.test.tsx`, reusing the `mockAPI` conventions and hosted-app fixture factory already established in `src/pages/favorites/__tests__/FavoritesPagePagination.integration.test.tsx`, but rendering via `renderFavoritesTab` above, not `renderPage`:

```ts
it('renders favorited hosted apps on mount', async () => { /* mockAPI the hosted-favorites GET, renderFavoritesTab(), expect the card's name */ })

it('pages: clicking Next page requests page=1 and shows that page\'s items', async () => { /* mirrors FavoritesPage's existing paging test */ })

it('changing a filter resets the visible page to 0', async () => {
  // load page 1, then change a filter (e.g. apply the shared radio) via the filter bar,
  // assert the next request is page=0 with the new filter param, not page=1
})

it('steps back to the previous page when the last item on the current page is removed', async () => { /* mirrors FavoritesPage's existing step-back test, same fixture shape */ })

it('shows a retry-able error state (not the empty-state copy) when the favorites fetch fails after the tab has already loaded', async () => {
  // first load succeeds; mock the next fetch (e.g. from clicking Next page, or Retry) with a 403
  // whose body is NOT the FEATURE_DISABLED/ACCOUNT_NOT_SUPPORTED shape fetchFavoriteHostedApps
  // already recognizes -- or more directly, mock a 500/ACCESS_DENIED response so
  // fetchFavoriteHostedApps resolves false -- assert: the component is still mounted and showing
  // its content (this task has no navigation logic at all -- that guard is Task 7's, tested
  // there), a Retry control is shown, and the prior items are not silently replaced by the plain
  // "no favorites" empty-state copy
})

it('shows the plain empty-state copy, not the error state, when the list is genuinely empty', async () => { /* mockAPI returns data: [] -> expect the empty-state text, not the Retry banner */ })

it('shows the Suspended badge on a readable suspended favorite, same as the catalog card', async () => { /* one fixture with suspended: true */ })

it('reflects the preferences-driven star state consistently with the rest of the app', async () => { /* card shows filled star for an item present in preferencesStore favorites */ })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/pages/applications/hosted/__tests__/HostedApplicationFavoritesPage.integration.test.tsx`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `HostedApplicationFavoritesPage.tsx`**

```tsx
const HostedApplicationFavoritesPage = () => {
  const [search] = useSearchParams()
  const filters = useMemo(() => readHostedFavoritesSearch(search), [search])
  const hostedPaging = useHostedFavoritesPaging(filters)

  useEffect(() => {
    hostedPaging.loadPage(0, hostedPaging.perPage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filters)])

  return (
    <div className="flex h-full min-w-0">
      <ApplicationsSidebar activeCollection="favorites">
        <HostedFavoritesFilters />
      </ApplicationsSidebar>
      <PageLayout title="Favorites" subtitle="Hosted applications you starred.">
        <div className="flex min-w-0 flex-col gap-5 py-4">
          {hostedPaging.loadError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-failed-secondary bg-failed-tertiary px-4 py-3 text-sm text-failed-secondary">
              <span className="min-w-0 flex-1 break-words">Couldn't load your favorites.</span>
              <Button variant="tertiary" size="small" onClick={() => hostedPaging.loadPage(hostedPaging.page)}>
                Retry
              </Button>
            </div>
          )}
          {!hostedPaging.loadError && hostedPaging.items.length === 0 && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border-structural px-6 py-16 text-center">
              <h2 className="text-base font-semibold">No favorites yet</h2>
              <p className="max-w-md text-sm text-text-tertiary">
                Star an application from any Applications tab to see it here.
              </p>
            </div>
          )}
          {hostedPaging.items.length > 0 && (
            <HostedFavoritesGrid
              items={hostedPaging.items}
              onRefresh={() => hostedPaging.loadPage(hostedPaging.page)}
              pagination={hostedPaging.pagination}
              onPageChange={hostedPaging.loadPage}
            />
          )}
        </div>
      </PageLayout>
    </div>
  )
}
export default HostedApplicationFavoritesPage
```

The error banner reuses `HostedApplicationsPage`'s existing inline-error-with-Retry markup (`src/pages/applications/hosted/HostedApplicationsPage.tsx:90-100`) verbatim for visual consistency — copy it, don't invent new styling.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/applications/hosted/__tests__/HostedApplicationFavoritesPage.integration.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pages/applications/hosted/HostedApplicationFavoritesPage.tsx src/pages/applications/hosted/__tests__/HostedApplicationFavoritesPage.integration.test.tsx
git commit -m "EPMCDME-17379: Add the Applications Favorites tab page"
```

---

### Task 7: Wire the page branch, the redirect, and the route

(The sidebar's visibility gate was wired into Task 5, alongside the registry entry that immediately made the tab appear — see that task's ordering note. This task covers only `ApplicationsPage`'s branch/redirect and `router.tsx`'s route registration.)

**Files:**
- Modify: `src/pages/applications/ApplicationsPage.tsx:29-48`
- Modify: `src/router.tsx` (imports + `applicationRoutes` array, around line 548-553)
- Test: `src/pages/applications/__tests__/ApplicationsPage.test.tsx`
- Test: `src/__tests__/router.applications.test.tsx`

**Interfaces:**
- Consumes: `useHostedFavoritesAccessible` (Task 1), `HostedApplicationFavoritesPage` (Task 6), `HOSTED_APPLICATIONS_FAVORITES` (Task 5), `applicationsRoutes.root` (existing, `src/pages/applications/applicationsRoutes.ts`).
- Produces: `/apps/favorites` is reachable and renders `HostedApplicationFavoritesPage`; direct navigation there redirects to `/apps` when `useHostedFavoritesAccessible()` is false, and never redirects on that signal alone being true (a later `hostedAppsAvailable` flip is explicitly not part of this guard).

- [ ] **Step 1: Write the failing `ApplicationsPage` tests**

In `src/pages/applications/__tests__/ApplicationsPage.test.tsx`, add a mock for `HostedApplicationFavoritesPage` and for `useHostedFavoritesAccessible` alongside the existing `hostedApplicationsStore` mock:
```tsx
vi.mock('@/pages/applications/hosted/HostedApplicationFavoritesPage', () => ({
  default: () => <p>favorites collection</p>,
}))
const favoritesAccessible = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useAssistantPreferenceFlags', () => ({
  useHostedFavoritesAccessible: () => favoritesAccessible.value,
}))
```
```ts
beforeEach(() => {
  hosted.capabilities = { view: true }
  hosted.ensureCapabilities.mockReset()
  vi.mocked(useNavigate()).mockClear()
  favoritesAccessible.value = true // extend the existing beforeEach
})

it('shows the favorites provider at /apps/favorites when favorites are accessible', () => {
  renderAt('/apps/favorites')
  expect(screen.getByText('favorites collection')).toBeInTheDocument()
})

it('redirects /apps/favorites to /apps when favorites are not accessible', async () => {
  favoritesAccessible.value = false
  renderAt('/apps/favorites')
  await waitFor(() => expect(useNavigate()).toHaveBeenCalledWith('/apps', { replace: true }))
})

it('does not redirect away from /apps/favorites when only hostedAppsAvailable (not the stable signal) is false', () => {
  // favoritesAccessible.value stays true; this test documents that the guard reads
  // useHostedFavoritesAccessible, never favoritesStore.hostedAppsAvailable
  favoritesAccessible.value = true
  renderAt('/apps/favorites')
  expect(screen.getByText('favorites collection')).toBeInTheDocument()
  expect(useNavigate()).not.toHaveBeenCalled()
})
```

Also extend the existing `'Applications area boundaries'` `it.each` list — `ApplicationsSidebar.tsx` must still not import from `applications/hosted/`; it doesn't (it imports the hook from `@/hooks/useAssistantPreferenceFlags`, not from `hosted/`), so no change needed there, but re-run that block to confirm.

- [ ] **Step 2: Run `ApplicationsPage` tests to verify the new ones fail**

Run: `npx vitest run src/pages/applications/__tests__/ApplicationsPage.test.tsx`
Expected: the three new tests FAIL; pre-existing tests still PASS.

- [ ] **Step 3: Wire `ApplicationsPage`**

```tsx
import { useHostedFavoritesAccessible } from '@/hooks/useAssistantPreferenceFlags'
import HostedApplicationFavoritesPage from './hosted/HostedApplicationFavoritesPage'
...
const ApplicationsPage = () => {
  const { capabilities } = useSnapshot(hostedApplicationsStore)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const platformPath = platformApplicationsPath()
  const hostedOff = !!capabilities && !capabilities.view
  const platformTab = providerOfPath(pathname) === 'platform'
  const tail = pathname.split('/').filter(Boolean).at(-1)
  const favoritesTab = tail === 'favorites'
  const favoritesAccessible = useHostedFavoritesAccessible()

  useEffect(() => {
    hostedApplicationsStore.ensureCapabilities()
  }, [])
  useEffect(() => {
    if (hostedOff && pathname !== platformPath) navigate(platformPath, { replace: true })
  }, [hostedOff, pathname])
  useEffect(() => {
    if (favoritesTab && !favoritesAccessible) navigate(applicationsRoutes.root, { replace: true })
  }, [favoritesTab, favoritesAccessible, pathname])

  if (favoritesTab) return favoritesAccessible ? <HostedApplicationFavoritesPage /> : null
  if (hostedOff || platformTab) return <PlatformApplicationsPage standalone={hostedOff} />
  return <HostedApplicationsPage />
}
```
(`applicationsRoutes` is already importable from `./applicationsRoutes`; `applicationsRoutes.root === '/apps'`.) Rendering `null` for one tick while `favoritesTab && !favoritesAccessible` is exactly the existing pattern `hostedOff`'s redirect already tolerates (one render before `navigate` fires) — no new flash-of-content risk, since `HostedApplicationFavoritesPage` itself never renders in that branch.

- [ ] **Step 4: Run `ApplicationsPage` tests to verify they pass**

Run: `npx vitest run src/pages/applications/__tests__/ApplicationsPage.test.tsx`
Expected: PASS, all tests including pre-existing ones.

- [ ] **Step 5: Write the failing router test**

In `src/__tests__/router.applications.test.tsx`, import `HOSTED_APPLICATIONS_FAVORITES` and add a row to the `it.each` table:
```ts
['/apps/favorites', HOSTED_APPLICATIONS_FAVORITES],
```
placed in the table before the `:id`-param rows (matching the file's existing ordering of static-then-param routes).

- [ ] **Step 6: Run router test to verify it fails**

Run: `npx vitest run src/__tests__/router.applications.test.tsx`
Expected: FAIL — no route matches `/apps/favorites` yet.

- [ ] **Step 7: Register the route**

In `src/router.tsx`, import `HOSTED_APPLICATIONS_FAVORITES` from `@/constants/routes`, and in the `applicationRoutes` array, insert immediately before the `platform` entry:
```ts
catalogRoute(HOSTED_APPLICATIONS_FAVORITES, `${APPS_PATH}/favorites`),
```

- [ ] **Step 8: Run router test to verify it passes**

Run: `npx vitest run src/__tests__/router.applications.test.tsx`
Expected: PASS.

- [ ] **Step 9: Run the full Applications + Favorites + hooks regression sweep**

Run: `npx vitest run src/pages/applications src/pages/favorites src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts src/__tests__/router.applications.test.tsx`
Expected: PASS across every file in those paths — this is the concrete check that the other five Applications tabs and the global Favorites page are untouched.

- [ ] **Step 10: Typecheck and lint**

Run: `npx tsc --noEmit` and the project's lint script.
Expected: no new errors.

- [ ] **Step 11: Commit**

```bash
git add src/pages/applications/ApplicationsPage.tsx src/router.tsx src/__tests__/router.applications.test.tsx src/pages/applications/__tests__/ApplicationsPage.test.tsx
git commit -m "EPMCDME-17379: Wire the Favorites tab into the Applications page branch and router"
```

---

## Self-Review Notes

- **Spec coverage:** every "Decided design" subsection (Routing/sidebar, Data/rendering, Filters, Gating/403) maps to a task (5+7, 3, 4, 1+7). "What's left to the builder" is resolved concretely: route id/ordering (Task 7), hook shape (Task 3), empty-state copy (Task 6), and the `hostedAppsAvailable` stability question is resolved by the `useHostedFavoritesAccessible` split (Task 1) rather than left as an open check.
- **Review Focus coverage:** redirect-when-disabled → Task 7 Step 3 (`ApplicationsPage`'s stable-signal-only guard); sidebar visibility-when-disabled → Task 5 Step 7; 403-stay-in-place → Task 6 Step 1 (loadError test) + Task 3's `loadError` plumbing; filter-change resets page → Task 6 Step 1; step-back from both call sites → Task 3 (hook-level) + Task 6 (new tab) + Task 3 Step 6 (global page, unmodified existing test); the `HostedCollectionId` type trap → Task 5 Step 4's explicit typecheck requirement.
- **Pre-flight corrections (found when scanning the plan before dispatch, before any task ran):** (1) Task 5's registry change alone would have broken `ApplicationsSidebar.test.tsx`'s existing "five tabs" test one task before Task 7's gate existed — the sidebar gate was moved into Task 5 itself so no task leaves that regression in place. (2) Task 6's tests originally called `renderPage('/apps/favorites')`, which depends on Task 7's router registration — fixed to render `HostedApplicationFavoritesPage` directly under `MemoryRouter`, matching this directory's existing unit-test convention and removing the inverted dependency entirely.
- **Type consistency check:** `UseHostedFavoritesPagingResult` (Task 3) is the same shape consumed in Task 3's own `FavoritesPage` wiring and Task 6's `HostedApplicationFavoritesPage` — `page`, `perPage`, `items`, `pagination: {page, perPage, totalPages}`, `loadError`, `loadPage`, `resetPage` are used identically in both.
- **Correction carried from the spec into this plan:** `HOSTED_FILTERS.shared` is not reused (semantic mismatch); Task 4 builds a small, independent boolean `shared` control instead.
