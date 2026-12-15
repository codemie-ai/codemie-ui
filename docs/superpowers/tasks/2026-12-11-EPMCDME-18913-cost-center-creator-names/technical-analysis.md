# Technical Research

**Task**: cost-centers creator-name display budgets
**Generated**: 2026-12-11
**Research path**: codegraph

---

## 1. Original Context

```
EPMCDME-18913 — Cost Centers: Display creator names instead of raw user IDs

1. Types (src/types/entity/costCenter.ts & src/types/entity/projectManagement.ts): add optional created_by_name?: string | null to CostCenterListItem (inherited by CostCenterDetail) and to ProjectListItem.
2. Shared creator display helper: reuse or generalize the pattern of getBudgetCreatorDisplay in src/types/entity/budget.ts rather than duplicating fallback logic. Unlike Budgets, Cost Centers and linked projects have NO "System" label: if created_by_name is missing/null/empty it MUST display "—" and NEVER the raw created_by ID, an error, or a blank cell.
3. Update all Cost Centers views:
   - CostCentersManagementPage.tsx: "Created by" column in the cost-centers list table (currently column key created_by, DefinitionTypes.String, ~line 61).
   - CostCenterDetailsPage.tsx: "Created by" field in the detail card (~line 156).
   - CostCenterProjectsManager.tsx: (a) "Created by" column in the linked-projects table (~line 126); (b) client-side search filter haystack (~line 207) should search by created_by_name instead of created_by.
4. Permissions: auditor, maintainer and administrator roles see the names with no error messages.
5. Tests: unit/component tests asserting the rendered "Created by" value (known name and "—" fallback when created_by_name is null) across CostCentersManagementPage, CostCenterDetailsPage and CostCenterProjectsManager.
```

---

## 2. Codebase Findings

### Existing Implementations

Purposes named by the task: (P1) show who created a cost center; (P2) show who created a linked project; (P3) show a creator's name with a fallback, as budgets do.

**P1 — cost-center creator, list and detail**
- Cost-center list column: `src/pages/settings/administration/CostCentersManagementPage.tsx:60-65` (key `created_by`, `DefinitionTypes.String`). No `customRenderColumns` entry exists for it (`:190-245` covers only name, description, project_count, actions), so the shared Table renders the raw `created_by` value (`src/components/Table/TableCell.tsx:130-136`). A falsy value renders `-` via `truncateInput` (`src/utils/utils.ts:109-111`).
- Detail card: `src/pages/settings/administration/CostCenterDetailsPage.tsx:155-156` renders `displayValue(costCenter.created_by)` (`src/utils/utils.ts:28-29`): raw ID, `-` when null.
- Types: `CostCenterListItem` at `src/types/entity/costCenter.ts:75-82` (`created_by?: string | null` at `:79`); `CostCenterDetail` at `:84-86` extends it. No `created_by_name` in either.
- Store passthrough: `src/store/costCenters.ts:36-52` returns `response.json()` unchanged, so any extra field from the backend reaches the components untransformed.
- Dependents of the list and detail shape: `CostCentersManagementPage.tsx` (initialResponse `:70`, ProjectCountCell `:84`), `CostCenterDetailsPage.tsx:45`, `CostCenterFormPopup.tsx:34`, `store/costCenters.ts`.

**P2 — linked-project creator**
- Column: `src/pages/settings/administration/projectsManagement/CostCenterProjectsManager.tsx:125-130` (key `created_by`, `DefinitionTypes.String`). `customRenderColumns` (`:268-297`) has name, budgets, actions only, so the raw ID is rendered.
- Search haystack: `CostCenterProjectsManager.tsx:202-213`; `project.created_by || ''` at `:207`. Search is client-side over the `projects` prop (`:46`, `:198-214`), not a server query.
- Type: `ProjectListItem` at `src/types/entity/projectManagement.ts:33-49` (`created_by?: string | null` at `:38`); no `created_by_name`. `ProjectDetail` (`:57`) extends it.
- The detail page passes `costCenter.projects` (`CostCenterDetailsPage.tsx:181`) into this component.

