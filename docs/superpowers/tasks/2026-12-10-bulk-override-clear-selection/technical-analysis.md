# Technical Research

**Task**: bulk override project members selection
**Generated**: 2026-12-10
**Research path**: filesystem

---

## 1. Original Context

Jira EPMCDME-17879 (Bug): "After a bulk override is applied, the rows stay selected".

Description: An admin selects several users and applies a bulk override. When the action completes, the rows stay selected. The admin has to clear the selection manually, and a later bulk action can by mistake include users from the previous selection.
Preconditions: user is a project or platform admin with access to user overrides; list has several users; bulk selection of users is available.
Steps: 1. Select several users in the list. 2. Open the bulk override and apply it. 3. Wait until the action completes and the popup closes. 4. Check the rows in the list.
Expected: After the bulk override is applied, the selection is cleared and no rows are selected. Actual: rows stay selected.
Affected areas: Bulk override flow in the users list (row selection after the action). Related: EPMCDME-15082 (User-Level Model Override).

Acceptance criteria:
1. After a bulk override is applied successfully, all rows are deselected.
2. The bulk action controls return to the state they have when nothing is selected.
3. If the bulk override fails, the selection is kept so the admin can retry.
4. Selection behavior for other actions is not changed.

Comment from Viktor Voloshyn (treat as a claim to verify against the code, not as fact):
- Root cause: the model override popup's submit handler (ProjectMembersManager.tsx, onApply) never calls clearSelection. Change Role, Unassign and Budget override clear the selection through closePopup(true) in ProjectMembersBulkActions.tsx. The bulk "Override models" action lives on the project members list, not the global Users page, so "users list" is interpreted as the project members list.
- Backend batch is atomic, no backend change needed. The "nothing selected" state of the bulk bar derives from the selected count, so clearing the selection resets the bar controls.
- Points to consider: (1) clear selection only when the popup was opened from the bulk action bar; the per-row "Override models" menu item must not wipe an unrelated selection. (2) Clear after a successful grant and after a successful revoke. (3) Clear when the save succeeded but the list refresh failed, because the changes are stored. (4) Keep the selection and the open popup when saving fails. (5) Budget override failure behavior is out of scope. (6) Tests: cleared after grant, revoke, saved-but-refresh-failed; kept after an error; untouched after row-menu action; one selected user from the bar.

(Repo guides under .ai-run/guides/; frontend-only React/TypeScript repo, Valtio stores. Verify the claimed root cause and claims against the code.)

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: after a bulk action on selected project members completes, the rows are deselected.
- `src/hooks/useTableSelection.ts:73` `clearSelection` — resets `selected` to `[]` and `isAllSelected` to false. Returned with `selected`, `onSelectRow`, `onSelectAllChange`. Used by ProjectMembersManager, UsersManagementPage, CostCenterProjectsManager, marketplace pages.
- `ProjectMembersManager.tsx:561-572` — owns the selection state (`tableSelection`; destructures `selected, clearSelection`). Passed to `Table` (`:1157-1159`) and to the bar as `selectedUsers={selected}` / `onClearSelection={clearSelection}` (`:1122,1128`).
- `ProjectMembersBulkActions.tsx:119-129` `closePopup(shouldRefresh)` — when true calls `refresh()`, `onClearSelection()`, `onSuccess?.()`, then closes the popup. Callers: Change Role `onSave` (`:231`), Unassign `onSave` (`:239`), Budget override via `finishBudgetAction` (`:131-139`, in a `finally`, so it runs after partial or total failure too).
- Model override bulk action: `ProjectMembersBulkActions.tsx:172-180` renders "Override models" with `onClick: onOverrideModels`, so the bar delegates to the manager and owns no popup state for it (`ActivePopup` has only `changeRole | unassign | overrideBudgets`, `:39`). Manager wires it as `onOverrideModels={() => openModelOverrides(selected)}` (`:1132`).
- Model override submit: `ProjectMembersManager.tsx:1263-1298` `onApply`. Flow: persist (`persistModelOverrides` `:119-162`, grant; or `revokeModelOverrides` `:164-174`, or skip store call when no selected user has an override record `:1282-1286`) -> `await loadModelOverrides()` (returns false if reload failed, `:850-897`) -> `setModelOverrideUsers([])` -> success toast or "saved, but the list could not be refreshed" toast. `catch` (`:1294`) logs and toasts, leaves the modal open. **No `clearSelection` call anywhere in this handler.**
- Bar visibility derives from the count: `BulkActions.tsx:31` returns null when `selected === 0`; `ProjectMembersBulkActions.tsx:204` returns null when `selectedUsers.length === 0`. Header/row checkboxes read `selected` passed to `Table`.
- Incidental clear paths: `loadUsers` (`ProjectMembersManager.tsx:606-617`) clears selection; it re-runs from the effect at `:640-647` when `modelOverrideEnabled` changes **and** a Model Settings filter is active (`hasModelSettingsFilter`). So after a model-override save under an active Model Settings filter the selection is already cleared today as a side effect; without that filter it is not.
- `reloadUsers(shouldClearSelection = true)` (`:688-699`) clears after add-user and import (`:777,789`). `confirmRoleChange` / `confirmDelete` (`:726,747`) deselect only the affected user via `selection.onSelectRow(filtered)` (single-row actions keep the rest).

