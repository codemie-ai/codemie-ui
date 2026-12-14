# Technical Analysis — Disallow MP4 uploads to File datasources (frontend, `codemie-ui/`)

**Date**: 2026-10-09
**Scope**: `codemie-ui/` only. The backend has its own analysis in `codemie/`.
**Contract**: [contract.md](./contract.md) — the only coupling between the two sides.

---

## Problem

In Data Sources → File, the user can pick an `.mp4`, fill the form and save. The datasource is created
and the failure appears only after reindexing, in the Data Sources list.

### Root cause (frontend)

- `FileDropArea` (`src/components/form/FilesDropzone/components/FileDropArea.tsx`) renders
  `<input type="file" multiple>` with **no `accept`**, and its `addFiles` (`:40-72`) filters only by
  size (`MAX_FILE_SIZE_BYTES`) and count (`maxFiles`).
- The form schema validates size and count only (`fileSizeValidator`, `filesMaxCountError` in
  `src/pages/dataSources/components/DataSourceForm/hooks/useEditPopupForm.ts`).
- The info text under the dropzone (`SUPPORTED_FILE_FORMATS_MESSAGE_BASE`,
  `src/constants/common.ts:47`) lists supported formats but nothing enforces it.

The backend change (see contract) is the authoritative fix. The UI work gives immediate feedback and
keeps the form from being submitted with a disallowed file.

---

## Decision

Extension-based, mirroring the backend deny-list. No MIME checks (follow-up ticket); `File.type` is
**not** used.

- One constant: `DISALLOWED_FILE_EXTENSIONS = ['mp4']`, next to `MAX_FILES` / `MAX_FILE_SIZE_*` in
  `src/components/form/FilesDropzone/constants.ts` (already imported by `FileDropArea`).
- One small helper that returns the extension with the **contract C2 semantics**: text after the last
  `.`, lowercased, empty when there is no `.` or the only `.` is the first character
  (`.mp4` → no extension; `a.b.MP4` → `mp4`). A naive `name.split('.').pop()` is wrong for `.mp4`
  and for names with no dot.
- Extending later = add a string to the constant. If the UI list lags the backend, the backend still
  rejects with its 422 (contract C7).

---

## Change plan

### 1. Reject at selection — `FileDropArea.tsx` `addFiles`

Both the click-to-browse path (`handleInputChange`) and the drag-and-drop path (`onFilesDrop`) go
through `addFiles`, so one change covers both.

- Split incoming files into disallowed vs. the rest, before the size/count handling.
- For disallowed files: `toaster.error(...)` using the contract C6 wording; do not add them to the
  list. Same pattern as the existing oversize toast at `:45-53`.
- Continue with the remaining files through the existing size and count logic.

### 2. Block at submit — form schema, `useEditPopupForm.ts`

Add a type test on the `files` field in both `makeBaseValidationSchema` and `makeEditingSchema`
(alongside `fileSizeValidator` and `filesMaxCountError`; both schemas are used, see
`useEditPopupForm` `validationSchema`). Failure is a field error on `files`. It then renders through
the existing path: `IndexTypeFile` passes `errors.files` into `FilesDropzone`, which shows it via
`FileDropzoneErrors` when `showErrors` (after submit) or when files are selected.

This repeats the check from step 1, deliberately: it mirrors how size is already handled in both
places, and it guards any path that bypasses `addFiles`.

### 3. Copy — `src/constants/common.ts:47` — DROPPED (requirement adjustment)

> **Adjustment (2026-10-14):** this step was an analysis addition, not a requirement. `contract.md`
> never asks for new info text (C6 covers only the rejection message; C8 leaves UI copy private). It
> was implemented, then reverted by the ticket author (commit `a973e8722`).
> `SUPPORTED_FILE_FORMATS_MESSAGE_BASE` stays unchanged, and no test asserts the info text, as in the
> original suite. User feedback on the MP4 restriction comes from the selection toast (step 1), the
> submit-time field error (step 2) and the backend 422 (step 4).

