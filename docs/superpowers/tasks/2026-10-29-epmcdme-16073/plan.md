# EPMCDME-16073 Per-budget "Use project allocation" (bulk modal) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the footer "Use project allocation" button (commits 7de4af5ef, 423dd537c) with per-budget-section controls in the bulk budget override modal. Pressing marks a section pending (form state only); the DELETE happens on Save.

**Architecture:** `BudgetOverrideCategoryCard` already renders the action row via `onCategoryAction`; extend it to show for `mixed`. `BulkBudgetOverrideModal` tracks a `pendingProject` set per category, builds updates with a `removeOverride` flag (only for `fixed` members of pending budgets), and enables Save when dirty or pending. `ProjectMembersBulkActions.onSubmit` routes `removeOverride` updates to `projectBudgetsStore.clearMemberOverride(budgetId, userId, true)`, else `overrideMemberAllocation`, in the same sequential loop with the same per-user toasts.

**Spec:** `/Users/yevhen_slyva/codemie-dev/codemie-ui/docs/superpowers/tasks/2026-10-29-epmcdme-16073/spec.md`

Commit per task using the repository's existing convention. Base dir `B` = `src/pages/settings/administration`.

## Global Constraints

- No tests (not requested). Verify with `npx tsc --noEmit` after the last task (run `npm ci` first if the install is stale). Formatting is automatic.
- No store change, no new endpoint, no parallelization or retry; keep `// eslint-disable-next-line no-await-in-loop`.
- Do not change `B/projectsManagement/components/MemberAllocationOverrideModal.tsx`, "Reset budget usage", or the PATCH payload shape. Single-user card states stay as they are.
- Label exactly "Use project allocation" / "Undo". No confirmation dialog.

## Review Focus

- Pressing affects only its own section; Undo restores only that section; reset on open and Cancel discard pending marks.
- Save enabled when only pending; DELETE only for `fixed` members of pending budgets; pending budgets never also send PATCH.
- Footer button, `ConfirmationModal`, confirming state, `onUseProjectAllocation` prop and `handleUseProjectAllocation` fully gone (no unused imports).

---

### Task 1: Show the card action for mixed state

**Files:** Modify `B/components/projectsManagement/BudgetOverrideCategoryCard.tsx` (L98-103).

Test-first: no — repo rule: tests only when requested; would assert the action button renders for `allocationState="mixed"` when `onCategoryAction` is set.

- [ ] Extend the show-button condition (L101) to also include `allocationState === 'mixed'`. Keep label logic (`Undo` only for `pending-project`). Single-user modal never passes `mixed`, so it is unaffected.

### Task 2: Per-section pending state in the bulk modal

**Files:** Modify `B/components/projectsManagement/BulkBudgetOverrideModal.tsx`.

Test-first: no — repo rule; would assert pressing a section's control sets project values and shows "Undo" while other sections stay unchanged.

- [ ] **Step 1 (state):** Add `pendingProject: Partial<Record<BudgetCategory, true>>` state and a `snapshot` is not needed: draft values in `pending[category]` are preserved separately. On press, store the section's current draft in a `savedDrafts` ref/state keyed by category, then reset `pending[category]` max/soft fields to clean (`maxDirty/softDirty` false, empty). Reason field (shared) untouched. On Undo, restore the saved draft for that category and remove the pending mark. Clear both in the `visible` effect (L280-289), where `setConfirmingProjectAllocation(false)` is replaced by resetting these.
- [ ] **Step 2 (display and validation):** In `getAllocationState` (L183-190) return `'pending-project'` first when the category is pending. In the card's `maxValue`/`softValue`, when pending use `String(budget.max_budget)` / `String(budget.soft_budget)` for that category's budget; pass `maxDirty`/`softDirty` false and `maxError`/`softError` undefined when pending. In `categoryDirty` (L192-206) and thus `validationByCategory`, treat pending categories as not dirty (no errors, no PATCH).
- [ ] **Step 3 (card wiring):** Pass `onCategoryAction` toggling pending/Undo per category, only when `getAllocationState` is not `project` (i.e. override, mixed or pending); disable via existing card prop if available, else guard the handler with `isSubmitting` (spec: disabled while saving). Replace `hasActionRow={false}` on the card with the default, and on `BudgetOverrideCategoryTable` (L438) pass `hasActionRow` true when any visible category's state is not `project`.
- [ ] **Step 4 (save):** `isPendingAny = Object.keys(pendingProject).length > 0`. Save button disabled condition (L425) becomes `isSubmitting || (!isDirty && !isPendingAny) || hasInvalidPendingCategory`; same guard at top of `handleSubmit` (L335). In the `updates` build (L336-354): for a pending category emit, for users whose `budgetAllocationLookup?.[user.id]?.[value]?.allocation_mode === 'fixed'`, `{ budgetId, userId, payload: {}, removeOverride: true }`; for dirty non-pending categories keep the existing PATCH entries. Make `payload` required-but-unused for removals or make it optional; add `removeOverride?: boolean` to `BulkBudgetOverrideUpdate` (L31-35) and export the interface if the container needs the type.

### Task 3: Remove the footer button, dialog and prop from the modal

**Files:** Modify `B/components/projectsManagement/BulkBudgetOverrideModal.tsx`.

Test-first: no — removal only; repo rule on tests.

- [ ] Remove the `ConfirmationModal` import (L7), `onUseProjectAllocation` prop (L48, L157), `confirmingProjectAllocation` state (L161), `handleConfirmProjectAllocation` (L364-373), the footer button block (L398-407, simplify the left wrapper to render only `onResetUsage ? <Button .../> : <span />`), and the `ConfirmationModal` render (L514-523).

### Task 4: Container update and handler removal

**Files:** Modify `B/components/projectsManagement/ProjectMembersBulkActions.tsx`.

Test-first: no — repo rule on tests.

- [ ] **Step 1:** Delete `handleUseProjectAllocation` (L176-217) and the `onUseProjectAllocation` prop (L293), including the "None of the selected users have a budget override" toast. Keep `toaster` import (still used by Save).
- [ ] **Step 2:** In the `onSubmit` loop (L264-292), destructure `removeOverride`; in the `try`, call `projectBudgetsStore.clearMemberOverride(budgetId, userId, true)` when set, else the existing `overrideMemberAllocation(...)`. Update the comment to "PATCH/DELETE". Keep toasts and `finishBudgetAction()` unchanged (already runs after partial failure).

### Task 5: Type-check

**Files:** none.

Test-first: no — verification step only.

- [ ] Run `npx tsc --noEmit` and fix any type or unused-import errors in the three modified files. Existing tests asserting the footer button or `onUseProjectAllocation` are expected to be stale; do not edit them (tests not requested).
