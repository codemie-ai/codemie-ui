# Technical Research

**Task**: workflow execution findings (EPMCDME-16508)
**Generated**: 2026-11-13
**Research path**: codegraph

---

## 1. Original Context

Jira EPMCDME-16508 "Runtime Contract Findings in the Execution View (codemie-ui)". Full ticket in /tmp/epmcdme-16508.txt (Section 8). Summary as given: render per-node runtime contract findings from the execution API in the execution view (cards above Input/Result, count on node row and canvas node, run summary, not-shown count, live updates, strict-failure reason, provenance node links, tolerance for a missing findings field, and updated validation-mode help text). Builds on the current branch EPMCDME-16505_contract-editor-issues-panel (reuse issue-card look and the help text it changed).

Ticket story: "As a workflow author looking at an execution, I want each node's runtime contract findings shown on that node, so that I can see which node did not get or did not produce what it declared, and why a strict-mode node failed, without leaving the execution view."

---

## 2. Codebase Findings

### Existing Implementations

Purpose A - show a per-node finding as a card, severity-coloured
- `IssueCard` (not exported), `src/pages/workflows/editor/IssueGroups.tsx:77` - card `li` with StatusBadge (severity label), message, `meta.label`, details, "Go to Issue" button. Typed on `WorkflowIssue` (save-time, has `configLine`, `path`, `outcome`), no field/expected/actual/mode. Only user: `GroupSection` in the same file; `IssueGroups` is used by `IssuesPanel.tsx`.
- `ISSUE_SEVERITY`, `src/utils/workflowEditor/helpers/issueSeverity.ts:35` - table ERROR/WARNING/UNVERIFIED -> badgeStatus, borderClass, outline, groupLabel. Key is `IssueOutcome`, not `warn`/`strict`.
- `StatusBadge` (`@/components/StatusBadge`) used by the card.

Purpose B - mark a node row in the execution state list
- `WorkflowDrawerListItem`, `src/pages/workflows/details/WorkflowDrawer/WorkflowDrawerList/WorkflowDrawerListItem.tsx:43` - row: icon, name, status text (Failed/Aborted/... or duration), `TruncationBadge`, StatusIndicator. Iterator rows expand to child `WorkflowDrawerListItem`s (`items`), sorted by `iteration_number`. Props are explicit (`truncated?: boolean`), nothing else is read from the state.
- `WorkflowDrawerList`, `.../WorkflowDrawerList/WorkflowDrawerList.tsx:30` - maps `GroupedWorkflowExecutionState[]` to rows; passes `truncated={state.truncated}` only at the top level (line 93) and `items` for iterators; iterator display name gets "(N items)" via `buildIterationSummariesMap`.
- `TruncationBadge`, `src/components/TruncationBadge/TruncationBadge.tsx:36` - the precedent named in the ticket: additive boolean, renders null when falsy. Used by `WorkflowDrawerListItem.tsx:106`, `WorkflowStateOutput.tsx:84` (CodeBlock `headerBadge`), Thought headers.

Purpose C - Input / Result panes of the selected node
- `WorkflowDrawer`, `.../WorkflowDrawer/WorkflowDrawer.tsx:48` - composes header, list, `WorkflowDrawerState`. `input` = execution prompt for start node, else `state.task`.
- `WorkflowDrawerState`, `.../WorkflowDrawerState/WorkflowDrawerState.tsx:34` - Input in left Panel, Result in right Panel (resizable `react-resizable-panels`); for the start node only Input.
- `WorkflowStateInput` (CodeBlock "Input", `WorkflowStateInput.tsx:29`) and `WorkflowStateOutput` (CodeBlock "Result"; fetches `/states/{id}/output` itself, refetches on `stateUpdatedDate`/`stateCompletedDate`/`refreshKey`; `WorkflowStateOutput.tsx:39`).
- `WorkflowExecutionState` type, `src/types/entity/workflow.ts:116` - fields id, name, task, status, started_at, completed_at, output, error, thoughts, preceding_state_ids, state_id, iteration_number?, truncated?. No findings field. `WorkflowExecution` (`workflow.ts:90`) also has none. `WorkflowExecutionStateOutput` (`workflow.ts:111`) has `truncated?`.
- Failure reason: `error: string | null` exists on the state type; grep found no place in the drawer that renders `state.error` (only the list status word "Failed").

