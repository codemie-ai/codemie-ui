# Technical Research

**Task**: categories skills admin-usage filters (EPMCDME-19225, sub-task of EPMCDME-17254)
**Generated**: 2026-12-17
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-19225 (sub-task of EPMCDME-17254), repository codemie-ui, branch EPMCDME-17254_skills-platform-categories.

# EPMCDME-17254, UI: skill counters on the categories page and platform categories in Skills

Counters for assistants, workflows and hosted apps are already on the page (merged in !2408). This run adds skills.

## Acceptance criteria (from the ticket)
- AC-19, UI part: the category picker for a skill offers the platform categories.
- AC-22: the Usage column on the categories admin page shows marketplace and project skill counters. Their labels and tooltips say what is counted.
- AC-23 (negative), UI part: a category used only by skills shows as used, and Delete is unavailable.
- AC-24: the Skills list offers a category filter built from the platform categories.
- AC-25: the project skill count opens the project Skills list, and the marketplace skill count opens the Skills marketplace, each with only the category filter applied.

## Design comment (Ihor Nasukho, 2026-12-17)
"I'd suggest arranging the counters in a 3×2 grid to keep the rows more compact. That should work nicely with Skills as well, without increasing the row height." The mockup attached has three columns (assistants, workflows, hosted apps) and two rows. Today the page has three rows of two.

## Decision by the team (2026-12-17)
Private skills follow the same logic as assistants, workflows and apps: the backend counts them as project skills and they block a delete. The UI needs no special case.

## API contract shared with the backend run (change only together with backend run; not on main yet, mock in tests)
- Category responses gain `marketplaceSkillCount` and `projectSkillCount`.
- `GET /v1/skills/categories` keeps its path and its `[{value, label}]` shape. `value` is the platform category id, `label` is its name.
- Skill requests, responses and the `categories` filter carry a list of platform category ids. The limit stays at 3 per skill.

## What the code looks like on main
- `src/pages/settings/administration/CategoriesManagementPage.tsx`: `UsageEntity`, `USAGE_DESTINATIONS`, the `assignments` column, and the Delete tooltip, which names assistants, workflows and hosted apps.
- `src/pages/settings/administration/utils/categoryUsage.ts` and `src/types/entity/category.ts`: the counts. `available` needs every count to be present, so with skills added, an older backend makes the column show "Usage unavailable" and disables Delete. Merge the backend first.
- `src/constants/routes.ts` has `SKILLS_ALL` but no constant for the marketplace. Route ids in `src/router.tsx` are `skills-project` and `skills-marketplace`.
- Saved filter keys: `FILTER_ENTITY.SKILLS` + `.` + `SKILL_INDEX_SCOPES.PROJECT` or `.MARKETPLACE`.
- `src/pages/skills/components/SkillsFilters.tsx` already has a Categories filter, filled from `skillsStore.getSkillCategories()`.
- `SkillDetails.tsx` shows the categories of a skill. Users must see the category name there, not an id such as a UUID. `SkillCategoryBadge` is defined but nothing imports it.
- Skills filters saved in the browser may hold old values such as `code_review`. `src/utils/categoryFilters.ts` (`keepConfirmedCategoryIds`) already removes dead ids for assistants, workflows and hosted apps; Skills does not use it yet.
- Other places with skill categories: `SkillCategories.tsx`, `SkillCategorySelector.tsx`, `SkillDetails.tsx`, `SkillForm.tsx`, `PublishToMarketplaceModal.tsx`, `useSkillForm.tsx`, `useRefineSkillRecommendations.ts`, `skillValidation.ts`, `src/store/skills.ts`.
- Icons: skills use `src/assets/icons/lightning.svg`. There is `marketplace-assistant.svg`, `marketplace-workflow.svg`, `marketplace-applications.svg`, but no marketplace icon for skills.

