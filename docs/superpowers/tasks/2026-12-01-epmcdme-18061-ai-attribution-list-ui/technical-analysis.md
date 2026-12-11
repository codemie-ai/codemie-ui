# Technical Research (slice: codemie-ui)

**Task**: AI Attribution column and filter in the Project Management list (child of EPMCDME-17826)
**Sliced from**: ../../technical-analysis.md (generated 2026-11-25, filesystem research)
**Repository**: codemie-ui (origin/main fc9b40bda, verified 2026-11-27)

---

## 2. Codebase Findings

### Repository impact

- `codemie-ui` (React/Vite/Valtio): **affected**. Owns the list page, its filters and the table. Evidence: `codemie-ui:src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx`.
- Consumed externally: `codemie` `GET /v1/projects` (reference only, no write scope here). The new filter query param comes from the `ai-attribution-list-api` child; this repository depends on it.

### Existing Implementations

- Naming: the UI calls the analytics tab "AI Attribution" (`pages/analytics/components/AnalyticsDashboard.tsx`, id `cliAnalytics`, flag `features:cliAnalytics`) and the project screens "CLI Analytics" (`ProjectModal.tsx`, `ProjectOverviewSection.tsx`, Enabled/Disabled). The mapping is decision D1 of the parent story (user).
- UI types: `cli_analytics_enabled?: boolean` on `ProjectListItem` (`types/entity/projectManagement.ts`) and `Project` (`types/entity/project.ts`). The list store spreads the raw item (`store/projects.ts`), so the field already reaches `projectsStore.projects`; it is absent for viewers without access.
- No column, badge or text in the projects list renders it: `columnDefinitions` (`ProjectsManagementFull.tsx`) has Name, Cost center, Budgets, Created, Assignments, Users, Actions; `customRenderColumns`.
- UI filter pattern (Full view only): `useProjectsFilters` (`projectsManagement/hooks/useProjectsFilters.ts`) holds `search`, `budgetAssignmentFilter`, `budgetCategory`, `sort`, `costCenterIds`, persisted via `setFilters(FILTER_ENTITY.PROJECTS, ...)` with keys in `PROJECT_FILTER_KEYS` (`simple`, `boolean: []` currently unused, `multiple`). Sibling controls: two `Select`s (`id="budget-assignment-filter"`, options `All projects` / `With assigned budgets`, shown only when `isBudgetManagementEnabled`, `ProjectsManagementFull.tsx,724-747`) and `CostCenterFilter` (admin/maintainer with cost centers,,750-753). "Clear All" resets only `search`.
- Fetch wiring: `projectsStore.indexProjects(page, perPage, search, sortBy, sortOrder, includeSpending, budgetParams, costCenterIds)` builds the URL positionally (`store/projects.ts`); `loadProjects` (`ProjectsManagementFull.tsx`) feeds it from refs; separate effects re-fetch from page 0 on budget-filter change and cost-center change, with a `skipPaginationReloadRef` guard. Only caller of `indexProjects` outside tests.
- Empty state: `Table` renders `EmptyList` when `items.length === 0` (`components/Table/Table.tsx`); `ProjectsManagementFull` passes no `emptyState`, so the default `'No data available'` shows (`components/Table/EmptyList.tsx`).
- Refresh after setting change: edit save calls `projectsStore.updateProject` then `refreshProjects()`, which re-requests the list.
- `ProjectsManagementPage.tsx` renders `ProjectsManagementFull` only when `useUserManagementEnabled()` is true.

### Decisions Already in the Code

- UI rule from the 16025 plan (E5): show the status iff the loaded project carries the key (`!== undefined`); never default it to `false` — `undefined` means "not visible to this viewer", `false` means "Disabled".
- Convention for list filters: persisted per filter in `FILTER_ENTITY.PROJECTS`, reset to page 0 on change (cost-center and budget filters).
- The project modal and overview ignore `features:cliAnalytics` by design (16025 assumption E2); the list column follows the flag (decision D6 of the story).

