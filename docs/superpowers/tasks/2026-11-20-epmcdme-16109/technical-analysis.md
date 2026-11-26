# Technical Research

**Task**: project models router tab
**Generated**: 2026-11-20
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-16109 — "Router models on Project details -> Models tab are displayed at the end of models list instead of on top". The approved story is at C:\Users\Anton_Tomashevskyi\Downloads\16109\sdlc-story-story.md (read it; its ACs are the requirements, verbatim):
AC1 routers shown at top of the Models tab list. AC2 all non-routers follow routers. AC3 no routers -> same order as before. AC4 routers keep existing relative order, non-routers keep theirs. AC5 search/provider/premium/"Selected only" filters keep routers before non-routers. AC6 router and non-router sharing an identifier: still shown once, and the entry shown is the same as today. AC7 default-model dropdown on the Models tab keeps its current option order and its fallback default is unchanged (order applies to the table list only).
Out of scope: NG1 dropdown order; NG2 any other picker/list; NG3 backend/SDK order; NG4 which models are offered or how selections/defaults are saved.
Hints only (verify against current code, do not trust): C:\Users\Anton_Tomashevskyi\Downloads\16109\sdlc-analysis-technical-analysis.md and sdlc-complexity-complexity-assessment.json.
feature_area: project models router tab
Repository: codemie-ui only. Branch EPMCDME-16109-router-models-first. Include existing test files and patterns for the Models tab.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: list the project's models in the Models tab table, routers first.
- Catalog build, "routers last": `src/pages/settings/administration/projectsManagement/hooks/useProjectModelCatalog.ts:56-60` `loadCatalog` returns `[...models, ...routers.map(routerToModelOption)]` when `includeRouters`. Doc comment at :32 says "routers last when they are included". Result is `data.catalog` (:90), also `models` (deduped via `getConfigurableModels`), `selection`, `availability`.
  - Consumers of the hook: `ProjectModelsSection.tsx:87` (includeRouters true, hidePremium false) and `components/ProjectMemberModelOverrideModal.tsx:135` (member override dialog, NG2).
- Section state: `ProjectModelsSection.tsx:101-116` copies `projectCatalog.catalog` into `catalog` state. Derived from it:
  - `checklistModels = getChecklistModels(catalog)` (:71), the table rows and the count denominator (:288 "N of M models available").
  - `defaultModelCandidates = getDefaultModelCandidates(catalog)` (:70), feeding `globalDefaultModel` (:72-78), `availableModels` (:132-138) and the default dropdown (:312-317).
  - `defaultsDraft` uses `checklistModels` (:126-129).
- Table render: `ProjectModelsSection.tsx:319-328` passes `models={checklistModels}` to `components/ModelConfigurationTable.tsx`. The table renders `filteredModels` (:76-85) by `models.filter(...)`, which preserves input order. The filters are search on `label value`, provider, premium only and selected only. There is no sort anywhere. Rows are keyed by `model.value` (:176).
- Dedup rules (differ by design):
  - `getChecklistModels` (`components/projectModelConfiguration.ts:27-34`) is a Set-based filter that keeps the FIRST entry per `value`. Models come before routers, so the non-router entry is shown today. After a router-first reorder of the input, the router entry would be first.
  - `getConfigurableModels` (:16-17) is `new Map(entries).values()`. It keeps the LAST entry's data at the FIRST occurrence's position, so the router entry's data sits at the model's position. It feeds `getDefaultModelCandidates` (:20-21, which also drops `cliOnly`), the dropdown and `globalDefaultModel`.
- Router marker: `ModelOption.isRouter` and `cliOnly`, set by `src/utils/routerToModelOption`. `getRouterModels` (:23-24) already exists (`models.filter(m => m.isRouter)`). The grep found no non-test consumer.
- Default-model dropdown: `components/DefaultModelsSelector.tsx:71-135` maps `models` to options in the received order (:85-94).
- Sibling lists that also show routers last (NG2, untouched): `src/hooks/useProjectLLMModels.ts:33-36`, `[...llmModels, ...llmRouters.map(routerToModelOption)]`, and the member override modal.

Other touched code: none beyond the above.

