# Technical Research

**Task**: schedulers scope filter integrations (EPMCDME-18277)
**Generated**: 2026-12-09
**Research path**: filesystem

---

## 1. Original Context

Ticket EPMCDME-18277, "Schedulers Page: One Unified List".

Context
- The Schedulers page loads one scope at a time through a "Scheduler Type" User/Project switch, shown only to platform admins and project admins. Members only ever see User schedulers.
- The list has no Scope column. Edit picks its route from the selected scope on the page, and delete always uses the User setting path.
- The selected scope is held in the page only. Returning from create or edit lands on User. Filters live in the page address only and create success drops them.
- The Integrations page already has the target behavior (EPMCDME-17084): a Scope filter (All / User / Project) for users who can use project scope, a Scope badge per row, row-driven edit and delete, and shared scope helpers that name schedulers as an intended consumer.
- The list responses do not carry a scope per row today; the backend child adds it, with the All view and scope-aware filter options.

Story: As a CodeMie user who works with schedulers, I want one list of every scheduler I am allowed to see, each marked User or Project, with a scope filter when I can see both, so that I can find and manage a scheduler without first guessing which scope it lives in.

Acceptance Criteria
- AC1: When the Schedulers page list loads, User and Project schedulers the user may view appear together in one list; no separate User/Project view or switch is shown.
- AC2: Each row clearly shows whether the scheduler is a User or Project scheduler.
- AC3: A user who can see both scopes (platform admin, or admin of at least one project) can choose All, User or Project in the filters; All is the default; list shows only the chosen scope; other filters (resource type, project, resource, status, last run status) keep working together with it.
- AC4: A user who can only see User schedulers sees no scope filter and only their own User schedulers.
- AC5: Given a chosen scope, the Project or Resource filter lists an option only if a scheduler the user can see in that scope uses it.
- AC6: Editing a scheduler opens the edit form for that row's own scope, with scope-specific fields and permissions unchanged.
- AC7: Deleting removes that row's scheduler under the permissions of its own scope.
- AC8: Rows of a scope the user is not allowed to edit/delete do not show Edit and Delete.
- AC9: Create flow and scope-specific permissions behave as today.
- AC10: After create/edit save or cancel and return, same scope and other filters still applied; list not switched to another scope.
- AC11: Rapid scope-filter changes with out-of-order responses: list shows result of the last scope chosen.
- AC12: Enabling/disabling a scheduler in the list: the refreshed row still shows its scope and the edit/delete actions that belong to it.

Out of Scope: NG1 Integrations page changes; NG2 changing who may create/edit/delete/run or permission rules; NG3 run-history page, schedule definition, execution; NG4 restoring page number or "back on same view" notice; NG5 backend changes (backend child covers).

Decisions: D1 "can see both scopes" = same rule as Integrations list: platform admins and admins of at least one project; everyone else sees User only. D2 Scope filter default: All for both-scope users; User with no filter shown for others. D3 Remembered after create/edit: scope and other filters, not page number or notice. D4 Rows user cannot change: Edit and Delete hidden.

Constraints
- Lands after backend `schedulers-scope-api`; needs scope on each row, the All view and scope-aware filter options from the API.
- Existing tests that encode the User/Project switch need reworking as part of this story.
- The edit page shared with Integrations must not change what Integrations edit pages do.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: show User and Project schedulers in one list, with a scope filter for people who can see both**
- Current Schedulers list: `src/pages/schedulers/SchedulersPage.tsx`. It has a `SelectButton` "Scheduler Type:" (lines 73-79, 338-349) with local `useState(IntegrationOption.USER)`. The switch is offered only when `applicationsAdmin.length || isAdmin` (line 74, duplicated at 145 for the Create menu). The value goes to the API as `ownerType` (line 105). Changing it calls `clearParams()` and resets the page (138-142). Nothing reads or persists it elsewhere.
- Filters are read from the URL via `useSearchParams` (81-93, 118-131). They are not stored in localStorage.
- No Scope column. Columns are Name, Resource, Project, Schedule, Last run, Last Run Status, Next run, Status, Actions (279-292).
- Integrations scope filter (the pattern):
  - Helpers in `src/utils/integrationScope.ts`: enum `IntegrationScope` (`user`/`project`), `SCOPE_ALL='all'`, `ScopeFilterValue`, `SCOPE_LABEL`, `parseScopeFilter(raw, canUseProject)` (members always get USER; project-capable users get `all` unless raw is user/project), `scopeFilterParam` (undefined at all), `toIntegrationScope`.
  - The user predicate is `canUseProjectScope(user)` in `src/utils/user.ts:39`. Its comment names schedulers as a later consumer. It is `isAdmin || applicationsAdmin.length>0`, the same test the Schedulers page repeats inline.
  - Filter UI is `IntegrationsFilters.tsx:104-115`: a `RadioGroup` "Scope" with All/User/Project, rendered only when `scope.visible`.
  - The row badge is `renderScopeCell` in `IntegrationsList.tsx:105-112`, `<Badge>{SCOPE_LABEL[item.setting_type]}</Badge>`.
  - Scope lives in the persisted filters. `useTableFilters` with `filterKey: FILTER_ENTITY.INTEGRATIONS` (`IntegrationsList.tsx:127`) saves to URL and localStorage (`src/utils/filters.ts:130-231`). The key list `simple: ['search','created_by','scope']` is at `filters.ts:99-103`. There is no `FILTER_ENTITY` for schedulers (enum at `filters.ts:32-44`).
  - Stale-response guard: module counter `fetchRequestId` in `src/store/integrations.ts:67-87`. A response that is not the latest is dropped, and `loading` is only cleared by the latest.
