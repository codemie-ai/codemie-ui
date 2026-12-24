# EPMCDME-19225 Skill categories UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Skill counters in the categories admin Usage column, and platform categories in the Skills picker, filter, details and saved-filter cleanup.

**Architecture:** One `USAGE_ENTITIES` table drives the admin counts, availability, grid and copy. The shared category helpers take an optional source (default assistants); Skills passes a throwing skills source.

**Tech Stack:** React, TypeScript, Valtio, Vitest + Testing Library (`mockAPI`, `renderPage`).

**Spec:** `docs/superpowers/tasks/2026-12-17-EPMCDME-19225-skill-categories-ui/spec.md` (analysis alongside: `technical-analysis.md`)

Commit per task using the repository's existing convention, prefix `EPMCDME-19225:`. Tests mock the backend contract; no backend change, push or MR.

## Global Constraints

- Skill category limit 3 (`MAX_SKILL_CATEGORIES`); stored value is the platform category id, shown value is its name.
- Counter labels: tooltip "Project skills" / "Marketplace skills"; aria-label `Open N project skills in <category>`. No visible row headers. `lightning.svg` for both skill counters. Project row on top, 4 columns x 2 rows.
- "All counts present" stays the availability rule, skill counts included.
- Drill-down: `setFilters(key, {categories:[id]})` then `router.push({name})`; no `FILTERS_ONLY_PARAM`, no feature gate on skill counters.
- Assistant, workflow and hosted-app behavior of shared helpers is unchanged.

## Review Focus

- A 200 body with no array from `v1/skills/categories`: nothing is removed from saved filters or seeds (T1, T2, T4).
- Startup cache already loaded when the Skills filters mount, then an admin-created id in a link: kept (T4).
- Stored skill holding a non-id: dropped from the form seed and the publish seed, not counted toward 3 or at-least-one (T5).
- Details while the list is pending or failed, or with only some ids resolved: never "No categories assigned" for a skill with ids (T6).
- Three-digit counts on all eight counters at narrow width: no clipping, and project and marketplace counters never share a row (T8, checked in Stage 7).

---

### Task 1: Category helpers take an optional source

**Files:**
- Modify: `src/utils/categoryFilters.ts:40-74`
- Test: `src/utils/__tests__/categoryFilters.test.ts`

**Interfaces:**
- Produces: `export interface CategorySource { list: () => readonly { id: string }[]; refresh: () => Promise<unknown> }`; `refreshCategories(source?: CategorySource)`; `keepConfirmedCategoryIds(ids: string[], source?: CategorySource)`. Default source reads `assistantsStore.assistantCategories` and `getAssistantCategories({skipErrorHandling:true})`. In-flight sharing is per source.

Test-first: yes - a custom source lacking an id calls its own `refresh` once for two concurrent calls and never touches `assistantsStore`; a throwing `refresh` resolves `null`; existing default-path tests stay unchanged.

- [ ] Add the failing tests, run `npx vitest run src/utils/__tests__/categoryFilters.test.ts`, expect FAIL.
- [ ] Implement: keep the module-level in-flight promise in a `Map<CategorySource, Promise>` keyed by source; `resetCategoriesRefresh` clears it.
- [ ] Re-run the same file, expect PASS; also run the three caller tests `useAssistantFilters.test.ts`, `WorkflowsFilters.test.tsx`, `HostedCatalogFilters` tests.

### Task 2: Skills store source, newest-response guard, admin refresh

**Files:**
- Modify: `src/store/skills.ts:123-170,391-413`
- Modify: `src/store/categories.ts:41-47`
- Test: `src/store/__tests__/skills.test.ts`, `src/store/__tests__/categories.test.ts`

