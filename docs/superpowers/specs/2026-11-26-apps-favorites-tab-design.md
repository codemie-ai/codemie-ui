# Applications → Favorites tab (EPMCDME-17379 PO-review follow-up)

## Intent and why

MR !2372 added a hosted-apps tab to the *global* Favorites page (`/favorites/hosted-apps`),
backed by `GET /v1/preferences/{user_id}/favorites/hosted-applications`. PO review asks for the
same favorites list to also be reachable as a tab *inside* the Applications catalog (`/apps/...`),
the way Assistants and Skills already offer a Favorites tab inside their own catalog pages, not
only on the global Favorites page. This overrides the original story's "no Favorites tab inside
the Applications catalog" non-goal, for this tab only.

This is additive UI wiring onto an existing, working backend contract. No backend change is
required or in scope: `fetchFavoriteHostedApps` already returns a filtered, paginated,
access-checked list, and already degrades correctly (empty list) when hosting is off, the account
is external, or the backend answers 403.

## Goals

- A clearly named "Favorites" tab under Applications, at a direct-linkable `/apps/favorites`
  route, following the catalog's existing tab/route convention.
- Populated from the existing `favoritesStore.fetchFavoriteHostedApps` call — no new store, no
  client-side re-filtering of catalog collections.
- Same card, same actions, same star/suspended treatment, same removal confirmation as every
  other hosted-apps surface.
- The other Applications tabs (My apps, Project, Marketplace, Shared, Platform) are untouched and
  keep working exactly as today.

## Non-goals

- Changing the backend contract, the preferences schema, or the hosted-favorites endpoint.
- Changing the global `/favorites/hosted-apps` page or its behavior.
- A new favorites store, a new access-check layer, or client-side filtering of who can see an app.

## Anti-goals (would mean failure even if "it works")

- Two code paths independently re-implementing "load a page, step back if it's now empty after a
  removal" (one already exists in `FavoritesPage`).
- The new tab becoming reachable, or discoverable in the sidebar, while hosted favorites are
  unavailable (flag off, hosting off, external account, or a 403 recorded by the store).
- Any divergence between the star state shown on this tab's cards and on the card/details page
  elsewhere (should fall out for free from the existing preferences-driven hook; call it out, don't
  reinvent it).

## Constraints

- `ApplicationCollectionId` / `HOSTED_COLLECTIONS` currently assume every non-`platform` tab is a
  *scope* on the generic hosted-catalog listing endpoint (`useHostedApplicationCatalog`,
  `hostedApplicationsStore`). Favorites is a different endpoint and a different store
  (`favoritesStore`). It must not be forced into that scope system.
- `HostedFavoritesGrid` (relocated per the prior decision into `applications/hosted/`) and
  `HostedApplicationCard` / `useHostedCardActions` / `useHostedFavorite` are reused as-is.

## Approaches considered

| Approach | Description | Verdict |
|---|---|---|
| A — sibling tab, own data path (chosen) | Add `favorites` as a new `ApplicationCollectionId`/sidebar tab/route, but branch *before* the generic catalog hook runs and render a dedicated page that calls `favoritesStore.fetchFavoriteHostedApps` directly — mirroring how Assistants/Skills branch their own list pages for `AssistantTab.FAVORITES`/`SkillTab.FAVORITES`. | Matches existing precedent exactly; zero changes to the generic catalog hook/store; no new store. |
| B — make `favorites` a `HostedCollectionId` scope | Teach `HOSTED_COLLECTIONS`/`hostedApplicationsStore`/`useHostedApplicationCatalog` about a `favorites` scope that internally calls the favorites endpoint. | Rejected: forces the generic, well-tested catalog hook to special-case a fundamentally different endpoint/pagination/filter shape; highest regression risk to the other five tabs for no benefit. |
| C — link out to `/favorites/hosted-apps` instead of a real `/apps` route | No new route; sidebar just links to the existing global page. | Rejected: explicitly fails the ask for a direct-linkable `/apps/...` route and an in-catalog tab. |

## Decided design

### Routing and sidebar

- Add `'favorites'` to `APPLICATION_COLLECTION_IDS` (after `shared`, before `platform`) and a
  `favorites` entry to `APPLICATION_COLLECTIONS` (label "Favorites", star icon, its own subtitle).
  This gets it a route via `applicationsRoutes.collection('favorites')` → `/apps/favorites`, and a
  sidebar entry for free from `ApplicationsSidebar`'s existing `APPLICATION_COLLECTION_IDS.map(...)`.
