# Technical Research

**Task**: project-models-tab disabled-models model-status
**Generated**: 2026-11-19
**Research path**: filesystem

---

## 1. Original Context

Ticket EPMCDME-17445, "Models Tab Hides Disabled Models", UI child of EPMCDME-17321; backend child EPMCDME-17444 already implemented.

Context
- The project Models tab builds its list from the "everything, including disabled" model list (GET v1/llm_models?include_all=true), so disabled models show as rows that can be ticked or unticked. Only the default-model dropdown respects the status.
- Auto-routing options appear on the tab as rows too. Such an option is reported Disabled when a model it routes through is disabled, but the tab lists it anyway.
- When every visible row is ticked, saving stores the project as "all models" (EPMCDME-17119). When some rows are unticked, saving stores an explicit list and keeps previously stored names that are not shown.
- Other model pickers scoped to a project already hide disabled models. The read-only models catalog page also uses the "including disabled" list, and it stays as it is.

Story: As a platform administrator managing a project's models, I want the Models tab to show only models that are not disabled on the platform, so that I can't tick or pick a model the platform turned off, and so that re-enabled models come back correctly.

Acceptance Criteria
- AC1: A Disabled model is not listed on the Models tab of a new or existing project, nor is an auto-routing option routing through it (D8).
- AC2: A model that was Disabled and is Enabled again is listed again and can be ticked.
- AC3: A project stored with an explicit list containing a disabled model: saving other changes succeeds and the hidden disabled name stays in the stored list (D2).
- AC4: A project stored as "all models" with a Disabled model: when the user unticks another model and saves, the hidden disabled model stays in the new list (D9).
- AC5: A project with an explicit list that has every visible model ticked but lacks a Disabled model, when saved, is still stored as an explicit list, not "all models".
- AC6: A project's default model is Disabled: not shown as a valid default; user must choose an available default before saving (D4).
- AC7: Non-disabled and deprecated models are listed and behave as before (D8).
- AC8: The "N of M models available" count covers only listed models.
Out of scope: backend rules; redesigning Model Management/Models tab layout; converting old projects with full copy of list; changing the read-only models catalog page or other screens.
Decisions: D10: the tab applies the same status test the default dropdown already uses (canSelectDefault in ProjectModelsSection.tsx / DefaultModelsSelector), not a second one.
Constraints: the Models tab keeps loading the "including disabled" list and filters on the screen (other screens rely on it).

