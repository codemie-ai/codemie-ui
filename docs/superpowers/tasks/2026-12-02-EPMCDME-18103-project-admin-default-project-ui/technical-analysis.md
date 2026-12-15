# Technical Research

**Task**: project members default-project bulk-actions (EPMCDME-18103)
**Generated**: 2026-12-02
**Research path**: codegraph

---

## 1. Original Context

task_context (verbatim requirements, ticket EPMCDME-18103):
UI: "Set project budget as default" for one or several project members. Repo: codemie-ui only; backend EPMCDME-18102 already implemented (branch EPMCDME-18102-project-admin-default-project in C:\Users\Anton_Tomashevskyi\source\epam\codemie-dev\codemie; spec/plan in docs/superpowers/tasks/2026-12-01-EPMCDME-18102-project-admin-default-project/ there — read for the endpoint contract).
Story: As a project administrator, I want a "Set project budget as default" action for one member or several selected members in the Members tab of Project Management, so I can set my project as their default project without User Management.
Context: Members tab has a member Actions menu and a bulk actions bar; items depend on role and whether project has an assigned budget. Only User Management currently sets default project (platform admins/maintainers). Page already knows whether project has assigned budget and whether viewer administers the project.
AC1: Project admin, project with assigned budget, member Actions menu -> "Set project budget as default" available.
AC2: Same admin with >=1 members selected, bulk actions menu -> available.
AC3: Project without assigned budget, personal project, or budget management off -> action not available in either menu.
AC4: On success: confirmation with number of members updated; bulk selection cleared.
AC5: On rejection (e.g. user no longer a member): show error message, nothing shown as updated.
AC6: No project picker; only the current project is set as default.
AC7: >100 members selected -> user told the limit, no request sent.
AC8: Budgets still loading -> action must not appear then disappear.
AC9: Platform admin in User Management default-project setting works as before; other Members-tab menu items unchanged.
Out of scope: backend changes, showing current default, clearing default, changing User Management.
Decisions: label "Set project budget as default"; IDP-managed mode keeps action available; shown to same people who see other member actions; >100 blocked in UI with message.
Prior PO analysis (reusable as a hint, but verify against code): C:\Users\Anton_Tomashevskyi\source\epam\docs\EPMCDME-18068\EPMCDME-18103 sdlc-analysis-technical-analysis.md

---

## 2. Codebase Findings

### Existing Implementations

**Purpose: per-member action menu in the Members tab**
- `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:942-1005` — `actions` column builds `NavigationMenuItem[]`: "View analytics" (EE only, `disabled: !budgetsLoaded`), "Details" (`hidden: !hasUsersTabAccess`), "Override budgets" (`hidden: !canManageBudgets`), "Override models", "Unassign from Project" (`hidden` = creator || personal || !canManageProject || `membershipLocked`). Items use `hidden`/`disabled`. Dependencies array at `:1007-1028`.
- Flags in same file: `isAdmin`, `isProjectAdmin = !isAdmin && applicationsAdmin.includes(project.name)`, `canManageProject = isAdmin || isProjectAdmin` (`:398-401`); `isPersonal` (`:405`); `showBudgets = !!budgets?.length`; `canManageBudgets = showBudgets && (isMaintainer || canManageProject)` (`:407-408`); `membershipLocked = idpManagedEnabled || !isAppInfoLoaded` (`:335`).
- Selection: `useTableSelection<UserListItem>` (`:529`, `selected`, `clearSelection`); bulk bar mounted at `:1077-1090` only when `canManageProject`, passing `selectedUsers`, `canManageBudgets`, `membershipLocked`, `onClearSelection`, `refresh`, `onSuccess`.
- `memberBudgets` / `budgetsLoaded` (`:380-381`) is a separate fetch used only for the analytics link.

**Purpose: bulk actions bar**
- `src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx` — `bulkActionItems` (`:132-173`): "Change Role", "Override budgets" (if `canManageBudgets`), "Override models", divider, "Unassign from Project"; items are `{title, icon, onClick}` in `NavigationMore`. `ActivePopup = 'changeRole'|'unassign'|'overrideBudgets'`. `validateBulkAction` (`:81`) toasts permission errors. `closePopup(true)` = `refresh()`, `onClearSelection()`, `onSuccess?.()`. Returns null when `!canManageProject`, nothing selected, or no items (`:175`). Success/failure counts are toasted with `toaster.success/error` (override flow `:260-272`).
- Tests mounting it: `components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx`, `.membershipLock.test.tsx`, `ProjectMembersBulkActionsModelOverride.test.tsx`.

