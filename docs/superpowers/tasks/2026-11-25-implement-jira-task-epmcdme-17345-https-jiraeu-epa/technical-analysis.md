# Technical Research

**Task**: chat streaming ai-message retry empty-answer
**Generated**: 2026-11-25
**Research path**: filesystem

---

## 1. Original Context

Jira EPMCDME-17345 "UI: Show Empty-Answer Error With Retry"

## Context
- On the streaming path, a final chunk with no text and no error ends the loading state and leaves the AI message empty: no error, no content, no retry. The non-streaming path already shows the generic error message for an empty answer.
- The AI message component does not display a stored failed status, so after a reload a failed or empty turn shows a blank AI bubble. Chats saved before this change hold an empty answer with a successful status.
- There is no per-message retry in the chat. Retry for a workflow or a failed turn does not exist outside polling and resume.
- The shared chat page displays the same AI message component.

## Story
As a user chatting with an assistant, I want to see an error with a retry button when the assistant gives no answer so that I know what happened and can try again without retyping.

## Acceptance Criteria
- AC1: Given a streamed turn that ends with no text and no shown text, or with a failed empty-answer status from the backend, when the turn finishes, then an error message is shown in place of the answer.
- AC2: Given the error in AC1, when the user selects retry, then the same message is sent again without retyping, the failed turn is replaced by the new attempt and the earlier conversation is unchanged.
- AC3: Given a chat is reloaded or reopened, when it contains a turn stored as failed, or stored as successful with an empty answer (saved before this change), then that turn shows the error with the retry option and not a blank reply.
- AC4: Given the same empty answer on the streaming and non-streaming paths, when the turn finishes, then the error and the retry option look and behave the same.
- AC5: Given the shared chat page shows a conversation containing such a turn, when it is displayed, then the error is shown; retry is offered only where the viewer can send messages.
- AC6: Given the user stops a response or closes the chat during generation, when the turn ends, then no empty-answer error is shown.
- AC7: Given a turn that fails for another reason, or workflow, agent-to-agent, AgentCore or tool-confirmation chats, when they end, then their display is unchanged, except that a failed turn reloaded from storage now shows its error.

## Out of Scope
NG1: backend recording of failed turn (sibling ticket). NG2: root cause of empty answers. NG3: new error wording (reuse generic chat error message). NG4: automatic retries.

## Decisions
Generic error message reused; stops are not failures; backend records the failed turn; old stored rows handled at display time, no migration.

## Constraints
Depends on sibling `empty-answer-error-failed-turn-contract` for failed status/error text; display of old rows (AC3) does not depend on it. The AI message component and terminal-chunk handling are shared with workflows and the shared chat page.

---

## 2. Codebase Findings

Stack: React + TypeScript, Vite, Valtio stores, Vitest (`src/**/__tests__`).

### Existing Implementations

Purpose A: show an error when the assistant gives no answer.
- Non-streaming: `src/store/chatGeneration.ts:1931` `_handleNonStreamResponse` -> `_finalizeUnusableResponse` (1964) sets `historyItem.response = DEFAULT_ERROR_MESSAGE` and calls `finalizeFailedRequest` (414). Triggered for `!reader.ok` or no `data.generated`. The error is stored as the response text and rendered as plain markdown; no separate error state or flag.
- `DEFAULT_ERROR_MESSAGE = 'Oops! Something went wrong'` at `src/utils/api.ts:31`. Also used by `_classifyTerminalChunk` (2203) and `_handleGenerationStreamError` (2276). Many store tests reference it.
- Streaming: `_handleStreamResponse` (1969). `hasCompletedTurn` = `last || generated || capturedStreamText` (1981). Text is set only if `generated` or `capturedStreamText` (1994-1999). A terminal chunk with no text sets `inProgress=false` and `stream=null` and leaves `response` undefined, which gives the blank bubble. Terminal handling at 2175-2192 (`chunk.last`) calls `surfaceTerminalChunkError` (342), which toasts and flags thoughts when `success:false` or `execution_error` is set (`_classifyTerminalChunk`). It does not cover a chunk with no error and no text.
- `isFailedTurn` (2029) = `execution_error || thought.error` gates `markResponseReady` and `_refreshTurnFiles`.
- Stopped turns: `_handleGenerationAbort` (2297) sets `generationStopped=true` and `inProgress=false`. `stopChatGeneration` (1227) aborts, toasts `GENERATION_CANCELLED_MESSAGE` and posts `v1/conversations/{id}/abort`. `generationStopped` is in-memory only (`conversation.ts:180`). `response?.aborted` is also checked at 1977, 2011 and 2030.
- Stored status: `ChatMessage.status?: string` (`conversation.ts:182`; comment: `success` / `error` / `interrupted`). `MessageStatus` enum at `conversation.ts:41`. Its only reader is `lastTurnFinishedWithResponse` (`src/store/chats.ts:301-311`), which stays silent on error and interrupted turns after polling. `ChatAiMessage.tsx` never reads `message.status`.
- Rendering: `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:322-356` renders `<Markdown content={showRestoreFailed ? WORKFLOW_PROGRESS_RESTORE_FAILED_MESSAGE : markdownContent}>`. `showRestoreFailed` (176-184) is the only existing "failed" display, and it is workflow-only (`currentChat.isWorkflow`, `constants/chats`). A blank `markdownContent` renders nothing. The error toast comes from `toaster`.
- Rendered by `ChatHistoryGroup.tsx:61` (the only importer besides tests). Consumed by `ChatPage` and `SharedChatPage` through `useChatContext`.

