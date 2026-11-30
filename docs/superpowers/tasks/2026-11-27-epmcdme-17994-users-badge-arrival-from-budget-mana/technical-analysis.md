# Technical Research

**Task**: users-management filters budgets saved-filters
**Generated**: 2026-11-27
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-17994: Users badge arrival from Budget management keeps a saved Project filter and hides budget users. Bug, Major, relates to EPMCDME-15636 AC-3.
Reproduced on codemie-ui fc9b40bda: (1) In User Management a Project filter (projects=aaa) was saved earlier. (2) In Budget management, clicking a budget's Users badge navigates to /settings/administration/users?budgets=<budget_id>. (3) The Project box still shows the saved project, and the request is sent with {"projects":["aaa"],"budgets":["<budget_id>"]}; list empty ("No data available") because the budget's single user is not in that project.
Root cause (already confirmed): in useUsersManagementFilters.ts, getSavedFilters treats the URL as exclusive only when urlFilters.search is set. A ?budgets= arrival falls through to getFilters (src/utils/filters.ts:112-138), which fills missing keys from storage, so the saved `projects` is merged in.
Files: src/pages/settings/administration/usersManagement/hooks/useUsersManagementFilters.ts and its test src/pages/settings/administration/usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts. USERS_FILTER_KEYS = { simple: ['search','platform_role'], boolean: ['is_active'], multiple: ['projects','budgets'] }.
Acceptance criteria: 1. With a saved Project filter, arriving via a budget Users badge filters by that budget only; users request has no projects filter. 2. Project filter box does not show the previously saved project. 3. A budget with one assigned user not in the saved project lists that user. 4. With no saved Project filter, arrival behaves as before. 5. Opening User Management without arrival parameters restores saved filters as before.
Constraints: minimal fix inside the hook, treat a non-empty ?budgets= URL param like the existing search seed; do NOT change shared getFilters/getFiltersFromUrl in filters.ts unless proven unavoidable. Research must also answer: (a) which other arrivals into the Users page exist (e.g. ?projects= from project member Details, ?search=) and whether they would change behaviour under the fix; (b) whether EPMCDME-15636's spec/docs (search docs/ incl. docs/superpowers/tasks/*) lists useUsersManagementFilters as a non-goal; (c) how the existing test file mocks filters utils / URL, and the existing 'search seed' test; (d) how UsersManagementPage consumes filters/handleFilterChange on arrival (does the arrival get persisted to storage?).

---

## 2. Codebase Findings