## Proposed, not confirmed (to confirm at spec gate)
- Grid of 4 columns by 2 rows: marketplace on top, project below; columns are assistants, workflows, hosted apps, skills.
- Until a marketplace skill icon is provided, use `lightning.svg` for both counters and tell them apart by tooltip and accessible label.

## Out of scope
- Who may manage categories. Any backend change.

## Checks
- Tests for each criterion, including a category used only by skills, and both links with another filter already saved.
- `npx tsc --noEmit -p .`, lint, and vitest on `src/pages/settings/administration`, `src/pages/skills`, `src/components/Filters`, `src/store`, `src/utils`.
- Check the grid in the browser at a narrow width, with three-digit counts.

## Rules
- Do not read `.env` files or print their values. Work only in this worktree.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: an admin sees how many assistants/workflows/hosted apps use a category, per scope**
- `src/types/entity/category.ts:16-29` - `Category` with six optional counts `project|marketplace` x `Assistant|Workflow|HostedApp` + `Count`. No skill fields.
- `src/pages/settings/administration/utils/categoryUsage.ts:18-57` - `getCategoryUsage`: `counts` (missing -> 0), `total` = sum of `Object.values(counts)`, `available` = every one of the six is `typeof number`. Consumers: `CategoriesManagementPage.tsx:169,287,357`, `CategoryModal.tsx:127`.
- `CategoriesManagementPage.tsx:66-142` - `UsageEntity = 'assistants'|'workflows'|'hosted'`, `UsageCount` (button with `onClick`, else plain `role="img"` span). Label rule: tooltip text via `data-tooltip-content`; aria-label `Open ${count} ${tooltip.toLowerCase()} in ${categoryName}` (plain: without "Open").
- `CategoriesManagementPage.tsx:286-355` - `assignments` cell: `usage.available` false -> "Usage unavailable"; `total === 0` -> "-"; else `flex flex-col gap-2` of three `flex gap-2 items-center` rows, each row = project (left), marketplace (right). Icons: project `assistant-alt|workflow|applications.svg`, marketplace `marketplace-assistant|workflow|applications.svg`. Column width `w-[30%]` (`:162`). Hosted counts are buttons only when `canViewHosted` (`:183-184`: flag `HOSTED_APPLICATIONS` and `hostedCapabilities.view`), else plain values. Assistant and workflow counts have no such gate. No gate found on skills routes in `router.tsx:262-298`.
- `CategoriesManagementPage.tsx:168-171,356-366` - Delete allowed only when `!loadFailed && available && total === 0`; tooltip in-use text names "assistants, workflows or hosted apps" (`:364`); unavailable text `Cannot delete category: usage data unavailable`.
- `components/CategoryModal.tsx:127-131` - edit modal warns when `total > 0` with copy "...in use by assistants, workflows or hosted apps. Changes may affect them."
- Skill counts today: none found (grepped `SkillCount`, `projectSkill` in `src`, `mock-server`).

