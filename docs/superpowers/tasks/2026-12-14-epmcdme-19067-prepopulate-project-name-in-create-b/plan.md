# EPMCDME-19067 Budget-tab prefill Implementation Plan

**Goal:** Create Budget opened from the project Budget tab prefills Budget Name with the project name, like Overview.

**Approach:** Pass `prefillName` at the Budget-tab call site only. No change to `BudgetModal`, the control, the modal, or Overview; no shared helper; no new test files.

Commit per task using the repository's existing convention (ticket key EPMCDME-19067).

## Acceptance criteria

Covered by the requirements: Budget-tab prefill, value equals Overview's `project.name.slice(0, 100)`, name stays editable (modal's existing form field, untouched), Overview unchanged.

### Task 1: Prefill Budget Name on the Budget tab

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectBudgetsSection.tsx:515-522`
- Modify: `src/pages/settings/administration/projectsManagement/__tests__/ProjectBudgetsSection.test.tsx:82-88`

- [ ] **Test-first: yes — the existing test "leaves the Budget Name blank on the Budgets tab (EPMCDME-18148)" is inverted: rename it to state the Budget Name is prefilled with the project name, and assert the modal's last `prefillName` equals `'p1'`. Add one assertion (same test or an adjacent `it` in the same file) that a 120-char `projectName` yields `'x'.repeat(100)`. Run the file and see it fail before the source edit.**
- [ ] Step 1: Invert the test as above (`ProjectBudgetsSection.test.tsx:82-88`; the modal mock exposes props via `modalProps`).
- [ ] Step 2: In `ProjectBudgetsSection.tsx:515-522`, add `prefillName={projectName.slice(0, VALIDATION_CONSTRAINTS.BUDGET_NAME_MAX_LENGTH)}` to `<ProjectBudgetManagementControl>`, and add `import { VALIDATION_CONSTRAINTS } from '@/constants/validation'` in the existing alphabetical import block (after the `@/constants/routes` line). `projectName` is the same raw `project.name` that `ProjectDetailsPage.tsx:288-298` passes, so the value matches Overview (`ProjectOverviewSection.tsx:510`).
- [ ] Step 3: Run `ProjectBudgetsSection.test.tsx`, `ProjectOverviewSection.test.tsx` and `UnifiedProjectBudgetModal.prefill.test.tsx` and confirm they pass (Overview untouched).

## Negative-constraint pass

- Do not touch the global `BudgetModal`: honored, Task 1 touches neither it nor the modal or control.
- No shared helper: honored, the slice is inline, mirroring Overview.
- No new test files: honored, only the existing contradicting test is edited.
- AGENTS.md: no validation-report document, no whole-suite gate task: honored.
