# EPMCDME-14332: Project admin enforcement switch with confirmation — Spec

Repository: `codemie-ui` only. Source of requirements: `story.md` (approved). Backend (`codemie`) is relied on as is.

## Intent

Project admins and global admins must be able to turn "Enforce member spend limits" on or off from the project edit form, and every such change (maintainer included) must be explained and confirmed before it is saved. Today the switch is shown to maintainers only (`ProjectModal.tsx:303`) and a change applies on Save with no warning.

## Approach

All work is inside `src/pages/settings/administration/projectsManagement/ProjectModal.tsx` plus new small siblings and tests. Both callers (`ProjectDetailsPage.tsx:335`, `ProjectsManagementFull.tsx:786`) already open the form for global admins and project admins, refetch the project, and forward `enforce_member_spend_limits`; they are not changed.

1. **Visibility.** Replace the `isMaintainer` term in the switch condition with `isUserProjectAdmin(user, project?.name)` from `src/utils/user.ts:19-33` (global admin, or admin of this project). The `isMaintainer` term is dropped with a one-line comment: the backend makes every maintainer `isAdmin` (analysis §2, `user.py:175-176`). The existing `isEdit` and budget-management gating (`isBudgetManagementEnabled || stored value true`, disabled when the flag is off, hint text) stays. (story AC1, AC7)
2. **Unknown stored value.** `project.enforce_member_spend_limits === undefined` means "unknown", not OFF: `ProjectsManagementFull.handleEditProject` falls back to the list row when the detail fetch fails (`:463-473`) and that row omits the field. In that case the modal does not offer the switch and sends `enforce_member_spend_limits: undefined` (dropped by JSON, so the backend leaves enforcement alone), instead of the `!!` coalescing at `:118` and the always-resend at `:172`. No confirmation can be bypassed, because no enforcement change can be sent. Callers are not changed.
3. **Confirm step before submit.** In the submit handler, when the switch is visible and its value differs from the known stored value, do not call `onSubmit` yet: keep the validated payload as pending and show a `ConfirmationModal` (sibling of the form `Popup`, rendered by `ProjectModal`). OFF text covers AC2, ON text covers AC3, with a non-delete confirm label (the component defaults to "Delete") and `ButtonType.PRIMARY`. (story AC2, AC3, AC4)
4. **Confirmation lifecycle.** One extracted unit (hook or small component, outside `handleFormSubmit`) owns the pending payload, an "is confirming" flag, confirm and cancel:
   - Confirm is disabled (`confirmDisabled`) while `onSubmit` is awaited, so a double click sends one update. `onSubmit` is awaited in try/finally; no catch of its own (callers keep their error handling). On success: existing `reset()`. On rejection or any outcome: pending is cleared and the confirmation closes; on rejection the form stays open with the switch as the user set it, so the next Save asks again. Save in the form is disabled while confirming.
   - Pending is cleared when `visible` or `project` changes.
   - Cancel closes only the confirmation, drops pending and restores the switch with `setValue` to the stored value; no form `reset()`, so other edits stay. `onSubmit` is not called. (story AC5, D4)
5. **Unchanged switch.** No confirmation when the switch equals the stored value; `onSubmit` is called as today. (story AC6)
6. **Always-resend payload** for a known stored value (`:172`) is kept: the confirm step sits in front of it, so no caller or backend contract changes.

