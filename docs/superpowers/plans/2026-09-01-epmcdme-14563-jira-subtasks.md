
# Jira sub-task drafts for EPMCDME-14563 frontend plan

Source plan: `docs/superpowers/plans/2026-09-01-epmcdme-14563-git-toolkit-frontend.md`
(task numbers below refer to that plan's Task 1-16).

Each block below is one Jira sub-task: **Parent**, **Title**, **Description**, **Acceptance Criteria**,
**Technical notes**, **Test plan**, **Dependencies**. Copy each block into a new sub-task under the
named parent. Suggested implementation order is the order they appear (matches the plan's dependency
chain); Jira sub-task order doesn't have to match, but doing them out of order will block the later
ones on missing interfaces.

All 16 inherit these constraints from the plan's Global Constraints section — repeat them in each
ticket's description if your team doesn't already have them on the parent:

- Branch `EPMCDME-14563_fe-git-toolkit-repository`, base commit `1250f4341`.
- Built and tested against mocks — backend ticket-1 (EPMCDME-14461) is not required to be merged for
  any of this work.
- No JS reimplementation of Git tool-name generation; names always come from the backend.
- Frontend never hardcodes backend error message text — it only branches on `details.code` /
  `details.field` to decide field-vs-toast placement.
- New fields render in the assistant form only, gated behind `supportsGitRepository` (default `false`).

---

## Under EPMCDME-14461 — Git toolkit: point at a repository directly

These seven implement the frontend field, DTO, and display surface for ticket 1's repository
configuration. **They do not implement ticket 1's runtime behavior** (provider recognition, tool
registration, credential resolution, default-branch resolution) — that is backend-only and stays out
of scope for all seven. What they deliver is the UI an author uses to enter a repository, and the save
payload it produces.

### 1. Add shared repository-URL normalization utilities

**Description:**
Add a small pure-TS module with two functions used by both the field-entry work (this ticket) and the
rename-warning work (EPMCDME-14462): `normalizeRepositoryUrl` (trims, strips trailing slashes, turns
empty string into `undefined`) and `isSameRepositoryUrl` (host/scheme case-insensitive, path
case-sensitive comparison — GitHub/GitLab repo paths are case-sensitive, hostnames are not). No React,
no I/O — pure functions only. No repo-name extraction lives here; tool names always come from the
backend.

**Acceptance Criteria:**
- `normalizeRepositoryUrl(raw?: string): string | undefined` strips trailing slash(es) and surrounding
  whitespace; empty/whitespace-only input and `undefined` all return `undefined`.
- `isSameRepositoryUrl(a?: string, b?: string): boolean` ignores host and scheme casing, respects path
  casing, ignores a trailing-slash-only difference, and treats two absent values as equal.
- Unit tests cover both functions, including scp-style URLs (`git@github.com:org/repo`).

**Technical notes:** New file `src/utils/gitRepositoryUrl.ts` + test
`src/utils/__tests__/gitRepositoryUrl.test.ts`. No dependencies on other tasks.

**Test plan:** `npx vitest run --project unit src/utils/__tests__/gitRepositoryUrl.test.ts`

**Dependencies:** None — do this first.

---

### 2. Add `repository_url`/`branch` to toolkit types and the save DTO

**Description:**
`AssistantToolkit` and `ToolKitDetails` need two new optional fields so a Git toolkit can carry a
repository URL and branch through the app, and `transformAssistantToCreateDTO`'s explicit toolkit
allow-list needs both added — otherwise the form would hold the values and the save request would
silently drop them.

**Acceptance Criteria:**
- `AssistantToolkit.repository_url?: string` and `AssistantToolkit.branch?: string` added; same two
  fields added to `ToolKitDetails`. Both optional, so existing assistants/payloads are unaffected.
- `transformAssistantToCreateDTO` passes both fields through to the DTO when present, and leaves them
  `undefined` when absent (no forced empty strings).
- Unit test proves the pass-through and the negative (no-repository) case.

**Technical notes:** Modify `src/types/entity/assistant.ts` (`AssistantToolkit`, `ToolKitDetails`) and
`src/store/utils/assistants.ts` (toolkit `.map()` allow-list). Test:
`src/store/__tests__/utils/assistants.test.ts`.

**Test plan:** `npx vitest run --project unit src/store/__tests__/utils/assistants.test.ts`, then
`npm run typecheck`.

**Dependencies:** None.

---

### 3. Add `updateGitToolkitRepositorySettings` writer to `useToolkitSelection`

