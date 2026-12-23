# Technical Research

**Task**: cohorts admin ui management
**Generated**: 2026-12-18
**Research path**: filesystem

---

## 1. Original Context

Implement Jira ticket EPMCDME-19242 (https://jiraeu.epam.com/browse/EPMCDME-19242). The approved product-owner story with full requirements and acceptance criteria is at /Users/Oleksii_Dubachynskyi/Work/Codemie Source/codemie-dev/codemie-ui/docs/superpowers/tasks/2026-12-18-epmcdme-19242/story.md — read it as the task requirements. A prior sliced analysis (written before the facts layer) is in the same folder as technical-analysis.md; overwrite it with a fresh full analysis including "Codebase Findings", "Risk Indicators", "Decisions Already in the Code" and "Task Statements Checked Against the Code".

(Requirements are in `story.md` in this folder: AC1–AC17, NG1–NG3, D1–D7. This document does not repeat them.)

---

## 2. Codebase Findings

Branch `EPMCDME-19242_impl` has no diff against `main`. No file under `src/` or `mock-server/` mentions "cohort" (searched case-insensitively).

### Existing Implementations

**P1: Admins browse a filterable, paged list of entities with a row actions menu (AC1, AC2, AC8, AC15)**
- `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx` (820 lines): `SettingsLayout` wrapper (:812), `Table` (:752) with `onPaginationChange` (:764), row actions through `NavigationMore` (:643), `projectsStore.indexProjects` (:366). Filter state is in `hooks/useProjectsFilters.ts`, persisted through `utils/filters.ts` `FILTER_ENTITY.PROJECTS` with keys `simple/boolean/multiple`.
- `CostCentersManagementPage.tsx` (323 lines) + `CostCenterDetailsPage.tsx` (219): a smaller list+detail pair. `store/costCenters.ts` uses `api` from `@/utils/api`.
- Load error with Retry: `marketplaceManagement/components/TableLoadErrorBanner.tsx` (`onRetry`, used in 5 places); `MCPManagementPage.tsx` and `ProjectAuditSection.tsx` also show Retry.

**P2: Details page with tabs (AC10–AC13)**
- `ProjectDetailsPage.tsx` (381 lines) + `projectsManagement/ProjectDetailsNavigation.tsx`: a `role="tablist"` row, with tabs `Overview/Members/Models/...` each mapped to a route id (`PROJECTS_MANAGEMENT_*` in `src/constants/routes.ts:88-95`). Each tab is its own route (`src/router.tsx:643-680`).
- `ProjectMembersManager.tsx` (1373 lines): paged, searchable members table.

**P3: Admins choose users by ticking rows and by filters (AC3–AC6)**
- `UsersManagementPage.tsx` (637 lines) + `usersManagement/components/UsersManagementFilters.tsx` (search debounced 500 ms via `useDebouncedApply`, `ProjectSelector multiple`, `BudgetSelector multiple`, `Select`, and a "Clear All" button at :175 that shows while `!hasSelection`) + `usersManagement/hooks/useUsersManagementFilters.ts` (`FILTER_ENTITY.USERS_MANAGEMENT`).
- `src/hooks/useTableSelection.ts`: stores `selected: TItem[]` and `isAllSelected`. Select-all either takes `currentItems` or calls `onFetchAll()`. `UsersManagementPage.tsx:144-155` passes `onFetchAll` = `userStore.getUsers({page:0, perPage: totalCount})`, which loads every matching user into memory. The hook has no "all matching except N" representation and no per-page header mode.
- `userStore.getUsers` (`src/store/user.ts:441`) hits the platform users API. Its filters are projects, budgets, user_type and is_auditor. It has no country, job title or primary skill filter.

**P4: Assign an allowed-models list (AC9, AC13)**
- `projectsManagement/components/ModelConfigurationTable.tsx`: a model table with internal search, provider `Select`, "Premium only" and "Selected only" toggles (:57-60). It is driven by `getSelectionState`/`onSelectionChange` props and exports `ModelSelectionState` (Checked/Unchecked/Mixed). Consumers: `ProjectModelsSection.tsx:21` and `ProjectMemberModelOverrideModal.tsx:15`.
- `ProjectMemberModelOverrideModal.tsx`: a `Popup` around `ModelConfigurationTable`, with `toaster.error` on load failure (:147) and a `ConfirmationModal`. This is the closest existing "assign models in a popup".
- `ProjectModelsSection.tsx` + `components/ModelSettingsActions.tsx`: inline edit/save of a project's models (`applySaved` :193).
- `hooks/useProjectModelCatalog.ts`: loads the catalog via `appInfoStore.getLLMModels()` / `getLLMCatalog()`. It is bound to `projectName` and `projectModelSettingsStore`.

**P5: Show Enrichment attributes (country, job title, primary skill, job title group)**
- UI: only analytics. `pages/analytics/components/cliInsights/EnrichedUserSection.tsx:36-38` (`job_title`, `job_title_group`, `primary_skill`), gated by `useFeatureFlag('features:userEnrichmentEnabled')` (`CLIInsightsTab.tsx:96`). `types/usageAttribution.ts:574` describes the enrichment flag.
- Backend (sibling repo, branch EPMCDME-19241, merge-ready): `/v1/admin` endpoints `GET enrichment-users`, `GET enrichment-values`, `GET/POST cohorts`, `GET/DELETE cohorts/{id}`, `GET cohorts/{id}/members`, `PUT/DELETE cohorts/{id}/models`, `GET cohorts/by-user` (see Section 8).

**P6: Async creation status and announcements (AC7, AC7a)**
- `src/hooks/usePolling.tsx` (interval/intervalIncrement). Consumers: workflow executions, `useWorkflowExecutionPoll.ts`, `useOAuth.ts`.
- `src/utils/toaster.ts`: `info`/`success`/`error`, plus `setToasterAnnouncer` for screen-reader announcements. These messages are not stored.

**P7: Building the page before the API exists ("mock backend")**
- `mock-server/` (json-server, `routes.json` 22 routes, `db.json` 1.1 MB) has no admin routes.
- `store/codeminionsMock.ts`: a localStorage-backed client swapped in by `VITE_CODEMINIONS_MOCK=true` (`store/codeminions.ts:63-66`). This is the only store-level mock pattern found.

**Other touched code**: `src/pages/settings/tabs.tsx` (sidebar), `src/router.tsx` `settingsRoutes` (:626+), `src/constants/pageTitles.ts:113-120`, `src/constants/routes.ts`, `SettingsTab` enum (`src/constants/index.ts:97`), `components/form/Select/Select.tsx`, `components/form/MultiSelect/MultiSelect.tsx`, `components/Pagination`, `components/Badge`, `components/StatusBadge`.

### Decisions Already in the Code
- **Role gating is in-component or nav-only. There is no role route guard.** `.ai-run/guides/architecture/routing-patterns.md:195-206`: "There is no loader-based redirect guard". `FeatureGuard` (`components/FeatureGuard.tsx:59`) throws `notFoundError()` only for feature flags. `EditAssistantPage.tsx:175` throws `notFoundError()` from inside a component, the only role-based 404 found. Admin pages such as `ModelsManagementPage` and `CategoriesManagementPage` have no in-page role check and rely on the backend 403. Reason: none found.
- **"isAdmin" in the sidebar means admin OR maintainer.** `SettingsLayout.tsx:43-49` passes `user?.isAdmin || user?.isMaintainer`, so `tabs.tsx:92` (`if (ctx.isAdmin)`) also serves maintainers. The children are sorted by `name` (`localeCompare`). The backend `admin_access_only` (`codemie/src/codemie/rest_api/security/authentication.py:177`) admits `is_admin_or_maintainer`. Product naming: `ProjectRoleBE.PLATFORM_ADMIN='platform_admin'` is labelled "Project Admin" (`UsersManagementFilters.tsx:38`), and `'admin'` is SUPER_ADMIN.
- **New admin pages are gated by a feature flag at both the route and the tab** (cost centers: `router.tsx:683-697` + `tabs.tsx:83-91` via `isCostCentersEnabled`; budgets; marketplace, whose comment at `router.tsx` notes "Gated at the route as well as in the settings sidebar"). Flags come from `appInfoStore.configs` (`utils/featureFlags.ts`).
- **List filters persist in localStorage/URL** via `utils/filters.ts` `FILTER_ENTITY` (:32-45) and `FilterKeys {simple, boolean, multiple}`.
- **Details tabs are separate routes with ids** (`ProjectDetailsNavigation.tsx:36-55`, `router.push({name, params})`), and each route id has a page title in `pageTitles.ts`.
- **Selection is stored as row objects** (`useTableSelection`). The cohort API takes `{name, filters, exceptions, chosen_ids}` (Section 8): the selection has to be sent as filters plus exceptions, which is not the form the hook stores.

### Task Statements Checked Against the Code
- "Project Management is the pattern: filterable list, details page with tabs": **holds** (P1, P2).
- "User Management is the pattern for choosing users, with its filter bar and selection counter": **holds** for the filter bar and counter. Its select-all **contradicts** AC6/D3 (fetches all rows, `UsersManagementPage.tsx:144-155`). Following it **keeps `useTableSelection` in place** (consumers: `UsersManagementPage`, plus any other importers of `@/hooks/useTableSelection`).
- "Admin pages live under settings administration with a tab, a route and a page title": **holds** (`tabs.tsx`, `router.tsx:626+`, `pageTitles.ts:113-120`).
- "The UI has a mock backend that lets the page be built before the API exists": **partly contradicted**. `mock-server/` has no admin endpoints. The only working pre-API pattern is the env-switched store mock (`store/codeminionsMock.ts`). The backend API exists on branch EPMCDME-19241 (merge-ready, not on main as of this check).
- "No cohort page or data exists in the UI": **holds** (no matches).
- "The UI already has a select component; the filters reuse it, adding search and multi-select where it lacks them": **partly contradicted**. `Select.tsx:57-59` already has `filter/filterBy/filterPlaceholder` (search), and `components/form/MultiSelect/MultiSelect.tsx` already provides multi-select with `onFilter` search (:125, :523) and has 35 importers.
- D4/AC14 "platform admins only; direct access refused": **unverified as to meaning**. UI admin pages show for admin OR maintainer, and the backend admits admin OR maintainer. No role route guard exists (see Decisions).
- AC16 "predefined cohorts built from the values the data holds": **holds on the backend branch** (derived live from distinct Enrichment values per the MR body).
- AC9 "model table (search, provider, premium only, selected only)": **holds**. `ModelConfigurationTable` has exactly these.
- AC7a "readiness announced by a message that is not stored": the convention is `toaster` (P6).

### Consumers of Changed Contracts
- `getNavigationTabs`/`buildAdministrationChildren` (`tabs.tsx`): `SettingsLayout.tsx:43`, tests `src/pages/settings/__tests__/tabs.test.tsx`, `tabs.admin.test.tsx`, `tabs.auditor.test.tsx`, `tabs.customerConfiguration.test.tsx`. A new child changes the sorted admin list these tests read.
- `router.tsx` `settingsRoutes`: `src/__tests__/routes.test.tsx`, `src/__tests__/router.test.tsx`.
- `SettingsTab` enum, `FILTER_ENTITY` enum, `pageTitles`: additive. No consumers break.
- `ModelConfigurationTable` / `useTableSelection` / `Select` / `MultiSelect`: shared. Consumers are listed above. Not changed today; any change to their props reaches those consumers.

### Architecture and Layers Affected
- Routing/navigation: `router.tsx`, `tabs.tsx`, `constants/routes.ts`, `constants/pageTitles.ts`, `SettingsTab`.
- Pages: `src/pages/settings/administration/` (list page, details page, create page).
- Components: form `Select`/`MultiSelect`, `Table`, `Pagination`, `Popup`, `ConfirmationModal`, `NavigationMore`, `ModelConfigurationTable`.
- State/API: Valtio stores in `src/store/*.ts` using `@/utils/api`.
- Feature flags: `constants/featureFlags.ts`, `utils/featureFlags.ts`.

### Integration Points
- Backend `/v1/admin/*` cohort and enrichment endpoints (Section 8).
- `appInfoStore.getLLMModels()` (`store/appInfo.ts:499`) for the model catalog.
- `features:userEnrichmentEnabled` config flag (existing; enrichment-backed UI).

### Patterns and Conventions
Valtio store + `api` helper; `SettingsLayout` page shell; `Table` with `DefinitionTypes` column defs; `FeatureGuard` on route elements; `useDebouncedApply` for search; `toaster` for transient messages; Apache licence header on every source file.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/`: `architecture/routing-patterns.md` (gating: FeatureGuard + component role check), `patterns/state-management.md`, `development/api-integration.md`, `patterns/modal-patterns.md`, `testing/testing-patterns.md`, `development/security-patterns.md` (personal data, config). None mention cohorts.

### Architectural Decisions
routing-patterns.md:195-206: two gate kinds only (feature flag on route; in-component role check). Marketplace route comment in `router.tsx`: gate both at route and sidebar.

### Derived Conventions
One page file per admin area under `administration/`, with subfolders `components/`, `hooks/`, `__tests__/` (see `projectsManagement/`, `usersManagement/`).

---

## 4. Testing Landscape

### Existing Coverage
Extensive: `administration/__tests__/` (40 files), `projectsManagement/__tests__/` (37), `usersManagement/**/__tests__`, `hooks/__tests__/usePolling.test.tsx`, `pages/settings/__tests__/tabs*.test.tsx`, `src/__tests__/routes.test.tsx`. No cohort tests.

### Testing Framework and Patterns
Vitest with three projects (`vite.config.ts:144-192`): `jsdom` (`__tests__/**/*.test.tsx`), `node` (`*.node.test.ts`), `integration` (`*.integration.test.tsx`, env `vitest-env-integration.ts`). Testing Library. Setup: `src/setupTests.{tsx,unit.ts,integration.ts,sharedModules.ts}`.

### Coverage Gaps
`useTableSelection` has no dedicated test found. No test of a role-based route refusal exists for admin pages.

---

## 5. Configuration and Environment

### Environment Variables
`VITE_CODEMINIONS_MOCK` (store mock switch precedent). `import.meta.env.VITE_*` and `window._env_` are public.

### Configuration Files
`src/constants/featureFlags.ts` (FEATURE_FLAGS ids), `src/utils/featureFlags.ts` (non-reactive checks), `src/hooks/useFeatureFlags` (reactive).

### Feature Flags and Deployment Concerns
No cohort flag exists. Backend adds `COHORT_MAX_SELECTION` (10,000) and `COHORT_CREATION_TIMEOUT_MINUTES` (15) (backend-side).

---

## 6. Risk Indicators

- Select-all of the existing pattern loads every matching user (`UsersManagementPage.tsx:144-155`). AC6/D3 require filters + exceptions. `useTableSelection` stores rows, not that shape (see Decisions, Task Statements).
- Access meaning: the UI sidebar and the backend both admit admin OR maintainer. AC14 says "platform admins" and "direct access refused", and no role route guard exists (routing-patterns.md:205).
- The mock backend premise is partly contradicted: `mock-server/` has no admin routes. The backend API is on branch EPMCDME-19241, not yet on main.
- Speculative: the backend rejects selections above `COHORT_MAX_SELECTION` (10,000). The UI's "Select all N" may exceed it.
- Speculative: `ModelConfigurationTable` is shared by two project consumers. Reusing it outside a project context touches a shared contract.
- The "select lacks search/multi" premise is partly contradicted: `MultiSelect` with search exists (35 importers).
- Personal data (names, emails, enrichment attributes) is shown in the members list and the users table.
- `CohortListResponse.orphaned` (assignments whose predefined value no longer exists) has no AC in the story.
- Adding a sidebar child changes the sorted lists asserted in `tabs*.test.tsx`.
- Size: story scored L (22/36). Multi-select filters and predefined cohorts were added after scoring and are not re-scored.

---

## 7. Summary for Complexity Assessment

The task adds a new admin area entirely in the frontend: sidebar entry, 3+ routes (list, create, details with Overview/Members/Models tabs), page titles, a Valtio store against seven-plus new `/v1/admin` endpoints, a filters hook, multi-value searchable filters, a server-paged user picker with select-all-matching, an assign-models popup, inline models editing, async "Creating/Failed" status, delete with confirmation, and an error/Retry state. Nothing cohort-related exists in the UI. Every structural piece has a precedent: Projects list/details, Users filter bar, `ModelConfigurationTable` (already has search/provider/premium/selected-only), `MultiSelect` with search, `usePolling`, `toaster`, `FeatureGuard`, `TableLoadErrorBanner`.

The novel parts are the selection model (filters + exceptions + chosen ids, with ticks kept across pages and select-all reset on filter change), which the existing `useTableSelection` does not represent, and the status lifecycle (Creating → Ready/Failed, announced but not stored). Access control has no role-route-guard precedent, and the backend admits maintainers as well as admins.

Test infrastructure is mature (Vitest jsdom/node/integration, 75+ tests in adjacent admin areas). No cohort tests exist, and `useTableSelection` has no dedicated test. The key external dependency is the backend API on branch EPMCDME-19241 (merge-ready, not on main); `mock-server/` offers no admin routes.

---

## 8. External References

- `/Users/Oleksii_Dubachynskyi/Work/Codemie Source/codemie-dev/codemie-ui/docs/superpowers/tasks/2026-12-18-epmcdme-19242/story.md`: resolved. Requirements AC1–AC17, NG1–NG3, D1–D7. Depends on cohorts-cohort-api.
- Backend contract (not named by the task; found as the story's dependency): `/Users/Oleksii_Dubachynskyi/Work/Codemie Source/codemie-dev/codemie/docs/superpowers/tasks/2026-12-18-cohorts-cohort-api/` (`mr-body.md`, `code-review.local.diff`). Resolved. Branch `EPMCDME-19241`, MR "EPMCDME-19240: Cohort storage and admin API".
  - Router `prefix="/v1/admin"`, `Depends(admin_access_only)` (admin or maintainer).
  - `GET /enrichment-users?q&country[]&job_title[]&primary_skill[]&job_title_group[]&page(>=0)&per_page(25|50|100)` → `{items:[{email,first_name,last_name,country,job_title,primary_skill,job_title_group}], total, page, per_page}`. OR within a filter, AND across filters.
  - `GET /enrichment-values?attribute&q` → `{attribute, values[]}`.
  - `POST /cohorts` `{name, filters: dict[str,list[str]], exceptions: list[str], chosen_ids: list[str]}` → 202 `{id,name,status,failure_reason,member_count}`. Status values: `"Creating"|"Ready"|"Failed"`. Duplicate names (case-insensitive) and names equal to a predefined value are rejected. Selections above `COHORT_MAX_SELECTION` (10,000) are rejected. A Creating cohort older than 15 min reads as Failed.
  - `GET /cohorts?type[]=custom|predefined&country[]&job_title[]&primary_skill[]&job_title_group[]&page&per_page` → `{items:[{id,name,type,attributes:{..:str|null},member_count,models:list|null,status,failure_reason}], total, page, per_page, orphaned:[{id,attribute,value,models}]}`.
  - `GET /cohorts/{id}` (status), `GET /cohorts/{id}/members` → `{items:[member as above], total, page, per_page}`, `DELETE /cohorts/{id}` 204 (predefined rejected).
  - `PUT /cohorts/{id}/models {models:[...]}` → `{id, models}` (empty list rejected; rejected for Creating/Failed). `DELETE /cohorts/{id}/models` 204 = no restriction.
  - `GET /cohorts/by-user?email` → `{items:[{id,name,type,models}]}`.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- Reads flags at call time via named imports from `@/utils/featureFlags` (`tabs.tsx:23-29`): `isBudgetManagementEnabled`, `isCostCentersEnabled`, `isMarketplaceManagementEnabled`, `isMcpEnabled`, `isTeamsEnabled`; plus `isEnterpriseEdition` from `@/utils/enterpriseEdition`.
- Three branches: `isAdmin` (admin OR maintainer, `tabs.tsx:92-123`, sorted by `name.localeCompare`); `isAuditor` (`tabs.tsx:124-131`, sorted); fallback (`tabs.tsx:132-147`, unsorted; maintainer-only customer config + marketplace).
- Flag-gated child precedent: `costCentersTab` (`tabs.tsx:82-91`) is built once and spread into both admin and auditor branches.
- Only production consumer: `SettingsLayout.tsx:43`, which passes `user.isAdmin || user.isMaintainer` as `isAdmin`, `isConfigItemEnabled(configs,'vendorIntegrationAWS')`, `isMaintainer`, `applicationsAdmin.length>0`, `isAuditor`.
- Every one of the four tests (and `tabs.test.tsx:22-28`) replaces `@/utils/featureFlags` with an explicit factory listing exactly the five helpers `tabs.tsx` imports today (the CodeMinions block in `tabs.auditor.test.tsx:135` additionally lists `isUserManagementEnabled`). No `importOriginal` spread is used, so any export not listed is absent from the mocked module.
- "adding a flag-gated 'Cohorts management' admin sidebar entry in src/pages/settings/tabs.tsx" — holds as the location: admin children are built only in `buildAdministrationChildren`. The spec names the flag `features:cohortsEnabled` (`spec.md:19`); no `isCohorts*` helper exists in `src/utils/featureFlags.ts` today.
- Prior analysis (`technical-analysis.md:78`) lists `tabs.test.tsx`, `tabs.admin`, `tabs.auditor`, `tabs.customerConfiguration` as consumers; it omits `tabs.codeminions.test.tsx`, which reaches `getNavigationTabs` through the real `SettingsLayout`.
- `getNavigationTabs` / `buildAdministrationChildren`: `SettingsLayout.tsx:43`; tests `tabs.test.tsx`, `tabs.admin.test.tsx`, `tabs.auditor.test.tsx`, `tabs.customerConfiguration.test.tsx` (direct import) and `tabs.codeminions.test.tsx` (via `SettingsLayout`). Searched: `getNavigationTabs` across `src`.
