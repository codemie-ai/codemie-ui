# Technical Research

**Task**: toaster toast integrations success
**Generated**: 2026-11-30
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-17810
Context & Problem:
When a user creates/saves a Git integration, the green "Integration saved" success toast appears in the top-right corner and overlaps the "More options" button on the first row of the integrations list. Additionally, because stopOnFocus: true is set by default in Toastify, hovering over the toast pauses its auto-dismiss timer indefinitely, blocking row actions.
Requirements & Changes (Scope: codemie-ui ONLY):
1. Extend toaster.success() options (src/utils/toaster.ts):
• Add an optional stopOnFocus?: boolean property to SuccessOptions (around lines 47-58 / 194).
• Ensure success() passes stopOnFocus to the Toastify configuration after spreading defaultOpts, overriding defaultOpts.stopOnFocus when provided, while keeping stopOnFocus: true as the default for all other toasts.
2. Shorten toast message & disable hover-pause (src/pages/integrations/components/IntegrationsList/IntegrationsList.tsx):
• Locate the "Integration saved" toast message definitions (around lines 172, 187, 198, and 201).
• Remove the "You are back on the same view." text from the message so the toast becomes shorter in height and no longer vertically overlaps the first row's "More options" button.
• Pass { stopOnFocus: false } to toaster.success(...) for this saved toast so it auto-dismisses within the standard 3000 ms timeout even if the pointer is hovering over it.
3. Cleanup:
• Remove the temporary file /tmp/epm17810.out if it still exists.
Constraints & Out of Scope:
• DO NOT modify codemie-test-harness or any other repository outside codemie-ui. The Playwright test (test_saved_toast_goes_away_while_the_pointer_is_on_the_row_actions) will be updated in a separate ticket.
• DO NOT change the default stopOnFocus behavior for other success, created, or deleted toasts.
• DO NOT change toast positioning or global CSS offsets.
• Ensure TypeScript types compile cleanly and existing unit tests/linters pass.

---

## 2. Codebase Findings

### Existing Implementations

**Shared toast helper: `toaster`** (`src/utils/toaster.ts:183-222`), default export, methods `info`, `success`, `warning`, `error`. Each builds a Toastify config as `{ ...defaultOpts, ...<kind>Opts, ...options, text }` and calls `.showToast()`, then `fixCloseButton()` and `announcer?.(toAnnouncement(text))` (screen-reader mirror).
- Consumers: every toast in the app. Codegraph lists callers from `assistantsStore`, `skillsStore`, `chatsStore`, `favoritesStore`, `IntegrationsList`, `OAuthTestButton` (`src/pages/settings/...`/`src/pages/integrations/components/SettingsForm/OAuthTestButton.tsx:64-70`), `ProjectIntegrationsSection.tsx:103,108`, `ProjectMembersManager.tsx:659`, `TestIntegration.tsx:83,92`. Full caller count was not enumerated.
- Distance from purpose: `success()` currently accepts only `action` (see below), so per-call `stopOnFocus` cannot reach Toastify today.

**Default toast options: `defaultOpts`** (`src/utils/toaster.ts:47-58`): `stopOnFocus: true` at line 54, plus `className`, `newWindow`, `close`, `gravity: 'top'`, `position: 'right'`, `escapeMarkup: false`, `selector: 'toast-container'`. Spread by all five toast paths (lines 186, 194, 205, 212, 218).
- Consumers: all toasts, via the spread above. Tests asserting on defaults: none found for `stopOnFocus` (grep finds no test referencing it).

**Kind options: `infoOpts`/`successOpts`/`warnOpts`/`errOpts`** (`src/utils/toaster.ts:60-78`): `successOpts` = `{ className: 'codemie-toast codemie-toast-success', duration: 3000 }` (lines 65-68). No `stopOnFocus` in any kind option.

**Success with action path** (`src/utils/toaster.ts:190-209`): when `options.action` is set, the toast is built with `duration: -1` (line 205) and `buildActionNode` (line 166). A toast with `duration: -1` never starts the auto-dismiss timer.

