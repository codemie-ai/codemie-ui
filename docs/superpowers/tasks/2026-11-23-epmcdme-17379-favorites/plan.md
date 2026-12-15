# EPMCDME-17379 Hosted Apps Favorites (UI) Implementation Plan

**Goal:** star a hosted app on its card and details page, and list starred apps in a paged "Hosted apps" section and tab of the Favorites page.

**Source:** `spec.md`, `technical-analysis.md` (same dir). Frontend only; the backend contract A1-A5 in the spec is assumed. Copy the assistant/skill favorites pattern, add no new mechanism.

**Conventions:** Commit per task using the repository's existing convention (ticket key EPMCDME-17379 in the subject). Every new file carries the repo licence header. Do not run the whole quality gates or browser checks here; later stages own them.

---

### Task 1: Types, key constant, defaults, add/remove, hooks

**Files:** `src/types/entity/favorites.ts`, `src/store/preferences.ts:24`, `src/store/favorites.ts:33-39,244-279`, `src/hooks/useFeatureFlags.ts:78-88`, `src/hooks/useAssistantPreferenceFlags.ts`

- Export `HOSTED_APPS_FAVORITES_KEY = 'hosted_apps'` (`as const`) from `src/constants/favorites.ts`. Use it for the optional `UserPreferences.favorites` key, `EMPTY_PREFERENCES`, `EMPTY_FAVORITES` (both `[]`), the star hook and the list URL (task 2).
- Add `ResourceType.HOSTED_APP = 'hostedApp'` and a `FavoriteFilter` value `'hostedApp'`.
- In `favorites.ts` replace the two `` `${resourceType}s` `` derivations (:247,:267) with a `RESOURCE_KEYS` map `{prefsKey, storeKey}` per type (hostedApp: `hosted_apps` / `hostedApps`). Read the list as `current[prefsKey] ?? []`; use `prefsKey` for the PUT document and `storeKey` for the post-save `.filter`. Add `hostedApp` to the toast name lookup using the passed `resourceName` (no store lookup).
- Add `useHostedApplicationsEnabled` over `FEATURE_FLAGS.HOSTED_APPLICATIONS` next to `useFavoritesEnabled`.
- Add `useIsHostedAppFavorited(id)` beside `useIsAssistantFavorited`, reading `preferences?.favorites?.[HOSTED_APPS_FAVORITES_KEY] ?? []`.

Test-first: yes — `store/__tests__/favorites.test.ts`: with preferences lacking `hosted_apps`, `addFavorite('hostedApp','a1','App')` PUTs `favorites.hosted_apps = ['a1']` and keeps the other three keys; `removeFavorite('hostedApp','a1')` PUTs without `a1` and does not throw when `favoritesStore.hostedApps` holds it.

### Task 2: Hosted favorites list in the store

**Files:** `src/store/favorites.ts:56-118,148-167`

- Add `hostedApps: FavoriteItem[]` and `hostedAppsPagination` (same shape as the others) to the type and initial state; include `hostedApps` in the concatenated `favorites` array.
- Add `fetchFavoriteHostedApps(filters, page = 0, perPage = 12)` mirroring `fetchFavoriteWorkflows`, with these differences: first return (set `hostedApps = []`) unless `isHostedApplicationsEnabled()` and, after `await hostedApplicationsStore.ensureCapabilities()`, `capabilities?.view` is true; GET `v1/preferences/${userId}/favorites/${HOSTED_APPS_FAVORITES_KEY}?${query}` with `{ skipErrorHandling: true }`; catch its own failure and set `hostedApps = []`; never write the shared `error` or `loading`.
- Add it to the `Promise.all` in `fetchFavorites`.

Test-first: yes — `favorites.test.ts`: with the flag off no request to `favorites/hosted_apps` is made; a 403 leaves `error` null and the other three lists populated; a 200 fills `hostedApps` and `hostedAppsPagination.totalPages`.

### Task 3: Star on the hosted card

**Files:** `src/pages/applications/hosted/HostedApplicationCard.tsx:35-38,133-144`

- Add optional prop `onFavoriteChanged?(): void`. Compute `showStar = favoritesEnabled && hostedEnabled` from `useFavoritesEnabled()` and `useHostedApplicationsEnabled()`; state from `useIsHostedAppFavorited(app.id)`; local `showRemoveFavorite` state and `favoriteLoading` state.
- In `topRight`, render `FavoriteButton` (with `loading`) beside the existing `NavigationMore`, inside a click/keydown-stopping wrapper as at `AssistantCard.tsx:347-369`. Star on -> `RemoveFavoriteConfirmPopup` (`entityName={app.name}`); star off -> `favoritesStore.addFavorite('hostedApp', app.id, app.name)`. Confirm -> `await removeFavorite('hostedApp', app.id)` then `onFavoriteChanged?.()`. Render the popup as `AssistantCard.tsx:371-380` does.
- `topRight` currently renders only when the menu is non-empty; keep the menu behaviour unchanged when the star is hidden.

