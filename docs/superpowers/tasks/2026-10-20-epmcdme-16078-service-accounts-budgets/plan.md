# EPMCDME-16078 — Service accounts in project: budgets & analytics for project managers

## Context

Story: project managers must see the service accounts (Keycloak CLIENT_IDs, e.g. `api-scor-gits` in `SCOR-GITS`) of the projects they manage, with budget settings and usage/spend analytics; non-managers must be denied. Out of scope: linking accounts to projects, dedicated per-account budgets, new roles.

Exploration showed most of this already works because a service account is an ordinary user (`users.user_type = 'service_account'`) with an ordinary `user_projects` row:
- Members tab (`/settings/administration/projects/:name/members`) is reachable by project admins and already shows per-member **Budget Allocations** (spend/limit per Platform/CLI/Premium) via `GET v1/analytics/project-member-spending` (project-admin scoped, returns 0 rows for no usage, works without LiteLLM).
- Analytics page (`/analytics?projects=&users=`) is already row-scoped by `AccessFilter` (project admin sees all users of projects they administer; empty, not error, without Elasticsearch).
- `GET /v1/admin/users` already supports `filters={"projects":[X],"user_type":"service_account"}` and returns `user_type`.

Gaps:
1. UI has no notion of service accounts (`UserType = 'regular' | 'external'`), no way to isolate them, no "analytics for these accounts" entry point.
2. `GET /v1/admin/users` (`codemie/src/codemie/rest_api/routers/user_management_router.py:121`) only requires `authenticate` — any signed-in user can list another project's members/service accounts by `projects` filter (violates AC4/AC5).

Agreed design: **an "Account type" filter on the Members tab + link-out to the Analytics page**, plus backend hardening of the users list. New branches `EPMCDME-16078_*` from up-to-date `main` in both repos.

```
[Search] [Role ▾] [Budget usage ▾] [Account type ▾]
                              [✕ 2 selected | Bulk Actions ▾]
                                             ├ View analytics ↗
                                             ├ Change Role / Override budgets / …
│☑ api-scor-gits [Service account] │ Platform $12 / $300 │ ⋮ View analytics
│☑ api-other     [Service account] │ CLI       $0 / $600 │
```

## Backend (codemie) — users list hardening

File: `src/codemie/service/user/user_management_service.py` (`list_users`, ~line 352, next to the existing `platform_role == ADMIN` guard) — or the router, matching where that guard lives.

- If caller is **not** admin/maintainer/auditor and `filters.projects` contains a project the caller is not a member of → `ExtendedHTTPException(403)`.
  - Membership via existing `user_project_repository.get_project_names_for_user(session, requesting_user_id)` (already used by the admin-role guard).
  - Membership (not admin) because the Members tab is visible to all project members — keeps existing behaviour non-regressed.
- Unfiltered search (used by `UserEmailAutocomplete` → `store/user.ts:270`) stays allowed; per-row project names are already hidden by `filter_visible_projects_from_map`.
- Pass a real "privileged" flag into the service (router currently passes `is_applications_admin or is_auditor` as `is_project_admin`; add/compute `is_admin_or_maintainer or is_auditor` for the new check).
- Optional tidy: `_validate_user_type` error text (`user_management_service.py:1054`) says only regular/external although `service_account` passes — align message (helps local setup).

Tests (TDD, extend existing): `tests/codemie/rest_api/routers/test_user_management_router_authorization.py` and `tests/codemie/service/user/test_user_management_service_list_users_filter.py`:
- non-member filtering by foreign project → 403
- member filtering by own project → 200
- admin / maintainer / auditor any project → 200
- no `projects` filter (autocomplete) → 200

## Frontend (codemie-ui)

