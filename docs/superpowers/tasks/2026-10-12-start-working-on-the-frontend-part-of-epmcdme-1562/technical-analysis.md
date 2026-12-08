# Technical Research

**Task**: cost center budget project spend analytics
**Generated**: 2026-10-12
**Research path**: codegraph

---

## 1. Original Context

Title: EPMCDME-15624: Cost Center Detail — Per-Project Spend/Budget List
Summary: Show each project linked to a cost center in its own read-only budget/spend card on the cost center detail page, without reset-period information.

Story: As a platform admin reviewing a cost center, I want to see each linked project's budget and spend as its own card, in the same shape used on the project's own budget view, so that I can quickly compare how every project in the cost center is spending against its budget without opening each project individually.

Background: Today, the cost center detail page lists linked projects in a plain table without budget or spend figures. This Story adds a per-project drill-down on the cost center detail page using the familiar project-level budget-card presentation. Reset-period information is omitted because budgets across linked projects can have independent reset schedules; the list must not imply a shared cost-center reset schedule.

Current context from ticket:
- ProjectDetailsPage.tsx renders ProjectBudgetsSection, which uses ProjectBudgetCard for platform, CLI, and premium-models budget categories. Assigned cards show spend and percentage of hard limit with color coding, hard and soft limits, reset period and next reset date/time, a sync-status indicator, and management actions in manage mode.
- CostCenterDetailsPage.tsx shows cost-center metadata and delegates linked projects to CostCenterProjectsManager. Its table shows project name, description, type, user and admin counts, creator, creation date, with assign/unassign actions, but no budget or spend figures.
- Project budgets have their own budget_duration and budget_reset_at. Must not be aggregated, approximated, or presented as a cost-center-wide reset schedule.
- This is the per-project drill-down, not the aggregate cost-center rollup card (that is EPMCDME-15623). Reuse or adaptation of the existing card pattern is subject to design confirmation from Igor.

Preconditions: platform admin accesses cost center detail page. Cost center may have linked projects with assigned budgets, linked projects without assigned budgets, or no linked projects.
The shared cross-project budget-summation helper owned by EPMCDME-15623 is available to reuse; do NOT implement a separate summation helper.

Scenarios: (1) budgeted projects each shown in own card with total budget and spend breakdown; (2) differing reset schedules — no reset-period or next-reset info shown; (3) linked project without assigned budget is still represented, in an unassigned state consistent with existing project-level empty-budget card; (4) no linked projects → empty state.

Affected areas: CostCenterDetailsPage.tsx and linked-project presentation in CostCenterProjectsManager; project-level budget-card pattern in ProjectBudgetsSection and ProjectBudgetCard (reuse or adapt for read-only cost-center view); the shared cross-project budget-summation helper from EPMCDME-15623.

Acceptance criteria:
1. Each linked project with assigned budget appears as its own card showing total budget and spend breakdown in the same card shape as project-level budget view.
2. Reset period / next reset date fields are NOT displayed in the drill-down.
3. No aggregated, averaged, representative, or implied reset-period value appears anywhere in the list.
4. Linked project with no assigned budget remains represented (unassigned-state card consistent with existing project-level empty-budget card), not omitted.
5. Cost center with no linked projects shows an empty state, not error or blank section.
6. Per-project display reuses the shared cross-project budget-summation helper owned by EPMCDME-15623 rather than separate summation logic.

Dependency: EPMCDME-15623 "Cost Center Rollup Card (Totals + Distribution)" — status Ready for Review.
Out of scope: aggregate rollup card; create/edit/reset/delete of project budgets (read-only); reset-period normalization.

---

## 2. Codebase Findings

