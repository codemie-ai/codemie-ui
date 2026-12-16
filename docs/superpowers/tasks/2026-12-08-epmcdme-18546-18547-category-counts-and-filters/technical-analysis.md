# Technical Research

**Task**: categories admin usage-count hosted-applications workflows assistantsStore (EPMCDME-18546, EPMCDME-18547; parent EPMCDME-17254; MR !2408)
**Generated**: 2026-12-08
**Research path**: filesystem

---

## 1. Original Context

Parent story: EPMCDME-17254 'One category usage count across assistants, workflows and hosted apps on the categories admin page'.
Frontend subtask already in review: EPMCDME-18040, MR codemie-ui !2408.
New QA sub-bugs to fix in the SAME MR: EPMCDME-18546 and EPMCDME-18547.

Branch rules (hard): work on the current branch; no new branch/MR; commit subjects start with the sub-bug key; keep existing commits; local files .codemie/codemie-cli.config.json and docs/superpowers/tasks/2026-12-07-epmcdme-17960/ are NOT part of this work.
Test runs: run the frontend tests on the host (npm).

1) EPMCDME-18546 — The workflow and hosted-app counts do not open a list when clicked
Decision D5 of the story ('workflow and hosted-app counts are plain numbers') is reversed by QA: every usage count on the categories admin page must be clickable, like the assistant counts.
- src/pages/settings/administration/CategoriesManagementPage.tsx: project/marketplace workflow counts and project/marketplace hosted-app counts are rendered with PLAIN_COUNT_CLASSES and have no onClick. The assistant counts use handleProjectClick / handleMarketplaceClick (setFilters(`${FILTER_ENTITY.ASSISTANTS}.<scope>`, { categories: [id] }) + router.push).
- Make the four workflow / hosted-app counts open the matching list pre-filtered by that category:
  - workflows: the project and marketplace scopes of the workflows list, via the FILTER_ENTITY.WORKFLOWS.<scope> filters that WorkflowsFilters.tsx already reads (categories key);
  - hosted apps: the project and marketplace (catalog) views of hosted applications, via the URL category filter (?category=<id>) that hostedCollections.ts (HOSTED_FILTERS.category) and HostedCatalogFilters.tsx already read; the project count also needs is_global=false (see the API contract below).
- Reuse one click helper for all six counts instead of copying the handlers; keep the same look and focus/keyboard behaviour as the assistant count buttons. A count of 0 behaves the same way as for assistants.
- Check that the list opened shows the same items the count counts (scope project vs marketplace, deleted hosted apps excluded). If a list cannot show them (missing route, filter or API support), stop and report it with needs_input instead of faking it.

2) EPMCDME-18547 — After deleting, the category stays as a filter
Steps: delete an unused category on the categories admin page, open Assistants (or Workflows / Hosted apps): the deleted category is still offered as a filter until the app is reloaded.
Cause found in code:
- The filters on Assistants (AssistantFilters.tsx), Workflows (WorkflowsFilters.tsx) and Hosted apps (useHostedCategories.tsx -> HostedCatalogFilters.tsx) all read assistantsStore.assistantCategories, loaded once in src/hooks/appLevel/useInitialDataFetch.tsx.
- categoriesStore.deleteCategory (src/store/categories.ts) only removes the item from categoriesStore.categories; createCategory / updateCategory do not touch assistantsStore either. useHostedCategories also caches its request in a module-level variable.
Fix:
- After a successful create, update or delete in categoriesStore, bring assistantsStore.assistantCategories in line (update it in place or re-fetch it), so every filter shows the current list without a reload. Make sure the hosted-apps shared request does not keep serving the old list.
- A deleted category that is still saved as a selected filter value (setFilters / catalog search) must not stay applied: drop unknown category ids from the saved filters.
- Cover create, rename and delete.

