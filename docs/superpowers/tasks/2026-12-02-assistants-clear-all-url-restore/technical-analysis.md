# Technical Research

**Task**: assistants list url sync filters clear all query params router replace useAssistantsList updateURL useVueRouter
**Generated**: 2026-12-02
**Research path**: codegraph

---

## 1. Original Context

Bug EPMCDME-18258 (Sub-Bug of story EPMCDME-15629, UI sub-task EPMCDME-16492, MR !2285). On the Assistants list, after the Filters sidebar "Clear all" (or deselecting the option in the MCP servers multiselect), the URL loses the query param (e.g. mcp_config_ids) and about 0.5 s later, with no user action, the old param is written back to the URL. The list state, the MCP chip and the list GET are unfiltered, but the URL disagrees; a reload or shared link re-applies the filter. Only the Assistants list is affected (Skills and Workflows lists are fine). It also reproduces when navigating from Projects management to Assistants (?project=<name>), so it is pre-existing and not MCP-specific. Suspected cause: updateURL in src/pages/assistants/hooks/useAssistantsList.tsx (lines ~66-83) rebuilds the query from router.currentRoute.value.query (a render-time snapshot from useReactRouter in src/hooks/useVueRouter.tsx) after the list GET returns and calls router.replace, restoring stale params; same pattern in updateTemplatesURL in src/pages/assistants/AssistantsListPage.tsx (~184-194). Related code: src/pages/assistants/hooks/useAssistantFilters.ts (handleFilterChange -> setFilters -> updateUrlWithFilters in src/utils/filters.ts), src/components/Filters/Filters.tsx (clear -> createEmptyFilters), AssistantFilters.tsx. Not confirmed in a browser yet. Need: technical analysis for a root cause confirmation and fix plan, and test points (existing tests for useAssistantsList, useAssistantFilters, utils/filters). Please explicitly confirm or refute the suspected cause by tracing the code, and note whether Skills/Workflows lists avoid the pattern and why.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: keep the Assistants list URL equal to the applied filters plus page/per_page.
- Filter write path: `src/pages/assistants/hooks/useAssistantFilters.ts:136` `handleFilterChange` -> `setFilters(key, filters)` (`src/utils/filters.ts:220`) -> `updateUrlWithFilters` (`filters.ts:240`) -> `replace({query})` (`useVueRouter.tsx:187`) -> `getRouter().navigate(..., {replace:true})`. Also `setFilterState(...)`. Clear-all (`isReset`) calls `setFilters(key, {})`, so the URL is rewritten with only `tab` preserved. `updateUrlWithFilters` builds a fresh `URLSearchParams`, so it also drops `page`/`per_page`.
- Page write path: `useAssistantsList.tsx:66-85` `updateURL(backendPage, perPage)`. Reads `router.currentRoute.value.query`, removes page/per_page, re-adds them, calls `router.replace({query})`. Callback deps `[router]`. `router` is the object returned by `useVueRouter()` (`useVueRouter.tsx:193-212`). It is rebuilt every render from `useLocation().search`, so `currentRoute.value.query` is the query of the render that created the closure.
- Caller: `loadAssistantsList` (`useAssistantsList.tsx:88-126`). It awaits `loadAssistants`, then `setLoadVersion`, then calls `updateURL(pageToLoad, perPageToLoad)`. Its only guard is `getRouter().state.location.pathname === pathAtCallTime` (pathname only, not search), and it is skipped for favorites scope.
- Trigger: `AssistantsListPage.tsx:222-244` effect on `[JSON.stringify(filters), isTemplate, searchTrigger]` calls `loadAssistantsList({page:0}, isInitialLoad)`. The closure used is the one from the render in which `filters` changed.
- Templates tab: `AssistantsListPage.tsx:184-194` `updateTemplatesURL` has the same pattern (`router.currentRoute.value.query` -> `router.replace`). It is called after `await loadAssistantTemplates` in `handleTemplatesPageChange` (`:196-206`) and has no pathname guard. The templates effect at `:222-233` does not call it.
- Page read path: `getPageFromURL` (`useAssistantsList.tsx:44-63`) and `getTemplatesPageFromURL` (`AssistantsListPage.tsx:165-182`) read `route.query` (the same render snapshot).
- Clear UI: `src/components/Filters/Filters.tsx:106-111` `clear` -> `createEmptyFilters(filters)` (`filters.ts:374`) -> local `setFilters`. An effect at `Filters.tsx:129-135` calls `onApply(filters)` when the non-search JSON changes. `onApply` is `handleFilterChangeWithTrigger` (`AssistantsListPage.tsx:75-81`), which bumps `searchTrigger` and calls `handleFilterChange`.
- Restore path: `useAssistantFilters.ts:125-133` effect re-reads saved filters when `user.userId` or `getSavedFilters` changes. If saved is non-empty it calls `updateUrlWithFilters(saved)`.
- State derivation: `filters` is a `useMemo` over `filterState`, scope and `mcpDisabled` (`useAssistantFilters.ts:83-105`). `getFilters` (`filters.ts:130`) merges URL and localStorage; the URL is read straight from `window.location`.

