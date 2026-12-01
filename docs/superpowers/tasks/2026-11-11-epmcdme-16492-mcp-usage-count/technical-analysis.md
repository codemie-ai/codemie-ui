# Technical Research

**Task**: mcp usage-counts assignments filters (EPMCDME-16492)
**Generated**: 2026-11-11
**Research path**: codegraph

---

## 1. Original Context

we need to work on EPMCDME-16492, logic will be based on parent EPMCDME-15629_mcp-assets-count branch that was implemented, but commited to main. There are several changes added in backend repo ../codemie (C:/Epam/codemie-dev/codemie), all changes are summarized under EPMCDME-16640_workflow-mcp-projection-table branch there. Read jira ticket and sync with the backend contract changes. Ask any questions if something is not clear

Jira EPMCDME-16492 (verbatim essentials):
Title: Subtask D: [MCP UI] Per-type usage counts, "—" for null, remove Usage Count, report servers disabled on restore.
Backend contract (final): linked_assistants_count, linked_skills_count, linked_workflows_count flat nullable integers (null = viewer may not see counts or count failed). Per-tab project/marketplace breakdown not used. Lists and pickers accept repeatable filter param mcp_config_ids. API field usage_count stays (deprecated) until EPMCDME-16640 removes it; UI must stop reading it.
Expected: (1) MCP list rows + details panel show three counts, null => "—" never 0, all three null => "—". (2) "Usage Count" removed from details panel and from MCP card in assistant editor (MCPMarketplaceCard); usage_count removed from MCP UI types, mocks, tests (Skills' and CLI insights' usage_count are different and stay). (3) Clicking a count opens matching list (Assistants/Skills/Workflows) with filter mcp_config_ids=[R] (array for all three), shown in MCP filter; clearing removes param. Search applies within filtered set. Unknown/inaccessible id => clear empty state. UI explains badge counts all dependents while filtered list shows only what viewer can see. (4) Delete: 409 shown with Assistants/Skills/Workflows counts, MCP stays (mcpStore.deleteConfig currently only uses error.response?.data?.message; need details). (5) Assignments column sortable using backend sort (sum of counts) across pages; users without counts stay name-sorted. (6) After assistant version rollback or workflow version restore whose response has non-empty disabled_mcp_servers (name, mcp_config_id, reason), UI shows message naming each server and reason (missing: catalog entry no longer exists; inactive; not_public); restored entry stays visible in editor as disabled (WorkflowVersionHistoryPopup and assistant version history). (7) Tests: null vs 0, removed Usage Count, filter behaviour, delete error, sortable column, restore message.
Still to build per ticket: ResourceCounterBadge renders count ?? 0 -> show "—" for null, type number|null; MCPServerDetails replace ServerUsageSection with three counts; remove usage_count from MCPMarketplaceCard/types/entity/mcp.ts/mocks/tests; mcpStore.deleteConfig 409; sortable Assignments; visibility explanation; disabled_mcp_servers display; MCPResourceCounters passes mcp_config_ids: config.id (string) for workflows -> pass array for all three.
Already built (verify): Assignments column w/ MCPResourceCounters, mcp_config_ids filter in URL state on Assistants/Skills/Workflows lists, useMcpFilterValidation, empty state "This MCP server could not be found or you no longer have access to it.", favorites ignore filter, linked_* counts on MCPConfig.
Out of scope: per-tab breakdown, Marketplace drill-down/filter, maintainer menu access, backend changes.

Method note: no git/Bash tool was available. The backend repo's `.git/HEAD` is `refs/heads/EPMCDME-16640_workflow-mcp-projection-table`, so backend files were read from its working tree (the branch checkout, uncommitted edits not distinguishable). No `main...branch` diff was run.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A - show per-type MCP usage counts (list + details)**
- `src/pages/settings/administration/projectsManagement/ResourceCounterBadge.tsx:21-39` - props `count: number | undefined`; renders `{count ?? 0}`. Shared with the Projects/Categories assignments (consumers: `MCPResourceCounters.tsx`, other projectsManagement/categories callers, not enumerated here).
- `src/pages/settings/administration/components/MCPResourceCounters.tsx:30-59` - three badges from `config.linked_*_count`; links built with `router.resolve`: assistants `{mcp_config_ids: [config.id]}` (route `assistants-project`), skills `[config.id]` (`skills-project`), workflows `config.id` plain string (`workflows-all`, line 56). Rendered by `utils/columnRenderers.tsx` (`createColumnRenderers`), test `components/__tests__/MCPResourceCounters.test.tsx`, `utils/__tests__/columnRenderers.test.tsx`.
- `src/pages/settings/administration/components/MCPServerDetails.tsx:155-163,191` - `ServerUsageSection` reads `server.usage_count`; `if (usageCount <= 0) return null`, else DetailsProperty "Usage Count". No per-type counts in the details panel today.
- `src/pages/settings/administration/MCPManagementPage.tsx:37-72` - columns; `assignments` is `DefinitionTypes.Custom`, not `sortable`; only `name` has `sortable: true` (line 42). No sort state/`sortProps` handling found in this page by grep (sortKey/SortState/orderBy).
- `src/types/entity/mcp.ts:57-60` - `usage_count: number` (required), `linked_assistants_count?`, `linked_skills_count?`, `linked_workflows_count?` (optional number, no `null`).
- `src/pages/assistants/.../MCPToolkit/MCPMarketplaceCard.tsx:181-191` - shows `config.usage_count` badge when > 0.