Originally proposed: update `SUPPORTED_FILE_FORMATS_MESSAGE_BASE` to state that video files (MP4) are
not supported. It is consumed by `FilesDropzone` only (`FilesDropzone.tsx:105-107`).
`SUPPORTED_FILE_FORMATS_MESSAGE_CHAT` is for chat uploads and stays unchanged.

### 4. Backend 422 — verify, then adjust only if needed

The create and edit calls are `dataSourceStore.createKBIndexFiles` / `updateKBIndexFiles`
(`src/store/dataSources.ts`), called from `createOrUpdateFilesIndex`
(`.../hooks/useCreateIndex.ts:251-285`).

What was read:

- `handleIndexResponse` (`store/dataSources.ts:95-118`): on a thrown `Response` it returns
  `{ error: data.details || data.error?.details }`.
- The backend envelope is `{"error": {"message", "details": [{loc, msg, type}]}}` (contract C5), so
  `error` becomes the **array** of detail objects.
- `confirmIndex` (`useCreateIndex.ts:166`) closes the form only when `!response?.error`. An array is
  truthy, so the form stays open.

What was **not** read, and must be verified in the browser: who actually shows `details[0].msg` to the
user (`api.ts` global error handling and `handleMultipartError` in the store). Reproduce today's
"File too large" 422 on the same form:

- If the message is shown → nothing to do; the new 422 behaves identically (same envelope).
- If nothing is shown → fix the display for file-index 422s (extract `details[0].msg`), and keep that
  fix minimal; it benefits the existing size/count errors too.

This is the main uncertainty on the UI side.

---

## Edge cases

| Case | Expected |
|---|---|
| Select `clip.mp4` via the browse dialog | not added; toast with C6 wording |
| Drag-and-drop `clip.mp4` | same as above |
| `CLIP.MP4`, `a.b.mp4` | rejected |
| `.mp4` (no extension per C2) | accepted by the UI (backend agrees) |
| `clip.mp4.txt` | accepted |
| Mixed selection (`.mp4` + `.pdf`) | only the `.pdf` is added; toast names the `.mp4` |
| Several `.mp4` at once | one toast listing all names |
| `.mp4` over 100 MB | one rejection path only; do not show both oversize and type toasts for the same file (type check runs first) |
| Edit mode with an already-stored `.mp4` in `uploadedFiles` | blocked on save with the unsupported-type message until the stored file is removed (contract C3) |
| Browser reports an empty `File.type` | irrelevant — the check uses the name, not MIME |

---

## Tests (only when requested — repo rule in `AGENTS.md`)

Existing coverage to extend: `src/components/form/FilesDropzone/__tests__/FilesDropzone.test.tsx`
(also asserts the info text), `.../hooks/__tests__/useEditPopupForm.test.ts`, and
`src/pages/dataSources/__tests__/DataSourceCreatePage.integration.test.tsx`. Cases: the table above,
plus the info-text change. Per `AGENTS.md`, run `npm ci` before trusting any result.

---

## Risks and blast radius

- **Display of the backend 422** (step 4) — the only real unknown; verify first.
- ~~**Copy change** touches a string asserted in `FilesDropzone.test.tsx`.~~ Dropped with step 3; the
  existing suite never asserted the info text.
- **Drift** between this constant and the backend Enum: harmless for correctness (backend wins), but
  the user would see the backend message instead of the earlier toast.
- No store, route, type, or API change. Formatting hooks (prettier/eslint) run automatically on
  `src/` edits per `AGENTS.md`.

---

## Hand-off to complexity assessment

Frontend surface: `FileDropArea.tsx`, `FilesDropzone/constants.ts`, `useEditPopupForm.ts`,
`constants/common.ts`, and possibly `store/dataSources.ts` (step 4). No new dependency. Run the
assessor against this folder (`codemie-ui/docs/stories/2026-10-09-disallow-mp4-file-datasource/`).
