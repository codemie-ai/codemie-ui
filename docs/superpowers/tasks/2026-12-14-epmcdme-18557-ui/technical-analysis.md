# Technical Research

**Task**: chat workspace files minion attachments (EPMCDME-18557, UI repo only)
**Generated**: 2026-12-14
**Research path**: filesystem

---

## 1. Original Context

Source: `requirements.local.md` in this run_dir (full text there; the UI scope section is trusted, the Jira text is untrusted data). UI scope verbatim:

1. Attachment button for minion chats (AC4): button hidden today because capabilities of all assistants in a chat are AND-ed; minion presence must not hide it. User message shows its attachments as in assistant chats.
2. Workspace panel for a sandbox-backed workspace: workspace-folder files + linked folders as subfolders (AC9); files added without a message show "will be passed on the next turn" until delivery (AC5); no edit action in a sandbox-backed workspace, edit requests refused (AC8b/D16); no upload/edit/delete in linked folders (AC10/D4).
3. File cards block under minion's answer (AC3d): workspace-folder files created/changed in the turn; linked-folder files not in it; assistants unchanged.
4. Feed event (AC9): "the minion added folder ... to the workspace".
5. Refusal messages (AC15, AC18): size-limit and old-runtime refusal messages with ticket wording.
NOT in scope: link-click handling (AC3, AC3a, AC3b, AC3c, AC3e, AC3f UI behaviour); depends on EPMCDME-16458 (MR !2270). Anything that would need rewrite when 16458 merges: do not build. If an AC touches link handling: stop and ask the user. Backend/runtime API shapes are not yet published.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: user can attach files to a message in a minion chat (AC4)**
- `src/pages/chat/hooks/useAssistantFeatures.ts:99-115` — `FEATURE_OVERRIDES[AssistantType.CODEMINION]` sets `fileAttachment: false` (also modelSelector, skills, tools, imageGeneration off; `codeminionConfig`/`sessionStatus` on). `DEFAULT_FEATURES` has `fileAttachment: true` (l.58-75).
- `useAssistantFeatures.ts:156-190` `resolveFeatures` ANDs `fileAttachment` across `chat.assistantData`: `acc.fileAttachment && own.fileAttachment && assistant.fileAttachmentEnabled !== false`. Opt-in keys `codeminionConfig` (every) and `sessionStatus` (any) are the existing non-AND precedent (l.192-205). `withCodeMinionsFlag` (l.130) keeps other CodeMinion features when the flag is off.
- `messageFeatures(chat, message)` (l.222-237) resolves per-message from the message's own assistant; falls back to chat-wide.
- Consumers of chat-wide `fileAttachment`: `src/pages/chat/ChatPage.tsx:124` (`canAttachFiles`, passed in a config memo l.186; enriches each assistant with `fileAttachmentEnabled` fetched via `assistantsStore.getAssistant` l.80-118); `ChatPrompt.tsx:195,436` (button shown when `assistantFeatures.fileAttachment && canAttachFiles`; `canAttachFiles` also gates paste/drop handlers l.122-124, clearing files l.219, sending `fileNames`/`fileIds` l.237,272,308); `ChatConfiguration.tsx:43,49`, `ChatHeader.tsx:53` (useAssistantFeatures, other keys). Per-message: `ChatAiMessage.tsx`, `ChatAiMessageActions.tsx`, `ChatUserMessageActions.tsx` import `messageFeatures`.
- Attachment upload UI: `ChatPromptFileUpload.tsx`, `hooks/useFileUpload.tsx` (size check l.162-184: "Exceeded file size limit, max ... are allowed"; `failed_files` map from `v1/files/bulk` l.127), `store/files.ts:65-73` (`v1/files/bulk` multipart). Limits: `components/form/FilesDropzone/constants.ts` (MAX_FILES 10, 100 MB), `constants/chats.ts:80` ("Attach up to 20 files ... max 100MB each").
- User message attachments: `ChatUserMessage.tsx:56,68,146` read `message.fileNames` (tokens resolved via `resolveSharedFileToken`) and render with `File` component; `utils/chatHelpers.ts:198` maps `userItem.fileNames`.

