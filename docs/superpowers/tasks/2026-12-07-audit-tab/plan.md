# Project Audit Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Replace the project History button/modal with a dedicated Audit tab (EPMCDME-17817).

**Architecture:** Port UX handoff commit a43a9501d8 onto the current branch, then fix it: maintainer access, service-key ignore-list, opt-in total count, stale-response guard, newest-first default, modal removal.

**Tech Stack:** React, TypeScript, Valtio, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-07-audit-tab/spec.md` (analysis: `technical-analysis.md` in the same dir)

**Process:** Work on the current branch EPMCDME-17817_audit-tab; no new branches or worktrees; no push. Commit per task using the repository's existing convention, subject `EPMCDME-17817: Short Description`. Never stage `.codemie/codemie-cli.config.json`, the 17994 `actual-complexity.json`, `DEVELOPER_HANDOFF.md` or any `*.local` file. Stage files explicitly (no `git add -A`). Run gates one at a time.

## Global Constraints

- Audit tab condition (one expression, one place): `!isPersonalProject && !!project.project_instance_id && (isAdmin || isMaintainer || isProjectAdmin)`. Auditor excluded.
- Columns: When | Who | Area | Subject | Action | Values. Filters: Area, Action, Who, From, To (no Domain).
- Request params: `category, event_type, actor_id, from, to, sort_dir, limit, offset`.
- Field changes only from `updated_fields` + `previous_<f>`/`new_<f>`; missing value renders "Unavailable"; never invented.
- `correlation_id`, `currency` ignored in Audit output via one exported constant; shared `getEventAttributeRows` and `getBudgetDifference` unchanged.
- No store or backend changes. Out of scope: 17523 grouping, member drill-down, new event types, currency display.

## Review Focus

- Out-of-order filter responses: the older, slower one must not overwrite the newer (Task 4).
- `Table` consumers passing `pagination.totalCount` for lazy select-all must not gain "of N items" (Task 2).
- Event with no `updated_fields`, or a value only on one side: no crash, "Unavailable" (Task 3).
- Direct URL to `/audit` without permission shows "You do not have access to this section." (Task 1).
- Unknown event types or categories from metadata still render a row (Task 4).

---

### Task 1: Port handoff and wire the Audit tab with permissions

**Files:**
- Modify (via `git cherry-pick -n a43a9501d8`): `ProjectDetailsPage.tsx`, `router.tsx`, `src/constants/routes.ts`, `src/utils/activityEventPresentation.tsx` (resolve conflicts keeping both sides), plus `Pagination.tsx`, `Table.tsx`, `ProjectDetailsNavigation.tsx`, `ProjectAuditSection.tsx`, `tailwind.config.ts`, `ProjectDetailsPage.test.tsx`
- Test: `src/pages/settings/administration/__tests__/ProjectDetailsPage.test.tsx`

**Interfaces:**
- Produces: Audit tab and route (`/settings/administration/projects/:projectName/audit`), `ProjectAuditSection` (props as in handoff), `getEventChangeRows(event)`, `getAdditionalAttributeRows(event)`.

- [ ] **Step 1:** Run `git cherry-pick -n a43a9501d8`. Resolve the conflicts in the four files, keeping both sides. Then run `git restore --staged DEVELOPER_HANDOFF.md` and delete that file from the working tree. Confirm `git status` stages no excluded file.
- [ ] **Step 2:** Rewrite the History suite in `ProjectDetailsPage.test.tsx` (~702-755). Tests: the Audit tab is shown for admin, maintainer and project admin; hidden for auditor, plain user and personal projects; no History button exists; a direct `/audit` route without permission shows "You do not have access to this section.". Run it. Expect the maintainer case to FAIL, because the handoff dropped maintainer.
- [ ] **Step 3:** Put the Global Constraints condition in one place in `ProjectDetailsPage.tsx` (feeding `getVisibleTabs`). Remove the `ProjectActivityHistoryModal` import and `isHistoryOpen` state. Run the suite and expect a pass.
- [ ] **Step 4:** Commit: "EPMCDME-17817: Port Audit tab from UX handoff".

Test-first: yes — maintainer sees the Audit tab (fails on the handoff, which gates on admin/project admin only).

### Task 2: Opt-in total count in Pagination and Table

**Files:**
- Modify: `src/components/Pagination/Pagination.tsx`, `src/components/Table/Table.tsx:324-331`
- Test: `Pagination/__tests__/Pagination.test.tsx`, `Table/__tests__/Table.test.tsx`

**Interfaces:**
- Produces: `Pagination` prop `totalCount?: number`, rendering "of N items" only when it is provided. `Table` prop `showTotalCount?: boolean` (default false). When true, `pagination.totalCount` is forwarded to `Pagination`.

- [ ] **Step 1:** Write failing tests. (a) `Pagination` shows "of 120 items" with `totalCount=120` and nothing without it. (b) `Table` with `pagination.totalCount` and no `showTotalCount` shows no "of N items", and lazy select-all still works. (c) `Table` with `showTotalCount` shows "of N items". Expect (a) and (c) to FAIL.
- [ ] **Step 2:** Make `Pagination` render the text only when `totalCount` is defined. In `Table`, forward `totalCount` only when `showTotalCount` is true. Leave `isLazyMode` (`Table.tsx:289`) untouched. Run the Pagination and Table suites.
- [ ] **Step 3:** Commit: "EPMCDME-17817: Make pagination total count opt-in".

Test-first: yes — Table with `pagination.totalCount` and no `showTotalCount` renders no "of N items"; with `showTotalCount` it does.

### Task 3: Presentation helpers (change rows, ignore-list, event-type map)

**Files:**
- Modify: `src/utils/activityEventPresentation.tsx` (new exports only)
- Test: `src/utils/__tests__/activityEventPresentation.test.tsx`

**Interfaces:**
- Produces: `export const SERVICE_ATTRIBUTE_KEYS = ['correlation_id', 'currency']`. A narrow type for `updated_fields`. `getEventChangeRows(event)`, reading only `updated_fields` + `previous_<f>`/`new_<f>`. `getAdditionalAttributeRows(event)`, excluding `SERVICE_ATTRIBUTE_KEYS` and the consumed change keys. One event-type map from which the Area and Action filter options and the Action badges derive.

- [ ] **Step 1:** Write failing tests for `getEventChangeRows`: multiple fields; missing previous; missing new; no `updated_fields` returns []; `correlation_id`/`currency` never appear. Tests for `getAdditionalAttributeRows`: service keys excluded. A test that the existing `getEventAttributeRows` still returns them (ActivityEventsPage unchanged).
- [ ] **Step 2:** Adjust the handoff helpers to satisfy the tests. Missing values become "Unavailable". Run the whole presentation test file; the existing tests must pass unchanged.
- [ ] **Step 3:** Commit: "EPMCDME-17817: Harden audit change presentation".

Test-first: yes — `getEventChangeRows` on an event with `correlation_id`/`currency` and a one-sided previous/new value.

### Task 4: ProjectAuditSection behavior and tests

**Files:**
- Modify: `projectsManagement/ProjectAuditSection.tsx`
- Create: `projectsManagement/__tests__/ProjectAuditSection.test.tsx`

**Interfaces:**
- Consumes: `showTotalCount` (Task 2), the helpers (Task 3), `createProjectActivityEventsStore`.

- [ ] **Step 1:** Write failing tests:
  - States: loading; error with Retry; recording disabled; empty without filters; empty with filters and Clear filters.
  - Rows: six columns; one row per event; the Action badge shows the change count; Values shows "+N more" / "Show less"; "Unavailable" for missing values.
  - Params: each filter sends its param (`category, event_type, actor_id, from, to`) and resets offset to 0; the sort toggle flips `sort_dir`; page and per-page change `offset` and `limit`.
  - **AC11:** the first request has `sort_dir=desc`; filter reset returns to `desc`; rows render in the order returned (newest first).
  - Pagination: "of N items" is shown.
  - Out-of-order: two overlapping filter requests where the first resolves last; the table shows the newer result.
- [ ] **Step 2:** Run it and note which tests fail. Fix `ProjectAuditSection`: default `sortDir='desc'` including on reset; `Pass showTotalCount`; a request-id guard in the section if the stale test fails (the store stays unchanged); Values via `getEventChangeRows`; additional attributes via `getAdditionalAttributeRows`.
- [ ] **Step 3:** Try removing `forceRerender` and the `'|'`-joined event-type values. Keep the change only if all section tests pass. Otherwise leave them in place and record why in `decisions.jsonl`.
- [ ] **Step 4:** Commit: "EPMCDME-17817: Cover audit section states and stale responses".

Test-first: yes — initial request has `sort_dir=desc` and a stale slower response does not overwrite a newer one.

### Task 5: Remove the unused history modal

**Files:**
- Delete: `projectsManagement/components/ProjectActivityHistoryModal.tsx`, `components/__tests__/ProjectActivityHistoryModal.test.tsx`

- [ ] **Step 1:** Run `Grep ProjectActivityHistoryModal` across the repo (`src`, docs). Expect only the two files themselves. If any other importer is found, stop and keep the file.
- [ ] **Step 2:** Delete both files and run `npm run typecheck` (it must be clean). Commit: "EPMCDME-17817: Remove unused project history modal".

Test-first: no — pure deletion, verified by the typecheck and a clean grep.

---

## Final gates (Stage 7, not implementation tasks)

Run each separately and report each result:
- `npm run typecheck`
- `npm run lint`
- `npm run build`
- Focused Vitest suites: ProjectDetailsPage, ProjectAuditSection, activityEventPresentation, Pagination, Table, ActivityEventsPage.
- `npm run test-harness` (`uvx codemie-test-harness run sanity-ui -n 8`) is configured in package.json; run it if the environment allows.
- Browser verification of the Audit tab.

## MR notes

- Deviation from the handoff: `showTotalCount` is opt-in. The handoff forwarded `totalCount` unconditionally. Here only the Audit section sets it, so `Table` consumers that pass `pagination.totalCount` for lazy select-all keep their current pager.
- Pending confirmation: the six-column design versus the Jira column list, and maintainer access to the tab.
- `DEVELOPER_HANDOFF.md` is not committed; the modal is removed because grep found no other importer.

## Acceptance coverage

AC1: Task 1. AC2-AC3: Tasks 3 and 4. AC4: Task 3. AC5: Task 4. AC6: Task 2. AC7: Task 4. AC8: Task 3 (existing tests unchanged). AC9: Tasks 1-4. AC10: Final gates. AC11: Task 4.

Negative-constraints pass:
- No Domain filter: Task 4 (filters are Area, Action, Who, From, To).
- No store change: Task 4 puts the stale guard in the section.
- No change to other tables' pagers: Task 2.
- `ActivityEventsPage` unchanged: Task 3 (new exports only).
- No commit of excluded files: Process line.
- No invented values: Tasks 3 and 4.
- No push or MR: Process line.
