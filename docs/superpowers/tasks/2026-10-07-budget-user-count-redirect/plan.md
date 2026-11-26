# Budget User-Count Tile + Redirect to User Management — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a clickable user-count tile per row in `BudgetsManagementPage.tsx` that navigates to User Management pre-filtered by `budget_id`.

**Architecture:** Reuse `ResourceCounterBadge` (already built and tested) and the `useVueRouter().resolve()` link-building convention already used in `ProjectResourceCounters.tsx`. Add a `users` column to the existing `columnDefinitions`/`customRenderColumns` pattern, gated by a new `canViewUserCounts = isUserManagementEnabled() && (isAdmin || isMaintainer)` flag, separate from the existing `canManageBudgets`.

**Tech Stack:** React 18, TypeScript, Vite, Valtio, react-router 7, Vitest + React Testing Library.

**Spec:** `docs/superpowers/tasks/2026-10-07-budget-user-count-redirect/spec.md`

## Global Constraints

- `Budget.user_count` is `number | null | undefined` — `null`/`undefined` must render as `0`, not blank.
- Route id for the link target is `'administration-users'` (not a literal path), real path `/settings/administration/users` (`src/router.tsx:590-591`).
- `canManageBudgets`/`actions` column visibility must remain byte-for-byte unchanged.
- No changes to User Management's filter stack, backend, or `ProjectBudgetCard`.
- Commit per task using the repository's existing convention (see recent commit messages, e.g. `EPMCDME-15636: <summary>`).

## Review Focus

- `user_count = 0` must still render a clickable tile showing `0` (not hidden, not disabled) — pinned in Task 2, assertion scoped to inside the tile's anchor.
- `user_count` missing/`null` (create/get/update responses) must display `0`, not `null`/`undefined`/blank — pinned in Task 2.
- Auditor role must never see the column, even though `canViewBudgets` includes auditors elsewhere on this page, **and the rest of the table must still render correctly** — pinned in Task 2.
- `isUserManagementEnabled() === false` must hide the column for every role, including admin, **and the rest of the table must still render correctly** — pinned in Task 2.
- The two existing test files' real-router wiring must be fixed so the page's new unconditional `useVueRouter()` call doesn't crash `BudgetsManagementPage.category.test.tsx` / `.auditor.test.tsx` — pinned in Task 1.

---

### Task 1: Widen `Budget` type, verify no row-click conflict, fix existing tests' router wiring

**Files:**
- Modify: `src/types/entity/budget.ts:19-37`
- Modify: `src/pages/settings/administration/__tests__/BudgetsManagementPage.category.test.tsx`
- Modify: `src/pages/settings/administration/__tests__/BudgetsManagementPage.auditor.test.tsx`

**Interfaces:**
- Produces: `Budget.user_count?: number | null` — consumed by Task 2's renderer.

- [ ] **Step 1: Add the field**

In `src/types/entity/budget.ts`, add to the `Budget` interface (after `updated_at?: string | null`):

```ts
user_count?: number | null
```

No store change: `src/store/budgets.ts`'s `listBudgets`/`getBudget`/`createBudget`/`updateBudget` already pass API payloads through untransformed, so this is purely additive.

- [ ] **Step 2: Verify no row-click conflict exists**

