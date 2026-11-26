# EPMCDME-15636: Budget user-count tile + redirect to User Management

## Classification
Bounded — modifies an existing flow (`BudgetsManagementPage.tsx`) by reusing an already-built,
already-tested component (`ResourceCounterBadge`) and an already-established navigation
convention (`ProjectResourceCounters.tsx`'s `useVueRouter().resolve()` pattern). No new
subsystem, no new interface for other code to depend on.

## Context
`BudgetsManagementPage.tsx` lists global budgets (the only kind this page shows). The backend now
returns `user_count` (integer, 0 included; `null` on create/get/update) on each list item from
`GET v1/admin/budgets`. We surface that count per row and let an authorized user jump straight to
the pre-filtered User Management list for that budget.

## Design

**Type.** `src/types/entity/budget.ts:19-37` — add `user_count?: number | null` to `Budget`.

**Store.** `src/store/budgets.ts` — no logic change. `listBudgets`, `getBudget`, `createBudget`,
`updateBudget` (lines 70-104 and surrounding) already pass API payloads through untransformed, so
`user_count` flows to `budgetsStore.budgets` items as soon as the type is widened. State this
explicitly in the diff's commit/PR notes as a deliberate non-change, not an oversight.

**Role gating — new, separate flag.** `canManageBudgets` (`isMaintainer`-only,
`BudgetsManagementPage.tsx:113`) is untouched and keeps gating the `actions` column exactly as
today. Add a new boolean, `canViewUserCounts`, computed the same way (`useSnapshot(userStore)`,
same spot as `canManageBudgets` is computed, `BudgetsManagementPage.tsx:109-113`) as:

```
const canViewUserCounts = isUserManagementEnabled() && (isAdmin || isMaintainer)
```

`isUserManagementEnabled` imports from `@/utils/featureFlags` (same module `src/pages/settings/tabs.tsx`
imports it from).

*Consistency check against the destination filter dropdown* (per review request): the role
portion of this formula is deliberately identical to the one that already gates the Budget filter
dropdown the tile lands on. `UsersManagementPage.tsx:93` defines
`canManageBudgets = isBudgetManagementEnabled && (isAdmin || isMaintainer)` and passes it to
`UsersManagementFilters`, which renders `BudgetSelector` only when
`isBudgetManagementEnabled && canManageBudgets` (`UsersManagementFilters.tsx:56,123-135`) — i.e.
auditors never see that dropdown either, matching our auditor exclusion. The only difference is
the *feature-flag* term: the dropdown's own gate checks `isBudgetManagementEnabled` (the flag for
the page it lives on), while the tile's gate checks `isUserManagementEnabled` (the flag for the
page it links to) — each component correctly checks the flag for its own page, not the other's.
This is not a role mismatch, and the technical analysis already noted both pages are deployed
behind the same `BUDGET_MANAGEMENT`-family flags in practice, so no behavioral gap is expected;
flagging it here per instruction rather than silently assuming it never matters.

**Column — exact placement and shape.** Insert a new entry into `columnDefinitions`
(`BudgetsManagementPage.tsx:45-94`) immediately **before** the `actions` entry (i.e. after
`updated_at`, as the second-to-last column, so it reads left-to-right as data-then-actions):

```ts
{
  key: 'users',
  label: 'Users',
  type: DefinitionTypes.Custom,
  headClassNames: 'w-[8%]',
},
```

Existing `headClassNames` widths sum to 100% across the 8 current columns; adding this column
means rebalancing the other `w-[…]` percentages at implementation time so the row still totals
100% (exact redistribution is an implementation detail, not fixed here — reduce a few of the
wider columns, e.g. `name`/`budget_category`, by a point or two each). Filter the new column out
of `visibleColumnDefinitions` (`BudgetsManagementPage.tsx:235-241`) by `canViewUserCounts`, using
the same `.filter(... => key !== X)` shape already used for `actions`/`canManageBudgets`.

**Renderer and tooltip.** Add to the `customRenderColumns` map (`BudgetsManagementPage.tsx:197-233`):

```tsx
users: (item: Budget) => (
  <ResourceCounterBadge
    icon={UserSvg}
    count={item.user_count ?? 0}
    tooltip="Users assigned to this budget"
    to={buildTo(item.budget_id)}
  />
)
```

Tooltip convention: `ResourceCounterBadge` always requires a `tooltip: string` prop and renders it
as `data-tooltip-content`/`aria-label` (`ResourceCounterBadge.tsx:22,36-37`) — there is no "no
tooltip" case in the existing component. `ProjectResourceCounters.tsx:28-34` supplies these as a
`TOOLTIPS` constant map (one short noun-phrase per counter, e.g. `'Project Assistants'`,
`'Workflows'`). This tile follows the same convention with a single literal string, `"Users
assigned to this budget"` — a `TOOLTIPS` map isn't needed here since there is only one counter on
this page, unlike `ProjectResourceCounters`' five.

