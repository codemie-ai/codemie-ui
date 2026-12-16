# Technical Research

**Task**: workflows auth-required resume chat (EPMCDME-18241, codemie-ui)
**Generated**: 2026-12-03
**Research path**: codegraph

---

## 1. Original Context

Story at `/Users/oleg_sotnichenko/codemie-dev/codemie-ui/docs/superpowers/tasks/2026-12-03-recovered-run-user-token/story.md` (read it; ticket EPMCDME-18241, repo codemie-ui). UI part of recovering a workflow run by button. When a recovered run stops in AUTHENTICATION_REQUIRED because of a missing user token, the chat and the workflow details page must show "waiting for the user" and offer a resume action. Branch ONLY on cause === "user_token_required" in the stop payload; without cause it is the MCP sign-in flow as today (AC4, existing tests stay green). Only the run owner may resume; a foreign user gets 403 and the UI must show the refusal. Backend contract: section 1 of /Users/oleg_sotnichenko/codemie-dev/codemie/docs/superpowers/tasks/2026-12-02-recovered-run-token-backend/spec.md; backend MR !5062 (branch EPMCDME-18242_recovered-run-token-backend in /Users/oleg_sotnichenko/codemie-dev/codemie) — check the real payload shape there. Existing PO analysis (a start, lacks facts layer): .../technical-analysis.md — overwrite it with the full analysis. Current branch is based on S1 (workflow recovery), so recovery code exists here. Cover: status sets in constants/workflows.ts and all consumers, WorkflowDetailsPage output parsing, WorkflowExecutionStateControls, ChatPrompt resume mode and isInterrupted, ChatAiMessage, resume store/API call and its 403 handling, SDK type for the cause field, existing tests.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: show that a run stopped in AUTHENTICATION_REQUIRED, and tell the cause**
- `src/constants/workflows.ts:18-27` `WORKFLOW_STATUSES` holds AUTHENTICATION_REQUIRED, RECOVERING, NEEDS_TRIAGE. `:43-49` `WORKFLOW_FINAL_STATUSES` includes AUTHENTICATION_REQUIRED. `:29-34` `isRunningLikeWorkflowStatus` = RUNNING, RECOVERING, NEEDS_TRIAGE. `:39-41` `isChatActiveWorkflowStatus` = RUNNING, RECOVERING. AUTHENTICATION_REQUIRED is in neither "running" set.
- `src/types/entity/workflow.ts:71-80` status union; `:94-112` `WorkflowExecution` has `output: string | null`, `overall_status`, `created_by: CreatedBy | null`. No `cause` field and no typed stop payload.
- `src/pages/workflows/WorkflowDetailsPage.tsx:58-67` `trackedAuthConfigIds`: when status is AUTHENTICATION_REQUIRED and `output` is set, `JSON.parse(output)` and reads only `auth_config_id`; parse errors give `[]`. It feeds `useAuthCallbackListener` (`:69`). It never reads `cause` or `servers`. A token-stop payload (no `auth_config_id`) gives `[]`.
- `src/utils/mcpAuth.ts:122-129` `parseMCPAuthRequiredErrorPayload` returns `null` unless `error === 'authentication_required'` and `servers` is an array. Used in the chat by `applyAuthGate` (`src/store/chatGeneration.ts:832-838`) on a stream error. Used for the MCP prompt rows (`ChatAiMcpAuthPrompt`, `message.mcpAuthPromptRows`).
- Nothing in the UI reads the stored stop payload of an execution to show an MCP sign-in screen on the details page. The details page only tracks `auth_config_id` for the auth-callback listener. The MCP gate in the chat comes from a live stream error, not from the stored output.
- Status styling and labels: `src/pages/workflows/constants.ts:22` (`AUTHENTICATION_REQUIRED: 'warning'`), `src/pages/workflows/editor/nodes/common.ts:56` (warning border) and `:69` (interrupted edge class), `WorkflowExecutionsListItem.tsx:110` (final-status label).

