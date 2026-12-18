# Technical Research

**Task**: chat retry failed-turn variants regenerate (EPMCDME-17960)
**Generated**: 2026-12-07
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17960: Offer Retry on earlier failed turns and multi-variant groups in chat

Description: Follow-up from the review of EPMCDME-17345 (MR 2385). After that change, a turn that ends with no answer shows the generic error plus a Retry button, but Retry is limited to the last turn of the chat that has a single variant and a stored request. Earlier failed turns, and turns with several variants, show the error but no Retry.

- Why it was limited: Retry replaces the turn and resends its request as a new message at the end of the chat. On an earlier turn that would reorder the conversation, and on a variant group it would drop the sibling variants.
- To define first: the intended behaviour for Retry on an earlier turn (resend in place, or append at the end and keep the old turn) and on one variant of several (regenerate that variant only). This needs a product decision and possibly backend support for in-place regeneration.

Preconditions:
- The change from EPMCDME-17345 is in place.
- A product decision on Retry for earlier turns and variants is available.

Scenarios of Use:
1. A failed turn in the middle of a chat: the user sees the error and Retry, and Retry behaves as agreed.
2. A failed variant in a group of several variants: the user retries that variant, and the sibling variants stay.
3. The last failed turn of a chat: Retry behaves as in EPMCDME-17345.

Affected Areas:
- Chat UI: failed-turn error and Retry button.
- Chat generation and Retry flow in the frontend.
- Possibly backend support for in-place regeneration (to be decided).

Acceptance criteria:
1. A failed turn in the middle of a chat offers Retry with the agreed behaviour.
2. A failed variant keeps its siblings.
3. The last-turn behaviour from EPMCDME-17345 is unchanged.
4. Retry is not offered on the shared read-only page or for workflow chats unless agreed otherwise.
5. Tests cover the earlier-turn and variant cases.

Links: relates to EPMCDME-17345 "UI: Show Empty-Answer Error With Retry" (Closed). No backend or SDK tickets linked.

---

## 2. Codebase Findings

Project: React/TS, Vite, Valtio stores, vitest (`package.json`). Guides under `.ai-run/guides/` (none chat-retry specific).

### Existing Implementations

Purpose A: "see that a turn failed and recover from it without leaving the chat"
- Failure predicate `isEmptyAnswerTurn` / `emptyAnswerOptions` - `src/utils/chatEmptyAnswer.ts:52-85`. True for stored `status === error`, or a finished turn with nothing to show. False while `inProgress`/`generationStopped`/`filesCheck` set; workflow, A2A and Bedrock turns count only when stored failed. Consumers: `ChatAiMessage.tsx:201`, `chatGeneration.ts:448` (`markEmptyAnswerTurn`), `:2073`, `:2165`. Works for any history index and any variant (it takes one `ChatMessage`).
- Error rendering - `ChatAiMessage.tsx:202-204` (markdown = response or `DEFAULT_ERROR_MESSAGE`); toolbar hidden when `isEmptyAnswer` (`:424`). Renders for every group and variant today.
- Retry gate `canRetry` - `ChatAiMessage.tsx:205-212`: `isEmptyAnswer && !isSharedPage && !!isLastGroup && !!currentChat && !currentChat.isWorkflow && !!message.request && currentChat.history[historyIndex]?.length === 1`. Button at `:399-409` (label `RETRY_BUTTON_LABEL`, `src/constants/chats.ts:75`); `handleRetry` `:213-225` passes `selectedSkills` and `dynamicToolsConfig` from `useChatContext`.
- `isLastGroup` - computed in `ChatHistory.tsx:65` as last of `visibleHistory` (the infinite-scroll window), passed via `ChatHistoryGroup.tsx:65`; read only by `canRetry`.
- Store action `retryChatTurn` - `chatGeneration.ts:1284-1344` (declared `:139`). Guards: `chat.id === chatId`, `historyIndex === history.length - 1`, `group.length === 1` (silent return otherwise), `retryingChats[chatId]` lock. Then `DELETE v1/conversations/{id}/history/{historyIndex}` (404 tolerated as "never persisted"), `chatsStore.getChat` refresh (failure tolerated), removes stale local group on 404 path, then `createChatGeneration` WITHOUT `historyIndex` (new group appended at end). Resends `request`, `requestRaw`, `fileNames`, `assistantId ?? chat.assistantIds[0]`, `isWorkFlow`, `skillIds`, `dynamicToolsConfig`. Not resent: `contextOverride`, `a2uiAction`/`a2uiDataModel`.
- `retryingChats` lock is read by `ChatPrompt.tsx:163-165` (disables input while retrying); component also keeps local `isRetrying` state.

