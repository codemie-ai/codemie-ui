# Technical Research

**Task**: hosted-app viewer iframe history address
**Generated**: 2026-12-14
**Research path**: filesystem

---

## 1. Original Context

Ticket EPMCDME-18539 "Hosted app page addresses"

Context: A hosted application opens in the CodeMie viewer. Today the browser address stays the same while the person moves between pages inside the app. The viewer can already open an app on a given page when the address names one, and falls back to the start page when the app does not serve that page. Every hosted app already reports each page change to CodeMie (incl. client-side routing in SPAs); the viewer does not listen yet. The app's own-tab mode (outside the viewer) already updates its address the same way — a pattern to follow. Moves inside the app already add entries to the tab's browser history (app runs in its own frame), so browser Back already steps through the app's pages; the viewer must only update the address in place (replace, never push), or Back would take two presses. The viewer header has a back arrow that today does one browser Back step; nothing records which CodeMie page the app was opened from, so the arrow must change. Share button unchanged.

Story: As a person using a hosted app in CodeMie, I want the browser address to follow the page I am on inside the app so I can copy it and send a colleague straight to that page, and use Back/Forward.

Acceptance Criteria:
AC1: moving to another page inside the app -> browser address names that page, app does not reload, keeps place.
AC2: copied viewer address opens the app on that same page for a colleague with access.
AC3: after several in-app pages, one Back press shows previous in-app page and address matches; Forward goes to next.
AC4: on the first page seen this visit, Back leaves the app for the CodeMie page they came from.
AC5: header back arrow returns to the CodeMie page the app was opened from (opened straight from a link -> applications catalog); in-app pages skipped.
AC5a: after using header back arrow, browser Back opens the app again on the last page seen in it.
AC6: reload of the tab or viewer's Reload reopens the current page, not start page.
AC7: on start page the address names no page (plain app address).
AC8: page address of an app with no access -> same no-access result as plain address, nothing from the page shown.
AC9: page address naming a page app no longer serves -> app opens start page and address changes to start page.
AC10: page whose address is too long or has chars the viewer cannot carry -> app keeps working, address keeps last page it could name.
AC11: viewer opened as a window by another window of the same app: once address follows the app, copied address has no ?opener= link and no version pin, so it works on its own and survives republish.
Out of scope: Share button change; separate copy-link button; access rules; backend changes / how apps report page changes.
Decisions: D4 reload reopens current page; D5 start page = plain address; D6 unpublished preview behaves the same; D7 drop opener link from address; D8 drop version pin with opener; D9 viewer remembers the CodeMie page it was opened from, arrow goes there (link -> applications catalog), browser Back after returns to app on last page.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: the viewer learns of in-app page changes.
- `src/utils/hostedApplicationMessages.ts:19-32` — `HOSTED_MESSAGE` kinds; `location: 'codemie-hosted-location'` is defined, comment "Sent by the content, not relayed or read by the UI yet". Payload fields not defined anywhere in this repo.
- `src/utils/hostedApplicationFrame.ts:76-92` — trusted container script (inlined in the srcDoc) relays only `ready`, `unavailable`, `closeSelf` (type only), `close` (channel) and `open` (rebuilt fields) to `parent.postMessage(..., uiOrigin)`. `location` is not relayed.
- `src/utils/__tests__/hostedApplicationFrame.test.ts:232-237` — asserts `HOSTED_MESSAGE.location` is NOT relayed.
- `src/pages/applications/hosted/HostedApplicationViewer.tsx:172-198` — `handleMessage`: checks `current()`, `event.source === iframe.current.contentWindow`, `event.origin === window.location.origin`; handles open/close/closeSelf/ready/unavailable. No `location` branch.

