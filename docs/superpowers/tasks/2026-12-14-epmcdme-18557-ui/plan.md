# EPMCDME-18557 UI: files between chat and sandbox - Implementation Plan

## Acceptance criteria

Source of truth is `spec.md` (same directory); ids below point into its Acceptance criteria list and are not a second copy.

- AC4, AC4b: minion chat shows the attach button and sends files; an assistant that disables attachments still hides it.
- AC5: panel shows the flat file list; a pending record shows its marker, and the list refetches so the marker clears.
- AC8b, AC-up: no edit action in a sandbox-backed workspace; upload offered even when empty, delete offered per record.
- AC3d: `ChatAiGeneratedFiles.tsx` unchanged; same component for minion and assistant answers.
- AC15, AC15b, AC18: size-limit, sync-limit and old-runtime refusals, with the old-runtime lock per conversation.
- A workspace without sandbox flags behaves exactly as today.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Let users exchange files with a minion through the chat workspace, in codemie-ui only.

**Architecture:** One adapter (`src/utils/sandboxWorkspaceAdapter.ts`) is the only reader of unpublished backend shapes and yields `WorkspaceView`. A pure capability function derives actions. The workspace store maps once, owns the per-conversation old-runtime lock and guards stale responses. All checks use source or record properties, never agent kind (D20).

**Tech Stack:** React, TypeScript, Valtio, Tailwind, Vitest + React Testing Library.

**Conventions (apply to every task):**
- Commit per task using the repository's existing convention; messages read `EPMCDME-18557: <summary>`.
- Run gates one at a time, never chained: `npm run lint`, `npm run typecheck`, then the task's tests via `npm test -- <file>`.
- New files carry the license header (`npm run license-headers`). Tests are co-located in `__tests__/`, `*.test.ts(x)` for unit, matching existing suites.
- Never touch `src/utils/sandboxFileLink.ts`, `src/utils/sharedFileGrants.ts`, `src/components/markdown/artifactLink.ts`, `Markdown*.tsx`, `ChatAiGeneratedFiles.tsx`. Never add `git commit` blocks or agent-kind branches. No linked-folder, subfolder or link-event code or hooks are built.
- Backend shapes are unpublished: adapter field names are assumptions, recorded in the digest of the implementer.

## Task 1: Attachment button for minion chats (AC4, AC4b)

**Files:** Modify `src/pages/chat/hooks/useAssistantFeatures.ts:100-101` (remove `fileAttachment: false` from the `CODEMINION` row). Test `src/pages/chat/hooks/__tests__/useAssistantFeatures.test.ts` (cases near l.39, 58, 142), `ChatPrompt.fileAttachment.test.tsx`.

**Test-first:** yes - a chat with only a minion resolves `fileAttachment: true`; a chat with a minion plus an assistant whose `fileAttachmentEnabled === false` resolves `false`.

- [ ] Update/add the hook cases above; run them and see the minion case fail.
- [ ] Delete the single override line; the AND in `resolveFeatures` (l.156-190) then stops being vetoed. Fix existing assertions that expected `false` for minion.
- [ ] Check per-message consumers `ChatAiMessage.tsx:60`, `ChatAiMessageActions.tsx:31`, `ChatUserMessageActions.tsx:27` for minion messages; extend `ChatPrompt.fileAttachment.test.tsx` with a minion chat (button visible, `fileNames`/`fileIds` sent). Adjust only if a test breaks.
- [ ] Run hook tests, `ChatPrompt.fileAttachment` and `ChatHeader` tests, lint, typecheck.

## Task 2: Adapter, capabilities, refusal text constants

**Files:** Create `src/utils/sandboxWorkspaceAdapter.ts`, `src/constants/workspaceRefusals.ts`. Modify `src/types/entity/agentWorkspace.ts` (add view types only; raw types stay). Test `src/utils/__tests__/sandboxWorkspaceAdapter.test.ts`.

**Test-first:** yes - (a) a response without sandbox fields maps to `sandboxBacked: false`, `pending: false` on every record and the same order; (b) the sandbox flag and per-record `pending` map into the view; (c) `workspaceCapabilities` returns no edit ever, and upload and delete only when `sandboxBacked` (upload also for an empty list); (d) `parseWorkspaceRefusal` yields `size_limit` (limit), `sync_limit` (limit and file) and `old_runtime` from error payloads and `undefined` otherwise.

- [ ] Write the failing tests.
- [ ] Implement the exports below (new symbols, so shown in full):

```ts
export interface WorkspaceFileView { path: string; pending: boolean }
export interface WorkspaceView { sandboxBacked: boolean; files: WorkspaceFileView[] }
export type WorkspaceRefusal =
  | { kind: 'size_limit'; limit: number }
  | { kind: 'sync_limit'; limit: number; file: string }
  | { kind: 'old_runtime' }
export const toWorkspaceView(raw: unknown): WorkspaceView
export const workspaceCapabilities(view: WorkspaceView): { canUpload: boolean; canEdit: false; canDelete: boolean }
export const parseWorkspaceRefusal(error: unknown): WorkspaceRefusal | undefined
```

Mapping, capabilities and parsing stay separate functions.
- [ ] `workspaceRefusals.ts` holds the old-runtime restart text, a size-limit template (limit, file) and a sync-limit template (limit, file), each taking values from the refusal; the file name of a size-limit refusal is the file being uploaded. Leave the four existing size texts alone. The client never computes a limit.
- [ ] Run adapter tests, lint, typecheck.

## Task 3: Workspace store (view, lock, stale guard, upload, delete)

