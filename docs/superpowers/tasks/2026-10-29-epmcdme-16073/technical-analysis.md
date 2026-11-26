# Technical Research

**Task**: project members bulk budget override
**Generated**: 2026-10-29
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-16073 (Bug): Summary: Bulk budget override modal on Project Members page has no "Use project allocation" button to remove budget override for selected users.
Description: The bulk budget override modal on the Project Members page does not provide a "Use project allocation" button. Users cannot remove the budget override for several selected members at once and return them to the project allocation.
Preconditions: user is maintainer or project admin; project has a budget with member allocations; one or more members have a budget override.
Steps: open project's Members page; select one or more members with a budget override; open the bulk budget override modal; look for a "Use project allocation" button.
Expected: the bulk modal shows a "Use project allocation" button. Selecting it removes the budget override for all selected members; each returns to their project allocation (equal share), as defined for clearing an override.
Actual: no such button; the only reset action is "Reset budget usage for N users" (modal titled "Budget Override — 84 users"). The single-user budget override modal already has a "Use project allocation" button.
Affected: Project Members page, bulk budget override modal, member budget override flow.
Acceptance Criteria:
1. The bulk budget override modal shows a "Use project allocation" button when members are selected.
2. Selecting it clears the budget override for every selected member.
3. After the action, each selected member's Budget Allocations show the project allocation and no "Overridden" indicator.
4. The action does not change members who are not selected.
5. Users without permission to edit member budgets cannot use the button.
Note: reuse how the single-user modal implements "Use project allocation" and check whether a bulk API endpoint exists.

---

## 2. Codebase Findings

Base dir `B` = `src/pages/settings/administration`.

### Existing Implementations
- `B/components/projectsManagement/BulkBudgetOverrideModal.tsx` — the bulk modal. Props: `users, budgets, budgetAllocationLookup, onHide, onSubmit(updates[]), onResetUsage?`. Footer has only "Reset budget usage for N users" (shown if `onResetUsage`), Cancel, Save. Builds `{budgetId,userId,payload}` per user per category. Renders `BudgetOverrideCategoryCard` with `hasActionRow={false}`, passes `allocationState={getAllocationState(value)}` (can be `mixed`) and no `onCategoryAction`.
- `B/components/projectsManagement/ProjectMembersBulkActions.tsx` — hosts the modal (rendered only when `canManageBudgets`). `onSubmit` loops sequentially over updates calling `projectBudgetsStore.overrideMemberAllocation(..., true)`, collects failed user ids, shows success/partial/failure toasts, then `finishBudgetAction()` (refresh via `onBudgetsChanged`, close popup). Comment: "Backend rebalances after every PATCH, so these updates must be sequential."
- `B/projectsManagement/components/MemberAllocationOverrideModal.tsx` — single-user modal. Per-category "Use project allocation" is NOT a footer button; it lives in `BudgetOverrideCategoryCard.tsx` (line ~103: label `'Use project allocation'`, or `'Undo'` when state is `pending-project`; shown only when `onCategoryAction` is set and state is `override`/`pending-project`). Modal tracks `clearedCategories`; on save, each update carries `removeOverride: clearedCategories.includes(category)`.
- `B/projectsManagement/ProjectMembersManager.tsx` ~L667-678 — single-user submit handler: if `removeOverride` calls `projectBudgetsStore.clearMemberOverride(budgetId, userId, true)`, else `overrideMemberAllocation`. Sequential, silent, error surfaced by one toast.
- `src/store/projectBudgets.ts` — `clearMemberOverride(budgetId, userId, silent)` -> `DELETE v1/admin/project-budgets/{budgetId}/members/{userId}/override`; `overrideMemberAllocation` -> `PATCH v1/admin/project-budgets/{budgetId}/members/{userId}`.
- Bulk API: none found. The only per-member endpoints are the two above; no `bulk` identifier in `src/store/projectBudgets.ts`. Backend (not in this repo) cannot be inspected, so a bulk endpoint's absence on the server is unconfirmed.
- Indicator UI: `B/projectsManagement/components/BudgetOverrideIndicator.tsx`, `UserBudgetsCell.tsx` (the "Overridden" display in Budget Allocations).