Purpose B: the address names a page and the viewer launches there.
- `HostedApplicationViewer.tsx:391-405` — route wrapper reads `?path=`, `?version=`, `?opener=`; renders `ApplicationView` with `key={location.key + ':' + hostedAuthenticationGeneration()}` (a router navigation remounts and relaunches).
- `HostedApplicationViewer.tsx:150-153` — `launchAt` ref, read once per mount: `path` (via `isHostedPath`) and `publishedVersion` (`?version=` only when `!versionId` and UUID). Retry/Reload reuse it (effect deps `[id, versionId, retry]`, line 275; Reload is `setRetry` at line 329).
- `HostedApplicationViewer.tsx:200-209` — `startLaunch`: on `INVALID_LAUNCH` error code with a path, relaunches once at root, setting `launchAt.current.path = null`. The address is not touched when this happens.
- `src/utils/hostedApplicationWindows.ts:75-86` — `isHostedPath`: `<=4096` chars (`HOSTED_PATH_MAX`), starts with `/`, not `//`, printable ASCII 0x21-0x7E only, no backslash. Includes query and fragment. Only shape; serving decided by backend.
- `hostedApplicationWindows.ts:29-31` — params `path`, `version`, `opener`. `:123-136` `hostedWindowAddress` builds `origin + routerBase() + route + ?version=&path=&opener=` (`+` replaced with `%20`); `routerBase()` from `VITE_SUFFIX` (`:112-117`).
- `src/store/hostedApplications.ts:316-333, 721-733` — `issueLaunch(appId, versionId, signal, at)` posts `{purpose: owner_preview|published_view, version_id, path}` to `<app>/launch`. `HostedLaunchAt {path?, publishedVersion?}`.
- Consumers of `?path=`/`?version=`/`?opener=`: `HostedApplicationViewer.tsx:307` (`openCurrentVersion` keeps path, drops opener, `navigate(..., {replace:true})`), `hostedWindowAddress` (opener-created windows), tests in `__tests__/HostedApplicationViewer.test.tsx` (e.g. :203 "leaves the address as it is", :268 "reads ?path= once", :287-321 opener, :325-369 version).
- Opener: `HostedApplicationViewer.tsx:156` `openerChannel` ref (read once, `isHostedChannel`); passed to `createHostedFrame(launch, origin, opener)` at :245 and carried in the content frame's name (`-opener-<channel>`, `hostedApplicationFrame.ts:61-64`; `HOSTED_FRAME_NAME` regex `hostedApplicationLaunch.ts:72`). `createHostedWindowOpener(id, route, pinnedVersion)` at :240-244 uses `hostedRoutes.preview/view` and `launch.versionId` as the pin (null for preview).

Purpose C: the header back arrow returns to the CodeMie page the app was opened from.
- `HostedApplicationViewer.tsx:311-314` — `back()`: if `window.history.state.idx` truthy `navigate(-1)` else `navigate(hostedRoutes.root)`. Passed as `onBack` with `showBack` (:320-321).
- `src/components/Layouts/Layout/PageLayout.tsx:64-70` — calls `onBack`, else `window.history.back()`.
- Every entry into the viewer, none passes `location.state`: `HostedApplicationCard.tsx:147` (`navigate(view)`), `HostedApplicationOverview.tsx:86` (`useHref(view)` link), `useHostedCardActions.tsx:131` (`navigate(view)`), `useHostedApplicationDetails.ts:232` (view or preview), `HostedSharePage.tsx:62` (`navigate(view, {replace:true})`), `router.tsx:591-593` (legacy launch route redirect to view), `HostedApplicationViewer.tsx:309`. Routes: `router.tsx:586-598` (`HOSTED_APPLICATION_VIEW`, `HOSTED_APPLICATION_PREVIEW`, both `HostedApplicationViewer`).
- `HostedApplicationDetails.tsx:178` — same idx/`navigate(-1)` back pattern (not a viewer).
- `hostedRoutes.root` = `APPS_ROOT` (`hostedRoutes.ts:19`) is the catalog.

Other touched code: `HostedViewerActions.tsx` (Share, Reload via `onReload`, overflow menu; Share unchanged), `useHostedFeatureRedirect`, `hostedAccess.ts`.

### Decisions Already in the Code

