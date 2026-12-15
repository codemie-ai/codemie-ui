# EPMCDME-18103: "Set project budget as default" in the Members tab (codemie-ui)

## Goal

A project administrator can set the current project as the default project of one member (row Actions menu) or several selected members (bulk actions menu), without User Management. Uses the existing backend endpoint `POST /v1/projects/{projectName}/assignments/default`, body `{ user_ids: [1..100] }`, response `{ project, updated }`. The call is all-or-nothing and is not blocked in IDP mode. A request from a caller who cannot administer the project, and one that lists a non-member or unknown user, both get 404. A deactivated user gets 409. A project with no active budget gets 400, budget management off gets 403, and a personal project gets 400.

## Behavior

- Audience (story D3): the people who see the other member actions, that is `canManageProject` in `ProjectMembersManager.tsx:401` (platform admin or project admin), on a non-personal project, with an assigned budget. A maintainer who is neither platform admin nor project admin does not get the action, as they get no Unassign and no bulk bar. A platform admin does, whether or not they are a maintainer. (AC1, AC2, AC3, story AC1, AC2, AC3)
- New separate signal, `hasAssignedBudget` (boolean prop on `ProjectMembersManager`), passed by `ProjectDetailsPage` as `budgets.length > 0`. The page already fetches budgets for platform admins (`canViewBudgets`, `ProjectDetailsPage.tsx:113-116, 168`) and only withholds them from the manager (`:282-283`). The existing `budgets` and `onBudgetsChanged` props keep their exact current expressions. The manager derives `canSetDefaultProject = canManageProject && !isPersonal && !!hasAssignedBudget`. It does not read `showBudgets` or `canManageBudgets` (`ProjectMembersManager.tsx:407-408`).
- Isolation (AC9): the new flag feeds only the two new menu items. `showBudgets`, `canManageBudgets`, the budget column, spending load, the budgets dialog, "Override budgets" (`:977`, `:1191`) and `onBudgetsChanged` wiring are not touched, so they behave byte-for-byte as before for platform admin, maintainer, project admin and plain member.
- "Has an assigned budget" equals non-empty `budgets`: `listProjectBudgets` and the backend check use the same soft-delete filter (backend `project_budget_service.py:1204-1208`, `project_budget_repository.py:171-174`). Inactive-only budgets do not occur.
- Loading (AC8): `budgets` starts as `[]` (`ProjectDetailsPage.tsx:105`), so `hasAssignedBudget` is false while the first load is in flight and becomes true when it returns a non-empty list. The item does not appear and then disappear while budgets are loading. A failed fetch keeps the old value. A later refresh can return an empty list (the budget is unassigned in the budgets dialog, which calls `onBudgetsChanged`/`loadBudgets`); then `hasAssignedBudget` becomes false and the item hides, per AC3. No loading flag. (story AC8)
- Row menu: a new item in the `actions` column (`ProjectMembersManager.tsx:942-1005`), `hidden: !canSetDefaultProject`, no `membershipLocked` condition (story D2).
- Bulk menu: a new item in `ProjectMembersBulkActions.tsx`, shown on a new prop `canSetDefaultProject` (the bar itself is rendered only for `canManageProject`, `:1077`), not tied to `membershipLocked`.
- No project picker, no confirmation modal. Selecting the item sends the request directly for the current project. (story AC6)
- Limit: a named constant for 100 and one shared helper that checks the limit and builds the toast text, used by row and bulk. More than 100 selected shows an error toast naming the limit and sends no request. (story AC7, D4)
- Success: toast with the `updated` count from the response. Bulk selection is cleared through the existing `closePopup(true)` path. The row action only toasts. (story AC4)
- Rejection: error toast with the server message, falling back to a generic message. Nothing is shown as updated, and the selection is kept. (story AC5)
- New store method in `src/store/projects.ts` next to `bulkAssignUsersToProject`: `encodeURIComponent(projectName)`, rethrows, no toast. The component toasts. `userStore.setDefaultProject` and User Management stay untouched. (story AC9, NG4)
- Label "Set project budget as default" (story D1), a literal in both components.

## Acceptance criteria