**Purpose B: let the user resume a stopped run (workflow details page)**
- `src/pages/workflows/WorkflowDetailsPage.tsx:162-167` `interruptedState`: set only when `overall_status` is 'In Progress' or 'Interrupted' and a state has status 'Interrupted'. For AUTHENTICATION_REQUIRED it is `null`. Consumers of `interruptedStateId`: `WorkflowDrawerHeader.tsx:37,46` and `editor/nodes/BaseNode.tsx:127,133,143` (render `WorkflowExecutionStateControls` when `status === 'Interrupted'`). So controls show only on an Interrupted state node.
- `src/pages/workflows/details/states/WorkflowExecutionStateControls.tsx:39-197`: Abort, Edit, Continue (+ "Continue with message"). `:98` `disabled = isResuming || executionStatus === 'In Progress'`. `Continue` calls `resume()` from context (`:75-77`). Needs `stateId` for the popups (`:158,173`). It has no status check for AUTHENTICATION_REQUIRED. Text is "Continue", not "waiting for the user".
- `src/pages/workflows/details/hooks/useExecutionResume.tsx:41-52` `resume` calls `workflowExecutionsStore.resumeWorkflowExecution(workflowId, executionId)`; any error gives the fixed toast `'Failed to resume workflow execution'` (`:48`, `:62`). The error body is not read.
- `src/pages/workflows/details/hooks/useExecutionsContext.tsx:20-29` `ExecutionContextValue` (`executionStatus`, `interruptedStateId`, `resume`).
- `src/pages/workflows/details/WorkflowExecutionHeader.tsx:61` `canAbort` = status not in `WORKFLOW_FINAL_STATUSES` (Abort hidden for AUTHENTICATION_REQUIRED there).
- `src/store/workflowExecutions.ts:838-872` `resumeWorkflowExecution(workflowId, executionId, userInput?, fileNames?)`: `api.put('v1/workflows/{wf}/executions/{ex}/resume', body)`, sleep `RESUME_EXECUTION_TIMEOUT`, then reload execution and states. Logs and rethrows the error.

**Purpose C: let the user resume from the chat**
- `src/utils/chatHelpers.ts:42` `isInterrupted = history.some(item => item.thoughts?.some(t => t.interrupted))`. `src/store/chatGeneration.ts:471` sets `chat.isInterrupted = response.workflow_state.event_type === 'state_interrupted'` after a stream (`WORKFLOW_STATE_EVENT_INTERRUPTED`, `constants/workflows.ts:124`). `src/store/chats.ts:345,349,540` copies `isInterrupted` from a refetched chat. `chatGeneration.ts:368` `interruptChatHistory` sets it true on a user stop.
- `src/pages/chat/components/ChatPrompt/ChatPrompt.tsx:153` `isInterrupted = isWorkflow && currentChat.isInterrupted`. `:172-174` mode WORKFLOW_INTERRUPTED; `:179-181` `canSubmit` for interrupted mode needs only no upload and no in-progress (empty prompt allowed); `:192-199` submit calls `chatGenerationStore.resumeWorkflowExecution(userInput, fileNames)`; `:261` voice hidden; `:288` `ChatControls` shown. Nothing here reads `executionStatus`. The workflow stop with AUTHENTICATION_REQUIRED sets no `interrupted` thought, so resume mode does not show.
- `src/store/chatGeneration.ts:1443-1488` `resumeWorkflowExecution(userInput?, fileNames?)`: sets `chat.isInterrupted = false`, clears `thought.interrupted` on the last message, sends through `_sendRequest` with `resumeExecution: true`. `:1918-1933` builds `PUT v1/workflows/{wf}/executions/{ex}/resume?stream=true`.
- Error path of that stream: `src/utils/api.ts:299-323` `buildStreamError` parses the body and attaches `status`; `:352` throws it. `chatGeneration.ts:1946-1973` `_handleRequestError` (no `resume` arg for workflow resume) writes `_handleGenerationStreamError` text into `historyItem.response` (`:2334-2349`: joins default message, `error.message`, `details`, `help`) and ends the turn. So a 403 body `{"error":{"message","details","help"}}` would show as the response text of the message, with the generic "Failed to generate answer" toast too (`errorToast` default true, `api.ts:314`). `resumeStreamArgs` (`:816`) turns the toast off only for tool-call resume (`ChatRequest.resume`), not for `resumeExecution`.
- `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:171-184`: `isTerminalExecution = executionStatus in WORKFLOW_FINAL_STATUSES` (true for AUTHENTICATION_REQUIRED); `showRestoreFailed` uses `isRunningLikeWorkflowStatus` and `isTerminalExecution`; `hasMcpAuthPrompt` from `message.mcpAuthPromptRows`. No branch on cause.
- Chat liveness: `useWorkflowExecutionPoll.ts:74` polls only while `isChatActiveWorkflowStatus`; `store/chats.ts:92-112` merge of fresh status: a final status is applied and finishes local thoughts (`finishLocalThoughts(..., status !== SUCCEEDED)`); `chatHelpers.ts:226` uses `isChatActiveWorkflowStatus`; `chatGeneration.ts:465` same. `ChatMessage.executionStatus` (`types/entity/conversation.ts:201,342`) comes from the conversation history (`chatHelpers.ts:255`). A stop payload / `output` of the execution is not carried on `ChatMessage` in anything read here (unverified: whether the history message `response` holds the stop JSON; the backend writes the stop string to `execution.output`).