**Purpose B - open a filtered list from a count**
- Assistants: `src/pages/assistants/hooks/useAssistantFilters.ts:45-53,99-112` (`mcp_config_ids: string[]` in `multiple` URL keys), `AssistantFilters.tsx:61-63,192-195`, `AssistantsListPage.tsx:84` (`useMcpFilterValidation`).
- Skills: `src/pages/skills/hooks/useSkillsFilters.ts:27-33`, `SkillsFilters.tsx:65,163`, `SkillsListPage.tsx:57,99`, `types/entity/skill.ts:175`.
- Workflows: `src/utils/filters.ts:84-93` (workflows-only schema with `mcp_config_ids` multiple), `pages/workflows/constants.ts:51`, `WorkflowsFilters.tsx:92-95` (accepts array or single string), `:142-152,275-278,355,387`, `WorkflowsList.tsx:96-98` (favorites ignores filter).
- Shared validation: `src/pages/skills/hooks/useMcpFilterValidation.ts` (unknown id -> `invalidMcpFilter`; empty-state text per ticket "Already built").
- Visibility-explanation text ("badge counts all dependents; list shows only what viewer can see"): none found (searched `mcp_config_ids`, `invalidMcpFilter`, MCPResourceCounters).

**Purpose C - delete refusal**
- `src/store/mcp.ts:375-394` `deleteConfig`: catch uses `error.response?.data?.message ?? error.message` and sets `this.error`, rethrows. Same pattern in index/create/clone/update (lines 144, 243, 279, 322). Caller `pages/settings/administration/hooks/useMCPManagement.ts:118-119,149-155` (`handleDeleteServer`, `handleDeleteFromDetails`).
- HTTP layer `src/utils/api.ts:99-140,191-198`: non-ok response -> `HttpError(response)` with `err.parsedError = errorData.error` (`{message, details, help}`; `details` may be string or object). `formatErrorMessage` JSON-stringifies object `details`. `HttpError` carries the fetch `Response`; `.response.data` is not how the body is exposed (`parsedError` is) - not verified in `HttpError` class source.

**Purpose D - sort Assignments across pages**
- `src/store/mcp.ts:102-124` `indexConfigs` merges `this.filters` and passed filters into a querystring (`String(value)`); `MCPFilters` (`types/entity/mcp.ts:87-94`) has page, per_page, category, search, is_public, active_only. No sort param.
- Generic table sort support: `src/components/Table/TableColHeader.tsx:81-92` (`column.sortable` + `sortProps.onSort(key)`), `TableCardList.tsx:84-109`.

**Purpose E - report servers disabled on restore**
- Workflow history restore is client-side: `src/pages/workflows/useWorkflowHistoryRestore.ts:107-118` `handleRestoreFromHistory(yamlConfig)` calls `formRef.replaceYamlConfig`, then `workflowsStore.validateWorkflow`; no call to a rollback endpoint. Popups: `WorkflowVersionHistoryPopup.tsx`, `WorkflowVisualVersionHistoryPopup.tsx`, `useWorkflowVersionHistorySelection.ts`.
- Assistant version rollback: no caller found. Searched `rollback`, `revision_index`, `/versions` across `src` (non-test): only `chatGeneration.ts` prompt-auth rollback (unrelated). Assistant "history" components found are VersionedField prompt history (`components/form/VersionedField/*`).
- `disabled_mcp_servers`: zero occurrences in `src`.

