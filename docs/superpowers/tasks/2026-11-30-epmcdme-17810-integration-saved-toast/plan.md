# EPMCDME-17810: Integration saved toast stops covering row actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The "Integration saved" toast is one line and its auto-dismiss timer is not held by hover, so row actions stay reachable after a save.

**Architecture:** `toaster.success()` gains an optional per-call `stopOnFocus`, applied after the `defaultOpts` spread on both Toastify paths. `IntegrationsList.reportSavedRow` drops the second line of the row-visible message and passes `{ stopOnFocus: false }` to the three non-action saved calls.

**Tech Stack:** TypeScript, React, Vitest with Testing Library, toastify-js.

**Spec:** `docs/superpowers/tasks/2026-11-30-epmcdme-17810-integration-saved-toast/spec.md`

## Global Constraints

- Repository: `/home/streglo/work/codemie-ui` only. Do not touch `codemie-test-harness` or any other repository.
- `defaultOpts` (`src/utils/toaster.ts:47-58`), `successOpts`, toast positioning and CSS are unchanged.
- Default `stopOnFocus` stays `true` for every toast that does not pass the option.
- Commit per task using the repository's existing convention (ticket key `EPMCDME-17810` in the subject).

## Review Focus

- `success(text)` with no options must still send `stopOnFocus: true` to Toastify. Pinned by: none; the spec excludes a new `toaster.ts` unit test, so this is a known gap, reviewed by reading the diff.
- The filter-hidden explanation (no action, `IntegrationsList.tsx:198`) now loses its hover hold by design. Pinned by: Task 2, Step 1 (`options` equals `{ stopOnFocus: false }` in the filter-hidden test).
- The action variant (`:201`) receives no change, and its `duration: -1` means `stopOnFocus` has no effect there. Pinned by: Task 2, Step 1 (`options?.action` assertions remain unchanged).
- Saved-row text is exactly `Integration saved` in the row-visible and no-filter cases. Pinned by: Task 2, Step 1 (updated L577-579, L639-641, L652).

---

### Task 1: Per-call `stopOnFocus` in `toaster.success()`

**Files:**
- Modify: `src/utils/toaster.ts:99-101` (`SuccessOptions`), `src/utils/toaster.ts:190-209` (`success`)

**Interfaces:**
- Consumes: `defaultOpts`, `successOpts`, `ToastAction` (existing).
- Produces: `SuccessOptions { action?: ToastAction; stopOnFocus?: boolean }`. `toaster.success(text, { stopOnFocus: false })` sends `stopOnFocus: false` to Toastify on both branches. Omitted, it sends nothing and `defaultOpts.stopOnFocus` (`true`) applies.

- [ ] **Step 1: Add the field to `SuccessOptions`**

Add `stopOnFocus?: boolean` with a one-line comment: it applies to the no-action branch; the action branch has `duration: -1`, so the timer never starts.

- [ ] **Step 2: Apply it after the `defaultOpts` spread on both branches**

Destructure once in `success()` so both branches read the same value. Spread the key only when given, so an omitted option leaves `defaultOpts.stopOnFocus` in effect rather than writing `undefined`:

`...(stopOnFocus !== undefined && { stopOnFocus })`

Apply it at the no-action `Toastify({...})` call (`:194`) and the action `Toastify({...})` call (`:205`), placed after `...defaultOpts` and before `text`/`node`.

- [ ] **Step 3: Verify types and existing unit tests**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npx vitest run src/utils/__tests__/toaster.test.ts`
Expected: PASS, all existing cases. Quote the `Test Files` line in the report.

Test-first: no — no failing test applies. The spec excludes a new `toaster.ts` unit test, and the existing `toaster.test.ts` must keep passing unchanged. The behavior is pinned from the caller side in Task 2.

Commit per task using the repository's existing convention.

---

### Task 2: Saved-toast text, per-call option, and test assertions

**Files:**
- Modify: `src/pages/integrations/components/IntegrationsList/IntegrationsList.tsx:172`, `:187`, `:198` (`reportSavedRow`); `:201` is not edited.
- Modify: `src/pages/integrations/__tests__/IntegrationsList.integration.test.tsx:577-579`, `:639-641`, `:652`, `:698`
- Delete: `/tmp/epm17810.out` (outside the repository; cleanup only)

**Interfaces:**
- Consumes: `toaster.success(text, { stopOnFocus?: boolean; action?: ToastAction })` from Task 1.
- Produces: `toaster.success('Integration saved', { stopOnFocus: false })` at `:187`, and the same call shape at `:198`; `:172` becomes `toaster.success('Integration saved', { stopOnFocus: false })`.

- [ ] **Step 1: Update the test assertions first (they fail against current code)**

In `IntegrationsList.integration.test.tsx`:
- `:577-579` and `:639-641`: expect `toHaveBeenCalledWith('Integration saved', { stopOnFocus: false })`.
- `:652`: expect `toHaveBeenCalledWith('Integration saved', { stopOnFocus: false })`.
- `:698`: after the regex check, add `expect(options).toEqual({ stopOnFocus: false })`. The `options?.action` assertion stays.
- The `:606` and `:608` assertions for the action case stay as they are.

Test-first: yes — the updated assertions at `:577-579`, `:639-641` and `:652` fail now because the calls still pass the old text and no second argument.

- [ ] **Step 2: Run the test file to verify it fails**

Run: `npx vitest run src/pages/integrations/__tests__/IntegrationsList.integration.test.tsx`
Expected: FAIL in the updated saved-toast assertions. Quote the `Test Files` line.

- [ ] **Step 3: Change `reportSavedRow`**

- `:172`: text becomes `'Integration saved'`, and pass `{ stopOnFocus: false }`.
- `:187`: pass `{ stopOnFocus: false }` as the second argument.
- `:198`: pass `{ stopOnFocus: false }` as the second argument. The filter-hidden text at `:194-196` is unchanged.
- `:201-220` (action): no edit.
- `reportSavedRow`'s `useCallback` dependency list (`[applyFilters]`) is unchanged; no new reads are added.

- [ ] **Step 4: Run the test file and type check to verify they pass**

Run: `npx vitest run src/pages/integrations/__tests__/IntegrationsList.integration.test.tsx`
Expected: PASS. Quote the `Test Files` line.

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Delete the temporary Jira dump**

Run: `rm -f /tmp/epm17810.out && test ! -e /tmp/epm17810.out && echo removed`
Expected: `removed`.

Test-first: yes — the updated `toHaveBeenCalledWith` assertions in Step 1 must fail before Step 3 and pass after it.

Commit per task using the repository's existing convention.

---

## Notes for the Caller

- Scope follows `spec.md`. The `:198` filter-hidden toast loses its hover hold as a deliberate spec decision, and `spec.md` records it.
- Not planned here, by design: the browser or layout check of the toast against the first row's "More options" button (QA owns it), the lint and full suite gates (quality-gates owns them), and the Playwright test in `codemie-test-harness` (separate ticket).
