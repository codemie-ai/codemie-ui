## Acceptance criteria

Source: EPMCDME-18148 (requirements inline).

- Create Budget from a project's Overview opens the form with Budget Name set to that project's raw `project.name`.
- The name matches the project whose Overview was open.
- The name is present when the form opens and remains editable before saving.
- Budgets tab and all other entry points still open Create with an empty name; Edit flow unchanged.

# Prepopulate Budget Name Implementation Plan

Commit per task using the repository's existing convention. Tests are not requested (AGENTS.md), so no test tasks.

Approach: opt-in prop `prefillName` threaded Overview -> `ProjectBudgetManagementControl` -> `UnifiedProjectBudgetModal`, used only inside the create-mode reset.

### Task 1: Modal accepts opt-in `prefillName`

**Files:** Modify `src/pages/settings/administration/components/UnifiedProjectBudgetModal.tsx`

Test-first: no — tests not requested per AGENTS.md; verified by Task 2 manual flow and the existing modal suites staying green.

- [ ] Add `prefillName?: string` to `UnifiedProjectBudgetModalProps` (line 105-114) and destructure it (line 116).
- [ ] In the open-effect (lines 262-296), change `name: ''` in the `reset` (line 268) to `name: forceCreate ? prefillName ?? '' : ''`. The reset runs before the `forceCreate` early return (line 276), so the value is set on every open and survives reopen. Edit mode is unaffected because `populateFromGroup` overwrites the name. Add `prefillName` to the effect's dependency array (line 296).

### Task 2: Overview opts in

**Files:** Modify `src/pages/settings/administration/projectsManagement/ProjectBudgetsSection.tsx`, `src/pages/settings/administration/projectsManagement/ProjectOverviewSection.tsx`

Test-first: no — tests not requested per AGENTS.md.

- [ ] In `ProjectBudgetsSection.tsx`, add optional `prefillName?: string` to `ProjectBudgetManagementControlProps` (line 265-274), destructure it (line 276), and pass `prefillName={prefillName}` to `UnifiedProjectBudgetModal` (line 360-374). The Budgets-tab call (line ~509) is left untouched, so it keeps the empty default.
- [ ] In `ProjectOverviewSection.tsx:504-511`, pass `prefillName={project.name}` to `ProjectBudgetManagementControl`.

## Negative-constraint check

negative-constraints: "use raw project.name (not prettified)" is honored by Task 2, which passes `project.name` and does not use `prettifyProjectName`. "Other entry points unchanged" is honored by the opt-in prop in Tasks 1-2: the Budgets tab does not pass it, and Edit mode is unaffected. No task violates either.
