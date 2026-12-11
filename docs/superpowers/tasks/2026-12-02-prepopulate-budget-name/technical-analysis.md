# Technical Research

**Task**: project-management budget overview create-budget
**Generated**: 2026-12-02
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-18148 — Prepopulate budget name when creating a budget from Project Management.
Description: When an administrator opens a project's Overview (Project Management) and follows the "Create Budget" link, the budget creation form should use that project's name as the initial Budget Name.
Acceptance criteria:
1. Starting budget creation from a project's Overview prepopulates Budget Name with the name of that project.
2. The correct project name is used for the project from which Create Budget was selected.
3. The prepopulated name is available when the form opens and can be edited before saving.
4. Budget creation through other entry points retains its existing behavior.
Affected areas: Project Management project Overview and Create Budget link; budget creation form and initial field values.

---

## 2. Codebase Findings

### Existing Implementations
Purpose: create a project budget from a project's Overview with a prefilled name.
- `src/pages/settings/administration/projectsManagement/ProjectOverviewSection.tsx:504` — renders `ProjectBudgetManagementControl` ("Active budgets" header) when `!isPersonalProject && canViewBudgets` and `budgetsAccess` is `full` or `distribution`; passes `projectName={project.name}`, `hasBudget={projectBudgets.length > 0}`, `project`.
- `src/pages/settings/administration/projectsManagement/ProjectBudgetsSection.tsx:276` — `ProjectBudgetManagementControl`. Dropdown labelled "Create Budget" when `!hasBudget` (line 355) or "Manage Budget" with item "Create Budget"/"Edit Budget" (line 332). Opens `UnifiedProjectBudgetModal` (line 360) with `projectName`, `project`, `forceCreate={!hasBudget}`. Distribution-only access never sees it without a budget (line 349).
- Same control is used by a second entry point: `ProjectBudgetsSection.tsx:509` (Budgets tab, mounted at `ProjectDetailsPage.tsx:290`). Overview and Budgets tab share the one modal and one control; no prop distinguishes the caller.
- `src/pages/settings/administration/components/UnifiedProjectBudgetModal.tsx:116` — the form (title "Create Budget" when `forceCreate`, line 458; "Update Budget" otherwise). Field `name` is a react-hook-form `Controller` (line 486, label "Name", placeholder "Budget name"). Props: `visible, onHide, projectName, onSaved, forceCreate, distributionOnly, project, canManageBudgets` (line 105). Initial value: `useForm defaultValues.name = ''` (line 175) and an open-effect (line 262–296) that on every `visible` transition calls `reset({ name: '', ... })` (line 267–275) then returns early when `!projectName || forceCreate` (line 276). Otherwise loads the existing group and `populateFromGroup` resets `name: plan.name ?? ''` (line 249). Schema: `name` trimmed, required, max 100 (line 80). Submit sends `name: data.name` and `project_name: projectName` (lines 419, 432–433). Seven callers of the modal found under `ProjectBudgetsSection.tsx` only.
- Name helpers: `src/types/entity/budget.ts:122` `prettifyProjectName` (title-cases `my-app` to `My App`), `:131` `generateProjectBudgetName(project, category)` ("My App Platform"), `:139` `generateGlobalBudgetName`, `:112` `generateBudgetId`.
- Existing autoname precedent: `src/pages/settings/administration/components/ProjectBudgetModal.tsx:154,173` (per-category project budget form) auto-fills via `generateProjectBudgetName` and tracks deviation; `BudgetModal.tsx:133–157` (global budgets) does the same with `autoNameRef`. No non-test importer of `ProjectBudgetModal` was found by name search.
- `src/utils/projectDisplayName.ts:15` `getProjectDisplayName`, `:22` `formatProjectLabel` — existing display-name formatting for projects.
- Other creation entry: `src/pages/settings/administration/BudgetsManagementPage.tsx` with `BudgetModal.tsx` (header "Create Budget", line 176) for global budgets; separate component and separate name default.

Other touched code: none beyond the above.

### Decisions Already in the Code
- Create mode always starts with empty name: `UnifiedProjectBudgetModal.tsx:175, 268`. Alternative: autoname (used in `BudgetModal.tsx:133`, `ProjectBudgetModal.tsx:154`). Reason: none found.
- Create vs edit is decided by caller via `forceCreate={!hasBudget}` (`ProjectBudgetsSection.tsx:373`), not by the modal.
- Form state is reset on each open (line 262–275), so any initial value must be set in that reset (or defaultValues) to survive reopen.
- Convention: project name in budget names is prettified via `prettifyProjectName` where autonamed (`budget.ts:122`); the raw `project.name` is used for API (`project_name`).

