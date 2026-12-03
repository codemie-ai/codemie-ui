# Assistants list: post-load URL write must not restore cleared filters (EPMCDME-18258) Implementation Plan

**Goal:** After a main-list load, `updateURL` writes page/per_page into the live address and only the newest load writes.
**Architecture:** One production file, `src/pages/assistants/hooks/useAssistantsList.tsx`, plus its test file. Templates, Skills, Workflows, `utils/filters.ts`, `useVueRouter` are untouched.
**Conventions:** Vitest + `renderHook` per `.ai-run/guides/testing/testing-patterns.md`. Commit per task using the repository's existing convention. Do not run whole-suite gates; the flow owns them.

Negative constraints checked: no Templates change (no task touches `AssistantsListPage.tsx`); no change to `utils/filters.ts`, `useVueRouter` semantics, saved-filters restore effect, or Skills/Workflows (no task touches them); page only for pages 2+, per_page only when not 12 (kept in Task 1).

## Task 1: Write page/per_page into the live address

**Files:** Modify `src/pages/assistants/hooks/useAssistantsList.tsx:66-85`; Test `src/pages/assistants/hooks/__tests__/useAssistantsList.test.tsx`.

Test-first: yes — with the render snapshot holding `mcp_config_ids` and the live `state.location.search` empty, `replace` is called with a query lacking `mcp_config_ids` (fails today because the snapshot is merged).

- [ ] Step 1: Test setup. In the `@/hooks/useVueRouter` mock (`:22-31`), make `currentRoute.value.query` a mutable hoisted `mockSnapshotQuery` (default `{}`), and expose the real `parseSearchParams` (via `vi.importActual`). Add `search: ''` to `mockHashRouter.state.location` (`:36`), reset it and the snapshot in `beforeEach`.
- [ ] Step 2: Add failing tests in a new `describe('updateURL reads the live address')`:
  1. stale snapshot `{mcp_config_ids: 'x'}`, live search `''` -> `replace` query has no `mcp_config_ids`.
  2. live search `?project=a&mcp_config_ids=b`, load page 1 with perPage 24 -> query equals `{project:'a', mcp_config_ids:'b', page:'2', per_page:'24'}`.
  3. live search `?page=3&per_page=24`, load page 0 / perPage 12 -> query has neither `page` nor `per_page`.
- [ ] Step 3: Run only this file; confirm 1 and 2 fail.
- [ ] Step 4: In `updateURL`, replace the `router.currentRoute.value.query` read with `parseSearchParams(new URLSearchParams(getRouter().state.location.search))` (import from `@/hooks/useVueRouter`), keep the page/per_page rules and the `router.replace({ query })` call unchanged. Update the `useCallback` deps accordingly.
- [ ] Step 5: Run the file; all cases, including the existing ones, pass.

## Task 2: Only the newest load writes the address

**Files:** Modify `src/pages/assistants/hooks/useAssistantsList.tsx:88-126`; Test same file as Task 1.

Test-first: yes — two loads resolved out of order (older resolves last) produce exactly one `replace`, from the newer load (fails today: two writes).

- [ ] Step 1: Add failing test `describe('overlapping loads')`: `mockLoadAssistants` returns two deferred promises; start load A (page 0) then load B (page 1); resolve B then A; assert `mockReplace` called once with `page: '2'`. Add a second case: A resolves first while B is pending -> A does not write, B writes after it resolves.
- [ ] Step 2: Run the file; confirm both fail.
- [ ] Step 3: Add `const loadRequestRef = useRef(0)`. In `loadAssistantsList`, take `const requestId = ++loadRequestRef.current` at call start; in the post-await block, add `requestId === loadRequestRef.current` to the existing pathname/favorites condition guarding `updateURL`. Leave `setLoadVersion` unconditional.
- [ ] Step 4: Run the file; all cases pass.
