# EPMCDME-18497 [UI] Add several users to a project from one dialog

Repository: codemie-ui only. Parent: EPMCDME-15734. Size: M.

## Goal

In Project Members, the "Add User to Project" dialog lets an administrator select several users (chips), choose one role, and add them in one bulk action. One confirmation on success, one failure message naming every affected user on rejection.

## Current behavior (from the technical analysis)

- `AddUserModal.tsx` is a single-select picker (`singleValue`), 1-char search, 500 ms debounce, 10 results, Popup submit "Add". It resets its own state after every submit, including a failed one (l.132-140).
- `ProjectMembersManager.tsx:767-786` `handleAddUserSubmit` calls the single-user `assignUserToProject`, toasts, closes, and calls `reloadUsers`, `onMembersChanged` and `refreshBudgetData`.
- The button is shown only when `canManageProject && !isPersonal && !membershipLocked` (l.1073). This covers AC10 and AC11 unchanged.
- `userStore.bulkAssignToProject` (`store/user.ts:672-704`) toasts on its own and discards the response. Its only production caller is `AssignToProjectPopup.tsx:60`.

## Design

**Picker.** The shared `MultiSelect` with `display="chip"`, `serverSideFilter`, following `SharePopup.tsx:257-274` and 158-182:
- 2-character minimum.
- 300 ms debounce via `useDebouncedApply`.
- Request-id guard against stale results.
- Chip labels kept for selected ids that are not in the current options.
- Suggestions come from `userStore.searchUsers`.

The request-id guard, the 2-character gate and chip-label retention go into one small new shared hook (for example `useUserChipSearch`), used by this dialog. SharePopup and the other `searchUsers` callers are not changed and keep their own copies, so this is still one more copy beside them, with the hook as the shared place for later changes (AR-6, ticket D5).

**Footer.** The dialog footer has Cancel and Save, plus the existing role `Select` (User / Project Admin) in the dialog body. Save is disabled when the selection is empty or while submitting. Cancel closes and changes nothing. There is no "existing members" list and no removal control (AC9).

**Existing members excluded.**
- When the dialog opens, load all member ids of the project with `userStore.getUsers` (`filters.projects=[project.name]`, `perPage` 100): page 1 first, then the remaining pages in a bounded loop. The call is independent of the table's search, role and account-type filters, unlike `fetchAllMatchingUsers` (l.490-505).
- The paging loop is extracted once and used by both `fetchAllMatchingUsers` and the member-id loader (one function taking the filters; existing behavior of `fetchAllMatchingUsers` unchanged).
- A per-open cancel guard drops a load that finishes after close. The parent passes the id set to the modal as a prop, and clears it when the dialog closes.
- The modal removes member ids from the options when it renders them, so a load that lands late filters what is already shown.
- Request `min(10 + memberCount, 100)` results per search, so exclusion does not empty the list. The 100 cap rests on `getUsers` already using `perPage` 100. It is not verified for `searchUsers`.
- Projects of about 90 or more members are best effort (AC2). When the filtered suggestion list is empty and the response was a full page (as many rows as requested, the cap), show a "Refine your search" hint instead of an empty list (AR-3).
- A member added after the dialog opened may still be offered. Selecting that member applies the chosen role (best effort, D3).
- If the member-id load fails, the dialog still works without exclusion.

**Bulk call without double messages (NG5).** Add a new silent store method for the same endpoint, not a flag on `bulkAssignToProject` (a flag is a hidden switch on a method whose tests assert its toast strings). It does not toast, returns the parsed `BulkAssignmentResponse` and rethrows errors. `bulkAssignToProject` and its callers stay byte-compatible.
- Proposed, not applied (AR-1): extract one non-toasting core in `user.ts` that the new method and a thin toasting `bulkAssignToProject` both call. This touches existing code. Without it there are four paths to the endpoint: `bulkUpdateUsersProjectRole` and `bulkAssignToProject` (`user.ts:650-704`), the new method, and the unused `projectsStore.bulkAssignUsersToProject` (`projects.ts:430`, other body shape, left alone).
- The details formatter and the added-count message builder are pure functions in one shared util next to `getErrorMessage` (`getErrorMessage.ts:22-31`), so a change to the failure payload (EPMCDME-18496) is one edit.

