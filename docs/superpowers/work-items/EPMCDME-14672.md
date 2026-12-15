# EPMCDME-14672: Git tools rename warning when switching between a data source and the toolkit repository (frontend)

**Type**: Task
**Status**: In Progress
**Jira**: ticket-unresolved:EPMCDME-14672 (adapter `codemie-jira-assistant` not available in this session — see History)

## Summary

When an author's change would rename an assistant's Git tools — adding a repository to the Git
toolkit while the tools currently come from a Code data source, changing the URL of an already
configured repository, or clearing the URL to fall back to the data source — show a confirmation
modal **before** the save request is sent, listing each affected tool as its human-readable
**label** plus its base technical **name** (e.g. `create_branch`). The platform doesn't rewrite
references to old tool names (system instructions, workflow steps) automatically — it only warns;
the author explicitly Accepts or Declines.

## Branch

`EPMCDME-14672_rename-warning-when-switching` (pre-existing, checked out)

## Linked Artifacts

- `C:\EPAM\EPM-SDAI\14462-jira-ticket.md` (source ticket text, external, ticket-number mismatch noted below)
- `C:\EPAM\EPM-SDAI\14462-frontend-git-tool-rename-warning.md` (dev doc, external)
- `docs/superpowers/runs/20260903-1158-EPMCDME-14672_rename-warning-when-switching/requirements.md`
- `docs/superpowers/specs/2026-09-03-epmcdme-14672-git-tools-rename-warning-design.md`

## History

| When | Event | Detail |
|------|-------|--------|
| 2026-09-03T11:58:00Z | work_item.created | Run 20260903-1158-EPMCDME-14672_rename-warning-when-switching started; user confirmed EPMCDME-14672 (branch name) is the correct ticket ID, superseding the 14462 numbering used in the source doc filenames |
| 2026-09-03T11:59:00Z | work_item.adapter_receipt | status: failed — `codemie-jira-assistant` skill (configured in `.ai-run/guides/project.md`) not present in this session's skill set; falling back to local ticket/dev-doc files as the requirements source. External sync: failed. |
| 2026-09-03T13:00:00Z | work_item.linked_artifact | design.md written (bounded-classification design, promise-bridge pattern) and approved by user in chat |
| 2026-09-10T08:30:00Z | work_item.implementation_change | Backend preview endpoint dependency removed: `previewGitRename` now computes the preview locally via `computeGitRenamePreview` (`src/pages/assistants/utils/gitToolNames.ts`), a client-side mirror of the backend Git tool naming (data-source name or `org/repo` suffix, sanitization, 64-char hash fallback, GitHub/GitLab/Bitbucket provider guard). No backend route needed; user-facing behavior unchanged. Design/plan/task specs updated to match. |
| 2026-09-10T09:45:00Z | work_item.implementation_change | Warning simplified: all Git tools of a toolkit share one alias suffix, so the rename decision is now a single sanitized-alias comparison (`willGitToolsBeRenamed`); the full-name mirror (`adaptToolName`, 64-char hash fallback) was deleted. The modal lists each affected tool as its human-readable label plus its base technical name (e.g. `create_branch`) instead of `old name → new name` URL pairs. Design/plan/task specs updated to match. |
| 2026-09-11T10:00:00Z | work_item.implementation_change | Review follow-up (comment/docs only): the `willGitToolsBeRenamed` ponytail comment and design §5 now document both divergence directions of the un-mirrored 64-char hash fallback — equal sanitized aliases with differing raw aliases can still rename once the limit triggers the fallback, and a sha256 collision can hide a rename. No behavior change. |
