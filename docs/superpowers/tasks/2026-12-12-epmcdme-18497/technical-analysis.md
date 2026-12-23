# Technical Research

**Task**: project members add-user dialog multi-select bulk-assign
**Generated**: 2026-12-12
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-18497 [UI] Add several users to a project from one dialog
Type: Sub-task. Parent: EPMCDME-15734 Allow bulk adding users to a project through a multi-select user picker.

Context
The Project Members view has an "Add User to Project" dialog that picks exactly one user and a role (User or Project Admin).
The UI already has a client method for the project bulk-add action, used today only by the Users list; it shows its own success and failure messages, which would stack with the dialog's own.
The sharing popup from EPMCDME-14786 has removable chips with Save/Cancel but is tied to sharing and unsharing; the shared multi-select control already supports chip display; the existing user picker has no chips or Save/Cancel.
The existing user search returns the first ten matches with no project filter, and the members table shows ten members per page, so the dialog does not hold the full member list today.
Sibling story api-bulk-add-failure-details makes the bulk-add action return every failing user with a reason. Permission checks and the identity-provider lock are enforced by the backend and hide the button in the UI today.

Story
As a project or platform administrator, I want to select several users in the "Add User to Project" dialog and add them in one action, so that I can manage project membership without repeating the same steps for every user.

Acceptance Criteria
AC1: Given an authorized user opens the "Add User to Project" dialog, when the user picker is shown, then it lets them select more than one user before saving.
AC2: Given the user types at least 2 characters of a name or email in the picker, when matching active users exist, then suggestions are shown using the existing user search, and users already known to be members of the project are not offered (best effort: a member added by someone else after the dialog opened may still appear).
AC3: Given the user selects one or more people, then each selected person appears as a separate removable chip in the picker.
AC4: Given users are selected and the dialog is not yet saved, when the administrator removes a chip, then that user is dropped from the pending selection only and is not added to the project.
AC5: Given several users are selected and a role is chosen, when the administrator selects Save, then all selected users are added to the project in a single bulk action with that role.
AC6: Given the bulk action succeeds, when the dialog closes, then the Project Members table reloads with a total that includes the added users, and the administrator sees one confirmation message stating how many users were added, taken from the result of the action.
AC7: Given one or more selected users cannot be added, when the bulk action is submitted, then the dialog stays open with the selection intact and the administrator sees one failure message that names every affected user with the reason; when the backend gives no per-user list, the backend's own message is shown instead.
AC8: Given nothing is selected, Save is not available, and Cancel closes the dialog without any change to the project.
AC9: Existing members are removable only through the existing table action; the Add dialog offers no removal of existing members.
AC10: A user without permission to manage project members does not get the add action; a direct attempt is denied by the backend.
AC11: Given membership is managed by an identity provider, the add action stays unavailable as today.
AC12: The dialog shows a search field with suggestions, removable chips for the pending selection inside the field, the role selector, and Save and Cancel in the footer; the sharing popup's "shared with" list and its remove buttons are not carried over.

Out of Scope
NG1: Removing existing project members from the Add dialog, or changing the table remove action.
NG2: A different role per user inside one save.
NG3: Any backend change.
NG4: Changing who may see which users in user search.
NG5: Changing the Users-list bulk assignment or other consumers of the bulk client method; the dialog shows its own messages without altering theirs.

Decisions
D1: The dialog uses the existing bulk-add action (enforces permission, the 1000-user cap and activity logging).
D2: One role per save, using the dialog's existing role selector.
D3: Existing members are not offered in suggestions (best effort): member ids are loaded when the dialog opens and removed from suggestions, and the search asks for enough results that hiding members does not leave the list empty; a member added meanwhile can still be selected and would get the chosen role, because the bulk action updates an existing member's role instead of rejecting them.
D4: One confirmation, after the whole bulk add, showing the number of users actually added; the dialog's own message replaces the client method's built-in messages for this flow only.
D5: The picker is the shared multi-select control in chip display, following the sharing popup's behaviour (chips, 2-character minimum, debounce, Save/Cancel) and the existing user search, inside the existing dialog; no fifth copy of the search logic where existing code can be shared.
D6: The screenshot attached to EPMCDME-15734 does not contradict this story.

