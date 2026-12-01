# MCP Management: Filter Workflows by MCP Catalog Entry — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Workflows usage-count badge on an MCP management row a link that opens the Workflows list pre-filtered to that MCP catalog entry, using the backend's **generic `filters=` array mechanism** (`mcp_config_id` registered in `WorkflowFilter.FILTER_CONFIG`, same as `categories`/`integration_type`) — not a standalone query param, and with no invalid-id error state, since the backend returns `200` + empty list for both an unknown id and a legitimately-empty match.

**Architecture:** Reuse the shipped `ResourceCounterBadge`/`ProjectResourceCounters` link pattern for MCP-side navigation (Task 1). On the Workflows side, carry the id as a URL query param on the `workflows-all` route; `WorkflowsList`/`WorkflowsListPage` read it and feed it into `workflowsStore.workflowsFilters.mcp_config_id` as a single-element array — the exact same bag `categories`/`integration_type` already populate, so it is JSON-encoded into the existing `filters=` blob by `indexWorkflows` with zero changes to that method (Task 2). A small clearable chip reflects the active filter and removes it from both the URL and the store (Task 3).

**Tech Stack:** React 18, TypeScript, react-router 7 via `useVueRouter`/`useVueRoute`, Valtio (`workflowsStore`), Vitest + React Testing Library.

**Requirements:** EPMCDME-15654 (text supplied inline — no separate spec file; backend contract confirmed against the merged `codemie` branch `EPMCDME-15654_mcp-workflows-filter`). See `## Acceptance criteria` below for the checkable record.

**Technical analysis:** `docs/superpowers/tasks/2026-10-07-mcp-management-filter-workf/technical-analysis.md`

**Confirmed backend contract (final — supersedes any prior standalone-param/404 assumption):** `mcp_config_id` is a key inside the JSON-encoded `filters=` query param on `GET /v1/workflows`, sent as a single-element array (`{"mcp_config_id":["<id>"]}`), composing with `name`/`categories`/`integration_type` the same way those already do. There is no standalone top-level param, no existence validation, and no 404 — an unknown id returns `200` with an empty list, identical to a valid id with zero matches.

Commit per task using the repository's existing convention.

## Global Constraints

- `mcp_config_id` must be added as a key **inside** `workflowsStore.workflowsFilters` (merged via the existing generic bag), never as a separate top-level query segment appended to the request URL in `indexWorkflows` (`src/store/workflows.ts:170-201`) — that method requires **zero changes**.
- Send it as a **single-element array** (`[id]`), matching the shape `categories`/`integration_type` already use, so it round-trips through `makeCleanObject`/`JSON.stringify` identically.
- No distinct "invalid id" empty/error state. An id matching zero workflows (unknown or just empty) renders the existing "No workflows found." block (`WorkflowsList.tsx:265-271`) unchanged.
- No navigation `state` — carry the filter via the `mcp_config_id` query param on the `workflows-all` route, per the `ProjectResourceCounters` precedent.
- `workflowsStore.clearWorkflowsFilters()` runs on every scope mount in `WorkflowsListPage.tsx:41-45` and will wipe `mcp_config_id` out of the filters bag; the task reading the id from the URL must re-apply it **after** that clear, in the same effect, so the id survives into the request that effect's owner triggers — not merely set-once in a sibling effect that an unrelated clear can wipe silently.
- Out of scope: Assistants/Skills drill-down, MCP save validation/stripping on workflow write paths, autonomous workflow inclusion changes, any backend change (already merged).

## Review Focus

- Confirm no task appends `mcp_config_id` as its own `&mcp_config_id=` URL segment or calls `api.get` with a second parameter for it — it must only ever appear inside the `filters=` JSON blob.
- Confirm `mcp_config_id` is sent as `["<id>"]`, not a bare string, matching `categories`/`integration_type`.
- Confirm no task adds a branch distinguishing "zero results because the id is unknown" from "zero results because the id has no linked workflows" — both must hit the same existing empty-state block.
- Confirm the fix for the `clearWorkflowsFilters()` ordering risk above is actually exercised by a test that applies a name search (or otherwise triggers a second fetch) after the MCP filter is already active, and asserts `mcp_config_id` is still present on that second request — not just on the very first one.
- Confirm the clear control removes `mcp_config_id` from the URL (via `router.push` with the key omitted) **and** from `workflowsStore.workflowsFilters` (so `makeCleanObject` drops it from the next `filters=` blob) — not just visually hides a chip while the filter stays active.

