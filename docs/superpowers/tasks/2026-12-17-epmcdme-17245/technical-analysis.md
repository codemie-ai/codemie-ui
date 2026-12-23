# Technical Research

**Task**: share-dialog hosted-applications download sharing (EPMCDME-17245)
**Generated**: 2026-12-17
**Research path**: filesystem

---

## 1. Original Context

Source: `docs/superpowers/tasks/2026-12-17-epmcdme-17245/ticket.local.md` (full ticket, read in full). Verbatim essentials:

Story: As a person who can share a hosted app, I want to grant and change per-person download in the share dialog and to be reminded who can download when I make a version live, so that I know exactly who receives the original upload.

ACs:
- AC1: Share dialog of a hosted app: allowing download for someone shows a warning that the person receives the full original upload of the live version and of every future live version, including files the live site does not serve; grant saved only after confirm; cancel changes nothing.
- AC2: Someone already in the dialog (shared by name, or project member / marketplace viewer added by name): changing access (allow/stop download, or remove) applies at once; allowing download asks the same confirmation; each person shows view-only or view-and-download.
- AC3: App where anyone has download access: when anyone makes a version live from version list Activate or moderator Reinstate (or any other UI path), the window reminds that people with download access can download this version's full original upload and lists who they are; same window for everyone who can make a version live; no confirmation beyond activation; a path with no window today gets one.
- AC4: Person with download access + live version: More options menu shows Download, gets live version with original file name; no Download for other versions.
- AC5 (neg): No live version or suspended -> no Download.
- AC6 (neg): Person without download access, or who cannot share: no Download and no controls to change anyone's download access.
- AC7 (neg): Assistant sharing uses same component: exactly same capabilities as before (no per-person access choice, no download, no new options); look may change.
- AC8 (neg): Grant or download request fails: error message shown, dialog shows the real state, no partial file saved.

Decisions: D1 one shared component extended with opt-in per-person access options (hosted on, assistants off), no hosted-only dialog, design pass needed. D2 same reminder window for everyone who can make a version live; lists who has download access; UI only. D3 Download only in More options menu, live version only, from server flag. D4 Reinstate window sends no version choice today; AC3 covers paths as they are.
Out of scope: backend; download links; SDKs/CodeMie Code granting; download of non-live versions for non-managers.
Ticket context: share dialog is one component shared by hosted and assistant sharing; shared-people list also read-only on assistant sidebar and hosted overview/details; Activate and Reinstate both open a window today; Download item shown only to managers and only when server says live version can be downloaded, UI does not recompute.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: share an app with named people and show who has access**
- `src/components/sharing/SharePopup.tsx:74` - shared dialog. Props: `share(ids)`, `unshare(ids)`, `loadSharedWith`, `canGrant`, `texts`, `extra`, `notice`. Picker (MultiSelect) then one Save button calls `share(selectedIds)` (`:203`); Remove per row calls `unshare([id])` with optimistic removal and rollback on error (`:184-201`). No per-person access state, no confirmation, no change-access action. Errors: share failure shows `parsedError.message` or `texts.shareFailed` inline + toast; unshare failure toast + rollback.
- `src/components/sharing/SharedWithList.tsx:29` - two layouts: read-only (no `onRemove`) and editable popup layout (Remove button, "via link" badge for `grant_source==='link'`). Consumers: `SharePopup.tsx:288` (editable); `pages/applications/hosted/HostedApplicationOverview.tsx:136` (read-only); re-exported as `pages/assistants/.../sidebar_details/SidebarSharedWith.tsx:16` (read-only, assistant sidebar).
- `src/components/sharing/sharingClient.ts:50` - `createSharingClient(basePath)`: `GET {id}/shared-with` (unwrapped from `shared_with`), `GET {id}/sharable-users?q=`, `POST|DELETE {id}/share` body `{user_ids}`, all `skipErrorHandling`. `bindSharing` (`:98`) drops the current user from search and list. Consumers: `store/hostedApplications.ts:628` (`sharing: createSharingClient(appPath, {guard})`), assistants store (`assistantsStore.sharing`).
- `src/components/sharing/useSharedWith.ts:44` - read hook used by `HostedApplicationDetails.tsx:158` and `AssistantDetailsSidebarSections.tsx:117`.
- `src/types/entity/sharing.ts:16` - `SharedWithUser {id,name,email,picture?,grant_source?}`; no download field.
- `src/pages/applications/hosted/HostedSharePopup.tsx:43` - hosted wrapper: `bindSharing(hostedApplicationsStore.sharing, id, currentUserId)`, `canGrant = !suspensionRefuses(app,'share_on')`, wraps share/unshare to call `onChanged`, passes `ShareLinkSection` as `extra`. Copy at `:34` states grants are view-only ("People you add can open the active version. They can't edit it."). Opened from `useHostedCardActions.tsx:222` (`pending.kind==='share'`).
- `src/pages/assistants/components/ShareAssistantPopup/ShareAssistantPopup.tsx:50` - assistant wrapper of the same `SharePopup`; tests in `ShareAssistantPopup/__tests__/ShareAssistantPopup.test.tsx`.

