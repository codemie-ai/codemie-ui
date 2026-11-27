# Model Management Pagination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Paginate the Model Management list at `/settings/administration/models` (EPMCDME-17819).

**Architecture:** The backend list API (`GET v1/admin/llm/status`, `adminModels.ts:83`) is unpaginated, so slice the already-filtered list client-side and pass the slice to the shared `Table`, which renders `Pagination` itself. The whole-catalog draft in `useModelsSettingsDraft` is untouched, so unapplied status changes survive page changes.

**Tech Stack:** React, TypeScript, Valtio, Vitest + RTL.

Commit per task using the repository's existing convention (ticket key EPMCDME-17819).

## Acceptance criteria

- With more models than one page, pages are navigable with no model lost or repeated.
- Pagination shows the current page and only offers existing pages.
- Filters and search apply before paging; pages reflect filtered results.
- Status selectors and bulk actions work for models on any page.
- Changing page keeps unapplied status changes (draft, dirty markers, Apply/Discard state).
- One page or zero results: no pagination controls; empty list shows the Table empty state.

## Decisions

- Page size: default 10, the first entry of `DECIMAL_PAGINATION_OPTIONS` (`src/constants/index.ts:121`, string values). Convert with `Number(...)` at the page; do not touch the duplicate in `constants/common.ts`.
- Pass `pagination={{ page, totalPages, perPage }}` WITHOUT `totalCount`, so `Table` stays out of lazy mode (`Table.tsx:289`).
- Page resets to 0 on filter change; the page index is clamped to the last page when the list shrinks (e.g. after save re-index).
- Select-all selects selectable rows on the current page only; `isAllSelected` is true when every selectable row on the current page is selected. Selection is cleared on page or per-page change so a bulk action never includes hidden rows. The existing prune effect (`ModelsManagementPage.tsx:137-144`) stays on the full filtered list.
- Summary line (`:123-131`), `providers`, `GlobalDefaultSelector` keep using the full filtered / unfiltered lists.

## Task 1: Pure paging helper

**Files:**
- Modify: `src/pages/settings/administration/utils/modelsFilters.ts` (append after `filterAdminModels`, :30)
- Test: `src/pages/settings/administration/utils/__tests__/modelsFilters.test.ts` (extend if present, else create)

**Interfaces:**
- Produces: `paginateModels(models: AdminModel[], page: number, perPage: number): { items: AdminModel[]; page: number; totalPages: number }` — `page` is the 0-based index clamped to `[0, totalPages - 1]`; `totalPages` is `Math.max(1, ceil(len/perPage))`.

- Test-first: yes — 25 models, perPage 10: pages 0..2 yield 10/10/5 items whose concatenation equals the input with no duplicates; page 7 clamps to 2; empty list returns `items: []`, `page: 0`, `totalPages: 1`.
- [ ] Write the failing tests above, run `npx vitest run <test file>` and see them fail.
- [ ] Implement `paginateModels` with a clamped `slice`; run again and see them pass.

## Task 2: Wire pagination into the page

**Files:**
- Modify: `src/pages/settings/administration/ModelsManagementPage.tsx` (state near :109-110, `Table` at :270-282, select-all at :146-151 and :280)
- Test: `src/pages/settings/administration/__tests__/ModelsManagementPage.test.tsx`

**Interfaces:**
- Consumes: `paginateModels` from Task 1.

- Test-first: yes — with 25 mocked models: page 1 shows 10 rows and a pagination control; clicking page 2 shows the next rows; changing a status on page 1, moving to page 2 and back keeps the changed value and Apply enabled; a search matching 3 models shows them with no pagination controls; zero matches shows the empty state with no pagination; select-all on page 2 selects only that page's selectable rows and moving pages clears the selection.
- [ ] Add `page` / `perPage` state (`useState`, default 0 / 10 via `Number(DECIMAL_PAGINATION_OPTIONS[0].value)` — confirm the option shape in `constants/index.ts:121`).
- [ ] Compute `paged = useMemo(() => paginateModels(filteredModels, page, perPage), ...)`; render `Table items={paged.items}`, `pagination={{ page: paged.page, totalPages: paged.totalPages, perPage }}` and `onPaginationChange` (set page/perPage, call `clearSelection`).
- [ ] Wrap `setFilters` so a filter change also resets `page` to 0.
- [ ] Make `handleSelectAllChange` and `isAllSelected` operate on the current page's selectable rows (`paged.items.filter(isModelStatusEditable)`); leave `selectableModels` for the prune effect.
- [ ] Run the test file and see the new and existing cases pass.

## Negative-constraint pass

- "Pagination does not silently discard unapplied status changes": Task 2 leaves `useModelsSettingsDraft` untouched and no refetch occurs on page change.
- "Without losing or repeating models": Task 1 test asserts concatenated pages equal the input.
- No whole-suite gate, browser verification or commit tasks are included, since the calling flow owns them.