**P3 — the existing creator-name mechanism (budgets)**
- `src/types/entity/budget.ts:35` declares `created_by_name?: string | null` on `Budget`.
- `src/types/entity/budget.ts:97-104`: `SYSTEM_BUDGET_CREATOR = 'system'`; `getBudgetCreatorDisplay(budget: Pick<Budget,'created_by'|'created_by_name'|'is_preconfigured'>)` returns `created_by_name` if truthy, else `'System'` when `is_preconfigured` or `created_by === 'system'`, else `'—'`.
- Dependents: `src/pages/settings/administration/BudgetsManagementPage.tsx:125-127` (`renderBudgetCreatedByCell`, wired at `:341`; column `created_by` at `:90-95`) and `src/pages/settings/administration/components/BudgetDetailsPopup.tsx:54`.
- Tests that pin its output: `src/pages/settings/administration/__tests__/BudgetsManagementPage.createdBy.test.tsx` (fixtures with `created_by_name` `'jdoe_user'`, `null` for `'system'` and `'deleted-user'`), `BudgetsManagementPage.details.test.tsx`, `components/__tests__/BudgetDetailsPopup.test.tsx:52-82`.
- Distance to purpose: budgets already show names; cost centers and projects show none. Searched for `created_by_name` across the repo (excluding node_modules): only `budget.ts` and the three budget test files match.

**Other touched code**
- Generic empty-value helpers: `displayValue` (`src/utils/utils.ts:28-29`, default fallback `-`) and `truncateInput` (`:109-111`, default `-`).
- Shared table cell: `src/components/Table/TableCell.tsx:85` (`TableCellContent`, also used by the mobile card list `TableCardList.tsx`).
- Role helper: `src/utils/permissions.ts:31-32` `canFilterProjectsByCostCenter` = admin, maintainer or auditor.

### Decisions Already in the Code

- **Budget creator fallback lives in one helper with a System rule.** Chosen at `budget.ts:99-104`; alternative: none recorded; reason: "none found". The helper's `'System'` branch is specific to budgets (preconfigured and `system`-created rows). **Reusing it unchanged for cost centers would print "System" for `created_by === 'system'`** (`budget.ts:103`), which the task excludes.
- **Two different empty-value glyphs in use.** Budget helper: em dash `—` (`budget.ts:103`). Generic helpers: hyphen `-` (`utils.ts:28`, `:109`), which also drives the Table String default (`TableCell.tsx:131-134`) and the existing cost-center null display (`CostCenterDetailsPage.tsx:156`). The task requires `—`.
- **`created_by` is an identifier string on both types.** `costCenter.ts:79`, `projectManagement.ts:38`. Projects use it as an ID: ownership transfer passes it as `currentOwnerId` (`projectsManagement/ProjectsManagementFull.tsx:819`), membership compares it to `user.id` (`projectsManagement/ProjectMembersManager.tsx:983`), and `ProjectOverviewSection.tsx:261` reads it as `createdById`. The name is not stored in any cost-center or project type. The alternative already used in this codebase is a server-resolved `created_by_name` on the same item, as `Budget` does (`budget.ts:35`). Data direction: the UI has only the ID; no user lookup for cost centers or projects was found.
- **Custom renderers are the convention for non-trivial cell content.** `CostCentersManagementPage.tsx:190-245` and `CostCenterProjectsManager.tsx:268-297` map column keys to `customRenderColumns` entries and mark those columns `DefinitionTypes.Custom`. Columns typed `String` render the raw field.
- **Role gates.** Write gates: `canManageCostCenters = isAdmin || isMaintainer` (`CostCentersManagementPage.tsx:104`; same in `CostCenterDetailsPage.tsx:43`); `canManage = isAdmin` for the projects manager (`CostCenterProjectsManager.tsx:165`). Read views carry no role gate on the Created by column. The task's role set matches `canFilterProjectsByCostCenter` (`permissions.ts:31-32`).

### Task Statements Checked Against the Code

- "Add `created_by_name` to CostCenterListItem and ProjectListItem" — describes a change; neither type has the field today (`costCenter.ts:75-82`, `projectManagement.ts:33-49`).
- "Reuse or generalize getBudgetCreatorDisplay rather than duplicating" — **keeps a mechanism in place**: the helper is used by `BudgetsManagementPage.tsx:125-127` and `BudgetDetailsPopup.tsx:54`, and tested by the budget test files. Its `'System'` branch conflicts with the cost-center rule: **contradicted** for direct reuse (`budget.ts:103` vs. "NO System label"). Any generalization must leave budget output unchanged.
- "Column key created_by, DefinitionTypes.String, ~line 61" — **holds**: `CostCentersManagementPage.tsx:61`.
- "Created by field in the detail card, ~line 156" — **holds**: `CostCenterDetailsPage.tsx:155-156`.
- "Created by column ~line 126; haystack ~line 207" — **holds**: `CostCenterProjectsManager.tsx:126`, `:207`.
- "Mock-server currently lacks created_by_name on project items" — **holds** in the narrow sense: no `created_by_name` appears in `mock-server/` or anywhere outside the budget files. The mock-server has no cost-center fixtures at all (grep for `cost-centers`, `project-budgets`, `budget-rollup` in the repo returned only `src/` and `docs/` files; `mock-server/` returned none).
- "Backend contract for created_by_name on cost-center and project list/detail exists" — **unverified**: no contract document in this repo mentions it (repo-wide grep; `docs/superpowers/tasks/*` has cost-center analyses without the field). What would settle it: the backend repo `codemie/` (outside this repository) schema for `v1/admin/cost-centers` list/detail and the project list items.
- "Auditor, maintainer and administrator see the names with no error messages" — **unverified** for the backend response: the UI shows the column to all three roles (no read gate on these views); whether the backend returns the name to each role is not in this repository. What would settle it: backend authorization tests in `codemie/`.

