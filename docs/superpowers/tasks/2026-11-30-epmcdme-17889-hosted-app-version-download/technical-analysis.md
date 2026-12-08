# Technical Research

**Task**: hosted-applications versions download
**Generated**: 2026-11-30
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17889 (UI part of EPMCDME-17228): let owners/managers of a hosted app download the original file (HTML or ZIP) of a version that passed validation, so they can modify it and upload as a new version. The Jira body is unavailable (Jira MCP failed); requirements come from backend MR 5010 (EPMCDME-17888): new manager-only routes `GET /v1/hosted-applications/{app_id}/original` (live version) and `GET /v1/hosted-applications/{app_id}/versions/{version_id}/original` (named version); version responses gain a `can_download` boolean (UI must rely on it, ineligible versions return 404 with no reason code); responses are attachment downloads with Content-Disposition filename; errors: 403 feature disabled, 404 not found/ineligible, 503 DOWNLOADS_BUSY (retry later), 503 CONTENT_UNAVAILABLE (swept original); managers may download from a suspended app. Task: add download UI in the hosted app UI (version list/history and live version) shown only when can_download is true, plus API client/types/store wiring and error toasts.
Repo: codemie-ui (React/TS, Valtio). Check .ai-run/guides for conventions on how other file downloads (blob/anchor) are done.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: a manager gets a file saved from a hosted version.
- None found for hosted apps. Searched `download|saveAs|createObjectURL` in `src/pages/applications/hosted` and `src/store/hostedApplications.ts`: no hits. `can_download`, `DOWNLOADS_BUSY`, `CONTENT_UNAVAILABLE` have 0 hits in `src`.
- Generic download helper: `API.downloadFileStream(url, type?, fileName?, onSuccessHeaders?)` at `src/utils/api.ts:367-429`. It does a plain `fetch` GET with `authHeaders()` (plus `credentials: include` for local auth). It does not go through `makeRequest`. On `!response.ok` it reads the JSON body, calls `handleError(body)` (toast via `formatErrorMessage`, `api.ts:573`) and returns `false`. It does not expose the HTTP status or `parsedError`. On success it builds a Blob with the response Content-Type, takes the filename from Content-Disposition (`parseContentDispositionFilename` and `sanitizeFileName`, `api.ts:55/79`) when no `fileName` is given, then calls `file-saver` `saveAs`. It returns a boolean and catches thrown errors, which it toasts.
- Callers of `downloadFileStream`: `src/store/files.ts:129,148`, `dataSources.ts:791`, `chats.ts:754,800`, `workflowExecutions.ts:799`, `agentWorkspace.ts:215,242`. All are store methods; the component only calls the store. Tests: `src/utils/__tests__/api.downloadFileStream.test.ts` and `api.test.ts:270+`. `src/setupTests.tsx:164` globally mocks `file-saver`.
- Other blob-and-anchor downloads exist but are ad hoc: `src/store/workflows.ts:456`, `files.ts:139`, `pages/skills/utils/skillUtils.ts:21`, `ExportAssistantPopup.tsx:84`, `CodeBlock/fileExtensions.ts:146`.
- `.ai-run/guides` has no download convention (the only "download" hit is a license-checker note). The convention is derived from the code: store method, then `api.downloadFileStream`.

Purpose B: the version list shows per-version actions.
- `src/pages/applications/hosted/HostedVersionList.tsx:67-203`, rendered only when `manager` (`HostedApplicationDetails.tsx:162-179`). Each version `<article>` has a button row (lines 150-196):
  - Resume/Check file, Retry, Preview (`version.can_preview`), Activate, and a `NavigationMore` overflow menu built at lines 106-121 (Validation details, Cancel version).
  - Live is `app.active_version_id === version.id` (line 101).
  - Callbacks come in as props (`onAction`, `onResume`, `onReport`, `onPreview`, `onUpload`), wired in `HostedApplicationDetails.tsx:163-178`.
- Handlers and state live in `useHostedApplicationDetails.ts`. `act()` (lines 231-256) sets `busy`, clears `error`, calls `store.versionAction`, and on a catch sets `error` via `hostedErrorMessage` and reloads. The page shows `error` in an inline `role="alert"` banner with Retry (`HostedApplicationDetails.tsx:140-150`), not a toast.
- Live version: there is no separate live-version panel. The live version is the `versions` item flagged "Active" in the list. `HostedApplicationOverview.tsx:52-90` only shows labels (`versionLabel`) for active and selected versions.

