# Technical Research

**Task**: date time format profile settings user preferences formatDate dayjs moment tables workflow execution history scheduler created updated timestamp (EPMCDME-12603)
**Generated**: 2026-11-17
**Research path**: filesystem

---

## 1. Original Context

Jira EPMCDME-12603 "Consistent date format across Codemie" (Improvement). Description: Codemie lacks consistency in how Date & Time is displayed across the GUI. Add a new Profile setting letting the user set preferred Date & Time format (separator, precision, etc.) with a default value; once set, applied everywhere. Examples seen: MM/DD/YYYY, HH:MM; DD.MM.YYYY, HH:MM:SS; Mon DD, HH:MM. Comment by designer: add a new "Date & Time" section to Profile Settings with a dropdown of options: MM/DD/YYYY, HH:mm -> 06/17/2026, 18:25; DD/MM/YYYY, HH:mm; DD.MM.YYYY, HH:mm; YYYY-MM-DD, HH:mm; MMM DD, YYYY, HH:mm; DD MMM YYYY, HH:mm; MM/DD/YYYY, h:mm A. Once selected, applied consistently across the entire interface wherever dates/times are displayed, including tables, workflow execution history, scheduler information, created/updated timestamps and other related UI elements. Default format is MM/DD/YYYY, HH:mm (per Figma). Screenshots show inconsistent formats in Workflow Execution History (12/13/2025), 'Processed in' timestamp (Jun 02, 16:45), tables with Created 9.5.2026 / Updated 2.6.2026. Ticket asks: add acceptance criteria to the description and list the places (screens/components) where the change is applicable. Main deliverable for the analysis: an exhaustive inventory of every place in the UI that renders a date/time (components, tables, pages, shared date utilities/helpers, libraries used such as dayjs/moment/Intl/toLocaleString), the current format each uses, how Profile Settings and per-user preferences are currently stored (frontend store and API, and whether a backend user-preference field exists — the backend repo /Users/Oleh_Fylypiv/codemie-dev/codemie is a read-only reference), and the timezone handling.

---

## 2. Codebase Findings

Stack: React 19 + TS, Vite, Valtio stores, PrimeReact, Tailwind, vitest. Date library: **luxon 3.6.1** only (`package.json`). **dayjs, moment, date-fns are not dependencies and not imported anywhere.** Also `react-datepicker 9.1.0` (inputs). Paths below are relative to `/Users/Oleh_Fylypiv/codemie-dev/codemie-ui/`.

### Existing Implementations

**Purpose A: one shared way to render a backend timestamp as text** — `src/utils/helpers.ts`
- `DEFAULT_DATE_FORMAT = 'MM/dd/yyyy, HH:mm'` (:31), `SHORT_DATE_FORMAT = 'MMM dd, HH:mm'` (:32), `FILE_DATE_FORMAT = 'yyyy-MM-dd_HH:mm:ss'` (:33). Luxon tokens, not dayjs tokens. The default already equals the Figma default.
- `parseDate(iso)` (:43): parses as UTC (`'utc'`; in `MODE=development` it parses in the browser zone), then `.setZone(browser zone)`. Returns a luxon `DateTime`.
- `formatDate(iso, format = DEFAULT_DATE_FORMAT)` (:51): `-` for empty, else `toFormat(format)`. Takes an arbitrary format string.
- `formatDateTime(iso, style)` (:76), styles `default | short | day | file | relative`. `default` -> `MM/dd/yyyy, HH:mm`; `short` -> `MMM dd, HH:mm`; `day` -> `toLocaleString(DateTime.DATE_FULL)` (browser locale, e.g. "June 17, 2026"); `file` -> `yyyy-MM-dd_HH:mm:ss`; `relative` -> `toRelative()` ("2 hours ago").
- `formatScheduleDate(date)` (:68): `MMM dd, HH:mm (in 5 min | 3h ago)`, hard-coded `SHORT_DATE_FORMAT` plus relative label.
- Reads user preference: nothing. No function takes a user setting; all formats are module constants or call-site literals.

