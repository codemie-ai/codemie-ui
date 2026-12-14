# Disallow MP4 in File datasources (frontend) Implementation Plan

**Goal:** Reject `.mp4` at selection and at submit, update the info copy, and make the backend 422 visible.
**Contract:** `contract.md` C1-C8 is authoritative. Extension per C2; message per C6.
Commit per task using the repository's existing convention. Run `npm ci` before trusting any test result. Formatting hooks run automatically.

## Acceptance criteria

- Selecting or dropping `clip.mp4`, `CLIP.MP4` or `a.b.mp4` does not add it and shows one error toast with the C6 wording.
- `.mp4` (no extension per C2) and `clip.mp4.txt` are accepted.
- In a mixed selection only the non-mp4 files are added; several mp4 files give one toast naming all of them.
- An oversized mp4 gets only the type toast, never the size toast too.
- Create and edit form validation fails on `files` when a newly selected file is mp4; the edit form also fails on a stored mp4 in `uploadedFiles` until the user removes it.
- ~~The dropzone info text says video files (MP4) are not supported.~~ Withdrawn: not in the contract (see Task 3).
- A backend 422 (`error.details[0].msg`) on file create/update is shown to the user and keeps the form open.

## Step 4 finding (code read, no browser)

`api.ts:180-195` `fetchMultipart` rejects with `HttpError` and never calls `handleError`. `handleMultipartError.ts:36-42` then reads only `data.detail` (FastAPI shape), but the contract C5 envelope is `error.details[]`. So nothing is toasted and `{ error: undefined }` is returned, which `confirmIndex` (`useCreateIndex.ts:166`) treats as success and closes the form. The display needs a fix (Task 4). `err.parsedError` is already populated by `fetchMultipart`.

## Task 1 — Extension helper, constant, selection rejection

**Files:** `src/components/form/FilesDropzone/constants.ts`, `.../components/FileDropArea.tsx:40-72`, `.../__tests__/FilesDropzone.test.tsx`

- [ ] Test-first: yes — FilesDropzone test: dropping `clip.mp4` leaves `onChange` uncalled and calls `toaster.error` with the C6 text; add cases for `CLIP.MP4`, `a.b.mp4`, `.mp4` accepted, `clip.mp4.txt` accepted, mixed mp4+pdf adds only the pdf, two mp4 give one toast naming both, oversized mp4 gets only the type toast.
- [ ] In `constants.ts` add `DISALLOWED_FILE_EXTENSIONS = ['mp4']` and an exported `getFileExtension(name)` (text after last `.`, lowercased; `''` when no `.` or the only `.` is at index 0), plus a `unsupportedFileTypeMessage(files)` builder for the C6 string (names in upload order, distinct `.ext` sorted ascending). Both the form schema and `addFiles` will use these.
- [ ] In `addFiles`, split off disallowed files first and toast once via `toaster.error(unsupportedFileTypeMessage(...))`. Run the existing size and count logic only on the remainder.

## Task 2 — Submit-time validation

**Files:** `.../DataSourceForm/hooks/useEditPopupForm.ts:156-164` and `:267-272`, `.../hooks/__tests__/useEditPopupForm.validation.test.ts`

- [ ] Test-first: yes — validation test: a `files` array with `clip.mp4` fails `makeBaseValidationSchema(...)` and `makeEditingSchema(...)` with a C6 message on `files`; `.pdf` and `clip.mp4.txt` pass; an edit with `uploadedFiles: ['old.mp4']` and no new files passes.
- [ ] Add `.test('file-type', ...)` next to each `file-size` test, using `getFileExtension` and `DISALLOWED_FILE_EXTENSIONS` (message from `unsupportedFileTypeMessage`, via `this.createError` for the file name). Do not touch `uploadedFiles`.

## Task 3 — Info copy (DROPPED 2026-10-14)

> Not a contract requirement. The sentence and its test were reverted by the ticket author (commit `a973e8722`). `SUPPORTED_FILE_FORMATS_MESSAGE_BASE` and `FilesDropzone.test.tsx` keep their original info-text behaviour. Acceptance criterion on the info text is withdrawn.

## Task 4 — Show the backend 422

**Files:** `src/utils/handleMultipartError.ts:31-43`, new `src/utils/__tests__/handleMultipartError.test.ts`, `src/pages/dataSources/__tests__/DataSourceCreatePage.integration.test.tsx`

- [ ] Test-first: yes — unit test: an `HttpError` whose `parsedError.details` is `[{ msg: 'Unsupported file type: ...' }]` and whose body has no `detail` calls `toaster.error` with that msg and returns `{ error: <msg> }`. The existing `data.detail` path stays unchanged.
- [ ] When `data.detail` is absent, derive the message from `err.parsedError`: `details[0].msg` if `details` is an array, else `details` if a string, else `message`. Toast it and return it as `error` (a truthy value keeps the form open). Keep the change inside this function.
- [ ] Integration test (create page): mock `api.postMultipart` to reject with such an `HttpError`. Assert the toast is shown and the form is not closed. Also assert a client-side mp4 selection shows the toast and adds no file chip.

## Negative-constraint pass

- No MIME / `File.type` use (analysis Decision): Tasks 1-2 are name-based only.
- Stored `uploadedFiles` not re-checked (C3): Task 2 test covers it.
- No partial double toast for oversized mp4: Task 1 runs the type check first.
- Chat copy unchanged: Task 3.
- No browser verification, no `git commit` text, no whole-suite gate task (the flow owns those).
- negative-constraints: honored as listed above; no task violates any.
