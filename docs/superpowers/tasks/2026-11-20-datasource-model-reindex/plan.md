# Datasource Model Reindex Implementation Plan

> **For agentic workers:** Implement task by task using the repository guides; do not implement as part of this planning run.

**Goal:** Allow explicit model changes with full reindex on the seven EPMCDME-16405 Edit forms.

**Architecture:** Use the existing form, update handlers and store PUT. Compare with saved details; the backend decides the effective default for legacy records.

**Tech Stack:** React, TypeScript, React Hook Form, Valtio.

**Requirements:** `docs/stories/2026-11-20-datasource-model-reindex/story.md`; research: `docs/superpowers/tasks/2026-11-20-datasource-model-reindex/technical-analysis.md`.

## Acceptance criteria

- All seven Edit forms show the stored model, or “Using server default” if unset, and allow selection.
- Save & Reindex is shown for each of the seven only with WRITE and completed/failed status, including direct URLs.
- Explicit Save & Reindex sends the selected model with full reindex enabled and incremental reindex disabled.
- Ordinary Save blocks a different selected model when a stored model exists, explaining Save & Reindex is required.
- For an unset stored model, untouched or cleared input leaves it unchanged; ordinary Save sends a selection for backend validation and explains Save & Reindex on the specific rejection.
- Unchanged models preserve existing non-model reindex behavior, including Git FAQ source changes.
- Failed or invalid Save & Reindex attempts cannot make a later ordinary Save inherit full reindex.
- The release/deployment owner confirms the backend contract is deployed to the target environment before the new path is exposed.

## Global constraints

- Work only in `codemie-ui`; backend checkout is read-only. Preserve dirty work; add no dependencies.
- Do not alter Confluence, File, SharePoint or other excluded types' model-editing behavior, standalone list/details reindex actions, or backend contracts.
- Do not automatically reindex on ordinary Save for a model change; preserve existing non-model reindex behavior.
- Backend deployment is **unconfirmed**. Hold exposure until the release owner confirms the EPMCDME-16405 contract is deployed in each target environment.
- Before trusting tests or type-checking, reinstall the locked dependencies with `npm ci`; preserve unrelated work and do not regenerate the lock file. Run gates one at a time, reporting each result.
- Use test-first per task: add a focused behavior test, run it and observe the expected assertion failure before implementation, then rerun it to green. Passing pre-existing-behavior cases are characterization, not evidence of RED.
- Use Vitest/React Testing Library and the existing integration helpers; keep real form, store and API behavior, mocking external fetch responses only where practical. Use co-located `__tests__` files and clean up after each test.
- The calling flow owns full-suite and other quality gates after implementation; run `npm test` there and quote the `Test Files` line. A failed import is unverified, not passed. No git operations or validation-report document.

## Review focus — test coverage

- Test seven types with stored and unset models, including a stored model missing from options (Task 2).
- Test direct URLs across WRITE/no-WRITE and completed/error/in-progress states (Task 1).
- Test ordinary Save versus Save & Reindex, Git FAQ source edits and legacy clearing (Tasks 2–3).
- Test failed reindex and backend rejection versus unrelated failures (Tasks 3–4).
- Characterize excluded types and standalone callers; the release gate remains unconfirmed (Tasks 1–3).

### Task 1: Make Edit reindex eligibility complete and permission-aware

**Files:** Modify `src/pages/dataSources/DataSourceEditPage.tsx:28-67,104-125`; create `src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx`; reuse `src/pages/dataSources/utils/__tests__/dataSourceUtils.test.ts`.

**Test-first: yes —** direct-URL Edit for completed Azure DevOps Work Item and Git FAQ with WRITE must display Save & Reindex; currently it does not.

- [ ] Add table-driven direct-URL page cases for all seven: WRITE plus completed or error shows the action; no WRITE or in-progress hides it, including a platform source without WRITE. Characterize excluded types' existing Edit eligibility; reuse existing standalone reindex dispatch coverage without changing it. First run the new missing-action cases and confirm assertion failures.
- [ ] Extend the Edit predicate for Azure DevOps Work Item and Git FAQ; for the seven types require `canEdit(item)` from `src/utils/entity.ts` and `completed || error`. Keep other types' eligibility unchanged; don't reuse the standalone platform exception. Ensure the header memo updates with eligibility.
- [ ] Run `npm test -- --project integration src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx` and confirm the focused cases pass.
- [ ] Run `npm test -- --project unit src/pages/dataSources/utils/__tests__/dataSourceUtils.test.ts` separately and confirm standalone dispatch remains unchanged.

### Task 2: Preserve and display the saved or server-default model

**Files:** Modify `src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:237-274,541-558`, `src/pages/dataSources/components/DataSourceForm/IndexTypeField/shared/EmbeddingsModelField.tsx:24-44` and `src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx`; refer to `src/pages/dataSources/components/DataSourceForm/utils/mapDetailsToFormValues.ts:42-56` and `IndexTypeField/IndexTypeGoogle.tsx:62-127`.

