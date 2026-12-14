# Technical Research

**Task**: mcp catalog admin search pagination
**Generated**: 2026-12-09
**Research path**: codegraph

---

## 1. Original Context

Research for the sdlc-light run. Repository: /home/streglo/work/codemie-ui (branch EPMCDME-17782_mcp-catalog-search). run_dir: docs/superpowers/tasks/2026-12-09-mcp-catalog-search (write technical-analysis.md there).

feature_area: mcp catalog admin search pagination

task_context (verbatim requirements):
Jira EPMCDME-17782: Implement the search functionality on the MCP catalog management page (Settings -> Administration -> MCPs).
1. Local hook state only (D2, D5): keep search state inside the page hook src/pages/settings/administration/hooks/useMCPManagement.ts, NOT in the shared Valtio store's this.filters (the store is shared with the assistant MCP toolkit and other pickers). Pass search per request via the filters argument of mcpStore.indexConfigs(filters, page, perPage).
2. Pagination and sorting (D3): changing the search term resets page to 0. Changing page/per_page or sort_by_usage keeps the active search in the request. Last typed text wins; debounce input with useDebouncedApply (src/hooks/useDebounceApply.ts) and MCP_SEARCH_DEBOUNCE_MS (src/constants/mcp.ts).
3. UI: add a search Input (@/components/form/Input/Input with SearchIcon from @/assets/icons/search.svg?react) to src/pages/settings/administration/MCPManagementPage.tsx, matching the Models/Users admin filters pattern (UsersManagementFilters.tsx, ModelsManagementFilters.tsx). Clear action via a clear icon when non-empty and by deleting text, restoring the full list at page 0.
4. Empty state: pass an emptyState prop to Table with a "no matches" message when a search yields 0 results, and a different message when the catalog is empty.
5. Tests: add search tests next to the existing sort tests for MCPManagementPage and useMCPManagement.
6. Keep mock-server/ untouched.

Already known (verify, do not trust blindly): mcpStore.indexConfigs spreads this.filters then filters into the query; MCP_DEFAULT_FILTERS (is_public, active_only) are always sent; useMCPManagement.fetchConfigs only passes sort_by_usage; loadConfigs(page, perPage) has no search; Table accepts emptyState (src/components/Table/Table.tsx). The unit test setup (src/setupTests.unit.ts) mocks valtio and utils/api. Find the existing sort tests for these two units and list their file paths. Report the existing test file names, the Table emptyState and pagination props, and any caveat about the shared store filters. Keep the digest at or under 400 words.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose: an admin can find MCP catalog entries by name and page through the matches, with the list sorted by usage when permitted.**

- Catalog list fetch: `mcpStore.indexConfigs(filters, page, perPage)` at `src/store/mcp.ts:105`. Builds the query as `{ page, per_page, ...this.filters, ...filters }` (`src/store/mcp.ts:113-118`); `undefined`/`null` values are dropped (`:124-128`), empty strings are not, so `search=` would be sent for `''`. Writes `configs`, `pagination`, `loading`, `error` (shared state, `:142-148`). Stale responses are dropped via `latestIndexRequestId` (`:28-29`, `:141`). Callers: 29 (codegraph blast radius), including `src/pages/settings/administration/hooks/useMCPManagement.ts` and `src/hooks/useMcpServerOptions.ts`.
- Name search without list side effects already exists: `mcpStore.searchConfigs(search, perPage)` at `src/store/mcp.ts:172`, documented as not touching `configs`/`pagination`/`loading`/`error`. Used for option pickers (its callers were not enumerated in this run).
- Shared filter state: `filters: MCP_DEFAULT_FILTERS` at `src/store/mcp.ts:84`; `setFilters` / `resetFilters` at the store interface (`:65-67`). `MCP_DEFAULT_FILTERS = { is_public: true, active_only: true }` at `src/constants/mcp.ts:30-33`.
- Admin list hook: `src/pages/settings/administration/hooks/useMCPManagement.ts`. `fetchConfigs(page, perPage, sort)` at `:74-84` builds `filters = sort && canSortByUsage() ? { sort_by_usage: sort } : {}` and calls `indexConfigs`. `loadConfigs(page, perPage)` at `:86-89` wraps it with `usageSort`. Mount load at `:92-95`. `handleSort` at `:99-110` resets to `MCP_DEFAULT_PAGE`. No search state exists. `canSortByUsage` at `:71` (admin or maintainer). Rules: sort is sent only for admin/maintainer; name sort = no param.
- Page: `src/pages/settings/administration/MCPManagementPage.tsx`. `handlePageChange(page, newPerPage?)` at `:130-136` calls `loadConfigs(page, newPerPage ?? pagination.perPage)`. Table wiring at `:190-204`: `items={configs}`, `pagination={{ page, totalPages, perPage }}` (no `totalCount`), `onPaginationChange={handlePageChange}`, `perPageOptions={MCP_PAGINATION_OPTIONS}`, `loading`, `sort`, `onSort`. No `emptyState` prop and no search input. `MCP_PAGINATION_OPTIONS` = 20/50/100 at `src/constants/mcp.ts:36-40`.
- Debounce primitives: `useDebouncedApply<T>(value, delay, apply)` at `src/hooks/useDebounceApply.ts:18-43`. Effect deps are `[value, delay, apply]`; it compares `JSON.stringify` of the last applied value; it calls `apply` after `delay`. `MCP_SEARCH_DEBOUNCE_MS = 300` at `src/constants/mcp.ts:27`; its only caller found is `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/useMarketplaceModal.ts` (search wiring in that file not read in this run).
- Same-purpose sibling, the Skills picker's MCP lookup, uses `searchConfigs` (from its docstring).

