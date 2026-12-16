# Technical Research

**Task**: workflow transform-node constant-value yaml
**Generated**: 2026-12-04
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17329: Transform node: Constant Value displays an array of objects as [object Object],[object Object]. Type: Bug. Epic EPMCDME-13288.
Description: The Transform node's Constant Value control does not correctly display structured arrays of objects. The YAML supports the structured value, but the control treats it as text. Users cannot inspect or edit the object fields through this control.
Steps: Transform node; YAML `mappings: [{output_field: items, type: constant, value: [{x: first},{x: second}]}]`; apply YAML; open Transform node config; expand the items mapping; inspect Constant Value.
Expected: the editor displays the complete structured value, e.g. [{"x":"first"},{"x":"second"}]. Editing and saving preserve the array and object types. If the control cannot edit structured values, it directs the user to the YAML editor without changing the value.
Actual: shows "[object Object],[object Object]".
Affected: MappingRow.tsx line 258. Reported cause: mapping.value passed directly to a text input; the change handler assigns e.target.value (a string).
AC: 1. Example array displayed with both objects' fields and values. 2. Open and save without edits preserves original array/object types. 3. If structured editing is supported, edit+save preserve types. 4. If unsupported, clear guidance to use YAML editor and the structured value is not overwritten with a string.

---

## 2. Codebase Findings

### Existing Implementations
Purpose: show and edit a Transform constant mapping value.
- `src/pages/workflows/editor/configPanels/components/MappingRow.tsx:252-270` (CONSTANT case): `<Input value={mapping.value ?? ''} onChange={e => handleFieldChange('value', e.target.value)} placeholder="e.g., high, active, 42" required>`. `Input` types `value` as `string|number|readonly string[]|null` (`src/components/form/Input/Input.tsx`), so an object array reaches the DOM as `String(array)`. The change handler always writes a string. Opening alone does not call onChange, so no write happens until the user types.
- `MappingRow.tsx:120-131` `handleFieldChange`: `cleanObject({...mapping,[field]:value})` (`src/utils/helpers.ts:254`) drops null, undefined, `''` and empty arrays, so clearing the field removes `value`. Type change resets the mapping to `{output_field,type}` (line 125).
- Sibling controls with the same pattern (text Input over `any`-typed values): `default` (extract, line 163), `then_value`/`else_value` (condition, lines 201/215). `TransformMapping` has `value?: any`, `then_value?: any`, `else_value?: any` (`src/types/workflowEditor/configuration.ts:118-121`). The same [object Object] defect would apply to those with structured values. The ticket names only Constant Value.
- Plain-text multi-line precedent in the same file: `Textarea` (template, script); `Textarea` takes `value?: string` only.
- Precedent for "structured data is edited as YAML/JSON": `ToolForm.tsx` has a `TOOL_ARGS_MODE.FORM|YAML` toggle (~line 300-340). `TransformForm.tsx:82` edits `output_schema` as `JSON.stringify(...,null,2)` in a Textarea, `JSON.parse` on getValues (line ~97), validated by a Yup `is-valid-json` test (`transformFormSchemas.ts`).

Round trip (YAML -> form state -> YAML):
- YAML to config: `src/utils/workflowEditor/serialization/deserializer/deserializer.ts`; transform detected via `isTransformActor` (line 69). Mapping values stay in `custom_nodes[].config.mappings` as parsed (js-yaml) objects. Nothing stringifies them.
- Form load: `TransformForm.tsx:79` `defaultValues.mappings = transformConfig.mappings.map(withDefaultMappingType)`. This is a shallow copy and does not coerce values. A mapping with no `type` gets `type: extract`, so a saved file gains `type` (pre-existing, unrelated to values).
- Form save: `TransformTab.tsx` `saveData` calls `transformFormRef.getValues()`, then `cleanObject(transformFormValues)`, then builds a `CustomNodeConfiguration` and calls `onConfigChange`. `getValues` spreads react-hook-form values with `output_schema` JSON-parsed. Untouched mapping values pass through as the same structured objects. Only the top-level `cleanObject` runs (it is not recursive). So with no edit, AC2 is already preserved once the control stops emitting strings; the only coercion on this path is the control's onChange.
- Config to YAML: `serializer.ts:137` `yaml.dump(...)` preserves structured values.
- Validation: `transformFormSchemas.ts` `value: Yup.mixed().required(...)` for constant. It accepts objects and arrays and is not a string coercion. `stateTypeCheckers`/`issueValidation.ts` show no value coercion (grep).
- Other coercion: only existing coercion is typing into any of these Inputs (numbers become strings, e.g. typing 42 stores "42"). This is pre-existing text-mode behaviour. The placeholder suggests 42.

