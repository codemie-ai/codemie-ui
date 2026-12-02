# Hosted app usage: split Insights and the app's Usage tab (EPMCDME-17242, MR !2325)

Status: draft for approval. Source: reviewer notes 2545463, 2545500, 2546221, 2546719, 2548777 on MR !2325.
Backend (already implemented): `codemie-dev/codemie`, branch `EPMCDME-17242_backend` (MR !4880).

## Intent

The Insights hosted-usage widget is app-centric, so it ignores the project and user filters; it is the only Insights
widget that does. Two goals cannot share one widget:

1. On Insights, hosted usage behaves like every other widget: visibility follows the viewer's analytics role and the
   time, project and user filters all apply.
2. An app manager sees their app's usage from the app's side (every user's opens, aggregates only) on the app's
   details page.

The reviewer also wants one consistent "uses" caption on cards (note 2546221).

## Goals

- Insights widget is people-centric, applies all filters, has no details modal, shows plain numbers.
- Usage tab on the app details page, app-centric, with a two-way view switch instead of a period picker.
- Hosted card shows one shared uses label for a global app; no "Marketplace" text.
- Story, spec and plan documents match (AC7, AC9, AC10, D15).

## Non-goals

- Assistant and workflow cards stay as they are. A follow-up ticket is drafted below, not created.
- No custom date range or extra presets on the Usage tab.
- No new backend work; no change to who may read usage (the backend decides).

## Anti-goals

- The Insights widget must not quietly drop any filter again.
- The Usage tab must never show names or user ids, and must not show zero for a bucket before the release date
  (it is empty).

## Constraints

- `.ai-run/guides/` rules apply (AGENTS.md). Tests: update or delete only the tests the change breaks; new test
  suites only if asked. Nothing is committed until asked; commits carry `EPMCDME-17242`.
- The design team's commit `35bff82ea` (already pulled) is the base: it added `HostedApplicationTabs.tsx`,
  `HostedUsageTab.tsx` and a reworked `BarChartWidget.tsx`, built on the OLD API (`daily`, 7/30/90 `Select`).
  Keep its tab shell, access check (`canViewHostedUsage`: manager or auditor), `?tab=usage` URL state and look.

## Backend contract (read from the code, not assumed)

- `GET /analytics/hosted-applications/usage`: `TabularResponse`. Columns `app_id, name, project, owner (string),
  opens, unique_users, manageable (bool)`. Common params (`time_period`, `start_date`, `end_date`, `projects`,
  `users`, `page`, `per_page`) plus `sort=opens|unique_users`. `usage_scope` is gone. There is no `last_opened_at`,
  `first_data_date`, `period_available` or `all_time_unique_users` on the list.
- `GET /analytics/hosted-applications/{app_id}/usage?view=daily_30d|weekly_6m`: `view`, `interval` (`day|week`),
  `period_start`, `period_end`, `retention_limited`, `first_data_date`, `period_available`, `opens`,
  `unique_users`, `buckets[] {start, opens|null, unique_users|null}` (null before the release date; weeks start on
  Monday, UTC), `all_time_unique_users`, `last_opened_at`. Any caller without access gets 404.
- Retention: `HOSTED_USAGE_RETENTION_DAYS` defaults to 180 days, but the weekly window nominally reaches 182 days
  back, so with the default `retention_limited` is true for the weekly view. The UI must handle that as normal
  (answers the reviewer's retention question in note 2545500; mention it in the MR).

## Approaches considered

Usage tab placement: (A) tabs on the details page, (B) a section below the version list, (C) a separate route.
Chosen: A, and the design team already built it (`HostedApplicationTabs`).
Backend contract: code against the implemented contract rather than assumptions or waiting. Chosen.

## Design

### 1. Insights widget (`src/pages/analytics/hosted-apps/`)

- `HostedAppsUsageWidget`: pass the Insights `filters` to the store unchanged plus `sort`, `page`, `per_page`.
  Page resets to 0 when any filter changes (as today, but keyed on all filters). Remove `HostedAppUsageModal` use,
  the "filters do not apply" description, `UNAVAILABLE_NOTE` and the `first_data_date` note (the list no longer
  returns them). New description: opens and unique users of hosted applications within the Insights filters.
- `HostedAppsTable`: columns Application, Project, Owner, Opens, Unique users, as plain numbers (same number
  formatting as the other Insights tables). The application name is a `Link` to `hostedRoutes.details(app_id)` when
  `manageable`, otherwise plain text. No row click, no "Last open" column. Sort stays on opens and unique users.
- Types and store: list response becomes `TabularResponse`; `HostedAppsUsageParams` extends `AnalyticsQueryParams`;
  rows are mapped to a typed `HostedUsageListItem` (`manageable` added, `owner` a string, dropped fields removed).
- Delete: `HostedUsagePill` (+ test), `HostedAppUsageModal` (+ test), `HostedAppUsageDetails`, `timeFilters.ts`
  (+ test). Update `HostedAppsUsageWidget` and `InsightsTab` tests.

### 2. Usage tab (`src/pages/applications/hosted/HostedUsageTab.tsx`)

- Replace the 7/30/90 `Select` with a two-option switch: "Last 30 days, by day" (default, `daily_30d`) and
  "Last 6 months, by week" (`weekly_6m`), using the existing `SelectButton` with an accessible group label.
- Fetch `fetchHostedAppUsage(appId, view)`; the store sends `view` only (no time filters). Refetch on view change,
  keep the design's loading, error and retry states and its 404 "not available" handling.
- Tiles "Opens" and "Unique users" follow the view (description names the window). "All-time unique users" and
  "Last open" unchanged.
- Histogram: the design team's `BarChartWidget` look (insights style, screenshot) with TWO grouped bars per bucket,
  as note 2545500 asks (user decision, 2026-11-19): opens in blue (the design's current bar colour) and unique
  users in orange. Data from `buckets` (`start` -> the date label). Title "Opens and unique users per day" /
  "... per week" by view. Colours come from theme/chart tokens, not hard-coded hex.
  - `BarChartWidget` is single-series today, so it gets a small, optional, backward-compatible extension (a second
    value field with its own label and colour, plus a visible legend when two series are drawn). Other widgets keep
    their behaviour; if the extension cannot stay backward-compatible, a local Chart.js `Bar` in the tab is the
    fallback.
  - Colour is not the only cue: the legend names both series, the tooltip lists both figures, and the keyboard data
    points read both ("12 opens, 7 unique users").
  - A caption under the chart says unique users per bucket do not add up to the period's unique users.
  - A `null` bucket draws no bar for either series (empty, never 0). The widget already does this for one series
    (`toSeriesPoint`); the second series must too. The weekly label names the week start.
  - Fallback decided by the user: if two bars turn out not to be possible, follow the design mockup (opens only,
    caption dropped, unique users only in the tile).
- Notes: "Period figures start on <date>" only when `first_data_date` is later than `period_start`. When
  `retention_limited`, a note says history is kept for a limited time and the view starts on `period_start`.
  `period_available === false` keeps the design's "temporarily unavailable" text.
- Delete the old `getUsageFilters`/`PERIODS` code and the `daily` type field.

### 3. Hosted card (note 2546221, with 2546719 and 2548777)

- New `src/components/MarketplaceUsesLabel` (`count: number`): diagram icon, compact `N use(s)` via
  `formatMetricCount`, exact `N total use(s)` via `formatExactCount` in the tooltip and `aria-label`, one tooltip
  implementation (the `data-tooltip-id="react-tooltip"` one the hosted card uses today).
- `HostedApplicationCard`: a global app renders only this label (nothing when `unique_users_count` is null, as
  today); `Marketplace` text removed. A non-global app keeps `Shared with project` / `Not shared with project`,
  shown to creator and project members only (reviewer confirmed, note 2548777). `StatusItem` makes `icon` required
  again. Remove the `Marketplace` assertion in `HostedApplicationCard.test.tsx`.
- `HostedUsesLabel`: remove the `card` variant (and the now pointless `variant` prop); the details-page
  "N total uses" text stays as is. Update `HostedUsesLabel.test.tsx` accordingly.

### 4. Documents

Rewrite AC7, AC9, AC10 and D15 in `story.md`, and the matching statements in `spec.md` and `plan.md` under
`docs/superpowers/tasks/2026-11-16-epmcdme-17242-frontend/`; correct D13 and D3's remark about the dropped Usage tab.
Supersede `spec-common-time-filters.md` and `plan-common-time-filters.md` (they describe time-only filtering) with a
short pointer. Update `docs/superpowers/specs/2026-11-17-hosted-usage-insights-widget-design.md` the same way.

## Follow-up (draft, not filed)

"Use one shared `MarketplaceUsesLabel` on assistant and workflow cards": replace the GLOBAL branch of
`AssistantCard/StatusLabel.tsx` and `workflows/components/WorkflowMarketplace.tsx` with the component created in
EPMCDME-17242 so all three cards word the caption the same way (compact `N uses`, exact `N total uses` in tooltip and
`aria-label`).

## Calls made while reviewing this design (settled from the code, shown for checking)

- Paging: the list returns `pagination {page, per_page, total_count, has_more}` (`AnalyticsPagination`); the widget
  maps `total_count` to its existing pager, so only the store/type mapping changes.
- Widget visibility: unchanged, gated by the `HOSTED_APPLICATIONS` feature flag only, in `InsightsTab`. The
  backend's role scope decides what rows come back (platform admin/auditor all, project admin their projects' users,
  plain user own opens); an empty scope shows the existing "no applications" empty text.
- Null buckets: the backend sends one zero-filled bucket per day/week of the window, `null` only before the release
  date. The chart needs no padding or reordering; windows cut by retention simply start later. Two grouped bars
  (blue opens, orange unique users), see the Usage tab section. The design mockup shows opens only; the MR should
  note that the second bar follows reviewer note 2545500 and was chosen deliberately, so the design team can react.
- `period_available === false`: tiles show "—" (null), the chart is replaced by the "temporarily unavailable" text,
  all-time tiles still show. The 404 "not available" state is unchanged.
- Card for a non-global app: a viewer who is neither creator nor project member sees no status line, as today.
- Other consumers (grep): `HostedUsesLabel` is used only by the card and the details header; the deleted analytics
  files are used only by the widget, table and each other. Nothing else breaks.

## Left to the builder

- How exactly to extend `BarChartWidget` for a second series (prop shape), and the orange token to use.

- Exact wording of the retention note and bucket labels (kept short, plain, consistent with existing copy).
- File layout of any small helpers; which existing tests need updating (found by running them).