Tests: add or extend tests next to the existing ones (CategoriesManagementPage.integration.test.tsx, store tests, WorkflowsFilters.test.tsx, hosted filter tests) for every behaviour above. Run lint, type-check and the affected tests.
Update the MR !2408 description: add the two sub-bugs, what changed and how it was verified.
Backend API contract for EPMCDME-18546 (done and pushed in MR !5009, branch EPMCDME-17254, NOT merged to main yet). This MR must not be merged before MR !5009.
- Project hosted apps for a category: GET /v1/hosted-applications?scope=project&is_global=false&category=<id>. A bare scope=project is wider than the count (it also returns published/marketplace apps); is_global=false is required. Only `is_global` present (true/false) filters; absent = old behaviour.
Current frontend: the hosted 'project' collection (src/pages/applications/hosted/hostedCollections.ts, HOSTED_COLLECTIONS.project) sends scope=project only, and filters come from the URL (?category=<id>, HOSTED_FILTERS). So the project hosted-app count needs a way to add is_global=false. Pick the smallest option (for example a URL filter that maps to is_global=false, accepted by the project collection) and decide whether the normal project tab should also drop marketplace apps; that second part changes what users see, so return needs_input for it instead of deciding alone.
- Marketplace hosted apps for a category: GET /v1/hosted-applications?scope=marketplace&category=<id>.
- Workflows: marketplace list = scope=marketplace; project list = no scope; the category goes in the JSON filters param ({'categories':['<id>']}).
- Legacy autonomous workflows are counted but not listed, so a workflow list may be shorter than its count; do not treat that as an error.
- A deleted category gives 422 INVALID_FILTER on a hosted list (treat it as 'category no longer exists') and an empty 200 on a workflow list.

Research hints: also cover how the hosted-apps pages/routes (project tab, marketplace/catalog tab) read URL filters and call the API (is there already any is_global param in the API client/types?), how Workflows list reads FILTER_ENTITY.WORKFLOWS.<scope> filters, how assistantsStore.assistantCategories is loaded/consumed, how saved filters (setFilters / catalog search) are persisted and where unknown category ids would need to be dropped, the existing tests next to these files, and the existing EPMCDME-18040 commits on the branch (git log) for the count button/handler code.

---

## 2. Codebase Findings

Stack: React + TypeScript, Vite, Valtio stores, react-router (wrapped by `useVueRouter`), Vitest (`unit` and `integration` projects), ESLint, `tsc --noEmit` (`npm run typecheck`, `npm run lint`, `npm run test`). Guides in `.ai-run/guides/` (not read in depth; AGENTS.md routes state, forms, testing).

### Existing Implementations