- `SchedulerFilters.tsx` (`src/pages/schedulers/`) has no scope control. `SchedulerFilterValues` has search, resourceType, projectId[], resourceId[], status, lastRunStatus. Project options come from `ProjectSelector`, not from `filterOptions.projects`. Resource options come from `filterOptions.resources`.
- Filter options: `schedulersStore.fetchFilterOptions()` (`store/schedulers.ts:147-158`) takes no params and is called once on mount (`SchedulersPage.tsx:110-112`). The backend child is expected to add scope-aware options.
- Scheduler store (`src/store/schedulers.ts`):
  - `Scheduler` has no scope field (51-59).
  - `fetchSchedulers` (115-145) has no stale-response guard.
  - `SchedulersQuery.ownerType?: IntegrationOption` (70).

**Purpose B: edit and delete a row under its own scope**
- Edit: `SchedulersPage.tsx:191-206` picks `/schedulers/project/edit` or `/schedulers/user/edit` from the page-level `schedulerType`. The query is `project_name`, `credential_type: 'Scheduler'`, `alias`.
- Routes: `router.tsx:401,406`.
- Edit pages: `EditUserSchedulerPage.tsx` uses `userSettingsStore.findUserSetting/updateUserSetting` and `EditSettingPageBase` without `settingType`. `EditProjectSchedulerPage.tsx` uses `projectSettingsStore` and `settingType="project"`. Both set `backRoute={SCHEDULERS}`.
- `EditSettingPageBase.tsx` is shared with the Integrations edit pages. It has `showScope` (default false, "Scheduler edit pages do not" opt in). On save or cancel it calls `navigateBack(...allowedBackRoutes)`, where `allowedBackRoutes` is `[PROJECTS_MANAGEMENT_INTEGRATIONS (if project_name), backRoute]` (85-87).
- Delete: `schedulersStore.deleteScheduler(id)` (`store/schedulers.ts:173-181`) always calls `DELETE v1/settings/user/${id}`. It removes the row locally and does not refetch.
- Integrations deletes by row scope: `integrationsStore.deleteSetting(scope, id)` (`store/integrations.ts:102-105`) dispatches to `userSettingsStore.deleteUserSetting` (`v1/settings/user/:id`) or `projectSettingsStore.deleteProjectSetting` (`v1/settings/project/:id`).
- Edit and Delete are always shown in the row menu (`SchedulersPage.tsx:191-211`). There is no per-row permission check. Integrations' `IntegrationRowActionsCell` also shows them unconditionally (66-67). No existing per-row "can edit" helper was found for schedulers or integrations.
- Edit navigation for integrations: `editRouteName(setting.setting_type)` (`IntegrationsList.tsx:269-278`).

**Purpose C: keep scope and filters after create/edit return**
- Create pages `NewUserSchedulerPage.tsx:39` and `NewProjectSchedulerPage.tsx:39` do `router.push({ name: 'schedulers' })` on success. This drops the URL filters. Cancel uses `navigateBack(SCHEDULERS)` (line 47).
- Integrations keeps filters through `useTableFilters` plus localStorage, so a return from edit restores them. The Integrations create page passes `scope` as a query param (`IntegrationsPage.tsx:33-40`).
- Row enable/disable: `toggleScheduler` (`store/schedulers.ts:160-171`) replaces the row with the `PATCH v1/schedulers/:id` response (`updated as Scheduler`). Whether that response carries scope is not known from this repo. AC12 depends on it.

**Other touched code**
- `src/components/Badge` (used by Integrations scope cell).
- `src/pages/schedulers/SchedulerRunHistoryPage.tsx` imports from `store/schedulers`. It does not call `schedulersStore.*` methods.

