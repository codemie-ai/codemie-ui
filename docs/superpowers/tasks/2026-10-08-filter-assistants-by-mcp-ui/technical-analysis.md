# Technical Research

**Task**: mcp assistants filter list deep-link url query
**Generated**: 2026-10-07
**Research path**: filesystem

---

## 1. Original Context

Jira **EPMCDME-15649** (Story, Major, In Progress; epic EPMCDME-13287; relates to EPMCDME-15629). Scope: **frontend**, repository `codemie-ui`. The backend is analysed in `codemie/docs/stories/2026-10-07-filter-assistants-by-mcp/technical-analysis.md`. The ticket text below was verified against Jira on 2026-10-07.

[MCP Management] Filter Assistants by MCP catalog entry and open from MCP list count link

Summary: Filter the Assistants management list by an MCP catalog entry and deep-link from the Assistants count on the MCP management list.

Description: EPMCDME-15629 adds usage badges on the MCP list. Users need to open Assistants management filtered to assets referencing the selected MCP catalog entry.
As a platform user managing MCP server configurations, I want to open the Assistants list filtered to assets that reference a selected MCP server, so that I can review blast radius after seeing the count on the MCP row.

Preconditions:
* The MCP management list and Assistants management list are available.
* EPMCDME-15629 provides the MCP usage count on the MCP list.

Scenarios of Use:
1. The user selects the Assistants count on MCP row R.
2. The platform opens Assistants management with the filter for MCP configuration R applied.
3. The user reviews and searches the filtered Assistants, and may clear the filter to return to the default list.

Affected Areas:
* Backend (codemie): optional mcp_config_id filter on Assistants list API; enabled catalog ref in mcp_servers; same visibility as default list; matches EPMCDME-15629 badge semantics.
* Frontend (codemie-ui): hyperlink Assistants count on MCP list to Assistants page with `mcpConfigId`; filter chip; clear filter; search within filtered set; Projects Assignments pattern.

Comment (A. Tarasevich, 2026-10-06): identical tickets exist for Skills (EPMCDME-15653) and Workflows (EPMCDME-15654).

Acceptance Criteria:
* Click Assistants count on MCP row R → Assistants management with filter R.
* List shows only Assistants with enabled catalog ref to R; invisible assets excluded.
* Search while filter active applies within filtered set only.
* Clear filter restores default list and removes mcpConfigId from state/URL.
* Unknown/inaccessible config id → clear empty/error state, not silent full list.

Out of Scope: Skills/Workflows drill-down; MCP badges (EPMCDME-15629); usage_count/delete changes; inline MCP list picker.

**Frontend share of the ACs**: AC1 (deep link), AC3 (search keeps the filter), AC4 (clear), AC5 (not-found state). AC2 is backend.

RESEARCH FOCUS: (1) MCP list rows/badge/type/store; (2) Assistants list route, tabs, scope, request params, filters assembly, search, persistence, chips, empty/error state; (3) router + deep-link precedents; (4) GET /v1/mcp-configs/{id} service; (5) tests.

---

## 2. Codebase Findings

### Branch state (EPMCDME-15629 presence)
- Working branch `EPMCDME-15649_filter-assistants-by-mcp` sits at the tip of `origin/EPMCDME-15629_mcp-assets-count` (HEAD `02675d4a9`). 15629 is **not merged to `origin/main`**; HEAD is 1 commit behind main (`ec8d2a408`, unrelated user-mgmt change). All assistants-side files below are byte-identical to main.
- 15629 delivered on this branch: `linked_assistants_count?`, `linked_skills_count?`, `linked_workflows_count?` on `MCPConfig` (`src/types/entity/mcp.ts:57-59`); new `src/pages/settings/administration/components/MCPResourceCounters.tsx` (Assistants badge at :31-35, `count={config.linked_assistants_count}`, **no `to` prop** → renders a non-link `div`); `ResourceCounterBadge` made `to?` optional (`projectsManagement/ResourceCounterBadge.tsx`, link branch uses react-router `<Link to>`); `assignments` column in `MCPManagementPage.tsx:56` rendered by `utils/columnRenderers.tsx:61`.

