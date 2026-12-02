> **Superseded (MR !2325 review, 2026-11-19):** time-only filtering and the per-app modal are replaced by `docs/superpowers/specs/2026-11-19-hosted-usage-split-design.md` (all Insights filters apply; one-app usage is a Usage tab on the details page).

# Hosted usage widget on the common time filters: UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hosted usage widget and its details modal follow the Insights time filter; the widget's own 7/30/90 buttons are removed.

**Architecture:** `InsightsTab` already holds `filters: AnalyticsQueryParams`. It passes them to the widget, which sends only `time_period`, `start_date`, `end_date` to the store. The modal captures the same three values at open and shows the resolved window from the response.

**Tech Stack:** React, TypeScript, valtio store (`analyticsStore`), vitest, Testing Library.

**Spec:** `docs/superpowers/tasks/2026-11-16-epmcdme-17242-frontend/spec-common-time-filters.md`. Backend plan: `codemie` task folder `plan-common-time-filters.md` (the backend must merge first or together).

## Global Constraints

- Only `time_period`, `start_date`, `end_date` are sent; never `users` or `projects`.
- `HostedUsagePeriod` and every 7/30/90 reference are removed; `period_days` is replaced by `period_start` and `period_end` (ISO strings) in both response types.
- The widget description says it follows the time filter only and ignores the project and user filters.
- The modal captures the time filters at open; a later filter change does not change it.
- Unavailable and null states, sorts, pill, table: unchanged.
- Checks: `npx tsc --noEmit -p .`, `npx eslint src/pages/analytics src/store`, `npx vitest run src/pages/analytics src/store`.

## Review Focus

1. No time filter set (`filters` has none of the three): the widget sends no time params and the backend default applies; it must not crash or send `undefined` strings. (T1)
2. Custom date filter: `start_date`/`end_date` are sent as given. (T1)
3. A filter change while a request is in flight: the latest request wins (existing `withCancellation`), page resets to 0. (T2)
4. Filter changes while the modal is open: modal title, tiles and chart do not change. (T3)
5. A 400 from a bad range: the existing inline or full error state shows the backend message. (T2)

## File Structure

- Modify `src/types/analytics.ts` (~505-550), `src/store/analytics.ts` (~125, ~327).
- Modify `src/pages/analytics/hosted-apps/HostedAppsUsageWidget.tsx`, `HostedAppUsageModal.tsx`, `HostedAppUsageDetails.tsx`; `src/pages/analytics/components/InsightsTab.tsx:209`.
- Tests: `src/pages/analytics/hosted-apps/__tests__/HostedAppsUsageWidget.test.tsx`, `HostedAppUsageModal.test.tsx`; a store test next to the existing store tests if one covers these methods, otherwise cover through the widget tests.
- Docs in this task folder: `story.md`, `spec.md`, `plan.md`.

---

### Task 1: Types and store carry the time filters

**Files:**
- Modify: `src/types/analytics.ts`, `src/store/analytics.ts`
- Test: `src/pages/analytics/hosted-apps/__tests__/HostedAppsUsageWidget.test.tsx` (request assertions) and the existing store test file if present

**Interfaces:**
- Produces: `export type HostedTimeFilters = Pick<AnalyticsQueryParams, 'time_period' | 'start_date' | 'end_date'>` in `src/types/analytics.ts`, and `export const pickHostedTimeFilters = (filters: AnalyticsQueryParams): HostedTimeFilters` (keeps only keys that have a non-empty value) in the new file `src/pages/analytics/hosted-apps/timeFilters.ts`, with its test `__tests__/timeFilters.test.ts`.
- Produces: `HostedAppsUsageParams = HostedTimeFilters & { sort: HostedUsageSort; page: number; per_page: number }`; `fetchHostedAppsUsage(params: HostedAppsUsageParams)`; `fetchHostedAppUsage(appId: string, filters: HostedTimeFilters)`.
- Produces: `HostedUsageListResponse` and `HostedAppUsageResponse` with `period_start: string` and `period_end: string` instead of `period_days`.

- [ ] **Step 1: Write the failing test.** `pickHostedTimeFilters({ time_period: 'last_7_days', users: ['a'], projects: ['p'] })` equals `{ time_period: 'last_7_days' }`; `pickHostedTimeFilters({})` equals `{}`; custom dates are kept; empty strings and `undefined` are dropped. Add store-level assertions that `fetchHostedAppUsage('a b', { time_period: 'last_30_days' })` requests `v1/analytics/hosted-applications/a%20b/usage` with exactly `{ time_period: 'last_30_days' }`.
- [ ] **Step 2: Run to verify failure.** `npx vitest run src/pages/analytics/hosted-apps src/store`. Expected: FAIL (helper missing).
- [ ] **Step 3: Implement** the types, the helper and the two store signatures; remove `HostedUsagePeriod`.
- [ ] **Step 4: Run to verify pass**, then `npx tsc --noEmit -p .` (expect errors only in the components the next tasks change; none else).
- [ ] **Step 5: Commit** `EPMCDME-17242: Carry the common time filters in the hosted usage store`.

