# Technical Research

**Task**: analytics budget period project-management overview (EPMCDME-16642)
**Generated**: 2026-11-26
**Research path**: filesystem

---

## 1. Original Context

task_context (verbatim story, EPMCDME-16642, repo codemie-ui only):

Bug: Project Management "View analytics" for a project without an assigned budget opens Analytics with Last 30 Days instead of the current month.

Context: The project Overview tab (Project Management) has a Financial summary block with a "View analytics" button. It opens Analytics with the source project preselected and a period taken from the project's budget (active budgeting period). When no budget gives an active period, the link falls back to the "Last 30 Days" preset. The same period rule also feeds two other places on the Overview: the "View analytics" item on each member row in the Members list, and the Overview routing summary figures (shown only when routing analytics is enabled). The fallback is reached for projects with no budget, when the viewer is not allowed to see budgets, when loading budgets fails, and when a budget has no usable dates. The Analytics page already accepts dates from the link, gives the link priority over saved filters, lets the user change the period afterwards, and its date pickers work in browser local time. A start date with no end date is already supported (period runs up to now).

Story: As a platform admin or project admin reviewing a project without an assigned budget, I want "View analytics" to open Analytics from the 1st of the current month, exactly as if I had set the start date picker myself.

Acceptance criteria:
- AC1: No-budget project, click "View analytics" in Financial summary -> Analytics opens with start date picker = 1st day of current month 00:00 local time, end date empty, "Last 30 Days" preset not selected.
- AC2: On 30 October -> spend from 1 Oct 00:00 local up to now (same as picking by hand).
- AC3: Project filter shows only that project.
- AC4: Member-row "View analytics" on a no-budget project -> Analytics for that member and project with same period as AC1.
- AC5: No-budget project with routing analytics enabled -> routing summary figures cover 1st of current month 00:00 local up to now.
- AC6: Project with an active budget -> unchanged behaviour (budgeting period), Financial summary and member row.
- AC7: User can change period/preset/filters afterwards; new selection applies and is kept as before.
- AC8 (negative): shortly after midnight on the 1st of a month (local) -> opens without error, starts on the 1st of the current month (not previous), up to now.
- AC9 (negative): viewer cannot see budgets, or budgets fail to load -> same as AC1, no error.
Out of scope: Analytics default period when opened directly and its preset list (no "Current month" preset); how budgeting periods are computed for projects with a budget; backend changes; any change to date picker / Analytics time zone handling.
Decisions: D1 all three places (Financial summary link, member-row link, Overview routing summary) switch; D2 1st of current month 00:00 in user's LOCAL time, no new tz logic; D3 end date left empty; D4 UTC months dropped; D5 cannot-see-budgets / load-failure uses same rule as no-budget.

Known code anchors / open points (1)-(4) as given by the caller; resolved below.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: "pick the Analytics period for a project's View analytics / routing summary".
- `src/utils/analyticsBudgetPeriod.ts:19` `PeriodResult = {start_date,end_date} | {time_period: TimePeriod}`. Not exported.
- `:115` `computeAnalyticsBudgetPeriod(budgets, now = new Date())`: earliest active budget period (`currentPeriodBoundsMs`, UTC-based, `:74`), floored to 30-min ticks (`:29`, `:131-132`), `end` clamped to now, emitted as `toISOString()` with ms. Fallback `return { time_period: TimePeriod.LAST_30_DAYS }` at `:128-130`. Fallback is reached for: empty array, all budgets with unparsable `budget_duration`, invalid/missing `budget_reset_at` and `created_at` (`:78`, `:81-96`).
- The fallback is the single place producing LAST_30_DAYS for these three consumers (see Consumers). Nothing else in the repo calls the function (grep `computeAnalyticsBudgetPeriod` over `src`: 3 production call sites + tests).