Prior analysis hints (verify, don't trust): ProjectModelsSection.tsx (src/pages/projectsManagement), utils projectModelConfiguration.ts (getChecklistModels, selectionToSettings, settingsToSelection), persistDraft, hasHiddenConfiguredModels, store appInfo getLLMCatalog, ModelConfigurationTable. Tests in __tests__ next to them.

---

## 2. Codebase Findings

Paths below are relative to `src/pages/settings/administration/projectsManagement/` (call it `PM/`); the hint path was wrong, the real location is under `settings/administration`.

### Existing Implementations

Purpose A: show only non-disabled models on the Models tab (checklist, count).
- `PM/ProjectModelsSection.tsx:50` `canSelectDefault = !model.status || model.status === 'enabled'`. Local const, not exported. Used at :73-74 (globalDefaultModel), :96 (load-time `configurable`), :134 (availableModels). `DefaultModelsSelector` does not contain it; it receives the pre-filtered `availableModels` (:321).
- `PM/components/projectModelConfiguration.ts:27` `getChecklistModels`: only dedupes by `value`. Applies no status filter. Deprecated and disabled both pass.
- `ProjectModelsSection.tsx:70` `checklistModels = getChecklistModels(catalog)` feeds the table (:328), the count (:138-140, :289 `{available} of {checklistModels.length}`), `defaultsDraft` (:124) and `applySaved` (:192).
- `ProjectModelsSection.tsx:95-97` (load) builds `platformCatalog = [...models, ...routers.map(routerToModelOption)]`, then `checklist = getChecklistModels(platformCatalog)`, then `toDraft(settings, checklist, ...)`. So `draft.selection` has a key for every catalog entry, including disabled ones.
- `src/store/appInfo.ts:440-458` `getLLMCatalog`: GET `v1/llm_models?include_all=true`; drops `forbidden_for_web === true` models; splits routers (`is_router`) from models. Caches into `llmCatalogModels` and `llmCatalogRouters`. Consumers: `ProjectModelsSection.tsx:87` and `src/pages/help/ModelsCatalog/ReadOnlyModelsCatalogPage.tsx:23-31` (must stay unchanged).
- `src/utils/routerToModelOption.ts:18-26` maps `router.status` to `ModelOption.status`, so routers carry the same status field. A router routing through a disabled model is reported Disabled by the backend (per the ticket), so the same status test covers it.
- `ModelOption.status?: ModelStatus` at `src/types/entity/configuration.ts:65,83`. The literal values `enabled` and `deprecated` appear in `ProjectModelsSection.tsx:50,135`. The `ModelStatus` type definition was not located by grep.

Purpose B: save stores the right list while hidden names are preserved.
- `projectModelConfiguration.ts:53-76` `selectionToSettings(base, selection, policy)`:
  - policy `disable` gives `allow_list` = (base.models not in selection, only when `base.mode === 'allow_list'`) + enabled selection keys.
  - policy `enable` gives `all` if no key is `disabled`, else `deny_list` of the disabled keys. It does not carry anything from `base`.
- `ProjectModelsSection.tsx:199-221` `persistDraft`: `allEnabled = Object.values(targetDraft.selection).every(v => v === 'enabled')`, policy `enable` if so, else `disable`. It is computed from `selection` only, so it reflects only the keys in selection.
- `projectModelConfiguration.ts:37-50` `settingsToSelection(settings, models)`: builds the selection from the models passed in, so stored names with no matching model get no key.
- `ProjectModelsSection.tsx:116-119` `hasHiddenConfiguredModels`: `savedSettings.mode === 'allow_list'` and some stored name is `!(in draft.selection)`. Consumed at :123 (hasChanges), :129 (isAtDefaults), :240 (reset-vs-save).
- `ProjectModelsSection.tsx:236-244` `saveChanges`: if the draft equals `defaultsDraft` and (no hidden names or reset requested), it calls `resetSettings` (backend reset); otherwise `persistDraft`.

Purpose C: default model.
- `ProjectModelsSection.tsx:130-148` `availableModels` = candidates that are selected and (`canSelectDefault`, or deprecated and equal to the saved default). `defaultIsValid`, `defaultModelError` ('Selected model is not available'). The Apply button (:312) and the popup Apply (:355) are disabled on `!defaultIsValid`. A disabled saved default is already excluded, and `toDraft` (:47) still seeds `defaultModel` from `settings.default_model`.

Other touched code
- `PM/components/ModelConfigurationTable` renders the `models` prop; its tests are `ModelConfigurationTable.test.ts` (a `.ts` file).
- `PM/components/ProjectMemberModelOverrideModal.tsx:42-48,44` calls `getConfigurableModels` and `settingsToSelection` on a catalog. It does not use `getChecklistModels`.

### Decisions Already in the Code
- Convention: the status test is `!status || status === 'enabled'` (`ProjectModelsSection.tsx:50`). A missing status counts as enabled. Deprecated counts as not selectable as default, except the saved default (:135). The ticket's D10 and AC7 need deprecated to be listed in the checklist, so the checklist test cannot simply reuse `canSelectDefault` as is (see Section 4).
- Hidden-name preservation exists only for the `allow_list` branch: `selectionToSettings` comment at :63, and `hasHiddenConfiguredModels` at :118. It is keyed on "name not in selection". Alternative: none found. Reason: "Hidden platform models retain their saved project permissions until explicitly changed" (comment :63).
- The checklist state is derived from the stored list in the direction stored list to selection (`settingsToSelection`). A stored name with no catalog entry is not represented.
- `all` vs `deny_list` vs `allow_list`: `persistDraft` picks the policy from `allEnabled` (:202). EPMCDME-17119 is the origin of "all enabled means all".
- The filtering is done in the screen. `getLLMCatalog` already returns everything and is shared.

### Task Statements Checked Against the Code
- "Tab builds its list from include_all=true": holds (`appInfo.ts:442`, `ProjectModelsSection.tsx:87`).
- "Only the default dropdown respects status": holds (`canSelectDefault` is used at :73, :74, :96, :134; the checklist at :70 and :97 has no filter).
- "Routers appear as rows": holds (:95, `routerToModelOption`, status passed through at `routerToModelOption.ts:26`).
- "All visible ticked gives all models": holds (`persistDraft` :202, `selectionToSettings` `enable` branch).
- "Unticked gives explicit list and keeps stored names not shown": holds only for stored `allow_list` (`selectionToSettings` :66-68). For stored `all` or `deny_list`, nothing is kept from `base` (:64-72). This bears on AC4.
- AC5: keeps an existing mechanism in place: `allEnabled` in `persistDraft` :202 (and `saveChanges` :240 reset branch) are decided from visible keys only. Consumers: the save path and the reset path.
- AC8 count: the count uses `checklistModels` (:138-140, :289).
- D10 "canSelectDefault in ProjectModelsSection.tsx / DefaultModelsSelector": partly contradicted. It lives only in `ProjectModelsSection.tsx:50` (non-exported); `DefaultModelsSelector` does not define it.
- "Other project-scoped pickers already hide disabled models": unverified here (not searched beyond the project model pages; `getProjectLLMModels` in `appInfo.ts:460` is the project-scoped list).
- Whether the backend returns deprecated or disabled status strings exactly as `enabled`/`deprecated`/`disabled`: unverified (backend not in this repo; the `ModelStatus` type was not located).

### Consumers of Changed Contracts
- `getChecklistModels`: `ProjectModelsSection.tsx:70,97`; tests `components/__tests__/projectModelConfiguration.test.ts:71,77`. The `ProjectMemberModelOverrideModal` does not use it.
- `selectionToSettings`: `ProjectModelsSection.tsx:207` only (plus tests lines 101-122).
- `settingsToSelection`: `ProjectModelsSection.tsx:46`, `ProjectMemberModelOverrideModal.tsx:44`, tests.
- `hasHiddenConfiguredModels`: :123, :129, :240 (local).
- `getLLMCatalog` / `llmCatalogModels` / `llmCatalogRouters`: Models tab and `ReadOnlyModelsCatalogPage` (must still receive the full list).
- `draft.selection` keys: `isSameDraft` (:52-56), `defaultsDraft`, `checklistAvailableCount`, `availableModels` all read it.

### Architecture and Layers Affected
- Page component (`ProjectModelsSection.tsx`), pure util module (`projectModelConfiguration.ts`), table component (props only). Store `appInfo.ts` is used but constrained to stay unchanged.

### Integration Points
- `projectModelSettingsStore.fetchSettings/saveSettings/resetSettings`; `appInfoStore.getLLMCatalog/getProjectLLMModels/invalidateProjectLLMModels`.

### Patterns and Conventions
- Pure functions in `projectModelConfiguration.ts` with unit tests; the section holds a `DraftState` (`selection` + `defaultModel`) compared by `isSameDraft`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (listed in AGENTS.md: state-management, component-patterns, testing-patterns). Not read in depth; this task is an in-component logic change. Testing guide applies only when tests are requested.

### Architectural Decisions
- No ADR found in the files read. Inline comments at `projectModelConfiguration.ts:52,63,84-88` and `ProjectModelsSection.tsx:68,93-94,239`.

### Derived Conventions
- Valtio store accessed via `appInfoStore`; local React state for the draft.

---

## 4. Testing Landscape

### Existing Coverage
- `PM/__tests__/ProjectModelsSection.test.tsx`: mocks `appInfoStore` and `projectModelSettingsStore`, replaces the table with toggle buttons `value:on|off`; includes tests 'removes a disabled router from the saved allow list' (:185), 'saves a disabled model as an explicit allow list and keeps member overrides' (:200), 'asks for another default when the default model is disabled' (:247). Note that "disabled" there means project-unticked, not platform status. The test catalog (:65-70) carries no `status` values.
- `PM/components/__tests__/projectModelConfiguration.test.ts` (getChecklistModels, settingsToSelection, selectionToSettings), `DefaultModelsSelector.test.tsx`, `ModelConfigurationTable.test.ts`.

### Testing Framework and Patterns
- Vitest + Testing Library; `vi.hoisted` store mocks.

### Coverage Gaps
- No existing test with `status: 'disabled'` or `'deprecated'` on catalog entries in the section test; no test of hidden names with stored `all`/`deny_list`.

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant.

### Configuration Files
- None relevant.

### Feature Flags and Deployment Concerns
- None found (searched feature_area in the files read).

---

## 6. Risk Indicators

- `canSelectDefault` is private to `ProjectModelsSection.tsx:50` and is not exported; deprecated models must remain listed (AC7) while the default test treats them as not selectable except the saved default. Speculative: the checklist needs a status test that differs from the default test for deprecated, which sits uneasily with D10 as worded.
- Existing mechanism kept in place: `allEnabled` at `ProjectModelsSection.tsx:202` and the `isSameDraft(draft, defaultsDraft)` reset branch at :240 are computed from visible keys, so hidden disabled models are invisible to them (AC5). See Consumers.
- `selectionToSettings` preserves hidden names only for stored `allow_list`; for stored `all` or `deny_list` nothing from `base` survives (AC4). Speculative: AC4 and AC5 need the stored/hidden names to influence the policy and list.
- `hasHiddenConfiguredModels` (:116-119) becomes true for any stored allow-list that names a now-hidden disabled model, which changes the reset (`resetSettings`) vs save branching at :240 and the Reset button state (:129).
- A saved default that is Disabled seeds `draft.defaultModel` (:47) but is excluded from `availableModels`; the existing `defaultModelError` path likely covers AC6, but is untested.
- Router rows: status comes from the backend; a router with no `status` counts as enabled.
- Unverified: exact `ModelStatus` values from backend.

---

## 7. Summary for Complexity Assessment

The change sits in one page component (`ProjectModelsSection.tsx`) and one pure util module (`projectModelConfiguration.ts`), with the table component, the store, and the read-only catalog page unchanged by constraint. The status test already exists as a local const (`canSelectDefault`) and is applied only to the default dropdown. The checklist (`getChecklistModels`) has no status filter, so the filter is a screen-level one over the already loaded catalog.

The harder part is save semantics. The "all enabled becomes all models" decision (`persistDraft` :202), the hidden-name preservation (`selectionToSettings` allow_list branch only), `hasHiddenConfiguredModels` and the reset branch (`saveChanges` :240) all operate on the visible selection keys. Hiding disabled rows changes what those see, which the ACs for the stored list (AC3-AC5) depend on.

Test posture: a section test file and a util test file exist with good patterns, but no fixture carries a platform status. Documentation is limited to inline comments. No config, env, or backend work is in scope.

---

## 8. External References

None named by the task. (Backend ticket EPMCDME-17444 and decisions D2/D4/D8/D9 are referenced by id only; their text is not available in the repository or the task.)
