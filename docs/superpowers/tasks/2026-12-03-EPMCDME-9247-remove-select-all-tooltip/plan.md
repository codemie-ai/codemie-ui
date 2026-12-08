# EPMCDME-9247 Implementation Plan: remove the "Select all" tooltip for CodeAnalysisToolkit and CodeExplorationToolkit

Source spec: `docs/superpowers/tasks/2026-12-03-EPMCDME-9247-remove-select-all-tooltip/spec.md`
Commit per task using the repository's existing convention. Do not commit `__local_mock__.ts` or `.gitignore`.

## Scope and design

- `Toolkit.tsx` gets an optional boolean prop `hideSelectAllTooltip?: boolean`, default `false`. It contains no toolkit names.
- The Select-all `Checkbox` uses `hint={hideSelectAllTooltip ? undefined : 'Select all tools'}`. Only the `hint` prop changes; `label`, `id`, `checked`, `mixed`, `disabled`, `onChange` stay as they are.
- `ExternalToolsSection.tsx` passes `hideSelectAllTooltip={['CodeAnalysisToolkit', 'CodeExplorationToolkit'].includes(toolkit.toolkit)}` inside `renderContent`. That is the only place the two ids appear.
- `AvailableToolsSection` and other callers do not pass the prop and keep the tooltip.
- Hidden ids: `CodeAnalysisToolkit`, `CodeExplorationToolkit` (backend ids, per the approved spec).

Risk carried from AR-1 (accepted by the user): the backend id values are not yet confirmed from a live response. The test fixtures use these literals.

## Task 1: `hideSelectAllTooltip` prop in Toolkit.tsx

- Files: `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx` (props interface around line 45, component signature around line 78, Select-all `Checkbox` around line 203), and a test file under `Toolkits/__tests__/`.
- Add `hideSelectAllTooltip?: boolean` to `ToolkitProps` and destructure it with default `false`.
- Change the Select-all `Checkbox` hint to `hint={hideSelectAllTooltip ? undefined : 'Select all tools'}`.
- Do not add any toolkit name to `Toolkit.tsx`. Do not modify `Checkbox`, `TooltipButton`, `AvailableToolsSection`, `ExternalToolsSection`, `ToolkitsPanelLayout`, or `useToolkitSelection`.

Test-first: yes — a new unit test renders `Toolkit` with `hideSelectAllTooltip` unset and with `hideSelectAllTooltip={true}`. It asserts that the tooltip button is rendered when unset or `false` and not rendered when `true`, while `getByRole('checkbox', { name: /Select all/i })` still resolves and clicking it calls `toggleAllTools`. The `true` case fails before the change because the tooltip is always rendered.

## Task 2: Integration in ExternalToolsSection.tsx

- Files: `src/pages/assistants/components/AssistantForm/components/Toolkits/ExternalToolsSection.tsx` (`renderContent`, around line 154), and a test file under `Toolkits/__tests__/` (extend `ExternalToolsSection.smartTools.test.tsx` or add a sibling).
- Change `renderContent` to pass `hideSelectAllTooltip={['CodeAnalysisToolkit', 'CodeExplorationToolkit'].includes(tk.toolkit)}` to `<Toolkit />`.
- Do not change any other prop, the search, the layout or `ToolkitsPanelLayout`.

Test-first: yes — a test renders `ExternalToolsSection` with an `is_external: true` toolkit whose id is `CodeAnalysisToolkit`, and another with `CodeExplorationToolkit`, and asserts neither shows the "Select all tools" tooltip. It fails before the change because the tooltip is shown for every toolkit.

## Task 3: Regression coverage for the toolkits that keep the tooltip

- Files: the same `Toolkits/__tests__/` test files as Tasks 1 and 2.
- Cover:
  - (a) an `is_external` toolkit with another id (for example `SharePointToolkit`, as a fixture) keeps the "Select all tools" tooltip when rendered by `ExternalToolsSection`;
  - (b) an internal (non-external) toolkit with id `CodeAnalysisToolkit`, rendered through the Available Tools path (`AvailableToolsSection`), keeps the tooltip;
  - (c) the checkbox is disabled under `smartToolsEnabled` for a target toolkit (`CodeAnalysisToolkit` via `ExternalToolsSection`), as before.
- Existing `ToolsConfiguration.smartMode.test.tsx` (checkbox found by `/Select all/i`) must still pass.

Test-first: yes — a failing test asserts the tooltip is present for (a) and (b). It fails against a `renderContent` that passes `hideSelectAllTooltip` for every toolkit, which shows the gate is exercised.

## Negative-constraint pass

- Spec: do not change `Checkbox`, `TooltipButton`, `AvailableToolsSection`, `ToolkitsPanelLayout`, `useToolkitSelection`. Honoured: Tasks 1 and 2 edit only `Toolkit.tsx` and `ExternalToolsSection.tsx`.
- Spec: no toolkit names in `Toolkit.tsx`. Honoured: Task 1 adds a boolean prop; the ids appear only in `ExternalToolsSection.tsx` (Task 2).
- Spec: no other per-toolkit configuration in `Toolkit`. Honoured: the only new prop is `hideSelectAllTooltip`.
- Spec: do not edit `.gitignore` or `__local_mock__.ts`; no mock or debug code. Honoured: neither file appears in any task.
- Spec: keep the "Select all" label visible, functional and aligned. Honoured: only the `hint` prop changes.
- Spec: no backend or ticket-data change. Honoured: no task touches backend data.