Purpose D - data load and live refresh of an execution
- `workflowExecutionsStore` (`src/store/workflowExecutions.ts`): `getExecution` (:558, GET `v1/workflows/{wf}/executions/{id}`, sets `execution`), `getExecutionStates` (:425, GET `.../states?page&per_page`, sets `executionStates`, returns `data` of a `PaginatedResponse`), `getWorkflowExecutionStateOutput` (:592).
- `useExecutionStates`, `src/pages/workflows/details/hooks/useExecutionStates.ts:29` - initial load, poll states every 4000 ms while status not final (`usePolling`), refetch states once on transition to final.
- `useWorkflowData`, `.../hooks/useWorkflowData.ts:56` - polls `getExecution` every 4000 ms while not final, and while `tokens_usage.money_spent_pending` (bounded by `MAX_COST_SETTLEMENT_POLLS`). Both polls stop at final status.
- The response shape of the findings (on the execution object, on the states list, or a separate endpoint) is not in this repository; see Task Statements.

Purpose E - node count on the canvas
- `WorkflowDetailsPage`, `src/pages/workflows/WorkflowDetailsPage.tsx:46` - owns `selectedNodeId`, `stateId`/`setStateId` (drawer selection), `extendedStates` (`extendExecutionStates`) and `groupedStates` (`groupIterationStates`); renders `WorkflowExecutionEditor` and `WorkflowDrawer`.
- `WorkflowExecutionEditor`, `.../details/WorkflowExecutionEditor.tsx:35` - passes `executionEnabled`, `executionStates`, `executionActiveStateId`, `executionOverallStatus`, `onExecutionNodeClick`, `highlightedNodeIds` to `WorkflowNodeEditor`.
- `WorkflowEditor`, `src/pages/workflows/editor/WorkflowEditor.tsx:258/577-612` - `useWorkflowEditorExecution` -> `getNodeExecutionData(nodeId)` -> merged into node `data` as `status, success, failures, totalItems, active, outline, handlesStatus, assistantHighlighted`.
- `useWorkflowEditorExecution`, `.../editor/hooks/useWorkflowEditorExecution.ts:85` - builds iteration stats/summaries maps, injects synthetic START and END states, returns `NodeExecutionData {status,isActive,iterationStats,totalItems}`.
- `CommonNodeProps.data` (`.../editor/nodes/common.ts:25`) - the node data contract; `getStatusBorderClass`, `getNodeOutlineClass`/`NODE_OUTLINE_CLASS` (status via border, issues via outline; outline wins over highlight).
- `BaseNode` (`.../nodes/BaseNode.tsx:43`) - draws border (status) and outline; iterator-style counters under node (success/failures) when `success`/`failures` defined. `IteratorNode.tsx:30` draws its own outline and "N items total".
- Same `WorkflowNodeEditor` is also rendered by `ViewWorkflowConfiguration.tsx:71` (read-only view, no execution props) and the editor/version comparison; they get `executionEnabled` undefined -> `execution.isEnabled` false.

Purpose F - help text for validation modes
- `VALIDATION_HINT`, `AdvancedConfigTab.tsx:49-53` (workflow level): "Default (warn)/warn: reported as warnings; strict: block the save."
- `MODE_HINT`, `ContractFields.tsx:33-37` (node level): same wording, "Use workflow default" line.
- Only these two strings; no test asserts their text (grep for "block the save" found no tests).
- `VALIDATION_MODES = ['warn','strict']`, `contractProtocol.ts:26`.

Other touched code
- `GroupedWorkflowExecutionState` / `ExtendedWorkflowExecutionState` types (`src/types/entity/workflow.ts`, ~135+): extended with `type`, `resolvedId`.
- `WORKFLOW_FINAL_STATUSES` (`@/constants/workflows`).
- `WorkflowExecutionStateControls` (rendered from BaseNode for Interrupted).