Purpose B: "open Analytics for the project / member".
- `ProjectOverviewSection.tsx:357-370` `openAnalytics`: `router.push({name: ANALYTICS, query: {projects:[project.name], ...(hasBudgetPeriod ? {start_date,end_date} : {time_period})}})`. `hasBudgetPeriod = 'start_date' in period`. Button label at `:446`. Budgets come from local state `projectBudgets` (`:252`); loaded in `loadProjectBudgets` (`:264-280`): `[]` when `!canViewBudgets` (`:265-269`) and `[]` + `budgetLoadError` on failure (`:275-279`). So D5 cases already reduce to an empty array.
- `src/utils/getAnalyticsMemberLink.ts:32-54` builds href with six keys always present: `tab=insights, projects, users, start_date, end_date, time_period`; the non-selected side is emitted as empty string (comment: "prevent localStorage bleed"). Branch at `:38-47` (`hasBudgetPeriod`).
- `ProjectMembersManager.tsx:953-954` item `View analytics` (enterprise edition only, `:949`), `disabled: !budgetsLoaded`. Budgets effect `:613-634`: `canManageProject = isAdmin || isProjectAdmin` (`:402`); when true calls `projectBudgetsStore.listProjectBudgets`, `.catch(console.error)`, `.finally` sets `budgetsLoaded=true`; when false sets `memberBudgets` untouched (`[]`) and `budgetsLoaded=true` immediately. So the link is disabled until budgets resolve (managers), enabled immediately for non-managers (period then = empty-budget fallback). Failure leaves `memberBudgets=[]` -> fallback, no error.

Purpose C: "routing summary figures for the project".
- `ProjectOverviewSection.tsx:312-343` effect: if `isRoutingAnalyticsEnabled` (`:251`) calls `analyticsStore.fetchSummaries(OverviewMetricType.ROUTING_SUMMARY, { projects:[project.name], ...period })` where `period = computeAnalyticsBudgetPeriod(projectBudgets)` (`:322`). Deps `[isRoutingAnalyticsEnabled, project.name, projectBudgets]`; `period` is computed at effect time, so it re-runs when budgets load (initially `[]` -> fallback, then real budgets). Spread of period means a new `{start_date}`-only shape would be sent as-is.
- `src/store/analytics.ts:235-244` `fetchSummaries(type, params)` -> `fetchWithState` -> `api.get('v1/analytics/<type>', {params, queryParamArrayHandling:'compact'})` (`:182-187`); no store-side date handling or validation. Type `AnalyticsRequestParams = AnalyticsQueryParams` (`src/types/analytics.ts:77-91`) has optional `time_period`, `start_date`, `end_date` ("ISO 8601 format"), so a start-only object type-checks. Whether the backend summaries endpoint accepts `start_date` without `end_date`: unverified (backend not in repo). Other callers of `fetchSummaries` pass the Analytics page filters (`MetricsWidget.tsx:65` spreads `...filters`, `useRatioWidgetData.ts:55`), and `useAnalyticsFilters.toQueryFilters` (`:91-97`) passes `end_date: undefined` when the user sets only a start date via the picker, so start-only requests already occur in the product through the same store method.

Purpose D: "Analytics page applies dates from link and shows them in pickers".
- `src/pages/analytics/hooks/useAnalyticsFilters.ts`: URL keys `time_period, start_date, end_date, users, projects` (`:38-42`). `resolveInitialFilters` (`:107-114`): if the URL carries any filter, URL wins and saved (localStorage) filters are not read; `sanitizeUrlFilters` (`:71-80`) keeps `start_date` only if `isValidISODate` (`:60-64`: date part `YYYY-MM-DD`, optional `T...`, `Date.parse` ok; a full ISO UTC string with or without ms passes). `getFiltersFromUrl` (`src/utils/filters.ts:150-178`) skips empty-string simple params (`if (type==='simple' && values)`), so `end_date=''` and `time_period=''` are treated as absent. A start-only URL yields `{start_date}` with no `time_period`.
- `AnalyticsFilters.tsx:261-272` Start Date `DatePicker value={localFilters.start_date ?? null}`, `maxDate = end_date ?? now`; End Date `:274-285` value `null` when absent, `minDate = start_date`. Time Period `Select` value `localFilters.time_period` (undefined -> placeholder, so "Last 30 Days" not selected). Handlers `:172-209`: picking a preset clears dates; picking a date clears `time_period` (AC7 path unchanged).
- `src/components/form/DatePicker/DatePicker.tsx:180` `new Date(value)` (ISO UTC string -> displayed in browser local time); `:193` emits `date.toISOString()` with ms stripped (`...:00Z`). So "as if picked by hand" = a UTC ISO string of the local-midnight instant, minus ms; `DEFAULT_FILTERS = {}` (`src/pages/analytics/constants.ts:23`).
- `TimePeriod.LAST_30_DAYS = 'last_30_days'` (`src/types/analytics.ts:38`), preset option `src/pages/analytics/constants.ts:30`. No "current month" preset exists (out of scope).

