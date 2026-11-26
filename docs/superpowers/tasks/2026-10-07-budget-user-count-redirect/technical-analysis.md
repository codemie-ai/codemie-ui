# Technical Research

**Task**: budget management user-count navigation
**Generated**: 2026-10-07
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-15636: In Budget management (BudgetsManagementPage.tsx, global budgets only), show a
user-count tile per budget row (reused ResourceCounterBadge component, user icon, value =
user_count from GET v1/admin/budgets list items, which now includes `user_count?: number | null`
— null on create/get/update responses, integer incl. 0 on list items). Clicking the tile navigates
to User Management (/settings/administration/users) with ?budgets=<budget_id> applied (reusing the
existing multi-value `budgets` URL filter key; budget_id not name). A budget with user_count=0 must
still show a clickable tile. Must follow the existing click-through pattern used by project resource
counters (ProjectResourceCounters.tsx / ResourceCounterBadge.tsx, which builds the link via
useVueRouter().resolve({ name, query })). Update Budget type (src/types/entity/budget.ts) and
src/store/budgets.ts for the new optional field. Auditor role should likely NOT see the tile
(isAdmin || isMaintainer only) — need to confirm current role-check patterns used elsewhere on this
page (see existing tests BudgetsManagementPage.category.test.tsx, BudgetsManagementPage.auditor.test.tsx).

Research questions to answer concretely (do not assume):
1. How does BudgetsManagementPage.tsx render its Table — columnDefinitions and customRenderColumns:
   exact shape/location, and how other columns are rendered, so a new "Users" column can follow the
   same pattern. Does the page distinguish global vs project budgets, and where would the new column
   apply only to global budgets?
2. ResourceCounterBadge.tsx and ProjectResourceCounters.tsx: full implementation — props, how the
   navigation link is built via useVueRouter().resolve({name, query}), what route `name` is used for
   User Management, and how the icon prop works. Confirm user.svg exists at
   src/assets/icons/user.svg and how ?react imports are used elsewhere.
