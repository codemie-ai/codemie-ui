# EPMCDME-17067 Single "Use project allocation" action Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the per-category reset buttons in the per-member Budget Override popup with one footer-left "Use project allocation" / "Undo" button, staged until Save.

**Architecture:** Only `MemberAllocationOverrideModal.tsx` changes. The existing `clearedCategories` set keeps feeding `removeOverride`. A new `resetActive` flag drives the button label. A new `resetSnapshot` (draft, touched, clear set) drives Undo. Non-overridden categories are restored to `initialDraft` and never enter the clear set.

**Tech Stack:** React, TypeScript, Vitest, Testing Library, `userEvent`.

**Spec:** `spec.md` in this directory (technical-analysis.md alongside). Commit per task using the repository's existing convention (ticket key EPMCDME-17067).

## Global Constraints

- Source edits only in `src/pages/settings/administration/projectsManagement/components/MemberAllocationOverrideModal.tsx`. Do not edit `BudgetOverrideCategoryCard`, `BudgetOverrideCategoryTable`, `BulkBudgetOverrideModal`, the store or `ProjectMembersManager`.
- Reset value is the project budget `max_budget` / `soft_budget`, not capped by free capacity.
- Labels are exactly "Use project allocation" and "Undo". The word "backend" must not appear in user-facing text.
- Note text is exactly "<Categories> will return to the project allocation when you save. Final limits are confirmed after saving." with Categories as "Platform", "Platform and CLI" or "Platform, CLI and Premium Models" (table order).
- Tests go in `src/pages/settings/administration/projectsManagement/components/__tests__/MemberAllocationOverrideModal.test.tsx`; the existing 5 tests and `BulkBudgetOverrideModal.test.tsx` must still pass.

## Review Focus

- Member with no saved fixed override: no reset button, and Save stays as before (Task 1).
- Non-overridden category whose prefilled hard limit was capped by free capacity: after the click, Save must not send it or block on "Maximum available" (Task 3).
- Undo after every cleared category was edited or reverted (empty clear set, note gone): still restores the pre-click state (Task 3).
- Reverting only one field of a cleared category: category leaves the clear set; the other field keeps the project value (Task 3).
- Stale snapshot: second reset cycle after Undo or after reopening must not restore old values (Task 2).
- "Enforce member spend limits" is a project-level switch (`enforce_member_spend_limits`), and the modal does not receive it (spec: no new prop). Check that the whole flow works for a project with it ON and with it OFF (Tasks 1-4):
  - Visibility, click, Undo, edit, per-field Revert, note text and the Save payload (`removeOverride: true` only for cleared categories) are identical in both states. Confirm no code path reads the flag or branches on it.
  - The reset value shown is the project `max_budget` / `soft_budget` in both states, uncapped. After Save the Members page may show different numbers: with the switch ON the backend uses an equal split; with it OFF the hard limit equals the project max but the soft limit is still a per-member share. This is expected (spec Decisions), and the note says "Final limits are confirmed after saving".
  - A member's individual override is enforced in both states, so a member who keeps a fixed override after a partial reset (2 of 3 categories cleared) must still be limited by it.
  - The Stage 7 browser check runs on one project with the switch ON and one with it OFF and compares the Members page after Save for both.

## Test fixtures (shared by Tasks 1-4)

Add to the test file a `makeBudget(category, id)` helper (`max_budget: 100`, `soft_budget: 80`, `member_allocations: []`) and three budgets platform/cli/premium_models. Allocations for `john_doe`: platform and cli `allocation_mode: 'fixed'` with `allocated_max_budget: 40`, `allocated_soft_budget: 20`; premium_models `allocation_mode: 'equal'` with 100/80, with another user holding a fixed 30 hard allocation in premium_models so its prefilled hard limit is capped to 70. Inputs are found by label (`Hard Limit ($)` appears once per card; query within the card via `getAllByLabelText` indexed in table order platform, cli, premium_models).

### Task 1: Footer button and removal of per-category buttons

**Files:**
- Modify: `MemberAllocationOverrideModal.tsx:283-347` (footer, table/card props)
- Test: the test file above

**Interfaces:**
- Produces: `hasSavedOverride: boolean` (true when any category in `userAllocationsByCategory` has `allocation_mode === 'fixed'`, computed from saved data only, not the clear set).

Test-first: yes — a test renders the modal with fixed overrides and expects exactly one `button` named "Use project allocation" and no "Undo"; a second test with `userAllocationsByCategory: null` expects none. Both fail today because buttons render per card (and none appear in the footer).

- [ ] **Step 1:** Add the fixtures and the two visibility tests (AC1); run `npx vitest run <test file>` and confirm they fail.
- [ ] **Step 2:** In the footer container, render the reset `Button` (`ButtonSize.SMALL`, `ButtonType.SECONDARY`, `disabled={isSubmitting}`) at the left, with Cancel/Save grouped on the right (`justify-between`). Show it only when `hasSavedOverride`. For now its `onClick` calls the handler from Task 2 (stub it as a no-op in this task if needed).
- [ ] **Step 3:** Stop passing `onCategoryAction` and `resetDisabled`; pass `hasActionRow={false}` to both `BudgetOverrideCategoryCard` and `BudgetOverrideCategoryTable`. Delete `handleCategoryAction` and `handleRevertProjectAllocation`; keep `getAllocationState` and `allocationState` as today.
- [ ] **Step 4:** Run the test file; all pass. Commit.

### Task 2: Click, Undo, snapshot and label

