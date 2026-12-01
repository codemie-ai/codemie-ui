# EPMCDME-15653: Filter Skills by MCP catalog entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "MCP SERVERS" multiselect filter to the Skills list and make the MCP management
page's Skills count badge a link that navigates into Skills management pre-filtered by that MCP id.

**Architecture:** Two additive, independent slices on top of existing patterns: (1) a new
`mcp_config_ids` entry in the Skills filter type/initial-state/URL-filter-key schema plus a
multiselect definition in `SkillsFiltersComponent` sourced from `mcpStore`, following the
`categories` filter template exactly; (2) a `to` link on the MCP row's Skills badge built via the
existing `router.resolve({ name, query })` helper (the same mechanism `ProjectResourceCounters`
already uses for its badges), landing on route id `skills-project` with `mcp_config_ids` as a query
param — plus mount-time resolution of that id against the MCP catalog so an unknown/inaccessible id
renders a distinct empty state instead of a silent unfiltered list.

**Tech Stack:** React 18, TypeScript 5, Valtio stores, react-router 7 (`<Link>`, hash router),
Vitest + React Testing Library.

**Spec:** `docs/superpowers/tasks/2026-10-08-mcp-skills-filter/spec.md`

## Global Constraints

- Frontend-only — `GET /v1/skills` already accepts and implements `mcp_config_ids`; no backend work.
- No change to `useVueRouter`/`router.push` navigation anywhere in Skills management other than
  accepting the new URL-carried filter on mount.
- No change to EPMCDME-15629's badge counting/display logic — only add a `to` link to the existing
  Skills badge.
- No Assistants/Workflows drill-down, no inline asset picker, no change to MCP delete rules.
- "MCP SERVERS" filter positioned after `categories`, before `created_by` in `SkillsFiltersComponent`.
- Commit per task using the repository's existing convention.

## Review Focus

- An unknown/inaccessible `mcp_config_ids` value must render a distinct message, never fall back to
  the unfiltered list or the generic "No skills found." empty state — covered in Task 4.
- The existing `MCPResourceCounters` test asserting "renders badges as non-link elements" must be
  updated, not left contradicting the new Skills-badge link — covered in Task 3.
- Clearing the MCP filter must drop `mcp_config_ids` from both the URL and persisted filter state,
  the same way `categories` already does via `cleanObject`/the all-empty reset path in
  `useSkillsFilters` — covered by Task 1's addition to `SKILL_FILTER_INITIAL_STATE` (no new reset
  logic needed, verified in Task 2's filter-definition test).
- `mcp_config_ids` must round-trip through the URL as repeated query params (`multiple` filter-key
  type), not a single JSON-ish string — covered in Task 1.
- Search while the MCP filter is active must stay scoped to it: no production code change is needed
  (the whole filters object, including `search` and `mcp_config_ids`, is already serialized as one
  JSON blob by `skillsStore.indexSkills`) — verified by Task 4's hydration test asserting both keys
  reach `indexSkills` together.

---

## Task 1: `mcp_config_ids` on the Skills filter type, initial state, and URL-filter schema

**Files:**
- Modify: `src/types/entity/skill.ts:167-174` (`SkillsFilters` interface)
- Modify: `src/constants/skills.ts:23-29` (`SKILL_FILTER_INITIAL_STATE`)
- Modify: `src/utils/filters.ts:68-80` (`knownFilterKeys.multiple`)

**Interfaces:**
- Produces: `SkillsFilters.mcp_config_ids?: string[]`; `SKILL_FILTER_INITIAL_STATE.mcp_config_ids:
  string[]`; `'mcp_config_ids'` recognized as a `multiple`-type URL filter key (parsed via
  `searchParams.getAll`, serialized via repeated `key=value` params) — Tasks 2 and 4 both depend on
  this key existing in both places or the value is silently dropped on reload.

- [ ] **Step 1: Add the field and wiring**

Add `mcp_config_ids?: string[]` to `SkillsFilters` (after `categories`, skill.ts:171). Add
`mcp_config_ids: [] as string[]` to `SKILL_FILTER_INITIAL_STATE` (after `categories`, skills.ts:27).
Add `'mcp_config_ids'` to the `multiple` array in `knownFilterKeys` (filters.ts, alongside
`'categories'`).

- [ ] **Step 2: Commit**

Test-first: no — pure type/constant additions with no standalone behavior; Tasks 2 and 4 exercise
them through observable component behavior.

---

## Task 2: "MCP SERVERS" multiselect filter in `SkillsFiltersComponent`

**Files:**
- Modify: `src/pages/skills/components/SkillsFilters.tsx`
- Test: `src/pages/skills/components/__tests__/SkillsFilters.test.tsx`