### Existing Implementations
- `src/pages/settings/administration/CostCenterDetailsPage.tsx` — `CostCenterDetailsPage` (line 36). Loads `costCentersStore.getCostCenter(id)`; renders metadata, a "Budget rollup" section (`CostCenterBudgetRollupCard`), and a "Linked projects" section (`CostCenterProjectsManager`, prop `projects: ProjectListItem[]`).
- `src/pages/settings/administration/projectsManagement/CostCenterProjectsManager.tsx` — `CostCenterProjectsManager` (line 100). Client-side search, `PAGE_SIZE = 10`, `Table` with `getColumnDefinitions(canManage)`, custom `name`/`actions` cells. No budget or spend data today.
- `projectsManagement/CostCenterBudgetRollupCard.tsx` — `CostCenterBudgetRollupCard` (line 35). Calls `costCentersStore.getCostCenterBudgetSummary`; renders totals and three category tiles (`platform`, `cli`, `premium_models`), "— not assigned —" when `max_budget == null`.
- `projectsManagement/ProjectBudgetsSection.tsx` — `ProjectBudgetsSection` (line 438) and `BudgetDetailCard` (line 106). **The ticket's "ProjectBudgetCard" does not exist; the per-category card is `BudgetDetailCard`.** Its unassigned branch (`maxBudget == null`) shows title, optional Spend, and "not assigned" with a `Hint`. Its assigned branch shows "Spend / hard limit", `SpendingProgressBar`, Remaining, Soft limit, `MemberAllocationSummary`, `OverridesSummary`. Reset period, next reset and time-until-reset live in `ProjectBudgetsSection` itself (around lines 568–577), not in the card.
- `projectsManagement/ProjectOverviewSection.tsx` — `BudgetSummaryCard` (line 108): alternative empty-budget card ("Disabled" badge).
- `projectsManagement/components/spendPresentation.ts` — shared `formatCurrency`, `getSpendPercentage`, `getSpendColor`, thresholds 50/70.

### Architecture and Layers Affected
- Page: `pages/settings/administration/CostCenterDetailsPage.tsx`.
- Feature components: `pages/settings/administration/projectsManagement/` (`CostCenterProjectsManager`, `CostCenterBudgetRollupCard`, `ProjectBudgetsSection` / `BudgetDetailCard`).
- Store: `src/store/costCenters.ts` (`costCentersStore`); `src/store/projectBudgets.ts` (`projectBudgetsStore`).
- Types: `src/types/entity/costCenter.ts`, `src/types/entity/projectBudget.ts`, `src/types/entity/budget.ts` (`BudgetCategory`, `getBudgetCategoryLabel`).
- Backend (sibling `../codemie`, already implemented): `src/codemie/rest_api/routers/cost_centers.py`, `src/codemie/service/budget/cost_center_budget_summary.py`.

### Integration Points
- Frontend consumes `GET v1/admin/cost-centers/{id}`, `.../{id}/budget-rollup`, and `GET v1/admin/project-budgets?project_name=`.
- **Backend endpoint present, not consumed by frontend:** `GET /v1/admin/cost-centers/{costCenterId}/project-budgets` returns `list[LinkedProjectBudgetSummary]` (`../codemie/src/codemie/rest_api/routers/cost_centers.py:208-239`). Each item has `project_name`, `budget_state: "assigned" | "unassigned"`, and the `CostCenterBudgetSummary` fields (`current_spending`, `budget_limit`, `total_percent`, `budgets[]`). Unassigned items carry zeros and `budgets=[]`. No reset fields in the model. Test `test_returns_one_reset_free_entry_per_linked_project` exists in `tests/codemie/rest_api/routers/test_cost_centers_router.py`.
- `src/store/costCenters.ts` methods: `getCostCenters`, `getCostCenter`, `createCostCenter`, `updateCostCenter`, `deleteCostCenter`, `getCostCenterOptions`, `getCostCenterBudgetSummary`. **No `/project-budgets` method.**

