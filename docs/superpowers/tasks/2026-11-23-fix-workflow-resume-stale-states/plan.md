# EPMCDME-16944 Resume stale states fix — Implementation Plan

**Goal:** After Continue / Continue with message, the execution page shows fresh states even when the remaining steps finish within the 2000 ms resume delay.

**Approach (assumption, decided by caller):** resume-scoped fix. `WORKFLOW_FINAL_STATUSES` is not changed (about 10 consumers incl. chat, header abort, executions list). The resume store method refetches execution and states together after the delay. This also covers Interrupted -> Succeeded (final -> final), which the status-transition effect in `useExecutionStates` never catches.

AC4 needs no extra code. If the post-resume fetch returns In Progress, the existing polling (`useExecutionStates.ts:108-122`, `useWorkflowData.ts`) is already enabled, and the non-final -> final effect (`useExecutionStates.ts:88-106`) refetches states on completion.

Commit per task using the repository's existing convention.

## Task 1 — Refetch states together with the execution after resume

**Files:** modify `src/store/workflowExecutions.ts:833-834`; test `src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`.

- [ ] Test-first: yes — with `api` mocked so the resume PUT succeeds, the execution GET returns `Succeeded` and the states GET returns a list containing the previously missing gated step, calling `resumeWorkflowExecution` with and without `userInput`/`fileNames` must leave `store.executionStates` containing that step and `store.execution.overall_status === 'Succeeded'`. It also asserts the states GET was requested with `perPage: 10000`. The test fails today because states are never fetched.
- [ ] Step: replace the single `await this.getExecution(...)` after `sleep(RESUME_EXECUTION_TIMEOUT)` with sequential `await this.getExecution(workflowId, executionId)` THEN `await this.getExecutionStates(workflowId, executionId, { perPage: 10000 })` (NOT parallel: states must be read after the execution so a Succeeded execution never pairs with older states). Out of scope (user decision): execution still Interrupted after the 2s delay, backend changes; mention as known pre-existing limitation in the MR description: on resume the backend sets In Progress only in a background task after the PUT returns. Change only the store method and its test. Keep the sleep, the PUT body logic and the error handling unchanged. Extend the existing test file's mocks (it already mocks `@/utils/api` and the `sleep` helper) and add a case per entry point (plain Continue and Continue with message).

## Negative-constraint pass

- negative-constraints: "do not change the shared `WORKFLOW_FINAL_STATUSES` constant" (caller decision) and "do not touch `.codemie/codemie-cli.config.json`". Task 1 honors both: it edits only the store method and its test, and no task edits the constant or the config file.

## Task 2 — Follow-up review fixes (2026-11-25)

**Files:** modify `src/store/workflowExecutions.ts` (`resumeWorkflowExecution`); test `src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`.

- [x] CR-001: refresh states with `ignoreErrors: true` and catch the rejection, so a successful resume is never reported as failed. Test: the states GET rejects, `resumeWorkflowExecution` still resolves with the PUT response.
- [x] CR-003: after the delay, skip the refresh when the store's current execution is a different one (the user opened another execution). Test: no GETs, store keeps the other execution.
- [x] CR-004: restore the default `api.get` implementation in `afterEach` of the regression describe (vitest runs with a random seed).
- CR-002 is moot: the page reads the hook's local loading state, not the store flag.

## Task 3 — Backend: set In Progress before the resume endpoint returns (AC4)

The remaining-race (execution still Interrupted at the post-resume fetch) is fixed in the backend repository `codemie` under the same ticket: the resume endpoint marks the execution In Progress synchronously before scheduling the background task. No UI retry is added; with that backend the post-resume fetch never returns Interrupted for a picked-up resume.
