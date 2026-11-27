# Technical Research

**Task**: model-management pagination settings administration
**Generated**: 2026-11-24
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17819, "Add pagination to the Model Management list"

## Summary
Add pagination to the Model Management list at `/settings/administration/models`.

## Description
Allow platform administrators to browse the model list in manageable pages while retaining the existing model-management controls.

## Preconditions
- A platform administrator can access `/settings/administration/models`.
- Models are available in the Model Management list.

## Scenarios of Use
1. An administrator opens Model Management and views the first page of models.
2. The administrator navigates to another page to find a model.
3. The administrator uses the existing model-management controls on a model displayed on that page.

## Affected Areas
- Settings > Administration > Model Management.
- Model list navigation and its interaction with existing filters and status-editing controls.

## Acceptance Criteria
1. When the model list exceeds one page, the administrator can navigate between pages without losing or repeating models.
2. Pagination controls indicate the current page and allow navigation only to available pages.
3. Existing model filters work with pagination; the displayed pages reflect the filtered results.
4. Existing model status controls continue to work for models on any page.
5. Pagination does not silently discard unapplied status changes when the administrator changes pages.
6. When the list fits on one page or contains no models, the page displays an appropriate single-page or empty state without unusable navigation controls.

(Caller note: repo is the codemie-ui React/TS frontend; note whether the backend model list API supports pagination.)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: show the admin model list (and keep status editing/filters).**
- `src/pages/settings/administration/ModelsManagementPage.tsx:90` - page. Renders `Table` with `items={filteredModels}` (:272), all models, no `pagination` prop, no `onPaginationChange`. Filters held in local `useState` (:109), `selected` in `useState` (:110).
- `src/pages/settings/administration/hooks/useModelsSettingsDraft.ts` - owns draft (`draft`, `initialDraft`), `changedModelNames`, `hasChanges`, `changeStatuses`, `saveChanges`, `discardChanges`. Draft holds statuses for the whole catalog keyed by `base_name`, not per row visible. Registers `useUnsavedChanges({formId:'global-model-settings'})` (:75) which warns on leaving the page when `hasChanges || saving`.
- `src/pages/settings/administration/utils/modelsFilters.ts:30` - `filterAdminModels` is client-side (search on label/base_name, provider, statuses, premiumOnly). `MODELS_FILTERS_INITIAL_STATE`, `hasActiveModelsFilters`.
- `src/pages/settings/administration/components/ModelsManagementFilters.tsx` - filter UI; calls `onChange` with the full filters object.
- `src/pages/settings/administration/components/ModelsBulkActions.tsx`, `ModelStatusSelector.tsx`, `ModelNameCell.tsx` (dirty marker via `changedModelNames`), `GlobalDefaultSelector.tsx` (takes full `models`), `ModelStatusBadge.tsx` - consumers of the model list/draft.
- `src/store/adminModels.ts:73` `adminModelsStore.indexModels()` - one GET `v1/admin/llm/status` (:83), returns `{data: AdminModelCatalogItem[]}`; keeps only `enabled` items (:86). Sets `this.models`. `bulkSetModelStatus` posts `v1/admin/llm/status/bulk` in chunks of 100 (:33).
- Page-level derived values over the full filtered list: summary text `"X of Y models · premium · disabled · deprecated"` (:123-131), `selectableModels` (:118), select-all (`isAllSelected` :280, `handleSelectAllChange` :146), selection pruning effect on filter change (:137-144), `providers` options (:112).

**Purpose B: paginate a list (existing mechanism).**
- `src/components/Pagination/Pagination.tsx:42` - props `currentPage` (0-based), `totalPages`, `setPage(page, perPage?)`, `perPage`, `perPageOptions`, `alwaysShowPerPage`. Returns `null` when `totalPages <= 1` unless `alwaysShowPerPage && perPage` (:121). Prev button hidden on page 0; page buttons windowed by span.
- `src/components/Table/Table.tsx:209-213,324-330,519` - `Table` renders `Pagination` itself when `pagination={{page,totalPages,perPage,totalCount?}}` and `onPaginationChange` supplied (non-embedded). `EmptyList` rendered for empty items (:474); `isLazyMode = !!pagination?.totalCount && !!onSelectAllChange` (:289) changes select-all semantics (selection counts across pages).
- Client-side slice precedent: `projectsManagement/CostCenterProjectsManager.tsx:140-275` (`pagedProjects`, `setPage(0)` on search, `useTableSelection` with `currentItems: pagedProjects`, standalone `<Pagination>` rendered only when `filtered.length > perPage`). Also `ImportUsersModal.tsx:208`, `ProjectMembersManager.tsx:349`, `MarketplaceAssistantsPage.tsx:43`.
- Server-side precedent: `UsersManagementPage.tsx:131`, `BudgetsManagementPage.tsx:374`, `CostCentersManagementPage.tsx:132`, `ActivityEventsPage.tsx:342`, `MCPManagementPage.tsx:181`, `CategoriesManagementPage.tsx:271` pass `pagination` + `onPaginationChange` to `Table`.
- Per-page option sets: `src/constants/index.ts:121` `DECIMAL_PAGINATION_OPTIONS` (string values 10/20/50/100); `:128` `DEFAULT_PAGINATION_OPTIONS` (12/24/45/90). `src/constants/common.ts:21,28` has numeric-valued duplicates.
- `src/pages/settings/administration/__tests__/AdminTablesPagination.integration.test.tsx` - existing admin-table pagination integration test.