**Description:**
The assistant form needs a way to write a repository URL/branch patch onto a specific toolkit,
following the hook's existing immutable rebuild-the-list pattern (same shape as the existing
`updateToolkitSetting`). The URL is normalized on write (via task 1's utility) so every stored value is
canonical; the branch is stored verbatim since it's free text resolved lazily by the backend at
runtime.

**Acceptance Criteria:**
- New exported type `GitRepositoryPatch = Partial<Pick<AssistantToolkit, 'repository_url' | 'branch'>>`.
- New `updateGitToolkitRepositorySettings(toolkit, patch)` returned from the hook: normalizes `repository_url` on
  write, stores `branch` verbatim (empty string becomes `undefined`), rebuilds the toolkit list
  immutably, leaves other toolkits untouched, and no-ops if the target toolkit isn't in the selected
  list.
- 5 unit tests: normalizes on write, clears URL when emptied, stores branch verbatim without touching
  the URL, leaves other toolkits alone, no-ops for an unselected toolkit.

**Technical notes:** Modify `src/hooks/useToolkitSelection.ts`. Test:
`src/hooks/__tests__/useToolkitSelection.test.ts`.

**Test plan:** `npx vitest run --project unit src/hooks/__tests__/useToolkitSelection.test.ts`

**Dependencies:** Needs task 1 (`normalizeRepositoryUrl`) and task 2 (the new toolkit fields).

---

### 4. `GitRepositoryFields` component (Repository URL + Branch inputs)

**Description:**
New self-gating component rendering the two inputs and the inline backend field error. Renders only
when the toolkit is Git, the surface has opted in (`supportsGitRepository`), and a Git tool is actually
selected. Kept as its own file because `Toolkit.tsx` already carries three responsibilities and this
would be a fourth.

Two behavior details worth calling out for review: the URL field holds a local draft and only writes
through (and normalizes) **on blur** — normalizing mid-keystroke would eat the character typed right
after a trailing slash. The branch field writes through on every keystroke since it isn't normalized.
The URL field must resync from the stored value if it changes underneath it (this is how declining the
EPMCDME-14462 rename warning restores a reverted value into the input).

**Acceptance Criteria:**
- Renders "Repository URL" and "Branch" labeled inputs for a selected Git toolkit when
  `supportsGitRepository` is true; renders nothing when that flag is false, when the toolkit isn't Git,
  or when no Git tool is selected.
- Shows stored `repository_url`/`branch` values.
- URL commits on blur (not per keystroke); branch commits per keystroke.
- Displays a backend field error passed via context and clears it on edit.
- 9 unit tests covering all of the above.

**Technical notes:** New file
`src/pages/assistants/components/AssistantForm/components/Toolkits/GitRepositoryFields.tsx`. Extends
`AssistantFormContext` (in `AssistantForm.tsx`) with two new optional fields:
`gitRepositoryError?: string`, `clearGitRepositoryError?: () => void` (values are wired up by the
EPMCDME-14463/14462 work later — this ticket only adds the type and reads them).

**Test plan:**
`npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx`

**Dependencies:** Needs task 3 (`GitRepositoryPatch`, `updateGitToolkitRepositorySettings`) and task 2 (toolkit
fields).

---

### 5. Render `GitRepositoryFields` from `Toolkit.tsx`

**Description:**
Wire the new component into the existing toolkit row, in the right-hand column, as a sibling of the
existing integration-settings block. `GitRepositoryFields` self-guards, so `Toolkit` renders it
unconditionally alongside two new optional props.

**Acceptance Criteria:**
- `ToolkitProps` gains `supportsGitRepository?: boolean` (default `false`) and
  `updateGitToolkitRepositorySettings?: (toolkit, patch) => void`.
- With `supportsGitRepository` true, the repository fields render inside the toolkit row and show a
  stored URL.
- With the flag omitted (default), the fields do not render — this is the regression guard for the
  skill form and workflow chat-config panel, which render the same component and must stay unaffected.

**Technical notes:** Modify
`src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`.

**Test plan:**
`npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/`

**Dependencies:** Needs task 4.

---

### 6. Thread `supportsGitRepository` through `ToolsConfiguration`

**Description:**
`ToolsConfiguration.tsx` sits between `AssistantForm` and `Toolkit`. It needs to accept and forward the
new flag and writer so the assistant form (a separate ticket's file, EPMCDME-14462) can eventually turn
the flag on. **Flag for the teamlead:** `ExternalToolsSection` receives no `toolkitRenderProps`, so a
Git toolkit that ever arrives with `is_external: true` would silently not get these fields — currently
assumed impossible since Git toolkits are backend-classified `is_external: false`.

**Acceptance Criteria:**
- `ToolsConfigurationProps` gains `supportsGitRepository?: boolean` (default `false`).
- `updateGitToolkitRepositorySettings` (from `useToolkitSelection`) and `supportsGitRepository` are both forwarded
  through `toolkitRenderProps` into `AvailableToolsSection` → `Toolkit`.
- No behavior change when the flag is omitted — existing tests in that directory stay green.

**Technical notes:** Modify
`src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx`.

**Test plan:**
`npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/`
plus `npm run typecheck`.

**Dependencies:** Needs task 5.

---

### 7. Show the active Git repository on the assistant details screen

**Description:**
The assistant details sidebar should show which repository a Git toolkit is currently configured to
act on (URL, plus branch in parentheses when set), satisfying the "settings show which repository is
active" part of ticket 1's ACs at the display level.

**Acceptance Criteria:**
- New exported helper `buildGitRepositoryLabel(toolkits)` returns `"<url>"` or `"<url> (<branch>)"`
  when a Git toolkit has a `repository_url`, and `undefined` when it doesn't or there's no Git toolkit.
- The details sidebar renders a "Git repository" property using that helper, showing nothing when the
  label is `undefined`.
- 5 unit tests covering all branches.

**Technical notes:** Modify
`src/pages/assistants/components/AssistantDetails/components/AssistantDetailsSidebarSections.tsx`.

**Test plan:**
`npx vitest run --project unit src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarGitRepository.test.tsx`

**Dependencies:** Needs task 2 (toolkit fields). Independent of tasks 3-6.

---

## Under EPMCDME-14462 — Warn before switching Git tools from data source to configured repository

These five build the entire pre-save rename-warning gate: detecting the migration, previewing the
rename against the backend, showing the modal, and wiring the gate into the submit chain. Everything
here is fully testable against a mocked preview endpoint — no live backend needed.

### 8. `rename-preview` store call

**Description:**
Add the store function that posts suffix *sources* (old/new data-source name, old/new repository URL,
tool names) to `POST /v1/assistants/git/rename-preview` and returns the backend-computed rename list.
The backend derives the actual tool names (including its hash-fallback logic for names over the OpenAI
64-character limit) — the frontend never re-implements that. Uses `skipErrorHandling: true` since the
calling hook decides what the user sees on failure, not a global toast.

**Acceptance Criteria:**
- `gitToolkitStore.fetchRenamePreview(payload)` posts to `v1/assistants/git/rename-preview` with
  `{ skipErrorHandling: true }` and returns the parsed `{ old_suffix, new_suffix, renames }` response.
- A rejected request propagates the rejection to the caller (no swallowing) — the caller decides to
  fail closed.
- 3 unit tests: request shape, response parsing, rejection propagation.

**Technical notes:** New file `src/store/gitToolkit.ts` exporting `GitRenamePreviewRequest`,
`GitToolRename`, `GitRenamePreviewResponse`, `gitToolkitStore`.

**Test plan:** `npx vitest run --project unit src/store/__tests__/gitToolkit.test.ts`

**Dependencies:** None.

---

### 9. Pure rename detection (cases A, B, C)

**Description:**
Pure function that decides, from the saved assistant and the current form state, whether a save could
rename Git tools, and if so builds the preview request. Covers all three transition cases: A (data
source → new repository URL), B (repository URL changes to a different one), and C (repository URL
cleared, falls back to an existing Code data source). **Note for whoever picks this up:** the ownership
notes in some older planning docs say only "cases A and B" — case C is explicitly required by this
ticket's own body, its verification scenario 3b, and the Phase-0 contract; build all three. URL
comparison always goes through `isSameRepositoryUrl` (task 1 in the sibling EPMCDME-14461 ticket),
never plain string equality.

**Acceptance Criteria:**
- Returns `null` for: a brand-new assistant; an unchanged URL (including a change that's only a
  trailing slash or host-casing difference); a URL cleared with no Code data source to fall back to
  (that's ticket 3/EPMCDME-14463's incomplete-configuration path, not a rename); no Git tool selected;
  no Git toolkit at all.
- Returns a correctly-shaped preview request for cases A, B, and C (see the plan's Task 10 for the
  exact expected payload shape per case).
- 9 unit tests: 3 positive cases + 6 negative cases.

**Technical notes:** New file `src/pages/assistants/utils/gitRenameDetection.ts` exporting
`DetectGitRenameInput`, `detectGitRename`.

**Test plan:** `npx vitest run --project unit src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts`

**Dependencies:** Needs task 8 (`GitRenamePreviewRequest` type) and EPMCDME-14461's tasks 1 and 2
(`isSameRepositoryUrl`, toolkit fields).

---

### 10. `useGitRenameWarning` promise-gate hook

**Description:**
The orchestration hook the form calls before saving: run detection → if something might rename, fetch
the preview → if nothing actually changed, let it through silently → if something changed, show the
modal and wait for Accept/Decline. Exposes `confirmIfNeeded()` returning a `Promise<boolean>` so the
form's submit handler stays a single linear `async` function. Preview failure **fails closed** — a
save must be blocked with a retry message, because failing open would silently rename tools with no
warning at all, which is the exact harm this ticket exists to prevent. The promise resolves `false` if
the component unmounts while it's pending, so it can never dangle.

**Acceptance Criteria:**
- No rename candidate → resolves `true`, no request, no modal.
- Preview returns with nothing `changed` → resolves `true`, no modal shown.
- Preview request fails → toasts a retry message, resolves `false`, no modal.
- Preview returns changes → modal becomes visible with the changed pairs; Accept resolves `true`;
  Decline calls the caller's revert callback with the toolkits restored to their saved repository
  state (covers the case-C "restore the cleared URL" scenario too) and resolves `false`.
- Unmounting while the modal is open resolves the pending promise `false`.
- 7 unit tests covering every branch above.

**Technical notes:** New file `src/pages/assistants/hooks/useGitRenameWarning.ts`.

**Test plan:** `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts`

**Dependencies:** Needs tasks 8 and 9.

---

### 11. `GitRenameWarningModal` component

**Description:**
Thin wrapper around the existing `ConfirmationModal`, using its children slot to list the old → new
tool name pairs. Confirm/Cancel buttons are relabeled "Accept"/"Decline". Unlike
`MissingIntegrationsModal`, this modal has **no skip path** — a rename must be explicitly accepted or
declined, there's no "skip and save anyway."

**Acceptance Criteria:**
- Lists every old → new name pair passed in.
- Shows "Accept" and "Decline" buttons; no button matching "skip" (case-insensitive) exists anywhere in
  the modal.
- Clicking Accept/Decline calls the respective callback exactly once.
- Renders nothing (no dialog role) when `visible` is false.
- 6 unit tests.

**Technical notes:** New file `src/pages/assistants/components/GitRenameWarningModal.tsx`, props
`{ visible, renames, onAccept, onDecline }`.

**Test plan:** `npx vitest run --project unit src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx`

**Dependencies:** Needs task 8 (`GitToolRename` type).

---

### 12. Wire the rename gate + full submit chain into `AssistantForm`

**Description:**
The integration task that ties everything together in `AssistantForm.tsx`: insert
`renameWarning.confirmIfNeeded()` between building the save payload and calling the actual save (a
Decline blocks the request entirely and reverts the field; an Accept proceeds); publish
`gitRepositoryError`/`clearGitRepositoryError` through `AssistantFormContext`; turn on
`supportsGitRepository` for the real assistant form (leaving the skill form and workflow chat-config
panel untouched, since they don't pass the prop); render `<GitRenameWarningModal>`; and bind whatever
field-vs-toast error the save response carries. This task also depends on the sibling
EPMCDME-14463 ticket's error-mapping and incomplete-configuration work (its own subtasks below) being
in place, since the submit chain exercises both paths in one integration test suite.

**Acceptance Criteria:**
- Declining the rename warning issues **zero** save requests and restores the field to the previously
  saved repository URL (including the case-C clear-and-restore scenario).
- Accepting the rename warning proceeds to the real save request with the new repository URL in the
  payload.
- A 400 response with a `GIT_REPO_*` code bound to `field: "repository_url"` renders inline under the
  field and keeps the entered values (no navigation away).
- A 400 response with an unrecognized code stays out of the field (toast only).
- A 200 response carrying `validation.incomplete_configuration` opens the missing-integrations modal
  with that content.
- If the rename-preview request itself fails, the save is blocked entirely and no rename modal ever
  appears.
- 6 integration tests (full page render, mocked at the `fetch` boundary) covering all six scenarios
  above, plus `npm run typecheck && npm run lint` clean.

**Technical notes:** Modify `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` (imports,
`contextValue`, `handleFormSubmit`, `ToolsConfiguration` usage, modal render). New integration test
`src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx`.

**Test plan:**
`npx vitest run --project integration src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx`,
then the full suite `npx vitest run` and `npm run typecheck && npm run lint`.

**Dependencies:** Needs tasks 10 and 11 above, plus EPMCDME-14461's task 6 (`supportsGitRepository`
prop on `ToolsConfiguration`) and EPMCDME-14463's tasks below (`getGitRepositoryFieldError`, the
`incomplete_configuration` modal trigger). This is the last task in the whole plan — do it after
everything else.

---

## Under EPMCDME-14463 — Git toolkit repository config: validation and error messages

These four build the **display plumbing** for backend validation errors: preserving the structured
error through the save call, deciding field-vs-toast placement, and rendering an
incomplete-configuration section in the existing missing-integrations modal. None of them implement
the actual validation/rejection *logic* (URL format checking, Azure DevOps detection, credential
resolution, call-time access-failure detection) — that is 100% backend and out of scope here. What
ships here is: whatever structured error/validation payload the backend sends, the frontend now shows
it in the right place instead of losing or double-printing it.

### 13. Preserve the structured save error through `createAssistant`/`updateAssistant`

**Description:**
Today `api.put`/`api.post` reject with a **cloned `Response`**, not an `Error`, so `error.message` is
always `undefined` and the store's generic fallback string wins — `details.code` and `details.field`
from the backend never reach the form. Separately, the global error handler runs `formatErrorMessage`,
which `JSON.stringify`s `details` into the toast, so users would see raw JSON. Fix using the pattern
already used elsewhere in this file (`publishAssistantToMarketplace`): pass
`{ skipErrorHandling: true }` so the global toast doesn't fire, and return the structured
`error.parsedError` alongside the existing flat `error` string so the caller decides how to show it
(this is what task 15/16 in this ticket, and EPMCDME-14462's final wiring task, consume).

**Acceptance Criteria:**
- New type `ParsedApiError { message: string; details?: string | object; help?: string }`,
  `AssistantCreateResponse.parsedError?: ParsedApiError`.
- Both `createAssistant` and `updateAssistant` call the API with `{ skipErrorHandling: true }`.
- On rejection, both return `parsedError` (when the rejection carried one) alongside the existing
  `error` string; falls back to the existing generic message when it didn't.
- 4 unit tests: skip-toast flag passed on create; structured error returned from create; structured
  error returned from update; generic fallback preserved when there's no parsed error.

**Technical notes:** Modify `src/types/entity/assistant.ts` (`AssistantCreateResponse`) and
`src/store/assistants.ts` (`createAssistant`, `updateAssistant`).

**Test plan:** `npx vitest run --project unit src/store/__tests__/assistants.test.ts`

**Dependencies:** None — safe to start immediately, and other tasks in this ticket depend on it.

---

### 14. Decide field-vs-toast placement for a Git repository error

**Description:**
Pure function that looks at a `ParsedApiError` and decides whether it belongs under the repository URL
field. The frontend never hardcodes the message text — the backend owns that (per contract §3.2). It
only checks: is `details` an object, is `details.field === 'repository_url'`, does `details.code` start
with `GIT_REPO_`? If all three, return the backend's message for the field; otherwise return
`undefined` so the caller falls back to a toast.

**Acceptance Criteria:**
- Returns the backend `message` when `details.field === 'repository_url'` and `details.code` starts
  with `GIT_REPO_`.
- Returns `undefined` for: an unrecognized code, a known code bound to a different field (e.g.
  `branch`), an error with no `field`, a string (non-object) `details` payload, and an absent error.
- 6 unit tests, one per branch above.

**Technical notes:** New file `src/pages/assistants/utils/gitRepositoryError.ts` exporting
`getGitRepositoryFieldError(parsedError?)`.

**Test plan:** `npx vitest run --project unit src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts`

**Dependencies:** Needs task 13 (`ParsedApiError` type).

---

### 15. Open the missing-integrations modal for `incomplete_configuration`, relay the structured error

**Description:**
Two changes to `useMissingIntegrationsModal`: the modal must also open when the save response carries
`validation.incomplete_configuration` entries (today it only opens for `has_missing_integrations`), and
the hook's `parsedError` must survive so the form can bind a field-level message. Note:
`MissingIntegrationsState` is declared twice in this codebase (once in the hook, once in
`MissingIntegrationsModal.tsx`) — this pre-existing duplication is out of scope to fix; both copies just
need the new field (this task updates the hook's copy, task 16 below updates the component's copy).

**Acceptance Criteria:**
- New type `IncompleteConfigurationIssue { toolkit: string; code: string; message: string }`;
  `AssistantValidationResponse.validation` gains `incomplete_configuration?: IncompleteConfigurationIssue[]`.
- The modal opens when `has_missing_integrations` is true **or** `incomplete_configuration` is
  non-empty (either alone is sufficient).
- `handleSubmit`'s returned outcome includes `parsedError` when the save rejected with one.
- Stays closed and returns `{ success: true }` for a clean validation payload with neither category
  populated.
- 4 unit tests: opens for incomplete-configuration alone; still opens for missing-integrations alone;
  stays closed for a clean payload; relays `parsedError` on a rejected save.

**Technical notes:** Modify `src/types/entity/assistant.ts`
(`IncompleteConfigurationIssue`, `AssistantValidationResponse`) and
`src/pages/assistants/hooks/useMissingIntegrationsModal.ts` (`SubmitResponse`,
`MissingIntegrationsState`, `handleSubmit`, `handleSkipValidation`).

**Test plan:** `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts`
— expect `npm run typecheck` to show one pre-flagged error in `MissingIntegrationsModal.tsx` until the
next task lands; that's expected, not a regression.

**Dependencies:** Needs task 13 (`ParsedApiError`).

---

### 16. Render the incomplete-configuration section in `MissingIntegrationsModal`

**Description:**
Add a section to the existing modal listing each `incomplete_configuration` issue (toolkit name +
backend-supplied message), rendered **without** an integration selector — unlike the existing
missing-credentials categories, this isn't a "pick an integration" problem, it's a configuration
problem (e.g. a Git toolkit with neither a data source nor a repository configured). Existing
categories in the modal are untouched. Also updates this component's own duplicate copy of
`MissingIntegrationsState` (see note on task 15) so the type-check passes end to end.

**Acceptance Criteria:**
- Each incomplete-configuration issue renders its toolkit name and the backend's message.
- No "Add Integration" / integration-selector UI appears for these issues.
- Nothing extra renders when the list is empty.
- 3 unit tests; `npm run typecheck` clean afterward (resolves task 15's expected pre-flagged error).

**Technical notes:** Modify
`src/pages/assistants/components/MissingIntegrationsModal/MissingIntegrationsModal.tsx`.

**Test plan:**
`npx vitest run --project unit src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx`,
then `npm run typecheck`.

**Dependencies:** Needs task 15.

---

## Summary table

| # | Title | Parent | Depends on |
|---|---|---|---|
| 1 | Shared repository-URL normalization utilities | EPMCDME-14461 | — |
| 2 | Toolkit repository fields on types + save DTO | EPMCDME-14461 | — |
| 3 | `updateGitToolkitRepositorySettings` writer | EPMCDME-14461 | 1, 2 |
| 4 | `GitRepositoryFields` component | EPMCDME-14461 | 2, 3 |
| 5 | Render fields from `Toolkit.tsx` | EPMCDME-14461 | 4 |
| 6 | Thread flag through `ToolsConfiguration` | EPMCDME-14461 | 5 |
| 7 | Show active repository on details screen | EPMCDME-14461 | 2 |
| 8 | `rename-preview` store call | EPMCDME-14462 | — |
| 9 | Pure rename detection (A/B/C) | EPMCDME-14462 | 8, EPMCDME-14461 #1/#2 |
| 10 | `useGitRenameWarning` promise-gate hook | EPMCDME-14462 | 8, 9 |
| 11 | `GitRenameWarningModal` component | EPMCDME-14462 | 8 |
| 12 | Wire rename gate + submit chain in `AssistantForm` | EPMCDME-14462 | 10, 11, EPMCDME-14461 #6, EPMCDME-14463 #14/#15 |
| 13 | Preserve structured save error | EPMCDME-14463 | — |
| 14 | Field-vs-toast error mapping | EPMCDME-14463 | 13 |
| 15 | Open modal for `incomplete_configuration` | EPMCDME-14463 | 13 |
| 16 | Render incomplete-configuration section | EPMCDME-14463 | 15 |

**Note on "done" scope:** every one of these sub-tasks builds the frontend surface only, against
mocks. None of them close out their parent ticket's full acceptance criteria by itself — the parent
tickets also require real backend behavior (provider recognition, tool registration, credential
resolution, actual validation logic, call-time access-failure detection) that no frontend task can
satisfy. See the earlier cross-check for the detailed per-AC breakdown.
