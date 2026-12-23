# Export Selected Users as CSV (Users Page) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Add "Export Selected as CSV" to the Users page Bulk Actions menu, with a dialog that downloads a CSV from `POST /v1/admin/users/export`.

**Architecture:** A new throwing POST download method on `api`, a `userStore.exportUsersCsv` store method, a new `ExportUsersCsvPopup` in `usersManagement/components/bulkPopups/`, opened from `UsersManagementBulkActions` through the existing `activePopup` union.

**Tech Stack:** React, TypeScript, Valtio, Vitest and RTL. Guides read: `modal-patterns.md`, `state-management.md`, `api-integration.md`, `testing-patterns.md`.

**Spec:** `C:\Users\Anton_Tomashevskyi\source\epam\docs\EPMCDME-16745\18580-sdlc-story-story.md`. Research: `technical-analysis.md` in this folder.

Commit per task using the repository's existing convention (`EPMCDME-18580: Capital sentence`).

## Acceptance criteria

- [ ] AC1: With at least one user selected, "Export Selected as CSV" is listed in Bulk Actions, including when the IdP lock or missing budget rights would otherwise leave the menu empty.
- [ ] AC2: The dialog shows the user count, the active filters and search (or that there are none), a file name field, and checkboxes for Name, Email, User Type and Projects, all checked.
- [ ] AC3: With at least one field checked, confirming requests the export for the selected users, downloads the CSV under the chosen name with `.csv` added when missing, and closes the dialog.
- [ ] AC4: After Select All over more than 100 users, every selected user is in the request.
- [ ] AC5: An empty file name produces `users-export` plus the date.
- [ ] AC6: With no field checked, Confirm is disabled.
- [ ] AC7: While the request runs, the dialog shows progress and a second submit is not possible.
- [ ] AC8: On failure or refusal, the dialog stays open with a clear error, retry is possible, and no file is saved.
- [ ] AC9: A person who is not a platform administrator sees no selection, Bulk Actions or export option. Per the parent AC8, maintainers and auditors (including an admin who is also a maintainer or auditor) see no export option.
- [ ] AC10: Automated tests cover the menu entry with an otherwise empty menu, the dialog defaults, a selection above 100 users, the in-progress state, the failure path, and a non-administrator.

## Global Constraints

- Request body is exactly `{user_ids: string[], fields: ("name"|"email"|"user_type"|"projects")[]}`. Extra keys are forbidden. There is no id cap.
- The backend sends a fixed `filename="users-export.csv"`. The UI ignores it and uses the user-entered name, adding `.csv` when missing. An empty name becomes `users-export-YYYY-MM-DD.csv`.
- Existing `api.downloadFileStream` behaviour and callers stay unchanged (NG4).

## Assumptions to flag for the reviewer

1. Per the backend spec (codemie `user.py:119-140`), `is_maintainer` forces `is_admin` true, so a maintainer reaches this page with `isAdmin` true. The backend export rule is `is_admin and not is_maintainer and not is_auditor`. Task 5 therefore shows the export item only when `isAdmin && !isMaintainer && !isAuditor`. The page gate (`isAdmin`) and selection behaviour are not changed. The in-dialog 403 message stays as a fallback.
2. Filter labels are private to `UsersManagementFilters.tsx`. Task 3 moves `PLATFORM_ROLE_OPTIONS` and `STATUS_OPTIONS` to `usersManagement/constants.ts`, and the component imports them. This is a move, not a behaviour change.
3. Select All uses one `perPage: totalCount` request, and the page-size cap is unverified. Task 5 has a check step. If the backend caps `per_page` below the total, stop and ask, because fixing it touches selection (NG4).
4. Task 1 adds a new method rather than extending `downloadFileStream`.
5. AC1 needs the menu to show the export item even when no other item exists. Task 5 handles it. The `bulkActionItems.length === 0` early return stays, and it now applies only when the user may not export.

## Review Focus

- A 403 or 404 response shows the backend message in the dialog and keeps it open. Task 4 tests this.
- A file name containing only whitespace or already ending in `.csv` or `.CSV` is handled. Task 2 tests this.
- A name with path separators or illegal characters is sanitised. Task 2 tests this.
- A response that is a network error (no body) shows a generic message. Task 1 tests this.
- Closing the dialog while busy is blocked, using the `busy` prop. Task 4 tests this.
- A maintainer or auditor with `isAdmin` true must not see the export item. Task 5 tests this.

---

### Task 1: POST download that throws