Purpose B: per-row "Override models" must not disturb the selection.
- `ProjectMembersManager.tsx:1019-1025` row menu item: `onClick: () => openModelOverrides([user])`, `disabled: selected.length > 1 || (selected.length === 1 && selected[0].id !== user.id)`. So the row item is enabled with zero selected, **or with exactly that one user selected**.
- Both entry points call the same `openModelOverrides(members)` (`:833-847`), which only does `setModelOverrideUsers(members)`. The state holds users only; no record of which entry point opened the popup. `onApply` reads `modelOverrideUsers` (`:1265`).
- Modal: `components/ProjectMemberModelOverrideModal.tsx` — `onApply` awaited in `handleApply` (`:273-280`) with `finally { setIsSubmitting(false) }`; no catch, so the parent handler must not rethrow to keep the modal open.

Other touched code
- `src/store/userModelOverrides.ts:118-198` — `setUserModelOverride` (PUT), `deleteUserModelOverride` (DELETE), `batchUserModelOverrides` (POST `.../user-model-overrides/batch`); all rethrow after toast (suppressed by `silent=true`, which the manager passes).
- Global Users page: `UsersManagementPage.tsx` / `usersManagement/components/UsersManagementBulkActions.tsx` — no model-override symbols found (Grep `Override models|ModelOverride` under `src/pages/settings/administration` matched only ProjectMembersManager, ProjectMembersFilters, ProjectMembersBulkActions, projectModelConfiguration, ProjectMemberModelOverrideModal, ProjectDetailsPage).

### Decisions Already in the Code

- Convention: bulk actions that live in the bar clear selection inside the bar through `closePopup(true)` (`ProjectMembersBulkActions.tsx:119-129`); the manager does not clear for them. Model override is the one bulk action whose popup is owned by the manager, not the bar, so it bypasses `closePopup`. Reason: none found.
- Convention: successful bulk completion = refresh + clear + `onSuccess` together (`:121-124`). The model-override path does a different refresh (`loadModelOverrides`, not `refreshFromFirstPage`) and does not call `onMembersChanged`.
- Decision: single user via the bar uses the single-user endpoints (`persistModelOverrides` `:139`, `revokeModelOverrides` `:165`), so a one-user bar selection and a one-user row action are indistinguishable by `modelOverrideUsers` alone (same payload path, same array shape).
- Decision: saving failure keeps the popup open and swallows the error (`:1294-1297`); reload failure after a successful save closes the popup and shows an error toast (`:1287-1293`). Both exist and are tested (see Section 4).
- Decision: row item gating on selection (`:1024`) was added deliberately (test comment "AC5 ... unchanged from the prior fix", `ProjectMembersModelOverridePersistence.test.tsx:418,449`).
- Decision: budget bulk override clears selection even when some or all updates failed (`finishBudgetAction` runs in `finally`, `:131-139`). Differs from AC3 for the budget path; ticket comment declares it out of scope.
- Selection state is `UserListItem[]` held in the manager with `isAllSelected`; select-all fetches all matching pages (`:564-569`), so a selection can include users not on the current page.

### Task Statements Checked Against the Code

