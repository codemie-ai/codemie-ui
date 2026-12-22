# Technical Research

**Task**: codeminions chat session quota stop lifecycle messages
**Generated**: 2026-12-16
**Research path**: filesystem

---

## 1. Original Context

Repo: codemie-ui. UI scope only of story EPMCDME-19131 "CodeMinions Compute Limits".

Backend adds project/member concurrency limits and monthly sandbox compute limits for CodeMinions. UI must show ONLY:
- AC4: quota warning (80% of monthly cap, scope project or member) delivered through existing chat via backend lifecycle messages; remains visible on reopening chat; no duplicates.
- AC6: when monthly cap reached, in-flight turn finishes, session checkpoints and sandbox stops with stop reason `limit`; owner can see why the session stopped (also after reopening). Idle/waiting-for-input session stops immediately.
- AC1/AC5: refusal reasons when activating (start/continue/wake/recovery) a sandbox is refused: project concurrency, member concurrency, project monthly quota, member monthly quota, and the installation-wide per-user session ceiling with its own distinct reason. Refusal preserves existing session state.
- AC9: a quota-stopped session with an unanswered question: owner answers before eligible to resume; backend stores the answer durably without starting a sandbox; UI must accept/show that state (no error, no resubmission needed; repeated submission not applied twice).
- AC7: after new month the owner can continue from checkpoint.
- A Clear on a limit-stopped session must remain possible.
No admin screens, dashboards. Do the minimum. Key questions: does the existing chat projection/lifecycle-message rendering already display arbitrary backend lifecycle messages and stop reasons (find where `stop reason`/lifecycle messages/`limit`/ceiling refusal are handled, e.g. chatGeneration.ts, conversationStream.ts, ChatHeader, codeminions components, API error handling for start/continue)? Where would new reasons need mapping/i18n? How does the UI handle answering when session is stopped/sleeping?

---

## 2. Codebase Findings

Stack note: the UI is React/TSX + Valtio (AGENTS.md), not Vue. No `.codegraph/`. `.ai-run/guides/` exists (not read in depth).

### Existing Implementations

**Purpose: show the owner why a CodeMinion session is stopped / its lifecycle state (AC6, AC7, AC4-adjacent)**
- `src/utils/codeminionChat.ts:64-84` `CodeMinionDetail` includes `stop_reason?: string | null`, `failure`, `continue_until`, `recovery`; read from `state.sources.codeminion.detail` via `codeminionDetail()`.
- `src/utils/codeminionChat.ts:43-52` `STATE_INFO` table keyed `reply:input`: only `running|waiting|idle` x `message|answer|continue|closed`. Unlisted key -> `UNKNOWN_STATE` ("Unknown", promptMode `send`) (`:54-62`). `idle:continue` = "Stopped", promptMode `continue`.
- `src/utils/codeminionChat.ts:86-105` `codeminionLifecycle()`: kinds only `sleeping|waking|recovering|recovered`, from source `status` + `detail.recovery`. Not driven by `stop_reason`.
- `src/pages/chat/components/CodeMinionNotice.tsx:37-98` (mounted `pages/chat/ChatPage.tsx:244`): the only reader of `stop_reason`. Logic: lifecycle notice first; else `input==='continue'` -> fixed text "The session is stopped. Send a message to continue it." (+ `continue_until`); `input==='closed'` -> `stop_reason==='revoked'` text, else "The session failed." + failure message/reason. `stop_reason` is NOT read for `input==='continue'`, so `limit` is not shown today. Texts are hardcoded English literals (no i18n/useTranslation in this file or `sendRefusal.ts`). Test: `pages/chat/components/__tests__/CodeMinionNotice.test.tsx` (uses `conversationStateStore.apply`).
- `src/pages/chat/components/ChatHeader/CodeMinionStatusBadge.tsx:36-60`: badge from `stateInfo` + `lifecycleBadges`; "Stopped" label for `idle:continue`. No stop-reason awareness.
- Consumers of `codeminionLifecycle`/`isQuestionOpen`/`stateInfo`: `store/conversationEvents.ts:23,55,62-66` (closeProcessSteps when at rest; clears old-runtime lock on `recovered`), `CodeMinionNotice.tsx`, `CodeMinionStatusBadge.tsx`, `pages/chat/hooks/useCodeMinionPrompt.ts:36` (-> `ChatPrompt.tsx:166-169` placeholder/submit label for `continue`).

