# Technical Research

**Task**: workflows filters mcp-config
**Generated**: 2026-10-08
**Research path**: codegraph

---

## 1. Original Context

Replace the ad hoc ?mcp_config_id= chip mechanism on /workflows/all with a proper persistent "MCP Servers" dropdown filter on that page, following the existing project/categories filter pattern exactly — sticky across navigation (localStorage + URL), server-side search, composable with other filters.

Required changes (already scoped by a prior investigation, confirm against current code):
1. src/utils/filters.ts — add 'mcp_config_id' to knownFilterKeys.multiple array.
2. src/pages/workflows/constants.ts — add mcp_config_id: [] as string[] to INITIAL_WORKFLOWS_FILTERS.
3. New hook src/hooks/useMcpConfigOptions.ts, following src/hooks/useProjectOptions.ts's exact shape (useState<FilterOption[]> + useCallback loader), backed by mcpStore.indexConfigs({ search: value }) from src/store/mcp.ts.
4. src/pages/workflows/components/WorkflowsFilters.tsx — add mcp_config_id?: string[] to the WorkflowsFilters interface; wire useMcpConfigOptions with an initial load effect; add mcp_config_id to initialFilterValues destructure from getFilters<WorkflowsFilters>(); insert a new filterDefinitions entry (FilterDefinitionType.Multiselect, label "MCP Servers") between the integration_type entry and the CREATED_BY entry, wired the same way as the existing project definition (server-side onFilter/loading/filterPlaceholder); add delete newQuery.mcp_config_id in handleApply; add an emptiness check in areFiltersEmpty.
5. src/pages/workflows/components/WorkflowsList.tsx — remove the ad hoc mcpConfigId/clearMcpFilter/mcpFilterChip mechanism (mount effect reading route.query.mcp_config_id, the chip render in two places) and the now-unused CrossIcon and Button imports (confirm Button truly unused elsewhere in the file).
6. src/pages/workflows/WorkflowsListPage.tsx — remove the effect that reads route.query.mcp_config_id and calls workflowsStore.clearWorkflowsFilters()/setWorkflowsFilters().

No changes needed to MCPResourceCounters.tsx / ProjectResourceCounters.tsx.

---

## 2. Codebase Findings

### Existing Implementations

- `src/utils/filters.ts` — `knownFilterKeys.multiple` (lines 68-79) currently lists `project, index_type, type, categories, roles, tags, users, projects, budgets, integration_type` — no `mcp_config_id`. `getFilters`/`getFiltersFromUrl`/`setFilters`/`updateUrlWithFilters` are the generic URL+localStorage sync layer every entity filter uses; they treat `multiple` keys as repeated query params (`searchParams.append`).
- `src/pages/workflows/constants.ts` — `INITIAL_WORKFLOWS_FILTERS` (lines 44-51) has `name, project, shared, created_by, categories, integration_type`; no `mcp_config_id` key yet.
- `src/hooks/useProjectOptions.ts` — exact 23-line pattern to mirror: `useState<FilterOption[]>([])` + `useCallback` loader that calls a store method with a search string and maps results to `{ label, value }`.
- `src/store/mcp.ts` — `mcpStore.indexConfigs(filters?: MCPFilters, page?, perPage?) => Promise<MCPConfig[]>`. `MCPFilters` (src/types/entity/mcp.ts:78-85) is `{ page?, per_page?, category?, search?, is_public?, active_only? }` — `search` is the correct field for `{ search: value }`.
- `src/pages/workflows/components/WorkflowsFilters.tsx` — the component implementing the existing filter sidebar for `/workflows/*`:
  - `WorkflowsFilters` interface (lines 42-49): `name?, project?, shared?, created_by?, categories?, integration_type?` — no `mcp_config_id`.
  - `initialFilterValues` IIFE (lines 98-116) destructures each key from `getFilters<WorkflowsFilters>(...)` with a default from `INITIAL_WORKFLOWS_FILTERS`.
  - `filterDefinitions` `useMemo` array (lines 193-280): order is `categories`, `project`, `integration_type`, `CREATED_BY`, `shared`, filtered by `scope`. The `project` definition (lines 206-220) is the model to copy for MCP: `config: { maxSelectedLabels, filter: true, filterPlaceholder, onFilter: handleProjectFilter, loading: isLoadingProjects, emptyFilterMessage }`.
  - `handleApply` (lines 282-318): deletes six known query keys from `newQuery` before merging `cleanFilters`; `mcp_config_id` is not among them.
  - An `areFiltersEmpty` computation was not shown in context fetched but by analogy with `AssistantFilters.tsx` (`checkEmptyFilters` over a `USER_VISIBLE_FILTER_KEYS` list or similar) is expected nearby in the file — not confirmed verbatim in this research pass; verify directly before editing.
