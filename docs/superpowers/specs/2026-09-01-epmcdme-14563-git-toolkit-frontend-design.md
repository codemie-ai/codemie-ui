# EPMCDME-14563 — Git Toolkit Repository: Frontend (FE-A + FE-B)

## Overview

The Git toolkit currently derives its tools from an attached Code data source. EPMCDME-14563 adds an
optional `repository_url` / `branch` directly on the Git toolkit, so a toolkit can work without a data
source. Because Git tool names are suffixed with the name source (data source name vs. repository
name), changing that source renames every selected Git tool — which can break references in system
prompts and workflow steps. The feature therefore also needs a pre-save rename warning and a set of
validation error paths.

This document covers **only the frontend**, both scopes: FE-A (form fields, DTO, field errors) and
FE-B (rename modal, submit chain, missing-integrations extension). Backend work is out of scope.

Authoritative source: the Phase 0 contract attached to EPMCDME-14563
(`phase-0-contract-git-toolkit-repository.md`), plus `ticket-1`/`ticket-2`/`ticket-3` analyses and
`tickets-parallelization-plan.md`. Section references below (§1.3, §3.2, §5, §6) point at that
contract. Where this design departs from it, the departure is listed in
[Contract deltas](#contract-deltas).

## Scope

In scope:

- `repository_url` and `branch` fields on the Git toolkit in the **assistant form only**
- Type + DTO pass-through so the fields survive a save
- Inline validation error for `repository_url` from the backend's HTTP 400
- Pre-request rename warning modal (cases A, B and C) with Accept / Decline
- `MissingIntegrationsModal` extension for the new incomplete-configuration category

Out of scope:

- All backend work (model, validators, credential lookup, call-time wrapper, preview endpoint)
- Any JS reimplementation of tool-name generation (see Decision 5 below)
- `branch` validation — the contract resolves branch defaulting lazily at runtime (§7)
- Repository fields in the skill form or the workflow chat-config panel (see Decision 2)

## Key decisions

1. **Names always come from the backend.** No JS replica of `adapt_tool_name` / `split_git_url` /
   `sanitize_datasource_name`. The suffix logic includes a SHA256 hash fallback above the 64-char
   OpenAI tool-name limit; a frontend copy would drift from runtime. Contract decision log #5.
2. **Fields are gated to the assistant form.** `Toolkit.tsx` is rendered from three surfaces —
   `AssistantForm.tsx`, `pages/skills/components/SkillForm.tsx`, and
   `workflows/editor/configPanels/components/VirtualAssistantForm.tsx`. Only the assistant form maps
   toolkits through `transformAssistantToCreateDTO`, so rendering the fields unconditionally would
   show editable inputs in Skills and workflow config that silently discard input. Gating is an
   explicit `supportsGitRepository` prop defaulting to `false`, so a future surface has to opt in
   deliberately.
3. **The rename gate is a promise.** `confirmIfNeeded()` resolves `true`/`false`, keeping
   `handleFormSubmit` linear. It resolves `false` on unmount so the promise cannot dangle.
4. **Preview failure fails closed.** If `rename-preview` errors, the save is blocked with a retry
   toast. Failing open would save a silent tool rename, which is the exact harm ticket 2 exists to
   prevent. The contract does not specify this case.
5. **Cases A, B and C are all in scope.** `tickets-parallelization-plan.md` says FE-B does "cases A
   and B", but ticket 2's body, its verification scenario 3b, contract §5 and decision log #10 all
   mandate case C (clearing the URL to revert to the data source). The ownership table is stale.

## Architecture

Three layers, so that everything decision-shaped is testable without rendering:

- **Pure utilities** — URL normalization, rename detection. No React, no I/O.
- **Store / API** — `fetchRenamePreview`, plus propagating the structured save error.
- **UI** — fields, modals, and the submit-chain gate.

### Shared foundation — `src/utils/gitRepositoryUrl.ts` (new)

Both scopes need identical URL semantics: FE-A normalizes before sending, FE-B normalizes before
comparing saved vs. form (§1.3).

```ts
normalizeRepositoryUrl(raw?: string): string | undefined  // trim; strip trailing '/'; '' -> undefined
isSameRepositoryUrl(a?: string, b?: string): boolean      // host case-insensitive, path as-is
```

The host/path asymmetry is deliberate and comes from §1.3: repository paths are case-sensitive on
GitHub and GitLab, hostnames are not.

This module contains **no** repo-name extraction — see Decision 1.

## Component design — FE-A

Owns: `Toolkit.tsx`, `types/entity/assistant.ts`, `store/utils/assistants.ts`, the details screen.

### `src/types/entity/assistant.ts`

Add to `AssistantToolkit` (§1.2):

```ts
repository_url?: string
branch?: string
```

Optional, so existing assistants and older payloads are unaffected.

### `src/store/utils/assistants.ts`

`transformAssistantToCreateDTO` maps toolkits through an **explicit allow-list**. Both fields must be
added next to `settings` / `auto_credentials_lookup`, or the feature silently no-ops — the form would
hold the values and the request would drop them.

### `src/hooks/useToolkitSelection.ts`

Add `updateGitToolkitRepositorySettings(toolkit, patch)` alongside the existing `updateToolkitSetting`, following
the same immutable rebuild-the-list pattern. Values are normalized on write.

### `src/pages/assistants/components/AssistantForm/components/Toolkits/GitRepositoryFields.tsx` (new)

Renders the "Repository URL" and "Branch" inputs and the inline error. A separate component because
`Toolkit.tsx` is already 280 lines carrying three responsibilities (tool list, per-tool integrations,
toolkit integration); this would be a fourth.

- Renders only when `toolkit.toolkit === 'Git'` and `supportsGitRepository` is true
- Reads `gitRepositoryError` from `AssistantFormContext`; calls `clearGitRepositoryError()` on edit
- `branch` is free text with placeholder text indicating the provider default is used when empty

### `Toolkit.tsx`

Render `<GitRepositoryFields />` in the right-hand column, below the existing `IntegrationSelector`.
Accepts `supportsGitRepository`, defaulting to `false`.

### Threading the gate flag

The flag has to travel `AssistantForm.tsx` → `ToolsConfiguration.tsx` → `Toolkit.tsx`. Neither
intermediate file is assigned in the ownership table, and the one place that sets it to `true` is
`AssistantForm.tsx`, which is FE-B's file. Concretely:

- `ToolsConfiguration.tsx` — add the optional prop and forward it (FE-A, two lines)
- `AssistantForm.tsx` — pass `supportsGitRepository` (FE-B, one line)
- `SkillForm.tsx` and `VirtualAssistantForm.tsx` — untouched; they inherit the `false` default

`AvailableToolsSection` / `ExternalToolsSection` already spread `toolkitProps` into `Toolkit`, so they
need no change. FE-A's fields therefore depend on a one-line change in an FE-B file: sequence FE-A's
MR to include the forwarding and have FE-B's MR flip it on, or land the one-liner with FE-A by
agreement.

### `src/store/assistants.ts` — error propagation

`createAssistant` / `updateAssistant` currently do:

```ts
} catch (error: any) {
  return { error: error.message ?? 'Failed to update assistant', ... }
}
```

`api.put` rejects with a **cloned `Response`**, not an `Error`, so `.message` is `undefined` and the
generic fallback always wins — `details.code` and `details.field` never reach the form. Separately,
`api.handleError` runs `formatErrorMessage`, which does `JSON.stringify(details)` and appends it, so
the user would see raw JSON in a toast.

Fix, using the pattern already present in this file (`publishToMarketplace`):

- pass `{ skipErrorHandling: true }` so the global toast does not fire
- return the structured `errorResponse.parsedError` alongside the flat `error` string

### Assistant details screen

Display the active repository for a Git toolkit configured with `repository_url`.

## Component design — FE-B

Owns: `AssistantForm.tsx`, the new detection hook, `ConfirmationModal` usage,
`useMissingIntegrationsModal.ts`, `MissingIntegrationsModal.tsx`.

### `src/pages/assistants/utils/gitRenameDetection.ts` (new)

Pure. Takes the saved assistant and the form toolkits, returns a preview request payload or `null`.

Triggers (§5), only when editing an existing assistant and at least one Git tool is selected:

| Case | Condition | Old suffix source | New suffix source |
|---|---|---|---|
| A | Code data source saved, saved toolkit has no `repository_url`, form sets one | data source `context.name` | form `repository_url` |
| B | Saved toolkit has `repository_url`, form URL differs | saved `repository_url` | form `repository_url` |
| C | Saved toolkit has `repository_url` + assistant has a Code data source, form clears the URL | saved `repository_url` | data source `context.name` |

Returns `null` for: a new assistant; unchanged URL; URL cleared with **no** Code data source (that is
ticket 3's incomplete-configuration path); no Git tool selected; non-Git toolkits.

URL comparison goes through `isSameRepositoryUrl`, never string equality.

### `src/store/gitToolkit.ts` (new)

```
POST /v1/assistants/git/rename-preview
```

Request carries suffix *sources* — `old_datasource_name`, `old_repository_url`,
`new_repository_url`, `new_datasource_name`, `tool_names` — and the backend derives the names.
Response is `{ old_suffix, new_suffix, renames: [{ tool, old_name, new_name, changed }] }` (§4.3).
Endpoint errors use the same `GIT_REPO_*` shape as save, so the error mapping is shared with FE-A.

### `src/pages/assistants/hooks/useGitRenameWarning.ts` (new)

The promise-gate:

1. Run detection. `null` → resolve `true`, no modal, no request.
2. Fetch the preview. Failure → toast, resolve `false` (Decision 4).
3. No pair with `changed === true` → resolve `true`, no modal.
4. Show the modal. Accept → resolve `true`. Decline → revert, resolve `false`.
5. Unmount while pending → resolve `false`.

### `src/pages/assistants/components/GitRenameWarningModal.tsx` (new)

Wraps the existing `ConfirmationModal`, using its `children` slot for the old → new name list.
`confirmText="Accept"`, `cancelText="Decline"`. **No skip path** — unlike
`MissingIntegrationsModal`, which has "Skip and save" via `skip_integration_validation`.

### `AssistantForm.tsx`

Insert the gate between `prepareFormData()` and the existing submit call:

```ts
const values = prepareFormData()

const ok = await renameWarning.confirmIfNeeded({ assistant, toolkits, context: values.context })
if (!ok) {
  blockTransition()
  return
}

const result = await handleMissingIntegrationsSubmit(values)
```

Decline reverts `repository_url` in the `toolkits` state to the saved value — which in case C means
restoring the URL the author had cleared.

Also extend `AssistantFormContext` with `gitRepositoryError` and `clearGitRepositoryError()`. This
mirrors how `Toolkit.tsx` already receives field errors from `WorkflowContext.getToolIssue`
(an `{ error, onChange }` pair), and avoids drilling the error through `ToolsConfiguration`.

### `useMissingIntegrationsModal.ts`

- Extend `SubmitResponse.validation` with `incomplete_configuration?: IncompleteConfigurationIssue[]`
  where an issue is `{ toolkit, code, message }` (§3.3.2)
- Modal trigger becomes `has_missing_integrations || incomplete_configuration?.length`
- Extend `SubmitResponse` with structured `parsedError?: { message: string; details?: object }` so
  FE-A's field error can be bound (see Data flow)

### `MissingIntegrationsModal.tsx`

Render an incomplete-configuration warning section **without** an integration selector — it is a
configuration problem, not a credentials problem. Existing categories are unchanged.

## Data flow

```
handleFormSubmit                                    [FE-B]
  |- prepareFormData()
  |- 1. PRE-REQUEST  confirmIfNeeded()              [FE-B]
  |     |- gitRenameDetection(saved, form)          [FE-B, pure]
  |     |    \- isSameRepositoryUrl()               [shared util]
  |     |- null            -> resolve(true), no modal
  |     |- fetchRenamePreview()                     [FE-B]
  |     |- no pair changed -> resolve(true), no modal
  |     |- Decline         -> revert repository_url, resolve(false), STOP
  |     \- Accept          -> resolve(true)
  |- 2. REQUEST     handleMissingIntegrationsSubmit -> store.updateAssistant
  \- 3. RESPONSE
        |- 400 GIT_REPO_*   -> parsedError survives          [FE-A store change]
        |                      -> AssistantFormContext.gitRepositoryError
        |                      -> GitRepositoryFields renders it   [FE-A]
        |- 200 + validation -> MissingIntegrationsModal            [FE-B]
        \- 200 clean        -> success
```

Ordering guarantees from §6: the rename modal is always pre-request; ticket 3's modals are always
responses to the request; Decline issues no request at all; Accept-then-validation-error is a normal
sequential flow, not a conflict.

The 400 path crosses ownership three times — FE-A's store change carries the payload, FE-B's hook and
form relay it, FE-A's field renders it. That relay is why `SubmitResponse` needs a structured error
field in addition to today's flat `error?: string`.

## Error handling

| Response | Where shown | Form state |
|---|---|---|
| 400, known code, `details.field === 'repository_url'` | Inline under the field, text = `error.message` | Values kept, transition re-blocked |
| 400, unknown code or no `details.field` | Toast only | Values kept |
| 200 + `validation` | `MissingIntegrationsModal` | Values kept |
| `rename-preview` fails | Toast, save blocked | Values kept |

Backend codes (§3.2) and their user-facing messages are supplied by the API; the frontend does not
hardcode message text. It only branches on `details.code` being a known `GIT_REPO_*` value in order to
decide field-vs-toast placement.

Nothing is ever partially saved: a hard URL error means the assistant was not written.

## Testing

TDD throughout, following existing conventions in
`src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/`. The repo has no MSW,
so API mocking is `vi.mock` at the store boundary (`store/assistants`, `store/gitToolkit`).

**Pure units, no render:**

- `gitRepositoryUrl`: trailing slash, surrounding whitespace, empty string, host casing, path casing
- `gitRenameDetection`: cases A, B, C each trigger with the right payload; and each negative — new
  assistant, unchanged URL, URL cleared with no Code data source, no Git tool selected, non-Git
  toolkit

**Components:**

- `GitRepositoryFields`: renders for Git; does **not** render when `supportsGitRepository` is false
  (this is the regression guard for Skills and workflow chat-config); shows the inline error; clears
  it on edit
- `GitRenameWarningModal`: lists old → new pairs; Accept and Decline resolve correctly; asserts no
  skip control exists
- `MissingIntegrationsModal`: incomplete-configuration section renders without a selector

**Integration (`AssistantForm`, store mocked):**

- Decline → zero save requests, `repository_url` reverted (including the case C restore)
- Accept → save request fires
- 400 `GIT_REPO_URL_UNSUPPORTED` → inline field error, no navigation, values retained
- 200 + validation → missing-integrations modal
- Contract §6 scenario 7: Accept rename, then receive a 400 — both surfaces behave, neither blocks
  the other
- Unknown error code → toast only, no field error

## Phasing

Work order is forced by dependencies: shared util + types → FE-A → FE-B. Two MRs, FE-A first.

- **Phase 1 (now):** everything above, built and tested against mocks per contract §9. No backend
  required.
- **Phase 2:** integrate once backend ticket 1 merges. Swap mocks for the real API, run the browser
  scenarios from the ticket analyses.

`rename-preview` belongs to backend ticket 2, which is **last** in the 1 → 3 → 2 merge order, so
FE-B's modal stays mock-verified the longest. Because preview failure fails closed, shipping FE-B
before the endpoint exists would block saves — the live call must be gated behind the endpoint being
available.

## Contract deltas

To raise at the next sync. None of these block Phase 1.

| # | Delta | Impact |
|---|---|---|
| 1 | `store/assistants.ts` is assigned to nobody in the ownership table, but the §3.2 error path cannot work without changing it. (FE-A's "assistants.ts (DTO)" is `store/utils/assistants.ts`.) | Absorbed into FE-A |
| 2 | `details` as an object collides with `formatErrorMessage`, which `JSON.stringify`s it into the toast. Backend may prefer putting user text in `help`. | Worked around via `skipErrorHandling` |
| 3 | Ownership table says rename detection covers "cases A and B"; every other source mandates case C. | Building A, B, C |
| 4 | `useToolkitSelection.ts` is absent from FE-A's file list but is required for pass-through (named only in ticket 1's UI section). | Absorbed into FE-A |
| 5 | §3.2 asks for field error **and** toast from the same `message`, printing one sentence twice. | Showing it once at the field; toast only when unbindable. One-line reversal |
| 6 | Behaviour when `rename-preview` itself fails is unspecified. | Chose fail-closed |
| 7 | `Toolkit.tsx` is shared by the assistant form, skill form and workflow chat-config panel; the contract treats it as assistant-only. | Gated behind `supportsGitRepository` |
| 8 | §10 states the only shared FE-A/FE-B zone is the sequence contract, but `gitRepositoryUrl.ts` is a second one. | FE-A creates it, FE-B consumes |
| 9 | Gating the fields needs `ToolsConfiguration.tsx` (unassigned) to forward a prop and `AssistantForm.tsx` (FE-B) to set it, so an FE-A feature depends on an FE-B one-liner. | Sequenced; see "Threading the gate flag" |

## Non-goals

- Rewriting references to renamed tools in system prompts or workflow steps. The platform warns only;
  this is stated in ticket 2 and unchanged here.
- Save-time branch validation or network probing of repository URLs.
- Supporting Azure DevOps Repos, or self-hosted instances whose domain lacks a
  `github`/`gitlab`/`bitbucket` identifier. Both are rejected by design (decision log #2).