### Task Statements Checked Against the Code

- "Each project has a status available to that view": contradicted in part; the key is absent for viewers without access.
- "If no projects match the filter, the list shows its empty-results state": holds as the generic `'No data available'`; no filtered-empty wording exists.
- "Clear the filter": "Clear All" is not the same control; the new filter needs its own reset (decision D3).

### Consumers of Changed Contracts

- `projectsStore.indexProjects` positional signature: single non-test caller `ProjectsManagementFull.tsx`; tests mock it (`__tests__/ProjectsManagementFull*.test.tsx`, `store/__tests__/projects.test.ts`).
- `useProjectsFilters` / `PROJECT_FILTER_KEYS` / `FILTER_ENTITY.PROJECTS` persisted shape: `hooks/useProjectsFilters.ts`, `utils/filters.ts`, tests `hooks/__tests__`, `ProjectsManagementFull.persistence.test.tsx`.
- `ProjectListItem` type: store `store/projects.ts`.

### Architecture and Layers Affected

Page component (`ProjectsManagementFull.tsx`) -> filter hook (`useProjectsFilters.ts`) -> Valtio store (`store/projects.ts`) -> API (`v1/projects`) -> shared `Table`/`EmptyList`.

### Patterns and Conventions

Mirror the cost-center filter: hook state with a persisted key -> store param -> effect that resets to page 0. Every new source and test file needs the Apache copyright header. Commit prefix `EPMCDME-<n>: <Capital sentence>`. `codemie-ui/AGENTS.md`: tests only when explicitly requested.

---

## 4. Testing Landscape

Existing: `projectsManagement/__tests__/ProjectsManagementFull.{test,initialLoad,search,persistence,pagination.integration,costCenters,costCenterHeader,editFlow}.test.tsx`, `hooks/__tests__`, `ProjectOverviewSection.test.tsx`, `store/__tests__/projects.test.ts`. Vitest with Testing Library; `@/utils/api` mocked. Gap: no test of a list column or filter on the status, no filtered-empty test.

---

## 6. Risk Indicators

- Viewer-masked column: showing `false` for an absent value would mislead; the cell must show "N/A" with a tooltip (AC2).
- Fragile wiring: the 8-positional-parameter `indexProjects` and three separate re-fetch effects with `skipPaginationReloadRef`; existing tests mock them.
- "Clear All" resets only `search`, so the filter needs its own reset.
- Wide table: the list already has seven columns; the new one makes eight and must fit without horizontal scroll (repo UI rules).
- Depends on the API child landing first.

---

## 7. Summary for Complexity Assessment

One repository, one page component with a filter hook, a store and a table. Display and filter both mirror existing precedents (cost-center filter, custom render columns). The new part is rendering a viewer-masked value as "N/A" and wiring one more persisted filter into the fragile fetch effects. About 4-5 source files and 3-4 existing test files updated.

---

## 8. Decisions that affect the implementation

- Placement: the `budget-assignment-filter` and `budget-category-filter` Selects both sit inside `isBudgetManagementEnabled`. The new control goes outside that condition (story D7).
- Feature flag: `features:cliAnalytics` is `FEATURE_FLAGS.CLI_ANALYTICS` in `constants/featureFlags.ts`, read with `useFeatureFlag` as the Analytics page does. The column and filter follow it, with no role gating on top (story D6).
- Hidden status: the cell shows "N/A" with the tooltip "You don't have access to this setting" (story D2).
- Persisted key: store it like `budget_assignment`, under `simple`, written only when not "all". `PROJECT_FILTER_KEYS` is local to `projectsManagement/hooks/useProjectsFilters.ts`, and its `boolean` group is empty and unused.
- Store call: pass the filter to `indexProjects` in an options object, not a ninth positional parameter. Keep it in a ref, because `loadProjects` has empty dependencies.
- API parameter: `cli_analytics_enabled=true`, defined by EPMCDME-18060. This story starts after it has landed.