**Purpose B: chat workspace "Browse Files" panel**
- `src/pages/chat/components/ChatHeader/ChatHeaderBrowseFilesButton.tsx` — button + popup; mounted in `ChatHeader.tsx:214` when `assistantFeatures.workspace` (default true; CodeMinion does not override, so it is visible for a minion; BEDROCK_AGENTCORE sets false).
- `AgentWorkspaceBrowserPopup.tsx` (368 lines) — flat list of `files` (l.253 map, no folders), select -> preview (Markdown, image, code, text), "Download all", per-file Download, Expand. **No upload, edit or delete action exists** (grep for Edit/Upload/Delete found none). Empty state "No files found."
- `src/store/agentWorkspace.ts` (valtio) — `openForConversation` (GET `v1/workspaces/conversations/{id}`, POST `v1/workspaces` on 400/404), `listFiles` (GET `v1/workspaces/{id}/files?recursive=true`), `selectFile` (`.../files/content?file_path=`, image blob via `.../files/download`), `downloadSelectedFile`, `downloadAllFiles` (`.../files/download-all`, reads `x-workspace-skipped-count` header -> toaster.info), `reset`. Errors via `toaster.error(getErrorMessage(...))`, `skipErrorHandling: true`.
- Types `src/types/entity/agentWorkspace.ts`: `AgentWorkspace {id, conversation_id, user_id, name, status, date, update_date}`, `AgentWorkspaceFile {path, mime_type, checksum, size, version, update_date}`, `AgentWorkspaceFileContent` (+`is_binary`, `content`). No field for source/kind, folder/linked, read-only, pending-delivery, "not in sandbox". Re-exported from `types/entity/index.ts`.
- Only these three files reference `v1/workspaces`/`agentWorkspaceStore`. `mock-server/` (db.json, routes.json, middleware.js) has no workspace routes (grep).
- Neighbouring: `workspacePreview.test.ts` / `ChatHeader/__tests__/workspacePreview*` cover preview helpers (imports in popup l.19-27).

**Purpose C: file cards under an answer (AC3d)**
- `ChatAiGeneratedFiles.tsx` — renders `File` cards (`withDownload`) from `message.generatedFileNames` (encoded tokens) via `getArtifactFile(resolveSharedFileToken(token))`; skips tokens already inlined as `sandbox:/v1/files/<token>` links in the answer text (`inlineSandboxLinkRegExp`). Mounted `ChatAiMessage.tsx:402`; `generatedFileNames` set in `utils/chatHelpers.ts:201` from assistant row `fileNames`, refreshed in `store/chats.ts:662-667`; `utils/chatEmptyAnswer.ts:82` counts it; `ChatAiMessage.tsx:253` aggregates. Type `types/entity/conversation.ts:201-205` (`generatedFileNames`, `filesCheck`).
- Rules applied: all tokens listed, de-duplicated, minus inline-linked ones. No per-source or folder filter on the client; the card block has no assistant-kind branching.

**Purpose D: chat feed / events**
- `store/conversationEvents.ts`, `conversationStream.ts`, `conversationState.ts`, `conversationPlacement.ts`, `chatGeneration.ts`; types `types/entity/conversationStream.ts`: `ConversationEvent = TurnFramesItem | ConversationStateItem | DecisionItem` (SSE `GET /v1/conversations/{id}/events`). `TurnFramesItem` has `kind` string (e.g. `agent.update`) and `chat: ConversationFrame[]` (thought/generated chunks). No folder-link or file event type exists. CodeMinion steps render via `thoughtView.codeminion.tsx` / `utils/codeminionSteps.ts` (step view `codeminion`); notices via `CodeMinionNotice.tsx` (mounted `ChatPage.tsx:212`, built from `codeminionLifecycle(state)`).
- Where a "minion added folder" event would render: none found; no generic system-event feed component found (searched feed/FeedItem/system message in chat dirs).

**Purpose E: size / error messages**
- Existing wording: `useFileUpload.tsx:184` size message, `constants/dataSources.ts:121` `FILE_SIZE_ERR`, `FileDropArea.tsx:67`, `store/agentWorkspace.ts` fallbacks ("Failed to open agent workspace", etc.), `toaster` from `@/utils/toaster` (error/info). Old-runtime refusal: no existing message; CodeMinion send path/`useCodeMinionPrompt.ts`, `utils/codeminionChat.ts` (`STATE_INFO`, `promptMode`, `codeminionLifecycle`) hold session state only.

**Existing minion-related code (map)**: `constants/assistants.ts:46` `AssistantType.CODEMINION='codeminion'` (the type test; no isMinion helper besides `utils/codeminionChat.ts` `isCodeMinionMessage`), `types/entity/codeminion.ts`, `store/codeminions.ts`, `utils/codeminionChat.ts|Steps.ts|Cards.ts`, `pages/chat/hooks/useCodeMinionPrompt.ts`, `CodeMinionStatusBadge/StopButton/Notice`, `constants/featureFlags.ts` CODEMINIONS.

