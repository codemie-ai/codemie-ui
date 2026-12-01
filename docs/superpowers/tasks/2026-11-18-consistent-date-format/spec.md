# Spec: Consistent Date & Time format (EPMCDME-12603)

Requirements source: `story.md` (approved, architecture review "intent"). Research: `technical-analysis.md`; the points this spec relies on were re-checked against this checkout (`src/utils/helpers.ts:31-95`, `src/components/Table/TableCell.tsx:62-76`, `src/components/form/DatePicker/DatePicker.tsx:172-220`, `src/pages/analytics/components/usage-attribution/utils.ts:71-99`, `src/utils/themeService.ts:55-108`, `src/hooks/useTheme.ts`). Size L.

## Goal

One user-chosen Date & Time format, kept in the browser, applied to every date/time shown as text and to date pickers/filters, replacing today's mix of fixed and browser-locale renderings.

## Approach

- **Format catalogue.** One constant list of the seven options (id, label, example). Each option carries its own luxon date pattern and time pattern (the ticket's `YYYY/DD/A` tokens map to luxon `yyyy/dd/a`). Date-only output uses the date pattern, time-only output the time pattern; the list is never string-split. The example is computed from a fixed date and the pattern, or covered by a test, so label and pattern cannot drift.
- **Preference module.** A leaf module in the `themeService` + `useTheme` style (storage key constant beside `THEME_KEY` in `src/constants/index.ts`): `get`, `set`, `subscribe`, a React hook. It imports no toaster, router or store, so `helpers.ts` can import it without a cycle (`helpers.ts` already imports the router and the appInfo store). Storage is read once at load inside try/catch; the in-memory value is authoritative from then on and is never re-read per format call. The stored value is an option id, validated against the catalogue; anything else falls back to the default. `set(id)` updates memory, notifies subscribers, tries to persist and returns whether it persisted (the theme precedent swallows this, `themeService.ts:103-108`). The Profile card shows the "will not be remembered" toast when it returns false.
- **Formatting core.** One internal function in `src/utils/helpers.ts`: value, part (`date` | `time` | `full`), optional zone and optional label text. It owns the placeholder (`-`, or `—` for callers that use it today), the invalid-value check, English locale (`setLocale('en')`) and the catalogue lookup. `formatDate`, `formatDateTime` and `formatScheduleDate` become thin callers; `formatDateTime` styles are `default` (full), `day` (date part), `relative`, `file` (unchanged). The `short` style and the format constants it leaves dead are removed; its callers use `default`. A separate literal-pattern helper (`formatDateWithPattern(iso, luxonPattern)`) serves non-display and fixed-format uses: the alias suffix (`src/utils/settings.ts:255`) and Activity Events (`ActivityEventsPage.tsx:52,64,395`). `parseDate` and its UTC-in, browser-zone-out rule stay.
- **Independent renderers** become thin callers of the core: `TableCell` `DateContent` and its copy `SchedulerDateContent` (`SchedulersPage.tsx:62-73`) become one shared value; `CronInputField` next-run preview (scheduler's zone, including its fallback at :56); Marketplace overview timestamp (caller-supplied zone label); Usage Attribution (`formatUtcTime`: same-day value is time part, otherwise full; `formatUtcDate`: date part; zone UTC, "UTC" kept on times); `ChatListItemTooltip` (today a literal pattern). `EntityReviewPaneHelpers.formatDate` already wraps `formatDateTime` and needs no change. a2ui `formatDateTimeValue` is a protocol value and is not display.
- **Re-render.** Helpers read the in-memory value on every call. Only the Profile card and `DatePicker` subscribe. A pick is made on the Profile route; pages opened afterwards read the new value. No app-wide remount.
- **Date pickers.** `DatePicker` props: absent `dateFormat` / `hourFormat` follow the preference, present ones are used as given (so `hourFormat="24"` now means 24h, not "default"). The input text time part follows the clock (it is hard-wired `HH:mm` today, `DatePicker.tsx:218`). Explicit `hourFormat="24"` is removed from `AnalyticsFilters.tsx:267,280` and `SchedulerRunHistoryPage.tsx:271`. `ActivityEventsPage.tsx:339,342` passes `dateFormat="MM/dd/yyyy"` and `hourFormat="24"` explicitly. The a2ui picker (`renderers.tsx:402`) passes neither and follows the preference; its protocol value (`yyyy-MM-dd[THH:mm]`) is unchanged.
- **Profile UI.** A new "Date & Time" `InfoCard` in `ProfilePage.tsx`, rendered before `ThemeToggle`: between `ConversationCard` and the Appearance card, as in the Figma design (`design/profile-page.png`, `design/date-time-card.png`). The card has a calendar icon, the heading "Date & Time", the description "Choose how dates and times are displayed across CodeMie." and a full-width `Select` (`src/components/form/Select`). Each option label is `<format> – <example>` with an en dash, using the story AC1 examples (e.g. `MM/DD/YYYY, HH:mm – 06/17/2026, 18:25`), not the mockup's 12:25. — user

## Acceptance criteria

Setting
- Profile Settings shows a "Date & Time" section with a dropdown of exactly the seven formats, each with its example: `MM/DD/YYYY, HH:mm` (06/17/2026, 18:25), `DD/MM/YYYY, HH:mm` (17/06/2026, 18:25), `DD.MM.YYYY, HH:mm` (17.06.2026, 18:25), `YYYY-MM-DD, HH:mm` (2026-06-17, 18:25), `MMM DD, YYYY, HH:mm` (Jun 17, 2026, 18:25), `DD MMM YYYY, HH:mm` (17 Jun 2026, 18:25), `MM/DD/YYYY, h:mm A` (06/17/2026, 6:25 PM). (story AC1)
- With no stored choice, `MM/DD/YYYY, HH:mm` is selected and used everywhere. (story AC2)
- Picking a format applies it across the UI without reload and survives reload and reopening in the same browser. (story AC3)
- Open screens switch to the new format without a manual refresh. (story AC18)
- A page opened after the pick shows the new format. Opening Profile from Chat and from Workflow Executions shows no date text rendered by a component that stays mounted beside it without subscribing; any that is found subscribes.

Where it applies (date/time text in the user's local zone)
- Tables show one value in the chosen format, no separate seconds line: Data Sources (Created, Updated), Workflow Executions (Updated), Schedulers (Last run at), Cost Centers, Projects (full and cost-center lists), including the mobile card layout. (story AC4)
- Workflow screens: Execution History (Started, Updated, Finished), Execution info popup, version history popup and selection. (story AC5)
- Scheduler screens: Run History, Run Details, cron "next run" preview in the scheduler's own zone. (story AC6)
- Data Source details: created, updated, last reindex, next run, keeping the "(in 5 min)" note. (story AC7)
- Chat and assistants: "Processed in" timestamp, chat history Created/Updated tooltip, system prompt version history (panel and expanded), Marketplace assistant details and submission/review screens. (story AC8)
- Administration: Cost Center details, Budgets and Budget details popup, Project overview incl. budget reset, Project budgets, MCP Server details, Usage Attribution (keeps "UTC"). Activity Events (list and details) keeps `MM/DD/YYYY, HH:mm:ss` whatever is chosen. (story AC9)
- Analytics: timestamp metrics, CLI analytics Sessions, Users and Session details, Marketplace overview timestamp (keeps its zone label). (story AC10)
- Date-only screens (AWS vendor entity/version details, Hosted Application "Created", Release Notes, Leaderboard controls) show the date part of the chosen format. (story AC11)
- Date pickers and filters (Scheduler Run History, Analytics filters, shared `DatePicker`) show and accept the date part of the chosen format, and the time part uses its 12h/24h clock; Activity Events pickers keep their own format. (story AC12)
- With `MM/DD/YYYY, h:mm A` chosen, Scheduler Run History and the Analytics filters show a 12-hour time list and 12-hour input text; Activity Events pickers stay `MM/dd/yyyy` with a 24-hour clock under every option.
- Time-only values (Usage Attribution, a value computed today) show the time part of the chosen format with "UTC" kept: `18:25 UTC`, or `6:25 PM UTC` under the 12h option.
- Any other date/time text in local zone not excluded below follows the format; the lists above are examples. (story AC13)

Edge cases
- Missing or invalid date shows the existing empty placeholder (`-` in helpers, `—` where a helper already uses it), including an unparseable non-empty string, which must not render "Invalid DateTime". (story AC14)
- The placeholder is the same from every entry point of the core: the three helpers, the shared table value, cron preview, Marketplace timestamp and Usage Attribution.
- Relative times, file names and alias suffixes, durations and chart labels are unchanged. (story AC15)
- A missing, unreadable or unknown stored value falls back to the default and the app stays usable. (story AC16)
- With browser storage unavailable, the pick applies for the session and a toast says it will not be remembered. (story AC17)

## Non-goals

- Time-zone changes or a time-zone setting; Usage Attribution stays UTC, cron preview keeps the scheduler zone. (story NG1)
- Number formats of other values. (story NG2)
- Chart axis and tooltip labels. (story NG3)
- Custom formats, seconds, or any option beyond the seven. (story NG4)
- Relative times, durations, file names, generated aliases. (story NG5)
- Localisation of month names. (story NG6)
- Activity Events date display. (story NG7)
- Server-side storage, cross-device sync, any backend change. (story NG8)
- Cross-tab live sync of the setting: a second open tab shows the new format after reload — user, answers AR-4.
- The a2ui native `<input type="time">` (`renderers.tsx:386`) stays browser-controlled and unchanged — user.
- No new date library (dayjs/moment); luxon only.

## Decisions

- D1: Default `MM/DD/YYYY, HH:mm` over any locale-derived default — user
- D2: Exactly the seven formats in story AC1 over adding seconds variants — user
- D3: Choice kept in browser storage, no backend change, over server-side profile settings — user
- D4: Date-only screens show the date part of the chosen format, time-only values its time part, over showing the full format
- D5: Table cells no longer show seconds over keeping the seconds line
- D6: Table date cells show one value over a date line plus a time line
- D7: Time-zone handling unchanged over adding zone conversion
- D8: Zone labels and relative suffixes ("UTC", marketplace zone label, "(in 5 min)") are kept next to the chosen format over dropping them
- D9: Pickers and filters follow the format, chart tooltips and axes stay unchanged — user, story AR-1
- D10: Activity Events exempt, keeps `MM/DD/YYYY, HH:mm:ss` over following the setting — user, story AR-3
- Preference module in the `themeService` style (browser storage, subscribable, usable outside React) over a server-synced Valtio profile-settings store — matches the theme precedent and works for non-React callers
- Each option stores its own date and time patterns over deriving the date part by splitting the string
- English locale forced for month names and AM/PM over the browser locale (story NG6)
- One formatting core owning placeholder, English locale, zone/label and part, with the three helpers and the independent renderers as thin callers, over each entry point applying the rules itself — user, answers AR-1
- A separate literal-pattern helper for alias suffix and Activity Events over one `formatDate` that means both "my format" and "this literal" — user, answers AR-1
- `short` style removed (callers use `default`, year included) over keeping a no-year variant, because story AC8 lists "Processed in" under the setting — user, answers AR-1
- `DatePicker`: absent `dateFormat`/`hourFormat` follow the preference, present ones are used as given, over a default that explicit props silently bypass — user, answers AR-2
- Explicit `hourFormat="24"` removed from Analytics filters and Scheduler Run History, explicit props kept on Activity Events, over leaving all callers as they are — user, answers AR-2
- Storage read once at load, in-memory value authoritative, over a storage read per format call — user, answers AR-3
- Stored value is an option id validated against the catalogue, default as fallback, over storing a pattern — user, answers AR-3
- `set()` returns whether it persisted and the Profile card shows the toast, over the module raising the toast itself (the module stays a leaf) — user, answers AR-3
- No cross-tab live sync over a `storage` event listener — user, answers AR-4
- Helpers read the in-memory value on every call and only the Profile card and `DatePicker` subscribe, over a hook in each of about 46 date-showing files — user, answers AR-4

## Risks

- Roughly 55 call sites in about 40 files plus several independent renderers: a missed site stays in the old format. The inventory in `technical-analysis.md` section C is the checklist and was not re-checked here; AC13 is the catch-all. A new renderer can bypass the core later.
- The a2ui time-only field is a native `<input type="time">` (`renderers.tsx:386`), browser-controlled and left unchanged (explicit non-goal, user decision).
- Luxon (text) and react-datepicker (picker) read the same patterns; `a` vs `aa` and `MMM` with the English locale are unproven for all seven options.
- Longest option may overflow fixed-width columns.

## Handed to the plan

- Round-trip test per option in luxon and react-datepicker; guide line and a grep test against bypassing the core.
- Check `analyticsFormatters.ts:83` consumers (TableWidget, MetricCard, RatioWidget, Pie, Donut, BarChart tooltip, SchedulerRunDetailsPage) for stale strings.
- About eight tests assert literal strings: update them, pin TZ for literal times, give module and hook tests the new method list. Visual pass with the longest option.