**Purpose: show backend lifecycle messages (quota warning) in chat, persistent, no duplicates (AC4)**
- No dedicated "lifecycle message" kind/role found: searched `lifecycle_message|system_message|role.*system|kind === 'lifecycle'`; roles are only `ROLE_ASSISTANT`/`ROLE_USER` (`src/constants/index.ts:28-29`). Chat history entries come through the conversation stream/events path (`store/conversationStream.ts`, `store/conversationEvents.ts`, `store/conversationPlacement`, `appliedFrames`), which de-dupes by frame_id / entry key (`conversationEvents.ts:81-110`, `HistoryRef` kind/ref). Whether a backend warning arrives as an ordinary assistant entry/frame (rendered as is) or a new frame kind is not determinable from this repo. Only gateway kinds are special-cased: `GATEWAY_KINDS = gateway_verified, codeminion_approval, llm_refused` (`conversationStream.ts:345`).
- `store/conversationStream.ts` is the sole place stream frames are classified; mock/fixtures: `store/__tests__/fixtures/codeminionFeed.ts`, `codeminionSetupFrames.json`, `store/codeminionsMock.ts`.

**Purpose: show why activation (start/continue/wake/recovery) was refused (AC1/AC5)**
- `src/store/sendRefusal.ts:53-66` `SEND_REFUSALS: Record<reason, (details)=>string>`; comment names it the seam ("a source with its own refusal reason adds a row here"). Rows today: `unsupported`, `other_codeminion`. Matched on `details.reason` of a **422** via `workspaceErrorDetails(error, 422)` (`utils/workspaceErrorDetails.ts`). Unlisted reason -> null -> generic error path.
- Handling: `store/chatGeneration.ts:2318-2340` `_handleRequestError`: a listed refusal removes the optimistic turn, puts text back in the prompt, stores `sendRefusalStore.byChat[chat.id]` (`:2332`), `finalizeFailedRequest`. Cleared at `:1240`. Workspace-specific refusals (`old_runtime`, `sync_limit`) go via `constants/workspaceRefusals.ts:53` `workspaceSendRefusalText` + `parseWorkspaceRefusal` (`utils/sandboxWorkspaceAdapter`).
- Refused send leaves existing session state untouched on the UI side: state is driven by `conversation_state` frames, not by the send result (`CodeMinionStatusBadge` comment "follows the latest conversation_state, never polls").
- Other refusal paths (not matched to this): resume-execution (workflows) `toResumeRefusalText` `chatGeneration.ts:998-1010`, `RESUME_REFUSED` `:1071`, `turn_running` retry `:1078-1098`; refusal during a stream: `conversationStream.ts:536` `CURSOR_REFUSED = 422` (cursor, not quota). Wake/recovery are backend-initiated; their refusals surface only via state frames/lifecycle messages, no client code path found.
- Nothing for `limit`, `quota`, `ceiling`, `concurrency` found anywhere in `src` (grep of those terms in codeminionChat, sendRefusal, conversationEvents, conversationStream, chatGeneration, codeminion types, codeminions store: only the generic matches above).

**Purpose: answer an open question (AC9)**
- Open question = `state.sources.codeminion.input === 'answer'` (`codeminionChat.ts:108-109`); card bound by `openQuestionTarget` (`:137-149`). Answer submit: `chatGeneration.ts:1745-1800` builds `a2uiAction` + text via `buildCodeMinionAnswer`, calls `createChatGeneration` (a normal send, `:1222-1293`), error -> `_handleRequestError` (`:2318`) or `toaster.error` (`:1795`). `STATE_INFO['idle:answer']` = "Waiting for an answer", promptMode `send`; `isAtRest` closes steps with 'idle' (`conversationEvents.ts:54-55`).
- No client-side idempotency/dedupe key for resubmission found in `chatGeneration.ts` (grep for idempotency/request_id/client_message_id: none). `a2uiAction` presence suppresses some paths (`:705`, `:2248`, `:2346`).
- No state/key found combining "stopped" with "answer open": `STATE_INFO` has one input per state; `idle:continue` (stopped) vs `idle:answer` are separate rows. Behaviour for a quota-stopped session with a stored answer is determined by what `reply`/`input` the backend projects.

