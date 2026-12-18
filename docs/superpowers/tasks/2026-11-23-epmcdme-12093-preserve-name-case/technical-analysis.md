# Technical Research

**Task**: datasource integration name lowercase case (EPMCDME-12093)
**Generated**: 2026-11-23
**Research path**: filesystem (UI repo + read-only `origin/main` of the backend repo `codemie`)

---

## 1. Original Context

EPMCDME-12093 — "Consistent case for Datasources/Integration names" (Improvement, Minor, component CodeMie UI). Reporter description: "We are observing that some Datasources/Integration names are force-lowercase after creation. E.g. user created "MY-DATASOURCE", but it will be saved as "my-datasource". This would be fine, but seems depending on selected Datasource/Integration type some names are not lowercased but remain as they were written by the user. While I am not sure if it affects anything apart of perfectionst feeelings (probably sorting, if case-sensitive?), proposal is to make all names consistent: either all force-lowercased, or all remain "as-entered"."
Agreed direction from Jira comments (confirmed by the reporter): Option 1 — preserve the user-entered capitalization everywhere (e.g. "my-DATAsource" is saved and displayed as "my-DATAsource"). Rejected fallback: forcing lowercase in the input with helper text.
User decision for this run: names of Datasources and Integrations are saved in the case the user typed.
User asks for this research specifically: (1) find every place where the case of a Datasource / Integration name changes (UI form handlers, stores, API request/response mapping, validation, list rendering/sorting/search) per datasource/integration type; (2) determine whether a UI-only fix is sufficient or the backend also lowercases / is case-sensitive (uniqueness, lookup, index names, etc.); (3) list which datasource and integration types are affected and which already preserve case; (4) list the existing tests that cover these forms/stores.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A — "a datasource name is saved in the case the user typed".
Name flow: `DataSourceForm.tsx:385-405` Input `name` (no case transform; `maxLength 50`, `minLength 4`, disabled when editing) -> `useEditPopupForm.ts:62-71` Yup (`required`, `INDEX_VALIDATION_REGEX_PATTERN` `/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/` at `src/constants/index.ts:33-36`, accepts upper case) -> `useCreateIndex.ts` per-type builders -> `dataSourceStore` -> `v1/...` POST/PUT. List/detail show `repo_name` verbatim (`DataSourcesPage.tsx:135,157`, `DataSourceName.tsx:36`, `DataSourceDetails.tsx:433`, `mapDetailsToFormValues.ts:44`).

Every place the UI changes the case of a datasource name (only these; found by grepping `toLowerCase|toLocaleLowerCase` over `src`):
- `useCreateIndex.ts:184` `createOrUpdateGitIndex`: `name: values.name.toLowerCase()`. Create AND edit; `request.name` is also the URL segment for edit (`updateApplicationIndex(projectName, request.name, ...)`, `:199-201`). Covers Git index types code / summary / chunk-summary (`repoIndexType`, `:182`).
- `useCreateIndex.ts:542` `createOrUpdateSvnIndex`: same, create and edit (`:553-557`).
- `useCreateIndex.ts:248` `createOrUpdateGitFaqIndex`: `name: request.name.toLowerCase()` on the **create** branch only; edit branch (`:219-237`) sends `values.name` unchanged.
- `store/dataSources.ts:225` `createApplicationGitIndex` and `:356` `createApplicationSvnIndex`: second `.toLowerCase()` on `index.name` (redundant with the hook for Git and SVN). Both are called only from `useCreateIndex.ts` (`:213`, `:562`).
- No other store method, mapper, validator, list column, sort or search lowercases the datasource name. The datasource list Name column is not `sortable` (`DataSourcesPage.tsx:135-140`: only Created/Updated are); Name filter is sent to the server (`DataSourceFilters.tsx:231`, `searchKey="name"`).

Per type (UI behaviour today):
- Lowercased: Git (code/summary/chunk-summary), SVN, Git FAQ (create only).
- Preserved: File (`createKBIndexFiles(values.name, ...)` `:273`), Google, Confluence, XWiki, Jira, Xray, Azure DevOps Wiki, Azure DevOps Work Item, SharePoint (all via `getBaseRequestFields` `:67-81` `name: values.name`), Provider datasources (`createOrUpdateProviderIndex` `:565-599`, same base fields). Provider edit goes by `index.id`; File edit sends `index!.repo_name`.