Open Questions: None
Constraints: Repository codemie-ui only. Until api-bulk-add-failure-details lands the dialog shows the backend's own message (AC7 fallback). Project administrators can find regular users but not service accounts through existing search; unchanged.

(Extra from caller: backend sibling EPMCDME-18496 is not merged; error.details becomes `{"failures":[{"user_id","reason":"not_found"|"deactivated","label"}]}` sorted by user_id, previously a string.)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose: pick several users and add them to a project in one action**
- `src/pages/settings/administration/components/AddUserModal.tsx` — the current single-user dialog. Props `visible/onHide/onSubmit(AddUserFormData{userIdentifier:string, role})` (l.27-36). Uses `MultiSelect` with `singleValue` (l.165-179), `Popup` with `submitText="Add"`, `submitDisabled={isSubmitting || !selectedUserId}` (l.148-159), local `Select` for role with `ROLE_OPTIONS` (User / Project Admin, l.47-50). Rules: `MIN_SEARCH_LENGTH = 1`, `SEARCH_RESULTS_LIMIT = 10`, `SEARCH_DEBOUNCE_MS = 500` (l.38-40); search via `userStore.searchUsers(query, 10)` with request-id guard; debounce via `useDebouncedApply` (`src/hooks/useDebounceApply`). `handleFormSubmit` awaits `onSubmit` then always `resetFormState()` (l.132-140), including after a failed parent handler (the parent swallows errors), so the selection is not kept on failure today.
- Sole consumer: `ProjectMembersManager.tsx:1222` (`<AddUserModal visible onHide onSubmit={handleAddUserSubmit}>`); imports l.54-56. Other file hits are tests only.
- `ProjectMembersManager.tsx:767-786` `handleAddUserSubmit`: calls `userStore.assignUserToProject(project.name, userId, role)` (single `v1/projects/{p}/assignment`, `store/user.ts:304`), then `toaster.info('User added to project')`, `setShowAddUserModal(false)`, `reloadUsers()`, `onMembersChanged?.()`, `refreshBudgetData()`; on error `toaster.error(getErrorMessage(error, ...))`, dialog is left open (but modal resets itself).
- Button visibility: `ProjectMembersManager.tsx:1073` `canManageProject && !isPersonal && !membershipLocked` (`membershipLocked = idpManagedEnabled || !isAppInfoLoaded`, l.352-354; `canManageProject = isAdmin || isProjectAdmin`, l.420). Same lock hides unassign (l.986).
- `src/store/user.ts:672-704` `bulkAssignToProject(userIds, projectName, role, setAsDefault=false)`: POST `v1/projects/{p}/assignments` body `{users:[{user_id,is_project_admin}], set_as_default?}` with `skipErrorHandling`. It awaits `response.json()` and **discards it (returns void)**; success toast `Assigned N user(s) to project successfully` uses `userIds.length`, not the response; error toast uses `parsedError.details` only if a string, else `parsedError.message`, else raw non-Error `message`, else default; it then rethrows. Interface decl `store/user.ts:116`. `bulkUpdateUsersProjectRole` (l.650) posts to the same endpoint with its own toasts.
- `src/pages/settings/administration/usersManagement/components/bulkPopups/AssignToProjectPopup.tsx:60` — only production caller of `bulkAssignToProject`.

**Purpose: multi-select chips with Save/Cancel and 2-char search**
- `src/components/sharing/SharePopup.tsx` — chip pattern: `MultiSelect display="chip" serverSideFilter value={selectedIds} selectedItemTemplate onChange` (l.257-274); 2-char minimum + 300 ms `setTimeout` debounce with `searchRequestIdRef` (l.158-182); filters out already-shared ids via `sharedIdsRef` (l.172); `reconcileSelectedUsers` (l.~55-72) keeps chip labels for ids not in current options; footer Cancel/Save buttons (l.230-244); error shown inline + toast. Props are sharing-specific (`share`, `unshare`, `loadSharedWith`, `texts`); it renders `SharedWithList` with remove buttons (l.287-294). Consumers: `ShareAssistantPopup.tsx:55`, `HostedSharePopup.tsx:87`.
- `src/components/form/MultiSelect/MultiSelect.tsx` — supports `display: 'comma'|'chip'` (l.156), `selectedItemTemplate`, `serverSideFilter`, `singleValue`, `onFilter`, `loading`, `error`; `ChipWrapper.tsx` and `useMultiSelectLogic.ts` alongside. Other chip users: `ProjectSelector`, `GuardrailSelector`, `SkillSelector`, `BudgetSelector`, `UserSelector`.

