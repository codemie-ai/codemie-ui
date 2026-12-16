# EPMCDME-17329 Structured mapping values Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Transform mapping fields (Constant `value`, `then_value`, `else_value`, Extract `default`) show and edit array/object values as JSON instead of `[object Object]`.

**Architecture:** One shared `StructuredValueField` picks a multi-line JSON box (saved value is array/object) or the existing single-line `Input` (otherwise) at mount. Invalid text is held in form state as an `InvalidJsonDraft` marker that a Yup test rejects, so Save fails at `validate()`.

**Tech Stack:** React, TypeScript, react-hook-form, Yup, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-04-epmcdme-17329/spec.md`

Commit per task using the repository's existing convention (ticket EPMCDME-17329 in the message). Follow the Apache licence header on new files. Run gates one at a time (AGENTS.md); whole-suite gates and browser checks belong to later stages, not to these tasks.

## Global Constraints

- Error text: "Invalid JSON format" (syntax); scalar JSON: "Enter a JSON array or object; to use plain text or a number, change the mapping type or use the YAML editor".
- Scalars keep text semantics (typing `42` stores `"42"`). No backend, serializer, deserializer, `withDefaultMappingType` or `output_schema` changes. No read-only mode, no mode toggle.
- Mode is chosen from the saved value at mount, never per keystroke.

## Review Focus

- Invalid JSON typed, then Save: blocked, box keeps text, saved structure untouched (Task 2, 3).
- Scalar JSON `42` / `"a"` in the box is rejected (Task 1, 2).
- `[]` persists, `{}` persists, empty text clears (Task 3, 4).
- Row above deleted (index keys): box shows the new row's value (Task 3).
- Typing valid JSON does not reformat text under the cursor (Task 3).

### Task 1: Structured-value helper

**Files:**
- Create: `src/utils/workflowEditor/structuredValue.ts`
- Test: `src/utils/workflowEditor/__tests__/structuredValue.test.ts`

**Interfaces:**
- Produces: `class InvalidJsonDraft { constructor(readonly raw: string, readonly scalar = false) }`; `isStructuredValue(v: unknown): v is unknown[] | Record<string, unknown>` (arrays and plain objects, not null, not a marker); `parseStructuredJson(text: string): unknown[] | Record<string, unknown> | InvalidJsonDraft`; `textMatchesValue(text: string, value: unknown): boolean`; `INVALID_JSON_MESSAGE`, `SCALAR_JSON_MESSAGE` constants.

- [ ] **Step 1: Failing test** (`it` names): `isStructuredValue` true for `[{x:'first'}]`, `{}`, `[]`; false for `'a'`, `42`, `null`, `undefined`, marker. `parseStructuredJson('[{"x":"first"}]')` deep-equals the array; `'{bad'` returns marker with `raw` and `scalar === false`; `'42'` and `'"a"'` return marker with `scalar === true`. `textMatchesValue` true when text parses deep-equal to value, or value is a marker with the same `raw`; false otherwise.
- [ ] **Step 2:** Run `npx vitest run src/utils/workflowEditor/__tests__/structuredValue.test.ts`; expect FAIL (module missing).
- [ ] **Step 3:** Implement per Interfaces; use lodash `isEqual` if already a dependency, else the repo's existing deep-equal helper (check `src/utils/helpers.ts` first).
- [ ] **Step 4:** Re-run; expect PASS.

**Test-first: yes — `parseStructuredJson('42')` returns a scalar-flagged marker; fails until the helper exists.**

### Task 2: Yup rule and getValues guard

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/components/transformFormSchemas.ts:41-64` (add a marker-rejecting test to `value`, `then_value`, `else_value`; add new `default` key with only that test), `src/pages/workflows/editor/configPanels/components/TransformForm.tsx:90-110` (`getValues` throws if any of the four fields on any mapping is an `InvalidJsonDraft`).
- Test: existing schema/form test dirs next to these files (`__tests__/transformFormSchemas.test.ts`, `__tests__/TransformForm.test.tsx`).

**Interfaces:**
- Consumes: `InvalidJsonDraft`, `INVALID_JSON_MESSAGE`, `SCALAR_JSON_MESSAGE` (Task 1).

