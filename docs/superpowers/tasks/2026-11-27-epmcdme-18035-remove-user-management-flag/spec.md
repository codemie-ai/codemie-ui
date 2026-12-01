# EPMCDME-18035 Remove the user-management feature flag from codemie-ui

## Goal

Remove the `features:userManagement` flag (read from `GET v1/config`). The UI always behaves as it does today with the flag enabled. Delete everything that exists only for flag-off. Pure deletion/simplification: no new behaviour, frontend only. Backend (EPMCDME-18034) is treated as done; the backend config entry stays and the UI stops reading it.

Source of facts: `technical-analysis.md` (sections 2, 4, 6).

## Required behaviour (flag-on behaviour, unconditional)

1. Router: `administration-users` route (`router.tsx:697-704`) renders `UsersManagementPage` with no `FeatureGuard`. `FEATURE_FLAGS` / `FeatureGuard` imports stay (other guards use them).
2. Settings > Administration tabs (`pages/settings/tabs.tsx`): "Users management" tab shown to Admin, Maintainer, Auditor with no flag condition; drop `isUserMgmtEnabled` from `AdminChildrenContext` and the context arg; update the comment at `tabs.tsx:32-34`.
3. Projects management: route `projects-management` (`router.tsx:105,623`) renders `ProjectsManagementFull` directly. Delete `ProjectsManagementPage.tsx` and `projectsManagement/ProjectsManagementDefault.tsx`. `AdminToolsCard` stays (used by `AdministrationPage`).
4. `ProjectsManagementFull.tsx`: "View" row action always added; remove flag from the memoized columns' dependency list.
5. `ProjectMembersManager.tsx:963-973`: "Details" always pushes `administration-users` with `query:{search}`; delete the else-branch and its "unavailable" toast. `hidden: !hasUsersTabAccess` stays. `toaster` import stays (used elsewhere).
6. `AssistantActions.tsx`: Share `isVisible` is owner-only.
7. `AnalyticsFilters.tsx`: `isAdminSearch = isAdmin || isAuditor`; drop the `useFeatureFlags` import if it becomes unused.
8. `useProjectDisplayNames.ts`: remove the flag early return and effect dependency; admins always resolve missing names.
9. `BudgetsManagementPage.tsx:206` (consumer the ticket did not name): `canViewUserCounts = isAdmin || isMaintainer`. Auditor stays excluded, so the users column behaves exactly as flag-on today.
10. Delete `FEATURE_FLAGS.USER_MANAGEMENT` (`constants/featureFlags.ts:21`), `isUserManagementEnabled` (`utils/featureFlags.ts:90`) and `useUserManagementEnabled` (`hooks/useFeatureFlags.ts:99`).

## Tests

- Delete flag-off tests: Members "unavailable" toast (`ProjectMembersDetails.integration.test.tsx`), Share-hidden (`AssistantActions.accessibility.test.tsx`), display-names flag-off case (`useProjectDisplayNames.test.ts`), auditor tab hidden-when-off (`tabs.auditor.test.tsx`), Budgets users-column flag-off (`BudgetsManagementPage.usersColumn.test.tsx`), `describe('isUserManagementEnabled')` in `utils/__tests__/featureFlags.test.ts`, and the flag-off setup/teardown in `AdminTablesPagination.integration.test.tsx` (the Projects case then runs against the always-full view).
- Remove every flag mock from the rest (10 `ProjectsManagementFull.*` tests, `tabs.*`, `AnalyticsFilters.test.tsx`, and the four `v1/config` seeds in the Assistants, Workflows and Skills list integration tests). Where the mock was the only content of a `vi.mock` factory or `mockAPI` call, delete the whole block and any imports it leaves unused. Tests must pass with no flag mock.
- No new tests required. Optionally one assertion that "View" appears in the Projects row menu, since always-on "View" has no coverage today (nice to have, not a criterion).

## Acceptance criteria

1. Admin, Maintainer and Auditor see the Users management tab; `/settings/administration/users` opens.
2. Users without those roles: access and visibility identical to today with the flag enabled (see Decisions).
3. Admin sees the full projects table with "View" per project and the membership pages; no simple view exists.
4. "Details" on a member opens Users management filtered by that member; no "unavailable" message or branch exists.
5. Assistant owner sees "Share".
6. Admin/Auditor analytics user filter uses admin user search.
7. Admin gets missing project display names resolved from the backend.
8. Behaviours 1-7 are unchanged when `v1/config` lacks the entry or has `enabled=false`; the UI never reads it.
9. Dead-code check, scoped as in Decisions: no `userManagement`, `USER_MANAGEMENT` (flag constant) or `UserManagementEnabled` in `src/` source or tests; no unused imports/variables/exports from lint and type-check.
10. Unit and integration tests pass.

## Non-goals

- Backend changes and the backend customer-config `features:userManagement` entry.
- Changes to role-based visibility or permissions (`canAccessUsersTab`, role checks inside pages).
- Adding a role guard (or any other new guard) to the Users route.
- Changing Budgets users-column visibility for Auditor.
- Editing historical docs under `docs/superpowers/tasks/**`.
- Refactoring other feature flags or `FeatureGuard`.

## Decisions

- No role guard added to the Users route, over adding one: the router has only the flag guard today (`router.tsx:697-703`), so the ticket's "other guards stay" matches nothing; AC2 ("same as today with flag enabled") controls, and a flag-on user already reaches the page by URL with only in-page role limits.
- Budgets users column becomes `isAdmin || isMaintainer`, over `canAccessUsersTab` (which adds Auditor): preserves current flag-on behaviour and the "no role visibility change" non-goal.
- AC9 is scoped to the flag's identifiers in `src/` source and tests, over a literal case-insensitive grep: `'user_management'` in `ActivityEventsPage.test.tsx:69,77,108,140` is a backend activity-domain value unrelated to the flag and stays; `docs/superpowers/tasks/**` is historical and excluded.
- Delete `ProjectsManagementPage` wrapper, route points at `ProjectsManagementFull` directly, over keeping a pass-through wrapper.
- Remove the `v1/config` seeds in the four list-page integration tests, over keeping them as harmless: they exist only for the old gate and AC8 says the UI no longer reads the entry.
- Delete emptied mock factories entirely, over leaving empty `vi.mock` blocks.

## Risks

- A missed gate hides a screen (ticket risk Medium). Mitigation: grep for the flag identifiers plus lint/type-check for unused symbols.
- Anyone logged in can now open the Users URL directly, as with flag-on today. A role guard would be a separate ticket.