**Toastify hover-pause mechanism** (`node_modules/toastify-js/src/toastify.js`): line 83 resolves `stopOnFocus` as `options.stopOnFocus === undefined ? Toastify.defaults.stopOnFocus : options.stopOnFocus`; line 201 starts the timer only when `this.options.stopOnFocus && this.options.duration > 0`. This is the library-side mechanism behind the hover hold.

**The "saved" message emitter: `reportSavedRow`** (`src/pages/integrations/components/IntegrationsList/IntegrationsList.tsx:164-221`), `useCallback`, deps `[applyFilters]`. Four `toaster.success` calls:
- L172: `'Integration saved<br>You are back on the same view.'` (row visible in list, `setHighlightedRow(key)` first).
- L187: `'Integration saved'` (no filter hides the row).
- L198: `` `Integration saved<br>Your filters hide it: ...` `` (hidden by scope or type only; no action; plain `success(text)`).
- L201-220: same text with `action: { label: 'Show all scopes and types', onClick }` (duration -1, no timer).
- Triggered from `pendingSavedRow` after a fetch (`IntegrationsList.tsx:164-168`). Called via `refresh`/fetch path; `IntegrationsPage.tsx:33-40` (`createIntegration`) navigates to NEW_INTEGRATION, and the list is the page's child (`IntegrationsPage.tsx:56`).

**Saved-row highlight and key** (`src/store/integrations.ts:28-33` `SavedRowKey`; `:126-130` `matchesSavedRow`): used by `reportSavedRow` (L170) and by `renderNameCell` (`IntegrationsList.tsx:95-103`) which adds sr-only " Just saved".

**Toast container placement** (`src/components/appLevel/ToastContainer.tsx:38-44`): sets `#toast-container` `style.top` to `100px` on workflow routes and `55px` otherwise. Positioning is set here and in Toastify's `position: 'right'`/`gravity: 'top'` defaults. Not to be changed per the task.

**Other touched code**:
- `src/pages/integrations/components/IntegrationRowActionsCell.tsx:54-93`: row 3-dot menu (`NavigationMore`, Edit/Delete plus the Test action). This is the "More options" control the toast overlaps.
- `src/components/appLevel/ToasterAnnouncer/ToasterAnnouncer.tsx:44-76`: mounts the screen-reader live region for every toast; not affected by Toastify options.

### Decisions Already in the Code

- **Default hover-pause on for all toasts**: `stopOnFocus: true` in `defaultOpts` (`src/utils/toaster.ts:54`). Alternative: none recorded. Reason: none found in code. The `ToastOptions` interface documents it as "Prevents dismissing of toast on hover" (`toaster.ts:37-38`).
- **Action toasts never auto-dismiss**: `duration: -1` with the comment at `toaster.ts:202-204` ("the default 3s duration leaves no time ... (WCAG 2.2.1)"). Recorded reason is accessibility.
- **Announcer mirrors every toast**: `toaster.ts:110-131`, `announcer?.(toAnnouncement(text))` on each path. Text passes through `toAnnouncement` (`toaster.ts:157-161`), which replaces `<br>` with a space. Changing the message text changes the announced text too.
- **Message convention**: `<header><br><content>` split by `prepareText` (`toaster.ts:80-92`). The "You are back on the same view." text is the content half of the header/content pair in the L172 message.
- **Convention for per-call options**: `toaster.info` and `toaster.warning` accept `options?: { duration?: number }` and spread it after the kind options (`toaster.ts:184-186`, `210-212`). `success` takes `SuccessOptions` (only `action`, `toaster.ts:99-101`) and does not spread `options` at all (`toaster.ts:190-209`). This is the only path where a new per-call option would be added without the existing spread.
- **Stored vs needed direction**: the `stopOnFocus` value is not stored anywhere; it exists only as the default in `defaultOpts`. The task needs a per-call value in `success()`; the code's usual way to pass a per-call value is the spread shown above.

### Task Statements Checked Against the Code