Purpose B: other lists' URL sync (siblings).
- Skills: `src/pages/skills/SkillsListPage.tsx:56-57,131-137` keeps page and perPage in `useState`. No `router.replace` and no `currentRoute` read in `src/pages/skills` (grep found none). No post-fetch URL write.
- Workflows: `src/pages/workflows/components/WorkflowsList.tsx:134-147` `setPage` uses `router.push({path, query:{...route.query, page, perPage}})` inside a user event handler, not after an awaited fetch. Filters write the URL via `updateUrlWithFilters` from `WorkflowsFilters.tsx`. No post-fetch rewrite.
- Marketplace admin: `useUrlFilterSync.ts:45-83` is an existing "last synced" ref that avoids URL -> state -> URL loops. It uses `useSearchParams`, not the `useVueRouter` shim.

Other touched code: `src/pages/assistants/hooks/useAssistants.tsx:33` (`loadAssistants` wraps the store GET), `src/pages/favorites/FavoritesPage.tsx` (second caller of `useAssistantFilters`), `src/hooks/useVueRouter.tsx:216` `getCurrentLocation()` (reads `getRouter().state.location` at call time; used by `src/store/onboarding.ts`).

### Decisions Already in the Code
- Router shim emulates Vue Router: `currentRoute.value` is a plain snapshot built per render (`useVueRouter.tsx:198-211`). The imperative `replace`/`router` export (`:187,214`) reads live state (`getRouter().state`). Recorded reason: none found.
- `replace({query})` with no `name`/`path` resolves against `getRouter().state.matches.at(-1)` and replaces the entire query (`useVueRouter.tsx:167-178`). A caller must therefore supply the full query it wants.
- URL is written from two independent places (`updateUrlWithFilters`, which owns filter params, and `updateURL`, which merges page/per_page into whatever query it read). Reason: none found.
- Existing stale-write guard covers pathname only (`useAssistantsList.tsx:117-120`; test `useAssistantsList.test.tsx:94,121`). Reason in comment: user navigated away during the call.
- Convention for live reads: `getRouter().state.location` is already used in this hook (`:91,118`) and in `getCurrentLocation`.
- Filter URL is read from `window.location`, not from the hook snapshot (`filters.ts:184`).

### Task Statements Checked Against the Code
- "updateURL rebuilds the query from router.currentRoute.value.query, a render-time snapshot": holds (`useAssistantsList.tsx:68-70`; `useVueRouter.tsx:196-211`).
- "after the list GET returns ... calls router.replace": holds (`useAssistantsList.tsx:107-120`).
- "restoring stale params": holds in mechanism. The closure used after `await` is the one from the render where the effect fired (`AssistantsListPage.tsx:222-244`). If that render saw the pre-clear `location.search`, the pre-clear params are re-written. See the trace below. Whether the render precedes the location update depends on react-router's async navigation versus the batched `setFilterState`; not verified in a browser (nothing in the repo settles it).
- "same pattern in updateTemplatesURL": holds (`AssistantsListPage.tsx:186-191`). Trigger differs: it runs only from `handleTemplatesPageChange`, not from filter changes.
- "Skills and Workflows are fine": holds. They have no post-await URL rebuild (see Existing Implementations, Purpose B).
- "pre-existing, project=<name> from Projects management": consistent. Any URL param present in the render that starts a load and absent or changed by the time the GET returns is re-written. The exact Projects navigation sequence was not traced; unverified.
- "about 0.5 s later": consistent with GET latency, since `updateURL` runs only after `await loadAssistants`.

