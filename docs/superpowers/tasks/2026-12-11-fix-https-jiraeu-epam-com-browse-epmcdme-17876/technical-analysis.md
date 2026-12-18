# Technical Research

**Task**: user model override sign popup admin (EPMCDME-17876)
**Generated**: 2026-12-11
**Research path**: filesystem

---

## 1. Original Context

Ticket EPMCDME-17876, Bug.

Summary: Make the sign for overridden models clickable and open the User-Level Model Override popup.
Description: When a user has a model override, the UI shows a sign (indicator) for it. Today it is only an indicator; the admin cannot open it to see the models selected for that user. For the budget override, clicking the override sign opens a popup. The model override should work the same way. Preconditions: admin (project or platform admin) with access to user model overrides; at least one user has a model override (see EPMCDME-15082, User-Level Model Override); sign is displayed for that user.
Steps: open the page where users are listed, find a user with a model override (has the sign); click the sign (nothing happens); compare with the budget override sign click (opens popup).
Expected: sign clickable; click opens the User-Level Model Override popup for that user; popup shows the models selected for the user; consistent with budget override behavior.
Actual: sign not clickable; admin cannot see which models are selected.
Affected: Frontend UI sign for overridden models for a user; User-Level Model Override popup; budget override popup is the reference behavior.
Acceptance Criteria: 1. The sign for overridden models is clickable for an admin. 2. Clicking the sign opens the User-Level Model Override popup for that user. 3. The popup shows the models selected for the user. 4. Interaction consistent with budget override: click on the override sign opens the popup. 5. Existing ways to set and edit a user's model override keep working.
Repo: React/TS frontend (codemie-ui), guides under .ai-run/guides/. Find where the model-override sign is rendered (users lists, likely admin/project users tables), how the budget override sign opens its popup, and the existing User-Level Model Override popup/store/API.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: admin sees which users have a model override (the sign).
- `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:330` `renderModelOverrideCell(hasOverride)`: module-level function; returns null without override, else a centered `<div>` with a `<span>` (tooltip "This user uses custom models instead of project settings", `data-tooltip-id="react-tooltip"`) wrapping `<AiGenerateSvg className="w-4 h-4 text-icon-primary" />`. No button, no handler, no aria-label. It takes only a boolean, no user.
- Called at `ProjectMembersManager.tsx:939-940` as `customRenderColumns.modelOverride: (user) => renderModelOverrideCell(modelOverrideEnabled[user.id] ?? false)`.
- Column `modelOverride` (label '', width `w-[4%]`) is added at `:293-300` only when `showModelOverride` = `isUserModelOverrideEnabled`.
- `isUserModelOverrideEnabled` (`:423`) = feature flag `FEATURE_FLAGS.USER_MODEL_OVERRIDE` (`src/constants/featureFlags.ts:67`, read in `ProjectDetailsPage.tsx:100,284`) AND `canManageProject` (platform admin or project admin). So the sign is rendered only to admins when the flag is on.
- `modelOverrideEnabled[userId]` is set true per record returned by `userModelOverridesStore.listUserModelOverrides` in `loadModelOverrides` (`:850-897`); "a record existing is what makes the override active" (`:876`).
- This is the only place the sign exists. Grep for `ModelOverride|AiGenerateSvg|custom models` across `src` found no sign in the admin Users tab or elsewhere.

Purpose B: reference behaviour, clicking the budget override sign opens a popup.
- `components/BudgetOverrideIndicator.tsx:8-19`: a non-interactive "Overridden" `DetailsBadge` in a tooltip span ("Custom limit for this user"). Used only at `components/UserBudgetsCell.tsx:71` when `allocation_mode === 'fixed'`.
- Clickability lives in the enclosing `<button type="button">` in `UserBudgetsCell.tsx:77-89`: `onClick` does `e.stopPropagation(); onOverride(user.id, cat)`, tooltip "Click to override allocation", classes `hover:bg-surface-specific-dropdown-hover`. The whole row (label, spend, badge) is the button, not only the badge.
- `onOverride` is wired at `ProjectMembersManager.tsx:977-979` to `setOverrideContext({userId, userName, category})`. That opens `MemberAllocationOverrideModal` (`:1235-1248`), rendered only when `canManageBudgets && budgets`. The same modal also opens from the row menu item "Override budgets" (`:1011-1017`).