- AC1: For a platform admin or project admin on a non-personal project with an assigned budget, the member Actions menu has "Set project budget as default".
- AC2: With the same conditions and a selection, the bulk menu has the same item.
- AC3: With no assigned budget, a personal project, budget management off, or a viewer who is neither platform admin nor project admin (a maintainer, a plain member), neither menu has it.
- AC4: On success a toast shows the updated count and the bulk selection is cleared.
- AC5: On rejection the error toast shows the server message, and the selection and list stay as they were.
- AC6: The request goes only to the current project, and no picker is shown.
- AC7: A selection over 100 shows the limit message and sends no request.
- AC8: No flicker while loading: the item is absent while budgets load and does not appear and then disappear during the load. A later refresh that returns an empty list hides it, per AC3.
- AC9: The User Management default-project flow and all other Members-tab items ("Override budgets", other menu and bulk-bar items, budget column, budgets dialog, `onBudgetsChanged` wiring) are unchanged for every role.
- Tests: extend the manager and bulk-bar suites per role (platform admin, maintainer only, project admin, plain member) for the new item visible and hidden, IDP-on still visible, success, error, over 100. Add a per-role check that the other items and `canManageBudgets`-driven behavior are identical to before (the platform admin without the maintainer flag still gets no "Override budgets" and no budget column). Add a test of the page passing `hasAssignedBudget` (false while loading, true once the list is non-empty with no intermediate hide, and false again after a refresh returns an empty list) and a `projectsStore` test for the new method.
- Plan note: click the item twice against the backend to check it is idempotent (same 200 and count); add no guard if so.

## Non-goals

- NG1: No backend change. (story NG1)
- NG2: No display of the current default project. (story NG2)
- NG3: No clearing of a default project. (story NG3)
- NG4: No change to User Management or `userStore.setDefaultProject`. (story NG4)
- No change to what any role sees of the other Members-tab items, and no change to the existing `budgets` / `onBudgetsChanged` props.
- No reset of `budgets` on project change (AR-1 fix skipped, see Decisions).
- No confirmation modal.

## Decisions

- D1: Label "Set project budget as default". (story D1)
- D2: IDP-managed mode keeps the action available. (story D2)
- D3: The action is shown to the same people who see the other member actions: platform admins and project admins, on a non-personal project with an assigned budget. Maintainers who are neither do not get it. (story D3, from parent D1, proposed by PO)
- D4: Selection over 100 is blocked in the UI with a message. (story D4)
- Gate on `canManageProject` plus an assigned-budget signal over gating on `canManageBudgets`: it matches D3 and includes platform admins, who do not get `budgets` passed today. — user, answers AR-2 (option B)
- Keep the AC9 constraint: "Override budgets" and all other Members-tab items stay unchanged for every role. — user, answers AR-2
- Make the AR-1 reset of `budgets` on project change conditional on a router-reuse check. — user
- Isolate the signal in a separate `hasAssignedBudget` prop over widening the `budgets` the page passes: widening would change `canManageBudgets`, the budget column and "Override budgets" for platform admins. — spec
- Skip the `budgets` reset on project change (AR-1 option C): the router-reuse check found no direct project-to-project navigation, and a rename push keeps the same project and refetches. — spec
- Rely on the `[]` initial value for AC8 over adding a loading flag: the flag is false while loading and true once a non-empty list arrives, with no intermediate hide; a later empty refresh hides the item per AC3. — spec
- Treat non-empty `budgets` as "has an active assignment" over adding an active-status filter: backend list and check use the same soft-delete filter.
- Store method rethrows without toasting and the component toasts, over the toast-inside-store style of `userStore.setDefaultProject`; no double toast.
- Single-member action sends `user_ids: [id]` to the same endpoint over a separate single-user endpoint.
- The 404 for a non-member is shown with the server message and not special-cased.

## Assumptions and risks

- Verified in backend (EPMCDME-18102 branch): endpoint auth is Ability WRITE (owner, admin, maintainer, project admin; `membership.py:295-300`, `_common.py:46-68`). A maintainer-only user could reach the endpoint, but the UI audience follows D3.
- Risk: `loadBudgets` swallows fetch errors (`ProjectDetailsPage.tsx:160-166`), so on failure the action is simply absent (or keeps its previous state on a refresh).
- Risk: `budgets` is not reset on project change; accepted because no direct project switch exists in the app. If one is added later, the flag could show stale for a moment.
- Risk: `ProjectMembersManager.tsx` is large with a long `actions` memo dependency list; the new flag joins it, and existing menu tests may need updates.
