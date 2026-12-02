> **Superseded in part (MR !2325 review, 2026-11-19):** Tasks 1 to 2 (the card "Marketplace" label and `HostedUsesLabel` card variant) and Tasks 4 to 6 below (Insights time-only filtering, the per-app modal) are replaced by `docs/superpowers/plans/2026-11-19-hosted-usage-split.md`: all Insights filters apply, there is no modal, and per-app usage is a Usage tab on the details page (AC7, AC9, AC10, D15 rewritten).

# Hosted app usage analytics UI Implementation Plan

> **Superseded in part (MR !2325 review):** the 7 / 30 / 90 period control, `HostedUsagePeriod`, `period_days` and the "period captured at open" wording below are replaced by `plan-common-time-filters.md` (widget and modal follow the Insights time filter).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Show hosted-app unique-user counts on the marketplace card and details page, and add a Hosted Apps Analytics tab with a per-app usage modal.

**Architecture:** Data goes through `analyticsStore` (`fetchWithState` with cancellation, extended to carry the error status). The tab reuses `UaTable`, `Tile`, `Popup` and `SelectButton` from Usage Attribution. Details is a standalone component wrapped by a modal.

**Tech Stack:** React, TypeScript, Valtio, Chart.js, Tailwind, Vitest.

**Spec:** `docs/superpowers/tasks/2026-11-16-epmcdme-17242-frontend/spec.md` (UI only; backend contract is verified there).

Conventions: commit per task using the repository's existing convention (ticket key EPMCDME-17242). New files carry the licence header; tests go in `__tests__/` next to the code. `UaTable` is imported from `usage-attribution/tables/` (cross-folder dependency, recorded, not moved). Do not touch `.serena`. No backend changes; no whole-suite gates or browser checks (later stages).

## Global Constraints

- Periods are 7 / 30 / 90 days only, default 30; table page size default 10 with `UA_TABLE_PAGE_OPTIONS`; `page` is zero-indexed; sort is descending only (`opens` default, `unique_users`).
- No truncation note: the backend ranks every in-scope app and returns no `truncated` field. A "Period figures start on <first_data_date>" note sits under the table instead.
- 404 on details renders "This application is not available"; "Never" for null last open; count 0 renders "0 uses"; singular "1 use".
- Render only: name, project, owner display name, opens, unique users, last open (and all-time unique users in details). No user ids, names or emails.
- Tab gated on `features:hostedApplications` only (no role check); do not redirect before the flag has loaded.

## Review Focus

- Superseded failing request must not overwrite the latest request's data or error (Task 1).
- Count `0` and `null` must differ: 0 shows "0 uses", null (unpublished) shows nothing (Task 3).
- Period control changed while the modal is open must not change modal title/tiles/chart (Task 6).
- Descending-only columns must never show an ascending indicator (Task 5).
- Direct load of `?tab=hosted-apps` before the flag resolves must not redirect away (Task 4).

---

### Task 1: fetchWithState carries error status and guards error write

**Files:**
- Modify: `src/store/analytics.ts:203-214` (catch block of `fetchWithState`); error type declaration for `store.error` in the same file
- Test: `src/store/__tests__/analytics.fetchWithState.test.ts`

**Interfaces:**
- Produces: stored error (`store.error[key]`) gains optional `status?: number` (taken from the thrown `Response`); existing readers ignore it.

Test-first: yes — a failing request answered with 404 stores `error[key].status === 404`; with two overlapping cancellable calls, the first rejecting late leaves the second's error/data intact.

- [ ] Write the two tests above (mock `api.get`), confirm they fail.
- [ ] In the catch block add `status` (from `error?.status`) to the stored error and wrap the `store.error[key] = ...` write in the same generation check already used for `loading` (`!withCancellation || requestGeneration === generations.get(key)`). Do not add a second request path.
- [ ] Run the new test file; expect PASS.

### Task 2: Types and store methods for hosted usage

**Files:**
- Modify: `src/types/analytics.ts` (add types and enum value), `src/store/analytics.ts` (two methods + interface entries)
- Test: `src/store/__tests__/analytics.hostedUsage.test.ts`

