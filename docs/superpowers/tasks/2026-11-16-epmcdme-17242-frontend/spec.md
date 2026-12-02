> **Superseded in part (MR !2325 review, 2026-11-19):** the Insights widget now follows every Insights filter and has no details modal; one-app usage moved to a Usage tab on the app details page with a two-way view switch. See `docs/superpowers/specs/2026-11-19-hosted-usage-split-design.md` and its plan. Points 2, 3 and 5 and the AC lines below are rewritten; other lines that still mention the time filter only or the modal are historical.

# Hosted app usage analytics: UI (EPMCDME-17242, child `usage-analytics-ui`)

Scope: `codemie-ui` only. Backend is done in the sibling repo (`codemie`); contracts below were read there, not guessed.

## Backend contract (verified)

- `unique_users_count` on the hosted app projection (`service/hosted_applications/projections.py:65`): integer for a published app, `null` while unpublished. Present on list and detail. The UI type `HostedApplication` (`src/types/entity/hostedApplication.ts:67`) has no such field yet.
- `GET /v1/analytics/hosted-applications/usage?time_period&start_date&end_date&sort=opens|unique_users&page=&per_page=` (`rest_api/routers/analytics/hosted_applications.py:57`). `page` is zero-indexed, sort is descending only and server-side, `per_page` 1-1000. Returns `first_data_date`, `period_start`, `period_end`, `period_available`, `total`, `page`, `per_page`, `items[]` with `app_id, name, project` (nullable)`, owner.display_name, opens, unique_users` (both null when `period_available` is false)`, all_time_unique_users, last_opened_at` (nullable ISO). No search, no totals row.
- `GET /v1/analytics/hosted-applications/{app_id}/usage?time_period&start_date&end_date` returns `app_id, period_start, period_end, first_data_date, opens, unique_users, daily[{date, opens}]` (zero-filled), `all_time_unique_users, last_opened_at`.
- Every in-scope app is ranked (no cap, no `truncated` field); when `period_available` is false the list is in name order and the period figures are null.
- Errors: an app outside the caller's scope or missing answers **404** (not 403); **403** `FEATURE_DISABLED` when hosting is off. Responses are `no-store`. Scope is enforced by the backend; the UI never filters for security.
- **404 is the confirmed backend behaviour** for an out-of-scope or missing app (the backend answers `not_found()`); the mapping function in the store stays the single place to change.

## Behavior

1. **Marketplace card and details page (AC5, AC6).** For a published app (`is_global`) with a non-null `unique_users_count`:
   - Card: a published app shows only the uses label (no "Marketplace" text), as assistant cards do: the shared `src/components/MarketplaceUsesLabel` renders the diagram icon beside "N use/uses" in compact form (`formatMetricCount`), with exact tooltip and aria-label "N total use/uses" (`formatExactCount`). An unpublished app keeps "Shared with project" / "Not shared with project" for the creator and project members (reviewer, MR !2325). The status row is `Card.tsx:186` (`flex gap-3`; it wraps below the actions on narrow cards as today).
   - Details: "N total use/uses" (`formatCompactCount`) beside "by <publisher>" (`HostedApplicationDetails.tsx:120`), wording as `AssistantDetailsProfile.tsx:88-94`.
   - The card uses the shared `MarketplaceUsesLabel`; the details header keeps its own "N total use/uses" text (`HostedUsesLabel`). Moving the assistant and workflow cards onto the shared label is a follow-up, not part of this change.
   - Count 0 shows "0 uses". Unpublished apps show nothing new.