- Convention, recorded: `HostedApplicationViewer.tsx:147-149` comment — router navigation remounts the viewer and launches again, so a later change that lets the address follow the app "must use history.replaceState, never navigate".
- Convention for direct URL rewrite: `src/utils/filters.ts:118` and `src/pages/analytics/components/usage-attribution/hooks/useSettingsOverrides.ts:250` call `window.history.replaceState(window.history.state, '', url)` (preserving router state/`idx`). Review notes in `docs/superpowers/tasks/2026-09-15-epmcdme-15020-.../code-review-final.json` record that this does not update react-router's `useLocation`/`useSearchParams`.
- Convention for "where did I come from": `NewHostedApplicationPage.tsx:36,49` reads `location.state.from`; `EditHostedApplicationPage.tsx:91-93` reads `location.state.from === 'details'`, else replace-navigates to a fixed page. Alternative used by the viewer today: `history.state.idx` heuristic (`:312`). No recorded reason for the viewer choice.
- Path/launch design: start path and published-version pin are read once per mount (`launchAt`, `openerChannel`) so Retry/Reload/relaunch reuse the initial values — recorded in comments at :147-149, :154-155. Today Reload therefore relaunches at the initial `launchAt.path`, not any later page.
- Backend alone decides which pages are served (:200 comment); UI validates shape only (`isHostedPath` comment :75-79).
- Content messages cross two hops (content -> container script -> viewer); the container validates and rebuilds each relayed message, no unknown kind is passed on (`hostedApplicationFrame.ts:75`). Backend content scripts send the same kinds, "change both sides together" (`hostedApplicationMessages.ts:16-18`).
- Content origin is separate from CodeMie's; the frame is `srcDoc` + sandbox `allow-scripts allow-same-origin allow-popups` (`HostedApplicationViewer.tsx:344-353`), so the content's own history entries live in the tab's joint session history (as the ticket states).

### Task Statements Checked Against the Code

- "The viewer can already open an app on a given page when the address names one" — holds (`launchAt`, `isHostedPath`, `issueLaunch` path).
- "falls back to the start page when the app does not serve that page" — holds for launch refusal with code `INVALID_LAUNCH` (`:205-208`); the address is left unchanged in that case (test :237-265 area; not changing address is current behaviour).
- "Every hosted app already reports each page change... the viewer does not listen yet" — viewer-side "does not listen" holds (`hostedApplicationMessages.ts:30`, no branch at :172-198). That the container does not relay it is also in the code (`hostedApplicationFrame.ts:76-92`, test :232). Message shape and that apps send it: unverified (backend content scripts are outside this repo; nothing in reach defines the payload fields — a recorded sample or backend script would settle it).
- "The app's own-tab mode already updates its address the same way — a pattern to follow" — unverified; no own-tab launch page remains in this repo (`router.tsx:591` "The standalone launch page is gone; hosted apps open only inside CodeMie"); this contradicts an own-tab pattern living in the UI repo, so it must be a backend content script.
- "The viewer header has a back arrow that today does one browser Back step" — holds with nuance: `navigate(-1)` if `history.state.idx`, else go to catalog root (`:311-314`).
- "nothing records which CodeMie page the app was opened from" — holds (no entry point passes `location.state`).
- "viewer must only update the address in place (replace, never push)" — keeps in place the `:147-149` rule and the key-based remount (`:397`): a router `navigate` of any kind relaunches.
- "Reload ... reopens the current page" (AC6/D4) — contradicted for Reload today: Reload re-runs the effect with the mount-time `launchAt` (`:150, :275, :329`). Browser reload re-reads the address, so it follows whatever the address names.
- "drop opener link / version pin from the address" (D7/D8) — keeps in place: `openerChannel`/`launchAt.publishedVersion` are read once from the address and feed the frame name and launch; `pinReplaced` (:101) and `pinNotFound` (:105) logic use the pin; `createHostedWindowOpener` uses `launch.versionId` as the pin for new windows (:243), independent of the address.
- "Share button unchanged" — `HostedViewerActions.tsx:35-40`, `onShare` -> `actions.select('share', app)`; shares through `useHostedCardActions`, not from the address. Holds.
- AC8 "no access -> same result as plain address": holds today for a path address; `canOpen`/404/403 produce the same "not available" copy (`:87-97, :254-264`) and the path is only sent in the launch after `getApplication` succeeds (:221-237).

