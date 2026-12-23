# Cohorts Management Admin UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin area "Cohorts management" (list, New cohort, details with Overview/Members/Models) against the `/v1/admin` cohort API (EPMCDME-19241).

**Architecture:** One Valtio store `src/store/cohorts.ts` is the only API client. Pages live in `src/pages/settings/administration/cohortsManagement/` (`components/`, `hooks/`, `__tests__/`). Selection and status watching are new hooks in that module; shared components (`ModelConfigurationTable`, `MultiSelect`, `Table`, `TableLoadErrorBanner`, `ConfirmationModal`, `Popup`) are reused unchanged.

**Tech Stack:** React, TypeScript, Valtio, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-18-epmcdme-19242/spec.md` (API contract: `technical-analysis.md` §8).

Commit per task using the repository's existing convention. Run a task's tests with `npx vitest run <test path>`.

## Global Constraints

- Flag `features:cohortsEnabled` gates the sidebar child and every cohort route (`FeatureGuard`). No in-page role check; backend 403 renders as the page error state.
- Personal data (names, emails, Enrichment attributes) is never logged or persisted. Only the list page's type and attribute filters persist; all searches and create-page filters live in component state.
- Every new source file carries the Apache licence header.
- Not changed: `useTableSelection`, `ModelConfigurationTable`, `Select`, `MultiSelect`, `appInfoStore.getLLMModels`.
- Load errors show `TableLoadErrorBanner` with Retry; those loads and status polls pass `skipErrorHandling: true`. Save/delete/create failures show the backend message.

## Review Focus

1. Search typed after "Select all N" — select-all clears, hand-ticked users stay (Task 3).
2. Hand-ticked user who also matches the select-all filters — counted once; untick lowers count by exactly one (Task 3).
3. Fast filter changes — an older `enrichment-users` response must not overwrite the newer total/N (Task 2).
4. Watched Creating cohort deleted elsewhere — 404 drops it; no endless toasts (Task 4).
5. Save after a stored model is hidden from the checklist — hidden name kept in the PUT body (Task 7).

## Negative constraints

No sample-data mode (T2) · no announcements outside Cohorts pages, none stored (T4) · no UI selection cap (T9) · shared components unchanged (all Files blocks) · orphans Clear-only (T8) · no select-all over a search or with no attribute filter (T3, T9) · no member edit, rename, or predefined delete (T6, T10) · no role check beyond today's admin area (T1) · no `appInfoStore.getLLMModels` (T2) · Job title group not on the create page (T9).

---

### Task 1: Flag, constants and sidebar entry

**Files:**
- Modify: `src/constants/featureFlags.ts` (add `COHORTS: 'features:cohortsEnabled'`)
- Modify: `src/utils/featureFlags.ts` (add `isCohortsEnabled()` beside `isCostCentersEnabled` :62)
- Modify: `src/constants/routes.ts` (ids `COHORTS_MANAGEMENT`, `COHORTS_MANAGEMENT_CREATE`, `COHORTS_MANAGEMENT_OVERVIEW`, `COHORTS_MANAGEMENT_MEMBERS`, `COHORTS_MANAGEMENT_MODELS`)
- Modify: `src/constants/pageTitles.ts` (a title per id)
- Modify: `src/constants/index.ts` (`SettingsTab.COHORTS_MANAGEMENT = 'cohorts_management'`)
- Modify: `src/utils/filters.ts:32-45,98-104` (`FILTER_ENTITY.COHORTS = 'cohorts'`; `ENTITY_FILTER_KEYS` entry `multiple: ['type','country','job_title','primary_skill','job_title_group']`, no `search`)
- Modify: `src/pages/settings/tabs.tsx` (a `cohortsTab` built like `costCentersTab` :82-91, spread into the admin branch only)
- Test: `src/pages/settings/__tests__/tabs.admin.test.tsx`, `tabs.test.tsx`, `tabs.auditor.test.tsx`, `tabs.customerConfiguration.test.tsx`, `tabs.codeminions.test.tsx`

Test-first: yes — `tabs.admin.test.tsx` "shows Cohorts management under administration only when isCohortsEnabled" fails because the child is absent.

- [ ] Add `isCohortsEnabled: () => false` to all six featureFlags mock factories (tabs.test.tsx:22, tabs.admin:20, tabs.auditor:18,84,133, tabs.customerConfiguration:18, tabs.codeminions:25); in tabs.admin add a case with it `true` asserting the child name "Cohorts management", its sorted position, and absence when `false` and for the auditor branch. Run; expect FAIL.
- [ ] Implement the constants and the tab child; run the five test files; expect PASS.

### Task 2: Cohorts store

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/cohortAttributes.ts`
- Create: `src/store/cohorts.ts`
- Test: `src/store/__tests__/cohorts.test.ts`

