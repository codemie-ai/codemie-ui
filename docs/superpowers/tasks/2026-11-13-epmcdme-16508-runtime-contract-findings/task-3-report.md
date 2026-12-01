DONE

Commit: 658421fed
Changed: WorkflowDrawer/WorkflowFindings/{FindingCard.tsx,FindingsGroup.tsx,provenanceText.ts,__tests__/FindingsGroup.test.tsx,__tests__/provenanceText.test.ts}; WorkflowDrawer.tsx (optional props); WorkflowDrawerState/WorkflowDrawerState.tsx (all under src/pages/workflows/details/).
Test: npx vitest run --project unit src/pages/workflows/details (236 passed; new 12 RED then GREEN). Typecheck, eslint, pre-commit pass.

Concerns: provenance ignores overwrittenBy (Behavior 8 has no text for it). The group also renders in the start-node view (input only).

Signatures:
- provenanceText(p: RuntimeProvenance): {kind:'removed'|'expected'|'none'|'unavailable', segments: ({text}|{node})[]}
- FindingsGroup({check:'input'|'output', findings: RuntimeFinding[], states?: Parameters<typeof findLatestRun>[1], onSelectNode?(stateRecordId: string)}) - returns null when no finding of that check; strict first.
- FindingCard({finding, resolveNode?(name): string|null, onSelectNode?})
- New optional props: WorkflowDrawer {findings?: RuntimeFinding[] (of the selected row), onSelectNode?(stateId)}; WorkflowDrawerState {findings?, states?, onSelectNode?}. WorkflowDrawer derives states from its states plus their items and passes them down. Task 6 must pass the selected row's findings and a selection handler that expands collapsed groups.