Test-first: yes — `hosted/__tests__/HostedApplicationCard.test.tsx`: with both flags on, clicking the star calls `addFavorite('hostedApp', id, name)` and does not navigate; with the app favorited, clicking opens the confirm popup and confirming calls `removeFavorite` and `onFavoriteChanged`; with the hosted flag off no star renders.

### Task 4: Star on the hosted details page

**Files:** `src/pages/applications/hosted/HostedDetailsActions.tsx:38-69`

- Same gating, hook, `loading`, add and confirm-remove wiring as task 3, following `AssistantDetailsActions.tsx:57-62`. Place the `FavoriteButton` in the actions row before the overflow menu. No reload callback is needed (state derives from the shared snapshot).

Test-first: yes — `HostedApplicationDetails.integration.test.tsx`: with preferences containing the app id the star reads "Remove from favorites"; clicking it opens the confirm popup; with `hosted_apps` absent clicking adds it and the label flips to "Remove from favorites".

### Task 5: Favorites page section, tab, route and paging

**Files:** `src/pages/favorites/FavoritesPage.tsx:58-257`, `src/pages/favorites/components/FavoritesNavigation/FavoritesNavigation.tsx:28-56`, `src/router.tsx:948-969`, new `src/pages/favorites/components/HostedFavoritesGrid.tsx`

- New `HostedFavoritesGrid` (props: `items`, `onRefresh`, `pagination`, `onPageChange`): calls `hostedApplicationsStore.ensureCapabilities()` on mount; calls `useHostedCardActions({ isCurrent: () => mounted, onChanged: onRefresh, onError: toaster.error })`; renders `HostedApplicationCard` per item (cast `as unknown as HostedApplication`) with `menuItems={actions.menuItems(app)}`, `onFavoriteChanged={onRefresh}`, plus the hook's dialogs node; renders `components/Pagination` (`currentPage`, `totalPages`, `perPage=12`, `setPage`) only when `totalPages > 1`.
- `FavoritesPage`: add `hostedApps`/`hostedAppsPagination` to the snapshot, `hostedPage` local state (reset to 0 when `allFilters` change), and `hostedEnabled` from `useHostedApplicationsEnabled()`. Add a `'hostedApp'` branch to the fetch effect and `handleRefresh` (`fetchFavoriteHostedApps(allFilters, hostedPage)`); add `hostedEnabled` and `hostedPage` to the effect dependencies. In `handleRefresh`/page change, when the refreshed page is empty and `hostedPage > 0`, step back one page. Add `hostedApps.length > 0` to `hasAny` and a `HOSTED APPS` section in the All view; add the `'hostedApp'` content branch (empty -> "No favorites found."). Section and tab render only when `useFavoritesEnabled()` and `hostedEnabled`. The All view reuses `allFilters`; the hosted tab uses the same `FavoritesAllFilters` sidebar.
- `FavoritesNavigation`: add tab `{ id: 'hostedApp', name: 'Hosted apps', url: '/favorites/hosted-apps' }`, shown only when the hosted flag is on (pick an existing app/diagram icon).
- `router.tsx`: add `favorites-hosted-apps` route `favorites/hosted-apps` -> `<FavoritesPage filter="hostedApp" />` inside the existing `FeatureGuard` group.
- `FavoritesPagePagination.integration.test.tsx:82`: rename the scope to assistants, skills and workflows only.

Test-first: yes — new case in `FavoritesPagePagination.integration.test.tsx`: with 13 hosted favorites over two pages, the Hosted apps section shows page controls and Next requests `favorites/hosted_apps?page=1&per_page=12` and shows the 13th item; with 12 or fewer no controls render; with the hosted flag off no hosted request is made and no tab renders.

---

## Review notes folded in

- Per-type `{prefsKey, storeKey}` map and `?? []` reads: task 1 (AR-1, AR-2).
- Isolated, flag-and-capabilities-gated fetch inside the fan-out: task 2 (AR-3); reactive effect dependency: task 5.
- `loading` on the star while a toggle is in flight: tasks 3, 4 (plan note). `FavoriteButton` takes `loading`; if a caller needs its own in-flight state, keep it local to the card/actions.
- `handleRefresh` as card `onChanged` and `onFavoriteChanged`, capabilities loaded on the page: task 5 (AR-6).

negative-constraints: honoured. No client-side access filtering (tasks 2, 5 render exactly what the server returns). No paging controls for assistants, skills or workflows (task 5 touches only the hosted section). No generic favorites refactor (per-entity copy). No new feature flag (tasks 1, 3, 5 reuse existing flags). No docs, backend, Applications-catalog favorites tab, pinning or other entity types.