### Consumers of Changed Contracts

- `?path=` / `?version=` / `?opener=` viewer address: read by the wrapper (:391-405), written by `hostedWindowAddress` (`hostedApplicationWindows.ts:123`), `openCurrentVersion` (:305-310). Tests assert address left as is (`HostedApplicationViewer.test.tsx:203`, `:268`, `:353`).
- `HOSTED_MESSAGE.location` and the container relay script: `hostedApplicationMessages.ts:31`, `hostedApplicationFrame.ts:76-92`, `hostedApplicationFrame.test.ts:232-237` (asserts not relayed).
- Viewer back (`back()`/`onBack`): `HostedApplicationViewer.tsx:311-321` only; `PageLayout.tsx:64-70` default is `window.history.back()`.
- Viewer route entry points listed under Purpose C (seven call sites) — none supply origin state.
- `launchAt` ref: read by `startLaunch` (:203-207), `pinReplaced` (:231), `pinNotFound` (:262), `openCurrentVersion` (:307).
- `location.key` remount key (:397): any router navigation, including `replace`, remounts the viewer.

### Architecture and Layers Affected

- Page component `HostedApplicationViewer.tsx` (message handler, launch state, back, remount key).
- Utils: `hostedApplicationMessages.ts`, `hostedApplicationFrame.ts` (container relay script), `hostedApplicationWindows.ts` (path rules, address building).
- Store: `hostedApplications.ts` `issueLaunch` (path only).
- Routing: `router.tsx` viewer/preview routes; `PageLayout` back button.
- Entry points: card, overview link, card actions, details actions, share page, legacy redirect.

### Integration Points

- Content (other origin) -> trusted container (srcDoc iframe) -> viewer via `postMessage` with origin and source checks.
- Backend `POST <app>/launch` with `path`; backend content scripts (outside repo) send the message kinds.
- react-router `useLocation`/`navigate`; browser `window.history` (state has `idx` from react-router).

### Patterns and Conventions

- Message kinds as constants in `hostedApplicationMessages.ts`; container rebuilds fields; viewer validates with guards in `hostedApplicationWindows.ts` (`isOpenRequest`, `isHostedPath`).
- Read-once refs for address-derived launch inputs.
- `location.state.from` for origin tracking in sibling hosted pages.
- Direct `history.replaceState(window.history.state, '', url)` for in-place address edits elsewhere.
- Licence header on source files; `@/` alias imports.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` is referenced from AGENTS.md (architecture, routing-patterns, state-management, security-patterns, testing-patterns). No hosted-app-specific guide found (Glob `.ai-run/guides/**/*hosted*` empty). Not read in full in this run; `security-patterns.md` is the relevant one for redirects and cross-window messages.

### Architectural Decisions
Inline comments only: `HostedApplicationViewer.tsx:147-149, 154-155, 200, 303-304`; `hostedApplicationMessages.ts:16-18, 30`; `router.tsx:591`. No ADR found.

### Derived Conventions
As listed under Patterns and Conventions.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/applications/hosted/__tests__/HostedApplicationViewer.test.tsx` — viewer with a mocked boundary (`boundary.search`, mocked `useLocation` returning key `'k'`, `createHostedFrame` mock): path launch, root fallback, read-once, opener, version pin, `openCurrentVersion`.
- `src/pages/applications/hosted/__tests__/embedded-viewer.integration.test.tsx` — viewer integration (not read in detail).
- `src/utils/__tests__/hostedApplicationFrame.test.ts` — container relay script, including the not-relayed `location` kind.
- Window helpers tests under `src/utils/__tests__/` (not read).