2. **Hosted usage widget on Insights (AC9, AC10).** A widget in its own `<section>` in `InsightsTab.tsx`, directly after the Workflows section, shown to every user when `features:hostedApplications` is on. It is people-centric like every other Insights widget: all Insights filters (time period, dates, projects, users) go to the backend with the sort and page, and the backend's analytics-role scope decides which rows come back. Columns: Application, Project, Owner, Opens, Unique users, plain numbers. The name links to the app's details page when the row says `manageable`. No details modal and no filters note.
3. **Filters.** The widget takes the Insights `filters` unchanged and returns to page 0 when any of them changes. Replaces the time-only filtering and the earlier 7 / 30 / 90 `SelectButton` (reviewer decisions, MR !2325).
4. **Insights table.** `UaTable` with server pagination. Columns: application (a link to the details page when the row is `manageable`, plain text otherwise), project, owner, opens, unique users, both as plain numbers; the opens and unique users headers sort server-side, descending only. No last-open column and no row click.
5. **One-app usage (AC7).** A Usage tab on the app details page (`HostedUsageTab`), shown to managers and auditors, with a two-way switch (`daily_30d` "Last 30 days, by day", `weekly_6m` "Last 6 months, by week"), tiles for opens and unique users of the view, a grouped bar chart of opens and unique users per bucket, all-time unique users and last open. Data from `/analytics/hosted-applications/{app_id}/usage?view=...`.
6. **Requests, errors, states (AC8).** Table and details load through `analyticsStore` methods built on `fetchWithState` with `withCancellation` (`src/store/analytics.ts:161`, aborts the superseded request and ignores its response), one key for the list and one for the details; so the latest period, sort, page or app always wins. Page changes reset to page 0 on a period or sort change. The details path encodes the app id (`encodeURIComponent`). Loading, error and empty states as `SharedProjectsTable`: `AnalyticsWidget` with `loading={loading && !data}`, `error` only when there is no data, an inline error line when older data is kept, and an empty-state text when the scope has no apps.
   - **Status reaches the component through the helper.** `fetchWithState` today stores `parseErrorResponse(...)` and drops the response (`analytics.ts:203-214`), so the status cannot be read by the caller. The change is to the helper itself, in the analytics store only: the stored error also carries `status` (additive; existing readers ignore it), and the error write is guarded by the same generation check as the loading write (`analytics.ts:208` versus `:210`), so a superseded failing request cannot overwrite the error of the latest one. No second request or cancellation path is added, and the new methods do not call `api.get` directly.
   - **404 mapping in one place.** One function in the store maps a details error to "not available" for a 404. It is the only place that knows the status, so a backend move to 403 is a one-line change there.
   - A 404 on the details request shows "This application is not available" inside the modal (same text for missing and out of scope), with the table untouched. Any other 403 (including `FEATURE_DISABLED`) shows the standard error state; the widget itself is hidden by the flag.
7. **Privacy (AC11).** Only the fields above are rendered; no user names, emails or ids beyond the owner's display name.

## Alignment with existing Analytics views