Purpose B — "an integration name (alias) is saved in the case the user typed".
- `SettingsForm.tsx:1066-1085` alias Input; Yup only `required` (`:440`); submit sends `alias: getValues('alias')` unchanged (`:903`); `userSettingsStore`/`projectSettingsStore` create/update pass values through. No lowercase of alias found anywhere in UI for any credential type.
- UI lowercases only things derived from alias or type, not the alias itself: auto-generated default alias `generateDefaultAlias` = `slugifyType(type)` + date (`utils/settings.ts:243-257`, used `SettingsForm.tsx:574`, only while `!editing && !aliasManuallyEdited`); webhook `webhook_id` slug derived from the alias via `slugifyType` (lowercases, `SettingsForm.tsx:580-585`, webhook type only, create only, overridable by the user); `credential_type` lowercased for grouping/matching (`store/settings.ts:36`, `userSettings.ts:175`, `integrations.ts:129`, `IntegrationsList.tsx:314`) — not the name.
- Alias comparisons are case-sensitive and exact: `userSettings.ts:94`, `projectSettings.ts:67` (`setting.alias === alias`), `integrations.ts:130` (`matchesSavedRow`, trims only). Alias is shown verbatim: `IntegrationsList.tsx:98,310`, `IntegrationSelectDropdown.tsx:64`.
- Other consumers of datasource name (all verbatim): `ContextSelector.tsx:190` (search at `:158` is case-insensitive), `useGuardrailAssignmentOptions.tsx:38`, `useResourceOptions.ts:67-68`, `dataSourceUtils.ts:140-272`, `DataSourceDeleteModal.tsx:60`.

Other touched code: none beyond the files named above.

### Decisions Already in the Code

- Name lowercasing for Git/SVN/Git FAQ exists since the initial commit (`14f960741`, Git) and SVN support (`91dd4e957`, EPMCDME-12261); no comment, ADR or guide records a reason ("none found"). Alternative: no transform (what every other type does).
- Backend name rule (`origin/main:src/codemie/core/models.py:82,125-127`, `rest_api/models/index.py:1457`): `^[a-zA-Z0-9][\w-]*$`, 4-50 chars — upper case accepted for all types; UI regex is stricter (no `\w` extras beyond `_`) but also accepts upper case.
- Convention: forms are react-hook-form + Yup, store methods do API calls (`.ai-run/guides/architecture/architecture.md`); the hook `useCreateIndex.ts` builds per-type payloads, stores forward them.
- Edit mode disables the name field (`DataSourceForm.tsx:393`), so name never changes after creation in the UI.

### Task Statements Checked Against the Code

- "some names are force-lowercase, depending on type": holds for datasources (Git, SVN, Git FAQ create; list above); for integrations not found — alias is never lowercased by the UI (see Purpose B) and no backend lowercasing of alias was found (below).
- "probably sorting, if case-sensitive?": datasource list Name is not UI-sortable (`DataSourcesPage.tsx:135`); backend `get_aice_datasources` orders by `repo_name` (`origin/main:service/index/index_service.py:254`, binary/collation order); Name filter is `ilike` (case-insensitive) (`service/filter/compose_filter_functions.py:54`, `filter_services.py:26`). Integration list sorting: backend service not inspected beyond alias search (`ILIKE`, `scheduler_settings_service.py:499`).
- "preserve case everywhere / saved and displayed as-typed": the UI display path already shows server value verbatim. Whether the backend preserves is checked next.
- Backend does not lowercase names: holds. `repo_name` is stored as sent (`rest_api/models/index.py:296`, `GitRepo/SVNRepo.name` in `core/models.py:125`); no `.lower()` on `repo_name`/`alias` in `rest_api`, `service/index`, `service/settings` (grep on `origin/main`).
- Rejected fallback (force lowercase in input with helper text): not present in code today.

### Consumers of Changed Contracts