### Patterns and Conventions
- Stores are plain objects over `api` (`src/utils/api.ts`), `.then((r) => r.json())`.
- Spend presentation shared via `spendPresentation.ts`.
- Category list hard-coded in components (`['platform','cli','premium_models']`).
- Inline English strings; no i18n usage observed in inspected files.
- Constants from `@/constants` (`ButtonType`, `ButtonSize`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
Guides exist under `.ai-run/guides/` but were not opened in this run. Relevant: `patterns/state-management.md`, `development/api-integration.md`, `components/component-patterns.md`, `testing/testing-patterns.md`.

### Architectural Decisions
No ADR for cost center budgets found. Backend docstring states the summary mirrors `ProjectSpendingSummary` for contract parity.

### Derived Conventions
Cost-center budget cards are read-only: `CostCenterBudgetRollupCard` has no management controls. `ProjectBudgetManagementControl` should not be reused here.

---

## 4. Testing Landscape

### Existing Coverage
- `projectsManagement/__tests__/CostCenterBudgetRollupCard.test.tsx` — rollup card.
- `src/pages/settings/administration/__tests__/ProjectDetailsPage.test.tsx` — `ProjectBudgetsSection` via page.
- **No tests** for `CostCenterDetailsPage`, `CostCenterProjectsManager`, `AssignProjectToCostCenterPopup` (codegraph: none within 3 caller hops).
- Backend: `tests/codemie/rest_api/routers/test_cost_centers_router.py`, `tests/codemie/service/budget/test_cost_center_budget_summary.py`.

### Testing Framework and Patterns
Vitest + React Testing Library per `AGENTS.md`; tests in `__tests__/`. Version not verified.

### Coverage Gaps
`CostCenterProjectsManager` and `CostCenterDetailsPage` are untested; no frontend client or test for `/project-budgets`.

---

## 5. Configuration and Environment

### Environment Variables
Backend gates cost-center endpoints on `config.ENABLE_USER_MANAGEMENT`. Frontend flag hooks exist (`src/hooks/useFeatureFlags`); whether the cost center page is flag-gated was not confirmed.

### Configuration Files
`src/store/costCenters.ts` — `COST_CENTERS_BASE_URL = 'v1/admin/cost-centers'`.

### Feature Flags and Deployment Concerns
Backend scheduler `InactiveCostCenterBudgetScheduler` stops budgets of inactive cost centers (`BUDGET_STOP_ENABLED`). Not verified against UI.

---

## 6. Risk Indicators

- **EPMCDME-15623 helper absent in frontend.** The only cross-project summation is backend `get_cost_center_budget_summary(async_session, project_names)` (`../codemie/src/codemie/service/budget/cost_center_budget_summary.py`), which `/project-budgets` calls once per assigned project. The frontend rollup card consumes only the server total. AC6 needs a decision: reuse backend per-project output, or add a frontend helper.
- **Naming mismatch.** "ProjectBudgetCard" is `BudgetDetailCard` (`ProjectBudgetsSection.tsx:106`). Reset fields are in the section header, not the card; copying the header would violate AC2.
- **Speculative:** `BudgetDetailCard` takes `projectName` and renders member/override sub-components, so a read-only variant may be needed.
- **Speculative:** zeros for unassigned projects must not render as "assigned, $0".
- **Speculative:** `/project-budgets` is unpaginated while `CostCenterProjectsManager` paginates at 10; per-project cards need alignment with that page.
- No tests in the target components.
- Design confirmation from Igor pending.

---

## 7. Summary for Complexity Assessment

Surface: `CostCenterDetailsPage.tsx`, `CostCenterProjectsManager.tsx`, the card in `ProjectBudgetsSection.tsx`, `store/costCenters.ts`, and `types/entity/costCenter.ts`, plus tests. The backend endpoint already exists, so frontend work is a store method, a type, the card list, and wiring. Novelty is low to moderate: cards and spend helpers exist; the new parts are the per-project fetch, an unassigned-state variant, and reset-free presentation. The EPMCDME-15623 summation helper is backend-only here, so AC6 needs a decision. Test posture is weak: the target components have no tests.

---

## 8. External References

- `../codemie` (resolved at `/home/siarhei/projects/codemie-dev/codemie`): endpoint `GET /v1/admin/cost-centers/{costCenterId}/project-budgets` (`src/codemie/rest_api/routers/cost_centers.py:208-239`); model `LinkedProjectBudgetSummary` (`cost_centers.py:86-88`: `project_name`, `budget_state`, extends `CostCenterBudgetSummary`); summation `get_cost_center_budget_summary` (`src/codemie/service/budget/cost_center_budget_summary.py`).