Read `src/pages/settings/administration/BudgetsManagementPage.tsx:276-288` (the `<Table ... />` invocation) and confirm there is no `onRowClick` prop or any row-level click handler passed to `Table` on this page. (Already confirmed during planning: the only interactive elements in a row are the `actions` column's `NavigationMore` menu — no row click handler exists.) Because none exists, no `stopPropagation()` fix is required on the new tile's `Link`. Record this confirmation in the task's commit message or PR description rather than adding defensive code for a conflict that doesn't exist.

- [ ] **Step 3: Confirm the exact `@/router` export name `useVueRouter` depends on**

Before writing or editing any mock of `@/router`, open `src/hooks/useVueRouter.tsx` and read its import line (currently line 26: `import { router as hashRouter } from '@/router'`). This confirms the module's real export name is `router` (locally aliased to `hashRouter` inside that file only) — **not** `hashRouter`, and not a default export. Every mock of `@/router` in this plan (both existing test files below, and the new test file in Task 2) must therefore export a top-level `router` key, matching this exact name. Do not guess or carry over a different shape from memory — re-check this import line if `useVueRouter.tsx` changes before this task is implemented.

- [ ] **Step 4: Fix the two existing test files so they tolerate a real `useVueRouter()` call**

`BudgetsManagementPage` will, after Task 2, call the real `useVueRouter()` hook unconditionally at the top of the component, above any early return (never inside `customRenderColumns`). `useVueRouter()` is not itself usefully mockable here — it's a thin wrapper (`src/hooks/useVueRouter.tsx:67-69`) around `useLocation()`/`useParams()` (real react-router hooks) plus `resolve()`, which calls `findRouteObject(name)` (`useVueRouter.tsx:71-81`), which walks `hashRouter.routes` (i.e. the `routes` property of the `router` export confirmed in Step 3). So the correct fix is: **do not mock `@/hooks/useVueRouter` at all**; instead (a) give both tests a `<MemoryRouter>` so `useLocation()`/`useParams()` have context, and (b) replace each file's existing `@/router` mock with one exporting `router.routes` containing the `'administration-users'` entry, so `findRouteObject` can resolve it.

In **both** `BudgetsManagementPage.category.test.tsx` and `BudgetsManagementPage.auditor.test.tsx`:

1. Delete the line `vi.mock('@/hooks/useVueRouter', () => ({ router: { push: vi.fn() }, findRouteObject: vi.fn() }))` entirely.
2. Replace the existing `vi.mock('@/router', ...)` with:
   ```ts
   vi.mock('@/router', () => ({
     router: {
       routes: [{ id: 'administration-users', path: '/settings/administration/users' }],
       state: { matches: [] },
       navigate: vi.fn(),
     },
   }))
   ```
3. Add `import { MemoryRouter } from 'react-router'` and wrap every `render(<BudgetsManagementPage />)` call as `render(<MemoryRouter><BudgetsManagementPage /></MemoryRouter>)`. In `auditor.test.tsx`, this applies to all three `render(...)` calls across the three `it(...)` blocks; in `category.test.tsx`, to the single `render(...)` call.

- [ ] **Step 5: Run the existing suites to confirm they still pass**

Run: `npx vitest run --project unit src/pages/settings/administration/__tests__/BudgetsManagementPage.category.test.tsx src/pages/settings/administration/__tests__/BudgetsManagementPage.auditor.test.tsx`
Expected: both files PASS (this step only re-validates existing behavior; it does not exercise new code, so it carries no new assertions of its own).

- [ ] **Step 6: Commit**

```bash
git add src/types/entity/budget.ts src/pages/settings/administration/__tests__/BudgetsManagementPage.category.test.tsx src/pages/settings/administration/__tests__/BudgetsManagementPage.auditor.test.tsx
git commit -m "EPMCDME-15636: add Budget.user_count field, fix existing tests' router wiring"
```

**Test-first: no — this task is a type widening plus a verification/mock-repair step; Task 1 Step 5 is a regression check of pre-existing behavior, not a new failing test. The first new failing test for actual feature behavior is in Task 2.**

---

### Task 2: Add the `users` column with role/flag gating

**Files:**
- Modify: `src/pages/settings/administration/BudgetsManagementPage.tsx`
- Create: `src/pages/settings/administration/__tests__/BudgetsManagementPage.usersColumn.test.tsx`

**Interfaces:**
- Consumes: `Budget.user_count` (Task 1), `ResourceCounterBadge` (`src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx`, props `{ icon, count, tooltip, to }`), `useVueRouter` (`src/hooks/useVueRouter.tsx`, `.resolve({ name, query })` → `{ path, searchParamsString }`), `isUserManagementEnabled` (`src/utils/featureFlags.ts`).
- Produces: `canViewUserCounts: boolean` computed in the component body; `customRenderColumns.users: (item: Budget) => ReactNode`; `visibleColumnDefinitions` now also filters `'users'` by `canViewUserCounts`; `buildTo: (budgetId: string) => string`, a `useCallback` with deps `[router]`.

This is a new test file using the **real** `Table` and a **real** `MemoryRouter` + real `useVueRouter` (per the constraints), so write the failing test first, against the full rendered page. Per Task 1 Step 3, the `@/router` mock below exports the confirmed `router` key (not `hashRouter`), consistent with the two existing test files.

- [ ] **Step 1: Write the failing test file**

```tsx
// Copyright 2026 EPAM Systems, Inc. ("EPAM")
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockUserStore, mockBudgetsStore } = vi.hoisted(() => ({
  mockUserStore: {
    user: null as null | { isAdmin: boolean; isMaintainer: boolean; isAuditor: boolean },
  },
  mockBudgetsStore: {
    budgets: [
      {
        budget_id: 'budget-1',
        name: 'Budget One',
        soft_budget: 10,
        max_budget: 20,
        budget_duration: 'monthly',
        budget_category: 'platform',
        user_count: 0,
      },
      {
        budget_id: 'budget-2',
        name: 'Budget Two',
        soft_budget: 10,
        max_budget: 20,
        budget_duration: 'monthly',
        budget_category: 'platform',
        user_count: 5,
      },
    ],
    pagination: { page: 1, perPage: 20, pages: 1, totalCount: 2 },
    loading: false,
    syncing: false,
    listBudgets: vi.fn().mockResolvedValue(undefined),
  },
}))

let mockIsUserManagementEnabled = true

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('valtio', () => ({
  proxy: (obj: unknown) => obj,
  useSnapshot: vi.fn((store: unknown) => store),
  subscribe: vi.fn(() => vi.fn()),
}))
// Exports the top-level `router` key — the exact name `src/hooks/useVueRouter.tsx` imports
// from this module (verified in Task 1 Step 3), so the real useVueRouter()/resolve() can
// walk `router.routes` via findRouteObject.
vi.mock('@/router', () => ({
  router: {
    routes: [{ id: 'administration-users', path: '/settings/administration/users' }],
    state: { matches: [] },
    navigate: vi.fn(),
  },
}))
vi.mock('@/store/user', () => ({ userStore: mockUserStore }))
vi.mock('@/store/budgets', () => ({ budgetsStore: mockBudgetsStore }))
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}))
vi.mock('@/utils/featureFlags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/featureFlags')>()
  return { ...actual, isUserManagementEnabled: () => mockIsUserManagementEnabled }
})
vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ content }: any) => <div>{content}</div>,
}))
vi.mock('@/pages/settings/administration/components/BudgetModal', () => ({
  default: () => null,
}))
vi.mock('@/components/form/Select/Select', () => ({ default: () => null }))
vi.mock('@/components/NavigationMore/NavigationMore', () => ({ default: () => null }))
vi.mock('@/assets/icons/edit.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/plus-filled.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/refresh.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/user.svg?react', () => ({
  default: (props: any) => <svg data-testid="user-icon" {...props} />,
}))

const renderPage = async () => {
  const { default: BudgetsManagementPage } = await import(
    '@/pages/settings/administration/BudgetsManagementPage'
  )
  render(
    <MemoryRouter>
      <BudgetsManagementPage />
    </MemoryRouter>
  )
}

describe('BudgetsManagementPage — users column', () => {
  beforeEach(() => {
    mockIsUserManagementEnabled = true
  })

  it('renders a clickable tile with the real count for admin, count scoped inside the link', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links).toHaveLength(2)
    expect(links[1]).toHaveTextContent('5')
  })

  it('renders a clickable "0" tile when user_count is 0, count scoped inside the link', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links[0]).toHaveTextContent('0')
  })

  it('builds the link href as /settings/administration/users?budgets=<budget_id>', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links[0]).toHaveAttribute('href', '/settings/administration/users?budgets=budget-1')
    expect(links[1]).toHaveAttribute('href', '/settings/administration/users?budgets=budget-2')
  })

  it('maintainer also sees the column', async () => {
    mockUserStore.user = { isAdmin: false, isMaintainer: true, isAuditor: false }
    await renderPage()
    expect(
      screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    ).toHaveLength(2)
  })

  it('auditor never sees the column, but the rest of the table still renders', async () => {
    mockUserStore.user = { isAdmin: false, isMaintainer: false, isAuditor: true }
    await renderPage()
    expect(
      screen.queryByRole('link', { name: 'Users assigned to this budget' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Budget One')).toBeInTheDocument()
    expect(screen.getByText('Budget Two')).toBeInTheDocument()
  })

  it('hides the column for every role when isUserManagementEnabled is false, but the rest of the table still renders', async () => {
    mockIsUserManagementEnabled = false
    mockUserStore.user = { isAdmin: true, isMaintainer: true, isAuditor: false }
    await renderPage()
    expect(
      screen.queryByRole('link', { name: 'Users assigned to this budget' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Budget One')).toBeInTheDocument()
    expect(screen.getByText('Budget Two')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run --project unit src/pages/settings/administration/__tests__/BudgetsManagementPage.usersColumn.test.tsx`
Expected: FAIL — no `users` column/link exists yet, and the `@/assets/icons/user.svg?react` import target doesn't exist in the component yet either (the SVG file exists on disk per research, only the component's import of it is missing).

