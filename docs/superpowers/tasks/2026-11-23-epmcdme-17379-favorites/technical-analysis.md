# Technical Research

**Task**: favorites hosted-applications assistants favorites-page (EPMCDME-17379, UI only)
**Generated**: 2026-11-23
**Research path**: codegraph

---

## 1. Original Context

Implement EPMCDME-17379 "Hosted Apps Favorites" in THIS repo (codemie-ui, frontend only; backend is built in parallel by another agent). User instruction: copy the existing Favorites behaviour of the Assistant card and Assistant details screen (star toggle, removal confirmation, Favorites page section with paging) for hosted applications. Full ticket text (verbatim, incl. AC1-AC10, decisions D1-D8, out of scope) is in /Users/Andrada_Anca/work/codemie-dev/codemie-ui/docs/superpowers/tasks/2026-11-23-epmcdme-17379-favorites/jira-ticket.local.md; the approved story is story.md and a prior multi-repo analysis (backend-oriented, may be stale for UI) is jira-technical-analysis.local.md in the same dir. Focus on UI: shared favorites store/star button, assistant card + details star wiring, FavoritesPage sections/paging, hosted application card/details pages, hosted apps API/types/feature flag (hosted applications flag + favorites flags), user preferences/favorites types, docs pages mentioning favorites if in this repo, and existing tests. Note which backend contract (endpoints/preferences field name for hosted app favorites) the UI must assume and whether it can be seen in this repo.

(feature_area: favorites hosted-applications assistants favorites-page)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: a user stars an item and the mark persists**
- `src/store/preferences.ts:21-63` `preferencesStore`: holds `preferences`; `fetchPreferences` GET `v1/preferences/{userId}`; on 404 PUTs `EMPTY_PREFERENCES` (hard-coded `favorites: {assistants, workflows, skills}`, :24); `putPreferences` PUT `v1/preferences/{userId}` and replaces `preferences` with the response. Consumers: 16 files incl. `store/assistants.ts`, `store/favorites.ts`, `hooks/appLevel/useInitialDataFetch.tsx`, `PinnedAssistantsEditPopup.tsx`.
- `src/store/favorites.ts:244-279` `addFavorite/removeFavorite(resourceType, id, name?)`: key derived as `` `${resourceType}s` `` (:247, :267); builds the whole `favorites` object, PUTs it; on failure toasts and returns. Success toast "Added to favorites..." uses a name lookup map keyed by the three `ResourceType`s (:255-259) unless `resourceName` is passed. `removeFavorite` then filters the item out of `favoritesStore[key]` and `favoritesStore.favorites` (:275-278). `EMPTY_FAVORITES` (:35-39) is a second hard-coded three-key default.
- `src/types/entity/favorites.ts:16-58`: `ResourceType` = assistant|workflow|skill; `FavoriteFilter = 'all' | ResourceType`; `UserPreferences.favorites` typed with the three keys; `FavoriteItem` flat union (no hosted fields: `has_cover`, `suspended`, `publisher`, `artifact_kind`).
- Star state hooks, one per entity, each `preferences.favorites.<key>.includes(id)`: `src/hooks/useAssistantPreferenceFlags.ts:30-33`, `src/hooks/useSkillWorkflowPreferenceFlags.ts:24-32`. The first has a test (`src/hooks/__tests__/useAssistantPreferenceFlags.integration.test.ts`); the second is only covered through `SkillCard.test.tsx`.
- `src/components/FavoriteButton/FavoriteButton.tsx:31-57`: generic star (`isFavorited`, `onToggle`, `loading`), aria-label "Add to favorites"/"Remove from favorites", stops click propagation. `RemoveFavoriteConfirmPopup.tsx:28` ("Remove from favorites" ConfirmationModal; props `entityName, visible, onCancel, onConfirm`). Both used by `AssistantCard.tsx:358,371`, `AssistantDetailsActions.tsx` (~:184,:189,:220), `WorkflowCard.tsx`, `SkillCard.tsx:24-25`.
- Assistant card wiring (the pattern to copy): `AssistantCard.tsx:86-91` `useFavoritesEnabled()` + `useIsAssistantFavorited(id)` + local `showRemoveFavorite` state; `topRight` slot renders `<FavoriteButton>` inside a `div` that stops click/keydown propagation (:347-369); star on -> `setShowRemoveFavorite(true)`, star off -> `favoritesStore.addFavorite('assistant', id)`; confirm -> `await removeFavorite` then `reloadAssistants?.()` (:371-380).
- Assistant details wiring: `AssistantDetailsActions.tsx:57-62` same flags/hooks/state, same add/confirm-remove calls.