**Other consumers of the status sets (found by searching the names)**
- `WORKFLOW_FINAL_STATUSES`: `WorkflowExecutionHeader.tsx:61`, `WorkflowExecutionInfoPopup.tsx:85` ("Finished:"), `WorkflowExecutions.tsx:45` (list keeps non-final ones), `WorkflowExecutionsListItem.tsx:110`, `useExecutionStates.ts:98-109` (stops polling, final-status transition), `useWorkflowData.ts:46,60`, `store/workflowExecutions.ts:328`, `store/chats.ts:96`, `ChatAiMessage.tsx:175`.
- `isRunningLikeWorkflowStatus`: `WorkflowDrawer.tsx:73`, `useWorkflowEditorExecution.ts:176`, `ChatAiMessage.tsx:183`.
- `isChatActiveWorkflowStatus`: `useWorkflowExecutionPoll.ts:74`, `chatGeneration.ts:465`, `chats.ts:102,111`, `chatHelpers.ts:226`.
- `KNOWN_WORKFLOW_STATUSES` (`store/chats.ts:92`) is built from `Object.values(WORKFLOW_STATUSES)`.

**Purpose D: show the refusal to a foreign user (403)**
- Details page: `useExecutionResume.tsx:47-49` shows a fixed toast and drops the body. `api.ts:484-527` (`api.put`) rejects with the Response clone with `parsedError`; `handleError` toast (`:522-524`, `:573`) is called unless `skipErrorHandling`. So the backend message appears through `handleError` when the call does not skip it (default); the hook then adds a second fixed toast. Unverified which options `api.put` is given in `workflowExecutionsStore.resumeWorkflowExecution` (not passed in the call at `:847`).
- Chat: described under Purpose C (message text plus generic toast).
- No existing branch on status 403 for resume in the UI.

**Purpose E: knowing who the owner is (hide or refuse the action)**
- `WorkflowExecution.created_by` (`types/entity/workflow.ts:107`) exists in the UI type. `WorkflowExecutionHeader.tsx:33-45` carries `created_by` for the workflow. `userStore` (`@/store/user`) holds the current user (used in `WorkflowsList.tsx:37`). No existing owner check on execution resume in the UI.

**Other touched code**
- SDK, `github-codemie-sdk/sdk/codemie-python/src/codemie_sdk/models/workflow.py:147-149`, `.../workflow_state.py:18-20` and `sdk/codemie-nodejs/src/models/workflow.ts:20-22` have the statuses RECOVERING, NEEDS_TRIAGE, AUTHENTICATION_REQUIRED. No `cause` or stop-payload model was found (searched AUTHENTICATION_REQUIRED, RECOVERING). The REST field is `output: Optional[str]`, so no SDK type is needed for the cause field unless one is added.

### Decisions Already in the Code
- The status AUTHENTICATION_REQUIRED is final in the UI (`constants/workflows.ts:48`); no recorded reason found. Chat: not chat-active (`:39-41`), with a comment that NEEDS_TRIAGE is the same for chat (`:36-38`).
- Chat resume mode is driven by an `interrupted` thought / `state_interrupted` event, not by status (`chatHelpers.ts:42`, `chatGeneration.ts:471`, `ChatPrompt.tsx:153`). Alternative: read status. Reason: none found.
- Details-page controls are tied to an Interrupted state node (`interruptedState`, `BaseNode.tsx:133`), not to the execution status.
- Convention: status sets are read through the helpers in `constants/workflows.ts`; screens do not compare to literals except `WorkflowExecutionStateControls.tsx:98` ('In Progress'), `WorkflowDetailsPage.tsx:59,163` and `editor/nodes/common.ts:55-56`.
- Convention: error shape of non-500 backend errors is `{"error":{"message","details","help"}}` (backend spec section 5; UI reads `error.error.message`, `chatGeneration.ts:2340`).
- Convention: stop payload is a JSON string in `execution.output` (backend spec section 1); the UI already parses it with `JSON.parse` in try/catch (`WorkflowDetailsPage.tsx:61-66`).
- Data form: the cause is stored inside `execution.output` (a JSON string), not as a REST field. The UI needs it as a typed value at two screens. Existing way: ad hoc `JSON.parse` in the page.