### Decisions Already in the Code
- Mapping value fields are `any` in types and `mixed` in Yup: structured values are an accepted contract. The Input control was never made type-aware (none found recorded).
- Convention: visual form edits with `react-hook-form` + `Controller`, per-field issue binding via `getIssueField('config.mappings.${index}.value')` (`valueIssue.ref`/`onChange`), which must keep working for a replacement control. `valueIssue.ref` is an `HTMLInputElement` ref typed via `getFieldIssue` default; `Textarea` uses `getIssueField<TextareaRef>` (see template case, line 231).
- Fields registered for issue navigation: `/^config\.mappings\./` in `TransformForm.tsx`.

### Task Statements Checked Against the Code
- "mapping.value is passed directly to a text input" (MappingRow line 258): holds.
- "change handler assigns e.target.value (a string)": holds (line 261); it only runs on user input.
- "Open and save without edits preserves types" (AC2): current code path (load, getValues, cleanObject, serialize) does not stringify; it is preserved today unless the user types. Not confirmed by running the UI.
- "Opening the YAML then applying" is the entry point; the YAML tab is `TAB_DATA.YAML` in `ConfigPanel.tsx:473`. Not traced in depth.

### Consumers of Changed Contracts
- `MappingRow` props are `TransformMapping`, consumed by `MappingBuilder.tsx` (value array of mappings) and `TransformForm.tsx`. No other `MappingRow` consumer (grep). Existing test: `configPanels/components/__tests__/MappingRow.test.tsx`; it mocks Input, Select, Textarea (`vi.mock`), and covers only toggle accessibility, not constant value.
- If the control's value type changes, `TransformTab.saveData` and the serializer read `mapping.value` as `any`; no other reader found.

### Architecture and Layers Affected
UI component layer (MappingRow in workflow editor config panels), form layer (react-hook-form in TransformForm, Yup schema), shared form components (`components/form/Input`, `Textarea`). No backend or store changes evidenced.

### Integration Points
js-yaml (serializer, deserializer), react-hook-form, Yup, `WorkflowContext` issue-field binding.

### Patterns and Conventions
Controls call `valueIssue.onChange()` before `handleFieldChange`; error from `errors?.value?.message || valueIssue.fieldError`; Apache licence header on files.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`AGENTS.md` routes to `.ai-run/guides/` (components, patterns/form-patterns, testing). Not read in depth; no guide specific to Transform mappings found by name.

### Architectural Decisions
None found for constant-value typing.

### Derived Conventions
See Patterns above; the JSON-in-Textarea precedent is `output_schema`.

---

## 4. Testing Landscape

### Existing Coverage
`MappingRow.test.tsx` (toggle a11y only, Input/Select/Textarea mocked); `deserializer.test.ts` mentions mappings; `issueValidation.test.ts`; `serialization/__tests__/serializer.test.ts`, `headroomRoundTrip.test.ts`.

### Testing Framework and Patterns
Vitest + Testing Library; `WorkflowContext.Provider` with a stub context; `vi.mock` of form components.

### Coverage Gaps
No test for the Constant Value control, for structured values, or for TransformForm/TransformTab save of mappings. (Per AGENTS.md, tests only when explicitly requested.)

---

## 5. Configuration and Environment

### Environment Variables
None relevant.
### Configuration Files
None relevant.
### Feature Flags and Deployment Concerns
None found.

---

## 6. Risk Indicators

- `then_value`, `else_value` and `default` use the same Input-over-`any` pattern (MappingRow lines 163, 201, 215) and have the same defect for structured values; ticket scope names only Constant Value.
- Speculative: any control that displays structured values as text must decide how a typed scalar ("42", "true") is distinguished from a string; the existing text path stores strings today.
- `cleanObject` drops `''` and `[]`: an edited empty array value is removed from the mapping (`MappingRow.tsx:129`), and the Yup `required` then fails.
- Test file mocks Input/Textarea, so a replacement control needs unmocked or updated tests.
- The `valueIssue.ref` typing (HTMLInputElement) is tied to the control element type.

---

## 7. Summary for Complexity Assessment

The defect is confined to one branch of `MappingRow.tsx` (CONSTANT case, lines 252-270) in the workflow editor UI layer. The load and save path (TransformForm, TransformTab.saveData, deserializer, serializer via js-yaml, Yup `mixed`) passes structured values through without stringifying; the only place a string is introduced is that control's onChange. Types already allow `any`.

No new libraries or endpoints are evidenced. Precedents exist for JSON-in-Textarea (`output_schema`) and YAML/form mode switching (`ToolForm`). Sibling fields (`default`, `then_value`, `else_value`) share the pattern. Test coverage of this control is absent, and existing MappingRow tests mock the form components. Main risks are the issue-ref binding, string-vs-typed scalar handling, and scope for sibling fields.

---

## 8. External References

None named by the task (ticket.md in run_dir mirrors the task text).
