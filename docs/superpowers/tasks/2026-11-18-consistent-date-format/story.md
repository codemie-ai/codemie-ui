# Consistent Date & Time Format Across CodeMie — Story

**Date**: 2026-11-17
**Status**: Approved
**Architecture review**: intent, 2026-11-17, 1a0df8c46176
**Ticket**: EPMCDME-12603

---

## Context

- CodeMie shows dates in at least eight different renderings: `MM/DD/YYYY, HH:mm`, `Mon DD, HH:mm` (no year), `DD Mon YYYY, HH:mm`, one with seconds, a browser-locale date plus a separate time line, a long date such as "June 17, 2026", relative ("2 hours ago") and UTC-only labels.
- One shared formatting layer already produces `MM/DD/YYYY, HH:mm` for about 55 places in about 40 files. That equals the default shown in the Figma design for this ticket. It reads no user setting.
- Generic tables (Data Sources, Workflow Executions, Schedulers, Cost Centers, Projects) render dates through their own browser-locale cell. That is where the screenshots' `12/13/2025` and `9.5.2026` come from, and the output depends on the browser language. The Workflow Execution History mixes this cell with the shared format on the same screen.
- The Profile page is a stack of cards (profile, spending, conversation, theme), so a "Date & Time" card fits that shape. The theme choice is already kept in the browser, which is the model for this setting. The server-side Profile Settings record has no date or time field; adding one is a backend change that is out of scope here and is tracked in a separate ticket.
- Several renderings sit outside the shared layer: usage attribution (fixed UTC), the scheduler cron "next run" preview (scheduler's own time zone), the Marketplace overview timestamp and chart axis labels.

---

## Complexity

**Size**: L (21/36) · **Recommended flow**: sdlc-standard

Small, single-repository change (one setting, browser storage only) but it touches about 55 call sites in about 40 files and several independent renderers, so breadth drives the size; 21 is the lowest L score.

---

## Story

**As a** CodeMie user working with dates and times in tables, histories, schedulers and chats, **I want** to choose one preferred Date & Time format in my Profile Settings **so that** every date and time in CodeMie is shown the same, familiar way.

---

## Background

Users see a different date and time layout on almost every screen, and some tables follow the browser language rather than any CodeMie rule. Comparing a "Created" value in one table with a "Started" value in a workflow history means re-reading each format. Users from regions that write `DD.MM.YYYY` or use a 12-hour clock cannot get the format they know. The ticket was raised as customer feedback and a Figma design with the setting exists.

---

## Acceptance Criteria

**Setting**

- [ ] AC1: Given I open Profile Settings, when the page loads, then a "Date & Time" section is shown with a dropdown listing exactly these seven formats, each with an example: `MM/DD/YYYY, HH:mm` (06/17/2026, 18:25), `DD/MM/YYYY, HH:mm` (17/06/2026, 18:25), `DD.MM.YYYY, HH:mm` (17.06.2026, 18:25), `YYYY-MM-DD, HH:mm` (2026-06-17, 18:25), `MMM DD, YYYY, HH:mm` (Jun 17, 2026, 18:25), `DD MMM YYYY, HH:mm` (17 Jun 2026, 18:25), `MM/DD/YYYY, h:mm A` (06/17/2026, 6:25 PM).
- [ ] AC2: Given I have never changed the setting, when I open Profile Settings or any screen with a date, then `MM/DD/YYYY, HH:mm` is selected and used.
- [ ] AC3: Given I pick a format in the dropdown, when I select it, then dates across CodeMie show in that format without a page reload, and the choice is still applied after I reload the page or reopen CodeMie in the same browser.

**Where the format applies** (date and time values shown as text, in the user's local time zone)

- [ ] AC4: Given I have chosen a format, when I view tables with date columns, then every date and time in them uses my format as one value (no browser-locale rendering, no separate seconds line): Data Sources list (Created, Updated), Workflow Executions table (Updated), Schedulers list (Last run at), Cost Centers management, Projects management (full list and cost-center projects list).
- [ ] AC5: Given I have chosen a format, when I view workflow screens, then dates use my format in: Workflow Execution History list (Started, Updated, Finished), Workflow Execution info popup, Workflow version history (popup and version selection).
- [ ] AC6: Given I have chosen a format, when I view scheduler screens, then dates use my format in: Scheduler Run History, Scheduler Run Details, and the "next run" preview in the cron input (the scheduler's own time zone is kept).
- [ ] AC7: Given I have chosen a format, when I view data source screens, then dates use my format in: Data Source details (created, updated, last reindex, next run).
- [ ] AC8: Given I have chosen a format, when I use chat and assistants, then dates use my format in: the chat message "Processed in" timestamp, the chat history Created/Updated tooltip, system prompt version history (panel and expanded view), Marketplace assistant details and entity submission/review screens.
- [ ] AC9: Given I have chosen a format, when I view administration screens, then dates use my format in: Cost Center details, Budgets management and Budget details popup, Project overview (including budget reset date) and Project budgets section, MCP Server details, Usage Attribution (the "UTC" label is kept). Activity Events (list and event details) is the exception and keeps `MM/DD/YYYY, HH:mm:ss` whatever format is chosen.
- [ ] AC10: Given I have chosen a format, when I view analytics, then dates use my format in: analytics timestamp metrics, CLI analytics Sessions view, Users view and Session details, Marketplace overview timestamp.
- [ ] AC11: Given a screen shows only a date with no time (AWS vendor entity and version details, Hosted Application overview "Created", Release Notes, Leaderboard controls), when I have chosen a format, then it shows the date part of my format (for example `17.06.2026`).
- [ ] AC12: Given I have chosen a format, when I use a date picker or date filter (Scheduler Run History, Analytics filters; the Activity Events page keeps its own format, see D10), then the field shows and accepts dates in the date part of my format, and the time part of the picker follows my format's 12-hour or 24-hour clock.
- [ ] AC13: Given any date or time shown as text in the user's local time zone that is not excluded by AC15 or Out of Scope, when I have chosen a format, then it follows that format; the lists in AC4-AC12 are examples, not the full set.

**Edge cases and exclusions**

- [ ] AC14: Given a date value is missing or invalid, when it is displayed, then the existing empty placeholder is shown and nothing breaks, whichever format is chosen.
- [ ] AC15: Given a value is shown as relative time ("2 hours ago"), a file name or alias suffix, a duration, or a chart axis label, when I change the format, then it does not change.
- [ ] AC16: Given my stored choice is missing, unreadable or not one of the seven formats (for example cleared browser data), when I use CodeMie, then dates are shown in the default format and the app stays usable.
- [ ] AC17: Given browser storage is unavailable (for example a private window), when I pick a format, then it applies for the current session and a message says it will not be remembered.
- [ ] AC18: Given I change the format while screens with dates are open, when I select it, then those screens show the new format without a manual refresh.

---

## Out of Scope

- NG1: Changing time zones or adding a time-zone setting; values stay in the user's local time zone, except usage attribution (UTC) and the scheduler cron preview (scheduler's zone), which keep theirs.
- NG2: The number formats of other values.
- NG3: Chart axis and tooltip labels (kept as they are, no follow-up planned in this story).
- NG4: Free-form custom formats, seconds, or any option beyond the seven listed.
- NG5: Relative times, durations, file names and generated aliases.
- NG7: Activity Events date display (kept with seconds, see D10).
- NG8: Saving the choice on the server or syncing it across browsers and devices; no backend change. Tracked in a separate backend ticket for future implementation.
- NG6: Language / locale translation of month names; month abbreviations stay in English.

---

## Decisions

- D1: Default format → `MM/DD/YYYY, HH:mm` — user (ticket comment on the Figma design: "default format is MM/DD/YYYY, HH:mm").
- D2: Available formats → the seven in AC1 — user (design comment on the ticket); the description's seconds example `DD.MM.YYYY, HH:MM:SS` is superseded by that list.
- D3: The choice is kept in the browser (UI storage), per browser, with no backend change and no cross-device sync → UI only — user. A separate backend improvement ticket, linked to EPMCDME-12603, covers server-side storage later.
- D4: Date-only screens show only the date part of the chosen format, and time-only values show only its time part — proposed by PO: keeps "same format everywhere" without inventing a second setting.
- D9: Date pickers and filters follow the chosen format; chart tooltips and axes stay as they are → "Pickers only" — user (architecture review AR-1).
- D8: Values that carry a zone label or a relative suffix keep it and show the date and time in the chosen format: Usage Attribution keeps "UTC", the Marketplace overview timestamp keeps its zone label, and Data Source "last reindex" / "next run" keep the relative note such as "(in 5 min)" — proposed by PO: architecture review (AR-5); the label or note carries information the format does not.
- D5: Table time lines that show seconds follow the chosen format and no longer show seconds — proposed by PO: none of the seven formats includes seconds.
- D10: Activity Events is exempt from the setting and keeps `MM/DD/YYYY, HH:mm:ss` → exempt — user (architecture review AR-3: administrators order events to the second).
- D6: Table date cells show one value in the chosen format instead of a date line plus a time line — proposed by PO: required for the cells to match the rest of the app.
- D7: Time zone handling is unchanged — proposed by PO: the ticket asks for format consistency only.

---

## Open Questions

- None

---

## Sources

- Jira EPMCDME-12603 description, comments and 4 screenshots · documents
- Figma design linked in the ticket comment (not accessible from the workspace) · documents
- `docs/stories/2026-11-17-consistent-date-format/technical-analysis.md` · documents

## Constraints

- No backend dependency: the story is delivered in this repository only. Server-side storage is a separate, linked backend ticket (future work).