**Purpose A: a category usage count opens the list it counts**
- Assistant counts (the pattern to match): `CategoriesManagementPage.tsx:158-174` `handleProjectClick` / `handleMarketplaceClick` call `setFilters('assistants.<scope>', {categories:[id]})` then `router.push({name:'assistants-project'|'assistants-marketplace'})`. Scope keys: `visible_to_user` (project) and `marketplace`. Buttons at `:198-215` use `ASSISTANT_BUTTON_CLASSES` (`:46`), plain `<button>` with tooltip attrs, no `disabled`, so a 0 count is still clickable (the whole cell shows "-" only when all six are 0, `:189`).
- Workflow/hosted counts: `:217-252` are `<span class=PLAIN_COUNT_CLASSES>` (`:48`) with the tooltip texts `Project|Marketplace workflows|hosted apps`; no handler. Counts come from `utils/categoryUsage.ts:35-57` (`getCategoryUsage`, fields `projectWorkflowCount`, `marketplaceWorkflowCount`, `projectHostedAppCount`, `marketplaceHostedAppCount` in `types/entity/category.ts`).
- Existing test that encodes D5 and will contradict the new behaviour: `__tests__/CategoriesManagementPage.integration.test.tsx:143-171` ("renders workflow and hosted-app counts as plain numbers that open nothing"; asserts `closest('button')` null, `push` not called, exactly 2 buttons in the usage cell). The AC1 test at `:86` finds counts through `[data-tooltip-content=...]` (`tooltipTargets`), the assistant click test at `:126-141` asserts `push` called with `{name:'assistants-project'}` (name only, no query).
- Another drill-down precedent: `components/MCPResourceCounters.tsx:36-40,72` builds links with `FILTERS_ONLY_PARAM` (`utils/filters.ts:110`, "list opens with URL filters only; they replace the saved ones") for `assistants-project`, `skills-project`, `workflows-all`. The assistant-category handlers do not use it.
- Workflows list routes (`router.tsx:476-500`): `workflows-all` (scope `all`), `workflows-my` (scope `my`), `workflows-marketplace` (scope `marketplace`), plus favorites/templates. API call `store/workflows.ts:177-204`: `v1/workflows?filter_by_user=<scope==='my'>&page&per_page&filters=<JSON of workflowsFilters>`; `&scope=marketplace` only for the marketplace scope. So "no scope" = both `all` (filter_by_user=false) and `my` (filter_by_user=true); `all` is the one that is not user-filtered. Saved filters read at `WorkflowsFilters.tsx:83,93,144` with key `workflows.<scope>` and `WORKFLOWS_FILTER_KEYS` (`utils/filters.ts:90`, includes `categories` as a multiple key). `WorkflowsListPage.tsx:41-45` clears store filters on scope change; `WorkflowsFilters.tsx:209-225` re-seeds the store from `getFilters` (URL first, then localStorage). Apply writes `setFilters('workflows.<scope>', ...)` at `:390`.
- Hosted tabs: routes `/apps/project`, `/apps/marketplace` (`router.tsx:550-551`; ids `HOSTED_APPLICATIONS_PROJECT`/`_MARKETPLACE`, `constants/routes.ts:50-58`). `useHostedApplicationCatalog.ts:64-97` takes scope from the last path segment, reads URL via `readHostedCatalogSearch` (`hostedCollections.ts:180`), and calls `loadHostedCollection` (`:204`) which does `store.setFilters(hostedCatalogParams(...))` + `loadApplications()`. `store/hostedApplications.ts:445-453` sends `{...this.filters, cursor, limit}` as query params through `utils/api.ts:456-478` (`String(value)`, arrays repeated; a boolean `false` is sent as `'false'`).
- `HOSTED_COLLECTIONS.project` (`hostedCollections.ts:146-153`): `scope:'project'`, `filters = COMMON_FILTERS = ['project','created_by','category']` (`:133`). `HOSTED_FILTERS` registry (`:71-113`) is `Record<HostedFilterKey, HostedFilter>` with `read/params/write`. `CatalogFilters` (`store/hostedApplications.ts:178-192`) has no `is_global`. Grep of `is_global` found no hosted-apps hit (src, types, store, API client): not present anywhere in the hosted code.
- Hosted URL filters are URL-only (react-router `useSearchParams`); nothing is written to localStorage for hosted.

**Purpose B: the category filter lists the current categories**
- `assistantsStore.assistantCategories` (`store/assistants.ts:73,263`), written only by `getAssistantCategories` (`:618-625`, `GET v1/assistants/categories`, type `AssistantCategory {id,name,description}` at `types/entity/assistant.ts:81`). Written at: app start `hooks/appLevel/useInitialDataFetch.tsx:77` (only inside `if (isCoreOn)`), and re-fetched at: `AssistantFilters.tsx:333` (marketplace scope only), `WorkflowsFilters.tsx:178-184` (marketplace, `my`, `all`; not favorites/templates), `MarketplaceCategories.tsx:77` (assistant form), `useHostedCategories.tsx:28` (only when the store list is empty, `:54`).
- Readers of `assistantCategories`: `AssistantFilters.tsx:75,153`, `WorkflowsFilters.tsx:69,107`, `useHostedCategories.tsx:41` (-> `HostedCatalogFilters.tsx:73`), `CategorySelector.tsx:51`, `MarketplaceCategories.tsx:52`, `useRefineAIRecommendations.ts:49,153,173` (id->name lookup), `MarketplaceAssistantsFilters.tsx:55`.
- Admin store: `store/categories.ts` `categoriesStore` (separate list from `v1/assistants/categories/list`, paged, with counts). `createCategory` `:127-147` (`unshift`, `totalCount+1`), `updateCategory` `:149-171` (replace by index), `deleteCategory` `:173-190` (filter out, `totalCount-1`). None reference `assistantsStore`. Only non-test consumer of `categoriesStore`: `CategoriesManagementPage.tsx`. `assistants.ts` does not import `categories.ts` (no existing cycle either way).
- Hosted shared request: `useHostedCategories.tsx:25-38` module-level `request`; `resetHostedCategoriesRequest` is test-only (`:36`). The cached promise is consulted only when `assistantCategories` is empty (`:54`), so while the store list is non-empty a stale `request` is never read; when the list is empty a resolved `request` is returned without a new fetch.
- Skill categories are a separate store (`skillsStore.getSkillCategories`, `useInitialDataFetch.tsx:78`); not touched by the task.