**Purpose B: download of the original upload**
- `src/pages/applications/hosted/hostedAccess.ts:57` - `hostedActions(app)`; the Download item is pushed at `:64` inside `if (isManager(app))` (`:62`) when `app.can_download_live`. A grantee who is not a manager (`isManager = canEdit`, `:21`) therefore never gets the item even though the server sends the flag. Label is "Download live version". Header comment says it is the only module reading access flags. Consumers: `useHostedCardActions.tsx:147` (`menuItems`), tests `__tests__/hostedAccess.test.ts`.
- `useHostedCardActions.tsx:120` `download(app)` -> `store.downloadOriginal(app.id)`; errors go to `onError(hostedErrorMessage)`. Button shows "Downloading..." while `downloads[downloadKey(app.id)].loading` (`:151`).
- `store/hostedApplications.ts:719` `downloadOriginal(appId, versionId?)`: `GET v1/.../{id}[/versions/{vid}]/original`, saves blob only after the whole response with name from Content-Disposition (`hostedDownloadFileName`); error mapped by `downloadErrorMessage` (`:150`) using `DOWNLOAD_CODE_MESSAGES` (`:136`: DOWNLOADS_BUSY, STORAGE_UNAVAILABLE, CONTENT_UNAVAILABLE, ORIGINAL_MISSING, NO_LIVE_VERSION, VERSION_NOT_DOWNLOADABLE) plus status 503/404/401/429 fallbacks. Blob is saved only after success, so no partial file is saved on failure.
- `HostedVersionList.tsx:121` per-version Download (`hidden: !version.can_download`), via `useHostedApplicationDetails.ts:263` `download(version)`; manager-only page (version list).
- `types/entity/hostedApplication.ts:101` `can_download_live?` documented as "Managers only"; `:128` `HostedVersion.can_download?`. No `download_grantee`-style field in UI types.

**Purpose C: make a version live, and what the window says**
- Version list Activate: `HostedVersionList.tsx:194` -> `onAction(version,'activate')` -> `useHostedApplicationDetails.ts:235` `act` sets `confirmVersion` (`:240`) -> `HostedDetailsDialogs.tsx:56-76` generic `ConfirmationModal` "Activate this version?" with message "People with access will see this version. Anyone viewing the app now needs to reopen it." Confirm calls `store.versionAction(...)` (`store/hostedApplications.ts:777`, `POST {id}/activate` with `{version_id}` + If-Match etag).
- Moderator Reinstate: `hostedActions` `reinstate` -> `useHostedCardActions.tsx:140` `moderate` -> `HostedSecurityDialog.tsx:46` (reason textarea, hint "The application becomes available to visitors again.", COPY at `:32`) -> `store.security`. Suspend uses the same dialog. Backend `POST .../{action}` with Literal suspend|reinstate (`routers/hosted_applications.py:796`).
- Card next-step label "Activate version" (`HostedApplicationCard.tsx:60`) is a label for the manager's next step; found no other call to `versionAction`/`/activate` in `pages/applications/hosted` outside the version list (grep of `activate|versionAction` in Upload dialog, Viewer, Card shows only copy text).
- The list of people for a reminder: only `GET {id}/shared-with` exists (`sharing.loadSharedWith`), which the backend limits to sharing managers (see backend contract). UI `can_share` = `app.can_share` (`hostedAccess.ts:23`); activation is gated by `isManager`/version `can_activate`. Whether the two sets coincide is not stated in the UI code.