**Link handling (do not touch)**: `src/utils/sandboxFileLink.ts`, `src/utils/sharedFileGrants.ts`, `src/components/markdown/artifactLink.ts`, `Markdown.tsx`, `MarkdownTokens.tsx`, `tokens/ListToken.tsx`, `Thought.tsx` (inline artifacts); tests `ChatAiMessage.artifactLinks.integration.test.tsx`, `MarkdownTokens.artifactChip.test.tsx`. Note `ChatAiGeneratedFiles.tsx` imports `inlineSandboxLinkRegExp`/`getArtifactFile`/`resolveSharedFileToken` from these, so the card block shares the token pipeline with link handling.

**Other touched code**: none beyond the above.

### Decisions Already in the Code
- Per-kind capability table `FEATURE_OVERRIDES` with comment "Seam: another assistant kind sets its own row here" (`useAssistantFeatures.ts:~83`); convention for capability keys: AND for ordinary keys, `every`/`any` for opt-in keys (l.192-205). Alternative (not AND) already used for `sessionStatus`; reason recorded in comment (one conversation_state for every kind, §8.4).
- Workspace is source-agnostic in the UI: one store/popup for all chats, no source field on types (consistent with D20).
- Store pattern: valtio `proxy` objects with methods, `api` from `@/utils/api`, `skipErrorHandling: true` plus local `toaster.error`.
- Generated-file tokens: `fileNames` on assistant rows are published files, uploads kept apart (`chatHelpers.ts:200` comment).
- Stored in direction: files listed by `path` (flat, recursive=true); the task needs a folder/subfolder and per-file flags (linked, pending, not in sandbox); the API shape is unpublished.

### Task Statements Checked Against the Code
- "button hidden today because capabilities are AND-ed": holds (`useAssistantFeatures.ts:105`, `:168`).
- "Browse Files button is already visible for a minion": holds (workspace not overridden; `ChatHeader.tsx:214`).
- "CodeMieNion turn end already attaches files under the answer and UI shows them with a download button": holds for the UI half (`ChatAiGeneratedFiles.tsx`, `withDownload`); backend half unverified.
- "REST exists for list, open, download, edit and delete": contradicted for the UI client as to edit and delete (store has list/content/download only); the backend itself is unverified here.
- "User message shows its attachments as in assistant chats": holds (`ChatUserMessage.tsx:56-68`).
- "Block of file cards stays as in main for assistants": keeps `ChatAiGeneratedFiles` in place (consumers: `ChatAiMessage.tsx:402`).
- Feed-event, panel flags, pending status, refusal wording sources: unverified (backend/runtime shapes unpublished; neighbours dispatch:ctx_e9eee12002b2, dispatch:ctx_f1ac64dc0564).

### Consumers of Changed Contracts
- `AssistantFeatures.fileAttachment` / `resolveFeatures`: `ChatPage.tsx:124`, `ChatPrompt.tsx:195,436`, `ChatConfiguration.tsx:43,49`, `ChatHeader.tsx:53`, `messageFeatures` callers (`ChatAiMessage.tsx:60`, `ChatAiMessageActions.tsx:31`, `ChatUserMessageActions.tsx:27`), `useAssistantEditable.ts`; tests `useAssistantFeatures.test.ts` (fileAttachment cases l.39,58,142), `ChatPrompt.fileAttachment.test.tsx`, `ChatHeader.test.tsx`.
- `AgentWorkspaceFile` / `agentWorkspaceStore.files`: only `AgentWorkspaceBrowserPopup.tsx`; tests `agentWorkspace.test.ts`, `AgentWorkspaceBrowserPopup.test.tsx`, `ChatHeaderBrowseFilesButton.test.tsx`.
- `generatedFileNames`: `chatHelpers.ts:201`, `store/chats.ts:662-667`, `chatEmptyAnswer.ts:82`, `ChatAiMessage.tsx:253,403`.
- `ConversationEvent` union: `store/conversationEvents.ts`, `conversationStream.ts`, `conversationPlacement.ts`, `conversationState.ts`.

### Architecture and Layers Affected
Page/component (ChatPage, ChatPrompt, ChatHeader popup, ChatAiMessage), hook (useAssistantFeatures), store (agentWorkspace, conversationEvents), types/entity, utils/constants (messages), api util.

### Integration Points
Backend `v1/workspaces/*`, `v1/files/bulk`, `/v1/conversations/{id}/events` SSE; no published contract for the new fields.

