# Technical Research

**Task**: mcp-management table sorting useTableFilters
**Generated**: 2026-11-05
**Research path**: codegraph

---

## 1. Original Context

Please implement the frontend part of ticket EPMCDME-15540. Please read the ticket and the files already there. Please note that the files are from the PO run and the backend factory run. So you may need to use different file names to prevent clashes, when uploading artifacts to Jira. The plan should contain the changes in the backend endpoint required to accomodate the changes in the UI. When designing the solution, please make sure to check that certain tools are already implemented (like `src/hooks/useTableFilters.ts`, which implements sort state transitions out of the box), before coming up with your own implementations.

Ticket text (verbatim description + acceptance criteria): /home/botonddenes/Repos/codemie-dev/codemie-ui/docs/superpowers/tasks/2026-11-05-epmcdme-15540-sort-mcp-servers-by-name-ui/ticket.local.md
Backend factory run (sibling repo /home/botonddenes/Repos/codemie-dev/codemie, branch EPMCDME-15540_sorting-mcp-servers-by-name, commits 0b48d6d4b9 and e794718a54) artifacts — read spec.md and plan.md there for the backend API contract (`GET /v1/mcp-configs` with `sort_by`/`sort_order`):
  /home/botonddenes/Repos/codemie-dev/codemie/docs/superpowers/tasks/2026-11-04-epmcdme-15540-sorting-mcp-servers-by-name/spec.md
  /home/botonddenes/Repos/codemie-dev/codemie/docs/superpowers/tasks/2026-11-04-epmcdme-15540-sorting-mcp-servers-by-name/plan.md
Also inspect the actual backend router/service/repository source on that branch to pin down exact param names, defaults and the behaviour when sort_by is absent.

Research focus: MCPManagementPage.tsx and its store/API call; shared Table / TableColHeader / SortIcon and SortState; useTableFilters onSort cycle, controlled mode, firstOrderByKey, pagination reset; DataSourcesPage / user management / ProjectsManagementFull as reference; the asc → desc → "server order" → asc tension when the backend no-sort_by default is already lower(name) asc; existing tests for MCP management page/store and useTableFilters.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A — user re-orders the MCP Servers list by Name via the column header**
- `src/pages/settings/administration/MCPManagementPage.tsx:37-44` — `columnDefinitions` Name column already `sortable: true`. `<Table>` at `:171-183` gets no `sort`/`onSort`. `Table.tsx:141-144` builds `sortProps` only when `sort` is truthy, so `TableColHeader.tsx:81` renders a plain label. Distance: header exists, wiring absent.
- `src/components/Table/TableColHeader.tsx:72-140` — button + `SortIcon` when `sortProps && column.sortable`; `isSorted = sort.sortKey === column.key` (`:89`). Also `TableCardList.tsx` `renderSortButton` (card layout) renders `SortIcon` for sortable columns.
- `src/components/Table/SortIcon.tsx:30-40` — three icons: neutral `sort.svg` when not sorted, `sort-up` for asc, `sort-down` for desc. Icon state is driven only by `SortState`, not by actual row order.
- `src/types/table.ts:29-32` — `SortState { sortKey?: string; sortOrder?: 'asc'|'desc' }`; empty object = unsorted.
- `src/hooks/useTableFilters.ts:50-145` — `onSort` (`:67-102`) cycle per key: none → `firstOrder` → `secondOrder` → `{sortKey: undefined, sortOrder: undefined}` → `firstOrder`. Switching key restarts at `firstOrder`. `firstOrderByKey` (default `'asc'`). `initialSort` seeds uncontrolled state (`:51,61`). Controlled mode when `sort` prop passed (`:64-65,88-91`): does not store state, calls `onSortCallback(next)`. Both modes reset the hook's *own* `pagination.page` to 0 (`:90,95`) — that pagination is hook-local state, not `mcpStore.pagination`. Consumers: `DataSourcesPage.tsx:58` (uncontrolled; refetch via `getStatuses` deps on `sort`/`pagination`, `:70-116`), `marketplaceManagement/cleanup/useCleanupPage.ts:121-129` (controlled from store `order_by`, `firstOrderByKey`), `integrations/.../UserSettings.tsx:99`, `ProjectSettings.tsx:89` (no sort used).
- `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:304-330` — hand-rolled `handleSort` with the same asc → desc → none cycle, resets `projectsStore.pagination.page` with a skip-ref, sends via `projectsStore.indexProjects(..., sortKey, sortOrder)`; `store/projects.ts:126-127` maps to `sort_by`/`sort_order` (omits both when cleared). `:391-394` clears sort on search.
- Other sort-param senders in stores: `store/dataSources.ts:183-184` (`sort_key`/`sort_order`, defaults always sent), `store/assistants.ts:265-280` (`sort_by`/`sort_order`, `encodeURIComponent`).
- User management frontend: `UsersManagementPage.tsx` and `usersManagement/` contain no sort wiring (grep `sort` → only `UserProjectSpendingTable.tsx`); `store/user.ts` only sorts client-side with `localeCompare`. Backend-side the user list does sort by default (per backend spec citing `user_repository.py:203-209`).

