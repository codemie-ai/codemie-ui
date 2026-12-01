# Technical Research

**Task**: user-management feature-flag userManagement admin settings (EPMCDME-18035)
**Generated**: 2026-11-27
**Research path**: filesystem

---

## 1. Original Context

Jira EPMCDME-18035, "[G0] Remove the user-management feature flag from codemie-ui" (depends on EPMCDME-18034 backend, treat as already done).

Background: backend setting ENABLE_USER_MANAGEMENT is being removed (EPMCDME-18034), user management is always on. The UI has a matching feature flag `features:userManagement`, delivered by GET v1/config. This ticket removes that flag from codemie-ui. The UI then always behaves as it behaves today with the flag enabled. Only the flag and the code that exists for the disabled case are removed.

Scope: Remove the flag, and delete every code path, component, helper and test that exists only for "flag off". Keep the "flag on" behaviour unchanged.
1. Router: remove the flag guard around the Users management route (/settings/administration/users). Other guards on the route (roles) stay.
2. Settings > Administration tabs: the "Users management" tab is shown to Admin, Maintainer and Auditor, with no flag condition. Remove the flag value from the tab-building context and update the code comment that mentions the flag.
3. Projects management: only the full projects table remains. Delete the simple view component shown when the flag is off, and the page wrapper that chose between the two views; the route renders the full page directly. (The admin tools card stays; the Administration page also uses it.)
4. Projects table: the "View" action is always added; remove its flag condition and the flag from the dependency list of the memoized columns.
5. Project members list: the "Details" action always opens the Users management page filtered by the member (role-based hiding stays). Delete the else-branch that shows the message "Users Management is unavailable in this environment".
6. Assistant actions menu: "Share" is shown to the assistant owner with no flag condition.
7. Analytics user filter: Admin and Auditor always get the admin user search; remove the flag from the condition.
8. Project display names (useProjectDisplayNames): admins always resolve missing project display names; remove the flag check and its dependency.
9. Delete the flag constant, the isUserManagementEnabled helper and the useUserManagementEnabled hook.
10. Tests: delete tests that check flag-off behaviour (including the "unavailable" message, the flag-disabled helper test, and the flag-off case of the admin tables pagination test). Remove the flag mocks from the other tests; they must pass with no flag mock at all.

Out of scope: backend; the features:userManagement entry in backend customer config (stays enabled=true, UI no longer reads it); role-based visibility.

Acceptance criteria:
1. Admin/Maintainer/Auditor see "Users management" tab in Settings > Administration and /settings/administration/users opens the page.
2. Users without those roles: access and visibility same as today with flag enabled.
3. Admin opening Projects management sees the full projects table with "View" action per project and project membership pages. No simple view.
4. "Details" on a project member opens Users management filtered by that member; no "unavailable" message exists.
5. Assistant owner sees "Share" in actions menu.
6. Admin/Auditor on Analytics user filter use admin user search across all users.
7. Admin needing a project display name not in their project list gets it resolved from backend.
8. With backend config response lacking features:userManagement or with enabled=false, behaviours 1-7 unchanged; UI doesn't read the entry.
9. No dead code: text userManagement / USER_MANAGEMENT / UserManagementEnabled no longer appears in codemie-ui source or tests (check case-insensitively), deleted components and branches gone, lint and type-check report no unused imports/variables/components/exports.
10. Unit and integration tests pass in CI.
Risk: Medium; a leftover gate would hide a screen.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: "Hide/show screens and actions depending on whether user management is on" (the flag itself). All paths under `src/`.
- Definition: `constants/featureFlags.ts:21` `USER_MANAGEMENT: 'features:userManagement'`; `utils/featureFlags.ts:90` `isUserManagementEnabled()` (non-React); `hooks/useFeatureFlags.ts:99` `useUserManagementEnabled()` (React, returns `[enabled, loaded]`).
- Consumers of the flag (every hit found by name search):
  - `router.tsx:700` `FeatureGuard` around `UsersManagementPage` (route `administration-users`, `router.tsx:697`). The element has no other guard in the router; role checks are not at route level.
  - `pages/settings/tabs.tsx:26,67,161,180,216` (import, `AdminChildrenContext.isUserMgmtEnabled`, local const, `usersManagementTab` condition, context arg); comment at `tabs.tsx:32-34`.
  - `pages/settings/administration/ProjectsManagementPage.tsx:18-28` chooses `ProjectsManagementFull` vs `ProjectsManagementDefault`; used only at `router.tsx:105,623` (`projects-management`).
  - `pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:39,229,622,687` "View" action gated, plus memo dependency.
  - `pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:65,963-973` "Details" action: flag on -> `router.push({name:'administration-users', query:{search}})`; else `toaster.info('Users Management is unavailable in this environment')`. Hiding by `hasUsersTabAccess` (`hidden: !hasUsersTabAccess`, from `utils/permissions.ts` `canAccessUsersTab`) is separate. `toaster` stays used elsewhere in the file (lines 577-739).
  - `pages/assistants/AssistantActions/AssistantActions.tsx:35,122` Share `isVisible: isOwner(...) && isUserManagementEnabled()`.
  - `pages/analytics/components/AnalyticsFilters.tsx:27,60,65` `isAdminSearch = (isAdmin || isAuditor) && flag`.
  - `hooks/useProjectDisplayNames.ts:18,41,60,64` early return and effect dependency.
  - **Not named by the task:** `pages/settings/administration/BudgetsManagementPage.tsx:49,206` `canViewUserCounts = isUserManagementEnabled() && (isAdmin || isMaintainer)`; drives the Budgets "users" column (`:363-364`) whose cell links to `administration-users?budgets=<id>` (`:181`). Deleting the helper (item 9) forces a change here; the ticket text lists no budgets change. Flag-on behaviour = column visible to Admin and Maintainer only (Auditor excluded).