3. User Management page (src/pages/settings/administration/... users page): how it reads the
   `budgets` URL query param on mount, how it persists the filter to localStorage, and whether URL
   param wins over localStorage (trace the actual code paths/order of operations). Does the route
   mount fresh when navigated to from another page (confirm it's not a shared/kept-alive route)?
4. The Budget filter dropdown in User Management: how it maps a budget id to a display name - does
   it correctly show the budget's name when the URL carries a raw budget_id, or does it only resolve
   names when the user picks interactively? Trace this concretely with file/line references.
5. Role-check patterns already in BudgetsManagementPage.tsx and other pages for isAdmin/isMaintainer
   and the auditor budgets:[] forcing logic — exact locations.
6. Budget type (src/types/entity/budget.ts) and src/store/budgets.ts: current shape, where
   user_count should be added, and whether any mapping/serialization logic needs updating.
7. Existing test files BudgetsManagementPage.category.test.tsx and BudgetsManagementPage.auditor.test.tsx
   — conventions used (render helpers, mocks, assertions) so new tests can match style.
8. ProjectBudgetCard — confirm it is unrelated/separate from BudgetsManagementPage so this change
   cannot affect it.

---

## 2. Codebase Findings

### Existing Implementations

- `src/pages/settings/administration/BudgetsManagementPage.tsx` — the target page. `columnDefinitions`
  is a module-level `ColumnDefinition[]` array (lines 45–94) with keys `budget_id, name,
  budget_category, limits, budget_duration, budget_reset_at, updated_at, actions`. Custom columns are
  rendered via a `customRenderColumns` object (`useMemo`, lines 197–233) mapping column `key` →
  `(item: Budget) => ReactNode`. `visibleColumnDefinitions` (lines 235–241) filters out the `actions`
  column when `!canManageBudgets`; this is the existing pattern for conditionally showing/hiding a
  column by role. `Table` is invoked at lines 276–288 with `items={budgets || []}`,
  `columnDefinitions={visibleColumnDefinitions}`, `customRenderColumns={customRenderColumns}`.
- `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx` — the component to
  reuse verbatim. Props: `icon: ComponentType<SVGProps<SVGSVGElement>>`, `count: number | undefined`,
  `tooltip: string`, `to: string`. Renders a react-router `Link` (not a button+navigate), styled as a
  bordered pill with icon + `count ?? 0`. No role gating inside the component itself — gating is the
  caller's responsibility.
- `src/pages/settings/administration/projectsManagement/ProjectResourceCounters.tsx` — the calling
  pattern to mirror. Uses `const router = useVueRouter()` then a local `buildTo(routeName)` helper:
  `const { path, searchParamsString } = router.resolve({ name: routeName, query: {...} })`, returning
  `searchParamsString ? \`${path}?${searchParamsString}\` : path`. Each `ResourceCounterBadge` gets
  `to={buildTo('<route-id>')}`.
- `src/hooks/useVueRouter.tsx` — `resolve()` (lines ~122–153) calls `findRouteObject(name)` which
  walks `hashRouter.routes` (`src/router.tsx`) looking for `route.id === name`, i.e. the `name` passed
  to `resolve`/`buildTo` must be a route **id**, not a path. `createSearchParamsString` builds the
  query string, appending array values as repeated keys — i.e. passing `query: { budgets: ['id'] }`
  (or a single string) produces `?budgets=id`, matching the multi-value URL convention already used
  for `budgets`/`projects` filters elsewhere.
- `src/router.tsx` — the User Management route is registered as:
  ```
  { id: 'administration-users', path: '/settings/administration/users', element: (<FeatureGuard
    featureFlags={FEATURE_FLAGS.USER_MANAGEMENT}><UsersManagementPage /></FeatureGuard>) }
  ```
  So the route **id** to pass to `resolve({ name: ... })` is `'administration-users'`, matching the
  pattern already used for `assistants-project`/`workflows-all`/etc. in `ProjectResourceCounters`. The
  Budgets management route itself is `{ id: 'budgets-management', path:
  '/settings/administration/budgets', ... }` wrapped in `FeatureGuard
  featureFlags={FEATURE_FLAGS.BUDGET_MANAGEMENT}`.
- `src/assets/icons/user.svg` exists at that exact path (confirmed via `ls`). Other icons are imported
  with the `?react` SVGR suffix, e.g. `import EditSvg from '@/assets/icons/edit.svg?react'` in
  `BudgetsManagementPage.tsx` and `import AssistantSvg from '@/assets/icons/assistant-alt.svg?react'`
  in `ProjectResourceCounters.tsx` — the same convention applies to a hypothetical
  `import UserSvg from '@/assets/icons/user.svg?react'`.
- `src/pages/settings/administration/UsersManagementPage.tsx` — reads filters via
  `useUsersManagementFilters()` (see below) and feeds them to `userStore.getUsers({ page, perPage,
  filters: effectiveFilters })` inside `loadUsers`, triggered by a `useEffect` keyed on
  `effectiveFilters` (mount-time load, no special "budgets" bootstrap code — it is generic).
  `effectiveFilters` forces `budgets: canViewBudgets ? filters.budgets : []`, where `canViewBudgets =
  isBudgetManagementEnabled && (isAdmin || isMaintainer || isAuditor)`.
- `src/pages/settings/administration/usersManagement/hooks/useUsersManagementFilters.ts` — on mount,
  `getSavedFilters` calls `getFilters<UsersManagementFilters>(FILTER_ENTITY.USERS_MANAGEMENT)` exactly
  once via `useState(getSavedFilters())` (lines 29–37); there is no separate URL-read effect — the URL
  is consulted only inside `getFilters`.
- `src/utils/filters.ts` — `getFilters()` (lines ~88–130) computes `urlFilters =
  getFiltersFromUrl(filterKeys)` and `storageFilters = storage.getObject(...)`, then for each known key
  applies **`if (urlValue != null) result[key] = urlValue; else if (storageValue != null) result[key]
  = storageValue`** — i.e. **URL value wins over localStorage** whenever the URL carries that param.
  `budgets` is declared in `knownFilterKeys.multiple` (line ~77), so `?budgets=<id>` on the incoming
  URL is parsed via `searchParams.getAll('budgets')` in `getFiltersFromUrl` and returned as a string
  array, which becomes `filters.budgets` on the very first render of `UsersManagementPage`.
  `setFilters()` subsequently keeps the URL and localStorage in sync going forward.
- `src/components/BudgetSelector/BudgetSelector.tsx` — the Budget filter dropdown shown in
  `UsersManagementFilters.tsx` (only when `isBudgetManagementEnabled && canManageBudgets`, i.e.
  **auditors do not see the Budget filter dropdown at all**, lines 123–135 of
  `UsersManagementFilters.tsx`). On mount it calls `budgetsStore.fetchAllBudgetOptions()` (fetches up
  to 100 budgets via `GET v1/admin/budgets`) and builds `{label: budget.name, value: budget.budget_id}`
  pairs; if the current `value` (array of ids) contains an id not present in the fetched 100, it falls
  back to `budgets.push({label: v, value: v})` — i.e. it displays the **raw id as the label** only when
  the id isn't among the first 100 results of an unfiltered list call. For normal budget counts this
  resolves to the real name correctly; it is a (pre-existing, out of scope) latent gap only if the
  budget list exceeds 100 entries.
- `src/types/entity/budget.ts` — current `Budget` interface (lines 19–37) has no `user_count` field;
  it must be added as `user_count?: number | null` per the ticket. No separate "global" vs "project"
  flag exists on `Budget` — budgets fetched via `v1/admin/budgets` (used exclusively by
  `BudgetsManagementPage.tsx` and `budgetsStore`) are definitionally the global budget catalog; the
  separate project-scoped budget data model (`ProjectBudget`, used by
  `ProjectBudgetsSection.tsx`/`ProjectBudgetsSection` under `projectsManagement/`) is a different type
  fetched from a different endpoint and rendered by a different component tree. There is therefore no
  existing "is_global" filter to add to this page — the whole page already only ever shows what the
  ticket calls "global budgets."
- `src/store/budgets.ts` — `listBudgets()` (lines 70–104) maps the raw `BudgetListResponse` straight
  into `this.budgets = data.data || []` with no field allowlist/transform, so a new `user_count` field
  on the API payload will already flow through to `budgetsStore.budgets` items with no store code
  changes required beyond widening the `Budget` type. `getBudget`, `createBudget`, `updateBudget` all
  similarly pass the raw JSON through unmodified (ticket states `user_count` is `null` on those
  responses, which is consistent with simply typing the field as optional/nullable).

### Architecture and Layers Affected

- **Page layer**: `BudgetsManagementPage.tsx` — new `Users` column definition + custom renderer.
- **Shared component layer**: `ResourceCounterBadge.tsx` (reused unmodified) — this is a
  `projectsManagement/`-scoped component being reused from the budgets page, i.e. a cross-feature
  shared-component reuse, not a new component.
- **Store layer**: `src/store/budgets.ts` (no behavior change expected, only type widening) and
  `src/types/entity/budget.ts` (new field).
- **Routing/navigation layer**: `useVueRouter()` (`src/hooks/useVueRouter.tsx`) resolving the
  `'administration-users'` route id defined in `src/router.tsx`.
- **Downstream consumer**: `UsersManagementPage.tsx` and its filter stack
  (`useUsersManagementFilters.ts` → `src/utils/filters.ts` → `BudgetSelector.tsx`) — unmodified, but
  the whole analysis of question 3/4 traces through this stack to confirm the link will work with no
  changes needed there.

### Integration Points

- `v1/admin/budgets` (GET, list) — backend already returns `user_count` on list items per ticket
  description; this is the data source for the new column, consumed via `budgetsStore.listBudgets`.
- `administration-users` route id, resolved through `hashRouter.routes` in `src/router.tsx` via
  `findRouteObject`.
- `storage` (localStorage) + URL query string, both touched by `src/utils/filters.ts`, which the new
  link's `?budgets=<id>` query string will seed on first mount of `UsersManagementPage`.

### Patterns and Conventions

- Column visibility toggled by role: see `visibleColumnDefinitions` in `BudgetsManagementPage.tsx`
  (filters by `columnDefinition.key !== 'actions'` based on `canManageBudgets`) — the same `.filter()`
  pattern can gate a `users` column by `canManageBudgets` (or a dedicated `isAdmin || isMaintainer`
  flag, since `canManageBudgets` is currently defined as `isMaintainer` only, not
  `isAdmin || isMaintainer` — see Role-check patterns below).
  **Speculative** (design decision, not yet confirmed by research): if the ticket means
  "isAdmin || isMaintainer", that is a *different* boolean than the page's existing
  `canManageBudgets = isMaintainer`, so a new flag may be needed rather than reusing
  `canManageBudgets` as-is.
- `customRenderColumns` map keyed by column `key`, each a pure `(item: Budget) => ReactNode` — new
  entry would be `users: (item: Budget) => <ResourceCounterBadge .../>`.
- Icon import convention: `import XSvg from '@/assets/icons/x.svg?react'`.
- Link-building convention: `useVueRouter().resolve({ name: routeId, query })` → manual
  `path?searchParamsString` string, passed as `to` prop to `ResourceCounterBadge`'s internal
  react-router `Link`.

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/architecture/routing-patterns.md` — relevant to navigation/link-building (not read
  in full here; AGENTS.md routes "Routing" tasks to this guide as P0).
- `.ai-run/guides/components/component-patterns.md` — relevant to reusing `ResourceCounterBadge` across
  feature folders (P0 for "Components" tasks per AGENTS.md routing table).
- `.ai-run/guides/patterns/state-management.md` — relevant to the Valtio store (`budgetsStore`) change.
- No guide file was opened in this research pass beyond identifying which ones AGENTS.md names as
  authoritative for this task's categories (Routing, Components, State). The implementing agent should
  load these before writing code, per AGENTS.md's "Check Guides First" rule.

### Architectural Decisions

- No inline `NOTE:`/`HACK:`/`ADR:`/`DECISION:` markers were found in the files read
  (`BudgetsManagementPage.tsx`, `ResourceCounterBadge.tsx`, `ProjectResourceCounters.tsx`,
  `useVueRouter.tsx`, `budgets.ts`, `budget.ts`, `useUsersManagementFilters.ts`, `utils/filters.ts`,
  `BudgetSelector.tsx`).

### Derived Conventions

- Role-gated UI consistently derived from `useSnapshot(userStore)` → `currentUser?.isAdmin`,
  `currentUser?.isMaintainer`, `currentUser?.isAuditor` booleans, computed once near the top of the
  component (see both `BudgetsManagementPage.tsx` lines 109–113 and `UsersManagementPage.tsx` lines
  ~84–89).

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/settings/administration/__tests__/BudgetsManagementPage.category.test.tsx` — minimal
  render test, heavily mocks `@/store/budgets`, `@/store/user`, `@/pages/settings/components/
  SettingsLayout`, `@/components/form/Select/Select`; only asserts the category Select shows "All
  categories". Mocks `valtio` globally (`useSnapshot: vi.fn((store) => store)`,
  `proxy: (obj) => obj`), `@/router`, `@/hooks/useVueRouter` (returns `{ router: { push: vi.fn() },
  findRouteObject: vi.fn() }` — note this mock shape differs from the real module's exports; a new
  test exercising `useVueRouter().resolve()` would need to extend this mock to also export
  `useVueRouter` itself, since the real hook re-exports `useReactRouter` under that name, not
  `router`/`findRouteObject` alone).