Purpose B: retry the same message without retyping.
- No per-message retry exists (searched `retry|regenerate` in `src/pages/chat` and `chatGeneration.ts`; the only hits are poll and rename retries and resume error actions).
- Nearest mechanism, "resend": `ChatUserMessage.tsx:154` `handleResend` calls `send({message: request, messageRaw: requestRaw}, initialFiles)` -> `createChatGeneration({message, messageRaw, files, historyIndex: indexes.historyIndex, assistantId, isWorkflow, skillIds})` (135-143). Gated by `canSubmit`; hidden for `isSharedPage` (230).
- `createChatGeneration` (`chatGeneration.ts:833`) with a `historyIndex` and null `messageIndex` goes through `_addMessageToHistory` (1016-1042) "isEditingMessage", which pushes a new message into the existing history group (`chat.history[i].push`). It does not replace the failed one. The group is paginated through `totalMessages` / `onChangeMessageIndex` (ChatAiMessage props; `ChatAiMessageActions`). The request history is built by `transformChatHistoryFEtoBE(chat, historyIndex)` (875).
- Not carried by `createChatGeneration`: `dynamicToolsConfig`, `a2uiAction` (optional; `ChatPrompt.tsx:230` and `useChatInitialPrompt.tsx:45` are the other callers).
- Delete: `deleteChatMessage(chatId, historyIndex)` (1221) calls `v1/conversations/{id}/history/{i}` DELETE. `editChatGeneration` (1211) is PUT.

Purpose C: show the error on reload and on the shared page.
- History hydrates through `chatsStore.getChat` / `getSharedChat` (`src/store/chats.ts`). No transformation of `status` was found there (grep "status" in chats.ts shows only the lines cited), so it is passed through as backend JSON. The backend value set is unverified.
- `SharedChatPage.tsx:50-60` supplies the context `{isSharedPage: true, ...}` and renders no ChatPrompt, with the header "Read-only view". `ChatAiMessage.tsx:361` already hides the action toolbar when `isSharedPage`. No existing "viewer can send messages" flag was found: `isSharedPage` is the only signal, plus `canSubmit` in `ChatUserMessage`.

Other touched code: `ChatAiMessageActions.tsx` (copy / edit / export / feedback toolbar, hidden for auth prompts), `src/types/entity/conversation.ts`.

