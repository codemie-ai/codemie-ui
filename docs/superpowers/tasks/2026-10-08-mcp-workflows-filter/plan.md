# MCP Servers Workflows Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the ad hoc `?mcp_config_id=` chip/query-param mechanism on `/workflows/all` with a
persistent "MCP Servers" dropdown filter that follows the existing `Categories`/`Project` filter
pattern exactly.

**Architecture:** Register `mcp_config_id` as a known multi-value filter key in the shared
`filters.ts` URL+localStorage layer, add a `useMcpConfigOptions` hook mirroring
`useProjectOptions`, wire a new server-side-search `Multiselect` definition into
`WorkflowsFilters.tsx` between `integration_type` and `CREATED_BY`, and delete the ad hoc
mechanism (mount-effect query read + chip) from `WorkflowsList.tsx` and `WorkflowsListPage.tsx`.

**Tech Stack:** React 18, TypeScript, Valtio, Vitest + React Testing Library (`unit` and
`integration` projects).

**Spec:** Requirements supplied inline by the caller (no `spec.md` for this task); see Acceptance
criteria below. Research: `docs/superpowers/tasks/2026-10-08-mcp-workflows-filter/technical-analysis.md`.

## Global Constraints

- This is a **replacement**, not an addition: the old ad hoc mechanism (route-query read in
  `WorkflowsList.tsx`'s mount effect, the `mcpConfigId`/`clearMcpFilter`/`mcpFilterChip` block and
  both its render sites, and the clear/apply effect in `WorkflowsListPage.tsx`) must be fully
  deleted, not left running alongside the new dropdown.
- The new filter must use **server-side search** (`onFilter`/`loading`/`filterPlaceholder` wired
  to a debounced loader), matching the `project` definition — not a client-side `filter: true`
  multiselect like `integration_type`.
- `mcp_config_id` goes into the **global** `knownFilterKeys.multiple` array in `src/utils/filters.ts`
  (same convention as `integration_type`), not a workflows-only key list.
- Do not touch `MCPResourceCounters.tsx` / `ProjectResourceCounters.tsx` — both already compose
  correctly via the single-key `router.resolve` pattern once `mcp_config_id` is a registered key.
- Commit per task using the repository's existing convention.

## Review Focus

- A stale `mcp_config_id` left in `newQuery` by `handleApply` when another filter changes (not
  deleting it would leak old selections into new filter combinations) — covered by Task 4's
  `handleApply` test.
- `areFiltersEmpty` reporting "not empty" forever because the new key isn't included in its check,
  so the sidebar's clear-all affordance never activates with only an MCP filter selected — covered
  by Task 4.
- The badge-driven arrival path (`?mcp_config_id=<id>` in the URL on first mount) must still
  pre-select the dropdown and filter the list, since `MCPResourceCounters.tsx` is explicitly left
  unmodified and depends on `mcp_config_id` round-tripping through `getFilters` — covered by
  Task 7's rewritten integration test.
- Deleting `CrossIcon`/`Button` imports in `WorkflowsList.tsx` without checking every usage site
  would break the file if `Button` turned out to be used elsewhere — covered by Task 5's full-file
  scan step (confirmed in this pass: `Button` is used only inside the deleted `mcpFilterChip`
  block, so both imports are safe to remove).
- The second `mcpFilterChip` render site (empty-state branch has one at line 306; the loaded-list
  branch has a second at line 320) must both be removed — covered by Task 5.

---

### Task 1: Register `mcp_config_id` as a known multi-value filter key

**Files:**
- Modify: `src/utils/filters.ts:68-79`
- Test: `src/utils/__tests__/filters.test.ts`

**Interfaces:**
- Produces: `knownFilterKeys.multiple` now includes `'mcp_config_id'`, so `getFiltersFromUrl`,
  `getFilters`, and `updateUrlWithFilters` treat it as a repeated query param, same as
  `integration_type`.

- [ ] **Step 1: Write the failing test**

Add to `src/utils/__tests__/filters.test.ts` (follow the existing `multiple`-key assertions, e.g.
the "returns multiple values for a multiple-type key" test around line 313):