- `src/pages/settings/administration/__tests__/BudgetsManagementPage.auditor.test.tsx` — role-matrix
  test (EPMCDME-10930) with three cases: auditor sees page without redirect, user with no role is
  redirected to `/settings/administration`, auditor does not see Add/Sync buttons. Uses `vi.hoisted`
  for shared mock store objects (`mockUserStore`, `mockBudgetsStore`), re-imports the page dynamically
  per test (`await import('@/pages/settings/administration/BudgetsManagementPage')`) after setting
  `mockUserStore.user`, mocks `@/components/Table` to a stub `<div data-testid="budget-table" />`
  (meaning column-level rendering, including any new Users column, is **not exercised** by this test
  file as written — a Table-rendering assertion would need either a less-stubbed Table mock or a
  dedicated new test file).
- `src/pages/settings/administration/projectsManagement/__tests__/ResourceCounterBadge.test.tsx`
  exists — covers the reused component directly (not read in full, but its existence confirms the
  component already has unit coverage for its own rendering/link behavior).

### Testing Framework and Patterns

- Vitest + React Testing Library (`@testing-library/react`), `describe/it/expect/vi` from `vitest`.
- Heavy module-level `vi.mock(...)` of stores, icons, and child components; `vi.hoisted` used when a
  mock object must be referenced both inside `vi.mock` factories and in test bodies.
