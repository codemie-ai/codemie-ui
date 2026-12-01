# Consistent Date & Time Format (EPMCDME-12603) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One browser-stored Date & Time format (seven options, default `MM/DD/YYYY, HH:mm`) applied to every date/time text and date picker.

**Architecture:** A leaf preference module plus catalogue (`themeService` style) feeds one formatting core in `src/utils/helpers.ts`; the three helpers and the independent renderers are thin callers of it. Only the Profile card and `DatePicker` subscribe; everything else reads the in-memory value per call.

**Tech Stack:** React 19, TypeScript, luxon 3.6.1 (no new dependency), react-datepicker 9.1.0, vitest + RTL.

**Spec:** `docs/superpowers/tasks/2026-11-18-consistent-date-format/spec.md` (story: `story.md`). Commit per task using the repository's existing convention (`EPMCDME-12603: Capital sentence`). New files need the licence header (`npm run license-headers:fix`). Run only the task's own test files per task; whole-suite gates belong to the calling flow.

## Global Constraints

- Exactly seven options; no seconds, no custom formats (NG4). Luxon tokens only; English locale via `setLocale('en')` (NG6).
- Browser storage only, no backend or Valtio profile-store change (NG8); no cross-tab `storage` listener.
- Zones unchanged (NG1): browser zone, UTC for Usage Attribution, scheduler zone for cron preview.
- Unchanged: relative times, `file` style, alias suffix, durations, chart labels, a2ui protocol value `formatDateTimeValue` and native `<input type="time">`, Activity Events (`MM/dd/yyyy, HH:mm:ss`, explicit picker props).
- Placeholder stays `-` in helpers and `—` where a helper uses it today; never "Invalid DateTime".

## Review Focus

- Stored value that is junk, empty or an unknown id falls back to the default (T1).
- Unparseable non-empty string at every entry point shows the placeholder (T2, T3, T4).
- `localStorage` throwing on read and on write: app usable, toast shown (T1, T7).
- 12-hour option: `6:25 PM UTC` in Usage Attribution, 12h list in Run History and Analytics pickers, Activity Events unchanged (T4, T6).
- Invalid scheduler time-zone string in the cron preview falls back, never throws (T5).

---

### Task 1: Format catalogue, preference module and hook

**Files:** Create `src/constants/dateFormats.ts`, `src/utils/dateFormatPreference.ts`, `src/hooks/useDateFormat.ts`; Modify `src/constants/index.ts:65-69` (add `DATE_FORMAT_KEY = 'app-date-format'`); Test `src/utils/__tests__/dateFormatPreference.test.ts`, `src/hooks/__tests__/useDateFormat.test.tsx`, `src/constants/__tests__/dateFormats.test.ts`.

**Interfaces:** Produces `DateFormatOption { id; label; datePattern; timePattern; clock: '12'|'24' }`, `DATE_FORMAT_OPTIONS`, `DEFAULT_DATE_FORMAT_ID`, `getDateFormatExample(o): string`; `getDateFormat(): DateFormatOption`, `setDateFormat(id: string): boolean` (true = persisted; unknown id ignored, returns false), `subscribeDateFormat(cb): () => void`; `useDateFormat(): { format; setFormat }` (via `useSyncExternalStore`). The module imports only `@/constants*` and luxon (no helpers, router, store or toaster).

Catalogue (full pattern = `${datePattern}, ${timePattern}`; `getDateFormatExample` formats `DateTime.utc(2026,6,17,18,25)` in `en`):

| id | label | datePattern | timePattern |
|---|---|---|---|
| mdy-slash (default) | MM/DD/YYYY, HH:mm | MM/dd/yyyy | HH:mm |
| dmy-slash | DD/MM/YYYY, HH:mm | dd/MM/yyyy | HH:mm |
| dmy-dot | DD.MM.YYYY, HH:mm | dd.MM.yyyy | HH:mm |
| ymd-dash | YYYY-MM-DD, HH:mm | yyyy-MM-dd | HH:mm |
| mon-dd-yyyy | MMM DD, YYYY, HH:mm | MMM dd, yyyy | HH:mm |
| dd-mon-yyyy | DD MMM YYYY, HH:mm | dd MMM yyyy | HH:mm |
| mdy-slash-12h (clock 12) | MM/DD/YYYY, h:mm A | MM/dd/yyyy | h:mm a |

