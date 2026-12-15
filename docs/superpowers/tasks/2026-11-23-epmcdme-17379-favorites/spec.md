> **Superseded in part:** the preferences key and endpoint segment are `hosted_applications` (not `hosted_apps`), the list endpoint takes filters as well as paging, and the Applications → Favorites tab is in scope. Where this spec says `hosted_apps`, read `hosted_applications`.

# EPMCDME-17379 Hosted Apps Favorites - UI spec

Scope: `codemie-ui` only. Backend and docs (AC10) are other repos. Story: `story.md`; research: `technical-analysis.md`; review: `arch-review/arch-review-brief.local.md`.
Size L (22/36), but the UI part is a copy of an existing pattern.

## Goal

A user can star a hosted app on its catalog card and on its details page, and finds the starred apps in a "Hosted apps" section of the existing Favorites page, with paging when there are more than 12. Removal uses the existing confirmation. Assistants, workflows and skills behave as before (AC8).

## Backend contract assumed (not visible in this repo)

Precondition: the UI ships after the backend accepts and returns `hosted_apps`. If it ships first, the star turns off after the PUT response (the response lacks the key).

- A1: preferences `favorites` document gets a new ID-array key `hosted_apps` (string ids). Missing key is read as `[]` everywhere (hook, add, remove). PUT keeps the key.
- A2: list endpoint `GET v1/preferences/{userId}/favorites/hosted_apps?page&per_page=12[&search,...]`, same offset response shape as the other favorites lists (`data.data ?? data`, `page/per_page/pages/total`).
- A3: each item is a full `HostedApplication` (incl. `suspended`, `has_cover`, `publisher`, `categories`, access fields).
- A5 (what the UI relies on the server for): the server alone filters out apps the user cannot read (revoked, private, deleted, purged) and returns a suspended app only to people who manage it (AC5, AC6, D5, D6). The sibling favorites endpoints do not filter, so this is the one new backend control. The UI adds no client-side access filtering. Defensive rule, no extra logic: the UI shows the Suspended mark from the item's own `suspended` flag through the existing card, and treats a missing flag as not suspended.
- A4: the endpoint answers 403 FEATURE_DISABLED when hosting is off (D7); the UI avoids calling it in that case.
- The key literal lives in one constant, `HOSTED_APPS_FAVORITES_KEY`, used in exactly five places: the `UserPreferences.favorites` type key (`as const`), `EMPTY_PREFERENCES`, `EMPTY_FAVORITES`, the star hook, and the list URL (the type-to-key map reads it too). A different backend name is then a one-constant change.

## Behavior

