# Disable the model-override sign under the row-menu condition (MR !2475 thread)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The sign in `renderModelOverrideCell` is disabled under the same condition as the row-menu "Override models" item, with that condition in one shared helper.

**Architecture:** Add one module-level predicate in `ProjectMembersManager.tsx` (beside `isModelSettingsFilterActive`, `:225`; repo convention for page-local pure helpers). The menu item (`:1035`) and the sign both call it. The bulk toolbar (`:1143`) is not touched.

**Tech Stack:** React, TypeScript, Vitest, Testing Library.

**Spec:** requirements inline (MR thread, kostiantyn_pshenychnyi1, `ProjectMembersManager.tsx:346`); research in `technical-analysis.md` (same dir).

Commit per task using the repository's existing convention. Do not stage `.codemie/codemie-cli.config.json`.

## Acceptance criteria

- The sign button is disabled when 2+ rows are selected, or exactly one row is selected and it is another row; enabled with zero selected or only its own row selected.
- The row-menu item and the sign use one helper for that condition.
- The bulk toolbar `openModelOverrides(selected)` (`:1143`) is unchanged.
- The old sign tests that expect the modal to open with another row selected are rewritten; disabled states are covered.

## Assumptions

- Helper stays module-private in the page file; it is covered through the component, as the menu's 4-state test already does.
- A disabled sign drops `cursor-pointer` and the hover class, gets `disabled:cursor-not-allowed disabled:opacity-50` (`NavigationMore.tsx:193` convention), and keeps its tooltip. Disabled buttons may not fire hover events, so move the `data-tooltip-*` attributes to the wrapping `div` (`:337`).
- `selected` is already in the `customRenderColumns` deps (`:1066`); no memo change.

## Review Focus

- Zero selected: sign stays enabled for any row.
- Click on a disabled sign opens no modal and does not change selection.
- Selection changes after render (select, then deselect) re-enable the sign.

### Task 1: Rewrite and extend the sign tests

**Files:**
- Test: `src/pages/settings/administration/projectsManagement/__tests__/ProjectMembersModelOverridePersistence.test.tsx:716-796` (`describe('model override sign')`)

Test-first: yes — the disabled-state assertions below fail against the current code, where the sign is always enabled.

- [ ] Rewrite `:772-785` so it clicks the sign with nothing selected, then asserts both checkboxes are unchecked (the control click on "Project User" moves after the sign click).
- [ ] Replace `:787-795` with `'disables the sign when another row is selected'`: select row 2 via `getRowCheckboxes(container)[1]`, expect `screen.getByRole('button', { name: SIGN_NAME })` `toBeDisabled()`, click it, expect no `model-override-modal`.
- [ ] Add `'disables the sign when more than one row is selected'` (both checkboxes) and `'keeps the sign enabled when only its own row is selected'` (checkbox 0, click, modal opens for `['u-1']`). Use `cleanup()` between renders if combining states, as in `:405-463`.
- [ ] Add: deselecting the other row re-enables the sign.
- [ ] Run `npx vitest run <that file>`; expect only the new disabled tests to fail.

### Task 2: Shared helper, disabled sign, menu item

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx` (`:330-353`, `:950-951`, `:1035`)

**Interfaces:**
- Produces: `isModelOverrideBlockedBySelection(selected: UserListItem[], userId: string): boolean`, true when `selected.length > 1 || (selected.length === 1 && selected[0].id !== userId)`.

Test-first: yes — the Task 1 tests are the failing tests; they pass after this task.

- [ ] Add the helper at module level near `:225`.
- [ ] `renderModelOverrideCell`: add a `disabled: boolean` parameter, set it on the `<button>`, apply the styling and tooltip placement from Assumptions. Pass `isModelOverrideBlockedBySelection(selected, user.id)` at `:950-951`.
- [ ] `:1035`: replace the inline expression with the same helper call. Leave `hidden`, `onClick` and the toolbar wiring at `:1143` as they are.
- [ ] Run `npx vitest run` on the Persistence test, `ProjectMembersBulkActionsModelOverride.test.tsx`, and the row-menu 4-state test (`:405-463`); expect all pass.

## Negative-constraint pass

- Bulk path unchanged: Task 2 leaves `:1143` alone; bulk tests are re-run.
- Surgical: only the three call sites and the sign tests change.
- No commit of `.codemie/codemie-cli.config.json`: stated in the header.
- Tests: the old sign tests assert the removed behaviour, so Task 1 rewrites them, as the requirements allow.
