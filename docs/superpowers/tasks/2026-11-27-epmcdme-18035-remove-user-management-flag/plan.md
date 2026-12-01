# Remove the user-management feature flag Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the `features:userManagement` flag so the UI always behaves as it does today with the flag enabled.

**Architecture:** Pure deletion/simplification. Each task removes the flag from a group of consumers together with their tests, so every commit leaves the tree green. The flag constant, helper and hook are deleted last, once nothing reads them.

**Tech Stack:** React, TypeScript, Valtio, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-11-27-epmcdme-18035-remove-user-management-flag/spec.md` (facts: `technical-analysis.md` in the same directory). All paths below are under `src/`.

Commit per task using the repository's existing convention (`EPMCDME-18035: <Capitalised summary>`). Do not run whole-suite gates here; run only the test files a task touches.

## Global Constraints

- Frontend only; flag-on behaviour stays exactly as is. No new behaviour, no new guards.
- Do not add a role guard to the `administration-users` route.
- Budgets users column stays `isAdmin || isMaintainer` (Auditor excluded).
- Do not edit `docs/superpowers/tasks/**` history, backend config, `FeatureGuard`, or other flags.
- `'user_management'` activity-domain strings in `pages/settings/administration/__tests__/ActivityEventsPage.test.tsx` and the `releaseNotes.json` mention stay.
- Where a mock/seed was the only content of a `vi.mock` factory or `mockAPI` call, delete the whole block and any import it leaves unused. Tests must pass with no flag mock.

## Review Focus

- "View" row action is present in the Projects row menu with no flag mock (Task 1).
- Auditor does not see the Budgets users column (Task 2).
- Plain-role member "Details" stays hidden via `hidden: !hasUsersTabAccess` (Task 3).
- Pages render with `v1/config` lacking the entry (Task 5, seeds removed).

---

### Task 1: Projects management always renders the full view

**Files:**
- Delete: `pages/settings/administration/ProjectsManagementPage.tsx`, `pages/settings/administration/projectsManagement/ProjectsManagementDefault.tsx`
- Modify: `router.tsx:105,623` (import and `Component` for `projects-management` point at `ProjectsManagementFull`)
- Modify: `pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:39,229,622,668,687`
- Test: `projectsManagement/__tests__/ProjectsManagementFull.{costCenterHeader,deleteEligibility,editFlow,initialLoad,ownershipTransfer,pagination.integration,persistence,search,test}.test.tsx`, `pages/settings/administration/__tests__/AdminTablesPagination.integration.test.tsx:19,25-31,313-326`

- [ ] **Step 1: Test-first: yes — in `ProjectsManagementFull.test.tsx`, add a test that opens a project row's actions menu with no flag mock and expects a "View" item.** It fails today because the flag mock returns `[false, true]`; remove that mock first so it fails for the right reason.
- [ ] **Step 2:** In `ProjectsManagementFull.tsx` drop the `useUserManagementEnabled` import/call, push "View" unconditionally (~`:622`), remove the flag from the memoized columns' dependency list (~`:687`), and delete the now-unreachable `if (menuItems.length === 0) return null` (`:668`).
- [ ] **Step 3:** Delete the two component files; in `router.tsx` replace the `ProjectsManagementPage` import/route component with `ProjectsManagementFull`. `AdminToolsCard` stays (used by `AdministrationPage`).
- [ ] **Step 4:** In the 9 `ProjectsManagementFull.*` tests remove the `useUserManagementEnabled` entry from the `vi.mock('@/hooks/useFeatureFlags')` factory (delete the whole factory and unused imports if it empties). `costCenters.test` has none. In `AdminTablesPagination.integration.test.tsx` remove the flag mock, its setup/teardown toggling and the "Enable full project management view" comment; the Projects case then runs against the always-full view.
- [ ] **Step 5:** Run the touched test files; all pass.

### Task 2: Settings tabs and Budgets users column

**Files:**
- Modify: `pages/settings/tabs.tsx:26,32-34,67,161,180,216`
- Modify: `pages/settings/administration/BudgetsManagementPage.tsx:49,206`
- Test: `pages/settings/__tests__/tabs.{test,admin,customerConfiguration,auditor}.test.tsx`, `pages/settings/administration/__tests__/BudgetsManagementPage.usersColumn.test.tsx`

Test-first: no — pure condition removal; existing flag-on tests already assert the kept behaviour.

- [ ] **Step 1:** In `tabs.tsx` remove the `isUserMgmtEnabled` field from `AdminChildrenContext`, the local const, the context argument and the flag term in `usersManagementTab` (Admin, Maintainer, Auditor only); rewrite the comment at `:32-34` so it no longer mentions the flag. Remove the `isUserManagementEnabled` import.
- [ ] **Step 2:** In `BudgetsManagementPage.tsx:206` set `canViewUserCounts = isAdmin || isMaintainer` and drop the helper import.
- [ ] **Step 3:** Tests: remove the `isUserManagementEnabled` key from the `@/utils/featureFlags` mocks in the four `tabs.*` tests (keep other helpers in the hand-rolled `doMock` blocks of `tabs.auditor`); delete the auditor "hidden when flag off" test (`tabs.auditor.test.tsx:82-103`). In `BudgetsManagementPage.usersColumn.test.tsx` remove flag mocks, delete the flag-off case (`:187-197`) and keep or add a case "column visible to Admin and Maintainer, hidden from Auditor".
- [ ] **Step 4:** Run the touched test files; all pass.

### Task 3: Project member "Details" and assistant "Share"

**Files:**
- Modify: `pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:65,963-973`
- Modify: `pages/assistants/AssistantActions/AssistantActions.tsx:35,122`
- Test: `projectsManagement/__tests__/ProjectMembersDetails.integration.test.tsx`, `pages/assistants/AssistantActions/__tests__/AssistantActions.accessibility.test.tsx`

Test-first: no — the flag-on "Details navigates" and "Share visible for owner" tests already exist and stay; only flag-off tests are deleted.

- [ ] **Step 1:** In `ProjectMembersManager.tsx` make "Details" always `router.push({ name: 'administration-users', query: { search } })`; delete the else-branch and its "Users Management is unavailable in this environment" toast. Keep `hidden: !hasUsersTabAccess` and the `toaster` import (used elsewhere). Drop the helper import.
- [ ] **Step 2:** In `AssistantActions.tsx:122` Share `isVisible` becomes `isOwner(...)` only; drop the helper import.
- [ ] **Step 3:** Tests: remove flag mocks in both files; delete the "shows an info toast ... disabled" test (`ProjectMembersDetails...:174-185`) and the "hides Share when disabled" test (`AssistantActions.accessibility...:82-88`); rename the kept test at `:75` so its title no longer says "when user management is enabled".
- [ ] **Step 4:** Run the touched test files; all pass.

### Task 4: Analytics user filter and project display names

**Files:**
- Modify: `pages/analytics/components/AnalyticsFilters.tsx:27,60,65`
- Modify: `hooks/useProjectDisplayNames.ts:18,41,60,64`
- Test: `pages/analytics/components/__tests__/AnalyticsFilters.test.tsx:60-62`, `hooks/__tests__/useProjectDisplayNames.test.ts:23-60,189-196`

Test-first: no — flag-on behaviour is already covered; only the flag-off display-name case is deleted.

- [ ] **Step 1:** `AnalyticsFilters.tsx`: `isAdminSearch = isAdmin || isAuditor`; drop the `useFeatureFlags` import and call.
- [ ] **Step 2:** `useProjectDisplayNames.ts`: remove the flag early return (`:60`) and the effect dependency (`:64`) plus the hook import/call.
- [ ] **Step 3:** Tests: delete the whole flag mock block in `AnalyticsFilters.test.tsx`; in `useProjectDisplayNames.test.ts` remove the flag mock and delete the flag-off case (`:189-196`).
- [ ] **Step 4:** Run the touched test files; all pass.

### Task 5: Remove the Users route guard and the flag definitions

**Files:**
- Modify: `router.tsx:697-704` (render `UsersManagementPage` directly; keep `FEATURE_FLAGS`/`FeatureGuard` imports, other routes use them)
- Modify: `constants/featureFlags.ts:21`, `utils/featureFlags.ts:90`, `hooks/useFeatureFlags.ts:99` (delete `USER_MANAGEMENT`, `isUserManagementEnabled`, `useUserManagementEnabled`)
- Test: `utils/__tests__/featureFlags.test.ts:22,36-70`, `pages/assistants/__tests__/AssistantsListPage.integration.test.tsx:1176,1208`, `pages/workflows/__tests__/WorkflowsListPage.integration.test.tsx:1934`, `pages/skills/__tests__/SkillsListPage.integration.test.tsx:91`

Test-first: no — deletion; the old `v1/config` seeds only satisfied the removed gate, so the list-page tests must still pass without them.

- [ ] **Step 1:** Edit `router.tsx` as above. Add no role guard.
- [ ] **Step 2:** Delete the three flag definitions and any import they leave unused.
- [ ] **Step 3:** In `featureFlags.test.ts` delete `describe('isUserManagementEnabled')` and the import/mocks only it used; keep tests of other helpers. In the three list-page integration tests delete the `mockAPI('GET', 'v1/config', [...])` calls that seed only this entry.
- [ ] **Step 4:** Check within this task: case-sensitive search of `src/` for `userManagement`, `USER_MANAGEMENT`, `UserManagementEnabled`, `isUserMgmtEnabled` returns nothing, and case-insensitive search for `user management (is )?(enabled|disabled)` returns only `releaseNotes.json`. The `user_management` strings in `ActivityEventsPage.test.tsx` are expected exceptions.
- [ ] **Step 5:** Run the touched test files; all pass.
