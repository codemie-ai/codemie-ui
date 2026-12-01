# EPMCDME-16508: Runtime Contract Findings in the Execution View

## Goal

A workflow author viewing an execution sees each node's runtime contract findings on that node: which node did not get or did not produce what it declared, and why a strict node failed. The UI only renders what the execution API returns. It computes no check and reads nothing from the workflow's current configuration. Design source: KB page "7. Runtime Findings UI Design" (Q1-Q6 accepted by the user, 2026-11-13).

## Backend contract (verified)

Source: codemie repo, branch `epmcdme-16507`: `core/workflow_models/workflow_execution.py` (`FindingResponse`), `service/workflow_service.py` (`build_execution_response`), `workflows/runtime_contracts.py` (`_provenance`), `workflows/contracts/models.py` (`Provenance`).

- The single-execution response (`WorkflowExecutionResponse`) carries one flat list `findings`, plus `findings_total` and `dropped_count` (ints). All three are omitted when runtime checks are off. The executions list endpoint returns counts only, never the list.
- `FindingResponse`: `id`, `execution_state_id`, `state_id`, `iteration_key`, `check` (`input` | `output`), `field`, `expected`, `actual`, `mode` (`warn` | `strict`), `message`, `provenance` (object or null), `date`.
- Storage cap is 100 findings per execution. `dropped_count = max(findings_total - saved, 0)`.
- Provenance exists only on input-check findings with `actual == 'missing'`. Bare `{"available": false}` means the analysis failed. A full entry has `producers` (list of node ids), `sources_checked` (list), `overwritten_by` (string or null), `removed_by` (string or null), `mechanism` (string or null) and `available`, which is true when `producers` or `removed_by` is non-empty.
- Findings join to rows by `execution_state_id` (the row), else by `state_id` (the node) plus `iteration_key`.

## Behavior

1. **Cards in the drawer.** Selecting a node row shows its findings as cards. Input-check findings sit above Input and output-check findings above Result, placed through one lookup on `check`. Each group is headed "Input contract (N findings)" above the Input block and "Output contract (N findings)" above the Result block; a column without findings is unchanged. Cards are ordered strict first, then as returned. Each card shows message (as the title), field (omitted when it is empty, null or missing), expected, actual and mode. `warn` maps to the existing WARNING entry and `strict` to ERROR in `ISSUE_SEVERITY`, with no second colour table. The look follows the save-time issue card (`IssueGroups.tsx:77`, `issueSeverity.ts:35`).
2. **Plain-text rendering.** `message`, `field`, `expected`, `actual` and provenance node names derive from model output and user data. They render only as React text children, never through markdown, code-block, `dangerouslySetInnerHTML` or any HTML path (`.ai-run/guides/development/security-patterns.md`). Long `expected` and `actual` values are clamped or scrollable. A provenance link resolves its node only against the loaded state list.
3. **Row count.** `WorkflowDrawerListItem` shows a chip left of the duration: "1 finding" or "N findings", where N is the number of findings whose `execution_state_id` is that row. The chip is amber, or red when one of its findings is strict. It follows the `truncated` badge precedent (`WorkflowDrawerList.tsx:93`, `TruncationBadge`). An iterator row shows the sum over its iterations, so the count is visible while collapsed.
4. **Canvas count.** A node shows the number of its findings over all its runs (by `state_id`), at the node's top-left corner, amber or red when one of them is strict. Its border still shows status. The count travels through the `data` that `getNodeExecutionData` builds (`useWorkflowEditorExecution.ts`, `common.ts:25`). Nodes in the editor, read-only view and version comparison get no execution data and look as today.
5. **Run summary** above the node list: "N contract findings on M nodes" (N is `findings_total`, M the number of nodes with findings). It is an error if any finding is `strict`, otherwise a warning. Selecting it selects the first row, from the top of the node list and counting the rows inside iterator groups, that has a finding. When `dropped_count > 0` it adds "N not shown", taken from the backend field and not computed by subtraction.
6. **Live updates.** Findings arrive with the existing execution poll (`useWorkflowData`), not the states poll. No new polling is added. A finding can arrive before its row exists: it is counted in the run summary at once, and shown on the node and row once the row exists.
7. **Strict failure.** For a node FAILED by a strict check, the strict failure text is stored in the state's output, which the Result column already shows. The drawer does not render from `state.error` (the state model has no such field). The node's findings show as errors.
8. **Provenance** line on a missing-input finding, as stored:
   - `removed_by` set: "Produced by A, removed by B" (or "Removed by B" when no producer is named).
   - Producers only: "Expected from A, B".
   - A full entry with no producer and no remover: "No node in this workflow produces it".
   - Bare `{available: false}`: "Producer: not available for this run"; nothing is inferred.

   A node name selects that node's latest run in the list; a name with no run in this execution is plain text. Name lookup is one helper that matches ids first, names second.