Ruled out: confirmation in the two callers (duplicates logic; the callers' tests mock the modal, so regressions would be invisible); dropping the always-resend for known values and sending only on change (the backend re-syncs member allocations when the value is sent and differs, so this changes when re-sync runs, which NG3 forbids and which belongs to the backend and product owners); hiding the switch for non-maintainers and asking them via API only (contradicts D5); making callers refuse to open the form when the detail fetch fails (blocks every other edit).

## Constraints

- Copy: the story fixes the meaning, wording is the developer's (D3). The switch hint (`:313`), the OFF text and the ON text live together in one constants module so they cannot drift apart. OFF text states: members are no longer capped one by one and can draw on the full project budget; the project budget cap still applies; spend is still tracked per member; members with their own fixed limit stay capped. ON text states: each member is capped at their own limit (their share of the project budget, or their fixed limit if they have one); members already over their limit are blocked right away, with no count or list (D1). Existing hint wording is moved, not changed.
- `ProjectModal.tsx` is 331 lines against the 300-line guide cap and `sonarjs/cognitive-complexity` is capped at 15 (`.eslintrc.cjs:162`): the lifecycle in 4 and the copy are extracted, not added to `handleFormSubmit`.
- Follow `.ai-run/guides/patterns/modal-patterns.md` for the confirmation; no new dependency.

## Testing

In `projectsManagement/__tests__/ProjectModal.test.tsx` (the caller tests mock the modal and stay untouched). The file's `Popup` mock ignores `footerContent`, so `ConfirmationModal` buttons are unreachable there: mock `ConfirmationModal` locally. The mock renders header, message, children, confirm text and both buttons (via `confirmTestId` / `cancelTestId`), and returns null when not visible.
Existing enforce-hint tests set only `isMaintainer = true` (`:751`) and one fixture omits the field (`:799-810`): they are updated to the production shape (`isAdmin` true, `enforce_member_spend_limits` present).
Cases:
- Visibility: shown for maintainer, global admin who is not a maintainer, project admin of this project; hidden for project admin of another project and for a plain member; flag on/off.
- Unknown stored value: switch not shown; editing another field calls `onSubmit` with `enforce_member_spend_limits: undefined` and no confirmation.
- OFF and ON each show their own explanation, asserted by key phrases (OFF: project budget cap, fixed limit; ON: blocked right away), not exact wording; `onSubmit` is not called before Confirm.
- Confirm calls `onSubmit` once with the changed value; a double click on Confirm still calls it once; on rejection the confirmation closes and the form stays open.
- Cancel does not call `onSubmit`, restores the switch, keeps the form open and other edits.
- No confirmation when the switch is unchanged (including toggled twice back).

## Acceptance criteria

- AC1: A project admin of the project, a global admin or a maintainer sees the enforcement switch in the edit form when budget management is enabled and the stored value is known, and can change it. (story AC1)
- AC2: Turning enforcement OFF and saving first shows an explanation that members are no longer capped one by one and can draw on the full project budget, that the project budget cap still applies, that spend is still tracked per member, and that members with their own fixed limit stay capped; nothing is saved until the user confirms. (story AC2)
- AC3: Turning enforcement ON and saving first shows an explanation that each member is capped at their own limit (their share, or their fixed limit if they have one) and that members already over their limit are blocked right away; nothing is saved until the user confirms. (story AC3)
- AC4: On Confirm, the existing update call is made once with the new value (storage, re-application and audit are existing backend behavior). (story AC4)
- AC5: On Cancel, nothing is saved, the form stays open, the switch returns to its stored value, other edits remain. (story AC5)
- AC6: Saving without changing the switch shows no enforcement explanation. (story AC6)
- AC7: A user who is not a maintainer, global admin or admin of this project is not offered the switch; direct API changes remain rejected by the unchanged backend check. (story AC7)
- AC8: When the stored value is unknown, the form does not offer the switch and saving does not send an enforcement value, so enforcement cannot change without a confirmation.

## Non-goals

- Distribution editing, member limits and maintainer-only budget actions (delivered by EPMCDME-13959/13962/15234/16071). (story NG1)
- Showing how many or which members will be blocked on ON. (story NG2)
- Any change to what enforcement does or to re-sync behavior. (story NG3)
- Per-category or per-member switches; a maintainer lock on the switch. (story NG4)
- Notifications or approval flow. (story NG5)
- Global budgets and the platform-wide budgets screen. (story NG6)
- Changes to `codemie`, to `ProjectDetailsPage` / `ProjectsManagementFull`, to the store or types, or to the always-resend payload for a known stored value.
- Sending the enforcement value only when it changed.

## Decisions

- D1: ON explanation is a general warning, without the number of blocked members. — user
- D2: Only the enforcement switch for project admins and the confirmation explanation stay in scope. — user
- D5: Global admins who are not maintainers see the switch and the explanation, same as project admins. — user
- D4: Cancel closes only the confirmation, restores the switch to the stored value and keeps the form open with other edits.
- D3: The confirmation is a `ConfirmationModal` opened by `ProjectModal` after Save, over the form, not a separate inline panel in the form; wording written by developers.
- Role check is `isUserProjectAdmin(user, project?.name)` read in `ProjectModal`, over a fifth inline copy of the predicate or a new prop from the callers; the `isMaintainer` term is dropped because every maintainer is `isAdmin`.
- An undefined stored value means "unknown" and the modal omits the field, over coalescing it to OFF, because the coalesced value bypassed the confirmation on the list-row fallback.
- Unknown stored value hides the switch, over showing it disabled with no known value; a product-level call, recorded as a risk below.
- The always-resend of a known stored value is kept, over sending only on change, because the re-sync on every save is pinned by NG3.
- "Changed" is measured against the known stored `project.enforce_member_spend_limits`, over comparing with dirty state, so toggling twice back to the stored value shows no confirmation.
- The pending payload, confirming flag, confirm and cancel live in one extracted unit, over inline code in `handleFormSubmit`, so a double click, a rejection and a project change have defined outcomes.
- Cancel restores the switch with `setValue`, over `reset()`, so other edits survive.
- The hint, OFF text and ON text live in one constants module, over wording inside the component.
- Tests mock `ConfirmationModal` in `ProjectModal.test.tsx` over rewriting the shared `Popup` mock, to leave the other tests in the file untouched.

## Risks

- The detail fetch failing on the list path hides the switch for project admins and global admins, which is narrower than AC1 for that degraded case; the alternative (disabled switch) is a product call.
- A form holding a stale known value still resends it on unrelated saves and can overwrite another admin's concurrent change without a confirmation; fixing it means send-on-change, a backend and product decision (NG3).
- The backend treating an omitted enforcement value as a no-op was read in `project_service.py:362,382,402,423` by the review, not re-read for this spec.
- Role rule differs between callers for opening the form (the list also requires project membership); the stricter caller gate still applies. If a read-only role (auditor) is `isAdmin`, the shared helper shows it the switch.
- Check at implementation: `useSnapshot(userStore).user` may need a cast for `isUserProjectAdmin`; Esc or a mask click on the confirmation must not also hide the form popup beneath it.
- File length and complexity lint caps on `ProjectModal.tsx`.