### MCP management list
- `src/pages/settings/administration/MCPManagementPage.tsx` — `Table` of `mcpStore.configs`; route `/settings/administration/mcps` (`src/router.tsx:599`) behind `FeatureGuard` [`MCP_CONNECT`, `ENTERPRISE_EDITION`] (:601).
- `src/store/mcp.ts` (Valtio): `indexConfigs(filters, page, perPage)` → `v1/mcp-configs?...`; `getConfig(id)` → `GET v1/mcp-configs/${id}` (method at ~:151) — exists, returns from `configs` first, dedupes in-flight requests, **pushes result into `mcpStore.configs` and toggles `mcpStore.loading`/`error`**, rethrows on failure. `getCachedConfig(id)` (:44 interface) reads `catalogCache`.

### Assistants management list
- Routes (`src/router.tsx:134-215`): `assistants` (`/assistants`), `assistants-project` (`/assistants/project`) → `AssistantTab.ALL`; `assistants-marketplace`, `assistants-templates`, `assistants-favorites`. Route ids in `src/constants/routes.ts:20-24`.
- `src/pages/assistants/AssistantsListPage.tsx`: `scopeByTab` (:51-56) ALL→`visible_to_user`, MARKETPLACE→`marketplace`, TEMPLATES→`templates`, FAVORITES→`favorites`. Load effect keyed on `JSON.stringify(filters)` (:187-206). Sidebar renders `<AssistantFilters>` (:220-225).
- `src/pages/assistants/hooks/useAssistantFilters.ts`: `AssistantFilters` interface (:28-38); storage key `assistants.<scope>` (:45); `filters` memo builds **only keys of `FILTER_INITIAL_STATE`** (:64-72) — unknown keys dropped; `handleFilterChange` (:99-135) **replaces** state with incoming values, resets to `{}` when all empty.
- `src/constants/assistants.ts`: `ASSISTANT_INDEX_SCOPES` (:46-63), `FILTER_INITIAL_STATE` (:200-220).
- `src/pages/assistants/hooks/useAssistantsList.tsx`: `loadAssistantsList` (:84-120) calls `loadAssistants({scope, page, perPage, filters, minimalResponse: true})`; `updateURL` (:62-81) keeps other query keys, writes 1-based `page`/`per_page`.
- `src/pages/assistants/hooks/useAssistants.tsx`: holds `error` state (:26, set at :72-74) but `useAssistantsList` does **not** return it.
- `src/store/assistants.ts` `indexAssistants` (:255-320): URL `v1/assistants?page=&per_page=&scope=&filters=<encodeURIComponent(JSON.stringify(restFilters))>&minimal_response=`; `sort_by`/`sort_order` stripped from filters and appended only if `sort_by` set (:267-283). Pagination mapped from `{page, per_page, pages, total}` (:288-293).
- `src/utils/filters.ts`: `knownFilterKeys` (:53-80; `simple`/`boolean`/`multiple`); `getFilters` (:88-131) URL > localStorage, **only for listed keys**; `setFilters` (:173-187) writes URL + `storage` per user; `updateUrlWithFilters` (:193-222) rebuilds query from filters, preserving only `tab`; `clearUrlFilters` (:250-274) also called from `src/components/SidebarNavigation/SidebarNavigation.tsx:33`.
- `AssistantList/AssistantFilters/AssistantFilters.tsx`: generic `<Filters>` with `searchKey="search"` (:289-297); `handleFiltersApply` (:252-271) emits panel values only; `areFiltersEmpty` from `USER_VISIBLE_FILTER_KEYS` (:41-48).
- Empty state: `AssistantGrid.tsx:55-61` — "No assistants found.". No error-state component on this page. No active-filter chip component in the assistants area.

### Integration Points
- Router: react-router 7 `createBrowserRouter` (`src/router.tsx:16`) wrapped by Vue-style shim `src/hooks/useVueRouter.tsx` (`push`/`replace`/`resolve({name, query})`, `createSearchParamsString`, `parseSearchParams`).
- `src/utils/api.ts`: non-OK responses call `handleError` (toast) unless `skipErrorHandling` (:390-392), then reject with `ResponseWithParsedError`.

