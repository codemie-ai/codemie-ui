# EPMCDME-10668 follow-up: legend below chart for LLM Usage donuts

Commit per task using the repository's existing convention (subject starts with `EPMCDME-10668:`).

## Acceptance criteria

- [ ] The 3 LLM Usage donut cards in InsightsTab show the legend below the chart at all widths.
- [ ] With the legend below, the card is at least 400px high and at most 600px high; a longer legend scrolls once the card passes 600px, and the chart is not squashed.
- [ ] Every other DonutChartWidget consumer keeps its right-side legend and fixed 400px height (default layout unchanged).

Assumptions:
1. Applies to all 3 LLM Usage cards (Requests by Model, CLI Requests by Model, Top LLMs by Cost).
2. Opt-in prop `legendPosition?: 'right' | 'bottom'` on `DonutChartWidget`, default `'right'`; the other ~20 consumers are untouched.
3. Bottom mode replaces the fixed `h-[400px]` with `min-h-[400px] max-h-[600px]` (user review request).

## Task 1 - DonutChartWidget `legendPosition` prop

Files: `src/pages/analytics/components/widgets/DonutChartWidget.tsx` (props at :38-54, `renderChartContent` at :203-221), `src/pages/analytics/components/widgets/ChartLegend.tsx` (only if it needs a sizing hook), `src/pages/analytics/components/widgets/__tests__/DonutChartWidget.test.tsx`.

Test-first: yes - with `legendPosition="bottom"` and non-empty data, the content container (via a `data-testid`) has `flex-col`, `min-h-[400px]` and `max-h-[600px]` and does not have `h-[400px]`; with the prop omitted it keeps `h-[400px]` and has none of those. Follow the render and mock setup of the existing cases at test file :46-90.

- [ ] Add the prop with default `'right'`. Default classes at :214 must stay byte-identical, including `h-[400px]`.
- [ ] When `'bottom'`, lay the wrapper out as `flex-col` at all widths, with `min-h-[400px] max-h-[600px]` in place of `h-[400px]`. The content scrolls (`overflow-y-auto`) once it passes 600px, so the legend is never clipped.
- [ ] The chart wrapper (:215) needs a fixed minimum chart height in bottom mode (for example `min-h-56`) so the donut is not squashed. Add an optional `className` to `ChartLegend` only if its inner `max-h-[360px]` list needs adjusting.
- [ ] The empty state at :206 keeps its `h-[400px]`.

## Task 2 - Use it in the 3 InsightsTab LLM Usage widgets

Files: `src/pages/analytics/components/InsightsTab.tsx:117-170`, `src/pages/analytics/components/__tests__/InsightsTab.test.tsx` (mocks DonutChartWidget, about :32).

Test-first: yes - the mocked `DonutChartWidget` receives `legendPosition="bottom"` for the LLMS_USAGE, CLI_LLMS and LLMS_EXPENSES widgets. Extend the mock to expose the prop, for example as a `data-legend-position` attribute.

- [ ] Pass `legendPosition="bottom"` on those three call sites and no others.
- [ ] Visual check in the browser (about 4 legend items, and 15 or more to cross 600px) is left to the calling flow's verification stage. It is not a plan task.

## Negative-constraint pass

- "Fix ONLY for the LLM usage charts; other DonutChartWidget consumers must not change": honored by the opt-in default `'right'` with unchanged classes (Task 1) and by passing the prop only at the 3 call sites (Task 2).
- "Chart must not be squashed": Task 1 minimum chart height in bottom mode.
- "Base min height 400px, max 600px, scroll after 600": Task 1 bottom-mode classes. The default keeps its fixed 400px height.
