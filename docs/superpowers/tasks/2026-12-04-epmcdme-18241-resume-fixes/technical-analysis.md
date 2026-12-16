# Technical Research

**Task**: workflow resume mcp auth chat
**Generated**: 2026-12-04
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-18241 in repo /Users/oleg_sotnichenko/codemie-dev/codemie-ui (use projectPath of that repo). Two fixes to the workflow-recovery "Resume" UI for a workflow run stopped waiting for the user's MCP sign-in (see last commit c2a2b70b3 and the branch's workflow recovery commits):
1) Backend contract: the stop payload will carry "resumable": false when resume is impossible (MCP stop without checkpoint). Field absent => treat as resumable (old records). When false: do not show the banner, the Resume button, or the text "waiting for MCP sign-in"; render as on main before this feature.
2) Resume on an OLD message hits the LAST run. Pass the execution id of the displayed message to resume explicitly.
Tests needed for both cases and for an old payload without the field.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: decide from the stop payload whether a run is a resumable sign-in stop.
- `src/utils/workflowStopPayload.ts:22` `StopPayload` — fields cause, nodeName, authConfigIds, mcpConfigIds. No `resumable` field. `parseStopPayload:31` reads only `cause`, `node_name`, `auth_config_id`, `servers[].auth_config_id|mcp_config_id`; returns null for non-JSON.
- `getStopKind:81` — status AUTHENTICATION_REQUIRED => `'user_token'` if cause is `user_token_required`, else `'mcp'` (any other/unparsable payload is `'mcp'`). `getStopNodeName:89`. `isResumableStop:97` = status AUTH_REQUIRED and stopKind truthy. `isContinueModeStop:104` = resumable and `user_token`.
- Consumers of getStopKind (all pass the raw payload text):
  - `src/utils/chatHelpers.ts:257-258` — hydrate: sets `stopKind`, `stopNodeName` on a history message from `assistantItem.message`.
  - `src/store/chats.ts:101-110` `applyExecutionStatus` — merge of fresh poll data: recomputes `stopKind` from `fresh.response`; keeps the previous kind when no fresh response. Called at `chats.ts:115,122,130,572,582`.
  - `src/pages/workflows/WorkflowDetailsPage.tsx:67` — `stopKind` from `execution.output`; `:60-64` mcpConfigIds; `:78` `useStopSignInStatus(..., stopKind === 'mcp')`; `:240-247` renders the banner when `stopKind` is truthy.
  - `ChatAiMessage.tsx:293` and `ChatPrompt.tsx:175` use `isResumableStop` / `isContinueModeStop` on `message.stopKind`.
- Types: `src/types/entity/conversation.ts:204-206` (`executionStatus`, `stopKind`, `stopNodeName` on HistoryMessage), `:348-349` (second type with the same fields).

Purpose B: show the banner / Resume button / "waiting" text.
- Details page banner: `src/pages/workflows/details/WorkflowResumeBanner.tsx:29-32` NOTES (`mcp`: "This run is waiting for MCP sign-in."), `:34` signed-in note, Resume button `:47-54`. Test id `workflow-resume-banner`.
- Chat message: `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:291-297` `stopNote` (null if `supersededExecutionTurn`, null if not `isResumableStop`; texts "waiting for you to sign in" / "waiting for MCP sign-in"); `:299` `hidesStopPayload` (hides raw payload when `stopNote` and payload parses); `:300` `stoppedStepName`; `:435-451` renders note and, only for `stopKind === 'mcp'`, a Resume button calling `chatGenerationStore.resumeWorkflowExecution()` with no arguments.
- Chat prompt Continue mode: `ChatPrompt.tsx:169-175` (user_token stops only); submit `:230-236` calls `resumeWorkflowExecution(userInput, fileNames)`.
- "As on main before this feature": with no `stopNote`, the chat renders the raw payload text (hidesStopPayload false) and no resume UI; on the details page, no banner. Not verified against main in this research (no git diff run).

Purpose C: resume a specific run.
- Chat path: `src/store/chatGeneration.ts:1579` `resumeWorkflowExecution(userInput?, fileNames?)` takes NO execution id. It uses `chatsStore.currentChat` and the LAST message of the LAST history item (`:1585-1587`, `:1593`), builds `ChatRequest` with `workflowId: lastMessage?.assistantId`, `executionId: lastMessage?.executionId` (`:1595-1602`). Optimistic state flip and rollback act on `lastHistoryItem` (`:1604-1610`, `:1619-1620`). `send` goes to `_sendRequest(chat, historyIndex, messageIndex, data)`; request URL built at `:2082-2093` `v1/workflows/${data.workflowId}/executions/${data.executionId}/resume?stream=true`. Declared in the store interface at `:183`.
  - Root of fix 2: a Resume button on an older message resolves "last" instead of the displayed message. Related: `executionId` may be null on a local user turn (`:1136`, `:1636`).
  - Related precedent: abort at `:1761` and `:1784` also read `lastMessage?.executionId`.