- Dynamic `await import(...)` of the component under test is used in the auditor test file so that
  mock store mutations (`mockUserStore.user = ...`) made in `beforeEach`/per-test take effect before
  the component mounts (works around hoisting of `vi.mock`).

### Coverage Gaps

- No existing test exercises `useVueRouter().resolve()` being called from `BudgetsManagementPage.tsx`
  context — the two existing budgets-page test files mock `useVueRouter` only superficially
  (`{ router: { push: vi.fn() }, findRouteObject: vi.fn() }`), which does not match what the real
  `useVueRouter` module exports (`useVueRouter`, `useVueRoute`, `findRouteObject`, `parseSearchParams`,
  etc.) — a new test for the Users column's link-building will need its own, more complete mock of
  `@/hooks/useVueRouter` (or no mock at all, relying on the real `router.tsx` route table, as
  `ResourceCounterBadge.test.tsx` likely already does).
- No test currently asserts a `user_count` field renders anywhere, nor that clicking a counter builds
  the correct `?budgets=` URL from the budgets page.
- `BudgetsManagementPage.category.test.tsx`'s `budgetsStore` mock and
  `BudgetsManagementPage.auditor.test.tsx`'s `mockBudgetsStore` both currently supply `budgets: []`
  with no sample items — any new column test will need to add at least one mock budget item.