- "onApply never calls clearSelection" — holds (`ProjectMembersManager.tsx:1263-1298`; the only `clearSelection` references in that file are `:572,610,617,692,698,1128`).
- "Change Role, Unassign and Budget override clear selection through closePopup(true) in ProjectMembersBulkActions.tsx" — holds (`:231,239`, `:137` via `finishBudgetAction`; asserted in `ProjectMembersBulkActions.test.tsx:171,179,206,298,310,321`).
- "Bulk Override models lives on the project members list, not the global Users page" — holds (no model-override symbols in `UsersManagement*`). Interpretation of "users list" as the project members list is consistent with the code; the Users page has no bulk override action.
- "Backend batch is atomic, no backend change needed" — unverified (backend is outside this repository; nothing in reach: no OpenAPI spec or recorded response in the repo for `user-model-overrides/batch`). The UI treats a resolved call as full success and a rejected call as full failure (`:1271-1297`); the `batchUserModelOverrides` return type is `UserModelOverride[]` with no per-user status field (`userModelOverrides.ts:188`), unlike budget bulk which reads `results[].status` (`ProjectMembersBulkActions.tsx:276-281`).
- "Nothing-selected state of the bar derives from the selected count" — holds (`BulkActions.tsx:31`, `ProjectMembersBulkActions.tsx:204`). Select-all header state also resets, since `clearSelection` resets `isAllSelected` (`useTableSelection.ts:73-76`).
- "Per-row Override models must not wipe an unrelated selection" — the per-row item is disabled unless nothing is selected or the row's user is the sole selection (`:1024`), so an "unrelated" selection cannot exist when it is opened from a row; the only case with a selection present is the sole-selected-same-user one. Which of those two cases the ticket intends to preserve is not stated; both reach `onApply` identically (see Decisions).
- "Clear when save succeeded but list refresh failed" — the code path exists as a distinct branch (`:1287-1293`, `loadModelOverrides` returns false); changes are stored at that point (persist awaited before reload).
- "Keep the selection and the open popup when saving fails" — popup part holds already (`:1294-1297`, test `ProjectMembersModelOverridePersistence.test.tsx:508-530`); selection is trivially kept today since nothing clears it.
- Additional success path not named in the claims: reset-to-project with no selected user having an override record makes no store call and then runs the same reload/close/toast (`:1282-1293`; test `:637`).
- AC4 "selection for other actions unchanged" — Change Role, Unassign, Budget, Add user, Import paths are in other handlers (`ProjectMembersBulkActions.tsx`, `ProjectMembersManager.tsx:688-792`) and share only `clearSelection` and `openModelOverrides`.

### Consumers of Changed Contracts

Contracts this change would touch: `clearSelection` call from `onApply`; `openModelOverrides`/`modelOverrideUsers` (if origin is recorded); `onOverrideModels` prop.
- `clearSelection` (`useTableSelection.ts:73`): consumers `ProjectMembersManager.tsx:610,692,1128`, UsersManagementPage `:236,279,306,510`, CostCenterProjectsManager `:310,319`, marketplace pages/hooks (see Grep). No change to the hook itself is implied.
- `openModelOverrides` (`ProjectMembersManager.tsx:833`): callers are the row menu (`:1022`) and the bar prop (`:1132`) only. `modelOverrideUsers` read at `:1251-1262,1265` only.
- `onOverrideModels` prop (`ProjectMembersBulkActions.tsx:54,177`): tests `ProjectMembersBulkActionsModelOverride.test.tsx` (`:111` invoke test), `ProjectMembersBulkActions.test.tsx`, `...membershipLock.test.tsx`.
- Effect at `:640-647` (`modelOverrideEnabled` change -> `loadUsers` -> `clearSelection`) already clears selection after a save when a Model Settings filter is active; any clear added in `onApply` overlaps with it in that case.

### Architecture and Layers Affected

Page component state and a table-selection hook: `ProjectMembersManager` (container, owns data + selection + override popup state) -> `ProjectMembersBulkActions` (presentational bar + 3 popups) -> `components/ProjectMemberModelOverrideModal` -> `store/userModelOverrides` (Valtio, API). No router, backend, or store change evident from the code.

### Integration Points

`userModelOverridesStore` batch/PUT/DELETE endpoints (silent errors, rethrown), `appInfoStore.getLLMModels`, `loadModelOverrides` re-fetch, `ProjectDetailsPage.tsx` (passes `isUserModelOverrideEnabled`, `onMembersChanged`).

### Patterns and Conventions

- Selection via `useTableSelection`, `onClearSelection` prop to the bar, `closePopup(true)` for refresh+clear+onSuccess.
- Toasts through `toaster` (`success`/`info`/`error`); errors via `getErrorMessage`.
- Tests use `vi.mock` for the modal and capture `props.onApply` (`latestOnApply`) to drive the handler directly.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists; Grep for selection/bulk found nothing relevant beyond unrelated pagination and workflow-editor notes. No guide covers table selection after bulk actions. Relevant guides by routing: `patterns/state-management.md`, `testing/testing-patterns.md` (tests only on explicit request per AGENTS.md).

