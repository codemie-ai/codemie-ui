DONE

Commit: 37f16d4a3 (EPMCDME-16508: Show runtime findings count on execution canvas nodes)

Changed paths (18, matches git show --stat): WorkflowDetailsPage.tsx, details/WorkflowExecutionEditor.tsx, editor/WorkflowEditor.tsx, editor/hooks/useWorkflowEditorExecution.ts, editor/nodes/{common.ts, BaseNode.tsx, IteratorNode.tsx, NodeFindingsCount.tsx (new), Assistant/Conditional/Custom/SubWorkflow/Switch/Tool/TransformNode.tsx}, tests: nodes/__tests__/nodeOutline.test.tsx, nodes/__tests__/IteratorNode.test.tsx, editor/__tests__/WorkflowEditor.test.tsx.

Test command: npx vitest run src/pages/workflows (RED first: 4 failing, then GREEN EXIT=0). Final run: 112 files / 1162 tests passed (the earlier pre-lint run showed 113/1164; likely another agent's concurrent file change, not mine). tsc --noEmit and eslint on changed files clean; pre-commit passed.

Concerns: the seven finding-capable node components (Assistant, Conditional, Custom, SubWorkflow, Switch, Tool, Transform) each got a one-line findings={data.findings} pass-through, beyond the listed files, since each calls BaseNode with explicit props. Start/End nodes get none. The badge is a numeric chip (NodeFindingsCount, absolute -top-2.5 left-3), not the "N findings" text of FindingsCountBadge; colours come from ISSUE_SEVERITY.

Interfaces for Task 6:
- Type NodeFindings = {count:number; hasStrict:boolean} exported from src/pages/workflows/editor/nodes/NodeFindingsCount.tsx.
- Optional prop findingsByNode?: Map<string, NodeFindings> on WorkflowExecutionEditor, WorkflowEditor, and useWorkflowEditorExecution params. NodeExecutionData gains findings?; applied only when execution is enabled. CommonNodeProps.data.findings?, BaseNode prop findings?.
- WorkflowDetailsPage now destructures executionFindings from useSnapshot(workflowExecutionsStore) and computes, right after extendedStates: const findingsByNode = useMemo(() => aggregateFindings([...executionFindings], extendedStates).byNode, [executionFindings, extendedStates]); passed to <WorkflowExecutionEditor findingsByNode={findingsByNode} />. Task 6 can reuse by changing that to keep the whole aggregate (nodesWithFindings, total) rather than only .byNode.