- [ ] **Step 1: Failing tests:** schema rejects a marker for each of the four fields regardless of mapping `type`, with the matching message by `scalar` flag; schema accepts `value: []`, `value: {}` and `[{x:'first'}]`; `default` absent still valid. `getValues` throws when a mapping holds a marker.
- [ ] **Step 2:** Run both files; expect FAIL.
- [ ] **Step 3:** Implement. Reuse the "Invalid JSON format" constant with the `output_schema` test only where trivial; do not refactor `output_schema`.
- [ ] **Step 4: Verification of open risks (assert as tests, not by eye):**
  - Yup `mixed().required` accepts `[]` and `{}` (if it rejects `[]`, add `.test` for presence instead of `required` and note in digest).
  - Through the real react-hook-form + Yup resolver, a marker set via `setValue` reaches the schema as an `InvalidJsonDraft` instance (`instanceof` holds), so the error surfaces on `validate()`.
  - react-hook-form `getValues` returns a deep-equal copy of an untouched array-of-objects mapping value (AC2 basis).
- [ ] **Step 5:** Re-run both files; expect PASS.

**Test-first: yes — schema test rejecting a marker in `default` fails because the key does not exist.**

### Task 3: StructuredValueField component

**Files:**
- Create: `src/pages/workflows/editor/configPanels/components/StructuredValueField.tsx`
- Test: `src/pages/workflows/editor/configPanels/components/__tests__/StructuredValueField.test.tsx` (do not mock `Input` or `Textarea` here)

**Interfaces:**
- Consumes: Task 1 helpers; real `Input` and `Textarea` from `src/components/form`.
- Produces: `StructuredValueField(props: { value: unknown; onCommit: (next: unknown) => void; placeholder?: string; error?: string; required?: boolean; inputRef?: Ref<HTMLTextAreaElement>; onBeforeChange?: () => void })`. `onCommit` receives: parsed array/object, `InvalidJsonDraft`, `undefined` for cleared text, or (scalar mode) the raw string.

- [ ] **Step 1: Failing tests:**
  - Array value renders a textarea containing `JSON.stringify(value, null, 2)` (AC1); scalar, empty, absent render the single-line input; scalar typing calls `onCommit('abc')`.
  - Focus and blur without typing calls `onCommit` zero times (AC2).
  - Typing `[{"x":"a"}]` commits the parsed array and textarea text stays exactly as typed (no reformat); typing `{bad` commits a marker and keeps the text; `42` commits scalar marker; empty text commits `undefined`.
  - Re-sync: rerender with a new deep-different `value` replaces the text (AC8); rerender with a fresh deep-equal copy, or a marker with the same `raw`, keeps the user's text.
  - `onBeforeChange` is called before `onCommit`.
- [ ] **Step 2:** Run the file; expect FAIL.
- [ ] **Step 3:** Implement. Mode kept in `useState` initialised from `isStructuredValue(value)`; text in state; an effect re-derives text and mode only when `!textMatchesValue(text, value)`. Show `error` on the control.
- [ ] **Step 4: Verification of open risks:** type the textarea `inputRef` as the same `TextareaRef` used for the template case (`MappingRow.tsx:231`) and confirm `tsc` accepts it (`npx tsc --noEmit`, report the result alone). Confirm the re-sync test covers the index-key row deletion case above.
- [ ] **Step 5:** Re-run; expect PASS.

**Test-first: yes — array value rendering as formatted JSON fails until the component exists.**

### Task 4: Wire MappingRow and preserveEmpty

**Files:**
- Modify: `src/pages/workflows/editor/configPanels/components/MappingRow.tsx` (`handleFieldChange` at 120-131 gains an optional `preserveEmpty` argument; replace the `Input` in the Extract `default` case (~163), Condition `then_value`/`else_value` (~201/215), Constant `value` (252-270) with `StructuredValueField`), `src/utils/helpers.ts:254` only if `cleanObject` needs the option (prefer handling `[]` in `handleFieldChange` and leave `cleanObject` untouched).
- Test: `configPanels/components/__tests__/MappingRow.test.tsx` (existing file mocks `Input`/`Select`/`Textarea`; add unmocked cases for the new field or mock `StructuredValueField` minimally).

**Interfaces:**
- Consumes: `StructuredValueField` (Task 3), `getIssueField<TextareaRef>` as in the template case.

