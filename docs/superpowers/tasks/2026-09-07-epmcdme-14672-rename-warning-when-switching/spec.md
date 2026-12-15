# EPMCDME-14672: Git repository rename warning

## Goal

Validate the existing assistant-edit flow that warns when changing the Git
repository or switching between a saved Code data source and a Git toolkit
repository. The warning must be based on the saved assistant and the current
form state, decide whether the selected Git tools will be renamed by comparing
the old and new alias suffixes locally, and gate the established save pipeline
only when the aliases differ.

## Behavior

- Existing assistants with selected Git tools are checked before the normal
  missing-integration and save flow. New assistants and forms without selected
  Git tools continue without a preview.
- Detect repository URL changes, including adding a URL, changing a URL, and
  clearing a URL when the saved Code data source/repository state makes the
  transition relevant.
- Compare repository URLs using the existing normalization rules so equivalent
  trimmed, trailing-slash, and `.git` forms do not produce a warning.
- Send the saved/new repository or data-source names and the selected Git tool
  names and labels to the local rename check (`willGitToolsBeRenamed` in
  `src/pages/assistants/utils/gitToolNames.ts`, exposed through the store's
  `previewGitRename`). All Git tools of a toolkit share one alias suffix, so a
  single sanitized-alias comparison decides whether the tools rename; the
  result maps to display pairs of the tool's human-readable label and its base
  technical name (e.g. `create_branch`), which is what prompt authors reference.
- The rename decision is computed locally from the alias rules the backend
  applies when exposing Git tools; there is no network call and no fail-open
  path. The only failure mode is a bug in the alias logic.
- When the aliases differ, show the shared confirmation modal listing each
  affected tool as label + base name. Accept resumes the existing save and
  missing-integration behavior. Decline blocks the save and restores the saved
  assistant toolkit state. A completed decision clears pending/in-flight state
  so a later submit can retry.
- Preserve behavior for edit, chat-configuration, and other existing
  `AssistantForm` callers, including save callbacks and missing-integration
  handling.

## Acceptance criteria

1. URL added, changed, and cleared transitions are detected only for an existing assistant and relevant selected Git tools.
2. Switching between a saved Code data source and a Git repository produces the correct preview candidate in both directions.
3. Equivalent normalized repository URLs do not request or display a rename warning.
4. Only selected Git tools are listed, each as its human-readable label plus its base technical name; full generated names (suffix, hash fallback) are not displayed.
5. The local rename decision must mirror the backend alias rules (data-source name or `org/repo` suffix, sanitization, GitHub/GitLab/Bitbucket provider guard); a divergence between the alias rules and the backend is the only failure mode and must be caught by the `gitToolNames` unit tests, not by runtime error handling.
6. Accept continues the original submit flow; decline prevents save and restores the saved toolkit state.
7. Existing edit and chat-configuration AssistantForm save/missing-integration flows remain intact.
8. Reinstall-backed typecheck, lint, focused rename tests, and relevant unit/integration gates pass; the rendered modal and real endpoint contract are validated before handoff.

## Non-goals

- No API endpoint, response contract, feature flag, route, dependency, or deployment change. The preview is computed entirely on the client.
- No broad repository URL canonicalization beyond the established normalization behavior.
- No redesign of the confirmation modal, toolkit editor, missing-integration modal, or AssistantForm save pipeline.
- No support for multiple simultaneous rename candidates or ambiguous multiple Code contexts unless the backend contract requires it.
- No browser end-to-end suite or backend implementation in this frontend change; those are validation dependencies.

## Open risks

- The detector currently submits one candidate and takes the first Code context; multiple Git toolkits or Code contexts could be ambiguous.
- URL variants such as SSH/scp syntax, default ports, or provider aliases may be semantically equivalent but remain outside normalization.
- The client-side alias rules (`gitToolNames.ts`) mirror the backend suffix derivation (`sanitize_datasource_name`, `get_repo_name_from_link`, provider identifiers) but not the full name construction (`adapt_tool_name`, `generate_tool_hash`) — the decision only needs the alias, and the display shows the base name. If those backend functions change, the alias rules must be updated in lockstep or the decision will diverge from what the backend actually exposes.
- Toolkit restoration on decline needs validation for all production callers, especially chat/configuration and clone/template paths.
- Existing form tests are unit-heavy and may not expose modal accessibility or a save retry after decline.
