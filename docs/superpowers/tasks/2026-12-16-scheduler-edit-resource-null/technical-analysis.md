# Technical Research

**Task**: scheduler resource_id useResourceOptions CredentialFields
**Generated**: 2026-12-16
**Research path**: filesystem

---

## 1. Original Context

Jira EPMCDME-19169 (Sub-Bug, Major) — Scheduler edit: Resource shows null instead of the stored assistant's name

Steps: project codemie has >12 assistants; target assistant is not among the 12 most recently updated (Resource options ordered by update date, newest first, 12 per request). Schedulers > Create > Create User Scheduler; project codemie, Resource Type Assistant. Search for and select the target assistant, fill Alias/cron/Timezone/prompt, Save. Then in list: More options > Edit. Look at Resource dropdown.

Expected: Resource dropdown shows the stored assistant's name, as the create form does when selected (option label = item.name, useResourceOptions.ts:56).
Actual: shows literal "null" (manual walk saw the raw id). Hidden resource_id input holds the correct id. On edit page the UI only sends two empty-search requests GET /code-assistant-api/v1/assistants?page=0&per_page=12&scope=visible_to_user&filters={"project":"codemie"}&minimal_response=true. It never fetches the stored resource by id and sends no ids filter.

Code path reported (origin/main): CredentialFields.tsx:343-356 renders MultiSelect with options=resourceOptions, value=field.value; CredentialFields.tsx:156-160 calls useResourceOptions(resourceType, project, debouncedSearch) with no ids; hooks/useResourceOptions.ts:50-58 loads only the 12-item search page; store/assistants.ts:596-616 supports an ids filter and store/assistants.ts:479 getAssistant(id) exists but unused here; SettingsForm.tsx:604-626 only clears resource_id on type/project change; nothing resolves the stored id to a name on edit.
Scope: confirmed for Resource Type Assistant (API-created and UI-created schedulers). Workflow options share the same 12-per-search cap (store/workflows.ts:318) and are probably affected; not re-run. Note the repo already contains the EPMCDME-14801 resource-search feature (resourceSelect type in settingsUIConfig.ts). Verify the reported file/line references against current code. Identify which resource types exist (assistant, workflow, datasource, etc.) and how each lists/gets by id, and existing tests for useResourceOptions/CredentialFields.

---

## 2. Codebase Findings

### Existing Implementations
Purpose A: show the stored resource's name in the Resource dropdown on edit.
- `src/pages/integrations/components/SettingsForm/CredentialFields.tsx:343-356` — `resourceSelect` renders `MultiSelect` (singleValue, `options=resourceOptions`, `value=field.value ?? ''`, `onFilter=handleSearchFilter`). Line numbers match the report.
- `CredentialFields.tsx:138-160` — 300 ms debounced search state (reset on resourceType/project change); calls `useResourceOptions(resourceType, project, debouncedSearch)`. No ids, no perPage passed.
- `hooks/useResourceOptions.ts:25-86` — one fetch per (type, project, search, perPage, core flag); maps to `{label, value}`; options replaced wholesale on every fetch (`setOptions(mapped)`, line 72); errors → `[]`. Line refs 50-58 match. Types handled:
  - assistant: `assistantsStore.getAssistantOptions(search, {project, per_page?})` (default scope visible_to_user, per_page 12)
  - workflow: `workflowsStore.getWorkflowOptions({search, project})` — `store/workflows.ts:311-325`, hard-coded `per_page=12`, filters search/project only, no ids support
  - datasource: `dataSourceStore.getDataSourceOptions({project, query})` — `store/dataSources.ts:835-857`, per_page default 10000, name filter, no ids; uncapped in practice
  - Non-core (`!isCoreOn`): only datasource fetches; others return `[]`.
- `store/assistants.ts:596-616` `getAssistantOptions(search, {ids, project, per_page=12, page=0}, scope)` — ids go into `filters.id`; `getAllAssistantsOptions` (618) uses scope ALL. `store/assistants.ts:479` `getAssistant(id)` -> `v1/assistants/id/{id}` (full normalized object). Both exist, neither used by useResourceOptions.
- Resolve-stored-ids-to-names precedent: `AssistantMultiSelectField.tsx:58-100` — name cache, `getAssistantOptions('', {ids: unresolvedIds}, ASSISTANT_INDEX_SCOPES.ALL)`, falls back to showing the id for ids not returned, shows Spinner while resolving. Same form (rendered by `assistantMultiSelect` type, CredentialFields.tsx:358).
- `MultiSelect.tsx:332-362` — selected value is matched to `options` by `optionValue`; hiddenInputValue falls back to the raw value when no option matches (`getTextValue(selectedOption?.[optionLabel]) || getTextValue(selectedValue)`), which is the "raw id" a manual walk saw. The literal "null" display is not explained by this code read; PrimeReact selectedItem rendering for a value absent from options is unverified.
- `src/utils/settingsUIConfig.ts:962-965` and `:1131-1133` — two `resource_id` entries typed `resourceSelect` (the first with Resource Type options assistant/workflow/datasource at 955-961; second is a sibling config, not inspected further).
- `SettingsForm.tsx:604-626` — clears `resource_id` when resource_type or project changes (guarded by `prev && prev !== current`), matches report.
- Other callers of the option-list store methods (non-test): `useChatDatasourcesSelector.ts`, `useChatContextOverrideTarget.ts`, `ContextSelector.tsx`, `AssistantSelector.tsx`, `WorkflowSelector.tsx`, `RecentAssistantsPickerPopup.tsx`, `useGuardrailAssignmentOptions.tsx`.

