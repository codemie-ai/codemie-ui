# Technical Research

**Task**: chat retry generation store
**Generated**: 2026-11-26
**Research path**: filesystem

---

## 1. Original Context

Resolve reviewer (Vladyslav) comment on MR 2385 (branch EPMCDME-17345_empty-answer-error-retry, "Show error with Retry when an AI turn has no answer"). His findings verbatim:

1. Retry deletes the failed turn and never sends the new one (AC2, high). retryChatTurn (src/store/chatGeneration.ts:1268) calls deleteChatMessage, which calls chatsStore.getChat (chatGeneration.ts:1241). getChat -> setOpenChat -> Object.assign (src/store/chats.ts:385-412, 556-587) replaces currentChat.history with the backend copy. After the backend removes the failed pair, that copy has length historyIndex. The guard at line 1275, current.history.length - 1 !== historyIndex, is then true, so the function returns before createChatGeneration. Result: the failed turn is gone from storage, no new attempt is sent, user has to retype. Fix: after the delete, check that the group is gone (current.history.length !== historyIndex), or drop the check and the splice and call createChatGeneration directly. Add a test for this path; none of the new behaviour has test coverage.

2. A non-streaming HTTP error now gets the empty-answer treatment (AC7, medium). _finalizeUnusableResponse (chatGeneration.ts:2029-2031) now sets status = Error. It is called from the !reader.ok branch (line 2000) as well as the empty-body branch (line 2017). A live HTTP failure therefore hides the action toolbar and shows Retry, which AC7 says must not change. Fix: set status only in the empty-body branch (line 2017), not in the shared helper.

Verify both claims against the code (line numbers may have drifted). Existing planning artifacts for the original feature are under docs/superpowers/tasks/ (earlier dated dirs) for AC context.

---

## 2. Codebase Findings

### Existing Implementations

**Retry of a failed turn**
- `src/store/chatGeneration.ts:1246-1290` `retryChatTurn`: guards (current chat, last group, single-variant group, `retryingChatIds` set), captures request/files/assistant from the failed message, `deleteChatMessage`, tolerates a 404, re-reads `chatsStore.currentChat`, guard at 1275, `splice(historyIndex,1)` at 1276, then `createChatGeneration`.
- `chatGeneration.ts:1239-1243` `deleteChatMessage`: `api.delete(v1/conversations/{id}/history/{i})`, then `chatsStore.getChat(chatId)`, then `updateChatListItem`. Other caller: `ChatUserMessageActions.tsx:67`.
- `src/store/chats.ts:385-412` `getChat` fetches and transforms the conversation and calls `setOpenChat` (line 398). `chats.ts:556-587` `setOpenChat`: if the opened-history copy has no pending message (inProgress or auth prompt) it does `Object.assign(existingChat, newChat)` (line 580), so `history` is replaced by the backend copy. A failed turn is not inProgress and carries no auth prompt, so it is replaced.
- Sole UI caller: `ChatAiMessage.tsx:200`.

**Marking a turn as failed**
- `chatGeneration.ts:434-439` `markEmptyAnswerTurn` (sets DEFAULT_ERROR_MESSAGE and status Error when `isEmptyAnswerTurn`), called via `_completeCleanTurn` on the stream path.
- `src/utils/chatEmptyAnswer.ts:28-50` `isEmptyAnswerTurn`: true for status error, or a finished turn with nothing to show. Retry UI keys on it.
- `chatGeneration.ts:423-430` `finalizeFailedRequest`: clears inProgress/stream, sets processingTime. Does not set status. Other callers at 480-528, 1971, 1977 (dispatch-failure paths) set no status.
- `chatGeneration.ts:1996-2027` `_handleNonStreamResponse`: `!reader.ok` branch calls `_finalizeUnusableResponse` at 2000. Empty-body (`data.generated` falsy) branch calls it at 2017.
- `chatGeneration.ts:2029-2033` `_finalizeUnusableResponse`: sets response, then (added on this branch, line 2031) `status = MessageStatus.Error`, then `finalizeFailedRequest`. It is the only helper shared by both branches (grep: only definition and those two call sites).

Other touched code: `ChatAiMessage.tsx`, `ChatHistory.tsx`, `ChatHistoryGroup.tsx`, `src/constants/chats.ts` (diff vs main, not part of the claims).

### Decisions Already in the Code
- `chats.ts:308` already excludes `status === MessageStatus.Error` from some behaviour (not read in depth).
- The retry flow intentionally tolerates a 404 on delete (turn never persisted); in that branch `getChat` is never reached, so local history is unchanged (length historyIndex+1).

### Task Statements Checked Against the Code