Purpose C: access gating.
- `hostedAccess.ts` is "the only module that reads the access fields" (line 18). `isManager = canEdit(app)` (line 21) and `suspensionRefuses(app, action)` (line 29). `SuspensionRefused` (`types/entity/hostedApplication.ts:29`) is `activate|move|publish|share_on`, and download is not among them. The task says managers may download from a suspended app.
- `hostedActions()` (`hostedAccess.ts:56`) feeds the card, header and viewer menus through `useHostedCardActions.tsx`. It has no per-version actions.

Other touched code:
- `src/types/entity/hostedApplication.ts:117-162` `HostedVersion` has `can_preview` and `can_activate` but no `can_download`.
- `src/store/hostedApplications.ts`: interface at lines 168-283 and impl at 296-667. Version routes are built as `appPath(appId) + '/versions/' + versionId` (e.g. `getVersion` line 592, which checks `HOSTED_UUID`). `appPath` validates the UUID and the auth epoch (line 132).

### Decisions Already in the Code
- Hosted store convention: every call passes `skipErrorHandling: true` and the caller shows `hostedErrorMessage(error)` inline (`store/hostedApplications.ts:93-112`). The message comes from `HostedUserError`, a network hint, or the server's `parsedError.message` (at most 500 chars); anything else becomes a generic message. No hosted call toasts.
- `downloadFileStream` does the opposite: it toasts via `handleError` and swallows the error as `false`, so a hosted download through it gives toast behaviour and loses the status code and `parsedError`.
- Auth-epoch guard: hosted responses are dropped after a user change (`requireCurrentAuthentication`, `inCurrentAuthentication`, `store/hostedApplications.ts:71-87`). `downloadFileStream` has no such guard.
- Per-version permission flags come from the server (`can_preview`, `can_activate`), and the UI gates on them (`HostedVersionList.tsx:171,182`). This matches the `can_download` requirement.
- Version list buttons use `Button size="small" variant="secondary" disabled={busy}` with a 4x4 SVG icon. Secondary actions go in the `NavigationMore` items with a `hidden` flag.
- Hosted tests pin API paths in `src/utils/__tests__/api.hostedApplications.integration.test.ts`.

### Task Statements Checked Against the Code
- "Show only when can_download is true": `can_download` is absent from the types and the code, so the field is new. Unverified; the backend MR 5010 is outside this repo.
- "403 / 404 / 503 DOWNLOADS_BUSY / 503 CONTENT_UNAVAILABLE": the 503 codes appear nowhere in `src`. Unverified (backend MR). `parsedError` is produced by `parseErrorBody` (`api.ts:549`); whether it exposes the error code is unverified (`ErrorBody`, `api.ts:122`, not read in full).
- "Error toasts": contradicted in part. The hosted area reports errors inline, not as toasts (see Decisions). The only toasting path is `handleError`, used by `downloadFileStream`.
- "Content-Disposition filename": holds. `downloadFileStream` already parses and sanitizes it (`api.ts:416-419`).
- "Managers may download from a suspended app": consistent. `suspensionRefuses` has no download action, and `HostedVersionList` already gates activation separately.
- "Live version download": the route exists, but the UI has no live-version surface apart from the list item flagged live. Whether the live route or the named route is used from the UI is not decided by the code.

### Consumers of Changed Contracts
- `HostedVersion` (adding a field): used by `HostedVersionList.tsx`, `HostedApplicationOverview.tsx:24`, `useHostedApplicationDetails.ts`, `store/hostedApplications.ts`, `store/utils/hostedApplicationUpload.ts`, and test fixtures in `pages/applications/hosted/__tests__/*` and `src/types/entity/__tests__/hostedApplication.test.ts`. A required field would break fixtures typed as `HostedVersion`. Not checked per file.
- `HostedVersionList` Props: only one caller, `HostedApplicationDetails.tsx:163`; component tests were not located (`HostedApplicationDetails.integration.test.tsx` and `version-*.integration.test.tsx` render it).
- `HostedApplicationsStore` interface: its implementation is the single `proxy` object. Mocks of the store in tests may need the new method.
- `downloadFileStream` is shared by 6 stores (see Existing Implementations). Changing its signature or error behaviour affects all of them. Adding a new method is not a change to the contract.

### Architecture and Layers Affected
Types (`types/entity/hostedApplication.ts`), store (`store/hostedApplications.ts`), the API client (`utils/api.ts`, only if the status or code has to be surfaced), page hook (`useHostedApplicationDetails.ts`), and components (`HostedVersionList.tsx`, `HostedApplicationDetails.tsx`).

