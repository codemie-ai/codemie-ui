# EPMCDME-18913 Cost Centers Display Creator Names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show `created_by_name` (or "—") instead of the raw creator ID in the cost-center list, cost-center detail and linked-projects "Created by" cells, and search linked projects by creator name.

**Architecture:** A shared name step in `src/utils/creatorDisplay.ts` trims a name and returns it or `null`, and `formatCreatorDisplay` returns that name or the "—" placeholder. A shared `CreatorNameCell` (`src/pages/settings/administration/components/CreatorNameCell.tsx`) renders `formatCreatorDisplay` in the cost-center list and linked-projects table. The cost-center detail field uses the helper directly. `getBudgetCreatorDisplay` delegates its name and "—" fallback to `formatCreatorDisplay` and adds only the budget "System" label. Cost centers never call `getBudgetCreatorDisplay`. The backend resolves the name; the frontend does no lookup.

**Tech Stack:** React, TypeScript, Vitest, Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-11-EPMCDME-18913-cost-center-creator-names/spec.md`

Commit per task using the repository's existing convention.

## Global Constraints

- Creator cells show `created_by_name` trimmed, or "—" when missing, null, empty or whitespace. Never the ID, never "System", never blank.
- Budget output and budget files are unchanged (spec Behaviour: Budgets).
- Project `created_by` stays an ID. Do not change ownership, membership or overview readers.
- Backend (verified in `codemie/`, read-only here): `cost_centers.py:144-146` list and `:184-194` detail (nested projects included) return `created_by_name`; routes gate admin, maintainer and auditor (`cost_centers.py:130`, `:155`). The project list endpoint was not read; this plan does not depend on it.
- No `mock-server/`, `.ai-run/`, `.ai-sdlc/` or `.gitignore` edits. No new role gate.
- Do not use `createdBy` (`src/utils/helpers.ts:229-238`, `src/utils/utils.ts:172-177`) or the `DefinitionTypes.User` cell (`TableCell.tsx:112-113`). Neither takes a flat `created_by_name`.

## Review Focus

1. `created_by_name: null` on a cost-center row must show "—", never the ID. Owned by Task 3 and Task 4.
2. `created_by_name: ''` or whitespace-only must show "—". Owned by Task 1 (unit) and Tasks 3-5 (rendered).
3. A padded name such as `"  Jane Doe  "` must render trimmed. Owned by Task 1.
4. Linked-project search by user ID must not match; search by name must. Owned by Task 5.

---

### Task 1: Types and shared creator name step

**Files:**
- Create: `src/utils/creatorDisplay.ts`
- Create: `src/pages/settings/administration/components/CreatorNameCell.tsx`, `src/pages/settings/administration/components/__tests__/CreatorNameCell.test.tsx`
- Modify: `src/types/entity/costCenter.ts:75-82`, `src/types/entity/projectManagement.ts:33-49`
- Test: `src/utils/__tests__/creatorDisplay.test.ts`

**Interfaces:**
- Produces: `export const CREATOR_EMPTY_DISPLAY = '—'`; `export const resolveCreatorName = (name: string | null | undefined): string | null` (trimmed name, or `null` when empty after trimming).
- Produces: `export const formatCreatorDisplay = (name?: string | null): string` (`resolveCreatorName(name) ?? CREATOR_EMPTY_DISPLAY`).
- Produces: `CreatorNameCell` (default export, `({ name }) => <span className="text-text-primary">{formatCreatorDisplay(name)}</span>`).
- Produces: `created_by_name?: string | null` on `CostCenterListItem` (inherited by `CostCenterDetail`) and on `ProjectListItem` (inherited by `ProjectDetail`).

- [ ] **Step 1: Write the failing test**

```ts
it.each([[undefined], [null], [''], ['   ']])('returns null for %p', (v) => {
  expect(resolveCreatorName(v)).toBeNull()
})
it('trims a padded name', () => {
  expect(resolveCreatorName('  Jane Doe  ')).toBe('Jane Doe')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/__tests__/creatorDisplay.test.ts`
Expected: FAIL, module `../creatorDisplay` not found.

- [ ] **Step 3: Implement the step and add the two type fields**

Add the three exports to `src/utils/creatorDisplay.ts`, matching the signatures above. Add `created_by_name?: string | null` beside `created_by` in the two type files.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/__tests__/creatorDisplay.test.ts`
Expected: PASS, 4 cases.

Test-first: yes — `resolveCreatorName` returns `null` for undefined, null, empty and whitespace-only input, and the trimmed value for a padded name.

---

### Task 2: Budget helper reuses the shared step

**Files:**
- Modify: `src/types/entity/budget.ts` (`getBudgetCreatorDisplay` only)
- Test: `src/pages/settings/administration/__tests__/BudgetsManagementPage.createdBy.test.tsx`

**Interfaces:**
- Consumes: `resolveCreatorName`, `formatCreatorDisplay` (Task 1).

- [ ] **Step 1: Write the failing tests**

`getBudgetCreatorDisplay` with a padded name returns the trimmed name. Whitespace-only, null and empty names return "—" for a non-system budget. The same empty names return "System" for a preconfigured or `created_by: 'system'` budget. A valid name wins over "System".

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/settings/administration/__tests__/BudgetsManagementPage.createdBy.test.tsx`
Expected: FAIL, the whitespace-only and padded name cases.

- [ ] **Step 3: Implement**

```ts
export const getBudgetCreatorDisplay = (budget) => {
  const isSystemBudget = budget.is_preconfigured || budget.created_by === SYSTEM_BUDGET_CREATOR
  if (!resolveCreatorName(budget.created_by_name) && isSystemBudget) return 'System'
  return formatCreatorDisplay(budget.created_by_name)
}
```

The "—" fallback is not written here; it comes from `formatCreatorDisplay`.

- [ ] **Step 4: Run test to verify it passes**

Run the same command. Expected: PASS. Budget output changes only for padded or whitespace-only names.

---

### Task 3: Cost-center list "Created by" column

**Files:**
- Modify: `src/pages/settings/administration/CostCentersManagementPage.tsx:60-65` (type to `DefinitionTypes.Custom`), `:190-245` (add `customRenderColumns` entry for `created_by`)
- Test: `src/pages/settings/administration/__tests__/CostCentersManagementPage.test.tsx`, `CostCentersManagementPage.auditor.test.tsx`

**Interfaces:**
- Consumes: `CreatorNameCell` (Task 1).

- [ ] **Step 1: Write the failing tests**

In the maintainer list test, fixture `created_by_name: 'Jane Doe'` expects text "Jane Doe". Add rows with `created_by_name: null` and `created_by_name: '   '` expecting "—", and assert `queryByText('admin@epam.com')` is null. In the auditor test, assert the "Jane Doe" text.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/settings/administration/__tests__/CostCentersManagementPage.test.tsx src/pages/settings/administration/__tests__/CostCentersManagementPage.auditor.test.tsx`
Expected: FAIL, the raw ID renders.

- [ ] **Step 3: Implement the renderer**

Set the column to `DefinitionTypes.Custom`. Add a `created_by` entry to `customRenderColumns` that renders `<CreatorNameCell name={row.created_by_name} />`.

- [ ] **Step 4: Run test to verify it passes**

Run the same command. Expected: PASS.

Test-first: yes — the list row with `created_by_name: 'Jane Doe'` shows "Jane Doe"; `null` and whitespace show "—" and not the ID.

---

### Task 4: Cost-center detail "Created by" field

**Files:**
- Modify: `src/pages/settings/administration/CostCenterDetailsPage.tsx:155-156`
- Test: `src/pages/settings/administration/__tests__/CostCenterDetailsPage.test.tsx`

**Interfaces:**
- Consumes: `formatCreatorDisplay` (Task 1).

- [ ] **Step 1: Write the failing tests**

Fixture with `created_by_name: 'Jane Doe'` expects the text "Jane Doe". A second with `created_by_name: null` expects "—" and no `created_by` ID text.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/settings/administration/__tests__/CostCenterDetailsPage.test.tsx`
Expected: FAIL, the ID or "-" renders.

- [ ] **Step 3: Implement**

Replace `displayValue(costCenter.created_by)` with `formatCreatorDisplay(costCenter.created_by_name)`.

- [ ] **Step 4: Run test to verify it passes**

Run the same command. Expected: PASS.

Test-first: yes — detail with `created_by_name: 'Jane Doe'` shows "Jane Doe"; `null` shows "—" and not the ID.

---

### Task 5: Linked-projects "Created by" column and creator search

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/CostCenterProjectsManager.tsx:125-130` (type to Custom), `:202-213` (haystack at `:207` uses `created_by_name`), `:268-297` (renderer)
- Test: `src/pages/settings/administration/projectsManagement/__tests__/CostCenterProjectsManager.test.tsx`

**Interfaces:**
- Consumes: `CreatorNameCell` (Task 1).

- [ ] **Step 1: Write the failing tests**

Project fixture with `created_by_name: 'Jane Doe'` and `created_by: 'uuid-1'`. Expect the cell "Jane Doe". A project with `created_by_name: null` expects "—". Search "Jane" keeps the project; search "uuid-1" hides it.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/settings/administration/projectsManagement/__tests__/CostCenterProjectsManager.test.tsx`
Expected: FAIL, the ID renders and the ID search still matches.

- [ ] **Step 3: Implement**

Set the column to Custom and add a renderer as in Task 3. In the haystack, replace `project.created_by || ''` with `resolveCreatorName(project.created_by_name) ?? ''`.

- [ ] **Step 4: Run test to verify it passes**

Run the same command. Expected: PASS. Then run `npx vitest run src/pages/settings/administration` and confirm the budget tests still pass.

Test-first: yes — linked project with `created_by_name: 'Jane Doe'` renders the name and matches search "Jane"; `null` renders "—"; search by `created_by` ID does not match.
