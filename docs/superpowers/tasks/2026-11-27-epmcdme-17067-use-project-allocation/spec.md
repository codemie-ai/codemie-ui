# EPMCDME-17067: Single "Use project allocation" action in the member Budget Override popup

## Problem

`MemberAllocationOverrideModal.tsx` shows a "Use project allocation" / "Undo" button on each category card (rendered by the shared `BudgetOverrideCategoryCard` when `onCategoryAction` is passed). Admins need one action that returns all overridden categories (Platform, CLI, Premium Models) to the project allocation together.

## Behavior

- Footer: one button at the bottom-left, on the same row as Cancel and Save Override, which stay bottom-right. The footer has no left slot today (`MemberAllocationOverrideModal.tsx:283-304`). (story AC1)
- Visibility: the button is shown only when the member has at least one category whose saved allocation is `allocation_mode === 'fixed'`. The check uses the saved allocations (`userAllocationsByCategory`), not the live clear set, so the button stays on screen after the click.
- Per-category buttons are gone in this popup: the modal stops passing `onCategoryAction`, and passes `hasActionRow={false}` to the card and the table (the existing prop; omitting it defaults to `true` and leaves an empty row). Dead handlers (`handleCategoryAction`, `handleRevertProjectAllocation`) are removed. The shared card and table are not edited. (story AC1)
- Click (label "Use project allocation"): the modal first stores a snapshot of the draft, the touched flags and the clear set for all three categories, then turns on a local "reset active" flag. Then:
  - each category with a saved fixed override gets draft hard and soft limits equal to the project budget's `max_budget` and `soft_budget` (as `handleUseProjectAllocation` does today, `:247-261`), joins the clear set, and has its touched flags and errors cleared. No capping by free capacity;
  - each category without a saved fixed override gets its draft set back to `initialDraft`, and its touched flags and errors cleared. It is not in the clear set and, equal to `initialDraft`, is not a changed category, so nothing is sent for it on Save. Any unsaved typed edits it had are kept only in the snapshot, until Undo.
- Snapshot scope: errors are not part of the snapshot; they are cleared on click and on Undo, and validation re-runs on the next edit or Save. The snapshot is taken once per reset cycle (the button offers the click only while the flag is off) and is dropped on Undo, Cancel/close and Save.
- Label rule: the button reads "Undo" while the reset-active flag is on, and "Use project allocation" otherwise. The flag is independent of the clear set, so Undo stays available after the admin edits or reverts a field. The flag turns off on Undo, Cancel/close, and Save (the modal closes after a successful Save, `:241`). This matches today's per-category Undo, which stays visible after later edits because `updateField` does not touch the clear set (`:196-202`).
- Undo: restores the snapshot taken at the click for all three categories (draft, touched flags, clear set), including unsaved typed edits made before the click, clears errors, and turns the flag off, so the label returns to "Use project allocation". (story AC4)
  - Undo restores the state before the click, not the state before the latest edit. Edits made after the click are discarded by Undo.
  - A category without a saved override gets its pre-click typed edits back. After Undo, Save treats such a category as an ordinary dirty override: it is validated and sent when its draft differs from `initialDraft`, as today.
- Staging: the click and Undo change only local state. Nothing is persisted until Save Override. Cancel or close discards everything (state resets on `[userId, visible]`, including the flag and the snapshot). (story AC6, AC7)
- Save: categories in the clear set are sent with `removeOverride: true` as today (`handleSubmit`, `:236`); they are skipped by validation as today (`:161`). Categories outside the clear set follow the existing rule: sent only when their draft differs from `initialDraft`. So a category without an override gets no clear call and no write after a reset.
- Edit after the click (story AC8a): typing in a field of a clear-set category removes it from the clear set; it stays an override with the typed values and is compared, validated and saved as an ordinary edit. The other categories stay reset and are cleared on Save. The button stays "Undo".
- Per-field revert after the click: `revertField` restores the field to its saved value (`initialDraft`, `:204`) and also removes the category from the clear set, so Save does not clear a category that visibly shows its saved override. Both fields must be reverted to restore the category fully; if only one is reverted, the other still shows the project value and Save writes it as an override. The admin can therefore clear 2 of 3 categories. The button stays "Undo".
- Edge case: if the admin edits or reverts every cleared category, the clear set is empty and the note disappears, but the button still reads "Undo". Clicking it restores the pre-click state. Clicking "Use project allocation" again is possible only after an Undo.
- "Resets on save" note: a text note rendered by the modal itself, below the table. It reads exactly "<Categories> will return to the project allocation when you save. Final limits are confirmed after saving." where <Categories> lists the categories in the clear set in table order: one category "Platform"; two "Platform and CLI"; three "Platform, CLI and Premium Models". It disappears when the clear set is empty. The shared card cannot render it: for `allocationState='pending-project'` the card shows no badge text, since `statusText` is set only for `override` and `mixed` (`BudgetOverrideCategoryCard.tsx:107-110`); a badge there would need an edit to the shared card, which is out of scope. The modal keeps passing `allocationState` as today.
- The button is disabled while saving. Existing limit editing, validation, reason field and Save Override are unchanged. (story AC8)

