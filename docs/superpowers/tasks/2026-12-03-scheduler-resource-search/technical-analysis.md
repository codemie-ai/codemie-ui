# Technical Research

**Task**: scheduler integration resource search
**Generated**: 2026-12-03
**Research path**: filesystem

---

## 1. Original Context

task_context (verbatim ticket EPMCDME-14801, "Add resource search to scheduler integration creation"):

Add a searchable single-select resource picker to scheduler integration creation so users can find the required resource without leaving the current flow. Currently, when creating a scheduler integration, users can enter only a resource ID. The flow should allow searching a resource by name based on the selected resource type (Assistant, Workflow, Datasource). Search behavior should be similar to the existing `Created By` filter on the Assistants page, single-select, similar to the per-project selector pattern.

UI Behavior: The Resource selection field has two radio options:
- "Enter ID manually" (default) — plain text input for pasting/typing a resource ID.
- "Search and select" — searchable single-select dropdown, styled like the `Created By` filter, where users type 3+ characters to find and select resources by name.
Users can switch between modes at any time; the selected mode determines how the resource is specified.

Preconditions: user is creating/configuring a scheduler integration; has selected a resource type; resources of that type are available.

Acceptance Criteria:
1. Creation flow provides a resource search field instead of requiring only manual ID entry.
2. Search is available after a resource type is selected.
3. Results include only resources of the selected type.
4. Search triggers at a minimum of 3 characters.
5. No maximum character limit for the search input.
6. Search behavior and visuals aligned with the existing `Created By` filter on the Assistants page.
7. Single-select control.
8. Results in a scrollable list without pagination.
9. After selection, the selected resource is used for the scheduler integration configuration.
10. User can complete selection without switching view/tab to find the ID.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: scheduler integration takes a resource type + resource ID.
- `src/utils/settingsUIConfig.ts:940-950` — `scheduler` credential config: `resource_type` (select: assistant/workflow/datasource, required) and `resource_id: { placeholder: 'Resource ID' }` (default type = plain input, no validation). `prompt` at :951 is `shouldShow: isWorkflowOrAsstResource` (:108, uses local `RESOURCE_TYPE` having only workflow/assistant).
- Rendered by `SettingsForm.tsx` -> `CredentialFields.tsx` `renderEntry`. Scheduler pages `src/pages/schedulers/NewUserSchedulerPage.tsx:69` and `NewProjectSchedulerPage.tsx` mount `SettingsForm`.

Purpose B: search a resource by name for a chosen type (already exists).
- `src/pages/integrations/components/SettingsForm/hooks/useResourceOptions.ts:25-86` — fetches assistants (`assistantsStore.getAssistantOptions`), workflows (`workflowsStore.getWorkflowOptions`), datasources (`dataSourceStore.getDataSourceOptions`) by type, project, search, optional perPage; maps to `{label, value:id}`; returns [] when no type or core off (datasource exempt). No min-length rule.
- `CredentialFields.tsx:343-356` — `CredentialComponentType.resourceSelect` renders `components/form/MultiSelect` with `singleValue`, `onFilter` (300 ms debounce, :138-147; reset on resourceType/project change), disabled when no type or loading, `filterPlaceholder="Search…"`.
- Only consumer of `resourceSelect`: webhook config `settingsUIConfig.ts:1092-1110` (`_target_section`, `resource_type` + `resource_id` with `rowGroup: 'resource_row'`). Enum at `src/types/settingsUI.ts:33`.
- `SettingsForm.tsx:590-609` — clears `resource_id` on resource_type change and project change (applies to any type having these fields, incl. scheduler).

