# Technical Research

**Task**: workflow execution resume interrupted states polling
**Generated**: 2026-11-23
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-16944 [codemie-ui] Workflow execution page stays on Interrupted after Continue when remaining steps finish within 2 seconds. Frontend-only bug. After Continue/Continue with message on an interrupted workflow, resumeWorkflowExecution (src/store/workflowExecutions.ts ~817-834) waits 2000ms and fetches the execution once. If remaining steps finish sooner, the fetch returns SUCCEEDED; INTERRUPTED is in WORKFLOW_FINAL_STATUSES (src/constants/workflows.ts ~27-33), so Interrupted->Succeeded is final->final, so useExecutionStates (src/pages/workflows/details/hooks/useExecutionStates.ts ~87-121) does not refresh states and useWorkflowData (src/pages/workflows/details/hooks/useWorkflowData.ts ~56-67) does not poll. Step list/graph stay Interrupted, later steps missing, controls gone (WorkflowExecutionStateControls.tsx ~98); reload fixes. Acceptance: (1) resuming updates step list and graph without reload; (2) both Continue and Continue with message refresh states when next fetch returns Succeeded; (3) history, step list, graph, controls consistent after completion; (4) workflows longer than 2s after resume still update; (5) automated regression test for an interrupted execution whose first post-resume fetch returns Succeeded, verifying states are refetched and the gated step is displayed. Candidate fixes: refresh states with the execution after resume and keep polling while resume pending; separate terminal polling statuses from display statuses (exclude INTERRUPTED from terminal); or set local status In Progress after successful resume request. Related tickets mentioned: EPMCDME-12256, EPMCDME-16831.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose: refresh execution + states after resume**
- `src/store/workflowExecutions.ts:817-841` `resumeWorkflowExecution(workflowId, executionId, userInput?, fileNames?)`: PUT `v1/workflows/{wf}/executions/{ex}/resume`, then `sleep(RESUME_EXECUTION_TIMEOUT=2000)` (const at line 42), then one `this.getExecution(...)`. Does NOT fetch states. Declared in store type at line 149.
- Callers: `src/pages/workflows/details/hooks/useExecutionResume.tsx:46` (`resume`) and `:60` (`resumeWithMessage`); both just toggle `isResuming` around the store call and toast on error. Controls component `src/pages/workflows/details/states/WorkflowExecutionStateControls.tsx:98` disables buttons on `isResuming || executionStatus === 'In Progress'`.
- Separate chat-side resume: `src/store/chatGeneration.ts:1383` (not the workflow page).

**Purpose: decide "execution finished" (polling, state refetch, display)**
- `src/constants/workflows.ts:27-33` `WORKFLOW_FINAL_STATUSES` = Succeeded, Aborted, Failed, Interrupted, AUTHENTICATION_REQUIRED. Single list used for all of the following:
  - `useExecutionStates.ts:88-106` effect: refetches states only on non-final -> final transition (previousStatusRef). Interrupted -> Succeeded is final -> final, so no refetch.
  - `useExecutionStates.ts:108-122`: `isPollingEnabled` = execution exists and status not final; polls `getExecutionStates` every 4000ms via `usePolling`.
  - `useWorkflowData.ts:42-67`: polls `getExecution` every 4000ms while not final; for final executions only while `tokens_usage.money_spent_pending` and fewer than `MAX_COST_SETTLEMENT_POLLS` (75).
  - `WorkflowExecutionHeader.tsx:61` `canAbort` = not final (so Interrupted cannot be aborted from header).
  - `WorkflowExecutionInfoPopup.tsx:85` "Finished:" vs "Updated:" label.
  - `WorkflowExecutions/WorkflowExecutionsListItem.tsx:110` finished label; `WorkflowExecutions/WorkflowExecutions.tsx:45` running-execution detection.
  - `store/workflowExecutions.ts:312` list refresh: re-fetches pages containing non-final executions (+ page 0).
  - Chat side (also uses the same list): `pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:175`; tests `utils/__tests__/chatHelpers.test.ts:366`, `pages/chat/hooks/__tests__/useWorkflowExecutionPoll.test.ts:106` iterate `WORKFLOW_FINAL_STATUSES` with `it.each`.

**Purpose: initial load of execution + states**: `useExecutionStates.ts:53-85` loads `getExecution` + `getExecutionStates(perPage 10000)` on workflowId/executionId change.

Other touched code: `useExecutionStates`/`useWorkflowData` live in `src/pages/workflows/details/hooks/`; store state `execution`, `executionStates`, `executions` in `workflowExecutionsStore`.

### Decisions Already in the Code
- INTERRUPTED deliberately classed final (none recorded why); consumers listed above rely on it (e.g. no abort, "Finished" label).
- Resume uses fixed sleep + single fetch (comment "Wait for backend to process resume request"); no recorded alternative.
- States refetch is edge-triggered on status change, not on execution `update_date`/content change.
- Cost-settlement polling was added to `useWorkflowData` for final executions (bounded 75 polls); it polls execution only, not states.

