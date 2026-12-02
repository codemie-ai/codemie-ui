> **Superseded (MR !2325 review, 2026-11-19):** time-only filtering and the per-app modal are replaced by `docs/superpowers/specs/2026-11-19-hosted-usage-split-design.md` (all Insights filters apply; one-app usage is a Usage tab on the details page).

# Hosted usage: card icon and Insights widget (EPMCDME-17242, UI only)

Size: small change. Presentation only; no store, API, sort or fetch logic changes.

## Intent
Make hosted apps consistent with existing surfaces: the hosted card's uses count reads like the assistants card, and the hosted-app usage stats move from their own Analytics tab into a compact widget under Workflows on Insights, with stats shown as counter pills (as the Projects management "Assignments" column).

## Goals
1. `HostedApplicationCard`: the 18x18 diagram icon sits directly beside "N uses" (assistants `StatusLabel` pattern: icon + text, `gap-1`, one item). The "Marketplace" text item is unchanged.
2. Remove the "Hosted Apps" tab (`AnalyticsDashboardType.hostedApps`, tab entry, flag validation, `isHostedAppsTab` branches, filters note). No compatibility handling for old `?tab=hostedApps` links (feature unreleased).
3. New widget in a new `<section>` after Workflows in `InsightsTab.tsx`, gated on `FEATURE_FLAGS.HOSTED_APPLICATIONS` only (AC10: every user).
4. Widget keeps: own 7/30/90 period selector, `fetchHostedAppsUsage` with server-side sort, pagination, truncation note, row click opening the details modal.
5. Table (approach A): Application / Project / Owner / Last open as text; Opens and Unique users in two separate columns, each a counter pill. Both headers stay sortable, descending only, default Opens.
6. Details modal: carried over unchanged (four tiles, release-date note, opens-per-day chart). AC7 in the story stays as written.

## Non-goals / anti-goals
- No change to `analyticsStore`, types, API calls or sort semantics.
- Widget must not silently apply Insights project/user/date filters (see Filters).
- No per-user data (AC11).

## Filters (checked against the ticket ACs)
- The usage endpoint takes only `period`, `sort`, `page`, `per_page`. AC9/AC10 say counts include every user whatever their project, and AC7 allows only 7/30/90 days. Applying the Insights project/user/date filters would contradict those, so the widget ignores them and keeps its own period selector. This matches the earlier decision, which already ignored them on the old tab.
- AC11a and D12 concern existing reports (users filter, summary unique users, DAU/MAU). Opens are recorded under the viewer's default project there. The widget is the D7 hosted-app view, which reads the app's project. Moving it into Insights changes neither side, so no AC breaks.
- Risk is perception: under an active project filter, the widget's figures will differ from neighbouring widgets by design. Mitigation: widget description states it is not affected by the project, user and date filters; period is set in the widget.
- Consequences: remove the `showTimeFilters` prop from `AnalyticsFilters` and the hosted-tab filters note (added on this branch for the tab; they become unused). Spec/story text describing a "tab" needs a follow-up edit (spec lines 21-22, 36, 53, 61-64).

## Approaches
- A (chosen): separate Opens / Unique users pill columns. Sorting untouched.
- B: one "Usage" pill column plus a separate sort control. Rejected: new sort UI, a logic-shaped change.

## Left to the builder (my calls, flag if you disagree)
- Pill component (decided): `ResourceCounterBadge` is fixed `w-[68px]`, too narrow for compact values like "12.3K". Build a small sibling pill with the same look and `min-w-[68px]`, compact count via `formatMetricCount`, exact count in the tooltip, rather than editing the Projects component.
- Icons for opens and unique users: pick from existing `assets/icons`.
- Widget uses `AnalyticsWidget` with `expandable={false}` as today; new files stay in `src/pages/analytics/hosted-apps/` (tab file becomes the widget).
- Update affected tests (`HostedAppsTab`, `AnalyticsPage`, `AnalyticsDashboard`, `HostedApplicationCard`, modal) only when you ask for tests.
