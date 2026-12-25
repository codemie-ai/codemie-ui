# Spec — `codemie-ui` for EPMCDME-19280 (Background Jobs & Monitors)

**Ticket**: EPMCDME-19280 | **Repo**: `codemie-ui` | **Delivery**: Single pass, co-deployed with `codemie`, `codemie-mcp-connect-service`, `codeminions-runtime`.

## Problem

Background commands, subagents, and monitors outlive their turn; `codemie-ui` must keep them active past turn end/reload, show non-success outcomes, render assistant-only follow-ups idempotently, and enforce stop/limit latching in the existing activity style (D2, NG1).

## Specification

### 1. Persistence & Hierarchy (AC3, D2)
- `codeminionSteps.ts`: drop `PROCESS_STEP_ID_REGEX`/`isProcessStep` (no shim); export §5 metadata helpers (`isBackgroundStep`, `isBackgroundRunning`, `isBackgroundDelivery`, `isSessionTerminalFrame`, `mergeBackgroundStep`, `closeBackgroundStep`, `resolveBackgroundOutcome`).
- `chatGeneration.ts:437-442,651-657`: recursive `staysOpen = isBackgroundRunning` keeps direct/nested active tasks open past `finishThoughts`/`frame.last`; non-background `tool_call_update` cannot clear them.
- `codeminionChat.ts`: extract pure `isSessionStopped(state)` (`input` `'closed'|'continue'` or `stop_reason === 'limit'`) and `isSessionSleeping(state)` (`sleeping && !isLive && !isSessionStopped`).
- `chatHelpers.ts:113-135`, `chats.ts:705,732,929`, `conversationPlacement.ts:137`: pass `{ sessionStopped }` into `transformChatBEtoFE`/`normaliseThought` from `raw.live?.state ?? conversationStateStore.get(id)` (`true` for shared/stateless reads like `getSharedChat`); `getChat` dispatches `raw.live?.state` synchronously before render; `refresh` passes current state (or `include_live=true`). `normaliseThought` keeps `in_progress: true` on active background steps unless `sessionStopped` (closing via `closeBackgroundStep`), preserving foreground aborts.
- `thoughtView.tsx:69-78,166,194-232`, `Thought.tsx:28-55,88,130-139`, `ThoughtHeader.tsx:90-130`: compute `runningAncestorIds` even when `!message.inProgress`, setting `forceExpanded` only while `message.inProgress` (always on `waitingPathIds`) so post-turn ancestors collapse with `In Progress` and expand to reveal hierarchy. Add `ThoughtView.pinExpanded?: boolean` (default `!!forceExpanded || isInProgress`, keeping foreground and `WorkflowExecutionStateThought.tsx:18` unchanged), set `pinExpanded: false` in `createThoughtView` on post-turn running background steps off `waitingPathIds`, and pass resolved `isOpen`/`canToggle` to `ThoughtHeader` (border `:122`, `aria-expanded`, chevron `:125`).

### 2. Terminal Outcomes (AC4)
- `chatGeneration.ts:559-609`: `mergeThought` delegates background merges to `mergeBackgroundStep` by `id`, keeping first `author_name`, first `parent_id` (`:575`), and immutable `task_id`/`kind`. Provenance + monotonic guards block `origin: 'agent'` from forging `metadata.background_task`, mutating `gateway` steps, or reverting terminal states to `running`/`in_progress`. Terminal/snapshot `message` replaces text (avoiding D1 bloat and AC6 replay duplication); running deltas remain `frame_id`-deduped.
- `thoughtView.tsx:199-232` (`createThoughtView`; `ThoughtHeader.tsx:52-58` untouched): map finished background steps via `resolveBackgroundOutcome` to `ThoughtView.status` (`failed`/error -> `Error`/`Failed`; `stopped`/aborted -> `Warning`/`Stopped`; explicit `completed` -> `Success`/`Success`; `unknown`/unspecified -> `NotStarted`/`Ended`). Precedence: chosen > running/running descendant > failed/stopped/denied > waiting > completed/unknown.

