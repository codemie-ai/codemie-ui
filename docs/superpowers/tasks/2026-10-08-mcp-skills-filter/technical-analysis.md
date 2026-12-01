# Technical Research

**Task**: skills mcp filter
**Generated**: 2026-10-08
**Research path**: codegraph

---

## 1. Original Context

Frontend part of EPMCDME-15653: [MCP Management] Filter Skills by MCP catalog entry and open from MCP list count link.

Story: As a platform user managing MCP server configurations, I want to open the Skills list filtered to assets that reference a selected MCP server so that I can review blast radius and maintain dependencies after seeing the count on the MCP list row.

Background: MCP catalog entries are shared configurations referenced from Skills via `mcp_servers`. After EPMCDME-15629 surfaces a Skills count on each MCP list row, clicking that count should open Skills management with that MCP pre-selected, with normal search operating within the filtered view. This mirrors how Projects assignment badges link into scoped asset lists and parallels the Assistants MCP drill-down story.

Two concrete frontend deliverables:
(1) Skills list filtering by a new `mcp_config_ids` filter — add an "MCP SERVERS" multiselect dropdown to the Skills list filters, positioned after `categories` and before `Created by`, following the same implementation approach as the existing `categories` filter (same component pattern, same way it builds query params / interacts with the skills store).
(2) On the MCP management page, the Skills badge/count shown per MCP row (added in EPMCDME-15629, already implemented — look for MCPResourceCounters / assignments column renderer per recent commits) needs to become a link that navigates to the Skills management page with the MCP filter pre-applied (i.e., `mcp_config_ids` filter set to that MCP's id).

Acceptance criteria (from Jira):
- From the MCP management list, activating the Skills count for MCP row R opens Skills management with filter R applied.
- With MCP filter R active, every visible row is a Skill whose catalog MCP attachments reference R, consistent with the Skills badge count for that user.
- Skills that reference R but are not visible under normal Skills list rules are excluded, consistent with the badge count for that user.
- Search while the MCP filter is active applies only within the MCP-filtered Skills.
- Clearing the MCP filter reloads the default unfiltered Skills list and removes the MCP filter from navigation state.
- An unknown or inaccessible catalog ID shows a clear empty or error state—not a silent, unfiltered list.

Out of scope: Assistants/Workflows drill-down, usage badges/counting on MCP list itself (already done in EPMCDME-15629), changing MCP delete rules, inline asset picker without navigation.

Backend lives in a sibling repo at ../codemie (relative to this UI repo) — check if a `mcp_config_ids` query param already exists on the skills list API, or if it needs backend changes (note for the spec, this flow only implements the frontend).

Investigate:
- How the existing `categories` filter is implemented in the Skills list page (component, store, query param wiring, URL/navigation state) — this is the exact pattern to replicate for MCP servers.
- Where the MCP server list for the multiselect's options would come from (store, API) — likely the same MCP catalog list used elsewhere (e.g. MCPToolkit forms, MCP management page).
- The MCP management page's Skills count/badge rendering (MCPResourceCounters, assignments column renderer) added for EPMCDME-15629 — current implementation, props, and where it would need to become a Link/navigate call.
- How navigation state / query params carry filters into the Skills list page today (router, search params, store hydration on mount) so the MCP-id-prefilled navigation can reuse that mechanism.
- Existing tests for the categories filter and for the MCP badge/count renderer, to understand testing conventions.

---

## 2. Codebase Findings

### Existing Implementations

**Skills filters (frontend)**
- `src/pages/skills/components/SkillsFilters.tsx` — `SkillsFiltersComponent`; builds a `filterDefinitions` array (`project`, `categories`, `created_by`, `visibility`) consumed by the generic `<Filters>` component. The `categories` definition (lines 133-142) is the exact template to replicate: `type: FilterDefinitionType.Multiselect`, `value: filters.categories ?? []`, `options: categoryOptions`, `config: { maxSelectedLabels: 3 }`. Options are loaded in `loadCategoryOptions` via `skillsStore.getSkillCategories()` inside a `useEffect`.
- `src/pages/skills/SkillsListPage.tsx` — renders `SkillsFiltersComponent` in the sidebar, computes `activeFilters` (adds `scope`/`visibility`), passes to `useSkills(activeFilters, currentPage, currentPerPage)`.
- `src/pages/skills/hooks/useSkillsFilters.ts` — `useSkillsFilters({ scope })`; merges `SKILL_FILTER_INITIAL_STATE` with filters persisted via `getFilters`/`setFilters` (localStorage + URL, keyed `FILTER_ENTITY.SKILLS.<scope>`); `handleFilterChange` detects an "all empty" reset and writes `SKILL_FILTER_INITIAL_STATE` back.
- `src/pages/skills/hooks/useSkills.tsx` — calls `skillsStore.indexSkills(filters, page, perPage)` on filter/page change.
- `src/store/skills.ts` — `skillsStore.indexSkills` builds `v1/skills?page=&per_page=&filters=<encoded JSON>`; the entire filters object (whatever keys are present) is JSON-encoded as one query param — no per-field query-param wiring needed on the frontend side to add a new filter key.
- `src/types/entity/skill.ts:167` — `SkillsFilters` interface currently has `search, project, visibility, categories, created_by, scope`. **No `mcp_config_ids` field yet.**
- `src/utils/filters.ts` — `getFilters`/`setFilters`/`checkEmptyFilters`/`createEmptyFilters` are the generic persistence helpers used by `useSkillsFilters`; `updateUrlWithFilters` (referenced, not shown) syncs filters to the URL on `setFilters`.

**MCP catalog (frontend)**
- `src/store/mcp.ts` — `mcpStore` (Valtio proxy): `configs`, `pagination`, `filters: MCPFilters`, `indexConfigs(filters?, page?, perPage?)` → `GET v1/mcp-configs`, `getConfig(id)`, `getCachedConfig(id)` (reads an in-memory `catalogCache`). This is the natural source for the multiselect's MCP server options (id/name pairs), already used by `MCPManagementPage.tsx` and the Assistant `MCPToolkit` forms.
- `src/types/entity/mcp.ts` — `MCPConfig` (has `linked_skills_count`, `linked_assistants_count`, `linked_workflows_count` per EPMCDME-15629) and `MCPFilters`.

**MCP management page — Skills badge (EPMCDME-15629, already implemented)**
- `src/pages/settings/administration/components/MCPResourceCounters.tsx` — renders three `ResourceCounterBadge` (Assistants/Skills/Workflows) from `config.linked_*_count`. **No `to` prop passed today** — the Skills badge is currently non-interactive.
- `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx` — **already supports an optional `to?: string` prop**: when `to` is set it renders a react-router `<Link to={to}>` instead of a plain `<div>`, with hover/cursor styling already in place. This is the exact mechanism the Projects-badges-link-into-scoped-asset-lists precedent (named in the story) uses, and it is already written generically — turning the Skills badge into a link means passing `to` into the one `ResourceCounterBadge` call for Skills in `MCPResourceCounters.tsx`, no new component needed.
- `src/pages/settings/administration/utils/columnRenderers.tsx` — `createColumnRenderers().assignments` renders `<MCPResourceCounters config={item} />`; `item` here is the full `MCPConfig` row (has `.id`), so the id needed to build the Skills-list link is already in scope at the render site.
- `src/pages/settings/administration/MCPManagementPage.tsx` — owns the `Table` + `createColumnRenderers` wiring; no navigation logic for this flow yet.

**Routing / navigation**
- `src/hooks/useVueRouter.tsx` — legacy Vue-style router shim over React Router v7 (`useVueRouter()` → `useReactRouter()`); `router.push({ name, params, query })`. `SkillsListPage` and `goBackSkills` use this.
- Native `react-router` `useNavigate`/`<Link>` is also used directly elsewhere (e.g. `MCPManagementPage.tsx`, `ResourceCounterBadge`). Both navigation idioms coexist in this codebase; `.ai-run/guides/architecture/routing-patterns.md` documents both the native and the project's `useSearchParams` hooks (Variant A/B) for query-param-based filter pages.
- `src/utils/filters.ts` + `src/hooks/useSearchParams.ts` are the mechanism by which filter state crosses page loads via the URL (hash-aware). This is the natural mechanism to prefill `mcp_config_ids` on navigation into Skills management from the MCP row link.

### Architecture and Layers Affected

- **UI layer / page**: `src/pages/skills/SkillsListPage.tsx`, `src/pages/skills/components/SkillsFilters.tsx` (new filter definition), `src/pages/settings/administration/components/MCPResourceCounters.tsx` (new `to` link), `src/pages/settings/administration/utils/columnRenderers.tsx` (pass MCP id through).
- **State layer**: `src/store/skills.ts` (filters flow through unchanged — one JSON blob param), `src/store/mcp.ts` (source of MCP server options for the new multiselect), `src/pages/skills/hooks/useSkillsFilters.ts` (persisted filter state).
- **Types layer**: `src/types/entity/skill.ts` (`SkillsFilters` interface needs the new field).
- **Routing layer**: filter-carrying navigation from MCP management → Skills management (hash-router query params / `useSearchParams`).

### Integration Points

- Skills store ↔ backend `GET /v1/skills` (single JSON `filters` query param — see External References, backend already accepts `mcp_config_ids`).
- MCP store ↔ backend `GET /v1/mcp-configs` (source of the multiselect's catalog options).
- `MCPResourceCounters` ↔ `ResourceCounterBadge` (existing `to` prop) ↔ react-router `<Link>`.
- Skills list page ↔ URL query params / `useSearchParams` persisted filter state (cross-page handoff point for the MCP-id prefill).

### Patterns and Conventions

- Filter UI: declarative `FilterDefinition[]` array consumed by the shared `<Filters>` component (`src/components/Filters/Filters.tsx`); custom per-field options loaded in a `useCallback` + `useEffect`, matching `loadCategoryOptions`/`loadCreatedByOptions`.
- Store: Valtio `proxy<T>` with `loading`/`error`, async methods awaiting `.json()` (see `.ai-run/guides/patterns/state-management.md`).
- Badge-to-link pattern: `ResourceCounterBadge` conditionally renders `<Link>` vs plain `<div>` based on an optional `to` prop — a reusable, already-generic component, not a one-off.
- Filter persistence: `FILTER_ENTITY.<DOMAIN>.<scope>` key scheme in `src/utils/filters.ts`, used by `useSkillsFilters`/`useAssistantFilters` consistently.

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/architecture/routing-patterns.md` — documents both `Link`/`useNavigate` (native) and the two query-param variants (`useSearchParams` native vs. the project's hash-aware `@/hooks/useSearchParams`), and recommends Variant B "on list/filter pages where query params must survive page refresh" — directly applicable to carrying `mcp_config_ids` into the Skills list.
- `.ai-run/guides/patterns/state-management.md` — store conventions (Component → Store → API, loading/error on every async method, `useSnapshot` not raw proxy).

### Architectural Decisions

- No ADR specific to MCP↔Skills filtering found. The "Projects assignment badges" precedent named in the story corresponds to `ResourceCounterBadge`'s `to` prop, already generalized for this use case.

### Derived Conventions

- New filter fields on an entity are added to its `*Filters` TypeScript interface (`src/types/entity/skill.ts`) and to the `filterDefinitions` array in the page-specific filters component — no backend-aware branching needed on the frontend since the whole filters object is serialized as one query param.

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/skills/components/__tests__/SkillsFilters.test.tsx` — tests the existing `SkillsFiltersComponent` (categories/project/created_by/visibility definitions); the pattern to extend for an MCP servers filter.
- `src/pages/settings/administration/utils/__tests__/columnRenderers.test.tsx` — tests `createColumnRenderers`, including the `assignments` column; needs extension once that renderer passes a `to`/navigation prop through to `MCPResourceCounters`.
- `src/store/__tests__/mcp.test.ts` — covers `mcpStore` (`indexConfigs`, cache).
- No existing test file was found for `MCPResourceCounters.tsx` itself or for `ResourceCounterBadge.tsx`'s `to` branch.
- `SkillsListPage.tsx` and `MCPManagementPage.tsx` have no dedicated test files surfaced by codegraph within 3 caller hops — flagged in Risk Indicators.

### Testing Framework and Patterns

- Vitest + React Testing Library, two projects (`unit`, `integration`) per `vite.config.ts`. Mocks: `src/hooks/__mocks__/useVueRouter.ts` provides a manual mock (`mockRouterState`, `push`, `replace`) for tests exercising the legacy router shim — relevant if the MCP→Skills navigation goes through `useVueRouter`/`router.push` rather than native `useNavigate`/`<Link>`.

### Coverage Gaps

- `ResourceCounterBadge`'s `to`-link branch is untested.
- `MCPResourceCounters` has no direct test file.
- No test currently exercises filter-state hydration from URL/navigation state into `SkillsListPage` on mount (the acceptance-criteria-critical "open with filter R pre-applied" path).

---

## 5. Configuration and Environment

### Environment Variables

- None specific to this feature surfaced; MCP feature gating uses `useMcpEnabled()` (seen in `MCPManagementPage.tsx`), driven by existing app config, not a new env var.

### Configuration Files

- No feature flags/config files specific to Skills↔MCP filtering were found. The MCP feature toggle (`useMcpEnabled`) is pre-existing and orthogonal to this task.

### Feature Flags and Deployment Concerns

- None identified beyond the existing MCP enterprise/feature gate already wrapping `MCPManagementPage`.

---

## 6. Risk Indicators

- `SkillsFilters` TypeScript interface and `SKILL_FILTER_INITIAL_STATE` do not yet include `mcp_config_ids` — must be added consistently in both places or `useSkillsFilters`'s "merge with initial state" logic (`src/pages/skills/hooks/useSkillsFilters.ts:49-56`) will silently drop the field on reload.
- Speculative: the "unknown or inaccessible catalog ID shows a clear empty/error state" acceptance criterion has no existing UI precedent in `SkillsListPage`/`SkillsGrid` (which currently only renders a generic "No skills found" message) — distinguishing "empty due to unknown MCP id" from "empty, no matches" is a UX gap to resolve in the spec, not something the current code already does.
- Speculative: whether the MCP→Skills navigation should use the legacy `useVueRouter`/`router.push` idiom (as `SkillsListPage`/`goBackSkills` do) or native `<Link>`/`useNavigate` (as `ResourceCounterBadge`/`MCPManagementPage` already do) is an open design choice — both patterns coexist in the codebase and the spec should pick one rather than mixing them for this flow.
- No test file was found for `MCPResourceCounters.tsx` or for `ResourceCounterBadge.tsx`'s link branch — net-new coverage, not just extension of existing tests.
- `SkillsListPage.tsx` and `MCPManagementPage.tsx` themselves have no page-level test files surfaced — the cross-page navigation+hydration flow (central to the acceptance criteria) currently has zero existing test scaffolding to extend.
- The MCP servers multiselect's option source (`mcpStore.configs`/`indexConfigs`) is paginated server-side; if the full MCP catalog exceeds one page, the filter dropdown may need its own fetch-all or search-as-you-type behavior distinct from the paginated table use on `MCPManagementPage` — worth confirming catalog size assumptions in the spec.

---

## 7. Summary for Complexity Assessment

This task touches four layers already instrumented with the exact pattern it needs to copy: a Valtio store with a working list/filter method (`skillsStore.indexSkills`, which serializes its entire filter object as one JSON query param — no backend-shaped frontend wiring required per field), a declarative filter-definition component (`SkillsFiltersComponent`) with the `categories` multiselect as a literal template, and a resource-badge component (`ResourceCounterBadge`) that **already has a generic `to` prop** wired for exactly this "badge becomes a link" use case — only `MCPResourceCounters` needs to pass it through. The backend confirmed in the sibling `codemie` repo (`src/codemie/rest_api/routers/skill.py`) already fully implements `mcp_config_ids` filtering end to end (validation, dedup, service call), so this is a pure frontend wiring task with no backend dependency, contrary to the uncertainty flagged in the ticket.

The main novelty is the cross-page navigation + filter-hydration path: a count on an MCP row navigating into Skills management with the filter pre-applied and persisted through the existing URL/localStorage filter mechanism. Two React Router idioms coexist in the codebase (`useVueRouter`/`router.push` on the Skills side vs. native `<Link>`/`useNavigate` on the MCP admin side), and no existing test touches this hydration-on-mount path, so this is the one area needing a genuine design decision rather than a copy of an existing pattern. Test coverage for the specific files to be changed (`SkillsFilters`, `columnRenderers`, `MCPResourceCounters`) exists for two of three but has no precedent for the badge's `to`-link branch or for page-level filter-hydration-on-navigation, which should be budgeted as net-new test work rather than extension.

---

## 8. External References

- **`../codemie` (sibling backend repo, resolved to `C:\Epam\codemie-dev\codemie`)**: resolved and read.
  - `src/codemie/rest_api/routers/skill.py` — the `GET /v1/skills` endpoint **already accepts and fully implements `mcp_config_ids`** as part of the JSON-encoded `filters` query parameter. A private helper `_parse_mcp_config_ids` (lines 197-223) validates it must be a list of strings (400 `ExtendedHTTPException` otherwise), dedupes, strips blanks, and silently drops unknown ids (explicitly documented: "Unknown ids are always kept in the result and silently produce no match — callers must not check them for existence"). The endpoint docstring states: "mcp_config_ids: Only skills with an enabled link to any of these MCP catalog entries (array of strings); unknown ids are silently skipped; empty/absent value means no filter. Renamed from the old singular `mcp_config_id` key - the old key is no longer recognized." The parsed list is passed straight through to `SkillService.list_skills(..., mcp_config_ids=mcp_config_ids)`.
  - `src/codemie/rest_api/models/skill.py` — confirms the data model: `Skill.mcp_servers: list[MCPServerDetails]` is the stored field skills reference MCP servers through; `SkillCreateRequest`/`SkillUpdateRequest` both carry `mcp_servers`.
  - **Conclusion for the spec**: no backend change is needed for this ticket's filter mechanics — the task's own framing ("check if `mcp_config_ids` already exists ... or if it needs backend changes") is resolved: it already exists and is fully wired. The spec should treat this as frontend-only, matching the ticket's stated scope, and should NOT plan any backend endpoint/schema work.