- [ ] **Step 1: Failing tests:** for each of the four fields, a structured value renders the JSON box (AC1); committing `[]` leaves `[]` in the mapping passed to `onChange` while other empty fields are still cleaned (AC6); committing `undefined` removes the key; committing `{}` is kept; a marker is stored in the mapping; field errors read `errors?.default` for `default` and `errors?.<field>?.message` for the rest, shown on the control (AC7); `valueIssue.onChange` is called before the change applies, and `valueIssue.ref` attaches to the textarea; scalar constant still stores the typed string (AC5).
- [ ] **Step 2:** Run the file; expect FAIL.
- [ ] **Step 3:** Implement; a type change still resets to `{output_field, type}` (line 125, unchanged).
- [ ] **Step 4: Verification of open risks:** add one test with a real `useForm` + resolver harness (reuse `TransformForm`): load a mapping `value: [{x:'first'},{x:'second'}]`, open and blur the field, call `getValues` after `validate()`, assert deep-equal to the original (AC2). Check whether a YAML apply remounts `TransformForm` or only re-renders it (read `ConfigPanel.tsx:473` area and `TransformTab.tsx`) and record the finding in the commit body; Task 3's re-sync test already covers both outcomes, so no further code is required unless a stale display is reproduced.
- [ ] **Step 5:** Run `MappingRow.test.tsx`, then `TransformForm` tests, one at a time; expect PASS.

**Test-first: yes — a Constant mapping with an array-of-objects value must render JSON text, not `[object Object]`; fails today.**

## Amendment (post-approval): Behavior 10 / AC9

> Task 5 is a post-approval amendment from a user-directed spec change (inline note via `Input`'s `warning` prop, not a hint tooltip). Tasks 1-4 are implemented and committed (6dcda82db, f3e7244e1, f084e1b19, d731ff01f) and are not edited or renumbered. No whole-suite, browser or review task is added here; later stages own them.

### Task 5: Inline YAML-editor note on single-line value fields

**Files:**
- Modify: `src/utils/workflowEditor/structuredValue.ts` (add the predicate and constant), `src/pages/workflows/editor/configPanels/components/StructuredValueField.tsx` (single-line branch only). No `Input` edits.
- Test: `src/utils/workflowEditor/__tests__/structuredValue.test.ts`, `configPanels/components/__tests__/StructuredValueField.test.tsx`.

**Interfaces:**
- Consumes: the `StructuredValueField` single-line `Input` branch, its text state, and its existing `warning` prop (callerWarning, fed by `MappingRow` from the issue system's `fieldWarning`).
- Produces: `looksLikeStructuredText(text: string): boolean` (true when `text.trimStart()` starts with `[` or `{`); constant `STRUCTURED_TEXT_NOTE = 'Text typed here is saved as a string. To enter a list or object, use the YAML editor.'`.

- [ ] **Step 1: Failing tests.** Helper: true for `[1]`, `{"x": 42}`, `  [`, `\n{`; false for `''`, `high`, `42`, `a[`. Component (real `Input`, scalar value): the note text is rendered for text `[1]` and `{"x": 42}`, also with leading whitespace; not rendered for `''`, `high`, `42`; a caller-supplied `warning` is shown instead of the note (caller wins); the note is not rendered in the multi-line JSON box (structured value, text starting with `[`); typing `{"x": 42}` into an empty field shows the note and `onCommit` still receives the string `'{"x": 42}'`.
- [ ] **Step 2:** Run both files; expect FAIL.
- [ ] **Step 3:** Implement. In the single-line `Input` only, pass `warning={callerWarning ?? (looksLikeStructuredText(text) ? STRUCTURED_TEXT_NOTE : undefined)}`. Do not touch the textarea branch, the commit path or mode selection (mode stays decided at mount). An `error` suppresses the warning inside `Input`; do not re-implement that.
- [ ] **Step 4: Verification of how the note renders.** In the component test, assert the real `Input` renders the warning text with the amber warning class and links it to the control through `aria-describedby` (the FieldAnnouncer element). Read `src/components/form/Input/Input.tsx` for the warning branch if the assertion fails. If it does not render this way, report the gap in the commit body; do not edit `Input`.
- [ ] **Step 5:** Re-run both files, then `npx tsc --noEmit`, one at a time; expect PASS.

**Test-first: yes — a scalar field whose text is `[1]` must render the YAML-editor note, and one whose text is `high` must not; fails until the predicate and warning wiring exist.**