**Backend contract as read (branch EPMCDME-16640 working tree)**
- `src/codemie/rest_api/models/mcp_config.py:360-396` `MCPConfigResponse`: `linked_assistants_count|linked_skills_count|linked_workflows_count: int | None` (default None). **No `usage_count` field** (grep over `rest_api/**/mcp*.py` empty).
- Counts filled only for admins AND maintainers (`routers/mcp_config.py:134,144,176,204`, `include_counts=user.is_admin_or_maintainer`); null otherwise or if a per-type count query fails (SAVEPOINT, `mcp_config_service.py` `_linked_counts`). Counts are global, not viewer-scoped.
- List `GET v1/mcp-configs`: params page, per_page(1-100), category, search, is_public, active_only(default true), **`sort_by_usage: "asc"|"desc"`** (`routers/mcp_config.py:162`); sum of three counts, ties by name, admin/maintainer only, ignored for others; if counts fail, falls back to name order.
- Delete `DELETE v1/mcp-configs/{id}`: 409 `ExtendedHTTPException` (`mcp_config_service.py:757-764`) serialised by `rest_api/main.py:1758` as `{"error":{"message":"Cannot delete MCP configuration in use: Assistants 2, Skills 1, Workflows 0","details":{"linked_assistants_count":2,"linked_skills_count":1,"linked_workflows_count":0},"help":"Remove this MCP server from all assistants, skills and workflows before deleting"}}`. Race branch (`:769-777`, IntegrityError) is also 409 but `details` is a plain string "Assistants, skills and workflows reference this configuration" - no counts.
- List filters: `mcp_config_ids` is a key inside the JSON `filters` query param, not a repeatable query param: assistants `routers/assistant/catalog.py:132-133`, skills `routers/skill.py:277`, workflows `routers/workflow.py:331,353-354` (docstring 336-338: list or one string, max 400; unknown ids match nothing; `[]` = no filter; bad shape -> 400 "Invalid mcp_config_ids format"). Link rule: enabled, not custom copy.
- Rollback responses (`rest_api/models/mcp_restore.py:22-34`): `DisabledMcpResponse{message: str, disabled_mcp_servers: [{name, mcp_config_id, reason: "missing"|"inactive"|"not_public", address?: str|null}]}`. Assistant: `POST /assistants/{id}/versions/{version_number}/rollback` (`routers/assistant/versions.py:129-171`). Workflow: `POST /workflows/{id}/versions/rollback` with body `revision_index` (`routers/workflow.py:1049-1073`).

### Decisions Already in the Code
- Convention: list filters travel as JSON in `filters` and as repeated/array URL query keys in the UI; each entity scopes `mcp_config_ids` in its own URL schema (`useAssistantFilters.ts:48`, `useSkillsFilters.ts:27`, `utils/filters.ts:84`) so it does not leak across entities.
- Favorites ignore `mcp_config_ids` (`WorkflowsList.tsx:96`, `SkillsListPage.tsx:57`).
- UI mock/test fixtures for MCPConfig include `usage_count` (see Consumers).
- Backend: counts are global and viewer-agnostic; callers gate visibility (admin/maintainer). Count failure -> null per type; sort falls back to name.
- Backend errors use envelope `{error:{message,details,help}}`; UI api layer already parses it into `parsedError`.

### Task Statements Checked Against the Code
- "Lists and pickers accept repeatable filter param mcp_config_ids" - **contradicted**: backend takes `mcp_config_ids` inside the JSON `filters` param (assistants, skills, workflows). UI already serialises through its existing filters mechanism (merged 15629 work).
- "API field usage_count stays (deprecated) until 16640 removes it" - **contradicted for this branch**: `MCPConfigResponse` has no `usage_count`; on this branch it is already gone. UI `usage_count: number` will be `undefined` at runtime.
- "linked_* flat nullable integers (null = viewer may not see counts or count failed)" - **holds**; also null for non-admin non-maintainer users (maintainers see counts; ticket says "maintainer menu access" is out of scope).
- "mcpStore.deleteConfig currently only uses error.response?.data?.message" - **holds** (`store/mcp.ts:388`); `parsedError` is where the body lives per `api.ts:195`.
- "409 shown with Assistants/Skills/Workflows counts" - **holds** for main branch; `details` keys are `linked_assistants_count|linked_skills_count|linked_workflows_count`; `message` already contains the formatted summary; race-path 409 has string `details`.
- "sortable Assignments using backend sort" - param name `sort_by_usage` (`asc|desc`), not named in the Jira text.
- "disabled_mcp_servers (name, mcp_config_id, reason)" - **holds**, plus optional `address`.
- "WorkflowVersionHistoryPopup and assistant version history" show restore message - **contradicted/unverified**: UI workflow restore replaces YAML client-side (`useWorkflowHistoryRestore.ts:107`) and no UI call to either backend rollback endpoint exists, so no response carrying `disabled_mcp_servers` reaches the UI today.
- "MCPResourceCounters passes mcp_config_ids: config.id (string) for workflows" - **holds** (`MCPResourceCounters.tsx:56`); `WorkflowsFilters.tsx:92-95` normalises string->array.
- "Already built: Assignments column, URL-state filters, useMcpFilterValidation, empty state, favorites ignore filter, linked_* on MCPConfig" - **holds** (see Purpose A/B); `linked_*` typed optional, not `| null`.
- "rebase onto 15629 is moot" - holds: 15629 code is present on this branch.

