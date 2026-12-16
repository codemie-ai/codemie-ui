# EPMCDME-17329: Transform mapping values that are lists or objects

## Problem

In the Transform node config, `MappingRow.tsx` renders mapping values through a single-line text `Input` and writes back `e.target.value` (a string). A YAML constant such as `value: [{x: first},{x: second}]` shows as `[object Object],[object Object]`, and typing replaces the structure with a string. The same pattern affects Constant `value` (lines 252-270), Condition `then_value` / `else_value` (lines 201/215) and Extract `default` (line 163). Types already allow `any` (`configuration.ts:118-121`). The Yup `mappingValidationSchema` has keys for `value`, `then_value` and `else_value` (`transformFormSchemas.ts:41-64`) but none for `default`. Load, save and YAML dump pass structures through untouched, so the control's onChange is the only place a string is introduced (technical-analysis section 2).

Verified in code for this revision: `TransformForm` exposes only `getValues`, `validate`, `isDirty` and `reset` (`TransformForm.tsx:90-110`); the only reader of `getValues` is `TransformTab.saveData`, after `validate()` (`TransformTab.tsx:132-135`); `MappingBuilder` keys rows by index (`MappingBuilder.tsx:104`), so deleting a row reuses component state for the next row.

## Behavior

Applies to all four value fields: Constant value, Condition then_value, Condition else_value, Extract default.

