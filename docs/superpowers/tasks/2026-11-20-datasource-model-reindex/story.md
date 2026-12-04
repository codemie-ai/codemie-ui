---
schema_version: 1
id: datasource-model-reindex
mode: single
repository: codemie-ui
children: []
---

# Embedding Model Changes Require Explicit Reindex — Story

**Date**: 2026-11-20
**Status**: Approved
**Architecture review**: intent, 2026-11-20, 916bdadc2028
**Ticket**: EPMCDME-16405 (UI requirements documented locally; no separate Jira ticket)

---

## Context

- EPMCDME-16405 adds backend support for changing the embedding model on Jira, Xray, Azure DevOps Wiki, Azure DevOps Work Item, XWiki, Git FAQ, and Google data sources; a changed model requires a full reindex.
- The edit page fetches datasource details from the backend. For legacy records without a stored model, the current form can substitute a locally selected default that is not guaranteed to match the backend's effective default.
- Jira, Xray, Azure DevOps Wiki, and XWiki already expose both a model picker and Save & Reindex on Edit.
- Azure DevOps Work Item and Git FAQ expose the model picker but not Save & Reindex; Google exposes Save & Reindex but not its model picker on Edit.
- The UI already has separate Save and Save & Reindex actions, so the gap is their per-datasource availability and the model-change guard—not a new editing flow.

---

## Complexity

**Size**: M (17/36) · **Recommended flow**: sdlc-standard

Seven datasource variants couple Edit eligibility, shared form submission, legacy model handling, and API error presentation; changed-model and validation-error paths lack matching UI test coverage.

---

## Story

**As a** user managing data sources, **I want** to change an embedding model only through an explicit Save & Reindex action **so that** the reindexed vectors use the selected model without making unrelated edits trigger a full reindex.

---

## Background

EPMCDME-16405 makes embedding-model changes available for seven datasource types, but those changes are only valid when a full reindex runs. The Edit experience is inconsistent: Azure DevOps Work Item and Git FAQ lack Save & Reindex, while Google lacks the model picker there. Since the UI receives the current model from backend datasource details, it can prevent an ordinary Save from submitting a changed model without the required explicit reindex action.

---

## Acceptance Criteria

- [ ] Given a user edits a Jira, Xray, Azure DevOps Wiki, Azure DevOps Work Item, XWiki, Git FAQ, or Google data source, when the Edit form loads, then the form provides an embedding-model picker; it shows the stored model when present and “Using server default” when the saved model is unset.
- [ ] Given a datasource is eligible for full reindex and the user has WRITE permission, when the user opens Edit for any of the seven datasource types (including by direct URL), then Save & Reindex is available; it is not shown when the datasource is ineligible or the user lacks WRITE permission.
- [ ] Given an eligible datasource's embedding model has changed, when the user explicitly selects Save & Reindex, then the selected model is saved and a full reindex runs using that model.
- [ ] Given a datasource has a stored embedding model and the user selects a different model, when the user chooses ordinary Save, then the UI blocks submission and explains that Save & Reindex is required; ordinary Save does not silently trigger a full reindex.
- [ ] Given a datasource has no stored embedding model, when the user leaves the picker untouched or clears it and chooses ordinary Save, then the request leaves the model unchanged; when the user selects a model and chooses ordinary Save, then the UI lets the backend validate it, accepts it without reindex if it matches the backend default, and clearly explains that Save & Reindex is required if the backend rejects it.
- [ ] Given the embedding model is unchanged, when the user saves other datasource edits, then the existing per-datasource reindex behavior is preserved and no new full-reindex requirement is imposed.
- [ ] Given a Save & Reindex attempt fails, when the user later reverts the model to its current value and saves an edit that otherwise does not require reindexing, then the ordinary Save does not inherit a stale full-reindex request from the failed attempt.

---

## Out of Scope

- Changing the backend validation or request contract introduced by EPMCDME-16405.
- Changing existing reindex behavior for edits unrelated to the embedding model.
- Changing embedding-model editing for Confluence, File, SharePoint, or datasource types outside EPMCDME-16405.
- Changing standalone list or details-page reindex actions.
- Automatically starting a full reindex from ordinary Save.

---

## Decisions

- D1: Which Jira ticket is the intended reference? → EPMCDME-16405 — user
- D2: Should full reindex be required only for model changes, while unrelated edits keep their current behavior? → Yes; require reindex only for model changes and preserve existing behavior for other edits — user
- D3: How should ordinary Save behave when the model changed, given the UI fetches the current model from the backend? → Block with a clear explanation and require an explicit Save & Reindex action — user
- D4: How should Save & Reindex eligibility on Edit be applied? → Require completed/failed status and WRITE permission, including for direct URLs; do not use the standalone-action exception — proposed by PO: architecture review
- D5: How should the UI handle a legacy datasource with no stored model when it cannot know the backend's effective default? → Show “Using server default”; leave untouched or cleared selections as a no-op; submit an explicitly selected model on ordinary Save for backend validation and show a clear reindex-required message if it is rejected — user
- D6: Who confirms the EPMCDME-16405 backend contract is deployed before the UI path is released? → The release/deployment owner confirms the deployed backend version — user
- D7: Should the UI work be tracked as a separate Jira ticket? → No; keep it under EPMCDME-16405, document the UI requirements in this local story file, and deliver through the two related MRs — user

---

## Open Questions

- None

---

## Constraints

- Do not expose the new model-change path until EPMCDME-16405's update contract is confirmed deployed to the target environment.
- Backend and UI changes stay under EPMCDME-16405 and are delivered through two MRs; the release/deployment owner confirms the deployed backend version. This local story file is not a separate Jira ticket.
- Preserve existing datasource-specific reindex eligibility and non-model reindex behavior.
- This story changes only `codemie-ui`; `codemie-EPMCDME-16405` is a read-only contract and implementation reference.

---

## Sources

- `../codemie-EPMCDME-16405/docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/spec.md` · repository, Problem, Behavior, Acceptance Criteria, Non-goals
- `../codemie-EPMCDME-16405/docs/superpowers/tasks/2026-11-19-epmcdme-16405-embedding-model-all-datasources/plan.md` · repository, Global Constraints
- `src/pages/dataSources/DataSourceEditPage.tsx` · datasource details loading and Edit actions
- `src/pages/dataSources/components/DataSourceForm/utils/mapDetailsToFormValues.ts` · mapping the backend model to the Edit form