- Details page path: `src/pages/workflows/details/hooks/useExecutionResume.tsx:44-83` `resume()` and `resumeWithMessage()` use the `executionId` hook param (page route execution); store call `src/store/workflowExecutions.ts:838` `resumeWorkflowExecution(workflowId, executionId, userInput?, fileNames?)` already takes explicit ids. Context type: `useExecutionsContext.tsx:20-29` (`resume: () => void`).
- Older-turn handling that exists: `supersededExecutionTurn` (`types/entity/conversation.ts:212`, set in `chatHelpers.ts:222`, copied at `chats.ts:567`) is true when a later turn references the same execution; ChatAiMessage hides the note then. A different, older execution is not superseded, so it still shows Resume.
- Poll liveness: `src/pages/chat/hooks/useWorkflowExecutionPoll.ts:59-66`.

### Decisions Already in the Code
- Stop kind is derived only from `cause`; anything not `user_token_required` is `'mcp'` (`workflowStopPayload.ts:86`). Convention: status and stop kind are changed together (`chats.ts:100`).
- The chat reads only the last message for resume, on purpose of the single-run chat model (`chatGeneration.ts:1585-1593`); reason: none found.
- Stored `stopKind` is kept on a poll without response (`chats.ts:105`): a derived flag stored on the message survives merges only if it travels the same way. A `resumable` value stored the same way would need the same merge rule (stored → read direction: payload text is the source; messages store the derived kind).
- Details page keys nothing by execution except `signedInExecutionId` (`WorkflowDetailsPage.tsx:66-77`).
- Chat stop-note texts duplicated in `ChatAiMessage.tsx:294-296` and `WorkflowResumeBanner.tsx:30-31`.

### Task Statements Checked Against the Code
- "stop payload will carry `resumable: false`" — unverified (backend outside this repo); `parseStopPayload` has no such field today. Backend repo `codemie` would settle it.
- "Field absent => treat as resumable (old records)" — current behavior matches for the absent case (all AUTH_REQUIRED stops with a kind are resumable). Test fixtures with payloads lacking the field: `utils/__tests__/workflowStopPayload.test.ts`, `chatHelpers.stopKind.test.ts`, `chats.stopKind.test.ts`.
- "Resume on an OLD message hits the LAST run" — holds: `chatGeneration.ts:1593-1599` reads the last message. Exact trigger: Resume button at `ChatAiMessage.tsx:445` passes nothing.
- "render as on main before this feature" — keeps in place: the `stopKind`-based path in 4 consumers (see below); no statement about the branch diff verified.
- "Do not show ... the text 'waiting for MCP sign-in'" — that text exists in two places: `ChatAiMessage.tsx:296` and `WorkflowResumeBanner.tsx:31`.

### Consumers of Changed Contracts
Changed contract 1: stop payload shape / `stopKind` semantics. Consumers:
- `chatHelpers.ts:257-258` (hydrate), `chats.ts:101-110` (merge, 5 call sites), `WorkflowDetailsPage.tsx:60-78,240` (banner, sign-in polling gate via `stopKind === 'mcp'`), `ChatAiMessage.tsx:291-300,435-451`, `ChatPrompt.tsx:172-175` (Continue mode, user_token only), `WorkflowResumeBanner.tsx`.
- `hidesStopPayload` (`ChatAiMessage.tsx:299`) depends on `stopNote`: a non-resumable payload would show as raw text again.
- `useStopSignInStatus.ts:25` runs focus/visibility checks when enabled; enabled by `stopKind === 'mcp'`.
- Whether a `user_token` stop could also carry `resumable: false` is not defined in the task.
Changed contract 2: `chatGenerationStore.resumeWorkflowExecution` signature (`chatGeneration.ts:183,1579`). Callers: `ChatAiMessage.tsx:445` (no args), `ChatPrompt.tsx:236` (userInput, fileNames; last message is intended there). Tests calling it: `store/__tests__/chatGeneration.resumeWorkflowExecution.test.ts`, `.resumeErrors.test.ts`, `.resumeRealValtio.test.ts`, `ChatPrompt.test.tsx`, `ChatAiMessage.test.tsx`.
- `useExecutionResume.resume` and `ExecutionContextValue.resume` (details page) already target the page execution id; callers of `resume`: `WorkflowDetailsPage.tsx:244`, `WorkflowExecutionStateControls.tsx`.

### Architecture and Layers Affected
- Util layer (`src/utils/workflowStopPayload.ts`), types (`types/entity/conversation.ts`), stores (`store/chats.ts`, `store/chatGeneration.ts`, `store/workflowExecutions.ts`), chat components (`ChatAiMessage`, `ChatPrompt`), workflow details page (`WorkflowDetailsPage`, `WorkflowResumeBanner`, `useExecutionResume`).