| UI element | Reused (existing) | Divergence and reason |
|---|---|---|
| Placement, gating | `InsightsTab.tsx` sections, `useFeatureFlag(FEATURE_FLAGS.HOSTED_APPLICATIONS)` | Flag only, no role check: AC10 |
| Sidebar filters | Insights filters stay visible | Only the time filter feeds this widget; project and user filters do not apply (AC10, D15); stated in the widget description |
| Time window | Insights `filters` (`time_period`, `start_date`, `end_date`) | Replaced the widget's own 7 / 30 / 90 control: the backend now accepts the common time filters (reviewer decision, MR !2325) |
| Table, sort, pagination | `usage-attribution/tables/UaTable.tsx` (imported from another view's folder; recorded, not moved in this change), `nextSort` not used, `UA_TABLE_PAGE_OPTIONS`, page state as `useUaPage` | Descending-only sort on two columns; no totals, no `SearchBox` |
| Drill-in | `Popup` modal with local state (`SharedProjectModal.tsx`, `modals/ModalParts.tsx`) | none |
| Figures | `widgets/Tile.tsx`, `formatNumber`, `formatUtcDate` from `usage-attribution/utils.ts` | none |
| Chart | Chart.js widgets (`usage-attribution/widgets/Charts.tsx`, `widgets/BarChartWidget.tsx`) | `BarChartWidget` fetches by `TabularMetricType`, so a small bar chart over `daily[]` is kept in the same style (unchanged) |
| Data and errors | `analyticsStore` + `fetchWithState`, types in `src/types/analytics.ts` (`PaginatedQueryParams`) | Helper gains `status` on the stored error and a generation-guarded error write (additive); UA has its own store for analysis polling, not needed here |
| Loading, error, empty | `AnalyticsWidget` props, inline kept-data error as `SharedProjectsTable.tsx:173` | none |

## Acceptance criteria

- AC5/AC6: the card shows the uses label without a "Marketplace" text; card and details show the unique-user count for published apps with assistant wording, singular for 1, 0 shown as 0, absent for unpublished.
- AC9: the Hosted Applications Usage widget on Insights lists apps with project, owner, opens and unique users within the Insights filters and the viewer's analytics scope; sortable by opens and unique users.
- AC10: the app name links to its details page when the viewer manages the app; the widget is available to every user when the flag is on.
- AC7: the Usage tab shows opens, unique users, per-bucket opens and unique users, all-time unique users and last open for the selected view, with the release-date and retention notes when they apply.
- AC8: a 404 on details shows "not available"; the widget is hidden when hosting is off; the Usage tab is shown only to managers and auditors.
- AC11: no per-user data rendered.
- Every Insights filter applies to the widget (AC9, D15).
- Opens and unique users are plain numbers; both headers sort server-side, descending only.
- A slow failing request superseded by a newer one does not replace the newer request's data or error.

## Decisions

- Drop the "Marketplace" label and keep the uses label alone, like assistant cards: reviewer decision (MR !2325, notes 2546221, 2546719, 2548777), replacing the earlier requester instruction.
- 404 on the details treated as "not available" for now, over expecting 403: current backend behaviour, pending confirmation by the requester — user
- Match Usage Attribution wherever it has a pattern (table, tiles, modal, widget states, sidebar note): the requester's instruction — user
- A widget inside Insights under Workflows, over a separate Analytics tab: requester's decision (supersedes the earlier tab decision). It follows the Insights time filter (earlier: its own period control, replaced by the reviewer's decision on MR !2325); table and details unchanged.
- Gated on the hosted-applications feature flag only, over admin-only gating: AC10 makes it available to every user.
- Replaced by the reviewer's decision on MR !2325: the widget follows the Insights time filter and the backend accepts the common time filters (earlier decision: a widget-local 7/30/90 control).
- Insights project and user filters do not feed the widget (AC10, D15): AC7/AC9/AC10 count every user whatever their project; only the time filter is passed. AC11a concerns existing reports and is unaffected.
- Opens and unique users as plain numbers in two sortable columns, like the other Insights tables: reviewer decision (MR !2325, note 2545500).
- `HostedUsagePill` removed with the pills (note 2545500).
- Details modal carried over unchanged, including the opens-per-day chart (requester's decision, after briefly dropping it).
- Details in a modal with local state over a URL-held selection or an inline panel: that is how Usage Attribution opens a row, and it removes the Back-to-failing-details loop.
- Modal state `{appId, filters}` captured at open, over reading the live filters: title and tiles cannot disagree.
- Server-side sort and paging with `UaTable`, over sorting loaded rows: the backend sorts and pages the whole in-scope list.
- Data through `analyticsStore` with cancellation, over a new dedicated store: the stale-response rule already exists there.
- Extend `fetchWithState` with `status` on the stored error and a generation-guarded error write, over calling `api.get` in the new methods or parsing the status out of `parseErrorResponse`: one cancellation mechanism, a reliable status, and it fixes the stale error overwrite for every tab; analytics store only.
- Map 404 to "not available" in one store function, over mapping in the component: a move to 403 is a one-line change.
- A 403 shows the standard error state, over hiding the widget at runtime: the flag already hides it.
- One shared "N use/uses" piece for the hosted card and details, over two copies; consolidation with assistants and skills left as a follow-up.

## Non-goals

- The app page has a Usage tab for managers and auditors only (AC7, D3).
- No separate Hosted Apps Analytics tab.
- No list of individual users, user names or emails anywhere (NG2, AC11).
- No export (NG3), no time-in-app (NG1), no Preview usage (NG6).
- No Marketplace Management cleanup view changes (NG7).
- No moving of `UaTable` out of the usage-attribution folder; no consolidation of assistant and skill "N uses" copies.
- No backend changes, no tests unless requested.

## Open risks

- Owner-scope apps are those the user manages (`manageable`); every user, project admins included, sees the apps they can manage; platform admins and auditors see all (backend behavior, story AC10, outside this child).
- Replaced by the reviewer's decision on MR !2325: the backend accepts the common time filters, so no widget-local control remains.
- **To confirm with backend:** list endpoint load now that every user can see the widget is not measured. UI side: the list loads when Insights is opened (the widget mounts with it), with no polling.
