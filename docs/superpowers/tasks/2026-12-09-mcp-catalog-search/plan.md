# MCP Catalog Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin search the MCP catalog on Settings -> Administration -> MCPs, with debounced input, page reset on search change, and two empty-state messages.

**Architecture:** Search lives in the page hook `useMCPManagement` as hook-local state, sent per request through the `filters` argument of `mcpStore.indexConfigs`. The shared store `filters` is never written. The page adds a search `Input` with a clear button and passes an `emptyState` to `Table`.

**Tech Stack:** React, TypeScript, Valtio store, Vitest with Testing Library.

**Spec:** none. Requirements arrived inline (EPMCDME-17782); see Acceptance criteria.

## Acceptance criteria

- Typing in the MCP admin search box lists only catalog entries matching the text, after a short debounce.
- A search change returns the list to page 1 (page index 0).
- Changing page, page size or usage sort keeps the active search applied.
- Clearing the search (empty or whitespace-only text) restores the full list at page 1 and sends no `search` parameter.
- The clear button appears only when the search box is non-empty.
- A search with zero matches shows a "no matches" message; an empty catalog with no search shows a different message.
- The shared store `mcpStore.filters` is not changed by searching.
- `mock-server/` is not modified.

## Global Constraints

- Search is sent only as the `search` key of the per-call `filters` argument of `mcpStore.indexConfigs`; `mcpStore.filters` and `setFilters` are not used for search.
- A cleared search is sent as `search: undefined`, never `''`.
- `MCP_SEARCH_DEBOUNCE_MS` (300, `src/constants/mcp.ts:27`) is the debounce delay.
- Do not modify anything under `mock-server/`.
- Follow the existing code style. Commit per task using the repository's existing convention.

## Review Focus

- Whitespace-only search text is treated as cleared; no `search=` is sent. (Task 1)
- Search works for non-admin users, since only the usage sort is gated by role. (Task 1)
- Last typed text wins when several keystrokes land inside one debounce window. (Task 1)
- A search typed while on page 3 returns to page 1 once applied. (Task 1)
- The clear button is absent (not disabled) when the box is empty. (Task 2)

## File Structure