**Purpose C: saved category filter values**
- Persistence: `utils/filters.ts` `setFilters` (`:220-234`) writes URL (`updateUrlWithFilters`) and localStorage key `<userId>_filters_<entity>.<scope>` via `utils/storage.ts` (`put/getObject/remove`). `getFilters` (`:130-175`) merges URL over storage, no validation of values.
- Assistants: `pages/assistants/hooks/useAssistantFilters.ts:64-70,111-115,125-133,164` reads `getFilters('assistants.<scope>', ASSISTANT_FILTER_KEYS)` (`categories` is a multiple key, `:53`); it already has a precedent of cleaning a stale saved key (MCP, `:107-118`: `getFilters` -> delete key -> `setFilters`). Workflows has the same precedent for `mcp_config_ids` (`WorkflowsFilters.tsx:227-239`, also re-runs `indexWorkflows`).
- Hosted: URL only, ids passed through ("the API rejects one it does not know", `hostedCollections.ts:86`). Existing error path: `loadApplications` catch sets `store.error = hostedErrorMessage(error)` (`:458-460`; `hostedErrorMessage` `:95-114` uses `parsedError.message`); no code-specific `INVALID_FILTER` handling in src. A test fakes it: `hosted-filter-defaults.integration.test.tsx:310-319` (`store.error = 'INVALID_FILTER: unknown category'`, URL `?category=gone`).

### Decisions Already in the Code
- Admin-to-list navigation hands the filter through localStorage plus `router.push({name})` with no query (`CategoriesManagementPage.tsx:158-174`), convention for assistants; MCP counters use a URL `filters_only` marker instead (`MCPResourceCounters.tsx:37`). Hosted lists accept filters only from the URL, nothing from storage.
- Hosted tabs declare which URL filters they accept (`HostedCollection.filters`, `hostedCollections.ts:119-130`) and drop everything else on read, on send and on Apply (`HostedCatalogFilters.tsx:189-192`); the convention is "add a `HostedFilterKey` + registry entry + list it in the collection".
- "Project" workflow count has no dedicated route: two routes send no API scope (`workflows-all`, `workflows-my`); alternative is `all` vs `my`; no recorded reason found (`store/workflows.ts:184-188`).
- Categories data lives in two stores with different endpoints/shapes: `categoriesStore.categories` (admin, with counts) and `assistantsStore.assistantCategories` (filters, no counts). Consumer-facing filters only read the second.
- Hosted category list state is "reload only when empty" (`useHostedCategories.tsx:54`); WorkflowsFilters re-fetches on each mount for 3 scopes; AssistantFilters re-fetches only for marketplace.
- Stores here are mutable Valtio proxies with `this` methods; stores import each other directly (`assistants.ts:51-54`).