**Purpose: user search (copies of the search logic)**
- `store/user.ts:285-302` `searchUsers(query, perPage=10)`: `GET v1/admin/users?search&per_page&filters={is_active:true}`; no project filter; sorted by name client-side.
- Callers: `UserSelector.tsx:85`, `UserEmailAutocomplete.tsx:81`, `ChangeOwnershipModal.tsx:105`, `AddUserModal.tsx:86`; `sharingClient.ts:64/108` has a separate sharing search (`withoutCurrentUser`). Each has its own debounce/request-id logic.

**Purpose: know which users are already members**
- `ProjectMembersManager.tsx:490-505` `fetchAllMatchingUsers`: pages `userStore.getUsers({page, perPage:100, filters})` (`store/user.ts:441`) with `filters.projects=[project.name]` and the table's current search/role/account-type filters (`getBaseUserFilters`, l.480-488), flattening all pages. Mounted state `pagination` (l.367, per_page default observed as table size); `fetchUsers(page, perPage)` l.533; `reloadUsers` l.688 re-fetches current page and clears selection; `handlePageChange` l.672. No existing "all member ids, unfiltered" helper was found; `fetchAllMatchingUsers` is filter-dependent.

**Purpose: show one success/failure message**
- `getErrorMessage(error, default)` at `src/pages/integrations/utils/getErrorMessage.ts:22-31` returns `message<br>details` when `details` is truthy, i.e. it would interpolate an object `details` as `[object Object]` once 18496 lands. `toaster` from `@/utils/toaster` (`info`, `error`, `success` used).

### Decisions Already in the Code
- Convention: dialog contract is `onSubmit` supplied by `ProjectMembersManager`, which owns toasts, closing, reload, `onMembersChanged`, `refreshBudgetData` (l.767-786).
- Convention: store bulk methods own their toasts and rethrow (`user.ts:665-668, 688-702`); there is no flag to silence them (contrast `projectBudgetsStore.clearMemberOverride(..., true)` silent param used at `ProjectMembersManager.tsx:801`, comment l.808).
- `bulkAssignToProject` return type is void; the response body is not exposed (`user.ts:687`). The task needs "number added taken from the result" — the stored form is discarded.
- Search constants differ: AddUserModal 1 char/500 ms/10 results; SharePopup 2 chars/300 ms; searchUsers default 10. No backend project filter exists on `searchUsers`; `getUsers` supports `filters.projects`.
- `AddUserModal` resets its state after every submit regardless of outcome (l.138-139).
- Existing tests mock `MultiSelect` and `Popup` and capture `onFilter/onChange/onSubmit` (`AddUserModal.test.tsx:21-57`) and mock `@/store/user` with only `searchUsers`.

