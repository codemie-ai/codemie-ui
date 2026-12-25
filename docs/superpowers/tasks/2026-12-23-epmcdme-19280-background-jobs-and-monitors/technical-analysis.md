# Technical Research

**Task**: codeminions chat activity background tasks monitors
**Generated**: 2026-12-23T12:58:00Z
**Research path**: filesystem

---

## 1. Original Context

# codemie-ui — EPMCDME-19280: CodeMinions — Background jobs and monitors

**Story**
As a CodeMinions user, I want commands, background subagents and monitors to keep running visibly and report back to my agent so that work continues without me keeping the chat active.

**Background**
A build or a quiet monitor may outlast the assistant's reply. If the sandbox sleeps or the chat shows completion too early, the user cannot rely on the agent to follow up.

**Acceptance Criteria**
- AC1: Given a background command, subagent or monitor is running, when the turn ends and the idle interval passes without messages or output, then the sandbox stays awake even with the chat closed.
- AC2: Given concurrent tasks, when one ends, then the rest continue to prevent idle sleep. If delivery is delayed past the idle interval, the sandbox stays awake until the last task ends and all pending results reach the agent. Normal idle rules then resume.
- AC3: Given work started directly or inside a nested subagent, when the reply ends, then the existing activity view shows In progress at the originating call and indicates ongoing work on collapsed ancestors. Expanding reveals the original hierarchy.
- AC4: Given a running task, when it ends or fails, then its original entry leaves In progress and reflects the reported outcome without implying success from termination alone.
- AC5: Given the initiating turn has ended, when a task returns a result or failure or a monitor reports an event, then the session agent receives it with its task identity without another user message, even with chat closed. A continuing monitor stays active.
- AC6: Given a result was delivered, when the chat reconnects or the same event is replayed, then the task is not duplicated and the agent does not act twice on that event.
- AC7: Given the monthly project or member compute allowance is exhausted, when enforcement runs, then affected background work is forcibly stopped without waiting for completion. Chat shows the limit reason. No late result restarts the session. A member limit leaves other members unaffected.
- AC8: Given a session was explicitly stopped, when a late event arrives, then it cannot resume work or restore an active indicator.

**Out of Scope**
- NG1: Redesigning activity, introducing a task manager or scheduling runs outside chat.
- NG2: Defining quotas or implementing a second enforcement policy.

**Decisions**
- D1: Background timeout -> No additional timeout, including for silent monitors — user.
- D2: Presentation -> Keep the existing style and nesting. This story blocks EPMCDME-18505 — user.
- D3: Delivery -> Deliver results to the agent without a new prompt — user.
- D4: Budget exhaustion -> Force-stop affected background work at either limit — user.
- D5: When can idle sleep resume? -> Wait for pending result delivery unless stopped explicitly or by enforcement — proposed by PO: architecture review.
- Follow-up reply UX (user upfront decision): When a background task or monitor delivers a result after the initiating turn ended (AC5), the agent's follow-up reply appears as a new assistant reply without a synthetic user message, while updating the originating activity entry in place per AC3/AC4.