- Simple view: `projectsManagement/ProjectsManagementDefault.tsx` (37 lines): `SettingsLayout` titled "Projects management" with `AdminToolsCard` for admins. No test file references it. `AdminToolsCard` (`pages/settings/components/AdminToolsCard`) is also used by `pages/settings/AdministrationPage.tsx:22,31`.

Other touched code: tests listed in Section 4.

### Decisions Already in the Code
- Convention: route-level feature gating via `<FeatureGuard featureFlags={FEATURE_FLAGS.X}>` wrapping `element` (`router.tsx` e.g. `:691`, `:712`); non-React code uses `utils/featureFlags`, React uses `hooks/useFeatureFlags` (`.ai-run/guides/architecture/architecture.md:144-145`).
- `FeatureGuard` throws a 404 when the flag is off (`components/FeatureGuard.tsx`), so today a flag-off URL hit returns not-found; after removal the page renders for any logged-in user (see Risks).
- Tab visibility convention: role booleans combined in `tabs.tsx` `usersManagementTab`; `getNavigationTabs` calls `isXEnabled()` helpers directly, so tests mock `@/utils/featureFlags` wholesale.
- Existing tests treat flag-off as the default in Projects tests (`useUserManagementEnabled -> [false, true]`), i.e. many `ProjectsManagementFull.*` tests currently run with "View" absent.

### Task Statements Checked Against the Code
- Item 1 "Other guards on the route (roles) stay": contradicted at router level. `router.tsx:697-703` has only the `FeatureGuard`; no role guard on this route. Role limits are in the tab (`tabs.tsx:180`) and inside `UsersManagementPage` (role-based capabilities, no redirect found).
- Item 3 "page wrapper that chose between the two views": holds (`ProjectsManagementPage.tsx`); route currently uses `Component: ProjectsManagementPage` (`router.tsx:623`).
- Item 3 "admin tools card stays; Administration page also uses it": holds (`AdministrationPage.tsx:31`).
- Item 5 "Details ... role-based hiding stays": holds (`hidden: !hasUsersTabAccess`).
- Item 9 "delete flag constant, helper, hook": holds, but helper has an un-named consumer (`BudgetsManagementPage.tsx:206`) - keeps a flag mechanism in place unless addressed.
- Item 10 "flag-off case of admin tables pagination test": holds, nuance below (`AdminTablesPagination.integration.test.tsx:322-326` setup/teardown for the Projects case).
- AC 9 "text userManagement / USER_MANAGEMENT ... no longer appears, case-insensitive": partly contradicted. `pages/settings/administration/__tests__/ActivityEventsPage.test.tsx:69,77,108,140` contain `'user_management'` as a backend activity domain string (not the flag); a case-insensitive grep for `user_management` would match it. `docs/superpowers/tasks/**` historical task docs also match (not source/tests). No hits in `mock-server`, `config.js`, `deploy-templates`, `README.md`, `CHANGELOG.md`, `.ai-run`.
- AC 8 "UI doesn't read the entry": holds after removal; the four integration tests `AssistantsListPage.integration.test.tsx:1176,1208`, `WorkflowsListPage.integration.test.tsx:1934`, `SkillsListPage.integration.test.tsx:91` seed `v1/config` with this entry only to satisfy the old gate (the `mockAPI('GET','v1/config', [...])` line is solely this entry).