**Interfaces — Produces:**
```ts
export type CohortAttribute = 'country' | 'job_title' | 'primary_skill' | 'job_title_group'
export const COHORT_ATTRIBUTES: { key: CohortAttribute; label: string; onCreatePage: boolean }[]
export type CohortFilters = Partial<Record<CohortAttribute, string[]>>
export type CohortStatus = 'Creating' | 'Ready' | 'Failed'
// Cohort, EnrichmentUser, OrphanedAssignment, Paged<T> mirror analysis §8
cohortsStore: {
  list, listTotal, orphaned, listError, users, usersTotal, usersError,
  members, membersTotal, membersError, catalog, catalogError,
  creatingIds: Set<string>, lastStatus: Record<string, CohortStatus>,
  loadCohorts(params), loadEnrichmentUsers(params), loadMembers(id, params),
  getEnrichmentValues(attribute, q): Promise<string[]>, getCohort(id), getCohortStatus(id),
  createCohort(body: {name; filters: CohortFilters; exceptions: string[]; chosen_ids: string[]}),
  deleteCohort(id), setCohortModels(id, models: string[]), clearCohortModels(id), loadModelCatalog()
}
```

Test-first: yes — store tests fail on missing module: list load seeds `creatingIds` from rows with status Creating; `createCohort` adds the 202 id; a stale `loadEnrichmentUsers` response resolving after a newer one is ignored; loads set `*Error` and pass `skipErrorHandling: true`; `loadModelCatalog` sets `catalogError` on failure; array params serialize as repeated keys.

- [ ] Write the tests mocking `@/utils/api`; run; expect FAIL.
- [ ] Implement with `@/utils/api`, a per-load request sequence counter, `loadModelCatalog` calling the same LLM models endpoint `appInfoStore.getLLMModels` uses (`store/appInfo.ts:499`) but rethrowing/recording errors. Allowed models are model ids only (spec assumption). Run; expect PASS.

### Task 3: `useCohortSelection` hook

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/hooks/useCohortSelection.ts`
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/useCohortSelection.test.ts`

**Interfaces — Produces:** `useCohortSelection({ filters: CohortFilters; search: string; total: number })` returning `{ count, isSelected(user), toggle(user), togglePage(users), canSelectAll, selectAll(), isAllSelected, buildRequest(): {filters, exceptions, chosen_ids} }`. State: select-all scope `{filters, n}`, `exceptions: Set<email>`, `chosen: Map<email, EnrichmentUser>`.

Test-first: yes — failing tests: `canSelectAll` false with no Country/Job title/Primary skill filter or non-empty search; count = N - |exceptions| + |chosen not matching scope| (chosen user matching scope counted once); unticking a scope-matching row adds an exception (count -1), unticking another removes it from chosen (count -1); filter or search change clears select-all, keeps chosen; `togglePage` ticks current page only; `buildRequest` emits scope filters (or `{}`), exceptions and chosen ids, never a full user list. Matching = OR within an attribute, AND across.

- [ ] Write the tests with `renderHook`; run; expect FAIL.
- [ ] Implement; run; expect PASS.

### Task 4: Status watch hook

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/hooks/useCohortStatusWatch.ts`
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/useCohortStatusWatch.test.tsx`

**Interfaces — Consumes:** `cohortsStore.creatingIds`, `lastStatus`, `getCohortStatus`. **Produces:** `useCohortStatusWatch(onSettled?: () => void): void`.

Test-first: yes — fails: on Creating→Ready a `toaster.success` fires once and `onSettled` runs; Creating→Failed fires `toaster.error` with the reason; a 404 drops the id with no toast; with an empty set no request is made.

- [ ] Write the tests with fake timers; run; expect FAIL.
- [ ] Implement with `usePolling({ fetchFn, enabled: creatingIds.size > 0, pauseWhenHidden: true })`; transitions are judged against `lastStatus` in the store so remounts neither lose nor repeat a toast. Run; expect PASS.

### Task 5: Attribute filter and enrichment user columns

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/components/AttributeFilterSelect.tsx`
- Create: `src/pages/settings/administration/cohortsManagement/components/enrichmentUserColumns.ts`
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/AttributeFilterSelect.test.tsx`

**Interfaces — Produces:** `<AttributeFilterSelect attribute value onChange />` (multi-value, searchable); `enrichmentUserColumns` — `DefinitionTypes` columns name, email, country, job title, primary skill, job title group, shared by create table and Members.

Test-first: yes — fails: typing in the search calls `getEnrichmentValues(attribute, q)` once after 500 ms; an earlier slower response does not replace the latest options.

- [ ] Write the test; run; expect FAIL.
- [ ] Implement over `MultiSelect` with `serverSideFilter` + `onFilter`, debounced via `useDebouncedApply`. Run; expect PASS.

### Task 6: Cohorts list page and route

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/CohortsManagementPage.tsx`
- Create: `src/pages/settings/administration/cohortsManagement/hooks/useCohortsFilters.ts`
- Create: `src/pages/settings/administration/cohortsManagement/components/CohortStatusCell.tsx`
- Modify: `src/router.tsx` (route `/settings/administration/cohorts` beside cost centers :682-697, wrapped in `FeatureGuard`)
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/CohortsManagementPage.test.tsx`