**Purpose B: from a count, open the list filtered to the category (and nothing else)**
- `CategoriesManagementPage.tsx:77-103` - `USAGE_DESTINATIONS[entity][scope]` = `{route, filterKey?, query?}`. assistants: `ASSISTANTS_PROJECT` / key `assistants.visible_to_user`, `ASSISTANTS_MARKETPLACE` / `assistants.marketplace`; workflows: `WORKFLOWS_ALL` / `workflows.all`, `WORKFLOWS_MARKETPLACE` / `workflows.marketplace`; hosted: route + URL `query` only (`is_global:'false'` for project), no filterKey.
- `CategoriesManagementPage.tsx:267-278` - `openUsageList`: `setFilters(filterKey, {categories:[id]})` then `router.push({name:route})`; hosted pushes `{name, query:{...query, category}}`.
- `utils/filters.ts:220-234` - `setFilters` writes URL (`updateUrlWithFilters` replaces the current query, keeping only `tab`) and `storage.put` of the WHOLE object: any previously saved filters for that key are overwritten, so "only the category filter" holds by construction. `getFilters` (`:130-175`) reads URL over storage, per `FilterKeys`.
- Skills side of the same: `SkillsListPage.tsx:44-48` `SCOPE_BY_TAB` (project->`project`, marketplace->`marketplace`, favorites->`favorites`); `useSkillsFilters.ts:45` key `${FILTER_ENTITY.SKILLS}.${scope}`; `:31-35` `SKILLS_FILTER_KEYS.multiple` already includes `categories`; `constants/skills.ts:16-21` `SKILL_INDEX_SCOPES`.
- Route names: `router.tsx:269,274` ids `skills-project`, `skills-marketplace`; `router.tsx:264` id `skills` (= `SKILLS_ALL = 'skills'`, `routes.ts:83`, renders the Project tab). No constant for the other two; literals `'skills-project'` already used at `MCPResourceCounters.tsx:66`, `ProjectResourceCounters.tsx:87`, `SkillsNavigation.tsx:47` (and `'skills-marketplace'` at `:54`). Page titles `pageTitles.ts:46-47`.
- Alternative precedent: `MCPResourceCounters.tsx:36-40` uses URL link with `FILTERS_ONLY_PARAM` (`utils/filters.ts:110-120`) to replace saved filters; the category handlers do not use it.
- Tests that pin the mechanism: `CategoriesManagementPage.integration.test.tsx:158-190` (`it.each` of six routes, `mockRouterState.push` toHaveBeenLastCalledWith), `:192-205` (saves `workflows.all` / `workflows.marketplace` filters), `categoryDrilldownRequests.integration.test.tsx:83-126` (saved `{categories:[c1]}` -> request `filters` JSON; scope param).

**Purpose C: a user picks platform categories on a skill, sees their names**
- Source list: `store/skills.ts:391-412` `getSkillCategories` GETs `v1/skills/categories`, `extractArrayFromResponse(result, ['data','categories','items'])`, caches into `skillsStore.skillCategories` (`:55,117`), on error logs and returns `[]` (no loaded flag, no throw). Type `SkillCategoryDefinition {value,label}` (`types/entity/skill.ts:36-39`). Loaded at startup only when `isCoreAvailable` (`useInitialDataFetch.tsx:51,79-81`) and again on mount by each consumer below.
- Pickers (both read `skillsStore.skillCategories` -> options `{label,value}`; cap `MAX_SKILL_CATEGORIES = 3`, `constants/skills.ts:35`): `SkillCategories.tsx:45-64` (skill form; error text "maximum 3"), `SkillCategorySelector.tsx:54-95` (publish modal; blocks > 3 silently).
- Validation: `skillValidation.ts:64-67` `Yup.array().of(Yup.string().defined()).max(3)`; no check that a value is a known category. `PublishToMarketplaceModal.tsx:51-53` requires >= 1 category.
- Types: `Skill.categories: string[]` (`skill.ts:74`), `SkillCreateRequest/UpdateRequest.categories` (`:104,119`), `SkillAIRefineFields/SkillAIGeneratedFields.categories` (`:146,160`), `SkillsFilters.categories?: string[]` (`:174`), `types/entity/favorites.ts:50,68` `categories` string arrays.
- Writes: `useSkillForm.tsx:41,70,81,177,196` (form default `[]`, passes `data.categories`); `SkillForm.tsx:186-211,306-312`; `store/skills.ts:523-549` `publishToMarketplace` posts `{categories}` and copies the selected values into local `skills[]`/`selectedSkill`; `CreateSkillPopup.tsx:83,106,140` defaults `[]`.
- AI paths: `useRefineSkillRecommendations.ts:63-70,105-106` and `SkillForm.tsx:186-196` set `field.recommended` / `fields.categories` directly into the form value, no mapping.
- Display: `SkillDetails.tsx:159-168` maps `skill.categories` straight to `SidebarTags` `value` (the string shown to the user; renders whatever is stored). `SidebarTags.tsx:27,86` renders `item.value`. `components/SkillCategoryBadge.tsx` takes `category: string`, has no importer (grep). `SkillCard` shows no categories (no match).
- Platform category list for other entities: `assistantsStore.assistantCategories` (`AssistantCategory {id,name,description}`, `types/entity/assistant.ts:82-86`), fetched from `v1/assistants/categories` with `assistantCategoriesLoaded` (`store/assistants.ts:73-75,626-640`; stale-response guard `:236-239`). Admin create/update/delete refreshes ONLY this store (`store/categories.ts:41-47,160,186,208`); `skillsStore.skillCategories` is not refreshed there.