**Success message (AC6, D4).**
- `BulkAssignmentResponse` is `{message, project_name, total, results:[{user_id, action, is_default, ...}]}`, with `action` of `"assigned"` (newly added) or `"updated"` (already a member, role changed). The values are confirmed in the backend `project_assignment_service.py` (`action_taken`).
- Count "added" as the number of `results` entries with `action == "assigned"` (N) and "updated" as those with `"updated"` (M). Do not parse `message` and do not use `total`.
- N > 0: one toast "N users added", with ", M roles updated" appended when M > 0 (for example "3 users added, 1 role updated").
- N = 0 and M > 0: "M members' roles updated".
- `results` missing or empty: a generic "Users added" with no number.
- Then close the dialog and call `reloadUsers`, `onMembersChanged` and `refreshBudgetData`.
- `reloadUsers` refetches the current page and takes pagination from the result (l.541), so the total includes the added users.

**Failure (AC7).**
- The dialog stays open and the selection stays intact. The backend is all-or-nothing, so nothing was added and the table is not reloaded.
- Contract: the modal's `onSubmit` returns a promise that rejects on failure. The parent shows the failure toast and rethrows, because it swallows errors today. The modal resets only after a resolved submit or on close.
- The message is built from `error.parsedError.details` in one of three forms:
  1. An object with `failures:[{user_id, reason:"not_found"|"deactivated", label}]`. Show one toast naming every failing user as `label` (name, else email) with a human reason. When `label` is null, fall back to the chip label for that `user_id`, else the id. The list is shown in the backend's `user_id` order. The toast pipeline keeps only a header and one content segment (`toaster.ts:82-84`), so the text is a header, one `<br>`, then all entries joined with ", ". There is no cap, as AC7 needs every name.
  2. A string `details`. Show it as the backend's own message.
  3. Anything else, including an object whose `failures` is not an array. Show `parsedError.message`, else a default "Failed to add users".
- `getErrorMessage` is not used for this, because an object `details` would render as `[object Object]`.
- The `{failures}` shape comes from the unmerged backend story EPMCDME-18496 and is unverified in this repo. Forms 2 and 3 are the behavior until that story lands.

**Single-user path.** `assignUserToProject` stays in the store untouched. Its only non-test caller (`ProjectMembersManager.tsx:774`) is replaced by this change, so it is left without a caller. Removing it, with its tests, is a follow-up the plan names; it is not done here.

## Acceptance criteria

- AC1: The picker allows selecting more than one user before saving.
- AC2: Typing at least 2 characters shows suggestions from the existing user search, without users already loaded as members (best effort). When the filtered list is empty after a full page, a "Refine your search" hint shows instead of an empty list.
- AC3: Each selected user is a separate removable chip inside the picker field.
- AC4: Removing a chip drops that user from the pending selection only. Nothing is sent to the backend.
- AC5: Save sends one bulk request for all selected users, with the chosen role.
- AC6: On success the dialog closes, the table reloads with the updated total, and one toast reports the count of `results` with `action == "assigned"` (plus the updated-role count when non-zero; "M members' roles updated" when none were new; a generic "Users added" when `results` is empty or missing).
- AC7: On failure the dialog stays open with the selection intact, the table is not reloaded, and one message names every affected user with the reason. When there is no per-user list, it shows the backend's own message.
- AC8: Save is disabled with an empty selection. Cancel closes without any request.
- AC9: The dialog offers no removal of members.
- AC10: The button stays hidden without manage permission. The backend denies direct attempts.
- AC11: The button stays hidden when membership is IdP-managed (existing condition).
- AC12: Search field with suggestions, chips inside the field, role selector, and Save and Cancel in the footer. No "shared with" list.
- AC13: Users-list bulk assignment still shows its own messages and behaves as before (NG5).