**Backend pagination support**: The only list call is `GET v1/admin/llm/status` (`adminModels.ts:83`), sent with no query params; the response is destructured as `{ data }` only (`:84`) - no `pagination`/`total`/`page` field is read. `AdminModelCatalogItem` (`src/types/entity/adminModel.ts`) is the item type. The frontend code gives no evidence the endpoint accepts or returns pagination. Backend source is not in this repo: **unverified** (settle by reading the backend OpenAPI for `/v1/admin/llm/status` or inspecting a live response). Related fact: the bulk endpoint caps `updates` at 100 per request (comment `adminModels.ts:32`), which is the only backend limit recorded.

**Other touched code**: `src/router.tsx` and `src/pages/settings/tabs.tsx` (route/tab for `/settings/administration/models`); `src/store/llmModels.ts`, `src/store/appInfo.ts` (other LLM model consumers, invalidated after save); `src/pages/settings/administration/utils/modelsSettingsDraft.ts` (draft helpers, `isModelStatusEditable`).

### Decisions Already in the Code

- Whole catalog loaded in one request and filtered/summarised client-side (`adminModels.ts:83`, `modelsFilters.ts:30`). Alternative: server-side filter/page; reason: none found.
- Status edits are staged in a page-wide draft keyed by `base_name`, applied only on "Apply changes" (`useModelsSettingsDraft.ts`, page text :199 "Changes take effect only after clicking Apply changes"). Draft is independent of what rows are rendered, so it is stored in a form that survives a change of visible rows. Save iterates `catalog` (all models), not displayed rows (`saveChanges` `applyStatus`).
- Default-model validity (`defaultIsValid`) and `GlobalDefaultSelector` are computed from the full model list, not the filtered list.
- Selection is pruned to the filtered selectable rows via effect (:137-144) so hidden rows are not bulk-actioned. Selection is held as `AdminModel[]` in page state.
- Convention for pagination: 0-based `page`, `Pagination` via `Table` `pagination` prop, reset to page 0 when search/filter changes (`CostCenterProjectsManager.tsx:220-224`), `DECIMAL_PAGINATION_OPTIONS` common in admin pages.
- `Pagination` hides itself entirely at `totalPages <= 1` (`Pagination.tsx:121`); per-page selector stays only with `alwaysShowPerPage`.
- Page-hiding unsaved-changes guard exists only for leaving the page (`useUnsavedChanges`), no per-page-change confirmation.
- Note: `indexModels` drops items where `enabled` is false (:86) - the list is already a subset of the catalog.

### Task Statements Checked Against the Code

- "Existing model filters work with pagination" - holds that filters exist (client-side, `modelsFilters.ts`); filter state is local to the page (`ModelsManagementPage.tsx:109`), nothing today resets a page index.
- "Existing model status controls continue to work for models on any page" - keeps in place the draft mechanism (`useModelsSettingsDraft`) whose consumers are the page, `ModelNameCell` (dirty marker), `GlobalDefaultSelector`, `ModelsBulkActions`, `ModelStatusSelector`; the draft covers all models regardless of rows rendered.
- "Pagination does not silently discard unapplied status changes when changing pages" - holds as a current property: draft is held in the hook, not in rows (`useModelsSettingsDraft.ts`). Unverified only for any design that refetches per page (would replace `indexModels` in `saveChanges`/`setGlobalDefault`/`clearGlobalDefault`, which re-index the full list).
- "navigate between pages without losing or repeating models" - unverified against the backend (no pagination contract known). Row identity key is `base_name` (`idPath`, :271).
- "When the list ... contains no models, ... an appropriate empty state" - `Table` has `EmptyList` (`Table.tsx:474`) for empty items; `Pagination` returns null at `totalPages <= 1`. Page summary reads "0 of N models" today.
- "Models are available in the Model Management list" / admin access to `/settings/administration/models` - route exists (`src/router.tsx`, `tabs.tsx`); permission rule not examined.

### Consumers of Changed Contracts

The task changes the shape of what `Table` receives (a subset of `filteredModels`) and possibly the load contract for `indexModels`. Consumers found:
- `adminModelsStore.models` / `indexModels()` is read by: `useModelsSettingsDraft.ts` (`useSnapshot`, `indexModels` at load and after save), `adminModels.ts` internals (`setGlobalDefault`, `clearGlobalDefault`, `fetchGlobalDefault` label lookup :169), `src/store/__tests__/adminModels.test.ts`, `ModelsManagementPage.test.tsx`, `src/setupTests.tsx` (mocks).
- `filteredModels` feeds: `Table items` (:272), `selectableModels` (select-all, selection pruning, `isAllSelected`), `summary` counts. `models` (unfiltered) feeds `providers`, `GlobalDefaultSelector`, summary total.
- `ModelsBulkActions` operates on `selected` (`AdminModel[]`), `handleSelectAllChange` on `selectableModels`.
- `Table` `isLazyMode` (`Table.tsx:289`) alters select-all handling only when `pagination.totalCount` and `onSelectAllChange` are both set; this page sets `onSelectAllChange`.

