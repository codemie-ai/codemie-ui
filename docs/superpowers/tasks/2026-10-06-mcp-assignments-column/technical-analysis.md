# Technical Research

**Task**: mcp management list assignments badges projects
**Generated**: 2026-10-06
**Research path**: codegraph

---

## 1. Original Context

Frontend part of Jira ticket EPMCDME-15629 "[MCP Management] Ability to See Count of Assets Using an MCP in MCP list". Backend is done: GET /v1/mcp-configs now returns `linked_assistants_count` and `linked_skills_count` per MCP config (backend repo at ../codemie). Frontend: extend the MCP management LIST with a new "Assignments" column with exactly two badges per row: Assistants and Skills (icon + count, compact bordered badges, split counts only, NO combined total). Visual pattern must be consistent with the Projects list "Assignments" column. Zero shows "0" with same styling as Projects badges at zero. List only — MCP details page unchanged. Out of scope: combined totals, drill-down/navigation, other asset types, pagination/sorting. Counts reflect current linkage on list refresh.
Acceptance: two badges per row (Assistants, Skills); correct counts from API; 0 when none; styling consistent with Projects Assignments column; details page not required; counts honour backend visibility.

---

## 2. Codebase Findings

### Existing Implementations
MCP management list (target):
- `src/pages/settings/administration/MCPManagementPage.tsx` — page; module-level `columnDefinitions: ColumnDefinition[]` (lines 35-63): name (25%), categories (20%), description (30%), is_public "Visibility" (10%), is_active "Status" (10%), actions (5%). Widths sum to 100%. Renders shared `Table` with `items={configs}` from `useSnapshot(mcpStore)`, `customRenderColumns` from `createColumnRenderers`, server-side pagination via `mcpStore.indexConfigs({}, page, perPage)`. No `tableClassName`, no sort wiring (only `name` flagged `sortable: true`, no `onSort` passed).
- `src/pages/settings/administration/utils/columnRenderers.tsx` — `createColumnRenderers({handleEditServer, handleDeleteServer, handleViewDetails})` returns a keyed map of cell renderers (`name, categories, description, is_public, is_active, actions`). Renderer key must match the column `key`.
- `src/pages/settings/administration/hooks/useMCPManagement.ts` — loads configs on mount (`indexConfigs({}, pagination.page, pagination.perPage)`), modal/details handlers.
- `src/pages/settings/administration/components/MCPServerDetails.tsx` — details sidebar (out of scope, unchanged).
- `src/store/mcp.ts` — `mcpStore` (valtio proxy). `indexConfigs` GETs `v1/mcp-configs?...`, stores `response.json()` items into `configs` without field mapping (a `console.log` of the response exists). So new response fields reach the UI as-is; only the TS type lacks them.
- `src/types/entity/mcp.ts` — `MCPConfig` (line 41): id, name, description?, server_home_url?, source_url?, logo_url?, categories, config?, required_env_vars, user_id, project, is_public, is_system, created_by?, usage_count, is_active, date?, update_date?. No `linked_*_count` fields currently. `MCPConfig` has ~54 referencing symbols (assistant form MCPToolkit marketplace card/modal/server info, store, hooks), so any added field is best optional.

Projects Assignments column (reference pattern):
- `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx` — column def lines 149-155: `{ key: 'assignments', label: 'Assignments', type: DefinitionTypes.Custom, headClassNames: 'w-[21%]', fullWidthInCard: true }`; renderer line 496: `assignments: (item: Project) => <ProjectResourceCounters project={item} />`. Table uses `tableClassName="table-fixed"`.
- `.../projectsManagement/ProjectResourceCounters.tsx` — wrapper `<div className="flex flex-wrap gap-2 items-center">` with five `ResourceCounterBadge`s. Icons: Assistants `@/assets/icons/assistant-alt.svg?react` (tooltip "Project Assistants"), Skills `@/assets/icons/lightning.svg?react` (tooltip "Skills"). Both icon files exist. Counts come from `project.counters.assistants_count` / `skills_count`. Routes are built via `useVueRouter().resolve`.
- `.../projectsManagement/ResourceCounterBadge.tsx` — props `{icon, count: number|undefined, tooltip, to}`. Renders react-router `<Link>` with `className="flex items-center border rounded-md px-2 py-1 border-border-structural w-[68px] cursor-pointer hover:opacity-70 transition-opacity"`, `data-tooltip-id="react-tooltip"`, `data-tooltip-content`, `aria-label={tooltip}`; `<Icon className="w-5 h-5" />` + `<span className="ml-2">{count ?? 0}</span>`. It is always a Link (`to` required), so it is navigation-bound and cannot be reused as-is for a non-navigating badge (drill-down is out of scope). Reuse would need either a non-link variant/prop or a sibling component copying the same classes.
- `src/types/entity/project.ts` — `Project.counters?: ProjectCounters`.