**Files:** Modify `src/store/agentWorkspace.ts` (`listFiles` l.142-164, `openForConversation` l.97-140, `reset` l.253-267), `src/store/chatGeneration.ts` (`_completeCleanTurn`, l.2307), `src/store/conversationEvents.ts` (ConversationStateItem handling, lock clear only). Test `src/store/__tests__/agentWorkspace.test.ts` (extend), plus the existing `chatGeneration` and `conversationEvents` store tests.

**Test-first:** yes - (a) `view` is set from `toWorkspaceView` once per list; (b) a list response for another conversation id or workspace id is dropped; (c) the lock `oldRuntimeLockByConversation[conversationId]` is set by an old-runtime refusal, cleared by conversation change, by `clearOldRuntimeLock()`, by a later successful upload and by a `codeminionLifecycle` state change; (d) upload sends one request per file and aborts on conversation change; a size or sync refusal on one file does not stop the others; after a successful upload the store refetches and the file is in `view.files`; (e) delete removes the file after refetch; busy flags are per action (`isUploading`, `isDeleting`, `isFilesLoading`); (f) `_completeCleanTurn` triggers a refetch when the workspace is open for that conversation, both for a turn ended by this tab's send stream and for one reached through `conversationEvents`.

- [ ] Write failing tests.
- [ ] Add `view: WorkspaceView`, `uploadFiles`, `deleteFile`, `refetch`, lock field and methods to the store; keep `files` for existing consumers until Task 4. Selected-path results (`selectFile`) also check the path still matches.
- [ ] Wire the lock reset to `codeminionLifecycle` state change by exposing `clearOldRuntimeLock` and calling it from the `ConversationStateItem` handling in `store/conversationEvents.ts`, where the lifecycle state changes (`ChatPage.tsx` has no `conversationStateStore` subscription; do not touch it). No other change to `conversationEvents.ts`.
- [ ] Trigger `refetch` on turn completion from `chatGenerationStore._completeCleanTurn` (`chatGeneration.ts:2307`), when the workspace is open for that conversation. Do not put it in the `conversationEvents.ts` turn-end branch: it returns early at l.118 for turns this tab's send stream ended (`sendEnded.isFed/has`), so own-tab turns would be missed. `_completeCleanTurn` is reached by the send path (l.2287) and by `conversationEvents` (l.121).
- [ ] Endpoints for upload/delete are assumptions under `v1/workspaces/{id}/files`; keep paths in one const in the store.
- [ ] Run store tests, lint, typecheck.

## Task 4: Workspace panel UI (AC5, AC8b, AC-up)

**Files:** Modify `src/pages/chat/components/ChatHeader/AgentWorkspaceBrowserPopup.tsx` (list map near l.253; flat list stays). Test `__tests__/AgentWorkspaceBrowserPopup.test.tsx` (extend).

**Test-first:** yes - (a) a non-sandbox workspace renders as today with no upload, delete or pending elements; (b) a sandbox-backed workspace renders the flat list in order; (c) a pending record shows "will be passed on the next turn", a non-pending one does not; (d) an empty sandbox workspace shows upload; every record of a sandbox-backed workspace shows delete; (e) no edit action in any case; (f) while the lock is set, upload and delete are disabled with the old-runtime text.

- [ ] Write failing tests.
- [ ] The popup reads actions only from `workspaceCapabilities(view)` and the list from `view.files`; the record render stays the existing one plus pending text and a delete control.
- [ ] Refetch on popup open (existing `openForConversation`).
- [ ] Render file names as plain React text in a `code` element, never via Markdown; cap displayed length.
- [ ] Run popup tests plus `ChatHeaderBrowseFilesButton.test.tsx` and `workspacePreview*`, lint, typecheck.

## Task 5: Refusal messages in the prompt and uploads (AC15, AC15b, AC18)

**Files:** Modify `src/pages/chat/hooks/useFileUpload.tsx` (per-file size handling near l.162-184, `failed_files` l.127), `src/pages/chat/components/ChatPrompt.tsx` (send path), `src/pages/chat/hooks/useCodeMinionPrompt.ts` if the send error is handled there. Tests `useFileUpload` test (co-located), `ChatPrompt.fileAttachment.test.tsx`.

**Test-first:** yes - (a) a refusal of kind `size_limit` shows the constants text with the limit from the refusal and the file being uploaded, while other files continue; (b) `sync_limit` message appears only when the adapter returns that kind, naming limit and file from the refusal; (c) `old_runtime` shows the restart text, keeps typed text and chosen files in the prompt and sets the store lock; (d) the lock does not leak into another conversation.

- [ ] Write failing tests.
- [ ] Route errors through `parseWorkspaceRefusal`; show texts from `workspaceRefusals.ts`; read the lock from `agentWorkspaceStore`, no local copy in prompt or popup.
- [ ] Run touched tests, then `npm run lint`, `npm run typecheck`, `npm run test:unit:slnt`, `npm run test:integration:slnt`, one at a time.

## Self-review

- Spec coverage: Behaviour 1 -> T1; 2 -> T2, T4; 3 -> untouched (no task, by decision); 4 -> T2, T5; 5 -> T3, T4.
- negative-constraints: honored - no linked folders, subfolders, link events, notices or `notInSandbox`/`linked`/`readonly` flags in any task (T2 view has `path`, `pending` only; T3 touches `conversationEvents.ts` for the lock clear only); no `ChatAiGeneratedFiles` or link-handling file edit (conventions); no edit action (T2 `canEdit: false`, T4 test e); no agent-kind branch (T1 removes a row override, T2/T4 use `sandboxBacked`); no client-computed sync limit (T2); no new fifth size number (T2); no Markdown for minion-controlled file names (T4); upload and delete gated by workspace-level `sandboxBacked` (T2, T4); no client path validation (backend owns it).