### Task Statements Checked Against the Code
- "Dialog picks exactly one user and a role" — holds (`AddUserModal.tsx:62,165-189`).
- "UI already has a client method for bulk-add, used only by the Users list; shows its own messages" — holds (`user.ts:672`; sole caller `AssignToProjectPopup.tsx:60`). Also keeps in place: `bulkAssignToProject` toasts, with consumer `AssignToProjectPopup` and its tests (`AssignToProjectPopup.test.tsx:56,92,109`, `user.test.ts:725-777`, `user.bulkActions.test.ts:31-50`).
- "existing user picker has no chips or Save/Cancel" — holds (`singleValue`, Popup `submitText="Add"`).
- "existing user search returns first ten matches with no project filter" — holds (`user.ts:285-289`, `AddUserModal.tsx:39`).
- "members table shows ten per page" — unverified exactly; table page size is state (`pagination.per_page`, l.367, user-changeable via `handlePageChange(newPerPage)`); check initial value in code at l.367 before relying on it.
- "reads error.parsedError.details only when a string" — holds (`user.ts:698`).
- D1 "bulk-add enforces permission, 1000-user cap, activity logging" — unverified (backend, outside repo; no client-side cap or logging seen in `user.ts`).
- D3 "bulk action updates an existing member's role instead of rejecting" — unverified (backend).
- D4 "dialog's own message replaces the client method's built-in messages for this flow only" — keeps `bulkAssignToProject` toasts in place for `AssignToProjectPopup`; no silent option exists today.
- D5 "following the sharing popup's behaviour… no fifth copy of the search logic" — SharePopup is coupled to `share/unshare/loadSharedWith/texts` and renders `SharedWithList`; copies of search logic found: SharePopup, AddUserModal, UserSelector, UserEmailAutocomplete, ChangeOwnershipModal (five-plus).
- "Permission checks and IdP lock … hide the button in the UI today" — holds (`ProjectMembersManager.tsx:1073`).
- Caller's claim that `error.details` becomes an object `{failures:[...]}` — unverified (backend unmerged; no sample in repo). Grep found no existing `failures` handling in `src`.
- AC6 "total that includes the added users" — `reloadUsers` (l.688) refetches current page and `setPagination(result.pagination)` (l.541); keeps current page rather than page 0 (contrast delete flow `handlePageChange(0)`, l.749).

### Consumers of Changed Contracts
- `bulkAssignToProject` (return type, toasts, error handling): `AssignToProjectPopup.tsx:60`; tests `AssignToProjectPopup.test.tsx`, `user.test.ts:725-777`, `user.bulkActions.test.ts:31-50`; interface `user.ts:116`. NG5 requires these unchanged.
- `AddUserModal` props/`AddUserFormData`: only `ProjectMembersManager.tsx:54-56,768,1222`; test `AddUserModal.test.tsx` (debounce + submit path, all written for single-select/1-char/500 ms).
- `userStore.assignUserToProject` (single-user): used by `handleAddUserSubmit` (l.774); other callers not searched beyond this file (grep of name in `src` recommended before any removal).
- `getErrorMessage` (integrations util): imported by `ProjectMembersManager.tsx:53` for several handlers (l.732, 753, 782); `details` truthy-string assumption.
- `userStore.searchUsers`: four callers listed above; signature change would hit all.

### Architecture and Layers Affected
Page component (`ProjectMembersManager`), shared dialog component (`AddUserModal`), Valtio store (`store/user.ts`), shared form control (`MultiSelect`), toaster util. No routing/API-layer files.

### Integration Points
`POST v1/projects/{p}/assignments`; `GET v1/admin/users` (search, `getUsers` with `filters.projects` for member ids); `appInfoStore.idpManagedEnabled`; `onMembersChanged` and `refreshBudgetData` callbacks after membership changes.

### Patterns and Conventions
Valtio stores with `userStore` methods; `useDebouncedApply` hook; request-id refs to drop stale searches; react-hook-form is used in the modal only for `isSubmitting`/`reset`; tests mock `@/store/user`, `MultiSelect`, `Popup` via `vi.mock`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists per AGENTS.md (components, state-management, form/modal patterns, testing). Not read in detail for this analysis beyond routing; relevant: `patterns/modal-patterns.md`, `components/component-patterns.md`, `patterns/state-management.md`.

### Architectural Decisions
None found inline for this area.

### Derived Conventions
See Section 2 Patterns. `src/configs/releaseNotes.json:6686` records an earlier fix "Admin cannot change selected user in 'Add User to Project' modal after first selection" (reason for the reset/`singleValue` handling).

---

## 4. Testing Landscape

### Existing Coverage
- `components/__tests__/AddUserModal.test.tsx` — debounce/request ordering and submit path (mocked MultiSelect/Popup).
- Store: `user.test.ts:725-777`, `user.bulkActions.test.ts`; `AssignToProjectPopup.test.tsx`.
- Members view: 12 `ProjectMembers*.test.tsx` files incl. `ProjectMembersManager.idpLock.integration.test.tsx`; none matched "Add User/AssignUser" by grep.
- `MultiSelect/__tests__` (incl. popup, a11y) cover chip display.