### Decisions Already in the Code
- Additive per-state display flag convention: `truncated?: boolean` on state type, threaded as a prop through `WorkflowDrawerList` -> `WorkflowDrawerListItem` -> `TruncationBadge` (`WorkflowDrawerList.tsx:93`, `WorkflowDrawerListItem.tsx:54,106,134`); render-null when absent. Alternative: read from context; reason: none found.
- Status on canvas = node border colour; issue severity on canvas = outline (`BaseNode.tsx:75-76`, `common.ts:73-83`). Issue outline is mutually exclusive with highlight.
- Output is fetched separately per selected state (`WorkflowStateOutput.tsx:51-78`), not carried in the states list; `output` in the states list type exists but the drawer uses the endpoint.
- Execution data is polled with `usePolling` at 4000 ms in two independent places (`useExecutionStates.ts:113`, `useWorkflowData.ts:56`), both only while not final. Findings arriving after the final state change would not be refetched by polling (states are refetched once on the final transition: `useExecutionStates.ts:88-106`).
- Iterator rows aggregate children: status via `calculateIteratorStatus` (`groupIterationStates.ts:101`), timing via `createTiming`; a synthetic parent state is created when none exists (`createParentIterState`, :186). Aggregation of any new per-state field would have to be added in the same place or in the row.
- Iterator canvas counters are driven by `iterationStatsMap`/`iterationSummariesMap` built from `groupedStates` (`buildIterationMaps.ts`), keyed by node id (with indexed keys when an iterator name repeats, see `WorkflowDrawerList.tsx:35-75`).
- Node selection: drawer `stateId` is a state record id; canvas `selectedNodeId` is a node id used for assistant side panel (`WorkflowDetailsPage.tsx:88-122`), separate from drawer selection. `activeStateId` for canvas is derived from `state.state_id` (`WorkflowExecutionEditor.tsx:43-51`).
- Save-time issue cards use `IssueOutcome` severity table, not `warn`/`strict` (`issueSeverity.ts:35`).
- START and END are synthetic states injected for canvas only (`useWorkflowEditorExecution.ts:125-209`); the drawer has a hard-coded "start" row (`WorkflowDrawerList.tsx:53`).
- Unknown/odd backend data is parsed defensively in the contract code (`IssueGroups.tsx:50-57`, `contractProtocol.ts:111-133`): `isCount`, `Array.isArray` guards.

### Task Statements Checked Against the Code
- "Execution view shows per-node status and output; no place for a validation finding": holds (types in `workflow.ts:90-133` have no findings; drawer shows status/Input/Result only).
- "Nearest precedent: additive `truncated` indicator added to the same execution-view output component": holds (`TruncationBadge`, `WorkflowStateOutput.tsx:84`, `WorkflowDrawerListItem.tsx:106`, `WorkflowExecutionStateOutput.truncated`, `WorkflowExecutionState.truncated`).
- "Reuse the issue-card look and the help text it changed (EPMCDME-16505)": holds for the look in `IssueGroups.tsx` `IssueCard` (not exported, typed on `WorkflowIssue`) and `ISSUE_SEVERITY`; the help text exists in two places (`AdvancedConfigTab.tsx:49`, `ContractFields.tsx:33`). Both are on the current branch.
- "Findings are in the execution API response (state id, check, field, expected, actual, mode, message; run's total and not-stored counts; provenance on missing-input findings)": unverified - no findings field, endpoint or sample in this repository or in /tmp/epmcdme-16508.txt; the ticket says the shape is final only after EPMCDME-16507 (status Internal Review). Which endpoint (execution, states list, per-state) carries it is not stated. What would settle it: the backend's response model / OpenAPI for `GET v1/workflows/{id}/executions/{id}` and `.../states`.
- "A strict-mode contract failure ends the node as FAILED with the validation message as failure reason": unverified (backend); UI side: `WorkflowExecutionState.error` exists but no component renders it (grep of the drawer found none).
- "Selecting a node's row": holds - `WorkflowDrawerListItem` row click calls `onClick(id)` -> `setStateId`; iterator rows toggle open instead (`:68-71`).
- "Iterator row shows the sum of its iterations": the iterator row is built from a `GroupedWorkflowExecutionState` with `items`; no per-state field is summed today (only status/timing).
- "Canvas node shows count over all its runs, outline still shows status": the canvas node today reads only status (border) and issue `outline`; "its outline still shows its status" is consistent with `getStatusBorderClass` being a border, not outline. Over all runs: `executionStates` can contain several records with the same `resolvedId` (iterations, loops); `getNodeExecutionData` keys by node id.
- "Nodes in the workflow editor, read-only view and version comparison look as they do today": holds structurally - those callers pass no execution props (`ViewWorkflowConfiguration.tsx:71`), so `execution.isEnabled` is false and `getNodeExecutionData` yields no data.
- "Never shown as succeeded before the FAILED state appears": no existing code derives status from findings; status comes from `state.status` only (`WorkflowDrawerListItem.tsx:58-63`).
- "A node name selects that node's latest run in the node list": current row selection is by state record id (`stateId`), names come from `state.name` (iteration children have names like "x 1 of 3", `extractStateName` strips); a node-id -> latest-state lookup does not exist today (`resolvedId` exists on extended states, `extendExecutionStates.ts:41`).
- "Live updates without reload while in progress": states and execution are polled every 4 s while not final (`useExecutionStates.ts:113`, `useWorkflowData.ts:56`); keeps the polling mechanism in place; consumers listed below.
- "Summary shows total and how many are not shown (above storage cap)": the save-time panel has an analogous "N more warnings not shown" line (`IssueGroups.tsx:173-175`, `truncated` count), but for save findings.