### Consumers of Changed Contracts

- `CostCenterListItem` (additive optional field): readers at `CostCentersManagementPage.tsx`, `store/costCenters.ts:36-60`, `CostCenterDetail` (`costCenter.ts:84`). All read existing fields only; an optional addition leaves them unaffected.
- `CostCenterDetail`: `CostCenterDetailsPage.tsx:45`, `CostCenterFormPopup.tsx:34`, `store/costCenters.ts:48`.
- `ProjectListItem` (additive): `CostCenterProjectsManager.tsx:46,162`, `projectsManagement/CostCenterProjectsBulkActions.tsx`, `projectsManagement/UnassignFromCostCenterConfirmationPopup.tsx`, `ProjectDetail` (`projectManagement.ts:57`), `CostCenterDetail.projects` (`costCenter.ts:85`). Existing `created_by` consumers listed under Decisions (`ProjectsManagementFull.tsx:819`, `ProjectMembersManager.tsx:983`, `ProjectOverviewSection.tsx:261`) keep reading the ID.
- Creator display helper (if generalized): `BudgetsManagementPage.tsx:125-127`, `:341`; `BudgetDetailsPopup.tsx:54`; tests listed under P3.
- Cost-center creator cells (`created_by` text): none of the three cost-center test files asserts on the rendered created-by text (`CostCentersManagementPage.test.tsx:78,87`, `CostCentersManagementPage.auditor.test.tsx:79`, `CostCenterDetailsPage.test.tsx:75`, `CostCenterProjectsManager.test.tsx:142,297` set fixtures only). Searching for the display text found no assertion.

### Architecture and Layers Affected

- **Types**: `src/types/entity/costCenter.ts`, `src/types/entity/projectManagement.ts`, `src/types/entity/budget.ts` (helper).
- **Store**: `src/store/costCenters.ts` (passthrough; no transform today).
- **Pages** (administration): `CostCentersManagementPage.tsx`, `CostCenterDetailsPage.tsx`, `projectsManagement/CostCenterProjectsManager.tsx`.
- **Shared components**: `src/components/Table/TableCell.tsx` and `TableCardList.tsx` (String columns render the raw value; Custom columns use `customRenderColumns`).
- **Utilities**: `src/utils/utils.ts` (`displayValue`, `truncateInput`), `src/utils/permissions.ts`.

### Integration Points

- REST: `v1/admin/cost-centers` (list, detail, budget-rollup, project-budgets) via `src/utils/api` (`store/costCenters.ts:29`); projects via `projectsStore` (`CostCenterProjectsManager.tsx:260`).
- No user-directory lookup for cost centers or projects was found in the frontend.

### Patterns and Conventions