### Testing Framework and Patterns
Vitest with jsdom (`vite.config.ts` `test.projects`), Testing Library; module-boundary mocks via a shared `boundary` object. Real jsdom URL use with `window.history.replaceState` appears in `filters.test.ts` and `useUsersManagementFilters.test.ts`.

### Coverage Gaps
No test for back-arrow behaviour found in the grep of the viewer test (matches were for path/opener only). No test covers the viewer reacting to a `location` message (none exists). Rules of AGENTS.md: tests only when the user asks.

---

## 5. Configuration and Environment

### Environment Variables
`VITE_SUFFIX` (router base path), used by `routerBase()` in `hostedApplicationWindows.ts:113`.

### Configuration Files
`router.tsx` (viewer routes); `src/constants/routes.ts` route ids; `src/utils/featureFlags.ts`/`constants/featureFlags.ts` reference hosted apps (`useHostedFeatureRedirect`, `hostedApplicationsOff`).

### Feature Flags and Deployment Concerns
Custom/hosted applications feature flag redirects the viewer (`HostedApplicationViewer.tsx:219-220`). No new env vars found relevant. nginx serves prebuilt `dist/` (AGENTS.md); changing `nginx.conf` requires asking first.

---

## 6. Risk Indicators

- Three-hop message path: the `location` kind is deliberately not relayed by the container script (`hostedApplicationFrame.ts:76-92`, asserted by test :232), and its payload shape is not defined in this repo. See Existing Implementations A.
- Speculative: the container script is a template string with `String(HOSTED_CHANNEL)` interpolation; any extension there is inside CSP-nonce-protected code and has its own sanitization rules (`security-patterns.md`).
- Router remount: any `navigate` (incl. replace) remounts and relaunches the viewer (`:397`); the code's own comment prescribes `history.replaceState`. A direct `replaceState` does not update `useLocation`, so `location.search` in the wrapper and in the tests' mocked `boundary.search` diverge from the real address.
- `history.state.idx` is react-router's counter; Speculative: in-place `replaceState` must keep `window.history.state` intact or the existing `idx`-based back check changes.
- Back arrow: no entry point supplies origin state (seven call sites); the legacy redirect (`router.tsx:593`) and `HostedSharePage.tsx:62` replace entries. See Purpose C.
- Reload uses mount-time `launchAt` (contradicts AC6 for Reload); Retry and the "Open the current version" flow also use it.
- `openerChannel` and `publishedVersion` are read once from the address and used by launch, `pinReplaced`, frame name and window opener; dropping them from the address (D7/D8) coexists with these read-once refs.
- Untestable repository-side: own-tab pattern, message payload, and that every app reports changes are unverified (outside this repo).
- `isHostedPath` limits (4096, printable ASCII) are the existing definition of "chars the viewer cannot carry"; the `?path=` encoding uses `URLSearchParams` while `hostedWindowAddress` replaces `+` with `%20`.
- No hosted-specific guide; viewer back arrow has no existing test.

---

## 7. Summary for Complexity Assessment

Layers touched: one page component (`HostedApplicationViewer.tsx`, ~400 lines, already dense with refs and effects), the container relay script in `hostedApplicationFrame.ts` and its message constants, path validation in `hostedApplicationWindows.ts`, and the entry points that open the viewer (seven call sites with no origin state today). No store, backend, config or schema change appears in what exists; the launch already accepts a path.

Novelty: the repo has no existing consumer of the `location` message and no relay for it; the payload shape is defined outside this repo. Address rewriting without remount is a documented rule in the viewer, with similar `history.replaceState` use elsewhere. Origin tracking has two precedents (`location.state.from`, `history.state.idx`). Reload/Retry currently use mount-time launch values.

Tests: the viewer and frame relay have substantial boundary-mocked tests that encode current behaviour (address left as is, location not relayed, read-once); no test for the back arrow. Main risks are the interaction between direct history edits, react-router state and the key-based remount, plus the unverified message contract.

---

## 8. External References

None named by the task. (The ticket refers to the app's own-tab mode and the apps' page-change reports, which are backend-side and could not be located in this repository; see "Task Statements Checked Against the Code".)