### Consumers of Changed Contracts
Contracts the task would touch (by name): `WorkflowExecution`, `WorkflowExecutionState` types, `workflowExecutionsStore.getExecution/getExecutionStates`, `WorkflowDrawerListItem` props, `CommonNodeProps.data`, `useWorkflowEditorExecution`/`NodeExecutionData`, the two validation hint strings.
- `workflowExecutionsStore.execution` / `executionStates` consumers: `WorkflowDetailsPage.tsx:52`, `useExecutionStates.ts:38`, `useWorkflowData.ts:30`, `WorkflowExecutionsList`/`WorkflowExecutionsListItem`, `WorkflowExecutionExportPopup`, `WorkflowExecutionTransitionsPopup`, `WorkflowStateCallHistory`, `WorkflowExecutionConfigForm`, `useExecutionResume` (calls `getExecution` and `getExecutionStates`, store :767, :834), `chatGeneration.ts:1560` (calls `getExecutionStates` for chat workflow runs). Ticket Out of Scope lists executions list, transitions, call-history popups and export as not receiving a findings marker.
- `useWorkflowEditorExecution` callers: `WorkflowEditor.tsx:258` (2 call sites in file). Tests: `WorkflowEditor.test.tsx`; the hook itself has no covering tests (codegraph).
- `CommonNodeProps.data` consumers: all node components in `src/pages/workflows/editor/nodes/` (Assistant, Tool, Custom, Conditional, Switch, SubWorkflow, Transform, Iterator, Start, End) and `BaseNode`; tests exist for each under `nodes/__tests__/`.
- `WorkflowDrawerListItem` consumers: `WorkflowDrawerList` only (recursive for children); tests `WorkflowDrawerListItem.test.tsx`.
- `WorkflowDrawerState` consumers: `WorkflowDrawer` only; `WorkflowStateOutput` tests exist.
- Validation hint strings: used only at `AdvancedConfigTab.tsx:566` and `ContractFields.tsx:88`; no test asserts their text.
- `ISSUE_SEVERITY` / `IssueCard`: `IssueGroups.tsx` -> `IssuesPanel.tsx`, `getNodeOutline`/`worstSeverity` in `issueSeverity.ts` used by `WorkflowEditor.tsx:570` (save-time outlines). Not shared with execution views today.

### Architecture and Layers Affected
- Types: `src/types/entity/workflow.ts`.
- Store/API: `src/store/workflowExecutions.ts`.
- Page hooks: `src/pages/workflows/details/hooks/` (`useExecutionStates`, `useWorkflowData`), `WorkflowDetailsPage`.
- Execution drawer UI: `WorkflowDrawer`, `WorkflowDrawerList`/`ListItem`, `WorkflowDrawerState`/`Input`/`Output`.
- Canvas: `WorkflowExecutionEditor`, `WorkflowEditor`, `useWorkflowEditorExecution`, node components, `common.ts`, `BaseNode`, `IteratorNode`.
- Editor config panels (help text): `AdvancedConfigTab`, `ContractFields`.
- Shared issue presentation: `IssueGroups.tsx`, `issueSeverity.ts`.

### Integration Points
- Backend execution API (`v1/workflows/{id}/executions/{id}` and `/states`), shape owned by EPMCDME-16507 (not yet merged, Internal Review).
- Drawer selection state (`stateId`) lives in `useExecutionStates`; canvas props flow `WorkflowDetailsPage` -> `WorkflowExecutionEditor` -> `WorkflowEditor`. A run-summary "above the node list" and a "select first node with a finding" need access to `setStateId` (page or `ExecutionContext`, whose value type is `useExecutionsContext.tsx:20` and has no selection setter).