### Testing Framework and Patterns
Vitest + Testing Library; `vi.hoisted` mocks; per AGENTS.md tests are written/run only when explicitly requested.

### Coverage Gaps
`handleAddUserSubmit` has no test found; `SharePopup` chip search flow reuse not tested for a members dialog; no test for `bulkAssignToProject` return value (none returned today).

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
None relevant.

### Feature Flags and Deployment Concerns
`appInfoStore.idpManagedEnabled` / `isAppInfoLoaded` gate the add button (`ProjectMembersManager.tsx:352-354`). No other flags.

---

## 6. Risk Indicators

- `bulkAssignToProject` keeps its built-in toasts and returns void; consumers `AssignToProjectPopup` and three test files depend on that (NG5) — see Consumers of Changed Contracts.
- Speculative: the dialog may need either a new/optional store path or a silent variant that exposes the response, since the current method discards the response and always toasts.
- `getErrorMessage` does `${message}<br>${details}` — with an object `details` (18496) it would render `[object Object]`; `bulkAssignToProject` falls through to `parsedError.message` for non-string details.
- Failure shape from 18496 is unverified in this repo (not merged); both string-details (today) and `{failures}` object must be handled per AC7.
- `AddUserModal` unconditionally resets state after `onSubmit` resolves (l.138-139) and the parent swallows errors — conflicts with AC7 "selection intact" in the present structure.
- No existing helper returns all member ids unfiltered; `fetchAllMatchingUsers` depends on current table filters (l.480-505); members may exceed 100/page-count of requests.
- Five-plus copies of search/debounce logic with differing constants (1 vs 2 chars, 300 vs 500 ms); SharePopup is sharing-coupled.
- `reloadUsers` keeps the current page; AC6 expects an updated total (pagination set from result, l.541).
- Existing `AddUserModal.test.tsx` is written for single-select/1-char/500 ms behavior.

---

## 7. Summary for Complexity Assessment

The change sits in the page component `ProjectMembersManager`, the shared dialog `AddUserModal`, the `MultiSelect` control (already chip-capable), and the Valtio `userStore` bulk method. One component is rewritten in behavior (single to multi, new footer, chip display, 2-char search, member-id exclusion); the parent submit handler changes from the single-assign path to the bulk endpoint, with its own messages.

Technically novel parts are few: the chip/Save/Cancel pattern exists in `SharePopup` but is sharing-coupled, and the user-search logic already exists in several copies. The main wrinkles are the bulk client method (always toasts, discards the response, string-only `details`), the modal's reset-after-submit behaviour, the need for member ids independent of table filters, and a backend failure shape that is not merged yet.

Tests exist for the modal (single-select assumptions), the store bulk method, and the Users-list consumer; no test covers `handleAddUserSubmit`. Key risks: NG5 consumers of `bulkAssignToProject`, unverified `{failures}` payload, `getErrorMessage` object-details rendering, selection preservation on failure.

---

## 8. External References

None named by the task.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- `userStore.bulkAssignToProject(userIds, projectName, role, setAsDefault=false)`: defined `src/store/user.ts:672` (type at `:116`).
- Sole production consumer: `AssignToProjectPopup.tsx:60` (admin Users Management bulk popup). It calls `onSave()` on success and `console.error`s on failure. Opened from `UsersManagementBulkActions.tsx:79,114`.
- The Project Members "Add User" dialog does not use it. `ProjectMembersManager.tsx:774` calls the single-user `userStore.assignUserToProject(project.name, userId, data.role)` (`user.ts:304`).
- Sibling, same endpoint, different body shape: `projectsStore.bulkAssignUsersToProject(projectName, [{userId,isAdmin}])` at `projects.ts:430`. It posts `{assignments:[{user_id,is_admin}]}` without `skipErrorHandling`, and sets `loading`/`error`. No non-test callers found (grep over `src`).
- Callers: `AssignToProjectPopup.tsx:60`. Tests: `src/store/__tests__/user.test.ts:725-780`, `user.bulkActions.test.ts:31-50`, and the `AssignToProjectPopup.test.tsx` mock (`:56`, assertions at `:92`, `:109`). They assert body shape, the toast strings and rethrow.
- `releaseNotes.json:17` mentions the bulk set-as-default feature.