- `src/pages/workflows/components/WorkflowsList.tsx` — the ad hoc mechanism to remove:
  - Lines 109-120: mount `useEffect` reading `route.query.mcp_config_id`, calling `workflowsStore.setWorkflowsFilters({ mcp_config_id: [mcpConfigId] })`, then `workflowsStore.indexWorkflows()`.
  - Lines 274-301: `mcpConfigId` derived from `workflowsFilters`, `clearMcpFilter` (deletes `newQuery.mcp_config_id`, routes, clears `workflowsStore.workflowsFilters.mcp_config_id`, re-indexes), and `mcpFilterChip` JSX using `Button` and `CrossIcon`.
  - Chip is rendered at line 306 (empty-state branch, `{mcpFilterChip}`) and referenced again further down in the main render — confirmed two render sites per the ticket; only the first was captured verbatim here, confirm the second before editing.
  - `Button` is also used elsewhere in the file for workflow card actions — check line-by-line before deleting the import; `CrossIcon` appears only in `mcpFilterChip` in the excerpt seen.
- `src/pages/workflows/WorkflowsListPage.tsx` — lines 42-52: the effect to remove. It calls `workflowsStore.clearWorkflowsFilters()` then conditionally `workflowsStore.setWorkflowsFilters({ mcp_config_id: [mcpConfigId] })` based on `route.query.mcp_config_id`, gated on `!isFavorites`.
- `src/store/workflows.ts` — `workflowsStore.workflowsFilters` typed loosely as `{ [key: string]: any }` (line 54), initialized from `INITIAL_WORKFLOWS_FILTERS` (line 153) — adding `mcp_config_id: []` there flows straight through with no type friction.

### Architecture and Layers Affected

- **Pages/components layer**: `src/pages/workflows/components/WorkflowsFilters.tsx`, `WorkflowsList.tsx`, `src/pages/workflows/WorkflowsListPage.tsx`, `src/pages/workflows/constants.ts`.
- **Hooks layer**: new `src/hooks/useMcpConfigOptions.ts`, modeled on `src/hooks/useProjectOptions.ts`.
- **Utils layer**: `src/utils/filters.ts` (`knownFilterKeys`).
- **Store layer**: `src/store/mcp.ts` (`mcpStore.indexConfigs`, consumed not modified), `src/store/workflows.ts` (consumes `INITIAL_WORKFLOWS_FILTERS`, no code change expected there).
- No backend/API changes — `mcpStore.indexConfigs` and the `v1/mcp-configs` endpoint already exist and are used elsewhere (marketplace modal, admin management).

### Integration Points

- `Filters` generic component (`src/components/Filters/Filters.tsx`) renders any `FilterDefinitionType.Multiselect` definition uniformly — the new MCP entry needs no changes to `Filters.tsx` itself.
- `getFilters`/`setFilters` (`src/utils/filters.ts`) are shared across many entities (`FILTER_ENTITY.WORKFLOWS`, `.ASSISTANTS`, etc.) — adding `mcp_config_id` to the global `knownFilterKeys.multiple` array affects URL/storage parsing for every entity, not just workflows (same as `integration_type` already does); this is the established convention, not a new risk.
- `mcpStore.indexConfigs` is also called from `useMarketplaceModal.ts` (assistants MCP marketplace) and `useMCPManagement.ts` (admin) — the new hook is an additional, independent caller.

### Patterns and Conventions

- Options hooks: `useState<FilterOption[]>([]) ` + `useCallback` async loader calling a store method, mapping `{ label, value }`. (`useProjectOptions`, by extension `useMcpConfigOptions`.)
- Filter definitions: object literal with `name`, `label`, `type: FilterDefinitionType.Multiselect`, `value`, `options`, and a `config` bag for server-side search (`filter: true`, `filterPlaceholder`, `onFilter`, `loading`, `emptyFilterMessage`) — exactly the `project` definition shape.
- `handleApply` in `WorkflowsFilters.tsx` explicitly deletes each known filter key from the current query before merging new ones, to avoid stale leftover params — any new filter key must be added to that delete list.
- `FILTER_ENTITY.WORKFLOWS` + scope forms the storage/URL key (`getFilters`/`setFilters` take `` `${FILTER_ENTITY.WORKFLOWS}.${scope}` ``).

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/patterns/state-management.md` and `.ai-run/guides/patterns/custom-hooks.md` are the relevant P1 guides for hooks/state conventions (not opened verbatim in this pass; the codebase pattern from `useProjectOptions.ts` is already a concrete, directly-applicable template).
- No guide specifically documents the filters subsystem (`src/utils/filters.ts`) beyond general state-management guidance; conventions were derived from code (section 2).

### Architectural Decisions

- None found specific to this filter mechanism beyond the code itself; the existing per-entity filter definitions (`AssistantFilters.tsx`, `WorkflowsFilters.tsx`, `SkillsFilters.tsx`, `DataSourceFilters.tsx`) establish an unwritten but consistent convention this task extends.

### Derived Conventions

- See "Patterns and Conventions" above — derived entirely from source, no inline ADR comments found on this topic.

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx` — large integration suite exercising `/workflows/all` through `renderPage`. Contains two tests directly tied to the current ad hoc mechanism:
  - `'includes mcp_config_id inside the filters= blob when present in the URL'` (asserts `filters.mcp_config_id` from the outgoing API URL equals `['mcp-1']` when `route.query.mcp_config_id = 'mcp-1'`).
  - `'carries mcp_config_id alongside a later name-search fetch'`.
  These tests assert on the *current* ad hoc query-param behavior and will need to be revisited/rewritten once the dropdown filter replaces it (they are not scoped as "needs changes" by the ticket, but they do exercise the exact code paths items 5 and 6 remove).