0. One field component (for example `StructuredValueField`) is used by all four cases; `MappingRow` stays free of per-field state. One pure helper in `utils` (for example `isStructuredValue` plus a JSON parse that accepts only arrays and objects) decides both the mode and what a parse accepts. `output_schema` is not refactored; the "Invalid JSON format" wording is shared as a constant with `transformFormSchemas.ts` where cheap.
1. When the saved value is an array or object, the field renders as a multi-line box containing `JSON.stringify(value, null, 2)`. (AC1)
2. When the saved value is a scalar, empty or absent, the field is the existing single-line input, with unchanged behavior (typed text is stored as a string).
3. Opening, focusing and leaving the box without typing leaves the saved structure unchanged. (AC2)
4. Text in the box that parses as a JSON array or object is saved as the parsed value (types preserved), and the box text is left exactly as typed (it is not reformatted). (AC3)
5. Invalid input (bad JSON, or JSON that is a scalar such as `42` or `"a"`) is kept in form state as a draft marker holding the raw text (a small class, for example `InvalidJsonDraft`), never as a string. A Yup test on `value`, `then_value`, `else_value` and a new `default` key in `mappingValidationSchema` rejects a marker regardless of mapping type, with "Invalid JSON format" or, for scalar JSON, "Enter a JSON array or object; to use plain text or a number, change the mapping type or use the YAML editor". The Extract `default` error is read from `errors?.default`, the others from `errors?.<field>?.message`. Save then fails at `validate()` and the box keeps the typed text. This works for the same reason `output_schema` blocks Save: the raw text is in form state (`TransformForm.tsx:81`, `transformFormSchemas.ts:87-99`).
6. Guard: `TransformForm.getValues` throws if any of the four fields holds a marker. After `validate()` this is unreachable; it makes any future reader that skips validation fail loudly instead of writing a class instance. No other reader exists today (see Problem).
7. Empty array `[]` is a valid structured value and is kept; `cleanObject` (`helpers.ts:254`) drops `[]` but already keeps `{}`, so one option on `handleFieldChange` (for example `preserveEmpty`) is needed for `[]` only. Clearing the box entirely (empty text) removes the value, as clearing the single-line input does today.
8. Issue-ref navigation keeps working: the control is bound through `getIssueField` with a textarea ref type, as in the template case (line 231). `valueIssue.onChange()` is called before the change is applied. Fields stay registered under `/^config\.mappings\./`.
9. Mode is decided from the saved value at mount. The field keeps its own text; it re-derives text and mode from `mapping.value` only when the value no longer matches the text, judged by deep equality, not reference (react-hook-form returns copies, so references always differ): the text matches when it parses to a value deep-equal to `mapping.value`, or when `mapping.value` is a marker holding the same raw text. This covers deleting a row (index keys), a YAML-driven re-initialisation and a mapping-type change, and it never rewrites text the user is typing.
10. YAML-editor note on the single-line input. When one of the four fields renders as the single-line input (scalar mode, Behavior 2) and its displayed text, after trimming leading whitespace, starts with `[` or `{`, the field shows an inline note under the input: "Text typed here is saved as a string. To enter a list or object, use the YAML editor." The note is display-only: the text is inspected only to decide whether to show it, and storage, validation, typing semantics and the multi-line JSON box are unchanged. It is not shown in the multi-line JSON box, nor for empty or plain text such as `high` or `42`. Mechanism: the string is passed through `Input`'s existing `warning` prop (non-blocking amber message, ignored while `error` is set, announced through the field's aria-describedby) in the single-line branch of `StructuredValueField`, which already accepts a `warning` prop from its caller (`MappingRow` passes the issue system's field warning for these fields). Priority rule: a warning passed by the caller wins; the note shows only when the caller passed none. An `error` suppresses it, as `Input` does for any warning. One extra line under the field while the note is visible is accepted. A hint tooltip is not used: the fields all have labels, so the icon would pop in and out beside the label while typing and is hover-only.

## Acceptance criteria

Numbering is this spec's. Mapping to the ticket: spec AC1 = ticket AC1, spec AC2 = ticket AC2, spec AC3 = ticket AC3. Ticket AC4 (clear guidance to use the YAML editor, without overwriting the structured value) is delivered in two parts: the no-overwrite half by spec AC4, and the guidance half, for creating a new list or object in a single-line field, by spec AC9 (the inline note). The read-only mode (alternative A) is still not built, because structured editing is supported (option B, user decision).

- AC1: the example array shows both objects' fields and values as formatted JSON in Constant Value, then_value, else_value and default.
- AC2: open, focus and blur without typing leaves the saved array of objects deep-equal in the config and in the saved YAML.
- AC3: editing the JSON to another valid array/object and saving keeps structured types (not strings), and typing valid JSON does not reformat the text under the cursor.
- AC4: after typing invalid or scalar JSON in any of the four fields, the error is shown, Save fails validation and saves nothing, the box still shows the typed text, and the previously saved structure is not replaced by a string or a marker. Switching to the YAML tab does not read form values and so cannot write a marker.
- AC5: scalar and plain-text constants render and save exactly as before.
- AC6: `[]` entered in the box persists; clearing the box removes the value.
- AC7: issue-field navigation and error display work on the new control.
- AC8: if the value shown by a row changes from outside the box (a row above is deleted, or the form is re-initialised), the box shows the new value, not the old text.
- AC9: in each of the four fields, while the single-line input's text starts with `[` or `{` (after leading whitespace), the inline note "Text typed here is saved as a string. To enter a list or object, use the YAML editor." is shown under the field, unless the caller passed its own warning (which wins) or the field has an error (which suppresses it); it is not shown for empty text, `high` or `42`, and not in the multi-line JSON box. Typing `{"x": 42}` is still saved as that string, unchanged from before.

## Non-goals

- Read-only mode with YAML-editor guidance (alternative A, ticket AC4 in its read-only form).
- Turning every constant into a multi-line box (alternative C).
- A YAML or form-mode toggle like `ToolForm`; entering a list from scratch in a scalar field (still done in the YAML editor, now with the Behavior 10 note), or turning a structured constant into plain text or a number through this control, is done by changing the mapping type or in the YAML editor. A toggle is a separate ticket.
- Changing how scalars are typed (typing `42` still stores the string `"42"`).
- Backend, store, serializer or deserializer changes.
- Adding `type` normalization or any other `withDefaultMappingType` behavior.
- Refactoring `output_schema` validation.
- Writing tests unless requested (AGENTS.md); existing `MappingRow.test.tsx` mocks Input/Textarea.

## Decisions

- Formatted JSON in a multi-line box shown only for array/object values over read-only guidance or a box for every constant. — user
- Scope is all four value fields (Constant value, then_value, else_value, default) over Constant Value only. — user
- An invalid draft is held in form state as a marker that a Yup test rejects, over keeping it only in the control or using a validate callback or `setError`.
- An invalid draft blocks Save with the error shown, over discarding the draft at Save.
- `getValues` throws on a marker over stripping it, because the previous value is not known there and the case is unreachable after validation.
- A new `default` key is added to the Yup schema over leaving `default` without validation, so the marker is rejected for all four fields.
- Re-sync compares by deep equality between the text and `mapping.value` over by-reference comparison or over keeping the text until unmount.
- One shared field component owns mode and displayed text over per-case state inside `MappingRow`.
- Mode is chosen from the saved value at mount over re-evaluating per keystroke, to avoid the control swapping under the cursor.
- Scalar JSON (`42`, `"a"`) is rejected in the box over being stored, to keep scalar-as-text semantics.
- `[]` is kept through a `preserveEmpty` option on `handleFieldChange` over being dropped by `cleanObject`.
- Note shown only when text starts with `[` or `{` over always visible, to avoid noise on ordinary constants. — user
- Inline note via the `warning` prop over a hint tooltip (the icon would pop in and out beside the label). — user
- A warning passed by the caller wins over the YAML-editor note, over the note replacing it.

## Assumptions and risks

- Assumed from code reading, not by running the UI: AC2 holds today when the user types nothing; react-hook-form returns copies of object values.
- To verify during implementation: Yup `mixed().required` accepts `[]`; the Yup resolver keeps the marker class instance; whether a YAML apply remounts the form or only re-renders it (react-hook-form reads `defaultValues` at mount, so the form itself is not re-synced from props today; Behavior 9 is correct either way).
- `valueIssue.ref` is typed for `HTMLInputElement`; the multi-line case needs the textarea ref type.
- Files touched: the new field component, a utils helper, `MappingRow.tsx`, `transformFormSchemas.ts`, `TransformForm.tsx` (guard).
- Not verified in the running UI: how the amber note looks, and the one-line layout shift when it appears and disappears while typing. Confirm in browser verification, including that the note text is announced (it uses `Input`'s aria-describedby path).