Purpose B: "resend a turn's request at its own position, keeping the other variants" - already exists as a different feature
- "Resend message" button on every user message - `ChatUserMessageActions.tsx:101-106` -> `ChatUserMessage.handleResend` `:165-167` -> `send` `:119-157` -> `createChatGeneration({ message, messageRaw, files, historyIndex: indexes.historyIndex, assistantId, skillIds, contextOverride })` (`:143-154`), then `onSubmit()` advances the group's active variant (`ChatHistoryGroup.tsx:55`). Shown when `!isSharedPage && !isInProgress` (`ChatUserMessage.tsx:241`); NOT excluded for workflow chats (edit is, `ChatUserMessageActions.tsx:79`). Disabled by `canSubmit` (`:79-89`) not by failure state.
- Edit of a user message uses the same path (new variant, `ChatUserMessage.tsx:159-163`); edit of an AI message is `editChatGeneration` (`chatGeneration.ts:1265-1275`, `PUT history/{historyIndex}` with `messageIndex`), not regeneration.
- A2UI re-answer uses the same `historyIndex` option: `submitA2uiAction(..., replaceHistoryIndex)` `chatGeneration.ts:1454-1500`.
- Mechanics in `createChatGeneration` (`:879-992`): with `historyIndex` set and `messageIndex` null, `_addMessageToHistory` (`:1072-1098`) pushes a new `ChatMessage` into `chat.history[historyIndex]` ("isEditingMessage"); `transformChatHistoryFEtoBE(chat, historyIndex)` (`src/utils/chatHelpers.ts:230-268`) sends only groups before `historyIndex` (last variant of each) as `history`; `ChatRequest.historyIndex` carries the index (`:940`). No frontend code removes groups after `historyIndex`. Backend handling of this (append variant, effect on later turns) is outside this repository.
- Variant UI: `ChatHistoryGroup.tsx:30-44` keeps `activeMessageIndex`; grows to newest variant on push, clamps on shrink. Switcher `ChatHistoryControls` is rendered inside `ChatAiMessageActions.tsx:160-166`, which is hidden for an empty-answer variant (`ChatAiMessage.tsx:424`), so a failed variant shows no switcher in its own bubble; siblings are reachable only via the user-message-side or after changing index elsewhere (user message actions at `ChatUserMessage.tsx:241`, not verified to include a switcher).
- Delete: `deleteChatMessage` (`:1277-1281`) is called only from `ChatUserMessageActions.tsx:67`; request is group-level (`historyIndex` only), no variant index.

Other touched code: `ChatPrompt.tsx:163-165` (`isInProgress` includes retrying); `src/types/chatGeneration.ts:151-168` (`ChatGenerationOptions.historyIndex/messageIndex`).

### Decisions Already in the Code

- Retry = delete + append new group, not in-place. `chatGeneration.ts:1283`, `:1332`; recorded in 17345 plan (`docs/superpowers/tasks/2026-11-25-implement-jira-task-epmcdme-17345-https-jiraeu-epa/plan.md:23-25`): "Replacing a middle turn is not supported"; replacement chosen over `createChatGeneration` with `historyIndex` "which appends into the group". Alternative: variant push (Purpose B).
- Group-level delete only (`DELETE history/{historyIndex}`): no endpoint call in the frontend deletes a single variant.
- Convention for per-turn actions: indices come from `indexes: ChatIndexes {historyIndex, messageIndex}` (`ChatHistory.tsx:24`), store actions take `(chatId, historyIndex[, messageIndex])`.
- Convention for guards: `isSharedPage` from `useChatContext` (`ChatAiMessage.tsx:85`; set `true` in `SharedChatPage.tsx:54`, `false` in `ChatPage.tsx:171`), `currentChat.isWorkflow`.
- Shared page uses the same `ChatAiMessage` component, so the gate lives in the component, not the store.
- Local `isRetrying` state plus store `retryingChats` lock: a double lock, store one keyed per chat (not per turn).
- Variant data: stored as groups of `ChatMessage[]` (`src/utils/chatHelpers.ts:131-223`), with variants being consecutive user/assistant pairs inside one `historyIndex`; `request`/`requestRaw`/`fileNames` are per-variant, so a variant's own request is available.

### Task Statements Checked Against the Code

