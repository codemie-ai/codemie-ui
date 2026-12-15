# Design — EPMCDME-14672: Git tools rename warning when switching between a data source and the toolkit repository

**Run**: `docs/superpowers/runs/20260903-1158-EPMCDME-14672_rename-warning-when-switching/`
**Classification**: Bounded (existing flow, one component's submit chain; no new subsystem, no changed public interfaces)
**Status**: Approved (user, 2026-09-03)

## Goal

Before an assistant save request is sent, detect when the save would rename a Git tool during the
**Code data source → configured repository** transition and show a confirmation modal listing
each affected tool as its human-readable **label** plus its base technical **name** (e.g.
`create_branch`). Accept continues the save; Decline reverts the toolkits field and cancels the
save. The frontend detector also contains the repository URL change and URL-clear shapes as
deferred compatibility cases, but they are not part of the v1 backend contract. See
`docs/superpowers/runs/20260903-1158-EPMCDME-14672_rename-warning-when-switching/requirements.md`
for the original acceptance criteria (Cases A/B/C) — not restated here.

## Components

### 1. Promise bridge — `useRenameConflictCheck` hook

No promise-resolved-via-ref pattern exists in this codebase (`useMissingIntegrationsModal.ts` is
state-driven, not awaited). New hook, colocated with `AssistantForm`:

```ts
function useRenameConflictCheck() {
  const resolveRef = useRef<(v: 'accepted' | 'declined') => void>()
  const [pending, setPending] = useState<RenamePair[] | null>(null)

  const checkForRenameConflict = useCallback(
    async (assistant, toolkits, handleToolkitsChange): Promise<'accepted' | 'declined'> => {
      const candidates = detectRenameCases(assistant, toolkits)
      if (!candidates.length) return 'accepted'

      const { renamed, pairs } = previewGitRename(candidates[0]) // computed locally, never throws
      if (!renamed) return 'accepted'

      setPending(pairs)
      return new Promise(resolve => {
        resolveRef.current = (v) => {
          if (v === 'declined') handleToolkitsChange(assistant.toolkits)
          setPending(null)
          resolve(v)
        }
      })
    },
    [],
  )

  return {
    pending,
    onAccept: () => resolveRef.current?.('accepted'),
    onDecline: () => resolveRef.current?.('declined'),
    checkForRenameConflict,
  }
}
```

`AssistantForm.tsx` calls the hook once, renders `ConfirmationModal` next to the existing
`MissingIntegrationsModal` site (~line 922) driven by `pending`, wired
`confirmText="Accept"` / `cancelText="Decline"` / `onConfirm={onAccept}` / `onCancel={onDecline}`.

### 2. Detection module — `src/pages/assistants/utils/checkForRenameConflict.ts`

Pure functions, same shape as `compareFormData.ts`:

- `detectRenameCases(savedAssistant, formToolkits): RenamePair[]` — implements Cases A/B/C from
  requirements.md § Context: compares the saved `assistant.context`/`assistant.toolkits` against
  the form's `toolkits` state (never the form's editable `context`), using the first
  `ContextType.CODE` entry when multiple exist, normalized URL comparison for Case B.
- `RenamePair = { toolkitId: string, label: string, name: string }` — `label` is the tool's
  human-readable label (backend `Tool.set_label`, already present on `formGitToolkit.tools`);
  `name` is the base technical name (e.g. `create_branch`) that prompt authors reference. Full
  generated names (with suffix or hash) are deliberately not shown.

### 3. Type gap — local augmentation, not a shared-type edit