### Patterns and Conventions
- Deep-link precedent: `projectsManagement/ProjectResourceCounters.tsx:44-50` `buildTo(routeName)` = `router.resolve({ name, query: { project } })` → `path?search`, passed as `to` to `ResourceCounterBadge` (e.g. `buildTo('assistants-project')` :58). Receiving side reads `project` via `knownFilterKeys`.
- New-filter precedent: commit `ec742a73b` (EPMCDME-7212, `integration_type`) touched `constants/assistants.ts`, `utils/filters.ts`, `useAssistantFilters.ts`, `AssistantFilters.tsx` + tests.
- URL filter keys are snake_case and identical to API filter keys.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `AGENTS.md` (guide index); `.ai-run/guides/patterns/state-management.md` (Valtio), `.ai-run/guides/testing/testing-patterns.md`, `qa-strategy.md`.
- Prior run artifacts: `docs/superpowers/tasks/2026-10-06-mcp-assignments-column/`, `2026-10-07-mcp-workflows-count/`.

### Architectural Decisions
- `getFilters` doc (filters.ts:84-85): hooks may pass their own `FilterKeys` instead of polluting global `knownFilterKeys`.
- `useAssistantFilters.ts:53-56, 75-79`: sync scope reset and marketplace-only sort to avoid leaking persisted state.