**Interfaces:**
- Produces: `AnalyticsDashboard.hostedApps = 'hosted-apps'`; types `HostedUsagePeriod = 7 | 30 | 90`, `HostedUsageSort = 'opens' | 'unique_users'`, `HostedUsageListItem`, `HostedUsageListResponse`, `HostedAppUsageResponse` mirroring the spec's backend fields.
- Produces: `analyticsStore.fetchHostedAppsUsage(params: { period: HostedUsagePeriod; sort: HostedUsageSort; page: number; per_page: number }): Promise<HostedUsageListResponse | null>` (key `hostedAppsUsage`, `withCancellation`).
- Produces: `analyticsStore.fetchHostedAppUsage(appId: string, period: HostedUsagePeriod): Promise<HostedAppUsageResponse | null>` (key `hostedAppUsage`, `withCancellation`, path built with `encodeURIComponent(appId)`).
- Produces: `isHostedUsageNotAvailable(error: { status?: number } | null): boolean` exported from the store file, the single place that maps 404 to "not available" (a 403 other than `FEATURE_DISABLED` is not mapped; backend move to 403 is a one-line change here).

Test-first: yes — `fetchHostedAppsUsage` requests `/v1/analytics/hosted-applications/usage` with the given params; `fetchHostedAppUsage('a/b', 30)` requests `.../hosted-applications/a%2Fb/usage`; `isHostedUsageNotAvailable({status: 404})` is true, `{status: 403}` and `null` false.

- [ ] Write tests, run, confirm fail.
- [ ] Implement per the interfaces, following `fetchTabularData` style in `src/store/analytics.ts:102`.
- [ ] Run tests; expect PASS.

### Task 3: Unique-user count on hosted card and details

**Files:**
- Create: `src/pages/applications/hosted/HostedUsesLabel.tsx`
- Modify: `src/types/entity/hostedApplication.ts:67` (add `unique_users_count?: number | null`), `src/pages/applications/hosted/HostedApplicationCard.tsx:130-131` (second status item after "Marketplace", within the `Card.tsx:186` status row), `src/pages/applications/hosted/HostedApplicationDetails.tsx:120` (beside "by <publisher>")
- Test: `src/pages/applications/hosted/__tests__/HostedUsesLabel.test.tsx` (plus a card assertion in `HostedApplicationCard.test.tsx`)

**Interfaces:**
- Produces: `HostedUsesLabel({ count: number | null | undefined, variant: 'card' | 'details' })` returns null for null/undefined or when the app is not published (callers pass the count only when `is_global`). `card`: `formatMetricCount(count)` + " use"/" uses", Tooltip and aria-label `formatExactCount(count)` + " total use(s)" (as `AssistantCard/StatusLabel.tsx:87,100`; no icon repeat of Marketplace). `details`: `formatCompactCount(count)` + " total use"/" total uses" (as `AssistantDetailsProfile.tsx:88-94`).

Test-first: yes — count 0 renders "0 uses", 1 renders "1 use", null renders nothing; card with `is_global` false and a count renders no label.

- [ ] Write tests, confirm fail.
- [ ] Implement the component; wire into card (only when `is_global` and count non-null; use `StatusItem` without icon) and details.
- [ ] Run the two test files; expect PASS.

### Task 4: Register the Hosted Apps tab and hide sidebar time filters

**Files:**
- Modify: `src/pages/analytics/components/AnalyticsFilters.tsx:45-56,211-234,288` (new `showTimeFilters?: boolean`, default true; hides period and start/end date inputs; hidden time values are kept on "Clear all" and do not make it appear, as for hidden project/user), `src/pages/analytics/AnalyticsPage.tsx:110-132,176-182` (validate tab like Usage Attribution, pass `showTimeFilters={!isHostedAppsTab}` and the project/user props false, note says "Period is chosen on the tab"), `src/pages/analytics/components/AnalyticsDashboard.tsx` (new tab after Usage Attribution, flag `features:hostedApplications` only, renders `HostedAppsTab`)
- Test: `src/pages/analytics/__tests__/AnalyticsPage.test.tsx`, `src/pages/analytics/components/__tests__/AnalyticsFilters.test.tsx`

