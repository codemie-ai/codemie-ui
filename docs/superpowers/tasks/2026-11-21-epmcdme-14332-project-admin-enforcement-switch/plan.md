# EPMCDME-14332: Project admin enforcement switch with confirmation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the "Enforce member spend limits" switch to project admins and global admins, and require an explained confirmation before any change to it is saved.

**Architecture:** All work stays in `ProjectModal` (callers, store, types, backend untouched). Copy moves to one constants module, the switch field and the confirm lifecycle are extracted into their own files so `ProjectModal.tsx` shrinks toward the 300-line guide cap and `handleFormSubmit` stays under cognitive complexity 15.

**Tech Stack:** React, TypeScript, react-hook-form, Valtio, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-11-21-epmcdme-14332-project-admin-enforcement-switch/spec.md` (analysis: `technical-analysis.md` alongside).

Commit per task using the repository's existing convention (`.ai-run/guides/standards/git-workflow.md`: `EPMCDME-14332: <Capitalised summary>`). No push, no MR. Never skip the pre-commit hook; new `.ts`/`.tsx` files start with the license header copied from `ProjectModal.tsx:1-14`.

## Global Constraints

- Role check is `isUserProjectAdmin(user, project?.name)` from `src/utils/user.ts:19-33`; drop the `isMaintainer` term with a one-line comment (backend makes every maintainer `isAdmin`).
- `project.enforce_member_spend_limits === undefined` means unknown: no switch, payload sends `enforce_member_spend_limits: undefined`.
- Known stored value: keep the always-resend payload (`ProjectModal.tsx:172`); "changed" = form value differs from the stored prop.
- Confirmation is `ConfirmationModal` with `ButtonType.PRIMARY` and its own `confirmText` (default is "Delete"), rendered by `ProjectModal` as a sibling of the form `Popup`.
- Hint, OFF text and ON text live together in one constants module; existing hint wording is moved, not changed. OFF: members no longer capped one by one and can draw on the full project budget; project budget cap still applies; spend still tracked per member; members with their own fixed limit stay capped. ON: each member capped at their own limit (share of project budget, or fixed limit if they have one); members already over their limit are blocked right away; no count or list.
- Cancel restores only the switch via `setValue`, never `reset()`.
- No change to `ProjectDetailsPage`, `ProjectsManagementFull`, store, types or `codemie`.

## Review Focus

- Double click on Confirm: `onSubmit` called once (Task 3, Task 4).
- `onSubmit` rejects: confirmation closes, form stays open, next Save asks again (Task 3, Task 4).
- Project or `visible` changes while a confirmation is pending: pending dropped (Task 3).
- Stored value unknown (list-row fallback): no switch, no confirmation, no enforcement value sent (Task 2).
- Esc or mask click on the confirmation must not also hide the form popup beneath it (Task 4).

---

### Task 1: Move enforcement copy to constants and extract the switch field

**Files:**
- Create: `src/constants/projectEnforcement.ts`
- Create: `src/pages/settings/administration/projectsManagement/components/EnforceMemberSpendLimitsField.tsx`
- Modify: `src/pages/settings/administration/projectsManagement/ProjectModal.tsx:303-324`
- Test: existing `projectsManagement/__tests__/ProjectModal.test.tsx:748-818` (unchanged here)

**Interfaces:**
- Produces: `ENFORCE_HINT_ENABLED`, `ENFORCE_HINT_BUDGET_OFF`, `ENFORCE_CONFIRM_OFF`, `ENFORCE_CONFIRM_ON` (`{ header: string; message: string; confirmText: string }` for the last two), all `export const` strings/objects.
- Produces: `EnforceMemberSpendLimitsField: FC<{ control: Control<ProjectModalFormValues>; isBudgetManagementEnabled: boolean }>` rendering the existing `Controller` + `Switch` (same `id`, label, `disabled={!isBudgetManagementEnabled}`).

Test-first: no — behavior-preserving move; the existing hint tests at `ProjectModal.test.tsx:748-818` pin the unchanged wording and must still pass. (Export `ProjectModalFormValues` from `ProjectModal.tsx` as a type if the field needs it.)

- [ ] **Step 1:** Create the constants module. Hint strings are the two literals at `ProjectModal.tsx:313-314` verbatim; OFF/ON copy follows Global Constraints, `confirmText` is a non-delete label such as `'Turn off enforcement'` / `'Turn on enforcement'`.
- [ ] **Step 2:** Create the field component from the `Controller` block at `ProjectModal.tsx:304-323`, reading hints from the constants. Replace the block in `ProjectModal` with `<EnforceMemberSpendLimitsField ... />`; leave the surrounding `isEdit && isMaintainer && (...)` condition for Task 2.
- [ ] **Step 3:** Run `npx vitest run src/pages/settings/administration/projectsManagement/__tests__/ProjectModal.test.tsx`; expected: PASS.
- [ ] **Step 4:** Commit.

### Task 2: Role visibility and unknown stored value

**Files:**
- Modify: `src/pages/settings/administration/projectsManagement/ProjectModal.tsx:76-86,118,172,303`
- Test: `src/pages/settings/administration/projectsManagement/__tests__/ProjectModal.test.tsx`

**Interfaces:**
- Consumes: `isUserProjectAdmin(user: User | null, project?: string)`; `useSnapshot(userStore).user` may need `as User | null`.
- Produces: in `ProjectModal`, `storedEnforce: boolean | undefined = project?.enforce_member_spend_limits` and `showEnforceSwitch: boolean`, used by Task 4.

Test-first: yes — a global admin who is not a maintainer (`isAdmin: true, isMaintainer: false`) gets no enforce switch today, so the new visibility test fails.

- [ ] **Step 1:** Update the `describe` at `:748-818`: `beforeEach` sets `userStoreMock.user.isAdmin = true` (not `isMaintainer`), `afterEach` resets it; add `enforce_member_spend_limits: false` to the fixtures at `:763-771` and `:800-809`.
- [ ] **Step 2:** Add a new `describe('ProjectModal — enforce switch visibility and unknown value')` with cases (fixture has `enforce_member_spend_limits: false`, `name: 'existing-project'`; user mock gains `applicationsAdmin`): shown for maintainer (`isAdmin` and `isMaintainer` true), for global admin non-maintainer, for project admin whose `applicationsAdmin` includes `existing-project`; hidden for project admin of `other-project` and for a plain member; shown when flag off only if stored `true` (disabled). Unknown value (field absent): switch hidden and, after editing description and submitting, payload has `enforce_member_spend_limits === undefined` (use the file's `submit()` / `submittedPayload()` helpers).
- [ ] **Step 3:** Run the file; expected: new cases FAIL.
- [ ] **Step 4:** In `ProjectModal.tsx` compute `showEnforceSwitch = isEdit && storedEnforce !== undefined && isUserProjectAdmin(user as User | null, project?.name) && (isBudgetManagementEnabled || enforceMemberSpendLimits)`, replace the condition at `:303`, and at `:172` send `data.enforce_member_spend_limits` only when `isEdit && storedEnforce !== undefined`. Add the one-line maintainer comment. Keep `isMaintainer` for the CLI-analytics gate (`:86`).
- [ ] **Step 5:** Run the file; expected: PASS. Commit.

### Task 3: `useEnforcementConfirmation` hook

**Files:**
- Create: `src/pages/settings/administration/projectsManagement/hooks/useEnforcementConfirmation.ts`
- Test: `src/pages/settings/administration/projectsManagement/hooks/__tests__/useEnforcementConfirmation.test.ts`

**Interfaces:**
- Produces:

```ts
interface Options<T> {
  visible: boolean
  project: unknown // pending is cleared when visible or project changes
  submit: (payload: T) => Promise<void>
  onSubmitted: () => void // form reset()
  onCancelled: () => void // restore the switch
}
useEnforcementConfirmation<T>(o: Options<T>): {
  pending: { payload: T; nextValue: boolean } | null
  isConfirming: boolean
  request: (payload: T, nextValue: boolean) => void
  confirm: () => Promise<void> // rethrows submit errors, no catch
  cancel: () => void           // drops pending, calls onCancelled, never submit
}
```

Test-first: yes — the hook does not exist; tests below fail on import.

- [ ] **Step 1:** Write `renderHook` tests (pattern: `hooks/__tests__/useProjectsFilters.test.ts`): `request` sets `pending`; `confirm` calls `submit` once with the payload, then `onSubmitted`, then clears `pending`; two synchronous `confirm()` calls submit once (guard with a ref, state alone is too late); `submit` rejection clears `pending`, `isConfirming` returns to false, `onSubmitted` not called, promise rejects; `cancel` clears `pending`, calls `onCancelled`, not `submit`; rerender with a changed `project` or `visible: false` clears `pending`.
- [ ] **Step 2:** Run the file; expected: FAIL (module missing).
- [ ] **Step 3:** Implement the hook with `useState` for `pending`/`isConfirming`, a `useRef` in-flight guard, `try/finally` in `confirm`, and an effect on `[visible, project]` clearing `pending`.
- [ ] **Step 4:** Run the file; expected: PASS. Commit.

### Task 4: Confirmation step in `ProjectModal`

**Files:**
- Create: `src/pages/settings/administration/projectsManagement/components/EnforcementConfirmation.tsx`
- Modify: `src/pages/settings/administration/projectsManagement/ProjectModal.tsx` (`handleFormSubmit` `:150-177`, `isSubmitDisabled` `:180`, render tree)
- Test: `src/pages/settings/administration/projectsManagement/__tests__/ProjectModal.test.tsx`

**Interfaces:**
- Consumes: `useEnforcementConfirmation` (Task 3), `ENFORCE_CONFIRM_OFF/ON` (Task 1), `showEnforceSwitch` and `storedEnforce` (Task 2).
- Produces: `EnforcementConfirmation: FC<{ nextValue: boolean | null; isConfirming: boolean; onConfirm: () => void; onCancel: () => void }>` — wraps `ConfirmationModal` (`visible={nextValue !== null}`, picks OFF/ON copy, `confirmButtonType={ButtonType.PRIMARY}`, `confirmDisabled={isConfirming}`, `confirmTestId="enforce-confirm"`, `cancelTestId="enforce-cancel"`).

Test-first: yes — no confirmation exists today, so toggling and saving calls `onSubmit` immediately and the "not called before Confirm" test fails.

- [ ] **Step 1:** In `ProjectModal.test.tsx` add a local `vi.mock('@/components/ConfirmationModal', ...)` rendering header, message, children, `confirmText`, and two buttons using `confirmTestId`/`cancelTestId`, wired to `onConfirm`/`onCancel`, `confirmDisabled` honoured, returning `null` when `visible` is false. Leave the shared `Popup` mock untouched.
- [ ] **Step 2:** Add tests (project known, switch visible, admin user): toggle ON then submit shows ON text (`/blocked right away/i`) and `onSubmit` not called; toggle OFF shows OFF text (`/project budget cap/i`, `/fixed limit/i`); Confirm calls `onSubmit` once with the new `enforce_member_spend_limits`; double `fireEvent.click` on Confirm still one call (use a deferred `onSubmit`); rejecting `onSubmit` closes the confirmation, form still rendered, a second Save shows it again; Cancel: `onSubmit` not called, switch back at stored value, form open, edited description kept; toggled twice back then submit: no confirmation, `onSubmit` called.
- [ ] **Step 3:** Run the file; expected: new cases FAIL.
- [ ] **Step 4:** Create `EnforcementConfirmation`. In `ProjectModal`: build the payload as today, then in `handleFormSubmit` if `showEnforceSwitch && data.enforce_member_spend_limits !== storedEnforce` call `request(payload, data.enforce_member_spend_limits)` and return; otherwise `await onSubmit(payload)` then `reset()`. Extract the payload builder out of `handleFormSubmit` if complexity needs it. Hook options: `submit: onSubmit`, `onSubmitted: reset`, `onCancelled: () => setValue('enforce_member_spend_limits', !!storedEnforce, { shouldDirty: true })`. Pass `onConfirm={() => confirm().catch(() => {})}` with a comment that the callers already surface the error (the hook itself has no catch). Disable Save while `isConfirming`. Render `<EnforcementConfirmation>` as a sibling of `<Popup>` in a fragment.
- [ ] **Step 5:** Check the real `Popup`/`ConfirmationModal` stacking: Esc or mask click on the confirmation must call only `cancel`, not the form's `onHide`. If the real component hides both, stop the propagation in `EnforcementConfirmation`; add a test only if the mocks can express it.
- [ ] **Step 6:** Run the file, then `ProjectDetailsPage.test.tsx` and `ProjectsManagementFull.editFlow.test.tsx`; expected: PASS. Confirm `wc -l ProjectModal.tsx` is below its original 331 lines (target 300). Commit.
