DONE

Commit: 721a31efa
Changed: src/components/FindingsCountBadge/{FindingsCountBadge.tsx,index.ts,__tests__/FindingsCountBadge.test.tsx}; src/pages/workflows/details/WorkflowDrawer/WorkflowDrawerList/{WorkflowDrawerList.tsx,WorkflowDrawerListItem.tsx,__tests__/WorkflowDrawerList.test.tsx,__tests__/WorkflowDrawerListItem.test.tsx}
Test cmd: npx vitest run src/components/FindingsCountBadge src/pages/workflows/details/WorkflowDrawer (EXIT=0, 10 files / 91 tests). tsc and eslint clean; pre-commit passed.
Concerns: badge tests were written alongside the component so were not observed RED (item tests were RED first). Chip colour: border from ISSUE_SEVERITY borderClass, text text-error / text-aborted-primary.
New props:
- FindingsCountBadge({count, hasStrict, className?})
- WorkflowDrawerList: findingsByRecord?: Map<string,{count,hasStrict}> keyed by state record id (own rows; iterator row sum is computed inside the list from its items). Pass aggregateFindings(...).byStateRecord.
- WorkflowDrawerListItem: findings?: {count,hasStrict}; findingsByRecord? (for nested child rows).