---

### Task 1: MCP list — make the Workflows badge a link

**Files:**
- Modify: `src/pages/settings/administration/components/MCPResourceCounters.tsx`
- Test: `src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx` (new)

**Interfaces:**
- Produces: Workflows badge navigates to `workflows-all` with query `{ mcp_config_id: config.id }`, via `useVueRouter().resolve` exactly as `ProjectResourceCounters.tsx:44-50`'s `buildTo` does.

- [ ] **Step 1: Write the failing test** — render `MCPResourceCounters` with a router context and a `config` fixture (`id: 'mcp-1'`), assert the Workflows badge is an anchor whose `href` contains `mcp_config_id=mcp-1` on path `/workflows/all`, and that the Assistants/Skills badges remain plain (no `href`).
- [ ] **Step 2: Run it, confirm it fails** (badge currently has no `to`).
- [ ] **Step 3: Implement** — add `useVueRouter`, a local `buildTo` helper (copy `ProjectResourceCounters.tsx:44-50`, swapping `{ project: project.name }` for `{ mcp_config_id: config.id }`), pass `to={buildTo('workflows-all')}` on the Workflows `ResourceCounterBadge` only.
- [ ] **Step 4: Run it, confirm it passes.**
- [ ] **Step 5: Commit.**

Test-first: yes — "Workflows badge in MCPResourceCounters renders a link to /workflows/all?mcp_config_id=<config.id>; Assistants/Skills badges stay non-links."

---

### Task 2: Workflows list — apply `mcp_config_id` into `workflowsFilters` from the URL

**Files:**
- Modify: `src/pages/workflows/WorkflowsListPage.tsx` — the scope-mount effect (`:41-45`, currently `clearWorkflowsFilters()` only).
- Modify: `src/pages/workflows/components/WorkflowsList.tsx` — the fetch-triggering mount effect (`:106-111`).
- Test: `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx`

**Interfaces:**
- Consumes: `route.query.mcp_config_id` (string | undefined) via `useVueRoute()` (already imported in both files).
- Produces: whenever `mcp_config_id` is present in the URL, `workflowsStore.workflowsFilters.mcp_config_id` is `[id]` on every request built by `indexWorkflows` for that mount, including any later request triggered by `WorkflowsFilters` (e.g. typing a name search) — i.e. the id must still be present after `WorkflowsListPage`'s existing `clearWorkflowsFilters()` call, not merely set once before it. Implementation is free to pick where exactly it re-applies the id (e.g. immediately after `clearWorkflowsFilters()` in the same effect, mirrored by `WorkflowsList`'s own effect reading the same query param before its `indexWorkflows()` call) as long as both the first paint and any subsequent filter-driven refetch carry it.
- No changes to `indexWorkflows` itself (`src/store/workflows.ts:170-201`) — it already JSON-encodes the whole `workflowsFilters` bag.

- [ ] **Step 1: Write the failing test** — in `WorkflowsListPage.integration.test.tsx`: (a) render at `scope="all"` with route query `?mcp_config_id=mcp-1`, mock the `v1/workflows` call, assert the captured request URL's `filters=` JSON contains `"mcp_config_id":["mcp-1"]`; (b) with the same query, type into the search box and assert the *next* request's `filters=` JSON contains both `"name":...` and `"mcp_config_id":["mcp-1"]` together (composition, and survival past the scope-mount clear).
- [ ] **Step 2: Run it, confirm it fails** (`mcp_config_id` is never read from the URL today).
- [ ] **Step 3: Implement** per the Interfaces note above.
- [ ] **Step 4: Run it, confirm it passes.**
- [ ] **Step 5: Commit.**