### Consumers of Changed Contracts
- `usage_count` (MCP): `types/entity/mcp.ts:57`; `MCPServerDetails.tsx:155-163,191` (undefined passes `undefined <= 0` false -> `usageCount.toString()` would throw at render when API omits the field); `MCPMarketplaceCard.tsx:181,191` (undefined > 0 false, silently hides); tests/mocks: `store/__tests__/mcp.test.ts:60,79,93,134,151,204,243`, `MCPMarketplaceCard.test.tsx:34`, `useMCPManagement.test.ts:62`, `MCPServerDetails.test.tsx:38`. Unrelated `usage_count` stays: `types/entity/skill.ts`, `analytics/components/cliInsights/CLIInsightsUserDetailsModal.tsx` (+ test), skill constants.
- `ResourceCounterBadge` `count ?? 0`: all callers get 0 for undefined/null (MCP counters, plus projectsManagement/categories callers - not enumerated; changing null rendering affects them).
- `linked_*_count` readers: only `MCPResourceCounters.tsx:42,48,54` and its tests.
- `mcp_config_ids` in workflow link: `MCPResourceCounters.tsx:56` string vs array for the other two.
- `mcpStore.deleteConfig`: `useMCPManagement.ts:118,149-155`, `store/__tests__/mcp.test.ts`.
- `MCPFilters` (`types/entity/mcp.ts:87`): 4 callers in `store/mcp.ts`; tested via `MCPToolkit.test.tsx`, `useMCPServerTest.test.tsx` and others.
- `indexConfigs` builds querystring from `this.filters` + args (`store/mcp.ts:107-124`); any sort param added flows through the same path.

### Architecture and Layers Affected
- Pages: `pages/settings/administration/{MCPManagementPage,components/MCPServerDetails,components/MCPResourceCounters,hooks/useMCPManagement,utils/columnRenderers}`; `pages/assistants/.../MCPToolkit/MCPMarketplaceCard`; list pages for assistants/skills/workflows; workflow history restore hook.
- Shared component: `projectsManagement/ResourceCounterBadge`.
- Store/API: `store/mcp.ts`, `utils/api.ts` (error parsing), `types/entity/mcp.ts`.
- Table component: `components/Table/*` (sort).

### Integration Points
- Backend `GET/DELETE v1/mcp-configs`, `filters` JSON on assistant/skill/workflow list endpoints, `POST /assistants/{id}/versions/{n}/rollback`, `POST /workflows/{id}/versions/rollback` (none of the rollback ones called from UI).
- Router: `useVueRouter().resolve` for query building.

### Patterns and Conventions
- Valtio stores with `api.*`; error toasts via `utils/toaster`; tables via `ColumnDefinition` + `sortable` + `sortProps`; Tailwind. Guides: `.ai-run/guides/` (components, state-management, testing-patterns).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (architecture, components, patterns/state-management, development/api-integration, error-handling-patterns, testing). Not read in depth this run; conventions above are from code. Backend notes: `C:/Epam/codemie-dev/codemie/docs/superpowers/tasks/2026-11-10-EPMCDME-16640-workflow-mcp-projection-table/` (technical-analysis.md is pre-implementation; code is the reference).

### Architectural Decisions
None recorded in UI for these items.

### Derived Conventions
See Patterns above.

---

## 4. Testing Landscape