---

## 5. Configuration and Environment

### Environment Variables

- None found specific to budgets/user-count navigation. The page's visibility is gated by
  `FEATURE_FLAGS.BUDGET_MANAGEMENT` (route-level `FeatureGuard` in `src/router.tsx`) and the Users
  Management route by `FEATURE_FLAGS.USER_MANAGEMENT`; `UsersManagementPage.tsx` additionally uses
  `useBudgetManagementEnabled()` (`src/hooks/useFeatureFlags`) to compute `isBudgetManagementEnabled`
  for its own budgets column/filter visibility.

### Configuration Files

- `src/router.tsx` — route table (ids, paths, `FeatureGuard` wiring) referenced above.

### Feature Flags and Deployment Concerns

- `FEATURE_FLAGS.BUDGET_MANAGEMENT` gates the whole Budgets management page.
- `FEATURE_FLAGS.USER_MANAGEMENT` gates the whole Users Management page/route the new link targets.
- `isBudgetManagementEnabled` (via `useBudgetManagementEnabled()`) additionally gates
  `canViewBudgets`/`canManageBudgets` and the Budget filter dropdown inside
  `UsersManagementPage.tsx`/`UsersManagementFilters.tsx` — i.e. if budget management is disabled at the
  flag level, navigating with `?budgets=<id>` would land on Users Management with the filter
  effectively dropped (`effectiveFilters` forces `budgets: canViewBudgets ? filters.budgets : []`).
  **Speculative**: whether this combination (budgets tile visible but budget management flag off) is
  reachable in practice depends on whether both pages share the same flag gating in deployment, which
  this research did not need to resolve further since both pages are behind the same
  `BUDGET_MANAGEMENT`-family flags already.

---