Contract changed: the `name` sent in Git, SVN, Git FAQ create requests and in Git/SVN edit URLs/bodies (was lowercase, becomes as-typed). Backend consumers on `origin/main`:
- Uniqueness: `_index_unique_check` -> `IndexInfo.filter_by_project_and_repo` uses SQL `==` on `repo_name` — **case-sensitive** (`routers/index/_common.py:87-92`, `models/index.py:1217-1240,1385-1390`). "MY-DS" and "my-ds" in one project both pass.
- Elasticsearch/storage identity lowercases: `sanitize_es_index_name` (`core/models.py:555-562`) is used by `IndexInfo.get_index_identifier` (`models/index.py:1264-1280`) for KB and code indexes, and by `GitRepo/SVNRepo.identifier_from_fields` (`core/models.py:273-330`, used as the row `id`). Two names differing only in case in one project resolve to the **same ES index** (and, for Git/SVN, the same repo row id) though the uniqueness check accepts both. This was not reachable from the UI for Git/SVN before (forced lowercase).
- Lookups by name for edit/reindex/delete/resume are exact: `filter_by_project_and_repo(...)[0]` (`code_repositories.py:249,281,341`), `repo.name == repo_name` (`_repository_support.py:154,203`). The UI sends `request.name` (lowercased today) as the path segment: an existing Git/SVN row created through the API with upper case would not be found by the UI edit today.
- Local clone dirs use the name as-is: `get_repo_local_file_path` -> `REPOS_LOCAL_DIR/<app>/<name>` (`core/models.py` ~`:300`, `:335`), `cleanup_local_repo` (`datasource/loader/git_faq_loader.py:200`).
- Scheduler alias derived from name: `DATASOURCE_SCHEDULE_ALIAS_PREFIX + resource_name` (`scheduler_settings_service.py:223,263`), verbatim.
- Integrations: alias uniqueness `check_alias_unique` filters `alias.keyword` — **case-sensitive exact** (`models/settings.py:36,339-356`); `settings.py:329` `s.alias == integration_alias`. No lowercasing.
- UI consumers listed in Existing Implementations all read the server value and do not assume lowercase.

### Architecture and Layers Affected

Presentation (`pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts`, `DataSourceForm.tsx`), State/Store (`store/dataSources.ts`), validation (`useEditPopupForm.ts`, `constants/index.ts`). Integrations: `pages/integrations/components/SettingsForm`, `utils/settings.ts`, stores `userSettings.ts`/`projectSettings.ts`. Backend (read-only reference): `rest_api/routers/index/*`, `rest_api/models/index.py`, `core/models.py`, `models/settings.py`.

### Integration Points

UI -> `v1/application/{project}/index[/svn][/{name}]`, `v1/index/{type}` (KB types), `v1/index/provider/...`, `v1/settings/user|project`. Backend ES index naming and Postgres equality checks as above.

### Patterns and Conventions

