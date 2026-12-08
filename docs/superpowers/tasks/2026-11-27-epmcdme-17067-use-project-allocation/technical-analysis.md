# Technical Research

**Task**: budget override project allocation
**Generated**: 2026-11-27
**Research path**: filesystem

---

## 1. Original Context

task_context: EPMCDME-17067 — Move "Use project allocation" to a single action in the Budget Override popup.
Description: Replace the category-level "Use project allocation" buttons with one action at the bottom-left of the per-member Budget Override popup. This gives administrators one clear way to return a member's Platform, CLI, and Premium Models limits to their default project allocations.
Acceptance criteria:
1. The popup displays exactly one "Use project allocation" action at its bottom-left, rather than an action beside each category.
2. Clicking it resets the displayed hard and soft limits for Platform, CLI, and Premium Models to the member's default project allocations, including categories that were not overridden.
3. Clicking the action alone does not persist changes. Save Override applies the resulting allocations; Cancel leaves previously saved allocations unchanged.
4. The existing ability to edit limits and save an override remains available.
Epic: EPMCDME-13283.

---

## 2. Codebase Findings

### Existing Implementations
Purpose: admin returns a member's category limits to project allocation, staged until Save.
- Per-member popup: `src/pages/settings/administration/projectsManagement/components/MemberAllocationOverrideModal.tsx` (360 lines). Footer (`:~228`) is `flex justify-end` with Cancel + Save Override only; no left-side element.
  - `handleUseProjectAllocation` (`:~190`): per category; sets draft to `budget.max_budget`/`soft_budget`, adds category to `clearedCategories`. Returns early unless the saved allocation has `allocation_mode === 'fixed'`, so non-overridden categories are not touched (differs from AC2).
  - `handleRevertProjectAllocation` / `handleCategoryAction`: toggles to "Undo" (restores `initialDraft`).
  - `getAllocationState` gives 'override' | 'project' | 'pending-project'; `hasAnyOverride` drives the card action row.
  - `getChangedCategories`: a category is changed if in `clearedCategories` or draft differs from `initialDraft`. `isDirty` enables Save. Validation skips cleared categories.
  - `handleSubmit`: for each changed category builds an update with `removeOverride: clearedCategories.includes(category)`. Nothing persists until Save; Cancel calls `onHide`. State resets on `[userId, visible]` (`useEffect`).
  - Initial draft is the member's allocation, else the budget value; hard limit is capped at available capacity (`getAvailableCapacity`, excludes other users' fixed allocations).
- Shared card `components/projectsManagement/BudgetOverrideCategoryCard.tsx`: renders the per-category button (`:~136-150`), label 'Use project allocation' or 'Undo' for 'pending-project' (`:106`), a status badge (Override/Mixed), and `hasActionRow` grid rows (`sm:row-span-6` vs `-5`). Props `onCategoryAction`, `allocationState`, `hasActionRow`, `resetDisabled`.
- `components/projectsManagement/BudgetOverrideCategoryTable.tsx`: grid wrapper; `hasActionRow` toggles row template.
- Bulk popup `components/projectsManagement/BulkBudgetOverrideModal.tsx` (553 lines) uses the same card/table, with its own `toggleProjectAllocation` and `pendingProject`; per-category button via `onCategoryAction` (`:513`); footer (`:~428`) also right-aligned Cancel/Save. The task names only the per-member popup.
- Persistence: `projectsManagement/ProjectMembersManager.tsx:758-785` `handleOverrideMember` loops updates sequentially; `removeOverride` calls `projectBudgetsStore.clearMemberOverride`, else `overrideMemberAllocation`. Modal mounted at `:1197`. Bulk path: `components/projectsManagement/ProjectMembersBulkActions.tsx:225` handles `removeOverride`.
- Other touched code: `BudgetOverrideIndicator.tsx`, `UserBudgetsCell.tsx` (show override state in the member list; not buttons).

### Decisions Already in the Code
- Reset to project allocation is staged via `clearedCategories` and applied on Save as `removeOverride` (clear override), not as a PUT of project values. Reason: none found. (Pattern comment in Card `:99`.)
- "Project allocation" value = `budget.max_budget`/`soft_budget` of the project budget for the category (`MemberAllocationOverrideModal.tsx` `handleUseProjectAllocation`).
- The reset action is offered only for categories with a saved fixed override; the action toggles to Undo.
- Footer convention: `Popup footerContent` with `flex w-full items-center justify-end`; Button sizes `ButtonSize.SMALL`, secondary/primary variants.
- The card is shared by two modals, so card prop changes affect Bulk.