**Test-first: yes —** Google Edit must show its model picker and a legacy source must show “Using server default” rather than a UI-selected model; both currently fail.

- [ ] Add seven-type Edit cases showing stored values and unset “Using server default”, including a saved model absent from options; verify Google Edit does not expose create-only fields and characterize Google Create and excluded types. For untouched and selected-then-cleared legacy input, assert ordinary Save sends an omitted or empty `embedding_model`. Run the new Google and legacy cases and confirm expected assertion failures.
- [ ] On Edit for the seven types, retain `embeddings_model` or empty through initialization and resets; never substitute a UI default. Show “Using server default” for an empty legacy selection and permit clearing a selection. Do not imply clearing a stored model changes it: the backend treats empty as unchanged. Display a stored model even if absent from options. Render only the existing model field for Google Edit, not its create-only integration/link fields; preserve Create and excluded types.
- [ ] Run `npm test -- --project integration src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx` and confirm the focused cases pass.

### Task 3: Guard ordinary Save and make reindex intent non-sticky

**Files:** Modify `src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:203-234`, `src/pages/dataSources/components/DataSourceForm/IndexTypeField/shared/EmbeddingsModelField.tsx:24-44`, and `src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx`; refer to `hooks/useCreateIndex.ts:50-81,91-132,216-236` and `src/store/dataSources.ts:279-289`.

**Test-first: yes —** ordinary Save with a different stored model must block without a PUT, and a failed reindex followed by revert and Save must not send `full_reindex=true`; both currently fail.

- [ ] For all seven types, exercise ordinary Save with a changed stored model (no PUT, accessible explanation), unchanged-model metadata edits, and explicit Save & Reindex (selected `embedding_model`, `full_reindex=true`, `incremental_reindex=false` in the actual PUT). Include Git FAQ source-change ordinary Save with unchanged versus changed model. Simulate failed reindex, revert model, then ordinary Save and assert `full_reindex=false`; cover validation/health-check failure as well. Run changed-model and stale-flag cases and confirm expected failures; characterize existing unrelated/excluded behavior separately.
- [ ] For the seven Edit types, compare a nonempty selected model with original `index.embeddings_model` before health check/update: if a stored model exists and differs, block ordinary Save with accessible field error “Use Save & Reindex to change the embedding model.” Wire the React Hook Form error into `EmbeddingsModelField` so it is announced. If unset, submit an explicit selection for backend validation; empty is a no-op. Explicit Save & Reindex sends the model and `full_reindex=true`, incremental false. Await create/update; scope reindex intent to the submission, clearing on ordinary Save and in `finally` after reindex, including validation, health-check, API failure and success. Don't bypass the guard for Git FAQ source changes; otherwise retain its source-change behavior.
- [ ] Run `npm test -- --project integration src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx` and confirm the focused cases pass.

### Task 4: Explain the backend's legacy-model rejection

**Files:** Modify `src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:91-171,216-236,287-297,330-453`, `src/store/dataSources.ts:95-117,279-289`, `src/pages/dataSources/components/DataSourceForm/IndexTypeField/shared/EmbeddingsModelField.tsx:24-44`, and `src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx`; refer to `src/utils/api.ts:121-135,510-516`.

**Test-first: yes —** a legacy explicit model rejected by the backend's model-specific 422 must leave Edit open and show the Save & Reindex field error; currently this specific error is not surfaced on the field.

- [ ] Test seven-type legacy ordinary Save with an explicit selection: a backend success for its effective default closes normally with no full reindex; the specific 422 keeps the form open, gives an accessible Save & Reindex explanation, and clears it on change/retry. Assert another 422, a server error, and a network failure aren't mislabeled and retain existing failure handling; no duplicate toast for the specific rejection. Run the specific-422 cases and confirm the expected field-error failure.
- [ ] For the seven Edit handlers, pass legacy ordinary-Save context into `updateKBIndex` when an explicit model is selected and none is stored. In that context use `skipErrorHandling` and preserve HTTP status and parsed message through the store; restore normal store notification for nonmatching HTTP errors and existing network-failure behavior. Match only 422 with message “Changing the embedding model requires a full reindex”; keep the form open and surface “Use Save & Reindex to change the embedding model” via the accessible field error from Task 3; don't also toast this rejection. Leave other calls unchanged. Clear the field error on selection change or new submit.
- [ ] Run `npm test -- --project integration src/pages/dataSources/__tests__/DataSourceEditPage.integration.test.tsx` and confirm the focused cases pass.

## Negative-constraint pass

- Tasks 1–4 are restricted to the seven types for new behavior; Task 1 retains other Edit eligibility, and Tasks 2–4 retain excluded types' model behavior.
- Tasks 3–4 do not automatically reindex model changes on ordinary Save, and preserve unrelated reindex behavior and standalone callers.
- All tasks leave the backend, dependency manifests/lock file, unrelated dirty work and git untouched; the release-owner confirmation gate prevents exposure before the backend contract is deployed. Tests are now explicitly requested.