1. **Types/constants** — `src/types/entity/user.ts:51` add `'service_account'` to `UserType`; add `USER_TYPE_SERVICE_ACCOUNT` in `src/constants/index.ts` (next to `USER_TYPE_EXTERNAL`). Do **not** add it to `USER_TYPES` in `constants/user.ts` (that drives the Regular/External edit dropdown in `UserDetailsPopup`, which must not offer it).
2. **Filter** — `ProjectMembersFilters.tsx`: add `accountTypes: ('user' | 'service')[]` (default `[]` = all) and an "Account type" `MultiSelect` (Regular User, Service Account) in the filter row; include in `areFiltersEmpty` / Clear All.
3. **Data** — `ProjectMembersManager.tsx`: only Service Account → server-side `user_type: 'service_account'`; only Regular User → client-side exclusion (`user_type !== 'service_account'`) via the fetch-all path in `fetchUsers` / `tableSelection.onFetchAll`, so pagination/total/select-all stay correct; none or both → no filtering.
4. **Badge** — in the user cell of `ProjectMembersManager.tsx` (~229-241 pattern), show `StatusBadge` (`showDot={false}`) "Service account" when `user.user_type === 'service_account'`.
5. **Analytics link-out**
   - Generalise `src/utils/getAnalyticsMemberLink.ts` to accept `string | string[]` user ids. Pass the array straight into the `query` (typed `Record<string, string | string[]>`): `createSearchParamsString` emits repeated keys (`users=id1&users=id2`) and the Analytics page reads `users` via `searchParams.getAll` (`utils/filters.ts:148`). **Do not comma-join** — it would arrive as one bogus id.
   - Row menu "View analytics" already exists (enterprise-only, `ProjectMembersManager.tsx:762`); keep as-is for service accounts.
   - **Bulk "View analytics"** in `pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx`:
     - New first item in `bulkActionItems`: `{ title: 'View analytics', icon: <AnalyticsSvg …/>, href: getAnalyticsMemberLink(router, projectName, selectedUsers.map(u => u.id), analyticsBudgets), disabled: !budgetsLoaded }` — `NavigationMore` already supports `href`/`disabled` (same shape as the row item at `ProjectMembersManager.tsx:762`). Followed by the existing items (a divider after it is optional).
     - Only when `isEnterpriseEdition()`; the component already renders only for `canManageProject` with ≥1 selected.
     - New props from `ProjectMembersManager.tsx` (~906): the same budgets list + `budgetsLoaded` flag that the row item uses for the period (`memberBudgets`, effect at ~509), not the `budgets` prop used for allocations, so row and bulk links get the same period. Needs `useVueRouter` (as in the manager) or a prebuilt `analyticsHref` prop — prefer passing `analyticsHref`/`analyticsDisabled` from the manager to keep the bulk component router-free.
     - No validation popup; navigation only; selection kept.
   - No separate header button (replaced by the bulk item — one entry point for groups).
6. **Selection cap** — above `MAX_BULK_ANALYTICS_USERS` (100) the bulk "View analytics" item is disabled and shows an info icon (`NavigationItem.infoTooltip`) with "Select less than or equal to 100 members to view analytics". Accounts without usage show `$0.00`.

Tests (Vitest + RTL, co-located `__tests__/`): extend `projectsManagement/__tests__/` (pattern: `ProjectMembersSpending.test.tsx`):
- default shows every account and sends no `user_type`
- Account type = Service Account sends `user_type: 'service_account'`; = Regular User hides service accounts and keeps select-all/total correct (fetch-all path); Clear All resets it
- badge renders only for service accounts
- `components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx`: "View analytics" item present for enterprise with href containing `projects=<p>` and repeated `users=<id1>&users=<id2>`; absent for non-enterprise; disabled while budgets not loaded or above 100 selected, with the info tooltip "Select less than or equal to 100 members to view analytics"; existing items unchanged (order: View analytics first)
- `getAnalyticsMemberLink` unit test for array input (repeated `users` keys; string input unchanged)

## Reused pieces
- Backend: `user_project_repository.get_project_names_for_user`, `UserListFilters.user_type`, `UserRepository._apply_filters`, existing admin-role guard in `list_users`.
- UI: `userStore.getUsers` (user_type filter), `UserBudgetsCell`, `StatusBadge`, `MultiSelect`, `ProjectMembersBulkActions` + `NavigationMore` (`href` items, new `infoTooltip`), `getAnalyticsMemberLink`, `computeAnalyticsBudgetPeriod`, `isEnterpriseEdition`, `ProjectMembersFilters`.

## Verification

1. Backend: `make` targets per `.ai-run/guides/quality-gates.md` (ruff + targeted pytest for the two test files above).
2. UI: lint + `vitest` for `projectsManagement` tests; build.
3. Manual (local mode, no Keycloak/LiteLLM): `IDP_PROVIDER=local`, `ENABLE_USER_MANAGEMENT=true`, budget management on.
   - As admin: create local user `api-test`, set `user_type=service_account` (admin update), add to project `cost-management`; create a regular user as project admin of `cost-management` and another project `other`.
   - As project admin: Members tab shows `api-test` with badge and `$0.00 / …` allocations; Account type = Regular User hides it, = Service shows only service accounts; row "View analytics" opens `/analytics` filtered to project + id (empty data locally is expected).
   - Select 2+ members → Bulk Actions → "View analytics" opens `/analytics` with `projects=<p>&users=<id1>&users=<id2>` and the Users filter on the page shows both accounts preselected.
   - Check a large selection (up to 100) still produces a working Analytics URL; above 100 the item is disabled with the info tooltip.
   - As a user not in `cost-management`: `GET /v1/admin/users?filters={"projects":["cost-management"]}` → 403; autocomplete search still works.
   - Regression: default view identical to current Members list; Budgets tab unchanged.

## Out of scope / notes
- Keycloak `applications` → membership is written only at first login (`authentication_service.py:229`); later linking is via "Add User to Project" (Support/admin) — unchanged.
- Spend numbers require LiteLLM; usage analytics require Elasticsearch — not changed here.