Other touched code: none beyond the files above and their tests.

### Decisions Already in the Code
- Dates travel as ISO UTC strings (`toISOString()`) in URL and request params: `analyticsBudgetPeriod.ts:134-135`; picker `DatePicker.tsx:193`; type comment `types/analytics.ts:80-81`. Local time exists only at display (`new Date(value)`). Convention for "local midnight" must therefore be converted to an ISO instant; no existing "start of month" helper (grep `startOfMonth`/`getMonth(), 1` over `src`: none found). `luxon` 3.6.1 is a dependency (`package.json:72`); not used in the budget util.
- Budget period math is UTC and floored to the 30-minute stepper `:29`, `:131-132` (reason in the doc comment: land on a selectable picker tick). Midnight local is on a 30-min tick for whole/half-hour zones only; zones with 45-min offset (e.g. +05:45) are not on a 30-min tick. (Fact only.)
- Member link always emits all six keys, empty strings for unused ones, to block localStorage bleed (`getAnalyticsMemberLink.ts:41-48`, test `getAnalyticsMemberLink.test.ts:76-96`). Filters on the overview link (`openAnalytics`) do not emit empty keys; it relies on the URL-wins rule at `useAnalyticsFilters.ts:111-112`.
- `hasBudgetPeriod = 'start_date' in period` discriminates the union in both callers (`ProjectOverviewSection.tsx:359`, `getAnalyticsMemberLink.ts:39`); `end_date` is assumed present on that branch (`period.end_date` typed `string`).
- Fallback is hidden inside the util; callers have no way to tell "no budget" from "budgets not loaded yet" (Overview effect starts with `[]`).

### Task Statements Checked Against the Code
- "Financial summary link, member-row link, routing summary all use the same period rule": holds (`ProjectOverviewSection.tsx:322,358`; `getAnalyticsMemberLink.ts:38`).
- "Fallback reached for no budget / cannot see budgets / load failure / no usable dates": holds (`ProjectOverviewSection.tsx:265-279`; `ProjectMembersManager.tsx:615-634`; `analyticsBudgetPeriod.ts:78-96`). Member list for non-manager viewers uses `[]`, i.e. the fallback.
- "Analytics accepts dates from the link, link wins over saved filters": holds (`useAnalyticsFilters.ts:107-114,137-145`).
- "A start date with no end date is supported (up to now)" (frontend): holds - `end_date` is optional in types, `toQueryFilters` passes undefined, end picker accepts null (`AnalyticsFilters.tsx:277`). Backend behaviour for start-only on `v1/analytics/routing...` summaries: unverified (backend outside repo; what would settle it: backend OpenAPI/handler for `v1/analytics/<summary>`).
- "Date pickers work in browser local time": holds (`DatePicker.tsx:180`, `new Date(iso)`).
- "Analytics default period when opened directly ... out of scope": holds, `DEFAULT_FILTERS = {}`; untouched by any change in the three callers.
- AC3 "Project filter shows only that project": `projects` query is passed by both links (`ProjectOverviewSection.tsx:364`, `getAnalyticsMemberLink.ts:44`); nothing in the period rule affects it.
- AC8 "just after midnight on the 1st": computing the 1st from local `now` fields gives the current month; `computeAnalyticsBudgetPeriod` already accepts an injectable `now` (`:117`).
- Non-goal "no change to date picker / tz handling": keeps `DatePicker.tsx:180,193` and `useAnalyticsFilters.ts:60-64` in place (consumers: all Analytics filters).

