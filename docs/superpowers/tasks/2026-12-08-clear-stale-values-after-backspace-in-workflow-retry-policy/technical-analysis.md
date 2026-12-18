# Technical Research

**Task**: workflow-editor retry-policy CommonStateFields AdvancedConfigTab
**Generated**: 2026-12-08
**Research path**: filesystem

---

## 1. Original Context

Ticket EPMCDME-17400 (Bug, codemie-ui)

Title: Workflow editor: Retry Policy shows stale values after Backspace and retains cleared workflow-level values after Save

Summary: Retry Policy fields can display a saved value after the user clears it at node level, while clearing a workflow-level value fails to remove it from the saved configuration.

Node level repro: open a node (e.g. Assistant) > Retry Policy; enter 5 in Attempts, save node, top-level Save; max_attempts: 5 in YAML. Reopen node, focus field, press Backspace: 5 remains displayed, cursor doesn't move. Save node, top-level Save, reopen: max_attempts removed from YAML and field empty. (Initial, Backoff, Max interval use same handler.)
Workflow level repro: Workflow Config > Advanced > Retry Policy, set Max Attempts 5, Save panel, top-level Save, refresh: persists. Clear with Backspace: field empty. Save panel, YAML view still has max_attempts: 5. After top-level Save the field shows 5 again; after refresh remains 5. Replacing (5 -> 10) saves fine; only clearing broken.

Expected: Backspace visibly clears the focused field immediately; displayed always matches what will be saved. After panel Save, top-level Save and refresh, a cleared key is absent from YAML and saved workflow. Backend default and precedence (default -> workflow retry_policy -> state retry_policy) take effect.

Affected: node-level and workflow-level Retry Policy controls (Initial, Backoff, Max interval, Attempts). Investigation only, not acceptance scope: other Advanced-tab fields (summarization limits, max_concurrency, recursion_limit, max_nesting_level) may share the workflow-level stale-value mechanism.

Acceptance Criteria:
1. Backspace visibly clears any Retry Policy field at either level, including a field populated from a saved value when the panel opened. Displayed value always matches the value that will be saved.
2. After panel Save, top-level Save, and refresh, a cleared field's key is absent from YAML and saved workflow. Clearing one field preserves the others; clearing all fields removes `retry_policy` entirely. Editor never writes `retry_policy: null`.
3. An empty field is never saved as a placeholder value (including 10) or as an empty string. Explicitly set values, including replaced values, retain behavior and precedence.
4. Setting then clearing a value does not trigger the unsaved-changes dialog. Dirty-state behavior for other fields unchanged.
5. Tests cover both levels and all affected fields, including save -> reopen -> clear -> save -> refresh.

Suspected causes to confirm: node level, `CommonStateFields` may map empty input to undefined, leaving react-hook-form displaying the mount-time default while form value is cleared; node save path appears to remove the key correctly. Workflow level, `AdvancedConfigTab`'s `cleanFormValues` may omit an entirely cleared retry_policy or retain null keys for partial clears, while `updateAdvancedConfig` preserves old values for omitted keys.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: node-level Retry Policy inputs (Initial, Backoff, Max, Attempts) show and save what the user typed.
- `src/pages/workflows/editor/configPanels/CommonStateFields.tsx:618-693` four `FieldController`+`Input type="number"` fields, each with `onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}` (identical handler x4). `{...field}` spread first, then `onChange` overridden.
- `CommonStateFields.tsx:189-219` `getDefaultValues`: `retry_policy: state?.retry_policy || undefined` (nested object passed through as stored).
- `CommonStateFields.tsx:262-269` Yup retry_policy (numbers, `.optional()`; no transform). `useForm` mode `onChange`, `defaultValues` fixed at mount (:295-300).
- `src/components/form/Input/Input.tsx:184` renders `value={value ?? ''}`; so an `undefined` form value renders as empty only if RHF passes `undefined` through.
- `src/pages/workflows/editor/configPanels/utils/formUtils.ts:34` `buildCommonStateConfig` copies `commonValues.retry_policy` as is (no cleanup). Callers: AssistantTab.tsx:268-271 (then `onConfigChange({state:{id,data}})` :279), also CustomTab, ToolTab, TransformTab, SubWorkflowTab use CommonStateFields (grep hits).
- Dirty state: `isDirty` from RHF `formState` exposed via ref (`CommonStateFields.tsx:335`); `reset: () => reset(getValues())` (:336) called after node save (AssistantTab.tsx:273).
- Node save into config: `src/utils/workflowEditor/index.ts:265` `actions.states.update` (state merge; not read in depth; ticket says key removal works on node save path).
- Registered field paths `/^retry_policy\./` (CommonStateFields.tsx:126; `visualEditorFieldRegistry.ts:139-142`) for issue navigation.