**Purpose B: dates in generic tables (`DefinitionTypes.Date` / `'date'`)** — `src/components/Table/TableCell.tsx:62-72,114`
- `DateContent` bypasses helpers' formats: two lines, `parseDate(raw).toLocaleString()` (browser locale date+time, e.g. `6/17/2026, 6:25 PM` en-US, `9.5.2026` de) and a second grey line `toLocaleString({hour,minute,second})`. This is the source of "Created 9.5.2026 / Updated 2.6.2026" and Workflow Execution History "12/13/2025". Locale-dependent, includes seconds.
- Consumers (definitions with Date type): `src/pages/dataSources/DataSourcesPage.tsx:139-140` (Created, Updated; string `'date'`), `src/pages/workflows/components/WorkflowExecutionsTable.tsx:51` (Updated), `src/pages/settings/administration/CostCentersManagementPage.tsx:61`, `projectsManagement/ProjectsManagementFull.tsx:151`, `projectsManagement/CostCenterProjectsManager.tsx:83`. `Table.tsx`/`TableCardList.tsx` (mobile) render through `TableCellContent`.
- Duplicate of the same two-line logic: `src/pages/schedulers/SchedulersPage.tsx:62-73` (`SchedulerDateContent`, used for Last run at :239).

**Purpose C: inventory of call sites (helpers-based, luxon, format fixed)**

`formatDateTime` default (`MM/dd/yyyy, HH:mm`):
- Workflow: `WorkflowExecutionInfoPopup.tsx:82,88`; `WorkflowExecutions/WorkflowExecutionsListItem.tsx:106,114` (Started/Updated/Finished list)
- Schedulers: `SchedulerRunDetailsPage.tsx:150,153,237`; `SchedulerRunHistoryPage.tsx:94`
- Data sources: `DataSourceDetails.tsx:456`
- Admin: `CostCenterDetailsPage.tsx:153`; `BudgetsManagementPage.tsx:254,260`; `BudgetDetailsPopup.tsx:52,56`; `MCPServerDetails.tsx:136-137`; `projectsManagement/ProjectOverviewSection.tsx:405`; marketplace `assistantsConfig.tsx:145`, `EntityReviewPaneHelpers.tsx:22` (local wrapper named `formatDate`, used by `EntitySubmissionSection.tsx:104-129`)
- Analytics: `src/utils/analyticsFormatters.ts:83` (`MetricFormat.TIMESTAMP`)

`formatDateTime(..., 'short')` (`MMM dd, HH:mm`, no year):
- Chat "Processed in: Ns / Jun 02, 16:45": `ChatAiMessage.tsx:271`
- `SystemPrompt.tsx:154`, `SystemPromptExpandedModal.tsx:164` (system-prompt version history); `WorkflowVersionHistoryPopup.tsx:53`, `useWorkflowVersionHistorySelection.ts:38`
- `ProjectOverviewSection.tsx:466`, `ProjectBudgetsSection.tsx:494` (budget reset)
- CLI analytics: `SessionBody.tsx:139`, `UsersView.tsx:127`, `SessionsView.tsx:38`

`formatDateTime(..., 'day')` (`toLocaleString(DATE_FULL)`, date only, locale-dependent):
- AWS vendor: `AwsEntityVersionList.tsx:76`, `AwsDataSourceDetailsPopup.tsx:67`, `AwsGuardrailVersionDetailsPopup.tsx:75`, `AwsGuardrailDetails.tsx:162`, `AwsAssistantVersionDetailsPopup.tsx:82`, `AwsAssistantDetails.tsx:139`, `AwsWorkflowDetails.tsx:121`, `AwsAgentCoreEndpointDetailsPopup.tsx:84,90`, `AwsAgentCoreRuntimeDetails.tsx:128`
- `HostedApplicationOverview.tsx:115` (Created); release notes `ReleaseContent.tsx:42`, `ReleaseNavButton.tsx:48`; `LeaderboardControls.tsx:86`

`formatDateTime(..., 'relative')` ("x ago"): `ChatListItem.tsx:250`, `SearchResultItem.tsx:34`, `HostedApplicationOverview.tsx:113`, `HostedApplicationDetails.tsx:121`, `HostedVersionList.tsx:147`, `assistantsConfig.tsx:150`