**Interfaces:**
- Consumes: `mcpStore.indexConfigs(filters?, page?, perPage?): Promise<MCPConfig[]>` (`src/store/mcp.ts`);
  `SkillsFilters.mcp_config_ids` (Task 1).
- Produces: a `FilterDefinition` named `'mcp_config_ids'` in `filterDefinitions`, consumed by
  `SkillsListPage`'s existing `<Filters>` wiring unchanged.

- [ ] **Step 1: Write the failing test**

Add to `SkillsFilters.test.tsx` (mock `@/store/mcp` the same way `@/store/skills` is already mocked
at line 44):

```tsx
vi.mock('@/store/mcp', () => ({
  mcpStore: {
    indexConfigs: vi.fn().mockResolvedValue([
      { id: 'mcp-1', name: 'GitHub MCP' },
      { id: 'mcp-2', name: 'Jira MCP' },
    ]),
  },
}))

it('includes an MCP SERVERS multiselect definition sourced from mcpStore, after categories', async () => {
  let capturedDefinitions: any[] = []
  vi.doMock('@/components/Filters', () => ({
    default: ({ filterDefinitions }: { filterDefinitions: any[] }) => {
      capturedDefinitions = filterDefinitions
      return null
    },
  }))

  render(
    <SkillsFiltersComponent onFilterChange={vi.fn()} filters={{} as SkillsFilters} activeScope="all" />
  )
  await act(async () => {})

  const categoriesIndex = capturedDefinitions.findIndex((d) => d.name === 'categories')
  const mcpIndex = capturedDefinitions.findIndex((d) => d.name === 'mcp_config_ids')
  const createdByIndex = capturedDefinitions.findIndex((d) => d.name === 'created_by')
  expect(mcpIndex).toBeGreaterThan(categoriesIndex)
  expect(mcpIndex).toBeLessThan(createdByIndex)
  expect(capturedDefinitions[mcpIndex].options).toEqual([
    { label: 'GitHub MCP', value: 'mcp-1' },
    { label: 'Jira MCP', value: 'mcp-2' },
  ])
})
```

- [ ] **Step 2: Run test, confirm it fails**

Run: `npx vitest run --project unit src/pages/skills/components/__tests__/SkillsFilters.test.tsx`
Expected: FAIL — no `mcp_config_ids` definition exists yet.

- [ ] **Step 3: Implement**

In `SkillsFilters.tsx`: import `mcpStore` from `@/store/mcp`; add
`const [mcpServerOptions, setMcpServerOptions] = useState<FilterOption[]>([])`; add
`loadMcpServerOptions` mirroring `loadCategoryOptions` (lines 93-104) but calling
`mcpStore.indexConfigs({}, 0, 100)` (100 mirrors the largest `MCP_PAGINATION_OPTIONS` page size
already used elsewhere for this catalog) and mapping `{ label: c.name, value: c.id }`; call it from
the existing `loadData` effect (lines 106-113) alongside `loadCategoryOptions`; insert a new
`filterDefinitions` entry immediately after the `categories` entry (after line 142) and before the
`CREATED_BY` entry:

```ts
{
  name: 'mcp_config_ids',
  label: 'MCP Servers',
  type: FilterDefinitionType.Multiselect,
  value: filters.mcp_config_ids ?? [],
  options: mcpServerOptions,
  config: { maxSelectedLabels: 3 },
},
```

Add `filters.mcp_config_ids` and `mcpServerOptions` to the `useMemo` dependency array (lines 170-180).

- [ ] **Step 4: Run test, confirm it passes**