### Decisions Already in the Code
- Routers are appended after models in the loader (`useProjectModelCatalog.ts:59`). The alternative is a sort or partition at the display layer. No recorded reason; the comment at :33 only states the order.
- Table dedup keeps the first (the model); dropdown dedup keeps the last's data (the router). This is intentional per `projectModelConfiguration.test.ts:74-77` ("keeps only the first checklist entry when a model and router share the same value") and the section test at `ProjectModelsSection.test.tsx:105`.
- The table never sorts. It renders input order after filtering (`ModelConfigurationTable.tsx:76-85`), so AC5 holds automatically for any order applied to the `models` prop.
- Convention: pure helpers in `components/projectModelConfiguration.ts` with unit tests in `components/__tests__/projectModelConfiguration.test.ts`. The section is tested with the table mocked.

### Task Statements Checked Against the Code
- "Models tab builds its list itself: regular models then appends routers": holds, `useProjectModelCatalog.ts:59`. The build is in the shared hook, not the section.
- "Same combined list feeds table, counter and dropdown": holds. `catalog` feeds `checklistModels` (table, counter :288, `defaultsDraft`) and `defaultModelCandidates` (dropdown).
- "Filters keep the order they receive": holds, `ModelConfigurationTable.tsx:78`.
- "Table and dropdown de-duplicate differently, the entry shown depends on list order": holds (see Dedup rules). It keeps `getChecklistModels` first-wins in place (consumers: table rows, the `N of M` counter, `defaultsDraft`).
- "Only the Models tab is affected; other pickers also show routers last": holds. The hook `useProjectModelCatalog` and `ModelConfigurationTable` are shared with the member override modal (`ProjectMemberModelOverrideModal.tsx:135, :323`).
- "Existing tests cover counts, overlapping routers, CLI-only routers, save; none checks router order": holds (see Section 4).
- D4/AC7 "dropdown and fallback default keep today's order": the dropdown and `globalDefaultModel` (`:72-78`, and the separate `globalDefault` at :104-106) derive from `getDefaultModelCandidates(catalog)`, so they depend on `catalog` order. The "first enabled" fallback picks the first candidate when none is `isDefault`.

### Consumers of Changed Contracts
Shared things the change could touch:
- `catalog` order (hook output `ProjectModelCatalog.catalog`): `ProjectModelsSection.tsx:70, 71, 103-111`; `ProjectMemberModelOverrideModal.tsx:135+` (reads the hook; consumption of `catalog` there not traced past the call site); `useProjectModelCatalog.test.ts`.
- `getChecklistModels`: `ProjectModelsSection.tsx:71` only (non-test); tests in `projectModelConfiguration.test.ts:68-77`. Test at :71 asserts the order `['a','b','premium','router']`.
- `ModelConfigurationTable` (default export): `ProjectModelsSection.tsx:319` and `ProjectMemberModelOverrideModal.tsx:323`. Any sort inside the table would reach the member dialog (NG2).
- `getDefaultModelCandidates` / `getConfigurableModels`: `useProjectModelCatalog.ts:81`, `ProjectModelsSection.tsx:70, 104`, the member override modal (not traced).
- `globalDefaultModel`, `defaultsDraft`, `isAtDefaults`: derived from checklist or candidates, not from table order, except `defaultsDraft` which uses `checklistModels` as a key set only (`settingsToSelection` maps by value, order-insensitive).

### Architecture and Layers Affected
- UI page component (`ProjectModelsSection`), presentational table (`ModelConfigurationTable`), pure helper module (`projectModelConfiguration.ts`), data hook (`useProjectModelCatalog`), the appInfo store (`getLLMCatalog`, not changed).

### Integration Points
- `appInfoStore.getLLMCatalog()` returns `{models, routers}`. `projectModelSettingsStore.fetchSettings`. Backend order is outside scope (NG3).

### Patterns and Conventions
- Pure helpers exported from `projectModelConfiguration.ts` and used with `useMemo` in the section (`:70-71`).
- Valtio stores, Vitest and React Testing Library.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/testing/testing-patterns.md`, `.ai-run/guides/patterns/state-management.md`, `.ai-run/guides/components/component-patterns.md`, `.ai-run/guides/quality-gates.md` (gates run one at a time). None read in depth. AGENTS.md says to write or run tests only when the user asks.

### Architectural Decisions
- None found for model ordering. The story's AR-1 and AR-2 (decisions D4 and D5) are the only record.

### Derived Conventions
- See Patterns above.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/settings/administration/projectsManagement/__tests__/ProjectModelsSection.test.tsx`: mocks `@/store/appInfo` (`getLLMCatalog`, `getProjectLLMModels`, `invalidateProjectLLMModels`, `llmRouters`), `@/store/projectModelSettings` and the table (:47-63, renders each `models` entry as a button `"<value>:on|off"` in received order). `CATALOG` (:65-70) is model-a, model-b, premium, router. Tests at :97 (counts), :105 (overlapping router shown once in table and dropdown), :131 (CLI-only), :147, :164, :182, :197, :215, :232, :243, :251. No order assertion. Row order can be read through `getAllByRole('button')`.
- `components/__tests__/projectModelConfiguration.test.ts`: `getChecklistModels` order and first-wins dedup (:68-77), `getDefaultModelCandidates` (:49), `getConfigurableModels` (:61).
- `components/__tests__/ModelConfigurationTable.test.ts`: helpers only (`formatModelCost`, provider label, capabilities); the table is not rendered.
- `components/__tests__/DefaultModelsSelector.test.tsx`; `hooks/__tests__/useProjectModelCatalog.test.ts`; `components/__tests__/ProjectMemberModelOverrideModal.test.tsx`; `__tests__/ProjectMembersModelFilter.test.tsx` and `ProjectMembersModelOverridePersistence.test.tsx`.