**Purpose B: a user lists favorites (Favorites page)**
- `src/store/favorites.ts:109-242`: per-entity arrays (`assistants/skills/workflows`), per-entity `*Pagination`, three near-identical `fetchFavorite*` GETting `v1/preferences/{userId}/favorites/{assistants|skills|workflows}?page&per_page=12[&search,created_by,shared,visibility,project,categories]`; response read as `data.data ?? data`, `page/per_page/pages/total`. `fetchFavorites` fans out with `Promise.all` to the three and concatenates into `favorites` (:148-167); any rejection inside the three is swallowed per-fetch (each sets `error`).
- `src/pages/favorites/FavoritesPage.tsx:58-270`: `filter: 'all'|'assistant'|'skill'|'workflow'`; if/else chains for fetch (:92-108), refresh (:110-115), sidebar filters (:170-199), content (:201-257); "all" view shows sections titled `ASSISTANTS`/`SKILLS`/`WORKFLOWS` only when non-empty (:206-232), empty -> "No favorites found."; `hasAny` (:207) lists three arrays explicitly. Items cast via `as unknown as Assistant|Skill|Workflow`. Cards get `reload*={handleRefresh}`.
- `src/pages/favorites/components/FavoritesNavigation/FavoritesNavigation.tsx:28-56`: sidebar tabs All/Assistants/Skills/Workflows (urls `/favorites[/assistants|skills|workflows]`).
- `src/router.tsx:941-969`: four routes under `FeatureGuard featureFlags=[FAVORITES, FAVORITES_PAGE]`; no `/favorites/applications` route exists.
- `src/pages/favorites/components/FavoritesAllFilters.tsx:34-128`: search, project, created_by filters for the "all" view; `FavoritesFilters` (`types/entity/favorites.ts:60-68`) + `src/constants/favorites.ts` initial state (12 consumers).
- `src/pages/favorites/hooks/useFavoritesNavigation.ts:26-54`: view/export handlers per entity (assistant route, skill route); no hosted handler.
- Paging: the page has NO pagination UI. `FavoritesPagePagination.integration.test.tsx:82` is titled "narrowed: no pagination UI in production" and asserts no Page/Previous/Next buttons and a fixed `page=0&per_page=12` fetch for all/assistant/skill views; all items the API returns are rendered (25 shown in the test). Store `*Pagination` fields are populated but not read by the page.

**Purpose C: hosted apps today**
- Catalog store `src/store/hostedApplications.ts`: `ROOT = 'v1/hosted-applications'` (:49); `loadApplications(append)` uses cursor pagination (`next_cursor`, `limit: CATALOG_PAGE_SIZE`, :394-408); `ensureCapabilities` (:347) short-circuits to `view:false` when `isHostedApplicationsEnabled()` is false and never calls the API.
- Card `src/pages/applications/hosted/HostedApplicationCard.tsx:84-160`: `Card` with `topRight` = `NavigationMore` overflow menu (from `menuItems`) when menu non-empty; "Suspended" cover badge when `isSuspended(app)` (:104); card click navigates to view or details. Rendered by `HostedCatalogResults.tsx`. No star, no favorites reference anywhere under `src/pages/applications/`.
- Details `HostedApplicationDetails.tsx:51-160` -> `HostedDetailsActions.tsx:38-69` (Open, Edit buttons + `NavigationMore` menu). No star.
- Actions `useHostedCardActions.tsx:68-153` (menu items, dialogs, `onChanged` refresh); `hostedAccess.ts:21-83` is "the only module that reads the access fields".
- Type `src/types/entity/hostedApplication.ts:72-105` `HostedApplication` (id string, `publisher.display_name`, `suspended`, `has_cover`, `categories` ...). Differs from `FavoriteItem`.
- Platform apps (`src/pages/applications/components/ApplicationCard.tsx`, `src/types/entity/application.ts`) are a different entity (v1/applications), not hosted.

**Other touched code**: `src/hooks/useFeatureFlags.ts:78-88` (`useFavoritesEnabled`, `useFavoritesPageEnabled`; no hosted hook, hosted flag read via `isHostedApplicationsEnabled`, `src/utils/featureFlags.ts:62`), `src/constants/featureFlags.ts:23,25,58`, `src/pages/workflows/hooks/useFavoriteWorkflows.ts`, `useAssistants.tsx:47` (per-section Favorites tabs; none exist for hosted, NG1).

