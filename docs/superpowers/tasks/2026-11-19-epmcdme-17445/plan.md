# EPMCDME-17445 Models tab hides disabled models - Implementation Plan

**Goal:** The project Models tab lists only non-disabled models and routers, and saves still keep or create the right stored list for models it now hides.

**Architecture:** One shared status predicate and the hidden-name handling go in the pure util module. `ProjectModelsSection.tsx` wires them in. `getLLMCatalog` (include_all) and the catalog page stay untouched.

Paths: `PM/` = `src/pages/settings/administration/projectsManagement/`. Commit per task using the repository's existing convention (ticket key EPMCDME-17445).

## Acceptance criteria

- AC1: A platform-Disabled model, and a Disabled auto-routing option, is not listed on the Models tab (new or existing project).
- AC2: A re-enabled model is listed again and can be ticked.
- AC3: Stored explicit list containing a disabled model: other saves succeed and the hidden name stays in the stored list.
- AC4: Stored "all models" (or deny list) plus a Disabled model: unticking another model and saving keeps the hidden disabled model in the new list.
- AC5: Stored explicit list with every visible model ticked but lacking a Disabled model: saved as an explicit list, not "all models" (and not sent through the backend reset).
- AC6: A Disabled default model is not offered as a valid default; Apply/save is blocked until an available default is chosen.
- AC7: Enabled, status-less and deprecated models are listed and behave as before.
- AC8: "N of M models available" counts only listed models.

## Decisions and assumptions

- D10 reconciliation: move `canSelectDefault` (`PM/ProjectModelsSection.tsx:50`) to `projectModelConfiguration.ts` as exported `isPlatformEnabled` (same body). Add `isChecklistListed = isPlatformEnabled(m) || m.status === 'deprecated'`. Both tests share one "enabled" definition. The checklist additionally admits deprecated (AC7), as the default dropdown already does for the saved default.
- Assumption: any status other than missing, `enabled` or `deprecated` (in practice `disabled`) is hidden. The `ModelStatus` values were not verified against the backend.
- Assumption: a stored `deny_list` containing a hidden disabled name is not specially preserved when the save turns into "all models" (existing behaviour, out of ticket scope).
- Assumption: AC4 keeps the hidden name by converting to an `allow_list` that includes hidden disabled names. This works with or without backend 17444, because it only changes the stored name list.
- `defaultModelCandidates` and the catalog state stay unfiltered, so `ProjectMemberModelOverrideModal` and the read-only catalog are unaffected.

## Task 1: Util - shared predicate, checklist filter, hidden-name preservation

Files: `PM/components/projectModelConfiguration.ts`, test `PM/components/__tests__/projectModelConfiguration.test.ts`.

- Test-first: yes - `getChecklistModels` drops `status: 'disabled'` entries (models and routers) but keeps enabled, status-less and deprecated ones; `selectionToSettings` with hidden names `['d']`, base `all`, one visible unticked, policy `disable` returns allow_list containing `d`; base `deny_list` that denies `d` does not include `d`; base `allow_list` keeps existing hidden-name behaviour; `restrictsHiddenModels` true only for an allow_list lacking a hidden name.
- [ ] Add exported `isPlatformEnabled` and `isChecklistListed` near line 19.
- [ ] `getChecklistModels` (:27-34): also filter with `isChecklistListed`; update the doc comment.
- [ ] Add `getHiddenModelNames(models)`: unique `value`s of entries failing `isChecklistListed` (input is the full catalog, `getConfigurableModels`-style dedupe).
- [ ] `selectionToSettings` (:53-76): add optional 4th param `hiddenModels: readonly string[] = []`. In the `disable` branch, when `base.mode !== 'allow_list'`, include hidden names not in `base.models` (for `deny_list`) in the new list; for `all` include all of them. The allow_list branch is unchanged (it already keeps names absent from the selection).
- [ ] Add `restrictsHiddenModels(base, hiddenModels)`: `base.mode === 'allow_list'` and some hidden name not in `base.models`.

## Task 2: Section wiring

Files: `PM/ProjectModelsSection.tsx`, test `PM/__tests__/ProjectModelsSection.test.tsx` (catalog fixture :65-70 has no `status`; add disabled and deprecated entries).

- Test-first: yes - with a disabled model and a disabled router in the catalog: neither is rendered in the table and the count excludes them (AC1, AC8); re-enabled (status `enabled`) is rendered (AC2); stored allow_list with the disabled name, change default, save: `saveSettings` payload still contains it (AC3); stored `all`, untick one, save: payload allow_list includes the disabled name (AC4); stored allow_list lacking the disabled name, all visible ticked, change only the default, save: `saveSettings` called with mode `allow_list`, `resetSettings` not called (AC5); saved default is disabled: error 'Selected model is not available' and Apply disabled until another default is picked (AC6); deprecated model is rendered (AC7).
- [ ] Remove local `canSelectDefault` (:50); import `isPlatformEnabled` in its place at the uses :73, :74, :96, :134. The behaviour is unchanged.
- [ ] `checklistModels` (:70) and load-time `checklist` (:97) use the filtering `getChecklistModels`, so the table, count (:138-140, :289), `defaultsDraft` and `applySaved` get only listed models. Compute `hiddenModels = getHiddenModelNames(catalog)` with `useMemo` for the component. In the load callback, derive it from `platformCatalog` only if the load path needs it.
- [ ] `hasHiddenConfiguredModels` (:116-119): also true when `restrictsHiddenModels(savedSettings, hiddenModels)`. This stops the `saveChanges` reset branch (:240) from turning the project into "all models" (AC5).
- [ ] `persistDraft` (:199-213): `allEnabled` also requires `!restrictsHiddenModels(savedSettings, hiddenModels)`; pass `hiddenModels` as the 4th arg of `selectionToSettings`.
- [ ] AC6 needs no code change: a disabled saved default is already excluded from `availableModels` (:130-136). The test above pins it.

## Negative-constraint pass

- Backend / catalog page / other screens unchanged: no task edits `appInfo.ts`, `ReadOnlyModelsCatalogPage`, or the table component (Task 2 keeps `getLLMCatalog` include_all).
- No layout redesign: Task 2 changes data only.
- No conversion of old full-list projects: Task 1 `restrictsHiddenModels` keeps such projects as explicit lists on save and never rewrites them without a user save.
- A second status test is not introduced: Task 1 builds both on `isPlatformEnabled` (D10).
