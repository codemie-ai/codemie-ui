# EPMCDME-18146 Exact project member in User Management — Implementation Plan

**Goal:** Details on a project member opens Users with `search` = email and `user_id` = member id; the Users page highlights the matching row and shows a hint when none is loaded.

**Architecture:** `user_id` is a URL seed read once in `useUsersManagementFilters` (separate `useState`, not a filter key, never persisted or sent to `getUsers`). The page passes `isRowHighlighted` to the unchanged `Table`.

**Conventions:** Commit per task using the repository's existing convention. Tests: Vitest + Testing Library, `@/test-utils/integration` imported first (`.ai-run/guides/testing/testing-patterns.md`). Security (`.ai-run/guides/development/security-patterns.md`): `user_id` is untrusted query input. It is only compared with row ids, and is never rendered as HTML, put in `dangerouslySetInnerHTML`, or used in navigation (`location`, `href`, `window.open`).

## Task 1: Details navigation carries email and user id

**Files:** `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:998-1010`; test `projectsManagement/__tests__/ProjectMembersDetails.integration.test.tsx` (~45-72).

- Change the Details `router.push` query to `{ search: user.email || user.name || user.username, user_id: user.id }`. Send `user_id` only when `search` is non-empty. Keep `hidden: !hasUsersTabAccess` and the route name.
- Update the exact-push-arg assertions: email first, then name, then username fallback; `user_id` equals the member id; no `user_id` when all three are empty.

Test-first: yes — updated push assertion fails because the current query is `{ search: name }` with no `user_id`.

## Task 2: Hook reads `user_id` and exposes `highlightedUserId`

**Files:** `src/pages/settings/administration/usersManagement/hooks/useUsersManagementFilters.ts`; test `hooks/__tests__/useUsersManagementFilters.test.ts` (~89-100).

- Add `getFiltersFromUrl({ simple: ['user_id'], boolean: [], multiple: [] })` for the read, once at init in its own `useState`. Do not touch `USERS_FILTER_KEYS`, `UsersManagementFilters` or `FILTER_INITIAL_STATE`.
- Honor `user_id` only when the URL `search` is non-empty. Otherwise `highlightedUserId` is `null`.
- Return `highlightedUserId`. `handleFilterChange` clears it on both the reset and the apply branch. Filter reset and saved-filter apply go through `handleFilterChange`, so they clear it too.
- Tests: seeded `search`+`user_id` returns the id and filters have no `user_id`. `user_id` without `search` returns null. A `handleFilterChange` call (including reset) clears it. Stored filters never contain `user_id`. Re-check the existing seed tests still pass.

Test-first: yes — `highlightedUserId` is undefined until the hook returns it.

## Task 3: Highlight the row and show the unmatched hint

**Files:** `src/pages/settings/administration/UsersManagementPage.tsx:96` (destructure) and `:518-535` (above `Table`, pass `isRowHighlighted`); tests under `src/pages/settings/administration/__tests__/` (extend the existing `UsersManagement*.integration.test.tsx`).

- Pass `isRowHighlighted={(u) => highlightedUserId != null && u.id === highlightedUserId}`. `Table` is not changed.
- Render one non-blocking line above the table (e.g. "Selected user is not on this page, refine the search") only when `highlightedUserId` is set, `!isLoading`, and no `users` row has that id. It is plain text with no modal or error state, and `highlightedUserId` is never interpolated into it.
- Tests (mock `userStore.getUsers`; seed `window.location.search`):
  - The matching row has `data-highlighted` among lookalike rows, and no other row does.
  - No `user_id` means no highlight and no hint.
  - An unmatched id shows the hint and the plain list. The hint is hidden while loading.
  - Typing in the search box clears the highlight and the hint.
  - Security pin: a `user_id` such as `<img src=x onerror=alert(1)>` or `javascript:alert(1)` renders no injected element and no hint text containing it, matches no row, and does not call `router.push`, `window.open` or assign `location`.

Test-first: yes — no row carries `data-highlighted` and no hint renders until the page wires the hook value.

## Negative-constraint pass

- Design D, no backend change, no single-user view, no `getUserById` on the page: Tasks 1-3 only seed and highlight.
- `user_id` is not a filter and is not persisted or sent to `getUsers`: Task 2 (separate state, keys untouched), asserted in its tests.
- `user_id` is sent only with non-empty `search`: Tasks 1 and 2.
- Hint is not shown while loading and is not an error state: Task 3.
- No `Table` change, no scroll-into-view, no non-colour cue: Task 3 passes the existing prop only.
- Permissions, route name and the budgets seed unchanged: Task 1 keeps `hidden`; the hook change defaults to null for budgets URLs.
- `user_id` is never HTML, navigation or location: Task 3 security test.
- negative-constraints: all honored, none violated.
- arch-review plan_notes: the hook-state, `handleFilterChange`-clears and `user.id`-vs-`ProjectMember.user_id` notes land in Tasks 1-2.