### Task Statements Checked Against the Code
- "AUTHENTICATION_REQUIRED is a final status in the UI today (`constants/workflows.ts`); not running, not chat active": holds (`:43-49`, `:29-41`).
- "The details page reads the stop payload as an MCP sign-in request": holds in part. It reads only `auth_config_id` to track the auth callback (`WorkflowDetailsPage.tsx:58-67`). It does not render a sign-in prompt from the stored output. The MCP sign-in prompt in the chat comes from `parseMCPAuthRequiredErrorPayload` on a stream error (`chatGeneration.ts:832-838`) and needs a `servers` array.
- "The chat resume action shows only when the chat has an interrupted marker, which this status does not set": holds (`ChatPrompt.tsx:153`, `chatHelpers.ts:42`, `chatGeneration.ts:471`).
- "The UI lists come from shared config, so one change of the status sets may change several screens": holds; consumers listed under Existing Implementations. A change of `WORKFLOW_FINAL_STATUSES` reaches 9 files, a change of `isChatActiveWorkflowStatus` reaches 4.
- "Branch only on cause === user_token_required; an MCP stop never has `cause`": holds on the UI side for the parse (`mcpAuth.ts:122-129` returns null for a payload without `servers`); backend side unverified here except the payload builder (see Section 8).
- AC4 "existing tests stay green" keeps the current MCP flow in place: `WorkflowDetailsPage.tsx:58-67`, `parseMCPAuthRequiredErrorPayload`, `ChatAiMcpAuthPrompt`, and the tests in Section 4.
- AC2 "shows the run as running again": after chat resume, `chat.isInterrupted=false` and the stream sets in progress (`chatGeneration.ts:1447,1486`); after details resume the store reloads execution and states (`workflowExecutions.ts:859-865`). Both rest on the backend status changing to In Progress.
- AC3 "the screens do not resume by themselves": holds; no auto-resume found. Polling stops for this status (`useExecutionStates.ts:109`, `useWorkflowExecutionPoll.ts:74`).
- "Only the run owner may resume": holds in the backend (Section 8, `_require_owner_for_sign_in_resume`); no owner check in the UI today. Statement "the screens must not offer the action to others, or must show the refusal" has no UI mechanism yet.
- Story "Lands in S1: sub-MR into EPMCDME-16767_workflow-recovery-pod-loss (!2293)": unverified here (outside the files read); the current branch contains S1 commits (`b71ae5e3c`, `499e6e3a6`, `d8672737c`).

### Consumers of Changed Contracts
- Status sets (`WORKFLOW_FINAL_STATUSES`, `isRunningLikeWorkflowStatus`, `isChatActiveWorkflowStatus`): consumers listed above; each currently treats AUTHENTICATION_REQUIRED as final / not running.
- Stop payload in `execution.output`: readers are `WorkflowDetailsPage.tsx:62` (`auth_config_id`) only; the token-stop payload (`error`, `cause`, `step_kind`, `node_name`) gives `[]` there. Tests: `WorkflowDetailsPage.authCallback.integration.test.tsx:116-170`.
- `parseMCPAuthRequiredErrorPayload` readers: `chatGeneration.ts:833`; tests `utils/__tests__/mcpAuth.test.ts`, `ChatAiMcpAuthPrompt.test.tsx`.
- `chat.isInterrupted` readers: `ChatPrompt.tsx:153`, `useWorkflowExecutionPoll.ts:32`, `store/chats.ts:345,349,540`, `chatGeneration.ts:368,471,1447`.
- `executionStatus` context value / `interruptedStateId`: `WorkflowExecutionStateControls.tsx:98`, `WorkflowDrawerHeader.tsx:37`, `BaseNode.tsx:127-143`.
- `resumeWorkflowExecution` (both stores): callers `ChatPrompt.tsx:198`, `useExecutionResume.tsx:46,60`. Tests in Section 4.

### Architecture and Layers Affected
- Constants/types: `constants/workflows.ts`, `types/entity/workflow.ts`.
- Stores (valtio): `store/chatGeneration.ts`, `store/chats.ts`, `store/workflowExecutions.ts`; HTTP client `utils/api.ts`.
- Utils: `utils/mcpAuth.ts`, `utils/chatHelpers.ts`.
- Chat UI: `ChatPrompt`, `ChatAiMessage`, `useWorkflowExecutionPoll`.
- Workflow details UI: `WorkflowDetailsPage`, `useExecutionResume`, `WorkflowExecutionStateControls`, `WorkflowDrawer*`, `editor/nodes/BaseNode.tsx`.

