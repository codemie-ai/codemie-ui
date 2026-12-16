# Technical Research

**Task**: budget create-modal project
**Generated**: 2026-12-14
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-19067 (Bug): "Project name is not prepopulated in Create Budget modal opened from the project Budget tab". EPMCDME-18148 prepopulated Budget Name with the project name when Create Budget is opened from the project Overview; opened from the project Budget tab (Project Management → select project → Budget tab → Create Budget) the Budget Name is empty. Both entry points should behave the same. Acceptance criteria: 1) Create Budget from the Budget tab prepopulates Budget Name with the project name. 2) Same value as from the Overview tab. 3) Name stays editable before saving. 4) Overview behavior unchanged. Affected: project Budget tab, Create Budget action, Create Budget modal initial values. (Coordinator instruction: trace both entry points and find the shared place to fix.)

---

## 2. Codebase Findings

### Existing Implementations

Purpose: Create Budget modal for a project opens with Name holding the project name, identically from Overview and Budget tab.

- `UnifiedProjectBudgetModal` — `src/pages/settings/administration/components/UnifiedProjectBudgetModal.tsx:121`. Title "Create Budget" when `forceCreate`, else "Update Budget" (:467-468). Optional prop `prefillName` (:118). Open/reset effect (:272-285): `name: forceCreate ? prefillNameRef.current ?? '' : ''`; the ref stops a `prefillName` change while open from resetting edits (:268-270). Name field is a normal react-hook-form field (editable). Max length `BUDGET_NAME_MAX_LENGTH` = 100 (:84; `src/constants/validation.ts:35`). Modal receives `projectName` and optional `project` already, but does not derive the name from them.
- `ProjectBudgetManagementControl` — `projectsManagement/ProjectBudgetsSection.tsx:282` (exported). Optional `prefillName` (:279, :289) forwarded to the modal (:381); `forceCreate={!hasBudget}` (:380); button "Create Budget" when no budget, else "Manage Budget" with "Edit Budget" item (:339, :362). This is the single component both entry points render.
- Entry point A, Overview tab: `ProjectOverviewSection.tsx:503-511` renders the control with `prefillName={project.name.slice(0, VALIDATION_CONSTRAINTS.BUDGET_NAME_MAX_LENGTH)}` (:510). The expression is inline at the call site: raw `project.name`, truncated to 100, not `display_name`, not prettified. Shown only for non-personal projects with `canViewBudgets` and access full/distribution (:496, :502).
- Entry point B, Budget tab: `ProjectDetailsPage.tsx:288-298` renders `ProjectBudgetsSection` (`ProjectBudgetsSection.tsx:426`) with `projectName={project.name}`, `project={project}`, `access`. Inside, the control is rendered at `ProjectBudgetsSection.tsx:515-522` with `projectName`, `hasBudget`, `onSaved`, `project`, `access`, `onProjectChanged` and **no `prefillName`**. Root cause of the bug: the prop is omitted here, so the modal falls back to `''`.
- `BudgetModal` — `components/BudgetModal.tsx:94`: global (non-project) Create Budget modal, sole consumer `BudgetsManagementPage.tsx:415`. Seeds `generateGlobalBudgetName('platform')` (:133). Not an entry point in this ticket.
- `ProjectBudgetModal.tsx`: older per-category modal using `generateProjectBudgetName` (:154, :173); not on either path.

### Decisions Already in the Code

- EPMCDME-18148 supplied the prefill at the call site (Overview), not inside the control or modal; no shared helper computes the prefill value. The 100-char truncation lives only in `ProjectOverviewSection.tsx:510`.
- Budget tab was explicitly left blank by that change: test `ProjectBudgetsSection.test.tsx:82-88` "leaves the Budget Name blank on the Budgets tab (EPMCDME-18148)". Reason recorded: none found beyond the test title.
- Prefill applies only in create mode (`forceCreate`); edit mode starts blank then loads the existing group (:278, :286-305).
- Convention: prefill via `prefillName` prop threading; the modal does not read the project itself.

### Task Statements Checked Against the Code

- "Opened from the Budget tab the Budget Name is empty" — holds (`ProjectBudgetsSection.tsx:515-522` passes no `prefillName`; `UnifiedProjectBudgetModal.tsx:278` yields `''`).
- "Overview prefills with project name" — holds (`ProjectOverviewSection.tsx:510`; tests `ProjectOverviewSection.test.tsx:246,252`).
- "Both entry points should behave the same" / AC2 "same value" — contradicted by current code (A passes value, B passes none), and the Budget-tab test asserts `undefined`; the code keeps the "blank on Budgets tab" behavior in place (consumers: that test).
- AC3 "stays editable" — holds today for the Overview path (plain form field, `reset` default only).
- AC4 "Overview unchanged" — Overview path depends on: `ProjectOverviewSection.tsx:510`, `ProjectOverviewSection.test.tsx:246,252`, `UnifiedProjectBudgetModal.prefill.test.tsx`.

