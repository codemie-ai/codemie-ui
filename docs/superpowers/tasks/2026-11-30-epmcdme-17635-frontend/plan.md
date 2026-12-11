# Model retirement UI (EPMCDME-17635) Implementation Plan

> For agentic workers: use superpowers:subagent-driven-development or superpowers:executing-plans, task by task.

**Goal:** Admins retire a Deprecated chat model from the Models management page; Retired rows are read-only.

**Architecture:** Add `'retired'` to `ModelStatus`, make Retired non-editable via `isModelStatusEditable`, add one store method, a row actions menu and a stateful retire modal. After retire the catalog reloads without rebuilding the draft.

**Tech Stack:** React 18, TypeScript, Valtio, Vitest + RTL.

**Spec:** `docs/superpowers/tasks/2026-11-30-epmcdme-17635-frontend/spec.md`

Commit per task using the repository's existing convention (`EPMCDME-17635: Capital imperative sentence`). Never stage `.codemie/codemie-cli.config.json`. License header on new files. All paths below are under `src/pages/settings/administration/` unless they start with `src/`.

## Global Constraints

- Retire call: `POST v1/admin/llm/{base_name}/retire` body `{ target_model }`, `skipErrorHandling: true`; no `toaster.error` on failure.
- Do not show the `assistant_configurations_updated` count.
- Only warning: source `supportsImageGeneration` and target not.
- Status selector and bulk actions never offer Retired.

## Review Focus

- Retire fails with 409 on an already-retired model: popup shows `message` (details null), table reloads (Task 4 test).
- Row selected for bulk, then retired: dropped from selection after reload (Task 5 test; existing prune effect at `ModelsManagementPage.tsx:161-171` handles it once Task 1 lands).
- Another row has an unsaved edit during retire: edit survives reload (Task 3 test).
- Draft-disabled model must not be a target (Task 4 test).
- Retired row filtered by status filter (Task 1 test).
- Retire succeeds but the reload fails: counts still shown (Task 4 test).

### Task 1: Retired status plumbing and user-facing selectors

**Files:** Modify `src/types/entity/configuration.ts:22`, `components/ModelStatusBadge.tsx`, `utils/modelStatusDescriptions.ts`, `components/ModelsManagementFilters.tsx:36`, `utils/modelsSettingsDraft.ts` (`isModelStatusEditable`), `ModelsManagementPage.tsx` (summary line), `src/pages/assistants/.../AssistantForm/components/LLMSelector.tsx:183,204` (Glob for the exact path), the data-source `modelOptions.tsx:26`. Tests: extend `__tests__/ModelStatusBadge.test.tsx` and the page test; create `utils/__tests__/modelsSettingsDraft.test.ts` (none exists today).

- Test-first: yes - badge renders "Retired"; `MODEL_STATUS_DESCRIPTIONS.retired` is a non-empty string; `isModelStatusEditable` is false for a retired model and it is absent from `toModelsSettingsDraft`; filter by Retired returns retired rows; summary counts retired; the assistant LLM selector and data-source options exclude a `retired` model.
- [ ] Add `'retired'` to `ModelStatus`; fix the two `Record<ModelStatus,...>` compile errors (badge config, descriptions). Add Retired to the filter `STATUS_OPTIONS`, not to `ModelStatusSelector.STATUS_OPTIONS`.
- [ ] `isModelStatusEditable`: also `status !== 'retired'`. Summary line shows a retired count.
- [ ] Selectors that exclude only `'deprecated'` also exclude `'retired'`. `ChatPromptLlmSelector` also disabled only `deprecated` in its option list, so it changes too.

### Task 2: Store retire method

**Files:** Modify `src/store/adminModels.ts`, `src/types/entity/adminModel.ts`; Test `src/store/__tests__/adminModels.test.ts`.

**Produces:** `type RetireModelResult = { assistantsUpdated: number; workflowsUpdated: number; workflowsSkipped: number }` and `adminModelsStore.retireModel(baseName: string, targetModel: string): Promise<RetireModelResult>`. It throws an `Error` whose message is the server text (`details`, else `message`, else status text; reuse/export `defaultErrorMessage`) and carries `status?: number`.