**Purpose B — the list fetch carries sort to the backend, across pages**
- `src/store/mcp.ts:100-149` `indexConfigs(filters = {}, page, perPage)` — merges `{page, per_page, ...this.filters, ...filters}` (`this.filters` = `MCP_DEFAULT_FILTERS {is_public: true, active_only: true}`, `constants/mcp.ts:30-33`), drops null/undefined, builds `URLSearchParams`, GET `v1/mcp-configs?...`; writes shared `this.configs` and `this.pagination` (page/per_page/total from response). No sort argument today. `MCPFilters` type (`types/entity/mcp.ts:84-91`) has no sort keys.
- Callers of `indexConfigs` (all): `useMCPManagement.ts:59-71` (mount load, `{}` + store pagination), `MCPManagementPage.tsx:104-112` (`handlePageChange`), `useMarketplaceModal.ts:88` and `:134-135` (assistant MCP toolkit marketplace, `is_public`/`active_only`/search/category).
- Backend (sibling repo, files on disk): `routers/mcp_config.py:154-199` — `sort_by: MCPConfigSortBy | None = Query(None)`, `sort_order: Literal["asc","desc"] = Query("asc")`, passed to `MCPConfigService.list_configs` (`mcp_config_service.py:733-779`). `MCPConfigSortBy = Literal["name"]` (`models/mcp_config.py:396`). `repository/mcp_config_repository.py:68-87` — `ORDER BY lower(name) <dir>, id asc`; `sort_column = _SORT_COLUMN_MAP[sort_by or "name"]`, `desc` only when `sort_by` set and `sort_order == "desc"`. **With no `sort_by` the order is `lower(name) asc, id asc` — identical to `sort_by=name&sort_order=asc`.** Invalid values → 422. Response `{total, configs, page, per_page}` unchanged. Previous default (removed by backend plan T2) was `(-usage_count, name)` in Python.

### Decisions Already in the Code
- Backend "none" = A→Z: chosen in backend spec Decisions ("Name A→Z when `sort_by` is absent, over keeping usage-count desc as 'server order'" — user) and in `mcp_config_repository.py:84-85`. Alternative: a distinct default (previous `usage_count desc`, or `date`/`id`). Spec "Behaviour change" notes "The frontend's 'none' sort state gives the same order as asc." Usage-count ordering is not reachable by any param (plan negative-constraint pass).
- Convention for sort cycles: asc → desc → none in `useTableFilters` and `ProjectsManagementFull.handleSort`; ticket comment 2 records the team agreed on this cycle for consistency.
- Convention for wire names: `sort_by`/`sort_order`, both omitted when cleared (`store/projects.ts:126-127`).
- `mcpStore.createConfig`/`cloneConfigFromForm` `unshift` the new row to the top without refetch (`store/mcp.ts:219,255`); `updateConfig` replaces in place (`:296-299`); `deleteConfig` filters locally (`:366`). Under a name sort a new or renamed row stays out of order until the next fetch.
- `mcpStore.configs`/`pagination` are shared between the admin page and the assistant marketplace modal; `this.filters` is store-global, `filters` arg is per call.

### Task Statements Checked Against the Code
- "Name column already declares sortable: true, but Table never receives sort/onSort" — holds (`MCPManagementPage.tsx:42,171-183`).
- "Shared Table/TableColHeader/SortIcon already support click-to-toggle; no shared changes needed" — holds (`TableColHeader.tsx:119-134`, `Table.tsx:141-144`).
- "User management implements backend sorting end-to-end (API + frontend sending)" — contradicted for the frontend: no sort wiring in `UsersManagementPage.tsx` or `store/user.ts`. Backend part unverified here (cited only by backend spec).
- "useTableFilters implements sort state transitions out of the box" — holds (`useTableFilters.ts:67-102`); its pagination reset applies to hook-local pagination only.
- AC1 "on load backend returns asc by default" — holds against backend (`mcp_config_repository.py:84-86`).
- AC3/Scenario 3 "third click removes sort param, list returns in server order" — with current backend, server order = asc A→Z, so rows equal state 1; only `SortIcon` changes (neutral vs `sort-up`). Keeps the backend A→Z default in place (consumers: admin page, `useMarketplaceModal`, any external client).
- Scenario 3 wording "frontend sends the updated sort parameter … server order" vs AC3 "removes the sort parameter" — internally inconsistent in the ticket; `useTableFilters` third state yields `sortKey: undefined`.
- Comment 2/3/4: cycle asc → desc → none, default asc — matches `useTableFilters` with `initialSort: {sortKey:'name', sortOrder:'asc'}` (no existing caller passes `initialSort` today).
- Backend spec non-goal "Frontend changes" — holds; backend plan touches no UI files.