Test-first: yes — fails: rows render name link, type, the four attributes (common value or "Mixed"), members badge, models or "No restriction"; Creating row shows "Creating", pending attributes and count, View and Assign models disabled; Failed row shows "Failed" + reason, blank count, no Assign models, View disabled; actions menu has Delete cohort (with confirmation) only for custom rows, including Creating/Failed; empty state offers New cohort; type filter switches Predefined/Custom/both; a 403/500 shows the banner and Retry reloads; filters persist under `FILTER_ENTITY.COHORTS`.

- [ ] Write the tests; run; expect FAIL.
- [ ] Implement following `ProjectsManagementFull.tsx` (`SettingsLayout`, `Table`, `NavigationMore`, pagination); call `useCohortStatusWatch(() => loadCohorts(current))`. Assign models opens the Task 7 popup (stub the trigger here, wire in Task 7). Run; expect PASS.

### Task 7: Assign models popup

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/cohortModels.ts`
- Create: `src/pages/settings/administration/cohortsManagement/components/AssignCohortModelsPopup.tsx`
- Modify: `src/pages/settings/administration/cohortsManagement/CohortsManagementPage.tsx` (open the popup)
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/AssignCohortModelsPopup.test.tsx`

**Interfaces — Produces:** `getCohortChecklist(catalog)` = `getChecklistModels(catalog)`; `toSavedModels(selected: string[], stored: string[], catalog): string[]` = selected ∪ (stored ∩ `getHiddenModelNames(catalog)`), each once.

Test-first: yes — fails: popup pre-fills the cohort's models; Save disabled with none selected; a hidden stored model stays in the PUT body; a failed save keeps the previous models and shows the backend message; a catalog load failure shows the banner with Retry.

- [ ] Write the tests; run; expect FAIL.
- [ ] Implement modelled on `ProjectMemberModelOverrideModal.tsx`, using `ModelConfigurationTable` unchanged. Run; expect PASS.

### Task 8: Orphaned assignment notice

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/components/OrphanedAssignmentsNotice.tsx`
- Modify: `src/pages/settings/administration/cohortsManagement/CohortsManagementPage.tsx` (render above the table when `orphaned.length`)
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/OrphanedAssignmentsNotice.test.tsx`

Test-first: yes — fails: each orphan's attribute value and models are named; Clear opens a confirmation, confirming calls `clearCohortModels(orphan.id)` then reloads the list; cancel calls nothing.

- [ ] Write the test; run; expect FAIL.
- [ ] Implement; run; expect PASS.

### Task 9: New cohort page and route

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/CreateCohortPage.tsx`
- Modify: `src/router.tsx` (route `/settings/administration/cohorts/new`, `FeatureGuard`)
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/CreateCohortPage.test.tsx`

Test-first: yes — fails: name field and users table paged 25/50/100 with total and loading state; Country/Job title/Primary skill filters only (no Job title group); Clear All only while a filter is set; "N selected" persists across pages; "Select all N users" hidden with a search or no attribute filter; Create disabled without name or users; POST body has filters/exceptions/chosen_ids; backend rejection (duplicate, over limit) shown on the page; success toasts and navigates to the list.

- [ ] Write the tests; run; expect FAIL.
- [ ] Implement with Task 3/5 pieces, search debounced via `useDebouncedApply`, all state local (no `FILTER_ENTITY`); call `useCohortStatusWatch()`. Run; expect PASS.

### Task 10: Details shell and Overview

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/CohortDetailsNavigation.tsx`
- Create: `src/pages/settings/administration/cohortsManagement/CohortOverviewPage.tsx`
- Modify: `src/router.tsx` (`/settings/administration/cohorts/:cohortId` overview, `/members`, `/models`, each `FeatureGuard`)
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/CohortOverviewPage.test.tsx`

Test-first: yes — fails: tablist Overview/Members/Models routes by id like `ProjectDetailsNavigation.tsx:36-55`; Overview shows type, attributes, member count, the rules text (platform → cohort → project; intersection across cohorts), a worked example; predefined says members follow Enrichment automatically; load error shows banner + Retry.

- [ ] Write the tests; run; expect FAIL.
- [ ] Implement; call `useCohortStatusWatch()`. Run; expect PASS.

### Task 11: Members tab

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/CohortMembersPage.tsx`
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/CohortMembersPage.test.tsx`

Test-first: yes — fails: read-only table with `enrichmentUserColumns`, pagination with total, search re-queries `loadMembers`, no row actions or checkboxes, error banner + Retry.

- [ ] Write the tests; run; expect FAIL.
- [ ] Implement; search in component state only. Run; expect PASS.

### Task 12: Models tab

**Files:**
- Create: `src/pages/settings/administration/cohortsManagement/CohortModelsPage.tsx`
- Test: `src/pages/settings/administration/cohortsManagement/__tests__/CohortModelsPage.test.tsx`

Test-first: yes — fails: shows models or "No restriction"; Edit enables the table; Save with none selected blocked; Save sends `toSavedModels(...)`; Clear calls `clearCohortModels` and shows "No restriction"; save failure keeps previous and shows the message.

- [ ] Write the tests; run; expect FAIL.
- [ ] Implement with Task 7 helpers and `ModelConfigurationTable`, modelled on `ProjectModelsSection.tsx`. Run; expect PASS.
