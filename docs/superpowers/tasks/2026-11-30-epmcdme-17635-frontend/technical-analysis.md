# Technical Research

**Task**: admin models management retire status (EPMCDME-17635)
**Generated**: 2026-11-30
**Research path**: filesystem

---

## 1. Original Context

Implement EPMCDME-17635 (Model retirement, frontend, codemie-ui). Backend is done. Full requirements: ticket at /Users/tengizi_chilingarashvili/projects/codemie-dev/docmie-dev/tickets/EPMCDME-17635/ticket.md (ACs AC1-AC10, decisions D1-D6) and backend contract + code map at /Users/tengizi_chilingarashvili/projects/codemie-dev/docmie-dev/tickets/EPMCDME-17635/frontend-instructions.md. Read both. Summary: add 'retired' to ModelStatus; per-row "..." actions menu on the Models management page with "Retire model" only for Deprecated chat non-router models; retire popup (target = Enabled chat non-router models excluding source, confirm disabled until chosen, progress state, image-generation warning when source supports it and target doesn't); POST v1/admin/llm/{base_name}/retire {target_model}; show migrated assistants/workflows/skipped workflows; Retired rows read-only (selector, bulk, draft); retire is immediate, not in the draft; decided: show Retired rows by default, DISABLE Retire while the row has a draft edit, image-generation warning only; verify user-facing selectors tolerate 'retired'.

---

## 2. Codebase Findings

### Existing Implementations
All under `src/pages/settings/administration/` unless noted.
- `ModelsManagementPage.tsx` (~290 lines): `columnDefinitions` (select, model, provider, capabilities, cost, status), `customRenderColumns`, summary line counting `disabled`/`deprecated`, `Table` with `isRowSelectable={isModelStatusEditable}`, `pageSelectableModels` uses same predicate. No actions column.
- `hooks/useModelsSettingsDraft.ts`: loads `adminModelsStore.indexModels()` + `fetchGlobalDefault()` once in a mount effect, builds `draft`/`initialDraft` (`statuses` map per editable model). Exposes `models` (catalog merged with draft statuses), `changedModelNames` (Set of rows whose draft differs from initial), `changeStatuses`, `saveChanges`. There is no reload function exposed; the effect runs only on mount.
- `utils/modelsSettingsDraft.ts`: `isModelStatusEditable = routerType !== 'switchyard'` (drives selectability, draft membership, `isSelectableDefaultModel`). `toModelsSettingsDraft`, `modelsWithDraftStatuses`, `updateDraftStatuses`.
- `components/ModelStatusBadge.tsx`: `STATUS_CONFIG: Record<ModelStatus,...>` with `FALLBACK_CONFIG` ("Unknown").
- `utils/modelStatusDescriptions.ts`: `Record<ModelStatus,string>` (enabled/deprecated/disabled).
- `components/ModelStatusSelector.tsx`: `STATUS_OPTIONS` (enabled/disabled/deprecated); has `disabled` prop; value template shows badge.
- `components/ModelsManagementFilters.tsx:36`: local `STATUS_OPTIONS` list (needs Retired). `utils/modelsFilters.ts`: `statuses: ModelStatus[]` filter, `filterAdminModels`.
- `components/ModelsBulkActions.tsx`: Enable/Disable/Deprecate on `selectedModels`.
- `components/ProviderActions.tsx`: pattern to copy: `NavigationMore hideOnClickInside renderInRoot items contextId` + `ConfirmationModal` (props: visible, onCancel, header, message, confirmText, confirmButtonType, onConfirm, children). `contextId` built via `@/utils/ariaIds`.
- `store/adminModels.ts` (Valtio `proxy`): `indexModels()` (GET `v1/admin/llm/status`, **filters `model.enabled`**, maps to `AdminModel`), `setModelStatus`, `bulkSetModelStatus`, module-private `defaultErrorMessage` (reads `body.detail`, `body.error.details`, `body.error.message`, else statusText). Uses `api` and `toaster`.
- `types/entity/adminModel.ts`: `AdminModel` (modelType `'chat'|'embedding'` only; has `routerType`, `supportsImageGeneration`, `status`, `label`), `AdminModelCatalogItem`, `BulkStatusOutcome`. `types/entity/configuration.ts:22`: `ModelStatus = 'enabled'|'disabled'|'deprecated'`; also used by `ModelOption.status` (user-facing).

### Architecture and Layers Affected
Types, store (Valtio), page + hook (draft state), presentational components (badge, selector, filters, bulk actions, new actions menu + retire modal), utils. No routing or backend change.

### Integration Points
New call `api.post('v1/admin/llm/${encodeURIComponent(baseName)}/retire', { target_model })`; response `data: {assistants_updated, assistant_configurations_updated, workflows_updated, workflows_skipped}` (do not show configurations count). Existing PUT status returns 409 for Retired; bulk reports per-item failure.

### Patterns and Conventions
Valtio store methods on proxy using `this`; toaster for transient messages; menu + confirm per `ProviderActions`; modal guide `.ai-run/guides/patterns/modal-patterns.md`. License header on every file. Per AGENTS.md: write tests only when requested (the ticket instructions explicitly list tests, so they are requested here); run quality gates one at a time.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (architecture, components, development, patterns, testing, etc.); relevant: `patterns/modal-patterns.md`, `patterns/state-management.md`, `testing/testing-patterns.md`, `quality-gates.md`, `standards/git-workflow.md`. The external instructions file is the main design source.

### Architectural Decisions
Ticket D1-D6 (Retire only for Deprecated chat models; targets Enabled; retire immediate, not drafted; failure keeps Deprecated; skipped count shown). Task adds: Retired rows shown by default; Retire disabled while the row has a draft edit; only the image-generation warning.

### Derived Conventions
Read-only rows render as `ModelStatusBadge` (existing non-editable path for switchyard routers).

---

## 4. Testing Landscape

### Existing Coverage
- `pages/settings/administration/__tests__/ModelsManagementPage.test.tsx` (31 KB; page, store mocked), `__tests__/ModelStatusBadge.test.tsx`, `store/__tests__/adminModels.test.ts` (17 KB). Other admin pages have `components/__tests__` examples of actions-menu tests (e.g. `MCPServerActions.*.test.tsx`).
- Not checked in detail: tests for `modelsFilters`, `modelsSettingsDraft`, `useModelsSettingsDraft` (look under `utils/__tests__`, `hooks/__tests__`).

### Testing Framework and Patterns
Vitest + React Testing Library (per repo AGENTS); store mocked in page tests.

### Coverage Gaps
No coverage for retire, actions column, Retired status. User-facing selectors have no retired-status tests.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found for this feature.

### Configuration Files
None needed; `.codemie/codemie-cli.config.json` is modified locally (personal, never stage).

### Feature Flags and Deployment Concerns
None found. Gates: `npm run check:pre-commit`; MR as Draft with test-harness block.

---

## 6. Risk Indicators

- `indexModels()` drops items where `enabled` is false. Whether a Retired model has `enabled: true` is not verifiable from the UI repo; the instructions say the list "still includes Retired models" and the local DB has a Retired model to confirm. Verify, or Retired rows will not appear (AC8/AC9).
- Draft hook loads once on mount and has no reload. Reloading after retire needs a new hook function that refreshes the catalog and rebases `initialDraft` and `draft` for the other rows without discarding their edits. This is the most intricate part. `updateDraftStatuses` can also change `defaultModel`.
- A retire can alter the global default or default-selectable set (`isSelectableDefaultModel` already requires status `'enabled'`, so Retired is excluded; check `GlobalDefaultSelector` options).
- "Disable Retire while the row has a draft edit" can use `changedModelNames.has(base_name)`. Retire must also be unavailable while `saving`/`loading`.
- `isModelStatusEditable` must exclude Retired; this removes them from `toModelsSettingsDraft`, selectability, `updateDraftStatuses`. `modelsWithDraftStatuses` then keeps server status for them.
- Summary line, `renderStatusOption`/`MODEL_STATUS_DESCRIPTIONS[...]`, badge and filters need Retired entries; `Record<ModelStatus,...>` typing will flag two of them.
- `AdminModel.modelType` is `'chat'|'embedding'`; speech-to-text is not typed, so "chat only" check is `modelType === 'chat'`.
- User-facing selectors (AC10): `ChatPromptLlmSelector.tsx` (225-227) keeps only status missing or `'enabled'` (safe for retired); `AssistantForm/components/LLMSelector.tsx:183,204` excludes only `'deprecated'`, so a `retired` status would be offered; `dataSources/.../modelOptions.tsx:26` only disables `'deprecated'`. The backend hides Retired models from these endpoints, so no change is strictly needed, but these two are not defensive. Models catalog page needs no change.
- Speculative: `defaultErrorMessage` is not exported; the retire store method may need it for the in-popup error, or the method may throw and the component compute the message.
- Speculative: a 409 on retire probably warrants reloading the table.
- Speculative: many rows; the actions column needs a width rebalance among `headClassNames` (they sum to ~85% plus select).

---

## 7. Summary for Complexity Assessment

The change is entirely frontend, in `codemie-ui`: types, one Valtio store method, the Models management page and hook, and roughly 5 existing components plus 2 new ones (row actions menu, retire modal with target dropdown, progress, warning and result counts). The file surface is about 12-15 files including tests. Patterns to follow exist (`ProviderActions` menu plus `ConfirmationModal`, store methods, existing non-editable row path).

Technical novelty is moderate. The actions column is new to this table, and the retire modal needs a stateful flow (idle, running, result or error) which `ConfirmationModal` alone may not express; the modal guide should decide. The hardest piece is reloading the catalog after retire while preserving other rows' unsaved draft edits, because the draft hook only loads on mount.

Test posture is reasonable: page, store, and badge tests exist to extend; no tests cover retire. Key risks: the `enabled` filter in `indexModels` possibly hiding Retired rows, draft/reload interplay, and non-defensive status filters in the assistant form selector.

---

## 8. External References

Both resolved and read.
- `/Users/tengizi_chilingarashvili/projects/codemie-dev/docmie-dev/tickets/EPMCDME-17635/ticket.md`: ACs AC1-AC10 and decisions D1-D6 (summarised in Section 3). Out of scope: bulk retire, revert, backend, embedding/STT retire.
- `/Users/tengizi_chilingarashvili/projects/codemie-dev/docmie-dev/tickets/EPMCDME-17635/frontend-instructions.md`: endpoint `POST /v1/admin/llm/{base_name}/retire`, body `{ "target_model": "<base_name>" }`, 200 response `{message, data:{assistants_updated, assistant_configurations_updated, workflows_updated, workflows_skipped}}`; errors `{error:{message,details,help}}` with 400 (not chat/router/same model), 404 (not in catalog), 409 (source not Deprecated, target not Enabled, already Retired; Retired source has `details: null` and text in `message`), 403, 422 (blank target). All-or-nothing. PUT status returns 409 for Retired and 400 for requested `retired`; bulk reports Retired items as per-item failure. Admin list `GET /v1/admin/llm/status` can return `status: "retired"`; user endpoints never do. Local test data: `gpt-5-nano-2025-08-07` is Retired, deprecate `gpt-4.1-mini` to test; all local models have `supportsImageGeneration` false. Branch `EPMCDME-17635_model-retirement-ui` (current), commit format `EPMCDME-17635: Capital imperative`.