### Consumers of Changed Contracts
- `GET /v1/mcp-configs` default order (already changed on backend branch to A→Z): `useMCPManagement.ts:62`, `MCPManagementPage.tsx:106`, `useMarketplaceModal.ts:88,135` — all send no `sort_by`, all now get A→Z; previously most-used first. Any backend change to the no-`sort_by` default reaches all of them.
- `mcpStore.indexConfigs` signature (if extended): same four call sites; mocked in `useMCPManagement.test.ts:40,70,135,184`, `MCPManagementPage.canClone.test.tsx:28,75`; exercised in `store/__tests__/mcp.test.ts:32-165`; URL asserted in `AdminTablesPagination.integration.test.tsx:225-261` (`apiUrl: 'v1/mcp-configs'`).
- `useTableFilters`: no change asked; consumers listed under Purpose A.

### Architecture and Layers Affected
- Page: `MCPManagementPage.tsx`, hook `useMCPManagement.ts`.
- Store: `src/store/mcp.ts` (`indexConfigs`), types `src/types/entity/mcp.ts`.
- Shared UI (read-only use): `Table`, `TableColHeader`, `SortIcon`, `TableCardList`, `useTableFilters`.
- Backend (sibling repo): router/service/repository for `/v1/mcp-configs`.

### Integration Points
- `src/utils/api.ts` via `api.get(url)`; backend `/v1/mcp-configs` query params `page, per_page, category, search, is_public, active_only, sort_by ('name'), sort_order ('asc'|'desc', default 'asc', ignored without sort_by)`.