### Consumers of Changed Contracts
Contract: return type of `computeAnalyticsBudgetPeriod` / `PeriodResult` (currently end_date always present on the date branch, `time_period` branch for fallback).
- `ProjectOverviewSection.tsx:322-327` (spreads period into `fetchSummaries` params; works with any key subset).
- `ProjectOverviewSection.tsx:358-368` (`openAnalytics`; reads `period.start_date` and `period.end_date` directly; would pass `end_date` as `undefined`/absent to router query).
- `getAnalyticsMemberLink.ts:38-47` (`period.end_date` read directly on the date branch; `String(period.time_period)` on the other).
- Tests asserting the fallback shape (would assert old behaviour):
  - `src/utils/__tests__/analyticsBudgetPeriod.test.ts:40-42` (empty array), `:136-137`, `:154-158` (null reset_at), `:161-164` (invalid date), `:216-219` (both dates null). Other cases in that file assert start/end for budget periods (unchanged for AC6).
  - `src/utils/__tests__/getAnalyticsMemberLink.test.ts:65-74` ("includes time_period ... when no period is available", asserts `time_period` non-empty, `start_date=''`, `end_date=''`), and `:76-96` six-keys test (no-budget branch must still have all six keys).
- `ProjectMembersViewAnalytics.integration.test.tsx:137` mocks budgets (`mockBudgets`) and `:167-182` asserts only `tab`, `projects`, `users` in href; passes `budgets={[]}` prop; no period assertion, no fake timers.
- `ProjectOverviewSection.test.tsx:45-47` mocks `analyticsStore.fetchSummaries` to resolve `null`; no period assertion; `canViewBudgets={false}` at `:72`.
- No other production caller of the util or of `LAST_30_DAYS`-as-fallback (other `LAST_30_DAYS` hits are Analytics widgets/`SpendingCard.tsx:221`, `chats.ts:99`, `useRecentChats.ts:37`, unrelated).
- Analytics page side (receives the URL): `useAnalyticsFilters.ts:75-76`, `AnalyticsFilters.tsx` pickers; a start-only URL needs no change there (see Purpose D).

### Architecture and Layers Affected
- Utility layer (`src/utils/analyticsBudgetPeriod.ts`, `getAnalyticsMemberLink.ts`), settings/administration page components (`ProjectOverviewSection.tsx`, `ProjectMembersManager.tsx`), store (`analytics.ts`, pass-through only). Analytics page is a consumer of the URL.

### Integration Points
- Router: `useVueRouter().push/resolve` with `ANALYTICS` route name.
- `analyticsStore.fetchSummaries` -> backend `v1/analytics/routing-summary` (OverviewMetricType.ROUTING_SUMMARY); `projectBudgetsStore.listProjectBudgets`.
- Feature flags: `FEATURE_FLAGS.ROUTING_ANALYTICS` (Overview routing), `isEnterpriseEdition()` (member link).

### Patterns and Conventions
- Pure utils with injectable `now: Date` and Vitest tests; `Date` ISO strings in query; Valtio stores mocked with `vi.mock('@/store/...')` or `vi.spyOn(store, method)`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (listed by AGENTS.md: testing-patterns, state-management, api-integration); not read in detail for this narrow util change. No ADR on analytics period found.

### Architectural Decisions
None recorded; only code comments (`analyticsBudgetPeriod.ts:44-47,64-73,104-114`, `getAnalyticsMemberLink.ts:23-31`).

### Derived Conventions
See Decisions Already in the Code.

---

## 4. Testing Landscape

### Existing Coverage
- `src/utils/__tests__/analyticsBudgetPeriod.test.ts` (pure util, injectable `now`, many budget cases, 5 fallback assertions listed above).
- `src/utils/__tests__/getAnalyticsMemberLink.test.ts` (fake router `resolve` encoding query via `URLSearchParams`).
- `projectsManagement/__tests__/ProjectMembersViewAnalytics.integration.test.tsx` (render with `MemoryRouter`, spy on `listProjectBudgets`; one test `:313` for disabled-until-budgets-resolve).
- `projectsManagement/__tests__/ProjectOverviewSection.test.tsx` (info fields, `fetchSummaries` mocked, no period or `router.push` assertion).
- `src/pages/analytics/hooks/__tests__/useAnalyticsFilters.test.ts` (Analytics URL/filters).

