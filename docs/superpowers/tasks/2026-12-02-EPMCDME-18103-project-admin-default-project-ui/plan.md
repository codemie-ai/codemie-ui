# Set project budget as default (Members tab) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A platform admin or project admin can set the current project as default for one member (row menu) or several (bulk menu) from the Members tab.

**Architecture:** New `projectsStore` method for `POST v1/projects/{name}/assignments/default` (rethrows, no toast). A shared helper holds the limit constant and toast texts. `ProjectDetailsPage` passes a new boolean `hasAssignedBudget`; the manager derives `canSetDefaultProject` and feeds only the two new menu items.

**Tech Stack:** React, TypeScript, Valtio, vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-02-EPMCDME-18103-project-admin-default-project-ui/spec.md`

Commit per task using `EPMCDME-18103: Capital sentence`. Run lint/tests per `.ai-run/guides/quality-gates.md`, one gate at a time.

## Global Constraints

- Label literal: "Set project budget as default" (row and bulk).
- Limit: 100 users per request; over 100 shows an error toast naming the limit and sends no request.
- `canSetDefaultProject = canManageProject && !isPersonal && !!hasAssignedBudget`; no `membershipLocked` condition (IDP keeps it visible).
- Do not touch `budgets`, `onBudgetsChanged`, `showBudgets`, `canManageBudgets`, "Override budgets", `userStore.setDefaultProject`, User Management.
- No confirmation modal, no project picker, no loading flag.

## Review Focus

- Exactly 100 selected: request is sent; 101: blocked (Task 2, 3).
- Server rejection (404/409): error toast with server message, selection kept (Task 3, 4).
- Platform admin without maintainer flag: gets new item but still no "Override budgets" and no budget column (Task 4).
- Maintainer-only and plain member: no item (Task 4).
- Budgets refresh to `[]`: item hides (Task 5).

### Task 1: Store method

**Files:** Modify `src/store/projects.ts` (next to `bulkAssignUsersToProject`, ~:430); Test `src/store/__tests__/projects.test.ts` (or the existing projects store test file).

**Interfaces:** Produces `projectsStore.bulkSetDefaultProject(projectName: string, userIds: string[]): Promise<{ project: string; updated: number }>`.

Test-first: yes — store test asserts `api.post` called with `v1/projects/${encodeURIComponent(name)}/assignments/default` and `{ user_ids }`, returns response body, and rethrows an API error without toasting.

- [ ] Write the failing tests (success with a name needing encoding; rejection rethrows).
- [ ] Implement following the sibling bulk methods (`loading`/`error` handling, rethrow, no toast); run the store test file.

### Task 2: Shared limit/toast helper

**Files:** Create `src/pages/settings/administration/components/projectsManagement/setDefaultProject.ts`; Test `.../__tests__/setDefaultProject.test.ts`.

**Interfaces:** Produces
- `export const MAX_DEFAULT_PROJECT_USERS = 100`
- `checkDefaultProjectLimit(count: number): boolean` — false and `toaster.error` naming the limit when `count > 100`, true otherwise.
- `notifyDefaultProjectSet(updated: number): void` — `toaster.success` with the count.
- `notifyDefaultProjectFailed(error: unknown): void` — `toaster.error` with `error.parsedError?.message` or a generic fallback.

Test-first: yes — tests: 100 returns true with no toast; 101 returns false and error toast mentions 100; success toast includes the count; failure uses server message, else generic.

- [ ] Write failing tests (mock `src/utils/toaster.ts`), implement, run.

### Task 3: Bulk bar item

**Files:** Modify `src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx` (`bulkActionItems` :132-173; props); Test `.../__tests__/ProjectMembersBulkActions.test.tsx` (reuse `renderBulkActions`, `openBulkActionsMenu`).

**Interfaces:** Consumes Tasks 1-2. Adds prop `canSetDefaultProject?: boolean`; item "Set project budget as default" added by conditional spread when true, independent of `membershipLocked`. Handler: `checkDefaultProjectLimit(selectedUsers.length)`, then `projectsStore.bulkSetDefaultProject(project.name, ids)`; success: `notifyDefaultProjectSet(updated)` then `closePopup(true)`; failure: `notifyDefaultProjectFailed`, selection kept (no `closePopup`).

Test-first: yes — tests: item absent without the prop; present with it, including with `membershipLocked`; click calls the store with current project and selected ids, toasts count, clears selection; rejection toasts server message and does not clear; 101 selected sends no request; 100 sends.

`canSetDefaultProject` is optional and defaults to false, so existing renders and tests stay unchanged.

- [ ] Write failing tests, implement, run the three existing bulk-bar suites to confirm no regressions.
- [ ] Re-run and report each result: `src/pages/settings/administration/projectsManagement/__tests__/ProjectMembersViewAnalytics.integration.test.tsx`, `src/pages/settings/administration/components/projectsManagement/__tests__/ProjectMembersBulkActions.membershipLock.test.tsx`, `src/pages/settings/administration/projectsManagement/__tests__/ProjectMembersManager.idpLock.integration.test.tsx` (targeted run, not a whole-suite gate).

### Task 4: Row menu item and manager flag

**Files:** Modify `src/pages/settings/administration/ProjectMembersManager.tsx` (new prop `hasAssignedBudget?: boolean`; derive `canSetDefaultProject` near :401-408; item in `actions` column :942-1005 with `hidden: !canSetDefaultProject`, add to deps :1007-1028; pass `canSetDefaultProject` to `ProjectMembersBulkActions` at :1079); Test the manager suites in `projectsManagement/__tests__/` (BudgetPermissions and an idpLock integration file as templates).

**Interfaces:** Consumes Tasks 1-3. Row handler sends `[user.id]` via `bulkSetDefaultProject`, toasts with `notifyDefaultProjectSet` / `notifyDefaultProjectFailed`; no selection change.

Test-first: yes — per-role tests (platform admin, platform admin without maintainer flag, maintainer only, project admin, plain member): item visible only for platform admin/project admin with `hasAssignedBudget` true on a non-personal project; hidden when false or personal; still visible with IDP on; click success toast and error toast. Per-role regression assertions: other menu items, "Override budgets" and budget column identical to before (platform admin without maintainer: none of the budget ones).

`hasAssignedBudget` is an optional prop defaulting to false, so existing renders and tests stay unchanged. Do not add a divider to the row menu; the existing separator-absent assertions must keep passing.

- [ ] Write failing tests, implement, run manager suites listed in the analysis (BudgetPermissions, Details.integration, idpLock, ViewAnalytics, Deactivated).
- [ ] Re-run and report each result: `src/pages/settings/administration/projectsManagement/__tests__/ProjectMembersViewAnalytics.integration.test.tsx`, `src/pages/settings/administration/components/projectsManagement/__tests__/ProjectMembersBulkActions.membershipLock.test.tsx`, `src/pages/settings/administration/projectsManagement/__tests__/ProjectMembersManager.idpLock.integration.test.tsx` (targeted run, not a whole-suite gate).

### Task 5: Page passes `hasAssignedBudget`

**Files:** Modify `src/pages/settings/administration/ProjectDetailsPage.tsx` (manager element ~:279-283): add `hasAssignedBudget={budgets.length > 0}`; leave `budgets` and `onBudgetsChanged` expressions untouched. Test the page's existing test file (or add `ProjectDetailsPage.hasAssignedBudget.test.tsx`).

Test-first: yes — page test with mocked `listProjectBudgets`: prop false before the fetch resolves, true after a non-empty list with no intermediate true-to-false change, false after a refresh returning `[]`; `budgets` prop still `undefined` for a platform admin who is neither maintainer nor project admin.

- [ ] Write failing test, implement, run the page tests.

## Notes

- Double-click idempotence against the real backend is a Stage 7 check, not a task.
- Negative-constraint pass: no confirmation modal / picker (Tasks 3-4 call directly); store does not toast (Task 1, component toasts in Tasks 3-4); `userStore.setDefaultProject`, `budgets`, `onBudgetsChanged` untouched (Task 4-5); no BE change; no loading flag (Task 5 uses the `[]` initial value).
