# EPMCDME-17879: Clear selection after bulk "Override models"

## Problem

On the project members list, an admin selects several members and applies "Override models" from the bulk bar. After the popup closes the rows stay selected, so a later bulk action can include members from the previous selection.

Root cause (confirmed): the model-override `onApply` in `ProjectMembersManager.tsx:1263-1298` never clears the selection. Change Role, Unassign and Budget override clear it through `closePopup(true)` in `ProjectMembersBulkActions.tsx:119-129`. The model-override popup is owned by the manager, so it bypasses that path.

## Goal and behavior

- After a successful apply that was opened from the bulk bar, the selection is cleared through the existing `clearSelection` of `useTableSelection` (`src/hooks/useTableSelection.ts:73`). The bar and the select-all header already derive their state from the selection, so they return to the "nothing selected" state with no further change (`BulkActions.tsx:31`, `ProjectMembersBulkActions.tsx:204`).
- "Successful" means the save step finished without error. That covers all four existing branches: grant, revoke, revoke with no stored override (no store call), and save succeeded but the list refresh failed (changes are stored).
- If saving fails, the selection and the open popup are kept, as the popup already is (`:1294-1297`).
- A popup opened from the per-row "Override models" menu item never touches the selection.

## Approach

Record the origin when the popup opens. `openModelOverrides` (`:833`) gets an optional flag, set only by the bar callback (`:1132`). `onApply` reads it and calls `clearSelection()` immediately after the persist/revoke step, before `loadModelOverrides()`. The flag resets when the popup closes. No change to the hook, the bar, the modal, the store or the backend.

Ruled out:
- Always clear on success, with no origin. This is simpler, but a row-menu apply on the sole-selected user would deselect that user, which changes the behavior of a non-bar action (AC4).
- Move the popup into the bar and reuse `closePopup(true)`. This is a larger refactor, and `closePopup` also calls `refresh()` and `onSuccess`, which the override path deliberately does not.

## Acceptance criteria

1. After a successful bulk apply (grant, revoke, revoke no-op, or saved with refresh failure) from the bar, no rows are selected and the select-all header is unchecked.
2. The bulk bar is no longer shown, which is its state with nothing selected.
3. If saving fails, the selection and the popup are kept so the admin can retry.
4. Applying from the row menu leaves the selection unchanged, including when that row's user is the sole selected user.
5. A one-user selection applied from the bar is cleared.
6. Change Role, Unassign, Budget override, add user, import and other selection behavior is unchanged.

## Non-goals

- Budget override failure behavior (it clears on failure today); out of scope per the ticket.
- Any backend change or per-user partial-result handling for the batch endpoint.
- Changes to the global Users page, which has no model-override action.
- Changes to `useTableSelection`, the bulk bar or the row-menu gating (`:1024`).

## Decisions

- Track the popup origin with a flag set by the bar over clearing on every success: keeps row-menu behavior exactly as it is today.
- Clear right after the save step succeeds over clearing after the reload: one call covers the saved-but-refresh-failed branch.
- Clear the selection fully over deselecting only the applied users: matches the other bulk actions, and the bar's selection is exactly the applied set.
- Limit scope to the project members list over also touching the global Users page: it has no such action.

## Assumptions

- The batch endpoint is atomic (a resolved call is full success, a rejected one is full failure), as the UI treats it today. This is unverified: the backend is outside this repo.
- With an active Model Settings filter the selection is already cleared incidentally by `loadUsers` (`:640-647`). The new explicit clear is harmless there and makes the behavior filter-independent.
- Tests are written only if requested (AGENTS.md). If they are, they extend `ProjectMembersModelOverridePersistence.test.tsx`: cleared after grant, revoke, revoke no-op and saved-but-refresh-failed; kept after a save error; untouched after a row-menu apply; one selected user from the bar.