`formatDate(iso, literal)` call-site formats:
- `ChatListItem/ChatListItemTooltip.tsx:139,145`: `'dd LLL yyyy, HH:mm'` (Created/Updated chat tooltip)
- `ActivityEventsPage.tsx:52,64,395`: `DATETIME_FORMAT = 'MM/dd/yyyy, HH:mm:ss'` (with seconds)
- `src/utils/settings.ts:225,239`: `'yyyy-MM-dd_HH-mm'` (generated alias suffix, not display)
- `store/workflowExecutions.ts:802`: `'file'` style for export zip name (not display)

`formatScheduleDate`: `DataSourceDetails.tsx:838,848` (last reindex / next run).

**Purpose D: dates NOT using the shared helpers (own formats, `Intl`/`toLocale*`)**
- `usage-attribution/utils.ts:71-100`: `formatUtcTime` ("14:05 UTC" / "Oct 12, 14:05 UTC"), `formatUtcDate` (`en-US` "Sep 16, 2026"); used by `UsageAttributionTab.tsx:121`, `views/HowItWorksView.tsx:137`, `views/HowItWorksParts.tsx:225`, `productionDaysWhen`. Hard-coded **UTC**.
- `CronInputField.tsx:46-56`: `Intl.DateTimeFormat('en-US', {month short, day, year, 2-digit hour/min, hour12:false, timeZone: tz})` for next scheduled run (scheduler timezone).
- `MarketplaceOverviewPage.tsx:102`: `toLocaleString(undefined, {year, month short, day, 2-digit h:m, timeZoneName:'short'})`; the comment records why `dateStyle/timeStyle` cannot be combined with `timeZoneName` (throws).
- Chart axes/tooltips: `BarChartWidget.tsx:127,211` (`en-US` "Jun 17" / "June 17, 2026"), `StackedBarChartWidget.tsx:46-51,141-236` ("Mar 10, 12:00", 24h). Chart.js labels, not React text.
- Inputs: `components/form/DatePicker/DatePicker.tsx` (own calendar; `dateFormat='MM/dd/yyyy'` default :172, time part `HH:mm` :218), used in `ActivityEventsPage.tsx:339` (`hourFormat="24"`), `SchedulerRunHistoryPage.tsx:266`, `AnalyticsFilters.tsx:270,284`; `a2ui/renderers.tsx:347` (`yyyy-MM-dd[THH:mm]` protocol value, local zone).
- Durations (not date/time): `workflows/utils/computeTimeDifference.ts`, `SchedulerRunHistoryPage` `formatDuration`.
- Number-only `toLocaleString` hits (tokens, counts, currency) are unrelated to this ticket.

**Other touched code** (profile UI): `src/pages/settings/ProfilePage.tsx` renders cards in order `ProfileCard`, `SpendingCard` (EE only), `ConversationCard`, `ThemeToggle`, each wrapped in `components/InfoCard.tsx` (props `heading`, `description`, `icon`, `data-onboarding`). "Date & Time" section would be another card here.

### Decisions Already in the Code
- Date library: luxon (`helpers.ts`, `timezone.ts`, `BarChartWidget`, `computeTimeDifference`). Tokens are luxon (`MM/dd/yyyy`, `LLL`, `HH`); the ticket's dayjs/moment tokens (`MM/DD/YYYY`, `h:mm A`) differ from luxon's (`MM/dd/yyyy`, `h:mm a`). No recorded reason.
- Backend timestamps are treated as UTC (naive ISO strings), converted to browser zone: `helpers.ts:43-48`; dev mode exception at :44.
- Convention for per-user server-stored preferences: Valtio store + `api.get/put('v1/user/profile-settings/{userId}')`, fetched once at startup in `src/hooks/appLevel/useInitialDataFetch.tsx` (parallel with `preferencesStore`) before other app data; theme alone is localStorage-based (`themeService`, `hooks/useTheme.ts`, `ThemeToggle.tsx`).
- Formatting helpers are plain functions (not hooks) called from components, stores (`workflowExecutions.ts:802`) and non-React code (`analyticsFormatters.ts`, `settings.ts`). They have no subscription to store state; a Valtio value read inside them would not re-render components unless the component also subscribes (`useSnapshot`) to it.
- Relative style is already a separate style from absolute formats (`'relative'`, `formatScheduleDate` suffix).

