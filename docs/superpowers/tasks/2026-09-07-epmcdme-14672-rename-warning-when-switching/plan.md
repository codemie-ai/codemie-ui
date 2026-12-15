# EPMCDME-14672: Git repository rename warning Implementation Plan

> **For agentic workers:** Implement the tasks in order. Use the repository's existing commit convention per task.

**Goal:** Complete the minimum remaining frontend work needed to prove the existing Git rename-preview changes preserve AssistantForm save behavior.

**Architecture:** Keep detection in `checkForRenameConflict`, preview orchestration in the assistant store, and the promise-based decision in `useRenameConflictCheck`. Extend the existing AssistantForm and hook tests first; change production code only where those tests expose a regression.

**Tech Stack:** React, TypeScript, Valtio, Vitest, React Testing Library.

**Spec:** `docs/superpowers/tasks/2026-09-07-epmcdme-14672-rename-warning-when-switching/spec.md`

## Global Constraints

- Preserve the existing API endpoint and response contract.
- Use the established URL normalization only; do not add broader URL canonicalization.
- Preview failures and empty/no-change previews remain fail-open.
- Do not redesign the modal, missing-integration flow, or AssistantForm save pipeline.
- Do not add support for multiple simultaneous candidates or multiple Code contexts.
- Do not add browser E2E coverage or backend implementation.

## File Map

- `src/pages/assistants/hooks/__tests__/useRenameConflictCheck.test.ts`: retry/state-reset coverage for the decision bridge.
- `src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx`: continuation, decline restoration, and production-caller behavior.
- `src/pages/assistants/hooks/useRenameConflictCheck.ts`: only if the new retry test demonstrates stale pending/in-flight state.
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx`: only if focused form tests demonstrate a save/restoration regression.

### Task 1: Verify decision state clears and a declined check can be retried

**Files:**
- Test: `src/pages/assistants/hooks/__tests__/useRenameConflictCheck.test.ts`
- Modify: `src/pages/assistants/hooks/useRenameConflictCheck.ts` only if the test exposes stale state

**Interfaces:**
- Consumes: the existing preview function and promise-based accept/decline callbacks.
- Produces: a decision bridge that resolves each check once and permits a later submit to start a new check.

**Test-first: yes — add a failing hook test that declines a changed preview, invokes the check again, and verifies the second preview is requested and resolves independently.**

- [ ] Add the smallest RTL hook test using the existing mocks and render pattern. Assert the first decline resolves `false`, pending/in-flight state is cleared, and a subsequent invocation can accept a fresh changed-pair result.
- [ ] Run the focused hook test and confirm it fails if state is retained or the second request is blocked.
- [ ] Make the minimum hook change needed to clear the decision and request guards in every completion path, without changing fail-open behavior or concurrent-check protection.
- [ ] Re-run the focused hook test and confirm it passes.

### Task 2: Verify AssistantForm continuation, restoration, and existing callers

**Files:**
- Test: `src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx`
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` only if focused tests expose a regression

**Interfaces:**
- Consumes: the existing form submit handler, rename decision hook, missing-integrations modal, save callback, and toolkit state.
- Produces: unchanged save behavior for edit, chat-configuration, clone/template, and missing-integration callers around the warning.

**Test-first: yes — add failing form tests showing accept enters the established missing-integration/save path, decline restores the saved toolkit state and blocks save, and a later submit can retry the warning.**

- [ ] Extend the existing isolated AssistantForm tests with the minimum cases for: accept followed by the existing missing-integration branch; decline followed by toolkit-state restoration and no save; and a later submit after decline.
- [ ] Include the production caller prop shape used by chat/configuration or clone/template flows so restoration is asserted against the saved assistant rather than only the default edit fixture.
- [ ] Run the focused AssistantForm test file and confirm failures identify any incorrect continuation, restoration, or retry behavior.
- [ ] Apply only the smallest production fix required by the failing assertions; preserve existing save callbacks, missing-integration handling, modal copy, and fail-open preview behavior.
- [ ] Re-run the focused AssistantForm test file and confirm all rename-related assertions pass.

## Negative-constraints pass

- Existing endpoint/contract, normalization scope, fail-open behavior, modal/save pipeline, candidate/context limits, browser E2E, and backend work are explicitly preserved or excluded above; no task violates them.