**Files:**
- Modify: `src/utils/api.ts` (add a method next to `downloadFileStream`, around `:377-439`)
- Test: `src/utils/__tests__/api.test.ts`

**Interfaces:**
- Produces: `api.downloadPost(url: string, body: unknown, fileName: string, options?: { signal?: AbortSignal }): Promise<void>`

Test-first: yes — a 200 CSV response calls `saveAs` once with a Blob of type `text/csv` and the given name; a 403 JSON response rejects with an object carrying `parsedError` and does not call `saveAs` or `toaster.error`.

- [ ] Write the failing tests, covering 200, 403 JSON, and a network failure that rejects.
- [ ] Implement it with `fetch` POST, `Content-Type: application/json`, `this.authHeaders()` and the local-auth `credentials` spread, as in `:384-392`. On `!ok`, parse the error with `parseErrorBody` (as in `putBinary` `:247-251`), attach `parsedError`, throw, and never call `handleError`. On success, `saveAs(await response.blob(), fileName)`.
- [ ] Run `npx vitest run src/utils/__tests__/api.test.ts`. Expect PASS, with existing tests unchanged.

### Task 2: Store method and file-name helper

**Files:**
- Modify: `src/store/user.ts` (type at `:123-125`, implementation next to `bulkSetBudgets` `:716`)
- Modify: `src/types/entity/user.ts` (add `UserExportField`)
- Create: `src/pages/settings/administration/usersManagement/utils/exportFileName.ts`
- Test: `src/store/__tests__/user.bulkActions.test.ts`
- Test: `src/pages/settings/administration/usersManagement/utils/__tests__/exportFileName.test.ts`

**Interfaces:**
- Produces: `type UserExportField = 'name' | 'email' | 'user_type' | 'projects'`
- Produces: `buildExportFileName(input: string, now?: Date): string`
- Produces: `userStore.exportUsersCsv(userIds: string[], fields: UserExportField[], fileName: string): Promise<void>`. It calls `api.downloadPost('v1/admin/users/export', {user_ids, fields}, fileName)` and rethrows. It shows no toast, because the dialog shows the error.

Test-first: yes — `buildExportFileName('  ', date)` returns `users-export-2026-12-21.csv`, `'a'` returns `a.csv`, `'a.CSV'` stays, and `'a/b:c'` has its separators replaced. The store test asserts the body has exactly the two keys and that errors propagate.

- [ ] Write the failing tests.
- [ ] Implement the helper and the store method. Reuse `sanitizeFileName` from `src/utils/api.ts` if it is exported, otherwise export it.
- [ ] Run the two test files. Expect PASS.

### Task 3: Expose filter labels and a summary helper

**Files:**
- Modify: `src/pages/settings/administration/usersManagement/constants.ts` (receives the two option lists)
- Modify: `src/pages/settings/administration/usersManagement/components/UsersManagementFilters.tsx:35-47` (import them instead)
- Create: `src/pages/settings/administration/usersManagement/utils/describeFilters.ts`
- Test: `src/pages/settings/administration/usersManagement/utils/__tests__/describeFilters.test.ts`

**Interfaces:**
- Produces: `describeFilters(filters: UsersManagementFilters & { user_type?: string | null; is_auditor?: boolean | null }): string[]` — one `"Label: value"` line per active filter, and `[]` when none are active. It covers every key `userStore.getUsers` sends (`src/store/user.ts:441-470`) and applies the same precedence: an `is_auditor` value wins, then `platform_role === 'auditor'` is treated as `is_auditor`, then other `platform_role` values. User type labels come from `USER_TYPE_LABELS` in `@/constants/user`.

Test-first: yes — one test per key, in the describeFilters test file:
- `{...FILTER_INITIAL_STATE}` returns `[]`.
- `search: 'bob'` returns one line containing `bob`.
- `projects: ['p1','p2']` returns one line listing both.
- `budgets: ['b1']` returns one line, and `budgets: []` returns none. The page empties budgets when `!canViewBudgets` (`UsersManagementPage.tsx:115-122`), so nothing is shown for a user who may not view them.
- `user_type` set returns a line with its `USER_TYPE_LABELS` label.
- `platform_role: 'auditor'` returns an "Auditor" line, the same as `is_auditor: true`. With both set, only one auditor line appears.
- `platform_role: 'user'` returns the "User" line from `PLATFORM_ROLE_OPTIONS`.
- `is_active: false` returns "Deactivated", and `is_active: true` returns "Active".
- The existing `UsersManagementFilters.test.tsx` must still pass.

