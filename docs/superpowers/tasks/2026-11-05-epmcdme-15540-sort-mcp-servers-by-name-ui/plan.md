# MCP Servers: Sort by Name (UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking the Name header on the MCP Management page cycles asc → desc → none → asc, sorted server-side across all pages (EPMCDME-15540, frontend part).

**Architecture:** `mcpStore.indexConfigs` gains an explicit `sort` argument mapped to `sort_by`/`sort_order` (omitted when cleared). `useMCPManagement` owns the sort state and drives the shared `useTableFilters` hook in controlled mode for the cycle; every fetch made by the page passes the current sort. Shared `Table`/`TableColHeader`/`SortIcon`/`useTableFilters` are used unchanged.

**Tech Stack:** React 18, TypeScript, Valtio, Vitest + React Testing Library.

**Spec:** none — requirements came inline; technical analysis: `technical-analysis.md` (same directory). Ticket: `ticket.local.md`.

**Commits:** Commit per task using the repository's existing convention (`.ai-run/guides/standards/git-workflow.md`).

**Jira artifacts:** the ticket already holds `plan.md`, `spec.md`, `technical-analysis.md`, `complexity-assessment.json` from the PO/backend runs. Anything this run uploads must use distinct names, prefixed `ui-` (e.g. `ui-plan.md`, `ui-technical-analysis.md`).

## Acceptance criteria

- On load the Name header shows the asc icon and the request carries `sort_by=name&sort_order=asc`.
- Click 1 → `sort_by=name&sort_order=desc`, page 0. Click 2 → no `sort_by`/`sort_order`, page 0, neutral icon. Click 3 → asc again, page 0.
- Changing page or per-page keeps the active sort params.
- Store filters (`is_public`, `active_only`, any search/category) are sent together with sort params.
- The assistant marketplace modal (`useMarketplaceModal`) requests are unchanged (no sort params).

## Backend endpoint contract (no backend change)

Decision (user, Stage 2): **no backend change required by the UI.** Update after implementation: the user then changed the backend so that a request without `sort_by` keeps the pre-existing usage-count ordering (see the third bullet). The UI relies on `GET /v1/mcp-configs` as shipped on `../codemie` branch `EPMCDME-15540_sorting-mcp-servers-by-name`, commits `0b48d6d4b9` / `e794718a54`:

- `sort_by: Literal["name"] | None = None`; `sort_order: Literal["asc","desc"] = "asc"`, ignored without `sort_by`.
- Ordering is SQL-side `lower(name) <dir>, id asc`, applied before paging, so sort covers the full dataset.
- No `sort_by` → usage-count ordering, as before this ticket (changed by the user after the first backend run, which defaulted to `lower(name) asc, id asc`). This is the "server order" of the ticket's third click, and it also keeps the assistant marketplace modal's ordering unchanged.
- Any other `sort_by`/`sort_order` value → 422.
- Response shape `{total, configs, page, per_page}` unchanged.

Consequence: the third "none" state returns the backend's default (usage-count) order, which differs from the ascending state, so the three states are distinct.

## Global Constraints

- Wire names `sort_by` / `sort_order`; both omitted when sort is cleared (convention of `store/projects.ts:126-127`).
- Sort is never written to `mcpStore.filters` (shared with `useMarketplaceModal`).
- No edits to `src/components/Table/*`, `src/hooks/useTableFilters.ts`, Categories Management, or columns other than Name.
- Known limitation (out of scope): create/clone `unshift` and rename-in-place (`store/mcp.ts:219,255,296-299`) leave the row out of sort order until the next fetch.

## Review Focus

- Sort lost on page change: page handler must pass current sort — pinned in Task 2/3 tests.
- Sort click on page N must request page 0 through `mcpStore.indexConfigs`, not the hook-local pagination — pinned in Task 2.
- Marketplace modal call (no `sort` arg) must emit no sort params — pinned in Task 1.
- Uncontrolled `useTableFilters` invokes `onSortCallback` inside a state updater (double fetch under StrictMode) — controlled mode chosen in Task 2.
- Existing `AdminTablesPagination.integration.test.tsx` MCP case must still pass with the extra params — re-run in Task 3.

---

### Task 1: Store accepts an explicit sort argument

**Files:**
- Modify: `src/store/mcp.ts:100-110` (`indexConfigs`)
- Modify: `src/constants/mcp.ts` (add `MCP_DEFAULT_SORT`)
- Test: `src/store/__tests__/mcp.test.ts`

**Interfaces:**
- Produces: `indexConfigs(filters = {}, page = MCP_DEFAULT_PAGE, perPage = MCP_DEFAULT_PER_PAGE, sort?: SortState)`; `MCP_DEFAULT_SORT: SortState = { sortKey: 'name', sortOrder: 'asc' }` (`SortState` from `@/types/table`).

Test-first: yes — `indexConfigs` with `{sortKey:'name', sortOrder:'desc'}` requests a URL containing `sort_by=name&sort_order=desc` alongside `is_public=true&active_only=true` and a passed `search`; with `undefined` sort or `{}` the URL contains no `sort_by`/`sort_order`.