**Backend contract (reference repo `../codemie`, branch EPMCDME-17244_grant-hosted-apps-download-per-person, read only)**
- `rest_api/routers/hosted_applications.py:310` `GET /hosted-applications/{id}/shared-with` -> `{"shared_with":[{...person, "can_download": bool}]}` (`service/hosted_applications/catalog.py:954-957`: each listed person gets `can_download` = in `download_grants.allowed_ids`). Person fields are those of `named_grant_service.alist_shared_with` (id, name, email, picture, grant_source as the UI already consumes). Value is a boolean field `can_download`, not an enum.
- `POST /hosted-applications/{id}/share` body `{"user_ids": [str]}` (1..100, `extra="forbid"`: no permission-level field accepted, `models/hosted_application_requests.py:34`); grants view-only; returns the same `{shared_with:[...]}` list. `DELETE .../share` same body, returns same list (allowed while suspended).
- NEW `POST /hosted-applications/{id}/download-access` body `{"user_ids":[...]}` (`DownloadUsersRequest`, same shape/limits): allows download; a person without a grant is shared with first (one call does grant + flag); returns the updated `{shared_with}` list. NEW `DELETE .../download-access` same body: stops download, view access stays; allowed while suspended; people with no grant / already unflagged are skipped with no error. Link-source grants are excluded from the flag update (`download_grants.py:85`), so a "via link" person is not flipped by `set_flag`.
- Errors (HostedApplicationError, `details.code`): `CREATOR_ALREADY_HAS_ACCESS` (400) when a non-creator includes the creator in `user_ids` on share or allow_download; `APP_SUSPENDED` on allow while suspended (via `agrant`, `catalog.py:849`); `ACCESS_DENIED` (403) / 404 split from `_sharing_app` for non-sharing-managers (`catalog.py:809`). Share/unshare/download-access are mutation-guarded (`Depends(mutation)`).
- Per-app `can_download_live` (`service/hosted_applications/projections.py:83-97`): sent to managers always (live version's original is stored and servable), and to non-manager grantees only when they hold the flag and the app is not suspended; omitted otherwise. Not sent to others (so absent = false). Download endpoint `GET .../{id}/original` (live) accepts managers and flagged grantees; `GET .../versions/{vid}/original` stays manager-only (`downloads.py:134-145`: named-version requests never widen to a grantee). Refusal codes: `NO_LIVE_VERSION` (404), `VERSION_NOT_DOWNLOADABLE`, `CONTENT_UNAVAILABLE`/`STORAGE_UNAVAILABLE` (503), `DOWNLOADS_BUSY` (503 retry-after); a grantee without flag gets 404 (`download_granted_app`).
- Assistant/datasource permissions payloads exclude `can_download` (`routers/permission.py:40`); assistant `shared-with` (`routers/assistant/management.py:87`) returns `list[dict[str,str|None]]` with no download field.

### Decisions Already in the Code
- Single `SharePopup` with injected callbacks and slots (`extra`, `notice`, `texts`); hosted vs assistant differ only through wrapper props (`SharePopup.tsx:26-50`). Convention for hosted-specific behavior: in the wrapper `HostedSharePopup.tsx`.
- `hostedAccess.ts` is the single place reading server access flags (`:18`); capabilities come from server flags (`can_share`, `can_moderate`, `can_download_live`, `suspension_refuses`), UI does not recompute.
- Sharing client returns `void` for share/unshare (`sharingClient.ts:25-26`) while the hosted backend now returns the updated list from share/unshare/download-access; the UI discards the body. Popup instead reloads/updates local state itself.
- Confirmations use `ConfirmationModal` (`HostedDetailsDialogs.tsx:57`, `useHostedCardActions.tsx:196`, Reinstate uses its own reason dialog); hosted errors surface via `hostedErrorMessage`.
- Download errors are mapped by `details.code` in `store/hostedApplications.ts:136`; share errors only surface `parsedError.message` (`SharePopup.tsx:213`).
- Grant semantic copy: grants are view-only ("D9") `HostedSharePopup.tsx:33`.

### Task Statements Checked Against the Code
- "Share dialog = one component shared by hosted and assistant sharing; picker, list with Remove and via-link badge; no per-person access, no confirmation" - holds (`SharePopup.tsx`, `SharedWithList.tsx:64`).
- "Shared-people list also appears read-only on assistant sidebar and hosted overview/details" - holds (`SidebarSharedWith.tsx`, `HostedApplicationOverview.tsx:136`).
- "Activate and Reinstate both open a window today" - holds (`HostedDetailsDialogs.tsx:56`, `HostedSecurityDialog.tsx:46`); neither mentions download.
- "Download item shown only to managers and only when server says live version can be downloaded" - holds for the menu (`hostedAccess.ts:62-64`); the server flag now also reaches non-manager grantees (`projections.py:83`), which the manager-only branch keeps hidden. Keeps `hostedActions` manager gating in place (consumer: `useHostedCardActions.tsx:147`; tests `hostedAccess.test.ts`).
- "UI does not recompute" - holds (flag read only).
- D4 "Reinstate window sends no version choice" - holds (`store.security(app, action, reason, key)`; reason only).
- AC3 "any other UI path" - searched `activate|versionAction` across hosted pages; only version list calls `versionAction('activate')`; Reinstate does not itself activate a version in the UI. Unverified what the backend does on reinstate for live version beyond UI.
- AC2 "project member / marketplace viewer added by name": `sharable-users` is the same endpoint; backend share creates a by-name grant; whether such people already appear in shared-with before being added is not in UI (unverified in backend reading).
- AC4 "gets live version with original file name": `downloadOriginal(appId)` live path with Content-Disposition name - holds.
- AC8 "no partial file saved": `saveAs` after `response.blob()` - holds.
- Statement that the backend contract has "can_download_live flag for grantees": holds (`projections.py:83-85`), omitted for non-grantees.

### Consumers of Changed Contracts
- `SharedWithUser` (`types/entity/sharing.ts:16`): `SharedWithList.tsx`, `SharePopup.tsx:90`, `useSharedWith.ts:32,49`, `sharingClient.ts`, `HostedApplicationOverview.tsx:39`, `SidebarSharedWith.tsx`, `AssistantDetailsSidebarSections.tsx:117`, `HostedApplicationDetails.tsx:158`. Assistant payload will not carry `can_download`.
- `SharingClient` interface (`sharingClient.ts:22`): `store/hostedApplications.ts:290,628`, assistants store, tests `__tests__/sharingClient.test.ts`, `useSharedWith.test.ts`, `store/__tests__/assistants.test.ts`, `hostedApplications.integration.test.ts`.
- `SharePopupProps` (`SharePopup.tsx:26`): `HostedSharePopup.tsx`, `ShareAssistantPopup.tsx`, `components/sharing/__tests__/SharePopup.test.tsx`, `HostedSharePopup.test.tsx`, `ShareAssistantPopup.test.tsx`.
- `hostedActions` / `HostedActionKey` (`hostedAccess.ts:35,57`): `useHostedCardActions.tsx` (ICONS map `:61-68`, `select` switch `:128`), `HostedApplicationCard`, details header, `hostedAccess.test.ts`.
- `HostedApplication.can_download_live` (`hostedApplication.ts:101`): only `hostedAccess.ts:64` (+ tests/mocks).
- `store.downloadOriginal` (`:719`): `useHostedCardActions.tsx:122`, `useHostedApplicationDetails.ts:268`.
- Activate window (`HostedDetailsDialogs.tsx:56`, shared by activate and cancel through `confirmVersion`) and `HostedSecurityDialog` (shared by suspend and reinstate; tests `HostedSecurityDialog.test.tsx`, `HostedApplicationDetails.integration.test.tsx`, `version-selection-eligibility.integration.test.tsx`).

### Architecture and Layers Affected
Shared component (`components/sharing`), page components (`pages/applications/hosted`), access helper (`hostedAccess.ts`), Valtio store (`store/hostedApplications.ts`), entity types (`types/entity/sharing.ts`, `hostedApplication.ts`), assistants page wrappers (must stay unchanged in behavior).

### Integration Points
Backend endpoints listed above; `utils/api` wrapper (`skipErrorHandling`), `ConfirmationModal`, `Popup`, `toaster`, `hostedErrorMessage`.

### Patterns and Conventions
Props-injected callbacks and optional slots; Valtio store with `useSnapshot`; `skipErrorHandling` plus mapped messages; `ConfirmationModal` for guarded actions; copyright header on every file.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (AGENTS.md routes): components/component-patterns.md, patterns/state-management.md, patterns/modal-patterns.md, testing/testing-patterns.md. Not individually re-read here; AGENTS.md says tests only when explicitly requested.

### Architectural Decisions
Ticket decisions D1-D4 only; inline notes: `hostedAccess.ts:18`, `sharingClient.ts:18-20` (endpoints), `SharePopup.tsx:99-103` (load-id race guards).

### Derived Conventions
See Patterns above.

---

## 4. Testing Landscape

### Existing Coverage
`components/sharing/__tests__/` (SharePopup, ShareLinkSection, sharingClient, useSharedWith); `ShareAssistantPopup.test.tsx`; `hosted/__tests__/` HostedSharePopup, hostedAccess, HostedSecurityDialog, HostedApplicationDetails.integration, version-selection-eligibility.integration, HostedApplicationCard; `store/__tests__/hostedApplications.integration.test.ts`, `assistants.test.ts`.

### Testing Framework and Patterns
Vitest (`vite.config.ts` test.projects) with Testing Library; store and integration tests mock `api`.

### Coverage Gaps
No test touches download-access endpoints, the `can_download` field, a grantee (non-manager) menu, or download copy in the Activate/Reinstate windows (none exist yet).

---

## 5. Configuration and Environment

### Environment Variables
None found for this area.

### Configuration Files
None governing sharing; endpoints use `v1/hosted-applications` via `appPath`.

### Feature Flags and Deployment Concerns
None found for hosted download sharing in the UI (searched `can_download|download` in src config).

---

## 6. Risk Indicators

- Speculative: `hostedActions` Download is inside `isManager`; a non-manager grantee gets `can_download_live` from the server but the branch hides it (`hostedAccess.ts:62-64`). Consumers listed under Changed Contracts.
- Speculative: `SharingClient.share/unshare` return void while backend returns the updated list; `can_download` is only available on shared-with of hosted apps.
- Speculative: reminder list source is `shared-with`, limited server-side to sharing managers; activate/reinstate actors may include people without `can_share` (moderators, edit-only managers). Needs a decision on how the window gets the list for them.
- Mechanism kept in place: `HostedDetailsDialogs` Activate/Cancel shared modal and `HostedSecurityDialog` shared by suspend/reinstate; the window changes touch both actions' tests.
- `SharePopup` is shared with assistants (AC7); any new opt-in props change a component with three test suites.
- `CREATOR_ALREADY_HAS_ACCESS` and `APP_SUSPENDED` codes are not mapped in UI; share errors show only `parsedError.message`.
- Link-source people: backend skips the flag update for them (`download_grants.py:85`); how the dialog treats "via link" rows is not defined by the ticket.
- Design pass is required (D1); no guide for per-person access UI.

---

## 7. Summary for Complexity Assessment

The change sits in the shared sharing component (`SharePopup`, `SharedWithList`, `sharingClient`, `sharing.ts` type), the hosted wrapper `HostedSharePopup`, the hosted access helper and card menu, the version Activate window (`HostedDetailsDialogs`), the Reinstate window (`HostedSecurityDialog`) and the store. The backend is already complete: `shared-with` rows carry a boolean `can_download`, `POST|DELETE download-access {user_ids}` change it and return the updated list, and `can_download_live` reaches grantees. Roughly 10-14 source files and their tests.

Novelty is moderate: the dialog moves from a one-shot Save to per-row changes with a confirmation, a new opt-in prop surface must leave assistants identical, and the Download menu must work for non-manager grantees. The activation reminder needs the list of download-access people for actors who may not be allowed to read `shared-with`.

Test posture: good existing suites for sharing, hosted access and store; none for the new fields. Main risks are the shared-component regression for assistants, the manager-only gating of Download, and the reminder data source.

---

## 8. External References

Named by the task: `ticket.local.md` (resolved, read) and the sibling backend repo `C:\Users\VladyslavYedynak\projects\codemie-dev\codemie` branch EPMCDME-17244 (resolved, read as reference). Facts pinned are in Section 2 "Backend contract":
- `routers/hosted_applications.py:310-394` (shared-with, share, download-access routes), `:481-503` (`/original`).
- `models/hosted_application_requests.py:34-43` (request bodies).
- `service/hosted_applications/catalog.py:811-875, 954-957` (behaviors, response with `can_download`).
- `service/hosted_applications/projections.py:83-97` (`can_download_live` rules).
- `service/hosted_applications/download_grants.py` and `downloads.py:134-145` (flag rules, grantee limited to live original).
Not found in backend reading: an explicit list of error codes for download-access beyond those cited; unverified.