**Purpose: knowing whether the project has an assigned budget and its loading state**
- `src/pages/settings/administration/ProjectDetailsPage.tsx`: `budgets` state initialised to `[]` (`:105`); `canViewBudgets = isBudgetManagementEnabled && !isPersonalProject && (admin||maintainer||auditor||projectAdmin)` (`:113-116`); `loadBudgets` (`:160-166`) swallows errors; fetched only on Members tab when `canViewBudgets` (`:168-172`). Passed to the manager as `budgets={isMaintainer || isProjectAdmin ? budgets : undefined}` (`:282`). There is no loading flag: `[]` before the fetch is indistinguishable from "no budgets" (relevant to AC8).
- `project.budgets` (`ProjectListItem.budgets?: ProjectAssignedBudgetSummary[] | null`, `src/types/entity/projectManagement.ts:48`) exists on `ProjectDetail` type; whether `getProject` populates it was not verified.
- A platform admin who is neither maintainer nor project admin gets `budgets === undefined`, so `showBudgets`/`canManageBudgets` are false for them.

**Purpose: set default project (existing)**
- `src/store/user.ts:608` `userStore.setDefaultProject(userId, projectName)` -> `PUT v1/admin/users/{id}/projects/{name}/default`, `skipErrorHandling`, toasts "Default project set successfully" / `error.parsedError.message || 'Failed to set default project'`, rethrows. Sole caller: `usersManagement/components/UserProjectsTable.tsx:158-215` (radio per project row, `canManageProjects`). Nothing in `projectsManagement` reads or sets default.
- Sibling bulk store methods in `src/store/projects.ts`: `bulkAssignUsersToProject` (`:430`, POST `v1/projects/{name}/assignments`), `bulkRemoveUsersFromProject` (`:481`, DELETE same path, body `user_ids`). Both set `this.loading`/`this.error`, rethrow; no toast in store. No store method yet for the new endpoint.

**Purpose: endpoint contract (read from backend spec, `codemie/docs/superpowers/tasks/2026-12-01-EPMCDME-18102-.../spec.md`)**
- `POST /v1/projects/{projectName}/assignments/default`, body `{ user_ids: [1..100] }`, response `{ "project": <name>, "updated": <count> }`. All-or-nothing; members already default counted in `updated`. Accepted in IDP mode. Errors: non-member / unknown / deactivated user rejects whole request; requester who does not administer project gets 404; no active budget assignment 400; budget management off 403; personal project 400; 0 or >100 users rejected. Exact status codes for the non-member case were in omitted long lines, not confirmed.

**Other touched code**: `src/types/entity/user.ts` (`UserAssignedProject.is_default`, `UserListItem`), `src/utils/toaster.ts`.

### Decisions Already in the Code
- Menu items are gated inline in the same component by role/flag with `hidden`/`disabled` (manager) or by conditional array spread (bulk bar).
- Bulk "Override budgets" toasts counts via `toaster.success(\`... ${n} user(s) successfully\`)`; stores generally do not toast for bulk project methods, while `userStore.setDefaultProject` does.
- IDP mode: `membershipLocked` hides Change Role/Unassign; the task decision says the new action ignores it (consistent with backend having no IDP lock).
- Label "Set project budget as default" appears nowhere in the repo; related copy is "Set as default project"/"Default project" (`UserProjectsTable.tsx:87`).

### Task Statements Checked Against the Code
- "Page already knows whether project has assigned budget": holds only partly. `ProjectDetailsPage` fetches budgets, but passes them only to maintainer/project admin, with no loading state; `[]` is the pre-load value.
- "Shown to same people who see other member actions": the actions column renders for everyone; `canManageProject` (`isAdmin || isProjectAdmin`) gates the bulk bar and Unassign. Platform admin (`isAdmin`) vs project admin: AC1 names project admin only; backend 404s for requesters who do not administer the project (whether platform admins pass was not verified).
- "Budget management off -> not available": `canViewBudgets` already includes `isBudgetManagementEnabled`; the manager itself does not receive that flag.
- "Only User Management currently sets default project": holds (`UserProjectsTable.tsx` only).
- Backend contract: holds per spec read; the backend was not run.

### Consumers of Changed Contracts
- `ProjectMembersBulkActions` props: one consumer, `ProjectMembersManager.tsx:1079`; three test files mount it (see above).
- `ProjectMembersManager` props: consumer `ProjectDetailsPage.tsx:279`; tests in `projectsManagement/__tests__/` (BudgetPermissions, Details.integration, idpLock integration, ViewAnalytics.integration, Deactivated).
- `userStore.setDefaultProject`: unchanged; consumers `UserProjectsTable.tsx` and three `UserDetailsPopup.*` tests (mocked).