### 3. Follow-Ups, Monitors & Idempotency (AC5, AC6)
- `chatHelpers.ts:156-265`: standalone `role === ROLE_ASSISTANT` (`constants/index.ts:28-29`) without paired `ROLE_USER` emits `ChatMessage` (`isFollowUp: true`, `request: ''`, `entryKey`); `latestTurnPerExecution` checks `role`.
- Fix remaining 2-per-pair consumers: `transformChatHistoryFEtoBE` (`chatHelpers.ts:284-318`) omits `ROLE_USER` for `isFollowUp`; `chatGeneration.ts:1457` computes `nextHistoryIndex` as `max(historyIndex) + 1`; `getChatBEMessageIndex` (`chatHelpers.ts:324-356`, `chats.ts:1442,1487`) counts actual rows (`1` vs `2`); `mergeKeys` (`conversationPlacement.ts:104-116`) never keys `isFollowUp`/keyed entries (match follow-ups by `entryKey`/`delivery_id`, paired groups by `group[0]?.historyIndex`).
- `ChatHistoryGroup.tsx:52-69` skips `<ChatUserMessage>` when `isFollowUp`; `ChatAiMessage.tsx:85-98` (`acceptsRetry`) returns `false` early for `isFollowUp`.
- `conversationEvents.ts:116-237`, `conversationPlacement.ts:57-256`: move alias-aware lookup to `conversationPlacement` (drop `loadedEntry` `:88-89`); guard `setLive(entry)` in direct (`:229`) and held (`:218-226`) paths so updates on finished turns or finished fetched follow-ups never reopen `entry.inProgress`. Continuing monitors stay `in_progress: true` while spawning follow-ups.
- `conversationPlacement.refresh` (`:124-147,249-256`), `conversationEvents.ts:218-223`: wrap GET in `withDeadline(HISTORY_READ_TIMEOUT_MS)`, coalesce concurrent refreshes per `chatId`, insert appended groups sorted by `historyIndex` without group/`delivery_id` duplicates, retry once on `onState` (or after `keyEntry` settles an unkeyed send) before `'dropped'`, and skip `clearEntry` on `wasAppended` when cursor-backed (`lastEventId !== null`).
- `conversationStream.ts:683-693,936`: include earlier-turn active background steps in `transcriptSignature`; clear placement/latch state on `detach` and `reset_epoch`. Keep `frame_id`, `thought.id`, `history_ref`, and `delivery_id` dedup.

### 4. Stop Latch, Session Rest & Limit Notice (AC7, AC8)
- `conversationEvents.ts:50-75`: `isQuestionOpen` never closes active background steps. Replace `isEnded` with `isSessionStopped` and `isSessionSleeping`: sleeping closes residual steps neutrally without latching; `isSessionStopped` latches and closes direct/nested background steps via `closeBackgroundStep` (`stopped`).
- Stop latch: engage on `POST /stop`, `stop_phase === 'stopping'`, `isSessionStopped`, `metadata.session_terminal`, and synchronously from `raw.live?.state` on reload (`chats.ts:705`). Collect pre-stop keys + `aliases` in `conversationPlacement`; purge `held` entries on stop. Enforce before `place()`, in `applyToEntry`, and in `mergeThought`. Add `stateEventOrder` guard (`conversationStream.ts:850`) to `_readState` (`:861-895`); clear chat latch only on a live state after a new user send/continue (or rotated `session_id`); pre-stop turns/aliases stay closed.
- `CodeMinionNotice.tsx:66-87`: `stopReason === 'limit'` overrides `lifecycle.kind === 'sleeping'` only (`waking`/`recovering`/`recovered` keep precedence). Share project/member monthly quota copy with `LIMIT_REFUSALS` (`sendRefusal.ts:53-65`), keeping `STOP_REASON_TEXT.limit` fallback.

### 5. Isolated Contract Boundary
Aligned to co-deployed `codemie` (`conversation.ts`, `conversationStream.ts`), sealed behind `codeminionSteps.ts`, `chatHelpers.ts`, `codeminionChat.ts`:

```ts
type BackgroundTaskKind = 'command' | 'subagent' | 'monitor'
type BackgroundTaskState = 'running' | 'completed' | 'failed' | 'stopped' | 'unknown'
type BackgroundStopReason = 'quota_limit' | 'session_stopped' | 'model_changed' | 'interrupted' | 'adapter_exited'
interface BackgroundTaskMeta { task_id: string; kind: BackgroundTaskKind; state: BackgroundTaskState; exit_code: number | null; stop_reason?: BackgroundStopReason }
interface BackgroundDeliveryItem { delivery_id: string; task_id: string; task_kind: BackgroundTaskKind; event_id?: string }
interface BackgroundDeliveryMeta { delivery_id: string; task_id: string; kind: BackgroundTaskKind; event_id?: string | null; continuing: boolean; deliveries?: BackgroundDeliveryItem[] }
// Thought.metadata: background_task (id "agent:<origin_tool_call_id>"|"agent:bg:<task_id>", parent_id "agent:<parent_id>"|null),
//   background_delivery (id "agent:bg-delivery:<delivery_id>", in_progress: false), session_terminal?: boolean
// HistoryItemBackend: role?: 'user' | 'assistant' (normalized case-insensitively with parity fallback)
// CodeMinionDetail: limit_scope?: 'project' | 'member' | null; active_background_tasks?: number
```

