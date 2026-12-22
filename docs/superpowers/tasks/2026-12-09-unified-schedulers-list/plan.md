# Schedulers: One Unified List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Schedulers page shows one User+Project list with a Scope badge and filter, as Integrations (EPMCDME-17084) does.

**Architecture:** Reuse `utils/integrationScope.ts` helpers and the Integrations pattern (`useTableFilters` persistence, request-id stale guard, row-driven delete/edit). Row scope drives edit route, delete endpoint and action visibility. `EditSettingPageBase` is not modified.

**Tech Stack:** React, TypeScript, Valtio, Vitest + RTL.

**Spec:** requirements inline in ticket EPMCDME-18277 (no spec file); analysis in `technical-analysis.md`.

Commit per task using the repository's existing convention (ticket key EPMCDME-18277 on each commit).

## Acceptance criteria

Not duplicated: AC1-AC12 and D1-D4, NG1-NG5 of EPMCDME-18277 are the acceptance record; each task cites the ones it covers.

## Assumptions (backend contract not verifiable in this repo)

- A1: `GET v1/schedulers` rows carry `scope: 'user' | 'project'` and the query accepts `scope=user|project` (omitted = all) -- same convention as `scopeFilterParam`. `GET v1/schedulers/filter-options` accepts the same `scope` param.
- A2: Per-row edit/delete permission is derived: user-scope row -> allowed (own list only); project-scope row -> allowed when `user.isAdmin` or `isUserProjectAdmin(user, row.project)`. If the API later supplies a flag, swap the helper body only.
- A3: `PATCH v1/schedulers/:id` response is assumed to carry `scope`; the store merges defensively (`{...existingRow, ...updated, scope: updated.scope ?? existingRow.scope}`).
- A4: Wire `ownerType` is dropped from the query; replaced by `scope`.

## Global Constraints

- Integrations behaviour must not change (NG1); no permission-rule changes (NG2); no run-history/backend changes (NG3, NG5).
- Page number and "back on same view" notice are NOT restored (NG4).
- Create flow and its permissions unchanged (AC9).
- Run quality gates one at a time; tests per `.ai-run/guides/testing/testing-patterns.md`.

## Review Focus

- User who is project admin of zero projects and not platform admin: no scope filter, request carries `scope=user` (AC4).
- Stale `localStorage` scope value `project` for a user who lost project rights: `parseScopeFilter` falls back to User.
- Toggle response lacking `scope`: row keeps badge and actions (AC12).
- Delete of a project row removes it via `v1/settings/project/:id`, not the user path (AC7).
- Out-of-order fetch where the earlier scope resolves last (AC11).

## Task 1: Shared scope cell and row-permission helper

**Files:**
- Create: `src/components/ScopeBadge/ScopeBadge.tsx` (exports `renderScopeCell(scope: IntegrationScope)` returning `<Badge>{SCOPE_LABEL[scope]}</Badge>`)
- Create: `src/utils/schedulerPermissions.ts` -- `canManageSchedulerRow(row: Pick<Scheduler,'scope'|'project'>, user: User): boolean` implementing A2
- Modify: `src/pages/integrations/components/IntegrationsList.tsx:105-112` -- import the shared `renderScopeCell` instead of the local const; output identical.
- Test: `src/utils/__tests__/schedulerPermissions.test.ts`, existing `IntegrationsList.accessibility.test.tsx` must stay green.

**Interfaces:** Produces `renderScopeCell`, `canManageSchedulerRow` for Tasks 3-4.

Test-first: yes -- `canManageSchedulerRow` returns false for a project row when user is neither admin nor admin of that project, true for admin / project admin, true for a user row; Integrations list test still renders the same badge text.

- [ ] Write failing helper tests, implement helper and ScopeBadge, swap the Integrations import, run the two test files.

## Task 2: Store -- scope on rows, scope query, stale guard, scope-aware delete and options

**Files:**
- Modify: `src/store/schedulers.ts` -- `Scheduler` (51-59) gains `scope: IntegrationScope`; `SchedulersQuery` (70) replaces `ownerType` with `scope?: IntegrationScope` (sent via `scopeFilterParam`); `fetchSchedulers` (115-145) uses a module `fetchRequestId` guard copied from `store/integrations.ts:67-87` (stale responses dropped, `loading` cleared only by latest); `fetchFilterOptions(scope?)` (147-158) forwards `scope` and gets its own request-id guard; `deleteScheduler(scope, id)` (173-181) dispatches to `userSettingsStore.deleteUserSetting` / `projectSettingsStore.deleteProjectSetting` like `integrationsStore.deleteSetting`, then removes the row locally; `toggleScheduler` (160-171) merges per A3.
- Test: `src/store/__tests__/schedulers.fetchSchedulers.test.ts`, `schedulers.filterOptions.test.ts`; add `schedulers.delete.test.ts`.

**Interfaces:** Produces `fetchSchedulers(query & {scope})`, `fetchFilterOptions(scope?: IntegrationScope)`, `deleteScheduler(scope: IntegrationScope, id: string)`.

