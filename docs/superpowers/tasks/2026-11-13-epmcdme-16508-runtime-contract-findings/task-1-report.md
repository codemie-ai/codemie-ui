DONE

Commit: 646aee421
Changed: src/types/entity/workflow.ts, src/utils/workflowEditor/helpers/executions/normalizeFindings.ts, src/store/workflowExecutions.ts, tests: executions/__tests__/normalizeFindings.test.ts, src/store/__tests__/workflowExecutions.getExecution.test.ts
Test command: npx vitest run <files> (RED seen first, GREEN: full src/store/__tests__ + new test 854 passed). typecheck, eslint on changed files, pre-commit hook all passed.
Concerns: none. Unknown check/mode values default to 'input'/'warn'. Missing string fields become ''. Findings reset in removeExecution and createWorkflowExecution via new resetFindings().
Interfaces:
- RuntimeFinding, RuntimeProvenance in @/types/entity/workflow (as specified; field optional)
- normalizeFindings(raw: unknown): {findings, total, dropped} from @/utils/workflowEditor/helpers/executions/normalizeFindings
- store: executionFindings, findingsTotal, findingsDropped, resetFindings()
- WorkflowExecution: optional findings?: unknown[], findings_total?, dropped_count?
