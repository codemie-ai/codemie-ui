# Technical Research

**Task**: users-management bulk-assign project default checkbox
**Generated**: 2026-10-15
**Research path**: codegraph

---

## 1. Original Context

Jira EPMCDME-15767 — UI part. In Users Management → Bulk Actions → Assign to Project dialog (src/pages/settings/administration/usersManagement/components/bulkPopups/AssignToProjectPopup.tsx) add a "Set as default project" checkbox. Backend contract (MR !4534): POST v1/projects/{project}/assignments body { users: [{user_id, is_project_admin}], set_as_default?: bool } — add set_as_default only when checked; response items now have is_default: bool; flag true allowed only for platform admin/maintainer else 403; errors 404/409/403 ("Cannot modify membership of a personal project"). Store: src/store/user.ts bulkAssignToProject(userIds, projectName, role, setAsDefault=false); toast when flag: "Assigned N user(s) to project and set as default". Pass canSetDefault = isAdmin || isMaintainer from src/pages/settings/administration/UsersManagementPage.tsx via UsersManagementBulkActions.tsx; checkbox hidden otherwise. Propose how to show error detail (response.parsedError from src/utils/api.ts) instead of generic toast (currently skipErrorHandling: true). Tests (Vitest+RTL): new AssignToProjectPopup test; extend src/store/__tests__/user.test.ts for bulkAssignToProject. No new deps.
Known findings to verify: existing `Checker` component (src/components/Checker) is an integration test-button, not a checkbox; a `Checkbox` component is used in bulkPopups/BulkResetBudgetsPopup.tsx. UsersManagementBulkActions is rendered only when isAdmin (UsersManagementPage.tsx ~line 411), so maintainers never see it. Also report: where a result type with is_default would live (if any), and how neighboring bulk popups/tests are structured (test mocking patterns for userStore, api).

---

## 2. Codebase Findings

