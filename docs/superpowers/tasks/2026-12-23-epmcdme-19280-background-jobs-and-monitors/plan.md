# EPMCDME-19280 `codemie-ui` Plan

> Commit per task using `.ai-run/guides/standards/git-workflow.md` (`EPMCDME-19280: <summary>`).

**Goal:** Persist active CodeMinions background jobs/subagents/monitors past turn end/reload in the existing hierarchy, show non-success outcomes and assistant-only follow-ups idempotently, and enforce stop/limit latching and notices.

**Architecture:** Align directly to co-deployed `codemie` behind `codeminionSteps.ts`, `chatHelpers.ts`, `codeminionChat.ts`, and leaf `conversationStopLatch.ts`; wire persistence, placement hardening, and stop latching in stores; update `createThoughtView`, `Thought`, `ThoughtHeader` without altering workflows/foreground steps.

**Tech Stack:** TypeScript, React, Valtio, Vitest.

---

### Task 1: Locked Contract Types & Background-Step Helpers

Test-first: yes — failing tests for metadata helpers, monotonic/gateway merge guards, `closeBackgroundStep`, and `resolveBackgroundOutcome`.

**Files:**
- Modify: `src/types/entity/conversation.ts:131-243,355-395`
- Modify: `src/utils/codeminionSteps.ts:21-40`
- Test: `src/utils/__tests__/codeminionSteps.node.test.ts`

- [ ] **Step 1:** Replace `isProcessStep` tests with failing cases for Step 2–3 (`session_terminal`, `deliveries`/`event_id`, host-origin `stopped` without `aborted`). Run `npx vitest run src/utils/__tests__/codeminionSteps.node.test.ts` (FAIL).
- [ ] **Step 2:** In `conversation.ts`, add `ChatMessage.isFollowUp?: boolean`, `HistoryItemBackend.role?: 'user'|'assistant'|'User'|'Assistant'`, and export:
  ```ts
  export type BackgroundTaskKind = 'command' | 'subagent' | 'monitor'
  export type BackgroundTaskState = 'running' | 'completed' | 'failed' | 'stopped' | 'unknown'
  export type BackgroundStopReason = 'quota_limit' | 'session_stopped' | 'model_changed' | 'interrupted' | 'adapter_exited'
  export interface BackgroundTaskMeta { task_id: string; kind: BackgroundTaskKind; state: BackgroundTaskState; exit_code: number | null; stop_reason?: BackgroundStopReason }
  export interface BackgroundDeliveryItem { delivery_id: string; task_id: string; task_kind: BackgroundTaskKind; event_id?: string }
  export interface BackgroundDeliveryMeta { delivery_id: string; task_id: string; kind: BackgroundTaskKind; event_id?: string | null; continuing: boolean; deliveries?: BackgroundDeliveryItem[] }
  ```
- [ ] **Step 3:** In `codeminionSteps.ts`, drop `PROCESS_STEP_ID_REGEX`/`isProcessStep`; export `backgroundTaskMeta`, `backgroundDeliveryMeta`, `isBackgroundStep`, `isBackgroundRunning`, `isBackgroundDelivery`, `isSessionTerminalFrame`, `mergeBackgroundStep`, `closeBackgroundStep`, `resolveBackgroundOutcome`. Keep first `author_name`/`parent_id`, immutable `task_id`/`kind`, block non-gateway mutation of `gateway` steps and reverting terminal/aborted states to `running`/`in_progress`, replace `message` on terminal/snapshot updates, append running deltas. Map `resolveBackgroundOutcome`: `failed`/error->`Error`/`Failed`, `stopped`/aborted->`Warning`/`Stopped`, `completed`->`Success`/`Success`, `unknown`/unspecified->`NotStarted`/`Ended`. Re-run test (PASS).

---

### Task 2: Stop/Sleep Predicates, Leaf Stop Latch, Quota Copy & Limit Notice

Test-first: yes — failing tests for `isSessionStopped`/`isSessionSleeping`, leaf stop-latch API (`engageStopLatch`/`syncStopLatchFromState`/`isLatched`/`noteUserSend`/`clearStopLatch`), `limitStopMessage`, and `limit` beating `sleeping` only.

**Files:**
- Modify: `src/store/sendRefusal.ts:53-65`
- Modify: `src/utils/codeminionChat.ts:65-115`
- Create: `src/store/conversationStopLatch.ts`
- Modify: `src/pages/chat/components/CodeMinionNotice.tsx:66-105`
- Test: `src/utils/__tests__/codeminionChat.test.ts`
- Create: `src/store/__tests__/conversationStopLatch.node.test.ts`
- Test: `src/pages/chat/components/__tests__/CodeMinionNotice.test.tsx`