### Existing Coverage
- `MCPResourceCounters.test.tsx`, `columnRenderers.test.tsx`, `MCPServerDetails.test.tsx`, `MCPMarketplaceCard.test.tsx`, `store/__tests__/mcp.test.ts`, `useMCPManagement.test.ts`, `WorkflowsFilters.test.tsx`, `WorkflowsList.test.tsx`, `WorkflowsListPage.integration.test.tsx`, `SkillsFilters.test.tsx`, `SkillsListPage.integration.test.tsx`, `AssistantsListPage.integration.test.tsx`, `useAssistantFilters.test.ts`, `AssistantFilters*.test.tsx`, `utils/__tests__/filters.test.ts`, `EditWorkflowPage.versionHistory.test.tsx`, `WorkflowVersionHistoryPopup.test.tsx`.
### Testing Framework and Patterns
Vitest + React Testing Library, projects `unit` and `integration` (`vite.config.ts`). Tests only on explicit request per AGENTS.md.
### Coverage Gaps
- No test for ResourceCounterBadge null rendering; none for 409 details handling; none for sort; no code or test for disabled_mcp_servers.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found.
### Configuration Files
`vite.config.ts` (test projects). No MCP config.
### Feature Flags and Deployment Concerns
None found for these items. Backend gating is by role (admin/maintainer see counts).

---

## 6. Risk Indicators

- Backend `usage_count` already absent: UI `MCPServerDetails.tsx:155-163` would throw on `undefined.toString()` against this backend; `MCPFilters`/types still declare it required.
- Jira says repeatable `mcp_config_ids` query param; backend reads it only from JSON `filters` (see Task Statements). Existing UI merged work already matches the backend.
- No UI caller of assistant rollback or workflow rollback endpoints; workflow restore is client-side YAML replace. Item (6) has no existing response to read in the UI. Speculative: items (6) may need a new API call path, not only a message.
- `ResourceCounterBadge` is shared with non-MCP screens; null-vs-0 semantic change reaches them (callers not enumerated).
- Count visibility differs by role: maintainers get counts per backend; Jira "maintainer menu access" is out of scope.
- Delete 409 has two shapes (object details with counts; string details on the race path); `store/mcp.ts` reads `error.response?.data?.message`, while `api.ts` exposes `parsedError`.
- `name` column is `sortable` yet no sort handling found in `MCPManagementPage.tsx`; how sorting is wired for MCP list is unverified.
- Backend MCP-picker/Marketplace consumers (`searchConfigs`, MCPToolkit) get null counts for non-admins; `config.usage_count` removal there is silent.
- Backend branch not diffed against main (no git tool); uncommitted edits unverifiable.

---

## 7. Summary for Complexity Assessment

The change sits in the frontend only: MCP admin page (list, details panel, delete flow), the shared `ResourceCounterBadge`, `store/mcp.ts` with `types/entity/mcp.ts`, `MCPMarketplaceCard`, and the table sort. 15629 work (Assignments column, URL-state `mcp_config_ids` filters on three lists, validation hook, empty state, favorites bypass) is already on this branch. File surface is roughly 10 source files plus about 8 test/mock files for `usage_count` removal and new cases.

The backend contract was read from the 16640 branch checkout. It differs from the Jira text in three places: `usage_count` is already gone from `MCPConfigResponse`; `mcp_config_ids` is carried in JSON `filters`, not a repeatable query param; sort param is `sort_by_usage=asc|desc`. The 409 body is `{error:{message (includes "Assistants N, Skills N, Workflows N"), details:{linked_*_count}, help}}`, with a string-details fallback. `disabled_mcp_servers` items also carry optional `address`.

The restore item is the least grounded: the UI contains no call to either backend rollback endpoint, so reading `disabled_mcp_servers` has no existing consumer. Test posture is solid for counters/filters, absent for null rendering, delete errors, sort, and restore messaging.

---

## 8. External References

- Backend repo `C:/Epam/codemie-dev/codemie` (branch EPMCDME-16640_workflow-mcp-projection-table, resolved via `.git/HEAD`; read from working tree, not via git diff).
- Key files read: `src/codemie/rest_api/routers/mcp_config.py` (list sort_by_usage, delete), `src/codemie/rest_api/models/mcp_config.py:360-396`, `src/codemie/service/mcp_config_service.py:734-800,946-965`, `src/codemie/rest_api/models/mcp_restore.py`, `src/codemie/rest_api/routers/workflow.py:326-364,1049-1073`, `src/codemie/rest_api/routers/assistant/versions.py:129-171`, `src/codemie/rest_api/main.py:1758` (error envelope).
- Facts to quote: see Section 2 "Backend contract as read". Jira ticket text taken from task_context only (Jira itself not opened).