### Derived Conventions
- Filter state per `assistants.<scope>` in URL + per-user localStorage; Valtio stores own fetching; tests only when asked (AGENTS.md).

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/assistants/__tests__/AssistantsListPage.integration.test.tsx` — tabs, empty state (:90), filter-in-request assertions via decoded `global.fetch` URL (`"integration_type":["Jira"]`, :1119-1178).
- `src/pages/assistants/hooks/__tests__/useAssistantFilters.test.ts` (mocks `@/utils/filters`), `useAssistantsList.test.tsx`, `AssistantFilters/__tests__/AssistantFilters.test.tsx` + `.unit.test.tsx`.
- `src/store/__tests__/mcp.test.ts`, `src/store/__tests__/assistants.test.ts`, `projectsManagement/__tests__/ResourceCounterBadge.test.tsx`.

### Testing Framework and Patterns
- Vitest 5 + RTL; projects `unit` / `integration` (`npm run test:unit|test:integration`). Integration: `renderPage(path)`, `mockAPI(method, url, body)` from `@/test-utils/integration`.

### Coverage Gaps
- No test for `MCPResourceCounters.tsx` or `MCPManagementPage` assignments column.
- No test of an assistants deep-link from another page or of error-state rendering on the list.

---

## 5. Configuration and Environment

### Environment Variables
- None specific to this area.

### Configuration Files
- `src/router.tsx` (route table, FeatureGuard), `src/constants/featureFlags.ts`.

### Feature Flags and Deployment Concerns
- MCP page gated by `MCP_CONNECT` + `ENTERPRISE_EDITION`; assistants list ungated.

---

## 6. Risk Indicators

- `getFilters` reads only `knownFilterKeys` (filters.ts:53-80) and `useAssistantFilters` keeps only `FILTER_INITIAL_STATE` keys (:64-72) — a new URL key is silently ignored unless registered in both.
- `handleFilterChange` replaces state with `<Filters>` panel output (AssistantFilters.tsx:252-271); a key not in the panel would be dropped on the first search — directly threatens AC "search within filtered set".
- `isReset` (useAssistantFilters.ts:113-119) / `areFiltersEmpty` (USER_VISIBLE_FILTER_KEYS) do not know the new key; reset/clear behaviour needs a decision.
- Persistence to localStorage `filters_assistants.visible_to_user`: **resolved, D4**: persisted like `project`. The risk that remains is a stale stored filter (deleted config): the empty state with the raw id as a removable selected value covers it.
- `updateUrlWithFilters` rebuilds the query keeping only `tab` (filters.ts:193-222); `clearUrlFilters` runs on sidebar nav.
- Naming: ticket says `mcpConfigId`; repo URL convention is snake_case equal to API key (`mcp_config_id`).
- Error path: `useAssistantsList` hides `useAssistants.error`; api toasts on non-OK. Unknown-id AC depends on backend contract (empty 200 vs 4xx) — undecided cross-repo.
- `mcpStore.getConfig` mutates `mcpStore.configs`/`loading` — calling it from Assistants page for names leaks state into MCP list store.
- Tab/scope: only ALL tab (`visible_to_user`) fits "Assistants management"; filter must not leak to marketplace/templates/favorites (favorites uses `favoritesStore`, a different endpoint).
- 15629 is unmerged; this branch stacks on it — merge-order dependency.

---

### Risk status after contract decisions (§9.1)
- Naming: **resolved, D3**: URL key `mcp_config_id`.
- Unknown-id contract: **resolved, D2** (Projects pattern): the list API returns `200` with an empty list. The existing empty state (`AssistantGrid.tsx:55-61`) is reused, with the raw id still shown as a selected value in the MCP dropdown. **No new error state, and no need to expose `useAssistants.error`.** Only the name lookup for selected servers uses `skipErrorHandling`.
- Visibility: **resolved, D1** (Projects pattern): **no scope override.** The request keeps `scope=visible_to_user`, and the list can be smaller than the badge (global/marketplace assistants). The link target is `assistants-project`, like `ProjectResourceCounters`.
- Zero count: **resolved, D6**: always a link, as Projects.
- Persistence: **resolved, D4**: persisted like `project`, so the new key rides the normal `setFilters`/`getFilters` path. Registering it in `knownFilterKeys` and `FILTER_INITIAL_STATE` is what makes it persist. Clear must remove it from URL, state and storage.
- Still open for implementation: the key drop on panel apply (`handleFilterChange`), `knownFilterKeys`/`FILTER_INITIAL_STATE` registration, `isReset`/`areFiltersEmpty`, `updateUrlWithFilters` rebuild, and the side effects of `mcpStore.getConfig`. All are covered by §9.5 and §9.8.

## 7. Summary for Complexity Assessment

The change spans two FE areas: the MCP admin list (`MCPResourceCounters.tsx`, add a `to` link to the existing Assistants `ResourceCounterBadge`) and the Assistants list filter pipeline (`constants/assistants.ts`, `utils/filters.ts`, `useAssistantFilters.ts`, `AssistantFilters.tsx`/`AssistantsListPage.tsx` for an active-filter indicator with clear action). Request building in `store/assistants.ts:indexAssistants` already serialises any filter key into the `filters` JSON, so the store probably needs no change. Expected surface is roughly 5-7 source files plus tests.

Novelty is low to moderate. Both halves have direct precedents: `ProjectResourceCounters.buildTo` for deep links and commit `ec742a73b` (`integration_type`) for adding a filter key. What is new is a new panel section (the "MCP servers" multi-select below Categories, D7), which the original analysis assumed was out of scope. The `useAssistantFilters` replace-on-apply semantics, the reset detection and the localStorage persistence were all built for panel-driven filters. An active-filter chip component does not exist yet. Showing a chip label means calling `mcpStore.getConfig`, which has side effects.

Test posture is good on the assistants side: there are integration tests asserting decoded `filters` JSON, plus hook and unit tests. On the MCP side it is thin: `MCPResourceCounters` has no tests. The main risks are dropping the key on search, a sticky persisted filter, the unknown-id error contract with the backend, and the dependency on the unmerged 15629 branch.

---

## 8. External References

- Backend analysis (contract counterpart): `codemie/docs/stories/2026-10-07-filter-assistants-by-mcp/technical-analysis.md`. The backend facts in §9 were verified against `codemie` source.
- Jira EPMCDME-15649, EPMCDME-15629, siblings EPMCDME-15653 / EPMCDME-15654.

---

## 9. Frontend ↔ Backend Contract

This section is identical in `codemie` and `codemie-ui`
(`docs/stories/2026-10-07-filter-assistants-by-mcp/technical-analysis.md`). If you change it, change both copies.

**Guiding rule (user, 2026-10-07):** behave like the Projects management badges, which already deep-link into filtered asset lists. EPMCDME-15629 is not touched.

### 9.0 The Projects precedent (verified in source)

| Aspect | Projects management → Assistants | Source |
|---|---|---|
| Badge count | Every assistant with `project = <name>`. No per-user visibility, global ones included. Instead of filtering assistants, it gates the projects (only visible projects, counters for admins/project admins). | `codemie/src/codemie/repository/application_repository.py:590` `get_project_entity_counts_bulk`; `project_visibility_service.py:99` |
| Link | Always a link, **including count 0**: `router.resolve({ name: 'assistants-project', query: { project } })` | `codemie-ui/.../projectsManagement/ProjectResourceCounters.tsx:44-58`, `ResourceCounterBadge.tsx` (links whenever `to` is set) |
| Landing list | All tab, the default `scope=visible_to_user`, `filters={"project": [...]}` | `AssistantsListPage.tsx:51-56`, `store/assistants.ts:255-320` |
| Request shape | An ordinary key in the `filters` JSON. URL key = API key (`project`). | `utils/filters.ts:53-80`, `AssistantFilter.FILTER_CONFIG["project"]` |
| Unknown value | No existence check. Plain match (`compose_term_filter`) → `200`, empty list → "No assistants found." | `compose_filter_functions.py:78`, `AssistantGrid.tsx:55-61` |
| Count vs. list | **Can differ.** The list excludes global assistants (and anything the user cannot see), the badge does not. Accepted. | as above |
| Persistence | A normal filter: URL **and** per-user localStorage (`setFilters`) | `utils/filters.ts:173-187` |

### 9.1 Decisions (2026-10-07)

| # | Question | Decision | Source |
|---|---|---|---|
| D1 | Visibility | **Default list visibility, as Projects.** The deep link lands on the All tab, `scope=visible_to_user` (unchanged), with the MCP filter added. The list **may show fewer** assistants than the MCP badge: marketplace/global ones are counted by the 15629 badge (`AssistantScope.ALL`) but not listed in the All tab. This is accepted, as it is in Projects. 15629 is not changed. | User (Projects pattern) |
| D2 | Unknown or deleted config id | **`200` with an empty list, as Projects.** No existence check and no 404. The FE shows the normal empty state with the raw id still shown as a selected value in the MCP dropdown, never the full list. | User (Projects pattern) |
| D3 | Request shape and URL key | **`mcp_config_id` as an ordinary key in the `filters` JSON. The URL key equals the API key**, as with `project`. The ticket's `mcpConfigId` is the concept name. | User (Projects pattern) |
| D4 | Persistence | **Persisted, like Projects.** The key is an ordinary filter: stored in the URL and in per-user localStorage (`setFilters`, key `filters_assistants.visible_to_user`). The URL takes precedence over the stored value. A later plain visit to the All tab restores the selection in the MCP dropdown. Clear removes it from state, URL and storage. | User (2026-10-08) |
| D5 | Selected-server labels | The panel dropdown (D7) is the only indicator and clear control. **No separate chip** (dropped by the user at spec.approved, 2026-10-08; departs from the ticket wording "filter chip"). Ids in the URL/storage that are not among the loaded options are labelled via the existing `GET /v1/mcp-configs/{id}`, with the raw id as fallback. | User |
| D6 | Zero count | **Always a link, also at 0**, as Projects. | Projects pattern |
| D7 | MCP servers multi-select | **User request, 2026-10-08:** the Assistants side panel gets an "MCP servers" multi-select in its own section directly **below Categories**, built like the Project dropdown (searchable, first page of `GET /v1/mcp-configs`, label = name, value = id). Several selected servers are sent as a list (OR, §9.2). Hidden when MCP Connect is disabled. Supersedes the earlier "picker out of scope" wording. | User |

### 9.2 `GET /v1/assistants` (changed: new filter key)

**Request.** All parameters exist today. The only addition is the `mcp_config_id` key inside `filters`.

| Param | Type | Value when MCP filter active | Notes |
|---|---|---|---|
| `scope` | enum | **`visible_to_user`**: the All tab's normal value, unchanged (D1) | Every SQL scope applies the filter. |
| `filters` | URL-encoded JSON object | `{"mcp_config_id": "<config id>", ...}` | AND-combined with every other key (`search`, `project`, `created_by`, `shared`, `categories`, `integration_type`, …). |
| `page` | int, 0-based | unchanged | |
| `per_page` | int | unchanged (FE default 12) | |
| `minimal_response` | bool | `true` (FE today) | |
| `sort_by` / `sort_order` | enum | unchanged, optional | |

`filters.mcp_config_id` behaves like `project`. The compose function accepts a scalar or a list, as `compose_term_filter` does.

| Value | Behaviour |
|---|---|
| absent, `null`, `""`, `[]` | No MCP filter (`BaseFilterData` skips falsy values, the same as for every key). |
| string | Assistants with an enabled link to that config. |
| list of strings | Assistants with an enabled link to **any** of them (OR). This mirrors `project` lists and the badge's `in_(config_ids)`. The FE always sends a list (panel multi-select, D7); a single string stays valid for other clients. |
| an id that matches no config | `200`, empty `data` (D2). |

Example (search inside the filtered set):

```
GET /v1/assistants?page=0&per_page=12&scope=visible_to_user&minimal_response=true
    &filters=%7B%22mcp_config_id%22%3A%229f1c…%22%2C%22search%22%3A%22jira%22%7D