```ts
it('parses mcp_config_id as a multiple-type key', () => {
  const url = '?mcp_config_id=mcp-1&mcp_config_id=mcp-2'
  Object.defineProperty(window, 'location', {
    value: { ...window.location, search: url },
    writable: true,
  })
  expect(getFiltersFromUrl().mcp_config_id).toEqual(['mcp-1', 'mcp-2'])
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/utils/__tests__/filters.test.ts`
Expected: FAIL — `mcp_config_id` is `undefined` because the key isn't in `knownFilterKeys.multiple` yet.

- [ ] **Step 3: Implement**

In `src/utils/filters.ts:68-79`, add `'mcp_config_id'` to the `multiple` array (after
`'integration_type'`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/utils/__tests__/filters.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Test-first: yes — "parses mcp_config_id as a multiple-type key" fails until the key is registered.

---

### Task 2: Add `mcp_config_id` to `INITIAL_WORKFLOWS_FILTERS`

**Files:**
- Modify: `src/pages/workflows/constants.ts:44-51`

**Interfaces:**
- Consumes: nothing new.
- Produces: `INITIAL_WORKFLOWS_FILTERS.mcp_config_id === []`, used as the default in Task 4's
  `initialFilterValues` destructure and `areFiltersEmpty` check.

- [ ] **Step 1: Implement**

In `src/pages/workflows/constants.ts:44-51`, add `mcp_config_id: [] as string[],` after
`integration_type: [] as string[],`.

- [ ] **Step 2: Commit**

Test-first: no — a plain object-literal constant with no branching logic; exercised indirectly by
Task 4's tests.

---

### Task 3: `useMcpConfigOptions` hook

**Files:**
- Create: `src/hooks/useMcpConfigOptions.ts`
- Test: `src/hooks/__tests__/useMcpConfigOptions.test.ts`

**Interfaces:**
- Consumes: `mcpStore.indexConfigs(filters?: MCPFilters, page?: number, perPage?: number):
  Promise<MCPConfig[]>` from `src/store/mcp.ts`; each `MCPConfig` has `id: string` and
  `name: string` (`src/types/entity/mcp.ts`).
- Produces: `{ mcpConfigOptions: FilterOption[], loadMcpConfigOptions: (value?: string) =>
  Promise<void> }`, consumed by Task 4.

- [ ] **Step 1: Write the failing test**

Create `src/hooks/__tests__/useMcpConfigOptions.test.ts`, mirroring
`src/hooks/__tests__/useProjectOptions.test.ts`:

```ts
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockIndexConfigs = vi.fn()

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    indexConfigs: (...args: unknown[]) => mockIndexConfigs(...args),
  },
}))

describe('useMcpConfigOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('initializes with empty mcpConfigOptions', async () => {
    const { useMcpConfigOptions } = await import('../useMcpConfigOptions')
    const { result } = renderHook(() => useMcpConfigOptions())
    expect(result.current.mcpConfigOptions).toEqual([])
  })

  it('maps configs to label/value options and passes search to indexConfigs', async () => {
    mockIndexConfigs.mockResolvedValue([
      { id: 'mcp-1', name: 'GitHub MCP' },
      { id: 'mcp-2', name: 'Jira MCP' },
    ])
    const { useMcpConfigOptions } = await import('../useMcpConfigOptions')
    const { result } = renderHook(() => useMcpConfigOptions())

    await act(async () => {
      await result.current.loadMcpConfigOptions('git')
    })

    expect(mockIndexConfigs).toHaveBeenCalledWith({ search: 'git' })
    expect(result.current.mcpConfigOptions).toEqual([
      { label: 'GitHub MCP', value: 'mcp-1' },
      { label: 'Jira MCP', value: 'mcp-2' },
    ])
  })

  it('leaves mcpConfigOptions unchanged when indexConfigs throws', async () => {
    mockIndexConfigs.mockRejectedValue(new Error('API failure'))
    const { useMcpConfigOptions } = await import('../useMcpConfigOptions')
    const { result } = renderHook(() => useMcpConfigOptions())

    await act(async () => {
      await result.current.loadMcpConfigOptions()
    })

    expect(result.current.mcpConfigOptions).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/hooks/__tests__/useMcpConfigOptions.test.ts`
Expected: FAIL — `../useMcpConfigOptions` does not exist yet.

- [ ] **Step 3: Implement**

Create `src/hooks/useMcpConfigOptions.ts`:

```ts
import { useState, useCallback } from 'react'

import { mcpStore } from '@/store/mcp'
import { FilterOption } from '@/types/filters'

export const useMcpConfigOptions = () => {
  const [mcpConfigOptions, setMcpConfigOptions] = useState<FilterOption[]>([])

  const loadMcpConfigOptions = useCallback(async (value = '') => {
    try {
      const configs = await mcpStore.indexConfigs({ search: value })
      const options = configs.map((config) => ({
        label: config.name,
        value: config.id,
      }))
      setMcpConfigOptions(options)
    } catch (error) {
      console.error('Error loading MCP config options:', error)
    }
  }, [])

  return { mcpConfigOptions, loadMcpConfigOptions }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/hooks/__tests__/useMcpConfigOptions.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Test-first: yes — the three hook tests fail with a module-not-found error until the file exists.

---

### Task 4: Wire the "MCP Servers" filter into `WorkflowsFilters.tsx`

**Files:**
- Modify: `src/pages/workflows/components/WorkflowsFilters.tsx`
- Test: `src/pages/workflows/components/__tests__/WorkflowsFilters.test.tsx` (create if no such
  unit test file exists yet; otherwise extend it)

**Interfaces:**
- Consumes: `useMcpConfigOptions()` from Task 3 (`{ mcpConfigOptions, loadMcpConfigOptions }`);
  `INITIAL_WORKFLOWS_FILTERS.mcp_config_id` from Task 2.
- Produces: `WorkflowsFilters` interface gains `mcp_config_id?: string[]`; `filterDefinitions`
  gains an `mcp_config_id` entry between `integration_type` and `CREATED_BY`; `handleApply` and
  `areFiltersEmpty` both account for `mcp_config_id`. This is what `WorkflowsList.tsx` (Task 5) and
  `WorkflowsListPage.tsx` (Task 6) rely on no longer having to manage the filter themselves.

- [ ] **Step 1: Write the failing tests**

```tsx
it('includes an MCP Servers multiselect between Integration Type and Created by for scope=all', () => {
  render(<WorkflowsFilters scope="all" />)
  const labels = screen.getAllByText(/Integration Type|MCP Servers|Created by/).map((el) => el.textContent)
  expect(labels).toEqual(['Integration Type', 'MCP Servers', 'Created by'])
})

it('calls loadMcpConfigOptions on mount for scope=all', () => {
  const loadSpy = vi.fn()
  vi.doMock('@/hooks/useMcpConfigOptions', () => ({
    useMcpConfigOptions: () => ({ mcpConfigOptions: [], loadMcpConfigOptions: loadSpy }),
  }))
  render(<WorkflowsFilters scope="all" />)
  expect(loadSpy).toHaveBeenCalledWith('')
})

it('deletes mcp_config_id from the query before merging new filters in handleApply', async () => {
  mockRouterState.query = { mcp_config_id: 'mcp-1', page: '2' }
  render(<WorkflowsFilters scope="all" />)
  // trigger Filters' onApply with a change to a different filter
  await applyFilters({ categories: ['cat-1'] })
  expect(mockRouterState.push).toHaveBeenCalledWith(
    expect.objectContaining({
      query: expect.not.objectContaining({ mcp_config_id: expect.anything() }),
    })
  )
})

it('treats only-mcp_config_id-selected as not empty', () => {
  mockRouterState.query = { mcp_config_id: 'mcp-1' }
  render(<WorkflowsFilters scope="all" />)
  expect(screen.getByTestId('filters-clear-all')).not.toBeDisabled()
})
```

Adapt the render/query-mocking calls above to whatever harness `WorkflowsFilters`' existing test
suite already uses (`useVueRouter`/`useVueRoute` mocks, `Filters` component test ids) — if no unit
test file exists yet for this component, create one next to the sibling filter components' tests
and copy their mocking setup verbatim rather than inventing a new harness.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run --project unit src/pages/workflows/components/__tests__/WorkflowsFilters.test.tsx`
Expected: FAIL — no "MCP Servers" option exists, `useMcpConfigOptions` isn't imported, `handleApply`
doesn't delete `mcp_config_id`, `areFiltersEmpty` ignores it.

- [ ] **Step 3: Implement**

- `WorkflowsFilters.tsx:36-39` (import block): add
  `import { useMcpConfigOptions } from '@/hooks/useMcpConfigOptions'`.
- `WorkflowsFilters.tsx:42-49` (interface): add `mcp_config_id?: string[]` after `integration_type?: string[]`.
- `WorkflowsFilters.tsx:62` (hooks block): add
  `const { mcpConfigOptions, loadMcpConfigOptions } = useMcpConfigOptions()` next to the
  `useProjectOptions()` call; add `const [mcpConfigSearchTerm, setMcpConfigSearchTerm] = useState('')`
  and `const [isLoadingMcpConfigs, setIsLoadingMcpConfigs] = useState(false)` alongside the
  equivalent project-search state (lines 63-64).
- Add an `applyMcpConfigSearch`/`handleMcpConfigFilter` pair mirroring
  `applyProjectSearch`/`handleProjectFilter` (lines 86-94) and a matching
  `useDebouncedApply(mcpConfigSearchTerm, 1000, applyMcpConfigSearch)` call (line 96).
- `WorkflowsFilters.tsx:98-116` (`initialFilterValues` IIFE): add
  `mcp_config_id = INITIAL_WORKFLOWS_FILTERS.mcp_config_id` to the destructure and
  `mcp_config_id: Array.isArray(mcp_config_id) ? mcp_config_id : []` to the returned object.
- `WorkflowsFilters.tsx:134-151` (mount effect): add `loadMcpConfigOptions('')` alongside the
  existing `loadProjectOptions('')` call (same branch, same condition), and add
  `loadMcpConfigOptions` to the effect's dependency array.
- `WorkflowsFilters.tsx:221-234` (`filterDefinitions` array): insert a new object between the
  `integration_type` entry and the `CREATED_BY` entry:

```ts
{
  name: 'mcp_config_id',
  label: 'MCP Servers',
  type: FilterDefinitionType.Multiselect,
  value: initialFilterValues.mcp_config_id || [],
  options: mcpConfigOptions,
  config: {
    maxSelectedLabels: 3,
    filter: true,
    filterPlaceholder: 'Search for MCP servers',
    onFilter: handleMcpConfigFilter,
    loading: isLoadingMcpConfigs,
    emptyFilterMessage: isLoadingMcpConfigs ? 'Loading...' : undefined,
  },
},
```

- `WorkflowsFilters.tsx:267-279` (the `useMemo` dependency array): add
  `initialFilterValues.mcp_config_id`, `mcpConfigOptions`, `isLoadingMcpConfigs`.
- `WorkflowsFilters.tsx:291-297` (`handleApply`'s delete list): add `delete newQuery.mcp_config_id`.
- `WorkflowsFilters.tsx:320-329` (`areFiltersEmpty`): add
  `(!initialFilterValues.mcp_config_id || initialFilterValues.mcp_config_id.length === 0) &&`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run --project unit src/pages/workflows/components/__tests__/WorkflowsFilters.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

Test-first: yes — the four tests above (ordering, initial load, `handleApply` deletion,
`areFiltersEmpty`) fail until the implementation steps land.

---

### Task 5: Remove the ad hoc mechanism from `WorkflowsList.tsx`

**Files:**
- Modify: `src/pages/workflows/components/WorkflowsList.tsx`
- Test: `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx` (existing suite;
  this task's own verification is "the ad hoc chip and query-read are gone", confirmed by Task 7's
  rewritten tests — this task has no new unit test of its own because it is pure deletion)

**Interfaces:**
- Consumes: nothing new.
- Produces: no `mcp_config_id`-specific code remains in this file; `workflowsFilters` is applied
  purely through `WorkflowsFilters.tsx` (Task 4) and the store, as `project`/`categories` already are.

- [ ] **Step 1: Implement the deletion**

- `WorkflowsList.tsx:109-120` (mount effect): replace with the pre-ad-hoc shape —

```ts
useEffect(() => {
  if (!isFavorites) {
    workflowsStore.setWorkflowsScope(scope)
    workflowsStore.indexWorkflows()
  }
}, [scope, isFavorites])
```

- `WorkflowsList.tsx:274-301` (`mcpConfigId`/`clearMcpFilter`/`mcpFilterChip` block): delete the
  whole block.
- `WorkflowsList.tsx:306` (empty-state branch) and `:320` (loaded-list branch): remove both
  `{mcpFilterChip}` render sites — confirmed two sites exist (lines 306 and 320).
- `WorkflowsList.tsx:21` and `:27`: remove the now-unused
  `import CrossIcon from '@/assets/icons/cross.svg?react'` and
  `import Button from '@/components/Button'` — confirmed by a full-file grep that `Button` has no
  other usage in this file (its only other appearances were inside the deleted chip block) and
  `CrossIcon` has no usage outside it either.

- [ ] **Step 2: Run the existing integration suite to verify no regression from the deletion alone**

Run: `npx vitest run --project integration src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx`
Expected: the five tests enumerated in Task 7 (lines ~1970, 1983, 2014, 2044, 2080 pre-change) now
fail, since they assert on the mechanism just deleted — this is expected and resolved by Task 7,
not by this task.

- [ ] **Step 3: Commit**

Test-first: no — this step is a pure deletion of dead code; its correctness is pinned by Task 7's
rewritten integration tests, not by a new test of its own.

---

### Task 6: Remove the ad hoc effect from `WorkflowsListPage.tsx`

**Files:**
- Modify: `src/pages/workflows/WorkflowsListPage.tsx:42-52`

**Interfaces:**
- Consumes: nothing new.
- Produces: no `mcp_config_id`-specific code remains in this file; `WorkflowsFilters`' own
  remount-on-`key={scope}` + `getFilters`-driven `initialFilterValues` (Task 4) is the sole source
  of the filter's initial value, same as `project`/`categories`.

- [ ] **Step 1: Implement the deletion**

Replace `WorkflowsListPage.tsx:42-52`:

```ts
useEffect(() => {
  if (!isFavorites) {
    workflowsStore.clearWorkflowsFilters()
  }
}, [scope, isFavorites])
```

(Drops the `route.query.mcp_config_id` read and the conditional `setWorkflowsFilters` call; keeps
`clearWorkflowsFilters()` since other filters depend on scope-change resets, confirmed unrelated to
the ad hoc mechanism.)

- [ ] **Step 2: Commit**

Test-first: no — pure deletion; covered by Task 7's rewritten integration assertions, which
exercise this file via `renderPage`.

---

### Task 7: Rewrite the integration tests tied to the ad hoc mechanism

**Files:**
- Modify: `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx`

**Interfaces:**
- Consumes: the persistent-filter behavior from Tasks 1-6: `mcp_config_id` as a registered
  `knownFilterKeys.multiple` entry, round-tripped through `getFilters`/`setFilters` and the
  `v1/workflows` request's `filters=` query blob — the same mechanism already covered for
  `project`/`categories` elsewhere in this same test file.

A full re-scan of this file (not just the two tests the research pass captured) found **five**
existing tests tied to the ad hoc mechanism, all under the same `describe` block:

1. `'includes mcp_config_id inside the filters= blob when present in the URL'` (~line 1970)
2. `'carries mcp_config_id alongside a later name-search fetch'` (~line 1983)
3. `'renders a clearable chip while the MCP filter is active, and clearing it drops mcp_config_id
   from the next request and the URL'` (~line 2014) — asserts on the now-deleted chip UI directly;
   must be removed, not merely adapted, since there is no chip to assert on anymore.
4. `'picks up a new mcp_config_id on same-scope navigation between two MCP badges'` (~line 2044)
5. `'normalizes a duplicated mcp_config_id query param (string[]) to a single flat value'`
   (~line 2080)

- [ ] **Step 1: Write/adapt the failing tests**

Keep tests 1, 2, and 5 — they assert on `filters.mcp_config_id` inside the outgoing `v1/workflows`
request, which is still the correct, mechanism-agnostic observable once `mcp_config_id` is a
registered filter key; `?mcp_config_id=mcp-1` on first navigation to `/workflows/all` now flows
through `getFiltersFromUrl` → `WorkflowsFilters`' `initialFilterValues` →
`workflowsStore.setWorkflowsFilters` → `indexWorkflows`, same path as `project`. No change to these
three tests' bodies should be needed; run them first to confirm, and only touch assertions that
turn out to still reference removed internals (e.g. `clearMcpFilter`/chip helper functions, if any
exist in the test file's own setup).

Remove test 3 outright (asserts on the deleted chip's text and the deleted "Remove MCP filter"
button).

Replace test 4 with an assertion that matches the new mechanism — selecting a different MCP server
from the "MCP Servers" dropdown (not a second badge navigation) carries the new value into the next
`v1/workflows` request, and that navigating to a URL with a different `?mcp_config_id=` on first
mount (i.e. via `renderPage`, which does remount `WorkflowsFilters` with `key={scope}`) also picks
up the new value — this preserves the acceptance criterion "arriving via the MCP admin counter
badge preserves all previously-set filters" without depending on the deleted live-reactive
query-watching effect:

```ts
it('applies a newly selected MCP server from the dropdown to the next request', async () => {
  const user = setupUser()
  mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
  renderPage('/workflows/all')
  await waitForWorkflowLoaded('Test Workflow')

  await user.click(screen.getByText('MCP Servers'))
  await user.click(screen.getByText('GitHub MCP'))

  mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
  await user.click(screen.getByRole('button', { name: /apply/i }))

  const url = getLastWorkflowsRequestUrl()
  expect(getFiltersFromUrl(url).mcp_config_id).toEqual(['mcp-1'])
})

it('picks up mcp_config_id from the URL on a fresh navigation to a different badge target', async () => {
  (mockRouterState as any).query = { mcp_config_id: 'mcp-2' }
  mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
  renderPage('/workflows/all')
  await waitForWorkflowLoaded('Test Workflow')

  const url = getLastWorkflowsRequestUrl()
  expect(getFiltersFromUrl(url).mcp_config_id).toEqual(['mcp-2'])
})
```

Adjust the dropdown option label/apply-button selectors above to match whatever the `Filters`
component's actual rendered markup is (check `src/components/Filters/Filters.tsx` and how the
existing `project`-filter integration tests elsewhere in this file drive a multiselect, and copy
that interaction pattern verbatim rather than guessing selectors).

- [ ] **Step 2: Run the suite to verify the new/kept tests pass and the removed one is gone**

Run: `npx vitest run --project integration src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx`
Expected: PASS for tests 1, 2, 5, and the two replacements for test 4; test 3 no longer present.

- [ ] **Step 3: Commit**

Test-first: yes — the two replacement tests for the deleted live-navigation scenario are written
against the new dropdown-driven and fresh-mount-driven behavior and fail against the pre-Task-5/6
code (chip still present, dropdown not yet wired) until Tasks 4-6 are in place; since this task runs
after them, confirm failure by temporarily reverting is unnecessary — instead confirm each kept
test independently still exercises a real code path (not a vacuous pass) by checking its assertion
targets a `v1/workflows` request field that only the implementation under test can populate.

---

## Self-Review

**Spec coverage:** Acceptance criteria 1-7 each map to a task (1→Task1, 2→Task2, 3→Task3,
4→Task4, 5→Task5, 6→Task6, 7→Task7). Criterion 8 (no change to the resource-counter components) is
honored by omission — no task touches those files — and is restated in Global Constraints so a
reviewer doesn't mistake the omission for a gap.

**Placeholder scan:** No TBD/TODO; every step shows the literal diff or full new-file code.

**Type consistency:** `useMcpConfigOptions` returns `{ mcpConfigOptions, loadMcpConfigOptions }` —
used with that exact shape in Task 4. `FilterOption` and `MCPFilters`/`MCPConfig` types are the
ones already defined in `@/types/filters` and `@/types/entity/mcp.ts`, not redefined.

**Review Focus:** see section above; each line names the task whose test exercises it.

**Negative constraints:** replacement-not-addition (old mechanism fully deleted in Tasks 5-6,
confirmed no leftover references remain by Task 7's test rewrite); server-side search only (Task 4
wires `onFilter`/`loading`/`filterPlaceholder`, not `filter: true` alone); resource-counter files
untouched (no task names them). No other "must not" language appears in the requirements source.
