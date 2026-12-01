# EPMCDME-16492 MCP per-type usage counts - Implementation Plan

**Goal:** Adapt MCP admin UI to backend 16640 (nullable per-type counts, no `usage_count`, delete 409 details, sortable Assignments). Spec: `spec.md`; research: `technical-analysis.md`.

**Conventions:** Commit per task using the repository's existing convention (ticket key required). Valtio store + hook patterns per `.ai-run/guides/patterns/state-management.md`; tests per `.ai-run/guides/testing/testing-patterns.md`. Paths below are under `src/` unless stated; `admin/` = `pages/settings/administration/`.

**Settled open items**
- Sort state lives in `useMCPManagement` (not store, not `setFilters`). `Table` passes only the column key to `onSort` and renders whatever `sort` it is given (`components/Table/Table.tsx:141`, `TableColHeader.tsx:91`), so the asc -> desc -> none cycle is a pure state machine in the hook; no Table change needed.
- Stale responses: whether Table blocks clicks while loading is unverified, so `indexConfigs` gets a request counter and ignores superseded responses.
- No `nullLabel` prop: "—" is the only null rendering, exported as a constant `NULL_COUNT_LABEL` from `ResourceCounterBadge.tsx`.
- Plan notes applied: stale-response counter (Task 4); `linked_*_count` passed through untouched with badge null/undefined/0 test (Tasks 1-2); 409 message built from numbers, rendered as plain text (Task 3).

---

### Task 1: Nullable counts on types and ResourceCounterBadge
Files: `types/entity/mcp.ts:57-60`, `admin/projectsManagement/ResourceCounterBadge.tsx:21-39`, its test (new `__tests__/ResourceCounterBadge.test.tsx`).
- Type `linked_*_count` as `number | null` (optional kept). Do not touch `usage_count` here (Task 3).
- Badge `count: number | null | undefined`; `null` renders `NULL_COUNT_LABEL` ("—"), `undefined` and `0` render 0 (Projects/Categories unchanged).

Test-first: yes - badge renders "—" for `null`, "0" for `undefined`, "0" for `0`, "5" for 5.

### Task 2: Shared count renderer for list and details
Files: `admin/components/MCPResourceCounters.tsx:30-59`, `admin/components/MCPServerDetails.tsx:155-163,191`, `constants/mcp.ts` (add `MCP_COUNT_VISIBILITY_NOTE`), tests `MCPResourceCounters.test.tsx`, `MCPServerDetails.test.tsx`.
- `MCPResourceCounters`: pass `linked_*_count` through untouched; workflows link becomes `mcp_config_ids: [config.id]` (line 56); if all three are null render one "—" and no badges; tooltip for numeric counts is `"<Type>: " + MCP_COUNT_VISIBILITY_NOTE`, for null counts just the type name.
- `MCPServerDetails`: delete `ServerUsageSection`; render a "Linked resources" `DetailsProperty` containing `MCPResourceCounters`.

Test-first: yes - counters show "—" for null, 0 for 0, single "—" when all null; workflows link query contains `mcp_config_ids` as array; tooltip with note on numeric badge only; details panel shows the three counts and no "Usage Count".

### Task 3: Remove MCP `usage_count`
Files: `types/entity/mcp.ts:57`, `pages/assistants/.../MCPToolkit/MCPMarketplaceCard.tsx:181-191`; fixtures in `store/__tests__/mcp.test.ts`, `MCPMarketplaceCard.test.tsx`, `admin/hooks/__tests__/useMCPManagement.test.ts`, `MCPServerDetails.test.tsx` (see analysis section "Consumers"). Leave Skills and CLI-insights `usage_count`.
- Delete the field and the Marketplace card badge; strip it from the four fixtures.

Test-first: yes - Marketplace card renders no usage badge even if the mock config carries no count; `npx tsc` finds no remaining MCP `usage_count` reference (grep `usage_count` limited to skill/CLI-insights files).

### Task 4: Delete 409 end to end
Files: new `admin/utils/formatDeleteError.ts` (+ test), `store/mcp.ts:375-395`, `admin/hooks/useMCPManagement.ts:118-156`, `admin/components/MCPServerActions.tsx:56-63`, `admin/MCPManagementPage.tsx:122-130`, tests in `store/__tests__/mcp.test.ts`, `useMCPManagement.test.ts`.
- `formatDeleteError(error)`: pure; reads `error.parsedError` (`utils/api.ts:195`); if `details` is an object with `linked_*_count` return `"Cannot delete: used by N assistants, N skills, N workflows"`-style text from the numbers; else `message`, else `help`, else generic text. Plain string, no HTML.
- `deleteConfig`: call `api.delete(url, undefined, { skipErrorHandling: true })` (`utils/api.ts:174`); keep rethrow; drop the axios-shaped `response.data` read for this method only.
- `handleDeleteServer` / `handleDeleteFromDetails`: catch, show one `toaster.error(formatDeleteError(e))`, return success boolean, never reject. `handleDeleteFromDetails` closes the panel only on success.
- `MCPServerActions.confirmDelete` awaits `onDelete` and closes the confirm dialog only on success (page wrapper returns the promise).

Test-first: yes - formatter returns counts text for object details, `message` for string details (race shape), `help` fallback; hook shows exactly one toast on refusal, keeps `detailsServer` and the list item, no unhandled rejection; success closes panel and dialog; store passes `skipErrorHandling: true`.

### Task 5: Sortable Assignments
Files: `types/entity/mcp.ts:87-94` (add `sort_by_usage?: 'asc' | 'desc'` to `MCPFilters`), `store/mcp.ts:102-134` (request counter), `admin/hooks/useMCPManagement.ts:58-71`, `admin/MCPManagementPage.tsx:37-72,111-119,178-190`, tests `store/__tests__/mcp.test.ts`, new `MCPManagementPage` sort test.
- Store: module-level `latestIndexRequestId`; `indexConfigs` increments it and, after the await, skips assigning `configs`/`pagination`/`loading` when superseded. Sort travels only in the per-call `filters` argument, never `setFilters`.
- Hook: state `usageSort: 'asc' | 'desc' | undefined`; `handleSort('assignments')` cycles asc -> desc -> undefined and reloads page 0; one `loadConfigs(page, perPage)` used by mount, pagination and any refresh, always passing `sort_by_usage` when set. Only admin-or-maintainer (`userStore`) sends sort.
- Page: `assignments` gets `sortable: true` only for admin-or-maintainer; remove `sortable` from `name`; pass `sort={{sortKey:'assignments', sortOrder}}` and `onSort` to `Table` (`Table.tsx:58-60`).

Test-first: yes - click Assignments sends `sort_by_usage=asc`, then `desc`, then no param and resets to page 0; pagination keeps the sort; shared `mcpStore.filters` never contains `sort_by_usage`; a slow earlier response arriving after a later one does not overwrite `configs`; non-admin/non-maintainer has no sortable header; Name header has no sort control.

---

## Negative-constraint pass
- No new HTML sink: Task 4 plain-text toast built from numbers. Honored.
- Do not change Projects/Categories badge: Task 1 keeps `undefined` as 0. Honored.
- Do not touch Skills/CLI-insights `usage_count`: Task 3 scoped. Honored.
- No repeatable `mcp_config_ids` query param / no list-page changes / no visibility note on lists: Task 2 touches only MCP screens. Honored.
- No `setFilters` for sort: Task 5. Honored.
- No unused rollback API or `disabled_mcp_servers` code (deferred): no task. Honored.
- Other store catches (index/create/clone/update) untouched: Task 4 edits `deleteConfig` only. Honored.
