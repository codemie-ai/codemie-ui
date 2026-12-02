> **Superseded (MR !2325 review, 2026-11-19):** time-only filtering and the per-app modal are replaced by `docs/superpowers/specs/2026-11-19-hosted-usage-split-design.md` (all Insights filters apply; one-app usage is a Usage tab on the details page).

# Hosted usage widget: follow the common time filters (change to spec.md)

Source: review of this MR (!2325), thread "use the time period from common filters, no extra picker". Reviewer's decision: change both repos, and AC7 (fixed 7/30/90 days) is no longer relevant. Backend counterpart: `codemie` task folder `2026-11-16-implement-the-back-end-part-of-jira-epmcdme-17242/spec-common-time-filters.md`.

## Decision

The widget has no period control of its own. It uses the Insights time filter (`time_period`, `start_date`, `end_date`), which the backend usage endpoints now accept. The project and user filters still do not apply to it: backend AC10 and D15 state that the view lists every app the viewer can manage whatever project is selected, and only the time filter applies.

## Behaviour

1. **Widget.** `HostedAppsUsageWidget` receives the Insights `filters` from `InsightsTab` and sends only `time_period`, `start_date`, `end_date` (never `users` or `projects`). The 7/30/90 `SelectButton`, the `period` state and `HostedUsagePeriod` are removed. A change of the time filter reloads the list and resets the page to 0, like a sort change. The description says the widget follows the time filter only and ignores the project and user filters.
2. **Details modal.** The state is `{appId, filters}`: the time filter is captured when the modal opens (as the period was), so the title, tiles and chart never disagree with a later filter change. The header shows the resolved window from the response (`period_start` to `period_end`, dates in UTC), replacing "Last N days". Tiles, chart and the "Period figures start on <date>" note are unchanged.
3. **Store and types.** `fetchHostedAppsUsage(params)` and `fetchHostedAppUsage(appId, filters)` pass the three filter params (no `period`). `HostedUsageListResponse` and `HostedAppUsageResponse` replace `period_days` with `period_start` and `period_end`. Same `fetchWithState` keys and cancellation as now.
4. **Chart.** Daily bars from the response's `daily`; a sub-day filter shows one or two bars (backend decision, same as the other Insights charts).
5. **Unavailable and null states** are unchanged (`period_available`, "—", disabled sorts, no chart).
6. **Errors.** A 400 (bad range) is shown as the existing error state with the message from the backend.

## Acceptance criteria

AC7 reworded as in the backend spec. In this folder's `spec.md` the "Period" item, the "Period control" alignment row, the "widget's own period selector" line, the "7/30/90" decision and the "revisit if the backend accepts a free date range" risk are replaced by the above; `plan.md` tasks that mention the period state, `HostedUsagePeriod` or "period captured at open" are updated the same way; `story.md` AC7 and AC9 follow the backend wording.

## Tests

- Widget: initial request carries the filter params and no `period`; changing the filter refetches with page 0; `users`/`projects` are never sent; no period buttons render.
- Modal: captures the filters at open and ignores a later filter change; header shows the response window.
- Store: params and path for both fetches. Fixtures use `period_start` / `period_end`.

## Out of scope

A widget-specific picker, hourly buckets, applying project or user filters to the widget.

## Dependency

The backend MR (!4880) must merge first, or together: until then the endpoints ignore the filter params and answer the default 30 days.