# filters decoded: {"mcp_config_id":"9f1c…","search":"jira"}
```

**Matching semantics.** These must stay identical to the EPMCDME-15629 badge *link rule* (`AssistantRepository.count_linked_by_mcp_config`). Only the visibility scope differs (D1). An assistant is included only if:

- some element `e` of `Assistant.mcp_servers` (cast to JSONB, expanded with `jsonb_array_elements`) has `e->>'mcp_config_id'` equal to the id (or in the list), **and**
- `coalesce(e->>'enabled', 'true') = 'true'` (a missing `enabled` counts as enabled), **and**
- the assistant passes the requested `scope` filter (`_apply_scope_filters`, or the `project_with_marketplace` branch).

Each assistant appears once (EXISTS subquery). Entries with no `mcp_config_id` (custom-only) never match. Use one shared SQL condition for both the badge and the filter so the *link rule* cannot drift.

**Scope behaviour with `mcp_config_id`:**

| `scope` | Result |
|---|---|
| `visible_to_user` (FE) | Admin: all non-global assistants. Regular user: own, shared or project-visible, non-global. **Can be fewer than the badge** (D1). |
| `all`, `created_by_user`, `marketplace`, `project_with_marketplace` | Filter applied inside that scope. `all` reproduces the badge population. The FE does not use these. |
| `templates` | Existing behaviour: the in-memory template filter ignores unknown keys, just as it does for any other SQL-only key today. Not used by the FE (the filter is dropped off the All tab). |

**Response 200.** The envelope does not change. Items have the same shape as today (`AssistantListResponse` when `minimal_response=true`).

```json
{
  "data": [ { "id": "…", "name": "…", "description": "…", "is_global": false, "...": "unchanged" } ],
  "pagination": { "page": 0, "per_page": 12, "total": 3, "pages": 1 }
}
```

If the config is unknown, nothing links to it, or nothing matches the search, the response is `200` with `data: []`, `total: 0`, `pages: 0`.

**Errors.** No new errors. The existing ones are unchanged.

| Condition | Status | Body |
|---|---|---|
| `filters` is not valid JSON | 400 | `{"error": {"message": "Invalid filters", "details": "Filters must be a valid encoded JSON object.", "help": "…"}}` |
| Unauthenticated | 401 | existing |

### 9.3 `GET /v1/mcp-configs/{config_id}` (unchanged; new FE consumer)

The FE calls it only to label selected servers whose ids are not among the loaded dropdown options (for example a deep link or a stored id), and reads `id` and `name` from `MCPConfigResponse`. On 404 (`{"error": {"message": "MCP configuration not found", …}}`) the raw id is shown and no toast is raised (`skipErrorHandling`). The FE must call it **without** `mcpStore.getConfig` and `mcpStore.indexConfigs`, which mutate shared store state (`mcpStore.configs`, `loading`); use a direct, side-effect-free `api` call.

### 9.4 `GET /v1/mcp-configs` (unchanged; FE already consumes it)

The link uses `configs[].id`; `configs[].linked_assistants_count` (15629) is only displayed. **New consumer (D7):** the panel dropdown reads `configs[].id` and `configs[].name` from `GET /v1/mcp-configs?search=…` (first page), documented as available to all authenticated users, through a direct `api` call and not `mcpStore.indexConfigs`.

### 9.5 UI route contract (deep link)

| Item | Contract |
|---|---|
| Link target | Route name `assistants-project` → `/assistants/project?mcp_config_id=<id>`, built with `router.resolve({ name: 'assistants-project', query: { mcp_config_id: id } })`, passed as `to` on the Assistants `ResourceCounterBadge` in `MCPResourceCounters.tsx`. This is the same route and helper shape as `ProjectResourceCounters.buildTo`. It is always a link, also at count 0 (D6). |
| Tab | `AssistantTab.ALL`. The filter is ignored on the Marketplace, Templates and Favorites tabs, and switching tabs drops it. |
| Request | When the selection is non-empty: the same request as today (`scope=visible_to_user`), with `mcp_config_id` (a **list**, OR) added to `filters`. |
| Search / panel apply | The key is a panel filter (D7) and is carried like `project`. |
| MCP servers section | An "MCP servers" multi-select in its own section directly **below Categories**, built like the Project dropdown. Label = MCP name, value = config id. All tab only; hidden when MCP Connect is disabled (the key is then not sent). No separate chip (D5). The deep link preselects its single id. |
| Clear | Deselecting a server (or the panel Reset) removes it from state, URL and storage. With none selected the next request is the default list. Other filters stay. |
| Unknown id / no matches | The normal empty state ("No assistants found.") with the raw id still shown as a selected, removable value (D2). |
| List errors | Existing behaviour (toast). |
| Persistence | Same as `project` (D4): URL **and** per-user localStorage, URL first. A plain visit to `/assistants` restores the selection. A stored id whose config was deleted gives the empty state with the raw id as a selected, removable value. |

### 9.6 Sequence

```mermaid
sequenceDiagram
    participant U as User
    participant MCP as MCP list (UI)
    participant AL as Assistants list (UI)
    participant BE as codemie API
    U->>MCP: click Assistants count (row R)
    MCP->>AL: navigate /assistants/project?mcp_config_id=R
    par label
        AL->>BE: GET /v1/mcp-configs/R
        BE-->>AL: 200 {id, name} | 404 → raw id shown
    and list
        AL->>BE: GET /v1/assistants?scope=visible_to_user&filters={"mcp_config_id":["R"]}
        BE-->>AL: 200 {data, pagination} (empty when unknown / no matches)
    end
    U->>AL: type search "jira"
    AL->>BE: GET /v1/assistants?scope=visible_to_user&filters={"mcp_config_id":["R"],"search":"jira"}
    U->>AL: deselect server
    AL->>BE: GET /v1/assistants?scope=visible_to_user&filters={}