### Integration Points
- Backend `PUT v1/workflows/{id}/executions/{id}/resume` (JSON via `api.put`; stream via `?stream=true` in the chat). Stop payload through `GET execution` (`output`) and conversation history (`executionStatus`).
- SDK: statuses only (above).

### Patterns and Conventions
- Valtio stores with `useSnapshot`; React Testing Library with vitest (`.ai-run/guides/testing/testing-patterns.md`); status helpers in `constants/workflows.ts`; toasts via `utils/toaster`. Guides found: `.ai-run/guides/patterns/state-management.md`, `development/api-integration.md`, `development/error-handling-patterns.md`, `development/constants-usage.md`, `testing/testing-patterns.md`; not read in full.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` has architecture, patterns, development, testing guides (list from Glob). Only AGENTS.md routing was read; no guide was opened for this analysis.

### Architectural Decisions
- Backend spec section 1 fixes the cause contract; section 5 fixes owner-only resume and the 403 body (`/Users/oleg_sotnichenko/codemie-dev/codemie/docs/superpowers/tasks/2026-12-02-recovered-run-token-backend/spec.md`). No UI ADR found.

### Derived Conventions
- See Patterns and Conventions above.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/workflows/__tests__/WorkflowDetailsPage.authCallback.integration.test.tsx:116-170`: tracks `auth_config_id` for AUTHENTICATION_REQUIRED; malformed JSON; non-AUTH status; (`:163` another AUTH case).
- `src/pages/workflows/details/WorkflowExecutions/__tests__/WorkflowExecutionsListItem.test.tsx:114-247`: style map and AUTHENTICATION_REQUIRED rendered as a known status.
- `src/pages/workflows/details/states/__tests__/WorkflowExecutionStateControls.test.tsx` (mocks `resumeWorkflowExecution`).
- `src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts` (body shape, error rethrow, refresh).
- `src/store/__tests__/chatGeneration.resumeWorkflowExecution.test.ts` (chat resume, fileNames).
- `src/pages/chat/components/ChatPrompt/__tests__/ChatPrompt.test.tsx:419-533` (resume mode; `isInterrupted` cases), plus `ChatPrompt.fileAttachment.test.tsx`, `ChatPrompt.premiumTooltip.test.tsx` (mock `resumeWorkflowExecution`).
- `src/pages/chat/hooks/__tests__/useWorkflowExecutionPoll.test.ts`; `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/ChatAiMessage.test.tsx`, `ChatAiMcpAuthPrompt.test.tsx`, `ChatAiMessage.valtio.integration.test.tsx`; `src/utils/__tests__/mcpAuth.test.ts`, `mcpAuthStatus.test.ts`, `mcpAuthDiagnostics.test.ts`.
- `src/store/__tests__/chats.pollIncompleteChat.test.ts` (merge of status).

### Testing Framework and Patterns
- vitest + React Testing Library (`vite.config.ts` `test.projects`, per AGENTS.md); stores mocked with `vi.fn()` objects.

### Coverage Gaps
- No test for a stop payload with `cause`; none for resume on AUTHENTICATION_REQUIRED; none for a 403 on resume (in either store or hook); `useExecutionResume` has no test found; `isChatActiveWorkflowStatus` / constants file: no dedicated test found.

---

## 5. Configuration and Environment

### Environment Variables
- None found for this area.

### Configuration Files
- `src/constants/workflows.ts`, `src/pages/workflows/constants.ts` (status to style map).

### Feature Flags and Deployment Concerns
- None found. The story says UI and backend go out together (backend spec section 1). The backend branch was read from the working tree of `/Users/oleg_sotnichenko/codemie-dev/codemie`; the checked-out branch was not confirmed to be `EPMCDME-18242_recovered-run-token-backend`.

---

## 6. Risk Indicators