### Architecture and Layers Affected
Component layer (bulk modal + card), container (`ProjectMembersBulkActions`), Valtio store (`projectBudgetsStore`, reuse only), HTTP via `src/utils/api.ts`.

### Integration Points
Members page `ProjectMembersManager.tsx` computes `canManageBudgets = showBudgets && (isMaintainer || canManageProject)` (L316) and passes to `ProjectMembersBulkActions`; `canResetBudgets` additionally requires maintainer. `validateBulkAction` toasts "You do not have permission" for unauthorized `overrideBudgets`. `onBudgetsChanged` refreshes allocations.

### Patterns and Conventions
Sequential awaits with `// eslint-disable-next-line no-await-in-loop`; `silent=true` store calls with component-level toasts; per-user failure aggregation; `Button` with `ButtonSize.SMALL`, `ButtonType.SECONDARY` in Popup `footerContent`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (patterns/state-management.md, components/component-patterns.md, development/api-integration.md, testing/testing-patterns.md apply). Not read in depth.

### Architectural Decisions
Inline comments: backend rebalances after each request, so budget writes must be sequential.

### Derived Conventions
Store owns HTTP; components receive handlers as props; permission gating happens in the container by conditional render/prop omission (see `onResetUsage` only passed when `canResetBudgets`).

---

## 4. Testing Landscape

### Existing Coverage
- `B/components/projectsManagement/__tests__/BulkBudgetOverrideModal.test.tsx` — non-mixed/mixed field behavior; no footer-button tests seen.
- `B/components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx` — container.
- `B/projectsManagement/components/__tests__/MemberAllocationOverrideModal.test.tsx` — single modal incl. clear flow.
- `B/projectsManagement/__tests__/ProjectMembersBudgetPermissions.test.tsx`, `ProjectMembersSpending.test.tsx`, `B/__tests__/ProjectDetailsPage.test.tsx`.

### Testing Framework and Patterns
Vitest + React Testing Library (`unit` and `integration` projects); store mocked in component tests. Tests only to be written when explicitly requested (AGENTS.md).

### Coverage Gaps
No tests for a bulk clear-override path (does not exist yet).

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
None relevant.

### Feature Flags and Deployment Concerns
`showBudgets` gate on the members page; no flags specific to this area.

---

## 6. Risk Indicators

- Speculative: the single-user "Use project allocation" is a per-category card action plus deferred save, not a footer button; the bulk card passes `hasActionRow={false}` and no `onCategoryAction`, so the ticket's "button" design (modal-level vs per-category, immediate vs on Save) is unspecified.
- Speculative: no bulk endpoint in the client; clearing N users x M categories means N*M sequential DELETE calls (84 users x 3 categories = up to 252 requests), slow with partial-failure possibility. Server-side bulk existence not verifiable here.
- Backend rebalances after each request, so ordering and partial failure leave mixed state; failure reporting should follow the existing per-user aggregation.
- Users without an override in some categories: DELETE on a non-overridden member may error; behavior unknown.
- Permission (AC5): modal only mounts under `canManageBudgets`, but a new handler should still be gated via the same prop pattern.
- `getAllocationState` returns `mixed` for bulk; mixed selection semantics must be decided.

---

## 7. Summary for Complexity Assessment

The change is confined to the frontend: `BulkBudgetOverrideModal.tsx` (new button/handler prop), `ProjectMembersBulkActions.tsx` (handler looping over selected users and budgets), and optionally the shared `BudgetOverrideCategoryCard.tsx`. The store already exposes `clearMemberOverride` (DELETE per member per budget), so no new store method is strictly needed. No bulk API exists in the client, so the fan-out is sequential per user and category, following the existing PATCH loop pattern.

Technical novelty is low; the pattern (sequential loop, per-user failure toasts, refresh via `finishBudgetAction`) is established in the same file. The main ambiguity is UX: the single-user variant is a per-category card action with deferred save, while the ticket asks for a modal-level button. Test coverage exists for the modal and container but not for any clear-override bulk path.

Key risks are request volume, partial failures, clearing non-overridden members, and permission gating. Overall a small-to-medium frontend change with 3-4 source files plus tests.

---

## 8. External References

None named by the task