Purpose B: workflow-level Retry Policy (Advanced tab) shows and saves what the user typed.
- `src/pages/workflows/editor/configPanels/AdvancedConfigTab.tsx:522-593` four fields, `{...field}` spread directly into `Input` (no custom onChange): RHF default onChange gives the raw string ('' when cleared).
- `AdvancedConfigTab.tsx:122-163` yup `retry_policy` with `.nullable().transform(transformToInteger/Number)` (:64-72): `''`/null -> `null`.
- `AdvancedConfigTab.tsx:186-233` `getDefaultValues(config, workflow)`: `config?.retry_policy ?? workflow?.retry_policy` (:214) -- falls back to the `workflow` prop (saved workflow object) when config has no retry_policy. Same `config?.X ?? workflow?.X` fallback is used for every other advanced field (:193-209).
- `AdvancedConfigTab.tsx:235-252` `cleanFormValues`: `cleanObject` (shallow, `src/utils/helpers.ts:254-264`: drops null/undefined/''/empty array at top level only) then deletes `retry_policy` only when all its values are null/''. Partial clear keeps `retry_policy: {max_attempts: null, initial_interval: 2}` (nested nulls not cleaned).
- `AdvancedConfigTab.tsx:340-354` `saveData`: `trigger()`, `schema.cast(getValues())` -> `cleanFormValues` -> `reset(data)` -> `onConfigChange({...withContractDefaults(data), headroom})`. `withContractDefaults` (:256-261) explicitly adds `save_validation`, `runtime_validation`, `require_input_contracts` keys (as undefined) "to be able to clear them"; `retry_policy` and the other advanced keys get no such explicit key.
- `src/utils/workflowEditor/actions/config/updateAdvancedConfig.ts:27-45`: for each key in `{...config, ...update}`, uses update value only if `key in update`, else keeps the old config value; drops null/undefined at top level only. Result: an omitted `retry_policy` keeps the old block; nested nulls inside a partial retry_policy are kept.
- Wiring: `ConfigPanel.tsx` -> `WorkflowEditor.tsx:787 onUpdateAdvancedConfig={editor.updateAdvancedConfig}` -> `src/hooks/useWorkflowEditor.ts:252` -> `src/utils/workflowEditor/index.ts:271`. Only consumer of `updateAdvancedConfig`.
- Dirty: `AdvancedConfigTabRef.isDirty` (:359-366) compares `cleanFormValues(defaultValuesRef.current)` vs `cleanFormValues(getValues())` with lodash `isEqual`. A form holding `{retry_policy:{max_attempts:null}}` vs defaults without retry_policy: cleanFormValues removes both -> equal. Defaults effect (:372-378) resets form when `config`/`workflow` change.

Purpose C (siblings sharing the workflow-level mechanism, investigation only): `tokens_limit_before_summarization`, `messages_limit_before_summarization`, `max_concurrency`, `recursion_limit`, `max_nesting_level` (AdvancedConfigTab.tsx:432-473, 478-512, 686-702) use same `{...field}`, `transform -> null`, `cleanObject` top-level removal (key omitted from update -> `updateAdvancedConfig` keeps old value) and the same `config ?? workflow` default fallback (:195-205).

Other touched code: `src/utils/workflowEditor/constants.ts:132` `DEFAULT_RETRY_MAX_ATTEMPTS = 10` (placeholder/hint only; used in both tabs).