Other touched code:
- `src/types/entity/mcp.ts:86-94` `MCPFilters` already includes `search?: string` and `sort_by_usage?: 'asc' | 'desc'`.
- `src/types/table.ts:29-37` `SortState`, `PaginationState`.

### Decisions Already in the Code

- Search and sort travel as request filters, not store state: `this.filters` is the store-wide default merged into every `indexConfigs` call (`src/store/mcp.ts:116`). Alternative: per-call filters (the task's choice). Reason recorded: none found; the sort code comment says the loader is "Single loader used by mount, pagination and any refresh, so the sort is never dropped" (`useMCPManagement.ts:73`). Convention: the sort state is hook-local `useState` (`useMCPManagement.ts:68`) and is re-sent by `loadConfigs`. Read against the grain: the hook-local pattern is the convention; the store is shared.
- Page reset on a list change: `handleSort` resets to `MCP_DEFAULT_PAGE` (`useMCPManagement.ts:107`). Same convention applies to search.
- Debounced list filter convention in admin pages: `UsersManagementFilters` uses `useDebouncedApply(localFilters.search, 500, applyFilters)` (`src/pages/settings/administration/usersManagement/components/UsersManagementFilters.tsx:76`). Task specifies `MCP_SEARCH_DEBOUNCE_MS` (300); the two values differ.
- Empty-state text precedent with two messages keyed on search: `AssistantsEmptyState` at `src/pages/settings/administration/marketplaceManagement/assistants/assistantsConfig.tsx:116-122` ("No assistants match this search." vs "No assistants found for the selected filters.").

### Task Statements Checked Against the Code

- "Search state inside useMCPManagement, not the shared store's this.filters": unverified against the new code (nothing exists yet). Current code keeps no search in `this.filters`: holds.
- "Pass search per request via the filters argument of indexConfigs": holds as an available mechanism. `indexConfigs` spreads `filters` last (`src/store/mcp.ts:117`), so a per-call `search` overrides `this.filters.search`. Caveat below.
- "Changing the search term resets page to 0": consistent with `handleSort` (`useMCPManagement.ts:107`); no search code exists yet.
- "MCP_DEFAULT_FILTERS (is_public, active_only) are always sent": holds. They are the initial `this.filters` (`src/store/mcp.ts:84`) and are spread into every request (`:116`) unless overridden by the same key.
- "useMCPManagement.fetchConfigs only passes sort_by_usage": holds (`useMCPManagement.ts:76`).
- "loadConfigs(page, perPage) has no search": holds (`useMCPManagement.ts:86-89`).
- "Table accepts emptyState": holds as a prop type (`src/components/Table/Table.tsx:242`, `emptyState?: React.ReactNode`). The rendering branch for empty `items` was not read in this run.
- "The unit test setup mocks valtio and utils/api": holds. `src/setupTests.unit.ts:26` mocks `@/utils/api`; `:60` mocks `valtio`.
- "Keep mock-server/ untouched": `git status` at session start already lists `mock-server/db.json`, `middleware.js`, `routes.json` as modified and `mock-server/package.json` as untracked. Do not stage or edit them.

### Consumers of Changed Contracts

- `loadConfigs(page, perPage)` (`useMCPManagement.ts:86`): consumed by `MCPManagementPage.tsx:110` and `:133` (`handlePageChange`), plus the hook's own mount effect (`:94`) and `handleSort` (`:107` uses `fetchConfigs`). Hook test: `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts`.
- `useMCPManagement` return object (`:206-232`): consumed by `MCPManagementPage.tsx:102-122`.
- `Table` pagination callback `onPaginationChange` (`src/components/Table/Table.tsx:209`, typed as `PaginationProps['setPage']` = `(page, perPage?)`): consumed by `MCPManagementPage.tsx:202`; the page handler ignores the page argument's relationship to search.
- `mcpStore.indexConfigs` (29 callers) is not changed by the task. Any new `search` key in `filters` reaches every caller only if they pass or inherit it; the store's `this.filters` is untouched by a per-call search.
- No other consumer of the MCP admin list was found by name search for `loadConfigs` or `useMCPManagement`.

### Architecture and Layers Affected

- Presentation: `src/pages/settings/administration/MCPManagementPage.tsx` (search Input, emptyState, wiring).
- Page hook: `src/pages/settings/administration/hooks/useMCPManagement.ts` (search state, debounce, `fetchConfigs`/`loadConfigs` signature).
- Store (read-only use): `src/store/mcp.ts` `indexConfigs`.
- Shared components: `src/components/Table` (`emptyState`, `pagination`), `src/components/form/Input/Input`.

### Integration Points

- Backend: `GET v1/mcp-configs` with query params `page`, `per_page`, `search`, `sort_by_usage`, `is_public`, `active_only` (`src/store/mcp.ts:129-130`). `searchConfigs` (`:179`) already sends `search` to the same endpoint, so the backend accepts it.
- Store `searchConfigs` is a second entry point to the same endpoint, without list side effects.

### Patterns and Conventions

- Hook-local state plus `useCallback` loaders (`useMCPManagement.ts`).
- Search input: `label="Search"`, `leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}`, `className="w-full"` (`UsersManagementFilters.tsx:117-124`, `ModelsManagementFilters.tsx:66-73`).
- Clear action: a `Button variant="tertiary"` with `CrossIcon` rendered only when filters are non-empty (`UsersManagementFilters.tsx:173-179`, `ModelsManagementFilters.tsx:106-114`). No inline clear icon inside the Input was found in these two files.

---

## 3. Documentation Findings

### Guides and Architecture Docs
Guide index present: `.ai-run/guides/README.md`, plus `testing/testing-patterns.md`, `patterns/custom-hooks.md`, `patterns/state-management.md`, `development/api-integration.md`, `development/constants-usage.md`. Only the file list was checked in this run; none was read.

### Architectural Decisions
None found in the MCP area beyond the inline comments cited above (`useMCPManagement.ts:70-73`, `:97-98`, `src/store/mcp.ts:201-207`).

### Derived Conventions
- Admin list search pattern: Input plus `useDebouncedApply` plus clear button (Users and Models pages).
- Two-message empty state keyed on whether a search term is set (`assistantsConfig.tsx:116`).

---

## 4. Testing Landscape

### Existing Coverage
Sort tests for the two units named by the task:

- `src/pages/settings/administration/__tests__/MCPManagementPage.sort.test.tsx`: describe "MCPManagementPage - Assignments sort" (7 tests: cycle asc/desc/none with `lastCall()` equal to `[filters, 0, 10]`; sort kept on paginate; default Name order; Name resets; Name no-op; non-admin has no sortable headers; maintainer sees sorts). Mocks: `@/store/user`, `@/store/mcp` (`mockMcpStore` with `indexConfigs` and `setFilters` as `vi.fn`), `@/hooks/useFeatureFlags`, `valtio` (`useSnapshot` returns the store), `SettingsLayout`, `@/components/Table` (a stub rendering sort buttons, `sort-state`, `sort-key`, and a `page-3` button calling `onPaginationChange(2, 10)`), `MCPServerModal`, `MCPServerDetails`, `plus-filled.svg`.
- `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts`: describes "clone flow" (line 70), "submit warnings" (135), "details panel" (186), "delete flow" (240), "usage sort retention" (282). Mocks: `valtio` (`useSnapshot: vi.fn()`), `@/store/mcp` (`indexConfigs: vi.fn().mockResolvedValue([])`), `@/utils/toaster`.

Other related test: `src/pages/settings/administration/__tests__/MCPManagementPage.canClone.test.tsx`.

### Testing Framework and Patterns
Vitest with Testing Library (`render`, `fireEvent`, `act`, `vi.hoisted`, `vi.mock`). Global setup `src/setupTests.unit.ts` mocks `valtio` (line 60) and `@/utils/api` (line 26).

### Coverage Gaps
- No existing test covers search, the search Input, the empty state, or `MCP_SEARCH_DEBOUNCE_MS`.
- The `Table` stub in `MCPManagementPage.sort.test.tsx` does not render `emptyState` and has no search input; new page tests need the stub extended or the real Table.
- No direct test for `useDebouncedApply` in the admin path was checked in this run.

---

## 5. Configuration and Environment

### Environment Variables
None specific to MCP search. `VITE_API_URL` is read by the API client (`src/utils/api.ts:194`); not in scope.

### Configuration Files
- `src/constants/mcp.ts`: `MCP_DEFAULT_PAGE = 0`, `MCP_DEFAULT_PER_PAGE = 20`, `MCP_SEARCH_DEBOUNCE_MS = 300`, `MCP_DEFAULT_FILTERS`, `MCP_PAGINATION_OPTIONS`.

### Feature Flags and Deployment Concerns
The page is gated by `useMcpEnabled()` (`src/hooks/useFeatureFlags`, used at `MCPManagementPage.tsx:79`); when disabled it redirects.

---

## 6. Risk Indicators

- Shared store leak: `indexConfigs` merges `this.filters` into every call (`src/store/mcp.ts:116`). Any `search` set on the store by another picker is sent on the admin list unless the admin call overrides it. Clearing search must pass `search: undefined` (dropped at `:124`), not `''` (sent as `search=`).
- Debounce identity: `useDebouncedApply` re-runs its effect when `apply` changes identity (`src/hooks/useDebounceApply.ts:42`). An inline `apply` resets the timer on every render. Keep `apply` in `useCallback`.
- Stale responses: `indexConfigs` already ignores superseded responses (`src/store/mcp.ts:28-29`, `:141`), but sort and page changes and search changes share one request id. Last typed text wins depends on that.
- Delay mismatch: `MCP_SEARCH_DEBOUNCE_MS` is 300; Users and Models use 500 (`UsersManagementFilters.tsx:76`).
- Sort test stub: `MCPManagementPage.sort.test.tsx` stubs `Table` and asserts `lastCall()` with `toEqual([{}, 0, 10])`. A search key that is set to `undefined` keeps these assertions valid; a `''` value would break them.
- Speculative: the empty-catalog versus no-match distinction needs the store's `pagination.totalCount` or the search term; `MCPManagementPage` currently does not pass `totalCount` to Table (`:197-201`).
- Table pagination hides when `totalPages <= 1` (`src/components/Pagination/Pagination.tsx:126`); a search with one page of results shows no pager.
- Existing mechanism for name search: `mcpStore.searchConfigs` (`src/store/mcp.ts:172`) does not write list state; the admin list does not use it today.

---

## 7. Summary for Complexity Assessment

The change touches two files in the admin MCP area (`MCPManagementPage.tsx`, `useMCPManagement.ts`) plus their existing tests, and reuses `Table` (`emptyState`, `pagination`, `onPaginationChange`), `Input`, `useDebouncedApply`, and the existing `indexConfigs` filter merge. No store contract changes are required by the task's own approach. The search param already exists on the backend endpoint, since `searchConfigs` sends it.

Technical novelty is low: the sort feature (`useMCPManagement.ts:68-110`) is the same shape of hook-local request state, and the Users and Models admin filters show the input and clear pattern. Test coverage posture is partial: the sort tests give a template in `MCPManagementPage.sort.test.tsx` and `useMCPManagement.test.ts`, but the page test stubs `Table`, so empty-state tests need a stub change. No search tests exist.

Key risk factors: the shared store `this.filters` merge (a search left on the store leaks into the admin list), debounce identity in `useDebouncedApply`, and the request-id race between search, sort and page changes.

---

## 8. External References

None named by the task outside this repository. The task names repository paths only.

---
