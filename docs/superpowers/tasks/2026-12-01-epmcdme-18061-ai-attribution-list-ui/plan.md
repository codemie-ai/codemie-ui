# AI Attribution column and filter in the Projects list — Implementation Plan

**Goal:** Add an AI Attribution status column and an "AI Attribution enabled" filter to the Projects list, both gated by `features:cliAnalytics`.
**Tech:** React, Valtio, Vitest. Commit per task using the repository's existing convention. New files need the Apache header. Depends on EPMCDME-18060 (`cli_analytics_enabled=true`).
Dir: `src/pages/settings/administration/projectsManagement` (PM below).

## Task 1: Store accepts an options object

- Files: `src/store/projects.ts` (type at :44-57, impl :111-153), `src/store/__tests__/projects.test.ts`
- Test-first: yes — `indexProjects(0, 10, ..., { cliAnalyticsEnabled: true })` requests a URL containing `cli_analytics_enabled=true`; omitted or false sends no such param.
- [ ] Add a trailing optional `options?: { cliAnalyticsEnabled?: boolean }` param (the ninth, but an object, per D8) to the type and the implementation. In the params block (:140-143) set `params.cli_analytics_enabled = true` only when truthy. Leave existing positional params untouched.

## Task 2: Persisted filter state

- Files: `PM/hooks/useProjectsFilters.ts` (:26-39, :55-63, :77-127), `PM/hooks/__tests__`
- Test-first: yes — saved `{ cli_analytics: 'enabled' }` initialises the filter to `'enabled'`; `'all'` or garbage gives `'all'`; changing to `'enabled'` writes the key, `'all'` omits it.
- [ ] Add `'cli_analytics'` to `PROJECT_FILTER_KEYS.simple` and `StoredProjectFilters`. Add `parseAiAttribution` (like `parseBudgetAssignment`, :41), state `aiAttributionFilter: 'all' | 'enabled'`, a setter, and the persist line in the effect at :94 (write only when not `'all'`, add to deps). Return both from the hook.

## Task 3: Column, filter control and fetch wiring

- Files: `PM/ProjectsManagementFull.tsx`, tests `PM/__tests__/ProjectsManagementFull.*.test.tsx` (new `ProjectsManagementFull.aiAttribution.test.tsx`; update existing `indexProjects` call-arg assertions if they break)
- Test-first: yes — with the flag on: row with `cli_analytics_enabled` true/false shows Enabled/Disabled, absent shows "N/A" with tooltip "You don't have access to this setting" (never "Disabled"); selecting "AI Attribution enabled" calls `indexProjects` from page 0 with `{ cliAnalyticsEnabled: true }`; "All projects" clears it; "Clear All" leaves it; flag off shows neither column nor control and never sends the option even with a stored value.
- [ ] Constants (near :72-80): `AI_ATTRIBUTION_COLUMN_KEY = 'cli_analytics_enabled'`, `aiAttributionFilterOptions` (`All projects`/`all`, `AI Attribution enabled`/`enabled`). Add a `columnDefinitions` entry (:127-162) labelled "AI Attribution", `DefinitionTypes.Custom`, `headClassNames: 'w-[8%]'`, placed after Budgets; keep total widths within 100% so no horizontal scroll, and check the card layout shows it without overflow.
- [ ] `const [isAiAttributionEnabled] = useFeatureFlag(FEATURE_FLAGS.CLI_ANALYTICS)` (import from `@/constants/featureFlags`). Extend `effectiveColumnDefinitions` (:268-276) to drop the column when off.
- [ ] Derive `effectiveAiAttributionOptions = isAiAttributionEnabled && aiAttributionFilter === 'enabled' ? { cliAnalyticsEnabled: true } : undefined`; mirror it into a ref via an effect like `effectiveCostCenterIdsRef` (:246-249). In `loadProjects` (:292-312, empty deps) pass `aiAttributionOptionsRef.current` as the new last argument.
- [ ] Add a reset effect modelled on the cost-center one (:401-436): track the previous effective value in a ref, and on change set `skipPaginationReloadRef` and `pagination.page = 0` when page is not 0, then `loadProjects(0, ...)`. Because it also fires on flag changes, a stored value with the flag off never reaches the API.
- [ ] Cell renderer in `customRenderColumns` (:586-682, add to deps if needed): value `undefined` renders "N/A" in a span with `data-tooltip-id="react-tooltip"` and `data-tooltip-content="You don't have access to this setting"` (same attributes as `ResourceCounterBadge.tsx:50-51`); otherwise "Enabled" or "Disabled". Never coerce undefined to false.
- [ ] Control in `renderContent` (:707-758): a `Select` (`id="ai-attribution-filter"`, label "AI Attribution", `w-48 max-sm:w-full` wrapper, `appendTo={document.body}`) rendered when `isAiAttributionEnabled`, placed OUTSIDE the `isBudgetManagementEnabled` block (:725). `onChangeValue={(v) => setAiAttributionFilter(v ?? 'all')}`. Do not touch the "Clear All" handler. Empty results keep the Table's default empty message.

## Notes

- negative-constraints: honoured — no ninth positional param (Task 1 object); filter not sent when flag off (Task 3 derive); control outside budget condition (Task 3); "Clear All" untouched (Task 3); no editing from list, no disabled filter, no server-side work (no task); N/A never "Disabled" (Task 3 cell).
- Persistence written only when not "all" (Task 2).