- "Add an optional stopOnFocus?: boolean property to SuccessOptions (around lines 47-58 / 194)": **holds that it is absent** — `SuccessOptions` (`toaster.ts:99-101`) has only `action`. Lines 47-58 hold `defaultOpts`, and `ToastOptions.stopOnFocus` already exists at line 38. Line 194 is the no-action `Toastify({...})` call.
- "Ensure success() passes stopOnFocus ... after spreading defaultOpts, overriding defaultOpts.stopOnFocus when provided": **holds as a description of current spread order** — `defaultOpts` is spread first at `toaster.ts:194` and `:205`. The no-action path (L194) and action path (L205) both need the same override, per the code.
- "Keep stopOnFocus: true as the default for all other toasts": **holds** — `defaultOpts.stopOnFocus: true` at `toaster.ts:54`; no kind option overrides it.
- "Locate the 'Integration saved' message definitions (around lines 172, 187, 198, and 201)": **holds** — `IntegrationsList.tsx:172, 187, 198, 201` each contain an "Integration saved" `toaster.success` call.
- "Remove 'You are back on the same view.' from the message": **holds** that the text is at `IntegrationsList.tsx:172` and nowhere else in `src/`. The other two saved messages (L194) use "Your filters hide it:" instead.
- "Pass { stopOnFocus: false } ... for this saved toast": **keeps a mechanism in place**: the default `stopOnFocus: true` (`toaster.ts:54`) is the mechanism that pauses the timer, consumed by all `toaster` callers. Applying it per-call changes only the call sites passed.
- "DO NOT change the default stopOnFocus behavior for other success, created, or deleted toasts": **holds as a constraint** — `defaultOpts` is shared, so a change to `defaultOpts` would change all of them. "Created" and "deleted" toasts: `IntegrationsList.tsx:302` `toaster.info('Integration deleted successfully')` uses `info`, not `success`. No "created" toast was found in `IntegrationsList.tsx`.
- "Do not modify codemie-test-harness": **outside this repository**. Jira comment (in `/tmp/epm17810.out`, comment 16144041) places the Playwright test at `codemie-test-harness-2/codemie_test_harness/tests/ui/integrations/test_create_integration.py::test_saved_toast_goes_away_while_the_pointer_is_on_the_row_actions`. **unverified** in this repository: nothing in reach confirms it.
- "/tmp/epm17810.out if it still exists": **holds** — the file exists (Glob found it). It is a Jira JSON dump of EPMCDME-17810.
- "Existing unit tests pass": **unverified** — not run during research.

### Consumers of Changed Contracts

Changed contracts: the `success()` signature (`toaster.ts:105` in `Toaster`, implementation at `:190`), `SuccessOptions` (`:99-101`), and the message text at `IntegrationsList.tsx:172`.

- `toaster.success` callers in codebase: `IntegrationsList.tsx:172,187,198,201`; plus `assistantsStore`, `skillsStore`, `chatsStore`, `favoritesStore` (per codegraph `calls` list); full list not enumerated. Adding an optional second-argument field keeps callers that pass only text or `{ action }` compatible.
- Tests asserting the exact call shape (`toHaveBeenCalledWith` with one argument; these fail if a second argument is passed):
  - `src/pages/integrations/__tests__/IntegrationsList.integration.test.tsx:577-579` expects `'Integration saved<br>You are back on the same view.'` alone.
  - Same file L639-641 expects the same text alone (second saved-row case).
  - Same file L652 expects `'Integration saved'` alone.
  - Same file L606 and L698 use regex `/^Integration saved<br>Your filters hide it: .../` against the first argument.
- Tests asserting the exact message text: `IntegrationsList.integration.test.tsx:578, 640` (the text removed at L172). These will fail once the text changes.
- Accessibility test `src/pages/integrations/components/IntegrationsList/__tests__/IntegrationsList.accessibility.test.tsx` covers `reportSavedRow` per codegraph, not inspected.
- `NewIntegrationPage.integration.test.tsx:307` comments on the list's 'Integration saved' toast as the only confirmation.
- `toaster.ts` `ToastOptions.stopOnFocus` is typed on the shared interface; `useMCPServerTest.tsx` and `MCPToolkitTest.tsx` consume `ToastOptions`/`successOpts` per codegraph (not inspected).