**Purpose D: the Skills list filters by category and drops dead saved ids**
- `SkillsFilters.tsx:101-112` options from `skillsStore.getSkillCategories()` (`{label:category.label, value:category.value}`); definition `:154-163` (Multiselect, `maxSelectedLabels:3`); marketplace scope shows only Created by + Categories (`:199-203`); favorites scope also shows it. `Filters` is keyed by `activeScope` (`:238`).
- Saved/URL values: `useSkillsFilters.ts:47-72` merges saved with `SKILL_FILTER_INITIAL_STATE` (`constants/skills.ts:23-30`, `categories: []`); reset saves the INITIAL_STATE object (`:97`); no cleanup of unknown category ids (grep: no `categoryFilters` import under `src/pages/skills`).
- Requests: `store/skills.ts:123-134` sends `filters` as JSON in `v1/skills?...&filters=`; favorites tab sends `categories` as repeated params (`store/favorites.ts:93`).
- The cleanup pattern for the siblings: `useAssistantFilters.ts:123-152`, `WorkflowsFilters.tsx:246-275`, `HostedCatalogFilters.tsx:87-107`: gate on a loaded flag, `keepConfirmedCategoryIds(savedIds)` then `removeFilterValues(key,'categories',gone)` (`utils/filters.ts:244-266`, edits URL and storage only in that field), keyed by `categoryIdsKey` (`utils/categoryFilters.ts:35`). `keepConfirmedCategoryIds` (`:64-74`) is hard-wired to `assistantsStore.assistantCategories` + `refreshCategories` -> `assistantsStore.getAssistantCategories({skipErrorHandling:true})`; `withoutUnknownCategoryIds(ids, {id}[])` (`:22-28`) is generic but needs `{id}` items.
- The assistant filter builds options from `assistantCategories` -> `{label:name,value:id}` (`AssistantFilters.tsx:153-159`); hosted does the same (`HostedCatalogFilters.tsx:108-110`).

**Other touched code**: `setupTests.tsx:283` default mock `'v1/skills/categories': () => []` (the assistants one at `:253-255` uses numeric ids).

### Decisions Already in the Code
- Drill-down convention for list entities: set saved filters via `setFilters(\`${FILTER_ENTITY.X}.${scope}\`, {categories:[id]})` then `router.push({name})`; hosted uses URL query instead (`CategoriesManagementPage.tsx:267-278`). Alternative in repo: `FILTERS_ONLY_PARAM` links (MCP counters). Reason: none found.
- Count availability: all counts must be numbers or the whole cell and Delete are "unavailable" (`categoryUsage.ts:45-52`); recorded intent in the comment `:28` ("all six counts"), reason: Delete safety (`CategoriesManagementPage.tsx:167`).
- Counter order per entity: project first, marketplace second, three rows (`:300-353`).
- Count label convention: tooltip string "Project|Marketplace <entity>" doubles as the aria-label stem (`:114-115`), and tests locate counters by `data-tooltip-content` (`tooltipTargets`, test `:80-81`).
- Skill categories are held as a separate list (`{value,label}`) from the platform list (`{id,name}`) and are used as the skill's stored value `categories: string[]`; the UI never maps stored value -> label (`SkillDetails.tsx:163-165`). Reason: none found.
- Stale-id cleanup runs only after a successful list load and drops an id only after a fresh fetch also lacks it (`categoryFilters.ts:19-21,59-64`); a failed refresh returns null = drop nothing.
- Valtio stores read through `useSnapshot`; tests are `__tests__/` colocated, `*.integration.test.tsx` run in the integration project (`vite.config.ts:128,146`).