### Existing Implementations
Purpose: arriving from a cross-page link shows exactly the linked entity, not merged with saved filters.
- `useUsersManagementFilters.ts:41-57` `getSavedFilters` (sole caller: the hook's `useState(getSavedFilters())` at :59; hook has 1 consumer, `UsersManagementPage.tsx:96`). Rule: `getFiltersFromUrl(USERS_FILTER_KEYS)`; if `urlFilters.search` truthy use URL filters only, else `getFilters(USERS_MANAGEMENT, USERS_FILTER_KEYS)` (URL over storage, per key, missing keys filled from storage). Then sanitizes `platform_role` (VALID_PLATFORM_ROLES) and non-boolean `is_active` to null. Added by project-member Details work (docs/superpowers/tasks/2026-11-10-project-members-details-opens).
- `src/utils/filters.ts:100-143` `getFilters` (shared: assistants, skills, katas, analytics, tables, etc.): per key, URL value if non-null, else storage value. `:150-178` `getFiltersFromUrl`: returns `{}` when no query string; `multiple` keys via `getAll`, included only if non-empty.
- Arrival sources into `administration-users` (`src/router.tsx:697`, path `/settings/administration/users`):
  - Budget badge: `BudgetsManagementPage.tsx:179-194` `buildTo` -> `?budgets=<id>` (only key). Budget count tile from EPMCDME-15636.
  - Project member Details: `ProjectMembersManager.tsx:962-969` -> `?search=<name|email|username>` (only key; already handled as exclusive seed).
  - `?projects=` arrival: none found (grepped `projects=`, `administration-users`, `ADMINISTRATION_USERS` in src). `ProjectsManagementFull.tsx:578-588` `buildUsersLink` resolves to `PROJECTS_MANAGEMENT_MEMBERS`, not the Users page. Menu entry `settings/tabs.tsx:186` is a bare URL (no params).
- Persistence on arrival: `UsersManagementPage.tsx:96` takes `{filters, handleFilterChange}`; `filters` -> `effectiveFilters` (:110-117; budgets forced `[]` when `!canViewBudgets`) -> `userStore.getUsers({filters})`; `handleFilterChange` passed only as `onFilterChange` to `UsersManagementFilters` (:500). The hook does NOT write storage on mount; `setFilters` (storage + URL) runs only inside `handleFilterChange`. In `UsersManagementFilters.tsx:66` `localFilters` is initialised from `filters` prop; `onFilterChange` is called on user edits (:86-111) and via `useDebouncedApply(localFilters.search, 500, ...)` (`hooks/useDebounceApply.ts:22-34`), which skips when value is unchanged from mount. So arrival alone is not persisted; the first filter interaction persists the full localFilters (seed included) and rewrites URL.
- Other touched code: `usersManagement/constants` (`FILTER_INITIAL_STATE`, `UsersManagementFilters` type).

### Decisions Already in the Code
- Seed rule keyed on `urlFilters.search` only (`useUsersManagementFilters.ts:42-49`); comment says "A URL search seed ... must show exactly that member". Alternative: merge with storage (what `?budgets=` gets today). Reason recorded for search only.
- Convention: new URL-seeded keys declared in `USERS_FILTER_KEYS`, otherwise `getFiltersFromUrl` drops them (project-members-details analysis).
- Stored `projects` stays in storage when seed path used (storage untouched until next `handleFilterChange`).
- Exclusive path returns raw `urlFilters` (not via `getFilters`), so `is_global`-style special handling is not involved; missing keys then default via `FILTER_INITIAL_STATE` in `filters` memo (:62-69).

### Task Statements Checked Against the Code
- "getSavedFilters treats URL as exclusive only when urlFilters.search is set": holds (:46).
- "?budgets= falls through to getFilters which fills missing keys from storage": holds (`filters.ts:119-139`, `getFiltersFromUrl` includes `budgets` only).
- "badge navigates to ?budgets=<id>": holds (`BudgetsManagementPage.tsx:181-183`).
- "Opening without arrival parameters restores saved filters": holds today via the getFilters branch; `getFiltersFromUrl` returns `{}` for empty query.
- "Do not change filters.ts": getFilters/getFiltersFromUrl are shared by many hooks (blast radius above); the hook already calls `getFiltersFromUrl` itself, so the URL data needed is available in the hook.
- "Treat non-empty ?budgets= like search seed": keeps `getSavedFilters`'s exclusive-URL mechanism in place, extending its condition; consumer is only `UsersManagementPage`.

### Consumers of Changed Contracts
- `useUsersManagementFilters` return `{filters, handleFilterChange}`: `UsersManagementPage.tsx:96` only (plus tests). `USERS_FILTER_KEYS` is exported; test imports it (test:21).
- Search `?search=` + `?budgets=` together (not produced by any link found): behaviour unchanged under extension of the condition, since search already exclusive.
- `UsersManagementFilters.tsx` budget/project selectors read `filters` prop; `BudgetSelector.tsx` resolves id to name (EPMCDME-15636 spec).

### Architecture and Layers Affected
Page (`UsersManagementPage`) -> hook (`useUsersManagementFilters`) -> utils (`filters.ts`, `storage`) -> store (`userStore.getUsers`). Only the hook layer is in scope.

### Integration Points
`userStore.getUsers` request carries `effectiveFilters`; `storage.getObject/put` keyed by `userId` and `FILTERS_PREFIX_users_management`.

### Patterns and Conventions
Hook pattern shared with `useAssistantFilters`, `useKataFilters`, `useSkillsFilters` (`getSavedFilters` + `handleFilterChange` with `isReset` clearing storage).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management.md, testing-patterns.md per AGENTS.md); not read in full.