Test-first: yes — catalogue test pins the seven examples to the spec strings (`06/17/2026, 18:25` … `06/17/2026, 6:25 PM`); module tests (`vi.resetModules()` + dynamic import, as `themeService.test.ts`) fail with default on missing/unknown/throwing storage, persist on `set`, return false when `setItem` throws yet keep the in-memory value, notify subscribers, never re-read storage after load.

- [ ] Write the failing tests above; run `npx vitest run --project unit src/constants src/utils/__tests__/dateFormatPreference.test.ts src/hooks/__tests__/useDateFormat.test.tsx` and see them fail.
- [ ] Implement catalogue, key constant, module (read once at load in try/catch, validate id against catalogue) and hook.
- [ ] Re-run the same command; all pass. Commit.

### Task 2: Formatting core and thin helpers

**Files:** Modify `src/utils/helpers.ts:31-95` (remove `DEFAULT_DATE_FORMAT`, `SHORT_DATE_FORMAT`; keep `FILE_DATE_FORMAT`; `DateStyle` becomes `'default'|'day'|'relative'|'file'`); `vite.config.ts` (module scope, above the exported config function: `process.env.TZ = 'UTC'` with a comment that literal-time assertions need a pinned zone; set there it runs in the main vitest process before any worker spawns, so workers inherit it, which is the reliable route on Windows. `test.projects` and `loadEnv` do not carry process env into workers, so do not put it there. A runtime `process.env.TZ` assignment in `src/setupTests.tsx` is a fallback only if the sanity test shows workers did not inherit it; if that also fails, pass an explicit `zone: 'UTC'` option in the affected tests); Test `src/utils/__tests__/helpers.test.ts` (add describes; update `date format` test at :275-280 to expect `/^05\/26\/2026, 08:30/`), `src/utils/__tests__/analyticsFormatters.test.ts` if it breaks.

**Interfaces:** Consumes T1 `getDateFormat`. Produces in `helpers.ts`:
```ts
export type DatePart = 'date' | 'time' | 'full'
export interface FormatOptions { part?: DatePart; zone?: string; label?: string; placeholder?: string }
export const formatWithPreference: (v: string | Date | null | undefined, o?: FormatOptions) => string
export const formatDateWithPattern: (iso: string | null | undefined, luxonPattern: string) => string
```
`formatWithPreference` owns: placeholder (default `-`) for empty, unparseable string or invalid `Date`; `parseDate` for strings (UTC-in, browser-zone-out), `setZone(zone)` when given (invalid zone falls back to browser zone); `setLocale('en')`; pattern per `part`; ` ${label}` appended when set. `formatDate(iso)` (no second argument) = full; `formatDateTime` maps `default`→full, `day`→date, `relative`/`file` unchanged but placeholder on invalid; `formatScheduleDate` = full + `(relative)` with `—`. `formatDateWithPattern` is the literal-pattern helper (placeholder `-`).

**Caller edits (compile-driven by the narrower types):**
- `'short'` → default: `WorkflowVersionHistoryPopup.tsx:53`, `useWorkflowVersionHistorySelection.ts:38`, `SystemPrompt.tsx:154`, `SystemPromptExpandedModal.tsx:164`, `ChatAiMessage.tsx:271`, `ProjectOverviewSection.tsx:466`, `ProjectBudgetsSection.tsx:494`, `UsersView.tsx:135`, `SessionsView.tsx:39`, `SessionBody.tsx:139`.
- `formatDate(x, literal)`: `ChatListItemTooltip.tsx:139,145` → `formatDate(x)`; `utils/settings.ts:255` and `ActivityEventsPage.tsx:64,395` → `formatDateWithPattern` (Activity Events keeps `DATETIME_FORMAT` at :52).
- `day`, `relative`, `file` callers (AWS, Hosted Applications, Release Notes, Leaderboard, `analyticsFormatters.ts:83`, `workflowExecutions.ts:802`) need no edit.

Test-first: yes — per option, `formatWithPreference('2026-06-17T18:25:00Z')` full/date/time equals the spec example parts (use `setDateFormat`); `''`, `null`, `'garbage'`, `new Date(NaN)` give the placeholder (and `—` when requested) for the core, `formatDate`, `formatDateTime` (`default`, `day`, `relative`) and `formatScheduleDate`; `zone: 'Asia/Tokyo'`, invalid zone fallback, `label: 'UTC'`; month name stays English with `Settings.defaultLocale = 'de'`; `formatDateWithPattern` unaffected by the preference; a sanity test in `helpers.test.ts` that the pinned zone is UTC (`new Date().getTimezoneOffset() === 0` and `DateTime.local().zoneName === 'UTC'`), kept whichever pin mechanism ends up working.