9. **Selecting a hidden row.** The summary and the provenance link select a row. When the row is inside a collapsed iterator group, selecting it expands the group.
10. **Tolerance.** An execution without `findings`, or with none, renders exactly as today, with no errors. One normalizer turns the raw execution response into `RuntimeFinding[]` and numeric counts, called in the store right after the execution is fetched. Everything else reads only the normalized type. It is defensive (`Array.isArray`, numeric guards), as in `contractProtocol.ts:111-133`.
11. **Help text.** The validation-mode hints at `AdvancedConfigTab.tsx:49-53` (workflow) and `ContractFields.tsx:33-37` (node) describe `warn` and `strict` for a run as well as for a save. Node-level text, as written in section 3 (H1) of the design source: "How contract findings on this node are treated." then three bullets (Use workflow default: follow the workflow-level validation mode, warn when unset; warn: on save, findings are reported as warnings, on a run a failed check is recorded as a finding and the node continues; strict: on save, findings block the save, on a run a failed check fails the node and the node is not retried) and the last line "Run-time checks apply only when they are enabled on the platform." The workflow level uses the same warn and strict lines and the same last line under today's first sentence.

## Acceptance criteria

- AC1: Findings render as cards in the correct column, under the "Input contract (N findings)" / "Output contract (N findings)" headings, strict first, with warn/strict marking, and the field is hidden when it is empty. All finding text renders as plain text through no markdown or HTML path, and long values are clamped or scrollable.
- AC2: The list row shows the count of its own findings as "1 finding" / "N findings" (amber, red when strict), and the iterator row shows the sum of its iterations.
- AC3: The canvas node shows its count over all runs at its top-left corner. Outline and border are unchanged. The editor, read-only view and version comparison are unchanged.
- AC4: The run summary shows "N contract findings on M nodes" with error/warning severity. Selecting it selects the first row, from the top of the node list and counting the rows inside iterator groups, that has a finding, expanding its iterator group if collapsed.
- AC5: The summary shows the total and "N not shown" from the backend count when `dropped_count > 0`.
- AC6: A new finding appears during a run without a reload, arriving with the execution poll. One that arrives before its row is counted in the summary at once and shown on the node and row when the row exists.
- AC7: A strict-failed node is one failed row, never shown as succeeded before its FAILED state appears (status comes only from `state.status`). Its strict failure text shows in the Result column, as today, and its findings show as errors.
- AC8: Provenance shows the producer or removing node as a link to its latest run (expanding a collapsed group), plain text if the node has no run, with the four texts of Behavior 8 ("Produced by A, removed by B" / "Removed by B", "Expected from A, B", "No node in this workflow produces it", "Producer: not available for this run").
- AC9: With no findings field or no findings, the view renders as today, without errors.
- AC10: The help text describes the run behavior at both node and workflow level, with the wording of Behavior 11.

## Assumptions

- Branch base is the merged or head state of EPMCDME-16505. The cited lines (`IssueGroups.tsx:77`, `issueSeverity.ts:35`, the help strings) are read from that state.
- Findings are stored before the node's final status: both checks run before `finish_state` on branch `epmcdme-16507`, so the execution poll that first sees the final status already carries them.
- The backend cuts `actual` at 200 characters; `expected` is the declared type name. The UI still clamps both.
- The design page's source is `docs/JBBMAFR-8/runtime-ui-cases-EPMCDME-16508.md` in the workspace root; layout and wording follow its section 4.

## Decisions

- Findings are read from the single execution response (one flat list) over a per-state field or endpoint, because the backend returns them there.
- One normalizer in the store, called right after the execution fetch, over parsing in each consumer, so a backend rename lands in one place.
- A new execution-finding card component over exporting `IssueCard`, because `IssueCard` is typed on save-time `WorkflowIssue`. It reads `ISSUE_SEVERITY` and leaves the save panel untouched.
- The count is passed as an additive optional prop through the list and node data, over a context read, following the `truncated` precedent.
- The failure reason is the existing Result column text over rendering `state.error`, because the state model has no error field.
- The summary's selection setter comes from page level (`WorkflowDetailsPage`) as a prop, over adding a setter to `ExecutionContext`.
- Selecting a hidden row expands its collapsed group over leaving the selection invisible.
- Both help strings are edited in place, over consolidating them into one constant.
- Per-node aggregation is one memoized helper per change of findings and states, returning counts by `state_id` and by row. The row sums its children from it, the canvas reads it, and `groupIterationStates` does not recompute.
- The not-shown count comes from `dropped_count` over subtracting stored from total.

## Non-goals

- Backend checks, findings storage, config hash, platform flag.
- Save-time editor controls, issues panel, dry-run.
- SDK exposure and documentation of findings.
- A findings marker in the executions list, transitions and call-history popups, or the export.
- Inferring provenance from the workflow's current configuration.
- A new polling mechanism or a frontend feature flag.
- Changing node look in the editor, read-only view or version comparison.

## Risks

- `useWorkflowEditorExecution`, `WorkflowDetailsPage` and `groupIterationStates` have little or no test coverage.
- Iteration children are named "x N of M", so name-to-run lookup needs care.
- Payload size of the execution response with 100 findings is not measured.

## Plan hints (not requirements)

- When the findings of a strict failure fall over the cap of 100, the node fails with no cards while the summary still counts them. Cover this in a test.