Backend mapping (`../codemie`):
- `src/codemie/rest_api/routers/mcp_config.py` `list_mcp_configs` (GET /v1/mcp-configs, response_model `MCPConfigListResponse`) -> `MCPConfigService.list_configs` -> `_to_response` + `_apply_linked_counts` (`src/codemie/service/mcp_config_service.py`).
- `MCPConfigResponse` (`src/codemie/rest_api/models/mcp_config.py:299`) carries `linked_assistants_count` and `linked_skills_count`. Backend test names (`test_response_linked_counts_default_to_zero`) indicate default 0, so integers, not null. The exact field declaration was not read.
- Counts are computed by `AssistantRepository.count_linked_by_mcp_config` and `SkillRepository.count_linked_by_mcp_config(session, user, config_ids)`: a single grouped query, user-visibility filtered (`_build_access_conditions`), skills counted only for enabled links, distinct skills. Visibility is enforced server-side; frontend needs no filtering.
- Same fields are in the response of `GET/POST/PUT /v1/mcp-configs...` (shared `MCPConfigResponse`) — the store also writes create/update results into `configs`; whether those responses populate counts was not verified.

### Architecture and Layers Affected
- Types layer: `src/types/entity/mcp.ts`.
- Presentation (settings/administration page): `MCPManagementPage.tsx` column definitions, `utils/columnRenderers.tsx`.
- Shared/feature component: badge component under `projectsManagement/` (reuse candidate).
- Store/API layer: `src/store/mcp.ts` passes the JSON through unchanged; no mapping layer observed.

### Integration Points
- `Table` (`src/components/Table`) renders columns by `key` using `customRenderColumns`. `TableCardList` (mobile card layout) uses the first non-selection/non-actions column as the title and renders the rest as labelled fields; `fullWidthInCard` column flag is used by the Projects Assignments column.
- `react-tooltip` via `data-tooltip-id="react-tooltip"`.

### Patterns and Conventions
- Column = `ColumnDefinition` (`@/types/table`, `DefinitionTypes.Custom`) + same-key renderer in the map.
- Percent widths via `headClassNames` `w-[N%]`.
- Icons imported as `*.svg?react`.
- Apache license header on every source file; `cn()` from `@/utils/utils` for classes.

---

## 3. Documentation Findings

### Guides and Architecture Docs
Guides exist under `.ai-run/guides/` (not individually read for this analysis, relevant per AGENTS.md routing): `components/component-patterns.md`, `components/component-organization.md`, `styling/styling-guide.md`, `patterns/accessibility-patterns.md`, `development/api-integration.md`, `testing/testing-patterns.md`. AGENTS.md says testing guide applies only when tests are explicitly requested.

### Architectural Decisions
None found specific to this area.

### Derived Conventions
Per-page column renderers live beside the page (`utils/columnRenderers.tsx`); small feature cell components live in the feature folder. Shared components belong in `src/components/` (see component-organization guide).

---

## 4. Testing Landscape