- Modify: `src/pages/settings/administration/hooks/useMCPManagement.ts` (search state, debounce, request plumbing)
- Modify: `src/pages/settings/administration/MCPManagementPage.tsx` (Input, clear button, emptyState)
- Modify: `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts` (hook search tests)
- Create: `src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx` (page search and empty-state tests; a sibling file keeps the sort test's `Table` stub and `lastCall()` assertions untouched)

---

### Task 1: Hook search state, debounced apply, and search carried on every load

**Files:**
- Modify: `src/pages/settings/administration/hooks/useMCPManagement.ts:68-110` and return object `:206-232`
- Test: `src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts`

**Interfaces:**
- Consumes: `mcpStore.indexConfigs(filters: MCPFilters, page, perPage)`; `useDebouncedApply<T>(value, delay, apply)` from `src/hooks/useDebounceApply.ts`; `MCP_SEARCH_DEBOUNCE_MS`, `MCP_DEFAULT_PAGE` from `src/constants/mcp.ts`.
- Produces: hook returns `searchText: string` and `setSearchText: (text: string) => void`. `loadConfigs(page, perPage)` and `handleSort(key)` keep their signatures; both now send the active search.

- [ ] **Step 1: Write the failing tests** in the hook test file, using fake timers and the mocked `indexConfigs`. Cover:
  - typing `'abc'` then advancing `MCP_SEARCH_DEBOUNCE_MS` calls `indexConfigs({ search: 'abc' }, 0, 20)`;
  - two keystrokes inside one window (`'a'`, then `'ab'`) produce one call with `'ab'` and none with `'a'`;
  - from page 2 (`loadConfigs(2, 20)`), a search applied calls with page `0`;
  - whitespace-only text (`'   '`) after a search sends `{}` with page `0`, not `search: ''`;
  - a non-admin user searching sends `search` and no `sort_by_usage`;
  - `mcpStore.filters` is deep-equal to its value before typing.
  Use `expect(mockIndexConfigs).toHaveBeenLastCalledWith({ search: 'abc' }, 0, 20)`; `toHaveBeenLastCalledWith` ignores `undefined`-valued keys, so `{ search: undefined }` matches `{}`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts -t search`
Expected: FAIL, no search argument reaches `indexConfigs`.

- [ ] **Step 3: Implement in `useMCPManagement.ts`**
  - Add `const [searchText, setSearchText] = useState('')` (raw input) and `const [activeSearch, setActiveSearch] = useState<string | undefined>(undefined)` beside `usageSort` at `:68`.
  - Add a fourth parameter `search: string | undefined` to `fetchConfigs` (`:74-84`) and build `filters` as `{ ...(sort && canSortByUsage() ? { sort_by_usage: sort } : {}), search }`.
  - Add `applySearch` in `useCallback`: `const next = term.trim() || undefined`; call `setActiveSearch(next)` and `fetchConfigs(MCP_DEFAULT_PAGE, pagination.perPage, usageSort, next)`. Deps `[fetchConfigs, usageSort, pagination.perPage]`.
  - Call `useDebouncedApply(searchText, MCP_SEARCH_DEBOUNCE_MS, applySearch)` once. `applySearch` must stay a `useCallback`, since an inline function restarts the debounce on every render.
  - `loadConfigs` (`:86-89`) passes `activeSearch`; `handleSort` (`:107`) passes `activeSearch`.
  - Return `searchText` and `setSearchText` alongside `loadConfigs` (`:216`).
  - Nothing writes `mcpStore.filters` or calls `setFilters`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/settings/administration/hooks/__tests__/useMCPManagement.test.ts`
Expected: all tests PASS, including the existing `usage sort retention` describe. Confirm the mount causes exactly one `indexConfigs` call.

- [ ] **Step 5: Commit** per the repository convention.

Test-first: yes — `applies a debounced search as the per-call filter and resets to page 0`

---

### Task 2: Search input with clear action on the page

**Files:**
- Modify: `src/pages/settings/administration/MCPManagementPage.tsx` (imports; destructuring at `:102-122`; render `:187-204`)
- Create: `src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx`

**Interfaces:**
- Consumes: `searchText`, `setSearchText` from Task 1 hook return.
- Produces: the search input and clear button in the page header area above the `Table`.

- [ ] **Step 1: Write the failing test** in the new page test file. Mock the store, user, feature flag and `Table` the same way `MCPManagementPage.sort.test.tsx` does; the `Table` stub must render a search-independent list. Cover:
  - typing `'git'` into the input labelled "Search" then advancing the debounce calls `indexConfigs` with `({ search: 'git' }, 0, 20)`;
  - the clear button (accessible name "Clear search") is absent when the input is empty and present when it has text;
  - clicking it empties the input and calls `indexConfigs` with `({}, 0, 20)`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx`
Expected: FAIL, no element labelled "Search".

- [ ] **Step 3: Implement in `MCPManagementPage.tsx`**
  - Add `searchText` and `setSearchText` to the hook destructuring (`:102-122`).
  - Render `Input` from `@/components/form/Input/Input` with `label="Search"`, `leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}` (`SearchIcon` from `@/assets/icons/search.svg?react`), `className="w-full"`, `value={searchText}`, `onChange` calling `setSearchText`. Match `UsersManagementFilters.tsx:117-124`.
  - When `searchText` is non-empty, render a `Button variant="tertiary"` with `CrossIcon` and accessible name "Clear search" whose click calls `setSearchText('')`. Match `UsersManagementFilters.tsx:173-179`. Render it only when non-empty.
  - Place the input above the `Table` inside `renderContent` (`:187-204`).

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit** per the repository convention.

Test-first: yes — `typing a search sends it as the search filter and clear removes it`

---

### Task 3: Empty states for search and empty catalog

**Files:**
- Modify: `src/pages/settings/administration/MCPManagementPage.tsx:190-204` (add `emptyState` prop to `Table`)
- Test: `src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx`

**Interfaces:**
- Consumes: `activeSearch` is not returned by the hook; use `searchText.trim() !== ''` as the "search active" signal, which matches `applySearch` once the debounce has fired. Also `configs` from the store snapshot.
- Produces: `emptyState: ReactNode` prop on `Table`.

Decision: the page keys the message on whether a search is applied. The store's total is not passed to `Table` today, so when `configs` is empty and no search is applied the message is "catalog empty". Page-beyond-range with no search shows the same message, which is acceptable.

- [ ] **Step 1: Write the failing tests** in the new page test file. Extend the `Table` stub so it renders `emptyState` when `items` is empty. Cover:
  - `indexConfigs` mocked to leave `configs` empty while a search is set shows "No MCP servers match this search.";
  - with no search and empty `configs` the text is "No MCP servers have been added yet.".

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx -t empty`
Expected: FAIL, no empty-state text.

- [ ] **Step 3: Implement in `MCPManagementPage.tsx`**
  - Compute `const isSearching = searchText.trim() !== ''` in the component body.
  - Pass `emptyState={isSearching ? <p>No MCP servers match this search.</p> : <p>No MCP servers have been added yet.</p>}` to `Table` at `:190-204`. Use the existing empty-state text style of `AssistantsEmptyState` (`src/pages/settings/administration/marketplaceManagement/assistants/assistantsConfig.tsx:116-122`) if it renders a component.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/settings/administration/__tests__/MCPManagementPage.search.test.tsx`
Expected: PASS, and the Task 2 tests still PASS.

- [ ] **Step 5: Commit** per the repository convention.

Test-first: yes — `shows a no-matches message for an empty search and a catalog message when nothing is configured`

---

## Negative-constraint pass

- "Do NOT write search into the shared mcpStore.filters": honored by Task 1 (per-call filters only, no `setFilters`); pinned by the `mcpStore.filters` assertion in Task 1 tests.
- "Pass search per request in the filters argument": Task 1 (`applySearch`, `fetchConfigs`).
- "A cleared search must send search undefined, not empty string": Task 1 (`term.trim() || undefined`); pinned by the whitespace test.
- "Do not modify mock-server/": no task touches it; Global Constraints.
- Requirement R6 scope: no task runs typecheck, lint or the full suite, and no task is a review or commit task; the flow owns those.
- Non-goals: none stated.

negative-constraints: checked, 4 items, all honored; no task violates them.