- [ ] **Step 1:** Add failing tests for Step 2–3 (`limit_scope: 'project'|'member'|null`, `limit` ahead of `sleeping` only while `waking`/`recovering`/`recovered` win; leaf stop latch engaging on stop/`stop_phase==='stopping'`/`isSessionStopped`, persisting pre-stop refs across resume, clearing chat latch on next live state after `noteUserSend` even without `session_id` rotation or on rotated `session_id`, and `clearStopLatch`); run `npx vitest run` on all 3 test files (FAIL).
- [ ] **Step 2:** Export `MONTHLY_QUOTA_COPY` (`project`/`member`) from `sendRefusal.ts` for `LIMIT_REFUSALS`. In `codeminionChat.ts`, add `limit_scope?: 'project'|'member'|null` and `active_background_tasks?: number` to `CodeMinionDetail`; export `isSessionStopped` (`input` `'closed'|'continue'` or `stop_reason==='limit'`), `isSessionSleeping` (`sleeping && !isLive && !isSessionStopped`), and `limitStopMessage` (`MONTHLY_QUOTA_COPY` + `STOP_REASON_TEXT.limit`). Create leaf module `src/store/conversationStopLatch.ts` (importing only types + `codeminionDetail`/`isSessionStopped` from `codeminionChat.ts`, zero store imports) exporting `engageStopLatch`, `syncStopLatchFromState`, `isLatched`, `noteUserSend`, `clearStopLatch`.
- [ ] **Step 3:** In `CodeMinionNotice.tsx`, return `lifecycleMessage` early only when `lifecycle.kind !== 'sleeping'`; render `limitStopMessage` for `stopReason==='limit'` ahead of `sleeping`. Re-run all 3 test files (PASS).

---

### Task 3: History Hydration & Assistant-Only Follow-Ups

Test-first: yes — failing tests for `{ sessionStopped }` hydration, standalone `role: 'assistant'` follow-ups + role-less parity fallback, 1-row FE-to-BE/feedback indexing, sync state/latch dispatch, hidden user bubble, and disabled Retry.

**Files:**
- Modify: `src/utils/chatHelpers.ts:113-356`
- Modify: `src/store/chats.ts:703-770,924-934,1198-1230`
- Modify: `src/pages/chat/components/ChatHistory/ChatHistoryGroup.tsx:52-69`
- Modify: `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:85-98`
- Test: `src/utils/__tests__/chatHelpers.test.ts`
- Test: `src/store/__tests__/chats.test.ts`
- Create: `src/pages/chat/components/ChatHistory/__tests__/ChatHistoryGroup.test.tsx`
- Test: `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/ChatAiMessage.retry.test.tsx`

- [ ] **Step 1:** Add failing tests for Step 2–3 (incl. foreground abort, role-less history odd-index parity fallback alongside explicit `role` standalone follow-ups, `getSharedChat` ended, Retry disabled on `isFollowUp` even with `fileNames`); run `npx vitest run` on all 4 test files (FAIL).
- [ ] **Step 2:** In `chatHelpers.ts`, pass `{ sessionStopped?: boolean }` to `normaliseThought` (keep `in_progress` on `isBackgroundRunning` unless `sessionStopped` -> `closeBackgroundStep(t, 'stopped')`); detect assistant rows via `item.role !== undefined ? item.role.toLowerCase() === 'assistant' : index % 2 === 1` (falling back to odd-index parity `2 * i + 1` whenever `item.role` is undefined) in `latestTurnPerExecution`/`transformHistoryGroup`; emit standalone assistant rows as `isFollowUp: true, request: ''`; omit `ROLE_USER` for `isFollowUp` in `transformChatHistoryFEtoBE`; count actual rows (`1` vs `2`) in `getChatBEMessageIndex`.
- [ ] **Step 3:** In `chats.ts`, sync-dispatch `raw.live?.state` (+ `syncStopLatchFromState(id, raw.live?.state, loadedEntryKeys)` from `conversationStopLatch.ts`) before render in `getChat`; pass `{ sessionStopped: isSessionStopped(raw.live?.state ?? conversationStateStore.get(id)) }` in `getChat`/`readUnshownChat`/`takeServerHistory` and `{ sessionStopped: true }` in `getSharedChat`. Skip `<ChatUserMessage>` on `isFollowUp` (`ChatHistoryGroup.tsx`); return `false` early on `isFollowUp` in `acceptsRetry` (`ChatAiMessage.tsx`). Re-run tests (PASS).

---

### Task 4: Live Persistence, Background Merge, History Indexing & Stop/Send Hooks