### Architectural Decisions
(b) YES: `docs/superpowers/tasks/2026-10-07-budget-user-count-redirect/spec.md:150-152` Non-goals: "No changes to User Management's filtering UI or logic (`UsersManagementPage.tsx`, `useUsersManagementFilters.ts`, `UsersManagementFilters.tsx`, `BudgetSelector.tsx`)". `plan.md:406` records it "honored". Spec lines 140-142: arriving shows the budget's name; clearing/changing behaves as today. The search term "AC-3" yields no match in that spec. The spec's non-goal predates this bug and the later search-seed change (2026-11-10 task, `code-review-final.json:71`) which did modify the hook.

### Derived Conventions
See Section 2 Decisions.

---

## 4. Testing Landscape

### Existing Coverage
(c) `hooks/__tests__/useUsersManagementFilters.test.ts` (single describe "useUsersManagementFilters — is_active", vitest + @testing-library/react `renderHook`):
- No mocking of `@/utils/filters`; real `getFilters/setFilters/getFiltersFromUrl` are used. `storage` is mocked (`vi.mocked(storage.put/getObject)`, apparently globally via setup file) with a `Map`-backed implementation in `beforeEach`; `userStore.user = {userId:'filters-user'}`.
- URL is real jsdom: `window.history.replaceState({}, '', '/?search=Jane%20Doe')`; reset to `/` in beforeEach.
- Search seed test (:89-101): stores `{is_active:false, platform_role:'admin', projects:['Other'], budgets:['b-1']}` via `setFilters`, sets URL `/?search=Jane%20Doe`, expects `filters` toEqual `{...FILTER_INITIAL_STATE, search:'Jane Doe'}`.
- Control test (:103-110): stored `is_active:false`, URL `/`, expects restored.
- Other tests: persist/restore round trip, null handling, invalid stored `is_active`, `checkEmptyFilters`.
- Note: `setFilters` also calls `updateUrlWithFilters`, which may alter `window.location` before the test sets the URL; tests set URL after `setFilters`.

### Testing Framework and Patterns
Vitest, jsdom, renderHook/act. No test exists for a `?budgets=` arrival or for `projects` merging.

### Coverage Gaps
`?budgets=` arrival with saved `projects`; arrival with no saved projects; page-level test for UsersManagementPage consumption not located.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found.

### Configuration Files
`vite.config.ts` `test.projects` (per AGENTS.md); storage key `FILTERS_PREFIX_users_management` in `src/utils/filters.ts`.

### Feature Flags and Deployment Concerns
`useBudgetManagementEnabled` / `canViewBudgets` (admin, maintainer, auditor) gates budgets filter on the page (`UsersManagementPage.tsx:101,113`); `isUserManagementEnabled()` gates Details link.

---

## 6. Risk Indicators

- Existing mechanism kept in place: seed exclusivity keyed on `search` in `getSavedFilters` (see Existing Implementations); consumer is only `UsersManagementPage`.
- EPMCDME-15636 spec lists `useUsersManagementFilters.ts` as a non-goal (spec.md:150-152); this task edits it, so the earlier non-goal is superseded by the bug rather than binding.
- Speculative: a combined `?budgets=` plus other URL keys (e.g. `projects`) would be treated as exclusive URL; no link found today produces that.
- Speculative: because arrival is not persisted until first interaction, the first filter edit after arrival writes seed values to storage and replaces the previously saved project (the saved Project filter is lost then).
- Test coverage of the hook is only is_active and search-seed; no budgets arrival coverage.
- `canViewBudgets` false users: page forces `budgets: []` while hook would still treat `?budgets=` as exclusive, leaving an otherwise unfiltered list (no saved filters applied).

---

## 7. Summary for Complexity Assessment

Layers: a single hook (`useUsersManagementFilters.ts`, `getSavedFilters` at :41-57) and its test file. Its only consumer is `UsersManagementPage`; shared `filters.ts` is read by many other hooks and the hook already has the URL data via `getFiltersFromUrl`. Existing mechanism (search-seed exclusivity) is a one-condition precedent in the same function.

Arrivals into the Users page that produce query params are two: `?budgets=` (budget badge) and `?search=` (project member Details). No `?projects=` arrival link was found. The page does not persist arrival state; persistence happens only through `handleFilterChange` on interaction.

Test posture: the test file uses real filters utils and a Map-backed mocked `storage`, real jsdom URL; the search-seed test is a ready template. Main risks are the earlier 15636 non-goal wording and untested combined-key URLs. Low novelty.

---

## 8. External References

None named by the task.
