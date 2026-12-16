# Technical Research

**Task**: workspace chat artifact hosted-applications send (EPMCDME-17251)
**Generated**: 2026-12-01
**Research path**: filesystem

---

## 1. Original Context

## EPMCDME-17251: Send a chat workspace artifact to hosted applications: CodeMie UI

**Context**
- The workspace browser opens from the chat header. It shows a flat file list with preview, Expand and Download; HTML is previewed as source.
- The hosted-apps pages already have an upload dialog, a new-application form (name, description, project), an app list, and an app page that shows scan and validation progress, site root and entry choice, and activation. Limits and whether the account can create apps come from hosted-apps capabilities.
- After `chat-artifact-send-backend`, the server can send a workspace file or a selected set of folder files into hosted apps, and workspace files say whether the user uploaded them to the chat.

**Story**
As a CodeMie user who had an assistant build an HTML page or a static site in a chat, I want a "Send to hosted applications" action in the workspace browser, so that I can publish the file or folder as a new app or a new version in a few clicks.

**Background**: This child delivers the user-facing part of the parent story. It calls the send from `chat-artifact-send-backend` and hands the user over to the app's page.

**Decisions**: D1: Parent decisions D1-D15 apply; this child owns D3, D5, D8, D12, D14 and D15 on the UI side.
**Constraints**: Depends on `chat-artifact-send-backend`; lands with or after it. Consumes from `codemie`: the send operation and its refusals, and the "uploaded to the chat" flag on workspace files.
**Out of Scope**: NG1 rendering HTML in workspace preview; NG2 activation or site root/entry choice in the chat (stay on app page); NG3 server-side packing, limits, permission checks.

**Acceptance Criteria**
1. AC1: User whose account can create hosted apps opens the workspace browser -> sees folders made from the files' paths and the workspace root as an entry of its own. "Send to hosted applications" is offered on every .html/.htm file, every folder and the workspace root; other file types do not offer it.
2. AC2: Send an HTML file, pick "New application", enter name (defaulting to file name), description, project, confirm -> app created and user taken to its page.
3. AC3: Send a folder or workspace root (either target): dialog first lists files to be packed (count and paths relative to the folder) with a checkbox each; files the user uploaded to the chat are marked and start unselected. Confirming sends exactly the selected files.
4. AC4: "New version": app list shows only apps the user manages; confirming sends a new version and navigates to the app's page.
5. AC5: New-application form: if the conversation's assistant belongs to a project the user has access to, that project is preselected; otherwise none; only accessible projects can be picked.
6. AC6: Single HTML file referring to other workspace files next to it (styles, scripts, images): dialog warns those files will not be included and offers to send the folder instead.
7. AC7: Folder whose files were all deleted is not shown; if every file is deselected, confirm is disabled.
8. AC8: User cannot create hosted apps (capabilities say so, or hosted apps off) -> action not offered.
9. AC9: Send refused (limit, quota, 4 unfinished uploads, 500 apps, no permission) -> dialog shows the server's message naming the reason; nothing navigates.
10. AC10: Send fails after it started -> dialog says so; if server names an app that was created, dialog links to it.
11. AC11: Double-click confirm or retry after network error -> same send key used, so only one app or version results.

