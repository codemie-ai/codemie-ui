# Technical Research

**Task**: mcp workflows filter navigation
**Generated**: 2026-10-07T00:00:00Z
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-15654 — [MCP Management] Filter Workflows by MCP catalog entry and open from MCP list count link.

Frontend-only (codemie-ui repo). We need to plan:
1. Make the Workflows count on an MCP management list row a clickable link.
2. Clicking navigates to Workflows management with the MCP catalog entry id applied as a filter (navigation state and/or query param).
3. Workflows management list reads that filter from the URL/navigation state and applies it when fetching the workflows list (assume backend GET /v1/workflows will accept a new query param for MCP catalog id filtering — contract TBD, but frontend should pass it through).
4. Workflows name-search control, when the MCP filter is active, searches only within the MCP-filtered results (i.e., both params sent together to the same endpoint, or client applies filter+search together).
5. User can clear the MCP filter to return to the default unfiltered Workflows list; after clearing, the URL/navigation state no longer carries the filter.
6. If the MCP filter references an unknown/inaccessible catalog id, show a clear empty/error state (not a silent fallback to the full unfiltered list).

Prior related work already on this branch's parent commits (ticket EPMCDME-15629): added a Workflows usage count badge to the MCP Assignments column on the MCP management list, and widened that column. This story makes that existing count into a clickable navigation link with filtering capability.

Out of scope: Assistants/Skills drill-down, MCP save validation/stripping on workflow write paths, autonomous workflow inclusion changes.

Please identify:
- Where the MCP management list and its Workflows-count cell currently live (component/file), from the EPMCDME-15629 work.
- Where the Workflows management list page/component lives, how it currently fetches workflows (API call signature, hooks/store), and how name search is wired (debounce, query params, state).
- How routing/navigation between pages is typically done in this app (react-router usage patterns, how filters are usually carried — query params vs navigation state vs Valtio store).
- Existing patterns in the app for a similar "list filtered via link from another page" or "clearable filter chip/badge" UI, if any (e.g. Projects Assignments pattern mentioned in the ticket).
- The current api.ts layer method(s) for workflows list fetching, so we know where to add an optional mcp filter param.
- Any existing empty-state / error-state components used in list pages.

---

## 2. Codebase Findings

### Existing Implementations

- `src/pages/settings/administration/components/MCPResourceCounters.tsx` — renders the three usage badges (Assistants, Skills, Workflows) for a row in the MCP management table, via `ResourceCounterBadge`. Currently passes **no `to`** for any badge, so none of them are links yet.
- `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx` — the shared badge component. Already supports an optional `to: string` prop: when present it renders a react-router `Link` instead of a plain `div`, with hover styling already built in. This is the exact mechanism EPMCDME-15654 needs for the Workflows badge — no new component required.
- `src/pages/settings/administration/projectsManagement/ProjectResourceCounters.tsx` — **direct precedent for the requested pattern**: its Workflows badge already does `buildTo('workflows-all')` using `router.resolve({ name: 'workflows-all', query: { project: project.name } })`, producing a path + query string passed as `to`. This is the "Projects Assignments" pattern the ticket references, and it filters Workflows by `project` name via a query param on the same `workflows-all` route.
- `src/pages/settings/administration/MCPManagementPage.tsx` — the MCP management list page/table (`columnDefinitions`, `assignments` column, `Table` component with `customRenderColumns` from `createColumnRenderers`). `MCPResourceCounters` is rendered inside the `assignments` column cell (confirmed via blast-radius: `MCPManagementPage → createColumnRenderers → renders <MCPResourceCounters>`).
- `src/pages/settings/administration/hooks/useMCPManagement.ts` — loads MCP configs via `mcpStore.indexConfigs`; `MCPConfig` (type `@/types/entity/mcp`) carries `id`, `linked_workflows_count`, etc. — the catalog entry id to filter by is `config.id`.
- `src/pages/workflows/WorkflowsListPage.tsx` — the Workflows management page. Composes `WorkflowsNavigation`, `WorkflowsFilters` (sidebar filter panel, hidden for some scopes), and `WorkflowsList` / `WorkflowTemplates` depending on `scope`.
- `src/pages/workflows/components/WorkflowsFilters.tsx` — the filter panel feeding `workflowsStore.setWorkflowsFilters` and the URL (`router.push({ query: {...cleanFilters} })`), with `name` doubling as the search box's key (`<Filters searchKey="name" .../>`). Filters are persisted via `getFilters`/`setFilters` (`src/utils/filters.ts`) keyed by `FILTER_ENTITY.WORKFLOWS.<scope>`, combining URL query params and per-user localStorage, URL taking priority.
- `src/store/workflows.ts` (`workflowsStore.indexWorkflows`) — builds the request URL manually: `` `v1/workflows?filter_by_user=${isUserScope}&page=${page}&per_page=${perPage}&filters=${filterString}` ``, where `filterString` is `encodeURIComponent(JSON.stringify(makeCleanObject(this.workflowsFilters)))`. There is **no separate `api.ts` wrapper method** for workflows list — the store calls `api.get(url)` directly inline. `workflowsFilters` is a loose `{ [key: string]: any }` bag, so adding an `mcp_id` (name TBD by backend contract) key here is additive and does not require a new method signature, only extending what gets merged into `this.workflowsFilters` and surfaced in the filter string.
- `src/pages/workflows/components/WorkflowsList.tsx` — triggers `workflowsStore.indexWorkflows()` on mount/scope change and reads `route.query.workflow` for a different purpose (opening a workflow details drawer), confirming the page already reads one-off query params directly off `route.query` in addition to the generic filters flow.