**Purpose: Clear on a stopped session (AC-last)**
- Not investigated beyond: `promptMode` `continue` still allows send; `blocked` only for `input==='closed'`. Clear/delete chat code was not located in this survey (not searched; grep `clear` in chat components to confirm).

### Decisions Already in the Code
- Backend-owned projection: UI reads `conversation_state` (`reply`,`input`,`can_stop`, `sources.codeminion.{status,detail}`) and never derives lifecycle itself (`codeminionChat.ts:92` comment; `CodeMinionStatusBadge`). Convention: new state shown by extending `STATE_INFO` / `codeminionLifecycle` / `CodeMinionNotice` branches.
- Refusals: convention is a row in `SEND_REFUSALS` keyed by 422 `details.reason`; stored in `sendRefusalStore`; text returned by a function of `details` (no i18n; plain English strings), alternative = toast (`_handleGenerationStreamError`).
- Stop reason is a free string in `detail.stop_reason`; only `revoked` is mapped, other values fall through to the failure text (`CodeMinionNotice.tsx:87-95`) -- but only when `input==='closed'`.
- Stopped-but-continuable is identified by `input==='continue'`, not by stop reason (`codeminionChat.ts:50`, `CodeMinionNotice.tsx:80`).
- Text is hardcoded English across codeminion UI; no i18n catalog is used here.

### Task Statements Checked Against the Code
- "existing chat projection/lifecycle-message rendering displays arbitrary backend lifecycle messages": unverified/partly contradicted. Lifecycle notice kinds are a closed set of four (`codeminionChat.ts:86`); arbitrary stop reasons are not rendered. Ordinary history entries are rendered as chat messages; whether the quota warning arrives as one is outside this repo (backend contract).
- "owner can see why the session stopped (also after reopening)": stop state is re-derived from `conversation_state` on load, so reopening shows whatever `CodeMinionNotice` maps; `limit` is not mapped (see above) -> `stop_reason` shown only for `closed`+`revoked`.
- "owner can continue from checkpoint after new month" (AC7): keeps `idle:continue` / `promptMode:'continue'` mechanism in place (consumers: `ChatPrompt.tsx:166`, `CodeMinionNotice`, badge); backend delivers next message as Continue (`CodeMinionNotice.tsx:63-65`).
- "Refusal preserves existing session state": holds on the UI side (state from frames; `_handleRequestError` removes only optimistic turn).
- "Idle session stops immediately" / "in-flight turn finishes": backend behaviour, unverified here.
- "Clear stays possible": unverified (Clear code not located).
- "repeated submission not applied twice": backend contract; no client idempotency exists.

### Consumers of Changed Contracts
- If `stop_reason` gains `limit` while `input` stays `continue`: consumers of `detail.stop_reason` = only `CodeMinionNotice.tsx:75`. `closed` + unknown reason today renders "The session failed." (`:90-94`).
- If new 422 `details.reason` values are added: consumers of `SEND_REFUSALS`/`sendRefusalText` = `chatGeneration.ts:2329` (and `sendRefusalStore` readers in ChatPrompt; tests `store/__tests__/sendRefusal.test.ts`, `chatGeneration.sendRefusal.test.ts`). Unlisted reason falls to `_handleGenerationStreamError`.
- If a new `reply:input` combination appears: `STATE_INFO` consumers `stateInfo()` -> badge, `useCodeMinionPrompt`, `ChatPrompt`; unlisted -> "Unknown"/`send`.

### Architecture and Layers Affected
Utils (projection helpers `utils/codeminionChat.ts`), store (`store/sendRefusal.ts`, `chatGeneration._handleRequestError`), chat page components (`CodeMinionNotice`, `ChatHeader/CodeMinionStatusBadge`, `ChatPrompt`).

