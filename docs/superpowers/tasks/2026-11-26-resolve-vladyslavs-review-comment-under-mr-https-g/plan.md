# Retry and non-stream error fixes (MR 2385 review) Implementation Plan

> Commit per task using the repository's existing convention. Run no git operations unless the caller asks.

**Goal:** Fix two review findings in `src/store/chatGeneration.ts` (retry resends after delete; HTTP errors do not get empty-answer Error status) and cover them with Vitest tests.

**Architecture:** Two small edits in one store file; one new test file mirroring the mock setup of `src/store/__tests__/chatGeneration.dispatchFailure.test.ts` (mocked `@/utils/api`, `@/store/chats` with `getChat: vi.fn()`).

**Negative constraints:** keep `deleteChatMessage`'s `getChat` side effect unchanged (other caller `ChatUserMessageActions.tsx:67`); no refactoring; HTTP-failure behaviour (AC7) and response text unchanged; no git operations. Neither `length !== historyIndex` alone nor dropping the splice is acceptable.

### Task 1: retryChatTurn continues after both delete paths

**Files:** Modify `src/store/chatGeneration.ts:1274-1276`

- Test-first: yes — after a successful delete whose `getChat` mock shrinks `currentChat.history` to length `historyIndex`, `createChatGeneration` is called once; on delete rejecting with `{status: 404}` (history left at `historyIndex+1`) the stale group is removed and `createChatGeneration` is still called.
- [ ] Replace the guard and splice: return when `current?.id !== chatId`; if `current.history.length === historyIndex + 1` (404 path, stale group still local) splice it; else if `current.history.length !== historyIndex` return (unexpected state); then call `createChatGeneration` as before.

### Task 2: Only the empty-body branch sets Error status

**Files:** Modify `src/store/chatGeneration.ts:2017,2029-2031`

- Test-first: yes — `_handleNonStreamResponse` with `reader.ok === false` leaves `historyItem.status` unset, `response === DEFAULT_ERROR_MESSAGE`, `inProgress === false`, and `isEmptyAnswerTurn` is false; with `ok: true` and `json()` returning `{}` the status is `MessageStatus.Error`, response is the same text, `inProgress === false`.
- [ ] Delete `historyItem.status = MessageStatus.Error` from `_finalizeUnusableResponse`; in the empty-body `else` (line 2017) set `historyItem.status = MessageStatus.Error` immediately before calling the helper. Leave the `!reader.ok` branch (2000) untouched.

### Task 3: Tests

**Files:** Create `src/store/__tests__/chatGeneration.retryTurn.test.ts`

- Test-first: no — this task is the test file for Tasks 1 and 2 (written before the fixes there, verified failing, then passing).
- [ ] Add the three cases above (retry after successful delete, retry on 404, non-stream HTTP error vs empty body). Spy `chatGenerationStore.createChatGeneration` with `vi.spyOn(...).mockResolvedValue()`; seed `mockChatsStore.currentChat` with a one-group history whose single message has `request` set; in the success case make `mockChatsStore.getChat` mutate `currentChat.history.length = historyIndex` to mimic `setOpenChat`'s `Object.assign`.