### Consumers of Changed Contracts

- `prefillName` prop of the control and modal: `ProjectBudgetsSection.tsx:279,289,381`; `ProjectOverviewSection.tsx:510`; `UnifiedProjectBudgetModal.tsx:118,130,269-278`; tests `UnifiedProjectBudgetModal.prefill.test.tsx:67,95`, `ProjectOverviewSection.test.tsx:246,252`, `ProjectBudgetsSection.test.tsx:87`.
- `ProjectBudgetManagementControl`: render sites `ProjectBudgetsSection.tsx:515`, `ProjectOverviewSection.tsx:503` only.
- `ProjectBudgetsSection` (default): render site `ProjectDetailsPage.tsx:290`; test `ProjectBudgetsSection.test.tsx`.
- `BudgetModal` unaffected (consumer `BudgetsManagementPage.tsx:415`).

### Architecture and Layers Affected

ProjectDetailsPage -> (Overview tab: ProjectOverviewSection | Budgets tab: ProjectBudgetsSection) -> ProjectBudgetManagementControl -> UnifiedProjectBudgetModal; react-hook-form + Yup in the modal.

### Integration Points

Modal loads existing groups from `projectBudgetsStore` only when not `forceCreate`; creating does not read the store on open.

### Patterns and Conventions

react-hook-form `reset` on open; props threaded down; limits from `VALIDATION_CONSTRAINTS`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` (components, modal-patterns, form-patterns) listed in AGENTS.md; no budget-specific guide found. Conventions derived from code.

### Architectural Decisions
None recorded; only the test title referencing EPMCDME-18148.

### Derived Conventions
See Section 2.

---

## 4. Testing Landscape

### Existing Coverage
- `UnifiedProjectBudgetModal.prefill.test.tsx` (modal prefill), `.chargeback/.typedEdits/.busy/.platformMin` tests.
- `ProjectOverviewSection.test.tsx:246,252`; `ProjectBudgetsSection.test.tsx:82-88` (asserts blank).

### Testing Framework and Patterns
Vitest + Testing Library (`vite.config.ts` `test.projects`); section tests mock the modal and read its props via `modalProps`.

### Coverage Gaps
The 100-char truncation has a test only on the Overview path; no test of the Budget tab producing the project name.

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
`src/constants/validation.ts:35` `BUDGET_NAME_MAX_LENGTH: 100`.

### Feature Flags and Deployment Concerns
`features:costCenters` read in the modal (:139); none affect prefill.

---

## 6. Risk Indicators

- Existing mechanism kept in place for the same purpose: the Budget-tab blank behavior, pinned by `ProjectBudgetsSection.test.tsx:82-88` (see Task Statements); that test contradicts AC1/AC2 and will need to change.
- The prefill expression (raw name, 100-char slice) exists only inline at `ProjectOverviewSection.tsx:510`; no shared helper, so AC2 "same value" depends on both sites computing it identically.
- `ProjectBudgetManagementControl` is the one component shared by both entry points and already receives `projectName` and `project`; the modal also receives both. Speculative: the shared place for the value is therefore the control or the modal rather than each tab; the choice is for the spec.
- Speculative: any change inside the modal or control also changes the Overview path (AC4) and `UnifiedProjectBudgetModal.prefill.test.tsx`.
- Speculative: `display_name` vs `name` as the source is not specified by the ticket; Overview uses `name`.

---

## 7. Summary for Complexity Assessment

This is a small bug fix. Both entry points render the same `ProjectBudgetManagementControl`, which forwards an optional `prefillName` to `UnifiedProjectBudgetModal`. The Overview call site supplies `project.name` sliced to 100 characters. The Budget tab call site (`ProjectBudgetsSection.tsx:515`) omits it. The change surface is one to three source files (the Budget-tab render site, or the control or modal if the value is centralized) and one existing test that asserts the opposite.

No novel patterns or new dependencies. Test coverage of the prefill path is good. The Budget-tab test must be inverted. The main risks are keeping the Overview path unchanged (AC4) and ensuring both paths produce the same value.

---

## 8. External References

None named by the task.