### Existing Coverage
- `src/store/__tests__/mcp.test.ts` — `mcpStore.indexConfigs` with mocked `@/utils/api` (catalog caching, search results).
- `src/pages/settings/administration/components/__tests__/MCPServerActions.accessibility.test.tsx` — the row actions menu.
- `src/pages/settings/administration/projectsManagement/__tests__/ResourceCounterBadge.test.tsx` — badge component test.
- `.../projectsManagement/__tests__/ProjectsManagementFull.deleteEligibility.test.tsx` (+ other ProjectsManagementFull tests) — exercises `ProjectResourceCounters` indirectly.
- Assistant-form MCP tests under `.../Toolkits/MCPToolkit/__tests__/` (use `MCPConfig`).

### Testing Framework and Patterns
Vitest + React Testing Library, projects `unit` and `integration`; `vi.mock('@/utils/api')` for store tests.

### Coverage Gaps
- No test for `MCPManagementPage` or `columnRenderers.tsx` (codegraph: no tests within 3 caller hops of `MCPManagementPage`).
- No test for `ProjectResourceCounters` directly.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found. MCP feature gated by `useMcpEnabled()` (`@/hooks/useFeatureFlags`); the page returns null / redirects when disabled.

### Configuration Files
`src/constants/mcp.ts` — `MCP_PAGINATION_OPTIONS`, marketplace constants.

### Feature Flags and Deployment Concerns
MCP feature flag only. No new config observed.

---

## 6. Risk Indicators

- `ResourceCounterBadge` is hard-wired to a router `<Link>` (`to` required) with `w-[68px]`; the ticket excludes navigation. Speculative: reusing it unchanged would introduce links the ticket scopes out; a non-link variant or shared extraction would touch a component with its own test (`ResourceCounterBadge.test.tsx`) and the Projects page.
- `MCPConfig` is referenced widely (~54 symbols). Speculative: added fields should be optional so assistant-form usages and existing test fixtures stay type-valid.
- Column widths currently sum to 100% (25/20/30/10/10/5). Speculative: a new column forces rebalancing of existing widths; `TableCardList` takes the first column as the card title.
- Mobile card layout: Projects uses `fullWidthInCard: true` on its Assignments column; MCP table has no such precedent.
- `MCPManagementPage` and `columnRenderers` have no tests; behaviour at zero/undefined counts is unverified. Frontend type for the new fields (optional vs required) depends on whether create/update responses also include them (not verified).
- Exact backend field declaration in `MCPConfigResponse` (type, nullability) was inferred from test names and the description, not read.
- Guides were not read in detail.

---

## 7. Summary for Complexity Assessment

The change sits in a small, well-defined surface: the MCP management list (`MCPManagementPage.tsx` column definitions and `utils/columnRenderers.tsx`), the `MCPConfig` TS type, and a badge presentation component. The store passes the API JSON through unmapped, so no API-layer or store logic exists to change; the backend already returns visibility-filtered `linked_assistants_count` and `linked_skills_count` on the shared `MCPConfigResponse`. A direct visual precedent exists: the Projects "Assignments" column (`ProjectResourceCounters` + `ResourceCounterBadge`) with the same icons (`assistant-alt.svg`, `lightning.svg`).

Technical novelty is low; the main design question is how to reuse the Projects badge, since it is an always-link component and the ticket excludes navigation. Column width rebalancing and mobile card behaviour are the other layout points. Test posture: the page and renderers lack tests; the store and the badge component have tests, and Projects page tests exercise the reference pattern.

Key risks are the shared-component reuse decision (touching Projects code and its tests), `MCPConfig` blast radius (mitigated by optional fields), and unverified create/update response contents. No integration with new endpoints or config is required.

---

## 8. External References

Task named backend repo `../codemie` (resolved to `C:\Epam\codemie-dev\codemie`, indexed and queried via codegraph rather than opened file-by-file).
- `GET /v1/mcp-configs` -> `MCPConfigListResponse` of `MCPConfigResponse` (`src/codemie/rest_api/models/mcp_config.py:299`), fields `linked_assistants_count`, `linked_skills_count` (default 0 per backend tests `test_mcp_config_response_counts.py`).
- Counting: `AssistantRepository.count_linked_by_mcp_config` and `SkillRepository.count_linked_by_mcp_config` (user-access filtered, enabled links only for skills, distinct), applied in `MCPConfigService._apply_linked_counts` within `list_configs`.
- Field declarations were not read verbatim.
