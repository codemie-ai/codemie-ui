# Category counts open lists; category filters stay current - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Make all six usage counts on the categories admin page open their list (EPMCDME-18546) and keep every category filter current after create, rename, delete (EPMCDME-18547).

**Architecture:** One `{route, filterKey, query}` table drives one click helper. Hosted gets a hidden `is_global` URL filter accepted only by the project tab, shown as a removable chip. `categoriesStore` re-fetches `assistantsStore` categories after each successful change; unknown saved ids are dropped at read time once a category fetch has succeeded.

**Tech Stack:** React, TypeScript, Valtio, react-router (`useVueRouter`), Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-08-epmcdme-18546-18547-category-counts-and-filters/spec.md`

Commit per task using the repository's existing convention. Subject starts with the sub-bug key: Tasks 1-2 `EPMCDME-18546:`, Tasks 3-6 `EPMCDME-18547:`. Same branch and MR; keep existing commits; never stage `.codemie/codemie-cli.config.json` or `docs/superpowers/tasks/2026-12-07-epmcdme-17960/`. Run gates one at a time on the host with npm (lint, `npm run typecheck`, affected tests).

Handoff note (not a task): the MR !2408 description must carry a pre-merge item "on a stand, count equals list length for one category on each of the six counts" (legacy autonomous workflows excepted), plus "must not merge before MR !5009".

## Global Constraints

- Hosted `is_global`: only the value `false` is read, sent as `is_global=false`, accepted only by the `project` collection, no filter-bar control, kept on Apply, shown as a removable chip, dropped by bar Clear. Absent from URL = Project tab unchanged.
- Workflows project count opens `workflows-all`; marketplace opens `workflows-marketplace`. Assistants keep `push({ name })` with no query.
- Unknown ids are never dropped before a category fetch has succeeded. Hosted URL cleanup uses replace.
- New files carry the licence header.

## Review Focus

- Count of 0 still navigates (Task 2).
- `/apps/project?category=x` without `is_global`, or `is_global=true`, sends no `is_global` (Task 1).
- Bar Apply on a drill-down URL keeps `is_global=false`; Clear and the chip remove it (Task 1).
- Re-fetch failure after a successful delete: no `categoriesStore.error`, no toast (Task 4).
- Delete of the last category: hosted does not serve the old list (Task 4).
- Empty never-loaded list must not wipe saved ids (Tasks 5, 6).

---

### Task 1: Hosted `is_global` URL filter with chip (EPMCDME-18546)

**Files:** Modify `src/pages/applications/hosted/hostedCollections.ts:31-50,71-113,146-153`, `src/store/hostedApplications.ts:178-192`, `src/pages/applications/hosted/HostedCatalogFilters.tsx:117-196`. Test `__tests__/hostedCollections.test.ts`, `__tests__/hosted-filter-defaults.integration.test.tsx`.

**Interfaces:** Produces `HostedFilterKey` gains `'is_global'`; `HostedCatalogSearch.isGlobal?: false`; `CatalogFilters.is_global?: boolean`; `HostedFilter.hidden?: boolean` (registry marker).

Test-first: yes - `readHostedCatalogSearch('?is_global=false','project')` gives `isGlobal:false` and `hostedCatalogParams` gives `is_global:false`; the same URL for `marketplace` gives neither; `is_global=true` gives neither; `hasHostedFilters` is true for it; on `/apps/project?is_global=false&category=c1` the request has `scope=project&is_global=false&category=c1`, the tab shows a chip "Project-created apps only", and bar Apply (with a non-empty value) keeps `is_global=false` in the URL; removing the chip deletes only `is_global` from the URL (`category=c1` stays) and the next request has no `is_global`; bar Clear on `/apps/project?is_global=false` (alone, and with `category=c1`) leaves no `is_global` in the URL and the list is re-requested without it.

- [ ] Write the tests above; run them, expect FAIL.
- [ ] Add the registry entry `is_global` with `hidden: true` (read, params, write = `next.set('is_global','false')`), append it to the `project` collection filters only.
- [ ] In `HostedCatalogFilters.tsx` type `byKey` over the visible keys only, build definitions from `accepted` minus hidden keys, and make `apply` skip hidden keys (neither delete nor rewrite), except when the applied values carry no search text and no visible filter (what bar Clear sends): then it also deletes the hidden keys, so Clear always changes the list.
- [ ] In the same file render a removable chip "Project-created apps only" beside the filter bar while `catalogSearch.isGlobal === false` (reuse an existing chip/tag component if the repo has one); its remove handler does `setSearch` with `{ replace: true }` and deletes only `is_global`.
- [ ] Run the hosted tests; expect PASS (fix exact-object assertions in existing tests that list registry keys).

### Task 2: Six clickable counts (EPMCDME-18546)

**Files:** Modify `src/pages/settings/administration/CategoriesManagementPage.tsx:46-48,158-252`. Test `__tests__/CategoriesManagementPage.integration.test.tsx` (replace the D5 test at `:143-171`); create `__tests__/categoryDrilldownRequests.integration.test.tsx`.

**Interfaces:** Consumes route ids `WORKFLOWS_ALL`, `WORKFLOWS_MARKETPLACE`, `HOSTED_APPLICATIONS_PROJECT`, `HOSTED_APPLICATIONS_MARKETPLACE` from `@/constants/routes`. Produces `openUsageList(entity: 'assistants'|'workflows'|'hosted', scope: 'project'|'marketplace', categoryId: string)`.

Test-first: yes - each of the six counts is a `button` (usage cell has 6); clicking calls `push` with: `{name:'assistants-project'}`, `{name:'assistants-marketplace'}`, `{name:'workflows-all'}`, `{name:'workflows-marketplace'}`, `{name:'hosted-applications-project', query:{category:'c1', is_global:'false'}}`, `{name:'hosted-applications-marketplace', query:{category:'c1'}}`; `getFilters('workflows.all')` and `workflows.marketplace` hold `categories:['c1']`; a 0 count still navigates. Plus ONE request-shape test in `categoryDrilldownRequests.integration.test.tsx`: for category `c1`, open each destination the way the click leaves it (assistants and workflows through the saved `<entity>.<scope>` filter, hosted through the URL) and assert the captured `mockAPI` requests match the MR !5009 contract: hosted project `scope=project&is_global=false&category=c1`; hosted marketplace `scope=marketplace&category=c1` (no `is_global`); workflows marketplace `scope=marketplace` with `filters={"categories":["c1"]}`; workflows project (`workflows-all`) no `scope` with `filters` carrying `categories:["c1"]`; assistants requests unchanged from today (same URLs as before this change, `categories:["c1"]` in filters).

- [ ] Replace the D5 test with the tests above; expect FAIL.
- [ ] Add a const table keyed by entity then scope giving `{ route, filterKey?, query? }` (assistants and workflows carry `filterKey` from `FILTER_ENTITY` + scope; hosted carries `query`). `openUsageList` does `setFilters(filterKey, {categories:[id]})` when present, then one `router.push`; hosted adds `category: id` to `query`.
- [ ] Render all six counts through one small button component using `ASSISTANT_BUTTON_CLASSES` and the existing tooltip attributes; delete `handleProjectClick`, `handleMarketplaceClick`, `PLAIN_COUNT_CLASSES`.
- [ ] Run the page tests; expect PASS.

### Task 3: Category list "loaded" signal and id filter helper (EPMCDME-18547)

**Files:** Modify `src/store/assistants.ts:71-77,263,618-625`. Create `src/utils/categoryFilters.ts`, test `src/utils/__tests__/categoryFilters.test.ts`. Test the flag in the existing assistants store test.

**Interfaces:** Produces `assistantsStore.assistantCategoriesLoaded: boolean` (false initially; true after a successful `getAssistantCategories`); `withoutUnknownCategoryIds(ids: string[], categories: {id:string}[]): string[]`.

Test-first: yes - flag stays false after a rejected fetch and becomes true after a resolved one (also for an empty list); helper keeps known ids in order and drops unknown ones.

- [ ] Write both tests; expect FAIL. Implement; expect PASS.

### Task 4: Re-fetch categories after create, update, delete (EPMCDME-18547)

**Files:** Modify `src/store/categories.ts:127-190`, `src/pages/applications/hosted/useHostedCategories.tsx:24-33`. Create `src/store/__tests__/categories.test.ts`. Extend `__tests__/useHostedCategories.test.tsx`.

**Interfaces:** Consumes `assistantsStore.getAssistantCategories({ skipErrorHandling: true })` (widen its declared type to accept the options it already takes).

Test-first: yes - after create, rename and delete (each mocked 2xx) `assistantsStore.assistantCategories` equals the new `GET v1/assistants/categories` response; when that GET rejects the mutation still resolves, `categoriesStore.error` is null and `loading` is false; a failed mutation does not re-fetch; in the hook, after the request settles, a later mount with an empty store list requests again (last category deleted).

- [ ] Write the tests; expect FAIL.
- [ ] Add a module function in `categories.ts` that awaits the re-fetch inside try/catch (swallow, `console.error`), and call it after each mutation's try/catch/finally so it runs only on success and outside `loading`.
- [ ] In `useHostedCategories.tsx` clear `request` when it settles (not only on failure), so the shared promise exists only while in flight. This meets the spec's "never serves the old list" without `categoriesStore` importing a page hook.
- [ ] Run these tests; expect PASS.

### Task 5: Drop deleted ids from saved assistants and workflows filters (EPMCDME-18547)

**Files:** Modify `src/pages/assistants/hooks/useAssistantFilters.ts:107-134` (new effect beside the MCP cleanup), `src/pages/workflows/components/WorkflowsFilters.tsx:227-239` (new effect beside the MCP cleanup). Test the hook's existing test file and `WorkflowsFilters.test.tsx` (extend its mocks of `valtio`, `@/store`, `@/utils/filters`).

**Interfaces:** Consumes `assistantsStore.assistantCategoriesLoaded`, `assistantCategories`, `withoutUnknownCategoryIds`.

Test-first: yes - with the loaded flag true and saved `categories:['gone','keep']` (list has `keep`): `setFilters` is called with `['keep']`, the assistants hook's returned `filters.categories` is `['keep']`, and workflows calls `setWorkflowsFilters` then `indexWorkflows` once; with the flag false and an empty list nothing is saved or queried; with no unknown ids nothing is rewritten.

- [ ] Write tests; expect FAIL.
- [ ] Assistants: when loaded and saved ids contain unknown ones, `setFilters(key, {...saved, categories: kept})` and update `filterState` so the list re-queries without them. Workflows: skip when `onApply`; same rewrite, then `setWorkflowsFilters` with the kept ids and `indexWorkflows()`.
- [ ] Run tests; expect PASS.

### Task 6: Hosted URL cleanup and INVALID_FILTER message (EPMCDME-18547)

**Files:** Modify `src/pages/applications/hosted/useHostedCategories.tsx` (return `loaded` from the store flag), `HostedCatalogFilters.tsx`, `src/store/hostedApplications.ts:95-114` (`hostedErrorMessage`). Test `hosted-filter-defaults.integration.test.tsx`, `store/__tests__/hostedApplications.integration.test.ts`.

**Interfaces:** `useHostedCategories()` returns `{ categories, status, retry, loaded }`.

Test-first: yes - on `/apps/marketplace?category=gone&category=keep` once categories load, the URL becomes `?category=keep` with no new history entry and the next request carries only `keep`; before the load the URL is untouched; a mocked 422 response through `loadApplications` (via `mockAPI`, not by setting `store.error`) ends with `store.error` "This category no longer exists." for code `INVALID_FILTER`.

- [ ] Write tests; expect FAIL.
- [ ] Add an effect in `HostedCatalogFilters` that, when `loaded`, replaces the `category` params with `withoutUnknownCategoryIds` through `setSearch(..., { replace: true })` only if something changed.
- [ ] In `hostedErrorMessage` return the fixed text when `parsedError.details.code` or `parsedError.message` carries `INVALID_FILTER`. Check `src/utils/api.ts` for where the 422 body lands and use the real shape; record the shape in the MR notes.
- [ ] Run tests; expect PASS.
