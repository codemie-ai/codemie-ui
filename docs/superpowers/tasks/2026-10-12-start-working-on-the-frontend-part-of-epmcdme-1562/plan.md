# EPMCDME-15624 Frontend: Cost Center Per-Project Budget Rows Implementation Plan

> **Revised 2026-11-17** after the design change attached to EPMCDME-15625 (screenshots). The original plan (separate read-only card section, no reset period anywhere) is superseded; see "Design change" below.

**Goal:** Show each project linked to a cost center, in the existing linked-projects table, with its reset period, spend / budget and usage, and let the admin expand the row to see the project's read-only category cards.

**Architecture:** The backend `GET /v1/admin/cost-centers/{id}/project-budgets` returns one summary per linked project, including each budget's `budget_duration` (added for this change, `../codemie` commit `6268edc650`). `CostCenterProjectsManager` fetches it once and adds three columns to the existing `Table`; its `onToggleExpand` / `renderExpandedRow` render `CostCenterBudgetCards` for the expanded project.

**Tech Stack:** React 18, TypeScript, Valtio stores, Vitest + React Testing Library.

**Spec:** none (requirements inline). Acceptance criteria below stand in for the spec.

## Design change

- Previously: the per-project cards sat in a separate section below the table and no reset period was shown anywhere.
- Now: the table gets Reset period, Spend / budget and Used columns (after the existing ones, which all stay); the category cards move into the expandable row, with a "View project budget" link.
- Why reset period is allowed now: each project has exactly one reset period, so showing it per project is accurate. What stays forbidden is any aggregated or cost-center-wide reset value.
- Unknown or partial spend follows the 16318 rule: shown as "-", never as 0 or as a partial sum presented as whole.

## Acceptance criteria

- The linked-projects table keeps all its existing columns and adds Reset period, Spend / budget and Used.
- Reset period shows the project's own period (Daily / Weekly / Monthly, or the raw duration for other values). No aggregated, averaged or representative reset value, and no reset date or next-reset, appears anywhere.
- Spend / budget shows the project total; Used shows a status-coloured bar with the percentage.
- A project with unknown spend (`current_spending` null, `spend_unavailable` or `spend_partial`) shows "-" for spend (the budget half still shows) and "-" for Used. The same rule applies to a category card.
- A linked project without an assigned budget stays in the table: its three columns show "-", never "assigned, $0", and its expanded cards read "not assigned".
- Expanding a row shows the three read-only category cards (Platform, CLI, Premium models) and a "View project budget" link. The chevron points right when collapsed and down when expanded.
- A cost center with no linked projects keeps the table's own empty state. A failed budget fetch shows an error message above the table; the table still renders.

## Assumptions

- Budget data comes from the existing `/project-budgets` rows. No frontend summation helper is added; cross-project summation is server-side.
- `/project-budgets` is unpaginated. The table keeps its client-side search and paging (`PAGE_SIZE` 10); the budget map is looked up by project name.
- `CostCenterProjectsManager` remounts on refresh because `loadCostCenter` sets `loading`; the fetch also re-runs when `costCenterId` changes, and clears the previous rows first.
- The shared `Table` shows the expand chevron on every row, including projects without a budget (the design hides it). Accepted; not worth changing the shared component.

## Global Constraints

- Read-only: no `ProjectBudgetManagementControl`, no edit or reset actions.
- Overrides line is hidden in the read-only card (no override data in the cost center payload).
- The shared `Table` is not modified; the chevron direction is set with a scoped CSS rotate on this table only.

## Negative constraints

- No reset date / next-reset field, and no aggregated or averaged reset value. Owner: Task 3 (columns read only `budget_duration` per project).
- Unassigned rows (zeros) never render as spend or budget. Owner: Task 3 (`isAssigned` guard) and Task 2 (maps unassigned to `maxBudget: null`).
- Unknown or partial spend never renders as a number. Owner: `hasUnknownSpend` in Task 1, used by Tasks 2 and 3.
- No frontend summation helper. Owner: Task 3 (renders the row's own totals).
- No whole-suite gates, review, or commit tasks here; the calling flow owns them.

---

### Task 1: Types and store method

**Files:**
- Modify: `src/types/entity/costCenter.ts`
- Modify: `src/store/costCenters.ts`

**Interfaces:**
- Produces: `LinkedProjectBudget` (project-level and per-budget `spend_unavailable` / `spend_partial`, `budget_state`, `budgets[]` with `budget_duration`), `hasUnknownSpend(item)`, and `costCentersStore.getCostCenterProjectBudgets(id)` calling `GET ${COST_CENTERS_BASE_URL}/${encodeURIComponent(id)}/project-budgets`.

Test-first: no — typed pass-through; exercised by Tasks 2 and 3.

### Task 2: Read-only `BudgetDetailCard` and `CostCenterBudgetCards`

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectBudgetsSection.tsx` (export `BudgetCardData` and `BudgetDetailCard`; `readOnly` prop hides the overrides line; `projectName` optional only when read-only)
- Modify: `src/pages/settings/administration/projectsManagement/CostCenterBudgetCards.tsx` (expanded-row content)
- Tests: `__tests__/BudgetDetailCard.test.tsx`, `__tests__/CostCenterBudgetCards.test.tsx`

**Interfaces:**
- Produces: `CostCenterBudgetCards: FC<{ projectName: string; row?: LinkedProjectBudget }>` rendering three `BudgetDetailCard readOnly` tiles and a "View project budget" link.
- Mapping: assigned row with a matching category budget maps to card data (spend becomes null when `hasUnknownSpend`); otherwise a not-assigned card. Unassigned rows never read their zeros.

Test-first: yes — read-only card shows spend / limit and no overrides or reset text; unassigned and missing rows render "not assigned" and never "$0"; partial spend is not shown as a figure.

### Task 3: Columns and expandable row in `CostCenterProjectsManager`

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/CostCenterProjectsManager.tsx`
- Test: `__tests__/CostCenterProjectsManager.test.tsx`

Behavior:
- Fetch `getCostCenterProjectBudgets(costCenterId)` once per cost center into a `Map` by project name; on failure show the error message above the table.
- Add `budget_period`, `budget_spend`, `budget_used` custom columns after the existing columns (before actions).
- Reset period: the first budget's `budget_duration` mapped to Daily / Weekly / Monthly; "-" without one.
- Spend / budget: `formatCurrency(spent, '-') / formatCurrency(budget_limit)`, spend coloured by `getSpendColorFromValues`; "-" for unassigned rows.
- Used: `SpendingProgressBar` with the shared thresholds; "-" when the percentage is unknown.
- Pass `expandedRowIds`, `onToggleExpand` and `renderExpandedRow` to `Table`; chevron rotated via the table's `className`.

Test-first: yes — columns show period, spend / budget and used for an assigned project and "-" for an unassigned one; unknown or partial spend shows "-"; cards render only for an expanded row; a failed fetch shows the error message.

`CostCenterDetailsPage.tsx` needs no change.

---

Digest source: 3 tasks; Test-first yes for 2 and 3, no for 1.