### Integration Points
- Backend routes `v1/hosted-applications/{id}/original` and `/versions/{vid}/original`, which are new.
- `file-saver` (already a dependency, imported in `api.ts:16`).
- `toaster` (used in `api.ts`).
- The feature flag `isHostedApplicationsEnabled` (`utils/featureFlags.ts`) governs hosted access.

### Patterns and Conventions
- Valtio store methods on one `proxy`.
- Props-drilled callbacks from the details page into presentational lists.
- Server flags drive visibility.
- Licence headers on every file.
- `@/` aliases.
- Per-file integration tests in `pages/applications/hosted/__tests__`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (`architecture`, `components`, `development/api-integration.md`, `patterns/state-management.md`, `testing`). I did not read these in depth. A grep for "download" found no file-download guidance. `docs/` holds `codemie`, `stories`, `superpowers`, `tasks`, which I did not search.

### Architectural Decisions
None found for downloads. The `hostedAccess.ts` header comment (line 18) records the single-module access rule.

### Derived Conventions
Downloads go through a store method that calls `api.downloadFileStream`. Hosted calls use `skipErrorHandling` and `hostedErrorMessage`.

---

## 4. Testing Landscape

### Existing Coverage
- `utils/__tests__/api.downloadFileStream.test.ts` and `api.test.ts` cover the download helper.
- `utils/__tests__/api.hostedApplications.integration.test.ts` covers the hosted API.
- `store/__tests__/hostedApplications.integration.test.ts` covers the store.
- `pages/applications/hosted/__tests__/HostedApplicationDetails.integration.test.tsx`, `version-pagination-refresh.integration.test.tsx` and `version-selection-eligibility.integration.test.tsx` cover the version list and the details page.
- `types/entity/__tests__/hostedApplication.test.ts` covers the types.

### Testing Framework and Patterns
Vitest with jsdom. `setupTests.tsx` mocks `file-saver` (`saveAs: vi.fn()`) and `URL.createObjectURL`. Per `AGENTS.md`, tests are written only when the user explicitly asks.

### Coverage Gaps
No test covers any hosted download, since none exists. There is no test of a 503 or `parsedError` code for hosted calls through `downloadFileStream`.

---

## 5. Configuration and Environment

### Environment Variables
None found specific to this area.

### Configuration Files
`src/constants/featureFlags.ts` and `src/utils/featureFlags.ts` hold the hosted-applications flag.

### Feature Flags and Deployment Concerns
`features:hostedApplications` gates the whole area (`store/hostedApplications.ts:348`). A 403 "feature disabled" from the backend maps to this flag. `nginx.conf` is "ask first" per `AGENTS.md`; no hosted path is proxied specially (not checked).

---

## 6. Risk Indicators

- Error handling mismatch: `downloadFileStream` toasts and returns `false` without the status or `parsedError`, so distinguishing DOWNLOADS_BUSY from CONTENT_UNAVAILABLE needs a different path. The hosted convention is inline messages via `hostedErrorMessage`, while the task asks for toasts (see "Task Statements").
- `downloadFileStream` is shared by six stores; changing its behaviour has a wide blast radius.
- The auth-epoch guard is not applied by `downloadFileStream`. Speculative: a download that completes after a user switch could still save a file.
- Backend contract is unverified in this repo (`can_download`, the 503 codes, how the code reaches `parsedError`). It rests on the MR description only.
- Making `can_download` required on `HostedVersion` may break typed test fixtures.
- Live-version download: no dedicated surface, so the live and named routes overlap on the list item flagged live.
- `busy` is shared across all version actions, so a long download blocks the other actions if it uses `busy`.

---

## 7. Summary for Complexity Assessment

The change touches the types, the Valtio store, optionally `utils/api.ts`, the details hook, and two components (`HostedVersionList`, `HostedApplicationDetails`). That is roughly 5-7 source files plus fixtures and tests. It is a small, additive UI feature that follows existing patterns: server flags (`can_preview`, `can_activate`) gate buttons, and store methods wrap `api` calls.

Novelty is low. A download helper exists (`downloadFileStream`, with Content-Disposition parsing and `file-saver`), but its error path toasts without the status or code and bypasses the hosted `skipErrorHandling` and auth-epoch conventions. The main design question is how to surface distinct 503 and 404 messages, which the code does not settle.

Test posture: the hosted area is well covered by integration tests, and the download helper has unit tests. Nothing covers a hosted download. The backend contract (field name, error codes) is unverified from this repo, and the Jira body was unavailable.

---

## 8. External References

None named by the task as a file path. Backend MR 5010 (EPMCDME-17888) is cited as a requirements source, but it is not in reach here (no local checkout or URL given). Its contract is carried only through `task_context`, and it is unverified.