**Files:**
- Modify: `MemberAllocationOverrideModal.tsx` (state near `:75-81`, reset `useEffect` `:119-130`, `handleUseProjectAllocation` `:247-261`)
- Test: the test file above

**Interfaces:**
- Consumes: `hasSavedOverride` (Task 1).
- Produces: state `resetActive: boolean`, `resetSnapshot: { draft: Draft; touched: Touched; cleared: BudgetCategory[] } | null`; `handleToggleProjectAllocation(): void` wired to the footer button; label is "Undo" when `resetActive`, else "Use project allocation".

Test-first: yes — tests expect (a) after click the overridden categories' inputs show 100/80 and the premium_models category shows its initial values (70/80), label reads "Undo"; (b) after typing "55" in platform hard limit, then click, then Undo, platform shows 55 again and label is "Use project allocation"; (c) edits made after the click are discarded by Undo; (d) `onSubmit` is not called by click, Undo or Cancel. All fail until implemented.

- [ ] **Step 1:** Write tests (a)-(d) (AC2, AC3, AC4 staging) and confirm they fail.
- [ ] **Step 2:** Rewrite `handleUseProjectAllocation` as the toggle. When `resetActive` is off: store the snapshot of `draft`, `touched`, `clearedCategories`; set `resetActive`; for each category with a saved fixed override set draft to project `max_budget`/`soft_budget` and add to the clear set; for every other category set draft to `initialDraft[category]`; reset touched flags to false for all three and clear `errors`. Remove the `'fixed'` early return. When `resetActive` is on: restore draft, touched and clear set from the snapshot, clear `errors`, drop the snapshot, set `resetActive` false.
- [ ] **Step 3:** In the `[userId, visible]` effect and after a successful Save, set `resetActive` false and snapshot null.
- [ ] **Step 4:** Run the test file; all pass. Commit.

### Task 3: Save payload, edit and per-field revert rules

**Files:**
- Modify: `MemberAllocationOverrideModal.tsx:196-217` (`updateField`, `revertField`)
- Test: the test file above

**Interfaces:**
- Consumes: `resetActive`, `clearedCategories` (Task 2).
- Produces: `updateField` and `revertField` remove their category from `clearedCategories`; `resetActive` and the snapshot are untouched by them.

Test-first: yes — tests expect (a) click then Save calls `onSubmit` once with updates for platform and cli only, each with `removeOverride: true`, and nothing for premium_models, and no "Maximum available" error shown (AC4, AC5); (b) after click, typing in the platform hard limit then Save sends platform with `removeOverride: false` and the typed value, cli with `removeOverride: true`, and the button still reads "Undo" (AC7); (c) after click, `getAllByRole('button', { name: 'Revert' })` clicked for both fields of platform, then Save sends no `removeOverride: true` for platform (AC8); (d) editing and reverting every cleared category leaves label "Undo", and clicking Undo restores the pre-click values (AC9); (e) after Undo with typed edits in premium_models, Save sends it with `removeOverride: false` (AC5); (f) Save without ever using the button behaves as before (AC10). (b), (c), (d) fail until the edit/revert rules exist.

- [ ] **Step 1:** Write tests (a)-(f) and confirm the relevant ones fail.
- [ ] **Step 2:** In `updateField` and `revertField`, also `setClearedCategories((current) => current.filter((item) => item !== category))`.
- [ ] **Step 3:** Run the test file; all pass (the validation skip at `:161` and `removeOverride` at `:236` need no change). Commit.
- [ ] **Step 4:** Confirm by grep that `MemberAllocationOverrideModal.tsx` contains no reference to `enforce_member_spend_limits`. The Save payload is the same for projects with the switch ON and OFF, so no per-flag unit test is added; the browser check for both states is in Review Focus (Stage 7).

### Task 4: "Resets on save" note

**Files:**
- Modify: `MemberAllocationOverrideModal.tsx:347-354` (below `BudgetOverrideCategoryTable`, above the reason `Input`)
- Test: the test file above

**Interfaces:**
- Produces: `CATEGORY_LABELS: Record<BudgetCategory, string>` (`platform: 'Platform'`, `cli: 'CLI'`, `premium_models: 'Premium Models'`); `formatResetNote(cleared: BudgetCategory[]): string` returning the exact spec text, categories ordered by `CATEGORIES`, joined with ", " and a final " and ".

Test-first: yes — tests expect the exact note text after click with one cleared category (platform fixed only), two (platform and cli) and three; the note is absent before the click and absent once all cleared categories are edited; its text does not match `/backend/i` (AC6). All fail because no note exists.

- [ ] **Step 1:** Write the note tests (cover the 1 and 3 category cases through different fixtures) and confirm they fail.
- [ ] **Step 2:** Render a `<p>` with the note when `clearedCategories.length > 0`, using small muted text classes consistent with nearby Tailwind usage.
- [ ] **Step 3:** Run the test file and `BulkBudgetOverrideModal.test.tsx` separately; all pass. Commit.

## Self-review notes

- Negative constraints: shared card/table/Bulk/store untouched (Global Constraints; Tasks 1-4 edit only the modal); no persistence on click or Undo (Task 2 test d); no "backend" in copy (Task 4); no capping of the reset value and no validation change (Task 2 step 2, Task 3 test a); no clear call for non-overridden categories (Task 2 step 2, Task 3 test a).
- AC11 is met by the tests in Tasks 1-4. Bulk modal follow-up and ticket-owner confirmations remain recorded in the spec Risks.