### Decisions Already in the Code
- Convention: scope helpers are shared in `utils/integrationScope.ts`. Their docs say "Reusable by any page that offers a User/Project split". `canUseProjectScope` is the gate for both Integrations and (by its comment) schedulers.
- The Scheduler page uses the older `IntegrationOption` (`constants/integration`) for its type switch. Integrations uses `IntegrationScope`. Two enums express the same split. `ownerType` on the wire takes the `IntegrationOption` value; its values were not compared with `IntegrationScope`.
- Filter persistence: Integrations stores scope as a filter key in `useTableFilters`, with `FILTER_ENTITY` and a key schema in `utils/filters.ts`. Schedulers use `useSearchParams` and local state. The filter source differs between the two pages.
- Scheduler rows are settings with `credential_type: 'Scheduler'`. Edit and delete go through the settings stores, but the list comes from `v1/schedulers`.
- Stale-fetch protection is a module-level request counter (`integrations.ts:67`). None exists in the schedulers store.
- `EditSettingPageBase` takes behavior by props (`showScope`, `settingType`, `backRoute`), with defaults that keep Integrations unchanged.

### Task Statements Checked Against the Code
- "Switch shown only to platform admins and project admins": holds (`SchedulersPage.tsx:74`).
- "Edit picks its route from the selected scope on the page": holds (197-199).
- "Delete always uses the User setting path": holds (`store/schedulers.ts:175`).
- "Selected scope is held in the page only": holds (`useState`, line 79).
- "Filters live in the page address only": holds (`useSearchParams`).
- "Create success drops them": holds (`New*SchedulerPage.tsx:39`, `router.push({ name: 'schedulers' })`).
- "Returning from create or edit lands on User": holds for edit and create, since state resets on remount.
- "Shared scope helpers name schedulers as an intended consumer": holds (`utils/user.ts:35-37`).
- "Integrations has Scope filter, badge, row-driven edit and delete": holds (see above).
- "List responses do not carry a scope per row": unverified from the repo. The `Scheduler` type has no scope field, and the API contract is outside this repository.
- D1 (same rule as Integrations): holds. `canUseProjectScope` is `isAdmin || applicationsAdmin.length`, the same as the page's inline check.
- D4 (hide Edit and Delete): no existing per-row permission mechanism found, so hiding needs a rule input (backend flag or derived from scope plus `isUserProjectAdmin`).
- NG4 (do not restore page number): `useTableFilters` does not persist pagination (only filters go to `setActiveFilters`).
- Constraint "existing tests encode the switch": holds (see Section 4).

### Consumers of Changed Contracts
- `Scheduler` type and `SchedulersQuery` (`store/schedulers.ts`): `SchedulersPage.tsx`, `SchedulerRunHistoryPage.tsx` (type import), tests `store/__tests__/schedulers.fetchSchedulers.test.ts`, `schedulers.filterOptions.test.ts`, `pages/schedulers/__tests__/*`.
- `schedulersStore.deleteScheduler(id)`: only `SchedulersPage.tsx:171`.
- `schedulersStore.fetchFilterOptions()`: only `SchedulersPage.tsx:111`.
- `EditSettingPageBase`: both Scheduler edit pages and the Integrations edit pages (`EditSettingPageBase.test.tsx`, integration edit pages). `backRoute` and `showScope` are its relevant contract.
- `IntegrationRowActionsCell`, `renderScopeCell`: Integrations only (not exported for reuse; `renderScopeCell` is a non-exported const in `IntegrationsList.tsx`).
- `FILTER_ENTITY` and the `filters.ts` key schema (`filters.ts:32-104`): used by many list pages. Adding an entity touches the shared enum.
- Routes `/schedulers/user/edit` and `/schedulers/project/edit` (`router.tsx:401,406`): also reached from `SchedulersPage`; `PROJECTS_MANAGEMENT_INTEGRATIONS` is a back target for the shared base.

### Architecture and Layers Affected
- Page (`pages/schedulers/SchedulersPage.tsx`, `SchedulerFilters.tsx`), store (`store/schedulers.ts`), shared utils (`utils/integrationScope.ts`, `utils/user.ts`, `utils/filters.ts`), shared edit base (`pages/integrations/components/EditSettingPageBase.tsx`), create pages, and tests.

### Integration Points
- API: `GET v1/schedulers`, `GET v1/schedulers/filter-options`, `PATCH v1/schedulers/:id`, `DELETE v1/settings/{user|project}/:id`.
- The scheduler pages import `pages/integrations/components/EditSettingPageBase` (cross-page dependency already present).

### Patterns and Conventions
- Valtio proxy stores with `useSnapshot`; Filters component with `FilterDefinition`; `Table` with `customRenderColumns`; `Badge` for labels. Page code is guided by `.ai-run/guides/` (patterns/state-management, components).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (AGENTS.md routes to architecture, state-management, testing guides). They were not read in detail for this analysis.

### Architectural Decisions
- None found in the scheduler area. The only recorded intent is the comment at `utils/user.ts:35-37` and `utils/integrationScope.ts:16-19`.