### Task Statements Checked Against the Code
- "Create Budget link in Overview": holds — `ProjectOverviewSection.tsx:504` -> control label `ProjectBudgetsSection.tsx:355`.
- "use that project's name": `project.name` is available in the modal as `projectName` (and `project` prop). Whether "name" means raw `project.name` or the prettified form is unverified in the ticket; the code has both forms (`budget.ts:122`).
- AC4 "other entry points retain behavior": keeps in place the Budgets-tab use of the same control/modal (`ProjectBudgetsSection.tsx:509`) and the edit flow (`populateFromGroup`, line 249); also global `BudgetModal`. The Overview and Budgets tab are not distinguishable by props today.
- AC3 "available when the form opens, editable": holds as a constraint — the open-effect reset (line 267) runs on `visible` and would overwrite a value set earlier; `name` is an ordinary editable `Input`.

### Consumers of Changed Contracts
- `UnifiedProjectBudgetModalProps` (line 105): only consumer `ProjectBudgetsSection.tsx:360`; used by `ProjectOverviewSection.tsx:504` and `ProjectBudgetsSection.tsx:509` via the control. Tests: `components/__tests__/UnifiedProjectBudgetModal.{chargeback,typedEdits,busy,platformMin}.test.tsx`, helper `budgetModalTestUtils.tsx` (uses `name: 'My Budget'`), `projectsManagement/__tests__/{ProjectBudgetsSection,ProjectOverviewSection}.test.tsx`, `__tests__/ProjectDetailsPage.test.tsx`.
- `ProjectBudgetManagementControlProps` (`ProjectBudgetsSection.tsx:265`): consumers `ProjectOverviewSection.tsx:504`, `ProjectBudgetsSection.tsx:509`.

### Architecture and Layers Affected
Page components (`pages/settings/administration/projectsManagement`), shared modal (`pages/settings/administration/components`), entity helpers (`types/entity/budget.ts`). Store `projectBudgetsStore` only for submit.

### Integration Points
Modal submit -> `projectBudgetsStore` (`src/store/projectBudgets.ts`). Overview loads budgets via `loadProjectBudgets`.

### Patterns and Conventions
react-hook-form + Yup (`yupResolver`); `reset()` for initial values; Valtio stores; autoname-with-deviation-tracking pattern in sibling modals.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (form-patterns.md, modal-patterns.md, testing-patterns.md relevant); not read in detail.

### Architectural Decisions
None found for budget naming.

### Derived Conventions
Autoname helpers in `budget.ts`; create-form defaults set via `reset`.

---

## 4. Testing Landscape

### Existing Coverage
UnifiedProjectBudgetModal: chargeback, typedEdits, busy, platformMin tests; ProjectBudgetsSection, ProjectOverviewSection, ProjectDetailsPage tests.

### Testing Framework and Patterns
Vitest + Testing Library (project convention; `budgetModalTestUtils.tsx` shared helper).

### Coverage Gaps
No test found asserting the initial Name value in create mode.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
None.

### Feature Flags and Deployment Concerns
Modal reads flags `useProjectChargebackEnabled`, `useFeatureFlag(FEATURE_FLAG_COST_CENTERS)`, soft-limit notification flags (lines 132–135); not related to name.

---

## 6. Risk Indicators

- Shared control/modal: Overview and Budgets tab both use `ProjectBudgetManagementControl` -> `UnifiedProjectBudgetModal`; Speculative: a change inside the modal also affects the Budgets tab unless a caller-specific input exists (AC4). See Task Statements.
- Open-effect `reset({name: ''})` (line 267) runs on each open; Speculative: a value seeded elsewhere is overwritten.
- Ambiguity: raw `project.name` vs prettified/display form (`budget.ts:122`, `projectDisplayName.ts`); name regex/max 100 constraints exist in schema (`max(100)`) and `ProjectBudgetModal` has `BUDGET_NAME_REGEX` (not in Unified schema) — project names with unusual characters unverified.
- Keeps in place existing empty-name default and Budgets-tab entry (see Task Statements).
- No existing test for initial create-mode name.

---

## 7. Summary for Complexity Assessment

The change sits in two to three files in one area: `ProjectOverviewSection.tsx` and `ProjectBudgetsSection.tsx` (the shared `ProjectBudgetManagementControl`) and `UnifiedProjectBudgetModal.tsx`, where the Name field's initial value is set to `''` in a form reset on open. No backend, store or routing layers are involved. Project name is already passed into the modal as `projectName`.

Novelty is low: sibling modals already autoname (`BudgetModal`, `ProjectBudgetModal`) and name helpers exist in `budget.ts`. The main wrinkle is that the Overview and the Budgets tab share one control and modal, with AC4 requiring other entry points to stay unchanged, and the ambiguity of which name form to use.

Test posture: the modal and both host sections have tests, but none assert the initial create-mode name. Risks are modest: shared component blast radius, reset-on-open ordering, name-form ambiguity.

---

## 8. External References

None named by the task.