- [ ] **Step 3: Implement the column**

In `src/pages/settings/administration/BudgetsManagementPage.tsx`:

Add the icon import near the other icon imports (line ~22):
```ts
import UserSvg from '@/assets/icons/user.svg?react'
```
Add these imports:
```ts
import { useVueRouter } from '@/hooks/useVueRouter'
import { isUserManagementEnabled } from '@/utils/featureFlags'
import ResourceCounterBadge from '@/pages/settings/administration/projectsManagement/ResourceCounterBadge'
```
`useCallback` is already imported on line 16 (`import { FC, useCallback, useEffect, useMemo, useState } from 'react'`) — no change needed to that import line; `buildTo` below reuses it.

Make these three **targeted edits** to the existing `columnDefinitions` array (`BudgetsManagementPage.tsx:45-94`) — do not replace the array wholesale:

1. On the `name` entry, change `headClassNames: 'w-[18%]'` to `headClassNames: 'w-[14%]'`.
2. On the `limits` entry, change `headClassNames: 'w-[14%]'` to `headClassNames: 'w-[11%]'`.
3. On the `budget_reset_at` entry, change `headClassNames: 'w-[14%]'` to `headClassNames: 'w-[11%]'`.
4. Insert a new entry immediately before the `actions` entry (i.e. between `updated_at` and `actions`):
   ```ts
   {
     key: 'users',
     label: 'Users',
     type: DefinitionTypes.Custom,
     headClassNames: 'w-[8%]',
   },
   ```

