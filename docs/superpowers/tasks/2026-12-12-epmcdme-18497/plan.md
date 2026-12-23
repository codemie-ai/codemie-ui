# EPMCDME-18497 Add several users to a project from one dialog: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The Project Members "Add User to Project" dialog selects several users as chips, one role, and adds them in one bulk call with one success or failure message.

**Architecture:** `AddUserModal` becomes a chip `MultiSelect` picker backed by a small shared hook. A new silent store method returns the parsed bulk response. Pure message helpers live beside `getErrorMessage`. `ProjectMembersManager` loads member ids on open (shared paging loop), passes them down, and owns toasts, close and reload.

**Tech Stack:** React, TypeScript, Valtio (`userStore`), shared `MultiSelect`, `useDebouncedApply`, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-12-epmcdme-18497/spec.md` (research: `technical-analysis.md` in the same folder).

## Global Constraints

- Repo codemie-ui only; no backend change (NG3). `bulkAssignToProject`, `AssignToProjectPopup`, `assignUserToProject` and their tests stay unchanged (NG5). AR-1 shared core is NOT in scope. `SharePopup` and the other search copies untouched.
- Search: 2-character minimum, 300 ms debounce, request `min(10 + memberCount, 100)` results.
- Success message rules are exactly the spec's: one toast, count of `results` with `action == "assigned"`, updated-role count appended, "M members' roles updated" when none new, "Users added" when `results` is missing or empty.
- Contract: modal `onSubmit` returns a promise that REJECTS on failure; the modal resets only after a resolved submit or on close.
- Commits per task using the repository's existing convention (`.ai-run/guides/standards/git-workflow.md`): ticket key `EPMCDME-18497` required, branch `EPMCDME-18497_bulk-add-project-users`. Stage files explicitly; never stage `.codemie/codemie-cli.config.json`; leave `docs/superpowers/tasks/2026-11-19-epmcdme-17516-*` alone. No push, MR or Jira.
- Tests: the user has explicitly requested test work, limited to the touched files (Task 8, Task 9). Do NOT run `test-harness` or any whole-suite command; the user runs sanity-ui themselves. Verify test edits by reading them against the new component contract. Follow the guides (`patterns/modal-patterns.md`, `components/component-patterns.md`, `patterns/state-management.md`, `testing/testing-patterns.md`).

## Review Focus

- Backend `details` is an object without an array `failures`: show `parsedError.message`, never `[object Object]` (pinned in Task 9).
- `results` missing/empty or all `updated`: generic "Users added" / "M members' roles updated", never "0 users added" (Task 9).
- Member-id load fails or lands after close: dialog still works; a late load must not set state for a closed dialog (Task 6).
- Filtered suggestion list empty after a full page: show "Refine your search" hint, not an empty list (Tasks 4, 8).
- Failure with `label: null`: fall back to the chip label, else the id (Task 9).

## Verified references (checked against the source on 2026-12-12; corrections to the analysis)

- `ProjectMembersManager.tsx` lives at `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx` (not `components/`). Verified lines: imports `:53-56`, `membershipLocked` `:354`, `showAddUserModal` `:364`, `per_page: 10` initial `:369`, `canManageProject` `:420`, `getBaseUserFilters` `:480-488`, `fetchAllMatchingUsers` `:490-505`, `reloadUsers` `:688`, `handleAddUserSubmit` `:767-786`, button `:1084`, `<AddUserModal>` `:1222-1225`.
- `fetchAllMatchingUsers` pages are **0-indexed** (`page: 0` first, `Promise.all` for the rest). Its rest-page fetch is parallel, not a loop. The extracted helper keeps that behavior and adds a page-count ceiling.
- `AddUserModal.tsx` is at `src/pages/settings/administration/components/AddUserModal.tsx`: props `:27-36`, constants `:38-40`, `runSearch` `:81-97`, `handleFormSubmit` `:132-140`, Popup `:148-159` (uses Popup's default footer via `submitText`/`cancelText`; `Popup` also has `footerContent`), MultiSelect `:165-179`, role `Select` `:181-193`. Sole consumer is `ProjectMembersManager`.
- `src/store/user.ts`: `searchUsers` `:285` (default perPage 10; per_page passed as query param), `assignUserToProject(projectName, userId, role)` `:304`, `getUsers` `:441`, `bulkAssignToProject(userIds, projectName, role, setAsDefault)` `:672-704` (decl `:116-121`; role typed `string`), `bulkUpdateUsersProjectRole` `:650`.
- Tests: only `src/pages/settings/administration/components/__tests__/AddUserModal.test.tsx` exercises the add dialog (mocks `MultiSelect`, `Popup`, `@/store/user` with only `searchUsers`). No `ProjectMembers*` test references the add dialog (`ProjectMembersManager.idpLock.integration.test.tsx` has no add-dialog hits), so no other test needs updating.
- Hooks: `src/hooks/useDebounceApply.ts` (export `useDebouncedApply`). `getErrorMessage` is `src/pages/integrations/utils/getErrorMessage.ts`.
- Still unverified (backend/outside repo): `searchUsers` per_page cap of 100, `{failures}` payload (18496), `results[].action` values (spec says confirmed in backend source), initial page size of 10 is confirmed at `:369`.

## Tasks

### Task 1: Re-check references before any code

**Files:** `plan.md` only (this file).

- [ ] **Step 1:** Open each file in "Verified references" and confirm the line numbers and names still match the working tree (the branch may have moved since 2026-12-12). Also open `src/components/form/MultiSelect/MultiSelect.tsx` and `src/components/sharing/SharePopup.tsx:158-182,257-274` and confirm the props the plan relies on (`display="chip"`, `serverSideFilter`, `selectedItemTemplate`, `onFilter`, `loading`, `reconcileSelectedUsers`).
- [ ] **Step 2:** Where anything differs, edit the "Verified references" section and the affected task text in `plan.md` before starting Task 2. If nothing differs, record "re-checked, no change" at the end of that section. No commit for this task.

Test-first: no — documentation re-check, no code or tests.

### Task 2: Message helpers

**Files:** Create `src/pages/integrations/utils/bulkAssignMessages.ts` (beside `getErrorMessage.ts`).

**Interfaces:**
- Produces: `type BulkAssignmentResponse = { message: string; project_name: string; total: number; results: { user_id: string; action: 'assigned' | 'updated' | string; is_default?: boolean }[] }`, `buildAddedMessage(results?: { action?: string }[]): string`, `formatBulkAssignFailure(parsedError: unknown, labelById: Record<string, string>, fallback = 'Failed to add users'): string`.

- [ ] **Step 1: `buildAddedMessage`.** N = entries with `action === 'assigned'`, M = `'updated'`. N>0: "N users added" ("1 user added"), plus ", M roles updated" ("1 role updated") when M>0. N=0 and M>0: "M members' roles updated". Missing/empty results: "Users added". Never read `message` or `total`.
- [ ] **Step 2: `formatBulkAssignFailure`.** Read `parsedError.details`. (1) object with array `failures`: header "Could not add users", one `<br>`, then each entry as `<label> (<reason text>)` joined with ", ", in given order, no cap; null label falls back to `labelById[user_id]`, else `user_id`; reasons `not_found` "user not found", `deactivated` "user deactivated", others shown raw. (2) string `details`: that string. (3) anything else (including an object without array `failures`): `parsedError.message`, else `fallback`. Exactly one `<br>` (toaster keeps header plus one segment, `toaster.ts:82-84`).
- [ ] **Step 3: Commit** (EPMCDME-18497 convention).

Test-first: no — implementation first; tests for this file are Task 9.

### Task 3: Silent bulk store method

**Files:** Modify `src/store/user.ts` (interface near `:116-121`, implementation after `bulkAssignToProject` at `:704`).

**Interfaces:**
- Consumes: `BulkAssignmentResponse` (Task 2).
- Produces: `userStore.assignUsersToProjectBulk(userIds: string[], projectName: string, role: string): Promise<BulkAssignmentResponse>` (same argument order as `bulkAssignToProject`).

- [ ] **Step 1:** Same endpoint, body shape (`{users:[{user_id,is_project_admin}]}`) and `skipErrorHandling` as `bulkAssignToProject`; no toasts; return `await response.json()`; errors propagate unchanged (parsedError intact). Do not edit `bulkAssignToProject` or `bulkUpdateUsersProjectRole`.
- [ ] **Step 2: Commit.**

Test-first: no — thin store method, covered by the dialog and helper tests; store tests are not touched.

### Task 4: `useUserChipSearch` hook

**Files:** Create `src/hooks/useUserChipSearch.ts`.

**Interfaces:**
- Consumes: `userStore.searchUsers(query, perPage)`, `useDebouncedApply` from `@/hooks/useDebounceApply`.
- Produces: `useUserChipSearch({ excludeIds: Set<string>, memberCount: number })` returning `{ options: {label,value}[], loading: boolean, hint: boolean, onFilter(query: string): void, rememberSelected(ids: string[]): void, labelFor(id: string): string | undefined, reset(): void }`.

- [ ] **Step 1:** Implement per `SharePopup.tsx:158-182` and `reconcileSelectedUsers`: query under 2 chars clears options without a request; else debounce 300 ms, then `searchUsers(query, Math.min(10 + memberCount, 100))`; request-id ref drops stale responses (also bumped by `reset`). `options` = result minus `excludeIds`, computed at render so a late member-id load filters what is already shown. `hint` = filtered list empty AND raw response length equals the requested size. Option label `"${name} (${email})"`, value `id` (as in the current modal). Retain labels for selected ids absent from the current results (`labelFor`). Errors: `console.error` and `toaster.error` like the current modal's search.
- [ ] **Step 2: Commit.**

Test-first: no — implementation first; the hook's behavior is exercised through the modal tests (Task 8).

### Task 5: Rewrite `AddUserModal` as multi-select

**Files:** Modify `src/pages/settings/administration/components/AddUserModal.tsx`.

**Interfaces:**
- Consumes: Task 4 hook.
- Produces: props `{ visible: boolean; onHide: () => void; memberIds: Set<string>; onSubmit: (data: AddUserFormData) => Promise<void> }` with `export interface AddUserFormData { userIds: string[]; role: string; labelById: Record<string, string> }` (replaces the old `userIdentifier` shape; `labelById` lets the parent name users on failure).

- [ ] **Step 1: Picker.** `MultiSelect display="chip" serverSideFilter` per `SharePopup.tsx:257-274` (value = selected ids, `onFilter` from the hook, `selectedItemTemplate`, `loading`), no `singleValue`. When `hint` is true show "Refine your search" instead of an empty list. Keep the role `Select` and `ROLE_OPTIONS`. No member list or removal control (AC9). Remove the 1-char/500 ms/10 constants and the `ERROR_MESSAGES.SELECT_USER` path.
- [ ] **Step 2: Footer.** Popup `submitText="Save"`, `cancelText="Cancel"`, `submitDisabled={isSubmitting || selectedIds.length === 0}`. Removing a chip only edits local state.
- [ ] **Step 3: Submit and reset.** `try { await onSubmit({userIds, role, labelById}); resetFormState() } catch { /* parent already toasted; keep selection and role */ }`. Reset also on close/Cancel (`handleModalHide`), which discards the pending selection and calls the hook's `reset()`.
- [ ] **Step 4: Commit.**

Test-first: no — implementation first; the existing test file is updated in Task 8.

### Task 6: Shared paging loop and member-id loader

**Files:** Modify `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx` (`:480-505`, state near `:364`).

**Interfaces:**
- Produces: `fetchAllUsersPages(filters): Promise<User[]>` (in-component callback or module helper): `userStore.getUsers({ page: 0, perPage: 100, filters })`, then the remaining pages (indices 1..n-1) with the same parallel fetch as today, `n` capped by a hard ceiling (e.g. 50 pages). Returns flattened `data`.

- [ ] **Step 1:** Extract the loop from `fetchAllMatchingUsers` into `fetchAllUsersPages(filters)`; `fetchAllMatchingUsers` calls it with `getBaseUserFilters()`. Behavior for existing callers identical (pages 0-indexed).
- [ ] **Step 2: Member-id loader.** State `memberIds: Set<string>` (empty). Effect on `showAddUserModal` becoming true: call `fetchAllUsersPages({ projects: [project.name] })` only (no search/role/account-type filters), guarded by a per-open cancel flag set in the effect cleanup so a late result after close is dropped; on failure leave the set empty. When the dialog closes, set it back to an empty set.
- [ ] **Step 3: Commit.**

Test-first: no — behavior-preserving extraction plus a loader; no existing test targets it and none is added (scope: touched test files only).

### Task 7: Wire `handleAddUserSubmit` and the modal

**Files:** Modify `ProjectMembersManager.tsx` (imports `:53-56`, `handleAddUserSubmit` `:767-786`, modal `:1222-1225`).

**Interfaces:**
- Consumes: Tasks 2, 3, 5, 6.

- [ ] **Step 1:** Rewrite `handleAddUserSubmit(data: AddUserFormData)`: `const response = await userStore.assignUsersToProjectBulk(data.userIds, project.name, data.role)`; on success `toaster.info(buildAddedMessage(response?.results))`, `setShowAddUserModal(false)`, `await reloadUsers()`, `await onMembersChanged?.()`, `await refreshBudgetData()`. On error: `console.error`, `toaster.error(formatBulkAssignFailure((error as any)?.parsedError ?? error, data.labelById))`, no reload, then `throw error`. Do not use `getErrorMessage` for this path (keep its import; other handlers use it).
- [ ] **Step 2:** Pass `memberIds={memberIds}` to `<AddUserModal>`; keep `AddUserFormData` imported from the modal (new shape). `assignUserToProject` stays in the store, now without a caller; removing it with its tests is a named follow-up, not done here.
- [ ] **Step 3: Commit.**

Test-first: no — wiring; no existing test covers `handleAddUserSubmit` and none is added (scope).

### Task 8: Update `AddUserModal.test.tsx` to the new dialog

**Files:** Modify `src/pages/settings/administration/components/__tests__/AddUserModal.test.tsx`.

- [ ] **Step 1:** Update the mocks: `@/store/user` mock stays `{ userStore: { searchUsers } }`; the `MultiSelect` mock additionally captures `value`; render with `memberIds={new Set()}` in every case.
- [ ] **Step 2:** Rewrite expectations to the new contract. Debounce suite: window 300 ms (advance 100/100 then 300), 2-character minimum (a 1-char filter makes no request), `searchUsers` called with `('abc', 10)` for an empty member set and `('abc', min(10 + n, 100))` when `memberIds` has n entries. Keep the stale-response, query-cleared and close-while-in-flight cases (timing 300 ms, queries of 2+ chars). Options label still `Name (email)`.
- [ ] **Step 3:** Rewrite the submit suite: `capturedOnChange({ target: { value: ['a','b'] } })` then `capturedPopupSubmit()` calls `onSubmit` with `{ userIds: ['a','b'], role: 'user', labelById: {...} }`. Add cases: option ids in `memberIds` are absent from `capturedOptions`; a rejecting `onSubmit` keeps `value` (selection intact) and a resolving one clears it; the "Refine your search" text renders when the filtered list is empty after a full-size response; Save disabled with empty selection (capture `submitDisabled` in the `Popup` mock).
- [ ] **Step 4:** Verify by reading the file against the Task 5 props and hook behavior (imports, mock shapes, no leftover single-select assertions such as `userIdentifier`). Do NOT run the test-harness or the suite; the user's sanity-ui run is the execution check. Commit the test file.

Test-first: no — updating existing tests after the implementation exists. Pre-update, the old assertions (`userIdentifier`, 500 ms, 1 char, `('abc', 10)` with members) would fail against the new component; post-update none remain.

### Task 9: Optional: tests for the message helpers

**Files:** Create `src/pages/integrations/utils/__tests__/bulkAssignMessages.test.ts` (follow the existing `__tests__` neighbor convention; check the folder first).

- [ ] **Step 1:** Cases: `buildAddedMessage([assigned x3, updated x1])` = "3 users added, 1 role updated"; one assigned = "1 user added"; only updated x2 = "2 members' roles updated"; `[]` and `undefined` = "Users added". `formatBulkAssignFailure`: failures array lists every `label` with reason joined by ", " after a single `<br>`, in given order; null label uses `labelById`, else the id; string `details` returned as is; object `details` without array `failures` returns `parsedError.message`; no message returns "Failed to add users".
- [ ] **Step 2:** Verify by reading against Task 2 signatures; do not run the suite (user's sanity-ui is the execution check). Commit.

Test-first: yes — failing test: `buildAddedMessage([])` must return "Users added" and an object `details` without `failures` must not render `[object Object]` (fail until Task 2's helpers exist; written against Task 2's signatures).

## Spec coverage map

| Spec item | Task |
|---|---|
| AC1 several users selectable | 5 |
| AC2 2-char search, existing search, members hidden, "Refine your search" hint | 4, 5, 6, 7 (ids passed down) |
| AC3 chips inside the field | 5 |
| AC4 chip removal local only | 5 |
| AC5 one bulk call, chosen role | 3, 7 |
| AC6 one toast from `results`, closes, reloads | 2, 7 |
| AC7 stays open, selection intact, one toast naming everyone, no reload | 2, 5, 7 |
| AC8 Save disabled when empty, Cancel no request | 5 |
| AC9 no member removal | 5 |
| AC10, AC11 button hidden (unchanged condition `ProjectMembersManager.tsx:1084` area, `canManageProject && !isPersonal && !membershipLocked`) | out of scope, no change; verified in Task 1 |
| AC12 field, chips, role, Save/Cancel footer, no shared-with list | 5 |
| AC13 Users-list bulk unchanged (NG5) | 3 (new method only), no edit to `bulkAssignToProject` |
| D1 existing bulk endpoint | 3 |
| D2 one role per save | 5 |
| D3 best-effort member exclusion | 4, 6 |
| D4 one confirmation, dialog's own message | 2, 3, 7 |
| D5 chips, 2 chars, debounce, shared hook | 4, 5 |
| D6 screenshot does not contradict | no action |
| NG1-NG5, AR-1 | out of scope; honored (see below) |

## Self-review notes

- negative-constraints: honored. NG1 and AC9 (Task 5 has no removal UI), NG2 (single role, Task 5), NG3 (UI only), NG4 (`searchUsers` unchanged), NG5 (Task 3 adds a new method, existing ones untouched), no refactor of the other search copies (Task 4 used only by the dialog), no stacked messages (Task 3 silent, Task 7 skips `getErrorMessage`), no test-harness or whole-suite run (Tasks 8, 9), no `.codemie/codemie-cli.config.json` commit.
- Arch-review plan_notes applied: onSubmit-rejects contract (Tasks 5, 7); shared paging loop (Task 6); bounded loader with per-open cancel and clear on close (Task 6); object without array `failures` is form 3 (Task 2); set cleared on close (Task 6).
- Known stale test: none. `AddUserModal.test.tsx` is updated in Task 8; no other test references the add dialog.