### Architecture and Layers Affected

- **Utility / shared UI service**: `src/utils/toaster.ts` (Toastify wrapper, screen-reader announcer).
- **Feature page / component**: `src/pages/integrations/components/IntegrationsList/IntegrationsList.tsx` (`reportSavedRow`).
- **App shell**: `src/components/appLevel/ToastContainer.tsx` and `ToasterAnnouncer` are present but are not to be changed.
- **Third-party**: `toastify-js` (`node_modules/toastify-js/src/toastify.js:83, 201`).

### Integration Points

- `IntegrationsList` → `toaster` (`toaster.success`) and `integrationsStore` (`src/store/integrations.ts`, `savedRow`, `takeSavedRow` at `:46-56`, `matchesSavedRow` `:126`).
- `toaster` → `toastify-js` (`Toastify({...}).showToast()`) and `DOMPurify` (`prepareText`).
- `toaster` → `ToasterAnnouncer` via `setToasterAnnouncer` (`toaster.ts:125`).

### Patterns and Conventions

- Per-kind option objects (`infoOpts`, `successOpts`, `warnOpts`, `errOpts`) spread after `defaultOpts` and before `options` (`toaster.ts:186, 212`). `info` and `warning` apply `...options` last; `success` and `error` do not apply options at the Toastify call.
- Message text in `<header><br><content>` form, sanitized by `prepareText`.
- Accessibility comments justify behaviour inline (WCAG references at `toaster.ts:110-113`, `:203`).

---

## 3. Documentation Findings

### Guides and Architecture Docs

Guides present under `.ai-run/guides/` (listed by Glob). Relevant ones for this task, not read in full during research: `.ai-run/guides/development/error-handling-patterns.md`, `.ai-run/guides/patterns/accessibility-patterns.md` (toast announcements), `.ai-run/guides/testing/testing-patterns.md`, `.ai-run/guides/quality-gates.md`.

### Architectural Decisions

- Toast accessibility: `toaster.ts:110-113` (WCAG 4.1.3) and `:202-204` (WCAG 2.2.1, action toasts stay open). No ADR file found.

### Derived Conventions