### Decisions Already in the Code
- Empty node-level number -> `undefined` (CommonStateFields.tsx:630,649,668,688); no recorded reason; alternative `null`/`''`.
- Workflow-level empty -> `null` via yup transform (AdvancedConfigTab.tsx:64-72); nulls then stripped by `cleanFormValues`.
- Convention for clearing a key via the merge action: send an explicit key with `undefined` (`withContractDefaults` comment :254-255; `buildCommonStateConfig` comment formUtils.ts:28-29). Not applied to retry_policy or other advanced numbers.
- Convention: "Only include retry_policy if at least one non-null value" to avoid dirtiness (AdvancedConfigTab.tsx:212-213).
- Workflow defaults read `config` then fall back to `workflow` (comment :190-191: "on first load these fields are in workflow but not yet in yaml_config").
- Placeholders 1/2/60/10 shown as `placeholder` only.

### Task Statements Checked Against the Code
- "CommonStateFields maps empty input to undefined" -- holds (CommonStateFields.tsx:630 etc.). That `undefined` makes RHF Controller fall back to the mount-time default value: this is RHF library behaviour, unverified here (not run; check `node_modules/react-hook-form` useController `defaultValue` resolution / reproduce in test).
- "node save path appears to remove the key correctly" -- plausible: `buildCommonStateConfig` passes `retry_policy` with undefined subkeys; state-merge behaviour in `actions.states.update` not fully traced (unverified).
- "cleanFormValues may omit an entirely cleared retry_policy" -- holds (:239-244 deletes it; `saveData` then sends no `retry_policy` key; `updateAdvancedConfig` :35 keeps old). Keeps `updateAdvancedConfig`'s keep-old-for-omitted-key mechanism in place (sole consumer: AdvancedConfigTab via index.ts:271).
- "retains null keys for partial clears" -- holds (cleanObject shallow; :236).
- Not named by ticket but found: `getDefaultValues` fallback `config?.retry_policy ?? workflow?.retry_policy` (:214) can re-introduce the saved value after the key is removed from config, which fits "after top-level Save the field shows 5 again; after refresh remains 5" (partly; refresh persistence also follows from the old value being kept in config). Not run to confirm.
- AC3 "never saved as 10": no code path writes DEFAULT_RETRY_MAX_ATTEMPTS as a value (only placeholder/hint). holds.
- "editor never writes retry_policy: null": a partial clear writes nested nulls (inside), not top-level null; top-level null is dropped by `updateAdvancedConfig:37`.

### Consumers of Changed Contracts
- `updateAdvancedConfig` (action): only `src/utils/workflowEditor/index.ts:272`; chain to `useWorkflowEditor.ts:252`, `WorkflowEditor.tsx:787`. Tests: `AdvancedConfigTab.test.tsx` imports it directly (line 23).
- `cleanObject`: 13 files (store/workflows.ts, store/assistants.ts, filter hooks, MappingRow, TransformTab, AdvancedConfigTab); a change to the shared helper would reach all (none of them were read).
- `buildCommonStateConfig`/`CommonNodeFieldValues.retry_policy`: AssistantTab, CustomTab, ToolTab, TransformTab, SubWorkflowTab via `CommonStateFields` + `formUtils`.
- `RetryPolicy` type: `src/types/workflowEditor/configuration.ts:207,308`; `serialization/types.ts:42,102` (serializer/deserializer, YAML dump omits undefined; serializer.test and deserializer tests mention retry).
- `AdvancedConfigTab` `workflow` prop fallback: all advanced fields.

### Architecture and Layers Affected
Config panel components (`pages/workflows/editor/configPanels`) -> editor hook (`hooks/useWorkflowEditor.ts`) -> manager/actions (`utils/workflowEditor/index.ts`, `actions/config`, `actions/states`) -> serialization to YAML.

### Integration Points
ConfigPanel.tsx:395/429 passes `onConfigChange` to node tabs; WorkflowEditor.tsx:787 for advanced; top-level Save persists via the workflow store (not read).

### Patterns and Conventions
react-hook-form + yup resolver; `FieldController` wrapper; `ref` API (`isDirty`/`save`/`reset`) used by the panel wrapper for unsaved-changes dialog; explicit-undefined-key merge convention (see above).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (patterns/form-patterns.md, state-management.md, testing/testing-patterns.md per AGENTS.md); not read in depth. No guide specific to the workflow editor retry policy located.

### Architectural Decisions
None found; only inline comments cited above.

### Derived Conventions
See Patterns above.

---

## 4. Testing Landscape

