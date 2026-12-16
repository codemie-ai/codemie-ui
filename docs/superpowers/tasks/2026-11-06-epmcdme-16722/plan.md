# Workflow Recovery Statuses Implementation Plan

**Goal:** Recognize RECOVERING and NEEDS_TRIAGE throughout workflow execution presentation and running-like behavior.

**Architecture:** Extend the shared status contract and badge map, safely handle the shared status union in the workflow graph, and use a narrow running-like predicate for workflow chat. Existing final-status consumers remain unchanged.

**Tech Stack:** TypeScript, React, Valtio.

**Requirements:** Inline EPMCDME-16722 instructions and `docs/superpowers/tasks/2026-11-06-epmcdme-16722/story.md`; context: `docs/superpowers/tasks/2026-11-06-epmcdme-16722/technical-analysis.md`. The user's explicit chat-polling clarification deliberately expands the PO story's badges-only wording: both statuses are temporarily running-like in chat as well as details/sidebar; EPMCDME-16811 owns later triage changes.

## Acceptance criteria

- The status union and constants contain the exact wire strings `RECOVERING` and `NEEDS_TRIAGE`.
- Execution list, info popup, executions table and state drawer use valid shared badge/indicator variants: RECOVERING is pending like Interrupted; NEEDS_TRIAGE is warning like AUTHENTICATION_REQUIRED.
- Both statuses remain nonfinal: details/sidebar polling and Abort retain existing running behavior; workflow chat polls and classifies both as active like In Progress.
- Existing statuses, badge mappings, final-status list, and existing running/abort behavior are unchanged.
- The graph handles both values without missing exhaustive-map entries, false terminal END nodes, or treating them as unstarted iterator activity.
- No new status filter, recovery flag, status producer or operator actions are introduced.

## Global constraints

- The user explicitly requested tests. Write and run the focused tests below during implementation, not during this planning stage.
- No branch, commit, push, MR, worktree, or change to `.codemie/codemie-cli.config.json`.
- No dependency on backend MR !4735, SDK PR #62, or enterprise MR !81 being merged; no new dependencies.
- Before any test or type-check result is trusted, run `npm ci` once in the implementation environment. If it fails, report tests/type-check unverified rather than trusting a stale install. The calling flow owns whole-suite gates; run `npm run typecheck` separately after installation if possible and report unrun or failed checks honestly.
- For each task, write its focused tests first; run its listed `npx vitest run --project unit ...` command before the implementation and confirm at least one **behavioral assertion or render** fails for the new status, not merely a missing import, syntax error, or failed setup. Then implement and rerun the same command; require all selected test files to pass and report the `Test Files` line. Use wire-string fixtures (cast to the existing status type where necessary) so red runs do not depend on constants that have not yet been added.
- Preserve `WORKFLOW_FINAL_STATUSES` exactly; EPMCDME-16811 separately owns stopping NEEDS_TRIAGE polling in details/sidebar and operator actions.

## Review focus

- New statuses passed through all four badge-map readers, including drawer icons; existing `ABORTED` and `Aborted` mappings remain intact.
- Chat liveness must not expand to missing, unknown, Not Started or terminal statuses; retain stopped-generation, stream, chat-ID and visibility guards and polling backoff.
- A transition from either new status to a final status must continue using existing refresh and stop behavior.
- New graph statuses must not synthesize a completed END node or receive an accidental `indexOf` priority of -1.
- Legacy graph/status behaviors, including Interrupted-specific actions, and the chat restore-failure path for unrelated statuses remain unchanged.

### Task 1: Extend workflow status contract and badges

**Files:** Modify `src/types/entity/workflow.ts:69-76`, `src/constants/workflows.ts:18-33`, `src/pages/workflows/constants.ts:16-25`. Inspect readers `src/pages/workflows/details/WorkflowExecutions/WorkflowExecutionsListItem.tsx:83-89`, `src/pages/workflows/details/WorkflowExecutionInfoPopup.tsx:71-76`, `src/pages/workflows/components/WorkflowExecutionsTable.tsx:89-95`, and `src/pages/workflows/details/WorkflowDrawer/WorkflowDrawerList/WorkflowDrawerListItem.tsx:58-64,87-112`.