(Orchestrator note: the Jira attachments belong to an unrelated categories story and were ignored. Backend EPMCDME-17250 is implemented in parallel; its API contract is not in this repo.)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose: browse workspace files in chat (where the action goes)**
- `src/pages/chat/components/ChatHeader/ChatHeaderBrowseFilesButton.tsx` mounts `AgentWorkspaceBrowserPopup` with `conversationId = chatsStore.currentChat.id`; `handleHide` calls `agentWorkspaceStore.reset()`. Only consumer of the popup besides tests.
- `.../ChatHeader/AgentWorkspaceBrowserPopup.tsx`: PrimeReact-based `Popup`, left panel is a FLAT list of `files.map` buttons showing the full `file.path` (no folders, no tree, no workspace-root entry); right panel has preview, Expand, Download. Buttons call `agentWorkspaceStore.selectFile(path)`. Header has "Download all". No per-row actions today.
- `.../ChatHeader/workspacePreview.ts`: `getPreviewKind`, `getPathExtension`, `canPreviewAsImage`, `formatFileSize`. HTML is previewed as source via the text kind (no render).
- `src/store/agentWorkspace.ts` (valtio proxy): `openForConversation` (GET `v1/workspaces/conversations/{id}`, falls back to POST `v1/workspaces` on 400/404), `listFiles` (GET `v1/workspaces/{id}/files?recursive=true`), `selectFile`, `downloadSelectedFile`, `downloadAllFiles`, `reset`. Errors use `getErrorMessage` (`parsedError.message`) plus `toaster.error`.
- `src/types/entity/agentWorkspace.ts`: `AgentWorkspaceFile {path, mime_type, checksum, size, version, update_date}`. No "uploaded to the chat" field exists today; the field name and shape are unknown (backend dependency).

**Purpose: know whether the account can create hosted apps (AC1, AC8)**
- `hostedApplicationsStore.capabilities` / `capabilitiesStatus` / `ensureCapabilities(reload?)` in `src/store/hostedApplications.ts:347`. With `isHostedApplicationsEnabled()` false it synthesizes `{create:false, view:false}` (`HOSTED_CAPABILITIES_OFF`). `HostedCapabilities {create, view, disabled_reason, limits{html_bytes, zip_bytes}}`.
- Consumers: `useInitialDataFetch.tsx:73` (app-level call), `ApplicationsPage`, `HostedApplicationsPage.tsx:47` (`canCreate`), `NewHostedApplicationPage.tsx:38`, `store.uploadArtifact` (`!capabilities?.create` throws `HostedUserError`). The chat popup does not read capabilities today.

**Purpose: create an application and idempotency (AC2, AC11)**
- `store.createApplication(body{name, description, project, shared?, categories?}, key = crypto.randomUUID())` POST `v1/hosted-applications` with `Idempotency-Key` header via `idempotent(key)` and `skipErrorHandling:true`.
- Precedent for stable key per payload: `HostedApplicationForm.tsx:90,143` keeps `createRequest = useRef<{key, body}>`; the key is reused while the JSON body is unchanged, new key when edited. Tests: `HostedApplicationForm.integration.test.tsx:137,163` (same key on retry, different on edited payload); `hostedApplications.integration.test.ts:85,318`.
- Upload keys: `hostedApplicationUpload.ts` `uploadHostedArtifact` uses `beginKey`/`completeKey = crypto.randomUUID()` (lines ~281-282); `hostedProtocolHeaders` whitelist allows only `if-match`, `idempotency-key`, `x-upload-generation` (line 63).

**Purpose: pick an app for "New version" (AC4)**
- `store.loadApplications` (GET `v1/hosted-applications`, params from `filters`; scope `mine` default; cursor paging 24) fills `store.items`. `hostedAccess.isManager(app)` = `canEdit(app)` is the repo's "user manages" predicate; `hostedActions` offers "Upload new version" only when `isManager`. No dedicated app-picker component exists; `HostedUploadDialog` takes an already chosen `application`.
- Whether `scope: 'mine'` equals "apps the user manages" is unverified (project-shared apps may appear with other scopes; manager flag per item is `ABILITY_KEY` / `canEdit`).