**Interfaces:**
- Produces: `skillsStore.fetchSkillCategories(options?: { skipErrorHandling?: boolean }): Promise<SkillCategoryDefinition[]>` (same options shape as `getAssistantCategories`) - GETs `v1/skills/categories` passing `skipErrorHandling` to `api.get`, updates `skillCategories`, throws on request failure and when the body has no array (top level or under `data|categories|items`). `getSkillCategories` wraps it without the option (so pickers keep today's error toast) and keeps returning `[]` on error.

Test-first: yes - (a) `fetchSkillCategories` rejects on a 500 and on `{}`; `getSkillCategories` resolves `[]` for both; (b) two overlapping `indexSkills` calls resolving out of order leave `skills` holding the newest call's result; (c) `createCategory`, `updateCategory`, `deleteCategory` each also GET `v1/skills/categories`, and a failure there is logged without failing the action; (d) `fetchSkillCategories({ skipErrorHandling: true })` on a 500 shows no error toast, `getSkillCategories()` on a 500 still does, and the admin refresh after a failed skills GET shows no toast.

- [ ] Write the failing tests; run both files, expect FAIL.
- [ ] Implement `fetchSkillCategories` and the wrapper; add a request counter in `indexSkills` so only the newest response writes `skills`, `skillsPagination` and `loading`.
- [ ] `refreshAssistantCategories` also awaits `skillsStore.fetchSkillCategories({ skipErrorHandling: true })` inside its own try/catch (log, never throw).
- [ ] Run both files, expect PASS.

### Task 3: Skill category helper and hook

**Files:**
- Create: `src/pages/skills/utils/skillCategories.ts`, `src/pages/skills/hooks/useSkillCategories.ts`
- Test: `src/pages/skills/utils/__tests__/skillCategories.test.ts`, `src/pages/skills/hooks/__tests__/useSkillCategories.test.ts`

**Interfaces:**
- Consumes: `CategorySource` (T1), `skillsStore.fetchSkillCategories` (T2).
- Produces: `skillCategorySource: CategorySource` (`list` maps cached `{value}` to `{id}`, `refresh` = `() => fetchSkillCategories({ skipErrorHandling: true })`, so the saved-filter cleanup shows no toast); `keepKnownSkillCategoryIds(ids: string[], options: {value:string}[], status: SkillCategoriesStatus): string[]` (returns `ids` untouched unless status is `'ready'`); `type SkillCategoriesStatus = 'pending'|'ready'|'failed'`; `useSkillCategories(): { options: {label:string; value:string}[]; status: SkillCategoriesStatus }` - fetches on mount, status settles from the fetch.

Test-first: yes - the hook is `pending` then `ready` with options, and `failed` on a rejected fetch; the helper drops unknown ids only when `ready`; `skillCategorySource.refresh` calls the fetch with `skipErrorHandling: true`.

- [ ] Write failing tests, run them, expect FAIL.
- [ ] Implement; options come from the `useSnapshot(skillsStore).skillCategories`.
- [ ] Run, expect PASS.

### Task 4: Skills list filter options and stale-id cleanup

**Files:**
- Modify: `src/pages/skills/hooks/useSkillsFilters.ts:41-79`
- Modify: `src/pages/skills/components/SkillsFilters.tsx:101-112`
- Test: `src/pages/skills/hooks/__tests__/useSkillsFilters.test.ts`, `src/pages/skills/components/__tests__/SkillsFilters.test.tsx`

**Interfaces:**
- Consumes: `useSkillCategories`, `skillCategorySource` (T3), `keepConfirmedCategoryIds` (T1).

Test-first: yes - (a) with saved `skills.project` categories `['gone','ok']` and a fresh list lacking `gone`, the storage and URL lose only `gone`, state re-syncs and `filters.categories` is `['ok']`; (b) a failed or array-less fetch removes nothing; (c) a startup cache already loaded without the id still triggers one confirming fetch and keeps an id the fresh list has; (d) the filter definition's options equal the platform list in project, marketplace and favorites scopes.

- [ ] Extend the module mocks (`@/utils/filters` gains `removeFilterValues`; `@/store/skills` gains `fetchSkillCategories`); write failing tests; run both files, expect FAIL.
- [ ] In `useSkillsFilters`, add an effect modeled on `useAssistantFilters.ts:123-152` using the skills source, ending with `setFilterState(getSavedFilters())`; no loaded-flag gate.
- [ ] `SkillsFilters` builds category options from `useSkillCategories().options` and drops its local fetch.
- [ ] Run both files, expect PASS.

### Task 5: Pickers, seeds and AI paths keep only known ids

**Files:**
- Modify: `src/pages/skills/components/SkillCategories.tsx:41-80`, `SkillCategorySelector.tsx:44-74`
- Modify: `src/pages/skills/components/SkillForm.tsx:182-199` and a status-ready reconciliation effect for the form seed
- Modify: `src/pages/skills/components/PublishToMarketplaceModal.tsx:39-60`
- Modify: `src/pages/skills/hooks/useRefineSkillRecommendations.ts:63-70`
- Test: `src/pages/skills/components/__tests__/SkillCategorySelector.test.tsx`, `PublishToMarketplaceModal.test.tsx`, `SkillForm` AI-fields test, `src/pages/skills/hooks/__tests__/useRefineSkillRecommendations.test.ts`

**Interfaces:**
- Consumes: `useSkillCategories`, `keepKnownSkillCategoryIds` (T3). `useRefineSkillRecommendations` gains props `categoryOptions` and `categoriesStatus`.

Test-first: yes - (a) pickers list exactly the platform names and submit ids; (b) with the list ready, a seed `['x','id1']` becomes `['id1']` in the form and the publish modal, and a seed of only unknown ids fails "at least one category"; (c) AI generate and refine apply only known ids and set the AI marker only when at least one id is applied; (d) with status `pending` or `failed` nothing is dropped.

- [ ] Write failing tests, run them, expect FAIL.
- [ ] Pickers read `useSkillCategories`; SkillForm and the publish modal reconcile their category value once status is `ready`; AI paths filter through `keepKnownSkillCategoryIds`.
- [ ] Run the touched test files, expect PASS. `SkillCategoryBadge` stays untouched.

### Task 6: Skill details show category names

**Files:**
- Modify: `src/pages/skills/components/SkillDetails.tsx:159-168`
- Test: `src/pages/skills/components/__tests__/SkillDetails.test.tsx`

**Interfaces:**
- Consumes: `useSkillCategories` (T3).

Test-first: yes - with ids `['a','b']`: pending renders no Categories section; failed renders none; list lacking `b` renders only the name for `a`; list lacking both renders none; "No categories assigned" never appears for a skill with ids; a skill with `categories: []` shows no section.

- [ ] Write failing tests, run, expect FAIL.
- [ ] Map ids to names via the hook's options; render the section only when status is `ready` and at least one id resolved.
- [ ] Run, expect PASS.

### Task 7: Usage entity table, routes and eight-count model

**Files:**
- Create: `src/pages/settings/administration/utils/usageEntities.ts`
- Modify: `src/constants/routes.ts:83`, `src/types/entity/category.ts:16-29`, `src/pages/settings/administration/utils/categoryUsage.ts:18-57`
- Test: `src/pages/settings/administration/utils/__tests__/categoryUsage.test.ts`, `src/pages/settings/administration/__tests__/CategoriesManagementPage.integration.test.tsx` (fixture helper `counts()` only), `src/pages/settings/administration/components/__tests__/CategoryModal.test.tsx` (fixtures only)

**Interfaces:**
- Produces: `SKILLS_PROJECT = 'skills-project'`, `SKILLS_MARKETPLACE = 'skills-marketplace'`; `Category` gains `projectSkillCount?`, `marketplaceSkillCount?`; `USAGE_ENTITIES: readonly UsageEntityDef[]` in column order assistants, workflows, hosted, skills, each `{ id, name, countKeys: Record<UsageScope, keyof Category>, icons: Record<UsageScope, SvgComponent>, destinations: Record<UsageScope, UsageDestination>, gatedByHosted?: true }` (moved from the page's `USAGE_DESTINATIONS`); `getCategoryUsage` derives `available`, `total`, `counts: Record<UsageEntityId, Record<UsageScope, number>>` from it.

Test-first: yes - a category with only `projectSkillCount: 2` (others 0) is `available` with `total` 2; missing `marketplaceSkillCount` makes `available` false; the `it.each` over counts covers all eight fields.

- [ ] Update the unit test and fixtures to eight counts, write the failing cases, run `npx vitest run src/pages/settings/administration`, expect FAIL.
- [ ] Implement the table and rewrite `getCategoryUsage` over it; adapt the page's current six-counter cell to read `counts[entity][scope]` so the tree stays green.
- [ ] Re-run the folder, expect PASS.

### Task 8: Usage grid with skill counters, drill-down and copy

**Files:**
- Modify: `src/pages/settings/administration/CategoriesManagementPage.tsx:60-165,267-366`
- Modify: `src/pages/settings/administration/components/CategoryModal.tsx:127-131`
- Test: `CategoriesManagementPage.integration.test.tsx`, `categoryDrilldownRequests.integration.test.tsx`, `CategoryModal.test.tsx`

**Interfaces:**
- Consumes: `USAGE_ENTITIES`, `SKILLS_PROJECT`, `SKILLS_MARKETPLACE` (T7).

Test-first: yes - (a) a category with only skill counts renders counters (not "-") and Delete is disabled with a tooltip naming skills; (b) the edit modal warning names skills; (c) each of eight counters is found by `data-tooltip-content` with the exact aria-label, project row first, no "Project"/"Marketplace" header text; (d) the skill project and marketplace counts push `skills-project` / `skills-marketplace` and replace saved `skills.project` / `skills.marketplace` filters that held another filter with `{categories:[id]}`; (e) with a saved skills filter, the list request carries only that category; (f) hosted counters stay plain when `canViewHosted` is false; (g) grid structure: in each Usage cell the project counters (assistants, workflows, hosted apps, skills, in that order) and the marketplace counters sit in separate row containers, no container holds both a project and a marketplace counter, and each row has exactly four columns at every width (no `auto-fit`/`auto-fill`; assert the row containers' column class and that every counter's nearest row container holds only its own scope).

- [ ] Rewrite the existing six-counter assertions to eight; add the failing cases; run the three files, expect FAIL.
- [ ] Render the cell by mapping `USAGE_ENTITIES` into two row containers, project first then marketplace, each exactly four columns (`grid grid-cols-4`, or a flex row per scope that wraps on its own); never `auto-fit`/`auto-fill`, and never let the two scopes share a row. Size the Usage column so it does not depend only on `w-[30%]` (rebalance against Description as needed; let counters shrink with `min-w-0` rather than reflow into three columns); keep `UsageCount` and `openUsageList` over the table's destinations.
- [ ] Build both copy strings (Delete tooltip, modal warning) by joining `USAGE_ENTITIES` names.
- [ ] Run the three files, then `src/pages/settings/administration`, expect PASS. The narrow-width browser check is Stage 7's.