Per-type builders spread `getBaseRequestFields` (`useCreateIndex.ts:67`); Git/SVN builders hand-roll their request and are the only ones that transform name. Valtio stores forward payloads.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/architecture/architecture.md` (layers, Component -> Store -> API). No guide covers name/alias case handling (grep of `.ai-run/guides` and `docs` for lowercase+name/alias: only unrelated task docs).

### Architectural Decisions
None found for lowercasing datasource names.

### Derived Conventions
Names are passed through unchanged except the three Git-family builders; AGENTS.md: write/run tests only when explicitly asked.

---

## 4. Testing Landscape

### Existing Coverage
- No test asserts name lowercasing or case preservation: grep for `toLowerCase|lowercase` in dataSources/integrations tests found nothing relevant; `createApplicationGitIndex`, `createApplicationSvnIndex`, `createKBIndexGitFaq` and `createOrUpdateGitIndex/SvnIndex/GitFaqIndex` have no tests.
- Datasource: `store/__tests__/dataSources.test.ts` (store methods; names all lowercase `my-ds`, covers `updateKBIndexFiles` etc., Jira fields, statuses); `pages/dataSources/components/DataSourceForm/hooks/__tests__/useCreateIndex.xwiki.test.ts` (only hook test; xwiki, name `my-xwiki-source`); `useEditPopupForm.test.ts`, `.validation.test.ts`, `.clone.test.ts` (schema); `useEditPopup.test.ts`; `DataSourceForm.clone.integration.test.tsx` (provider clone); `pages/dataSources/__tests__/DataSourceCreatePage.integration.test.tsx` (types "My Google Source" into Name, Google type); `DataSourceCreatePage.clone.test.tsx`, `DataSourcesPagination.integration.test.tsx`, `utils/__tests__/compareFormData.test.ts`, `components/__tests__/DataSourceName.test.tsx`, `DataSourceFilters.test.tsx`, `DataSourceDetails.test.tsx`, `IndexProviderForm.test.tsx`.
- Integration: `pages/integrations/__tests__/NewIntegrationPage.integration.test.tsx` (alias asserted `expect.any(String)`, `my-plugin`), `IntegrationsList.integration.test.tsx`, `IntegrationsPage.integration.test.tsx`; `SettingsForm/__tests__/SettingsForm.autoFill.test.tsx` (default alias) and sibling `SettingsForm.*.test.tsx`; `utils/__tests__/settings.test.ts` (`slugifyType`/`generateDefaultAlias`); `store/__tests__/integrations.test.ts`, `userSettings.test.ts`; `EditSettingPageBase.test.tsx`.

### Testing Framework and Patterns
Vitest + Testing Library, projects `unit`/`integration` (`vite.config.ts` `test.projects`); stores tested with mocked `api`; hooks with `renderHook` (see the xwiki hook test as the template for mixed-case Git/SVN/Git FAQ assertions).

### Coverage Gaps
Git, SVN and Git FAQ create/edit request-name behaviour; mixed-case input on any type; integration alias with upper case.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found.

### Configuration Files
None relevant to name case (backend `COST_CENTER_NAME_PATTERN` is a different entity).

### Feature Flags and Deployment Concerns
None found. No migration artefacts in this repo; stored data is on the backend.

---

## 6. Risk Indicators

- Backend uniqueness is case-sensitive while ES/repo-id identity is lowercased (`sanitize_es_index_name`): as-typed names make "Foo-Repo" and "foo-repo" in one project pass `_index_unique_check` yet map to one ES index / one `GitRepo` id. A UI-only change exposes this for Git/SVN/Git FAQ; the other types already expose it (see Consumers).
- Speculative: removing the `.toLowerCase()` calls is a UI-only change for datasource names (backend already stores/looks up as sent); whether the collision above needs a backend change is a scope decision for the spec.
- Existing Git/SVN rows are all lowercase (UI forced it); API-created mixed-case Git/SVN rows cannot be edited from the UI today because the edit URL is lowercased (`useCreateIndex.ts:184,199-201,542,553-557`).
- Two redundant lowercase sites per Git/SVN create (hook and store, `dataSources.ts:225,356`); missing either leaves lowercase behaviour in place.
- Git FAQ lowercases create only (`:248`), edit does not: inconsistent today.
- No integration-alias lowercasing found in UI or backend; the reported integration inconsistency may be the generated default alias / webhook slug (`utils/settings.ts:243-257`) or unverified at runtime (not reproducible from code reading).
- Zero test coverage on the affected builders and stores.
- Cross-repo: backend read from `origin/main` only (local tree stale, 41 commits behind); contract could differ from deployed versions.

---

## 7. Summary for Complexity Assessment

The UI changes case for datasource names in exactly five places: `useCreateIndex.ts` (Git `:184`, SVN `:542`, Git FAQ create `:248`) and `store/dataSources.ts` (`:225`, `:356`). Affected datasource types: Git (code/summary/chunk-summary), SVN, Git FAQ (create only). File, Google, Confluence, XWiki, Jira, Xray, Azure DevOps Wiki/Work Item, SharePoint and Provider datasources already send and display the name as typed. For integrations, no lowercasing of the alias exists in the UI forms, stores or lists, nor in the backend; only derived values (default alias, webhook id) and credential types are lowercased.

The backend stores `repo_name`/`alias` as sent, validates with a regex that accepts upper case, and does case-sensitive exact lookup and uniqueness checks. However, ES index names and Git/SVN repo ids are built through `sanitize_es_index_name` (lowercase), so names differing only by case in one project collide at the storage-identity level while passing the uniqueness check. That is the one backend-side fact relevant to a UI-only fix.

Test posture: no tests cover the Git/SVN/Git FAQ builders or the store create methods, and none assert case; the xwiki hook test and `dataSources.test.ts` are the nearest templates. Surface is small (2 files, ~5 lines) with no new dependencies; main uncertainty is the cross-repo collision scope and the unreproduced integration report.

---

## 8. External References

None named by the task. (The neighbouring backend repo was read read-only from `origin/main` as the task permitted; the guides under `.ai-run/guides/` were consulted: architecture read, others grepped for name/case rules with no hits.)