Test-first: yes — failing tests (updating `:445-575`) for nested `isBackgroundRunning`, gateway background merge without `takeOverThought`, `latched` threaded through `_applyFrames`/`_handleThought`/`mergeChildren`/`mergeThought`, `closeProcessSteps`, `historyItem.historyIndex`/`nextHistoryIndex` fallback, `noteUserSend` on send/continue, and `POST /stop`.

**Files:**
- Modify: `src/store/chatGeneration.ts:435-455,533-660,1455-1520,1587-1615,1955-1970,2950-3080`
- Test: `src/store/__tests__/chatGeneration.applyFrames.node.test.ts`
- Test: `src/store/__tests__/chatGeneration.test.ts`

- [ ] **Step 1:** Update `chatGeneration.applyFrames.node.test.ts:445-575` to `metadata.background_task` and add failing cases across both test files for Step 2 (incl. gateway stop frame updating a host-origin top-level/child background step preserving `author_name`/`parent_id`/`children`, `latched` blocking `in_progress`, `historyItem.historyIndex` set on send + `nextHistoryIndex` array-index fallback, and `createChatGeneration` calling `noteUserSend(chat.id)` so a resumed session clears the chat latch on live state without `session_id` rotation); run `npx vitest run` on both test files (FAIL).
- [ ] **Step 2:** Set `staysOpen = isBackgroundRunning`. Thread `latched?: boolean` from `_applyFrames` (`:2990-3030`) / `applyThoughtChunks` (`:533-541`) / `_handleThought` (`:3053-3080`) through `mergeChildren` (`:547-557`) into `mergeThought` (`:559-586`), passing `isLatched(chatId, historyItem.entryKey)` from `_processStreamChunk` (`:2953`) when `chatId` is present. In both `mergeChildren` (`:547-557`) and `_handleThought` (`:3053-3080`), when `source === 'gateway'` updates an existing `isBackgroundStep`, merge via `mergeThought`/`mergeBackgroundStep` (promoting `source = 'gateway'` while keeping `author_name`/`parent_id`/nested `children`) instead of calling `takeOverThought`. In `mergeThought` (and new thoughts in `_handleThought`), delegate background merges to `mergeBackgroundStep` and block reopening `in_progress: true` / reverting to `running` when `latched`. Close nested steps in `closeProcessSteps` via `closeBackgroundStep` (`'stopped'` vs `'unknown'`, skipping `interrupted` on `'idle'`). In `createChatGeneration` (`:1455-1520`) / `_createHistoryItem` (`:1587-1615`), compute `nextHistoryIndex` as `max(group[0]?.historyIndex ?? groupIdx) + 1` (0 when empty), set `historyItem.historyIndex = data.historyIndex`, and call `noteUserSend(chat.id)` (from `conversationStopLatch.ts`). On `POST /stop` (`:1955-1970`), call `engageStopLatch` (from `conversationStopLatch.ts`) + `closeProcessSteps`. Re-run both test files (PASS).

---

### Task 5: Placement Hardening, Alias Lookup & Stop Latch Wiring

Test-first: yes — failing tests (updating `:1122-1201`) for `isQuestionOpen`, sleeping vs stopped/`session_terminal` (`history_ref: null`), aliased pre-stop refs, resumed session clearing chat latch without `session_id` rotation, `historyIndex` fallback in `mergeKeys`/`appendEntry`, concurrent/cursor-backed follow-ups, `refresh` hardening, and `setLive`.

**Files:**
- Modify: `src/store/conversationPlacement.ts:55-258`
- Modify: `src/store/conversationEvents.ts:45-245`
- Modify: `src/store/chatGeneration.ts:1955-1970`
- Test: `src/store/__tests__/conversationEvents.test.ts`