Purpose C: reference visuals, "Created By" filter.
- `src/pages/assistants/components/AssistantList/AssistantFilters/AssistantFilters.tsx:132-150,232-238,363-374` — options loaded once via `userStore.loadAssistantsUsers`; custom filter rendered by `src/components/UserFilter/UserFilter.tsx:91-98`, which is `components/form/Autocomplete` (single value, `className="w-full wrapper"`) plus a "Me" checkbox. It filters the preloaded list client-side; no min-char rule, no server search.
- Per-project selector: `src/components/ProjectSelector` (used `SettingsForm.tsx:970`); it is a PrimeReact MultiSelect (`projectSelectorRef: PrimeMultiselect`), and the Assistants filter uses debounced server search for projects (`AssistantFilters.tsx:100-110`, 1000 ms).
- Radio control: `src/components/form/RadioGroup/RadioGroup` used in `SettingsForm.tsx:1105` (SharePoint auth method).

Other touched code: `src/components/form/MultiSelect/MultiSelect.tsx` (props `singleValue`:138, `onFilter`:128, `filterPlaceholder`:151; PrimeReact `filter` enabled when `onFilter` given, :528); `CredentialFieldConfig` in `src/types/settingsUI.ts`.

### Decisions Already in the Code
- Convention: a field-type enum (`CredentialComponentType`) + branch in `CredentialFields.renderEntry` implements specialised fields (cronInput, assistantMultiSelect, resourceSelect); form state lives in react-hook-form, values submitted as `credential_values` key/value pairs (`SettingsForm.tsx:870-889`). `resource_id` is submitted as a plain string whichever control sets it.
- Server-side search with debounce is the existing resource-search approach (`CredentialFields.tsx:138-147`), not client filtering; the Created By filter uses client-side filtering of a preloaded list. Both exist; reason: none found.
- Min-3-characters rule: none found in `useResourceOptions`, `CredentialFields`, `MultiSelect` (grep for minSearch/min.*char).
- Stored-vs-needed: only `resource_id` is stored; a selected resource's display name is not stored. On edit the value is an ID with no label unless it appears in fetched options.

### Task Statements Checked Against the Code
- "users can enter only a resource ID" — holds (`settingsUIConfig.ts:950`).
- "Resource selection field has two radio options (manual default / search)" — nothing exists for this; no radio-mode field type. Webhook's `resourceSelect` is search-only, with no manual mode.
- "Search triggers at 3+ chars" — nothing implements it; current `useResourceOptions` fetches on type selection with empty search (all options up to the API default page).
- "Results in scrollable list without pagination" — `getAssistantOptions` accepts `per_page` (`useResourceOptions.ts:54`); default page size / pagination of the three option endpoints not verified here (backend outside repo).
- "Similar to Created By filter ... similar to per-project selector" — the two references differ (Autocomplete vs PrimeReact MultiSelect); the existing `resourceSelect` uses MultiSelect, closer to the project selector. Keeps in place: `resourceSelect` mechanism (webhook consumer).
- "Results include only resources of the selected type" — holds in `useResourceOptions` (branch per type).

### Consumers of Changed Contracts
- `CredentialFieldConfig`/`CredentialComponentType` (`src/types/settingsUI.ts`): consumed by `CredentialFields.tsx`, `settingsUIConfig.ts`, tests `CredentialFields.test.tsx`.
- `resourceSelect` branch / `useResourceOptions`: consumed by webhook config (`settingsUIConfig.ts:1106`) — any change to its behavior (e.g. min chars) also affects webhook; tests `CredentialFields.test.tsx:354,546` (mocks `useResourceOptions`).
- `scheduler.resource_id` field: consumed by `SettingsForm.tsx:590-609` reset effects; `src/pages/schedulers/SchedulerFilters.tsx`/`SchedulersPage.tsx` use `resourceId` as list filters (separate, not the credential field); `EditUserSchedulerPage.tsx`/`EditProjectSchedulerPage.tsx` and `EditSettingPageBase.tsx` also render `SettingsForm` with stored values (edit mode).
- Tests referencing: `src/utils/__tests__/settingsUIConfig.scheduler.test.ts`, `SettingsForm.resourceReset.test.tsx`, `NewSchedulerPage.integration.test.tsx`, `EditSchedulerPage.integration.test.tsx`.