- Task keeps the MCP flow in place (AC4): `WorkflowDetailsPage.tsx:58-67`, `parseMCPAuthRequiredErrorPayload` and `ChatAiMcpAuthPrompt` stay, with their tests (Section 2, Task Statements).
- Shared status sets reach 9 and 4 consumer files each; a change of AUTHENTICATION_REQUIRED membership moves list, header, polling and merge behaviour together.
- `WorkflowDetailsPage` JSON parse is ad hoc and untyped; the cause has no typed home in `WorkflowExecution`.
- Chat message may not carry the stop `output`; where the chat reads the cause is unverified.
- Resume error handling: details hook drops the body (fixed toast, `useExecutionResume.tsx:48`); chat writes the error into the message and also toasts generically. Neither branches on 403.
- Resume controls today need an Interrupted state node (`stateId`) and `executionStatus !== 'In Progress'`; AUTHENTICATION_REQUIRED has no such node.
- Backend stop now holds the run for MCP too (backend spec section 12): MCP stops will need resume in the UI too (story Context, AC9); the story AC list covers only the token cause for the new screens.
- Backend open questions (story): record stays claimable; checkpoint holds stopped step. Both decide whether AC2 can pass end to end.
- Speculative: an owner check in the UI needs the current user id compared with `execution.created_by`; field names (`user_id` vs `id`) differ between types (`WorkflowExecutionHeader.tsx:37-42`), not checked against `CreatedBy`.
- Speculative: a change of status sets needs matching updates in the listed tests (`WorkflowExecutionsListItem.test.tsx`, `useWorkflowExecutionPoll.test.ts`).

---

## 7. Summary for Complexity Assessment

The change is UI only and touches constants/types, three valtio stores, the stream error path, the chat prompt and AI message, and the workflow details page with its resume hook and state controls. The status AUTHENTICATION_REQUIRED sits in the final set and in no running set; the chat resume mode depends on an `interrupted` marker; the details controls depend on an Interrupted state node. The stop payload is a JSON string in `execution.output`; the UI reads only `auth_config_id` from it, and the MCP gate parser needs a `servers` array, so a payload with `cause` is not read as MCP today.

Test coverage near the area is good for MCP sign-in, resume stores, ChatPrompt resume mode and status rendering, and these tests must stay green. No test covers `cause`, resume from AUTHENTICATION_REQUIRED, or a 403 on resume. No SDK type exists for the stop payload; the SDK has the statuses only, so no SDK change is indicated by what exists.

Main risk factors: shared status sets with many consumers, two resume paths (JSON on the details page, stream in the chat) with different error handling, no known way for the chat to read the stop cause, and a backend contract that is read here from the working tree of a separate repo.

---

## 8. External References

- `story.md` (resolved): ACs AC1-AC4, parent AC10 (owner-only resume), Lands in S1 sub-MR; quoted where used above.
- Backend spec `/Users/oleg_sotnichenko/codemie-dev/codemie/docs/superpowers/tasks/2026-12-02-recovered-run-token-backend/spec.md` (resolved). Section 1: payload is a JSON string in `execution.output` (`output: Optional[str]`); read the top-level key `cause`; allowed value `"user_token_required"`; absent or unknown cause = MCP sign-in; example `{"error":"authentication_required","cause":"user_token_required","step_kind":"provider_tool","node_name":"step_2"}`; `step_kind` in `provider_tool | broker_exchange | mcp_forward`, informative; `node_name` added by BaseNode; payload has no token. Section 5: resume of an AUTHENTICATION_REQUIRED run is owner-only; a non-owner or an ownerless run gets 403, body `{"error":{"message":"Only the run owner can resume this execution","details":"Execution <id> stopped for sign-in and belongs to another user." (or "has no owner on record"),"help":"Ask the user who started the run to sign in and resume it."}}`; other statuses unchanged; same rule for MCP and token causes. Section 6: after a resumed run reaches SUCCEEDED, `execution.output` is `None`. Section 12: MCP stop now holds the run.
- Real code checked in `/Users/oleg_sotnichenko/codemie-dev/codemie/src/codemie/` (working tree; branch not confirmed): `core/exceptions.py:169-199` (`USER_TOKEN_REQUIRED_CAUSE = "user_token_required"`, `parse_stop_cause`, payload `{"error":"authentication_required","cause":"user_token_required","step_kind":<kind>}`; `node_name` is added by BaseNode, per spec); `rest_api/routers/workflow_executions.py:426-445,480` (`_require_owner_for_sign_in_resume`: 403, same message, details and help as the spec; called right after `validate_execution_workflow`; applies on `PUT /workflows/{id}/executions/{id}/resume`); `service/workflow_execution/stop_output.py` (clears the stop output after the run leaves the stop). The payload shape matches the spec.
- MR !5062: not opened; only the working-tree files above were read.