### Decisions Already in the Code
- Favorites = ID arrays inside one preferences document, keyed by entity plural; toggled client-side by full-document PUT (`store/favorites.ts:244-262`). Alternative: per-item endpoint; reason none found. Concurrent-tab last-write-wins (D8 accepts).
- Convention: resource type -> plural key by string concat (`favorites.ts:247`); a new type `'hostedApplication'` would not derive a sensible key (Speculative: key name is a contract, see Section 8-style note below).
- Convention: star shown only when `useFavoritesEnabled()`; remove always goes through `RemoveFavoriteConfirmPopup`; add is immediate (`AssistantCard.tsx:357-379`).
- Convention: star state derived from `preferencesStore` snapshot at render (hooks above; EPMCDME-16337 task dir documents the star-after-refresh fix).
- Convention: favorites lists read per-entity responses as `data.data ?? data` with offset pagination; hosted catalog uses cursor pagination (different shape).
- Data direction: hosted favorites list needs per-user access filtering server-side; the existing favorites list endpoints return what they find. UI trusts the server (no client filter on favorites items).
- Hosted pages gate on capabilities (`view`) not on the raw flag, and redirect to platform apps when off (`useHostedFeatureRedirect.ts:38-44`).

### Task Statements Checked Against the Code
- "Assistants, workflows and skills share one favorites store ... star button toggles by saving the whole favorites document back" - holds (`favorites.ts:244-262`, `preferences.ts:59-62`).
- "The shared Favorites page and the per-section 'Favorites' tabs list them" - holds (`FavoritesPage.tsx`; tabs in assistants/skills/workflows).
- "Hosted apps have no favorites: no star on card or details, no Favorites section" - holds (nothing under `src/pages/applications/` or `src/store/hostedApplications.ts` references favorites).
- AC3 "the list can be paged" / user instruction "section with paging" - contradicted for the current Favorites page: no paging UI exists and its test asserts none (`FavoritesPagePagination.integration.test.tsx:82-130`); store holds pagination state only. Hosted API itself is cursor-paged.
- AC9 "existing favorites flags keep gating Favorites page; hosted flag gates hosted section/star" - holds as to mechanisms: `FeatureGuard` on routes (`router.tsx:944`), `useFavoritesEnabled` on stars, `isHostedApplicationsEnabled`/capabilities for hosted. No new flag needed in code.
- AC4 "existing removal confirmation" - holds: `RemoveFavoriteConfirmPopup` is generic (entityName prop).
- AC6 "same Suspended mark the catalog shows" - holds: `HostedApplicationCard.tsx:104` shows it from `app.suspended`; the favorites response must carry `suspended` (unverified, backend).
- AC10 docs pages - unverified here: no user-guide/FAQ/feature-config doc in this repo (only `.ai-run/guides/components/reusable-components.md:192` lists FavoriteButton). Prior analysis puts them in the `docs` repo.
- "backend built in parallel": backend contract for UI is unverified (see Section 8).

### Consumers of Changed Contracts
- `ResourceType` / `FavoriteFilter` (`types/entity/favorites.ts`): `AssistantCard.tsx:363,376`, `AssistantDetailsActions.tsx`, `WorkflowCard.tsx`, `SkillCard.tsx`, `FavoritesPage.tsx`, `FavoritesNavigation.tsx`, `store/favorites.ts`.
- `UserPreferences.favorites` shape: `preferences.ts:24`, `favorites.ts:35-39,246-268`, the `useIs*Favorited` hooks, tests mocking preferences (`AssistantsListPage.integration.test.tsx`, `AssistantDetailsPage.integration.test.tsx`, `WorkflowsListPage.integration.test.tsx`, `useAssistantPreferenceFlags.integration.test.ts`). Fixtures with only three keys would read `favorites.<new key>` as undefined (hooks use `?.` / `?? []` for the array in existing hooks).
- `FavoritesStoreType` / `fetchFavorites` fan-out: `FavoritesPage.tsx:59,94,111`, `favorites.test.ts`, `useFavoriteWorkflows.ts`, `useAssistants.tsx`, `SkillsListPage.tsx`.
- `FavoritesPage` `hasAny` and "all" view sections: `FavoritesPage.tsx:207-232`; the router `favoritesRoutes` (4 routes).
- `PUT v1/preferences/{id}` body: sent by `addFavorite/removeFavorite` and by pin handling in `store/assistants.ts` (spreads the existing favorites?). Not verified whether pin flows send `favorites` back intact; a client that omits a key the backend now has would be a consumer concern (backend-side `extra='ignore'` per prior analysis, unverified here).