- [ ] **Step 1:** Update `:1122-1201` and add failing regressions for Step 2–3 (incl. `history_ref: null` `session_terminal`, aliased refs across Continue, resumed session clearing chat latch via `noteUserSend` without `session_id` rotation while pre-stop refs stay closed, `mergeKeys`/`appendEntry` with missing `historyIndex` fallback, concurrent follow-ups, cursor-backed `wasAppended`); run `npx vitest run src/store/__tests__/conversationEvents.test.ts` (FAIL).
- [ ] **Step 2:** In `conversationPlacement.ts`, export alias-aware `findEntry`, `collectRefsAndAliases`, `purgeHeld`, `clear`; skip `isFollowUp`/keyed entries in `mergeKeys` and match paired groups by `group[0]?.historyIndex ?? groupIdx`; dedup `appendEntry` by `entryKey` and `delivery_id` (`deliveries` too), inserting sorted by `group[0]?.historyIndex ?? groupIdx`; in `refresh`, fetch `?include_live=true` with `withDeadline(HISTORY_READ_TIMEOUT_MS)`, pass `{ sessionStopped }`, coalesce per `chatId`, retry once on `onState`/`keyEntry` before `'dropped'`.
- [ ] **Step 3:** In `conversationEvents.ts`, consume `engageStopLatch`, `syncStopLatchFromState`, `isLatched` from `conversationStopLatch.ts`; use `isSessionStopped`/`isSessionSleeping` (`isQuestionOpen` keeps background steps open). Engage latch with `conversationPlacement.collectRefsAndAliases(chat)` + `conversationPlacement.purgeHeld(chat.id)` on `stop_phase==='stopping'`, `isSessionStopped`, `session_terminal` (and wire `collectRefsAndAliases` + `purgeHeld` into `chatGeneration.ts:1955-1970` `POST /stop`); sync live states via `syncStopLatchFromState` so the chat latch clears only after `noteUserSend` or rotated `session_id` while pre-stop refs stay closed. Check `item.chat.some(isSessionTerminalFrame)` BEFORE `if (!ref) return` in `applyTurnFrames`. Drop `loadedEntry` (use `conversationPlacement.findEntry`), enforce `isLatched` pre-`place()` and in `applyToEntry` (passing `latched` to `chatGenerationStore._applyFrames(entry, fresh, origin, latched)`), guard `setLive` in direct/held paths, skip `clearEntry` on `wasAppended` when `lastEventId(chat.id) !== null`. Re-run test (PASS).

---

### Task 6: Watchdog Signature, `_readState` Ordering & Cleanup

Test-first: yes — failing tests for earlier-turn background steps in `transcriptSignature`, `stateEventOrder` guard in `_readState`, and `detach`/`reset_epoch` cleanup.

**Files:**
- Modify: `src/store/conversationStream.ts:683-695,861-945`
- Modify: `src/store/chats.ts:1575-1582`
- Test: `src/store/__tests__/conversationStream.test.ts`

- [ ] **Step 1:** Add failing tests for Step 2; run `npx vitest run src/store/__tests__/conversationStream.test.ts` (FAIL).
- [ ] **Step 2:** Include `(id, in_progress, state)` of background steps across all turns in `transcriptSignature`, add `(stateEventOrder.get(chat.id) ?? 0) > issued` guard to `_readState`, and call `conversationPlacement.clear(chatId)` + `clearStopLatch(chatId)` (from `conversationStopLatch.ts`) in `detach` and `chats.ts` `resetEpoch.onChange`. Re-run test (PASS).

---

### Task 7: Activity View — Collapsed Ancestors, `pinExpanded` & Outcome Badges

Test-first: yes — failing tests for collapsed post-turn running ancestors, `pinExpanded: false` toggling + header styling, workflow defaults, and outcome precedence.

**Files:**
- Modify: `src/components/Thought/Thought.tsx:28-55,84-140`
- Modify: `src/components/Thought/ThoughtHeader.tsx:90-135`
- Modify: `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.tsx:69-78,166,194-235`
- Test: `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/thoughtView.codeminion.test.tsx`
- Test: `src/components/Thought/__tests__/Thought.test.tsx`

- [ ] **Step 1:** Add failing tests for Step 2–3 (incl. omitted `pinExpanded` default, approval + running descendant coexistence); run `npx vitest run` on both test files (FAIL).
- [ ] **Step 2:** In `Thought.tsx`, add `ThoughtView.pinExpanded?: boolean`, compute `pinned = view?.pinExpanded ?? (!!view?.forceExpanded || isInProgress)` and `showContent = pinned || isExpanded`, passing `isOpen={showContent}` and `canToggle={!pinned}` to `ThoughtHeader`. In `ThoughtHeader.tsx` (leaving `getThoughtStatus` `:52-58` untouched), accept optional `isOpen`/`canToggle` (defaults: `isExpanded || isInProgress`, `!isInProgress`) for `rounded-b-none` (`:122`), `aria-expanded`, click toggle, and chevron (`:125`).
- [ ] **Step 3:** In `thoughtView.tsx`, compute `runningAncestorIds` even when `!message.inProgress`, set `forceExpanded` only on `isOnWaitingPath || (message.inProgress && runningAncestorIds.has(thought.id))`, set `pinExpanded: false` on post-turn running background steps off `waitingPathIds`, and apply `resolveBackgroundOutcome(thought)` in order: running/running descendant > failed/stopped/denied > waiting/chosen > completed/unknown > `stoppedStepId`. Run `npx vitest run` on both test files + `ThoughtHeader.test.tsx` (PASS).