### Task Statements Checked Against the Code
- "Workflow and hosted-app counts are rendered with PLAIN_COUNT_CLASSES, no onClick; assistants use handleProjectClick/handleMarketplaceClick": holds (`CategoriesManagementPage.tsx:46-48,158-174,217-252`).
- "WorkflowsFilters.tsx already reads FILTER_ENTITY.WORKFLOWS.<scope> categories key": holds (`:83,144`, key `workflows.<scope>`). Which route is the "project" one is not named in the task; the code has `all` and `my` (see Decisions).
- "URL category filter that hostedCollections.ts and HostedCatalogFilters.tsx already read": holds (`hostedCollections.ts:85-96`, `HostedCatalogFilters.tsx:66-72,141-148`); accepted by project and marketplace tabs (`:133,146-161`).
- "hosted 'project' collection sends scope=project only": holds (`:146-153,195`). Any `is_global` in API client/types: none found.
- "count of 0 behaves the same as for assistants": holds as described above (button stays clickable; "-" only when total is 0).
- "Filters on Assistants, Workflows and Hosted all read assistantsStore.assistantCategories, loaded once in useInitialDataFetch": partly contradicted. All three read it; but it is re-fetched at `AssistantFilters.tsx:333` (marketplace), `WorkflowsFilters.tsx:178-184` (marketplace/my/all) and `useHostedCategories.tsx:54` (when empty). The project assistants tab, hosted tabs with a non-empty list, `CategorySelector`, `MarketplaceCategories` and others do not re-fetch on mount.
- "deleteCategory only removes from categoriesStore.categories; create/update do not touch assistantsStore": holds (`categories.ts:127-190`).
- "useHostedCategories caches its request in a module-level variable": holds (`:25`); see Existing Implementations for when it is read.
- "Saved filter value (setFilters / catalog search) must not stay applied": setFilters-backed lists (assistants, workflows) persist ids in localStorage and nothing validates them; hosted catalog search is URL-only, not saved. Holds for the first two, not applicable to storage for hosted.
- "Deleted category gives 422 INVALID_FILTER on hosted list; empty 200 on workflow list": unverified (backend MR !5009 not in this repo). Frontend side: hosted error is shown via `store.error` message; workflows `indexWorkflows` has no catch (`:190-203`, only `finally`), a non-2xx goes to the global api handler. What would settle it: MR !5009 or a recorded response.
- "Legacy autonomous workflows counted but not listed": unverified (backend). Frontend has no filter for it.
- "Project hosted count = scope=project & is_global=false; bare scope=project is wider": unverified (backend). Frontend: the project tab today sends bare `scope=project` with no way to add `is_global`.
- "Keep PLAIN_COUNT_CLASSES look / focus behaviour of assistant buttons": assistant buttons are native `<button>` (focusable, Enter/Space), hover class only, no `aria-label`/`type`; the tooltip text is `data-tooltip-content` only.

### Consumers of Changed Contracts
- `CatalogFilters` / `HostedFilterKey` / `HostedCatalogSearch` (would change if `is_global` is added): `hostedCollections.ts:41,71,133,146,176,180,190,200`; `store/hostedApplications.ts:445-449` spreads all filters into the request; `HostedCatalogFilters.tsx:118` (`Record<HostedFilterKey, FilterDefinition>`, every accepted key must have a bar definition, `:166`), `:189-192` (Apply deletes every registry key from the URL then writes only values from the bar), `:208` (`hasHostedFilters` decides "no filters"); `useHostedApplicationCatalog.ts:104` (`filtered` flag for the empty state), `:68-71,86-97` (`searchKey` drives reloads). Tests with exact-object assertions: `__tests__/hostedCollections.test.ts:41,63,73-83,103,117-131`; `hosted-filter-defaults.integration.test.tsx`.
- `HOSTED_COLLECTIONS.project.filters` also drives the project tab filter bar (`HostedCatalogFilters.tsx:65,166`).
- `assistantsStore.assistantCategories` writers/readers: see Purpose B. `useHostedCategories` test (`__tests__/useHostedCategories.test.tsx`) asserts one request for two probes and "no request when loaded"; `WorkflowsFilters.test.tsx:146-157` asserts `getAssistantCategories` is called for my/all.
- `categoriesStore.createCategory/updateCategory/deleteCategory` consumers: `CategoriesManagementPage.tsx:115,134,137` only; these calls sit in try/catch with toasts after the await.
- Saved filter keys `filters_assistants.<scope>` / `filters_workflows.<scope>` (per user id) are read by `useAssistantFilters`, `WorkflowsFilters`, `WorkflowsListPage` flow, `MCPResourceCounters` (via URL marker) and `utils/filters.ts` tests (`utils/__tests__/filters.test.ts`).

### Architecture and Layers Affected
- Page (`pages/settings/administration/CategoriesManagementPage.tsx`), stores (`store/categories.ts`, `store/assistants.ts`, `store/hostedApplications.ts` types), hosted collection registry (`pages/applications/hosted/hostedCollections.ts`, `HostedCatalogFilters.tsx`, `useHostedCategories.tsx`), filter persistence util (`utils/filters.ts`, `utils/storage.ts`), workflows filters (`WorkflowsFilters.tsx`), assistants filter hook (`useAssistantFilters.ts`), router names.