### Architectural Decisions
None recorded for selection behavior. Inline comments only: `:835` (empty map must not make Apply revoke real overrides), `:1281` (revoking a user without a record fails or no-ops).

### Derived Conventions
Bulk completion clears selection (Section 2). Single-row actions deselect only that row (`:726,747`).

---

## 4. Testing Landscape

### Existing Coverage
- `projectsManagement/__tests__/ProjectMembersModelOverridePersistence.test.tsx` — drives `ProjectMembersManager` with the modal mocked; bulk grant via bar (`:157`), row gating (`:405`), success reload+close (`:479`), save failure keeps modal (`:508`), reset/revoke cases (`:532-654`), reload-failure toast (`:655`). Helpers `getRowCheckboxes`, `openOverrideModalForRow`. **No assertion on selection after any apply.**
- `components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx` — asserts `onClearSelection` called once after Change Role / Unassign / Budget (`:171-321`).
- `ProjectMembersBulkActionsModelOverride.test.tsx` — gating and `onOverrideModels` invocation; `onClearSelection: vi.fn()` only a prop stub.

### Testing Framework and Patterns
Vitest + Testing Library (`render`, `fireEvent`, `waitFor`), `vi.mock('@/utils/toaster')`, stores monkey-patched with `vi.fn()` in `beforeEach`.

### Coverage Gaps
Selection state after model-override grant, revoke, no-op revoke, saved-but-refresh-failed, failure, and after row-menu apply (zero selected / same sole user). Bar disappearance after apply is not asserted.

---

## 5. Configuration and Environment

### Environment Variables
None found in the affected files.

### Configuration Files
None governing this behavior.

### Feature Flags and Deployment Concerns
`isUserModelOverrideEnabled` prop (flag) gated further by `canManageProject` (`ProjectMembersManager.tsx:423`); bulk Override models item and row item both hidden otherwise (`ProjectMembersBulkActions.tsx:172`, `ProjectMembersManager.tsx:1023`). No deployment concern found.

---

## 6. Risk Indicators

- Row-menu vs bar origin is not recorded: `modelOverrideUsers` only (`ProjectMembersManager.tsx:382,844`). The row item stays enabled when the row's user is the sole selection, so a one-user bar apply and a same-user row apply are indistinguishable today. Speculative: distinguishing them needs origin state captured at open time.
- Several success branches inside one handler (grant, revoke, no-op revoke, reload-failed) share the post-save tail `:1287-1293`; a clear placed in only one of them leaves the others inconsistent.
- Overlap with `loadUsers` clear at `:640-647` when a Model Settings filter is active: selection is already cleared in that configuration, so manual repro without that filter is needed to see the bug.
- Backend atomicity is unverified (no per-user results in `batchUserModelOverrides`); partial-success handling cannot be derived from the client types.
- AC3 vs existing budget path: budget bulk clears on failure (`:131-139`); ticket says out of scope.
- `onApply` is an inline closure in JSX (`:1263`); `clearSelection` is a stable `useCallback` (`useTableSelection.ts:73`), so no stale-closure concern evident, but `selected` is not in scope for deselecting only part of a selection.
- Test gap: no existing test asserts selection after model-override apply; the modal is mocked in the manager-level test file, so selection assertions go through `getRowCheckboxes` and the "N selected" bar text.
- Keeps in place: the existing row-menu gating `:1024` (consumers: `ProjectMembersModelOverridePersistence.test.tsx:405-463`).

---

## 7. Summary for Complexity Assessment

The root cause in the ticket comment holds: the manager-owned model-override `onApply` (`ProjectMembersManager.tsx:1263-1298`) never clears selection, while Change Role, Unassign and Budget clear through the bar's `closePopup(true)`. The change surface found is one component (`ProjectMembersManager.tsx`) and the existing hook's `clearSelection`; the bar and `Table` already react to an empty selection, and the hook, store and backend contracts are unchanged. The global Users page has no model-override action.

Technical novelty is low: an existing hook function and an existing convention. The one non-trivial point from the code is that the bar and row entry points share `openModelOverrides` and `modelOverrideUsers`, and the row item is enabled when its user is the sole selection, so the "only from the bar" claim depends on state the code does not currently keep. Branches that end successfully are four (grant, revoke, revoke no-op, saved with failed reload), all in one handler.

Test posture: the target file has a mocked-modal harness with an `onApply` capture and checkbox helpers, and covers apply/failure/reload-failure flows, but none asserts selection. Risks are mostly specification-level (origin of the popup, backend atomicity unverified, an unrelated clear under an active Model Settings filter).

---

## 8. External References

None named by the task.