### Architecture and Layers Affected
Page (`ProjectDetailsPage`) -> container (`ProjectMembersManager`) -> bulk bar component (`ProjectMembersBulkActions`) -> valtio store (`projectsStore`) -> API (`api.post`) -> toaster.

### Integration Points
Backend endpoint above; `projectBudgetsStore.listProjectBudgets`; `appInfoStore` (IDP flag); `useBudgetManagementEnabled` hook.

### Patterns and Conventions
Valtio stores with `api.*`, `encodeURIComponent(projectName)`; `NavigationMore` items; `useTableSelection`; guides in `.ai-run/guides/` (state-management, api-integration, error-handling, component-patterns).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (architecture, patterns/state-management, development/api-integration, error-handling-patterns, testing/testing-patterns). Not read in detail; conventions derived from code.

### Architectural Decisions
None found specific to default project in UI.

### Derived Conventions
See Patterns above.

---

## 4. Testing Landscape

### Existing Coverage
- Bulk bar: the three `ProjectMembersBulkActions*.test.tsx` files. Manager: `projectsManagement/__tests__/ProjectMembers*.test.tsx` (listed above). Default project in User Management: `UserProjectsTable*.test.tsx`, `src/store/__tests__/user.test.ts:586`, `UsersManagementDefaultProject.integration.test.tsx` (per prior analysis, not re-verified).

### Testing Framework and Patterns
vitest + Testing Library, `vi.mock` for stores and toaster; helpers like `renderBulkActions`, `openBulkActionsMenu` in existing tests.

### Coverage Gaps
No test of a default-project item in Members tab (row or bulk); no store test for `projectsStore` default endpoint (none exists).

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
None.

### Feature Flags and Deployment Concerns
`useBudgetManagementEnabled` / `isBudgetManagementEnabled` (page), `isEnterpriseEdition()` (analytics item), `FEATURE_FLAGS.USER_MODEL_OVERRIDE`, IDP via `appInfoStore.idpManagedEnabled`.

---

## 6. Risk Indicators

- `ProjectMembersManager.tsx` is large (~1200 lines); `actions` memo has a long dependency list; regression surface for existing menu tests.
- Budgets have no loading flag and default to `[]` (`ProjectDetailsPage.tsx:105`); `loadBudgets` swallows errors. Speculative: AC8 may need a loading signal that does not exist today.
- `budgets` is undefined for platform admins who are not maintainers/project admins (`:282`); who sees the action depends on which signal is used.
- Task statement keeps an existing mechanism for the same purpose: `userStore.setDefaultProject` toasts "Default project set successfully" itself (see Existing Implementations); a new path has to avoid a double or mismatched toast.
- Backend rejects whole bulk >100; UI selection (select-all via `onFetchAll`) can exceed 100.
- Error-message source: `skipErrorHandling` and `parsedError.message` are used by the existing path; the sibling bulk methods do not toast.
- Non-member rejection status code not confirmed from spec lines read.

---

## 7. Summary for Complexity Assessment

The UI change sits in two components (`ProjectMembersManager` actions column and `ProjectMembersBulkActions` items), one store method for a new POST endpoint, and the gating signal that comes from `ProjectDetailsPage`. No new route or page. Layers: page, container component, bulk bar component, store, API client, toaster.

Technical novelty is low (sibling bulk store methods and menu items are templates), but the gating input is the main uncertainty: budget presence is available only through the page's `budgets` array, passed to a subset of viewers and with no loading indicator, so AC3 and AC8 touch the page-to-manager prop contract. Test posture: both components have existing suites to extend; no tests exist for default project in the Members tab.

Key risks: large container regression surface, loading-state signal for budgets, 100-member limit with select-all, toast ownership, and role semantics (project admin vs platform admin).

---

## 8. External References

- `C:\Users\Anton_Tomashevskyi\source\epam\docs\EPMCDME-18068\EPMCDME-18103 sdlc-analysis-technical-analysis.md` — resolved. Facts: line refs to the manager/bulk bar (consistent with code now, offsets differ slightly), `userStore.setDefaultProject` details, no tests for default item in Members tab, budgets loaded in page and manager, backend rejects >100.
- Backend spec `codemie/docs/superpowers/tasks/2026-12-01-EPMCDME-18102-project-admin-default-project/spec.md` — resolved (grep-read, not fully read). Contract: `POST /v1/projects/{projectName}/assignments/default`, body `{user_ids: string[1..100]}`, response `{project, updated}`, all-or-nothing, 400 no budget/personal, 403 budget mgmt off, 404 not administrator, no IDP lock.