### Integration Points
- Backend: `GET v1/assistants/categories`, `.../categories/list`, `POST/PUT/DELETE v1/assistants/categories[/id]`, `GET v1/workflows`, `GET v1/hosted-applications` (`ROOT` in hostedApplications store). Backend MR !5009 (not merged) provides `is_global` and the category counts used by the page.
- Routes by name: `assistants-project`, `assistants-marketplace`, `workflows-all`, `workflows-my`, `workflows-marketplace`, `hosted-applications-project`, `hosted-applications-marketplace`. `useVueRouter.push({name, query})` resolves a route id to its path and builds `search` (`hooks/useVueRouter.tsx:125-179`).

### Patterns and Conventions
- Valtio proxy stores with `this` methods and try/catch/finally setting `error` strings (`categories.ts`). Stale-key cleanup precedent for saved filters: MCP in `useAssistantFilters.ts:107-118` and `WorkflowsFilters.tsx:227-239`.
- Licence header on every file (`npm run license-headers:check`).
- Tests: Vitest + Testing Library; integration pages via `renderPage(route)` and `mockAPI(method, url, body, status)` from `@/test-utils/integration`; router mock `mockRouterState.push` from `@/hooks/__mocks__/useVueRouter`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (state-management, architecture, testing, quality-gates, git-workflow); only AGENTS.md was applied here; guides not read line by line. Quality gates must be run one at a time. Git ops only when asked.
- Prior task docs under `docs/superpowers/tasks/` (e.g. 2026-12-07-epmcdme-17960, excluded from this work).

### Architectural Decisions
- D5 of EPMCDME-17254 (plain numbers) is stated in the task as reversed; no ADR in the repo found for it.
- Comment-recorded: hosted collection registry "Each collection loads its own list (MOD-2)" (`useHostedApplicationCatalog.ts:89`); "Ids are sent as they are; the API rejects one it does not know" (`hostedCollections.ts:86`); filters-only drill-down marker (`filters.ts:106-110`).

### Derived Conventions
- See Patterns and Conventions.

---

## 4. Testing Landscape

### Existing Coverage
- `pages/settings/administration/__tests__/CategoriesManagementPage.integration.test.tsx` (usage column, delete gating, edit flow, load-failure alert; 18040 commits `3d76d1a69`, `acf918844`); `utils/__tests__/categoryUsage.test.ts`; `components/__tests__/CategoryModal.test.tsx`.
- `pages/workflows/components/__tests__/WorkflowsFilters.test.tsx` (heavily mocked: `valtio`, `@/store`, `@/store/workflows`, whole `@/utils/filters`; `getFilters` returns `mockGetFiltersReturn`; `setFilters` is `vi.fn`).
- `pages/applications/hosted/__tests__/hostedCollections.test.ts`, `useHostedCategories.test.tsx` (mocks `@/utils/api`, `resetHostedCategoriesRequest` in `beforeEach`), `hosted-filter-defaults.integration.test.tsx` (spies `assistantsStore.getAssistantCategories`, drives `/apps/<tab>?category=...`), `store/__tests__/hostedApplications.integration.test.ts`.
- `utils/__tests__/filters.test.ts`; `AssistantFilters*.test.tsx` under `AssistantFilters/__tests__/` (mock `getAssistantCategories`).

### Testing Framework and Patterns
- Vitest (`npm run test`, `test:unit`, `test:integration`), Testing Library, `mockAPI`, `renderPage`.

### Coverage Gaps
- No test file for `store/categories.ts` (no `store/__tests__/categories*`); no test that create/update/delete affects `assistantsStore`; no test of saved assistants/workflows filters with unknown category ids; no hosted-tab test for `is_global` (does not exist); no test for count click on workflow/hosted counts (existing test asserts the opposite).

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant.

### Configuration Files
- `package.json` scripts: `typecheck`, `lint`, `test`/`test:unit`/`test:integration`, `license-headers:check`; `vite.config.ts` `test.projects`.

### Feature Flags and Deployment Concerns
- Hosted apps behind `features:hostedApplications` (`store/hostedApplications.ts:388-399`; `ensureCapabilities` sets `view=false` when off; catalog loads only when `capabilities.view`, `useHostedApplicationCatalog.ts:88`). `useInitialDataFetch.tsx:76` loads categories only if `isCoreOn`.
- Deployment dependency: backend MR !5009 must merge before this MR (per task).