All other entries (`budget_id` 16%, `budget_category` 12%, `budget_duration` 10%, `updated_at` 12%, `actions` 6%) are untouched. The nine resulting widths sum to exactly 100: 16 (budget_id) + 14 (name) + 12 (budget_category) + 11 (limits) + 10 (budget_duration) + 11 (budget_reset_at) + 12 (updated_at) + 8 (users) + 6 (actions) = 100.

Add `const router = useVueRouter()` at the very top of the component body, immediately after `const { user: currentUser } = useSnapshot(userStore)` (line 107) — i.e. alongside the component's other top-level hooks, and well above the `if (currentUser && !canViewBudgets) return null` early return at line 301-303. React hooks (`useVueRouter`, and the `useCallback` for `buildTo` below) must never be placed after a conditional return, so both go in this same unconditional block at the top of the function, in the same style as the existing `useCallback`s (`handleCreate`, `handleEdit`, etc., all of which are already defined above that early return).

Add the new flag next to `canManageBudgets` (line 113):
```ts
const canViewUserCounts = isUserManagementEnabled() && (isAdmin || isMaintainer)
```

Add a memoized `buildTo`, also above the early return, built with `useCallback` and deps `[router]` (not a plain closure — this is what satisfies `exhaustive-deps` cleanly, since `customRenderColumns` below depends on it):
```ts
const buildTo = useCallback(
  (budgetId: string) => {
    const { path, searchParamsString } = router.resolve({
      name: 'administration-users',
      query: { budgets: budgetId },
    })
    return searchParamsString ? `${path}?${searchParamsString}` : path
  },
  [router]
)
```