### Consumers of Changed Contracts
- `FEATURE_FLAGS.USER_MANAGEMENT`: `router.tsx:700`, `utils/featureFlags.ts:91`, `hooks/useFeatureFlags.ts:100`. No others.
- `isUserManagementEnabled` (util): `tabs.tsx`, `BudgetsManagementPage.tsx`, `ProjectMembersManager.tsx`, `AssistantActions.tsx`; mocked in tests: `settings/__tests__/tabs.test.tsx:24` (false), `tabs.admin.test.tsx:22`, `tabs.customerConfiguration.test.tsx:20`, `tabs.auditor.test.tsx:20,86,114`, `BudgetsManagementPage.usersColumn.test.tsx:52,83,115,187-188`, `ProjectMembersDetails.integration.test.tsx:28,43,118,175`, `AssistantActions.accessibility.test.tsx:40-47,72,83`, `utils/__tests__/featureFlags.test.ts:22,36-70` (whole `describe('isUserManagementEnabled')`; the file also tests other helpers).
- `useUserManagementEnabled` (hook): `ProjectsManagementPage.tsx`, `ProjectsManagementFull.tsx`, `AnalyticsFilters.tsx`, `useProjectDisplayNames.ts`; mocked in `hooks/__tests__/useProjectDisplayNames.test.ts:23-60,190`, `AnalyticsFilters.test.tsx:61` (the mock block is the only content, `[true,true]`), `AdminTablesPagination.integration.test.tsx:19,25-31,322-325`, and 10 `ProjectsManagementFull.*.test.tsx` files (`costCenterHeader`, `deleteEligibility`, `editFlow`, `initialLoad`, `ownershipTransfer`, `pagination.integration`, `persistence`, `search`, `test`; each a one-line `[false, true]` entry in a `vi.mock('@/hooks/useFeatureFlags')` factory; `costCenters.test` has none).
- Behaviour change for these tests: no `ProjectsManagementFull.*` test references a "View" item (searched `'View'`, `menuitem`, `/view/`: no hits), so always-on "View" is not asserted either way in them.

### Architecture and Layers Affected
Router (`router.tsx`), settings navigation (`tabs.tsx`), feature-flag layer (constants, util, hook), page components (admin Projects, Budgets, Project members, Assistants actions, Analytics filters), a data hook (`useProjectDisplayNames`).

### Integration Points
- `GET v1/config` -> `appInfoStore.configs` -> `isFeatureEnabled`/`useFeatureFlag`/`FeatureGuard`. Removal drops one read of it.
- Navigation target `administration-users` (`constants/routes.ts:93`, titled in `constants/pageTitles.ts:117`) is used by Budgets link (`BudgetsManagementPage.tsx:181`) and Members "Details" (`ProjectMembersManager.tsx:965`).
- `projectDisplayNamesStore.ensure` (called from `useProjectDisplayNames`) -> backend `v1/projects/<name>`.