## Acceptance criteria

1. For a member with at least one saved fixed override, the popup shows exactly one "Use project allocation" button at the bottom-left of the footer and no per-category button. For a member with no saved fixed override, no such button is shown. (story AC1)
2. Clicking it sets the displayed hard and soft limits of every overridden category to the project budget's `max_budget` and `soft_budget`. Non-overridden categories show their initial values.
3. After the click the button reads "Undo", and keeps reading "Undo" after later edits or per-field reverts. Clicking Undo returns all three categories to the limits they had just before the click, including unsaved typed edits, discards edits made after the click, and returns the label to "Use project allocation". (story AC4)
4. The click and Undo do not call `onSubmit`. Save Override submits `removeOverride: true` for each category in the clear set. Cancel leaves saved allocations unchanged. (story AC6, AC7)
5. After the click, Save sends no clear call and no update for a category without a saved override, and Save is not refused by "Maximum available" validation for it. After Undo, a restored category with typed edits is saved as an ordinary override edit.
6. After the click, a note below the table reads "<Categories> will return to the project allocation when you save. Final limits are confirmed after saving.", with the categories in the clear set joined as "Platform", "Platform and CLI" or "Platform, CLI and Premium Models". The word "backend" appears nowhere in user-facing text.
7. After the click on "Use project allocation", typing a new value into the hard limit or soft limit input of one category card (no button click involved) keeps that category an override with the typed values and removes it from the clear set; the other overridden categories are still cleared on Save. The footer button stays "Undo". (story AC8a)
8. After the click on "Use project allocation", clicking the small "Revert" icon button (`aria-label="Revert"`) next to the hard limit input and then the one next to the soft limit input of the same category card restores both fields to the saved values and removes the category from the clear set; Save does not clear it. This is not the footer "Undo" button, which resets all categories at once. Each Revert button shows only while its field differs from the saved value, and each one reverts one field only.
9. If every cleared category has been edited or reverted, the note is gone and the button still reads "Undo"; Undo restores the pre-click state.
10. Editing limits and saving an override without using the button works as before. (story AC8)
11. Tests for the per-member reset flow are added to `MemberAllocationOverrideModal.test.tsx` and cover ACs 1 to 9 as listed under Tests. The existing 5 tests and `BulkBudgetOverrideModal.test.tsx` still pass.

## Tests

Added to `projectsManagement/components/__tests__/MemberAllocationOverrideModal.test.tsx`, requested by the user (overrides the default "no tests unless asked" rule). Vitest, Testing Library and `userEvent`, `vi.fn` for `onSubmit`, label queries as in the existing tests.

- Button visibility: one "Use project allocation" button and no per-category button for a member with a saved fixed override; none for a member without one. (AC1)
- Click: overridden categories show the project `max_budget` and `soft_budget`; a category without an override shows its initial values. (AC2)
- Undo: the label becomes "Undo", Undo restores pre-click values including unsaved typed edits, discards edits made after the click, and returns the label to "Use project allocation". The label stays "Undo" after an edit. (AC3)
- Staging: the click and Undo do not call `onSubmit`; Cancel does not call it either. (AC4)
- Save payload: after the click, Save sends `removeOverride: true` for each cleared category; nothing is sent for a category without an override and "Maximum available" validation does not block it; after Undo, a category with typed edits is saved as an ordinary override. (AC4, AC5)
- Note: its exact text for one, two and three categories; no "backend" in it. (AC6)
- Edit after click: typing in a limit input removes that category from the clear set and the note; the other categories are still cleared on Save. (AC7)
- Per-field revert: clicking the "Revert" icon button on both fields of a category removes it from the clear set; Save does not clear it. (AC8)
- Empty clear set: every cleared category edited or reverted, the note is gone, the button reads "Undo", and Undo restores the pre-click state. (AC9)

## Decisions

