# Hosted app page addresses (EPMCDME-18539) Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Commit per task using the repository's existing convention (ticket key required). Tests are written per task via the Test-first lines but the unit-test run and qa-gates are a separate stage the user pauses before; do not run the whole suite here.

**Goal:** The viewer address follows the in-app page, and the header back arrow returns to the CodeMie page the app was opened from.
**Architecture:** Container relay script forwards a sanitized `location` message; the viewer validates it with `isHostedPath` and rewrites the address with `history.replaceState(window.history.state, ...)` (never `navigate`, which remounts via `key={location.key}`). Origin is carried in `location.state.from`.
**Stack:** React, react-router, Vitest. Source: `HostedApplicationViewer.tsx`, `hostedApplicationFrame.ts`, `hostedApplicationWindows.ts`, `hostedRoutes.ts`.

**Assumption (unverified, outside this repo):** the `location` message payload shape is not defined here. Parse defensively: accept a string path in `data.path`, `data.location` or `data.url`; ignore anything that fails `isHostedPath`. Confirm against the backend content script when available.

## Acceptance criteria
- [ ] Moving inside the app rewrites the address to name that page, without reload and without adding a history entry (AC1, AC3).
- [ ] An address naming a page opens that page; Reload and Retry reopen the current page, not the mount-time one (AC2, AC6).
- [ ] Start page (`/`) gives the plain address with no page part (AC7); an unserved page falls back to start and the address becomes plain (AC9).
- [ ] No-access behaviour is identical for page and plain addresses (AC8, unchanged).
- [ ] Too-long or invalid paths are ignored; the app keeps working, address keeps last good page (AC10).
- [ ] After the first applied page change the address has no `?opener=` or `?version=`; the opener channel and version pin still work (AC11).
- [ ] Header back arrow goes straight to the recorded origin page, or the applications catalog when none; browser Back then returns to the app on the last page seen (AC4, AC5, AC5a).
- [ ] Share button and backend untouched.

negative-constraints: never push or navigate to update the address; keep `window.history.state` (incl. `idx`) intact; no backend changes; Share unchanged; relay script rebuilds fields, no raw payload passthrough. Tasks 1-3 honor each; no task violates them.

---

### Task 1: Relay `location` from the container script
**Files:** Modify `src/utils/hostedApplicationFrame.ts:69-92`, `src/utils/hostedApplicationMessages.ts:30` (fix the "not relayed" comment); Test `src/utils/__tests__/hostedApplicationFrame.test.ts:232-237`.
**Produces:** parent receives `{type: HOSTED_MESSAGE.location, path: string}` only.
Test-first: yes — replace the "location is not relayed" test with: a content message `{type: location, path: '/a?x=1'}` is posted to the UI origin as `{type, path}`; a non-string, `//x`, over 4096 chars, backslash or non-printable-ASCII path is not relayed; extra fields are dropped.
- [ ] Update the test, see it fail, then add `const location = JSON.stringify(HOSTED_MESSAGE.location)` and a branch in the template script (same nonce-CSP template style as `ready`/`open`): pick the first string among `data.path`, `data.location`, `data.url`, apply the same shape rule as `isHostedPath` inline (length <= `HOSTED_PATH_MAX` interpolated via `String(...)`, `^/(?!/)[\x21-\x7E]*$`, no `\`), then `parent.postMessage({type,path},toUi)`. Interpolate only `JSON.stringify`/numeric values. Follow `security-patterns.md` template rules.

### Task 2: Viewer rewrites the address and relaunches at the current page
**Files:** Modify `src/utils/hostedApplicationWindows.ts` (add `hostedViewerAddress(path: string | null): string`: current `window.location.pathname` plus `?path=<encoded>` only when path is non-null and not `'/'`; no `version`, no `opener`; encode like `hostedWindowAddress`, `+` -> `%20`); Modify `HostedApplicationViewer.tsx:172-209` (`handleMessage`, `startLaunch`); Test `__tests__/HostedApplicationViewer.test.tsx`, `src/utils/__tests__/hostedApplicationWindows.test.ts`.
**Consumes:** Task 1 message `{type: location, path}`.
Test-first: yes — viewer test: after a `location` message with `/docs/a`, `history.replaceState` is called with `window.history.state` (same object) and a URL ending `?path=%2Fdocs%2Fa`; `navigate` and `pushState` not called; `/` yields the plain address; invalid path leaves the address and `launchAt` alone; `?opener=` and `?version=` are absent after the first applied message; Reload (`setRetry`) and Retry call `issueLaunch` with the latest path; `INVALID_LAUNCH` fallback also replaces the address with the plain one. Helper test: `null`/`'/'` -> no `path`; special chars encoded; no opener/version.
- [ ] Add the `location` branch to `handleMessage` (after the existing source/origin checks): on `isHostedPath(event.data.path)` set `launchAt.current.path` to it (so Reload/Retry/`openCurrentVersion` reuse it) and call `window.history.replaceState(window.history.state, '', hostedViewerAddress(path))`. Keep `openerChannel` and `launchAt.publishedVersion` refs untouched (they are read once). In `startLaunch`'s `INVALID_LAUNCH` fallback (:200-209) also replace the address with `hostedViewerAddress(null)`. Update the :147-149 comment to say the address now follows the app via replaceState.

### Task 3: Record origin and make the back arrow go there
**Files:** Modify `src/pages/applications/hosted/hostedRoutes.ts` (add `hostedOriginState(from: string): { from: string }` and `hostedOriginOf(state: unknown): string | null`, which accepts only strings starting with `/` and not `//`, no backslash, per `security-patterns.md` redirect rules); Modify `HostedApplicationViewer.tsx:305-321` (`back()`, `openCurrentVersion`); Test viewer test file plus a `hostedRoutes` test.
**Produces:** `location.state.from` convention used by Task 4.
Test-first: yes — `back()` navigates to `location.state.from` when valid, else to `hostedRoutes.root` (no more `idx`/`navigate(-1)`); `//evil`, `https://x`, non-string `from` fall back to the catalog; in-app history is not stepped; `openCurrentVersion` carries `state` through its replace-navigate.
- [ ] Implement `hostedOriginOf` and use it in `back()` with `navigate(from ?? hostedRoutes.root)` (a push, so browser Back returns to the app entry that `replaceState` kept current, AC5a). Pass the incoming `location.state` in `openCurrentVersion`'s `navigate(..., {replace: true})`.

### Task 4: Pass origin from the entry points
**Files:** Modify `HostedApplicationCard.tsx:147`, `HostedApplicationOverview.tsx:86`, `useHostedCardActions.tsx:131`, `useHostedApplicationDetails.ts:232` (each: pass `{ state: hostedOriginState(<current pathname + search>) }` using the current `useLocation`); `HostedSharePage.tsx:62` and `router.tsx:591-593` (opened from a link: preserve incoming `location.state` only, i.e. no origin -> catalog); Test existing tests for each hook/component.
Test-first: yes — each entry point calls `navigate`/renders the link with `state: { from: <current page> }` (Overview via `Link`/anchor state, not only `useHref`, so state survives); share page and legacy redirect add no origin, and the redirect forwards existing state.
- [ ] Apply the change at each site, citing the lines above; use the shared helper from Task 3 and no new abstractions.