### Task Statements Checked Against the Code
- "Counters ... already on the page (merged in !2408)": holds (`CategoriesManagementPage.tsx:286-355`; commit a789a3598 "Category usage count").
- "Today the page has three rows of two": holds (`:300-353`).
- "`available` needs every count ... older backend shows 'Usage unavailable' and disables Delete": holds (`categoryUsage.ts:45-52`; `:168-171`). Existing fixtures give only six counts (`integration.test.tsx:40-48`, `categoryUsage.test.ts:22-32`).
- "`constants/routes.ts` has `SKILLS_ALL` but no constant for the marketplace; ids are `skills-project` and `skills-marketplace`": holds (`routes.ts:83`; `router.tsx:269,274`). Note `SKILLS_ALL` = route id `skills`, not `skills-project`; both render the Project tab.
- "Saved filter keys `skills.project` / `skills.marketplace`": holds (`useSkillsFilters.ts:45`, `SCOPE_BY_TAB`).
- "`SkillsFilters.tsx` already has a Categories filter, filled from `skillsStore.getSkillCategories()`": holds (`:101-112,154-163`).
- "`SkillCategoryBadge` is defined but nothing imports it": holds (grep of `SkillCategoryBadge` finds only its own file).
- "`SkillDetails.tsx` shows the categories ... not an id": contradicted for ids (it renders the stored string as-is, `:163-165`); holds only while stored values are names.
- "Skills does not use `keepConfirmedCategoryIds` yet": holds (importers: `useAssistantFilters`, `WorkflowsFilters`, `HostedCatalogFilters` only).
- "Skills filters saved in the browser may hold old values such as `code_review`": unverified in this repo (no `code_review` literal in `src`; no skill-category fixture with it). Settled by the backend's old `GET /v1/skills/categories` output.
- "Platform category ids for skill requests/responses/filter; limit 3": unverified (backend, not on main). Client limit 3 holds (`constants/skills.ts:35`).
- "Private skills ... UI needs no special case": holds as to this page: counts come from the API; no visibility logic in `getCategoryUsage`. Project Skills list applies `visibility` default only when `undefined` (`SkillsListPage.tsx:70-73`), but `useSkillsFilters` always supplies `visibility: null` from INITIAL_STATE, so that branch does not apply (what the project scope returns for private skills is a backend matter - unverified).
- "Marketplace skill icon does not exist; use lightning.svg": holds (`ls src/assets/icons`: `lightning.svg`, `lightning-duotone.svg`, three `marketplace-*` for other entities). `lightning.svg` is already the skills icon in `SkillsNavigation.tsx:19`, `MCPResourceCounters.tsx:19`, `ProjectResourceCounters.tsx:21`.
- Proposal "marketplace on top, project below": differs from the existing order (project left, marketplace right per entity). Proposal "4 columns" vs design comment "3x2": the brief itself lists both; no code position.
- "Each with only the category filter applied" (AC-25): keeps `setFilters` whole-object overwrite in place (`filters.ts:233`), which also rewrites the URL query of the admin page (`updateUrlWithFilters`, `:229`) before the push.

