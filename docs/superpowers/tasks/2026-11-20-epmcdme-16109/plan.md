# EPMCDME-16109 Router models first on Models tab - Implementation Plan

**Goal:** On Project details -> Models tab, list router models above non-routers in the table only.

**Architecture:** Add a pure stable-partition helper in `projectModelConfiguration.ts` and apply it in `ProjectModelsSection.tsx` to the output of `getChecklistModels` (after the first-wins dedup). The catalog, `useProjectModelCatalog`, `ModelConfigurationTable`, the dropdown and the fallback default are not touched.

Commit per task using the repository's existing convention. (Per the request, the plan's tasks do no commit, push or MR.)

## Acceptance criteria

- AC1 Routers are at the top of the Models tab table list.
- AC2 All non-routers follow the routers.
- AC3 With no routers, the order is the same as before.
- AC4 Relative order within routers and within non-routers is unchanged.
- AC5 Search, provider, premium and "Selected only" filters still show routers before non-routers.
- AC6 A router and non-router sharing an identifier are shown once, and the shown entry is the same as today (the non-router).
- AC7 Default-model dropdown option order and its fallback default are unchanged.

Out of scope: NG1-NG4 (dropdown order, other pickers incl. member override modal, backend/SDK order, which models are offered or how selections are saved).

## Blockers for user review

None. `projectModelConfiguration.test.ts:71` (`getChecklistModels` order `a, b, premium, router`) stays valid because `getChecklistModels` is not changed. If implementation finds any existing test needs editing, stop and report it.

## Negative-constraint pass

- Do not change shared hook output order or `ModelConfigurationTable` (NG2): honored by Task 1-2 (display-layer only).
- No new dependencies, no refactoring: honored by Tasks 1-2.
- Do not change dropdown order or fallback default (AC7/NG1): `defaultModelCandidates` still derives from `catalog`; verified in Task 2.
- No commits/push/MR in tasks: none emitted.

## Task 1: `routersFirst` helper

**Files:** `src/pages/settings/administration/projectsManagement/components/projectModelConfiguration.ts` (after `getChecklistModels`, ~line 34); test `components/__tests__/projectModelConfiguration.test.ts` (near :68-77).

Test-first: yes - `routersFirst` is not exported yet; tests expect `[router1, router2, a, b]` from `[a, router1, b, router2]` (AC1, AC2, AC4), and the same array order when there are no routers (AC3).

- [ ] Add failing tests using the file's existing model fixtures: mixed input gives routers first with internal order kept; no-router input returns equal order; input array is not mutated.
- [ ] Add the new symbol:

```ts
/** Routers first, then everything else; each group keeps its existing order. */
export const routersFirst = (models: readonly ModelOption[]): ModelOption[] => [
  ...models.filter((model) => model.isRouter),
  ...models.filter((model) => !model.isRouter),
]
```

- [ ] Run the file's tests only; confirm pass including the existing :71 assertion.

## Task 2: Apply in the Models tab and cover AC1-AC7 in the section

**Files:** `ProjectModelsSection.tsx:71` (wrap: `routersFirst(getChecklistModels(catalog))`, add the import); test `__tests__/ProjectModelsSection.test.tsx` (mocked table renders `"<value>:on|off"` buttons in received order; `CATALOG` at :65-70).

Test-first: yes - with a catalog where a router is listed after models, the mocked table's button order must start with the router(s); fails before the wiring.

- [ ] Add failing tests following the :97/:105 patterns:
  - AC1/AC2/AC4: routers' buttons come first, then models, each group in catalog order (use 2 routers and 2+ models).
  - AC3: catalog without routers renders the original order.
  - AC6: router sharing a model's value renders one button, the non-router entry (assert it is not CLI-only/router-flagged as per the existing :105 fixture), now positioned among the non-routers.
  - AC7: default-model dropdown option order and the selected fallback default equal the pre-change expectation for the same catalog (models first, router data at the model's position, CLI-only routers excluded).
- [ ] Make the one-line change at `ProjectModelsSection.tsx:71`; `defaultModelCandidates` (:70) stays untouched.
- [ ] Run the section test file; all existing tests (counts :97, overlapping :105, CLI-only :131, etc.) must pass unedited.

## Task 3: AC5 filter coverage with the real table

**Files:** new test `components/__tests__/ModelConfigurationTableOrder.test.tsx` (the existing `ModelConfigurationTable.test.ts` renders nothing; do not alter it). No production change.

Test-first: no - the table already preserves input order (`ModelConfigurationTable.tsx:76-85`), so this locks behavior rather than failing first.

- [ ] Render the real `ModelConfigurationTable` (props: `models`, `getSelectionState`, `onSelectionChange`) with `routersFirst`-ordered models of mixed providers/premium; for search ("Search models" input), provider, premium-only and selected-only filters assert the visible rows keep routers before non-routers. Mirror mocking patterns of the section test for any stores the table imports.