### Architecture and Layers Affected
Stores (`preferences`, `favorites`, `hostedApplications`), types (`entity/favorites`, `entity/hostedApplication`), hooks (`useAssistantPreferenceFlags` family, `useFeatureFlags`), shared component (`FavoriteButton`), pages (`pages/favorites`, `pages/applications/hosted`), router.

### Integration Points
`favoritesStore` -> `assistantsStore/skillsStore/workflowsStore` (name lookup for toast), `userStore.user.userId`, `preferencesStore`. Hosted card/details -> `useHostedCardActions` (`onChanged` reload). FavoritesPage -> card components of each entity.

### Patterns and Conventions
valtio `proxy` stores + `useSnapshot`; per-entity cards own their star state and remove-confirm local state; `reload*` callbacks refresh the Favorites page after removal; license header on every file; tests colocated in `__tests__` (vitest + RTL, `mockAPI`/`renderPage` from `@/test-utils/integration`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management, component-patterns, testing-patterns, api-integration, routing-patterns, quality-gates, reusable-components). Only `reusable-components.md:192` mentions favorites (FavoriteButton). No user guide, FAQ or feature-configuration doc in this repo.

### Architectural Decisions
None for favorites. Prior task notes: `docs/superpowers/tasks/2026-11-11-epmcdme-16337-favorite-star-after-refresh/`, `2026-10-22-epmcdme-16031-pinned-assistant-after-refresh/`.

### Derived Conventions
See Section 2 Patterns. AGENTS.md: tests only when explicitly asked; run quality gates one at a time; commit needs a ticket key.

---

## 4. Testing Landscape

### Existing Coverage
- `src/store/__tests__/favorites.test.ts` (store add/remove/fetch).
- `src/pages/favorites/__tests__/FavoritesPagePagination.integration.test.tsx` (all/assistant/skill/workflow views; fixed page 0 / per_page 12; no paging UI).
- `src/pages/favorites/components/__tests__/FavoritesAllFilters.test.tsx`.
- `AssistantCard.test.tsx`, `AssistantList.test.tsx` (star/confirm), `SkillCard.test.tsx`, `useAssistantPreferenceFlags.integration.test.ts`.
- Hosted: `hosted/__tests__/HostedApplicationCard.test.tsx`, `HostedApplicationDetails.integration.test.tsx`, `hostedAccess.test.ts`, `hostedCollections.test.ts`, `store/__tests__/hostedApplications.integration.test.ts`, `src/__tests__/router.applications.test.tsx`.
- No test for `FavoritesPage` hosted behaviour, `FavoritesNavigation`, `useFavoritesNavigation`, `AssistantDetailsActions` (no tests within 3 hops), or `useSkillWorkflowPreferenceFlags` directly.

### Testing Framework and Patterns
vitest + React Testing Library; `@/test-utils/integration` (`renderPage`, `mockAPI`); global fetch mock returns `user_id: 'test-user-id'` for `v1/user`.

### Coverage Gaps
`FavoritesPage` has no component test beyond the pagination file; `FavoritesNavigation` untested; hosted card has no star tests (none exist yet).

---

## 5. Configuration and Environment

### Environment Variables
None found for favorites in this repo.

### Configuration Files
`src/constants/featureFlags.ts:23` `FAVORITES: 'features:favorites'`, `:25` `FAVORITES_PAGE: 'features:favoritesPage'`, `:58` `HOSTED_APPLICATIONS: 'features:hostedApplications'`. Reading: reactive `useFeatureFlag` (`useFeatureFlags.ts:64`), non-reactive `isFeatureEnabled`/`isHostedApplicationsEnabled` (`utils/featureFlags.ts:44,62`). Flags come from `v1/config` (`appInfoStore.configs`).

### Feature Flags and Deployment Concerns
No `useHostedApplicationsEnabled` hook exists. Hosted page capability `view` (`/v1/hosted-applications/capabilities`) also reflects deployment readiness, not just the flag (`useHostedFeatureRedirect.ts`).

---

## 6. Risk Indicators

