> **Superseded (MR !2325 review, 2026-11-19):** time-only filtering and the per-app modal are replaced by `docs/superpowers/specs/2026-11-19-hosted-usage-split-design.md` (all Insights filters apply; one-app usage is a Usage tab on the details page).

# Hosted usage: card icon and Insights widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the hosted card's uses count with the assistants card, and move the hosted-app usage stats from their own Analytics tab into a counter-pill widget under Workflows on Insights.

**Architecture:** Presentation-only change on branch `EPMCDME-17242_frontend`. The existing `analyticsStore` fetches, server-side sort, pagination, period selector and details modal (chart included) are reused untouched. The tab file becomes a widget mounted in `InsightsTab`; the tab registration and the tab-only `showTimeFilters` sidebar prop are removed.

**Tech Stack:** React 18, TypeScript, Valtio (`analyticsStore`), Tailwind, `UaTable`, Chart.js, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-hosted-usage-insights-widget-design.md`; task spec `docs/superpowers/tasks/2026-11-16-epmcdme-17242-frontend/spec.md` (already updated to the widget); story AC5-AC11a in `story.md` there.

## Global Constraints

- UI only: no change to `src/store/analytics.ts`, `src/types/analytics.ts` data types, API calls, sort semantics (descending only, server-side, default `opens`) or paging.
- Gate the widget on `FEATURE_FLAGS.HOSTED_APPLICATIONS` only, no role check (AC10).
- Widget ignores Insights project/user/date filters; its description says: "Opens and unique users of hosted applications in your scope. Not affected by the project, user and date filters; choose the period here."
- Period options stay `7 / 30 / 90 days`, default 30. Truncation note text unchanged.
- Details modal carried over unchanged, opens-per-day chart included (AC7).
- "Marketplace" text on the hosted card is unchanged; the diagram icon moves beside "N use/uses".
- No `?tab=hostedApps` compatibility handling (feature unreleased).
- Project rules (`AGENTS.md`): no new tests unless the user asks; run gates one at a time and report each; never `git commit` unless asked, ticket key `EPMCDME-17242` on every commit when asked; reinstall from the lock file before trusting a result.
- Every new file starts with the repo's Apache licence header (copy from a neighbouring file).

## Review Focus

- Published app with `unique_users_count` null (`is_global` true): Marketplace text shows with no icon and no count, no crash.
- Count 0 and 1: "0 uses", "1 use"; large counts compact ("12.3K") with the exact figure in the tooltip and aria-label.
- Pill with a 5-character value ("12.3K") does not overflow or wrap.
- Opening the modal, then changing the widget period: modal keeps the period captured at open.
- Insights refresh (remount via `refreshKey`) refetches the widget; flag off renders no section and no request.
- Direct load of Insights while the feature flag is still unresolved shows no widget flash and no request.

---

### Task 1: Hosted card icon beside the uses count

**Files:**
- Modify: `src/pages/applications/hosted/HostedUsesLabel.tsx`
- Modify: `src/pages/applications/hosted/HostedApplicationCard.tsx:43-50,94-99`
- Test (repair only if it breaks): `src/pages/applications/hosted/__tests__/HostedApplicationCard.test.tsx`, `HostedUsesLabel.test.tsx`

**Interfaces:**
- Consumes: `DiagramSvg` from `@/assets/icons/diagram.svg?react` (already imported in the card); `HostedUsesLabel` props `{ count: number | null | undefined; variant: 'card' | 'details' }` (unchanged).
- Produces: `HostedUsesLabel` with `variant="card"` renders the diagram icon followed by the uses text inside the same `<output>`; `variant="details"` is unchanged.

- [ ] **Step 1: In `HostedUsesLabel.tsx`, card variant only:** import `DiagramSvg`; change the `<output>` classes to `flex flex-row items-center gap-1 whitespace-nowrap text-xs` (as `AssistantCard/StatusLabel.tsx` for the global case) and render `<DiagramSvg />` before the text. Keep `aria-label`, tooltip attributes and the `formatMetricCount` text as they are.
- [ ] **Step 2: In `HostedApplicationCard.tsx`:** make `StatusItem`'s `icon` prop optional (`icon?: ReactNode`) and, in the `is_global` branch, render `<StatusItem>Marketplace</StatusItem>` without `icon={<DiagramSvg />}`; remove the now-unused `DiagramSvg` import from this file.
- [ ] **Step 3: Verify** the card by running the type check: `npm run typecheck` — Expected: no errors.
- [ ] **Step 4: Run** `npx vitest run src/pages/applications/hosted/__tests__/HostedApplicationCard.test.tsx src/pages/applications/hosted/__tests__/HostedUsesLabel.test.tsx` — Expected: PASS; if a test asserts the Marketplace item's icon or the label's old class list, update that assertion only.

### Task 2: Counter pill component

**Files:**
- Create: `src/pages/analytics/hosted-apps/HostedUsagePill.tsx`

**Interfaces:**
- Consumes: `formatMetricCount`, `formatExactCount` from `@/utils/helpers`.
- Produces: `default export HostedUsagePill: FC<{ icon: ComponentType<SVGProps<SVGSVGElement>>; count: number; label: string }>` — a non-link pill with the look of `ResourceCounterBadge` (`flex items-center border rounded-md px-2 py-1 border-border-structural`, icon `w-5 h-5`, count in `span.ml-2`) but `min-w-[68px]` instead of `w-[68px]`.

- [ ] **Step 1: Implement `HostedUsagePill`** in the file above. Text is `formatMetricCount(count)`; tooltip and `aria-label` are `` `${formatExactCount(count)} ${label}` `` (e.g. "1,234 opens"), set via `data-tooltip-id="react-tooltip"` and `data-tooltip-content` as `ResourceCounterBadge` does. Do not edit `ResourceCounterBadge`.
- [ ] **Step 2: Verify:** `npm run typecheck` — Expected: no errors.

### Task 3: Pills in the usage table

**Files:**
- Modify: `src/pages/analytics/hosted-apps/HostedAppsTable.tsx` (columns `opens`, `unique_users`)

**Interfaces:**
- Consumes: `HostedUsagePill` (Task 2); icons `@/assets/icons/open.svg?react` for opens and `@/assets/icons/user.svg?react` for unique users (both 18x18; swap for a clearer existing icon if `open.svg` reads as "external link" in the browser check).
- Produces: unchanged `HostedAppsTable` props `{ rows, sort, onSort, onOpen, pagination }` and unchanged `HostedSortKey`/`HostedSort` exports.

- [ ] **Step 1: Replace** the `render` of the `opens` column with `<HostedUsagePill icon={OpensSvg} count={r.opens} label="opens" />` and of `unique_users` with `<HostedUsagePill icon={UserSvg} count={r.unique_users} label="unique users" />`. Leave `label`, `numeric`, the `SORTABLE` mapping and `onSort` wiring exactly as they are, so both headers remain the only sortable columns.
- [ ] **Step 2: Verify:** `npm run typecheck` — Expected: no errors. Remove the `formatNumber` import only if it becomes unused (it is still used elsewhere in the file? if not, drop it).

### Task 4: Widget on Insights; remove the tab

**Files:**
- Rename: `src/pages/analytics/hosted-apps/HostedAppsTab.tsx` → `HostedAppsUsageWidget.tsx` (`git mv`)
- Modify: `src/pages/analytics/hosted-apps/HostedAppsUsageWidget.tsx` (component name, description)
- Modify: `src/pages/analytics/components/InsightsTab.tsx:191-202`
- Modify: `src/pages/analytics/components/AnalyticsDashboard.tsx` (remove import line 29, prop `isHostedAppsEnabled` at 40/50, tab block 118-125, dep at 145)
- Modify: `src/pages/analytics/AnalyticsPage.tsx` (remove: `useFeatureFlag(FEATURE_FLAGS.HOSTED_APPLICATIONS)` block 62-64 and its `FEATURE_FLAGS` import if unused, `isHostedAppsTab` 86, flag-loaded guard 134, the `hostedApps` clause of `isFlagGatedTabEnabled` 139, deps 153-154, the `else if (isHostedAppsTab)` note 161-162, `!isHostedAppsTab` from `showProjectFilter`/`showUserFilter` 211-212, `showTimeFilters` 213, `isHostedAppsEnabled` prop 229)
- Modify: `src/types/analytics.ts:27` (remove enum member `hostedApps = 'hosted-apps'`)

**Interfaces:**
- Consumes: `HostedAppsTable`, `HostedAppUsageModal`, `AnalyticsWidget`, `SelectButton` (all unchanged); `useFeatureFlag(FEATURE_FLAGS.HOSTED_APPLICATIONS): [boolean, boolean]` (value, loaded).
- Produces: `default export HostedAppsUsageWidget: FC` (no props); `InsightsTab` renders it in its own `<section>` immediately after the Workflows `<section>` and before the "Row 3: Published to Marketplace + Webhooks Invocations" comment, only when the flag value is true.

- [ ] **Step 1: Rename** the file and component to `HostedAppsUsageWidget`; keep state, effect, store calls, `PERIOD_OPTIONS`, truncation note and modal exactly as they are. Change only the `description` prop to the Global Constraints sentence. Keep `title="Hosted Applications Usage"`.
- [ ] **Step 2: In `InsightsTab.tsx`:** `const [isHostedAppsEnabled] = useFeatureFlag(FEATURE_FLAGS.HOSTED_APPLICATIONS)` (both imports already exist in the file); after the Workflows `</section>` add `{isHostedAppsEnabled && (<section><div className="grid grid-cols-1 gap-6"><HostedAppsUsageWidget /></div></section>)}`. An unresolved flag reads as false, so nothing renders or fetches until it is known.
- [ ] **Step 3: Remove the tab** in `AnalyticsDashboard.tsx`, `AnalyticsPage.tsx` and the enum as listed above, leaving every other tab's logic (including the generic invalid-tab redirect) intact. Do not touch the Refresh button or `refreshKey`.
- [ ] **Step 4: Verify:** `npm run typecheck` — Expected: no errors (TypeScript flags any leftover `hostedApps` reference; `grep -rn "hostedApps\|HostedAppsTab\|isHostedAppsTab" src --include='*.ts' --include='*.tsx'` should list only tests, `analyticsStore.fetchHostedAppsUsage`, and the widget file).

### Task 5: Remove the tab-only sidebar prop

**Files:**
- Modify: `src/pages/analytics/components/AnalyticsFilters.tsx` (prop `showTimeFilters` lines 45-49 and 70, `TIME_FILTER_KEYS` and `pickDefined` 54-62, the spread at 230, `hasCustomTimePeriod`/`hasDateRange` at 243-244 and dep 250, the `{showTimeFilters && (<>...</>)}` wrapper at 266)

**Interfaces:**
- Produces: `AnalyticsFilters` props without `showTimeFilters`; time period, start date and end date inputs always render; behaviour identical to `main` for those parts. Keep every other change on the branch (e.g. other props, `note`).

- [ ] **Step 1: Restore** the pre-branch behaviour of the time inputs: always rendered, `hasCustomTimePeriod = localFilters.time_period !== DEFAULT_FILTERS.time_period`, `hasDateRange = !!(localFilters.start_date || localFilters.end_date)`, deps `[localFilters, showUserFilter, showProjectFilter]`, no `pickDefined` spread. Use `git diff main -- src/pages/analytics/components/AnalyticsFilters.tsx` to copy the originals; delete `TIME_FILTER_KEYS`/`pickDefined` (only used here).
- [ ] **Step 2: Verify:** `npm run typecheck` — Expected: no errors.

### Task 6: Repair existing tests, then run the gates

**Files:**
- Modify: `src/pages/analytics/hosted-apps/__tests__/HostedAppsTab.test.tsx` (rename to `HostedAppsUsageWidget.test.tsx`; render the widget instead of the tab; update the pill-driven cell assertions)
- Modify: `src/pages/analytics/__tests__/AnalyticsPage.test.tsx` (remove hosted-tab cases and the `showTimeFilters` mock attribute at ~115-120)
- Modify: `src/pages/analytics/components/__tests__/AnalyticsFilters.test.tsx` (remove the `describe('AnalyticsFilters - showTimeFilters')` block at ~441-495)
- Modify: `src/pages/analytics/components/__tests__/AnalyticsDashboard.integration.test.tsx` and Insights tests only if they reference the removed tab or break on the new section (mock `useFeatureFlag` flag value for the widget)
- Leave: `HostedAppUsageModal.test.tsx`, `src/store/__tests__/analytics.hostedUsage.test.ts` (unchanged behaviour)

- [ ] **Step 1: Reinstall** from the lock file: `npm ci` — Expected: completes without changing `package-lock.json`.
- [ ] **Step 2: Update the tests above** so they describe the new behaviour or are deleted when they only covered removed behaviour. New behaviour tests (widget in Insights gated by flag, pill rendering, card icon placement) are written only if the user asks for tests; otherwise report them as not added.
- [ ] **Step 3: Run** `npx vitest run src/pages/analytics src/pages/applications/hosted src/store/__tests__/analytics.hostedUsage.test.ts` — Expected: all pass; quote the `Test Files` line.
- [ ] **Step 4: Run gates one at a time, reporting each:** `npm run lint`, then `npm run typecheck` — Expected: no errors from changed files.
- [ ] **Step 5: Browser check** per `.ai-run/guides/testing/local-verification.md` (Insights with the flag on and off; sort by Opens and Unique users; 7/30/90 switch; open a row and see the chart; hosted card with a published app, a count of 0, and a 5-character value) and record under `## Verified locally` when an MR is opened.
- [ ] **Step 6: Commit only if asked,** with the ticket key: `git add` the files above, message `EPMCDME-17242: Move hosted usage stats to an Insights widget and align card uses count`.
