# EPMCDME-16642 No-budget Analytics period = start of current month Implementation Plan

**Goal:** When no budget yields an active period, the three `computeAnalyticsBudgetPeriod` consumers use `start_date` = 1st of current month 00:00 local (as `toISOString()`), no `end_date`, no `time_period`.

**Conventions:** Commit per task using the repository's existing convention: message `EPMCDME-16642: <Capitalized imperative summary>` plus the session's attribution trailer. Run gates one at a time (AGENTS.md). Tests build expected values from local `Date` fields (no TZ is pinned), e.g. `new Date(2026, 9, 1).toISOString()`.

## Acceptance criteria

- No-budget "View analytics" (Financial summary) opens Analytics with start = 1st of current month 00:00 local, end empty, "Last 30 Days" not selected; project filter is only that project.
- On 30 Oct the start is 1 Oct 00:00 local; right after local midnight on the 1st it is the 1st of the current month (no error, never the previous month); year boundary works.
- Member-row "View analytics" on a no-budget project uses the same period and still emits the six keys (`tab`, `projects`, `users`, `start_date`, `end_date`, `time_period`; the last two empty where unused).
- Overview routing-summary fetch gets `start_date` = start of current month local and no `end_date`/`time_period`.
- Cannot-see-budgets, load failure, and budgets without usable dates use the same fallback.
- Projects with an active budget period behave exactly as before (budget dates, 30-min flooring, UTC logic).
- Analytics page, date pickers, presets and time zone handling are untouched.

## Task 1: Start-of-month fallback in the period util and its consumers

**Files:** `src/utils/analyticsBudgetPeriod.ts`, `src/utils/getAnalyticsMemberLink.ts`, `src/pages/settings/administration/projectsManagement/ProjectOverviewSection.tsx`, tests `src/utils/__tests__/analyticsBudgetPeriod.test.ts`, `src/utils/__tests__/getAnalyticsMemberLink.test.ts`.

Test-first: yes — with `now = new Date(2026, 9, 30, 12)` and `[]`, `computeAnalyticsBudgetPeriod` must return `{ start_date: new Date(2026, 9, 1).toISOString() }` (today it returns `{ time_period: 'last_30_days' }`).

- [ ] Update the five fallback assertions in `analyticsBudgetPeriod.test.ts` (~:40-42, :136-137, :154-158, :161-164, :216-219) to expect the start-only result built from the injected `now`'s local fields. Add cases: mid-month; `new Date(2026, 10, 1, 0, 0, 30)` (AC8, start is Nov 1, not Oct); `new Date(2026, 0, 15)` and `new Date(2025, 11, 31, 23, 59)` (year boundary); one budgeted case asserting `end_date` is present and start is not the month start.
- [ ] In `getAnalyticsMemberLink.test.ts` rewrite the no-period case (~:65-74): with `vi.useFakeTimers()` + `vi.setSystemTime(new Date(2026, 9, 30, 12))` expect `start_date` = local month start, `end_date=''`, `time_period=''`, all six keys still present (keep the six-keys test ~:76-96 green). Restore real timers in `afterEach`.
- [ ] `analyticsBudgetPeriod.ts:19`: change `PeriodResult` to `{ start_date: string; end_date?: string }` and drop the now-unused `TimePeriod` import and the doc-comment mention of Last-30-Days. At `:128-130` return `{ start_date: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).toISOString() }` — local fields, no 30-minute flooring, no new dependency. Budget branch (`:131-136`) stays as is.
- [ ] `getAnalyticsMemberLink.ts:38-47`: drop `hasBudgetPeriod`; emit `start_date: period.start_date`, `end_date: period.end_date ?? ''`, `time_period: ''`.
- [ ] `ProjectOverviewSection.tsx:357-370` (`openAnalytics`): drop `hasBudgetPeriod`; query is `projects: [project.name]`, `start_date: period.start_date`, plus `end_date` only when `period.end_date` is set. The routing effect (`:322-327`) spreads `period` and needs no change; confirm it type-checks.
- [ ] Run, one at a time: the two test files, type-check, lint (per `.ai-run/guides/quality-gates.md`). Commit: `EPMCDME-16642: Default no-budget analytics period to start of current month`.

## Task 2: Overview component coverage for `openAnalytics` and routing params (only if cheap)

**Files:** `src/pages/settings/administration/projectsManagement/__tests__/ProjectOverviewSection.test.tsx`

Test-first: no — characterization tests over behaviour delivered in Task 1; they guard AC1/AC5 wiring.

- [ ] Make the `useVueRouter` and `useFeatureFlag` mocks (`:29-35`) controllable (`vi.hoisted`), fake `now` with `vi.setSystemTime`. Assert (a) clicking "View analytics" calls `push` with `query` = `{ projects: ['p1'], start_date: <local month start ISO> }` and no `end_date`/`time_period`; (b) with routing analytics enabled, `fetchSummaries` gets `{ projects: ['p1'], start_date }` only. If this needs more than mock plumbing in this one file (for example the button or flag is not reachable with `canViewBudgets={false}`), skip the task and report the gap instead of widening scope. Commit: `EPMCDME-16642: Cover no-budget analytics period on project overview`.

## Negative-constraint pass

- Do not change the Analytics page, date pickers, presets, or time zone handling: no task touches them (Tasks 1-2 edit only the util, member link, Overview section and tests).
- No "Current month" preset, no backend change: none planned.
- No `time_period` and no `end_date` in the fallback: Task 1 removes the `time_period` branch and emits start only.
- Budgeted projects unchanged: budget branch left untouched; covered by a regression case in Task 1.
- No flooring of the start-of-month value: Task 1 constructs it directly from local fields.