- "Retry is limited to the last turn that has a single variant and a stored request" - holds (`ChatAiMessage.tsx:205-212`; store re-checks `:1290-1295`, no stored-request check in store beyond `?? ''`).
- "Earlier failed turns and multi-variant turns show the error but no Retry" - holds (error rendering is not gated by `isLastGroup`/length).
- "On an earlier turn that would reorder the conversation" - holds for current `retryChatTurn` (appends via `createChatGeneration` without `historyIndex`, `:1332`).
- "On a variant group it would drop the sibling variants" - holds (`DELETE` is group-level, `:1307`).
- "possibly backend support for in-place regeneration" - keeps an existing mechanism in place: frontend already does an in-place resend as a new variant via `historyIndex` (Resend button, `ChatUserMessage.tsx:165`; A2UI re-answer `:1491`). Whether the backend supports replacing a variant rather than appending is unverified (no backend code or SDK in this repository; would be settled by the backend handler of the generation request that carries `historyIndex`, or a backend ticket).
- "Retry is not offered on shared page or workflow chats" - holds today (`:207`, `:210`). Existing Resend button is offered in workflow chats (not excluded), different from the Retry gate.
- "Last-turn behaviour unchanged" - keeps `retryChatTurn` last-turn path (tests `src/store/__tests__/chatGeneration.retryTurn.test.ts:85-168`) in place; consumers: `ChatAiMessage.tsx:216`, `ChatPrompt.tsx:163` via `retryingChats`.
- 17345 plan assumption "retry resends message, raw message and files only" (`plan.md:24`) - contradicted by code: `dynamicToolsConfig` and `skillIds` are passed (`chatGeneration.ts:1338-1339`).

### Consumers of Changed Contracts

- `retryChatTurn(chatId, historyIndex, options)` signature/behaviour: sole caller `ChatAiMessage.tsx:216`; tests `chatGeneration.retryTurn.test.ts` (4 cases, all `historyIndex 0` single group); no other store or hook refers to it (searched `retryChatTurn` in `src/`).
- `isLastGroup` prop: `ChatHistory.tsx:65` -> `ChatHistoryGroup.tsx:29,65` -> `ChatAiMessage.tsx:75,208`; nothing else reads it.
- `retryingChats`: `chatGeneration.ts:122,875,1291,1303,1342`, `ChatPrompt.tsx:163-165`.
- `createChatGeneration` `historyIndex`/`messageIndex` options (if reused): callers `ChatUserMessage.tsx:143`, `chatGeneration.ts:1485` (A2UI), `ChatPrompt.tsx:264`, `useChatInitialPrompt.tsx:45`, self at `:910`, `:1332`. Both historyIndex-passing callers go through the `_addMessageToHistory` push path. Branch with both indexes set returns indices without pushing (`:1097`); no non-test caller sets `messageIndex` in `createChatGeneration`.
- `_completeCleanTurn`/`markEmptyAnswerTurn` mark the turn failed by mutating the `historyItem` regardless of position (`chatGeneration.ts:447`, `:2164`).

### Architecture and Layers Affected

UI component (`ChatAiMessage.tsx`, `ChatHistoryGroup.tsx`, `ChatHistory.tsx`), Valtio store (`chatGeneration.ts`, `chats.ts` `getChat`/`updateChatListItem`), utils (`chatEmptyAnswer.ts`, `chatHelpers.ts`), constants (`chats.ts`). Backend: unchanged unless in-place regeneration is chosen.

### Integration Points

- REST: `DELETE v1/conversations/{id}/history/{historyIndex}`, `PUT .../history/{historyIndex}` body `{message, messageIndex}`, generation stream request carrying `historyIndex` (`ChatRequest`, `src/types/chatGeneration.ts:96-130`). All backend semantics for variant-level operations are not visible here.
- `useChatContext` (`isSharedPage`, `selectedSkills`, `dynamicToolsConfig`) feeds retry options.

### Patterns and Conventions

- Store actions on a `proxy<ChatGenerationStoreType>` with typed interface at `chatGeneration.ts:120-240`; add declaration plus implementation.
- Store tests mock `@/utils/api`, `@/store/chats` and spy on `createChatGeneration` (`chatGeneration.retryTurn.test.ts:21-83`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management, component-patterns, testing-patterns, api-integration); no chat retry/variant guidance found (grep of `retry|variant` in state-management and component-patterns returned nothing).

### Architectural Decisions
17345 plan (see Decisions above) is the only recorded decision on retry scope: last group, not shared page, replacement via new store action.

### Derived Conventions
Per-turn UI gates are boolean expressions in the component (`canRetry`, `canShowDecision` `ChatAiMessage.tsx:305`); stored-state failure is derived, not persisted as a flag beyond `status`.

---

## 4. Testing Landscape