### Task Statements Checked Against the Code
- "Codemie lacks consistency": holds. At least 8 distinct date renderings: `MM/dd/yyyy, HH:mm`, `MMM dd, HH:mm`, `dd LLL yyyy, HH:mm`, `MM/dd/yyyy, HH:mm:ss`, locale `toLocaleString()` + time line, locale long date, relative, UTC `Mon D, HH:mm UTC`.
- "Default MM/DD/YYYY, HH:mm": holds as the existing constant `DEFAULT_DATE_FORMAT`; `formatDateTime` default style and `formatDate` default already use it.
- Screenshot "Workflow Execution History (12/13/2025)", "Created 9.5.2026 / Updated 2.6.2026": consistent with `TableCell.DateContent` (browser-locale `toLocaleString()`). The list item in the same history uses `MM/dd/yyyy, HH:mm` (`WorkflowExecutionsListItem.tsx:106`), so one screen mixes both. Locale of the screenshot user is not verifiable here.
- "'Processed in' timestamp (Jun 02, 16:45)": holds, `ChatAiMessage.tsx:271` `'short'`.
- Dropdown options "MM/DD/YYYY, h:mm A" (12h): contradicted as a supported shape today: no code path renders 12h except browser-locale `toLocaleString()`.
- "applied everywhere... scheduler information": keeps in place several mechanisms: `SchedulerDateContent` (SchedulersPage), `formatScheduleDate` (DataSourceDetails, includes relative suffix), `CronInputField.formatNextRun` (en-US, scheduler zone). Consumers listed in Purpose B/C/D.
- "Profile setting ... default value": backend field **does not exist** (see Integration Points). Frontend `UserProfileSettings` type has no such field.
- Timezone: ticket is silent on timezone. Code displays in browser zone, except UTC-fixed usage-attribution and scheduler-zone `CronInputField`. Unverified whether those exceptions are in scope.

### Consumers of Changed Contracts
The contracts that would change are `formatDate`, `formatDateTime`, `formatScheduleDate`, `DEFAULT_DATE_FORMAT`/`SHORT_DATE_FORMAT`, `parseDate`, and `TableCell.DateContent`.
- `formatDateTime`: ~55 call sites (Purpose C list) incl. non-React `analyticsFormatters.ts:83` and `store/workflowExecutions.ts:802` (`'file'`, filename; must stay machine-safe).
- `formatDate`: `ChatListItemTooltip.tsx`, `ActivityEventsPage.tsx`, `utils/settings.ts:239` (alias suffix, not display).
- `parseDate`: `TableCell.tsx:65`, `SchedulersPage.tsx:65`, plus helpers internals.
- `DEFAULT_DATE_FORMAT` etc.: only referenced inside `helpers.ts`.
- Tests asserting current output: `src/utils/__tests__/helpers.test.ts` (`formatScheduleDate` :184-289 "date format"), `utils/__tests__/analyticsFormatters.test.ts`, `ProjectBudgetsSection.test.tsx`, `ProjectOverviewSection.test.tsx`, `ChatAiMessage*.test.tsx`, `ReleaseNotesPage.test.tsx`, several `store/__tests__/workflowExecutions.*.test.ts` (mock/consume helpers). Table `DateContent` tests not located.
- Dependants of `useInitialDataFetch` ordering/profile store: `AutoPopupManager.tsx:48`, `store/assistants.ts:368-428`, `store/appInfo.ts:343-411`, `store/onboarding.ts`.

