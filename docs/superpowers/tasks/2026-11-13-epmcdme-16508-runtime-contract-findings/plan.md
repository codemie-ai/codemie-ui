# Runtime Contract Findings in the Execution View Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans, task by task. Steps use `- [ ]`.

**Goal:** Render per-node runtime contract findings from the execution API in the drawer, list rows, canvas nodes and a run summary, and update the validation-mode help text.

**Architecture:** One normalizer in the store turns the raw execution response into `RuntimeFinding[]` plus counts. One memoized aggregation helper feeds rows, canvas and summary. Counts travel as additive optional props (the `truncated`/`TruncationBadge` precedent).

**Tech Stack:** React, TypeScript, Valtio, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-11-13-epmcdme-16508-runtime-contract-findings/spec.md` (analysis: `technical-analysis.md` in the same dir).

Commit per task using the repository's existing convention (`EPMCDME-16508: <description>`), on the current branch. Apache 2026 EPAM header on every new file.

## Global Constraints

- Plain text only: `message`, `field`, `expected`, `actual`, provenance names render as React text children. No markdown, CodeBlock, `dangerouslySetInnerHTML`. Clamp or scroll long values.
- Severity: `warn` -> `ISSUE_SEVERITY` WARNING, `strict` -> ERROR. No second colour table. `IssueCard` and the save panel stay untouched.
- Read only from the normalized type. No `state.error` rendering. No new polling, no feature flag, no inference from workflow config.
- Not-shown count comes from `dropped_count`, never by subtraction. Status comes only from `state.status`.
- Editor, read-only view, version comparison, executions list, popups and export are unchanged.
- No finding data: render exactly as today, no errors.

## Review Focus

- Strict failure with findings over the cap of 100: node FAILED, no cards, summary still counts them and shows "N not shown" (Task 6 test).
- Finding arrives before its row exists: counted in summary, no crash on row/node (Tasks 2, 6).
- Malformed payload (`findings` not an array, non-numeric counts, null `field`): normalizer yields empty/0 (Task 1).
- Iterator name repeated or "x N of M" children: provenance lookup prefers ids (Task 2).
- Finding text containing `<img onerror>` or markdown: appears literally (Task 3).

## Tasks

### Task 1: Types and normalizer
**Files:** Modify `src/types/entity/workflow.ts` (near :90); create `src/utils/workflowEditor/helpers/executions/normalizeFindings.ts`; modify `src/store/workflowExecutions.ts` (`getExecution` :558); tests `.../executions/__tests__/normalizeFindings.test.ts`, store test.
**Interfaces — Produces:** `RuntimeFinding {id, executionStateId, stateId, iterationKey, check:'input'|'output', field?, expected, actual, mode:'warn'|'strict', message, provenance: RuntimeProvenance|null}`; `RuntimeProvenance {available, producers: string[], overwrittenBy, removedBy}`; `normalizeFindings(raw: unknown): {findings: RuntimeFinding[]; total: number; dropped: number}`; store fields `executionFindings`, `findingsTotal`, `findingsDropped`, set right after the fetch and reset on a new execution.
- [ ] Test-first: yes — `normalizeFindings` returns `[]`/0/0 for missing, non-array and non-numeric input, drops non-object entries, keeps `provenance: {available:false}` bare, and maps snake_case fields.
- [ ] Add types (optional `findings`, `findings_total`, `dropped_count` on `WorkflowExecution`), implement with `Array.isArray`/numeric guards as in `contractProtocol.ts:111-133`, call it in `getExecution`.

### Task 2: Aggregation and node lookup helpers
**Files:** Create `.../executions/aggregateFindings.ts`, `.../executions/findLatestRun.ts`; tests alongside in `__tests__`.
**Interfaces — Produces:** `aggregateFindings(findings, states): {byStateRecord: Map<string,{count:number;hasStrict:boolean}>; byNode: Map<string,{count;hasStrict}>; nodesWithFindings: number; total: number}` (join by `executionStateId`, else `stateId`+`iterationKey`; findings with no row still count in `total`/`byNode`); `findLatestRun(nameOrId: string, states): string|null` returning a state record id (ids/`resolvedId` first, names second, null when no run).
- [ ] Test-first: yes — a finding with no matching row counts toward `total` and `byNode` but no row; a node run twice sums over runs; `findLatestRun` prefers an id match over a same-named iteration child and returns the latest run; unknown name returns null.
- [ ] Implement as pure functions; consumers memoize with `useMemo` on `[findings, states]`.

### Task 3: Finding cards and provenance in the drawer
**Files:** Create `src/pages/workflows/details/WorkflowDrawer/WorkflowFindings/{FindingCard,FindingsGroup}.tsx` and `provenanceText.ts`; modify `WorkflowDrawerState.tsx:34` (Input panel and Result panel); tests alongside.
**Interfaces:** `FindingsGroup({check, findings, onSelectNode})` renders heading "Input contract (N findings)" / "Output contract (N findings)", strict first then as returned; placement through one `{input, output}` lookup keyed on `check`. `provenanceText(p): {kind, ...}` implements the four texts of Behavior 8; node names become links via `findLatestRun`, plain text when null.
- [ ] Test-first: yes — a finding with `message: '<img src=x onerror=1>**b**'` renders that literal text with no `img` element; empty/null `field` row hidden; strict card ordered before warn; the four provenance strings; a column without findings renders unchanged.
- [ ] Reuse the card look of `IssueGroups.tsx:77` with `ISSUE_SEVERITY` (`issueSeverity.ts:35`); wire findings of the selected row into `WorkflowDrawer`/`WorkflowDrawerState` as an optional prop.

### Task 4: Row count chip
**Files:** Create `src/components/FindingsCountBadge/FindingsCountBadge.tsx`; modify `WorkflowDrawerListItem.tsx:43,106` and `WorkflowDrawerList.tsx:93`; tests incl. `WorkflowDrawerListItem.test.tsx`.
**Interfaces:** `FindingsCountBadge({count, hasStrict})` renders null at 0, "1 finding" / "N findings", amber or red; `WorkflowDrawerListItem` new optional `findings?: {count; hasStrict}`; iterator rows pass the sum of children computed from `aggregateFindings` (no change to `groupIterationStates`).
- [ ] Test-first: yes — row with 2 findings shows "2 findings" left of the duration; iterator row shows the sum while collapsed; no prop renders as today.

### Task 5: Canvas count
**Files:** Modify `useWorkflowEditorExecution.ts:85` (`NodeExecutionData` gains `findings`), `WorkflowEditor.tsx:577-612` (merge into node data), `nodes/common.ts:25` (`CommonNodeProps.data.findings?`), `BaseNode.tsx:43`, `IteratorNode.tsx:30`; tests in `nodes/__tests__/` and `WorkflowEditor.test.tsx`.
**Interfaces — Consumes:** `aggregateFindings().byNode`, passed via `WorkflowDetailsPage` -> `WorkflowExecutionEditor` -> `WorkflowEditor` as an optional prop.
- [ ] Test-first: yes — `BaseNode` with `data.findings={count:3,hasStrict:true}` shows a red "3" top-left and keeps the status border class; without it the DOM is unchanged; `WorkflowEditor` without execution props passes no findings.

### Task 6: Run summary, selection, live updates
**Files:** Create `.../WorkflowDrawer/WorkflowFindings/FindingsSummary.tsx`; modify `WorkflowDrawerList.tsx` (render above the list, expand a collapsed iterator group on programmatic select), `WorkflowDrawer.tsx`, `WorkflowDetailsPage.tsx:46` (pass `setStateId` and normalized store findings); tests.
**Interfaces:** `FindingsSummary({total, nodes, dropped, hasStrict, onSelect})` text "N contract findings on M nodes" plus "N not shown" when `dropped > 0`; error style if strict else warning; `onSelect` picks the first row with a finding from the top, counting rows inside iterator groups, and sets `stateId`.
- [ ] Test-first: yes — strict failure with 100 stored findings and `dropped_count: 5`: node row FAILED, summary "105 contract findings on 1 node" and "5 not shown", no crash when the node has no cards; clicking selects the first finding row inside a collapsed iterator and expands it; a rerender with a new finding in the store updates the summary without remount; provenance link click also expands a collapsed group.
- [ ] Data comes from the existing `useWorkflowData` execution poll via the store; add no poll.

### Task 7: Help text
**Files:** Modify `AdvancedConfigTab.tsx:49-53`, `ContractFields.tsx:33-37`; extend existing tests or add one per file.
- [ ] Test-first: yes — rendered node hint contains "How contract findings on this node are treated.", the warn/strict save-and-run lines, and "Run-time checks apply only when they are enabled on the platform."; workflow hint has the same warn/strict lines and last line under its existing first sentence.
- [ ] Edit both strings in place using the wording of spec Behavior 11.

## Negative-constraint pass

Plain text (Task 3), no second colour table (Task 3), no `state.error` (none planned; failure text via Result as today), no new polling (Task 6), no inference from config (Tasks 1-3 read only findings), no change to editor/read-only/comparison/list/popups/export (Task 5 test, none touched), no subtraction for not-shown (Tasks 1, 6).