- Custom cell renderers keyed by column (`customRenderColumns`), with `DefinitionTypes.Custom` on the column.
- Fallback via a typed helper (budget precedent) or `displayValue` (generic, hyphen).
- Client-side search over loaded rows (`CostCenterProjectsManager.tsx:198-214`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` is present (index `README.md`, `architecture/architecture.md`, `testing/testing-patterns.md`, `development/error-handling-patterns.md`, and others). A grep of the guides for `displayValue`, placeholders, em dash and "created by" returned no matches. No guide was found covering cost centers. `testing-patterns.md` was not read in this run.

### Architectural Decisions
None found for cost-center creator display in the repo. Budget creator display has no ADR; its rule is the code at `budget.ts:99-104`.

### Derived Conventions
- Null or missing display values use `-` through `displayValue` and Table String columns; budgets use `—` through `getBudgetCreatorDisplay`.
- Tests build fixtures as plain objects and render with Testing Library (see budget creator tests).

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/settings/administration/__tests__/CostCentersManagementPage.test.tsx` (fixtures `created_by: 'admin@epam.com'` at `:78`, `:87`).
- `src/pages/settings/administration/__tests__/CostCentersManagementPage.auditor.test.tsx` (fixture `:79`).
- `src/pages/settings/administration/__tests__/CostCenterDetailsPage.test.tsx` (fixture `:75`).
- `src/pages/settings/administration/projectsManagement/__tests__/CostCenterProjectsManager.test.tsx` (fixtures `:142`, `:297`; `created_by` search is not asserted).
- Budget pattern to copy: `src/pages/settings/administration/__tests__/BudgetsManagementPage.createdBy.test.tsx`, `components/__tests__/BudgetDetailsPopup.test.tsx:52-82`.

### Testing Framework and Patterns
Vitest 5.0.2 with `unit` and `integration` projects (`package.json:13-18`, `:145`). Component tests use Testing Library with object fixtures and a shared `api` mock (per the existing cost-center tests).

### Coverage Gaps
- No existing test asserts the cost-center list, detail or linked-project creator text, nor the `—` fallback.
- No test covers the linked-project search matching on creator.
- No test covers `created_by_name` for projects anywhere.

---

## 5. Configuration and Environment

### Environment Variables
None relevant to the feature area found.

### Configuration Files
`mock-server/db.json`, `mock-server/routes.json`, `mock-server/middleware.js`: no cost-center or project-management fixtures found (grep).

### Feature Flags and Deployment Concerns
- `COST_CENTERS` feature flag (`src/constants/featureFlags.ts:39`).
- Budget management toggle: `useBudgetManagementEnabled` used by `CostCenterDetailsPage.tsx:50`, gating the rollup card and budget columns in `CostCenterProjectsManager.tsx`.

---

## 6. Risk Indicators

- **Helper reuse changes behaviour**: `getBudgetCreatorDisplay` emits `'System'` for `created_by === 'system'` (`src/types/entity/budget.ts:103`). Reusing it unchanged for cost centers contradicts the no-System rule. Generalizing it touches `BudgetsManagementPage.tsx:125-127` and `BudgetDetailsPopup.tsx:54`.
- **Two empty-value glyphs**: `displayValue` and Table String default to `-` (`utils.ts:28`, `:109`), the helper uses `—`. The detail card and list would show different glyphs for empty values unless changed together.
- **Backend contract unverified**: no `created_by_name` in this repo's docs or mocks. Until the backend ships it, every row would show `—`, so frontend tests against fixtures do not prove the backend shape.
- **Search semantics change**: `CostCenterProjectsManager.tsx:207` searches on `created_by`; switching it to `created_by_name` stops matching on the ID and matches nothing when the name is null.
- **Project `created_by` is an ID contract**: ownership transfer (`ProjectsManagementFull.tsx:819`) and membership (`ProjectMembersManager.tsx:983`) depend on it. The new field must be additive.
- **Shared `ProjectListItem`**: `ProjectListItem` is also the shape for the project management list and `ProjectDetail`. Speculative: whether the backend must add the field to nested `projects` items on cost-center detail (`CostCenterDetailsPage.tsx:181`) or only to the list endpoint is not determined by this repo.
- **No existing assertions on creator text**: the three cost-center test files set creator fixtures but never assert the rendered text, so existing tests give no regression cover for the change.

---

## 7. Summary for Complexity Assessment

The change touches three cost-center pages (`CostCentersManagementPage.tsx`, `CostCenterDetailsPage.tsx`, `projectsManagement/CostCenterProjectsManager.tsx`), two type files (`costCenter.ts`, `projectManagement.ts`), and the shared creator helper in `budget.ts`, which has two budget consumers that must keep their output. The store and the shared Table need no structural change, but the list and linked-project columns currently render raw IDs through the String path, so they need Custom renderers. The surface is small in file count and crosses one shared helper.

Technical novelty is low: the budget creator-name pattern already exists, and the required change is mostly reuse. The one design point is the fallback rule: a shared helper with a `System` branch cannot be used unchanged, so it needs a parameter or a separate path, and the empty-value glyph must be `—` on these views while other empty values in the same tables stay `-`.

Test posture is weak on this feature: the four existing cost-center test files set creator fixtures without asserting rendered creator text, and no test covers the creator search. Key risks are the unverified backend contract for `created_by_name` (outside this repo), the search semantics change, and keeping `created_by` as the ID for project ownership and membership.

---

## 8. External References

None named by the task outside this repository. The task references only in-repo files (`src/types/entity/*`, `src/pages/settings/administration/*`). The backend schema for `created_by_name` is referenced as an assumption, not a named source; it is recorded as unverified in Section 2.