## Non-goals

- NG1: Removing members from the Add dialog, or changing the table remove action.
- NG2: A different role per user in one save.
- NG3: Any backend change.
- NG4: Changing who can see which users in user search.
- NG5: Changing the Users-list bulk assignment or other consumers of the bulk client method.
- Refactoring the other copies of the user search/debounce logic (`UserSelector`, `UserEmailAutocomplete`, `ChangeOwnershipModal`, `SharePopup`). They are not changed to use the new hook.

## Decisions

- Chip `MultiSelect` with a 2-character minimum and 300 ms debounce, following SharePopup, over keeping AddUserModal's 1-character/500 ms single-select picker (picker behavior).
- Dialog's own messages through a silent opt-in store path, over changing the existing method's default toasts (NG5, double-message question).
- New silent store method, over a flag on `bulkAssignToProject` (hidden switch).
- Added count taken from `results` entries with `action == "assigned"`, over `total`, over the `message` string, over the selected count — user.
- Updated-role entries mentioned in the same single toast, over a separate toast — user.
- Generic "Users added" with no number when `results` is missing or empty, over falling back to the selected count — user.
- "M members' roles updated" when no entry is new, over "0 users added" — user, answers AR-2.
- Over-fetch exclusion accepted as best effort for projects of about 90 or more members, with a "Refine your search" hint on an empty filtered full page, over an empty list or a larger cap — user, answers AR-3.
- No table reload on failure and the selection kept, because the backend is all-or-nothing, over reloading on a rejection with a failures list — user, answers AR-4.
- An object `details` without an array `failures` handled as form 3, over trusting the field name before 18496 merges — user, answers AR-4.
- One small shared hook for request-id guard, 2-character gate and chip-label retention used by the new dialog, SharePopup untouched, over a modal-local fifth copy — user, answers AR-6.
- One extracted paging loop shared by the member-id loader and `fetchAllMatchingUsers`, over a second paging loop.
- Member ids loaded fresh and unfiltered when the dialog opens, page 1 first then a bounded loop with a per-open cancel, cleared on close, over reusing `fetchAllMatchingUsers` as is (table-filter-dependent).
- Search over-fetch of `min(10 + memberCount, 100)`, over a fixed 10 (hidden members must not empty the suggestions).
- Failure rendered by a dedicated formatter handling object and string `details`, over `getErrorMessage` (`[object Object]` risk).
- Formatter and added-count builder in one shared util beside `getErrorMessage`, over a modal-local copy.
- Modal `onSubmit` rejects on failure and the parent rethrows, over a boolean or resolved-value outcome.
- Modal keeps its state on failure and resets only on success or close, over the current always-reset (AC7 selection intact).
- Failure toast lists every name joined with ", " in one segment with no cap, over a capped "and N more" list (AC7).
- Cancel and dialog close discard the pending selection.

## Risks and assumptions

- Assumption: `searchUsers` accepts a `perPage` up to 100. If it caps lower, the "full page" hint condition must use the actual cap.
- Assumption: the backend updates an existing member's role instead of rejecting (D3, backend, unverified).
- The 1000-user cap and activity logging (D1) are backend and unverified here. The UI adds no client-side cap, so a rejection beyond the cap is handled as form 2 or 3.
- A very large member list means several `getUsers` pages on open (100 per page).
- The `{failures}` payload is unverified until EPMCDME-18496 merges.
- Shared non-toasting core in `user.ts` (AR-1) is proposed and unsettled.
- Existing `AddUserModal.test.tsx` is written for single-select, 1 char and 500 ms. It will need replacing when tests are requested.