`AssistantToolkit` has no `toolkit_config` field on this branch (sibling branch EPMCDME-14461's
frontend half hasn't merged). Editing the shared type risks a merge conflict with that branch.
Local type in the detection module instead:

```ts
type ToolkitWithConfig = AssistantToolkit & { toolkit_config?: { repository_url?: string } }
```

Cast only at the read site (`(toolkit as ToolkitWithConfig).toolkit_config?.repository_url`).
Delete this alias once EPMCDME-14461 merges and the field lands on the shared type.

### 4. Rename decision — `store/assistants.ts` + `utils/gitToolNames.ts`

No backend endpoint is needed: all Git tools of a toolkit share **one alias suffix**, so the tool
names change if and only if the sanitized aliases differ. `previewGitRename` in
`store/assistants.ts` delegates to `willGitToolsBeRenamed` (`src/pages/assistants/utils/gitToolNames.ts`),
which compares `sanitizeDatasourceName(oldAlias)` against `sanitizeDatasourceName(newAlias)` where
the alias is the `org/repo` from the repository URL (supported providers) or the Code data source
name otherwise:

```ts
export function previewGitRename(candidate: RenameCandidate): { renamed: boolean; pairs: RenamePair[] } {
  const renamed = willGitToolsBeRenamed(candidate)
  return {
    renamed,
    pairs: renamed
      ? candidate.tool_names.map((name, index) => ({
          toolkitId: TOOLKITS.Git,
          label: candidate.tool_labels[index] ?? name,
          name,
        }))
      : [],
  }
}
```

The alias rules must stay in sync with the backend functions they replicate (see §5). The only
failure mode is a bug in the alias logic, not a network error, so there is no fail-open path.

### 5. Why no backend endpoint (replaces the proposed v1 API contract)

The earlier revision of this design proposed `POST /v1/assistants/git/rename-preview`. That
endpoint is no longer needed: the rename decision requires no credentials and no repository
access, only the alias rules below, mirrored from the backend (`codemie/src/codemie/agents/utils.py`
`sanitize_datasource_name`, and `codemie_tools/git/utils.py get_repo_name_from_link`):

- Tool alias suffix = the **sanitized Code data source name** (data-source path) or the
  **`org/repo` path from the repository URL** (toolkit-direct path). Sanitizing lowercases,
  replaces `[^a-z0-9_-]` with `_`, and strips leading/trailing underscores (Python `strip("_")`
  is two-sided).
- Provider guard: toolkit-direct naming applies only to GitHub/GitLab/Bitbucket URLs; Azure
  DevOps (`dev.azure.com`) keeps the data-source route, so an alias for it cannot be computed
  from the URL alone and the check reports a rename (the tools fall back to their bare base
  names).

The full name construction (`adapt_tool_name`, the 64-char limit and the `sha256(alias) % 1e8`
hash fallback) is **not mirrored**: it only affects the generated display names, which the modal
no longer shows. The decision needs only the alias comparison, because every Git tool of the
toolkit shares the same suffix — if the aliases are equal, no tool name changes. (Edge case:
the fallback hashes the *raw* alias, so aliases that sanitize identically but differ raw can
still rename on the backend once the 64-char limit triggers the fallback, and a sha256
collision can hide a rename; a backend rename-preview endpoint is the upgrade path if that
ever matters.)

**Maintenance risk:** the alias rules are a copy of backend logic. If `sanitize_datasource_name`,
`get_repo_name_from_link`, or the provider identifiers change on the backend, `gitToolNames.ts`
must be updated in lockstep or the decision will diverge from the names the backend actually
exposes.

### 6. Submit-chain wiring — `AssistantForm.tsx` `handleFormSubmit`

Insert between `prepareFormData()` and `handleMissingIntegrationsSubmit(values)` (current line
~413-424):

```ts
const values = prepareFormData()
const outcome = await checkForRenameConflict(assistant, values.toolkits, handleToolkitsChange)
if (outcome === 'declined') return
const result = await handleMissingIntegrationsSubmit(values)
```

Uses `values.toolkits` (from `prepareFormData()`), not a captured closure variable, per
requirements.md's stale-state warning. The two modals are sequential, not mutually blocking: an
Accept here falls through to the existing missing-integrations chain unchanged.

## Error handling

There is no network call in the rename-decision path, so there is no fail-open branch. The only
failure mode is a bug in the alias logic (see §5 maintenance risk); the backend save path
remains authoritative for the names it actually exposes.

## Testing

- `AssistantForm/__tests__/AssistantForm.test.tsx` (new — no existing test file for this
  component): `vi.mock('src/store/assistants')` for `previewGitRename`. Cases: A, B, C detection;
  name-list rendering; Decline reverts toolkits + blocks save; Accept continues to save; no warning
  when URL unchanged; no warning for a new (unsaved) assistant.
- `utils/__tests__/checkForRenameConflict.test.ts` (new): unit coverage of `detectRenameCases` for
  each case, including the multiple-Code-data-source (first-entry) rule and normalized URL
  comparison.
- `utils/__tests__/gitToolNames.test.ts` (new): locks the alias rules against the backend —
  sanitizing, `org/repo` extraction, provider guard, and the alias-comparison rename decision
  (including the sanitization-equivalent no-rename case).
- `store/__tests__/assistants.renamePreview.test.ts` locks the `RenameCandidate` → `RenamePair`
  mapping produced by the local computation.

## Out of scope

Unchanged from requirements.md: repository field/DTO pass-through (ticket 1, merged separately),
URL validation errors (ticket 3 / EPMCDME-14463), missing-integrations modal behavior, no-data-
source/no-repo cases, and repository URL change/clear behavior until product ownership confirms
those cases. No backend endpoint is required for this feature anymore.
