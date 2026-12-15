# Spec: EPMCDME-18913 Cost Centers display creator names

## Intent

The "Created by" cells for cost centers and linked projects show the raw user ID. Show the creator's name instead, using the backend-supplied `created_by_name`. When no name is available, show "—". Budgets already show names and keep their current output.

## Approach

Budgets and cost centers share one name step: `resolveCreatorName` (trim, `null` when empty) and `formatCreatorDisplay` (that name, or the `—` placeholder), both in `src/utils/creatorDisplay.ts`. `getBudgetCreatorDisplay` delegates its name and `—` fallback to `formatCreatorDisplay` and keeps only the budget-specific "System" label. Cost centers and linked projects render through `formatCreatorDisplay` (via the shared `CreatorNameCell` and the cost-center detail field) and never call `getBudgetCreatorDisplay`, so "System" cannot appear there.

Considered:
- Reuse `getBudgetCreatorDisplay` unchanged. Rejected: it returns "System" for `created_by === 'system'` (`src/types/entity/budget.ts:103`), which the task excludes.
- Duplicate the fallback for cost centers. Rejected: the task forbids duplicated fallback logic.
- Shared name step in `creatorDisplay.ts`, with `getBudgetCreatorDisplay` composing it and adding only the "System" label. Chosen. This follows the reviewer note that Budgets and Cost Centers must share the same name and `—` fallback.

## Behaviour

- **Name resolution**: a `created_by_name` that is non-empty after trimming is shown as is. Anything else (missing, null, empty, whitespace) takes the fallback.
- **Budgets**: `getBudgetCreatorDisplay` keeps its output, including "System" for preconfigured or `created_by === 'system'` budgets with no valid name. The one change: a whitespace-only `created_by_name` now takes the fallback, and a padded name is shown trimmed. Its name and `—` fallback come from `formatCreatorDisplay`.
- **Cost centers and linked projects**: the fallback is always "—". Never `created_by`, never "System", never blank, never an error.
- **Cost-center list** (`CostCentersManagementPage.tsx:60-65`): the column is `DefinitionTypes.String`, so the Table renders the raw `created_by` (`src/components/Table/TableCell.tsx:130-136`). Give it a custom renderer in `customRenderColumns` (`:190-245`) and mark it `DefinitionTypes.Custom`. The Table's String default is not changed.
- **Cost-center detail** (`CostCenterDetailsPage.tsx:155-156`): replace `displayValue(created_by)` with the shared helper. The field shows "—" when no name exists.
- **Linked projects** (`CostCenterProjectsManager.tsx:125-130`, `customRenderColumns` at `:268-297`): same as the list column.
- **Search** (`CostCenterProjectsManager.tsx:202-213`, haystack at `:207`): match on `created_by_name` instead of `created_by`. Searching by user ID no longer matches. A project with no name does not match creator search.
- **Types**: add `created_by_name?: string | null` to `CostCenterListItem` (`src/types/entity/costCenter.ts:75-82`, inherited by `CostCenterDetail`) and `ProjectListItem` (`src/types/entity/projectManagement.ts:33-49`, inherited by `ProjectDetail`).
- **Project `created_by`** stays an ID. Ownership transfer (`ProjectsManagementFull.tsx:819`), membership (`ProjectMembersManager.tsx:983`) and `ProjectOverviewSection.tsx:261` are unchanged.
- **Store** (`src/store/costCenters.ts`) is unchanged. It already passes the response through.
- **Roles**: no new gate and no new error path. Auditor, maintainer and administrator see the column as they do today.

## Acceptance criteria

1. `created_by_name?: string | null` exists on `CostCenterListItem` (and so `CostCenterDetail`) and on `ProjectListItem`.
2. Cost-center and project creator cells render through `formatCreatorDisplay` (directly or via `CreatorNameCell`). They show the trimmed name, or "—" when it is missing, null, empty or whitespace. They never show the ID, "System" or a blank. Budgets show the same name and `—` fallback, plus "System" for preconfigured or `created_by === 'system'` budgets with no valid name.
3. The list, detail and linked-project "Created by" fields render the resolved value. Linked-project search matches `created_by_name` and not `created_by`.
4. Auditor, maintainer and administrator views render the name without errors. No new role gate is added.
5. Unit or component tests in the three views assert the rendered text: a known name, and "—" when `created_by_name` is null. The linked-project search is tested by name.

## Non-goals

- No backend, API or schema changes. The backend is the source of truth.
- No mock-server changes. The mock-server has no cost-center fixtures.
- No change to the meaning of project `created_by` or to the ownership and membership logic that reads it.
- No "System" label on cost centers or linked projects.
- No change to budget output or budget UI, except that whitespace-only budget creator names take the `—` fallback.
- No change to other empty-value displays in these tables. Only creator cells use "—".
- No frontend lookup of user names from IDs.
- No `src/` edits in this stage. Implementation is a later stage.

## Decisions

- Shared name step for cost centers, projects and budgets, over reusing `getBudgetCreatorDisplay` unchanged, which prints "System" for `created_by === 'system'` on cost centers. Budgets keep the "System" label inside `getBudgetCreatorDisplay`, and cost centers never call it.
- `resolveCreatorName` and the `—` constant live in `src/utils/creatorDisplay.ts`, so cost-center views do not import from `types/entity/budget.ts`. The cell lives in `components/CreatorNameCell.tsx` and is shared by the cost-center list and the linked-projects table.
- Trimming is applied in the shared name step, so budgets trim too. The only budget output change is for padded or whitespace-only names.
- Whitespace-only `created_by_name` is treated as empty and shows "—", over showing it raw.
- "—" for creator cells, over the generic "-" from `displayValue` and the Table default, as the task requires.
- Custom renderers for the list and linked-project creator columns, over changing the shared Table's String default.
- Search matches `created_by_name` only, dropping `created_by` from the haystack, over matching both, as the task requires.
- Detail card uses the shared helper, over `displayValue`, so the glyph matches the other views.

## Tests

- Each of the three views: a known name renders; `created_by_name: null` renders "—" and not the ID; an empty string renders "—"; a whitespace-only string renders "—".
- Shared name step (unit): whitespace-only and empty names resolve to the fallback; a padded name is trimmed.
- `CreatorNameCell` (unit): a valid name renders; a padded name renders trimmed; `undefined`, `null`, `''` and `'   '` render "—".
- Linked-project search: a name matches; the user ID does not.
- Existing budget creator tests stay unchanged and green. No budget test is added.

## Risks

- **Backend contract (assumption)**: the backend returns `created_by_name` on the cost-center list, the cost-center detail, the nested `costCenter.projects` items (`CostCenterDetailsPage.tsx:181`) and the project list. None of this is in this repo. If the backend omits it, every cell shows "—". Verify in `codemie/` before merge.
- **Backend authorization**: that auditor, maintainer and administrator receive the name is not verified here.
- **Fixture tests**: tests against fixtures do not prove the backend shape.
- **Search change**: searching by user ID stops working in linked projects.
- **Two glyphs in one view**: creator cells show "—" while other empty fields show "-".
- **Weak baseline**: the existing cost-center tests set creator fixtures but never assert rendered text.