Add to the `customRenderColumns` map (inside the existing `useMemo`, line 197-233):
```ts
users: (item: Budget) => (
  <ResourceCounterBadge
    icon={UserSvg}
    count={item.user_count ?? 0}
    tooltip="Users assigned to this budget"
    to={buildTo(item.budget_id)}
  />
),
```
Change that `useMemo`'s dependency array from `[handleEdit]` to `[handleEdit, buildTo]` (depend on `buildTo` itself, not on `router`, since `buildTo` is now the memoized value actually referenced inside the callback map).

Update `visibleColumnDefinitions` (line 235-241) to also filter `users` by `canViewUserCounts`:
```ts
const visibleColumnDefinitions = useMemo(
  () =>
    columnDefinitions.filter((columnDefinition) => {
      if (columnDefinition.key === 'actions') return canManageBudgets
      if (columnDefinition.key === 'users') return canViewUserCounts
      return true
    }),
  [canManageBudgets, canViewUserCounts]
)
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run --project unit src/pages/settings/administration/__tests__/BudgetsManagementPage.usersColumn.test.tsx`
Expected: PASS, all 6 cases.

- [ ] **Step 5: Commit**

```bash
git add src/pages/settings/administration/BudgetsManagementPage.tsx src/pages/settings/administration/__tests__/BudgetsManagementPage.usersColumn.test.tsx
git commit -m "EPMCDME-15636: add Users column with click-through to User Management"
```

**Test-first: yes — `BudgetsManagementPage.usersColumn.test.tsx` written and run (and confirmed failing) before the column implementation.**

---

## Manual verification (performed by the coordinator/user, not an implementer task)

After Task 2 is committed, run `npm run dev`, open the Budgets management page as an admin or maintainer in a browser, and visually confirm the table doesn't overflow horizontally and the rebalanced column widths (`name` 14%, `limits` 11%, `budget_reset_at` 11%, new `users` 8%) don't look cramped or broken. This is a one-time human spot-check of the arithmetic in Task 2 Step 3, not an automated test and not something the implementer self-certifies — note the result in the PR description.

---

## Self-Review