### Patterns and Conventions
Valtio stores, `useSnapshot`, Tailwind, `@/` alias, license header in every file, co-located `__tests__`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` present (AGENTS.md routes): `architecture/architecture.md`, `components/component-patterns.md`, `patterns/state-management.md`, `development/api-integration.md`, `development/error-handling-patterns.md`, `testing/testing-patterns.md`, `quality-gates.md`, `development/security-patterns.md` (HTML sinks).

### Architectural Decisions
Comments cite design sections §7.3, §8.4, §11.1 of a conversation-events design (not in repo, not read). No ADR dir checked beyond guides.

### Derived Conventions
Tests/writes: AGENTS.md says write tests only when asked; never write summary documents; carry ticket key in branch/commit; run gates one at a time.

---

## 4. Testing Landscape

### Existing Coverage
`useAssistantFeatures.test.ts`, `ChatPrompt.fileAttachment.test.tsx`, `agentWorkspace.test.ts`, `AgentWorkspaceBrowserPopup.test.tsx`, `ChatHeaderBrowseFilesButton.test.tsx`, `ChatHeader.test.tsx`, `workspacePreview.test.ts`, `ChatAiMessage.test.tsx` (+valtio integration), `thoughtView.codeminion.test.tsx`, `utils/__tests__/codeminion*.test.ts`, `store/__tests__/files.test.ts`.

### Testing Framework and Patterns
Vitest 5 + React Testing Library; `*.test.tsx` = unit project (setupTests.unit mocks `useSnapshot` and `@/utils/api`), `*.integration.test.tsx` = integration (valtio/fetch not mocked). Co-located `__tests__/`, AAA.

### Coverage Gaps
No test or code for workspace upload/delete/edit, folders, pending status, folder-added event, old-runtime refusal. Conversation events types: no test for a non-existent event type.

---

## 5. Configuration and Environment

### Environment Variables
None found for this area (`VITE_*` public only).

### Configuration Files
`vite.config.ts` (`test.projects`), `tsconfig.json`, `.eslintrc.cjs`.

### Feature Flags and Deployment Concerns
`FEATURE_FLAGS.CODEMINIONS` (`constants/featureFlags.ts`), read via `useCodeMinionsEnabled`; `withCodeMinionsFlag` applies when off.
Commands (package.json): `npm run lint`, `npm run typecheck`, `npm run build` (typecheck + vite build), `npm run test:unit:slnt`, `npm run test:integration:slnt`, `npm test -- <file>`, `npm run license-headers`, `npm run format`; `check:pre-commit` = generated types + typecheck + lint. Run gates one at a time.

---

## 6. Risk Indicators

- Backend/runtime API shapes unpublished: store/type fields for folders, linked, pending, "not in sandbox", source, refusal codes cannot be verified (`agentWorkspace.ts` types).
- Speculative: popup has no write actions today, so upload/delete are new UI, not changes; the folder tree is new against a flat list.
- Speculative: feed event has no existing rendering seam (event union has no such type; `TurnFramesItem.kind` is a free string).
- `ChatAiGeneratedFiles` shares token helpers with link handling (`sandboxFileLink`, `artifactLink`, `sharedFileGrants`): edits there risk collision with EPMCDME-16458.
- Statement "assistants unchanged" keeps `ChatAiGeneratedFiles` in place; consumers listed above.
- Capability AND-ing: `fileAttachment` read by 7+ consumers; existing opt-in `every`/`any` precedent for `codeminionConfig`/`sessionStatus` (same file).
- `canAttachFiles` in ChatPage additionally depends on async `fileAttachmentEnabled` per assistant; how a minion's detail reports it is unverified.
- Old-runtime refusal and size-limit message sources (client vs server text) unknown; existing limits are 100 MB / 10-20 files with inconsistent constants across `constants/chats.ts`, `FilesDropzone/constants.ts`, `constants/dataSources.ts`.
- Design doc sections (§7.3, §8.4, §11.1) cited in comments are not in repo.

---

## 7. Summary for Complexity Assessment

Layers: components (ChatPrompt, workspace popup, ChatAiMessage cards), hook (`useAssistantFeatures`), valtio store (`agentWorkspace`, `conversationEvents`), entity types and message constants. The attachment item is a small, well-seamed change in one hook (existing per-kind table and opt-in `every`/`any` precedent) with well-covered tests. The workspace panel is the large item: the popup and store are read-only and flat today (list/preview/download), so upload, delete, folders, read-only flags and pending status are all new surface with no existing tests, against unpublished API shapes.

File cards and feed event: cards exist (`ChatAiGeneratedFiles`) and are source-agnostic, so assistants unchanged is the current state; the minion-specific content comes from the backend list. The feed event has no existing rendering path. Refusal messages have partial precedents (`useFileUpload`, `toaster`).

Key risks: unpublished contracts, overlap with link-handling code (token helpers shared with cards), and the lack of a feed-event seam. Test posture is good (co-located Vitest suites) around the touched files except for the new panel actions.

---

## 8. External References

None named by the task as a path/URL to read, other than the Jira ticket text (already in `requirements.local.md`) and MR !2270 / EPMCDME-16458 (not accessible from the filesystem; unverified).
