# Technical Research

**Task**: workflow editor retry-policy CommonStateFields (EPMCDME-17401)
**Generated**: 2026-12-07
**Research path**: filesystem

---

## 1. Original Context

Workflow editor: node-level Retry Policy Attempts placeholder ignores the workflow-level Max Attempts.

When a workflow-level Max Attempts value is set, an empty node-level Attempts field still shows the backend default of `10` as its placeholder instead of the workflow value the node will inherit. Backend precedence: default (10) → workflow retry_policy → state retry_policy. Steps: Workflow Config → Advanced → Retry Policy, set Max Attempts 3, Save in the panel; open an Assistant node → Retry Policy, leave Attempts empty; placeholder shows 10, expected 3. Custom, Tool, Transform, SubWorkflow render the same CommonStateFields.
Scope note (PO comment): TransformTab passes showAllFields={false}, hiding the Retry Policy section, so Transform is unchanged; story covers Assistant, Custom, Tool and SubWorkflow tabs.

Acceptance Criteria:
1. When the applied workflow sets Max Attempts, an empty node-level Attempts field shows that value as placeholder; otherwise DEFAULT_RETRY_MAX_ATTEMPTS = 10 from src/utils/workflowEditor/constants.ts.
2. Placeholder reads the applied editor configuration (consistent with the YAML view), not unsaved workflow form input.
3. Inherited value is display-only: never prefilled or saved into the node. Changing the applied workflow value updates the node placeholder.
4. Explicit node-level Attempts value is unaffected.
5. Regression tests cover placeholders with/without workflow value, node value remains empty after save, and wiring in every tab rendering Retry Policy (Assistant, Custom, Tool, SubWorkflow; Transform doesn't render it).
Suggested (not mandatory): pass workflow max_attempts from each tab's configuration into CommonStateFields as an optional prop.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: show the node-level Attempts field with the value the node will inherit.
- `src/pages/workflows/editor/configPanels/CommonStateFields.tsx:675-693` — `retry_policy.max_attempts` Input. `placeholder={String(DEFAULT_RETRY_MAX_ATTEMPTS)}` (line 681) is a constant. The hint (682) already says "inherit the workflow retry policy, or the server default (10) if none is set". The `onChange` writes `undefined` when empty (688), so an empty field stays unset.
- `CommonStateFields.tsx:284-285` — props are `state, idDisabled, showAllFields, showTask, contractFields` (interface at 177-187). It has no workflow or config prop. It reads only `useWorkflowContext` (setActiveIssue, activeIssue) and the contract feature-flag hooks.
- `CommonStateFields.tsx:189-201` — `getDefaultValues` seeds `retry_policy` from `state.retry_policy` only. Yup schema at 262-269 allows `max_attempts >= 1`.
- `src/utils/workflowEditor/constants.ts:132` — `DEFAULT_RETRY_MAX_ATTEMPTS = 10`.
- Retry Policy section is gated by `showAllFields`. Only `TransformTab.tsx:199-203` passes `showAllFields={false}`.

Purpose B: where the applied workflow-level retry policy lives.
- `src/pages/workflows/editor/configPanels/AdvancedConfigTab.tsx:214-230` — reads `config?.retry_policy ?? workflow?.retry_policy`. Comment at 190-191: after save the fields are in yaml_config; on first load they are only in `workflow`.
- `AdvancedConfigTab.tsx:523-532` — workflow Max Attempts input, `placeholder={String(DEFAULT_RETRY_MAX_ATTEMPTS)}` (a second use of the constant).
- `src/types/workflowEditor/configuration.ts:25` (`RetryPolicy.max_attempts?: number`), `:207` and `:308` (`retry_policy?` on state and workflow config types).
- `src/pages/workflows/editor/ConfigPanel.tsx:386-402` — passes `config` and `workflow` to AdvancedConfigTab; `:413-439` passes the same `config` (WorkflowConfiguration) to every node panel as a prop. The panel's `onConfigChange` calls `onUpdateAdvancedConfig(values)` for the workflow-level Save.
- Every node tab already receives `config: WorkflowConfiguration`: AssistantTab:65, CustomTab:40, ToolTab:41, SubWorkflowTab:42, TransformTab:42.

Consumers of the node `retry_policy` (name search):
- `configPanels/utils/formUtils.ts:34` — copies `commonValues.retry_policy` into the saved state.
- `utils/visualEditorFieldRegistry.ts:139-142` — registers `retry_policy.*` paths.
- `utils/workflowEditor/helpers/contractProtocol.ts:208` — transform hidden paths include `retry_policy.`.
- `CommonStateFields.tsx:126, 316` — issue-path matching and the 'retry' accordion mapping.
- `utils/workflowEditor/serialization/types.ts:42, 102` — serialization types.

### Decisions Already in the Code
- Applied-config convention: node tabs get the whole workflow `config` as a prop and read from it. For example `ToolTab.tsx:57-58, 103` does `config.states?.find`, and `config.tools?.find`. CommonStateFields is the exception, since it gets only `state` (tab → `state={state}`).
- Precedent for workflow-level values the code reads from `config`: `AdvancedConfigTab` defaults, using `config` first and `workflow` as fallback. No recorded reason beyond the comment at 190-191.
- Tab call sites render `CommonStateFields` with `state`, `contractFields`, and optionally `showTask`: AssistantTab.tsx:425, CustomTab.tsx:200, ToolTab.tsx:267, SubWorkflowTab.tsx:163, TransformTab.tsx:199.
- Empty node value is stored as `undefined` (CommonStateFields.tsx:688), not 0 or a default.

### Task Statements Checked Against the Code
- "Placeholder shows 10" — holds (CommonStateFields.tsx:681).
- "Custom, Tool, Transform, SubWorkflow render the same CommonStateFields" — holds (call sites above). Transform hidden by `showAllFields={false}` — holds (TransformTab.tsx:202).
- "Placeholder reads applied editor configuration" — `config` prop on the tabs is the one AdvancedConfigTab calls "config" (yaml_config after save). Whether `config` is the same object the YAML view renders was not traced further. Unverified.
- Backend precedence default → workflow → state — unverified (backend outside this repository). The existing hint text at CommonStateFields.tsx:682 agrees.
- "Not unsaved workflow form input" — AdvancedConfigTab keeps its own react-hook-form state and calls `onConfigChange` on save; the node tabs get `config`, not that form. Holds.
- Suggested optional-prop approach — keeps `CommonStateFields` without a config dependency; no existing mechanism in the code serves this purpose (see Existing Implementations).

### Consumers of Changed Contracts
- `CommonStateFields` props (`CommonNodeFieldsProps`, :177): 5 tab call sites (above). `__tests__/CommonStateFields.test.tsx` renders it directly without any config prop (about 20 renders). `CommonStateFields.warning.test.tsx:52` renders it directly.
- `CommonNodeFieldValues` is imported by `formUtils.ts:18` and `components/ContractFields.tsx:30`; it is unchanged by a placeholder-only change.
- Test files that mock `../CommonStateFields`: `AssistantTab.effort.test.tsx:43`, `AssistantTab.defaultTools.test.tsx:57`, `SubWorkflowTab.test.tsx:38` (mock destructures only `showTask, contractFields`). `IssueGroups.literalNavigation.test.tsx:26` imports the real module. `SubWorkflowTab.save.test.tsx` uses the real one.

### Architecture and Layers Affected
- UI components: `configPanels/CommonStateFields.tsx` and the four tabs (Assistant, Custom, Tool, SubWorkflow).
- No store, API or serialization layer is involved in reading the value.

### Integration Points
- `ConfigPanel.tsx:428` → node tabs `config` prop → `CommonStateFields` (new link). `ConfigPanel.tsx:393` → AdvancedConfigTab writes it via `onUpdateAdvancedConfig`.

### Patterns and Conventions
- Components use `forwardRef` with an imperative ref (`validate`, `getValues`, `isDirty`, `reset`). Forms are react-hook-form plus Yup. Licence header on every file.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists and is routed from AGENTS.md (components, patterns/state-management, testing/testing-patterns). Not read in detail.

### Architectural Decisions
None found for retry-policy inheritance. Only the inline comment in AdvancedConfigTab.tsx:190-191.

### Derived Conventions
Optional props with defaults on CommonStateFields (`showTask = true`, `showAllFields = true`).

---

## 4. Testing Landscape

### Existing Coverage
- `__tests__/CommonStateFields.test.tsx:383-399` — default placeholder `10`, hint text, DEFAULT constant equals 10.
- `__tests__/AdvancedConfigTab.test.tsx` — workflow-level form.
- Tab tests: AssistantTab.test/.effort/.defaultTools, CustomTab.test, ToolTab.test, SubWorkflowTab.test/.save, TransformTab.test.

### Testing Framework and Patterns
Vitest, React Testing Library, user-event. `CommonStateFields.test.tsx` mocks `useWorkflowContext`, `visualEditorFieldRegistry` and `ConfigAccordion`. Tab tests often mock `CommonStateFields` as a stub, so wiring asserts need either the real component or a stub that exposes the received prop.

### Coverage Gaps
- No test of a workflow-level value affecting the node placeholder.
- No tab test checks what is passed to CommonStateFields for retry. The SubWorkflow mock ignores such props.
- Save-without-prefill for retry: `SubWorkflowTab.save.test.tsx` uses the real component; its retry coverage was not checked.

---

## 5. Configuration and Environment

### Environment Variables
None relevant found.

### Configuration Files
None. `DEFAULT_RETRY_MAX_ATTEMPTS` in constants.ts.

### Feature Flags and Deployment Concerns
Contract flags only (`useWorkflowContractsEnabled`, `useWorkflowContractRuntimeChecksEnabled`), unrelated to retry.

---

## 6. Risk Indicators

- Speculative: tab tests that mock `CommonStateFields` (3 files) will not catch missing wiring. Wiring tests for the four tabs will need the real component or a prop-capturing mock.
- Speculative: `config.retry_policy` vs `workflow.retry_policy` — AdvancedConfigTab falls back to `workflow` on first load before save (AdvancedConfigTab.tsx:190-214). The node tabs have no `workflow` prop, only `config`. AC2 says applied configuration, so before-save behaviour needs a spec decision.
- Speculative: Max Attempts stored as number vs string or null in `config.retry_policy` (AdvancedConfigTab handles `null` with `!= null`). A placeholder source must tolerate null and 0.
- Existing mechanism kept in place: the constant placeholder at CommonStateFields.tsx:681 and the hint at 682 (see Existing Implementations).
- Retry hint text is asserted verbatim in `CommonStateFields.test.tsx:383`, so a text change breaks that test.
- Large surface is low: one component plus four tabs plus tests.

---

## 7. Summary for Complexity Assessment

The change sits in the UI layer. `CommonStateFields.tsx:681` has a constant placeholder and no access to workflow configuration. Each of the four affected tabs already holds `config: WorkflowConfiguration` (the applied config that ConfigPanel passes down), and the workflow retry policy is read from `config.retry_policy` in AdvancedConfigTab. Transform hides the section and is not affected. File change surface: `CommonStateFields.tsx` and 4 tab files, plus tests.

No new library, store or API is involved. The established way of carrying values to the form is props from the tab, and the component already has several optional props. Novelty is low.

Test posture: placeholder and hint have unit tests, but nothing covers inheritance. Three tab tests mock CommonStateFields, so wiring tests need care. Main risks are the config vs workflow fallback before save, null handling, and mock-based tabs.

---

## 8. External References

None named by the task.