1. **Types, defaults, key map.** Add resource type `hostedApp` and a filter value to `types/entity/favorites.ts`; add optional `hosted_apps` to `UserPreferences.favorites`; add `hosted_apps: []` to `EMPTY_PREFERENCES` (`store/preferences.ts:24`) and `EMPTY_FAVORITES` (`store/favorites.ts:35-39`). The `${resourceType}s` derivation (`favorites.ts:247,267`) is replaced by a two-valued map per type, `{prefsKey, storeKey}`: assistant/workflow/skill keep their plural for both; hostedApp is `{prefsKey: 'hosted_apps', storeKey: 'hostedApps'}`. `addFavorite`/`removeFavorite` use `prefsKey` for the preferences document and `storeKey` for the store list, so the post-save `.filter` in `removeFavorite` hits the real list. Both read the list as `current[prefsKey] ?? []`, so the first star by a user without the key works.
2. **Star state.** New hook `useIsHostedAppFavorited(id)` next to `useAssistantPreferenceFlags`, reading `preferences.favorites.hosted_apps?.includes(id)`. Card and details both derive state from this one snapshot, so a star set on one is shown on the other without extra wiring.
3. **Gating (AC9).** Star, section and tab show only when `useFavoritesEnabled()` and the hosted applications flag are both on. A reactive `useHostedApplicationsEnabled` hook is added in `hooks/useFeatureFlags.ts` over `FEATURE_FLAGS.HOSTED_APPLICATIONS`. No new flag (D4).
4. **Card star (AC1, AC4).** `HostedApplicationCard.tsx` renders `FavoriteButton` in the top-right area next to the overflow menu, inside a click/keydown-stopping wrapper like `AssistantCard.tsx:347-369`. Star on -> `addFavorite('hostedApp', id, name)` immediately; star off -> `RemoveFavoriteConfirmPopup`, then `removeFavorite` and the caller's reload callback. `loading` is passed to the button while a toggle is in flight, so two quick toggles cannot overwrite each other.
5. **Details star (AC1, AC2, AC4).** `HostedDetailsActions.tsx` gets the same star, `loading` and popup, wired like `AssistantDetailsActions.tsx:57-62`.
6. **Store.** `favoritesStore` gains `hostedApps` list, pagination and `fetchFavoriteHostedApps(filters, page = 0)`, mirroring `fetchFavoriteSkills`. It is part of the same `fetchFavorites` fan-out, but isolated: the check "hosted flag on and capabilities `view`" lives inside it (returns without a request when off), the call uses `skipErrorHandling`, and it catches its own failure without writing the shared `error` or clearing the shared `loading`. So a 403 raises no toast and does not blank the other sections.
7. **Favorites page (AC3, AC4, AC6).** `FavoritesPage` adds a "Hosted apps" section (title `HOSTED APPS`) to the All view, shown when non-empty and counted in `hasAny`, plus a sidebar tab "Hosted apps" with route `/favorites/hosted-apps` under the existing `FeatureGuard`. The fetch effect depends on the reactive hosted hook value, so a flag arriving late triggers the fetch. Items render with `HostedApplicationCard` (cast to `HostedApplication`). The page passes `handleRefresh` as the card's reload/`onChanged` callback, so both unstarring and menu actions (delete, suspend) refresh the list; before building, verify that the card menu and capabilities loading work outside the catalog.
8. **Paging (AC3).** The Hosted apps section, in both the All view and its own tab, renders the existing `components/Pagination` (`currentPage` zero-based, `totalPages` from the store's `hostedAppsPagination.pages`, `perPage` 12, `setPage` calls `fetchFavoriteHostedApps(filters, page)`). Controls show only when `pages > 1`. Page state is local to the section; changing filters resets it to 0. If a refresh leaves the current page empty and `page > 0`, the page steps back to the last page. Other sections are unchanged (fixed page 0, no controls). Existing test `FavoritesPagePagination.integration.test.tsx:82` ("narrowed: no pagination UI in production") still holds for assistants, skills and workflows and for hosted lists of 12 or fewer; it needs a renamed scope and a new hosted case (more than 12 items -> Next loads `page=1`, controls absent at 12 or fewer). Tests are written only on explicit request.

## Acceptance criteria (UI)

- AC1: with the star off, clicking it on a hosted card adds the app, and the card star and the details-page star both show active (details checked after opening it; card checked after reload).
- AC2: clicking the star on the details page toggles it, and the catalog card shows the same state after reload; the reverse holds for a toggle on the card.
- AC1/AC2 also hold for a user whose preferences have no `hosted_apps` key: the first star works.
- AC3: the Favorites page shows a "Hosted apps" section and tab with cards consistent with the catalog. With more than 12 favorites the section shows page controls: from page 1 the user can reach page 2 and see the 13th item; with 12 or fewer no controls show.
- AC4: unstarring on the card, details page or Favorites page shows the existing confirmation. Confirming removes it from the star state and, on the Favorites page, from the list without a reload.
- AC5/AC6: the UI lists exactly what the server returns (backend precondition A5); suspended items show the Suspended mark; nothing is filtered client-side.
- AC8: assistant, skill and workflow favorites are unchanged, and toggling them keeps `hosted_apps` intact (pin flows send only `pinned_assistants`, `store/assistants.ts:1132,1151`).
- AC9: with the hosted flag off, no star, section or tab shows and no hosted favorites request is made; with hosting off server-side, no error toast or page error appears from the hosted fetch.

## Non-goals

- Backend, access filtering, 403 behavior implementation, docs (AC10).
- Client-side access filtering of favorites items.
- ~~Favorites tab or filter inside the Applications catalog (NG1).~~ Superseded: the tab is built (see story.md D-PO).
- Cleanup of dead favorites (NG2); other entity types (NG3); pinning hosted apps (NG4).
- Test-harness coverage (NG5); two-tab merge (NG6).
- Refactoring the per-entity duplication in `favoritesStore` / `FavoritesPage` into a generic mechanism (accepted cost: each new entity touches about 10 places; no follow-up named).
- Paging controls for the assistant, skill and workflow sections.
- Writing tests unless explicitly requested (AGENTS.md); existing tests with three-key preferences keep working because `hosted_apps` is optional and read as `?? []`.

## Decisions

- Preferences key and endpoint segment `hosted_apps` over `hosted_applications` or `hostedApps`, because the backend name is unknown; held in one constant used in five places.
- Two-valued type-to-key map `{prefsKey, storeKey}` over a single-valued map, because the preferences key and the store list name differ for hosted apps.
- Missing `hosted_apps` read as `[]` in add, remove and the hook, over hook-only, so the first star works.
- Paging controls on the Hosted apps section only, reusing `components/Pagination`, over leaving the fixed first 12 or adding paging to every section - user
- Hosted fetch inside the `fetchFavorites` fan-out with its own flag-and-capabilities check, `skipErrorHandling` and local catch, over a separate flag-only fetch, so shared loading and error stay untouched.
- UI relies on server-side access filtering and the item's `suspended` flag, with no client-side filter, over a client filter - user
- Sidebar tab and route for hosted apps over an All-view section only, to match the existing three entities.
- Reactive `useHostedApplicationsEnabled` hook over the non-reactive `isHostedApplicationsEnabled`.
- `HostedApplicationCard` for favorites over a generic `FavoriteItem` card, with `handleRefresh` as its reload callback.
- UI ships after the backend over shipping first, because an unknown key makes the star revert.

## Open risks

- Backend key, URL, paging shape, item fields and that PUT keeps `hosted_apps` (A1-A3) are unconfirmed; confirm with the parallel backend agent.
- A5 is unconfirmed: if the hosted favorites endpoint does not filter unreadable apps and return suspended ones only to managers, AC5/AC6 fail and the UI cannot compensate.
- It is unverified that `HostedApplicationCard`, `useHostedCardActions` and `ensureCapabilities` work on the Favorites page.
- Hosted paging refetches only the hosted list; with server-side filtering the page count can shrink between requests, handled by the step-back rule.