### Existing Implementations
- `src/pages/settings/administration/usersManagement/components/bulkPopups/AssignToProjectPopup.tsx` — props `{isOpen, selectedUsers, onClose, onSave}`; react-hook-form + yup (`project`, `role`), `Controller` for `ProjectSelector` and `ProjectRoleSelector`; `onSubmit` calls `userStore.bulkAssignToProject(userIds, data.project, data.role)`, then `onSave()`; catch only `console.error`. Wrapped in `Popup` (`submitText="Assign"`).
- `src/store/user.ts` L636-656 `bulkAssignToProject(userIds, projectName, role)` — POSTs `v1/projects/${encodeURIComponent(projectName)}/assignments` with `{ users }` and `{ skipErrorHandling: true }`; `await response.json()` (result discarded); success `toaster.info("Assigned N user(s) to project successfully")`; catch -> `toaster.error('Failed to assign users to project')` and rethrow. Sibling `bulkUpdateUsersProjectRole` (L614) hits the same endpoint. The method's type signature lives in `UserStoreType` earlier in `user.ts` (not inspected).
- `src/pages/settings/administration/usersManagement/components/UsersManagementBulkActions.tsx` — props `{selectedUsers, onClearSelection, refresh, canManageBudgets?}`; renders `<AssignToProjectPopup selectedUsers isOpen onClose onSave />` with no extra props. Pattern for an optional capability flag: `canManageBudgets = false`.
- `src/pages/settings/administration/UsersManagementPage.tsx` — L88-89 `isAdmin = currentUser?.isAdmin ?? false`, `isMaintainer = currentUser?.isMaintainer ?? false`; L93 `canManageBudgets`. L411-418: `{isAdmin && <UsersManagementBulkActions ... canManageBudgets={canManageBudgets} />}` (also `hasSelection={isAdmin && selected.length > 0}` at L407). VERIFIED: bulk actions render only for admins, so maintainers never see them; `canSetDefault = isAdmin || isMaintainer` would be always equal to `isAdmin` at this render site unless the gate on L411 (and L407) is also changed. Whether to change it is a design question for spec.
- `Checker` (src/components/Checker): not opened; the used checkbox is `src/components/form/Checkbox.tsx` (`import { Checkbox } from '@/components/form/Checkbox'`), props `label, labelHint, hint, checked, disabled, error, onChange(checked: boolean)`; PrimeReact-backed, label via `htmlFor`.
- Result type: no type for the assignments response exists. `UserAssignedProject` in `src/types/entity/user.ts` already has `is_default: boolean` (user's project list, not the assignments response). Entity types live in `src/types/entity/{user,project}.ts`; `ProjectRole` enum in project.ts.

### Architecture and Layers Affected
Page (UsersManagementPage) -> feature component (UsersManagementBulkActions) -> popup (AssignToProjectPopup) -> Valtio store (`userStore`) -> `src/utils/api.ts`. Types in `src/types/entity/`.

### Integration Points
- `api.ts` `ResponseWithParsedError` (L98): `parsedError?: { message: string; details?: string | object; help?: string }`; `formatErrorMessage(body, includeHelp)` exported at L106.
- Existing precedent for surfacing server error: `createUser` uses `toaster.error(error?.parsedError?.message || 'Failed to create user')`; `setDefaultProject` same; `projectModelSettings.ts` `getErrorMessage` = `error?.parsedError?.details ?? error?.parsedError?.message ?? error?.message ?? fallback`.
- `src/utils/validationError.ts` `ValidationError.fromParsedError` handles field-level (422) details only.

### Patterns and Conventions
- Store methods catch, toast, rethrow; popup catches and does nothing visible (error handled in store) — see `BulkResetBudgetsPopup` ("error handled in store").
- Optional capability props defaulted false in `UsersManagementBulkActions`.
- Toasts use `toaster.info` for success (not `success`) in this store.
- Non-RHF popup `BulkResetBudgetsPopup` uses local `useState` + `Checkbox`; AssignToProjectPopup is RHF (a boolean could be a `Controller` field or yup `boolean()` in schema; `shouldUnregister: true`).
- Related precedent: `AddProjectPopup` (popups/) already has a "set as default" switch (EPMCDME-15112) and `userStore.setDefaultProject`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
Guides exist under `.ai-run/guides/` (not read in full): `patterns/form-patterns.md`, `patterns/modal-patterns.md`, `development/error-handling-patterns.md`, `development/api-integration.md`, `testing/testing-patterns.md`. AGENTS.md: tests only when asked (here the ticket asks).

### Architectural Decisions
None found inline.

### Derived Conventions
See Section 2 patterns.

---

## 4. Testing Landscape

### Existing Coverage
- `src/store/__tests__/user.test.ts` — exists; mocks `@/utils/api` default export `{get, post, put, delete, redirectHandler: null}` forwarding to `mockGet/mockPost/mockPut/mockDelete`; mocks `@/utils/toaster` default `{error, success, info}` as `vi.fn()`; mocks `@/utils/user`; uses `await import('@/store/user')` inside each test; `vi.clearAllMocks()` in `beforeEach`. Not checked whether it already covers `bulkAssignToProject` (likely not; blast radius lists only `user.createUser.test.ts` among others).
- No tests for AssignToProjectPopup, BulkResetBudgetsPopup or UsersManagementBulkActions (codegraph: none within 3 caller hops).
- Closest neighbor: `src/pages/settings/administration/usersManagement/components/popups/__tests__/AddProjectPopup.test.tsx` — mocks `@/components/Popup` (renders children plus submit/close buttons when `visible`), mocks `@/components/ProjectSelector/ProjectSelector` as a `<select data-testid="project-selector">`, mocks form Switch; uses `fireEvent`, `vi.clearAllMocks()`. Other tests in that dir: CreateUserPopup, UserDetailsPopup.*.
- Page-level: `src/pages/settings/administration/__tests__/UsersManagementPage.createUserButton.test.tsx`, `UsersManagementDefaultProject.integration.test.tsx`, `UsersManagementSpending.integration.test.tsx`.

### Testing Framework and Patterns
Vitest + React Testing Library, projects `unit` and `integration`. Note AssignToProjectPopup imports ProjectSelector from `@/components/ProjectSelector` (not `.../ProjectSelector/ProjectSelector`), so the mock path used in AddProjectPopup test may differ and `ProjectRoleSelector` (`../ProjectRoleSelector`) also needs mocking or real rendering.

### Coverage Gaps
AssignToProjectPopup, UsersManagementBulkActions, `bulkAssignToProject` (unverified).

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
`vite.config.ts` `test.projects` (unit/integration).

### Feature Flags and Deployment Concerns
`useBudgetManagementEnabled` gates `canManageBudgets`; no flag identified for set-default.

---

## 6. Risk Indicators

- UsersManagementPage L411/L407 gate bulk actions on `isAdmin`; `canSetDefault = isAdmin || isMaintainer` is effectively `isAdmin` there. Also the page-level `isMaintainer` variable already exists (L89).
- `skipErrorHandling: true` plus store catch currently swallows `parsedError`; 403/404/409 messages (incl. "Cannot modify membership of a personal project") are not shown. Existing precedent options: `error?.parsedError?.details ?? message` (projectModelSettings) or `.message` (createUser). `details` type is `string | object`, so a string guard is needed.
- AssignToProjectPopup is RHF/yup while the neighbor popup uses useState; mixing choices affects test setup.
- `bulkUpdateUsersProjectRole` shares the endpoint; should remain unaffected.
- Mock path mismatch for ProjectSelector in tests (see Section 4).
- No guide content read in depth; conventions from code.
- Speculative: a typed response (e.g. an `is_default` item type) may be wanted; no existing home beyond `src/types/entity/user.ts`/`project.ts`.

---

## 7. Summary for Complexity Assessment

The change touches a thin vertical slice: one popup (AssignToProjectPopup), its parent (UsersManagementBulkActions), the page (UsersManagementPage), and one store method (`bulkAssignToProject`), plus two test files (one new, one existing). Roughly 4 source files and 2 test files; no new dependencies, no config or routing.

Patterns are all precedent-backed: `Checkbox` from `components/form/Checkbox`, optional boolean capability props like `canManageBudgets`, store-level toast with `parsedError` as in `createUser`/`setDefaultProject`, and test mocking as in `user.test.ts` and `AddProjectPopup.test.tsx`. Novelty is low.

Main risks: the page renders bulk actions only for admins, making the maintainer part of `canSetDefault` unreachable unless the render gate changes (a scope question), and error-detail handling is a small design choice. Test coverage around these popups is absent, so the new popup test starts from scratch.

---

## 8. External References

None named by the task (the backend MR !4534 is quoted in the task context; not a readable path).