---

## 6. Risk Indicators

- Existing D5 test (`CategoriesManagementPage.integration.test.tsx:143-171`) asserts the behaviour being reversed; it must be replaced, not just extended.
- Two routes send no workflow API scope (`workflows-all` and `workflows-my`); the task says "project list = no scope" without naming one. See Existing Implementations / Decisions.
- Hosted project list needs `is_global=false`, absent from `CatalogFilters`/registry/tests. A new registry key touches the filter bar `Record<HostedFilterKey,...>` type, Apply (drops unlisted keys, so `is_global` would vanish from the URL on any Filters Apply), `hasHostedFilters` ("filtered" flag, empty states) and exact-object tests. Speculative: whether the normal project tab should drop marketplace apps changes visible results; the task requires `needs_input` for it.
- Speculative: assistants/workflows pass the filter through localStorage while the hosted tabs read only the URL, so the click helper must cover both mechanisms (or a shared "route + query + saved filter" shape).
- Task statement "loaded once" is partly contradicted: several screens re-fetch on mount, so the stale window differs per screen (project assistants tab and hosted tabs with a non-empty list are the ones that never re-fetch).
- Hosted shared `request` is only read when the store list is empty; Speculative: any approach that keeps the module variable resolved while the list becomes empty (delete of the last category) returns the old promise without a fetch.
- Saved filter ids exist in localStorage under per-scope/per-user keys (`assistants.visible_to_user|marketplace|all|favorites...`, `workflows.all|my|marketplace`); nothing enumerates them; hosted has none. Speculative: ids can only be dropped for the keys that are known or at read time against the loaded list; reading before categories load would see an empty list.
- Workflow API behaviour on deleted/legacy categories and `INVALID_FILTER` is unverifiable here (backend MR !5009 unmerged); hosted error shows only `store.error` text (no code mapping), `indexWorkflows` has no catch.
- Existing mocks in `WorkflowsFilters.test.tsx` replace all of `@/utils/filters` and valtio; new behaviour tests there must extend those mocks.
- Worktree has unrelated local changes (`.codemie/codemie-cli.config.json`, `docs/superpowers/tasks/2026-12-07-epmcdme-17960/`) to keep out of commits.

---

## 7. Summary for Complexity Assessment

The change spans the admin page (one shared click helper replacing two handlers plus four spans, a reversed existing test), two list destinations that use different filter transports (assistants/workflows: localStorage via `setFilters` plus a route name; hosted: URL query only), the hosted collection registry (`is_global` exists nowhere in the hosted code; the filter-bar type, Apply, `hasHostedFilters` and exact-match tests all depend on the registry), and the categories/assistants stores (two separate category lists, no link between them, no store test for categories). Roughly 8-12 source files and 6-8 test files are in play; no new dependencies, no config or env change.

Technical novelty is low: precedents exist for drill-down links, for stale saved filter cleanup (MCP in two places) and for hosted registry keys. The nontrivial parts are the hosted `is_global` plumbing (and the product question of what the normal project tab shows), the mapping of "project workflows" to `workflows-all` vs `workflows-my`, and where unknown saved category ids get dropped (storage is per user and per scope with no enumeration; hosted has no storage). Test posture: the page has an integration suite that needs updating; hosted registry and `useHostedCategories` have unit/integration coverage; `categoriesStore` has none; `WorkflowsFilters.test.tsx` mocks nearly everything.

Key risks: backend dependency (MR !5009 unmerged, behaviour unverifiable here), `needs_input` required for the project-tab behaviour, partly wrong "loaded once" premise in the task, and the module-level hosted request cache.

---

## 8. External References

None named by the task as a file or URL. Mentioned but not resolvable from this repository: backend MR !5009 (branch EPMCDME-17254), frontend MR !2408; their content is unverified here. Local sources read: git log of the branch (`acf918844`, `3d76d1a69` are the EPMCDME-18040 commits; `3d76d1a69` added the usage column, `categoryUsage.ts`, and the tests; `acf918844` added the load-failure alert and `loadError` in `categories.ts`).