### Integration Points
Backend `conversation_state` feed (`conversationStateStore`, `conversationStream.ts`), 422 `details.reason` on send/continue, A2UI answer submit through `createChatGeneration`.

### Patterns and Conventions
Table-driven maps (`STATE_INFO`, `SEND_REFUSALS`); Valtio `proxy` stores with `useSnapshot`; tests next to code in `__tests__` (Vitest, Testing Library).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` present (architecture, components, development, patterns, testing); not read in detail. AGENTS.md: only write tests when explicitly asked.

### Architectural Decisions
Inline: `sendRefusal.ts:49-52` seam comment; `codeminionChat.ts:42` "§8.4" table reference (spec outside repo, not found).

### Derived Conventions
See Decisions above.

---

## 4. Testing Landscape

### Existing Coverage
`pages/chat/components/__tests__/CodeMinionNotice.test.tsx`, `utils/__tests__/codeminionChat.test.ts`, `store/__tests__/sendRefusal.test.ts`, `chatGeneration.sendRefusal.test.ts`, `conversationEvents.test.ts`, `conversationState.test.ts`, `conversationStream.test.ts`, fixtures `store/__tests__/fixtures/codeminionFeed.ts`.

### Testing Framework and Patterns
Vitest + @testing-library/react; states seeded via `conversationStateStore.apply(chatId, {...})`.

### Coverage Gaps
No tests for `stop_reason==='limit'`, quota refusal reasons, stopped-with-open-answer state, answer resubmission.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found in the feature area.

### Configuration Files
`src/constants/featureFlags.ts` and `utils/featureFlags.ts` mention codeminion (flag gating not examined in detail).

### Feature Flags and Deployment Concerns
None found specific to limits.

---

## 6. Risk Indicators

- Speculative: `stop_reason: 'limit'` is not shown today for `input==='continue'`; and if the backend projects a limit stop as `closed`, it renders as "The session failed." (`CodeMinionNotice.tsx:87-95`).
- Speculative: the new 422 reasons (5 incl. ceiling) are unlisted in `SEND_REFUSALS` and would hit the generic error path; the backend reason strings/`details` shape are not in this repo.
- Quota warning (AC4) delivery shape is a backend contract not visible here; no lifecycle-message kind exists in UI (frame classification only in `conversationStream.ts`).
- AC9: `reply:input` combination for stopped-with-open-question is undefined in `STATE_INFO`; unlisted combos render "Unknown" with promptMode `send`. No client idempotency on answer submit.
- Wake/recovery refusals have no client code path; only visible via state frames.
- Existing mechanisms kept in place: `idle:continue` continue flow (AC7) and `SEND_REFUSALS` seam (see Consumers).
- Clear behaviour on stopped sessions not verified.
- Text is hardcoded English; no i18n layer in this area.

---

## 7. Summary for Complexity Assessment

The relevant surface is small and table-driven: `utils/codeminionChat.ts` (state table, `stop_reason` type, lifecycle kinds), `pages/chat/components/CodeMinionNotice.tsx` (the only reader of `stop_reason`), `ChatHeader/CodeMinionStatusBadge.tsx`, and `store/sendRefusal.ts` (a documented seam for new 422 refusal reasons, consumed by `chatGeneration._handleRequestError`). Layers: utils, store, chat page components. No routing, config, or API-client layers are involved.

The existing code does not render arbitrary stop reasons or lifecycle messages: lifecycle kinds are a closed set, `stop_reason` is mapped only for `revoked` under `closed`, and no `limit`/quota/ceiling term exists in `src`. Refusal reasons have an established extension point. Quota warnings (AC4) likely depend on how the backend delivers them through the ordinary history/frame path, which cannot be confirmed from this repo.

Test posture is good for the touched files (Notice, sendRefusal, codeminionChat all have tests and seeding helpers) but nothing covers limits. Main unknowns are backend contracts (reason strings, projected `reply:input` for a limit stop and for a stopped session with an open question, Clear behaviour).

---

## 8. External References

None named by the task.