- The reset value is the project budget's `max_budget` and `soft_budget`, over a computed per-member share (story D1, D6, AC2, AC5). The story is UI-only; the backend sets a member's default allocation from the project budget and, with "Enforce member spend limits" on, from an equal split (`floor_cents((max - sum fixed)/n_equal)`; with enforcement off the hard limit equals the project max but the soft limit is still a per-member share). The UI cannot reproduce that without duplicating backend logic, so numbers shown can differ from the Members page after Save. — user
- The shown reset value is not capped by free capacity, over capping it. — user
- A "resets on save" note shows which categories the reset will clear, so the admin knows the final numbers are confirmed after saving. — user
- The note reads "<Categories> will return to the project allocation when you save. Final limits are confirmed after saving.", over wording that mentions the backend. — user
- The note is rendered by the modal below the table, over a badge on the card, because the shared card is not edited and shows no text for `pending-project`.
- One "Undo" on the same button returns all three categories, over per-card Undo and over no undo (story D2, AC4). — user
- Undo restores a snapshot of draft, touched flags and clear set taken at the click, over restoring the saved values (`initialDraft`). Unsaved edits made before the click come back (story AC4). — user
- Edits made after the click are discarded by Undo, over restoring the state before the latest edit. — user
- Errors are cleared on click and on Undo, over snapshotting them, because validation re-runs on the next edit or Save.
- Undo stays available after later edits and per-field reverts, over removing it on the next change. — user
- The label is driven by a local "reset active" flag, over deriving it from the clear set, so that Undo survives edits that empty the clear set. Chosen because the clear set shrinks on edit and revert by the rule below, while today's Undo stays visible after edits.
- The button is shown only when a saved fixed override exists, over always shown (story D5). Jira AC1 says "exactly one" with no condition; the story's scenario is a member with overridden categories. — user
- Non-overridden categories get no clear call and no write on Save; the reset restores their `initialDraft`, over sending `removeOverride` for them. A clear on a missing override is a harmless backend no-op but costs a rebalance. — user
- Edit of a cleared category removes it from the clear set, so it stays an override with the typed values (story D7, AC8a). — user
- Per-field revert also removes the category from the clear set, so Save does not clear a category that shows its saved override. — user
- The reset is staged in draft state and applied on Save, over persisting on click (Jira AC3; story AC7).
- The per-category reset is removed in the per-member popup only; the Bulk modal and shared card keep theirs (story NG1, AC9).
- No new prop is passed to the modal; the enforcement flag is not needed.
- Tests for the per-member reset flow are written as part of this ticket, over leaving them out under the default repo rule, because the ticket rewrites a flow that has no tests today. — user

## Non-goals

- No change to `BulkBudgetOverrideModal`, `BudgetOverrideCategoryCard` or `BudgetOverrideCategoryTable`. (story NG1, AC9)
- No change to the backend, the store (`clearMemberOverride`, `overrideMemberAllocation`) or the `ProjectMembersManager.handleOverrideMember` contract. (story NG2)
- No computed per-member share and no duplication of backend allocation logic. (story NG3)
- No change to validation rules, capacity calculation or the override reason field.
- No tests for the Bulk modal or the shared card; only the per-member modal gets new tests.

## Risks

- Deviation from the approved story, needs ticket-owner confirmation: the shown reset value is the project budget, not the member's share "as shown on the Members page after Save" (story D1, D6, AC2, AC5). The numbers can differ after Save.
- Deviation, needs ticket-owner confirmation: the button is hidden for members with no saved fixed override (story D5 said always shown; the PO proposed it, no user did). Jira AC1 has no condition.
- The "reset active" flag keeps the label "Undo" even when the clear set is empty (every cleared category edited or reverted). Undo then discards those edits as well and restores the pre-click state. This follows the stated wish that Undo stays after the next change.
- The modal now holds a snapshot of unsaved state; it must be dropped on Undo, Cancel/close and Save, or a later reset cycle could restore stale values.
- The note is not a per-card marker. If the ticket owner wants a badge on each card, the shared card must change (non-goal here).
- Not verified, browser check for the plan: that the per-field revert control appears on both fields of a reset category. It shows only when the draft differs from `initialDraft`; if the project value equals the saved value, no revert shows, but Undo remains available.
- Unrelated per-field revert gap: reverting only one field of a reset category leaves the other at the project value, and Save writes that as an override.
- The Bulk modal keeps per-category buttons, so two reset mechanisms exist. Whether Bulk moves to a single action is for the ticket owner; record it as a follow-up.
- Backend: the clear endpoint rebalances all members, so clearing 3 categories triggers up to 3 rebalances in sequence; a partial failure leaves some categories cleared (not covered by the review).
