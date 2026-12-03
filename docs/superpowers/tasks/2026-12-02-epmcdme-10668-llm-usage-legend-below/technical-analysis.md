# Technical Research

**Task**: analytics charts legend llm usage
**Generated**: 2026-12-02
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-10668 follow-up (after merge, PO request). On the Analytics page, the "expenses by model" / LLM usage charts: when 3 cards are shown in a row, the legend is currently rendered on the right of the chart. Agreed with the designer: with 3 cards the legend must go BELOW the chart. After merge the preview shows the legend on the right, which looks bad. Fix only for the LLM usage charts (not other charts). Commit EPMCDME-10668 a "Add expenses by model chart to Analytics page" is in git history of this repo (codemie-ui).

---

## 2. Codebase Findings

### Existing Implementations
- Purpose: legend below chart for the 3 LLM Usage cards.
- `src/pages/analytics/components/InsightsTab.tsx:117-170` - "LLM Usage" section; grid `grid-cols-1 lg:grid-cols-3` (commit aabdda53d changed it from `lg:grid-cols-2`) with 3 `DonutChartWidget`: "Requests by Model" (LLMS_USAGE), "CLI Requests by Model" (CLI_LLMS), "Top LLMs by Cost" (LLMS_EXPENSES, added by aabdda53d). Only place with 3 columns of donuts.
- `src/pages/analytics/components/widgets/DonutChartWidget.tsx:~190-222` (`renderChartContent`) - layout is hardcoded: `flex h-[400px] gap-4 p-4 max-sm:h-auto max-sm:flex-col`; chart wrapper `flex-1 ... max-sm:h-56`; `<ChartLegend>` to the right. Legend goes below only at `max-sm`. No prop for legend position (props: metricType, title, description, valueField, labelField, filters, extraParams, expandable, actions, colorByLabel, dataOverride, legendDetails, emptyStateLabel, className).
- `widgets/ChartLegend.tsx` - `flex-1 flex flex-col justify-center min-w-0 max-w-md`, inner list `max-h-[360px]` scroll; no orientation prop. Also used by BarChartWidget:496, PieChartWidget:196, CostView.tsx:393.
- Other DonutChartWidget consumers (all keep right-side legend today): InsightsTab (other usages), CLIInsightsTab:165-251, RoutingAnalyticsSection:46, leaderboard/LeaderboardTab:203, widgets/DynamicWidget:72, cli-analytics views (CostView:362, OverviewView:187, ToolsView:115, UsersView:248), cliInsights/CLIInsightsUserDetailsModal:102,112, cliInsights/EnrichedUserSection:187,214,241.

### Decisions Already in the Code
- Legend placement is decided inside the shared widget by viewport breakpoint only (`max-sm`), not by card count/column width. Reason: none found.
- Convention: widget variants via optional props with defaults (e.g. `emptyStateLabel`, `className`, `legendDetails`).

### Task Statements Checked Against the Code
- "3 cards in a row, legend on the right": holds (InsightsTab:118 `lg:grid-cols-3`; DonutChartWidget legend right).
- "Fix only for LLM usage charts": DonutChartWidget is shared by ~20 call sites -> any change in the widget default affects all; the 3 LLM usage widgets are the three in InsightsTab:119-165. Task wording "expenses by model / LLM usage charts" - unverified whether it means all 3 cards or only "Top LLMs by Cost"; but the "3 cards in a row" implies all 3 in that section.

### Consumers of Changed Contracts
- `DonutChartWidget` props / layout: ~20 call sites listed above; tests mock it in `src/pages/analytics/components/__tests__/InsightsTab.test.tsx` (`vi.mock('../widgets/DonutChartWidget'`, ~line 32), so a new prop passed from InsightsTab is visible only through the mock.
- `ChartLegend` consumers: BarChartWidget, PieChartWidget, CostView, DonutChartWidget.

### Architecture and Layers Affected
- UI presentational widgets only (pages/analytics/components/widgets, InsightsTab page composition). No store/API/type change.

### Integration Points
- `analyticsStore.fetchTabularData` used by the widget; not related to layout.

### Patterns and Conventions
- Tailwind utility classes, Valtio store, chart.js via react-chartjs-2 (legend disabled in chart options; custom ChartLegend used).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/` exists (AGENTS.md routes: components/component-patterns.md, styling/styling-guide.md, testing/testing-patterns.md). Not read in detail.

### Architectural Decisions
- None found for legend placement.

### Derived Conventions
- Optional prop with default preserving existing behaviour.

---

## 4. Testing Landscape

### Existing Coverage
- `widgets/__tests__/DonutChartWidget.test.tsx` (added/extended in aabdda53d), `__tests__/InsightsTab.test.tsx` (mocks DonutChartWidget).

### Testing Framework and Patterns
- Vitest + Testing Library; component mocks via `vi.mock`.

### Coverage Gaps
- No test asserts legend position/layout classes.

---

## 5. Configuration and Environment

### Environment Variables
- None relevant.
### Configuration Files
- None relevant (Tailwind classes only).
### Feature Flags and Deployment Concerns
- `isRoutingAnalyticsEnabled` gates a Routing section below the grid; unrelated.

---

## 6. Risk Indicators

- Shared widget: a default-layout change would affect ~20 other donuts (task forbids). Speculative: needs an opt-in on the widget.
- Layout is breakpoint-driven: grid is 3 columns only at `lg`; below `lg` cards are single-column full-width where a right legend may be acceptable. Whether "below" applies only at `lg` or at all widths is unconfirmed.
- 400px fixed height (`h-[400px]`, ChartLegend `max-h-[360px]`): legend below chart in a fixed-height card may overflow/squash the chart with 10+ legend items (TopN up to configured options). Visual check required.
- InsightsTab test mocks the widget, so layout cannot be verified by existing tests.
- Ambiguity: "Top LLMs by Cost" only vs all 3 LLM Usage cards.

---

## 7. Summary for Complexity Assessment

Small presentational change: one shared widget (`DonutChartWidget.tsx`, possibly `ChartLegend.tsx`) and one page composition (`InsightsTab.tsx`, 3 call sites). No data, API, store, config or type changes.

The widget has ~20 consumers with the legend hardcoded to the right (below only at `max-sm`), so scoping to LLM usage charts requires something the other consumers do not opt into. No novelty. Tests exist for both files but none cover layout; the page test mocks the widget.

Main risks: regressions in other donuts, fixed 400px height with a long legend below, and ambiguity about which cards/breakpoints.

---

## 8. External References

None named by the task