Test-first: yes — "navigating to Workflows with ?mcp_config_id=<id> puts mcp_config_id:[<id>] inside the filters= blob on both the first fetch and a later fetch triggered by name search, without a dedicated query param or store method change."

---

### Task 3: Clear affordance for the MCP filter

**Files:**
- Modify: `src/pages/workflows/components/WorkflowsList.tsx` — render a small dismissible chip above the list when `workflowsStore.workflowsFilters.mcp_config_id` is set.
- Test: `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx`

**Interfaces:**
- Consumes: `useSnapshot(workflowsStore).workflowsFilters.mcp_config_id`, `useVueRouter`/`useVueRoute`.
- Produces: a chip reading e.g. `Filtered by MCP server` with a close control. On click: removes `mcp_config_id` from the URL query via `router.push` with the key omitted, sets `workflowsStore.workflowsFilters.mcp_config_id = undefined` (dropped by `makeCleanObject` on the next encode), and calls `workflowsStore.indexWorkflows()` so the next request's `filters=` blob no longer carries it.

- [ ] **Step 1: Write the failing test** — with `?mcp_config_id=mcp-1` and a 200 response, assert the chip renders; click its close control and assert (a) the next captured `v1/workflows` request's `filters=` JSON has no `mcp_config_id` key, and (b) the URL query no longer has `mcp_config_id`.
- [ ] **Step 2: Run it, confirm it fails** (no chip/clear path exists yet).
- [ ] **Step 3: Implement** the chip and `onClear` handler per the Interfaces note above.
- [ ] **Step 4: Run it, confirm it passes.**
- [ ] **Step 5: Commit.**

Test-first: yes — "a visible, clickable chip clears mcp_config_id from both the next request's filters= blob and the URL, returning to the default unfiltered list."

---

## Acceptance criteria

- [ ] The Workflows-count badge on an MCP management row is a link; activating it navigates to the Workflows list (`workflows-all`) filtered to that MCP catalog entry's linked workflows.
- [ ] Every `GET v1/workflows` request made while the MCP filter is active carries `mcp_config_id` as a single-element array **inside** the same `filters=` JSON blob that already carries `categories`/`integration_type` — never as a standalone top-level query param.
- [ ] Using the Workflows name-search control while the MCP filter is active sends both `name` and `mcp_config_id` together inside the same `filters=` blob.
- [ ] The filter is clearable via a visible affordance on the Workflows list; clearing it removes `mcp_config_id` from both the next request and the URL, returning to the default unfiltered list.
- [ ] An MCP id with zero matching workflows — whether unknown or simply unlinked — renders the Workflows list's standard "No workflows found." empty state; no distinct invalid-id error state exists anywhere in the change.

## Negative constraints

- "NOT a standalone/top-level query param — must be nested inside the existing `filters=` JSON blob, as an array, the same mechanism `categories`/`integration_type` use" → honored by Task 2, which only ever writes `mcp_config_id` into `workflowsStore.workflowsFilters` and leaves `indexWorkflows`'s URL-building untouched; Review Focus calls out any task that appends a separate query segment as a defect.
- "NO backend existence-validation / NO 404 case for this filter" and "Do NOT implement any dedicated... 404/invalid-id detection" → no task adds error-status branching for this filter; Task 2/3 tests assert the normal 200 flow only.
- "Both cases render the Workflows list's existing standard empty state... no separate error banner, no distinct invalid-id UI state" → explicitly a Global Constraint; `WorkflowsList.tsx:265-271`'s existing block is left unmodified by every task.
- "The filter must be clearable... removes mcp_config_id from workflowsFilters... and removes the query param from the URL" → honored by Task 3's `onClear`, which touches both the store field and the URL, not just UI visibility.
- "Must compose with existing name search exactly as categories/integration_type already compose with it" → honored by Task 2's design (merge into the same generic bag) and verified directly by its second test case; Review Focus specifically flags the `clearWorkflowsFilters()` ordering risk that could otherwise silently break this.
- Out-of-scope items (Assistants/Skills drill-down, MCP save validation/stripping, autonomous workflow inclusion changes, backend changes) → no task touches those files, endpoints, or write paths.
