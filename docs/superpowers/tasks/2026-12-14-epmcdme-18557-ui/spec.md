# EPMCDME-18557 (UI): files between chat and sandbox

Scope: codemie-ui only. Backend and runtime shapes are unpublished; link-click handling is out (EPMCDME-16458).

## Approach

One mechanism for assistants and minions (D20). Every check is on a property of the file source or file record, never on agent kind. Today the workspace store and popup are source-agnostic (`store/agentWorkspace.ts`, `AgentWorkspaceBrowserPopup.tsx`) and stay so.

**Adapter.** One new module (`src/utils/sandboxWorkspaceAdapter.ts`) is the only place that knows the unpublished backend shapes. It turns raw records into a typed view model and raw errors into typed values. Nothing else in the UI reads raw backend fields for this feature. When the backend publishes, only this file and its mapping change.

- `WorkspaceView`: `{ sandboxBacked, files: WorkspaceFileView[] }`. The store maps the raw response once; components see only this view model.
- `WorkspaceFileView`: `path`, `pending`. A workspace without these fields maps to `sandboxBacked: false` and a false flag, which is today's behaviour.
- Capabilities come from a pure function over the view model, separate from mapping and parsing: edit is never offered when the workspace is sandbox-backed. Upload and delete are offered when `sandboxBacked` (upload also for an empty workspace; delete for each record).
- `WorkspaceRefusal`: `{ kind: 'size_limit', limit } | { kind: 'sync_limit', limit, file } | { kind: 'old_runtime' }`. `sync_limit` is the only way the UI learns of a sync-limit refusal: what the backend supplies, mapped here.

**State holder.** The workspace store owns the per-conversation state: the old-runtime lock, keyed by conversation id. The lock is cleared on conversation change, on a session state change (`codeminionLifecycle`) and on a later successful upload. The prompt and the popup read it from the store; neither keeps its own copy.

## Behaviour

1. **Attachment button.** A chat with a minion shows the attach button. The minion's own capability row no longer disables `fileAttachment` (`useAssistantFeatures.ts:99-115`), so `resolveFeatures` (l.156-190) no longer lets it veto the AND. An assistant in the same chat that disables attachments still hides it, as today. Paste, drop and send of `fileNames` and `fileIds` work as in assistant chats (`ChatPrompt.tsx`). The user message shows attachments as today (`ChatUserMessage.tsx`).
2. **Workspace panel.** The sandbox has one static workspace folder; the panel keeps the flat list of its files (no subfolders). Records with `pending` show "will be passed on the next turn". No edit action is rendered for a sandbox-backed workspace. If an edit request is made anyway, the backend refusal is shown as an error toast. A sandbox-backed workspace, even an empty one, offers upload; each record offers delete. The backend confirmed that write and delete paths go through `validate_relative_path` (`workspace_path_rules.py`), which rejects absolute paths, drive prefixes, `..` segments, control characters and over-long paths, so the UI does not validate paths itself.
3. **File cards.** `ChatAiGeneratedFiles.tsx` is not changed. The UI renders the tokens the message lists; which files (workspace-folder files of the turn) is decided by the backend. It shares helpers with link handling, so it is left alone.
4. **Refusals.** Message texts live in one constants module. Size limit: names the limit and the file; other files continue (reuses the `useFileUpload.tsx` per-file pattern). Sync limit: the message names the limit and the file, shown only when the adapter yields a `sync_limit` refusal. Old runtime: says the session must be restarted. On an old-runtime refusal, the typed text and the chosen files stay in the prompt; panel upload and delete are disabled and show the same message, until the lock clears (see State holder).
5. **Freshness.** The file list is refetched on popup open, after the panel's own upload or delete, and on turn completion. Each store method drops its result when the conversation id, workspace id or selected path no longer matches the request. Busy state is per action (list, upload, delete). A panel upload is one request per file and is aborted on conversation change.

## Acceptance criteria

- AC4: In a chat with a minion the attach button is visible and attached files are sent; the user message lists them.
- AC4b: An assistant that disables attachments still hides the button for the chat.
- AC5: A pending record shows "will be passed on the next turn" until the backend marks it delivered; the list refetches on the triggers in Behaviour 5, so the marker clears without reopening the panel after a turn.
- AC8b: No edit action appears for a sandbox-backed workspace.
- AC-up: In a sandbox-backed workspace, including an empty one, the panel offers upload and each record offers delete; an uploaded file appears in the list and a deleted one disappears.
- AC3d: The card block for minion and assistant answers is rendered by the same component from the message's tokens; assistants are unchanged.
- AC15: An over-limit file shows a message with the limit; other files are processed.
- AC15b: A sync-limit refusal supplied by the backend shows a message naming the limit and the file.
- AC18: An old-runtime refusal shows the restart message, keeps the text and files in the prompt, and disables panel upload and delete with the same message; the lock is per conversation and clears on conversation change, session state change or a later successful upload.
- A workspace with no sandbox flags shows the same files, actions and order as today, with no upload, delete or pending elements.

## Decisions

- Unpublished API shapes are isolated in one adapter with a typed view model over spreading raw fields through components.
- The adapter outputs a workspace-level `WorkspaceView { sandboxBacked, files }` over per-record flags alone, so upload is reachable in an empty workspace.
- Capability derivation is a pure function separate from mapping over deriving it inside the mapper or components.
- The old-runtime lock lives in the workspace store, keyed by conversation id, over a flag in the prompt or popup.
- The list is refetched on open, own upload or delete and turn completion over loading only on open.
- Stale responses are dropped by comparing conversation id, workspace id and path over last-finished-wins.
- The minion's capability row stops disabling `fileAttachment` over adding a new non-AND opt-in key: attachments become a normal AND key again, and the per-kind table is the existing seam.
- Panel actions come from a source property (workspace-level `sandboxBacked` for upload and delete), never agent kind (D20).
- Upload and delete actions are shown only for sandbox-backed workspaces over adding them to all workspaces: assistant workspaces stay unchanged.
- The UI shows sync-limit refusals only through what the backend supplies (a refusal kind or record flag in the adapter carrying the limit and file name) over computing or guessing limits on the client.
- `ChatAiGeneratedFiles` is left untouched over adding a client-side folder filter: the filter is the backend's and a client filter would be a kind branch.

## Non-goals

- Link-click handling, link resolution, chip changes, plain-link rendering, dead-link handling (AC3, AC3a, AC3b, AC3c, AC3e, AC3f), pending EPMCDME-16458.
- Edit of workspace files in any form (NG8, D16).
- Linked folders and adding folders or files to the workspace during a run (separate ticket): no subfolders, link events or notices, and no marker for files outside the sandbox.
- Any change to `sandboxFileLink.ts`, `sharedFileGrants.ts`, `artifactLink.ts`, `Markdown*.tsx`.
- Browsing the whole sandbox directory (NG1); model choice per message (NG3).
- Backend, runtime, and sandbox sync logic (delivery, rename on collision, reconcile, symlink and size enforcement).
- Writing tests unless requested (repo rule).

## Open risks

- Backend and runtime shapes are unpublished: adapter field names, refusal codes and the upload and delete endpoints are assumptions to adjust.
- Exact refusal wording is not given in the ticket beyond the limits; texts need confirmation.
- Whether the minion's detail reports `fileAttachmentEnabled` is unverified (`ChatPage.tsx:80-118`); missing is treated as enabled.
- Card filtering relies on the backend putting only the right tokens in `generatedFileNames`.
- The panel has no upload or delete today (analysis: contradicts the ticket's "REST exists"): these are new UI.
