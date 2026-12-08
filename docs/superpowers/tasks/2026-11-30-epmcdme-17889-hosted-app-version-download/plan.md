# Hosted-app version download Implementation Plan

**Goal:** Managers can download a version's original file from the app More options menu (live version) and from each version's menu.

**Architecture:** A hosted-specific store method fetches via `api.get` (`skipErrorHandling`), turns failures into inline hosted messages, and saves with `file-saver` only after the whole body arrived. `downloadFileStream` is untouched. Visibility: app menu from `isManager` + `has_active_version`; version menu from server `can_download`. Errors use the existing inline banners (`onError` / `setError`).

Commit per task using the repository's existing convention. No tests (not requested, AGENTS.md).

---

### Task 1: Type and store method

**Test-first: no — tests not requested (AGENTS.md)**

- `src/types/entity/hostedApplication.ts:117-162`: add `can_download?: boolean` to `HostedVersion` (optional, beside `can_preview`, so typed fixtures keep compiling).
- `src/store/hostedApplications.ts`: add `downloadOriginal(appId: string, versionId?: string): Promise<void>` to the interface (~line 250) and the proxy (next to `getVersion`, line 592). Path is `appPath(appId) + '/original'` or `appPath(appId) + '/versions/' + versionId + '/original'` (validate `versionId` with `HOSTED_UUID` as `getVersion` does). Call `api.get(path, { skipErrorHandling: true })`, read `await response.blob()`, call `requireCurrentAuthentication` (drop the file after a user switch), then `saveAs(blob, sanitizeFileName(parseContentDispositionFilename(response.headers.get('content-disposition'))) ?? 'download')` (import both helpers from `@/utils/api`, `saveAs` from `file-saver`). Nothing is saved on any failure.
- In the same file add a small `downloadErrorMessage(error)` used in a catch that rethrows `HostedUserError`: for a rejected `Response` with status 503, `JSON.stringify(parsedError)` containing `CONTENT_UNAVAILABLE` gives "The original file is no longer available."; containing `DOWNLOADS_BUSY` (or any other 503) gives "Downloads are busy right now. Try again in a moment."; 404 gives "This version cannot be downloaded."; 403 gives "Hosted applications are not available."; anything else rethrows unchanged for `hostedErrorMessage`. Assumption: the 503 code is reachable only via `parsedError` text since `ErrorBody` has no code field; fall back to the generic 503 text otherwise.

### Task 2: App menu Download (card, header, viewer)

**Test-first: no — tests not requested (AGENTS.md)**

- `src/pages/applications/hosted/hostedAccess.ts:35-83`: add `'download'` to `HostedActionKey`; in `hostedActions` inside the `isManager(app)` block push `{ key: 'download', label: 'Download' }` only when `canOpen(app)` (no live version means no entry). No suspension rule: the server decides.
- `src/pages/applications/hosted/useHostedCardActions.tsx:52-65,113-127`: add `download: <DownloadSvg />` (`@/assets/icons/download.svg?react`) to `ICONS`; in `select` add `case 'download'` that calls `store.downloadOriginal(app.id)` and on a catch calls `onError(hostedErrorMessage(cause))` when `isCurrent()`. It must not use the shared `busy` flag or the dialog `pending` state, so no dialog opens. All three surfaces get it because they build menus from `hostedActions` and already pass `onError`.

### Task 3: Version menu Download

**Test-first: no — tests not requested (AGENTS.md)**

- `src/pages/applications/hosted/HostedVersionList.tsx:27-37,106-121`: add `onDownload(version: HostedVersion): void` to Props and a menu item `{ title: 'Download', hidden: !version.can_download, onClick: () => onDownload(version) }` (not disabled by `busy`). It shows for any version the server marks downloadable, including the live one; no client state rule.
- `src/pages/applications/hosted/useHostedApplicationDetails.ts:231-257`: add `download(version)` that clears `error`, awaits `store.downloadOriginal(application.id, version.id)`, and on a catch sets `error` via `hostedErrorMessage` when `isCurrent()`. Do not touch `busy`. Return it from the hook (~line 257).
- `src/pages/applications/hosted/HostedApplicationDetails.tsx:163-178`: pass `onDownload={download}` to `HostedVersionList`.

---

## Negative-constraint pass

- Non-goals (backend endpoint, reader download, SDK/CLI): no task touches them.
- "UI repeats no version rule": Task 3 gates only on `can_download`.
- "App menu live version only": Task 2 calls the live route with no version id.
- "Do not change shared downloadFileStream": no task edits `api.ts`.
- "Do not block other version actions": neither download path sets `busy`.
- "No partial file": the file is saved only after the full blob is read.
- "No tests, no git tasks": honored.