### Consumers of Changed Contracts
- `Category` type / `getCategoryUsage` counts: `CategoriesManagementPage.tsx` (render, delete gate, dialog), `CategoryModal.tsx:28,127`, `store/categories.ts` (row type; `updateCategory` response replaces the row, test `integration.test.tsx:376`). Tests with six-count fixtures that will not be "available" if `available` requires skill counts: `integration.test.tsx:40-59` (helper `counts()`), `:290-299`, `:352-356`; `categoryUsage.test.ts:22-32` and the `it.each` of six fields `:80-91`; `CategoryModal.test.tsx` (uses counts, copy `:28`).
- Assertions on exactly six counters/labels: `integration.test.tsx:113-120`, `:192-197` (six buttons), `:207-237` (label list), `:253-278` (hosted plain values -> 4 buttons).
- In-use copy (names three entities): `CategoriesManagementPage.tsx:364`, `CategoryModal.tsx:130`; pinned by `integration.test.tsx:309-310,331,349`, `CategoryModal.test.tsx:28`.
- Usage cell position: tests read it as `querySelectorAll('td')[2]` (`integration.test.tsx:78`); column header `Usage` (`:134`).
- `skillsStore.skillCategories` / `getSkillCategories` (`{value,label}`): `SkillsFilters.tsx:103`, `SkillCategories.tsx:45,71`, `SkillCategorySelector.tsx:54,66`, `useInitialDataFetch.tsx:81` (+ its test `useInitialDataFetch.test.tsx`), `setupTests.tsx:283`, `SkillsFilters.test.tsx:47` (mocks `@/store/skills` with only `getSkillCategories`, and `@/utils/filters`, `:54`).
- `skill.categories` stored values (ids vs names): `SkillDetails.tsx:159-168`, `PublishToMarketplaceModal.tsx:39-60` (seeds picker from `skill.categories`), `useSkillForm.tsx:70,177,196` (seeds form from `initialData.categories`), `store/skills.ts:523-549`, favorites types `favorites.ts:50,68`, AI refine (`useRefineSkillRecommendations.ts:63-70`).
- Saved filter state `filters_skills.<scope>` (`getFilterStorageKey`, `filters.ts:30`): read by `useSkillsFilters.ts:47-49`, written by `handleFilterChange`, and (after this task) by the category page; `useSkillsFilters.test.ts` mocks `@/utils/filters` with a fixed set of functions (`:27`) - a new import (`removeFilterValues`) would be undefined there.
- `keepConfirmedCategoryIds` / `refreshCategories`: contract tests `utils/__tests__/categoryFilters.test.ts`, mocked in `useAssistantFilters.test.ts:40-42` and `WorkflowsFilters.test.tsx:123-141`.

### Architecture and Layers Affected
- Page (settings/administration): `CategoriesManagementPage.tsx`, `CategoryModal.tsx`; util `categoryUsage.ts`; entity type `category.ts`.
- Constants: `constants/routes.ts`, `constants/skills.ts`.
- Skills feature: components (`SkillsFilters`, `SkillCategories`, `SkillCategorySelector`, `SkillDetails`, `SkillForm`, `PublishToMarketplaceModal`, `SkillCategoryBadge`), hooks (`useSkillsFilters`, `useSkillForm`, `useRefineSkillRecommendations`), validation, store (`store/skills.ts`, `store/favorites.ts` for the favorites query).
- Shared utils: `utils/categoryFilters.ts`, `utils/filters.ts`.

### Integration Points
- Backend: `GET v1/assistants/categories/list` (admin list, carries counts), `GET v1/assistants/categories` (platform list), `GET v1/skills/categories`, `GET v1/skills?filters=` (JSON), skill create/update/publish bodies. Contract not on main (mocked via `mockAPI`).
- Routing: `useVueRouter().push({name})`, test double `mockRouterState` (`@/hooks/__mocks__/useVueRouter`).
- Core feature gate: skill categories fetched at startup only if core is available (`useInitialDataFetch.tsx:51,79`).

