# EPMCDME-17994 Budget arrival ignores saved filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** A `?budgets=<id>` arrival on User Management shows exactly that budget's users, ignoring saved filters.

**Architecture:** In `getSavedFilters` of `useUsersManagementFilters.ts`, extend the existing URL-exclusive condition (currently `urlFilters.search`) to a non-empty `urlFilters.budgets`. `src/utils/filters.ts` is NOT touched.

**Tech Stack:** React hooks, Vitest + renderHook, real jsdom URL, Map-backed mocked `storage`.

Commit per task using the repository's existing convention: `EPMCDME-17994: Capital sentence` (e.g. `EPMCDME-17994: Ignore saved filters on budget arrival`). Stage files by explicit name only (never `git add .` or `commit -a`); never `--no-verify`; do not push; do not touch `.codemie/codemie-cli.config.json`; do not commit anything under `docs/superpowers/tasks/` without asking the user.

## Acceptance criteria

- [ ] With a saved Project filter, arriving via a budget Users badge filters by that budget only; the users request has no projects filter.
- [ ] The Project filter box does not show the previously saved project (controls match URL and request).
- [ ] A budget with one assigned user who is not in the saved project lists that user; "No data available" is not shown.
- [ ] With no saved Project filter, arrival behaves as before.
- [ ] Opening User Management without arrival parameters restores saved filters as before.

## Stated scope notes (for the user)

- **Other arrivals:** only `?budgets=` (`BudgetsManagementPage.tsx:179-194`) and `?search=` (`ProjectMembersManager.tsx:962-969`) arrive with params. No `?projects=` arrival exists. `?search=` is already URL-exclusive, so its behaviour is unchanged.
- **Superseded non-goal:** EPMCDME-15636 `spec.md:150-152` lists `useUsersManagementFilters.ts` as a Non-goal (its `plan.md:406` honored it). This bug supersedes it. That task's docs are NOT edited.
- **Accepted risks:** (1) a URL with `?budgets=` plus other keys is treated as URL-exclusive (no such link exists today). (2) The first filter edit after arrival persists the whole local filter set via `handleFilterChange`, overwriting the saved Project filter in storage. (3) Users without `canViewBudgets` get budgets forced to `[]` by `UsersManagementPage.tsx:113`. This is pre-existing and out of scope.
- **Negative constraints honored:** no change to `getFilters`/`getFiltersFromUrl` (Task 2 edits only the hook); no browser/harness verification (user captures screenshots); do not run `npm run test-harness`.

### Task 1: Failing tests for budget arrival

**Files:**
- Test: `src/pages/settings/administration/usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts`

Test-first: yes — a `?budgets=b-1` seed with stored `projects:['Other']` currently returns `projects:['Other']` (merged from storage), so the test expecting `{...FILTER_INITIAL_STATE, budgets:['b-1']}` fails.

- [ ] **Step 1:** Add tests next to the existing "search seed" test (~:89-101), reusing its pattern (store via `setFilters`, then set the URL with `window.history.replaceState`, since `setFilters` rewrites the URL):
  - (a) "budgets seed ignores stored filters": stored `{is_active:false, platform_role:'admin', projects:['Other'], budgets:['b-0']}`, URL `/?budgets=b-1`; expect `filters` toEqual `{...FILTER_INITIAL_STATE, budgets:['b-1']}`.
  - (b) AC-4 regression "budgets seed without saved project": stored filters without `projects`, URL `/?budgets=b-1`; expect `{...FILTER_INITIAL_STATE, budgets:['b-1']}`. This passes before and after the fix by design.
  - (c) AC-5: confirm the existing control test (~:103-110, URL `/`, stored `is_active:false` restored) covers it. Extend it with a stored `projects:['Other']` expectation instead of adding a duplicate.
- [ ] **Step 2: Run the red run.** Run the file alone: `npx vitest run src/pages/settings/administration/usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts`. Expected: test (a) FAILS (stored `projects` merged), and the others, including the existing search seed, pass. **SHOW this red output to the user before Task 2.**
- [ ] **Step 3:** Commit is deferred to Task 2 (one commit holds the hook plus its test file).

### Task 2: Implement the fix in the hook

**Files:**
- Modify: `src/pages/settings/administration/usersManagement/hooks/useUsersManagementFilters.ts:41-49`

**Interfaces:** The `useUsersManagementFilters()` return shape is unchanged.

Test-first: no — the failing test from Task 1 (a) already drives this change.

- [ ] **Step 1:** In `getSavedFilters`, change the condition `urlFilters.search` to `urlFilters.search || urlFilters.budgets` (`urlFilters` is `Record<string, unknown>`, so `.budgets?.length` would fail typecheck; `getFiltersFromUrl` sets a multiple key only when its array is non-empty, so the truthiness check is enough). Extend the comment above it in English so it also says that a URL budgets seed (from the Budget management Users badge) must show exactly that budget's users, so stored filters such as a saved Project filter are not merged. Keep the existing code style, and do not touch `filters.ts`.
- [ ] **Step 2: Verify, one at a time, reporting each result:**
  1. `npx vitest run src/pages/settings/administration/usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts` — expect all green (including the search seed).
  2. UsersManagementPage tests, if any exist: `find src/pages/settings/administration/usersManagement -name 'UsersManagementPage*.test.*'`. Run them if found.
  3. `npm run lint`
  4. `npm run typecheck`
- [ ] **Step 3: Commit** only the hook and its test file, staged by name, with `EPMCDME-17994: Ignore saved filters on budget arrival`. The husky hooks must pass.