`codemie` dropping late events after stop/fail and persisting `metadata.session_terminal: true` is the authoritative AC7/AC8 gate across reloads/tabs; the UI latch mirrors it locally.

## Acceptance Criteria
- **UI-AC1 (AC3)**: Direct and nested background tasks/subagents/monitors stay `In Progress` past turn end and reload while active.
- **UI-AC2 (AC3)**: Post-turn ancestors collapse by default with `In Progress`, expand to show hierarchy, and running background steps collapse/expand via `ThoughtView` without affecting foreground/workflows.
- **UI-AC3 (AC4)**: Finished background entries update in place to `Ended`, `Stopped`, `Failed`, or explicit-only `Success`.
- **UI-AC4 (AC5)**: Post-turn deliveries render assistant-only replies without a user bubble, update originating entries without reopening prior `entry.inProgress`, and keep continuing monitors `In Progress`.
- **UI-AC5 (AC6)**: Reconnects, reloads, and replayed frames never duplicate tasks or follow-up replies.
- **UI-AC6 (AC7)**: Compute-limit stop marks affected tasks `Stopped`, shows project/member or generic limit reason in `CodeMinionNotice` ahead of `sleeping`, and blocks late active indicators.
- **UI-AC7 (AC8)**: Explicit stop (`input === 'continue'` or `'closed'`) latches against late events restoring `In Progress` or reopening pre-stop turns.

## Non-goals
- Redesigning activity, adding a task manager, or scheduling outside chat (NG1, D2; blocks EPMCDME-18505).
- Defining quotas, enforcement policies, or sandbox keep-awake/idle timers (NG2; AC1/AC2/D1/D5 are backend/runtime).
- Legacy compatibility shims or tolerant parsing (four-repo co-deployment).
- Changing `WorkflowExecutionStateThought` or non-CodeMinion chat thoughts.

## Decisions
- Keep existing activity style and nesting over redesigning activity or adding a task manager — presentation (D2) — user.
- Render post-turn follow-ups as assistant-only replies while updating originating entries in place over appending in old turns or synthesizing prompts — follow-up UX (AC5) — user.
- Deliver full `codemie-ui` scope in one pass over splitting — delivery scope — user.
- Change contract directly without shims over tolerant fallbacks — co-deployment — user.
- Collapse post-turn ancestors with `In Progress` and allow collapsing running background steps via `ThoughtView` over pinning open or adding a second badge — collapsed ancestor UX (AC3) — user.
- Map finished background tasks via `ThoughtView` to `Ended`/`Stopped`/`Failed`/explicit-only `Success` while keeping foreground steps unchanged over hiding `Success` or changing all steps — terminal badges (AC4) — user.
- Show compute-limit reasons in `CodeMinionNotice` (above `sleeping`, extending `STOP_REASON_TEXT` for project/member quota + generic fallback) and mark tasks `Stopped` over per-task limit text — limit notice (AC7) — user.
- Align §5 to co-deployed `codemie` behind 3 adapters, share `LIMIT_REFUSALS` copy, and drop `PROCESS_STEP_ID_REGEX` over invented fields — `codemie` alignment (AR-1).
- Keep paired `ChatMessage` (`isFollowUp: true`) and fix all 2-per-pair consumers over refactoring the transcript model — paired history (AR-2).
- Split `isSessionStopped`/`isSessionSleeping`, pass `{ sessionStopped }` into `transformChatBEtoFE`, and enforce a multi-layer stop latch with `stateEventOrder` over overbroad `isEnded` — AC3/AC7/AC8 invariants (AR-3, AR-4).
- Resolve background outcomes and post-turn `pinExpanded: false` in `createThoughtView` with explicit precedence and pass `isOpen`/`canToggle` to `ThoughtHeader` over `thoughtView.codeminion.tsx` + `collapsibleWhileInProgress` — approval coexistence & styling (AR-6, SR-007).

## Open Risks
- Sync `fixtures/live_page_frames.json` (`thought.message` snapshot vs delta, `session_id` rotation on Continue, `stop_reason: 'limit'` clearing on wake/recover) with `codemie` before implementation.
- Paired `ChatMessage` (`isFollowUp: true`) leaves branching across ~8 history consumers for future unpaired row types.
- AC1, AC2, D1, and D5 are enforced outside `codemie-ui`.
- Legacy tests (`conversationEvents.test.ts:1122-1201`, `chatGeneration.applyFrames.node.test.ts:445-575`) need updates plus concurrency, alias, cursor-backed append, and reload regressions.