### Patterns and Conventions
- Valtio store method builds query string; page reads via `useSnapshot`.
- Sort cycle via `useTableFilters` (`initialSort`, `firstOrderByKey`, controlled `sort` + `onSortCallback`); page reset on sort change.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/testing/testing-patterns.md` — query priority, scoping to table rows. Other guides (state-management, api-integration, component-patterns) route per AGENTS.md; not specific to sorting.

### Architectural Decisions
- Backend spec/plan Decisions list (A→Z default, `Literal` params, SQL paging). Ticket comment 2 (cycle asc → desc → none), comments 3-4 (default asc), comment 5 (sort on BE).

### Derived Conventions
- Omit `sort_by`/`sort_order` when cleared; reset to page 0 on sort change; sort applies to the full dataset server-side.

---

## 4. Testing Landscape

### Existing Coverage
- `src/hooks/__tests__/useTableFilters.test.ts` — asc→desc→unsorted cycle, key switch, `firstOrderByKey`, controlled mode.
- `src/store/__tests__/mcp.test.ts` — `indexConfigs` fetch + cache.
- `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts` — mount load, handlers.
- `src/pages/settings/administration/__tests__/MCPManagementPage.canClone.test.tsx` — clone permission.
- `src/pages/settings/administration/__tests__/AdminTablesPagination.integration.test.tsx:225-261` — MCP page pagination against `v1/mcp-configs`.
- `MarketplaceCleanupSort.test.ts` — sort helper tests for the cleanup page (pattern reference).

### Testing Framework and Patterns
- Vitest + React Testing Library, `unit` and `integration` projects (`vite.config.ts`); stores mocked with `vi.fn().mockResolvedValue`.

### Coverage Gaps
- No test asserts sort params on `v1/mcp-configs` or sort header interaction on the MCP page. `columnDefinitions` of MCP page has no tests within 3 caller hops (codegraph).

---

## 5. Configuration and Environment

### Environment Variables
- None specific.

### Configuration Files
- `src/constants/mcp.ts` — page/per-page defaults, `MCP_DEFAULT_FILTERS`, `MCP_PAGINATION_OPTIONS`.

### Feature Flags and Deployment Concerns
- `useMcpEnabled` gates the page (`MCPManagementPage.tsx:71,79-83`). The UI depends on the backend branch being deployed; with an older backend, unknown `sort_by` params are ignored by FastAPI (no 422 for unknown keys) and the default is usage-count order.

---

## 6. Risk Indicators

- **Three-state coherence**: backend no-`sort_by` = `lower(name) asc, id asc` (`mcp_config_repository.py:84-86`), so the AC "server order" state renders the same rows as asc; only the icon differs. See Task Statements. Speculative: making state 3 visibly distinct needs a different backend default (e.g. restoring `usage_count desc` or `date`), which reverses a recorded backend user decision and changes the order for `useMarketplaceModal` too.
- **Icon on load**: `useTableFilters` default `initialSort` is empty (neutral icon); AC1/comment 4 want asc on load. No existing caller passes `initialSort`.
- **Pagination split**: `useTableFilters` resets its own `pagination`, while the MCP page uses `mcpStore.pagination` and calls `indexConfigs` directly (`MCPManagementPage.tsx:104-112`, `useMCPManagement.ts:59-71`); page-change handlers must carry current sort or sort is lost across pages.
- **Shared store state**: `mcpStore.configs`/`pagination`/`filters` shared with assistant marketplace modal (`useMarketplaceModal.ts:88,135`); sort stored in `this.filters` would leak there.
- **Optimistic list edits**: `createConfig`/`cloneConfigFromForm` `unshift` (`store/mcp.ts:219,255`) and `updateConfig` rename in place — rows out of sort order until refetch.
- **Ticket inconsistency**: Scenario 3 vs AC3 wording; AC cycle vs comment-2 cycle; ticket claim that users frontend sends sort is contradicted.
- **Backend branch state**: backend source read from disk in sibling repo; branch/commit checkout not verified (no git access in this run).
- No tests cover MCP sort params or header interaction.

---

## 7. Summary for Complexity Assessment

The change lives in the page and store layers of one feature: `MCPManagementPage.tsx`, `useMCPManagement.ts` and `store/mcp.ts` (`indexConfigs`, plus the `MCPFilters` type), using the existing `Table`/`TableColHeader`/`SortIcon` and the `useTableFilters` hook unchanged. That hook already provides the asc → desc → none cycle, `initialSort`, `firstOrderByKey` and a controlled mode; `ProjectsManagementFull` + `store/projects.ts` show the `sort_by`/`sort_order` wire convention (omit when cleared). The backend branch already ships `sort_by=name` / `sort_order` on `GET /v1/mcp-configs` with SQL paging, so no new endpoint is needed for asc/desc.

Novelty is low; the main design tension is semantic. The backend treats "no sort_by" as `lower(name) asc, id asc`, a recorded user decision in the backend spec, so the AC's third "server order" state is row-identical to asc and differs only in the header icon. Distinguishing it would require a backend default change that also reorders the assistant marketplace modal, which shares `mcpStore` and calls the same endpoint without sort. Secondary integration points: page pagination is driven by `mcpStore.pagination` rather than the hook's pagination, and optimistic create/clone/rename leave rows out of order until refetch.

Tests exist for `useTableFilters`, `mcpStore.indexConfigs`, `useMCPManagement`, and MCP pagination (`AdminTablesPagination.integration.test.tsx`), but none for MCP sort params or header clicks. Risks: three-state semantics, default icon on load, pagination/sort coupling, shared-store leakage into the marketplace modal.

---

## 8. External References

- `docs/superpowers/tasks/2026-11-05-epmcdme-15540-sort-mcp-servers-by-name-ui/ticket.local.md` — resolved. Scenarios: load = asc; click 1 = desc; click 2 = "server order" (Scenario 3 says "sends the updated sort parameter", AC3 says "removes the sort parameter"); click 3 = asc; paging keeps sort across full dataset; case-insensitive. Out of scope: Categories page, other columns. Comment 2: cycle asc → desc → none (agreed for consistency); comment 3: "The default state should be 'Sort by alphabet'"; comment 4: default changed to ascending; comment 5: "we need to sort on BE side, please check user management". Ticket attachments named `complexity-assessment.json`, `technical-analysis.md` (PO run) — upload under different names.
- `../codemie/docs/superpowers/tasks/2026-11-04-epmcdme-15540-sorting-mcp-servers-by-name/spec.md` — resolved. `sort_by: Literal["name"] | None = None`, `sort_order: Literal["asc","desc"] = "asc"`, ignored without `sort_by`, others → 422. Order `lower(name)` + `id asc` tiebreak. "Without `sort_by`, results are ordered name A→Z case-insensitive, the same as `sort_by=name&sort_order=asc`." Default change applies to all clients incl. assistant picker. Response `{total, configs, page, per_page}` unchanged.
- `../codemie/docs/superpowers/tasks/2026-11-04-epmcdme-15540-sorting-mcp-servers-by-name/plan.md` — resolved. T1 repository, T2 service, T3 router + OpenAPI baseline; "Usage-count ordering is not reachable through any param"; no frontend files touched.
- Backend source (on disk): `../codemie/src/codemie/rest_api/routers/mcp_config.py:154-199`, `../codemie/src/codemie/repository/mcp_config_repository.py:68-87`, `../codemie/src/codemie/service/mcp_config_service.py:733-779`, `../codemie/src/codemie/rest_api/models/mcp_config.py:396` — resolved; match the spec (line 84: `self._SORT_COLUMN_MAP[sort_by or "name"]`; line 85: desc only when `sort_by and sort_order == "desc"`). `MCPConfig` has `usage_count`, `date`, `update_date` columns (`models/mcp_config.py:208-209,254`).