Test-first: yes -- (a) two overlapping fetches where the first resolves last leave the second's rows in state (AC11); (b) `deleteScheduler('project', id)` hits the project setting path, `'user'` the user path (AC7); (c) toggle response without `scope` keeps the old row's scope (AC12); (d) `scope` omitted from the request at `all`.

- [ ] Write failing tests, implement, run store tests.

## Task 3: Filters -- Scope radio, persisted filters, scope-aware options

**Files:**
- Modify: `src/utils/filters.ts` -- add `FILTER_ENTITY.SCHEDULERS` (enum 32-44) and its key schema including `scope` (near 99-103), mirroring INTEGRATIONS; do not alter existing entities.
- Modify: `src/pages/schedulers/SchedulerFilters.tsx` -- add `scope: ScopeFilterValue` to `SchedulerFilterValues` and a "Scope" `RadioGroup` (All/User/Project) copied from `IntegrationsFilters.tsx:104-115`, rendered only when the user `canUseProjectScope(user)` (AC3, AC4, D1, D2).
- Modify: `src/pages/schedulers/SchedulersPage.tsx` -- replace `useSearchParams`/local `schedulerType` state and the "Scheduler Type" `SelectButton` (73-79, 118-142, 338-349) with `useTableFilters({ filterKey: FILTER_ENTITY.SCHEDULERS, ... })` as in `IntegrationsList.tsx:127`; scope parsed with `parseScopeFilter(raw, canUseProjectScope(user))`; refetch `fetchFilterOptions(scope)` whenever scope changes (AC5); reuse `canUseProjectScope` for the Create menu check (line 145).
- Test: `src/pages/schedulers/__tests__/SchedulerFilters.test.tsx`, `src/utils/__tests__/filters.test.ts` (if present).

**Interfaces:** Consumes Task 2 store API. Produces persisted `scope` filter value consumed by Task 4.

Test-first: yes -- Scope radio absent for a plain member and present (default All) for admin/project admin; changing scope calls `fetchFilterOptions` with the new scope and clears no other filter; other Integrations filter tests unchanged.

- [ ] Write failing tests, implement, run filter tests.

## Task 4: List -- unified rows, Scope column, row-driven edit/delete, permission-gated actions; rework switch tests

**Files:**
- Modify: `src/pages/schedulers/SchedulersPage.tsx` -- add a Scope column (279-292) via shared `renderScopeCell` (AC1, AC2); Edit (191-206) routes to `/schedulers/project/edit` or `/schedulers/user/edit` from `row.scope` (AC6); Delete (171) calls `schedulersStore.deleteScheduler(row.scope, row.id)` (AC7); Edit/Delete items rendered only when `canManageSchedulerRow(row, user)` (AC8, D4); fetch passes persisted `scope` (AC3).
- Test (rework): `src/pages/schedulers/__tests__/SchedulersPage.integration.test.tsx` -- replace `accepts ownerType in fetchSchedulers query` (~93) and `describe('Scheduler Type switch')` (~128, tests at 129 and 151) with scope tests below.

**Interfaces:** Consumes Tasks 1-3.

Test-first: yes -- (a) no "Scheduler Type" switch rendered, mixed user/project rows shown with badges; (b) member sees no Scope filter and fetch is called with `scope: 'user'`; (c) admin: default All, selecting Project refetches with `scope: 'project'`; (d) edit on a project row navigates to the project edit route, user row to user route; (e) delete on a project row calls `deleteScheduler('project', id)`; (f) project row for a non-admin shows no Edit/Delete; (g) after toggle the row keeps its badge and actions.

- [ ] Rewrite the old switch tests as failing tests above, run to fail, implement, run `SchedulersPage.integration.test.tsx` and the other `pages/schedulers/__tests__` files (update fixtures to include `scope`).

## Task 5: Preserve scope and filters after create/edit save or cancel

**Files:**
- Modify: `src/pages/schedulers/NewUserSchedulerPage.tsx:39`, `NewProjectSchedulerPage.tsx:39` -- on success use the same `navigateBack(SCHEDULERS)` already used for cancel (line 47) instead of `router.push({ name: 'schedulers' })`, so the list re-mounts and restores scope/filters from `useTableFilters` storage (AC10, D3). Edit pages already `navigateBack` via `backRoute={SCHEDULERS}`; leave them and `EditSettingPageBase` untouched. Page number is not persisted (NG4).
- Test: `NewSchedulerPage.integration.test.tsx`, `EditSchedulerPage.integration.test.tsx`; `EditSettingPageBase.test.tsx` must stay green.

Test-first: yes -- after a successful create the app returns through `navigateBack` to the schedulers route (not `router.push`); a stored `scope: project` filter is still applied when the list mounts again, and the page resets to page 1.

- [ ] Write failing tests, change the two success handlers, run the scheduler page tests and `EditSettingPageBase.test.tsx`.

## Self-review notes

- Negative constraints honoured: NG1 (Task 1 only moves the Integrations cell, behaviour-identical, covered by its test); NG2 (Task 1 helper derives from existing rules, no rule change); NG3/NG5 (no run-history or backend files touched); NG4 (Task 5 asserts page resets); "do not change EditSettingPageBase" (no task edits it).
- `plan_notes`: no arch-review file present.
