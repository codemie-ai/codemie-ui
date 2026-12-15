# MR 2053 Review Threads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close two items from the open threads on GitLab MR 2053 (EPMCDME-15540, Sort MCP servers by name): refetch the list after a successful save, and drop a redundant `undefined` default.

**Architecture:** `handleModalSubmit` in the `useMCPManagement` hook reuses the hook's existing `fetchConfigs(page, perPage, sort)` loader after a save. The store is unchanged apart from one parameter declaration.

**Tech Stack:** React hooks, Valtio, Vitest.

**Spec:** none; requirements inline in the dispatch. Evidence in `technical-analysis.md` (same directory).

Commit per task using the repository's existing convention. Do not commit or push unless asked. Run quality gates one at a time (`.ai-run/guides/quality-gates.md`).

## Acceptance criteria

- After a successful create, clone or edit save, `mcpStore.indexConfigs` is called with the active sort; create and clone use `MCP_DEFAULT_PAGE`, edit keeps the current page and perPage.
- A failed refetch does not fail the submit.
- `useMCPManagement.test.ts` covers the refetch, and the existing `handleModalSubmit` tests still pass.
- `indexConfigs` in `src/store/mcp.ts` declares `sort?: SortState`, with no behavior change.
- `deleteConfig` is untouched, and nothing claims the Sonar quality gate is fixed.

## Global Constraints

- Surgical changes, match existing style, no new dependencies.
- Out of scope, reply-only, no code: thread "merge-blocker, Name sort does not reorder until backend is upgraded" (release ordering: the backend MR must deploy first; note it in the MR description). Also out of scope: `fetchConfigList` (7 params, complexity), the `sonar.test.inclusions` glob for `*.test.tsx`, and delete (`src/store/mcp.ts` ~457).

negative-constraints: do not touch delete (Task 1 edits only `handleModalSubmit`); a failed refetch must not fail the submit (`fetchConfigs` swallows errors and there is no extra throw path); do not claim the Sonar gate is fixed (Task 2 caveat); the merge-blocker thread and other Sonar candidates are reply-only (above). No task violates any of them.

### Task 1: Refetch the list after a successful save

**Files:**
- Modify: `src/pages/settings/administration/hooks/useMCPManagement.ts:131-153` (`handleModalSubmit`)
- Test: `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts` (`handleModalSubmit` tests at ~123, ~247, ~267)

**Interfaces:**
- Consumes: `fetchConfigs(page: number, perPage: number, nextSort: SortState): Promise<void>` (`useMCPManagement.ts:73`), which logs and swallows errors. Also `pagination.page`, `pagination.perPage` and `sort` from the hook scope, and `MCP_DEFAULT_PAGE`.
- Produces: no signature change. `handleModalSubmit` now also reloads the list.

Test-first: yes — after a successful create, clone or edit save, `mcpStore.indexConfigs` is called with the active sort (and a `{}` filter); today no refetch happens after a save, so the assertion fails.

- [ ] **Step 1: Write the failing tests.** In `useMCPManagement.test.ts`, add the following. Clear `indexConfigs` after the mount fetch so only the post-save call is asserted, as the existing tests at ~169 and ~206 do.
  - `refetches with the active sort after create`: assert `toHaveBeenLastCalledWith({}, 0, 10, { sortKey: 'name', sortOrder: 'asc' })`.
  - `refetches with the active sort after clone`: same assertion, using the clone setup at ~115.
  - `refetches the current page and perPage after edit`: set the snapshot `pagination.page` to 2 and use the edit setup at ~235. Assert `toHaveBeenLastCalledWith({}, 2, 10, <sort>)`.
  - `refetches with the changed sort after a sort change`: call `onSort` first, then save. Assert the refetch carries the new sort.
  - `still resolves and closes the modal when the refetch fails`: `mockRejectedValueOnce` on `indexConfigs`. `handleModalSubmit` resolves and `showModal` is false.
- [ ] **Step 2: Run** `npx vitest run src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement in `handleModalSubmit`.** After the placeholder-warning toast and `handleModalClose()`, add `await fetchConfigs(isEdit ? pagination.page : MCP_DEFAULT_PAGE, pagination.perPage, sort)`.
  - Compute `isEdit` before the store call, as the non-clone branch with `editingServer`. Clone and create use `MCP_DEFAULT_PAGE`.
  - Use no extra try/catch, because `fetchConfigs` already swallows errors.
  - Update the dependency array to `[editingServer, modalMode, cloneSource, handleModalClose, fetchConfigs, pagination.page, pagination.perPage, sort]`.
- [ ] **Step 4: Update the existing `handleModalSubmit` tests** at ~123, ~247 and ~267 only where the new refetch breaks their assertions (for example `indexConfigs` call counts). Do not weaken other assertions.
- [ ] **Step 5: Run** the same vitest file. Expected: all PASS. Then run `npx eslint` on the two touched files, and `npx tsc --noEmit` as a separate step per `quality-gates.md`.

### Task 2: Drop the redundant `undefined` default (best-effort Sonar smell)

**Files:**
- Modify: `src/store/mcp.ts:215-220` (`indexConfigs` parameter list)

Test-first: no — the change is behavior-neutral (typescript:S4623, a redundant `undefined` default); the existing `store/__tests__/mcp.test.ts` and hook tests are the regression check.

- [ ] **Step 1: Change `sort: SortState | undefined = undefined` to `sort?: SortState`** in `indexConfigs`. Leave the JSDoc and every other line alone. Run `npx vitest run src/store/__tests__/mcp.test.ts` and `npx tsc --noEmit` one at a time. Expected: PASS and no type errors.

**Caveat for the MR reply:** this is a best-effort guess at 1 of the 8 Sonar smells. The 8 smells could not be listed (no `SONAR_TOKEN`; the PR report needs auth), so do not claim the quality gate is fixed. Confirm via the PR dashboard, or `SONAR_TOKEN=<token> npm run sonar-local` on a network that reaches the Sonar host.

## Review Focus

- Save while a non-default page is shown: edit keeps `pagination.page` and `perPage`; create and clone go to page 0 (Task 1 tests).
- Refetch fails after a successful save: submit still resolves and the modal closes (Task 1 test).
- Save while the Assignments sort (`sort_by_usage`) is active: `fetchConfigs` already maps it to the filter, so passing `sort` unchanged covers it.
