# EPMCDME-16073: Per-budget "Use project allocation" in the bulk budget override modal

## Problem

The bulk modal "Budget Override — N users" cannot remove overrides in a per-budget way. The first implementation (commits 7de4af5ef, 423dd537c) added one footer button that immediately clears every override of every budget type for all selected members. The single-user modal works differently: each budget section has its own "Use project allocation" control, and the change is applied on Save. The bulk modal must behave the same way.

Paths below are under `src/pages/settings/administration/`.

## Reference behavior (single-user)

`projectsManagement/components/MemberAllocationOverrideModal.tsx` (`handleUseProjectAllocation`, `handleRevertProjectAllocation`, `handleCategoryAction`) with `components/projectsManagement/BudgetOverrideCategoryCard.tsx` (action row, ~L98-148). Each card shows a secondary button in a row under the budget heading, labelled "Use project allocation", or "Undo" once pressed. Pressing it only changes form state. The delete happens on Save, via a `removeOverride` flag on the update.

## Behavior

1. **Control.** Each of the three budget sections (Platform, CLI, Premium Models) in `components/projectsManagement/BulkBudgetOverrideModal.tsx` has its own control, reusing the card's existing `onCategoryAction` action row, with the same label ("Use project allocation") and the same placement (row between heading and Hard Limit field). The bulk modal stops passing `hasActionRow={false}`; the table's `hasActionRow` is true when at least one section shows the control.
2. **Visibility.** The control shows for a budget type when at least one selected member has an override in it (card state `override`, or `mixed` when only some do), or when it is pending (shows "Undo"). It is hidden when no selected member has an override in that type. The card currently shows the button only for `override` and `pending-project`; it is extended to `mixed`. Single-user behavior is unchanged.
3. **Pressing it (form state, that budget only).** The section is marked pending-project and its Hard and Soft fields are set to the project budget values (`budget.max_budget`, `budget.soft_budget`, as the single-user modal does). Any draft edits and errors in that section are discarded, and it no longer counts as dirty for validation. The Override or Mixed badge is not shown while pending. Other sections, and the shared override reason, are untouched.
4. **Undo.** Pressing "Undo" removes the pending mark and restores that section to its pre-press state, including discarding edits in that section. Other sections are untouched.
5. **Disabled.** The control is disabled while a save is in progress. It is not otherwise disabled.
6. **Save.** Save is enabled when any section is dirty or any section is pending-project, and no section has validation errors. On Save:
   - For each pending-project budget, `projectBudgetsStore.clearMemberOverride(budgetId, userId, true)` is called only for selected members whose allocation in that budget is `fixed`. Members with no override there are skipped without a request.
   - For each dirty, non-pending budget, the existing PATCH update is sent for every selected member, exactly as today.
   - Budgets that are neither pending nor dirty produce no request. Pending clearing in one budget never changes or sends anything for another budget.
   - Requests run sequentially (the backend rebalances after each one), following the existing loop and its `no-await-in-loop` convention. The update list carries an optional `removeOverride` flag, as in the single-user flow.
   - Failures are aggregated per user across both kinds of request. The existing success, partial and failure toasts are reused. `finishBudgetAction()` runs afterwards, also on partial failure.
7. **Reset on open.** All pending marks are cleared whenever the modal opens, like the other draft state. Closing with Cancel discards pending marks and sends nothing.
8. **Preserved.** Mixed-value fields (placeholder "Mixed", remain unchanged unless edited, the clear-on-focus logic) and the "Override" and "Mixed" badges in non-pending sections are unchanged. "Reset budget usage for N users" stays in the footer, unchanged.
9. **Removed.** The footer "Use project allocation" button, its `ConfirmationModal` and confirming state, the `onUseProjectAllocation` prop, and `handleUseProjectAllocation` in `components/projectsManagement/ProjectMembersBulkActions.tsx`, including the "None of the selected users have a budget override" toast. No confirmation dialog is used, as in the single-user flow, because nothing is destructive until Save.
10. **Permission.** Unchanged. The modal mounts only when `canManageBudgets` is true, so the controls exist only for authorized users.

## Acceptance criteria

1. Each budget section shows its own "Use project allocation" control when at least one selected member has an override in that budget, and none when no one does.
2. There is no "Use project allocation" button in the footer.
3. Pressing a section's control changes only that section: fields show project values, badge is cleared, and the other two sections are unchanged.
4. The control turns into "Undo", which restores that section only.
5. Nothing is sent until Save, and Cancel sends nothing.
6. Save with only budget X pending sends DELETE only for selected members overridden in X, and nothing for other budgets.
7. Pending in one budget combined with edits in another sends DELETEs for the first and PATCHes for the second.
8. Members with no override in a pending budget get no request.
9. Afterwards the selected members show the project allocation and no "Overridden" indicator in the cleared budgets. Unselected members are untouched.
10. A failure for some members yields the partial-failure toast naming them, and the rest are still processed.
11. Save is enabled when only a pending-project section exists.

## Non-goals

- No bulk backend endpoint and no change to the backend contract.
- No change to the single-user modal's behavior or to the card's existing single-user states.
- No footer "Use project allocation" button and no confirmation dialog.
- No change to "Reset budget usage" or to the PATCH payload shape.
- No parallelization and no automatic retry.
- No tests unless separately requested.

## Notes and risks

- Request volume is unchanged in kind: up to members x budgets sequential requests (for example 84 x 3), reduced by sending only overridden pairs.
- For a mixed section, the project values shown after pressing are the budget's values, not a per-user share, matching the single-user modal.
- Partial failure leaves a mix of cleared and still-overridden members. The post-save refresh shows the true state.
- Existing tests for the modal and container that assert the footer button or `onUseProjectAllocation` will need updating when tests are requested.
