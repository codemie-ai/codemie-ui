# Technical Research

**Task**: project-members model-override sign disabled
**Generated**: 2026-12-15
**Research path**: filesystem

---

## 1. Original Context

Resolve the open review thread on GitLab MR !2475 (branch EPMCDME-17876_make-model-override-sign-clickable). The thread, by reviewer kostiantyn_pshenychnyi1 on src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:346, reads verbatim: "With members A and B selected, a click on C's sign opens a single-user popup, and Apply changes only C. The row menu item 'Override models' is disabled in this case since EPMCDME-17878 (line 1035). Render this button disabled under the same condition, and move the condition into one helper that both places use."
Background: the MR makes the project-member table's model-override sign a clickable <button> (renderModelOverrideCell) that calls openModelOverrides([user]) and stopPropagation. The row menu item "Override models" already has a disabled condition (around line 1035) that must be located and understood (what exactly it checks, selection state, etc.). Acceptance: the sign button is disabled under the same condition as the menu item, and that condition lives in one shared helper used by both places. Also check whether existing tests for the sign (commit c20935f3d "Add tests for the model override sign") cover this component and would need updating, and how the budget override sign (UserBudgetsCell) handles the same situation.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: keep a single-user override action from silently applying to a different row than the selection.
- Row menu item "Override models": `ProjectMembersManager.tsx:1030-1036`, inside `customRenderColumns.actions`. Inline condition at `:1035`: `disabled: selected.length > 1 || (selected.length === 1 && selected[0].id !== user.id)`. Meaning: enabled with zero selected (any row), or exactly one selected and it is this row; disabled with 2+ selected or one selected on another row. `hidden: !isUserModelOverrideEnabled` at `:1034`. `onClick: () => openModelOverrides([user])` at `:1033`. Rendered by `NavigationMore` (`src/components/NavigationMore/NavigationMore.tsx:54,193-261`): sets `aria-disabled`, `tabIndex=-1`, and swallows the click when `item.disabled`. The condition is inline, no helper exists.
- Sign button: `renderModelOverrideCell` at `ProjectMembersManager.tsx:330-353`, module-level function with signature `(user, hasOverride, onOpen)`. Returns null when `!hasOverride`. Plain `<button type="button">` with `aria-label="Open model override for <name||email>"`, tooltip "This user uses custom models instead of project settings", `onClick` does `e.stopPropagation(); onOpen([user])` (`:344-347`, the thread's line 346). No `disabled` prop and no `selected` input. Called at `:950-951` in `customRenderColumns.modelOverride` with `openModelOverrides`.
- Bulk toolbar "Override models": `src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx:172-179`, wired at `ProjectMembersManager.tsx:1143` as `onOverrideModels={() => openModelOverrides(selected)}`. This is the multi-user path and has no disabled rule.
- `openModelOverrides`: `ProjectMembersManager.tsx:844-858`. Toasts and returns unless `modelOverridesStatus === 'ready'`, else `setModelOverrideUsers(members)`. Does not look at selection. Apply (`:1275-1299`) acts on `modelOverrideUsers`, which is why the reviewer says Apply changes only C.
- `selected` comes from `useTableSelection` (`:572-583`). `customRenderColumns` useMemo already lists `selected` and `openModelOverrides` in its deps (`:1066,1078`), so a sign disabled value derived from `selected` re-renders with the cells.

Other touched code: `__tests__/ProjectMembersModelOverridePersistence.test.tsx` (see section 4). No other file references `renderModelOverrideCell`.

### Decisions Already in the Code
- EPMCDME-17878 chose to disable the row menu item (not the modal, not `openModelOverrides`) when the selection is not exactly this row or empty. Recorded in `docs/superpowers/tasks/2026-11-25-epmcdme-17878/{plan,technical-analysis}.md` and `code-review-final.json:49`. Alternative (guard inside `openModelOverrides`) not taken; no reason recorded beyond the ticket scope. The bulk path stays enabled because it is meant for the whole selection.
- No existing helper file for selection predicates. Neighbouring pure helpers sit at module level in `ProjectMembersManager.tsx` (`isModelSettingsFilterActive` `:225`, `getUserColumnWidth` `:253`, `getColumnDefinitions` `:267`) and in `projectsManagement/components/*.ts` (`budgetSpending.ts`, `spendPresentation.ts`, `projectModelConfiguration.ts`, each with a `__tests__` sibling such as `budgetNumber.test.ts`, `projectModelConfiguration.test.ts`). Both conventions exist.
- Disabled-state convention for NavigationMore items: `disabled` boolean only, no tooltip set on this item. Elsewhere in the folder, disabled buttons are styled via `disabled:opacity-50 disabled:cursor-not-allowed` (`NavigationMore.tsx:193`). The sign button currently hard-codes `cursor-pointer` and `hover:bg-surface-specific-dropdown-hover` (`:343`).

### Task Statements Checked Against the Code
- "a click on C's sign opens a single-user popup, and Apply changes only C" with A and B selected: holds. `:346` calls `onOpen([user])` with no selection check; Apply uses `modelOverrideUsers` (`:1261-1299`). The test at `__tests__/...Persistence.test.tsx:787-795` asserts exactly this for one other row selected.
- "The row menu item is disabled in this case since EPMCDME-17878 (line 1035)": holds, `:1035`.
- "same condition ... one helper that both places use": no helper exists today; the condition is inline at `:1035` only. The sign has no equivalent condition.
- Budget sign comparison (task asks): `UserBudgetsCell.tsx:77-90` renders `<button>` with `stopPropagation` and `onOverride(user.id, cat)`; no `disabled`, no selection input. The wiring at `ProjectMembersManager.tsx:983-991` calls `setOverrideContext({ userId, userName, category })`, a single-user context. The budget menu item "Override budgets" (`:1022-1029`) is only `hidden: !canManageBudgets`, with no selection-based disabled rule. So budgets have no selection mismatch rule to mirror in either place, and the budget sign is not a precedent for disabling.

### Consumers of Changed Contracts
- `renderModelOverrideCell` signature: single caller `ProjectMembersManager.tsx:950-951`. No tests import it directly (module-private).
- The `:1035` inline condition: only consumer is the menu item. Tests: `__tests__/ProjectMembersModelOverridePersistence.test.tsx:405-463` (row menu, 0/1-same/1-other/2 selected cases).
- Sign button: tests at `...Persistence.test.tsx:716-796` (`describe('model override sign')`).
- `openModelOverrides` callers: sign (`:951`), menu item (`:1033`), bulk toolbar (`:1143`). The bulk call must stay unconditioned.
- `customRenderColumns` deps (`:1058-1079`) already include `selected`.

### Architecture and Layers Affected
Single page-level component `ProjectMembersManager.tsx` (presentation plus local state). Possible shared home for a helper: same file or `projectsManagement/components/`. No store, API or routing change implied.

### Integration Points
`useTableSelection` (`src/hooks/useTableSelection`), `NavigationMore`, `userModelOverridesStore`, `ProjectMemberModelOverrideModal` (mocked in tests).

### Patterns and Conventions
Column renderers close over component state inside `useMemo` with explicit deps. Row-level stopPropagation on interactive cells is the norm (`stopRowPropagationProps` `:232`, sign `:345`, budget sign `UserBudgetsCell.tsx:82`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (components, patterns, testing, development). Relevant: `components/component-patterns.md`, `patterns/accessibility-patterns.md` (disabled buttons), `testing/testing-patterns.md`. Not re-read in depth; no guide mentions this selection rule.

### Architectural Decisions
EPMCDME-17878 task artifacts (above). EPMCDME-17876 artifacts are in `docs/superpowers/tasks/` on the branch (spec, plan, verification-cases, code-review-final) and predate the thread, so they do not mention the disabled condition.

### Derived Conventions
Pure predicates live at module level of the page file or in a `components/*.ts` file with a sibling unit test.

---

## 4. Testing Landscape

### Existing Coverage
`__tests__/ProjectMembersModelOverridePersistence.test.tsx` (Vitest + Testing Library, modal mocked at `:46-55`, helpers `openUserRowMenu :97`, `getRowCheckboxes :103`, `openOverrideModalForRow :108`):
- Row menu gate, 4 states: `:405-463`.
- Sign tests added in c20935f3d (`:716-796`): labelled button only for override users (`:749`); click opens modal for that user (`:758`); click does not change selection (`:772`); `:787-795` "opens the modal only for its own row when another row is selected" selects row 2 (Project User), clicks the sign on row 1 (Custom User, u-1), expects modal opens with `['u-1']`.
- The test at `:787-795` asserts the behaviour the reviewer flags and would contradict a disabled sign: it would fail (button disabled, modal not opened). It is the only existing test affected. The tests at `:749` and `:758` run with zero selected and are unaffected.
- `:772-785` also affected: it clicks row 2 (Project User) by text to select it (`:777-778`), then clicks the sign on row 1 and expects the modal to open and checkboxes `[false, true]` (`:780-785`). With one other row selected this is also the "disabled" state, so this test would need its setup changed too (e.g. measure selection before selecting, or use a control that does not leave another row selected).
- Bulk toolbar tests: `components/projectsManagement/__tests__/ProjectMembersBulkActionsModelOverride.test.tsx` (not affected unless the toolbar changes).
- No unit tests for a selection predicate helper (none exists).
- No test for budget sign selection behaviour; budget sign tests are in `ProjectMembersBudgetPermissions.test.tsx` / `ProjectMembersSpending.test.tsx` (not read in detail).

### Testing Framework and Patterns
Vitest, `@testing-library/react`, `fireEvent`, store methods replaced with `vi.fn()`, `cleanup()` between renders within a test. Disabled assertions use `.closest('button')).toBeDisabled()` (`:443`). Run only when the user asks (AGENTS.md).

### Coverage Gaps
No test for the sign in the disabled states (2+ selected, one other selected, one same row selected). No direct test of a shared helper.

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
None. The feature is gated by prop `isUserModelOverrideEnabled` combined with `canManageProject` (`ProjectMembersManager.tsx:434`).

### Feature Flags and Deployment Concerns
`isUserModelOverrideEnabled` (prop, `:242,360,434`) hides the column `modelOverride` (`:293`) and the menu item (`:1034`). No deployment impact.

---

## 6. Risk Indicators

- The sign test at `...Persistence.test.tsx:787-795` and `:772-785` encode the behaviour the reviewer wants removed; they will fail under the requested change and need rewriting.
- Speculative: the sign `<button>` has hard-coded `cursor-pointer` and hover classes (`:343`), which would not reflect a disabled state without class changes. The tooltip text is the only explanation a disabled sign would show.
- Speculative: `renderModelOverrideCell` is module-level and takes no selection; its signature and the single caller at `:950-951` would need the selection-derived value passed in.
- Hidden-state overlap: the menu item is `hidden` when the flag is off and `disabled` on selection mismatch; the sign column itself is only rendered when the flag is on (`:293`), so only the disabled half of the condition is shared.
- The budget sign and "Override budgets" item have no selection rule, so there is no sibling precedent to copy; the budget path uses a single-user `overrideContext` (`:988-990`).
- Bulk toolbar "Override models" (`:1143`) passes `selected` and must remain unaffected by a shared predicate.

---

## 7. Summary for Complexity Assessment

The change sits in one page component, `ProjectMembersManager.tsx`. The only existing selection rule is an inline expression on the row menu item (`:1035`), with no helper. The sign (`renderModelOverrideCell`, `:330-353`) has no selection awareness and a single caller (`:950-951`). The `selected` array is already in the `customRenderColumns` memo deps, so no new plumbing to the cell layer is required beyond passing a value or the selection.

Tests are concentrated in one file, `ProjectMembersModelOverridePersistence.test.tsx`, which already has the row-menu 4-state test (`:405-463`) and a `model override sign` suite (`:716-796`). `:787-795` and `:772-785` both assert the sign opening while another row is selected, which is the behaviour to be removed, so they need updating. There is no unit test for a predicate helper. The budget sign (`UserBudgetsCell`) and its menu item have no selection-based disabling, so they are not a template and are not affected.

No novel patterns, config, API or store changes. Risks are limited to test rewrites, styling of the disabled sign, and keeping the bulk toolbar path unaffected.

---

## 8. External References

None named by the task. The thread text and MR context were given inline; the GitLab MR itself was not fetched.