- [ ] Write the failing tests.
- [ ] Move the constants, add the helper, and run `UsersManagementFilters.test.tsx` plus the new test. Expect PASS.

### Task 4: ExportUsersCsvPopup

**Files:**
- Create: `src/pages/settings/administration/usersManagement/components/bulkPopups/ExportUsersCsvPopup.tsx`
- Test: `src/pages/settings/administration/usersManagement/components/bulkPopups/__tests__/ExportUsersCsvPopup.test.tsx`

**Interfaces:**
- Consumes: `userStore.exportUsersCsv`, `buildExportFileName`, `describeFilters`.
- Produces: default export `ExportUsersCsvPopup: FC<{ selectedUsers: UserListItem[]; filters: UsersManagementFilters; isOpen: boolean; onClose: () => void }>`

Test-first: yes — tests, with the store mocked, cover these cases:
1. Defaults: the count text, "No filters" or the summary lines, and all four checkboxes checked.
2. Unchecking all four disables Confirm (AC6).
3. While the promise is pending, the busy state shows, a second click does nothing and close is blocked (AC7).
4. A rejection with `parsedError.message` keeps the dialog open, shows the message, and a retry succeeds and calls `onClose` (AC8). This includes a 403 message.
5. 100 or more users are all passed as ids (AC4, with 150 fixture users).
6. The default file name is used when the field is empty (AC5).

- [ ] Write the failing tests.
- [ ] Implement using `@/components/Popup` with the `busy` prop, per `modal-patterns.md`. Use `Input` and `Checkbox` from `@/components/form`. Keep the inline error as text inside the dialog body. Do not copy `ExportConversationPopup`'s close-on-failure behaviour. Extract a hook if the file passes 100 lines.
- [ ] Run the test file. Expect PASS.

### Task 5: Wire the menu entry and filters

**Files:**
- Modify: `src/pages/settings/administration/usersManagement/components/UsersManagementBulkActions.tsx:36-99` (add `'exportCsv'` to `ActivePopup`, add `filters` and `canExport` props, add the menu item only when `canExport`, render the popup)
- Modify: `src/pages/settings/administration/UsersManagementPage.tsx:525` (pass `effectiveFilters` and `canExport={isAdmin && !isMaintainer && !isAuditor}`; the `isAdmin` page gate and selection stay as they are)
- Test: `src/pages/settings/administration/usersManagement/components/__tests__/UsersManagementBulkActions.idp.test.tsx`
- Test: `src/pages/settings/administration/__tests__/UsersManagementPage.exportCsv.test.tsx`

Test-first: yes — tests:
- With `membershipLocked`, no `canManageBudgets` and `canExport`, the menu lists only "Export Selected as CSV" (AC1). Existing assertions that expect no button in that case are updated to pass `canExport={false}`, which keeps them as they were.
- Page tests (user store mocked) check the export item. It is present for plain `isAdmin`. It is absent for `isAdmin` + `isMaintainer`, and absent for `isAdmin` + `isAuditor`. Selection and the other bulk items are unchanged in those cases.
- A user with `isAdmin` false sees no checkbox column, no Bulk Actions and no export (AC9).
- A 3-user selection opens the dialog with count 3.

- [ ] Write or update the failing tests.
- [ ] Implement. Keep the `bulkActionItems.length === 0` early return, since it still applies when `canExport` is false and no other item exists.
- [ ] Page-size check: search the backend (`C:\Users\Anton_Tomashevskyi\source\epam\codemie-dev\codemie`, read-only) for the max `per_page` on the admin users list. Record the result in the task notes. If it is below the expected totals, stop and ask the user (see assumption 3).
- [ ] Run the three test files, then the touched pages' existing tests. Expect PASS.

## Negative-constraint pass

- NG1 (backend and CSV content): no task touches them. Task 1 and Task 2 only send the request.
- NG2 (no progress bar): Task 4 shows a busy state only.
- NG3 (no maintainer/auditor export): Task 5 hides the export item for maintainers and auditors, including admin+maintainer and admin+auditor. The test confirms it.
- NG4 (no change to existing bulk actions or selection): `downloadFileStream`, `useTableSelection`, the page `isAdmin` gate and the early return are untouched. Task 5 only adds an item and two props.
- NG5 (no SDK/CLI): none.
- AC10 coverage: Tasks 4 and 5 hold the tests listed.
- Also no whole-suite gate, browser verification or commit tasks, since the calling flow owns them.