### Decisions Already in the Code
- Options are the current search page only; the selected value is not merged into options (`useResourceOptions.ts:72`). Reason: none found.
- 12-per-page cap for assistants (default `store/assistants.ts:598`) and workflows (`store/workflows.ts:318`); recorded reason: none found. Datasource uses 10000.
- Convention for stored-id name resolution: ids filter via `getAssistantOptions` + fallback label = id (`AssistantMultiSelectField.tsx:61-91`).
- Hook's mock shape `{options, loading}` is the contract in all SettingsForm tests.

### Task Statements Checked Against the Code
- "CredentialFields.tsx:343-356 / 156-160" — holds.
- "useResourceOptions.ts:50-58 loads only the 12-item page; label = item.name at :56" — holds (label at line 56).
- "store/assistants.ts:596-616 supports ids; :479 getAssistant exists" — holds.
- "SettingsForm.tsx:604-626 only clears" — holds (611-612, 622-623).
- "Workflow options share the 12 cap (workflows.ts:318)" — holds; ids filter support for workflows: none in `getWorkflowOptions`. Affected by the same mechanism is unverified (not run; backend `v1/workflows` ids filter unknown).
- "Hidden resource_id input holds the correct id" — consistent with MultiSelect.tsx:350-362 / form value; not run.
- "Displays literal null" — unverified in code (see above).
- "Two empty-search requests on edit page" — consistent with hook effect + debounce reset effect (CredentialFields.tsx:144-147); not run.
- Datasource listing is uncapped (10000), so the bug is not expected there; unverified at runtime.

### Consumers of Changed Contracts
- `useResourceOptions` (signature `(resourceType, project?, search?, perPage?)` → `{options, loading}`): sole production consumer `CredentialFields.tsx:156`. Test mocks: `SettingsForm.scopeTypes/scopeField/resourceReset/credentialTypeReset.test.tsx`, `CredentialFields.test.tsx:30,604`, `CredentialFields.cronInput.test.tsx:25`.
- `assistantsStore.getAssistantOptions`: 7+ other consumers listed above, including `AssistantMultiSelectField.tsx:70`. `workflowsStore.getWorkflowOptions` and `dataSourceStore.getDataSourceOptions` consumers: `WorkflowSelector.tsx`, `useChatDatasourcesSelector.ts`, etc. (not individually inspected).
- `CredentialFields` is used by SettingsForm for all integration/credential types with `editing` prop (line 122); `resourceSelect` is only used by scheduler config entries.

### Architecture and Layers Affected
Component (CredentialFields) → hook (useResourceOptions) → Valtio stores (assistants, workflows, dataSources) → API.

### Integration Points
Backend `v1/assistants` (filters.id), `v1/assistants/id/{id}`, `v1/workflows` (filters search/project), `v1/index` (filters name/project).

### Patterns and Conventions
Valtio store methods called directly from hooks; options as `{label, value}`; effect-with-`cancelled` flag; PrimeReact-based MultiSelect wrapper.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management, component-patterns, testing-patterns); not read in detail for this analysis.

### Architectural Decisions
None found for resource option resolution.

### Derived Conventions
See "Decisions Already in the Code".

---

## 4. Testing Landscape

### Existing Coverage
- `__tests__/useResourceOptions.test.ts` — renderHook tests: empty/unknown type, assistant/workflow/datasource fetch, project and search passing, rerender on type change. No test for ids, selected-value retention or name resolution.
- `__tests__/CredentialFields.test.tsx:599-626` — resourceSelect: label renders; disabled when resource_type empty. Default value `resource_id: ''`; no test with a stored id.
- Other SettingsForm tests mock the hook (`{options: [], loading: false}`).

### Testing Framework and Patterns
Vitest + Testing Library (`renderHook`, `vi.mock`, `vi.mocked`); react-hook-form wrapper components.

### Coverage Gaps
Edit with stored resource_id not in the first page; workflow/datasource stored-id display; `AssistantMultiSelectField` name-resolution tests not checked.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
`src/utils/settingsUIConfig.ts` (scheduler fields).

### Feature Flags and Deployment Concerns
`useCoreAvailable()` gates assistant/workflow option fetches (`useResourceOptions.ts:36-40`).

---

## 6. Risk Indicators

- `useResourceOptions.ts:72` replaces options on every search; any stored-name resolution must survive search changes and project/type resets (CredentialFields.tsx:144-147, SettingsForm.tsx:611-623).
- Speculative: workflow lacks an ids path in `getWorkflowOptions` (workflows.ts:311), and its backend filter support is unverified; datasource has no ids path either.
- Speculative: the hook is mocked in 6 test files; a changed return shape or signature ripples into them.
- "null" display origin is unexplained by code read; PrimeReact behavior unverified.
- Deleted/inaccessible stored assistant: scope visible_to_user may not return it; the AssistantMultiSelectField precedent uses scope ALL and falls back to the id.
- No existing tests for stored-id edit scenario.

---

## 7. Summary for Complexity Assessment

The defect sits in one component/hook pair: `CredentialFields.tsx` (resourceSelect branch) and `hooks/useResourceOptions.ts`. Options come only from the current search page (12 for assistants and workflows) and the stored `resource_id` is never resolved to a name. Reported file/line references all hold against the current code. Stores for assistants already accept an ids filter and a by-id getter exists; `AssistantMultiSelectField.tsx` in the same form already resolves stored ids to names with an id fallback. Workflows have a 12 cap and no ids parameter; datasources fetch up to 10000.

Surface is small (2 source files plus possibly `store/workflows.ts`), no schema, config or flag changes. Tests exist for the hook and for the field, but nothing covers a stored id outside the first page; the hook is mocked in six other SettingsForm test files.

Key risks: options replaced per search, resets on type/project change, workflow ids support unknown, and the unexplained "null" label.

---

## 8. External References

None named by the task