- Toast message text uses `<header><br><content>` (`toaster.ts:80-92`).
- Per-call toast options use the spread pattern in `info`/`warning` (`toaster.ts:184-186, 210-212`).

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/integrations/__tests__/IntegrationsList.integration.test.tsx`: asserts the saved-toast calls on `mockToaster.success` (L577-579, 606, 639-641, 652, 698). Mocks `toaster`, so `toaster.ts` internals are not exercised there.
- `src/pages/integrations/components/IntegrationsList/__tests__/IntegrationsList.accessibility.test.tsx`: covers `reportSavedRow` per codegraph; not inspected.
- `src/components/appLevel/ToasterAnnouncer/__tests__/ToasterAnnouncer.test.tsx`: covers announcer routing.
- `src/pages/integrations/NewIntegrationPage.integration.test.tsx:307`: references the saved toast as confirmation.

### Testing Framework and Patterns

- Vitest with `@testing-library/react` (inferred from `expect(...).toHaveBeenCalledWith` and `waitFor`, `IntegrationsList.integration.test.tsx:574-579`). Version not checked.
- `mockToaster` mock object in the integration test file (not inspected for its definition).

### Coverage Gaps

- No test found for `toaster.ts` `success()` option handling: codegraph `test toaster` found no direct test file for `src/utils/toaster.ts`.
- No test found asserting `stopOnFocus` on any Toastify call.
- The Playwright regression test named by the ticket lives outside this repository (see Section 2 Task Statements).

---

## 5. Configuration and Environment

### Environment Variables

None found in or adjacent to the toaster. `EnvConfig` (`src/types/global.ts:16-20`) holds `VITE_ENV`, `VITE_API_URL`, `VITE_APP_VERSION`; none relate to toasts.

### Configuration Files

- `toastify-js/src/toastify.css` imported at `src/utils/toaster.ts:18`.
- `Toastify.defaults` (library default) is used only when `stopOnFocus` is undefined (`toastify.js:83`). `defaultOpts` always sets it explicitly.

### Feature Flags and Deployment Concerns

No feature flag found on the toaster or the saved toast.

---

## 6. Risk Indicators

- Existing exact-argument assertions: `IntegrationsList.integration.test.tsx:577-579` and `:639-641` assert a single argument to `toaster.success`. Any new second argument on those calls will not match them without updating the tests.
- Message text assertions: `IntegrationsList.integration.test.tsx:578, 640` assert the text removed at `IntegrationsList.tsx:172`.
- Action path: `toaster.ts:205` builds the action toast with `duration: -1`, so the timer-pause does not apply there; the stopOnFocus override has no effect on the action variant at L201-220.
- Per-call option gap: `success()` does not spread `options` into the Toastify call (`toaster.ts:190-209`); the no-action branch (L194) and action branch (L205) would both need the new value.
- Shared default: `defaultOpts` (`toaster.ts:47-58`) is consumed by every toast. A change placed there, rather than per call, alters other success, info, warning, and error toasts.
- Speculative: the 55px/100px container offsets (`ToastContainer.tsx:42-43`) keep the toast at the top-right; shortening the text reduces its height but does not move it. Whether the toast still overlaps the first row's "More options" button is not measured in this research.
- Unverified: the Playwright test `test_saved_toast_goes_away_while_the_pointer_is_on_the_row_actions` is outside this repository (see Section 8).
- Unverified: whether the tests and linters pass after the change; no run performed.
- No codegraph results for: none (all six dimensions returned results).

---

## 7. Summary for Complexity Assessment

The change touches two files in one layer: the shared toast utility `src/utils/toaster.ts` (interface `SuccessOptions` and the `success()` implementation, both branches at lines 194 and 205) and the integrations list `IntegrationsList.tsx` (four `toaster.success` calls at lines 172, 187, 198, 201, and `reportSavedRow`). The file change surface is two source files plus the matching unit test assertions in `IntegrationsList.integration.test.tsx` (lines 577-579, 639-641, 652, and the message text at 578 and 640) and deletion of `/tmp/epm17810.out`. No schema, API, or configuration change is in scope.

Technical novelty is low: `stopOnFocus` already exists on `ToastOptions` and is passed to Toastify through `defaultOpts`, and the library resolves a per-call value at `toastify.js:83`. The one new surface is the `SuccessOptions` field and its spread on the two `success()` paths. Test coverage is limited: no direct test of `toaster.ts`, and the integration test mocks `toaster` entirely, so option handling is untested at unit level. The Playwright regression test sits in a different repository.

Key risks: the existing single-argument `toHaveBeenCalledWith` assertions and exact message-text assertions will fail when the call shape or text changes, so they must be updated in the same change. Shared `defaultOpts` must not be edited, or every toast changes. The action variant (L201) is not affected by the hover-pause, since `duration: -1` disables the timer. Layout overlap after the shorter text is not measured.

---

## 8. External References

- `/tmp/epm17810.out`: resolved (exists). Jira JSON export of EPMCDME-17810 including description and two comments. Useful facts: the ticket's acceptance criteria 1-5 (toast disappears within normal timeout while hovered; "More options" reachable; row actions reachable; Playwright test xfail marker removed; other toasts unchanged). Comment 16143615 records scope decisions: only the Integrations "saved" toast for the user flow, non-action variant only; action variant stays until dismissed; toast position unchanged; "created" and "deleted" sibling toasts out of scope. Comment 16144041 places the Playwright test at `codemie-test-harness-2/codemie_test_harness/tests/ui/integrations/test_create_integration.py::test_saved_toast_goes_away_while_the_pointer_is_on_the_row_actions`.
- The Playwright test in `codemie-test-harness-2`: named by the task, outside this repository. **unresolved** from this repo; not opened.
- No other paths or URLs named as sources of truth by task_context.