**Interfaces:**
- Consumes: `AnalyticsDashboard.hostedApps` (Task 2), `HostedAppsTab` default export from `src/pages/analytics/hosted-apps/HostedAppsTab.tsx` (Task 5; stub it first so this task compiles and the tab renders an empty placeholder until Task 5).

Test-first: yes — with the flag on and a non-admin user, the Hosted Apps tab is present and `?tab=hosted-apps` stays selected; while the flag is unresolved no redirect happens; with `showTimeFilters={false}` no period/date inputs render and "Clear all" ignores time values.

- [ ] Write tests, confirm fail.
- [ ] Implement edits; create the stub tab component.
- [ ] Run both test files; expect PASS.

### Task 5: Hosted Apps tab with all-apps table

**Files:**
- Create: `src/pages/analytics/hosted-apps/HostedAppsTab.tsx`, `src/pages/analytics/hosted-apps/HostedAppsTable.tsx`
- Test: `src/pages/analytics/hosted-apps/__tests__/HostedAppsTab.test.tsx`

**Interfaces:**
- Consumes: `fetchHostedAppsUsage` (Task 2), `UaTable`, `UA_TABLE_PAGE_OPTIONS`, `AnalyticsWidget`, `SelectButton` (as `UsageAttributionTab.tsx:165`), name-button pattern of `SharedProjectsTable.tsx:78`, loading/error/empty states of `SharedProjectsTable` (`loading && !data`, error only without data, inline error with kept data, empty-scope text).
- Produces: `HostedAppsTab()` holding `period` (default 30), `sort` as `{ key: 'opens' | 'unique_users'; order: 'desc' }` (order always desc), `page`; period or sort change resets page to 0. Columns: name button, project, owner display name, opens, unique users, last open ("Never" when null, `formatUtcDate`); only opens and unique users sortable. Renders the start-date note under the table. Row click or name button calls `setSelected({ appId, period })` (local state; Task 6 renders the modal).
- Check how `Table` renders the sort indicator; adjust the column config, not `Table`, so no ascending indicator appears.

Test-first: yes — initial request is period 30, sort opens, page 0; clicking the unique-users header requests `sort=unique_users` page 0; the start-date note shows only when `first_data_date` is set; the unavailable state shows dashes and disables the sorts; `last_opened_at: null` shows "Never"; no ascending indicator rendered.

- [ ] Write tests, confirm fail.
- [ ] Implement tab and table; replace the Task 4 stub.
- [ ] Run test file; expect PASS.

### Task 6: One-app details component and modal

**Files:**
- Create: `src/pages/analytics/hosted-apps/HostedAppUsageDetails.tsx` (standalone: tiles + opens-per-day Chart.js bar chart over `daily[]`, in the style of `usage-attribution/widgets/Charts.tsx`), `src/pages/analytics/hosted-apps/HostedAppUsageModal.tsx` (`Popup` wrapper as `SharedProjectModal.tsx`)
- Modify: `src/pages/analytics/hosted-apps/HostedAppsTab.tsx` (render modal from the `{appId, period}` state)
- Test: `src/pages/analytics/hosted-apps/__tests__/HostedAppUsageModal.test.tsx`

**Interfaces:**
- Produces: `HostedAppUsageDetails({ appId: string; period: HostedUsagePeriod })` fetches via `fetchHostedAppUsage`; tiles (`widgets/Tile.tsx`): opens, unique users, all-time unique users, last open; note that period figures start on `first_data_date` and all-time figures are seeded from earlier launches. `isHostedUsageNotAvailable` error renders "This application is not available"; other errors use the standard error state.
- Produces: `HostedAppUsageModal({ appId: string; period: HostedUsagePeriod; onClose: () => void })`. Period is captured at open; closing returns to the table at the same page and sort.

Test-first: yes — a 404 shows "This application is not available" and leaves the table rendered; changing the tab period while the modal is open does not refetch or change the modal; tiles show the four figures and no user identifiers.

- [ ] Write tests, confirm fail.
- [ ] Implement components and wire the modal.
- [ ] Run test file; expect PASS.