`UserSvg` imported as `import UserSvg from '@/assets/icons/user.svg?react'`. Route id is
`'administration-users'` (`src/router.tsx:590`, path `/settings/administration/users`).
`ResourceCounterBadge` itself (`projectsManagement/ResourceCounterBadge.tsx`) is reused with zero
changes — it renders a react-router `Link`, so `user_count=0` still renders a clickable `0` tile
with no extra branching.

**Hook placement and link-building (no staleness).** `useVueRouter()` is a React hook and must be
called at `BudgetsManagementPage`'s top level — never inside `customRenderColumns` (a plain object
of callbacks invoked by `Table` per row, not a component). Call it once alongside the component's
other hooks, e.g. `const router = useVueRouter()`, then define a plain (non-memoized) helper in
the component body, mirroring `ProjectResourceCounters.tsx:44-50` exactly:

```ts
const buildTo = (budgetId: string) => {
  const { path, searchParamsString } = router.resolve({
    name: 'administration-users',
    query: { budgets: budgetId },
  })
  return searchParamsString ? `${path}?${searchParamsString}` : path
}
```

`ProjectResourceCounters` does not memoize `buildTo` itself (it's a cheap closure recreated each
render, and `router.resolve` is a pure lookup against the static route table plus the given
query), so this spec does not require memoizing it either. The one dependency-array consequence:
`customRenderColumns` is itself wrapped in `useMemo` (`BudgetsManagementPage.tsx:197-233`,
currently deps `[handleEdit]`) — add `router` (or `buildTo`, if closed over) to that dependency
array so the `users` entry always captures the current `buildTo`/`router` reference rather than a
stale one from a prior render.

**Downstream — verified as no-op, not re-implemented.** User Management's filter stack requires
no changes:
- `src/utils/filters.ts` `getFilters()` gives the URL's `budgets` param precedence over
  localStorage on every read.
- `UsersManagementPage.tsx`'s one-time `useState(getSavedFilters())` initializer picks this up on
  first mount, and page-to-page navigation is a full route mount (not kept-alive), so the param is
  always read fresh.
- `BudgetSelector.tsx`'s `fetchAllBudgetOptions` resolves the arriving `budget_id` to its display
  name correctly as long as it is within the first 100 results (`OPTIONS_PER_PAGE`) of an
  unfiltered list call — a pre-existing limitation, not something this change introduces or must
  fix.

## Acceptance Criteria
- Each row in `BudgetsManagementPage.tsx` shows a `ResourceCounterBadge` with a user icon and
  `user_count ?? 0`, for users who satisfy `canViewUserCounts`, positioned as the second-to-last
  column (just before Actions), headed "Users".
- Clicking the tile navigates to `/settings/administration/users?budgets=<budget_id>`.
- A budget with `user_count = 0` still renders a clickable tile showing `0`; User Management then
  shows an empty, error-free list.
- Arriving via the tile, the Budget filter dropdown in User Management shows the budget's name
  (not its raw id), for budgets among the first 100 unfiltered results.
- Clearing or changing the Budget filter afterward behaves exactly as it does today.
- Auditors never see the Users column/tile, even though they can open User Management from the
  menu directly.
- When `isUserManagementEnabled()` is `false`, `canViewUserCounts` is `false` for every role, so
  the Users column does not render at all (same filtering mechanism as the auditor case) — no
  broken/disabled-looking tile, no dead link.
- `canManageBudgets` and the `actions` column's visibility are unchanged by this work.

## Non-goals
- No changes to User Management's filtering UI or logic (`UsersManagementPage.tsx`,
  `useUsersManagementFilters.ts`, `UsersManagementFilters.tsx`, `BudgetSelector.tsx`).
- No backend changes; `user_count` contract is already implemented and fixed.
- No changes to `ProjectBudgetCard` or per-project budget flows — different type, different
  endpoint, confirmed unaffected.
- No fix for `BudgetSelector`'s >100-budgets id→name resolution gap — pre-existing, out of scope.
- No rebalancing policy is fixed for the other columns' `headClassNames` widths beyond "must still
  total 100%" — left to implementation.

## Open items for later stages
- **Test approach (Stage 4 planning decision, not resolved here):** both existing
  `BudgetsManagementPage.category.test.tsx` and `BudgetsManagementPage.auditor.test.tsx` stub
  `@/components/Table` to a bare `<div>` and mock `@/hooks/useVueRouter` with a shape that doesn't
  match the real module's exports. New coverage for the Users column and its link will need either
  an updated `useVueRouter` mock plus an un-stubbed (or less-stubbed) `Table`, or direct testing of
  the `customRenderColumns.users` render function. Pick the approach at planning time.
