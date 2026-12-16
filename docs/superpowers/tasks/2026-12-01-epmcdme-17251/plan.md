# Send workspace artifact to hosted applications (EPMCDME-17251) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Send to hosted applications" action to the chat workspace browser (HTML files, folders, workspace root) that creates a new hosted app or a new version and navigates to the app page.

**Architecture:** Derive a folder tree from the flat file list (pure helper). A new send dialog in `ChatHeader/` consumes an isolated, ASSUMED-contract API layer (one type module and store methods in `hostedApplications.ts`), so only that layer changes when backend EPMCDME-17250 lands. Reuses capabilities, `ProjectSelector`, `isManager`, `hostedRoutes.details`, `hostedErrorMessage`, and the `HostedUploadDialog` shell.

**Tech Stack:** React, TypeScript, Valtio, PrimeReact `Popup`, Tailwind, react-router.

**Spec:** requirements inline (see Acceptance criteria) plus `technical-analysis.md` in this directory.

Commit per task using the repository's existing convention (only when the user asks for git operations). No tests are planned: AGENTS.md allows tests only on explicit request.

## Acceptance criteria

- AC1: folders derived from paths and the root appear as entries; the action is on every `.html`/`.htm` file, folder and root, and on no other file type.
- AC2: HTML file + "New application" (name defaults to file name, description, project) creates the app and navigates to its page.
- AC3: folder/root send lists files to pack (count, paths relative to the folder) with checkboxes; files uploaded to the chat start unselected and are marked; only selected files are sent.
- AC4: "New version" lists only apps the user manages; confirm sends and navigates to the app page.
- AC5: project preselected only when the conversation's project is among the user's accessible projects; otherwise none; only accessible projects pickable.
- AC6: a single HTML file referencing sibling workspace files shows a warning and offers to send the folder instead.
- AC7: folders with no files are not shown; with every file deselected, confirm is disabled.
- AC8: action not offered when capabilities are not ready, hosted apps are off, or `create` is false.
- AC9: a refusal shows the server message in the dialog; nothing navigates.
- AC10: a failure after start says so in the dialog; a server-named created app is linked.
- AC11: double-click or retry reuses the same send key; the key resets only when the payload changes.

## Global Constraints

- Out of scope: rendering HTML in preview; activation/site root/entry choice in chat; server-side packing, limits, permission checks.
- Hosted calls use `skipErrorHandling: true` and map errors through `hostedErrorMessage`; no toast.
- Every new file carries the repo copyright header; use `cn`, `?react` icon imports, and `data-testid` as in the popup.
- Must not call `loadApplications` for the version picker (it mutates catalog `items`/`filters`).

## Review Focus

- Empty workspace or root with zero files: root entry offers nothing to send.
- File path with no folder (root-level file) and nested paths with the same folder prefix as a file name.
- HTML referencing absolute URLs (`https:`, `//`, `data:`, `#`) must not trigger the AC6 warning.
- Capabilities status `idle`/`loading`/`failed` when the popup opens: action hidden, no crash.
- Conversation project not in user's projects, or `project` null: no preselection.
- Retry after network error with an unchanged payload reuses the key; edited name/selection gets a new key.

---

### Task 1: ASSUMED-contract API and type layer

**Files:**
- Create: `src/types/entity/hostedSend.ts`
- Modify: `src/store/hostedApplications.ts` (add methods next to `createApplication`, ~line 450; mirror the `idempotent(key)` use at line 127)
- Modify: `src/types/entity/agentWorkspace.ts` (add `uploaded?: boolean` to `AgentWorkspaceFile`)

**Interfaces:**
- Produces (in `hostedSend.ts`, whole module commented `ASSUMED CONTRACT - EPMCDME-17250 not landed; adjust only this module and the store methods below`):
  - `HostedSendRequest = { mode: 'new_app' | 'new_version'; paths: string[]; name?: string; description?: string; project?: string; app_id?: string }`
  - `HostedSendResult = { app_id: string }`
  - `HostedSendFailure = { message: string; createdAppId?: string }`
  - `toHostedSendFailure(error: unknown): HostedSendFailure` — message via `hostedErrorMessage`; `createdAppId` read from the error's parsed details when present (assumed field `app_id`).
- Produces (store): `sendWorkspaceArtifact(conversationId: string, body: HostedSendRequest, key: string): Promise<HostedSendResult>` — POST assumed `v1/workspaces/conversations/{conversationId}/send-to-hosted-applications` with `Idempotency-Key: key`, `skipErrorHandling: true`, guarded like sibling methods (`authenticationEpoch`, capabilities `create` check as in `uploadArtifact`).
- Produces (store): `listManagedApplications(): Promise<HostedApplication[]>` — separate GET `v1/hosted-applications` that returns the page filtered by `hostedAccess.isManager`, writing nothing to `items`/`filters`.

- [ ] **Step 1:** Create the type module and the two store methods with the signatures above; extend `AgentWorkspaceFile` with the assumed `uploaded?: boolean` (comment: field name assumed).
- [ ] **Step 2:** Run `npx tsc --noEmit`; expect no new errors.

Test-first: no — project rule: tests only on explicit request

### Task 2: Workspace tree helpers

**Files:**
- Create: `src/pages/chat/components/ChatHeader/workspaceTree.ts`
- Modify: `src/pages/chat/components/ChatHeader/workspacePreview.ts` only if `getPathExtension` needs reuse (import it, do not copy).