Run: `npx vitest run --project unit src/pages/skills/components/__tests__/SkillsFilters.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

---

## Task 3: MCP management Skills badge becomes a link

**Files:**
- Modify: `src/pages/settings/administration/components/MCPResourceCounters.tsx`
- Modify (existing test, update the now-false assertion): `src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx:74-78`

**Interfaces:**
- Consumes: `router.resolve({ name, query }): { path: string; searchParamsString: string }` (the
  standalone object exported as `router` from `src/hooks/useVueRouter.tsx:211`, not the `useVueRouter()`
  hook — it needs no Router context, matching `ProjectResourceCounters.tsx:44-50`'s `buildTo`
  pattern exactly); route id `'skills-project'` (`src/router.tsx:227-230`); `ResourceCounterBadge`'s
  existing `to?: string` prop (no changes to that component).
- Produces: nothing new consumed elsewhere — this is the entry point.

- [ ] **Step 1: Write the failing test**

Update the existing "renders badges as non-link elements" test (lines 74-78) — it is false once
Skills becomes a link — and add a new one. Wrap renders in `MemoryRouter` (required once a `<Link>`
is present):

```tsx
import { MemoryRouter } from 'react-router'
// ...
it('renders Skills badge as a link to Skills management filtered by this MCP id; others stay plain', () => {
  render(
    <MemoryRouter>
      <MCPResourceCounters config={makeConfig({ id: 'mcp-42' })} />
    </MemoryRouter>
  )

  const skillsLink = within(screen.getByLabelText('Skills')).getByRole('link')
  expect(skillsLink).toHaveAttribute('href', expect.stringContaining('/skills/project'))
  expect(skillsLink).toHaveAttribute('href', expect.stringContaining('mcp_config_ids=mcp-42'))
  expect(screen.getByLabelText('Assistants').tagName).not.toBe('A')
  expect(screen.getByLabelText('Workflows').tagName).not.toBe('A')
})
```

Replace the old "renders badges as non-link elements" body with the same `MemoryRouter` wrapper and
assert only Assistants/Workflows have no link role (Skills now does).

- [ ] **Step 2: Run test, confirm it fails**

Run: `npx vitest run --project unit src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx`
Expected: FAIL — Skills badge has no link yet; old test already needs the `MemoryRouter` edit to even run meaningfully.

- [ ] **Step 3: Implement**

In `MCPResourceCounters.tsx`: import `{ router }` from `@/hooks/useVueRouter`. Build the link once
per render:

```tsx
const { path, searchParamsString } = router.resolve({
  name: 'skills-project',
  query: { mcp_config_ids: [config.id] },
})
const skillsLinkTo = searchParamsString ? `${path}?${searchParamsString}` : path
```

Pass `to={skillsLinkTo}` into the Skills `ResourceCounterBadge` call (line 36). Leave the
Assistants and Workflows `ResourceCounterBadge` calls unchanged (no `to`).

- [ ] **Step 4: Run test, confirm it passes**

Run: `npx vitest run --project unit src/pages/settings/administration/components/__tests__/MCPResourceCounters.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

---

## Task 4: Mount-time MCP filter hydration and unknown/inaccessible-id empty state

**Files:**
- Create: `src/pages/skills/hooks/useMcpFilterValidation.ts`
- Modify: `src/pages/skills/components/SkillsGrid.tsx:24-51`
- Modify: `src/pages/skills/SkillsListPage.tsx` (wire the hook, pass the message through)
- Test: `src/pages/skills/__tests__/SkillsListPage.integration.test.tsx` (extend, following the
  `renderPage`/`mockAPI` pattern already at lines 29-67)

**Interfaces:**
- Consumes: `mcpStore.getCachedConfig(id): MCPConfig | undefined` and
  `mcpStore.getConfig(id): Promise<MCPConfig>` (`src/store/mcp.ts:151-183,309-311`);
  `activeFilters.mcp_config_ids` from `SkillsListPage` (Task 1/2's hydration path, unchanged —
  `useSkillsFilters` → `getFilters` already round-trips any key present in `knownFilterKeys`).
- Produces: `useMcpFilterValidation(mcpConfigIds?: string[]): { invalidMcpFilter: boolean }`;
  `SkillsGrid`'s new `emptyStateMessage?: string` prop (defaults to the current `'No skills found.'`).

- [ ] **Step 1: Write the failing tests**

In `SkillsListPage.integration.test.tsx`, add two cases:

```tsx
it('hydrates mcp_config_ids from the URL into the Skills query', async () => {
  mockAPI('GET', 'v1/config', [])
  mockAPI('GET', 'v1/user', { user_id: 'test-user-id', email: 't@e.com', name: 'T', username: 't',
    is_admin: true, is_maintainer: false, user_type: 'INTERNAL', applications: [], projects: [] })
  mockAPI('GET', 'v1/mcp-configs/mcp-1', { id: 'mcp-1', name: 'GitHub MCP' })
  const skillsCall = mockAPI('GET', 'v1/skills', {
    data: [], pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
  })

  renderPage('/skills/project?mcp_config_ids=mcp-1')

  await waitFor(() => {
    const url = skillsCall.mock.calls.at(-1)?.[0] ?? ''
    expect(decodeURIComponent(String(url))).toContain('"mcp_config_ids":["mcp-1"]')
  })
})

it('shows a distinct message when mcp_config_ids references an unknown or inaccessible MCP', async () => {
  mockAPI('GET', 'v1/config', [])
  mockAPI('GET', 'v1/user', { user_id: 'test-user-id', email: 't@e.com', name: 'T', username: 't',
    is_admin: true, is_maintainer: false, user_type: 'INTERNAL', applications: [], projects: [] })
  mockAPI('GET', 'v1/mcp-configs/unknown-id', { status: 404 })
  mockAPI('GET', 'v1/skills', { data: [], pagination: { page: 0, per_page: 12, pages: 0, total: 0 } })

  renderPage('/skills/project?mcp_config_ids=unknown-id')

  await waitFor(() => {
    expect(
      screen.getByText('This MCP server could not be found or you no longer have access to it.')
    ).toBeInTheDocument()
  })
  expect(screen.queryByText('No skills found.')).not.toBeInTheDocument()
})
```