**Purpose: choose a project (AC5)**
- `src/components/ProjectSelector/ProjectSelector.tsx` (used by `HostedApplicationForm` with `selectDefault={!application}`): options come from `userStore.getProjects` -> `user.projects` (only accessible projects; `adminOnly` filter via `applicationsAdmin`). `selectDefault` auto-selects the first project when value is empty, so "otherwise none" requires `selectDefault={false}` and the form schema must allow empty (`formSchema.ts` `applicationMetadataSchema`, context `creating`).
- Conversation project: `Conversation.project?: string | null` and `projectId?: string` (`src/types/entity/conversation.ts:248-249`, "Project of the assistant the chat was started with"); read in `ChatConfigLlmSelector.tsx:70` (`project={currentChat.project}`) and `ChatPage.tsx:135` (`projectId`). Whether `project` equals the project NAME the hosted API wants (vs. id in `projectId`) is not confirmed; accessibility check against `userStore.user.projects` is not done anywhere for this value.

**Purpose: navigate to the app page (AC2, AC4, AC10)**
- `hostedRoutes.details(id)` = `${APPS_ROOT}/${id}` in `src/pages/applications/hosted/hostedRoutes.ts`; `NewHostedApplicationPage.tsx:58` does `navigate(hostedRoutes.details(app.id), {replace:true})`. Route id `HOSTED_APPLICATION` in `src/router.tsx:592`.

**Purpose: show server-refusal messages (AC9, AC10)**
- `hostedErrorMessage(error)` (`hostedApplications.ts:93`): returns server `parsedError.message` (or field messages) when <=500 chars and not "Unknown error", network hint for fetch TypeError, else generic. `HostedUploadDialog.tsx` shows it in a `role="alert"` paragraph. Where a refusal carries a created-app id, the parsed error shape is unknown.

**Other touched code**
- `src/pages/applications/hosted/HostedUploadDialog.tsx`: closest dialog precedent (Popup, `dismissableMask={false}`, busy state, `useUnsavedChanges`, error paragraph, footer Cancel/confirm).
- `src/pages/applications/hosted/useHostedCardActions.tsx:205`, `HostedDetailsDialogs.tsx:37` mount the upload dialog.
- Chat tests: `ChatHeader.test.tsx`, `ChatHeaderBrowseFilesButton.test.tsx`.

### Decisions Already in the Code
- Hosted API errors are always called with `skipErrorHandling:true` and mapped through `hostedErrorMessage` (no global toast). Workspace store, by contrast, toasts and sets `error`.
- Hosted store functions guard against user switch (`authenticationEpoch`); a dialog living in the chat would call store methods through this guard.
- Idempotency key lives in the component (`useRef`) tied to a serialized payload, not in the store; store methods accept an optional `key` param defaulting to a fresh UUID.
- Workspace file list is fetched once, flat, recursive; folders are not a backend concept in the UI (derive from paths). The store has no concept of deleted files; "folder whose files were all deleted" must follow from the list the server returns (unverified whether deleted files still appear in the list; the new backend says nothing in this repo).
- Hosted UI shows "Send/Upload" only if `capabilities.create`; the chat header currently never loads capabilities itself (relies on app-level `useInitialDataFetch`).

### Task Statements Checked Against the Code
- "Shows a flat file list with preview, Expand and Download; HTML is previewed as source": holds (`AgentWorkspaceBrowserPopup.tsx:265-287`; no HTML render).
- "Hosted-apps pages already have an upload dialog, new-application form, app list, app page": holds (`HostedUploadDialog`, `HostedApplicationForm`, `HostedApplicationsPage`, `HostedApplicationDetails`). The form is a full page, not a dialog; it also takes optional artifact upload, so it is not directly reusable inside a popup (it builds on `PageLayout`, `useUnsavedChanges`).
- "Limits and capabilities come from hosted-apps capabilities": holds; capabilities carry `create`, `view`, `limits.html_bytes/zip_bytes` only; no file-count limit, no app-count/quota fields (AC9 refusals come from the server).
- "Workspace files say whether the user uploaded them to the chat": unverified (nothing in `AgentWorkspaceFile`; backend EPMCDME-17250 not in repo).
- "The send operation and its refusals" from `codemie`: unverified (endpoint, request body, response, idempotency header name, refusal error shape and created-app id on partial failure are all unknown).
- "Same send key" (AC11): consistent with the existing `Idempotency-Key` convention; header name for the new endpoint unverified; `hostedProtocolHeaders` whitelist would pass `Idempotency-Key`.
- "Project preselected from conversation's assistant" (AC5): `currentChat.project` exists but its identity (name vs id) and relation to user's projects unverified.