- [ ] Add the `TZ` pin in `vite.config.ts` and the sanity test first; confirm the sanity test passes under both `--project unit` and `--project integration` (the integration project uses `vitest-env-integration.ts`, so check it there too).
- [ ] Write failing tests; run `npx vitest run --project unit src/utils/__tests__/helpers.test.ts` and see them fail.
- [ ] Implement core and thin callers, then the caller edits above. Run the same command plus `src/utils/__tests__/analyticsFormatters.test.ts`; pass. Commit.

### Task 3: One shared table date value

**Files:** Modify `src/components/Table/TableCell.tsx:63-76` (export `DateContent` with props `{ rawDate; placeholder? }`, one `<span>` from `formatWithPreference`, no seconds line); `src/pages/schedulers/SchedulersPage.tsx:63-74` (delete `SchedulerDateContent`, use `DateContent` with `placeholder="—"` at its use site, drop the now-unused `parseDate` import); Test `src/components/Table/__tests__/TableCell.date.test.tsx`.

**Interfaces:** Consumes T2 `formatWithPreference`. `TableCardList` goes through `TableCellContent`, so the mobile layout needs no edit.

Test-first: yes — a `DefinitionTypes.Date` cell renders exactly `06/17/2026, 18:25` as one text node with no second line; an unparseable string renders `-`; with `placeholder="—"` renders `—`; after `setDateFormat('dmy-dot')` a fresh render shows `17.06.2026, 18:25`.

- [ ] Write failing tests; run `npx vitest run --project unit src/components/Table`; fail.
- [ ] Implement and run again; pass. Commit.

### Task 4: Usage Attribution time and date helpers

**Files:** Modify `src/pages/analytics/components/usage-attribution/utils.ts:71-99` (`formatUtcTime`, `formatUtcDate`; `productionDaysWhen` follows); Test `src/pages/analytics/components/usage-attribution/__tests__/utils.test.ts` (create or extend); update literal strings in `PersonModal.test.tsx:150` and `PeopleTable.test.tsx:227` (`since Sep 16, 2026` becomes the default-format date).

**Interfaces:** Consumes T2 core with `zone: 'UTC'`, `placeholder: '—'`. `formatUtcTime(iso, now = new Date())`: same UTC day → `part: 'time'`, otherwise `part: 'full'`, both with `label: 'UTC'`. `formatUtcDate(iso)` → `part: 'date'`, no label. Keep the `now` parameter and the same-day rule.

Test-first: yes — default option gives `18:25 UTC` same-day and `06/17/2026, 18:25 UTC` otherwise; `mdy-slash-12h` gives `6:25 PM UTC`; `formatUtcDate` under `dmy-dot` gives `17.06.2026`; `null` and `'garbage'` give `—`.

- [ ] Write failing tests; run `npx vitest run --project unit src/pages/analytics/components/usage-attribution`; fail.
- [ ] Implement, fix the two literal-string tests, re-run (the `UsageAttributionTab.integration.test.tsx` reuses `formatUtcTime`, so include `--project integration` for that file); pass. Commit.

### Task 5: Cron next-run preview and Marketplace overview timestamp