## 6. Risk Indicators

- `BudgetsManagementPage.tsx`'s existing `canManageBudgets = isMaintainer` (not
  `isAdmin || isMaintainer`) is a different boolean than the ticket's requested gate for the new tile
  (`isAdmin || isMaintainer`). Speculative: implementers must decide whether to add a new
  `isAdmin || isMaintainer` flag or reinterpret `canManageBudgets`; reusing the existing flag as-is
  would under- or over-restrict relative to the ticket's stated intent.
- `BudgetsManagementPage.category.test.tsx` and `BudgetsManagementPage.auditor.test.tsx` mock
  `@/hooks/useVueRouter` with a shape (`{ router: { push }, findRouteObject }`) that does not match the
  real module's exports (`useVueRouter`, `resolve`, etc.) — any new column that calls
  `useVueRouter().resolve(...)` inside this page will likely break under the current mocks unless the
  mock is extended, or the tests are restructured to avoid mocking that module.
- `BudgetsManagementPage.auditor.test.tsx` stubs `@/components/Table` to a bare `<div
  data-testid="budget-table" />`, so none of the existing tests actually render column content —
  verifying the new Users column's rendering and click target will require either un-stubbing `Table`
  in a new/adjusted test or asserting against the real `customRenderColumns.users` function directly.
- `BudgetSelector.tsx`'s id→name resolution depends on the budget being present among the first 100
  results of an unfiltered `GET v1/admin/budgets` call (`OPTIONS_PER_PAGE = 100` in
  `src/store/budgets.ts`); for budget catalogs under 100 entries this is a non-issue, but it is a
  latent, pre-existing limitation worth flagging rather than assuming it "just works" for every case.
- No current field or test fixture includes `user_count`; adding it is additive (optional/nullable) so
  type-level risk is low, but store/test mocks across the codebase that construct `Budget`-shaped
  objects will not have this field until updated — grep for all `Budget` object literals in tests was
  not exhaustively performed in this pass.

---

## 7. Summary for Complexity Assessment

This task touches four layers in a well-established, highly symmetric pattern: a type definition
(`src/types/entity/budget.ts`, adding one optional nullable field), a Valtio store that already passes
API payloads through untransformed (`src/store/budgets.ts`, no logic change expected), a page-level
column/renderer addition (`BudgetsManagementPage.tsx`, following the exact `columnDefinitions` +
`customRenderColumns` + role-based `visibleColumnDefinitions` pattern already used for the `actions`
column), and a cross-feature reuse of an existing, already-tested component
(`ResourceCounterBadge.tsx`) plus its established link-building convention
(`useVueRouter().resolve({ name: 'administration-users', query: { budgets: budget.budget_id } })`).
Every piece of plumbing the ticket worried about — URL param precedence over localStorage, fresh route
mount, and id-to-name resolution in the Budget filter dropdown — was traced through concrete code
(`src/utils/filters.ts` `getFilters`, `UsersManagementPage.tsx`'s one-time `useState(getSavedFilters())`
initializer, and `BudgetSelector.tsx`'s `fetchAllBudgetOptions` fallback) and confirmed to already work
correctly with zero changes required in `UsersManagementPage.tsx` or its filter stack.

The main judgment calls are not technical discovery but naming/scope decisions already flagged under
Risk Indicators: reconciling the ticket's "isAdmin || isMaintainer" gate against the page's existing,
narrower `canManageBudgets = isMaintainer` flag, and the fact that none of the three existing budgets-page
test files currently render real column content or a working `useVueRouter` mock, so new tests for this
feature will need either new mocks or a different test strategy than the existing suite's heavy
stubbing. Test coverage posture is otherwise reasonable: `ResourceCounterBadge` already has a dedicated
unit test, and the auditor/category test files establish clear conventions (hoisted mock stores,
dynamic re-import per role scenario) that new tests can extend. Overall this is a small, well-bounded,
additive change with no greenfield architecture and no genuinely novel pattern — the primary risk is
mock/test-harness friction rather than product logic.

---

## 8. External References

None named by the task.
