DONE
Commit: 06db0922b
Changed: src/pages/workflows/editor/configPanels/AdvancedConfigTab.tsx, components/ContractFields.tsx, __tests__/AdvancedConfigTab.test.tsx, components/__tests__/ContractFields.hint.test.tsx (new)
Test command: npx vitest run src/pages/workflows/editor/configPanels (RED then GREEN, 133 pass); eslint and tsc clean.
Concerns: Workflow hint keeps its first sentence and adds "Default (warn): same as warn." (replaced the old duplicate line). Hints are tooltips, tested via data-tooltip-content.