**Tests:** Modify `src/pages/workflows/details/WorkflowExecutions/__tests__/WorkflowExecutionsListItem.test.tsx`, `src/pages/workflows/details/__tests__/WorkflowExecutionInfoPopup.test.tsx`, `src/pages/workflows/details/__tests__/WorkflowExecutionHeader.test.tsx`, `src/pages/workflows/details/hooks/__tests__/useWorkflowData.test.ts`, `src/pages/workflows/details/WorkflowDrawer/WorkflowDrawerList/__tests__/WorkflowDrawerListItem.test.tsx`.

**Interfaces:** Produces `WorkflowExecutionStatus` union members and `WORKFLOW_STATUSES.RECOVERING` / `.NEEDS_TRIAGE`, with values identical to their names; `WORKFLOW_STATUS_BADGE_MAPPING` maps them to `pending` / `warning`, respectively.

**Test-first: yes —** Real list and popup badge rendering for each new wire status currently fails because the badge map has no entry; red must demonstrate that rendering failure.

- [ ] Add parameterized list and info-popup tests with real `StatusBadge`: each new status renders its label and the same container/dot classes as Interrupted or AUTHENTICATION_REQUIRED, respectively. In the list test also assert the two constant values and exact current final-list values (`Succeeded`, `Aborted`, `Failed`, `Interrupted`, `AUTHENTICATION_REQUIRED`) and legacy badge mappings, including both Aborted spellings. Add drawer indicator cases for both statuses, using the existing warning SVG mock and a pending SVG mock. Extend header and detail-hook cases for each new wire value: Abort is shown and polling calls `getExecution` after 4s; after the mocked response changes to Succeeded with settled cost, further polls stop. Existing terminal cases remain regression checks. Some final-list/Abort/polling assertions may already pass; they are regression guards, not the red evidence.
- [ ] After `npm ci`, run `npx vitest run --project unit src/pages/workflows/details/WorkflowExecutions/__tests__/WorkflowExecutionsListItem.test.tsx src/pages/workflows/details/__tests__/WorkflowExecutionInfoPopup.test.tsx src/pages/workflows/details/__tests__/WorkflowExecutionHeader.test.tsx src/pages/workflows/details/hooks/__tests__/useWorkflowData.test.ts src/pages/workflows/details/WorkflowDrawer/WorkflowDrawerList/__tests__/WorkflowDrawerListItem.test.tsx`; confirm the specified badge failure.
- [ ] Add only the two union members, constants and badge entries; leave all existing entries and the final list unchanged. Inspect every listed reader and its badge/indicator variant compatibility, changing a reader only if required to render the new mapped values; retain its existing text and fallback behavior.
- [ ] Rerun the same focused command and verify its `Test Files` line shows all selected files passed.

### Task 2: Safely represent new statuses in the workflow graph

**Files:** Modify `src/pages/workflows/editor/nodes/common.ts:45-68`, `src/pages/workflows/editor/hooks/useWorkflowEditorExecution.ts:167-172`, `src/utils/workflowEditor/helpers/executions/buildStatesStatusMap.ts:23-41`, `src/utils/workflowEditor/helpers/executions/groupIterationStates.ts:94-134`.

**Tests:** Modify `src/utils/workflowEditor/helpers/executions/__tests__/buildStatesStatusMap.test.ts`; create `src/pages/workflows/editor/nodes/__tests__/common.test.ts`, `src/pages/workflows/editor/hooks/__tests__/useWorkflowEditorExecution.test.ts`, `src/utils/workflowEditor/helpers/executions/__tests__/groupIterationStates.test.ts`.

**Interfaces:** Consumes Task 1's two union members; preserves `getEdgeStatusClass`, `getStatusBorderClass`, `getPriorityStatus` and iterator aggregation interfaces.

**Test-first: yes —** Both new statuses currently lack graph classes, are incorrectly eligible for a synthetic END node, and default iterator activity to Not Started.

