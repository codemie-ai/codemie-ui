# Technical Research

**Task**: codeminion chat conversation stream share (EPMCDME-19144, codemie-ui slice)
**Generated**: 2026-12-15
**Research path**: filesystem

---

## 1. Original Context

Implement the codemie-ui slice of EPMCDME-19144 "CodeMinions chat parity". Requirements are in /Users/yanaasadchaya/orca/workspaces/epmcdme-19144-chat-parity-for-codeminions/.story/coordination.md (section 4 is the UI slice; sections 2-3 are contracts), story.md (AC1-AC14), and ui.md/technical-analysis.md in the same folder (prior research; reuse, verify against the code here). UI slice: (1) starters authoring in CodeMinion setup with starter-specific visibility rule, new chat shows starters, click fills editable draft without sending (AC1); (2) model picker in CodeMinion chat reusing existing selector components and allowed-models source, shows effective model, shows backend refusal text as-is, no client substitution (AC6/7); (3) share/copy/export coverage per AC2-5 and gap fixes: recipient view hides sign-in controls of stored OAuth/MCP prompts, copy excludes tool output/attachments; (4) history+stream: render first history page with open-turn saved content and pending approvals, open stream from the history cursor, no replay/duplicate, cross-tab convergence (AC8-10); (5) Clear Chat for CodeMinion chat: confirm text (history emptied, new agent session next message, sandbox files stay, share link stays), handle 409 reset_in_progress / reset_failed with retry, stale-tab refusals; regular assistant Clear unchanged (AC11-14). Backend REST is not landed: mock/define against coordination.md 3.1. Keep edits small (EPMCDME-18557 unmerged touches same files). Follow .ai-run/guides/. feature_area: codeminion chat conversation stream share. run_dir: /Users/yanaasadchaya/orca/workspaces/epmcdme-19144-chat-parity-for-codeminions/codemie-ui/docs/superpowers/tasks/2026-12-15-epmcdme-19144-chat-parity-ui. Repo root: /Users/yanaasadchaya/orca/workspaces/epmcdme-19144-chat-parity-for-codeminions/codemie-ui

---

## 2. Codebase Findings

Paths below are relative to `/Users/yanaasadchaya/orca/workspaces/epmcdme-19144-chat-parity-for-codeminions/codemie-ui`. Stack: React/TS, Vite, Valtio, Tailwind, Vitest. No `.codegraph/`. Base: **`4771b0d31`** (worktree hard-reset onto the open EPMCDME-18557 UI head, per coordinator). Everything was re-read on this tree; old-base line numbers were corrected. No tests were run. Items 18557 adds are marked **[18557]**.

### Existing Implementations