### Testing Framework and Patterns
Vitest + React Testing Library + user-event (`vite.config.ts` `test.projects` per AGENTS.md). No `TZ` setting found in `vite.config.ts`/`package.json` (grep for TZ/timezone: none), so local-time assertions depend on the runner's zone unless a test builds expected values from local `Date` fields.

### Coverage Gaps
- No test of `openAnalytics` (`router.push` query) or of the routing-summary effect's params.
- No test asserting `start_date` format/local midnight for any fallback.
- No fake-timer usage in the member-row integration test.

---

## 5. Configuration and Environment

### Environment Variables
None found relating to this area.

### Configuration Files
None governing it.

### Feature Flags and Deployment Concerns
`FEATURE_FLAGS.ROUTING_ANALYTICS` gates the routing summary; `isEnterpriseEdition()` gates the member-row item. No deployment changes found.

---

## 6. Risk Indicators

- Existing mechanism kept/changed: the fallback lives in one shared util with three consumers (Existing Implementations A-C); a change to its shape touches `ProjectOverviewSection.tsx:322,358` and `getAnalyticsMemberLink.ts:38-47`, plus the 6 test assertions listed in Consumers.
- Speculative: the `'start_date' in period` discrimination and `period.end_date` reads in both callers assume the date branch carries `end_date`; a start-only result changes that assumption in two places.
- Speculative: the member link emits `end_date=''`/`time_period=''` placeholders; Analytics treats empty strings as absent (`filters.ts:161`), so this stays compatible with start-only.
- Routing summary effect first fires with `projectBudgets=[]` (before budgets load) and again after load; with the fallback now date-based, the first request's `start_date` is computed from `now` at effect time (existing double-fetch behaviour; `withCancellation` drops stale responses, `analytics.ts:172,192`).
- Backend acceptance of start-only on the summaries endpoint is unverified from this repo (frontend already sends start-only from the Analytics page via the same store method).
- Local-time vs UTC: all existing period math is UTC (`analyticsBudgetPeriod.ts:48-62`); no local start-of-month helper exists; tests depend on runner TZ (no TZ pin found).
- 30-minute flooring (`:131-132`) is applied to budget periods only; the picker itself uses `timeIntervals=30` (`DatePicker.tsx:176`) and the picker's own emitted string has no ms.
- Edge: `hasBudgetPeriod`-style checks in `ProjectMembersManager`-driven link depend on `budgetsLoaded`; failure path `.catch(console.error)` then `.finally` -> enabled with `[]` (AC9 already reachable, no error).

---

## 7. Summary for Complexity Assessment

Small, localized change. One shared utility (`computeAnalyticsBudgetPeriod`) feeds three consumers: `openAnalytics` and the routing-summary effect in `ProjectOverviewSection.tsx`, and `getAnalyticsMemberLink.ts` (used by `ProjectMembersManager.tsx:953`). The fallback branch (`analyticsBudgetPeriod.ts:128-130`) is the only place producing Last 30 Days for these links; the D5 cases (cannot see budgets, load failure) already collapse to an empty budget list in both the Overview and members table, so they reach the same branch. No Analytics page, store, backend or date-picker code is needed: the URL parser accepts a start-only ISO UTC value, treats empty `end_date`/`time_period` strings as absent, lets URL filters beat saved ones, and the picker renders ISO as local time.

Technical novelty is low but there is a type-shape ripple: both link builders and the effect read the date branch assuming both bounds. No local "start of month" helper exists; dates are ISO UTC strings everywhere (picker emits `toISOString()` minus ms). Existing tests: 5 fallback assertions in `analyticsBudgetPeriod.test.ts` and 1 no-period test in `getAnalyticsMemberLink.test.ts` encode the old behaviour; no tests cover `openAnalytics` or the routing effect, and no TZ is pinned in the test config.

Key risks: start-only acceptance by the backend summaries endpoint (unverified, same call path already used by the Analytics page), local-time test determinism, and the double routing fetch when budgets load after first render.

---

## 8. External References

None named by the task.
