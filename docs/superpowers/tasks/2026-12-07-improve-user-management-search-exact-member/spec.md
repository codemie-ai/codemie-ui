# EPMCDME-18146 — Exact project member in User Management

## Problem

*Details* on a project member (`pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:998-1010`) pushes `administration-users` with `query.search = name || email || username`. The Users page sends it as plain-text `search` to `v1/admin/users` (`store/user.ts:446`). Name search can return lookalikes (e.g. "Smith", "Smith2"), and the admin cannot tell which row is the member they selected. Backend matching is substring-based (user-confirmed) and cannot be changed or verified from this repo.

## Approach

The Users page stays a normal paginated, filtered list. No backend change, no new exact-id filter, no separate single-user view.

1. Details seeds `search` with the member's **email**, falling back to name, then username. The user confirmed that backend search matches the email field.
2. Details also adds the member's id (`user.id`, the `UserListItem` id, not a `ProjectMember` field) to the URL query as `user_id`. `user_id` is sent only together with a non-empty `search`. The seed-replaces-stored-filters rule (`useUsersManagementFilters.ts:48`) depends on `search` being set.
3. `useUsersManagementFilters` reads `user_id` once at init through the same URL helper as `getFiltersFromUrl`, and holds it in a separate `useState`. The hook returns it as `highlightedUserId`. The page does not re-parse the URL. The page passes `isRowHighlighted={(u) => u.id === highlightedUserId}` to `Table` (`components/Table/Table.tsx:63,127`), which styles the row and sets `data-highlighted`.
4. `user_id` is not a filter. It is not added to `USERS_FILTER_KEYS`, `UsersManagementFilters` or `FILTER_INITIAL_STATE`, and it is not persisted or sent to `getUsers`.
5. `handleFilterChange` clears `highlightedUserId`, and so do filter reset and applying saved filters. Manual search then behaves exactly as today.
6. **Hint.** When `highlightedUserId` is set, the first load has completed, the list is not loading, and no loaded row has that id, the page shows one non-blocking line above the table, e.g. "Selected user is not on this page, refine the search". It is not an error state and not a modal. The plain list still renders. It clears together with the highlight. A missing `user_id` shows no hint.
7. The matched row is not scrolled into view, and `Table` is not changed (see Non-goals).

### Known limits of the highlight (`Table.tsx`)

- `Table.tsx:92` gives the highlight the same background as a selected row and drops it when the row is selected. Ticking the matched row's checkbox therefore removes the highlight. This is accepted: the highlight is an arrival cue, not persistent state.
- `Table.tsx:123-125` returns early for rows with `_meta.customRender`, so the highlight is not applied to such rows. The Users list does not use that, so this is noted only.
- The cue is colour plus `data-highlighted`, with no non-colour or screen-reader cue. This is accepted (see Non-goals).
- The highlight colour is unproven against the selected-row colour in both themes. This needs a visual check.

## Pin vs highlight vs auto-open (evaluated)

- **Highlight (recommended).** `isRowHighlighted` already exists. Row order, pagination and the list contract stay untouched, and the admin sees the lookalikes beside the selected user. Weakness: if the match is not on the loaded page, nothing is marked. The hint (step 6) now covers that.
- **Pin to top.** Needs client-side reordering or a `getUserById` merge (`store/user.ts:477`). That breaks page size and total, can duplicate the row, and adds a second mechanism.
- **Auto-open `UserDetailsPopup`.** Exact even off-page, because the popup loads by id. But it opens a modal over the list, which changes navigation behaviour (AC5).

## Acceptance criteria

1. *Details* navigates to `administration-users` with `search` = email (fallback name, then username) and `user_id` = the member's id, the id sent only with a non-empty `search`.
2. On arrival, the row whose `id` equals `user_id` is visibly highlighted, including when lookalike rows (similar names, trailing numbers, substring email matches) are listed.
3. The highlighted row is the member whose *Details* was selected; no other row is highlighted.
4. Editing the search box or any filter, filter reset, or applying saved filters clears the highlight and the hint. Manual name and email search, debounce, saved filters and pagination behave as before.
5. Missing `user_id`: today's list, no highlight, no hint. `user_id` present but no loaded row matches (off-page or not in the list): the plain list plus the non-blocking hint, no error state. The hint is not shown while the list is loading.
6. `hasUsersTabAccess` gating, the route name and other navigation are unchanged. Other sources of `administration-users` (e.g. the budgets seed, `BudgetsManagementPage.tsx:178-183`) are unaffected.

## Non-goals

- No backend change and no new id or email filter on `v1/admin/users`.
- No separate single-user view and no `getUserById` use on this page.
- No reordering or pinning of rows, and no auto-opening of the details popup.
- No change to the search semantics, `getUsers` request shape, or stored-filter persistence.
- No change to permissions, routes or the Project Management Members tab beyond the Details navigation.
- No error state or blocking UI for an unmatched id.
- No scroll-into-view of the matched row, no non-colour or screen-reader cue, and no change to `Table`. — user

## Decisions

- Highlight the matching row over pinning it or auto-opening the popup. The question was how the selected user is made unmistakable.
- Seed `search` with email (fallback name, then username) over the name-first order. The user confirmed backend search matches email. — user, answers AR-2
- Carry the id as a separate `user_id` URL query held in the filters hook, not as a filter key. The question was how the id travels.
- Seed the list and highlight a row, with no single-user view (design D). — user
- Show a non-blocking hint when `user_id` is set and no loaded row matches, over a silent fallback. — user, answers AR-1
- Put the id in the URL query over router state, so it survives reload, back/forward and bookmarks. It is consistent with the `search` and `budgets` URL seeds, the id is not secret, and the email is already in `search`. The page reads it once at init. — user
- Skip scroll-into-view and any non-colour cue, leaving `Table` unchanged, over adding them. — user
- Accept that selecting the matched row drops the highlight (`Table.tsx:92`) over adding a selection-proof style.

## Open questions for the gate

1. Is the id and email in the URL acceptable under `.ai-run/guides/development/security-patterns.md` (not read)?
2. Service accounts shown in the Members tab may not appear in the Users list under default filters; Details on one would show the hint. Unverified.

## Risks and assumptions

- Result ranking of the backend search is unverified in this repo; it decides how often the off-page hint appears.
- The highlight colour versus the selected-row colour is unchecked in both themes (visual check).
- Tests: update the push-arg assertion in `ProjectMembersDetails.integration.test.tsx`, re-check `useUsersManagementFilters.test.ts`, and cover highlight and hint clearing on filter edit, plus the hint's loading guard.
- The URL is read once at init (`useUsersManagementFilters.ts:61`), so same-mount URL changes are not re-read; this matches today's behaviour.