### Architecture and Layers Affected

- **Presentation / list cell layer**: `MCPResourceCounters.tsx` (MCP management, administration settings area) — add `to` for the Workflows badge.
- **Presentation / filter + list layer**: `WorkflowsFilters.tsx`, `WorkflowsList.tsx`, `WorkflowsListPage.tsx` (workflows area) — read the incoming filter, merge it with/override the search box, render clear affordance, render empty/error state.
- **State layer**: `src/store/workflows.ts` (`workflowsStore`) — `workflowsFilters` bag and `indexWorkflows()` URL construction.
- **Shared filter utility layer**: `src/utils/filters.ts` (`getFilters`/`setFilters`/`updateUrlWithFilters`, `FILTER_ENTITY`) — the existing persistence/URL mechanism all list filters go through.
- **Routing layer**: `src/router.tsx` (route name `workflows-all` already exists and already accepts a `project` query param via the ProjectResourceCounters precedent) and `src/hooks/useVueRouter.tsx` (`useVueRouter`/`useVueRoute`, a React Router wrapper giving Vue-Router-like `router.resolve`/`router.push`/`route.query`).

### Integration Points

- MCP management → Workflows navigation: via `router.resolve({ name: 'workflows-all', query: {...} })` + `ResourceCounterBadge`'s `to` prop — no navigation-state (React Router `state`) mechanism currently in use for this kind of cross-page filter; the established pattern is query params on the target route.
- Workflows list → backend: single endpoint `GET v1/workflows` (via `api.get`), filters passed as a URL-encoded JSON blob under `filters=`, not as discrete query keys per filter. Any new MCP filter will most likely need to be added as a key inside that `filters` JSON object to stay consistent with how `project`, `created_by`, `shared`, `categories`, `integration_type`, `name` already travel.
- Filter persistence: `getFilters`/`setFilters` use `FILTER_ENTITY.WORKFLOWS.<scope>` as the storage key and merge URL query over localStorage — any new filter key needs to be added to the relevant `FilterKeys` list (`knownFilterKeys` in `src/utils/filters.ts`) to be recognized by `getFiltersFromUrl`.

### Patterns and Conventions

- Count badge → clickable link: `ResourceCounterBadge` (`to?: string`) is a generic, reusable primitive already wired for this; apply it the same way `ProjectResourceCounters` does, swapping `project.name` for `config.id`.
- Clearable filter: no dedicated "chip" component found; today, filters are cleared by resetting the `Filters` component's internal state and calling `onApply`, or by `workflowsStore.clearWorkflowsFilters()` (called in `WorkflowsListPage` on scope change). No existing single-filter "x to remove" chip UI was found in the explored code — this applies more broadly to the `Filters`/`WorkflowsFilters` component’s stock reset behavior.
- Filter plumbing always goes through `utils/filters.ts` (`FILTER_ENTITY`, `getFilters`, `setFilters`, `updateUrlWithFilters`) and the Valtio `workflowsStore`, not component-local state, except for the one special-cased `onApply` prop path used for Favorites.
- No API-layer indirection: workflow list fetching bypasses any shared `api.ts` list-fetch helper and calls `api.get(url)` straight from the store.

---

## 3. Documentation Findings

### Guides and Architecture Docs

Relevant guides exist but were not opened in full given the budget for this document; names relevant to this task: `.ai-run/guides/architecture/routing-patterns.md`, `.ai-run/guides/patterns/state-management.md`, `.ai-run/guides/development/api-integration.md`, `.ai-run/guides/components/component-patterns.md`. Downstream agents implementing this ticket should load the P0 guides named in `AGENTS.md` for Routing, State, and Development categories before writing code.

### Architectural Decisions

