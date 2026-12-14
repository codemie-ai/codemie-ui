# Contract — Disallow MP4 uploads to File datasources

**Date**: 2026-10-09
**Version**: 1
**Parties**: `codemie/` (backend) and `codemie-ui/` (frontend)
**Identical copy**: `codemie-ui/docs/stories/2026-10-09-disallow-mp4-file-datasource/contract.md` — change both together.

Each side can be implemented and shipped independently against this document. Anything not stated
here is a private decision of that side.

---

## Summary

File datasources must reject files whose **extension** is in a disallowed list, before the
datasource is saved. v1 list: `mp4`. The list is extension-based; MIME-type validation is an explicit
follow-up and is **not** part of this contract.

The backend is authoritative. The UI gives earlier feedback using a mirrored constant; if the two
lists drift, the backend still rejects and the UI shows its error.

---

## C1 — Disallowed extension list

| Item | Definition |
|---|---|
| v1 members | `mp4` |
| Format | lowercase, no leading dot |
| Backend source of truth | an `Enum` of disallowed extensions, parallel to the existing `IndexKnowledgeBaseFileTypes` |
| UI mirror | a constant list of the same strings |
| Extending | add one member on the backend (authoritative); add the same string to the UI mirror. UI lag degrades gracefully (see C7). |

## C2 — Extension extraction (both sides must agree)

The extension of an uploaded file name is:

- the text after the **last** `.` in the file name,
- lowercased,
- empty when there is no `.`, or when the only `.` is the first character of the name
  (`.mp4` has **no** extension; `clip.MP4` → `mp4`; `a.b.mp4` → `mp4`).

This is exactly Python's `os.path.splitext(name)[1].lower().lstrip(".")`, which the backend already
exposes as `get_file_extension`. The UI must reproduce these semantics.

## C3 — Endpoints and scope

| Endpoint | Field |
|---|---|
| `POST /v1/index/knowledge_base/file` (create) | multipart `files` |
| `PUT /v1/index/knowledge_base/file` (edit) | multipart `files` (new files only) |

The backend checks only **newly uploaded** `files`. The edit form also checks the file names already
stored on the datasource (`uploaded_files`, client-side, same extension rule): a datasource that holds a
disallowed file cannot be saved until the user removes it.

Out of scope for v1: files extracted from inside a ZIP archive (see Open questions).

## C4 — Rejection behaviour (backend)

- HTTP **422** for the whole request. No datasource is created or updated, and no file is stored.
- If any file in the request is disallowed, the request is rejected — no partial acceptance.
- One error entry names **every** offending file in the request.

## C5 — Error envelope

Same envelope as the existing "File too large" / "Too many files" errors (verified against
`codemie-sdk/test-harness/.../utils/base_utils.py:assert_response`):

```json
{
  "error": {
    "message": "<generic validation message, unchanged>",
    "details": [
      { "loc": ["files"], "msg": "<C6 message>", "type": "value_error" }
    ]
  }
}
```

`details[0].msg` carries the message the user should see. The UI displays it and never parses it.

## C6 — Message template

```
Unsupported file type: <name1>, <name2>. Files with extension <.ext1>, <.ext2> cannot be indexed. Remove them and try again.
```

- `<nameN>`: original file names, in upload order, comma + space separated.
- `<.extN>`: the distinct offending extensions, with a leading dot, sorted ascending.
- Example: `Unsupported file type: demo.mp4, intro.MP4. Files with extension .mp4 cannot be indexed. Remove them and try again.`

The UI uses the same wording for its own client-side rejection so the two read consistently. The
exact string is not machine-parsed by either side.

## C7 — Independence and ship order

| Shipped | Result |
|---|---|
| Backend only | Save fails with a 422 and the C6 message. API and SDK callers are protected. |
| UI only | The user is stopped at file selection and at form validation. API and SDK callers can still upload `.mp4`. |
| Both | UI stops it early; backend is the safety net. |

Recommended order: backend first, because it closes the gap for every caller.

## C8 — Out of contract (private decisions)

Backend: where the helper lives, validator ordering, test layout.
UI: toast vs inline error, constant location, form-schema implementation.

---

## Open questions

1. **ZIP contents.** An `.mp4` inside an uploaded ZIP is extracted in
   `FileDatasourceService._write_extracted_file` and is not covered by request-level validation.
   Recommendation: leave out of v1 (the ticket describes direct upload) and raise as a follow-up; it
   is cheap now that the check is extension-based.
2. **MIME-type validation** is deliberately deferred to a follow-up ticket. The extension Enum is the
   extension point; the contract's rejection behaviour (C4–C6) is expected to stay the same when a
   MIME check is added.