- [ ] Add parameterized graph tests for both statuses: border/edge classes match their respective Interrupted and AUTHENTICATION_REQUIRED precedents; `getPriorityStatus` ranks each like In Progress against Interrupted and Failed while returning the selected original value, and retains existing tie behavior; `groupIterationStates` returns In Progress for a parent with a new-status child and still prioritizes a Failed child. In a hook test, supply a configured END parent and an executed state; assert no END status is synthesized for either new overall status, while Succeeded still produces one.
- [ ] Run `npx vitest run --project unit src/pages/workflows/editor/nodes/__tests__/common.test.ts src/pages/workflows/editor/hooks/__tests__/useWorkflowEditorExecution.test.ts src/utils/workflowEditor/helpers/executions/__tests__/buildStatesStatusMap.test.ts src/utils/workflowEditor/helpers/executions/__tests__/groupIterationStates.test.ts`; confirm a new-status graph assertion fails.
- [ ] Add exhaustive graph edge entries and border classes using the respective Interrupted and AUTHENTICATION_REQUIRED visual precedents. Exclude only the two new statuses from synthetic END creation alongside the current exclusions. In `getPriorityStatus`, compare each new status using the existing In Progress rank while returning the original selected status, preserving current tie and legacy unknown-rank behavior. In iterator aggregation, treat either new child status as In Progress at the existing running priority, after Failed/Aborted/Interrupted, without changing other statuses or Interrupted-specific actions.
- [ ] Rerun the same focused command and verify its `Test Files` line shows all selected files passed.

### Task 3: Keep workflow chat active and polling

**Files:** Modify `src/constants/workflows.ts:18-33`, `src/pages/chat/hooks/useWorkflowExecutionPoll.ts:54-73`, `src/utils/chatHelpers.ts:105-106,160-164`, `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:181-194`; inspect `src/store/chats.ts:458-498`.

**Tests:** Modify `src/pages/chat/hooks/__tests__/useWorkflowExecutionPoll.test.ts`, `src/utils/__tests__/chatHelpers.test.ts`, `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/ChatAiMessage.test.tsx`.

**Interfaces:** Produces `isRunningLikeWorkflowStatus(status: WorkflowExecutionStatus | null | undefined): boolean` exported from `src/constants/workflows.ts`; true only for RUNNING, RECOVERING, NEEDS_TRIAGE. Consumes Task 1 constants.

**Test-first: yes —** Chat history currently marks neither new status active and the polling hook does not refresh either status.

- [ ] Parameterize chat history fixtures for both new statuses with backend `in_progress` false and no active thought; assert transformed `inProgress` is true and status is retained. Parameterize polling fixtures for both statuses: refresh after 4s and stop after rerendering with Succeeded; also retain stopped-generation and live-stream guards. Add empty-response/no-thought restore-copy cases for both statuses with `inProgress: false`, asserting no restore-failed message. Existing RUNNING, final and missing-status cases remain regression checks; add Not Started/unknown negatives for polling if not already covered.
- [ ] Run `npx vitest run --project unit src/pages/chat/hooks/__tests__/useWorkflowExecutionPoll.test.ts src/utils/__tests__/chatHelpers.test.ts src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/ChatAiMessage.test.tsx`; confirm a new-status liveness assertion fails.
- [ ] Use the predicate in the existing chat polling and history active-turn checks and in the restore-failure RUNNING exclusion. Preserve the polling hook's stream, stopped-generation, chat-ID, visibility and idle-backoff guards; preserve chat refresh merge safeguards and terminal-list behavior. Both new statuses thus follow exactly the existing RUNNING path, without treating all nonfinal or unknown statuses as active.
- [ ] Rerun the same focused command and verify its `Test Files` line shows all selected files passed.

## Negative-constraint pass

- Task 1 preserves old values and the final list and adds no filter or flag; Task 2 preserves legacy graph behavior and adds no terminal/operator action; Task 3 narrows its predicate to exactly three values and does not preempt EPMCDME-16811.
- All tasks honor the no-git-side-effects, no-worktree, no-new-dependency, and unrelated-config constraints. No task depends on sibling merges or claims an unrun check passed. The earlier no-tests constraint was explicitly superseded by the user's test request.