None found inline beyond the conventions already described in Section 2 (filters always flow through `utils/filters.ts` + the relevant Valtio store; cross-page counters become links via `ResourceCounterBadge`'s `to` prop).

### Derived Conventions

- Route-level filtering is done via query params on the destination route's existing path (`workflows-all` style), not via React Router navigation `state`.
- The `filters` query param on `v1/workflows` is a single URL-encoded JSON object, not discrete query keys per field.

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx` — integration test with workflow fixtures (`createWorkflows`, `createWorkflowsResponse`, `createWorkflowFixture`) exercising the Workflows list page; no MCP-filter scenario present yet.
- `src/pages/settings/administration/projectsManagement/__tests__/ProjectsManagementFull.deleteEligibility.test.tsx` — covers `ResourceCounterBadge` indirectly via `ProjectResourceCounters`.
- No test file was found for `MCPResourceCounters.tsx`, `MCPManagementPage.tsx`, or `WorkflowsFilters.tsx` within the explored blast radius ("no tests found within 3 caller hops" reported for `WorkflowsFilters`, `WorkflowsNavigation`, `useMCPManagement`).

### Testing Framework and Patterns

Vitest + React Testing Library, per repo-wide convention (`AGENTS.md`); the `WorkflowsListPage.integration.test.tsx` fixture builders (`createWorkflowFixture`, `createWorkflowsResponse`) are the established pattern for mocking the `v1/workflows` response shape in tests touching this page.

### Coverage Gaps

- No existing test for the Workflows-count badge becoming a link (MCP side).
- No existing test for query-param-driven filtering of the Workflows list by anything other than the standard `WorkflowsFilters` fields.
- No existing precedent/test for an "unknown filter reference" empty/error state anywhere in the explored list pages (Workflows, Skills, Assistants, Projects) — this is a genuinely new UI state for this codebase, not an extension of one already tested elsewhere.

---

## 5. Configuration and Environment

### Environment Variables

None specific to this feature found in the explored area.

### Configuration Files

- `src/utils/filters.ts` — `knownFilterKeys` / `FILTER_ENTITY` act as the de facto filter configuration; any new MCP-id filter key needs registering here (or in a scoped `FilterKeys` object) to be read from the URL by `getFilters`.

### Feature Flags and Deployment Concerns

- `useMcpEnabled` (`src/hooks/useFeatureFlags.ts`, flag `FEATURE_FLAGS.MCP_CONNECT`) gates the entire MCP Management page; the Workflows side of this feature is not gated by that flag today, since the Workflows list page is reachable independently.

---

## 6. Risk Indicators

- Speculative: the `/v1/workflows` filter contract is JSON-encoded under a single `filters` query param; a new MCP-catalog-id filter will most plausibly be added as a key inside that same JSON blob rather than a new top-level query param, but the backend contract is explicitly TBD per the ticket — confirm before implementing.
- No existing "unknown/inaccessible filter reference → explicit empty/error state" pattern exists anywhere in the list pages explored (Workflows, Projects, Skills, Assistants) — this is new UI, not a reuse of an established component, so it carries design and implementation risk disproportionate to its visual size.
- `WorkflowsFilters`, `WorkflowsNavigation`, and `useMCPManagement` all show "no tests found within 3 caller hops" — the surfaces this ticket touches are currently untested, raising regression risk for the name-search + MCP-filter interaction (requirement 4).
- `workflowsStore.workflowsFilters` is an untyped `{ [key: string]: any }` bag — adding a new filter key is mechanically easy but type-unsafe; no compiler check will catch a key-name mismatch between the badge link and the store/consuming code.
- The badge-as-link change (`MCPResourceCounters` → `ResourceCounterBadge`) is low-risk and has a direct, already-shipped precedent (`ProjectResourceCounters`) to copy.

---

## 7. Summary for Complexity Assessment

This task touches two existing areas (MCP management list, administration settings; Workflows management list, workflows area) plus the shared filter utility (`src/utils/filters.ts`) and the Valtio `workflowsStore`. The MCP-side change (making the Workflows badge clickable) is small and has a direct, already-shipped precedent in `ProjectResourceCounters`/`ResourceCounterBadge` — effectively a one-line props change plus a `buildTo`-style helper. The Workflows-side change is larger: wiring an incoming filter through `WorkflowsFilters`/`workflowsStore`/`v1/workflows`, making it compose with the existing name-search, adding a clear affordance, and inventing a new empty/error UI state for an unknown filter reference that has no precedent anywhere else in the codebase.

Technical novelty is concentrated in two places: (1) the backend filter contract for MCP-id is explicitly TBD, so the frontend will need to pass through an as-yet-unspecified param shape, likely nested inside the existing JSON-encoded `filters` query parameter; and (2) the "unknown/inaccessible catalog id → explicit empty/error state" requirement has zero existing analog in this codebase's list pages, meaning new UI and new logic (distinguishing "zero results" from "invalid filter reference") rather than extension of a tested pattern.

Test coverage posture is weak across all the surfaces this ticket touches — `WorkflowsFilters`, `WorkflowsNavigation`, and `useMCPManagement` have no tests within three caller hops, and the one integration test that exists (`WorkflowsListPage.integration.test.tsx`) does not exercise any MCP-filter scenario. Combined with the untyped `workflowsFilters` bag and the TBD backend contract, the main risk is scope creep in the Workflows-list-side implementation and in test authoring, not in the MCP-list-side link change, which is close to copy-paste from existing code.

---

## 8. External References

None named by the task.