- `ApplicationsSidebar`'s tab visibility filter gains one more condition: the `favorites` tab is
  included only when `useHostedFavoritesEnabled()` is true (same hook the global Favorites page
  and the card's star already use) — mirroring `SkillsNavigation`'s `isFavoritesEnabled` gate.
- `ApplicationsPage` gains a third branch (alongside its existing `hostedOff`/`platformTab`
  branches): when the path resolves to the `favorites` collection, render a new
  `HostedApplicationFavoritesPage` directly — *not* `HostedApplicationsPage`. This keeps
  `useHostedApplicationCatalog`'s scope derivation (which defaults an unrecognized tail to `'mine'`)
  out of the picture entirely; it never sees the favorites route.
- Direct navigation to `/apps/favorites` while disabled redirects to `/apps` (the `mine` tab),
  reusing the same redirect pattern `ApplicationsPage` already applies for `hostedOff`.
- That redirect is driven only by the *stable* part of `useHostedFavoritesEnabled()` — the
  favorites flag, the hosted-applications flag, and the external-account check — all known before
  any request is made. It must **not** be keyed off `hostedAppsAvailable`, which only turns false
  as a result of this tab's own fetch answering 403. A 403 encountered while already on the tab
  must degrade in place (empty state, same as the global Favorites page today), not navigate the
  user away mid-session. These are two different signals that happen to feed the same hook; the
  route guard and the in-page empty state must read them separately.

### Data and rendering

- New `HostedApplicationFavoritesPage` (in `src/pages/applications/hosted/`) owns its own
  `page`/`perPage` state and calls `favoritesStore.fetchFavoriteHostedApps(filters, page, perPage)`
  — the same store method the global page already calls, just a second call site, exactly like
  `SkillsListPage` and the global `FavoritesPage` both call `fetchFavoriteSkills` independently.
- The "step back a page when the last item on it was just removed" logic currently inlined in
  `FavoritesPage.loadHostedPage` is extracted into a small shared hook (e.g.
  `useHostedFavoritesPaging(filters)`, living next to the relocated grid) returning
  `{ page, perPage, items, pagination, loadPage }`. Both `FavoritesPage` (its `hostedApp`/`all`
  branches) and the new tab use it, so the stepping-back behavior exists in exactly one place.
  This is a small, behavior-preserving refactor of existing code, not new scope.
- Rendering reuses the relocated `HostedFavoritesGrid` (cards, actions, dialogs, pagination UI)
  unchanged.
- `HostedApplicationCard`'s Suspended badge and the star's checked state are driven by
  `app.suspended` and `useIsHostedAppFavorited`/preferences respectively — both already correct for
  any list of `HostedApplication`-shaped items, so no extra wiring is needed to keep card and
  details-page star state consistent.

### Filters

The favorites endpoint accepts `project`, `created_by`, `categories`, `shared` (not `status`) via
`buildQuery`. To stay consistent with the rest of the `/apps` catalog — where filters are
URL-driven and bookmarkable, via `HOSTED_FILTERS`'s `read`/`write` pair — the new tab gets its own
small filter bar, `HostedFavoritesFilters`, that:

- Reuses the existing `HOSTED_FILTERS.project` / `.created_by` / `.category` read/write functions
  as-is (no duplicated URL-parsing logic) to read/write `/apps/favorites`'s query string.
- Maps the resulting values onto `FavoritesFilters` (`category` → `categories`, `createdBy` →
  `created_by`, pass-through `project`) before calling `fetchFavoriteHostedApps`.
- Omits `status` entirely — the favorites endpoint has no equivalent, and the filter bar must not
  show a control that silently has no effect.
- **Correction found during planning:** `HOSTED_FILTERS.shared` is *not* reusable here —
  `HostedSharedFilter` (`src/types/entity/hostedApplication.ts:32`) is a three-way sharing *scope*
  (`'private' | 'people' | 'project'`), while the favorites endpoint's `shared` parameter is a
  plain boolean (confirmed server-side: `shared: bool | None` →
  `App.__table__.c.shared.is_(shared)`), matching `FavoritesFilters.shared: boolean | null`. Same
  field name, different concept. `HostedFavoritesFilters` gets its own small boolean `shared`
  control (three radio options — All / Shared with project / Not shared — values
  `null | true | false`) with a few lines of its own URL read/write, not a reuse of
  `HOSTED_FILTERS.shared`'s scope logic.
- Includes free-text search, mapped onto `FavoritesFilters.search`. Every other `/apps` tab and
  the global Favorites page's hosted-apps view both support search, and the endpoint accepts it
  (`buildQuery`'s `search` param); dropping it here would be an unintentional regression rather
  than a deliberate scope cut.

This is a new, small component (not a reuse of `HostedCatalogFilters` wholesale, since that
component is wired to the generic catalog's `HostedCatalogSearch`/`CatalogFilters` shapes), but it
shares its field-level read/write logic with `HostedCatalogFilters` rather than reimplementing it.

**Backend contract — verified, not assumed.** Checked directly against the `codemie` backend repo's
`EPMCDME-17379-favorites` branch: `HostedApplicationCatalog.list_favorites`
(`src/codemie/service/hosted_applications/catalog.py:612`) builds the filtered query (search +
project + categories + created_by + shared, via `_filtered_list_query`/`list_filters`), runs
`COUNT` against that *filtered* subquery for `total`, and only then applies
`.offset(page * per_page).limit(per_page)` on the same filtered query — filters apply before
pagination, so a search/filter term narrows the result set and the result set is what gets paged,
not the other way round. The router
(`src/codemie/rest_api/routers/user_preferences_router.py:191`) exposes exactly `search`,
`project`, `categories`, `created_by`, `shared`, `page`, `per_page` as query params — a 1:1 match
with the UI's existing `buildQuery` param names. There is no `status` param on this endpoint at
any layer, confirming its exclusion above. No backend change is needed and none is made.

### Gating and 403

No new gating logic for *visibility*: `useHostedFavoritesEnabled()` already folds in the
favorites flag, the hosted-applications flag, `hostedAppsAvailable`, and the external-account
check, and the route guard reads only its stable (pre-fetch) part, per "Routing and sidebar" above.

**Empty vs. failed are not the same thing, and the store already tells them apart.**
`fetchFavoriteHostedApps` returns `true` both for a genuine success and for every
intentionally-empty case (feature disabled, external account, a 403 it recognizes as
access-not-available) — in all of those it's correct to show "no favorites yet." It returns
`false` only for a fetch it could not complete for another reason (network error, an unrecognized
error status, a backend `ACCESS_DENIED`/validation error it doesn't swallow). `useHostedFavoritesPaging`
threads this boolean through as e.g. `loadError: boolean`, and `HostedApplicationFavoritesPage`
renders a real "couldn't load, retry" state (reusing `HostedApplicationsPage`'s existing inline
error-banner-with-Retry pattern) when `loadError` is true, instead of the plain empty-state copy.
The global `FavoritesPage` is left exactly as it is today (non-goal) — the hook exposes the signal,
but only the new tab acts on it.

## What's left to the builder

- Exact route id/ordering in `src/router.tsx`'s `applicationRoutes` (a new `catalogRoute(...)`
  entry alongside the existing `mine`/`project`/`marketplace`/`shared` ones, before `platform`).
- Exact prop/return shape of `useHostedFavoritesPaging`.
- Whether `HostedApplicationFavoritesPage` needs its own empty-state copy (likely: reuse
  `HOSTED_COLLECTIONS`-style empty copy pattern, written locally since `favorites` is not a
  `HostedCollectionId`).
- Confirming in code that `fetchFavoriteHostedApps`'s "disabled → return true, empty list" path
  (not a 403) also correctly leaves `hostedAppsAvailable` at its last-known value rather than
  forcing it true/false, so the sidebar tab's visibility is stable.

## Testing

- Navigation: Favorites tab appears in `ApplicationsSidebar` only when enabled; clicking it goes to
  `/apps/favorites`.
- Direct route: loading `/apps/favorites` directly renders the tab when enabled.
- Paging: multi-page favorites list, including the empty-last-page-after-removal step-back,
  exercised through the new shared hook (one test can cover both call sites' contract).
- Removal: unstar → confirmation → list refresh, card/details star state consistent afterward.
- Flag-off / 403: tab hidden from sidebar and route redirects to `/apps` when
  `useHostedFavoritesEnabled()` is false; other Applications tabs remain fully functional.
- Regression: existing `ApplicationsPage`, `ApplicationsSidebar`, `HostedApplicationsPage`, and
  `FavoritesPage` test suites still pass unchanged (aside from the relocation import-path update).
