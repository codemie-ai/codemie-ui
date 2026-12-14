# Technical Research

**Task**: user-management project-members search navigation
**Generated**: 2026-12-07
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-18146 — Improve User Management search to identify the exact project member. Type: Task.

Summary: Ensure that the transition from Project Management's Members tab to User Management finds the exact selected user, even when other users have similar names.

Description: When an administrator selects *Details* for a project member, User Management opens with that member's name prepopulated in the search field. Names may not be unique, so the search can return multiple similar accounts, for example users whose surnames differ by trailing numbers. Use a unique identifier, such as the user ID or email, to identify the selected member. This will help administrators find the intended account without confusion.

Preconditions:
- The administrator can access Project Management and User Management.
- A project has at least one member.
- The administrator can open a member's details from the Members tab.

Scenarios of Use:
1. The administrator opens a project's Members tab.
2. The administrator selects *Details* for a member.
3. User Management opens with the selected member's identity preserved.
4. User Management identifies the exact user even if other users have similar names.

Affected Areas:
- Project Management: Members tab and *Details* action.
- Navigation from Project Management to User Management.
- User Management search and filtering.
- User identity lookup using a unique identifier such as user ID or email.

Acceptance Criteria:
1. Selecting *Details* for a project member carries the selected member's identity into User Management using a unique identifier where available, rather than relying only on a potentially non-unique name.
2. User Management identifies the exact selected user when other users have similar names, including names differentiated by trailing numbers.
3. The displayed user details correspond to the member whose *Details* action was selected.
4. Existing User Management search behavior for manually entered name and email queries remains available.
5. Existing access permissions and navigation behavior remain unchanged.

---

## 2. Codebase Findings

(Paths relative to `src/`. Stack: React/TS, Vite, Valtio, vitest.)

### Existing Implementations

Purpose A: from a project member, open User Management on that member.
- `pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:998-1010` — "Details" menu item; `router.push({ name: 'administration-users', query: { search: user.name || user.email || user.username } })`; `hidden: !hasUsersTabAccess` (line 421, `canAccessUsersTab(currentUser)`). The member `user` object has `id`, `name`, `email`, `username` in scope (same menu uses `user.id` for analytics link, line 992).
- Sibling seed: `pages/settings/administration/BudgetsManagementPage.tsx:178-183` builds a link to `administration-users` with `query: { budgets: budgetId }` (an ID-based URL seed).
- Route: `router.tsx:697` (id `administration-users`), `constants/routes.ts:93`, `constants/pageTitles.ts:117`.

Purpose B: Users page reads URL seed and filters list.
- `pages/settings/administration/usersManagement/hooks/useUsersManagementFilters.ts:28-33,36-52` — `USERS_FILTER_KEYS = { simple: ['search','platform_role'], boolean: ['is_active'], multiple: ['projects','budgets'] }`. If URL has `search` or `budgets`, URL filters replace stored filters (comment: seed "must show exactly that member"); otherwise saved filters from storage are used. Filter changes are persisted via `setFilters(FILTER_ENTITY.USERS_MANAGEMENT, ...)` (line ~75).
- `utils/filters.ts:182-208` `getFiltersFromUrl` — parses only keys declared in the schema; unknown params are ignored. `utils/filters.ts:41` `FILTER_ENTITY.USERS_MANAGEMENT`.
- `pages/settings/administration/usersManagement/constants.ts:18-32` — `UsersManagementFilters` {search, projects, budgets, platform_role, is_active}; `FILTER_INITIAL_STATE`.
- `pages/settings/administration/usersManagement/components/UsersManagementFilters.tsx:70-80,120` — search input bound to `localFilters.search`, applied after 500 ms debounce; typing replaces the seed. Manual name/email query path (AC 4).
- `pages/settings/administration/UsersManagementPage.tsx:96,110-117,215` — builds `effectiveFilters`, calls `userStore.getUsers({page, perPage, filters})`; also used for select-all fetch (line 143).
- `store/user.ts:435-475` `getUsers` — GET `v1/admin/users?page&per_page&search=<text>&filters=<json>`. JSON filters supported: projects, budgets, user_type, is_auditor/platform_role, is_active. No id/email-exact parameter exists in the UI client. Backend search semantics (substring vs exact) are outside this repo.
- `store/user.ts:477` `getUserById(userId)` -> `v1/admin/users/{id}` (single-user fetch; used by `UserDetailsPopup.tsx:131`, `ChangeOwnershipModal.tsx:82`, `ProjectOverviewSection.tsx:297`). `store/user.ts:279` `searchUsers` (assignment pickers, active only).
- `UserListItem` (`types/entity/user.ts:53-69`): `id`, `name: string|null`, `username`, `email`, ... Details popup: `usersManagement/components/popups/UserDetailsPopup.tsx`, opened by `UsersManagementPage.tsx` `handleOpenDetailsPopup` (a row action; Details from Project Management only filters the list, it does not auto-open the popup).

### Decisions Already in the Code
- Seed via URL query param, with seed replacing stored filters (`useUsersManagementFilters.ts:37-42`); same convention used for `budgets`. Alternative: router state. Recorded reason: comment at line 37-41.
- Seed value chosen as `name || email || username` (`ProjectMembersManager.tsx:1005`); reason: none found. Search is free-text only; identity is not carried as an ID.
- URL seed is parsed once at hook init (`useState(getSavedFilters())`, line ~55); later URL changes in the same mounted page are not re-read.
- Convention for URL-key additions: declare in `USERS_FILTER_KEYS` and `UsersManagementFilters`/`FILTER_INITIAL_STATE`; `getUsers` maps filter fields to query/JSON.

