# EPMCDME-17960 Retry on earlier failed turns and failed variants - Implementation Plan

**Goal:** Offer Retry on any failed answer (earlier turn, or variant of a multi-variant turn); the new answer is added as a new variant in place. The last single-variant turn keeps the 17345 delete-and-append path.

**Spec:** `docs/superpowers/tasks/2026-12-07-epmcdme-17960/spec.md`. **Analysis:** `technical-analysis.md` (same dir).

**Conventions:** Commit per task using the repository's existing convention. Frontend only; no backend, SDK or endpoint change. Store tests extend `src/store/__tests__/chatGeneration.retryTurn.test.ts` (mocks `@/utils/api`, `@/store/chats`, spies on `createChatGeneration`); component tests go in a new `ChatAiMessage.retry.test.tsx` beside `ChatAiMessage.test.tsx` (copy its `valtio`, `@/store/chatGeneration`, `useChatContext` mock setup; give the `chatGeneration` mock a `retryingChats` object).

**Implementation-time check (AR-4, accepted risk):** the in-place path relies on the backend treating `historyIndex` on an existing group as Resend does (append a variant, leave later turns alone). It cannot be verified from this repo and the tests mock the API. While implementing Task 1, read how `createChatGeneration` sends `historyIndex` for Resend (`chatGeneration.ts:933-955`, `chatHelpers.ts:230-268`) and confirm the in-place call produces the same request shape. Record in the MR description that a dev-backend run is still owed for: a persisted failed earlier turn, a failed earlier turn the backend never stored, and a failed variant in a multi-variant turn, each followed by a reload (later turns and variants intact and in order). No spec change.

## Task 1: Store - in-place path in `retryChatTurn`

**Files:** `src/store/chatGeneration.ts:1283-1344` (and declaration `:139`), `src/store/__tests__/chatGeneration.retryTurn.test.ts`

Test-first: yes - store test calls `retryChatTurn('chat-1', 0, { messageIndex: 1 })` on a 2-variant group (and `retryChatTurn('chat-1', 0)` on a non-last single-variant group) and expects `createChatGeneration` called with `historyIndex: 0`, the failed variant's `request`/`requestRaw`/`fileNames`/assistant id, `skillIds`, `dynamicToolsConfig`, no `messageIndex` key, no `api.delete`, no `getChat`, and the group length unchanged by the action itself.

- [ ] Widen the options type to also pick `messageIndex` (the failed variant's index; optional, defaults to the only variant, so `retryChatTurn('chat-1', 0)` in the four existing tests is unchanged). Update the declaration at `:139` and the comment at `:1283`.
- [ ] Re-read group and variant from `chatsStore.currentChat` inside the action. Path choice lives only here: `historyIndex === chat.history.length - 1 && group.length === 1` runs the existing code untouched; everything else takes the new in-place branch.
- [ ] In-place branch: set `retryingChats[chatId]` before the first await, release in `finally` (same lock as `:1303`/`:1342`). Return early, mirroring the component gate, when the chat id differs, the lock is already held, the group or variant is missing at the index, the variant is no longer an empty-answer turn (`isEmptyAnswerTurn(variant, emptyAnswerOptions(chat, variant))`), the chat is a workflow, or the variant has no `request`.
- [ ] Call `createChatGeneration` with `{ message, messageRaw, files, assistantId: variant.assistantId ?? chat.assistantIds?.[0], isWorkFlow: chat.isWorkflow, skillIds: options.skillIds ?? [], dynamicToolsConfig, historyIndex }`. Do NOT forward `messageIndex`: with `historyIndex` also set, `_addMessageToHistory` (`:1097`) skips the push and the click does nothing.
- [ ] Add guard-branch tests: non-matching chat, lock held, missing variant, variant no longer failed, no request, workflow chat each leave `createChatGeneration` uncalled; lock is released after success and after a rejected `createChatGeneration`. Existing four cases stay green unchanged.

## Task 2: Component gate and `isLastGroup` removal

**Files:** `ChatAiMessage.tsx:61-77,199-225`, `ChatHistoryGroup.tsx:23-29,62-66`, `ChatHistory.tsx:65`, new `ChatAiMessage/__tests__/ChatAiMessage.retry.test.tsx`

Test-first: yes - component test renders a failed message and asserts the Retry button shows for: last single-variant, earlier turn, one failed variant of several; and is absent for shared page, workflow chat, no `request`, a chat with another message `inProgress`, and `retryingChats[chat.id]` set; clicking calls `retryChatTurn(chatId, historyIndex, { messageIndex: indexes.messageIndex, skillIds, dynamicToolsConfig })`.

- [ ] Remove the `isLastGroup` prop and the `currentChat.history[...].length === 1` condition from `canRetry` (`:205-212`); delete the prop plumbing in `ChatHistoryGroup.tsx` and `ChatHistory.tsx:65` (nothing else reads it).
- [ ] New gate: `isEmptyAnswer && !isSharedPage && !!currentChat && !currentChat.isWorkflow && !!message.request` and then, last, the busy test: not `retryingChats?.[currentChat.id]` (read via `useSnapshot(chatGenerationStore)`, optional chaining like `ChatPrompt.tsx:163-165`) and no message in `currentChat.history.flat()` with `inProgress`. Keep the busy scan last so healthy messages never evaluate it. Optionally share one `isChatBusy` helper with `ChatPrompt.tsx:165`.
- [ ] `handleRetry` (`:213-225`) passes `messageIndex: indexes.messageIndex` in the options.

## Task 3: Version switcher on a failed answer

**Files:** `ChatAiMessage.tsx:424-435` (render site), optionally `ChatAiMessageActions.tsx:160-166` if a switcher-only mode is cleaner; test in `ChatAiMessage.retry.test.tsx`

Test-first: yes - test renders a failed message with `totalMessages = 2` and expects "Previous version"/"Next version" buttons and `onChangeMessageIndex` called on click; with `totalMessages = 1` no switcher; on the shared page (`isSharedPage`) the switcher on a failed answer is checked too (shown or hidden per the existing behaviour for healthy answers on the shared page, and asserted either way).

- [ ] When `isEmptyAnswer && !isInProgress && !hasAuthPrompt && totalMessages > 1`, render only `ChatHistoryControls` (`ChatHistoryControls.tsx`, already returns null for one variant) with `totalMessages`, `indexes.messageIndex`, `onChangeMessageIndex`; the rest of the toolbar stays hidden. Keep the full-toolbar condition at `:424` unchanged.
- [ ] Keep layout with one owner: reuse the toolbar wrapper classes (`flex gap-4 items-center mt-1`) rather than a new style.

## Negative-constraint pass

negative-constraints (from spec Non-goals and Behaviour):
- No backend change, endpoint, per-variant delete or replace: Task 1 in-place branch only calls `createChatGeneration` with `historyIndex`, no `api.delete`.
- No change to Resend, Edit, A2UI re-answer, `editChatGeneration`: not touched in any task.
- No Retry in workflow chats or on the shared page: Task 1 guard and Task 2 gate.
- Retry does not resend `contextOverride` or A2UI data: Task 1 call omits both.
- No full toolbar on failed answers: Task 3 renders the switcher only.
- No change to `isEmptyAnswerTurn` / `emptyAnswerOptions`: Task 1 only calls them.
- 17345 last-turn behaviour unchanged: Task 1 keeps the existing branch and tests.

## Known differences carried from the approved spec

Raised by the architecture review but not adopted by the spec; implement as specified and name them in the MR: in-place Retry omits `contextOverride`, which Resend sends (AR-1); a failed A2UI answer is eligible for Retry and is re-asked as plain text (AR-2).
