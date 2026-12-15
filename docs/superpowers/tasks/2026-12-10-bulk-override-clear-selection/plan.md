# EPMCDME-17879 Clear selection after bulk "Override models" Implementation Plan

> **For agentic workers:** use superpowers:subagent-driven-development or superpowers:executing-plans to implement task by task.

**Goal:** After a successful "Override models" apply opened from the bulk bar, clear the project members row selection. A save error keeps it. A row-menu apply never touches it.

**Architecture:** `ProjectMembersManager` owns the popup and the selection (`useTableSelection`). It records the popup's origin (bar or row) when the popup opens and calls the existing `clearSelection` right after the save step succeeds.

**Tech Stack:** React, TypeScript, Valtio, Vitest + Testing Library.

**Spec:** `spec.md`. **Research:** `technical-analysis.md`.

**Conventions:** Commit per task using the repository's existing convention (`EPMCDME-17879: <Capitalised summary>`). Run only the touched test file per task. Whole-suite gates and browser verification belong to the calling flow.

## Global Constraints

- Do not touch `useTableSelection`, the bulk bar, the modal, the stores, the row-menu gating (`ProjectMembersManager.tsx:1024`), budget override failure behavior, the backend or the global Users page.
- Call only `clearSelection`. Do not reuse `closePopup(true)`, because it also runs `refresh()` and `onSuccess`.

## Review Focus

- Stale origin: bar open, cancel, then row-menu open on the sole selected user, apply. The user must stay selected (Task 2).
- Save error from the bar, then cancel, then row apply on the sole selected user. The selection must stay (Task 2).
- Saved but the list refresh fails. The selection must be cleared (Task 1).
- Revoke where no selected user has an override record (no store call). The selection must be cleared (Task 1).
- A Model Settings filter is active, so `loadUsers` already clears the selection. The extra clear is harmless (idempotent); no task needed.

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx`
- Modify (tests): `src/pages/settings/administration/projectsManagement/__tests__/ProjectMembersModelOverridePersistence.test.tsx`

---

### Task 1: Clear the selection after a successful bar-initiated apply

Test-first: yes — after a bar apply, the "N selected" text is still shown and the row checkboxes are still checked; the test expects the bar gone and the checkboxes unchecked.

**Interfaces:**
- Produces: `openModelOverrides(members: UserListItem[], fromBar = false)`, state `modelOverrideFromBar: boolean`, and `closeModelOverrides()` (resets users and origin together). Task 2 relies on these names only through behavior.

**Origin state and lifecycle (resolves AR-2).**
- Add `const [modelOverrideFromBar, setModelOverrideFromBar] = useState(false)` next to `modelOverrideUsers` (`ProjectMembersManager.tsx:382`).
- `openModelOverrides` (`:833-847`) takes `(members, fromBar = false)`. After the `'ready'` guard (`:836-843`), call `setModelOverrideFromBar(fromBar)` together with `setModelOverrideUsers(members)`. The origin is written on every open, so a previous value can never carry over. The guard's early return must not write it.
- Pass `true` only from the bar callback (`:1132`). Pass `false` explicitly from the row item (`:1022`).
- Add one `closeModelOverrides` callback that resets both `setModelOverrideUsers([])` and `setModelOverrideFromBar(false)`. Use it in `onClose` (`:1262`) and in the apply tail (`:1288`). No close path may reset only one of the two.

**Clear on success.** In `onApply` (`:1263-1298`):
- Read `const clearAfterSave = modelOverrideFromBar` at the top, before any `await`.
- Inside the `try`, after the persist/revoke `if/else` (`:1272-1286`) and before `await loadModelOverrides()` (`:1287`), add `if (clearAfterSave) clearSelection()`. This single call covers grant, revoke, revoke no-op and saved-but-refresh-failed. `loadModelOverrides` never throws, so the `catch` (`:1294`) cannot follow the clear.
- The `catch` is unchanged. A save error never reaches the clear, so the popup and selection stay.
- Keep the clear on one line so a later change to partial-success handling (AR-1) is a one-place edit.

**Tests** (extend `ProjectMembersModelOverridePersistence.test.tsx`; reuse `getRowCheckboxes`, `latestOnApply`, and the `selectBothAndOpenBulkModal`, `twoUsers`, `overrideRecord` helpers in the `reset to project settings` describe, hoisting them if needed). Assert selection through unchecked checkboxes and `queryByText('2 selected')` being absent (`src/components/Table/BulkActions.tsx:33` renders `${n} selected`).
- Cleared after a bulk grant (two users from the bar).
- Cleared after a bulk revoke (both have override records).
- Cleared after a no-op revoke (no store call).
- Cleared when saved but the refresh fails (`listUserModelOverrides` rejects after the modal opens). Keep the existing toast assertion.
- Kept after a save error: `batchUserModelOverrides` rejects, the modal is still open, 2 users still selected.
- One user selected, applied from the bar: cleared.
- Row menu with zero selected: apply leaves the selection empty and nothing else changes.
- Row menu on the sole selected user: apply leaves that user selected.

---

### Task 2: Pin the origin flag lifecycle

Test-first: no — characterization tests for behavior that holds once Task 1 is in. A stale flag would break them.

**Interfaces:**
- Consumes: Task 1's origin state and `closeModelOverrides`, exercised through `latestModalProps.onClose()` and `latestOnApply` from the modal mock.

Add these sequences to the same test file.
- Bar open, cancel (`onClose`), then row-menu open on the sole selected user, apply: that user is still selected.
- Bar open, save error (modal stays open), cancel, then row-menu open on the sole selected user, apply: that user is still selected.
- Bar open, successful apply (selection cleared), then row-menu open on another user, apply: nothing is re-selected and no errors.

---

## Negative-constraint pass

- Always clear on success without an origin: ruled out by the spec. Task 1 gates on `modelOverrideFromBar`, and the row-menu tests in Tasks 1 and 2 enforce it.
- Moving the popup into the bar or reusing `closePopup(true)`: ruled out. Task 1 calls only `clearSelection`.
- No change to the hook, bar, modal, store, row gating, backend or Users page: only the manager and its test are modified.
- Budget override failure behavior: untouched.
- Selection kept on a save error: the clear sits after the persist step inside the `try`, and the `catch` is unchanged.
- Backend batch atomicity (AR-1): the user accepted the assumption, so no task handles partial results. The single clear call is the fallback edit point.