**Interfaces:**
- Consumes: `AgentWorkspaceFile`, `getPathExtension`.
- Produces:
  - `type SendTarget = { kind: 'file' | 'folder' | 'root'; path: string; files: AgentWorkspaceFile[] }`
  - `isHtmlPath(path: string): boolean` (`.html`/`.htm`, case-insensitive)
  - `buildFolders(files: AgentWorkspaceFile[]): string[]` — unique folder paths derived from file paths (only folders that contain at least one listed file, so emptied folders never appear; AC7)
  - `filesUnder(files, folder: string): AgentWorkspaceFile[]` — `folder === ''` is the root
  - `relativePath(path: string, folder: string): string`
  - `findSiblingReferences(html: string, htmlPath: string, files: AgentWorkspaceFile[]): string[]` — workspace files in the same folder tree referenced by relative `src`/`href`/`url()`; ignores absolute, protocol-relative, `data:`, `#`, `mailto:` URLs.

- [ ] **Step 1:** Implement the helpers above as pure functions.
- [ ] **Step 2:** Run `npx tsc --noEmit`; expect no new errors.

Test-first: no — project rule: tests only on explicit request

### Task 3: Folder entries and gated actions in the popup

**Files:**
- Modify: `src/pages/chat/components/ChatHeader/AgentWorkspaceBrowserPopup.tsx` (flat list at ~lines 265-287; header "Download all")
- Modify: `src/pages/chat/components/ChatHeader/__tests__/AgentWorkspaceBrowserPopup.test.tsx` only to keep existing mocks type-valid if they break (no new tests).

**Interfaces:**
- Consumes: Task 2 helpers; `hostedApplicationsStore.capabilities`, `capabilitiesStatus`, `ensureCapabilities`.
- Produces: `canSend = capabilitiesStatus === 'ready' && capabilities?.create` (use the exact status literal from `hostedApplications.ts:347`); popup state `sendTarget: SendTarget | null` that mounts Task 4's `<HostedSendDialog target conversationId onClose />`.

- [ ] **Step 1:** Group the left list by folder (folder rows with their files), add a workspace-root entry as its own row, and call `ensureCapabilities()` on open.
- [ ] **Step 2:** When `canSend`, add a "Send to hosted applications" button (with `aria-label`, `data-testid="send-to-hosted-<path>"`) on each HTML/HTM file row, each folder row and the root row; none on other types. Do not make nested buttons inside the existing row button (sibling elements).
- [ ] **Step 3:** Run `npx tsc --noEmit` and `npx eslint` on the file; expect no new errors.

Test-first: no — project rule: tests only on explicit request

### Task 4: HostedSendDialog

**Files:**
- Create: `src/pages/chat/components/ChatHeader/HostedSendDialog.tsx` (shell modeled on `src/pages/applications/hosted/HostedUploadDialog.tsx`: `Popup`, `dismissableMask={false}`, busy state, `role="alert"` error paragraph, Cancel/confirm footer)

**Interfaces:**
- Consumes: Task 1 `sendWorkspaceArtifact`, `listManagedApplications`, `toHostedSendFailure`; Task 2 helpers; `ProjectSelector` with `selectDefault={false}`; `hostedRoutes.details`; `useNavigate`; `chatsStore.currentChat.project`; `userStore.user.projects`.
- Props: `{ target: SendTarget; conversationId: string; onClose(): void }`.

- [ ] **Step 1:** Mode choice "New application" / "New version". New application: name (default file name without extension; folder/root default to folder name or chat title), description, project via `ProjectSelector`; initial project = `currentChat.project` only if it is in `user.projects`, else empty (confirm the name-vs-id match with `ProjectSelector`'s option value and keep the comparison in one helper).
- [ ] **Step 2:** New version: load `listManagedApplications()` on selecting the mode; single select of apps; confirm disabled until one is chosen.
- [ ] **Step 3:** Folder/root targets: checklist of `target.files` showing count and `relativePath`; files with `uploaded` are marked ("uploaded to chat") and start unchecked; confirm disabled when nothing is selected. File target: paths = `[target.path]`; read the preview text if already loaded via the store (else skip) and run `findSiblingReferences`; when non-empty, show a warning listing them with a "Send the folder instead" button that swaps `target` to the parent folder.
- [ ] **Step 4:** Send key: keep `useRef<{ key: string; body: string }>` as in `HostedApplicationForm.tsx:90,143`; reuse the key while the serialized `HostedSendRequest` is unchanged, regenerate when it changes. Guard double-submit with the busy flag.
- [ ] **Step 5:** On success `navigate(hostedRoutes.details(result.app_id))` and close. On failure show `failure.message` in the alert; when `createdAppId` exists, add "The application was created" with a link to `hostedRoutes.details(createdAppId)`; refusals never navigate. Keep the dialog open and the key stable for retry.
- [ ] **Step 6:** Run `npx tsc --noEmit` and `npx eslint src/pages/chat/components/ChatHeader`; then verify manually against a mocked endpoint if the backend has not landed.

Test-first: no — project rule: tests only on explicit request

---

Self-review notes: negative-constraints pass — no HTML rendering added (Task 3/4 only read text already loaded); no activation/entry choice (navigation only); no client-side packing or limit checks beyond disabling empty selection; `loadApplications` not used (Task 1 separate fetch); no test files, no commits. Backend-contract assumptions are confined to Task 1 (plus the `uploaded` flag read in Task 4).