**Files:** Modify `src/pages/integrations/components/SettingsForm/CronInputField.tsx:44-58` (`formatNextRun` calls the core with `zone: tz`; the `catch` fallback at :55 is subsumed by the core's invalid-zone rule); `src/pages/settings/administration/MarketplaceOverviewPage.tsx:93-111` (core with `label` from a new `getZoneAbbreviation(iso: string): string` in `helpers.ts`, luxon `offsetNameShort` in `en`; rewrite the ECMA-402 comment, which no longer applies); Test `src/pages/integrations/components/SettingsForm/__tests__/CronInputField.test.tsx`, `src/utils/__tests__/helpers.test.ts` (`getZoneAbbreviation`); extend the existing Marketplace overview test if one exists, otherwise assert via a small render. `CronScheduleInput.test.tsx` has date literals: check and update.

Test-first: yes — preview for a fixed next run with `timezone='Asia/Tokyo'` shows the Tokyo wall time in the chosen format; `timezone='Not/AZone'` still renders (browser zone) without throwing; Marketplace timestamp ends with the zone label under both `mdy-slash` and `mdy-slash-12h`.

- [ ] Write failing tests; run `npx vitest run --project unit src/pages/integrations src/components/form/CronScheduleInput src/pages/settings/administration`; fail.
- [ ] Implement; re-run; pass. Commit.

### Task 6: DatePicker follows the preference

**Files:** Modify `src/components/form/DatePicker/DatePicker.tsx:172-174,218-220` (drop defaults for `dateFormat` and `hourFormat`; absent means `useDateFormat().format.datePattern` / `.clock`, present means as given; input text `${dateFormat} ${hourFormat === '12' ? 'h:mm aa' : 'HH:mm'}`; keep `timeFormat` list logic); `AnalyticsFilters.tsx:267,280` and `SchedulerRunHistoryPage.tsx:271` (remove `hourFormat="24"`); `ActivityEventsPage.tsx:339,342` (add `dateFormat="MM/dd/yyyy"`, keep `hourFormat="24"`); a2ui `renderers.tsx:402` untouched (follows the preference; protocol value unchanged). Test `src/components/form/DatePicker/__tests__/DatePicker.test.tsx`; check `AnalyticsFilters.test.tsx` and `SchedulerRunHistoryPage.integration.test.tsx` still pass.

Test-first: yes — round trip for each of the seven options: render with a fixed ISO value and `showTime`, the input text equals luxon's `${datePattern} ${time}` of the same local instant, and typing that text fires `onChange` with the same ISO instant (this settles `a` vs `aa` and `MMM`; if it fails for an option, add an optional picker-specific time pattern to that catalogue entry); `mdy-slash-12h` yields a 12h time list and 12h text; explicit `dateFormat="MM/dd/yyyy" hourFormat="24"` ignores the preference under every option.

- [ ] Write failing tests; run `npx vitest run --project unit src/components/form/DatePicker src/pages/analytics/components/__tests__/AnalyticsFilters.test.tsx`; fail.
- [ ] Implement and edit callers; re-run (add `--project integration` for the Run History file); pass. Commit.

### Task 7: Profile "Date & Time" card

**Files:** Create `src/pages/settings/components/DateTimeFormatCard.tsx` (and `src/assets/icons/calendar.svg` only if `src/assets/icons` has no calendar icon; none was found by name, so look once more and reuse one when present); Modify `src/pages/settings/ProfilePage.tsx:33-38` (render `<DateTimeFormatCard />` between `<ConversationCard />` and `<ThemeToggle />`, so before ThemeToggle, as in the design); Test `src/pages/settings/components/__tests__/DateTimeFormatCard.test.tsx`.

**Design** (`design/profile-page.png`, `design/date-time-card.png`): a card in the same `InfoCard` style as its neighbours, in the order Profile, Spending, Conversations Management, Date & Time, Appearance. A round icon badge with a calendar glyph sits left of the heading "Date & Time"; below it the one-line description "Choose how dates and times are displayed across CodeMie."; below that one full-width `Select` showing the selected option with a chevron on the right. Take the `InfoCard` props from `ConversationCard.tsx:39-44` (`heading`, `description`, `icon={CalendarSvg}` imported with `?react`, `data-onboarding`).

**Interfaces:** Consumes T1 `useDateFormat`, `DATE_FORMAT_OPTIONS`, `getDateFormatExample`. `InfoCard heading="Date & Time" description="Choose how dates and times are displayed across CodeMie."` with `data-onboarding="date-time-format"` and a full-width `Select` (`src/components/form/Select`, `onChangeValue`; use its existing width prop or class, no new style). Option label is `${label} – ${example}` with an en dash (U+2013) and a space on each side, built from the T1 catalogue and `getDateFormatExample` (story AC1 examples, e.g. `MM/DD/YYYY, HH:mm – 06/17/2026, 18:25`; not the mockup's 12:25). When `setFormat` returns false show `toaster.warning('... will not be remembered ...')`.

Test-first: yes — heading, description and calendar icon render; exactly seven options whose labels equal the seven `<label> – <example>` strings (first `MM/DD/YYYY, HH:mm – 06/17/2026, 18:25`, last `MM/DD/YYYY, h:mm A – 06/17/2026, 6:25 PM`), default selected with empty storage; choosing `DD.MM.YYYY, HH:mm – 17.06.2026, 18:25` (`dmy-dot`) calls `setDateFormat` and updates the selected value; a throwing `localStorage.setItem` shows the toast and keeps the choice; the card re-renders on an external `setDateFormat`; in a `ProfilePage` render the card sits after Conversations Management and before Appearance.

**AC18 persistent-component check.** Grep `src/components/Layouts`, navigation, sidebars and app-level popups (e.g. `AutoPopupManager`) for the date helpers and `DateContent`; a date text in a component that stays mounted beside Profile (opened from Chat and from Workflow Executions) must call `useDateFormat()`. For each one found add a re-render test; if none, record that in the commit body.

- [ ] Write failing tests; run `npx vitest run --project unit src/pages/settings`; fail.
- [ ] Implement card, wire into `ProfilePage`, run the audit; re-run; pass. Commit.

### Task 8: Remaining sweep, stale strings and long-string columns

**Files:** Modify as found; Test `src/utils/__tests__/analyticsFormatters.test.ts`.

- Re-grep `formatDateTime|formatDate\(|formatScheduleDate|parseDate|toLocale(Date|Time)?String|DateTimeFormat|toFormat` in `src` (non-test) against T2-T6 and route any hit outside the allow-list (chart widgets, `timezone.ts`, `helpers.ts`, catalogue) through the core (AC13).
- `analyticsFormatters.ts:83` (`MetricFormat.TIMESTAMP`): confirm TableWidget, MetricCard, RatioWidget, Pie/Donut, BarChart tooltip and `SchedulerRunDetailsPage` call it at render time and do not memoise the string across a preference change.
- Longest option (`Jun 17, 2026, 18:25`) replaces the no-year `Jun 17, 18:25`: check width classes in CLI Sessions/Users column definitions (`SessionsView.tsx:39`, `UsersView.tsx:135`), version selects (`SystemPrompt.tsx:154`, `useWorkflowVersionHistorySelection.ts:38`) and the "Processed in" line; widen or allow wrap where a fixed width clips.

Test-first: yes — `MetricFormat.TIMESTAMP` output follows the preference (`dmy-dot` gives `17.06.2026, 18:25`) when called again after `setDateFormat`.

- [ ] Add the failing test; run `npx vitest run --project unit src/utils/__tests__/analyticsFormatters.test.ts`; fail, then do the sweep and width fixes; pass. Commit.

### Task 9: Guard against bypassing the core

**Files:** Create `.ai-run/guides/development/date-formatting.md` (short: dates go through `formatWithPreference` / the three helpers; literal patterns only via `formatDateWithPattern`; pickers follow `useDateFormat`; the allow-list), add one row to `.ai-run/guides/README.md` under "Writing code"; Test `src/utils/__tests__/dateFormatGuard.test.ts`.

Test-first: yes — a test that reads all non-test `src/**/*.{ts,tsx}` as raw text (`import.meta.glob` with `query: '?raw'`) and fails on `toLocaleDateString|toLocaleTimeString|DateTimeFormat|\.toFormat\(|timeZoneName|DateTime\.DATE_` outside the allow-list `helpers.ts`, `constants/dateFormats.ts`, `utils/timezone.ts`, `BarChartWidget.tsx`, `StackedBarChartWidget.tsx`; confirm it fails first by temporarily trimming the allow-list. Number `toLocaleString` is deliberately not matched.

- [ ] Write the guard test and see it fail without the allow-list; add the guide and README row; run `npx vitest run --project unit src/utils/__tests__/dateFormatGuard.test.ts`; pass. Commit.

---

## Notes

- **Negative-constraint pass:** NG1 zones — core takes `zone` only for the existing UTC and scheduler-zone cases (T4, T5), no setting; the TZ pin in T2 is test-only. NG3 charts — untouched, allow-listed (T9). NG4 — catalogue is exactly seven (T1) and the T7 Select lists exactly those seven. NG5 — `relative`/`file`/alias/durations unchanged (T2). NG6 — `setLocale('en')` in the core (T2). NG7 — Activity Events literal helper and explicit picker props (T2, T6). NG8 — no store, API or `storage` listener (T1; T7 adds no profile-store field). a2ui time input and protocol value — not touched (T6). No new dependency (T2 pins TZ in `vite.config.ts` without `cross-env`); no whole-suite gate or browser-verification task.
- **Arch-review plan notes:** round-trip per option (T6), bypass guard (T9), `analyticsFormatters` consumers (T8), `EntityReviewPaneHelpers.formatDate` (local wrapper over `formatDateTime`, no change) and a2ui `formatDateTimeValue` (protocol value, no change), TZ pin and stale tests (T2, T4, T5), long strings (T8). The visual pass with the longest option in the browser is left to the calling flow's verification stage.
- **Drift:** usage-attribution utils are at `src/pages/analytics/components/usage-attribution/utils.ts`; the alias suffix call is `utils/settings.ts:255`; the analysis's `formatDate` list matches this checkout. `useTheme.test.tsx` and `themeService` are not touched (the preference is a separate module), so their mocks need no new method list.