### Testing Framework and Patterns
- Vitest (`vi.hoisted`, `vi.mock`) with React Testing Library (`render`, `screen`, `fireEvent`, `within`, `waitFor`). Version not checked.

### Coverage Gaps
- No test renders the real `ModelConfigurationTable` filters (search, provider, premium, selected only), so AC5 has no existing test.
- No test checks router order.
- No test for the dropdown option order.

---

## 5. Configuration and Environment

### Environment Variables
- None found relevant.

### Configuration Files
- None for this area (`vite.config.ts` `test.projects` governs tests).

### Feature Flags and Deployment Concerns
- None found. The router `auto_routing_enabled` field lives in `ProjectModelSettings`, but `fromProjectResponse` keeps it at its client default (`projectModelSettings.ts:45-58`).

---

## 6. Risk Indicators

- The "routers appended last" order exists once, in `useProjectModelCatalog.ts:59`. The hook is shared with the member override modal (NG2), so changing the hook's output order would change that modal's table.
- The same `catalog` feeds both the table (`getChecklistModels`, first-wins) and the dropdown (`getDefaultModelCandidates`, last-wins data at first position, and the fallback default). Reordering `catalog` itself would change AC6's shown entry, the dropdown order and the fallback default (AC6/AC7). See Existing Implementations.
- The `ModelConfigurationTable` component is shared with `ProjectMemberModelOverrideModal.tsx:323`, so an in-table sort affects NG2.
- A shared-ID router and model: the shown entry today is the model (first-wins). Speculative: a partition applied before dedup would show the router entry instead.
- Test gap: no real-table test covers filters (AC5). Section tests mock the table, so ordering is only observable as the mocked list order.
- `getRouterModels` exists unused outside tests (not traced). Not a risk, just an existing helper.
- Existing test `projectModelConfiguration.test.ts:71` pins `getChecklistModels` order as models-then-router; changing that helper would break it.
- Two task-statement mechanisms are kept in place: `getChecklistModels` first-wins dedup and `getDefaultModelCandidates` last-wins dedup (see Task Statements).

---

## 7. Summary for Complexity Assessment

The Models tab is `ProjectModelsSection.tsx`, which gets its list from `useProjectModelCatalog`. The hook appends routers after models (`useProjectModelCatalog.ts:59`). The section derives the table list (`getChecklistModels`, first-wins dedup) and the default-model candidates (`getDefaultModelCandidates`, a different Map-based dedup) from the same `catalog`. The table (`ModelConfigurationTable`) filters by `models.filter` and never sorts, so any router-first order on its input is kept through all filters.

Surface: the display-layer files are `ProjectModelsSection.tsx` and the helper module `projectModelConfiguration.ts`. The hook and the table are shared with the member override modal, and the catalog order also drives the dropdown and its fallback default. These shared couplings are the main risk factors. Dedup choice (which entry shows for a shared ID) depends on position at the time of dedup.

Tests: the helper module and the section have unit tests that use mocking patterns which make order observable (the section's mocked table lists values in order). No existing test asserts router order, filter behaviour of the real table, or dropdown order. No new dependency, config or API is involved; the change is frontend-only in `codemie-ui`.

---

## 8. External References

- `C:\Users\Anton_Tomashevskyi\Downloads\16109\sdlc-story-story.md`: resolved, read. Facts used: ACs AC1-AC7, non-goals NG1-NG4 and decisions D1-D5 are as quoted in Section 1. Its Context claims were checked in Section 2.
- The two hint files (`sdlc-analysis-technical-analysis.md`, `sdlc-complexity-complexity-assessment.json`) were not read; all facts here come from the code.