### Task Statements Checked Against the Code
- "resumeWorkflowExecution waits 2000ms and fetches once": holds (`workflowExecutions.ts:833-834`).
- "INTERRUPTED in WORKFLOW_FINAL_STATUSES; Interrupted->Succeeded final->final so states not refreshed, no polling": holds (`useExecutionStates.ts:94-101`, `useWorkflowData.ts:60`). Only exception: polling continues if `money_spent_pending` is set.
- "Exclude INTERRUPTED from terminal" candidate: keeps/changes a shared mechanism with consumers in the list above (header abort, labels, list refresh, chat) and tests that iterate the constant.
- "Set local status In Progress after resume": store `execution` is overwritten by each `getExecution`; the controls disable on `'In Progress'` already (holds).
- Related tickets EPMCDME-12256, EPMCDME-16831: unverified (not in repo; git log not searched for them).

### Consumers of Changed Contracts
- `WORKFLOW_FINAL_STATUSES`: the 10 files listed above plus 2 test files iterating it.
- `workflowExecutionsStore.resumeWorkflowExecution`: `useExecutionResume.tsx` (2 call sites), mocks in `WorkflowExecutionStateControls.test.tsx:31`, tests in `store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`.
- `useExecutionStates` / `useWorkflowData` callers: workflow details page components (not enumerated further).

### Architecture and Layers Affected
Valtio store (`src/store/workflowExecutions.ts`), React hooks in `src/pages/workflows/details/hooks/`, constants (`src/constants/workflows.ts`), UI controls in `details/states/`.

### Integration Points
`api.put` resume endpoint; `getExecution` / `getExecutionStates` GET endpoints; `usePolling` (`src/hooks/usePolling`).

### Patterns and Conventions
Stores are plain valtio proxies with async methods; hooks read via `useSnapshot`; polling via `usePolling({interval, enabled, fetchFn})`; toasts via `toaster`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management.md, testing-patterns.md, api-integration.md, etc.); not read in depth. AGENTS.md: write tests only when explicitly requested (this ticket requests one, AC5).

### Architectural Decisions
None found for the final-status set or resume delay.

### Derived Conventions
Comments inline explain polling bounds (`useWorkflowData.ts:23-35`).

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/workflows/details/hooks/__tests__/useWorkflowData.test.ts`: renderHook with fake timers, `vi.mock('valtio', importActual)` for real snapshots, spies `workflowExecutionsStore.getExecution` to write `store.execution`; cost-settlement polling.
- `src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`: mocks `@/utils/api` and `@/utils/helpers` (sleep resolved); asserts PUT body only.
- `src/pages/workflows/details/states/__tests__/WorkflowExecutionStateControls.test.tsx` (mocks resume).
- Chat tests iterate WORKFLOW_FINAL_STATUSES.

### Testing Framework and Patterns
Vitest + @testing-library/react; fake timers; `vi.spyOn` on store methods.

### Coverage Gaps
No test for `useExecutionStates` (none in hooks/__tests__); no test of resume -> states refetch; no test of `useExecutionResume`.

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
None relevant (vite `test.projects` governs tests).

### Feature Flags and Deployment Concerns
None found.

---

## 6. Risk Indicators

- Existing mechanism kept in place by candidate fix 2: `WORKFLOW_FINAL_STATUSES` serves "finished" for many consumers incl. chat (see Existing Implementations / Consumers).
- Speculative: changing the shared constant ripples to header abort, labels, list refresh, chat polling and the `it.each` tests; a resume-scoped fix touches fewer files.
- Speculative: a fixed 2s delay remains a race for long workflows if only a single fetch + states refetch is added; AC4 needs polling/refetch to continue.
- `useExecutionStates` has no test harness yet; `useWorkflowData` test pattern (real valtio snapshots) is needed to see re-renders.
- `getExecutionStates` not called by resume path today; states and execution can diverge for any final -> final change.
- Related tickets EPMCDME-12256 / EPMCDME-16831 not reviewed.

---

## 7. Summary for Complexity Assessment

Small, frontend-only change confined to one store method, two hooks (`useExecutionStates`, possibly `useWorkflowData`/`useExecutionResume`) and possibly one constant. Root cause confirmed in code: the resume path fetches only the execution once after 2s, and states refetch plus polling are gated on a non-final -> final transition that never occurs for Interrupted -> Succeeded.

No novel patterns: existing `usePolling`, store and hook conventions apply. Test posture: store resume test and `useWorkflowData` polling test provide templates; `useExecutionStates` has none, so the AC5 regression test is new. The main risk is blast radius if the shared `WORKFLOW_FINAL_STATUSES` is changed (about 10 consumers plus chat).

---

## 8. External References

None named by the task (tickets EPMCDME-12256 and EPMCDME-16831 are mentioned only by key; not resolvable from the filesystem).