**Constraints**
- Integrate with EPMCDME-19131 (already merged on `origin/main` in `codemie-ui` as commit `49b2ac5eb`). Its AC6 permits an in-flight foreground turn to finish before sandbox release. Background tasks cannot delay release.
- Deployment: `codemie`, `codemie-ui`, `codemie-mcp-connect-service`, and `codeminions-runtime` are released together. No backward-compatibility shims or tolerant parsing of old shapes needed; change the contract directly (keep shared contract files add-only only where another story's open work e.g. EPMCDME-19144 touches them).

**Repository Scope (`codemie-ui`)**
Own the chat UI (`src/store/codeminions*`, `src/utils/codeminion*`, chat/activity rendering components, and unit tests) changes for EPMCDME-19280:
1. Activity hierarchy & in-progress display (AC3, D2, NG1): Keep the existing activity style and nesting (do not redesign activity or build a task manager — this story blocks EPMCDME-18505). When background commands, background subagents, or monitors are running directly or inside nested subagents after a reply ends, keep the originating call entry in `In progress`, indicate ongoing work on collapsed ancestors, and reveal the original hierarchy when expanded.
2. Terminal outcome updates without assuming success (AC4): When a running background task/subagent/monitor ends, fails, or is stopped (by limit or explicit stop), update its original entry in place to leave `In progress` and reflect the reported outcome without implying success from termination alone (e.g., exited/completed vs failed/stopped/neutral termination as reported by the backend).
3. Follow-up assistant replies & continuing monitors (AC5, AC6, user A1): Render follow-up assistant replies triggered by background task/monitor deliveries as new assistant replies without requiring or rendering a synthetic user message, keep continuing monitors active after emitting events, and stay idempotent across reconnects and event replays (no duplicate task entries).
4. Stopped / limit-exhausted states (AC7, AC8): Ensure chat shows the compute limit reason when quota enforcement forcibly stops background work, and once stopped (explicitly or by limit), late events never restore an active / `In progress` indicator.
5. Note any exact backend/UI feed, step/thought, and history payload shapes in the current codebase that need cross-repo coordination with `codemie` (and `codeminions-runtime`).

---

## 2. Codebase Findings

### Existing Implementations

**Purpose 1 — Keep long-running steps open past turn end and show them in hierarchy (AC3, AC4)**
- `src/utils/codeminionSteps.ts:21,39-40` (`PROCESS_STEP_ID_REGEX`, `isProcessStep`): matches only `/^agent:process:[^:]+$/`. Consumers: `src/store/chatGeneration.ts:437,570`. Distance: does not match nested process/subagent/monitor steps or child thoughts.
- `src/store/chatGeneration.ts:437-442,651-657` (`staysOpen`, `markThoughtDone`, `finishThoughts`): `staysOpen` returns `isProcessStep(thought) && !!thought.in_progress`. Turn completion, new top-level thoughts (`_handleThought`, `:3068`), and aborts call `finishThoughts`, clearing `in_progress` on every thought except `staysOpen`. Distance: nested children under a process step and non-`agent:process:<id>` background calls are cleared when the turn finishes.
- `src/store/chatGeneration.ts:545-585` (`mergeChildren`, `mergeThought`): merges thoughts in place by `id`; `isProcessStep` keeps its first `author_name` (`:570`); `in_progress`, `error`, `interrupted`, `aborted`, `metadata`, `parent_id`, `message` are updated directly. `existingThought.in_progress = thought.in_progress ?? existingThought.in_progress` (`:576`).
- `src/store/chatGeneration.ts:607-634` (`findParentThought`, `adoptEarlyChildren`): nests incoming thoughts under `parent_id` (and adopts early out-of-order children), blocking nesting under `source === 'gateway'`.
- `src/utils/chatHelpers.ts:113-135` (`normaliseThought`): on history load/reload, when `!isAssistantInProgress`, forces `in_progress: false` and `aborted: (t.aborted ?? false) || (t.in_progress ?? false)` on every thought recursively. Distance: strips `in_progress` and labels any still-running background step `Aborted` after reload once the reply ends.
- `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.tsx:63-79,166,196,219` (`RUNNING_ANCESTOR_STATUS`, `collectRunningAncestorIds`, `createThoughtView`): computes ancestors of `in_progress` thoughts, sets `view.forceExpanded = true` and `view.status = RUNNING_ANCESTOR_STATUS` (`In Progress`) when `!hasOwnStatus`. Rule: `const runningAncestorIds = message.inProgress ? collectRunningAncestorIds(thoughts) : new Set()` (`:166`). Distance: disabled as soon as `message.inProgress` is `false`; also forces expansion rather than keeping collapsed ancestors collapsed with an indicator.
- `src/components/Thought/Thought.tsx:88` and `src/components/Thought/ThoughtHeader.tsx:52-58,122,125`: `showContent = !!view?.forceExpanded || isExpanded || isInProgress` automatically expands every `in_progress` thought (cannot stay collapsed with an indicator). `getThoughtStatus` checks `isInProgress` → `interrupted` → `aborted` → `error` → fallback `{ status: StatusEnum.Success, label: 'Success' }`. Distance: any neutral terminal outcome (`in_progress: false`, no `error`/`aborted`/`interrupted`) renders `Success`.
- `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.codeminion.tsx:72-84,101-142,207-225` (`applyCodeMinionView`, `applyCallView`, `subagentTask`, `isSubagent`, `codeMinionIcon`): renders `AGENT_TEXT_ID`/`NESTED_TEXT_ID` as inline text, formats `Task` subagent calls (`description`/`prompt`/`subagent_type`), setup steps, and gateway records/approvals. Distance: no view mapping for background commands, monitors, or neutral termination status.

**Purpose 2 — Close or settle background steps on session stop/sleep/end (AC4, AC7, AC8)**
- `src/store/chatGeneration.ts:641-648` (`closeProcessSteps`): iterates all messages in the opened chat. With `scope: 'process'` closes only `staysOpen(thought)` (`in_progress = false`); with `scope: 'idle'` closes every `in_progress` thought except `thought.interrupted`. Distance: leaves no marker distinguishing stopped/limit-terminated from normal exit, and sets no guard against late frames re-opening `in_progress`.
- `src/store/conversationEvents.ts:50-75` (`isEnded`, `isAtRest`, `applyConversationState`): `isEnded` = `state.input === 'closed' || (!state.can_stop && !isLive(state) && !stopPhase(state))`; calls `closeProcessSteps(chat.id)`. `isAtRest` = `(codeminionLifecycle(state)?.kind === 'sleeping' && !isLive(state)) || isQuestionOpen(state)`; calls `closeProcessSteps(chat.id, 'idle')`. Distance: sleeping or open question closes process steps; no terminal stop latch exists when `isEnded` fires.
- `src/store/conversationState.ts:27-37` (`conversationStateStore`): stores latest `conversation_state` per chat; last write wins.

**Purpose 3 — Deliver/render follow-up replies and stay idempotent across reconnects (AC5, AC6)**
- `src/store/conversationPlacement.ts:104-130,166-256` (`mergeKeys`, `appendEntry`, `appliedFrames`, `conversationPlacement`): routes `turn_frames` by `history_ref` (`{ kind, ref }`); deduplicates frames per entry by `frame_id` (`appliedFrames.take`); `mergeKeys` matches reloaded entries by `(target.request ?? '') !== (freshMessage.request ?? '')` (`:110`). `appendEntry` fetches `GET v1/conversations/{chatId}` and appends a group for an unseen `history_ref`.
- `src/store/conversationEvents.ts:116-119,170-237` (`setLive`, `applyToEntry`, `applyTurnFrames`): places frames by `item.history_ref`, stamps `origin` provenance, applies fresh frames via `chatGenerationStore._applyFrames`. `setLive` sets `entry.inProgress = true` whenever `!sendEnded.has(entry)` — meaning late frames targeting a prior finished turn in a freshly loaded tab reopen `entry.inProgress`.
- `src/utils/chatHelpers.ts:171-265` (`groupAndTransformHistory`, `transformHistoryGroup`): groups by `historyIndex` and pairs items strictly as `userItem = group[2 * i]`, `assistantItem = group[2 * i + 1]` (`:216-225`). No branch for assistant-only items (follow-up replies with no user message).
- `src/pages/chat/components/ChatHistory/ChatHistoryGroup.tsx:52-69` and `src/pages/chat/components/ChatHistory/ChatUserMessage/ChatUserMessage.tsx:195-227`: `ChatHistoryGroup` unconditionally renders `<ChatUserMessage>` above `<ChatAiMessage>`, and `ChatUserMessage` renders the gradient message bubble even when `request` and `requestRaw` are empty.
- `src/pages/chat/hooks/chatKindPolicy.ts:75-78` (`CODEMINION_LISTEN.listensWhileIdle`): keeps SSE open while `state && state.input !== 'closed'` (detaches when `input === 'closed'`).

**Purpose 4 — Surface compute-limit stop reason (AC7)**
- `src/utils/codeminionChat.ts:65-91` (`CodeMinionDetail`, `STOP_REASON_TEXT`, `codeminionDetail`): defines `stop_reason?: string | null`, `answer_saved?: boolean`, `continue_until?: string | null`, `failure?: { reason?: string; message?: string } | null`. `STOP_REASON_TEXT` has only one entry: `limit: 'The session stopped because a compute limit was reached.'` (from EPMCDME-19131, commit `49b2ac5eb`). Does not distinguish project vs member limit.
- `src/pages/chat/components/CodeMinionNotice.tsx:66-105`: renders `lifecycleMessage` and returns early at `:70-71` (`if (lifecycle) return ...`) before checking `stopReason === 'limit'` at `:84-87`.
- `src/store/sendRefusal.ts:53-65` (`LIMIT_REFUSALS`): maps 422 send refusal `details.reason` strings (`project_concurrency_limit`, `member_concurrency_limit`, `project_monthly_quota`, `member_monthly_quota`, `user_session_ceiling`) to separate texts. Not reused by `CodeMinionNotice`.

**Other touched code**
- `src/utils/codeminionChatContract.ts:20-30` (`readModelState`, `readLive`): parses `effective_model` and `live.{cursor, decisions}` from chat read model.
- `src/store/codeminions.ts:62-67` (`codeminionsClient`, `isCodeMinionsMock`): project enablement/admin/host-group endpoints only; chat events go through `src/store/conversationStream.ts`.
- `src/types/entity/conversation.ts:131-152,186-243,350-390` (`Thought`, `ChatMessage`, `ThoughtBackend`, `HistoryItemBackend`): current thought/history schemas (no explicit background task/monitor/outcome enum fields).
- `src/types/entity/conversationStream.ts:29-98,150` (`ConversationFrame`, `TurnFramesItem`, `ConversationSourceState`, `ConversationState`, `ConversationEvent`): current SSE contract.

### Decisions Already in the Code
- **Step ID grammar as single module**: `src/utils/codeminionSteps.ts` owns regexes read by store and view; `PROCESS_STEP_ID_REGEX = /^agent:process:[^:]+$/` excludes nested children (`:text:N`, etc.). Alternative: structured metadata flag/type on `Thought`. Reason: none found.
- **Process steps outlive turn end via `staysOpen`**: `src/store/chatGeneration.ts:437`. Alternative: explicit lifecycle flag from backend. Reason: inline comment `:435-436`.
- **History hydration assumes finished turn = no active thoughts**: `normaliseThought` (`src/utils/chatHelpers.ts:113-135`) rewrites `in_progress: true` to `in_progress: false, aborted: true` when `!isAssistantInProgress`. Alternative: preserve `in_progress` for persistent steps. Reason: inline comment `:125` ("stream was cut — treat as aborted").
- **Alternating user/assistant history pairs**: `transformHistoryGroup` (`src/utils/chatHelpers.ts:216-225`) and `ChatHistoryGroup.tsx:52-69`. Stored/expected as `group[2*i]` user, `group[2*i+1]` assistant; task needs assistant-only entries without a user row. Alternative: role-based rendering per item. Reason: none found.
- **Terminal status fallback is `Success`**: `getThoughtStatus` (`src/components/Thought/ThoughtHeader.tsx:52-58`). Alternative: require explicit outcome or default to neutral. Reason: none found.
- **Frame deduplication keyed on `frame_id` per `ChatMessage` entry**: `appliedFrames` (`src/store/conversationPlacement.ts:166-191`) uses a `WeakMap<ChatMessage, Ledger>`. Re-fetching or replacing `ChatMessage` resets its ledger; `turn_frames` must carry `frame_id` (`requireId: true` in `conversationEvents.ts:181`).
- **Stop reason table `STOP_REASON_TEXT` keyed only by `'limit'`**: `src/utils/codeminionChat.ts:84-86` (from EPMCDME-19131). Alternative: distinct keys or `detail.limit_reason`. Reason: recorded in `docs/superpowers/tasks/2026-12-16-codeminions-compute-limits-ui/spec.md` (backend projection unknown then).
- **One `Thought` component shared with workflows**: `src/components/Thought/Thought.tsx` is reused by `WorkflowExecutionStateThought.tsx:18`; CodeMinion-specific behavior plugs in via `getView` / `STEP_VIEWS.codeminion` (`thoughtView.tsx:50-52`).
- **Cross-tab state ordering**: `conversationStateStore.apply` (`src/store/conversationState.ts:31-33`) overwrites blindly; no sequence/epoch guard against stale `conversation_state` or late `turn_frames` after stop.

### Task Statements Checked Against the Code
- **AC1, AC2, D1, D5 (sandbox awake, idle sleep, concurrent tasks, delayed delivery)** — unverified: enforced in `codemie` / `codeminions-runtime`, not present in `codemie-ui`. Settle by checking backend/runtime repos.
- **AC3 ("existing activity view shows In progress at the originating call and indicates ongoing work on collapsed ancestors. Expanding reveals the original hierarchy.")** — contradicted as currently implemented: (a) `staysOpen` (`chatGeneration.ts:437`) only preserves top-level `agent:process:[^:]+$`, not nested calls/subagents/monitors; (b) `normaliseThought` (`chatHelpers.ts:122-129`) forces `in_progress: false, aborted: true` after reload when `!isAssistantInProgress`; (c) `runningAncestorIds` (`thoughtView.tsx:166`) is empty when `!message.inProgress`; (d) `Thought.tsx:88` force-expands every `in_progress` thought and `forceExpanded` ancestor, so collapsed ancestors cannot stay collapsed with an indicator.
- **AC4 ("leaves In progress and reflects the reported outcome without implying success from termination alone")** — contradicted as currently implemented: `getThoughtStatus` (`ThoughtHeader.tsx:52-58`) defaults to `Success` whenever `in_progress`, `interrupted`, `aborted`, and `error` are falsy.
- **AC5 / Follow-up reply UX ("new assistant reply without a synthetic user message, while updating the originating activity entry in place")** — contradicted by current history pairing and UI: `transformHistoryGroup` (`chatHelpers.ts:216-225`) pairs `2*i`/`2*i+1`, `ChatHistoryGroup.tsx:52` always mounts `<ChatUserMessage>`, `ChatUserMessage.tsx:195-227` renders the bubble unconditionally, and `mergeKeys` (`conversationPlacement.ts:110`) compares `request`. Updating an earlier turn's entry via `turn_frames` also triggers `setLive` (`conversationEvents.ts:116-119`), reopening `entry.inProgress`.
- **AC6 ("not duplicated" across reconnect/replay)** — holds for `turn_frames` carrying stable `frame_id` onto the same `ChatMessage` (`appliedFrames`, `conversationPlacement.ts:166-191`) and thoughts sharing `id` (`mergeThought`, `chatGeneration.ts:560`); unverified for backend dedup / agent non-double-action and fragile if `ChatMessage` object identity is replaced on reload.
- **AC7 ("Chat shows the limit reason. No late result restarts the session.")** — partially holds / partially contradicted: EPMCDME-19131 (`CodeMinionNotice.tsx:84-87`, `codeminionChat.ts:84-86`) shows generic `limit` text only, does not distinguish project vs member limit, and is shadowed by `if (lifecycle) return ...` (`CodeMinionNotice.tsx:70-71`). Late-frame suppression does not exist (`mergeThought` line 576 overwrites `in_progress`).
- **AC8 ("when a session was explicitly stopped, when a late event arrives, then it cannot resume work or restore an active indicator")** — contradicted in UI: `conversationEvents.ts:64-75` calls `closeProcessSteps` once on state transition, and `CODEMINION_LISTEN` detaches when `input === 'closed'`, but for `input === 'continue'` (stopped, resumable) SSE remains open and neither `mergeThought` (`chatGeneration.ts:576`) nor `applyToEntry` (`conversationEvents.ts:170-196`) blocks late frames from setting `in_progress: true`.
- **Constraint ("EPMCDME-19131 already merged on `origin/main` as `49b2ac5eb`")** — holds (`git show --stat 49b2ac5eb` present; touches `CodeMinionNotice.tsx`, `sendRefusal.ts`, `codeminionChat.ts`).
- **D2 ("Keep the existing style and nesting")** — keeps `Thought.tsx` / `ThoughtHeader.tsx` / `thoughtView.codeminion.tsx` in place; consumers include `ChatAiMessage.tsx` and `WorkflowExecutionStateThought.tsx`.

### Consumers of Changed Contracts
- `src/utils/codeminionSteps.ts` (`isProcessStep`, `PROCESS_STEP_ID_REGEX`): `src/store/chatGeneration.ts:437,570`, `src/utils/__tests__/codeminionSteps.node.test.ts:18`.
- `src/components/Thought/Thought.tsx` & `ThoughtHeader.tsx`: `ChatAiMessage.tsx:33`, `thoughtView.tsx:22-23`, `thoughtView.codeminion.tsx:19-20`, `WorkflowExecutionStateThought.tsx:18` (must keep workflow drawer behavior intact).
- `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.tsx` (`createThoughtView`): `ChatAiMessage.tsx:380`, `thoughtView.codeminion.test.tsx:24`, `thoughtView.setupTop.test.tsx`, `thoughtView.stop.test.tsx`.
- `src/utils/chatHelpers.ts` (`transformChatBEtoFE`): `conversationPlacement.ts:36`, `src/store/chats.ts` (and multiple tests under `src/utils/__tests__/chatHelpers.test.ts`).
- `src/utils/codeminionChat.ts` (`CodeMinionDetail`, `STOP_REASON_TEXT`, `codeminionDetail`): `CodeMinionNotice.tsx:22-24`, `CodeMinionStatusBadge.tsx:21`, `src/utils/__tests__/codeminionChat.test.ts:23`.
- `src/store/chatGeneration.ts` (`closeProcessSteps`): `src/store/conversationEvents.ts:29`, `src/store/__tests__/chatGeneration.applyFrames.node.test.ts:537,554,568`.
- `src/types/entity/conversation.ts` (`Thought`, `ThoughtBackend`, `HistoryItemBackend`, `ChatMessage`) and `src/types/entity/conversationStream.ts` (`ConversationFrame`, `TurnFramesItem`, `ConversationState`): shared across chat stores, history transforms, and tests.

### Architecture and Layers Affected
- **Types / Contracts**: `src/types/entity/conversation.ts`, `src/types/entity/conversationStream.ts`, `src/utils/codeminionChatContract.ts`
- **State / Streaming Stores**: `src/store/chatGeneration.ts`, `src/store/conversationEvents.ts`, `src/store/conversationPlacement.ts`, `src/store/conversationStream.ts`, `src/store/conversationState.ts`
- **Utilities / Domain Logic**: `src/utils/codeminionSteps.ts`, `src/utils/codeminionChat.ts`, `src/utils/chatHelpers.ts`, `src/utils/thoughtTree.ts`
- **UI Components**: `src/components/Thought/Thought.tsx`, `src/components/Thought/ThoughtHeader.tsx`, `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.tsx`, `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.codeminion.tsx`, `src/pages/chat/components/ChatHistory/ChatHistoryGroup.tsx`, `src/pages/chat/components/ChatHistory/ChatUserMessage/ChatUserMessage.tsx`, `src/pages/chat/components/CodeMinionNotice.tsx`

### Integration Points
- **Internal**: `conversationEvents` → `conversationPlacement` → `chatGeneration._applyFrames` / `_handleThought` → Valtio proxies (`chatsStore`, `conversationStateStore`) → `ChatHistoryGroup` / `ChatAiMessage` → `createThoughtView` / `applyCodeMinionView` → `Thought` / `ThoughtHeader`.
- **Backend/Runtime contracts requiring cross-repo coordination (`codemie`, `codeminions-runtime`)**:
  - `TurnFramesItem` (`history_ref`, `seq`, `kind`, `origin`, `chat: ConversationFrame[]` with `frame_id`).
  - `ConversationFrame.thought`: currently `{ id, parent_id?, input_text?, interrupted?, aborted?, author_name, author_type, message, in_progress, error, children, metadata }` — no explicit background task kind/lifecycle/outcome field.
  - `HistoryItemBackend` (`GET v1/conversations/{id}`): currently expects alternating user/assistant pairs per `historyIndex` and `in_progress` at entry level; no role discriminator or assistant-only follow-up marker, and `ThoughtBackend` mirrors `ConversationFrame.thought`.
  - `ConversationSourceState.detail` (`CodeMinionDetail`): `stop_reason`, `answer_saved`, `continue_until`, `failure`, `recovery`, `agent`; no distinct project-vs-member stop reason field yet.

### Patterns and Conventions
- Valtio proxy stores (`proxy`, `useSnapshot`) under `src/store/`.
- Source/kind polymorphism via policy tables (`chatKindPolicy.ts`, `STEP_VIEWS` in `thoughtView.tsx`, `STOP_REASON_TEXT` in `codeminionChat.ts`, `SEND_REFUSALS` in `sendRefusal.ts`).
- Provenance enforcement: gateway thoughts (`source === 'gateway'`) cannot be overwritten or parented by `agent` frames (`isProtectedFrom`).
- `ThoughtView` overrides keep `getThoughtStatus` untouched for workflows unless `ThoughtHeader` itself changes.
- Exact `history_ref` + `frame_id` idempotency (`WeakMap` ledgers in `conversationPlacement.ts`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (architecture, components, development, patterns, security, standards, testing, quality-gates). Relevant: `.ai-run/guides/patterns/state-management.md`, `.ai-run/guides/quality-gates.md`, `.ai-run/guides/testing/`.
- `docs/superpowers/tasks/2026-12-16-codeminions-compute-limits-ui/spec.md` documents EPMCDME-19131 UI decisions (generic `stop_reason: 'limit'`, unchanged `CodeMinionStatusBadge` to avoid conflicts with EPMCDME-19144).

### Architectural Decisions
- Inline comments in `src/store/chatGeneration.ts:435-436` (process steps outlive turn end), `:569` (process step keeps first `author_name`), `:588-602` (gateway provenance), `src/utils/chatHelpers.ts:125` (hydrate cut stream as aborted), `src/pages/chat/hooks/chatKindPolicy.ts:62-65` (4s backoff cap for CodeMinion SSE).

### Derived Conventions
- Hardcoded English UI strings (no i18n layer).
- CodeMinion-only behavior stays gated behind `stepView === 'codeminion'` or `chatKindPolicy` rows, leaving regular and workflow chats unaffected.
- Vitest projects: `jsdom` (unit), `node` (`*.node.test.*`), `integration` (`*.integration.test.*`).

---

## 4. Testing Landscape

### Existing Coverage
- `src/utils/__tests__/codeminionSteps.node.test.ts` — `splitGatewayMark`, `isProcessStep` (only `agent:process:abc`).
- `src/utils/__tests__/codeminionChat.test.ts` — `STATE_INFO`, `codeminionDetail`, `codeminionLifecycle`.
- `src/utils/__tests__/codeminionChatContract.test.ts` — `readLive`.
- `src/utils/__tests__/chatHelpers.test.ts` — `transformChatBEtoFE` (including history pairing and thought normalization).
- `src/store/__tests__/chatGeneration.applyFrames.node.test.ts` — `agent:process:*` persistence across turn end, `closeProcessSteps('c1', 'idle' | 'process')`, child merging, provenance.
- `src/store/__tests__/conversationEvents.test.ts` — `turn_frames` dedup, `process steps of a session that ended or goes on` (lines 1103-1201).
- `src/pages/chat/components/ChatHistory/ChatAiMessage/__tests__/thoughtView.codeminion.test.tsx` — CodeMinion thought views, subagents, gateway approvals/records.
- `src/pages/chat/components/__tests__/CodeMinionNotice.test.tsx` — stopped/limit/revoked/lifecycle notices.

### Testing Framework and Patterns
- Vitest (`vitest.config.ts`) with `globals: true`, `retry: 1`, `TZ=UTC`; React Testing Library for jsdom component tests.
- Reusable SSE/feed fixtures: `src/store/__tests__/fixtures/codeminionFeed.ts`, `src/store/__tests__/fixtures/conversationFeed.ts`, `codeminionCapturedTurns.json`, `codeminionSetupFrames.json`.
- `npm run typecheck` uses `@typescript/native/bin/tsc --noEmit --checkers 1`; `npm run lint` uses `biome check .`.

### Coverage Gaps
- Nested `in_progress` background tasks/monitors surviving turn end (`staysOpen` only tests top-level `agent:process:x`).
- Collapsed ancestor indicator when `!message.inProgress`.
- Neutral terminal status (non-`Success`, non-`Error`, non-`Aborted`) in `ThoughtHeader` / `thoughtView.codeminion.tsx`.
- History hydration (`normaliseThought`) preserving active background tasks after reload.
- Assistant-only follow-up history entries (no user message) in `transformHistoryGroup`, `ChatHistoryGroup`, `ChatUserMessage`, and `mergeKeys`.
- Late `turn_frames` arriving after explicit stop or limit stop (must not restore `in_progress`).
- `CodeMinionNotice` precedence when both `lifecycle` and `stop_reason === 'limit'` are present, and project-vs-member limit text.

---

## 5. Configuration and Environment

### Environment Variables
- `VITE_CODEMINIONS_MOCK` (`src/store/codeminions.ts:62`): toggles `createMockCodeMinionsClient()`.
- CodeMinions feature flag managed via `src/store/codeMinionsFlag.ts` (app config).

### Configuration Files
- `vitest.config.ts` — test projects (`jsdom`, `node`, `integration`), coverage config.
- `package.json` — scripts: `test:unit`, `test:integration`, `typecheck`, `lint`, `check:pre-commit`.
- `biome.json` — lint/format rules.

### Feature Flags and Deployment Concerns
- Deployment constraint: `codemie`, `codemie-ui`, `codemie-mcp-connect-service`, and `codeminions-runtime` release together.
- Existing `conversation_state` / `CodeMinionStatusBadge` / `ChatHeader` coordination note: EPMCDME-19144 also touched `ChatHeader` (`88a686dc8` already merged on `origin/main` in this checkout).

---

## 6. Risk Indicators

- **Speculative:** Background task identity/outcome contract (`ThoughtBackend` / `ConversationFrame.thought` fields for task kind, continuing monitor vs finished, and neutral outcome) must be agreed across `codemie`, `codeminions-runtime`, and `codemie-ui` before implementation; current types lack them.
- **Speculative:** `normaliseThought` (`src/utils/chatHelpers.ts:122-129`) forcefully flips `in_progress: true` to `in_progress: false, aborted: true` when `!isAssistantInProgress`; reload/reconnect tests will fail AC3 unless history hydration distinguishes live background steps from cut foreground turns.
- **Speculative:** `Thought.tsx:88` force-expands every `in_progress` thought and `thoughtView.tsx:196` sets `forceExpanded = true` on running ancestors — conflicts directly with AC3's requirement to show an indicator on *collapsed* ancestors without forcing them open.
- **Speculative:** `ThoughtHeader.tsx:52-58` defaults non-error/non-aborted/non-interrupted finished thoughts to `Success`, directly risking AC4 violation ("without implying success from termination alone"). Any change here must keep `WorkflowExecutionStateThought.tsx` unchanged.
- **Speculative:** `transformHistoryGroup` (`chatHelpers.ts:216-225`), `ChatHistoryGroup.tsx:52-69`, `ChatUserMessage.tsx:195-227`, and `mergeKeys` (`conversationPlacement.ts:110`) all assume alternating user/assistant pairs with a user message; assistant-only follow-up replies (AC5) require coordinated backend `HistoryItemBackend` representation and UI handling.
- **Speculative:** Updating an existing finished turn's `history_ref` via `turn_frames` invokes `setLive` (`conversationEvents.ts:116-119`), which can reopen `entry.inProgress` (showing `ThinkingLoader` on an old reply) if `sendEnded` was not marked in the current tab.
- **Speculative:** No terminal stop latch exists in `conversationEvents.ts` or `chatGeneration.ts`: for `input === 'continue'` (stopped sessions stay subscribed per `chatKindPolicy.ts:75-78`), late `turn_frames` can overwrite `in_progress` via `mergeThought` (`:576`), violating AC8/AC7.
- **Existing mechanism risk (D2):** Keeping `Thought.tsx` / `ThoughtHeader.tsx` / `thoughtView.codeminion.tsx` in place (see *Task Statements Checked Against the Code*) shares rendering with `WorkflowExecutionStateThought.tsx` and existing CodeMinion approval/setup views; changes to expansion or default status must be scoped so workflow thoughts and EPMCDME-19144 behavior do not regress.
- **Notice precedence bug for AC7:** `CodeMinionNotice.tsx:70-71` returns early on `codeminionLifecycle(state)` before checking `stop_reason === 'limit'` (`:84-87`), and `STOP_REASON_TEXT.limit` (`codeminionChat.ts:85`) does not distinguish project vs member limit.
- **Unverified cross-repo AC1/AC2/D1/D5:** Sandbox keep-awake, concurrent task ref-counting, delayed delivery hold, and no-timeout behavior reside outside `codemie-ui`.
- **Conflict with existing test expectations:** `conversationEvents.test.ts:1122-1201` and `chatGeneration.applyFrames.node.test.ts:445-575` encode the current `staysOpen`/`isAtRest`/`closeProcessSteps` contract (e.g., `sleeping` and `isQuestionOpen` closing process steps).

---

## 7. Summary for Complexity Assessment

This change touches four tightly coupled layers of `codemie-ui`: entity/stream types (`src/types/entity/conversation.ts`, `conversationStream.ts`), the live event/frame pipeline (`src/store/chatGeneration.ts`, `conversationEvents.ts`, `conversationPlacement.ts`, `conversationState.ts`), history/step utilities (`src/utils/chatHelpers.ts`, `codeminionSteps.ts`, `codeminionChat.ts`), and chat/thought UI components (`Thought.tsx`, `ThoughtHeader.tsx`, `thoughtView.tsx`, `thoughtView.codeminion.tsx`, `ChatHistoryGroup.tsx`, `ChatUserMessage.tsx`, `CodeMinionNotice.tsx`). The expected file surface is roughly 12–16 production files plus 7–8 test files, with `Thought.tsx` and `chatHelpers.ts` shared across non-CodeMinion chats and workflows.

Technical novelty is medium-high due to cross-repo contract dependencies and four behavioral gaps in existing code: (1) background persistence and `in_progress` propagation currently cover only top-level `agent:process:[^:]+$` during live turns and are wiped on history reload (`normaliseThought`) or when `!message.inProgress` (`runningAncestorIds`); (2) `ThoughtHeader` defaults terminated steps to `Success` and `Thought` force-expands running nodes instead of supporting collapsed ancestor indicators; (3) history grouping and `ChatHistoryGroup`/`ChatUserMessage` assume alternating user/assistant pairs rather than assistant-only follow-up replies; and (4) there is no stop/limit latch preventing late `turn_frames` from re-opening `in_progress`.

Test coverage posture is good for existing CodeMinion behavior (unit + node tests and reusable feed fixtures exist for every touched module), which lowers regression risk when refactoring, though none of the new AC3–AC8 scenarios are covered yet. Key risks are cross-repo contract alignment (`codemie` and `codeminions-runtime`) for task outcome/monitor semantics and assistant-only history items, keeping `WorkflowExecutionStateThought` unaffected by `Thought`/`ThoughtHeader` updates, and updating `conversationEvents` tests where `sleeping`/`isQuestionOpen` currently close process steps.

---

## 8. External References

None named by the task.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- `src/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.tsx:157-163` — local `Set<string>` inside `createThoughtView`. Populated via `findPath(thoughts, step.id)` (`src/utils/thoughtTree.ts:19`) for every step returned by `collectDecidableSteps(thoughts)`. Includes both the waiting step itself and its ancestors (unlike `waitingAncestorIds`, which uses `stepPath.slice(0, -1)`).
- Consumers: `thoughtView.tsx:194-197` (`isOnWaitingPath = waitingPathIds.has(thought.id)`), setting `view.forceExpanded = true` and `view.hidden = !isOnWaitingPath` when `hideToolOutputs` is true. Not exported, not referenced outside `thoughtView.tsx`, and not directly tested by name.
- Distance/rules: computed regardless of `message.inProgress`, strictly from `collectDecidableSteps(thoughts)` (does not include `runningAncestorIds`, which at `thoughtView.tsx:166` is gated by `message.inProgress ? collectRunningAncestorIds(thoughts) : new Set()`).
- `src/components/Thought/Thought.tsx:28-32` — optional property `status?: ThoughtStatus` on exported interface `ThoughtView`. `ThoughtStatus` is `{ status: StatusType; label: string }` (`src/components/Thought/ThoughtHeader.tsx:31`).
- Consumer: `Thought.tsx:137` passes `status={view?.status}` to `<ThoughtHeader>`, which passes it as `override` to `ThoughtStatusView` (`ThoughtHeader.tsx:68-73`), evaluating `override ?? getThoughtStatus(thought, isInProgress)`. `getThoughtStatus` (`ThoughtHeader.tsx:52-58`) runs only when `override` is undefined (precedence: `isInProgress` → `InProgress`, `interrupted` → `Pending`/`Interrupted`, `aborted` → `Warning`/`Aborted`, `error` → `Error`/`Failed`, default → `Success`).
- Rule note: `hasOwnStatus` (`thoughtView.tsx:218`) is `thought.in_progress || thought.error || thought.aborted`; it does not inspect `thought.interrupted` or `view.status`.
- Other `<Thought>` callers: `src/pages/workflows/details/states/WorkflowExecutionStateThought.tsx:18` renders `<Thought>` without `getView`, so `view?.status` is never supplied there. `createThoughtView` is called in production only by `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:376`.
- `src/components/StatusIndicator.tsx:28` — imported by `ThoughtHeader.tsx:26`, `thoughtView.tsx:21`, `thoughtView.codeminion.tsx:17`, `src/pages/chat/components/ChatHeader/CodeMinionStatusBadge.tsx`, `src/utils/codeminionChat.ts`, `src/utils/activityEventPresentation.tsx`, `src/constants/integration.ts`. Renders `NotStartedSvg`, `bg-not-started-tertiary border-border-subtle`, `text-not-started-primary`.
- `src/components/StatusBadge.tsx:21` and `src/components/StatusBadge/StatusBadge.tsx:21` (re-exported by `src/components/StatusBadge/index.ts:17`). Both style `StatusEnum.NotStarted` with `bg-not-started-tertiary text-not-started-primary border-border-subtle` and dot `bg-not-started-primary`. `ThoughtHeader.tsx:25` imports `@/components/StatusBadge` (no index/extension qualifier).
- `ThoughtHeader.tsx:48` — `WAITING_THOUGHT_STATUS` (`label: 'Waiting'`).
- `thoughtView.tsx:57-58` — `CHOSEN_THOUGHT_STATUS` (`label: 'Allowed'` / `'Denied'`).
- `src/pages/chat/components/ChatHeader/CodeMinionStatusBadge.tsx:25` — `sleeping` (`text: 'Sleeping'`).
- `src/utils/codeminionChat.ts:48,56` — `'idle:message'` (`label: 'Idle'`) and default fallback (`label: 'Unknown'`).
- `src/utils/chatHelpers.ts:158-169` — exported helper taking `readonly HistoryItemBackend[]` and returning `Map<string, HistoryItemBackend>`.
- Consumers: only `groupAndTransformHistory` (`chatHelpers.ts:193`), passed into `transformHistoryGroup` (`chatHelpers.ts:200,231`). There, `supersededExecutionTurn` is `Boolean(assistantItem.executionId && latestTurns.get(assistantItem.executionId) !== assistantItem)`, which gates `isAssistantInProgress` (`chatHelpers.ts:233-236`). No other production or test caller exists.
- Adjacent pairing rule: `transformHistoryGroup` (`chatHelpers.ts:218-228`) also pairs group entries by fixed stride `2 * i` (`userItem`) and `2 * i + 1` (`assistantItem`).
- `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:242-245` — local `const`:
- `acceptsRetry` (`ChatAiMessage.tsx:85-98`): returns `false` when `!chat || chat.isWorkflow`. When `historyIndex === chat.history.length - 1 && chat.history[historyIndex]?.length === 1` (`replacesLastTurn`), returns `!!message.request`. Otherwise returns `(!!message.request || !!message.fileNames?.length) && !isChatRetrying && !chat.history.flat().some((item) => item.inProgress)`.
- `isEmptyAnswer` (`ChatAiMessage.tsx:236`) comes from `isEmptyAnswerTurn(message, emptyAnswerOptions(currentChat, message))` (`src/utils/chatEmptyAnswer.ts:61`).
- Consumer: only `ChatAiMessage.tsx:478` (renders `<Button onClick={handleRetry}>{RETRY_BUTTON_LABEL}</Button>`). Note: `replacesLastTurn` already returns `false` when `message.request` is empty, while the non-last-turn branch still returns `true` if `message.fileNames?.length` is truthy.
- Types: `HistoryRef` (`{ kind: string; ref: string }`) at `src/types/entity/conversation.ts:184-187`. Optional field `entryKey?: HistoryRef | null` on `ChatMessage` (`conversation.ts:217`) and `HistoryItemBackend` (`conversation.ts:389`).
- Loader mapping: `transformHistoryGroup` (`src/utils/chatHelpers.ts:241`) sets `entryKey: assistantItem.entryKey ?? userItem.entryKey ?? null`.
- `src/store/conversationPlacement.ts:71` (`holdsRef`): checks `sameRef(message.entryKey, ref) || !!aliases.get(message)?.some((alias) => sameRef(alias, ref))`. Used by `findEntry`, called from `release`, `mergeKeys`, `appendEntry`, `place`, and `keyEntry`.
- `src/store/conversationPlacement.ts:104-116` (`mergeKeys`): iterates `fresh.history` by positional indices `(historyIndex, i)`. Copies `freshMessage.entryKey` onto `chat.history[historyIndex][i]` only when `key && target && !findEntry(chat, key)` and `(target.request ?? '') === (freshMessage.request ?? '')`.
- `src/store/conversationPlacement.ts:124-132` (`appendEntry`): finds the first group in `fresh.history` containing an item with `sameRef(item.entryKey, ref)`, marks entries in `appended` WeakSet, and pushes the group to `chat.history`.
- `src/store/conversationPlacement.ts:226-242` (`keyEntry`): replaces `entry.entryKey` with `{ ...ref }` and records any previous distinct key in `aliases` WeakMap.
- `src/store/conversationEvents.ts:88-89` (`loadedEntry`): `chat.history.flat().find((message) => sameRef(message.entryKey, ref)) ?? null`. Called in `applyTurnFrames` (`conversationEvents.ts:215`). At line 229, `if (entry !== loaded) setLive(entry)` sets `entry.inProgress = true` whenever the placed entry was not found by `loadedEntry` before `place()`.
- **Status override precedence (`thoughtView.tsx:199-232`)**: `applyStepView` runs before `CHOSEN_THOUGHT_STATUS`, `RUNNING_ANCESTOR_STATUS`, and `WAITING_THOUGHT_STATUS`; lines 204, 219, and 227 overwrite `view.status` without checking `!view.status`, whereas line 230 (`stoppedStepId`) guards `!view.status`. Alternative: guard `!view.status` or apply step-view status after. Recorded reason: none found (comment at line 216 notes only "Waiting replaces only Success").
- **Alternating user/assistant parity (`chatHelpers.ts:156-168,218-228`)**: `latestTurnPerExecution` and `transformHistoryGroup` identify assistant rows by odd array position within a `historyIndex` group. Alternative: inspect an explicit `role` field. Recorded reason: comment at line 156 ("Items of one historyIndex alternate user, assistant, so the odd ones are assistant turns").
- **Duplicate `StatusEnum` declarations**: `StatusIndicator.tsx:27`, `StatusBadge.tsx:20`, and `StatusBadge/StatusBadge.tsx:20` each define their own `StatusEnum` with identical `'not_started'` string values. Recorded reason: none found.
- **Request-string identity in `mergeKeys` (`conversationPlacement.ts:112`)**: matches refreshed keys onto loaded entries by positional index plus `(target.request ?? '') === (freshMessage.request ?? '')`. Alternative: match by `entryKey` or turn metadata. Recorded reason: comment at lines 99-102 (prevent a key from landing on another exchange at the same position).
- **Ref-only `loadedEntry` without aliases (`conversationEvents.ts:88-89`)**: compares `message.entryKey` directly rather than checking `conversationPlacement`'s `aliases` WeakMap. Recorded reason: none found.
- **Implicit assumption — `ThoughtView.status` set by `thoughtView.codeminion.tsx` wins over `thoughtView.tsx` overrides**: contradicted at `thoughtView.tsx:204,219,227`, where `createThoughtView` runs `applyStepView` at line 199 and then overwrites `view.status` without checking `!view.status` whenever `hasOwnStatus` (`in_progress || error || aborted`) is falsy.
- **Implicit assumption — `latestTurnPerExecution` only needs alignment**: holds as the sole execution-turn deduplicator (`chatHelpers.ts:158-169`), and `transformHistoryGroup` (`chatHelpers.ts:218-228`) shares the same `2 * i` / `2 * i + 1` parity assumption.
- **Implicit assumption — `mergeKeys` collides on `request === ''`**: holds (`conversationPlacement.ts:112` checks `(target.request ?? '') === (freshMessage.request ?? '')` at matching `[historyIndex][i]`).
- **Implicit assumption — `canRetry` is gated only by `message.request`**: partially contradicted for non-last turns (`acceptsRetry` at `ChatAiMessage.tsx:96-97` allows retry when `message.fileNames?.length` is truthy even when `message.request` is empty).
- `waitingPathIds`: internal to `createThoughtView` (`thoughtView.tsx:157,161,194`). No external consumers.
- `ThoughtView.status`: `Thought.tsx:137` → `ThoughtHeader.tsx:73` (`ThoughtStatusView`). Also written by `thoughtView.codeminion.tsx:185` and `thoughtView.tsx:204,219,227,231`.
- `StatusEnum.NotStarted`: shared across chat, integration, workflow, activity, and settings UI (see Existing Implementations above; full grep hit count includes `src/constants/integration.ts:108`, `src/utils/activityEventPresentation.tsx:107,125`, and settings pages).
- `latestTurnPerExecution`: exported from `src/utils/chatHelpers.ts:158`; only caller is `groupAndTransformHistory` (`chatHelpers.ts:193`).
- `canRetry`: internal to `ChatAiMessage.tsx:242,478`.
- `entryKey`: `HistoryItemBackend.entryKey` and `ChatMessage.entryKey` (`conversation.ts:217,389`), mapped in `chatHelpers.ts:241`, read/mutated in `conversationPlacement.ts:71,109,113,128,234,238`, read in `conversationEvents.ts:89`.