**P1. Author conversation starters (AC1)**
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx:409-424` (unchanged by 18557 except the call at ~:470 now passes `{ enabled }` to `withCodeMinionsFlag`) `getSectionVisibility(features)`: `assistantFields: features.assistantConfig` is the one gate for "Slug, conversation starters and Extra configuration". CodeMinion row sets `assistantConfig: false` (`src/pages/chat/hooks/useAssistantFeatures.ts:~108`), so starters are hidden for CodeMinions.
- `src/pages/assistants/components/AssistantForm/components/AssistantSetup/AssistantSetupSection.tsx:~238` renders `ConversationStartersField` under `visibility.assistantFields`. Form schema and payload already carry `conversation_starters` (`AssistantForm.tsx`; also `compareFormData`, `useRefineAIRecommendations`, `AssistantDetailsMainSections.tsx`, marketplace `EntityReviewPane.tsx`).
- Starter-specific capability: none found in `AssistantFeatures` (`useAssistantFeatures.ts:24-43`); `getSectionVisibility` is the single map every form section reads (its doc comment says so).
- Show and use: `src/utils/chatHelpers.ts:~57` (**[18557]** adds `supportsFiles: minionAssistantSupportsFiles(data)` to the same map) maps `conversation_starters` to `assistantData[].conversationStarters`; `src/pages/chat/components/ChatPrompt/ChatPromptStarters.tsx:~153` renders buttons from the last assistant when history is empty; `src/pages/chat/ChatPage.tsx:~204-224` (**[18557]** reworked the top of the file: `workspaceSupportStore`, `resolvedDetail`, `supportsFiles`, context value at :218; the starters/history branch is unchanged) renders it when `!hasHistory` and passes the click to `ChatPrompt externalPrompt={starterPrompt}` (draft; consumed via `onExternalPromptConsumed`). Click does not send.
- Tests: `AssistantSetupSection.test.tsx`, `ChatPromptStarters.test.tsx`, `NewAssistantPage/EditAssistantPage.integration.test.tsx`, `useAssistantFeatures.test.ts`.

**P2. Choose model in a CodeMinion chat (AC6/7)**
- `useAssistantFeatures.ts:~100-112` CodeMinion row sets `modelSelector: false`. Consumers of `modelSelector`: `ChatPrompt.tsx:499` (renders `ChatPromptLlmSelector` only when `!isWorkflow && !isSharedPage`; block at :494), `ChatConfiguration.tsx:96-102` (`ChatConfigLlmSelector`). `resolveFeatures` ANDs it across assistants in a chat: **[18557]** now via `EVERY_ASSISTANT_KEYS` + `allOf` (`useAssistantFeatures.ts:~172-200`, `modelSelector` is the first key). **[18557]** also removed `fileAttachment:false` from the CodeMinion row; `withCodeMinionsFlag(features, type, { enabled, supportsFiles })` (new `CodeMinionsContext`) sets CodeMinion file attachment from `supportsFiles`; `useAssistantFeatures(assistants, supportsFiles=false)`; `messageFeatures` passes `MESSAGE_CODEMINIONS = {enabled:true, supportsFiles:false}`.
- `src/pages/chat/components/ChatPrompt/ChatPromptLlmSelector.tsx:172-290`: allowed-models source is `appInfoStore.llmModels/llmRouters` for no-project chats, `chatsStore.filteredModels/filteredRouters` via `chatsStore.getModelsForCurrentChat()` for project chats (never falls back to the global list); project default via `projectsStore.getProject(...).default_model`; the picked value is `currentChat.llmModel` set by `chatsStore.updateChat(id, { llmModel })` (line ~357, null = default). `src/store/userModelOverrides.ts` exists (user override source). `usePremiumModelTip.ts:43-49` also reads `currentChat.llmModel`.
- BE to FE: `ChatBackend.llm_model` to `Conversation.llmModel` (`src/types/entity/conversation.ts:250,375`; `chatHelpers.ts:~38`). Send path reads `chat.llmModel` (`chatGeneration.ts:~1170`, `buildPendingChatUpdates` ~886).
- Effective-model display: none found for any assistant kind other than the selector showing `currentChat.llmModel` or the default.
- Refusal text: `src/store/sendRefusal.ts` maps `422 details.reason` through `SEND_REFUSALS` (`unsupported`, `other_codeminion`); `PART_LABELS.model` already says "a model choice"; **[18557]** `sendRefusalText` now reads details via `workspaceErrorDetails(error, 422)` (`src/utils/workspaceErrorDetails.ts`) and `SendRefusal` gained `fileNames`/`filesRestored`; `chatGeneration.ts:~2202` `refusal = workspaceText ?? sendRefusalText(error)` (workspace refusal text from `src/constants/workspaceRefusals.ts`, `parseWorkspaceRefusal` in `utils/sandboxWorkspaceAdapter.ts`) stores it in `sendRefusalStore.byChat[chat.id]`; `ChatPrompt.tsx:137,359,505` shows it under the prompt and puts the text back. Only listed reasons are shown; unlisted ones return null. Contract 3.1 uses a "typed 4xx `code: model_not_allowed`" (status and field not fixed; `sendRefusalText` requires status 422 and `details.reason`).

**P3. Share, copy, export (AC2-5)**
- Share: `ChatHeader.tsx:210` `ChatHeaderShareButton` + `ShareChatPopup.tsx`; recipient `src/pages/chat/SharedChatPage.tsx` (`ChatContext isSharedPage: true`, `chatsStore.getSharedChat(token)`, only `ChatHistory`, no prompt/header). Hidden in shared view via `isSharedPage`: `ChatAiMessage.tsx:211` (retry), `:309` (`canShowDecision`), `:441` (message actions block), `ChatA2uiBlock.tsx:133` (live answer form; `ChatA2uiBlock.sharedGuard.test.tsx`).
- Sign-in prompts: `ChatAiMessage.tsx:204-236,283-295` builds `authPrompt` from `message.mcpAuthPromptRows`, `gitlabAuthPrompt`, `jiraAuthPrompt`, `confluenceAuthPrompt` and renders `ChatAiAuthPrompt` (-> `ChatAiOAuthPrompt.tsx` / `ChatAiMcpAuthPrompt.tsx`, each rendering `OAuthAuthGateRow` connect controls). No `isSharedPage` check on that path: only the message-actions block at `:441` excludes shared. So the recipient view renders sign-in controls for stored prompts (confirmed gap; no test found for shared + auth prompt: `ChatAiAuthPrompt.test.tsx`, `ChatAiOAuthPrompt.test.tsx`, `ChatAiMcpAuthPrompt.test.tsx` do not mention it).
- Copy: user message `ChatUserMessageActions.tsx:~63` `copyToClipboard(request, ...)` (request text only). AI message `ChatAiMessageActions.tsx:~67-72` `copyRichTextToClipboard(markdown2html(message.response ?? ''), message.response ?? '')`: uses `message.response` only, so thoughts/tool output and attachments are not in the copy. Tests: `ChatUserMessageActions.test.tsx`, `ChatAiMessageActions.test.tsx` (not read for assertions on exclusion).
- Export: `ChatHeaderDownloadConversationButton/*` (+`ExportConversationPopup.test.tsx`), per-message `chatsStore.exportConversationAIMessage` (`chats.ts:~936`, route `.../history/{historyIndex}/{messageIndex}/export`). Tests `chats.export.test.ts`, `ChatHeaderDownloadConversationButton.test.tsx`. No browser/e2e dir or Playwright config in the repo (`ls` found none).

**P4. History render and stream position (AC8-10)**
- History read: `src/store/chats.ts:404-412` `readChatHistory` = one `GET v1/conversations/{id}` (30 s deadline), whole history; `getChat` (`chats.ts:495-535`) transforms it (`transformChatBEtoFE`, `chatHelpers.ts:34`), `setOpenChat`, then `conversationEventsStore.refreshState(openedChat)`; in-progress messages start `pollIncompleteChat` unless a local send stream owns the chat. "Pagination" in the UI is client-side only (`useChatInfiniteScroll` in `ChatHistory.tsx:32`). `ChatBackend` (`conversation.ts:372-390`) has no cursor, pending-approval or open-turn fields.
- Stream: `src/store/conversationStream.ts:659-675` `attach(chat)` always sets `lastEventId: null` ("Listens to the chat from its open turn, with no cursor"); client `events(id, lastEventId, signal)` sends `Last-Event-ID` only when set (`:57-59`); the cursor is advanced from SSE `id` (`:839`); a 422 refusal resets the cursor to null and reloads (`:877-881`); `lastEventId(chatId)` getter at `:768`.
- Dedupe/replay handling: `src/store/conversationEvents.ts` `applyTurnFrames` / `applyToEntry` (`appliedFrames.take(..., {requireId:true})`); for an open turn loaded by history, the first stream line rebuilds the entry from the replay: `if (!isFedWithIds(entry)) clearEntry(entry)` then `setLive` (`conversationEvents.ts` `applyTurnFrames`, doc comment "no cursor: the stream replays it from its start"). This is the replay/clear-and-rebuild behaviour AC8/9 target.
- Pending approvals today: delivered as `decision` events (`dispatch` -> `settleDecision`), `pendingDecisionsStore` cleared on `attach` (`conversationStream.ts:661`); `conversation_state` via `conversationState.ts`.
- Cross-tab: stream and `refreshState`/poll are the only mechanisms; no time bound or reconnect constant tied to AC10 (`DEFAULT_RETRY_MS`, `STATE_READ_TIMEOUT_MS` exist in `conversationStream.ts`).
- Tests: `src/store/__tests__/conversationEvents.test.ts` (reloaded open turn from replay, ~:228), `conversationStream*.test.ts`, `conversationLiveTurn.test.ts`, `conversationPlacement.test.ts`, `chats.pollIncompleteChat.test.ts`, `chats.setOpenChat.test.ts`.

**P5. Clear chat (AC11-14)**
- `src/pages/chat/components/ChatHeader/ChatHeaderClearButton.tsx`: button always rendered in the `currentChat` header group (`ChatHeader.tsx:216`, no feature gate); `ConfirmationModal` header "Clear conversation", fixed text "Are you sure you want to clear this conversation? This action cannot be undone."; `handleConfirm` calls `clearChatHistory(currentChat?.id)` without awaiting or catching and closes the modal at once.
- `chats.ts:905-911` `clearChatHistory`: `api.delete('v1/conversations/{id}/history')` -> `.json()`, then `workflowExecutionsStore.removeExecutionsByConversationId`, splices `openedChatsHistory` entry, `getChat`, `updateChatListItem`. Errors propagate unhandled to the click handler (floating promise). `getChat` re-attaches the stream via `refreshState`.
- Existing refusal patterns to follow: `chatGeneration.ts:~975-1000` `isTurnRunningRefusal` (**[18557]** now `workspaceErrorDetails(error, 409)?.reason === 'turn_running'`, `chatGeneration.ts:~1001`) with one delayed retry; `decideErrorMessage` helper at `chatGeneration.ts:991`; `SchedulerRunHistoryPage.tsx:208` 409 pattern; `HostedPublishDialog.tsx:40` 409 code check.
- CodeMinion detection: `useAssistantFeatures` features (`sessionStatus` true for CodeMinion, `ChatHeader.tsx:151`); `assistantFeatures` is already in scope in `ChatHeader.tsx`. Session state: `conversationState.ts`, `utils/codeminionChat.ts` `STATE_INFO` (`idle:closed` = blocked).
- Tests: `ChatHeaderClearButton.test.tsx` (mocks `valtio`/`chatsStore`, asserts `clearChatHistory`), `chats.test.ts`.

**P6. [18557] already provides (do not rebuild)**
- Chat workspace files for CodeMinion: `src/store/agentWorkspace.ts` (+461 lines), `AgentWorkspaceBrowserPopup.tsx` (header `ChatHeaderBrowseFilesButton`, gated `assistantFeatures.workspace`, `ChatHeader.tsx:214`), `utils/sandboxWorkspaceAdapter.ts`, `store/workspaceSupport.ts`, `store/oldRuntimeLock.ts`, `utils/workspaceSupportsFiles.ts`, `utils/minionAssistantSupportsFiles.ts`, `constants/workspaceRefusals.ts`, `constants/uploadLimits.ts`; `ChatContext` carries `supportsFiles`; file attachment in the prompt for CodeMinion.
- Workspace refresh hooks on the stream: `conversationEvents.ts` `refreshWorkspaceFor(chat.id, {throttled})` on each fresh frame batch and on non-clean turn ends; `clearOldRuntimeLock(chat.id)` when state becomes `recovered` (`applyConversationState`); `conversationStream.ts` `keptEntries.mark/onSettle` take `chatId`.
- Shared view: `SharedChatPage.tsx` is unchanged by 18557 (no workspace/browse files for recipients; `isSharedPage` context has no `supportsFiles`). Recipient file download is not touched in this repo by 18557 (not searched in backend).
- Not provided by 18557: starters visibility, model picker, Clear, cursor/history changes, auth-prompt shared guard (all greps above re-run on the new tree with the same result: `lastEventId: null` at `conversationStream.ts:667`; `clearEntry` at `conversationEvents.ts:215,226`; `ChatHeaderClearButton.tsx:30` unchanged; no `isSharedPage` on the auth-prompt path).

**Other touched code**: `src/store/codeminionsMock.ts` (mock only for project enablement endpoints, not chat; header says chat uses the conversation endpoints); `mock-server/{db.json,middleware.js,routes.json}` (json-server mock, not inspected); `src/pages/chat/components/CodeMinionNotice.tsx`; `thoughtView.codeminion.tsx`.

### Decisions Already in the Code

- Convention: per-type chat capability lives in `FEATURE_OVERRIDES` (`useAssistantFeatures.ts`, comment "Seam: another assistant kind sets its own row here"); per-feature booleans are AND-ed across assistants in `resolveFeatures`; opt-in keys (`codeminionConfig`, `sessionStatus`) use every/any rules. `withCodeMinionsFlag` strips CodeMinion-only keys when `FEATURE_FLAGS.CODEMINIONS` is off.
- Convention: refusals come from `details.reason` and are mapped in one table (`SEND_REFUSALS`), shown inline under the prompt; the prompt text is restored.
- Convention: form sections read `getSectionVisibility` only; a new section key goes there.
- Convention: stores in `src/store/*.ts` with Valtio `proxy`; HTTP via `api` from `@/utils/api` (`api.delete`, `.json()`).
- Decision: stream always attaches without a cursor and relies on frame-id dedupe (`conversationStream.ts:659`); alternative is attaching from a server cursor; reason recorded in comments only as "open turn replays from its start"; no ADR.
- Decision: `modelSelector: false` for CodeMinion, because the model was bound at session start (no reason recorded beyond the feature table; `ChatPrompt.codeminion.test.tsx` exists).
- Decision: Clear is a generic button for every kind, confirm text generic.
- Data direction: backend history is read as one whole GET. The task needs a cursor/pending approvals/open-turn content in the first response (3.1 "field name set by backend"); the stored `ChatBackend` has no such field.

### Task Statements Checked Against the Code

- "starters hidden by broad config gate" (coordination 4): holds (`AssistantForm.tsx:~409`, `useAssistantFeatures.ts` `assistantConfig:false`).
- "new chat shows starters; click fills editable draft, nothing sent": holds for regular path (`ChatPage.tsx`, `ChatPromptStarters.tsx`); not verified for a CodeMinion chat (`hasHistory` for a new CodeMinion chat; `CodeMinionNotice` is in the same pane).
- "model picker reuses existing selector components and allowed-models source": holds that they exist (P2); CodeMinion row currently disables them in both prompt and configuration.
- "recipient view hides sign-in controls": contradicted (P3: auth prompt path has no `isSharedPage` guard).
- "copy excludes tool output/attachments": holds by construction (`message.response` only); no test asserting exclusion found.
- "UI attaches without cursor (`conversationStream.ts:659`)": holds.
- "history response carries cursor, approvals, open-turn content": unverified, backend not landed; nothing in `ChatBackend` today.
- "UI keeps calling one endpoint (`DELETE v1/conversations/{id}/history`)": holds for the current call (`chats.ts:906`).
- "regular assistant Clear unchanged": keeps in place `chatsStore.clearChatHistory` and `ChatHeaderClearButton` (single consumers: `ChatHeader.tsx:216`, `ChatHeaderClearButton.test.tsx`; also `workflowExecutions.ts:987` comment).
- "Stale-tab refusals show the backend text": decide path has `decideErrorMessage`; clear/send paths: send uses `sendRefusalText` (422 only); a 409 on send is not mapped (no `reset_in_progress` row).
- "sdk 'first history page' ": contradicted as stated for UI (no server pagination; see P4).
- Out-of-repo statements (runtime/backend contract, field names, 409 body shape): unverified; settled by backend commits.

### Consumers of Changed Contracts

- `conversation_starters` / `getSectionVisibility.assistantFields`: only used in `AssistantSetupSection.tsx` (starters + slug + Extra config share the key; grep for `assistantFields` shows the single consumer). A new key does not touch the other fields.
- `AssistantFeatures.modelSelector`: `ChatPrompt.tsx:499`, `ChatConfiguration.tsx:96,102`, `useAssistantFeatures.ts` (table, `resolveFeatures`), tests `useAssistantFeatures.test.ts` (+76 lines from 18557), `ChatConfiguration.test.tsx`, `ChatPrompt.codeminion.test.tsx` (+82 from 18557). Mixed chats AND the flag.
- `Conversation.llmModel` / `chatsStore.updateChat`: `ChatPromptLlmSelector.tsx`, `ChatConfigLlmSelector.tsx`, `usePremiumModelTip.ts`, `chatGeneration.ts:~886,~1170`.
- `chatsStore.clearChatHistory`: `ChatHeaderClearButton.tsx:~24` only in source, plus `chats.test.ts`.
- `conversationEventsStore.attach/lastEventId/refreshState`: `chats.ts:516`, `conversationEvents.ts` (reload handler `getChat`), `conversationStream.ts:659-881`; tests `conversationStream*.test.ts`, `conversationEvents.test.ts`.
- `ChatBackend` / `transformChatBEtoFE`: `chats.ts:499,562` (getChat and poll), `getSharedChat` (`chats.getSharedChat.test.ts`), `chatHelpers.test.ts`.
- `SEND_REFUSALS`/`sendRefusalText`: `chatGeneration.ts:2143`; tests `sendRefusal.test.ts`, `chatGeneration.sendRefusal.test.ts`.

### Architecture and Layers Affected

UI only: assistant form (visibility map), chat page/prompt/header components, chat feature table hook, Valtio stores (`chats`, `chatGeneration`, `conversationStream`, `conversationEvents`, `sendRefusal`), type definitions (`types/entity/conversation.ts`, `conversationStream.ts`), shared-chat page.

### Integration Points

REST: `GET v1/conversations/{id}`, `DELETE v1/conversations/{id}/history`, conversation send (with `llm_model`), `GET .../events` (SSE, `Last-Event-ID`), `.../state`, decide, stop, share/export routes, project/user model lists (`appInfoStore`, `projectsStore`, `userModelOverrides`). Backend contract 3.1 field names are not fixed.

### Patterns and Conventions

See Decisions. Guides: tests only when asked (AGENTS.md); gates run one at a time (`quality-gates.md`); copyright header on every file; `@/` imports.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` present (README, architecture, components, patterns/state-management, development/api-integration, testing, quality-gates, security/security-patterns). Not read in full here; `AGENTS.md` routes tasks to them (state-management, form-patterns, modal-patterns, error-handling-patterns, security-patterns for HTML sinks).

### Architectural Decisions
Source comments only (feature-table seam, stream-no-cursor doc, section visibility map). No ADRs searched beyond `.ai-run/guides` and `docs/` listing.

### Derived Conventions
See Section 2 Decisions.

---

## 4. Testing Landscape

### Existing Coverage
See per-purpose test lists in Section 2. Additional: `ChatHeader.test.tsx`, `ChatHeaderShareButton.test.tsx`, `ShareChatPopup.test.tsx`, `ChatA2uiBlock.sharedGuard.test.tsx`, `CodeMinionStatusBadge/StopButton.test.tsx`, `ChatPrompt.codeminion.test.tsx`.

### Testing Framework and Patterns
Vitest (`vite.config.ts` `test.projects`: unit, integration), Testing Library, `vi.hoisted` mocks of `valtio`/stores (`ChatHeaderClearButton.test.tsx`), `*.valtio.integration.test.tsx` for real stores. Writing tests only when the user asks (AGENTS.md); this task explicitly lists "component and e2e coverage".

### Coverage Gaps
- No shared-view + stored OAuth/MCP prompt test.
- No Clear test for 409/failure or CodeMinion text; no `ChatHeaderClearButton` error path at all.
- No end-to-end/browser harness in the repo (`package.json` has `test-harness` per AGENTS.md; not inspected); delayed-stream reload scenario not coverable by unit tests.
- No test for model picker on a CodeMinion chat (currently disabled).

---

## 5. Configuration and Environment

### Environment Variables
`VITE_CODEMINIONS_MOCK=true` (`codeminionsMock.ts` header) switches project-enablement mocks only.

### Configuration Files
`vite.config.ts` (`test.projects`), `mock-server/*` (json-server), `config.js` runtime config.

### Feature Flags and Deployment Concerns
`FEATURE_FLAGS.CODEMINIONS` via `useCodeMinionsEnabled` and `withCodeMinionsFlag` (`useAssistantFeatures.ts`). Nothing else.

---

## 6. Risk Indicators

- Our base now contains 18557 (`4771b0d31`); the MR depends on 18557 merging first and needs a rebase if 18557 is amended. `useAssistantFeatures.ts` (reshaped: `CodeMinionsContext`, `allOf`), `chatGeneration.ts` (refusal path, `onAccepted`), `sendRefusal.ts`, `conversationEvents.ts`, `ChatPage.tsx`, `ChatPrompt.tsx` are files 18557 already changed; new edits sit next to its changes.
- Speculative: the model picker and 18557's `supportsFiles` gating both live in `withCodeMinionsFlag`/`CodeMinionsContext`; a model-selector change for CodeMinion lands in the same table row.
- `assistantFields` gate covers slug, starters and Extra configuration: a starter-only rule must not expose the others (single consumer, `AssistantSetupSection.tsx`).
- `modelSelector` is AND-ed over mixed chats and also gates `ChatConfiguration`; enabling it for CodeMinion changes two places and the tests listed in Consumers.
- Send refusal mapping is 422/`details.reason` only; contract 3.1 says "typed 4xx" with `code: model_not_allowed`: shape mismatch risk until backend lands (unverified).
- Existing stream replay/clear-and-rebuild of the open turn (`conversationEvents.ts` `clearEntry`) is the behaviour AC8/9 change; the dedupe tests (`conversationEvents.test.ts` ~:228) encode it and will need changes.
- History GET has no cursor field today and the UI has no server pagination, so "first history page" in the brief does not map to current behaviour (unverified until backend field is announced).
- `ChatHeaderClearButton` does not await or catch `clearChatHistory`; retry/409 handling is new code on a path shared with regular assistants (regression risk: regular Clear must stay identical).
- Speculative: cross-tab time bound (AC10) needs poll/reconnect constants tied to backend-chosen number; current constants not aligned to any bound.
- Speculative: effective model display and `effective_model` vs `llm_model` field choice depends on backend; client must not substitute.
- Shared-view sign-in controls (P3) are a confirmed gap; no test coverage today.
- Verification limits: delayed-stream reload, two-account share, cross-instance, real sandbox reset cannot be verified with unit tests.

---

## 7. Summary for Complexity Assessment

The slice is UI-only and spans five areas that touch roughly four layers: the assistant form visibility map, chat components (prompt, header, history messages, shared page), the feature table hook, and Valtio stores (`chats`, `chatGeneration`, `conversationStream`, `conversationEvents`, `sendRefusal`). Starters and the share/copy gaps sit on existing, well-tested code with single consumers. The model picker reuses existing selector components and the existing allowed-models source, with the CodeMinion feature row currently disabling them. The Clear change adds CodeMinion-specific text and error handling to a button shared with regular assistants.

The novel and riskiest area is history plus stream. The UI attaches the stream without a cursor and rebuilds an open turn from replay, backed by frame-id dedupe tests. Moving to a cursor from the first history response requires a backend field that does not exist yet and changes behaviour encoded in `conversationEvents.ts` and its tests. The backend REST shapes (cursor name, refusal body, `reset_in_progress` 409, effective-model field) are unlanded, so the slice must define and mock them.

Test posture: good unit coverage on each touched component and store, but no test for shared-view auth prompts, Clear failure paths or the CodeMinion model picker, and no browser harness evidence for delayed-stream, two-account or cross-tab scenarios. Key risks are merge conflicts with EPMCDME-18557 in shared stores, contract-name drift, and unchanged regular-assistant behaviour for Clear and model selection.

---

## 8. External References

Resolved (read in full; coordination.md re-read after the base change: bases are codemie `02647f5419`, codemie-ui `4771b0d31`, runtime `cde9432`; its Section 6 is superseded, 18557 is in the base, Section 0 line numbers were checked on old main): `/Users/yanaasadchaya/orca/workspaces/epmcdme-19144-chat-parity-for-codeminions/.story/coordination.md`, `story.md`, `ui.md`, `technical-analysis.md` (prior research, workspace `codeminions`, base `686644fa4c`; line numbers there are older than this base `0743303c0` and were re-verified above). Not read: `research.md`, `arch-review/`, `backend.md`, `runtime.md`, `neighbours.md`.

Facts the UI needs (from coordination.md 3.1/4/5):
- Model: same fields as a regular assistant (conversation pick + `llm_model` of the send request); backend refuses a disallowed model with a typed 4xx (`code: model_not_allowed`, message shown to the user), never substitutes; effective model readable as `effective_model` or the conversation `llm_model` (backend decides).
- Clear: same `DELETE /v1/conversations/{id}/history`; 200 when done; typed 409 `{reason: "reset_in_progress"}`; typed 5xx/`reset_failed` retryable with the same call (idempotent); sends during reset wait or get 409 `reset_in_progress`; UI treats both as "try again" without losing the draft.
- Starters: no API change (existing `conversation_starters`).
- History/stream: first history response gets a stream cursor valid for the events endpoint (`Last-Event-ID`/`cursor`), pending approvals/questions and open-turn saved content; stream never replays what the cursor covers; field names set by backend and announced to the UI worker.
- Share: recipient endpoints deny OAuth/MCP sign-in completion; after a clear the share reads only post-reset history.
- Cross-tab default target (a proposal for Yana): visible within 5 s on a healthy stream, 15 s after reconnect.
- AC1-AC14 text is in `story.md`; Jira is stated to win on any difference (not checked here).
