DONE_WITH_CONCERNS

Commit: bdc9df06a

Changed: WorkflowDetailsPage.tsx, WorkflowDrawer.tsx, WorkflowDrawerList.tsx, WorkflowDrawerListItem.tsx, WorkflowDrawerList.test.tsx, new FindingsSummary.tsx + test, aggregateFindings.ts (added findingsForRecord export).

Test command: npx vitest run src/pages/workflows src/utils/workflowEditor (154 files, 2042 passed). tsc and eslint clean.

Concerns:
- Summary total = max(findingsTotal, stored count), not findingsTotal alone, so findings arriving without a total still count.
- Hidden-row expansion is an effect in ListItem on "selected stateId is a child"; re-clicking the summary when that child is already selected but its group was manually collapsed does not re-expand.
- No page-level test for the strict-failure/100-stored scenario; covered at list level (summary 105 + 5 not shown, no row selection when no row has findings).