- Paging mismatch: AC3/user instruction say "paging", but Favorites page has no paging UI and a test pins "no pagination controls"; hosted API list pagination style is unknown (page/per_page as for other favorites vs cursor as in catalog). See Section 2 "Task Statements".
- Contract unseen: the preferences field name and list endpoint for hosted favorites are not in this repo; whichever name the backend picks must be mirrored in `UserPreferences`, `EMPTY_PREFERENCES`, `EMPTY_FAVORITES`, hooks and the list URL (5+ hard-coded places).
- `addFavorite/removeFavorite` derive the key by `${resourceType}s`; Speculative: a hosted type whose plural differs from the backend key does not fit that derivation.
- `FavoriteItem` lacks hosted fields (`suspended`, `has_cover`, `publisher`); the hosted card needs a full `HostedApplication`, and the page casts items with `as unknown as` (type-safety is not a guard).
- Hosted card/details actions go through `useHostedCardActions` (card refresh `onChanged`); the Favorites page needs a refresh callback equivalent to `handleRefresh` (`FavoritesPage.tsx:110`) and no store reload exists on that page for hosted.
- Hosted gating differs from favorites gating (capabilities/redirect vs `FeatureGuard`); AC9 needs both flags consistent on stars (card, details) and the section.
- Per-entity duplication: every new entity adds a copy to `favoritesStore`, `FavoritesPage` if/else chains, `FavoritesNavigation`, `useFavoritesNavigation`, the hooks. The prior ticket analysis asked for reuse over copy-paste.
- `fetchFavorites` uses `Promise.all` of three fetches that each swallow errors and share `loading`; Speculative: a fourth fetch failing (e.g. 403 FEATURE_DISABLED) sets `error` for the whole store.
- Existing "narrowed" pagination test will break if paging UI is added to the shared page.
- Docs (AC10) are outside this repo.
- Every existing mechanism for the same purpose is kept (generic star + confirm popup + preferences PUT): task statements keep them in place (Section 2).

---

## 7. Summary for Complexity Assessment

Favorites in the UI is one shared mechanism with per-entity copies. A preferences document (`preferencesStore`) holds ID arrays, `favoritesStore.addFavorite/removeFavorite` PUT the whole document, a generic `FavoriteButton` plus `RemoveFavoriteConfirmPopup` give the star and confirmation, and each entity card (Assistant, Skill, Workflow) wires them itself using a per-entity `useIs*Favorited` hook. The Favorites page lists per-entity arrays fetched from `v1/preferences/{userId}/favorites/{plural}` and branches per entity for fetching, filters, sections and navigation. Hosted applications (`pages/applications/hosted`, `store/hostedApplications.ts`) have no favorites code at all; their card has a `topRight` overflow menu slot and the details header has an actions row where a star could sit, following the assistant pattern.

The change surface is roughly: types and defaults (`types/entity/favorites.ts`, `preferences.ts`, `favorites.ts`), one new star-state hook, the hosted card and hosted details header, `favoritesStore` (new list, pagination and fetch), `FavoritesPage` (new section, refresh), and possibly `FavoritesNavigation`/router. No new pattern is needed; novelty is the hosted entity not fitting `FavoriteItem`/offset-pagination assumptions and the backend contract being unseen.

Test posture: store, pagination, filters, assistant/skill cards and hosted card/details have tests; the shared Favorites page, navigation and assistant details actions have little or none, and an existing test explicitly asserts the absence of paging UI. Key risks are the unseen backend field name/endpoint/pagination shape, the paging expectation versus current page behaviour, flag gating across two mechanisms, and duplication growth.

---

## 8. External References

Task named three local paths in the same dir; read:
- `jira-ticket.local.md`: read. Contents are the ticket text in Section 1 (AC1-AC10, D1-D8, NG1-NG6). It states the UI depends on backend accepting hosted app favorites (landing order backend -> UI) and that Jira attachments could not be downloaded.
- `jira-technical-analysis.local.md`: read (dated 2026-11-17, filesystem path, other worktrees). Facts used: backend stores favorites in JSONB `user_preferences.favorites` with keys `assistants`, `workflows`, `skills` (default `[]` for missing keys, unknown PUT keys ignored); list endpoints `GET /v1/preferences/{user_id}/favorites/{assistants|skills|workflows}` with `page`/`per_page` (<=100), no access filter today; hosted catalog `GET /v1/hosted-applications` is cursor-paged. It says nothing about a hosted favorites field name. Its UI claims (store/favorites.ts lines, no hosted favorites) still match the code, apart from line numbers shifted by about 4.
- `story.md`: listed by the task, not opened by this analysis (not needed for facts; it is the approved story).

Backend contract the UI must assume (NOT visible in this repo; unverified): (1) the preferences field name for hosted favorites inside `favorites` (not stated anywhere in ticket or prior analysis); (2) the list endpoint (by analogy `GET v1/preferences/{userId}/favorites/<name>`, 403 FEATURE_DISABLED when hosting is off, per AC9/D7); (3) its pagination shape (page/per_page like other favorites, or cursor like the catalog); (4) that items carry hosted card fields (`suspended`, `has_cover`, `publisher`, `can_*`). Nothing in `src/` references any of these. What would settle it: the parallel backend agent's router/model or an OpenAPI sample.