### Integration Points
- Backend endpoints: `PUT v1/workflows/{wf}/executions/{ex}/resume` (`workflowExecutions.ts:848`), streamed `.../resume?stream=true` (`chatGeneration.ts:2093`). MCP auth status: `utils/mcpAuthStatus` via `useStopSignInStatus`.
- Cross-repo: backend `codemie` owns the `resumable` field. Harness/SDK: not checked in this research (UI-only types; no SDK mirror of the stop payload found in this repo).

### Patterns and Conventions
- Valtio stores with `useSnapshot`; React FC with license header; derived stop data kept on HistoryMessage and merged in `applyExecutionStatus`.
- Guide: `.ai-run/guides/patterns/state-management.md`, `testing/testing-patterns.md`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/patterns/state-management.md`, `.ai-run/guides/testing/testing-patterns.md`, `.ai-run/guides/components/component-patterns.md` exist; not read in depth. No guide covers stop payload or resume.

### Architectural Decisions
- None found for resume. Inline comments only (`chats.ts:100`, `ChatPrompt.tsx:170`, `workflowStopPayload.ts:102`).

### Derived Conventions
- Stop-state helpers live in `workflowStopPayload.ts`; each has a unit test file beside it in `__tests__`.

---

## 4. Testing Landscape

### Existing Coverage
- `src/utils/__tests__/workflowStopPayload.test.ts`, `src/utils/__tests__/chatHelpers.stopKind.test.ts`, `src/store/__tests__/chats.stopKind.test.ts`.
- `src/store/__tests__/chatGeneration.resumeWorkflowExecution.test.ts` (15 matches), `chatGeneration.resumeErrors.test.ts`, `chatGeneration.resumeRealValtio.test.ts`, `chatGeneration.prepareRequestData.test.ts`.
- `src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`.
- `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/ChatAiMessage.test.tsx`, `src/pages/chat/components/ChatPrompt/__tests__/ChatPrompt.test.tsx` (+ fileAttachment, premiumTooltip).
- `src/pages/workflows/details/__tests__/WorkflowResumeBanner.test.tsx`, `src/pages/workflows/__tests__/WorkflowDetailsPage.resumeBanner.integration.test.tsx`, `src/pages/workflows/details/hooks/__tests__/useExecutionResume.test.tsx`, `.../states/__tests__/WorkflowExecutionStateControls.test.tsx`.

### Testing Framework and Patterns
- Vitest (`vite.config.ts` `test.projects`) with React Testing Library; one real-valtio test exists (`chatGeneration.resumeRealValtio.test.ts`) next to mocked-store tests. Contents of these files not read here.

### Coverage Gaps
- No test with a `resumable` field (field does not exist). Whether any existing test resumes a non-last message was not checked; `resumeWorkflowExecution` has no id parameter, so none can.

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant (searched resume/mcp-auth code).

### Configuration Files
- `vite.config.ts` test projects; `package.json` scripts.

### Feature Flags and Deployment Concerns
- None found for resume in the searched code.

---

## 6. Risk Indicators

- Existing mechanism for the same purpose kept in place: `getStopKind`/`isResumableStop` stay the single source for 4 consumers (see Consumers of Changed Contracts); a new flag must reach all of them, including the merge in `chats.ts:101-110` and the details page `:60-78,240`.
- `hidesStopPayload` ties raw-payload hiding to `stopNote`; a non-resumable stop changes what the chat shows (`ChatAiMessage.tsx:299`).
- Speculative: the sign-in polling gate (`WorkflowDetailsPage.tsx:78`) and `mcpConfigIds` use `stopKind === 'mcp'`, so they depend on how a non-resumable stop is classified.
- Speculative: the optimistic status flip and rollback in `resumeWorkflowExecution` act on the last item; an explicit id affects `lastHistoryItem`, `lastMessage`, and the user-input path that pushes a new history item (`chatGeneration.ts:1627-1642`).
- Backend contract not verifiable here (`resumable` name and where in the payload).
- Two copies of the "waiting for MCP sign-in" text.
- Test posture: 15 files cover this area; mocked and real-valtio styles coexist.

---

## 7. Summary for Complexity Assessment

The change touches the util layer (`workflowStopPayload.ts`), the message merge/hydrate path (`chatHelpers.ts`, `chats.ts`), the chat message component and the resume action in `chatGeneration.ts`, plus the workflow details page and its banner. About 8 source files are involved; the details page resume path already takes explicit ids, while the chat path (`resumeWorkflowExecution`) has no id parameter and reads the last message.

Technical novelty is low: it extends existing derived-flag handling (`stopKind`) and an existing function signature. The stop kind has five consumers, so one flag must be read the same way in all of them, including the poll merge that keeps old values when no fresh response arrives.

Test coverage is dense (15 files across util, store, chat components, details page). New cases fit existing files. The main risks are the unverified backend field and the optimistic status flip tied to the last item.

---

## 8. External References

None named by the task.