### Consumers of Changed Contracts
- `AgentWorkspaceFile` type (`src/types/entity/agentWorkspace.ts`): used by `agentWorkspaceStore`, `AgentWorkspaceBrowserPopup`, `agentWorkspace.test.ts`, popup tests. Adding a field is non-breaking at runtime.
- `agentWorkspaceStore` shape: popup test mocks `@/store/agentWorkspace` and `valtio` wholesale (`AgentWorkspaceBrowserPopup.test.tsx:41,47`), so new store fields/props used by the popup need updating in those mocks.
- `ProjectSelector` / `applicationMetadataSchema` / `HostedApplicationForm`: if reused or changed for the empty-project case, `HostedApplicationForm.integration.test.tsx` and `hosted-form-pages.integration.test.tsx` consume them.
- `hostedApplicationsStore`: any new send method is additive; `reset()` should clear any new state.

### Architecture and Layers Affected
Chat UI (ChatHeader popup), valtio stores (`agentWorkspace`, `hostedApplications`), API util (`@/utils/api`), hosted pages (`hostedAccess`, `hostedRoutes`), shared components (`Popup`, `ProjectSelector`, `Select`, `Input`, `Textarea`), router navigation.

### Integration Points
- Chat module -> hosted module is a NEW dependency direction (today hosted does not import chat and chat does not import hosted).
- External: backend send endpoint (not yet in repo), `v1/hosted-applications`, `v1/workspaces/*`.
- `useNavigate` from `react-router` (as in `NewHostedApplicationPage`).

### Patterns and Conventions
- Valtio `proxy` stores with `useSnapshot` in components; Popup-based dialogs; `data-testid` attributes in workspace popup; copyright header on every file; `cn` util for classes; icons via `?react` svg imports.
- Guides: `.ai-run/guides/` per AGENTS.md (components, state, forms, modals, testing).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists per AGENTS.md (state-management, modal-patterns, form-patterns, component-patterns, testing-patterns, api-integration); not re-read in detail for this survey. Prior task docs for the same area: `docs/superpowers/tasks/2026-10-30-epmcdme-16460-workspace-preview/` and `2026-10-20-workspace-download-all-files/` (spec/plan/analysis), plus `docs/superpowers/reviews/2026-11-07-epmcdme-15659-hosted-apps-ui/`.

### Architectural Decisions
No ADR found for chat-to-hosted. Hosted store comments record the auth-epoch and `skipErrorHandling` conventions.

### Derived Conventions
Idempotency key per serialized payload in a ref; messages through `hostedErrorMessage`; manager check via `hostedAccess.isManager`; capability gate via `capabilities.create`.

---

## 4. Testing Landscape

### Existing Coverage
- `ChatHeader/__tests__/AgentWorkspaceBrowserPopup.test.tsx` (mocks valtio, store, Popup, Spinner), `workspacePreview.test.ts`, `ChatHeaderBrowseFilesButton.test.tsx`, `ChatHeader.test.tsx`.
- `src/store/__tests__/agentWorkspace.test.ts`.
- Hosted: `HostedUploadDialog.test.tsx`, `HostedApplicationForm.integration.test.tsx` (idempotency-key assertions), `hostedApplications.integration.test.ts`, `hostedAccess.test.ts`, `hosted-form-pages.integration.test.tsx`, `reviewRegressionSetup.tsx` (shared setup).

### Testing Framework and Patterns
Vitest (`vite.config.ts` `test.projects`) with Testing Library; unit tests mock stores; integration tests spy on `api.post` and inspect `Headers` for `Idempotency-Key`. Tests only to be written when explicitly requested (AGENTS.md).