### Patterns and Conventions
- Valtio store + `useSnapshot`; components are React FCs with `@/` aliases; Tailwind tokens (`text-text-quaternary`, `border-border-error/50`, `border-aborted-secondary`), `cn` from `@/utils/utils`.
- Apache licence header on every file (2026 EPAM).
- Test IDs: `data-testid="issue-card-<id>"` precedent.
- Guides: see Section 3.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/development/workflow-editor-patterns.md` (workflow editor), `.ai-run/guides/components/component-patterns.md`, `patterns/state-management.md`, `development/api-integration.md`, `styling/styling-guide.md`, `testing/testing-patterns.md` exist. Not individually read in this run beyond a grep of workflow-editor-patterns for "findings/IssueGroups" (no match). AGENTS.md: tests only when explicitly requested.

### Architectural Decisions
- None found for runtime findings. Ticket decisions D11, D12, Q1-Q6 (KB page "7. Runtime Findings UI Design", https://kb.epam.com/pages/viewpage.action?pageId=2998329502) are the design source; the page is outside the repository and was not read (case ids W1-W4, S1-S2, R1, C1, L1, P1, H1 are only defined there).

### Derived Conventions
- Additive optional field + render-nothing-when-absent (TruncationBadge precedent). Defensive parsing of backend values (`isCount`, `Array.isArray`).

---

## 4. Testing Landscape

### Existing Coverage
- `WorkflowDrawerListItem.test.tsx`, `WorkflowStateOutput.test.tsx` (15 truncated references), `WorkflowExecutionsListItem*.test.tsx`, `WorkflowExecutionStateControls.test.tsx`, `WorkflowStateIcon.test.tsx`, `WorkflowCodeBlock.test.tsx`.
- Node tests in `src/pages/workflows/editor/nodes/__tests__/` (Assistant, Tool, Custom, Conditional, Switch, SubWorkflow, Iterator, Start, End, Note, DiffNodeWrapper); `WorkflowEditor.test.tsx`.
- Issue-card side: `IssueGroups.test.tsx`, `IssuesPanel.test.tsx`, `contractProtocol.test.ts`.
- Execution helpers: `src/utils/workflowEditor/helpers/executions/__tests__/*` (applyExecutionStates, buildStatesStatusMap, buildEdgesStatusMap, buildHandlesStatusMap, buildExecutionPath, removeNonExistingStates, factories.ts).
- Store: `src/store/__tests__/workflowExecutions.getStateOutput.test.ts` and others.

### Testing Framework and Patterns
- Vitest + Testing Library; `vi.mock` for svg `?react` imports, stores and `useVueRouter`; `valtio` `useSnapshot` often mocked to return the store. `factories.ts` for execution states.

### Coverage Gaps
- No covering tests for `useWorkflowEditorExecution`, `useWorkflowExecutionEditor`, `WorkflowDetailsPage` (codegraph "no covering tests found"), `groupIterationStates` not seen in the executions `__tests__` list, `buildIterationMaps` not seen. `useExecutionStates`/`useWorkflowData` tests: only `useWorkflowData.test.ts` found.

---

## 5. Configuration and Environment

### Environment Variables
- None found relating to runtime findings; the "runtime-checks flag" is backend (platform flag); no frontend flag for it found (searched `src/utils/workflows.ts` and feature-flag usage by name only).

### Configuration Files
- `package.json`, `vite.config.ts` (`test.projects`), `.eslintrc.cjs`, `tsconfig.json` per AGENTS.md.

### Feature Flags and Deployment Concerns
- Backend flag off or old backend -> findings field absent; the UI must handle absence (ticket negative case). `isVisualEditorEnabled(configs)` (`@/utils/workflows`) is an existing frontend config gate for the visual editor used by the read-only view.

---

## 6. Risk Indicators

- Response shape unverified: findings location (execution vs states vs separate endpoint), count and not-stored fields, provenance format and the "not available" statement are not defined in this repo; backend EPMCDME-16507 is in Internal Review.
- Existing mechanism for the same purpose kept: `IssueCard`/`ISSUE_SEVERITY` (save-time cards) serve severity cards today but are typed on `WorkflowIssue` and not exported; see Existing Implementations purpose A.
- Existing mechanism kept in place: polling of states (4 s) and execution (4 s) stops at final status, so findings recorded at or after the final transition depend on the one-time final refetch (`useExecutionStates.ts:88-106`).
- `state.error` is not rendered anywhere in the drawer; the strict-failure reason has no current display location.
- Iterator and repeated-node aggregation: findings count per node over "all runs" and per iterator over iterations touches `groupIterationStates`, `buildIterationMaps`, `getNodeExecutionData`; names repeat with indexed keys (`WorkflowDrawerList.tsx:35-75`).
- Name-to-latest-run lookup for provenance links has no existing helper; iteration children have names "x N of M".
- Canvas data contract `CommonNodeProps.data` is shared by ~10 node components, `WorkflowEditor` is shared with editor, read-only view and version comparison (negative cases in ticket); `useWorkflowEditorExecution` has no covering tests.
- Drawer selection setter is not in `ExecutionContext` (`useExecutionsContext.tsx:20`); a summary that selects the first node with findings needs it from page level.
- Help text is duplicated in two files (`AdvancedConfigTab.tsx:49`, `ContractFields.tsx:33`); no test pins the text.
- The KB design page (cases W1-W4, S1-S2, R1, C1, L1, P1, H1, Q1-Q6 screenshots) is external and unread; acceptance case ids cannot be mapped to visuals from this repo.
- Speculative: ticket re-assessed size L (21/36), "brainstorm first"; the surface spans types, store, two hooks, drawer list/state, canvas node data and two help strings.

---

## 7. Summary for Complexity Assessment

The task spans five layers: entity types/store, page hooks (polling/selection), the bottom execution drawer (list row, Input/Result panes), the canvas (`WorkflowEditor` execution data to node components via `CommonNodeProps.data`), and two editor help strings. Nothing renders runtime findings today; the nearest precedent is the additive `truncated` flag with `TruncationBadge`. The save-time issue card (`IssueGroups.tsx` `IssueCard`, `ISSUE_SEVERITY`) is the visual reference but is private and typed for save-time `WorkflowIssue`, with no field/expected/actual/mode.

Technical novelty is moderate: new per-node aggregation across iterations and repeated runs, a run summary with selection of the first finding node (selection state lives in a page hook, outside `ExecutionContext`), provenance links resolved to a node's latest run (no existing helper), and a strict-failure reason (`state.error` is not displayed anywhere today). The backend response shape is not available in the repo and its source ticket is not merged, so the data contract is unverified.

Test posture is mixed: the drawer list item, output pane, node components and `WorkflowEditor` have tests, but `useWorkflowEditorExecution`, `WorkflowDetailsPage` and the polling hooks are largely uncovered. Key risks: unknown API shape, shared canvas/editor components that must remain unchanged elsewhere, iterator aggregation, and live-update timing around the final status transition.

---

## 8. External References

- `/tmp/epmcdme-16508.txt` - resolved, read in full. Facts: Jira sub-task, status Open; depends on EPMCDME-16507 (backend, Internal Review); EPMCDME-16505 is not a Jira link but named as base (help text and issue-card look). Finding record fields: `execution_id`, `execution_state_id`, `state_id`, `check`, `field`, `expected`, `actual`, `mode`, `message`; missing-input findings carry stored provenance (D12: node expected to produce the field, or node that removed it, or "none available"; "no node in the workflow produces the field" when result names no node); run's total and not-stored counts. Check values: input check cards above Input, output check above Result. Modes `warn` (warning marker) and `strict` (error). Summary: count of findings and nodes, error if any strict else warning; selecting it selects first node with a finding. Help text: with runtime checks enabled, `warn` records a finding and the node continues, `strict` fails the node without a retry, for node and workflow level. Negative: no findings field -> render as today. Out of scope: backend, save-time editor controls, SDK, docs, findings marker in executions list/transitions/call-history popups/export. Commit format `EPMCDME-####: Description`.
- https://kb.epam.com/pages/viewpage.action?pageId=2998329502 ("7. Runtime Findings UI Design", cases W1-W4, S1-S2, R1, C1, L1, P1, H1, Q1-Q6) - URL named by the task, unresolved (not readable with available tools; not in the repository). Needed: card layout, count placement, summary wording, "not shown" wording.