### Existing Coverage
- `src/store/__tests__/chatGeneration.retryTurn.test.ts`: `retryChatTurn` (single group, index 0: delete+refresh, 404, refresh failure), `_handleNonStreamResponse` and `_completeCleanTurn` empty-answer marking.
- `src/utils/__tests__/chatEmptyAnswer.test.ts`: predicate.
- `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/ChatAiMessage.test.tsx` exists; grep for `Retry|isEmptyAnswer|isLastGroup` in it returned no matches.

### Testing Framework and Patterns
vitest (`vite.config.ts` projects `unit` and `integration`), React Testing Library, valtio proxies mocked per file; `*.valtio.integration.test.tsx` variants exist for ChatAiMessage.

### Coverage Gaps
- No component test for the Retry button or `canRetry` gate (shown/hidden for last, earlier, multi-variant, shared, workflow).
- `retryChatTurn` guard branches (non-last index, multi-variant group, concurrent lock) untested.
- `ChatHistoryGroup` variant behaviour on push/shrink has no test in `ChatHistory/__tests__` (only scrollbar, tip, controls, action tests); Resend flow in `ChatUserMessage` has no test (existing tests: contextOverride, fileAttachment, chip).

---

## 5. Configuration and Environment

### Environment Variables
None found related to chat retry (searched `retry` in `src/` constants/config).

### Configuration Files
None governing retry.

### Feature Flags and Deployment Concerns
None found for retry; datasource flags (`FEATURE_FLAGS.*`) affect `createChatGeneration` context override only (`chatGeneration.ts:924-931`).

---

## 6. Risk Indicators

- Existing in-place mechanism for the same purpose: Resend message (`ChatUserMessage.tsx:165`) already regenerates a request at its own index as a new variant; the 17345 decision keeps delete+append (`retryChatTurn`) in place. See Existing Implementations B.
- Backend behaviour for `historyIndex` on an existing group (append variant vs replace, effect on later groups, `history` slicing at `chatHelpers.ts:240`) is unverifiable from this repository; no backend/SDK ticket is linked.
- Group-level delete only; per-variant removal has no frontend call (`chatGeneration.ts:1277`).
- A failed variant's bubble hides `ChatAiMessageActions`, which contains the variant switcher (`ChatAiMessage.tsx:424`, `ChatAiMessageActions.tsx:160`), so reaching siblings of a failed variant from that bubble is not possible today (switcher location verified; user-side alternative unverified).
- `isLastGroup` is relative to `visibleHistory` window (`ChatHistory.tsx:65`), while store guard uses `chat.history.length - 1` (`chatGeneration.ts:1290`); they can diverge when only part of history is loaded.
- `retryChatTurn` silently returns on guard failure (`:1290`, `:1295`), so a relaxed UI gate without a store change shows a button that does nothing.
- `retryChatTurn` does not resend `contextOverride` or A2UI data; Resend does send `contextOverride`.
- Existing 17345 tests cover only index 0 single group; component gate is untested.
- Speculative: Retry on a non-last group changes message ordering/time (`createdAt`) and `transformChatHistoryFEtoBE` history content for later turns; Speculative: workflow chats (Resend not excluded today) need an explicit exclusion if Retry shares code with Resend.
- Product decision (named precondition) is not recorded anywhere in the repository (searched `docs/` for 17960).

---

## 7. Summary for Complexity Assessment

Surface is frontend-only today: one gate expression (`ChatAiMessage.tsx:205-212`), one store action (`retryChatTurn`, `chatGeneration.ts:1284-1344`), and the `isLastGroup` plumbing through `ChatHistory`/`ChatHistoryGroup`. Retry currently deletes the whole group and appends a new one; the codebase also already has an in-place path that pushes a new variant into an existing group by passing `historyIndex` to `createChatGeneration` (Resend/Edit on user messages, A2UI re-answer). No code in the repo deletes or replaces a single variant, and backend semantics for variant-level operations cannot be verified here.

No novel libraries or config are involved. Test posture: store-level retry tests exist for the single last group only; there is no component test for the Retry gate, the variant group, or Resend, so the acceptance criterion on tests means new component and store cases.

Key risks: undecided product behaviour, unverifiable backend support for in-place replacement, the hidden variant switcher on a failed variant, the `isLastGroup` window versus store guard mismatch, and keeping the last-turn path (existing tests) unchanged.

---

## 8. External References

None named by the task. (EPMCDME-17345 / MR 2385 are referenced by key only; the in-repo record of that work was read: `docs/superpowers/tasks/2026-11-25-implement-jira-task-epmcdme-17345-https-jiraeu-epa/plan.md`.)