### Architecture and Layers Affected
Utilities (`utils/helpers.ts`), shared component (`components/Table/TableCell.tsx`), state (`store/userProfileSettings.ts`, `types/userProfileSettings.ts`), settings page (`pages/settings/ProfilePage.tsx` + new/`InfoCard`), ~40 feature pages (workflows, schedulers, dataSources, chat, assistants, applications, settings/administration, settings/aws, analytics, releaseNotes), app bootstrap (`useInitialDataFetch`). Backend (read-only reference) would own the stored field.

### Integration Points
**Frontend store**: `src/store/userProfileSettings.ts`: `profileSettingsStore.profileSettings`, `fetchProfileSettings` (GET `v1/user/profile-settings/{userId}`; on 404 migrates localStorage values and PUTs defaults), `saveProfileSettings(userId, patch)` (PUT; replaces store value with response). Type `UserProfileSettings = {user_id, onboarding, recent_assistant_ids, last_viewed_release_version}` in `src/types/userProfileSettings.ts`. Failure leaves `profileSettings = null` and `error` set (consumers must handle null).

**Second store**: `src/store/preferences.ts`: `v1/preferences/{userId}`; `UserPreferences = {user_id, pinned_assistants, favorites{assistants,workflows,skills}}`. Also `userStore.user` (`store/user.ts`) has no timezone/format fields.

**Backend (reference, `/Users/Oleh_Fylypiv/codemie-dev/codemie`)**:
- Profile settings: `src/codemie/rest_api/models/user_profile_settings.py` (table `user_profile_settings`, cols `user_id`, `onboarding` JSONB, `recent_assistant_ids` JSONB, `last_viewed_release_version` JSONB nullable), `routers/user_profile_settings_router.py` (`GET/PUT /v1/user/profile-settings/{user_id}`; GET 404 if absent; user may access own id or admin), `service/user_profile_settings_service.py`, `repository/user_profile_settings_repository.py` (`upsert`: explicit named params; a `None` argument means "leave unchanged"), alembic `b1c2d3e4f5a6_create_user_profile_settings_table.py`.
- Preferences: `models/user_preferences.py` (`pinned_assistants`, `favorites`), `routers/user_preferences_router.py`.
- **No date/time format, locale or timezone field exists on either user model.** `Scheduler`/data source objects carry their own `timezone` (`store/schedulers.ts:41`, `types/entity/dataSource.ts`), not a user one.
- Request/response models, service `upsert_profile` and repository `upsert` enumerate fields individually, so each stored field appears in model, response, update request, router x2, service, repository and a migration.