Trace for Clear all (verdict by trace: the cause is supported):
1. `Filters.clear` sets local state; the effect at `Filters.tsx:129` calls `onApply` -> `handleFilterChange` -> `setFilters(key,{})` -> `updateUrlWithFilters({})` -> `replace({query:{}})`. The URL is now clean. `setFilterState({})` is queued in the same tick.
2. The `filters` change re-renders the page. The effect (`:222`) calls `loadAssistantsList` from this render. Its `updateURL` closes over `router` whose `currentRoute.value.query` came from `useLocation()` of this render. The react-router navigation is applied through a subscriber state update, so this render can still see the old `search` (with `mcp_config_ids`).
3. GET returns, the pathname guard passes (same path), and `updateURL` does `{...restQuery}` from the stale query and `replace`. This restores `mcp_config_ids`.
4. Nothing re-reads the URL into state (`filters` are not derived from the URL after mount), so the UI stays unfiltered while the URL is filtered.

### Consumers of Changed Contracts
- `updateURL` (`useAssistantsList.tsx:66`): single caller, `loadAssistantsList:119`.
- `loadAssistantsList`: callers in `AssistantsListPage.tsx:158 (reloadAssistants), :162 (handlePageChange), :242 (effect)`.
- `updateTemplatesURL`: single caller `AssistantsListPage.tsx:202`.
- `router.currentRoute.value.query` as a snapshot: all `useVueRouter` consumers (256 callers per codegraph); other post-await readers were not enumerated.
- `useAssistantsList` is used only by `AssistantsListPage` (`AssistantsListPage.tsx:90`). `FavoritesPage` uses `useAssistantFilters` but not `useAssistantsList`; favorites scope skips `updateURL`.
- `updateUrlWithFilters`: callers `useAssistantFilters.ts:130`, `filters.ts:229 (setFilters)`, `WorkflowsFilters.tsx`. It drops page/per_page from the URL on every filter change.

### Architecture and Layers Affected
- Page component (`AssistantsListPage`), page hooks (`useAssistantsList`, `useAssistantFilters`), shared utils (`utils/filters.ts`), router shim (`hooks/useVueRouter.tsx`, `routerInstance`), shared UI (`components/Filters/Filters.tsx`).

### Integration Points
- react-router data router (`getRouter().navigate`, `.state.location`), valtio `userStore`/`assistantsStore`, localStorage via `utils/storage` (key `filters_assistants.<scope>`), the assistants index GET through `assistantsStore.indexAssistants`.

### Patterns and Conventions
- `useVueRouter` shim returns a render-time object. Imperative reads use `getRouter().state.location` / `getCurrentLocation()`.
- Filters persist to both URL and localStorage in `setFilters`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/architecture/routing-patterns.md`, `.ai-run/guides/patterns/state-management.md`, `.ai-run/guides/patterns/custom-hooks.md`, `.ai-run/guides/testing/testing-patterns.md` exist. Not read in this pass; the router shim's snapshot semantics are not documented in code comments.

### Architectural Decisions
- None found for URL ownership between `updateUrlWithFilters` and `updateURL`.

### Derived Conventions
- See Patterns and Conventions.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/assistants/hooks/__tests__/useAssistantsList.test.tsx`: mocks `useVueRouter` with `currentRoute: { value: { query: {} } }` and `replace: mockReplace` (`:25-29`). Cases: `updateURL after fetch` (`:81-119`, replace called / skipped when navigating away / skipped for favorites) and `stale URL params do not bleed after quick tab switch` (`:121`). The mock's `query` is a static `{}`, so a stale-snapshot-versus-live-location case is not covered.
- `src/pages/assistants/hooks/__tests__/useAssistantFilters.test.ts`: `updateUrlWithFilters` is mocked (`:32`). Covers sort_by, mcp_config_ids from URL, reset detection (`:94`), search preservation, scope/flag clearing. No assertion on the URL after reset.
- `src/utils/__tests__/filters.test.ts`: `createEmptyFilters` (`:216-266`), `updateUrlWithFilters` (`:281`, one case), `getFiltersFromUrl`, `getFilters`.
- `src/components/Filters/__tests__/Filters.test.tsx` exists (clear/apply behaviour).
- `src/components/Navigation/__tests__/MobileTopBar.test.tsx` references `AssistantsListPage` indirectly.