### Architecture and Layers Affected
Config layer (`settingsUIConfig.ts`, `types/settingsUI.ts`) -> form-rendering component (`SettingsForm/CredentialFields.tsx`) -> hook (`hooks/useResourceOptions.ts`) -> Valtio stores (`assistants`, `workflows`, `dataSources`) -> API. Shared UI: `components/form/MultiSelect`, `RadioGroup`.

### Integration Points
Stores' option endpoints (`getAssistantOptions`, `getWorkflowOptions`, `getDataSourceOptions`); `useCoreAvailable` gating; project from `SettingsForm` passed as `project` prop.

### Patterns and Conventions
Valtio stores + `useSnapshot`; react-hook-form `Controller`; `useWatch` for dependent fields; Tailwind; `.ai-run/guides/` per AGENTS.md.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists per AGENTS.md (state-management, form-patterns, component-patterns, testing-patterns); not read in detail for this analysis.

### Architectural Decisions
None found recorded for resource search; webhook config comment-free on the choice. `SettingsForm.tsx:329-333` documents unrelated OAuth decisions.

### Derived Conventions
See Patterns above.

---

## 4. Testing Landscape

### Existing Coverage
`CredentialFields.test.tsx` (resourceSelect label/disabled; mocks `useResourceOptions`), `SettingsForm.resourceReset.test.tsx`, `settingsUIConfig.scheduler.test.ts`, `NewSchedulerPage.integration.test.tsx`, `EditSchedulerPage.integration.test.tsx`, `UserFilter` tests via `AssistantFilters*.test.tsx`.

### Testing Framework and Patterns
Vitest + Testing Library (`vite.config.ts` test.projects); module mocks with `vi.mocked`, react-hook-form wrapper components.

### Coverage Gaps
No test for `useResourceOptions` itself found; no test for min-length search or for a mode radio; resourceSelect behavior with options/selection untested (only label and disabled).

---

## 5. Configuration and Environment

### Environment Variables
None found for this area.

### Configuration Files
`settingsUIConfig.ts` is the governing config; feature flags `KNOWLEDGE_BASES`, `DATASOURCES`, `CODE_INDEXING` hide the `datasource` option (`CredentialFields.tsx:132-136,202-205`); scheduler feature flag in `src/constants/featureFlags.ts`.

### Feature Flags and Deployment Concerns
Core availability (`useCoreAvailable`) disables assistant/workflow search.

---

## 6. Risk Indicators

- Existing `resourceSelect` mechanism for the same purpose is shared with webhook; keeping it in place means scheduler and webhook share `CredentialFields.tsx:343` and `useResourceOptions` (see Consumers).
- Speculative: a mode radio plus min-3-char gating has no existing counterpart; any shared-component change touches webhook and `MultiSelect` users.
- Two different "reference" controls (Autocomplete in UserFilter vs MultiSelect used by resourceSelect/ProjectSelector); AC 6 can point at either.
- Edit mode: stored `resource_id` has no label; mode default on edit not defined by task.
- Pagination/page size of option endpoints unverified (backend outside repo); AC 8 depends on it.
- Test coverage thin on resource selection; datasource option label uses `repo_name`.
- Datasource type has no `prompt` field; `RESOURCE_TYPE` constant lacks datasource.

---

## 7. Summary for Complexity Assessment

Change surface is concentrated in the integration form layer: the scheduler config entry in `settingsUIConfig.ts`, `types/settingsUI.ts`, `CredentialFields.tsx` and `useResourceOptions.ts`, with `MultiSelect`/`RadioGroup` reused. A search-by-name, per-type, single-select picker already exists (`resourceSelect`, used only by webhook), so the scheduler field is the same purpose served by a different config.

What does not exist: a manual/search mode switch, a 3-character minimum, and any handling of label display for an already-stored ID. The Created By filter and project selector are two different controls, so the visual reference needs pinning down.

Tests exist around CredentialFields, scheduler config and reset behavior but cover resourceSelect only lightly. Main risks are shared-code effects on webhook and unverified backend page size.

---

## 8. External References

None named by the task.