```

### 9.7 Compatibility and delivery order

- **The backend must be deployed before the frontend.** A backend without this change silently ignores the unknown `mcp_config_id` key (`BaseFilterData` skips unknown keys) and returns the **full list**, which is the failure the AC forbids.
- The change is additive. No existing request changes behaviour, there is no migration, and there is no feature flag.
- Both repos' branches stack on the unmerged EPMCDME-15629 branches. Merge 15629 first.
- Sibling tickets EPMCDME-15653 (Skills) and EPMCDME-15654 (Workflows) should reuse this contract shape (`mcp_config_id` in the entity list's `filters`, Projects-style visibility, empty on unknown id).

### 9.8 Contract test checklist

| # | Backend (pytest) | Frontend (Vitest) |
|---|---|---|
| C1 | Id filter → only assistants with an enabled link. A disabled link, a custom-only entry (no `mcp_config_id`) and an unlinked assistant are excluded. | Deep-link render → request has `scope=visible_to_user` and decoded `filters.mcp_config_id === R` |
| C2 | `visible_to_user` + id excludes global and invisible assistants. `all` + id reproduces `count_linked_by_mcp_config(...)[id]` (the shared condition does not drift). | Search → request keeps `mcp_config_id` and adds `search` |
| C3 | Unknown id → `200`, `data: []`, `total: 0` | Unknown id → empty state with the raw id as a selected, removable value. No toast. |
| C4 | `""` / `null` / `[]` → unfiltered (as today). A list of ids → OR. | Deselect the last server → URL has no `mcp_config_id`, request has no `mcp_config_id` |
| C5 | Combined with `search` → intersection. With `sort_by` → no ORDER BY regression (EPMCDME-13980). | Deep link, then a plain visit to `/assistants` → the stored `mcp_config_id` is restored (selection shown in the dropdown, request includes it). Deselecting removes it from URL, state and `filters_assistants.visible_to_user` (D4). |
| C6 | `project_with_marketplace` + id → applied in both branches | MCP row Assistants badge links to `/assistants/project?mcp_config_id=<id>`, including at count 0 |

---

## 10. Reconciliation with the Jira attachments (EPMCDME-15649, 2026-10-06)

Sources: `codemie/docs/stories/2026-10-07-filter-assistants-by-mcp/jira-artifacts/` (`story.md` Approved, `technical-analysis.md`, `complexity-assessment.json`). This section is identical in both repos.

### 10.1 Differences and how they were resolved

| # | Topic | Jira attachments say | Resolution | Status |
|---|---|---|---|---|
| I1 | Unknown or inaccessible MCP id | Approved story: "prefer **empty filtered list** with clear messaging" | **Aligned.** D2 is `200` + empty list (the Projects pattern). The "clear messaging" is the empty state plus the raw id kept visible in the dropdown. | Resolved (user, 2026-10-07) |
| I2 | Visibility | TA: "Same visibility as default assistant list (`VISIBLE_TO_USER`) so results match badge count" | **Aligned on visibility.** D1 uses the default list scope (the Projects pattern). The *"so results match badge count"* part **no longer holds**. 15629 commit `e2f7a41af` (2026-10-07 10:50, after the attachments were written) widened the badge to `AssistantScope.ALL`, so the list can be smaller than the badge by the marketplace/global assistants. This is accepted, as in Projects, and 15629 is not touched. | Resolved (user). ⚠ The approved story's AC3 wording "(consistent with the badge count for that user)" is no longer literally true. The repo stories reword it. |
| I3 | Request shape | TA prefers a **dedicated `mcp_config_id` query param** | **Not adopted.** D3 uses a key in the `filters` JSON, exactly as Projects' `project` filter does. The attachment's warning (an unknown key is silently ignored) is handled by backend support plus deploying the backend first (§9.7). | Resolved (user, Projects pattern) |
| I4 | Which badges the MCP list shows | `story.md`: Assistants, Skills, **Workflows** | Matches the code on the 15629 branches. The **15629 Jira description** says Assistants and Skills only. The branch went beyond its ticket. | Intentional: the Workflows badge was added on purpose in 15629 (confirmed by the user, 2026-10-08), although the 15629 Jira description lists only Assistants and Skills. | Resolved |
| I5 | Complexity | Combined story **M 20/36** | Per repo, re-assessed after D1–D6 (see each repo's `complexity-assessment.json`). Different units, not a contradiction. | Info |
| I6 | Persistence (found while checking Projects) | Not covered | **Resolved (user, 2026-10-08): persist like Projects (D4).** Consequence: a deep link is remembered, so a later plain visit to the All tab shows the MCP selection again until the user deselects it. The dropdown keeps it visible and removable. | Resolved |
| I7 | Picker inside the Assistants page | Jira Out of Scope: "inline MCP list picker" (the Jira story text: inline asset picker **on the MCP list** without navigating). Our own story also listed "Picking an MCP server from inside the Assistants page" as out of scope. | **Superseded by the user's request (2026-10-08, D7).** The Jira wording concerns the MCP list page, not the Assistants panel; our story line is amended. | Resolved |

### 10.2 Stale facts in the Jira TA (superseded, no action)

- "`MCPConfigService.list_configs()` returns `usage_count` only, no `linked_assistants_count`": stale. 15629 now adds `linked_assistants_count`, `linked_skills_count` and `linked_workflows_count`.
- "`AssistantFilter.FILTER_CONFIG` supports … `created_date`" (no `integration_type`): stale. `integration_type` exists now.
- Its pointer to the 15629 analysis, `docs/superpowers/tasks/2026-10-06-EPMCDME-15629-mcp-list-asset-usage-counts/`, refers to a folder that doesn't exist on this branch. The 15629 artifacts here are in `docs/superpowers/tasks/2026-10-06-epmcdme-15629-mcp-assets-count/` and `docs/superpowers/tasks/2026-10-06-mcp-linked-workflows-count/`.
- "codemie-ui deep-link pattern not verifiable": now verified (§9.0).

### 10.3 Adopted from the Jira attachments

- Risks: custom-only entries must not match, performance of the unindexed JSONB scan, and the `usage_count` delete asymmetry (out of scope). Added to the backend §6.
- Test files `test_assistant_repository_sort.py` and `test_assistant_users.py`. Added to the backend §4.
- Contract test C1 includes the custom-only entry case.
- The approved story's separate "invisible assistants excluded" AC is explicit in both repo stories.