### Decisions Already in the Code
- Terminal handling keys on `chunk.last` alone (comment at 2172-2174); failure classification is done separately by `_classifyTerminalChunk` (`success !== false && execution_error === ''` is non-error; a missing `success` is not a failure). Recorded reason in comments (hedged/A2A omit `success`).
- Errors from a failed terminal chunk are shown as a toast plus thought flags, not as bubble content (342-348). The non-streaming empty answer is shown as the response text. Two different conventions exist today.
- A completed turn is `last || generated || capturedStreamText` (1981). An A2UI-only turn has no text and is valid (comment 1985-1988; `chats.ts:300` "text-less (A2UI-only) turns stay silent"). Empty text is therefore not always an error.
- `generationStopped` and `aborted` mark a stop; both are in-memory only. After reload a stopped turn has no marker (`conversation.ts:179-180`; the backend `status` may say `interrupted`, unverified).
- Errored turns are routed by `status` only in `chats.ts:308-309` (poll path).
- Tool-confirmation: `canShowDecision` applies only to the last message of the last history item (`ChatAiMessage.tsx:247-253`); `thoughts` can exist with an empty response.
- Auth-prompt turns (`mcpAuthPromptRows`, gitlab/jira/confluence prompts) have no text by design (`ChatAiMessage.tsx:171-172, 235-245`).
- Convention: store logic in `chatGeneration.ts` / `chats.ts`; components read through `useSnapshot`; constants in `src/constants/chats`; icons via `?react`; `Button` with `ButtonType` / `ButtonSize` (`ChatAiMessage.tsx:338-345`).

### Task Statements Checked Against the Code
- "Streaming final chunk with no text and no error leaves empty AI message": holds (1994-2005, 2175-2184; `response` is never set).
- "Non-streaming path already shows the generic error": holds (`_finalizeUnusableResponse` 1964-1967), as response text only. It also shows it for HTTP errors.
- "AI message component does not display a stored failed status": holds (no `status` read in `ChatAiMessage.tsx`; the only `status` reader is `chats.ts:308`).
- "No per-message retry": holds; the nearest is `ChatUserMessage.handleResend`, which is a user-message action and appends rather than replaces.
- AC2 "failed turn is replaced by the new attempt": contradicted for `createChatGeneration` with `historyIndex` (appends a new message into the same group, 1033-1039); the existing replacement path is `deleteChatMessage` + resend (backend DELETE).
- "Shared chat page displays the same AI message component": holds (`ChatHistoryGroup.tsx:61`, `SharedChatPage`).
- AC5 "retry offered only where viewer can send messages": no such flag exists apart from `isSharedPage`; the shared page has no prompt.
- "Backend failed status/error text" (sibling ticket): unverified; nothing in this repo defines the value. `MessageStatus.Error='error'` and the `ChatMessage.status` comment are the only hints. What would settle it: the sibling contract or a recorded backend response.
- "Reuse generic chat error message" keeps `DEFAULT_ERROR_MESSAGE` (`api.ts:31`) in place; consumers are in the section below.
- "Stops are not failures": holds in-memory (`generationStopped`, `aborted`); after reload no marker was found.

### Consumers of Changed Contracts
- `_handleStreamResponse` terminal handling and `hasCompletedTurn`: callers `_dispatchResponse` (1812-1817) and `reconnectChatStream` (1307-1314, uses `streamResult.last/generated/capturedStreamText`). Tests: `chatGeneration.terminalChunk.test.ts`, `.streamDrain`, `.reconnect`, `.a2ui`, `.responseReady`, `.dispatchFailure`, `.toolCallConfirmation`, `.resumeErrors`.
- `DEFAULT_ERROR_MESSAGE`: `api.ts`, `chatGeneration.ts` (1965, 2210, 2290), `skills.ts`, `schedulers.ts`, `schedulerRuns.ts`, and many store tests.
- `ChatMessage.status` / `MessageStatus`: `chats.ts:301-311` only.
- `ChatAiMessage` props and render: `ChatHistoryGroup.tsx:61`; tests in `ChatAiMessage/__tests__` (`.test`, `.valtio.integration`, `.artifactLinks.integration`, `.toolConfirmation`, `.font`, `ChatA2uiBlock`).
- `createChatGeneration` callers: `ChatPrompt.tsx:230`, `ChatUserMessage.tsx:135`, `useChatInitialPrompt.tsx:45`; `ChatAiMessage` also calls `editChatGeneration`.
- `responseReadyStore.markResponseReady` / `_refreshTurnFiles` run on completed non-failed turns (2030-2033); an empty streamed turn currently triggers both.

### Architecture and Layers Affected
Store (`chatGeneration.ts`, `chats.ts`), types (`conversation.ts`), the chat page component (`ChatAiMessage`, `ChatHistoryGroup`), and the shared page context (`SharedChatPage`, `useChatContext`).