### Task Statements Checked Against the Code
- "User Management opens with that member's name prepopulated in the search field": holds (`ProjectMembersManager.tsx:1005`, `useUsersManagementFilters.ts`; test `ProjectMembersDetails.integration.test.tsx` expects `query: { search: 'Jane Doe' }`).
- "Search can return multiple similar accounts": unverified for backend semantics (search matching is server-side, outside repo); client sends `search` as plain text (`store/user.ts:446-448`).
- "Use unique identifier such as user ID or email": member object has `id` and `email` available (`ProjectMembersManager.tsx` menu scope); `GET v1/admin/users/{id}` exists; whether `v1/admin/users` accepts an id/email filter is unverified (backend not in repo; `mock-server/` not checked in depth).
- AC 4 (manual name/email search remains): keeps the `search` mechanism in place (`UsersManagementFilters.tsx`, `store/user.ts:446`), consumers: Users page, select-all fetch (`UsersManagementPage.tsx:143`).
- AC 5 (permissions/navigation unchanged): holds as current gate is `hasUsersTabAccess` (`:1009`), route name `administration-users`.

### Consumers of Changed Contracts
- `search` URL seed on `administration-users`: set by `ProjectMembersManager.tsx:1003-1006` only (searched `administration-users` and `search:` in src); read by `useUsersManagementFilters.ts` and tests `hooks/__tests__/useUsersManagementFilters.test.ts:89-100`, `projectsManagement/__tests__/ProjectMembersDetails.integration.test.tsx` (assert exact `push` args incl. `search`, lines ~45-72).
- `USERS_FILTER_KEYS` / `UsersManagementFilters` / `FILTER_INITIAL_STATE` consumers: `useUsersManagementFilters.ts`, `UsersManagementPage.tsx`, `UsersManagementFilters.tsx` (`checkEmptyFilters`, clear), `store/user.ts` `getUsers` filter typing (line 77-85), `BudgetsManagementPage.tsx:180` (budgets seed, shares same hook).
- `userStore.getUsers` consumers: `UsersManagementPage.tsx:143,215`; tests mocking it (`UsersManagement*.integration.test.tsx`, `ProjectMembersDetails.integration.test.tsx`).

### Architecture and Layers Affected
- Page/component (ProjectMembersManager, UsersManagementPage, UsersManagementFilters), hook (useUsersManagementFilters), util (utils/filters.ts), store (store/user.ts getUsers), types (`UsersManagementFilters`).

### Integration Points
- Backend `v1/admin/users` (list + `search`/`filters`), `v1/admin/users/{id}`. Router `administration-users`.

### Patterns and Conventions
- `useVueRouter`/`useRouter` wrappers, query-param filter seeds, Valtio `userStore`, debounced filter input (`useDebouncedApply`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (routing, state-management, api-integration, testing-patterns); not read in depth for this analysis; AGENTS.md says tests only when explicitly requested.

### Architectural Decisions
- None recorded beyond inline comment at `useUsersManagementFilters.ts:37-41`.

### Derived Conventions
- URL seeds supersede saved filters; filter fields declared centrally in the keys + constants.

---

## 4. Testing Landscape

### Existing Coverage
- `projectsManagement/__tests__/ProjectMembersDetails.integration.test.tsx` — Details push args (name/email/username fallback).
- `usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts` — URL seeds, stored-filter merge.
- `usersManagement/components/__tests__/UsersManagementFilters.test.tsx`; `__tests__/UsersManagement*.integration.test.tsx`.

### Testing Framework and Patterns
- Vitest + Testing Library; `@/test-utils/integration` imported first; `vi.mock('@/hooks/useVueRouter')`; `userStore.getUsers` replaced with mocks.

### Coverage Gaps
- No test for similar-name disambiguation; `store/user.ts getUsers` request-building not seen covered by a dedicated test (not verified).

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant.

### Configuration Files
- None relevant; routing in `router.tsx`.

### Feature Flags and Deployment Concerns
- `isEnterpriseEdition` gates only the analytics item; `hasUsersTabAccess` gates Details.

---

## 6. Risk Indicators

- Speculative: backend list endpoint's support for id/email filter is not verifiable in this repo; the UI client has no such param (`store/user.ts:435-475`).
- Existing `search` mechanism is kept for manual queries (AC 4); consumers listed in Section 2.
- Seed is parsed at hook init only (`useUsersManagementFilters.ts`); same-mount navigation behaviour unverified.
- Seeds replace stored filters and are then persisted via `handleFilterChange`; a new seed key interacts with `getSavedFilters` condition (`urlFilters.search || urlFilters.budgets`).
- Existing tests assert exact `push` query (`ProjectMembersDetails.integration.test.tsx`).
- `name` may be null (`UserListItem.name`), email is non-null by type.
- Email/ID in URL is visible in address bar/history (see `.ai-run/guides/development/security-patterns.md`, not read).

---

## 7. Summary for Complexity Assessment

The flow touches a small, well-contained surface: one navigation call in `ProjectMembersManager.tsx` (Details item), the Users page filter hook/URL schema (`useUsersManagementFilters.ts`, `constants.ts`, `utils/filters.ts`), possibly `UsersManagementPage.tsx`/`UsersManagementFilters.tsx` for display, and `store/user.ts getUsers` for request building. A same-shaped precedent exists (the `budgets` URL seed from `BudgetsManagementPage.tsx`), and `getUserById` already exists.

Technical novelty is low on the frontend. The main unknown is outside the repo: how the backend `v1/admin/users` treats `search` and whether it accepts an id/email filter. Member objects already carry `id` and `email`, so identity is available at the call site.

Test posture is good: existing unit/integration tests cover the Details push and URL seeding, and would need adjusting where they assert exact query args. No env/config/flag changes found.

---

## 8. External References

None named by the task