### Testing Framework and Patterns
- Vitest (`vite.config.ts` `test.projects`), React Testing Library `renderHook`, `vi.mock` of `@/hooks/useVueRouter` and `@/routerInstance`.

### Coverage Gaps
- No test for `updateTemplatesURL` ("no tests found within 3 caller hops").
- No test that a filter change followed by a load leaves the URL without the cleared param.
- No test for the Skills/Workflows lists' URL behaviour on clear.

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant.

### Configuration Files
- localStorage key `filters_assistants.<scope>` (`filters.ts:23,232`); `FILTER_INITIAL_STATE` in `@/constants/assistants`.

### Feature Flags and Deployment Concerns
- `useMcpEnabled` (`useFeatureFlags.ts:74`) gates `mcp_config_ids`: `useAssistantFilters.ts:99-102,107-118`. Filters outside the VISIBLE_TO_USER scope get `mcp_config_ids = []`.

---

## 6. Risk Indicators

- Root cause is supported by tracing but not reproduced. The ordering of the render versus the react-router location update is a runtime fact; the repo does not settle it.
- Mechanism kept in place by a task statement: the post-fetch URL write in `updateURL` and `updateTemplatesURL` (see Existing Implementations, Purpose A) is the same mechanism for both.
- `updateUrlWithFilters` drops `page`/`per_page` on each filter change and `updateURL` re-adds them after the fetch. Two writers own the same query (`useAssistantsList.tsx:66`, `filters.ts:240`).
- The pathname-only guard (`useAssistantsList.tsx:118`) cannot detect a search-only change during the GET.
- The effect deps `[JSON.stringify(filters), isTemplate, searchTrigger]` omit `loadAssistantsList`, so the closure is intentionally the one from the triggering render.
- Overlapping loads: a slower earlier GET can call `updateURL` after a later one, with its own stale snapshot. Not guarded.
- `useAssistantFilters.ts:125-133` also writes the URL from storage on `userId`/`getSavedFilters` change; it is a second restore path (possible involvement in the ?project=<name> case, unverified).
- `getPageFromURL` and `getTemplatesPageFromURL` have the same render-snapshot semantics.
- Speculative: any fix touching `updateURL` also needs the same change in `updateTemplatesURL`, or the Templates tab keeps the behaviour.
- Speculative: the existing `useAssistantsList` test mock gives `currentRoute.query` a constant, so it will not distinguish snapshot from live reads without a change.

---

## 7. Summary for Complexity Assessment

The suspected cause is supported by tracing the code. `updateURL` (`useAssistantsList.tsx:66-85`) and `updateTemplatesURL` (`AssistantsListPage.tsx:184-194`) build the whole query from `router.currentRoute.value.query`. That object is a per-render snapshot from `useReactRouter` (`useVueRouter.tsx:193-212`). It is read after `await loadAssistants`, from the closure of the render that triggered the load. Clear-all rewrites the URL imperatively through `updateUrlWithFilters` -> `replace` in the same tick as the state change. A snapshot taken before the navigation commits re-writes the cleared params once the GET returns (about 0.5 s). Nothing syncs the URL back into state, so the UI and URL disagree. Whether the snapshot is stale depends on render versus navigation ordering and still needs a browser check.

The change surface is small: two functions in two files, plus `getPageFromURL` and `getTemplatesPageFromURL` if their reads are in scope. The layers are page, hook and router shim. Skills (page state in `useState`, no URL rewrite) and Workflows (`router.push` in an event handler, no post-await rewrite) do not use this pattern. Test coverage for the hook exists (`useAssistantsList.test.tsx`) but its router mock is static, so it does not model stale versus live. `updateTemplatesURL` has no tests.

Key risks: the runtime ordering assumption, two writers on one query (`updateUrlWithFilters` and `updateURL`), the pathname-only guard, overlapping loads, and a second storage-to-URL restore in `useAssistantFilters`. The `?project=` reproduction path was not traced.

---

## 8. External References

None named by the task.