(Adjust `mockAPI`'s call-capture shape and 404 syntax to whatever `src/test-utils/integration`
already exposes — follow the existing file's conventions, not the snippet verbatim, if they differ.)

- [ ] **Step 2: Run tests, confirm they fail**

Run: `npx vitest run --project integration src/pages/skills/__tests__/SkillsListPage.integration.test.tsx`
Expected: FAIL — no hook wired, `SkillsGrid` has no distinct message yet.

- [ ] **Step 3: Implement the hook**

```ts
import { useEffect, useMemo, useState } from 'react'

import { mcpStore } from '@/store/mcp'

export const useMcpFilterValidation = (mcpConfigIds?: string[]) => {
  const [invalidMcpFilter, setInvalidMcpFilter] = useState(false)
  const idsKey = useMemo(() => JSON.stringify(mcpConfigIds ?? []), [mcpConfigIds])

  useEffect(() => {
    const ids = JSON.parse(idsKey) as string[]
    if (ids.length === 0) {
      setInvalidMcpFilter(false)
      return
    }

    let cancelled = false
    Promise.all(ids.map((id) => mcpStore.getCachedConfig(id) ?? mcpStore.getConfig(id)))
      .then(() => {
        if (!cancelled) setInvalidMcpFilter(false)
      })
      .catch(() => {
        if (!cancelled) setInvalidMcpFilter(true)
      })

    return () => {
      cancelled = true
    }
  }, [idsKey])

  return { invalidMcpFilter }
}
```

- [ ] **Step 4: Wire `SkillsGrid` and `SkillsListPage`**

In `SkillsGrid.tsx`: add `emptyStateMessage?: string` to `SkillsGridProps`; default it in the
destructure to `'No skills found.'`; replace the hardcoded `<h2>No skills found.</h2>` (line 48)
with `<h2>{emptyStateMessage}</h2>`.

In `SkillsListPage.tsx`: import `useMcpFilterValidation`; call
`const { invalidMcpFilter } = useMcpFilterValidation(activeFilters.mcp_config_ids)` alongside the
existing `useSkills` call; pass
`emptyStateMessage={invalidMcpFilter ? 'This MCP server could not be found or you no longer have access to it.' : undefined}`
into both `<SkillsGrid>` call sites (favorites and default branches).

- [ ] **Step 5: Run tests, confirm they pass**

Run: `npx vitest run --project integration src/pages/skills/__tests__/SkillsListPage.integration.test.tsx`
Expected: PASS

- [ ] **Step 6: Commit**

---

## Negative-constraints pass

- No Assistants/Workflows drill-down: Task 3 adds `to` only to the Skills `ResourceCounterBadge`
  call; Assistants/Workflows calls are left untouched and the new test asserts they stay non-links.
- No change to EPMCDME-15629's badge counting/display logic: Task 3 touches only the Skills badge's
  `to` prop, not `linked_*_count` rendering.
- No change to MCP delete rules or other MCP management behavior: no task touches
  `MCPServerActions`, delete flow, or any other `MCPManagementPage` behavior.
- No inline asset picker: the only new interaction is navigation via `<Link>` (Task 3); no picker
  component is introduced.
- No backend changes: no task touches the sibling `codemie` repo or any API contract; `mcp_config_ids`
  is already implemented server-side per the technical analysis.
- No change to `useVueRouter`/legacy navigation elsewhere in Skills management: Task 3 uses the
  standalone `router.resolve` helper (no navigation side effect, just URL building) and
  `ResourceCounterBadge`'s existing native `<Link>`; `SkillsListPage`'s own `router.push` calls
  (pagination, create, view, favorites) are untouched by every task in this plan.

---

## Execution Handoff

Plan complete and saved to
`docs/superpowers/tasks/2026-10-08-mcp-skills-filter/plan.md`. Please review the plan. Which
execution approach would you prefer?

- **Subagent-driven** — a fresh subagent implements each task and a fresh reviewer checks it before
  the next one starts, then a whole-branch review at the end.
- **Native** — implement every task in this session, then one fresh reviewer at the end.

For this plan I recommend **subagent-driven**, because Task 3's edit touches a test that currently
asserts behavior this feature deliberately reverses (`MCPResourceCounters.test.tsx`'s "non-link"
case), and Task 4 is the one area with no existing test scaffolding to extend — a mistake there (a
silently-dropped unknown-id check, or a navigation regression on the badge) is the kind a fresh
per-task reviewer catches before it compounds into the next task, and the four tasks are small
enough that the extra review cost per task stays modest.