### Architecture and Layers Affected
Page (`ModelsManagementPage.tsx`) -> hook (`useModelsSettingsDraft`) -> store (`adminModels`) -> `api` util -> `v1/admin/llm/*`; shared UI (`Table`, `Pagination`); util (`modelsFilters.ts`).

### Integration Points
Backend `v1/admin/llm/status`, `.../status/bulk`, `.../default`, `.../{base_name}/status`; `appInfoStore.getLLMModels` / `invalidateProjectLLMModels` after save; `useUnsavedChanges`.

### Patterns and Conventions
Valtio store + local hook state; pages use `Table`'s `pagination` prop; JSX/Tailwind; AGENTS.md says tests only on explicit request.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists. Relevant (not read in full for this analysis): `patterns/state-management.md`, `components/component-patterns.md`, `development/api-integration.md`, `testing/testing-patterns.md`, `architecture/architecture.md`. No guide read for pagination specifically.

### Architectural Decisions
No ADRs found on model management pagination. Inline comments record: bulk cap of 100 (`adminModels.ts:32`), selection pruning rationale (:135), draft/apply flow.

### Derived Conventions
See "Patterns for pagination" under Decisions.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/settings/administration/__tests__/ModelsManagementPage.test.tsx` - describes: draft settings, default options, bulk and filters (status multi-filter, search pruning selection, Switchyard read-only).
- `src/store/__tests__/adminModels.test.ts` - store.
- `src/components/Pagination/__tests__/Pagination.test.tsx`, `src/components/Table/__tests__/Table.test.tsx`.
- `AdminTablesPagination.integration.test.tsx` - admin pagination.

### Testing Framework and Patterns
Vitest (`vite.config.ts` `test.projects`) with React Testing Library; store/API mocked (see `setupTests.tsx`).

### Coverage Gaps
No test for the models page with more than one page of models; no test combining filter + page, staged changes across pages, or the empty state.

---

## 5. Configuration and Environment

### Environment Variables
None found for this area.

### Configuration Files
None governing model pagination found. Per-page choices live in `src/constants/index.ts` / `common.ts`.

### Feature Flags and Deployment Concerns
None found.

---

## 6. Risk Indicators

- Backend pagination support for `GET v1/admin/llm/status` is unverified; frontend sends no params and reads no pagination fields (`adminModels.ts:83-84`).
- Existing mechanism kept in place: full-catalog draft (`useModelsSettingsDraft`) with consumers `GlobalDefaultSelector`, `ModelNameCell`, `ModelsBulkActions`, `saveChanges` (see Consumers).
- Selection logic is page-wide (`selectableModels`, `isAllSelected`, pruning effect, `Table` `isLazyMode` at `Table.tsx:289`); a page subset changes what "select all" covers.
- Summary line and provider options are computed over the whole filtered/unfiltered list (:112, :123-131), distinct from the page slice.
- `Pagination` returns null at `totalPages <= 1` (`Pagination.tsx:121`); `Table`'s lazy-mode semantics tied to `totalCount`.
- Per-page option constants are duplicated with different value types (`constants/index.ts:121` strings vs `constants/common.ts:21` numbers).
- Speculative: filter or data changes (including post-save re-index) could leave the page index beyond the last page; existing precedent resets to page 0 only on search.
- Speculative: if the backend were paginated, the client-side filter, summary, select-all and default-validity logic would all depend on data the page no longer holds.
- Existing tests mock the store and assert on the whole list; adding pagination touches the same file.

---

## 7. Summary for Complexity Assessment

The feature lives in one page (`ModelsManagementPage.tsx`) plus shared `Table`/`Pagination`, which already provide pagination UI, a 0-based page convention, and several admin-page precedents (client-side slice in `CostCenterProjectsManager`, server-side in Users/Budgets/MCP). The model list is loaded in a single unparameterised call to `v1/admin/llm/status`, filtered client-side, and staged in a whole-catalog draft that is independent of rendered rows.

Whether the backend supports pagination is unverified in this repo; the frontend neither sends nor reads pagination data for this endpoint. Page-wide derived state (summary, selection, select-all, default validity, provider options) is the main coupling to the displayed row set.

Tests exist for the page (draft, filters, bulk) and for `Table`/`Pagination` separately, but nothing covers multi-page behaviour, filter plus page, or empty state. No config, env or flag involvement.

---

## 8. External References

None named by the task. (The caller asked whether the backend model list API supports pagination; the backend is not in this repository, so this is reported as unverified under Section 2.)