- Test-first: yes - `retireModel` posts the encoded path and `{ target_model }` with `skipErrorHandling: true` and maps the counts; a 409 with `details: null` rejects with the `message` text and status 409; `indexModels` keeps and maps an item with `status: 'retired'`.
- [ ] Implement per the signature above, following `setGlobalDefault` for `skipErrorHandling` use (`adminModels.ts:191,207`). No toaster call.

### Task 3: Draft hook catalog reload

**Files:** Modify `hooks/useModelsSettingsDraft.ts`; Test: create `hooks/__tests__/useModelsSettingsDraft.test.ts` (none exists today).

**Produces:** `reloadCatalog(): Promise<void>` returned by the hook. It never throws: it calls `adminModelsStore.indexModels()` and `appInfoStore.invalidateProjectLLMModels()`, logs failures with `console.error` and returns. It never calls `setDraft`/`setInitialDraft`, so unsaved edits and the default selection survive.

- Test-first: yes - with a draft edit on row B, after `reloadCatalog` resolves with row A now retired, A shows Retired, B's draft status and `changedModelNames` are unchanged, and `defaultModel` is unchanged; when `indexModels` rejects, `reloadCatalog` resolves without throwing.
- [ ] Implement with `useCallback`.

### Task 4: RetireModelModal

**Files:** Create `components/RetireModelModal.tsx`; Test `components/__tests__/RetireModelModal.test.tsx`. Follow `.ai-run/guides/patterns/modal-patterns.md` and `ConfirmationModal` styling. Use `@/components/form/Select/Select` (as the filters do) for the target dropdown.

**Interfaces:** props `{ visible: boolean; source: AdminModel | null; models: AdminModel[] /* draft-merged */; serverModels: AdminModel[]; changedModelNames: Set<string>; onClose(): void; onRetired(): Promise<void> /* reload; never throws */ }`. Internal state idle | running | success(result) | error(message).

- Test-first: yes - (a) target list holds only chat, non-router models Enabled on the server and in the draft, excluding the source and any changed model whose draft status is not enabled; (b) confirm disabled until a target is chosen; (c) while running, progress is shown and confirm/cancel are disabled; (d) success shows assistants, workflows and skipped counts, not configurations; (e) error shows the server text in the popup and `toaster.error` is not called; after 404 or 409 `onRetired` is called, after other errors it is not; (f) image warning shows only when source supports image generation and target does not; (g) retire succeeds and `onRetired` is slow or fails: counts are still shown.
- [ ] Call `adminModelsStore.retireModel`; on success show the counts whatever the reload does (await `onRetired()` but do not let it affect the result state); on a 404/409 error call `onRetired()` and show the error.

### Task 5: Actions column and page integration

**Files:** Create `components/ModelRowActions.tsx`; Modify `ModelsManagementPage.tsx`; Test page test and `components/__tests__/ModelRowActions.test.tsx`.

**Interfaces:** `ModelRowActions({ model, disabled, onRetire })` renders `NavigationMore` (pattern `ProviderActions.tsx`, `contextId` via `@/utils/ariaIds`) with item "Retire model" only when `modelType === 'chat' && status === 'deprecated' && !routerType`; renders nothing otherwise; the item is disabled when `disabled`.

- Test-first: yes - menu absent for enabled, disabled, retired, embedding and router rows; "Retire model" present and enabled for a deprecated chat row; disabled when the row is in `changedModelNames`, or the page is `loading`/`saving`; page: after a failed retire the row stays Deprecated with its selector; after a successful retire the row shows a Retired badge with no selector and no checkbox; a row selected for bulk and then retired is removed from the selection and not sent in a later bulk action.
- [ ] Add an actions column to `columnDefinitions`/`customRenderColumns`; rebalance `headClassNames` widths so the total still fits.
- [ ] Page holds `retireSource` state and renders `RetireModelModal` wired to the hook's `models`, `changedModelNames` and `reloadCatalog`. The existing selection prune at `ModelsManagementPage.tsx:161-171` already drops rows that stop being editable; add no new effect.
- [ ] Closing step: run the gates one at a time per `.ai-run/guides/quality-gates.md` (install from lock file, lint, type-check, the touched test files, then `npm run check:pre-commit`), reporting each result before the next.