### Task Statements Checked Against the Code
- "category-level 'Use project allocation' buttons": holds (Card button, both modals).
- "exactly one action at bottom-left": no left slot exists in the footer; Bulk modal not named, and keeps its per-category buttons if the card is left unchanged (keeps mechanism in place: Bulk modal and its tests).
- "including categories that were not overridden": contradicted for current behavior (early return for non-'fixed' categories, `handleUseProjectAllocation`).
- "does not persist until Save / Cancel leaves unchanged": holds for the current staged mechanism (`handleSubmit`, `onHide`).
- "default project allocations" for the member: unverified whether it means the project budget's max/soft (what the code uses) or a computed per-member default share; nothing else found in the UI. Backend contract is outside this repo.
- Behavior of `clearMemberOverride` on a category with no override: unverified (backend, outside repo).

### Consumers of Changed Contracts
- `BudgetOverrideCategoryCard` props (`onCategoryAction`, `hasActionRow`, `allocationState`, `resetDisabled`): `MemberAllocationOverrideModal.tsx`, `BulkBudgetOverrideModal.tsx:480-516`.
- `BudgetOverrideCategoryTable` `hasActionRow`: both modals.
- `MemberAllocationOverrideUpdate.removeOverride`: `ProjectMembersManager.tsx:762`; the Bulk type is separate (`BulkBudgetOverrideModal.tsx:36-38`).
- Test consumers: `components/projectsManagement/__tests__/BulkBudgetOverrideModal.test.tsx:314-459` (queries 'Use project allocation' and 'Undo' by label); `ProjectMembersBulkActions*.test.tsx` (`removeOverride`).

### Architecture and Layers Affected
UI component layer (admin projectsManagement modals and shared cards); store call via `ProjectMembersManager` callback (unchanged interface).

### Integration Points
`projectBudgetsStore.clearMemberOverride` / `overrideMemberAllocation`; `Popup` and `Button` shared components.

### Patterns and Conventions
Local `useState` drafts, Tailwind classes, `cn`, per-category maps keyed by `BudgetCategory`; `CATEGORIES` constant.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (components/component-patterns.md, patterns/modal-patterns.md, styling); not read in depth. Nothing found specific to budget overrides.

### Architectural Decisions
None found (grep of budget override files showed only the Card comment at `:99`).

### Derived Conventions
See Section 2.

---

## 4. Testing Landscape

### Existing Coverage
- `projectsManagement/components/__tests__/MemberAllocationOverrideModal.test.tsx`: 5 tests (Cancel/Save present, no Reset budget usage, header name fallbacks, capacity cap). No test of the reset/Undo flow for this modal.
- `BulkBudgetOverrideModal.test.tsx` covers its reset/Undo flows.
- `ProjectMembersBudgetPermissions.test.tsx`, `ProjectMembersBulkActions*.test.tsx` touch overrides.

### Testing Framework and Patterns
Vitest + Testing Library, `userEvent`, `vi.fn` props, label queries (`getByLabelText`). Tests only when explicitly requested (AGENTS.md).

### Coverage Gaps
Per-member reset, Undo, save payload with `removeOverride`, and Cancel are untested.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.
### Configuration Files
None relevant.
### Feature Flags and Deployment Concerns
None found (searched the modal files).

---

## 6. Risk Indicators

- Shared card: per-category button remains in `BudgetOverrideCategoryCard` and the Bulk modal, which tests assert (`BulkBudgetOverrideModal.test.tsx:314+`); see Task Statements. Speculative: changing the card could affect Bulk.
- Existing per-category reset mechanism is kept in place in Bulk (see Consumers).
- AC2 differs from current early-return for non-fixed categories; Speculative: save payload for non-overridden categories (`removeOverride` on a category with no override) is untested and its backend behavior unverified.
- Meaning of "default project allocation" is ambiguous (project budget limits vs per-member default).
- Interaction of single action with validation, `isDirty`, `clearedCategories`, capacity cap (hard limit capped at available capacity in initial draft but project value is not capped).
- Per-member modal has almost no tests for this flow.

---

## 7. Summary for Complexity Assessment

Change surface is mainly one component, `MemberAllocationOverrideModal.tsx` (footer plus the reset handlers), with possible touches to the shared `BudgetOverrideCategoryCard`/`Table` (action-row layout props) that are also used by `BulkBudgetOverrideModal`. No new API or store contract is involved; persistence goes through existing `handleOverrideMember` and the `removeOverride` flag.

Pattern novelty is low: the staged-reset mechanism (`clearedCategories`, Undo) already exists per category; the existing implementation differs from the criteria in scope (all categories, including non-overridden) and placement (footer left). Test posture is thin for the per-member modal (5 tests, none on reset) though the Bulk modal has detailed reset tests that depend on the shared card.

Key risks are the shared-card blast radius, unverified backend behavior when clearing an override that does not exist, and ambiguity in what "default project allocation" means.

---

## 8. External References

None named by the task
