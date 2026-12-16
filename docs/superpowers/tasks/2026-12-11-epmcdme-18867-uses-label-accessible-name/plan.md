# EPMCDME-18867 Uses Label Accessible Name Implementation Plan

> For agentic workers: use superpowers:subagent-driven-development or superpowers:executing-plans. Commit per task using the repository's existing convention.

**Goal:** `MarketplaceUsesLabel` accessible name equals its visible text; exact count stays in the tooltip only.

**Spec:** `spec.md` (same dir). **Stack:** React, Vitest, Testing Library.

## Preconditions (flag to the user, do not act on them)

- Implementation must run on a branch that contains EPMCDME-18070 (`origin/EPMCDME-18070_use-shared-uses-label`, MR !2407). The current branch (`EPMCDME-17879_fix-issue`, main-based) does not. The plan must not switch branches itself. If the current branch lacks the 18070 work, stop and ask the user which branch to use.
- Planner could not run git. Before editing, the implementer verifies on the working branch: (a) `StatusLabel.tsx` and `WorkflowCard.tsx` render `MarketplaceUsesLabel`, (b) neither sets its own `aria-label` for the uses count. If either fails, stop and report; do not patch StatusLabel in place (spec AR-2).
- If the 18070 consumers are absent, Task 2 steps for StatusLabel, WorkflowCard and the integration test are skipped and reported, not improvised.

## Global Constraints

- No change to `formatMetricCount` / `formatExactCount` (`src/utils/helpers.ts`).
- No change to `HostedUsesLabel` or `AssistantDetailsProfile`.
- No visual or tooltip-mechanism change (keep `data-tooltip-id="react-tooltip"`).
- No `aria-description` or sr-only exact count (architecture finding AR-1 accepted: exact count only in tooltip).
- No edits to 18070 story/plan documents.

## Task 1: Shared label uses visible text as its name

**Files:** Modify `src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx:26-40`; Test `src/components/MarketplaceUsesLabel/__tests__/MarketplaceUsesLabel.test.tsx`.

Test-first: yes — a test asserting `getByRole('status')` has `aria-label` equal to its `textContent` (for counts 1, 4, 1234) fails today because the label is "N total use(s)".

- [ ] Update the test: label queries use visible text ("1 use", "1.2K uses", "4 uses"); `data-tooltip-content` assertions keep "1 total use", "1,234 total uses", "4 total uses"; add the aria-label equals textContent test (guards drift). Run this file; expect failure.
- [ ] In the component, compute `visible` once (compact count plus ' use'/' uses', same plural rule `count !== 1`) and use it for both the `aria-label` and the rendered child; keep `exact` for `data-tooltip-content` only. Update the doc comment at l.25 to say the name equals the visible text.
- [ ] Run this test file; expect pass.

## Task 2: Update consumer test assertions

**Files (Test only):** `src/pages/applications/hosted/HostedApplicationCard.test.tsx:110`; `src/pages/assistants/components/AssistantList/AssistantCard/__tests__/StatusLabel.test.tsx`; `WorkflowCard.test.tsx` (18070 branch); `src/pages/workflows/WorkflowsListPage.integration.test.tsx` (18070 branch; locate with Grep for `total use`).

Test-first: no — assertion updates only; they pass once Task 1 lands.

- [ ] Replace every `getByLabelText('<N> total use(s)')` and `queryByRole('status', { name: /total uses?/i })` with the visible text (e.g. `'7 uses'`, `'1.2K uses'`, `'1 use'`, `/\buses?$/i`-style name matcher consistent with the surrounding test). Keep every `data-tooltip-content` assertion on the exact "N total use(s)" text unchanged.
- [ ] Run the four files plus the Task 1 file, one gate at a time; expect pass. Then lint and type-check on touched files per `.ai-run/guides/quality-gates.md` only if the caller's flow has not already scheduled them.

## Negative-constraint pass

- No aria-description / exact count in name (AR-1, user decision): honored, Task 1 keeps exact in tooltip only.
- No helper changes, no details-page changes, no tooltip mechanism change, no 18070 doc edits: no task touches them.
- No branch switching: preconditions flag it for the user.
