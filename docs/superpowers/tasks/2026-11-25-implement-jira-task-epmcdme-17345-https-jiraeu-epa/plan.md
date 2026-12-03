# Empty-Answer Error With Retry (EPMCDME-17345) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Show the generic chat error plus a Retry button when an AI turn has no answer, live and after reload.

**Architecture:** One predicate decides "this turn is an empty-answer failure" from message fields. Both stream and non-stream paths mark such turns `status = MessageStatus.Error` with `response = DEFAULT_ERROR_MESSAGE`. `ChatAiMessage` renders the error and Retry from the same predicate. Retry removes the failed last turn and resends its request.

**Tech Stack:** React, TypeScript, Valtio, Vitest. Spec: requirements in task prompt (Jira EPMCDME-17345); research in `technical-analysis.md`.

Commit per task using the repository's existing convention (ticket key EPMCDME-17345 per `.ai-run/guides/standards/git-workflow.md`). Tests are written only on explicit request (AGENTS.md); `Test-first: no` lines state this.

## Global Constraints

- Reuse `DEFAULT_ERROR_MESSAGE` (`src/utils/api.ts:31`); no new wording.
- No backend recording, no migration, no automatic retries.
- Workflow, A2A, AgentCore, tool-confirmation, A2UI-only and auth-prompt turns display unchanged.

## Assumptions (recorded)

- Backend failed status value and error text are unverified (sibling ticket). Treat defensively: `status` in {`error`, `failed`} (case-insensitive) counts as failed; any non-empty stored response text is shown as-is.
- Stopped turns have no marker after reload (`generationStopped` is in-memory), so the legacy-empty check is conservative: only `status` success/absent AND no text, thoughts, auth rows, A2UI envelopes, execution status, files-in-response, and not workflow. `interrupted` is never an error.
- Retry is offered only on the last history group and never when `isSharedPage` (the only available signal; shared page has no prompt). Replacing a middle turn is not supported.
- `createChatGeneration` does not carry `dynamicToolsConfig`/A2UI data; retry resends message, raw message and files only.
- Replacement uses a new store action (delete failed turn, then resend), not `createChatGeneration` with `historyIndex` (which appends into the group).

## Review Focus

- Stop button during generation: no error (stream `aborted`/`generationStopped`).
- A2UI-only / auth-prompt / tool-confirmation turn with empty text: no error.
- Workflow turn with empty response: unchanged.
- Failed turn with status unknown value: shown with error, not blank.
- Retry on a turn in the middle of history: not offered.

---

### Task 1: Empty-answer predicate and types

**Files:**
- Modify: `src/types/entity/conversation.ts:41,182` (add `Failed = 'failed'` handling only if enum lacks it; keep `ChatMessage.status` string)
- Create: `src/utils/chatEmptyAnswer.ts`

**Interfaces:**
- Produces: `isEmptyAnswerTurn(message: ChatMessage, opts: { isWorkflow?: boolean }): boolean`, true when stored status is failed, or when status is success/absent and the turn is conservatively empty (see Assumptions) and `!message.inProgress && !message.generationStopped`.

Test-first: no — tests only on explicit request; predicate is covered by Review Focus cases if tests are later requested.

- [ ] Implement `isEmptyAnswerTurn` in `src/utils/chatEmptyAnswer.ts` per Assumptions; read field names from `ChatMessage` (`response`, `thoughts`, `mcpAuthPromptRows`, `a2uiEnvelopes`, `executionStatus`, `generationStopped`, `inProgress`). Export a constant `FAILED_STATUSES`.

### Task 2: Mark empty turns on stream and non-stream paths

**Files:**
- Modify: `src/store/chatGeneration.ts:1964-1967` (`_finalizeUnusableResponse`), `:1981-2033` (`_handleStreamResponse`)

**Interfaces:**
- Consumes: `isEmptyAnswerTurn` (Task 1).

Test-first: no — tests only on explicit request; failing case would be a streamed terminal chunk with no text leaving `response` undefined.

- [ ] In `_handleStreamResponse`, after the terminal chunk when the turn completed with no text, not `response?.aborted`, not `generationStopped`, not failed (`isFailedTurn`), and `isEmptyAnswerTurn` holds on the history item, set `response = DEFAULT_ERROR_MESSAGE` and `status = MessageStatus.Error`, and skip `markResponseReady`/`_refreshTurnFiles`. Same marker in `_finalizeUnusableResponse` so both paths are identical (AC4). Do not touch workflow/A2A/reconnect behavior: guard with `isWorkflow` and apply to `reconnectChatStream` result only via the shared helper if it hits the same branch.

### Task 3: Retry store action (replace failed turn)

**Files:**
- Modify: `src/store/chatGeneration.ts` (new action near `deleteChatMessage`, ~1221)

**Interfaces:**
- Produces: `retryChatTurn(chatId: string, historyIndex: number): Promise<void>`; resolves the user request, raw message and file names from `chat.history[historyIndex]`, removes that group locally (and via `deleteChatMessage` when it was persisted), then calls `createChatGeneration({ message, messageRaw, files, assistantId, isWorkflow, skillIds })` without `historyIndex`. No-op unless `historyIndex` is the last group.

Test-first: no — tests only on explicit request; failing case would be retry appending beside the failed message.

- [ ] Implement per signature, mirroring the argument mapping in `ChatUserMessage.tsx:135-143`. Earlier history groups must be untouched.

### Task 4: Render error and Retry in the AI message

**Files:**
- Modify: `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:322-356`, `ChatHistoryGroup.tsx:61`

**Interfaces:**
- Consumes: `isEmptyAnswerTurn`, `retryChatTurn`.

Test-first: no — tests only on explicit request; failing case would be a blank bubble for a message with `status: 'error'`.

- [ ] In `ChatAiMessage`, when `isEmptyAnswerTurn(message, { isWorkflow })`, render `DEFAULT_ERROR_MESSAGE` as content (replacing blank markdown) and, when `!isSharedPage` and this is the last group (pass `isLastGroup` from `ChatHistoryGroup`) and `canSubmit`, a `Button` (`ButtonType`/`ButtonSize` as at `:338-345`) labelled "Retry" calling `retryChatTurn`. Shared page shows the error with no button. Keep the action toolbar logic otherwise unchanged; hide copy/feedback for the error state. Constant for the "Retry" label goes in `src/constants/chats`.

### Task 5: Confirm stop and unchanged flows

**Files:**
- Modify: none expected (adjust Tasks 1-2 if a gap is found)

Test-first: no — verification step, not an implementation task with new code.

- [ ] Read through the stop path (`_handleGenerationAbort`, `stopChatGeneration`) and A2UI/tool-confirmation branches to confirm no empty-answer marker is set; fix guards in Task 1/2 code if any path leaks.