- `src/hooks/__tests__/useProjectOptions.test.ts` — existing unit test for the hook shape `useMcpConfigOptions` will mirror; a parallel test is a reasonable sibling but is not in the required-changes list.
- No test file currently targets MCP-specific workflow filtering beyond the two cases above.

### Testing Framework and Patterns

- Vitest + React Testing Library, two projects (`unit`, `integration`). Integration tests use `renderPage`, `mockAPI`, `mockRouterState` test-utils (`@/test-utils/integration`, `@/hooks/__mocks__/useVueRouter`).

### Coverage Gaps

- No existing test for a "project"-style server-side-search multiselect specifically for MCP configs (the hook `useMcpConfigOptions` and the new filter definition are both new surface with no direct unit coverage yet).
- The two integration tests referencing `mcp_config_id` via query param will likely fail or need updating once the ad hoc mechanism is removed — this is a direct consequence of items 5/6, not a speculative risk.

---

## 5. Configuration and Environment

### Environment Variables

- None specific to this feature found.

### Configuration Files

- None specific to this feature; standard `v1/mcp-configs` REST endpoint accessed via `api.ts` through `mcpStore`.

### Feature Flags and Deployment Concerns

- None found gating this filter or the MCP config listing endpoint.

---

## 6. Risk Indicators

- The two integration tests asserting on the `mcp_config_id` query-param ad hoc mechanism (`WorkflowsListPage.integration.test.tsx`) exercise exactly the code paths items 5 and 6 remove — they will need updating/replacing when this change lands; not flagged as in-scope by the ticket but will break if untouched.
- `areFiltersEmpty` in `WorkflowsFilters.tsx` was not read verbatim in this pass (only inferred by analogy with `AssistantFilters.tsx`'s `checkEmptyFilters` pattern) — confirm its exact shape before adding the `mcp_config_id` emptiness check.
- The second render site of `mcpFilterChip` in `WorkflowsList.tsx` (ticket says "two places") was not captured verbatim — only the empty-state branch (`{mcpFilterChip}` near line 306) was confirmed directly; locate and remove the second occurrence during implementation.
- `Button` import removal in `WorkflowsList.tsx` needs explicit verification — the ticket itself flags this ("confirm Button truly unused elsewhere in the file"), and `Button` is a very commonly reused component across this file's workflow-card actions.
- Adding `mcp_config_id` to the global `knownFilterKeys.multiple` array in `src/utils/filters.ts` affects URL/localStorage parsing for all `FILTER_ENTITY` consumers, not just workflows — consistent with existing precedent (e.g. `integration_type`) but worth a sanity check that no other entity already special-cases that key.
- Speculative: none required — the ticket's scoped changes are all confirmed as consistent with current code structure; no new schema, migration, or backend change is implied anywhere in this research.

---

## 7. Summary for Complexity Assessment

This task touches the pages/components layer (`WorkflowsFilters.tsx`, `WorkflowsList.tsx`, `WorkflowsListPage.tsx`, `constants.ts`), a new hooks-layer file (`useMcpConfigOptions.ts`), and one shared utils-layer constant array (`knownFilterKeys` in `filters.ts`). All six required changes are confirmed consistent with the current source: `knownFilterKeys.multiple`, `INITIAL_WORKFLOWS_FILTERS`, the `WorkflowsFilters` interface, the `filterDefinitions` array ordering, `handleApply`'s delete list, and the ad hoc mechanism's exact locations in `WorkflowsList.tsx` and `WorkflowsListPage.tsx` were all located and read. The new hook has a one-to-one template (`useProjectOptions.ts`, 23 lines) and the new filter definition has a one-to-one template (the existing `project` entry), so there is no novel pattern to invent — this is additive, convention-following work plus deletion of a well-isolated ad hoc code path.

The main source of friction is not design uncertainty but test and surface-area management: two integration tests directly assert on the mechanism being removed, `areFiltersEmpty` and the second `mcpFilterChip` render site need direct confirmation during implementation (not fully captured verbatim in this research pass), and the `Button` import removal requires a full-file scan rather than a local one. None of this implies additional component scope beyond the six files already named by the ticket — it is a well-scoped, convention-following filter swap with a contained but real test-maintenance tail.

---

## 8. External References

None named by the task.