### Integration Points
Backend stream chunks (`last`, `generated`, `success`, `execution_error`, `agent_error`, `thought`), `v1/conversations/{id}` history (`status`), the `/abort` endpoint, and the sibling backend contract.

### Patterns and Conventions
Valtio proxy mutation in the store; the message component derives state from `message` fields plus context; toasts via `@/utils/toaster`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management, component-patterns, error-handling-patterns, testing-patterns, accessibility-patterns). The guides were not read in depth. Conventions below are derived from code.

### Architectural Decisions
None recorded for empty answers. Inline: EPMCDME-14855 (stuck spinner on an unusable non-stream response, `chatGeneration.ts:1932`), EPMCDME-16432, and the ponytail note at `chats.ts:300`.

### Derived Conventions
See "Patterns and Conventions".

---

## 4. Testing Landscape

### Existing Coverage
Store: `src/store/__tests__/chatGeneration.*.test.ts` (terminalChunk, streamDrain, dispatchFailure, responseReady, a2ui, reconnect, toolCallConfirmation). Component: `ChatAiMessage/__tests__/*` including `ChatAiMessage.test.tsx` and `.valtio.integration.test.tsx`.

### Testing Framework and Patterns
Vitest with React Testing Library (`vite.config.ts` `test.projects`, per AGENTS.md). Stores are tested with mocked `api`.

### Coverage Gaps
No test found for: a streaming empty terminal chunk, `status`-based rendering, retry, or the shared page showing an error. Tests are written only on explicit request (AGENTS.md).

---

## 5. Configuration and Environment

### Environment Variables
None found for the feature area.

### Configuration Files
None relevant (`vite.config.ts` `test.projects` only).

### Feature Flags and Deployment Concerns
None found. `isChatContextualNamingEnabled()` is a flag for naming only.

---

## 6. Risk Indicators

- Shared terminal handling: `_handleStreamResponse` / `chunk.last` are used by workflow, A2A, tool-confirmation, A2UI-only and reconnect flows (`1307`); empty text is valid for A2UI-only turns and tool-call pauses (AC7).
- Existing mechanism kept in place: the generic-error toast plus thought flags (342-348) and the non-stream response-text error; see "Task Statements Checked" and "Consumers".
- AC2 "replaced": `createChatGeneration` with `historyIndex` appends rather than replaces. Speculative: replacement may need a delete or a new path; the backend history is rebuilt through `transformChatHistoryFEtoBE`.
- AC3 old rows: a successful status with an empty response is indistinguishable from auth-prompt, A2UI, tool-confirmation and workflow turns without checking `mcpAuthPromptRows`, `a2uiEnvelopes`, `thoughts`, `executionStatus` and `isWorkflow`; a stopped turn after reload has no marker.
- AC5: no "viewer can send" flag; `isSharedPage` is the only signal.
- Backend `status` values and error text are unverified (sibling contract).
- Retry via `createChatGeneration` does not carry `dynamicToolsConfig` or A2UI data; files are re-sent from `fileNames`.
- `ChatAiMessage.tsx` is already large (385 lines) and carries many branches.
- `responseReady` / `_refreshTurnFiles` fire on an empty completed turn today.

---

## 7. Summary for Complexity Assessment

Layers: store (streaming terminal handling and non-stream finalization in `chatGeneration.ts`, hydration in `chats.ts`), types, and the shared AI message component with its parent group and the shared page context. Probable change surface is 4-7 source files, plus a new error/retry UI piece. The main existing-code seams are `_handleStreamResponse` (1969-2033), `ChatAiMessage.tsx` render (322-356), and `ChatUserMessage.handleResend` / `createChatGeneration` for resend.

Technical novelty is moderate: there is no retry or error-bubble pattern, but resend and a failed-state render (`showRestoreFailed`) are close analogues. The hard parts are discriminating a true empty answer from valid text-less turns (A2UI, auth prompt, tool-confirmation, workflow, stopped) on both live and reloaded data, and replacing a turn rather than appending.

Test posture: strong store tests around terminal chunks and component tests exist and will need review as consumers; the new behaviors have no coverage. Key risks are listed in Section 6; the backend contract is outside this repository.

---

## 8. External References

None named by the task. The sibling `empty-answer-error-failed-turn-contract` is referred to by name only and has no path; it was not searched for.