### Patterns and Conventions
- Valtio `proxy` stores + `useSnapshot`; options as `FilterOption {label,value}`.
- Filters: `FilterDefinitionType.Multiselect`, per-entity `FilterKeys` constants (`SKILLS_FILTER_KEYS`).
- Admin tooltips use `data-tooltip-id="react-tooltip"` + `data-tooltip-content`.
- Tests: Vitest + Testing Library; `renderPage(route)` + `mockAPI(method, path, body)` for integration (`@/test-utils/integration`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` present: `patterns/state-management.md`, `components/component-patterns.md`, `testing/testing-patterns.md` (integration pattern, `mockAPI` matching rules, scoping to a table row), `testing/local-verification.md` (browser scenarios/screenshots), `styling/styling-guide.md`, `quality-gates.md` (run gates one at a time).
- Prior analysis for the same page: `docs/superpowers/tasks/2026-12-08-epmcdme-18546-18547-category-counts-and-filters/technical-analysis.md` (skill categories were explicitly out of scope there, line 72).

### Architectural Decisions
- None recorded for skill categories. Comment at `filters.ts:106-109` documents `FILTERS_ONLY_PARAM`; comment at `useSkillsFilters.ts:28-30` (EPMCDME-15653 CR-005) documents why Skills keys are explicit.

### Derived Conventions
- Counter work follows EPMCDME-18040 (commit a789a3598) patterns; ACs are referenced in test names ("(AC1)").

---

## 4. Testing Landscape

### Existing Coverage
- `settings/administration/__tests__/CategoriesManagementPage.integration.test.tsx` - usage cell, labels, six drill-downs, hosted gate, "-", unavailable, delete gating, edit flow, reload failure.
- `settings/administration/__tests__/categoryDrilldownRequests.integration.test.tsx` - saved `categories` -> list request, per entity/scope. No skills case.
- `settings/administration/utils/__tests__/categoryUsage.test.ts`; `components/__tests__/CategoryModal.test.tsx`.
- Skills: `components/__tests__/SkillsFilters.test.tsx` (debounce + MCP filter only; no category assertions beyond `getSkillCategories` mock), `hooks/__tests__/useSkillsFilters.test.ts` (MCP flag only), `SkillDetails.test.tsx` (fixture `categories: []`), `SkillCard.test.tsx`, `SkillsListPage*.integration.test.tsx` (`categories: []`), `useSkillForm.test.tsx`, `EditSkillForm.test.tsx`, `NewSkillPage.test.tsx`.
- Utils/stores: `src/utils/__tests__/categoryFilters.test.ts`, `src/store/__tests__/categories.test.ts`, `useInitialDataFetch.test.tsx`.
- Sibling precedents for stale-id cleanup: `useAssistantFilters.test.ts:64-156`, `WorkflowsFilters.test.tsx:499-519`, `HostedCatalogFilters` tests.

### Testing Framework and Patterns
- Vitest (projects `unit`: `**/__tests__/**/*.test.*`; `integration`: `*.integration.test.*`), Testing Library, `@/test-utils/integration` (`renderPage`, `mockAPI`), `mockRouterState`, `localStorage.clear()` + `userStore.user` set in drill-down tests (filters need a `userId`).

### Coverage Gaps
- No test for skill category options, picker, display in `SkillDetails`, or saved-id cleanup in Skills.
- No test of `useSkillsFilters` with categories or of the Skills list request carrying `categories`.
- `SkillCategoryBadge`, `SkillCategories`, `SkillCategorySelector` have no tests.
- No test for a skills-only category on the admin page (none exists for skills at all).

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant (not read; `.env` files not opened per rules).

### Configuration Files
- `vite.config.ts` (`test.projects`, lines 120-146), `package.json` scripts (`typecheck`, `lint`, `test`), `tsconfig.json`.

### Feature Flags and Deployment Concerns
- `FEATURE_FLAGS.HOSTED_APPLICATIONS` + hosted `capabilities.view` gate hosted counters (`CategoriesManagementPage.tsx:181-184`). Core availability (`isCoreAvailable(appInfoStore.configs)`) gates the startup skill-category fetch. No skills-specific flag found for the skills routes.
- Backend not on main; brief says merge backend first.

---

## 6. Risk Indicators

- Existing mechanism kept in place: `available` = every count numeric (`categoryUsage.ts:45-52`) - see Consumers; consumers: page cell, Delete gate, modal warning, six test fixtures.
- Speculative: stored `Skill.categories` and the form/AI/publish paths are plain strings with no id-to-name mapping; `SkillDetails` and `SidebarTags` print the stored string. With ids stored, name display needs a lookup against a loaded list (`skillsStore.skillCategories` has no loaded flag; load failure returns `[]`).
- `keepConfirmedCategoryIds` is bound to `assistantsStore`; Skills' list lives in `skillsStore` (different shape, no loaded flag, errors swallowed, not refreshed by admin create/update/delete in `store/categories.ts`).
- Skills filter is rendered for three scopes (project, marketplace, favorites); the favorites request builds `categories` differently (`favorites.ts:93`).
- Hard-coded copy naming three entities in two source files and three test files.
- Tests that pin six-counter shape (`:197`, `:207-237`) and the `td[2]` cell index will change with a new layout.
- `SkillsFilters.test.tsx` and `useSkillsFilters.test.ts` use narrow module mocks; added imports will be `undefined` unless the mocks are extended.
- AC-25 link: `setFilters` rewrites the admin page URL query before navigation (`filters.ts:229`) - existing behaviour for assistants/workflows.
- Unverified (outside repo): what old/new `GET /v1/skills/categories`, AI refine `recommended` and published `categories` values look like (names, old codes, ids).
- Layout verification needs a browser check at narrow width with three-digit counts (brief); no existing grid utility on this page, usage column is 30% wide.

---

## 7. Summary for Complexity Assessment

The change spans two areas of one frontend: the categories admin page (`CategoriesManagementPage.tsx`, `categoryUsage.ts`, `category.ts`, `CategoryModal.tsx`, routes constants) and the Skills feature (filters component and hook, two pickers, details view, publish modal, store). The admin page already implements the exact pattern to extend: a `UsageEntity`/`USAGE_DESTINATIONS` table, `UsageCount` buttons with tooltip-and-aria labels, whole-object `setFilters` for "only the category filter", and an all-counts-present availability rule. Skills' filter keys (`skills.project`, `skills.marketplace`, `categories` in `SKILLS_FILTER_KEYS`) and route ids already exist; only route constants and the usage entry are missing. The layout change (existing three rows of two into a grid with marketplace/project rows) touches the same cell and the tests that count six buttons.

The Skills side is mostly a data-shape question: pickers, filter and validation already treat categories as `string[]` with `{value,label}` options and a limit of 3, so they are agnostic to ids vs names, while the details view prints the raw stored string. Stale-id cleanup exists for three siblings, all keyed to `assistantsStore`; the Skills store has no loaded flag and swallows fetch errors. Backend contract is not on main, so everything is mocked.

Coverage: the admin page has strong integration coverage to extend (AC-numbered tests, drill-down request tests); Skills category behaviour has almost none (filters and hook tests cover only MCP). Main risks are fixtures and copy pinned to six counts, narrow module mocks in the Skills tests, unverified shapes of AI/old skill category values, and the unconfirmed 3x2 vs 4x2 grid and icon decisions.

---

## 8. External References

- `C:\Codemie-repo\EPMCDME-17254-brief\ui.md`: resolved and read; it is the same text as Section 1 plus "Ask before any push, MR, or Jira or GitLab comment. Open the MR as Draft. Work only in this worktree. Leave `C:\Codemie-repo\codemie-ui` as it is." and commit/MR prefix `EPMCDME-19225:`. Story EPMCDME-17254 due 2026-12-21, fix version Prod 2.78.0. No other path or URL named (Jira URLs not fetched).
