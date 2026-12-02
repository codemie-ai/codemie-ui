# Hosted usage split (Insights widget, Usage tab, card label) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Insights hosted usage a people-centric widget that honours every filter, move per-app usage to a two-view Usage tab on the app details page, and show one shared uses label on the hosted card.

**Architecture:** The backend (`codemie` branch `EPMCDME-17242_backend`) already splits the two routes; this plan only moves the UI onto them. The list becomes a `TabularResponse` mapped to typed rows; the per-app route takes `view=daily_30d|weekly_6m` and returns `buckets`. The design team's tab shell and `BarChartWidget` (commit `35bff82ea`) are kept; the chart gets an optional second series.

**Tech Stack:** React 18, TypeScript, Valtio store (`analyticsStore`), Chart.js via `react-chartjs-2`, Vitest + Testing Library, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-19-hosted-usage-split-design.md`

## Global Constraints

- Ticket key `EPMCDME-17242` prefixes every commit subject. Commits end with the lines `Generated with AI` and `Co-Authored-By: codemie-ai <codemie.ai@gmail.com>`. Commit only once the user has asked for commits (AGENTS.md); until then leave each task's commit step unticked and say so.
- Never stage `.serena/` or `.codemie/codemie-cli.config.json`.
- Tests: rewrite or delete only the tests this change breaks, and move existing tests with the code they cover. No other new suites unless the user asks.
- Gates run one at a time and each result is reported: `npm run lint`, `npm run typecheck`, `npx vitest run <paths>` (never chained). Reinstall from the lock file before trusting a result.
- View values and labels, verbatim: `daily_30d` = "Last 30 days, by day" (default), `weekly_6m` = "Last 6 months, by week".
- Series: opens = blue (the design's current bar colour), unique users = orange; both from theme/chart tokens, no hex literals. Legend and tooltip name both series.
- Chart caption, verbatim: "Unique users per bucket do not add up to the period's unique users."
- A `null` bucket value draws no bar (never 0). `period_start` and `first_data_date` are UTC.
- "Period figures start on <date>" shows only when `first_data_date` is later than `period_start`.
- Insights widget gate stays the `HOSTED_APPLICATIONS` feature flag only. No assistant or workflow card is touched.
- Existing 404 handling stays: `isHostedUsageNotAvailable(error)` shows "This application is not available".

## Review Focus

- Weekly view with `retention_limited: true` (the default config): note shown, chart still renders. Pinned in Task 5.
- Bucket with `opens: null, unique_users: null`: no bar for either series, tiles unaffected. Pinned in Tasks 4 and 5.
- Insights filters with empty `projects`/`users` arrays: sent as absent, not `[]`. Pinned in Task 2.
- `manageable: false` row: name is plain text, never a link; empty scope shows the empty text. Pinned in Task 3.
- Global app with `unique_users_count: null`: card shows no uses label and no "Marketplace" text. Pinned in Task 1.

---

### Task 1: Shared `MarketplaceUsesLabel` and the hosted card

**Files:**
- Create: `src/components/MarketplaceUsesLabel/MarketplaceUsesLabel.tsx`, `src/components/MarketplaceUsesLabel/index.ts`
- Create (moved tests): `src/components/MarketplaceUsesLabel/__tests__/MarketplaceUsesLabel.test.tsx`
- Modify: `src/pages/applications/hosted/HostedApplicationCard.tsx`, `src/pages/applications/hosted/HostedUsesLabel.tsx`, `src/pages/applications/hosted/HostedApplicationDetails.tsx` (drop the `variant` prop at its one call)
- Test: `src/pages/applications/hosted/__tests__/HostedApplicationCard.test.tsx`, `src/pages/applications/hosted/__tests__/HostedUsesLabel.test.tsx`

**Interfaces:**
- Produces: `default MarketplaceUsesLabel: FC<{ count: number }>` from `@/components/MarketplaceUsesLabel`. Renders an `<output>` with the diagram icon and `formatMetricCount(count) + ' use(s)'`; `aria-label` and tooltip (`data-tooltip-id="react-tooltip"`, `data-tooltip-content`) carry `formatExactCount(count) + ' total use(s)'`; class keeps `gap-1`, `text-xs`, `whitespace-nowrap`.
- Produces: `HostedUsesLabel` becomes `FC<{ count: number | null | undefined }>` (the details "N total use(s)" text only; null/undefined render nothing).

- [ ] **Step 1: Move the card-variant tests.** Port the three `variant="card"` tests from `HostedUsesLabel.test.tsx` (zero/one wording, compact plus exact aria-label, icon beside count with `gap-1`) into `MarketplaceUsesLabel.test.tsx` against the new component; drop `variant` from the remaining `HostedUsesLabel` tests (details text, no icon, null renders nothing).
- [ ] **Step 2: Rewrite card assertions** in `HostedApplicationCard.test.tsx` ("card labels"): a global app with count shows the uses label and no `Marketplace` text; `unique_users_count: null` shows neither; a non-global app keeps `Shared with project` / `Not shared with project` for the creator and nothing for an outsider. Run `npx vitest run src/components/MarketplaceUsesLabel src/pages/applications/hosted/__tests__/HostedApplicationCard.test.tsx src/pages/applications/hosted/__tests__/HostedUsesLabel.test.tsx`; expect FAIL.
- [ ] **Step 3: Implement** `MarketplaceUsesLabel` (copy the card-variant markup from `HostedUsesLabel`), the `index.ts` re-export, then trim `HostedUsesLabel` to the details text.
- [ ] **Step 4: Update the card.** In `HostedApplicationCard.tsx` a global app renders `<MarketplaceUsesLabel count={app.unique_users_count} />` only when the count is not null/undefined, no `Marketplace` `StatusItem`; make `StatusItem`'s `icon` prop required again. Update the details header call to the new `HostedUsesLabel` signature.
- [ ] **Step 5: Run the three test files again;** expect PASS.
- [ ] **Step 6: Commit** `EPMCDME-17242: Share one uses label for the hosted card` (see Global Constraints).

### Task 2: Types and store for the new backend contract

**Files:**
- Modify: `src/types/analytics.ts` (hosted section, ~line 506), `src/store/analytics.ts` (`fetchHostedAppsUsage`, `fetchHostedAppUsage`, their interface entries ~line 124)
- Create: `src/pages/analytics/hosted-apps/hostedUsageRows.ts`
- Test: `src/store/__tests__/analytics.hostedUsage.test.ts` is NOT created; cover through the widget and tab tests (Tasks 3 and 5). If a store test file for hosted usage already exists, update it.

**Interfaces:**
- Produces in `types/analytics.ts`:
  - `HostedUsageView = 'daily_30d' | 'weekly_6m'`
  - `HostedUsageListItem { app_id: string; name: string; project: string | null; owner: string; opens: number | null; unique_users: number | null; manageable: boolean }`
  - `HostedAppsUsageParams extends AnalyticsQueryParams { sort: HostedUsageSort; page: number; per_page: number }`
  - `HostedUsageBucket { start: string; opens: number | null; unique_users: number | null }`
  - `HostedAppUsageResponse { app_id; view: HostedUsageView; interval: 'day' | 'week'; period_start: string; period_end: string; retention_limited: boolean; first_data_date: string | null; period_available: boolean; opens: number | null; unique_users: number | null; buckets: HostedUsageBucket[]; all_time_unique_users: number; last_opened_at: string | null }`
  - Remove `HostedTimeFilters`, `HostedUsageListResponse`, and the `daily` field.
- Produces in `store/analytics.ts`: `fetchHostedAppsUsage(params: HostedAppsUsageParams): Promise<TabularResponse | null>` (same URL, same `hostedAppsUsage` key) and `fetchHostedAppUsage(appId: string, view: HostedUsageView): Promise<HostedAppUsageResponse | null>` (sends `{ view }` only).
- Produces `toHostedUsageRows(response: TabularResponse): HostedUsageListItem[]` in `hostedUsageRows.ts` (maps `data.rows` by column id).

- [ ] **Step 1: Update the types** as above.
- [ ] **Step 2: Clean the list params** in `fetchHostedAppsUsage` exactly as `fetchTabularData` does (empty `projects`/`users` arrays become absent); extract a tiny shared helper if that avoids duplication.
- [ ] **Step 3: Change `fetchHostedAppUsage`** to take `view` and send `{ view }`.
- [ ] **Step 4: Implement `toHostedUsageRows`.**
- [ ] **Step 5: `npm run typecheck`;** expect errors only in files Tasks 3 and 5 rewrite. Do not commit yet; Tasks 2 to 3 land as one commit `EPMCDME-17242: Read hosted usage from the people-centric list`.

### Task 3: Insights widget, table, and deletions

**Files:**
- Modify: `src/pages/analytics/hosted-apps/HostedAppsUsageWidget.tsx`, `src/pages/analytics/hosted-apps/HostedAppsTable.tsx`
- Delete: `HostedUsagePill.tsx`, `HostedAppUsageModal.tsx`, `HostedAppUsageDetails.tsx`, `timeFilters.ts` and tests `HostedUsagePill.test.tsx`, `HostedAppUsageModal.test.tsx`, `timeFilters.test.ts` (all under `src/pages/analytics/hosted-apps/`)
- Test: `__tests__/HostedAppsUsageWidget.test.tsx`, `__tests__/HostedAppsTable.test.tsx`, `src/pages/analytics/components/__tests__/InsightsTab.test.tsx` (only if it references removed behaviour)

**Interfaces:**
- Consumes: `fetchHostedAppsUsage`, `toHostedUsageRows`, `HostedUsageListItem` (Task 2); `hostedRoutes.details(id)` from `@/pages/applications/hosted/hostedRoutes`.
- Produces: `HostedAppsUsageWidget: FC<{ filters: AnalyticsQueryParams }>` (unchanged signature). `HostedAppsTable` props: `{ rows: HostedUsageListItem[]; sort: HostedSort; onSort(key): void; pagination: { page; perPage; totalCount; onChange(page, perPage?): void } }` (no `onOpen`, no `periodAvailable`).

- [ ] **Step 1: Rewrite the widget tests:** `passes every filter through` (project, users, time period reach `fetchHostedAppsUsage` with `sort`, `page`, `per_page`); `returns to page 0 when any filter changes`; `has no description claiming filters do not apply`; `shows the empty text when there are no rows`; `shows the error message`. Table tests: `renders plain numbers, no pills`; `links the name to the details page only when manageable`; `shows no Last open column`; `sorts by opens and unique users`.
- [ ] **Step 2: Run** `npx vitest run src/pages/analytics/hosted-apps`; expect FAIL.
- [ ] **Step 3: Widget:** pass `{ ...filters, sort, page, per_page }`; key the page reset on `JSON.stringify(filters)`; keep the `STORE_KEY` loading/error handling and the unmounted-guard; map with `toHostedUsageRows`; `totalCount` from `pagination.total_count`; remove the modal, selected state, `UNAVAILABLE_NOTE`, the `first_data_date` note and the time-filter picking. Description: "Opens and unique users of hosted applications within the selected filters."
- [ ] **Step 4: Table:** columns Application, Project, Owner, Opens, Unique users (numbers via the formatter the other Insights tables use, `formatNumber` from `../components/usage-attribution/utils`); name is a `react-router` `Link` when `manageable`, else plain text; drop `onRowClick`.
- [ ] **Step 5: Delete** the listed files; `grep -rn "HostedUsagePill\|HostedAppUsageModal\|HostedAppUsageDetails\|pickHostedTimeFilters" src` must print nothing.
- [ ] **Step 6: Run** `npx vitest run src/pages/analytics`; expect PASS. Commit with Task 2.

### Task 4: Second series in `BarChartWidget`

**Files:**
- Modify: `src/pages/analytics/components/widgets/BarChartWidget.tsx`
- Test: `src/pages/analytics/components/widgets/__tests__/BarChartWidget.test.tsx` (extend)

**Interfaces:**
- Produces: optional prop `secondarySeries?: { valueField: string; label: string; color: string }` on `BarChartWidgetProps`. Absent: behaviour and rendered datasets identical to today.

- [ ] **Step 1: Write the tests** in the existing file: `draws one dataset when no secondarySeries is given` (regression); `draws a second dataset in the given colour with the given label`; `shows a legend only when two series are drawn`; `a null in either series draws no bar`; `tooltip lists both figures for the hovered bucket`. Run the file; expect the new ones FAIL.
- [ ] **Step 2: Implement:** when `secondarySeries` is set, push a second dataset (`toSeriesPoint(row[valueField])`, `backgroundColor`/`borderColor` = `color`, same radius and thickness options), enable `plugins.legend` with label text colour from the existing `textColor`, and make the tooltip `label` callback return one line per dataset (`label: formatted value`). The first dataset's `label` becomes `yAxisLabel`'s column label as today. Do not change any default path.
- [ ] **Step 3: Run** the BarChartWidget test files (`BarChartWidget*.test.tsx`); expect PASS. If the extension cannot stay backward-compatible, stop and report; the fallback is a local Chart.js `Bar` in the tab (design doc).
- [ ] **Step 4: Commit** `EPMCDME-17242: Let the bar chart draw a second series`.

### Task 5: Usage tab on the two views

**Files:**
- Modify: `src/pages/applications/hosted/HostedUsageTab.tsx`
- Test: `src/pages/applications/hosted/__tests__/HostedUsageTab.test.tsx`, `src/pages/applications/hosted/__tests__/HostedApplicationDetails.integration.test.tsx` (usage fixtures only)

**Interfaces:**
- Consumes: `fetchHostedAppUsage(appId, view)` and `HostedAppUsageResponse` (Task 2); `BarChartWidget` with `secondarySeries` (Task 4); `SelectButton` from `@/components/SelectButton` (`options: SelectButtonOption[]`, `value`, `onChange(value: string)`), labelled for assistive tech.
- Produces: `HostedUsageTab: FC<{ appId: string }>` (unchanged).

- [ ] **Step 1: Update the tab tests** (mock `BarChartWidget` as the existing test does, also exposing `secondarySeries`): `defaults to the 30-day daily view and fetches daily_30d`; `switching to the 6-month view refetches weekly_6m`; `tiles follow the selected view`; `chart rows come from buckets with start as the date and null kept null`; `shows the caption about bucket uniques`; `shows "Period figures start on" only when first_data_date is later than period_start`; `shows the retention note when retention_limited`; `period_available false shows the unavailable text and dashes in the tiles`; `404 shows "This application is not available"`; `retry refetches`. Update the integration test's usage fixture to the new response shape.
- [ ] **Step 2: Run** `npx vitest run src/pages/applications/hosted`; expect FAIL.
- [ ] **Step 3: Implement.** Replace `PERIODS`, `UsagePeriod`, `getUsageFilters` and the `Select` with the two-option `SelectButton` (state `view: HostedUsageView`, default `daily_30d`); fetch on `[appId, view, retryVersion]`; tile descriptions name the window ("Last 30 days" / "Last 6 months"); chart title "Opens and unique users per day" / "per week"; `dataOverride` built from `buckets` (`date` = `start`, `opens`, `unique_users`) with the series `unique_users` coloured orange and opens blue; keyboard points read "N opens, M unique users" (a null bucket reads "no data before release"); caption under the chart; weekly tooltip/keyboard label "Week of <date>"; retention note: "History is kept for a limited time; this view starts on <period_start date>."; period-start note per Global Constraints. Keep the design's loading, error, retry, empty-state and all-time sections.
- [ ] **Step 4: Run** the hosted tests again; expect PASS.
- [ ] **Step 5: Commit** `EPMCDME-17242: Move the usage tab to the daily and weekly views`.

### Task 6: Documents and MR notes

**Files:**
- Modify: `docs/superpowers/tasks/2026-11-16-epmcdme-17242-frontend/{story,spec,plan}.md`, `spec-common-time-filters.md`, `plan-common-time-filters.md`, `docs/superpowers/specs/2026-11-17-hosted-usage-insights-widget-design.md`, `docs/superpowers/plans/2026-11-17-hosted-usage-insights-widget.md`

- [ ] **Step 1: Rewrite AC9, AC10, AC7 and D15** in `story.md`: Insights is people-centric (analytics role scope, all filters, no modal, name links for managers); the Usage tab (managers, auditors) holds the per-app view with the two-view switch, buckets, tiles, all-time figures and the release-date note; D13/D3 stop saying the Usage tab was dropped. Mirror the statements in `spec.md` and `plan.md`.
- [ ] **Step 2: Mark the older time-filter spec/plan, the 2026-11-17 widget design and plan as superseded** by the 2026-11-19 design (one pointer line at the top of each).
- [ ] **Step 3: Draft the MR notes** (reply text, not a file): the retention answer (default 180 days, weekly window reaches 182, so `retention_limited` is normally true and the UI says so); the second bar follows reviewer note 2545500 while the design mockup shows opens only; the follow-up wording for assistant and workflow cards (design doc).
- [ ] **Step 4: Commit** `EPMCDME-17242: Rewrite the hosted usage story, spec and plan for the split`.

### Task 7: Gates

- [ ] **Step 1:** `npm run lint`; expect no errors in touched files.
- [ ] **Step 2:** `npm run typecheck`; expect clean.
- [ ] **Step 3:** `npx vitest run src/pages/analytics src/pages/applications src/components/MarketplaceUsesLabel`; expect all pass; quote the `Test Files` line.
- [ ] **Step 4:** `grep -rn "HostedTimeFilters\|usage_scope\|\.daily\b" src/pages/analytics src/pages/applications src/store src/types` prints nothing relevant.
- [ ] **Step 5:** Report each gate's result separately. Browser verification per `.ai-run/guides/testing/local-verification.md` is a separate step the user decides on.