### Coverage Gaps
No tests for folder grouping, capability gating inside the chat popup, or any send flow (none exists).

---

## 5. Configuration and Environment

### Environment Variables
None specific found. Feature gate is `isHostedApplicationsEnabled()` in `@/utils/featureFlags` (customer config `features:hostedApplications`).

### Configuration Files
`config.js` / `window._env_` hold the feature flag source (not re-read).

### Feature Flags and Deployment Concerns
Hosted apps flag off -> capabilities synthesized with `create:false`, which satisfies AC8 if the popup reads that store. No deployment changes observed.

---

## 6. Risk Indicators

- Backend contract absent (EPMCDME-17250 parallel): send endpoint path, request body (file path vs folder + selected list), response (app id, version id), idempotency header name, refusal error shape, created-app id on partial failure (AC10), and the "uploaded to chat" field name are all unknown. Speculative: the UI will have to assume these and may need rework when the real contract lands; generated types (`src/types/generated/*`) may be the place they appear.
- Flat file list to folder tree (AC1, AC3, AC7) is new UI structure in a popup with a mocked-wholesale test; Speculative: the popup test mocks need broad updates.
- New chat-to-hosted import direction; hosted capabilities are loaded at app level but `capabilitiesStatus` may be `idle/loading/failed` when the popup opens (AC8 must treat not-ready as "not offered" or trigger `ensureCapabilities`).
- Existing `HostedApplicationForm` is a page with `PageLayout` and optional artifact upload; a dialog form for name/description/project would be a second implementation of the same fields (and of `applicationMetadataSchema` rules, e.g. project required) - existing mechanism for the same purpose stays in place (see Existing Implementations).
- `ProjectSelector` auto-selects the first project by default; AC5 "otherwise none" differs (`selectDefault`) and the `project` value from `currentChat` may be a name vs id mismatch.
- "Apps the user manages" list: `loadApplications` is paged (24) and shared with the catalog page's `items`/`filters`; reusing it from the chat would mutate catalog state. `isManager` is the per-item check.
- AC6 (detecting references to sibling files in an HTML file) has no existing parser; the content is only available for text previews via `selectFile`, and size limits unknown.
- AC11: key must persist across retry in the dialog and reset only when the payload (selection, name, target) changes; following the `createRequest` ref precedent.
- Popup `dismissableMask` and double-submit handling must follow `HostedUploadDialog`.

---

## 7. Summary for Complexity Assessment

The change sits mainly in the chat header popup (`AgentWorkspaceBrowserPopup.tsx`, `agentWorkspace.ts`, `agentWorkspace.ts` type) and reaches into the hosted module (`hostedApplications.ts` store, `hostedAccess`, `hostedRoutes`, `ProjectSelector`, form schema). Layers touched: chat UI components, two valtio stores, API/type layer, router navigation. The existing popup is a flat list; folder grouping, a new send dialog (target choice, new app form, app picker, file checklist, warnings, error/link states) and a capability gate are all new UI. Many building blocks exist (capabilities, createApplication with idempotency key, project selector, manager check, details route, error mapper, upload dialog as shell precedent).

Technical novelty is moderate: no existing folder tree, no app picker, no HTML reference scanning, and a new chat-to-hosted dependency. The largest uncertainty is the unseen backend contract (endpoint, refusal and partial-failure shapes, uploaded-flag name). Test posture: the chat popup has unit tests with heavy mocks, the hosted area has solid integration tests with idempotency-key assertions to copy; no tests cover any part of the new flow.

Key risk factors: contract assumptions, popup test-mock churn, duplication of the new-app form fields in a dialog, project preselection semantics, and capabilities readiness inside the chat.

---

## 8. External References

None named by the task. The parent story (`chat-artifact-send-backend`, EPMCDME-17250) and its decisions D1-D15 are not in this repository and could not be read; the backend API contract is therefore an unresolved assumption (see Section 6).