---

### Task 2: Widget follows the Insights filters

**Files:**
- Modify: `HostedAppsUsageWidget.tsx`, `InsightsTab.tsx:209`
- Test: `HostedAppsUsageWidget.test.tsx`

**Interfaces:**
- Consumes: Task 1 types and store methods.
- Produces: `HostedAppsUsageWidget: FC<{ filters: AnalyticsQueryParams }>`. State removed: `period`, `setPeriod`, `PERIOD_OPTIONS`, the `SelectButton` action. The selected-app state becomes `{ appId: string; filters: HostedTimeFilters } | null`.

- [ ] **Step 1: Write the failing tests.** Update the existing ones to render with `filters`. New: `sends only the time filters and no period` (props `{ time_period: 'last_7_days', users: ['a@b.c'], projects: ['p'] }` gives a store call without `period`, `users`, `projects`), `sends no time params when none are set`, `refetches from page 0 when the time filter changes` (rerender with a new `time_period`), `shows no period buttons`, `shows the backend error message for a 400`. Keep the unavailable-note and sort tests.
- [ ] **Step 2: Run to verify failure.** `npx vitest run src/pages/analytics/hosted-apps/__tests__/HostedAppsUsageWidget.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** The effect depends on `pickHostedTimeFilters(filters)` serialized (`JSON.stringify`) so an equal filter object does not refetch; a changed filter sets page 0. Description text: "Opens and unique users of hosted applications you can manage (all applications for platform admins and auditors). Follows the time filter only; the project and user filters do not apply." `InsightsTab` passes `filters={filters}`.
- [ ] **Step 4: Run to verify pass**, plus `npx tsc --noEmit -p .` and `npx eslint src/pages/analytics`.
- [ ] **Step 5: Commit** `EPMCDME-17242: Make the hosted usage widget follow the Insights time filter`.

---

### Task 3: Modal captures the filters and shows the real window

**Files:**
- Modify: `HostedAppUsageModal.tsx`, `HostedAppUsageDetails.tsx`
- Test: `HostedAppUsageModal.test.tsx`

**Interfaces:**
- Produces: `HostedAppUsageModal: FC<{ appId: string; filters: HostedTimeFilters; onClose: () => void }>`; `HostedAppUsageDetails: FC<{ appId: string; filters: HostedTimeFilters }>`. The modal header description is empty until the details load, then `"<formatUtcDate(period_start)> – <formatUtcDate(period_end)>"`: the modal holds `window` state and `HostedAppUsageDetails` takes an extra optional prop `onWindow?: (start: string, end: string) => void` that it calls once when a response with `period_start`/`period_end` arrives.

- [ ] **Step 1: Write the failing tests.** `requests the details with the captured filters` (props `{ time_period: 'last_7_days' }`), `header shows the resolved window from the response`, `a parent rerender with other filters does not refetch` (the widget keeps the captured object in state; the test renders the widget, opens the modal, changes `filters`, asserts one details request), 404 and unavailable cases unchanged.
- [ ] **Step 2: Run to verify failure.** `npx vitest run src/pages/analytics/hosted-apps/__tests__/HostedAppUsageModal.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** both components; fixtures use `period_start`/`period_end`; the note "Opens and unique users for the period are counted from …" stays.
- [ ] **Step 4: Run to verify pass**; then the full area `npx vitest run src/pages/analytics src/store`, `npx tsc --noEmit -p .`, `npx eslint src/pages/analytics src/store`. Expected: all clean.
- [ ] **Step 5: Commit** `EPMCDME-17242: Show the resolved time window in the hosted usage modal`.

---

### Task 4: Documents (AC7 rewrite, filters rule)

**Files:**
- Modify: this task folder's `story.md` (AC7, AC9, AC10 sentence, D15), `spec.md` (items 2, 3, 5, the "Period control" row, "Not applicable" and decision lines 53, 62-70, 91), `plan.md` (period state, `HostedUsagePeriod`, "period captured at open")

- [ ] **Step 1: story.md.** Same AC7/AC9 wording and the AC10 sentence and D15 as the backend `story.md` (copy verbatim; they are the shared decision).
- [ ] **Step 2: spec.md and plan.md.** Replace the period-selector content with the behaviour in `spec-common-time-filters.md`; the superseded decision lines move to "replaced by the reviewer's decision on MR !2325" instead of being silently deleted.
- [ ] **Step 3: Verify.** `grep -rn "7 / 30 / 90\|7/30/90\|HostedUsagePeriod\|period_days\|SelectButton" docs/superpowers/tasks/2026-11-16-epmcdme-17242-frontend/{story,spec,plan}.md` returns only the "replaced" notes.
- [ ] **Step 4: Commit** `EPMCDME-17242: Document the common time filters on the hosted usage widget`.

---

## Self-Review

- Spec coverage: widget, modal, store, types, chart (unchanged, daily from response), errors, tests, docs: T1 to T4.
- Merge order: backend MR !4880 first or together; until then the endpoint ignores the params and answers 30 days.
