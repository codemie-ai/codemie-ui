DONE
Commit: dd4208bbe
Changed: src/utils/workflowEditor/helpers/executions/{aggregateFindings.ts,findLatestRun.ts} and __tests__/{aggregateFindings,findLatestRun}.test.ts
Test: npx vitest run --project unit <the two test files> (RED: modules missing; GREEN: 10 passed). eslint and tsc clean; pre-commit passed.
Concerns: iterationKey format is unverified against the backend; the join matches it against state.name or String(iteration_number); empty key matches a row with no iteration_number (first match only). Not exported from index.ts.
Signatures:
export type FindingCount = { count: number; hasStrict: boolean }
export interface FindingsAggregate { byStateRecord: Map<string,FindingCount>; byNode: Map<string,FindingCount>; nodesWithFindings: number; total: number }
aggregateFindings(findings: RuntimeFinding[], states: Pick<ExtendedWorkflowExecutionState,'id'|'name'|'resolvedId'|'iteration_number'>[]): FindingsAggregate
findLatestRun(nameOrId: string, states: Pick<ExtendedWorkflowExecutionState,'id'|'name'|'resolvedId'|'started_at'>[]): string | null
Note: byStateRecord is own-row only; iterator rows must sum their items.