**1. Spec coverage:**
- `user_count?: number | null` on `Budget` — Task 1.
- Store passthrough (no-op, documented) — Task 1 commit note.
- `canViewUserCounts = isUserManagementEnabled() && (isAdmin || isMaintainer)`, separate from `canManageBudgets` — Task 2.
- Column placement before `actions`, `headClassNames: 'w-[8%]'`, rebalanced widths summing exactly to 100 via targeted edits, manual visual check — Task 2 + Manual verification section.
- `ResourceCounterBadge` reuse, tooltip string, `UserSvg` import, `user_count ?? 0` — Task 2.
- `useVueRouter()` and the `buildTo` `useCallback` both placed above the component's early return (never inside `customRenderColumns`, never after a conditional return) — Task 2.
- `customRenderColumns`'s `useMemo` deps updated to include `buildTo` — Task 2.
- Downstream User Management stack: explicitly verified as no-op by research (Technical Analysis §2), no task touches it — correctly out of scope.
- Acceptance criteria (auditor exclusion, flag-off exclusion, `user_count=0` tile, unchanged `canManageBudgets`/`actions`) — all asserted in Task 2's test file, with negative cases also asserting the table still renders.
- Row-click conflict check (constraint #1) — Task 1 Step 2.
- `@/router`'s real export name verified before any mock is written, consistently across all three test files (constraint from this review round) — Task 1 Step 3, referenced by Task 1 Step 4 and Task 2 Step 1.
- Separate new test file using real `Table`/`MemoryRouter`/real `useVueRouter` (constraint #4 from the prior round) — Task 2.

**2. Placeholder scan:** No TBD/TODO; all code blocks are concrete, including the exact column-width numbers (16/14/12/11/10/11/12/8/6, verified summing to 100) and the exact targeted-edit instructions for each changed entry.

**3. Type consistency:** `Budget.user_count` (Task 1) matches `item.user_count ?? 0` (Task 2). `ResourceCounterBadge` props (`icon`, `count`, `tooltip`, `to`) match its existing interface exactly, no new props invented. `router.resolve({ name, query })` matches `useVueRouter.tsx`'s existing shape. `buildTo` signature (`(budgetId: string) => string`) is used identically in its definition and in `customRenderColumns.users`.

**4. Review Focus:** covered above — `user_count=0`, `user_count` null/undefined, auditor exclusion (with table-still-renders assertion), flag-off exclusion (with table-still-renders assertion), count-scoped-inside-link assertions, the real-router test wiring, and hook-placement-before-early-return all have an owning task and test/instruction.

## Negative-constraint pass

- "No changes to User Management's filtering UI or logic" — honored: no task touches `UsersManagementPage.tsx`, `useUsersManagementFilters.ts`, `UsersManagementFilters.tsx`, or `BudgetSelector.tsx`.
- "No backend changes" — honored: no task touches any API/backend file.
- "No changes to `ProjectBudgetCard` or per-project budget flows" — honored: no task touches that component or `ProjectBudget` type.
- "No fix for `BudgetSelector`'s >100-budgets gap" — honored: not referenced in any task.
- "`canManageBudgets` and the `actions` column's visibility are unchanged" — honored: Task 2's `visibleColumnDefinitions` rewrite preserves the exact `actions` → `canManageBudgets` behavior (verified by the untouched `category`/`auditor` test files still passing in Task 1 Step 5, before the users column exists, and the `actions` branch of the filter logic is unchanged in Task 2).
- Auditor must never see the tile "even though they can open User Management from the menu directly" — honored: gating is on the `BudgetsManagementPage` side only (`canViewUserCounts`), nothing added to `UsersManagementPage`'s own auditor-accessible route.
- No whole-suite quality-gate task, no automated-but-implementer-self-certified manual/browser-verification task, no code-review task, no commit-format task — honored; the one visual check is explicitly marked as a human/coordinator step, not an implementer step.
- React's rules-of-hooks (no conditional/post-return hook calls) — honored: `useVueRouter()` and the `buildTo` `useCallback` are both placed above the component's only early return, alongside the existing pre-return hooks.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/tasks/2026-10-07-budget-user-count-redirect/plan.md`. Please review the plan. Which execution approach would you prefer?

- **Subagent-driven** — a fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end.
- **Native** — implement every task in this session, then one fresh reviewer at the end.

For this plan I recommend **Native**, because there are only two tasks, they are strictly sequential (Task 2 depends on Task 1's type and test-router fixes), and the whole change is small enough that a single careful pass plus a final review covers the risk without per-task subagent overhead.