**Claim 1: holds.** After a successful delete, `deleteChatMessage` calls `getChat`, which `Object.assign`s the backend history (the failed group gone, length == historyIndex) into `currentChat`. Line 1275 `current.history.length - 1 !== historyIndex` is then `historyIndex - 1 !== historyIndex`, which is true, so it returns before `createChatGeneration`. Line 1276 `splice` is correct only for the 404 path, where local history is untouched (length historyIndex+1). Consequently the two paths need different handling: success path = nothing to splice, 404 path = splice needed. Reviewer's first fix (`length !== historyIndex`) would reject the 404 path, since the length there is historyIndex+1. Reviewer's second fix (drop check and splice) would leave the stale failed group on the 404 path. A condition that covers both: continue when the chat is the same and `history[historyIndex]` is either absent or still the same failed group, splicing only in the latter case. This is a fact about the two paths, not a chosen design.

**Claim 2: holds.** `_finalizeUnusableResponse` is shared by `!reader.ok` (2000) and the empty body (2017). With status = Error set in the helper, an HTTP-failure turn satisfies `isFailedStatus` in `isEmptyAnswerTurn` (non-workflow, not inProgress after finalize), so the UI treats it as empty-answer. Before this branch the helper set only response + finalize. The AC7 text should be confirmed in the earlier planning dir `docs/superpowers/tasks/2026-11-25-implement-jira-task-epmcdme-17345-https-jiraeu-epa/plan.md` and `technical-analysis.md` (not re-read here).

### Consumers of Changed Contracts
- `_finalizeUnusableResponse`: only the two call sites above.
- `deleteChatMessage`: `retryChatTurn` and `ChatUserMessageActions.tsx:67`; its `getChat` side effect is existing behaviour, unchanged by the branch.
- `isEmptyAnswerTurn`: consumed by `chatGeneration.ts` and the chat history UI.

### Architecture and Layers Affected
Store layer (`src/store/chatGeneration.ts`, `chats.ts` read-only), pure util `src/utils/chatEmptyAnswer.ts`, chat UI (`ChatAiMessage`).

### Integration Points
Backend `DELETE v1/conversations/{id}/history/{i}`, `GET v1/conversations/{id}`; `createChatGeneration` appends the new turn.

### Patterns and Conventions
Valtio proxy stores; module-level `retryingChatIds` Set for re-entrancy.

---

## 3. Documentation Findings

Guides exist under `.ai-run/guides/` (testing: `testing/testing-patterns.md`). Prior planning artifacts for EPMCDME-17345 are in the `2026-11-25-implement-jira-task-epmcdme-17345-...` dir (plan.md, technical-analysis.md, code-review-final.json). No ADRs.

## 4. Testing Landscape

### Existing Coverage
`src/store/__tests__/chatGeneration*.test.ts` (many split files, e.g. `dispatchFailure`, `storageGuards`, `responseReady`) and `chats.setOpenChat.test.ts`. Grep for `retryChatTurn`, `_finalizeUnusableResponse` and `MessageStatus.Error` in any test file returned nothing. The branch's only test change is a 5-line edit to `ChatAiMessage.test.tsx`.

### Testing Framework and Patterns
Vitest (`vite.config.ts` test.projects), per-topic split files in `src/store/__tests__/`.

### Coverage Gaps
`retryChatTurn` (success path, 404 path, guards), the `_handleNonStreamResponse` HTTP-error vs empty-body status, `markEmptyAnswerTurn`/`_completeCleanTurn`.

## 5. Configuration and Environment
None relevant.

---

## 6. Risk Indicators
- Claim 1 interacts with two paths (delete success replaces history; 404 leaves it); a one-line change to the guard can fix one path and break the other (`chatGeneration.ts:1275-1276`).
- `getChat` inside `deleteChatMessage` may also trigger `reconnectChatStream`/polling only if in-progress messages exist; not the case for a failed turn.
- Speculative: the test must mock `api.delete`/`chatsStore.getChat` so that `getChat` actually shrinks `currentChat.history`, otherwise the bug is not reproduced.
- Claim 2: removing the status from the shared helper means the empty-body branch (2017) must set it itself, and the two paths' `response` text stays the same.
- Zero tests for new behaviour.

## 7. Summary for Complexity Assessment

Both reviewer claims are confirmed against the current code; line numbers are unchanged. The change surface is one file (`src/store/chatGeneration.ts`): the post-delete guard/splice in `retryChatTurn` (lines 1274-1276) and the status assignment in `_finalizeUnusableResponse` (line 2031) relative to its two call sites (2000, 2017). Plus new tests, as a new test file under `src/store/__tests__/`.

No novel patterns; the subtlety is that the delete success path replaces local history while the 404 path does not, so the post-delete state differs between them. Test coverage for the retry and non-stream paths is nil today, but the store test setup is well established.

## 8. External References

None named by the task (MR 2385 and the earlier planning dir referenced for context only; the planning dir was located, not read).