### Patterns and Conventions
Valtio `useSnapshot`; Vitest + Testing Library; license header on source files; ESLint/TS strict gates per `.ai-run/guides/quality-gates.md`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/architecture/architecture.md:144-145` (FeatureGuard / flag hook conventions), `routing-patterns.md`, `testing/testing-patterns.md`, `quality-gates.md`. No guide mentions this specific flag (grep for userManagement in `.ai-run`: none).

### Architectural Decisions
None recorded for this flag. Prior task docs under `docs/superpowers/tasks/` (e.g. `2026-08-12-epmcdme-10930-add-auditor-role`, `2026-11-10-project-members-details-opens`) describe the flag's gating; historical, not to be edited.

### Derived Conventions
Component deletion removes file and its imports; tests live in sibling `__tests__/`.

---

## 4. Testing Landscape

### Existing Coverage
Flag-off tests (to delete per task): `ProjectMembersDetails.integration.test.tsx:174-185` ("shows an info toast ... disabled"); `AssistantActions.accessibility.test.tsx:82-88` (hides Share when disabled); `useProjectDisplayNames.test.ts:189-196`; `tabs.auditor.test.tsx:82-103` (hidden when flag off); `BudgetsManagementPage.usersColumn.test.tsx:187-197`; `featureFlags.test.ts` disabled/not-fetched cases (whole describe); `AdminTablesPagination.integration.test.tsx` Projects case relies on setup/teardown toggling the mock (comment at ~`:313` "Enable full project management view").
Flag-on tests only needing mock removal: `tabs.admin`, `tabs.customerConfiguration`, `tabs.test` (mocks `false` but has no users-tab assertion found), `tabs.auditor` (`:20`, `:114`), `AnalyticsFilters.test`, the 10 Projects Full tests, and the four `v1/config` integration seeds.

### Testing Framework and Patterns
Vitest, `vi.mock('@/utils/featureFlags')` / `vi.mock('@/hooks/useFeatureFlags')` factories (some wholesale, so removing a key can leave an otherwise-empty factory), `renderPage`/`mockAPI` integration harness (`@/test-utils/integration`).

### Coverage Gaps
`ProjectsManagementDefault`/`ProjectsManagementPage`: no tests. "View" action in `ProjectsManagementFull`: no assertion. Router guard for `administration-users`: no assertion in `__tests__/router.test.tsx`.

---

## 5. Configuration and Environment

### Environment Variables
None related (frontend reads flag from `v1/config`, not env).

### Configuration Files
No hits in `config.js`, `mock-server`, `deploy-templates`, `local`, `templates`, `scripts`. Backend customer config entry out of scope.

### Feature Flags and Deployment Concerns
Only flag: `features:userManagement`. Config-fetch ordering: `FeatureGuard`/helpers currently return false before config load (`isConfigFetched`); removal eliminates that window for these screens.

---

## 6. Risk Indicators

- Un-named consumer: `BudgetsManagementPage.tsx:206` reads the helper; item 9 cannot be completed without a decision on it (Section 2, Consumers).
- Item 1 text assumes a role guard on the route; none exists at router level (Section 2, Task Statements). Behaviour after removal for users without roles: route renders `UsersManagementPage` (no 404). Speculative: AC 2 "same as today with flag enabled" is the controlling reference.
- AC 9 grep literal clash: `'user_management'` domain strings in `ActivityEventsPage.test.tsx` (backend domain, not the flag) and historical `docs/superpowers/tasks/**` match a case-insensitive search.
- Behaviour change in always-on screens that tests currently exercise flag-off: 10 `ProjectsManagementFull.*` tests mock flag `[false,true]`; "View" now appears in the row menu.
- Wholesale `vi.mock('@/hooks/useFeatureFlags')` / `@/utils/featureFlags` factories in many tests: removing the key may leave unused imports or empty factories (`AnalyticsFilters.test.tsx:60-62`, `tabs.*.test.tsx`).
- Hand-rolled tabs mocks in `tabs.auditor.test.tsx` doMock blocks (`:84-97`, `:111-120`) must keep other helpers; the flag-off test is deletable, the Cost centers `loadChildIds` mock just drops one key.
- Unused-symbol cleanup: `FEATURE_FLAGS`/`FeatureGuard` imports in `router.tsx` stay in use (many other guards); `ProjectsManagementDefault` import disappears with the wrapper; `useFeatureFlags` import in `AnalyticsFilters.tsx` is only the flag hook (`:27`).
- Medium risk per ticket: a missed gate hides a screen; search by name found the sites listed in Section 2 only.

---

## 7. Summary for Complexity Assessment

The flag has one constant, one util helper, one hook and about nine production consumers across router, settings tabs, admin Projects (wrapper plus Full table), Project members, Budgets, Assistant actions, Analytics filters and the display-names hook. Production changes are small deletions or condition simplifications in ~11 files; two files are deleted (`ProjectsManagementPage.tsx`, `ProjectsManagementDefault.tsx`) with the router pointing directly at `ProjectsManagementFull`. All changes are in the frontend only; no new patterns.

Test surface is the larger part: about 25 test files reference the flag (10 `ProjectsManagementFull.*`, 4 `tabs.*`, helper/hook tests, Budgets, Members, Assistants, Analytics, three list-page integration seeds, admin pagination). Several are pure mock-line removals; about six contain flag-off cases to delete. Coverage of the always-on behaviours is present for Share, Details, display-name fetch and tabs; the "View" action and the route guard have no assertions.

Main risks: the Budgets users-column consumer not named in the ticket, the ticket's "role guard on the route" assumption that the router does not hold, and AC 9's case-insensitive grep clashing with unrelated `user_management` activity-domain strings in `ActivityEventsPage.test.tsx`.

---

## 8. External References

None named by the task.