Purpose C: the User-Level Model Override popup, store and API.
- Popup: `components/ProjectMemberModelOverrideModal.tsx` (`Popup`-based). Props: `isOpen`, `users: UserListItem[]`, `projectName`, `projectOverrides` (single user's map), `projectOverridesByUser`, `defaultModel`, `defaultModelsByUser`, `onClose`, `onApply`. Title is `Model Override — <name|email>` for one user. It is an editable form: the model checkbox table (`ModelConfigurationTable`), default model selector, "Reset to project settings", Cancel/Apply. For one user, checked rows come from `projectOverrides[model]`, defaults to 'project' (`:162-166`). It loads the catalog through `useProjectModelCatalog` (`:135`) only when `isOpen && users.length > 0`. It already shows the models selected for the user.
- Mount: `ProjectMembersManager.tsx:1250-1299`. State `modelOverrideUsers: UserListItem[]` (`:382`); `isOpen = modelOverrideUsers.length > 0`. The single-user props are derived from `modelOverrides[modelOverrideUsers[0].id]` and `modelDefaults[...]` (`:1254-1260`). `onApply` persists or revokes (`persistModelOverrides` `:119`, `revokeModelOverrides` `:164`), then `loadModelOverrides()`.
- Existing openers, both through `openModelOverrides(members)` (`:833-847`): row menu "Override models" (`:1019-1025`, hidden when `!isUserModelOverrideEnabled`, disabled when the selection holds other users), and bulk action `onOverrideModels` (`:1132`, `ProjectMembersBulkActions.tsx:172`). `openModelOverrides` refuses to open and toasts an error unless `modelOverridesStatus === 'ready'` ("still loading" / "could not be loaded"), because an empty map would make Apply overwrite or revoke real overrides.
- Store: `src/store/userModelOverrides.ts` (valtio proxy): `listUserModelOverrides` (paged, 100 per page), `getUserModelOverride` (single GET, 404 returns null; not used by the Manager), `setUserModelOverride` (PUT), `deleteUserModelOverride`, `batchUserModelOverrides`. API paths `v1/projects/{project}/user-model-overrides[/{userId}|/batch]`. Types: `src/types/entity/userModelOverride.ts`.

Other touched code (not named above): `src/components/Table/Table.tsx:128-140,358-366`: rows are clickable and select on click when `onSelectRow` is present (admins). Cells that handle their own clicks therefore stop propagation (`stopRowPropagationProps` `ProjectMembersManager.tsx:232-235`, actions cell `:1036`, role cell `:952`, budget button as above).

### Decisions Already in the Code
- Convention for clickable cell content in this table: a real `<button type="button">` with `e.stopPropagation()` and `data-tooltip-id="react-tooltip"` / `data-tooltip-content` (`UserBudgetsCell.tsx:77-89`). Alternatively a wrapper div with `stopRowPropagationProps` (`:232`, `:1036`).
- Popup state convention: the budget popup holds a single context object (`overrideContext`); the model popup holds a user array (`modelOverrideUsers`) serving single and bulk edits. Reason: none found.
- Guard decision: opening the model popup is gated on override-load status `ready` (`:836-843`, comment "An empty map from a pending or failed load would make Apply revoke or overwrite real overrides"). A sign only renders once `modelOverrideEnabled[user.id]` is true, which is set only on a successful load. After a failed load all state resets (`:890-895`) and no sign shows.
- The override record is stored per user and project (`allowed_models`, `default_model`) and held in the Manager's state as `modelOverrides` (full map over catalog models), `modelDefaults`, `modelAllowedByUser`. The popup consumes this same state.
- No guide documents model overrides (grep of `.ai-run/guides` for "model override": no matches).

### Task Statements Checked Against the Code
- "When a user has a model override, the UI shows a sign": holds. `ProjectMembersManager.tsx:330-342`, shown only to managers with the flag on.
- "Today it is only an indicator; not clickable": holds. The sign has no handler or button (`:334-339`).
- "For the budget override, clicking the override sign opens a popup": partly holds. Clicking the whole budget cell button opens `MemberAllocationOverrideModal` (`UserBudgetsCell.tsx:77-84`). The "Overridden" badge itself (`BudgetOverrideIndicator.tsx`) is not a button. The click target is its parent button, and it is shown only for `allocation_mode === 'fixed'`.
- "Popup shows the models selected for the user": holds. `ProjectMemberModelOverrideModal` is initialised from the user's override map (`:162-166`). It is an editable form, not a read-only view.
- "Preconditions: admin (project or platform admin)": holds. `canManageProject = isAdmin || isProjectAdmin` (`:417-420`), and `isUserModelOverrideEnabled` requires it (`:423`).
- "Users list ... likely admin/project users tables" (task hint): contradicted in part. The only sign is in the project members table (`ProjectMembersManager`, used by `ProjectDetailsPage.tsx:284`). No other users list renders it.
- AC 5 "Existing ways to set and edit keep working": keeps in place the row menu item "Override models" (`:1019`), the bulk action (`ProjectMembersBulkActions.tsx:172`) and `openModelOverrides` (`:833`), all feeding the same modal. Covered by `ProjectMembersModelOverridePersistence.test.tsx` and `ProjectMembersBulkActionsModelOverride.test.tsx`.
- "See EPMCDME-15082": unverified. Outside this repository, and no reference to the ticket was found in code.

### Consumers of Changed Contracts
- `renderModelOverrideCell`: one caller, `ProjectMembersManager.tsx:940`. Not exported. Its test coverage: grep found no test that references the sign, its tooltip text or the `modelOverride` column.
- `openModelOverrides` / `modelOverrideUsers`: consumed by the row menu (`:1022`), the bulk action (`:1132`) and the modal mount (`:1250-1262`). All use `UserListItem[]`.
- `customRenderColumns` `useMemo` dependency list (`:1047-1068`) already includes `openModelOverrides` and `modelOverrideEnabled`.
- `ProjectMemberModelOverrideModal` props: consumed only at `ProjectMembersManager.tsx:1250`, and by `components/__tests__/ProjectMemberModelOverrideModal.test.tsx`.
- `Table` row click: selection toggles on any row click for managers (`Table.tsx:128,358`). A new click target without `stopPropagation` would also select or deselect the row.

### Architecture and Layers Affected
- UI cell rendering in the page component `ProjectMembersManager` (`pages/settings/administration/projectsManagement`). Popup component in `.../components`. State in the Manager (local `useState`) plus the valtio store `userModelOverrides`. No routing, API or type layer.

### Integration Points
- Feature flag `features:userModelOverride` through `useFeatureFlag` in `ProjectDetailsPage`. API `v1/projects/{project}/user-model-overrides`. `useProjectModelCatalog` hook for the popup's model catalog. Global `react-tooltip` via `data-tooltip-*`.

### Patterns and Conventions
- Valtio stores plus `useSnapshot`. Table cells via `customRenderColumns`. Popups use `@/components/Popup`. Icons are SVGs imported with `?react` (`AiGenerateSvg`). Apache licence header on each file. Per AGENTS.md, tests are written only when explicitly requested.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists. Relevant ones: `components/component-patterns.md`, `patterns/modal-patterns.md`, `patterns/accessibility-patterns.md` (clickable elements), `styling/styling-guide.md`. None was read in depth. None mentions model overrides.

### Architectural Decisions
None found (no ADR or DECISION markers for model overrides). Inline comments at `ProjectMembersManager.tsx:836`, `:876`, `:1281`, and in the modal at `:132-134` and `:226-228`, record the rationale for the guards.

### Derived Conventions
See "Patterns and Conventions" and "Decisions Already in the Code" above.

---

## 4. Testing Landscape

### Existing Coverage
- `projectsManagement/__tests__/ProjectMembersModelOverridePersistence.test.tsx`: opens the modal through the row menu "Override models" (lines 110, 180, 250, 397, 405-458, 553, 708), covering persist, revoke and the selection gating.
- `projectsManagement/__tests__/ProjectMembersModelFilter.test.tsx`: the model settings filter.
- `components/__tests__/ProjectMemberModelOverrideModal.test.tsx`: the modal.
- `components/projectsManagement/__tests__/ProjectMembersBulkActionsModelOverride.test.tsx`: the bulk action.
- `components/__tests__/BudgetOverrideIndicator.test.tsx`: the badge tooltip only.
- `store/__tests__/userModelOverrides.test.ts`: the store.

### Testing Framework and Patterns
Vitest with `@testing-library/react` (`render`, `screen`, `fireEvent`, `findByText`). Config is `vite.config.ts` `test.projects`.

### Coverage Gaps
No test references the model-override sign or the `modelOverride` column (grep for "custom models", "modelOverride", "ai-generate" in `__tests__`: no matches). No test covers clicking a budget cell from the members table (grep "Click to override allocation": no matches).

---

## 5. Configuration and Environment

### Environment Variables
None found for this area.

### Configuration Files
`src/constants/featureFlags.ts:67`: `USER_MODEL_OVERRIDE: 'features:userModelOverride'`.

### Feature Flags and Deployment Concerns
The flag gates the column, filter, row menu item and bulk action. No deployment or secrets concerns.

---

## 6. Risk Indicators

- Speculative: the sign's wrapper is not interactive, and `renderModelOverrideCell` receives only a boolean. A click handler needs the user. Today the cell renderer closes over no handler (it is outside the component).
- Speculative: the row click selects rows for managers (`Table.tsx:358`). A new click target without `stopPropagation` would toggle selection.
- Speculative: `openModelOverrides` shows an error toast when the load status is not `ready`. The sign appears only after a successful load, but a project switch resets the state (`:899-909`).
- The popup is an editable form (Apply, Reset), while the ticket says "shows the models selected". Whether a read-only view is wanted is not stated. No read-only mode exists today.
- The `modelOverride` column is `w-[4%]` with an empty header and no accessible name. The sign span has no `aria-label` and no keyboard focus. Guide `patterns/accessibility-patterns.md` was not checked in detail.
- Test gap: neither the sign nor the budget-cell click has coverage. Existing tests open the modal only through the row menu.
- The task hint suggests several users tables, but only one table renders the sign, so the change surface is one file (`ProjectMembersManager.tsx`) and possibly the sign markup.

---

## 7. Summary for Complexity Assessment

The sign is a single function, `renderModelOverrideCell` in `ProjectMembersManager.tsx`. It renders a non-interactive icon span for users with an override record, and it is called from one place, the `modelOverride` custom column. The popup the ticket refers to (`ProjectMemberModelOverrideModal`) is already mounted in the same component and already opens for one user through `openModelOverrides([user])` from the row menu, with state, store and API in place. The budget override reference is a `<button>` with `stopPropagation` that calls an `onOverride` callback, which sets the modal context in the same Manager. The change surface is one layer (page component and a cell), probably one or two files, with no store, API, type or config changes found to be needed.

Technical novelty is low: both the interaction pattern (button, stopPropagation, tooltip) and the target popup exist in the same file. The relevant risks are row-selection propagation, the load-status guard in `openModelOverrides`, accessibility of the new click target, and the editable nature of the popup compared with the ticket's "shows the models selected". Test posture: the modal, the persistence flow and the store are well covered, and the sign and the budget-cell click are not covered at all.

---

## 8. External References

None named by the task. EPMCDME-15082 is mentioned by key only. It is a tracker ticket outside the repository, and nothing in the code references it.
