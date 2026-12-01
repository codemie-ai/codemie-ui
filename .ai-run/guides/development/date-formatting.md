# Date Formatting

> Showing a date or time in CodeMie UI, and adding a date picker

---

## Rule

Every date or time shown to the user follows the preference set on the Profile page ("Date & Time"
card, the only setter). Format it through `src/utils/helpers.ts`, never with a raw browser or Luxon API.

| Need | Use |
|------|-----|
| Anything not covered below (custom part, zone, label, placeholder) | `formatWithPreference(value, { part, zone, label, placeholder })` |
| A date | `formatDate(iso)` |
| A date and time | `formatDateTime(iso, 'default' \| 'day' \| 'relative' \| 'file')` |
| A schedule or cron next-run time | `formatScheduleDate(iso)` |
| A literal Luxon pattern that must not follow the preference | `formatDateWithPattern(iso, luxonPattern)` |

`formatDateWithPattern` is used only for Activity Events and the alias suffix. Do not reach for it to
avoid the preference.

---

## Pickers

A date picker reads the preference with `useDateFormat()` (`src/hooks/useDateFormat.ts`) so the input
mask and the displayed value match the rest of the UI. The preference lives in
`src/utils/dateFormatPreference.ts`; the selectable formats in `src/constants/dateFormats.ts`.

---

## Guard

`src/utils/__tests__/dateFormatGuard.test.ts` reads every non-test `src/**/*.{ts,tsx}` file and fails
on `toLocaleDateString`, `toLocaleTimeString`, `DateTimeFormat` (as in `Intl.DateTimeFormat`),
`.toFormat(`, `timeZoneName` or the Luxon presets `DateTime.DATE_*`, `DateTime.DATETIME_*` and
`DateTime.TIME_*` outside this allow-list:

| File | Why |
|------|-----|
| `src/utils/helpers.ts` | The formatting core |
| `src/constants/dateFormats.ts` | The format catalogue |
| `src/utils/timezone.ts` | Zone resolution and listing |
| `BarChartWidget.tsx`, `StackedBarChartWidget.tsx` | Chart axis labels |

If the guard fails, route the call through the core. Add to the allow-list only for a legitimate new
home of formatting primitives, with a one-line reason in the test.

The guard does not match `toLocaleString`. A `Date` or Luxon `toLocaleString(locale, options)` call
cannot be told apart from `Number#toLocaleString`, which the codebase uses widely for counts and
currency, so any pattern for it would flag number formatting. Review for it by hand: format dates
through the core, never with `toLocaleString`.

---

## Unchanged by design

These do not follow the preference:

- Relative times ("5 minutes ago")
- The `file` style of `formatDateTime` (filesystem-safe names)
- Durations
- Chart labels
- The a2ui protocol date value
- The native `<input type="time">`
- Activity Events (literal pattern via `formatDateWithPattern`)