### Existing Coverage
- `configPanels/__tests__/AdvancedConfigTab.test.tsx` (imports `updateAdvancedConfig` for round-trip; section "Retry Policy Max Attempts default" at :153).
- `configPanels/__tests__/CommonStateFields.test.tsx` (retry accordion :142; hint text :384; DEFAULT_RETRY_MAX_ATTEMPTS=10 :386).
- `AssistantTab.effort.test.tsx`, `SubWorkflowTab.test.tsx` only set `retry_policy: undefined`.
- Serializer/deserializer tests mention retry (2 hits each).
- No `updateAdvancedConfig.test.ts` (only `updateHeadroom.test.ts` in actions/config/__tests__).

### Testing Framework and Patterns
Vitest + Testing Library; `vi.hoisted` mocks of `useFeatureFlags` and `useWorkflowContext`; ConfigAccordion mocked as plain div in AdvancedConfigTab test; ref-based `save()`/`isDirty()` calls; `selectDropdownOption` helper in `@/test-utils`.

### Coverage Gaps
No tests found for clearing (Backspace/`userEvent.clear`) any retry field at either level, partial clear, clear-all, save->reopen->clear->save, or dirty state after set-then-clear. No direct test of `updateAdvancedConfig` omitted-key behaviour.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
`vite.config.ts` `test.projects` (per AGENTS.md).

### Feature Flags and Deployment Concerns
Flags affecting the Advanced tab: `useWorkflowContractsEnabled`, `useWorkflowContractRuntimeChecksEnabled`, `useHeadroomEnabled`, `useSubWorkflowEnabled` (AdvancedConfigTab.tsx:28-33); none gates retry policy.

---

## 6. Risk Indicators

- Existing mechanism kept in place: `updateAdvancedConfig` keeps old value for keys absent from the update (updateAdvancedConfig.ts:35); sole consumer is AdvancedConfigTab, but it is shared by every advanced key (see Task Statements).
- Speculative: `getDefaultValues` `config ?? workflow` fallback (AdvancedConfigTab.tsx:214, 193-209) may revive cleared values independently of the merge behaviour; two mechanisms may need separate verification.
- Speculative: the other advanced fields (summarization limits, max_concurrency, recursion_limit, max_nesting_level) share both mechanisms; ticket makes them investigation only, so scope boundary needs care.
- Shared `cleanObject` (13 files) is shallow; touching it has wide reach.
- Dirty-state logic in AdvancedConfigTab compares `cleanFormValues` of both sides; any change to cleaning affects AC4 and `isDirty` of every field.
- Node-level `undefined` vs RHF default fallback is library behaviour not verified by running code.
- `actions.states.update` merge semantics for nested `retry_policy` (partial clear leaves undefined subkeys) not traced.
- Four identical inline handlers at node level (no shared component) and four at workflow level.
- No existing tests on clearing; no direct unit test for `updateAdvancedConfig`.

---

## 7. Summary for Complexity Assessment

Two small, separate code paths are involved. Node level: one component (`CommonStateFields.tsx`), four identical inline `onChange` handlers returning `undefined` for empty input; the display problem likely comes from react-hook-form falling back to the mount-time default value for `undefined`. The save path (`buildCommonStateConfig` -> state update) is separate and ticket says it works. Workflow level: `AdvancedConfigTab.tsx` (yup null transforms, shallow `cleanFormValues`, `config ?? workflow` defaults) plus the merge action `updateAdvancedConfig.ts` that retains old values for omitted keys; three interacting mechanisms explain stale value after clear and nested nulls on partial clear.

File surface is approximately 3 source files plus tests (CommonStateFields.tsx, AdvancedConfigTab.tsx, updateAdvancedConfig.ts; possibly the shared `cleanObject` in helpers.ts and `formUtils.ts`). No new dependencies, config, or backend change evident. Novelty is low: an explicit-undefined-key convention already exists in the same file for contract fields.

Test posture: component tests exist for both tabs but none exercise clearing; AC5 requires new tests at both levels, all four fields, and the save/reopen/clear/save round trip (the refresh leg needs serialization/deserialization or a manager-level test). Main risks: the `workflow` fallback in defaults, the shared merge action and helper, and dirty-state (AC4).

---

## 8. External References

None named by the task