### Patterns and Conventions
- Profile cards: `InfoCard` with heading/icon/`data-onboarding`; `RadioButton` in `ThemeToggle`; dropdown components exist under `src/components/form/`.
- Format constants live in `helpers.ts`; `DateStyle` union is the style vocabulary.
- Repo guides at `.ai-run/guides/` (state-management.md, component-patterns.md, api-integration.md, testing-patterns.md); AGENTS.md: tests/git only when explicitly asked; new dependency needs approval (dayjs/moment would be new).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` present (see `AGENTS.md` routing; patterns/state-management.md and development/api-integration.md cover stores and API calls). A grep for date/timezone guidance in the guides found none; `docs/` holds `codemie`, `stories`, `superpowers`, `tasks` only.

### Architectural Decisions
None recorded for date formatting. Inline: the `MarketplaceOverviewPage.tsx:~96` comment about `dateStyle/timeStyle` vs `timeZoneName`.

### Derived Conventions
Luxon is the date library; UTC-in, browser-zone-out; formats as module constants; `-`/`—` for empty values (both appear: `-` in helpers, `—` in `formatScheduleDate`, `SchedulersPage`, `UsersView`).

---

## 4. Testing Landscape

### Existing Coverage
`src/utils/__tests__/helpers.test.ts` covers `formatScheduleDate` only (no direct `formatDate`/`formatDateTime`/`parseDate` describe blocks); `timezone.test.ts`; `analyticsFormatters.test.ts`; component tests listed in Consumers. Profile settings: `src/pages/settings/__tests__/` and `components/__tests__/`; store tests in `src/store/__tests__/`.

### Testing Framework and Patterns
vitest (projects `unit` and `integration`), React Testing Library, `vi.mock` of stores/helpers. Only run/write tests when asked (AGENTS.md).

### Coverage Gaps
No direct tests found for `formatDate`, `formatDateTime` styles, `parseDate`, `TableCell` date rendering, `SchedulerDateContent`, `usage-attribution/utils` date helpers (not confirmed absent for all). Tests that hard-code expected strings in current formats are timezone/locale sensitive; no `TZ` pin found in `vite.config.ts`/`package.json`.

---

## 5. Configuration and Environment

### Environment Variables
`import.meta.env.MODE === 'development'` alters `parseDate` (`helpers.ts:44`). No date-format env vars.

### Configuration Files
None for date format. `customerConfiguration`/`appInfo` stores hold customer config; no date key found.

### Feature Flags and Deployment Concerns
None for this domain. Backend change needs an alembic migration (read-only reference); UI/API release order matters because `fetchProfileSettings` returns whatever the API sends.

---

## 6. Risk Indicators

- Speculative: a user setting applied "everywhere" must be reachable from ~55 `formatDateTime` call sites, non-React callers (`analyticsFormatters.ts`, `workflowExecutions.ts`) and `TableCell`; components render from helper return values, so re-render on setting change depends on how the value is subscribed.
- Existing mechanisms the ticket's "applied everywhere" touches and that keep their own formats: `TableCell.DateContent` + `SchedulersPage.SchedulerDateContent` (duplicate, browser locale, includes seconds), `formatScheduleDate` (format + relative), `CronInputField.formatNextRun`, `usage-attribution/utils.ts` (UTC), `MarketplaceOverviewPage` (`timeZoneName`), chart widgets (`en-US`). See Purpose B/C/D.
- Styles beyond "date + time": `'day'` (date only), `'relative'`, `'file'` (filename), alias suffix are not in the designer's list of 7 options; ticket does not say whether they follow the setting. The 2-line table cell (date line + time with seconds) differs structurally from the option list.
- Token mismatch: options written in dayjs/moment tokens; code uses luxon tokens (`h:mm A` -> `h:mm a`, `YYYY` -> `yyyy`, `DD` -> `dd`).
- Backend has no field; its `upsert` treats `None` as unchanged, and the frontend `saveProfileSettings` PUT replaces the whole store object with the response (an older backend omitting the field yields `undefined` on the client). Response 404 path in `fetchProfileSettings` builds defaults from a fixed object literal.
- `profileSettings` is `null` on load failure or before fetch; format consumers render before the fetch completes (fetch is after `loadUser`, parallel to many other loads).
- Timezone not covered by ticket; UTC-fixed and scheduler-zone renderings exist; dev-mode `parseDate` differs from prod.
- Tests asserting current literal output in ~8 files; no TZ pin.
- Task statement "(12/13/2025) Workflow Execution History" screenshots come from locale-dependent code; actual output differs per browser locale, so "current format" is not single-valued for table cells.

---

## 7. Summary for Complexity Assessment

The frontend has one shared luxon-based layer (`utils/helpers.ts`: `parseDate`, `formatDate`, `formatDateTime`, `formatScheduleDate`) used by roughly 55 call sites across about 40 files (workflows, schedulers, data sources, chat, assistants, hosted apps, release notes, AWS vendor pages, administration, CLI analytics), with default `MM/dd/yyyy, HH:mm` already equal to the Figma default. Around it sit independent renderers: the generic table date cell and a copy of it on the schedulers page (browser-locale `toLocaleString()` with seconds, the source of the screenshots' `12/13/2025` and `9.5.2026`), the UTC usage-attribution helpers, `Intl` formatting in the cron preview, a marketplace overview timestamp and chart axis/tooltip labels. No dayjs/moment is present; luxon 3.6.1 is the only date library.

Profile settings already exist as a server-stored per-user record (`profileSettingsStore`, `v1/user/profile-settings/{userId}`, fetched at startup) and a Profile page of `InfoCard` sections, so a "Date & Time" section follows an established shape. The backend model, response, update request, router, service, repository and DB table list only onboarding, recent assistants and release version: there is no date/time, locale or timezone field, so a stored setting needs backend work in a repo this analysis treats as read-only. Timezone is browser-zone for most UI, UTC for usage attribution, and scheduler-zone for the cron preview.

Test posture: no direct tests for `formatDate`/`formatDateTime`/table date cell; about eight test files assert current literal date strings and no TZ pin was found. Main risks: breadth (call sites, non-React callers), non-helper renderers, styles outside the option list (date-only, relative, file name), token differences, and sequencing the stored field against first render.

---

## 8. External References

None named by the task. (The backend repo `/Users/Oleh_Fylypiv/codemie-dev/codemie` was named as a read-only reference and was read; findings are in Section 2, Integration Points. The Figma and Jira screenshots were not accessible from the filesystem.)

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- `DatePicker` — `src/components/form/DatePicker/DatePicker.tsx:156`, re-exported by `src/components/form/DatePicker/index.ts`. Wraps `react-datepicker` 9.1.0 (`package.json:81`). Props `dateFormat?: string` (default `'MM/dd/yyyy'`, :172), `showTime?: boolean` (default false), `hourFormat?: '12' | '24'` (default `'24'`, :174), `timeIntervals` (default 30).
- `src/pages/analytics/components/AnalyticsFilters.tsx:262,275` — `showTime hourFormat="24"`, min/max.
- `src/pages/settings/administration/ActivityEventsPage.tsx:339,342` — `showTime hourFormat="24"`.
- `src/pages/schedulers/SchedulerRunHistoryPage.tsx:266` (`renderCustomFilter`, :265) — `showTime hourFormat="24"`.
- `src/a2ui/renderers.tsx:402` (`DateTimeInputRenderer`) — `showTime={enableTime}`, no `hourFormat`, so default `'24'`; the value goes through `formatDateTimeValue`.
- `ThemeService` class and `themeService` singleton — `src/utils/themeService.ts:35`, `:250`.
- `src/hooks/useTheme.ts:19`
- `src/hooks/useCustomAppearance.ts:19` — `setAppearance`, `selectPreset`, `resetActivePreset`, `importPreset`, `getPresets`, `subscribe`.
- `src/main.tsx:25,38` — `themeService.watchSystemTheme()`.
- `src/authentication/keycloak-theme/keycloakify.tsx:18,31` — `themeService.watchSystemTheme()`.
- `ThemeCallback` and the type `CustomAppearance` are re-exported to `ColorsSection.tsx:19` and `LogoSection.tsx:21` (`src/pages/settings/components/CustomAppearance/sections/`).
- Storage keys — `src/constants/index.ts:65-69`: `THEME_KEY='app-theme'`, `APPEARANCE_KEY='app-appearance'`, `DARK_THEME_KEY`, `LIGHT_THEME_KEY`, `CUSTOM_THEME_KEY`. The appearance preset is persisted by `persistPreset` / `getStoredPreset` in `src/utils/customAppearance/storage.ts:80,59` (localStorage, try/catch, :62, :83-85).
- `useTheme` — `src/hooks/useTheme.ts:21`.
- Consumers: 50 callers per codegraph, including `WorkflowEditor`, `SystemPromptCurrentTab`, `AceEditor`, `Switch`, `useUaColors`, `WorkflowCard`, `ThemeToggle` (`src/pages/settings/components/ThemeToggle.tsx:70`), `StandaloneLayout` (`src/components/Layouts/StandaloneLayout/StandaloneLayout.tsx`, uses `setTheme`).
- `ProfilePage` — `src/pages/settings/ProfilePage.tsx:28`. Renders `ProfileCard`, `SpendingCard` (enterprise edition only), `ConversationCard`, `ThemeToggle` inside `SettingsLayout`, as `settings-cards flex flex-col gap-6 w-fit max-w-[816px]`.
- `ThemeToggle` — `src/pages/settings/components/ThemeToggle.tsx:69`. A card built with `InfoCard heading="Appearance" icon data-onboarding="theme-toggle"`. It uses `RadioButton` per theme option and `CustomAppearance` when theme is custom. Consumed only by `ProfilePage`; no tests found within 3 caller hops.
- `ConversationCard` — `src/pages/settings/components/ConversationCard.tsx:26`. The other `InfoCard` with `heading`, `description`, `icon`, `data-onboarding`.
- `Select` — `src/components/form/Select/Select.tsx:115`, default export from `index.ts`. `forwardRef` wrapper cast to a generic `<TValue extends string | number | null>` (:297). Wraps PrimeReact `Dropdown` (`primereact` 10.9.5, `package.json:74`) with `FieldAnnouncer`, `TooltipButton` hint and optional `a11yCombobox`.
- The month/year dropdowns inside `DatePicker.CustomHeader` use PrimeReact `Dropdown` directly (DatePicker.tsx:111,120), not `Select`.
- Browser-stored preferences are plain `localStorage` with a module-level key constant in `src/constants/index.ts:65-69`, access wrapped in try/catch ("localStorage may be unavailable"). Convention: `themeService.ts:57-61`, `storage.ts:62,83-85`. Recorded reason: none beyond that comment.
- Preference state lives in a class singleton built at import time, with a `Set` of listeners and React components subscribing through a hook (`useTheme.ts:25-30`). The alternative present elsewhere is Valtio stores: `ProfilePage` reads `userStore` via `useSnapshot`. Reason for choosing the singleton: none found.
- `DatePicker` emits UTC ISO strings and takes ISO strings; display format and the stored value are separate (`DatePicker.tsx:180,193`). Format is a per-call prop with a component default, not a global setting.
- The time part of the DatePicker input is hardcoded `HH:mm`, while `hourFormat` covers only the popup list (`DatePicker.tsx:218-220`). The code does not record why.
- Each `DatePicker` caller passes `hourFormat="24"` explicitly except `src/a2ui/renderers.tsx:402`, which relies on the default `'24'`.
- Settings cards use `InfoCard` and carry `data-onboarding="..."` attributes (`ThemeToggle.tsx:73`, `ConversationCard.tsx:43`). Onboarding flows are authored in `.ai-run/guides/onboarding/flow-creation-guide.md` (not read here).
- Tests of singleton-with-localStorage use `vi.resetModules()` plus a dynamic re-import (`themeService.test.ts:36-47`). Tests of hooks that consume it mock `@/utils/themeService` entirely (`useTheme.test.tsx:23-35`).
- "browser-stored" preference: holds as a pattern, since `themeService` and `customAppearance/storage.ts` store in `localStorage` (keys `app-theme`, `app-appearance`). No existing key for a date format. Searched `src/constants/index.ts:58-69` and `src/utils/themeService.ts`.
- "add to Profile Settings": the page is `ProfilePage.tsx:28`, which lists four cards in a flat column. No existing date or time setting there.
- "apply it across the UI": `DatePicker` is one of two paths. The other is display formatting through `src/utils/helpers.ts` (`parseDate:43`, `formatDate:51`, `formatDateTime:76`, `formatScheduleDate:68`, `DEFAULT_DATE_FORMAT:31`) and `TableCell.tsx:63` `DateContent`, which calls `date.toLocaleString()` and `date.toLocaleString({hour,minute,second})`. Those paths were identified but not covered by this top-up.
- `DatePicker` props or defaults (`dateFormat`, `hourFormat`, `showTime`): `AnalyticsFilters.tsx:262,275`; `ActivityEventsPage.tsx:339,342`; `SchedulerRunHistoryPage.tsx:266`; `a2ui/renderers.tsx:402`. Existing test around the filter: `src/pages/analytics/components/__tests__/AnalyticsFilters.test.tsx`.
- `themeService` module-level singleton and `ThemeCallback` signature: `useTheme.ts:26`, `useCustomAppearance.ts:31`, `main.tsx:38`, `keycloakify.tsx:31`; `themeService.test.ts`, `useTheme.test.tsx` (which mocks the module with a fixed method list, so a new method the hook calls would be undefined in that mock).
- `localStorage` keys `app-theme` / `app-appearance`: read only by `themeService.ts:58,229` and `customAppearance/storage.ts:62,83`.
