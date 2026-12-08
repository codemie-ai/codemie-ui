# EPMCDME-15767 Bulk Assign "Set as default project" Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkboxes.

**Goal:** Add a "Set as default project" checkbox to Users Management > Bulk Actions > Assign to Project.

**Architecture:** The popup (react-hook-form + yup) gets a `setAsDefault` boolean field and passes it to `userStore.bulkAssignToProject`. The store adds `set_as_default: true` to the POST body only when the flag is set, and surfaces server error detail in a toast.

**Tech Stack:** React 18, TypeScript, Valtio, react-hook-form, yup, Vitest + RTL. No new dependencies.

**Spec:** none (inline requirements, Jira EPMCDME-15767; backend MR !4534).

## Acceptance criteria

- [ ] The Assign to Project dialog shows a "Set as default project" checkbox, unchecked by default.
- [ ] Submitting unchecked sends a body with no `set_as_default` key; the store is called with `setAsDefault` false.
- [ ] Submitting checked sends `set_as_default: true`; the store is called with `setAsDefault` true.
- [ ] Success toast: `Assigned ${n} user(s) to project and set as default` with the flag, otherwise the unchanged `Assigned ${n} user(s) to project successfully`.
- [ ] On failure the toast shows `parsedError.details` if it is a string, else `parsedError.message`, else `error.message`, else `Failed to assign users to project`; the error is rethrown.
- [ ] `UsersManagementPage.tsx` and `UsersManagementBulkActions.tsx` are unchanged.

## Global Constraints

- Use `Checkbox` from `@/components/form/Checkbox` (props `label`, `checked`, `onChange(boolean)`), not `Checker`.
- No `canSetDefault` prop. The checkbox is always visible.
- Keep `skipErrorHandling: true` in `bulkAssignToProject`.
- Code comments are in English. No new deps.
- **Commits:** the user said NOT to commit or push without their command. This overrides the per-task commit convention. Leave changes uncommitted (stage only task files if staging is needed) unless the user approves.

## Assumptions and notes (flag in the MR description)

- The checkbox is always visible because the dialog is reachable only by a platform admin (`UsersManagementBulkActions` renders only under `isAdmin`). The server 403 guards other roles.
- Maintainer access to Bulk Actions is deliberately NOT widened. That is a separate task.
- No role-based visibility test is added.
- The assignments response is still discarded (`is_default` is not consumed), so no new type is needed.

## Review Focus

- A non-string `details` (object) must fall back to `message`, then to the generic text (Task 1 tests).
- Unchecked must omit the key entirely, not send `false` (Tasks 1 and 2 tests).
- A 409 with a string detail must show that detail (Task 1 test).
- A network error with no `parsedError` must show `error.message` (Task 1 test).

---

### Task 1: Store `bulkAssignToProject` supports `setAsDefault` and error detail

**Files:**
- Modify: `src/store/user.ts` (method at ~L636-656, plus its `UserStoreType` declaration)
- Test: `src/store/__tests__/user.test.ts` (add `describe('bulkAssignToProject')`; reuse the file's existing `mockPost` and `toaster` mocks and its `await import('@/store/user')` pattern)

**Interfaces:**
- Produces: `bulkAssignToProject(userIds: string[], projectName: string, role: ProjectRole, setAsDefault = false): Promise<void>`. Match the existing parameter types in `user.ts`.

Test-first: yes — a `bulkAssignToProject` call with `setAsDefault` true expects a POST body containing `set_as_default: true`. It fails now because the 4th argument is ignored.

- [ ] **Step 1: Write the failing tests.** Cases:
  - Without the flag, the body has no `set_as_default` key (`not.toHaveProperty`) and the info toast is `Assigned 2 user(s) to project successfully`.
  - With the flag, the body has `set_as_default: true` and the toast is `Assigned 2 user(s) to project and set as default`.
  - A 403 with `parsedError.details` as a string shows that string in `toaster.error`.
  - A 409 with a string detail shows that string.
  - An object `details` falls back to `parsedError.message`.
  - With only `error.message` (network error, no `parsedError`), the toast shows that message.
  - With none of the above, the toast is `Failed to assign users to project`.
  - The error is rethrown (`rejects`) in every error case.
  - Reject `mockPost` with an object like `{ parsedError: { message, details } }`.
- [ ] **Step 2: Run and confirm RED.** `npx vitest run --project unit src/store/__tests__/user.test.ts -t bulkAssignToProject`. Expect failures on the flag body and error-detail cases.
- [ ] **Step 3: Implement.**
  - Add the `setAsDefault = false` parameter.
  - Build the body as `{ users, ...(setAsDefault && { set_as_default: true }) }`.
  - Choose the success toast by flag.
  - In the catch, compute the message as `typeof parsedError?.details === 'string' ? details : parsedError?.message || error?.message || 'Failed to assign users to project'`. Call `toaster.error`, then rethrow.
  - Update `UserStoreType`.
  - Keep `skipErrorHandling: true`.
- [ ] **Step 4: Run the same command and confirm GREEN.** Quote the `Test Files` line.

### Task 2: Popup checkbox wired to the store

**Files:**
- Modify: `src/pages/settings/administration/usersManagement/components/bulkPopups/AssignToProjectPopup.tsx` (yup schema, `defaultValues`, `onSubmit`, JSX)
- Create: `src/pages/settings/administration/usersManagement/components/bulkPopups/__tests__/AssignToProjectPopup.test.tsx`

**Interfaces:**
- Consumes: Task 1's `userStore.bulkAssignToProject(userIds, project, role, setAsDefault)`.

Test-first: yes — the popup renders a "Set as default project" checkbox, unchecked by default. It fails now because there is no such element.

- [ ] **Step 1: Write the failing test.** Use `usersManagement/components/popups/__tests__/AddProjectPopup.test.tsx` as the template (mock `@/components/Popup`, which renders children plus a submit button when `visible`). Differences:
  - Mock `@/components/ProjectSelector` (the index path the popup imports) as a `<select>` that calls `onChange`.
  - Mock `ProjectRoleSelector` likewise.
  - Mock `@/store/user` so `bulkAssignToProject` is a `vi.fn()` resolving.
  - Cases: (a) the checkbox with that label is rendered and unchecked; (b) submit without ticking calls the store with `setAsDefault` false; (c) tick, then submit, calls it with `setAsDefault` true.
- [ ] **Step 2: Run and confirm RED.** `npx vitest run --project unit <test path>`.
- [ ] **Step 3: Implement.**
  - Add `setAsDefault: yup.boolean().default(false)` to the schema and `setAsDefault: false` to `defaultValues`.
  - Add a `Controller` rendering `Checkbox` with `label="Set as default project"`, `checked={field.value}` and `onChange={field.onChange}`.
  - Pass `data.setAsDefault` as the 4th store argument.
  - Do not change the existing catch or `onSave` behavior.
- [ ] **Step 4: Run and confirm GREEN.**
  - Run the Task 1 test file as well.
  - Run `npx tsc --noEmit` as a type-check. Run it separately, not chained with other gates.

## Self-review

- Coverage: every acceptance line maps to Task 1 or Task 2.
- negative-constraints:
  - Omit `set_as_default` when unchecked: Tasks 1 and 2 tests.
  - No `canSetDefault`, no edits to the Page or BulkActions, no role-based test: honored; no task touches those files.
  - No `Checker`: Task 2 uses `Checkbox`.
  - No commit without the user's command: Global Constraints.
  - Keep `skipErrorHandling`: Task 1.