### Derived Conventions
- See "Patterns and Conventions" above.

---

## 4. Testing Landscape

### Existing Coverage
- `pages/schedulers/__tests__/SchedulersPage.integration.test.tsx`: includes `describe('Scheduler Type switch')` (line 128) with tests at 129 and 151 that encode the switch, and `accepts ownerType in fetchSchedulers query` (93). These need rework.
- `SchedulerFilters.test.tsx`, `EditSchedulerPage.integration.test.tsx`, `NewSchedulerPage.integration.test.tsx`, `SchedulerRunHistoryPage.integration.test.tsx`.
- Store: `store/__tests__/schedulers.fetchSchedulers.test.ts`, `schedulers.filterOptions.test.ts`.
- Integrations reference tests: `IntegrationsPage.integration.test.tsx`, `utils/__tests__/integrationScope.test.ts`, `store/__tests__/integrations.test.ts`, `IntegrationsList.accessibility.test.tsx`.
- `utils/__tests__/user.test.ts` covers `canUseProjectScope`.

### Testing Framework and Patterns
- Vitest (`vite.config.ts` `test.projects`), React Testing Library. Tests are written only when requested (AGENTS.md).

### Coverage Gaps
- No tests for `deleteScheduler`'s endpoint, per-row permission, or stale-response handling of `fetchSchedulers`.
- A grep for `ownerType|deleteScheduler|v1/settings/user` in `src/store/__tests__` found matches only in `integrations.test.ts` and `userSettings.test.ts`.

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant.

### Configuration Files
- `src/constants/routes.ts` (`SCHEDULERS`), `router.tsx` (scheduler routes), `src/constants/featureFlags.ts` (references schedulers; the specific flag was not read).

### Feature Flags and Deployment Concerns
- The Schedulers nav is gated in `components/Navigation` (exact flag not read). No deployment concerns found.

---

## 6. Risk Indicators

- Backend dependency: the `Scheduler` type and query have no scope field; the contract (scope on each row, `all` view, scope-aware filter options) is unverified in this repo.
- Task keeps in place the page-level `schedulerType` and `ownerType` mechanism (`SchedulersPage.tsx:79,105`, `store/schedulers.ts:70,128`); the type switch is consumed only by this page and its tests.
- `deleteScheduler(id)` is hard-wired to the user path; its single caller is the page.
- The task keeps `EditSettingPageBase` unchanged for Integrations; Scheduler edit pages navigate back via `backRoute={SCHEDULERS}` with no filter information (`EditSettingPageBase.tsx:85-101`). Create pages use `router.push({ name: 'schedulers' })`.
- Scheduler filters have no persisted store (`FILTER_ENTITY` has no schedulers entry); the filter mechanisms of the two pages differ (URL only vs `useTableFilters` + localStorage).
- `filterOptions` is fetched once without params; scope-aware options (AC5) imply a refetch on scope change. Speculative: this adds a second request path needing its own stale guard.
- `fetchSchedulers` has no stale-response guard (AC11). The Integrations guard is a module counter.
- No per-row permission mechanism exists (D4/AC8). Speculative: the rule input (API flag or derived from scope and `isUserProjectAdmin`) is not decided by the code.
- `toggleScheduler` replaces the row with the PATCH response; if that payload lacks scope (AC12), the row would lose its badge. Unverified.
- Two scope enums (`IntegrationOption` vs `IntegrationScope`) with `ownerType` on the wire.
- `renderScopeCell` is not exported; `IntegrationsList` is not a reusable component for schedulers.

---

## 7. Summary for Complexity Assessment

The change sits in the frontend page, store and shared-utility layers. Directly affected files are `SchedulersPage.tsx`, `SchedulerFilters.tsx`, `store/schedulers.ts`, the two New and two Edit scheduler pages, and likely `utils/filters.ts` (for persistence). `EditSettingPageBase.tsx` is a shared file that Integrations also uses. The scope helpers (`integrationScope.ts`, `canUseProjectScope`) already exist and were written with schedulers in mind, so most of the new scope logic has a working in-repo model in the Integrations list.

Technical novelty is low to moderate: the Integrations list is a near-complete reference for the filter, badge, row-driven delete and stale-response guard. Less settled areas are persistence of filters across create/edit (the schedulers page has none), per-row Edit and Delete visibility (no existing mechanism), and the shared edit base's back navigation.

Test posture: scheduler page and store tests exist and one block encodes the switch and must be reworked. The areas the change touches (delete endpoint, per-row actions, out-of-order responses) have no tests today. Key risk is the external backend contract, which is not verifiable from this repository.

---

## 8. External References

None named by the task. The backend `schedulers-scope-api` is mentioned as a dependency but no path or URL was given; the API response shape could not be checked here.