- [ ] **Step 1:** Add the tests above to `mcp.test.ts`, following its existing `api.get` mock pattern; assert on the requested URL's `URLSearchParams`.
- [ ] **Step 2:** Run `npx vitest run --project unit src/store/__tests__/mcp.test.ts` — expect the sort-present case to FAIL.
- [ ] **Step 3:** Add the `sort` parameter; when `sort?.sortKey` is set, add `sort_by: sort.sortKey` and `sort_order: sort.sortOrder ?? 'asc'` to `params` after the spread filters. Do not touch `this.filters`. Add `MCP_DEFAULT_SORT` to `constants/mcp.ts`.
- [ ] **Step 4:** Re-run the command — expect PASS.

### Task 2: `useMCPManagement` owns sort, cycle and page changes

**Files:**
- Modify: `src/pages/settings/administration/hooks/useMCPManagement.ts:58-71` and return block `:158-180`
- Test: `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts`

**Interfaces:**
- Consumes: Task 1 `indexConfigs(..., sort)`, `MCP_DEFAULT_SORT`; `useTableFilters({ sort, onSortCallback })` (controlled mode, unchanged).
- Produces: hook returns additionally `sort: SortState`, `onSort: (key: string) => void`, `handlePageChange: (page: number, newPerPage?: number) => void`.

Test-first: yes — mount calls `indexConfigs({}, page, perPage, {sortKey:'name', sortOrder:'asc'})`; three `onSort('name')` calls (each in `act`) call `indexConfigs` with page `0` and sort desc, then `{sortKey: undefined, sortOrder: undefined}`, then asc, and `result.current.sort` follows; after sorting desc, `handlePageChange(2)` calls `indexConfigs({}, 2, perPage, desc)`.

- [ ] **Step 1:** Add the tests above to `useMCPManagement.test.ts` using its existing `mcpStore.indexConfigs` mock.
- [ ] **Step 2:** Run `npx vitest run --project unit src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts` — expect FAIL.
- [ ] **Step 3:** Implement: `useState<SortState>(MCP_DEFAULT_SORT)`; `handleSortChange(next)` sets state and calls `mcpStore.indexConfigs({}, 0, pagination.perPage, next)` (catch → `console.error`, as today); `const { onSort } = useTableFilters({ sort, onSortCallback: handleSortChange })`. Controlled mode, not `initialSort`, because uncontrolled mode fires the callback inside a state updater. Mount load passes `sort`. Move `handlePageChange` here from the page (`MCPManagementPage.tsx:104-112`), passing `sort`. Ignore the hook's own `pagination`.
- [ ] **Step 4:** Re-run the command — expect PASS.

### Task 3: Wire the page's Table to sort

**Files:**
- Modify: `src/pages/settings/administration/MCPManagementPage.tsx:85-112,171-183`
- Test: `src/pages/settings/administration/__tests__/MCPManagementPage.sort.integration.test.tsx` (create, reuse the render/route/`mockAPI` setup of `AdminTablesPagination.integration.test.tsx`)

**Interfaces:**
- Consumes: Task 2 `sort`, `onSort`, `handlePageChange`; `Table` props `sort?: SortState`, `onSort?: (key) => void` (`Table.tsx:58-60`).

Test-first: yes — rendering `/settings/administration/mcps`: initial GET `v1/mcp-configs` has `sort_by=name&sort_order=asc`; clicking the Name header button three times issues requests with `sort_order=desc&page=0`, then no `sort_by`/`sort_order`, then `sort_order=asc`; after sorting desc, moving to page 2 requests `page=1&sort_by=name&sort_order=desc`.

- [ ] **Step 1:** Write the integration test above (scope header queries per `.ai-run/guides/testing/testing-patterns.md`).
- [ ] **Step 2:** Run `npx vitest run --project integration src/pages/settings/administration/__tests__/MCPManagementPage.sort.integration.test.tsx` — expect FAIL.
- [ ] **Step 3:** Delete the page-local `handlePageChange`; take `sort`, `onSort`, `handlePageChange` from `useMCPManagement()`; pass `sort={sort}` and `onSort={onSort}` to `<Table>`. `columnDefinitions` already marks Name `sortable: true`.
- [ ] **Step 4:** Re-run that command plus `npx vitest run --project integration src/pages/settings/administration/__tests__/AdminTablesPagination.integration.test.tsx` and `npx vitest run --project unit src/pages/settings/administration/__tests__/MCPManagementPage.canClone.test.tsx` — expect PASS (update the `canClone` hook mock to return `sort`/`onSort`/`handlePageChange` if it mocks `useMCPManagement`).

---

**negative-constraints:**
- Not in `mcpStore.filters` → Task 1 (explicit arg; no-sort test) honors it; no task writes `this.filters`.
- Omit params when cleared → Task 1 test, Task 3 click-2 assertion.
- No shared Table/`useTableFilters` changes → Tasks 2-3 consume only.
- No backend change → contract section; no backend task.
- Create/clone/rename unchanged → no task touches `store/mcp.ts:219-366`; listed as known limitation.
- No Categories page / other columns → no task touches them.
