# EPMCDME-9247: Remove the duplicated "Select all" tooltip for CodeAnalysis and CodeExploration

## Context

On the assistant create and edit pages, each toolkit panel in the Tools configuration shows a "Select all" checkbox. Its `Checkbox` also renders an info tooltip with the text "Select all tools" (`src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`, hint prop on the Select-all `Checkbox`). The tooltip repeats the label. The shared `Toolkit` component renders this block for both the External Tools section and the Available Tools section, so the tooltip appears in every toolkit panel today.

This change removes the tooltip for two external toolkits only. The label, its behaviour and its layout stay as they are.

## Design

The decision of which toolkits hide the tooltip lives in `ExternalToolsSection.tsx`, not in `Toolkit.tsx`:

- `Toolkit.tsx` gets an optional boolean prop `hideSelectAllTooltip?: boolean` (default `false`). When `true`, the Select-all `Checkbox` is rendered without the `hint` prop, that is `hint={hideSelectAllTooltip ? undefined : 'Select all tools'}`. `Toolkit.tsx` contains no toolkit name.
- `ExternalToolsSection.tsx` passes `hideSelectAllTooltip={['CodeAnalysisToolkit', 'CodeExplorationToolkit'].includes(toolkit.toolkit)}` inside `renderContent`, where `<Toolkit />` is rendered.
- `AvailableToolsSection` and every other caller do not pass the prop, so they keep the default `false` and the tooltip.

Because `ExternalToolsSection` renders only toolkits with `is_external === true`, the rule "external AND one of the two ids" holds by construction. The runtime behaviour is the same as a gate inside `Toolkit.tsx` that checks `is_external` and the ids.

## Scope

Toolkits rendered by `ExternalToolsSection` whose `toolkit.toolkit` is one of:

- `CodeAnalysisToolkit`
- `CodeExplorationToolkit`

For these two toolkits, the "Select all" checkbox is rendered without the `hint` prop. The `Checkbox` label, `id`, `disabled` state (driven by `smartToolsEnabled`) and `toggleAllTools` handler are unchanged.

Every other toolkit keeps `hint="Select all tools"`. This includes other external toolkits and all toolkits in the Available Tools section.

Technical analysis, Section 2, confirms that `Checkbox` renders the label independently of `hint` (`src/components/form/Checkbox.tsx:97-110`), and that the `hint` node is only a trailing child of the flex wrapper (`Checkbox.tsx:75`).

## Acceptance criteria

1. For a toolkit rendered by `ExternalToolsSection` with toolkit id `CodeAnalysisToolkit` or `CodeExplorationToolkit`, the "Select all" checkbox renders with no "Select all tools" tooltip button.
2. For the same two toolkits, the checkbox is still labelled "Select all", is still reachable by its accessible name, and toggles all of the toolkit's tools when clicked.
3. For the same two toolkits, the checkbox is disabled when `smartToolsEnabled` is true, as it is today.
4. For the same two toolkits, the label and checkbox are aligned as before. Visual check at the same viewport width before and after.
5. For every other external toolkit rendered by `ExternalToolsSection`, the "Select all" checkbox keeps its "Select all tools" tooltip.
6. For every toolkit in the Available Tools section (`AvailableToolsSection.tsx`), the "Select all" checkbox keeps its tooltip, including a toolkit whose id is `CodeAnalysisToolkit` or `CodeExplorationToolkit`.
7. `Toolkit.tsx` with `hideSelectAllTooltip` unset or `false` renders the tooltip; with `true` it does not. No toolkit name appears in `Toolkit.tsx`.
8. Existing tests that find the checkbox by name (for example `ToolsConfiguration.smartMode.test.tsx:114-122`) still pass.
9. The diff touches only `Toolkit.tsx`, `ExternalToolsSection.tsx` and their tests. No change to `Checkbox`, `TooltipButton`, `.gitignore`, or `__local_mock__.ts`. No debug or mock code is added.

## Non-goals

- Changing the tooltip for any toolkit other than `CodeAnalysisToolkit` and `CodeExplorationToolkit`.
- Changing `AvailableToolsSection`, `ToolkitsPanelLayout`, `Checkbox` or `TooltipButton`.
- Changing `ExternalToolsSection` beyond the `hideSelectAllTooltip` prop in `renderContent`.
- Changing the behaviour of "Select all", `toggleAllTools`, `useToolkitSelection`, or the smart tools logic.
- Editing, using or committing `__local_mock__.ts`. It is not a source of truth.
- Editing `.gitignore`.
- Renaming toolkit ids or changing backend data.
- Adding any other per-toolkit configuration to `Toolkit` beyond the boolean `hideSelectAllTooltip` prop.

## Decisions

- Gate the hint removal on the two toolkit ids (`CodeAnalysisToolkit`, `CodeExplorationToolkit`) with `is_external` true, over gating on `is_external` alone, which would also remove the tooltip from other external toolkits — user
- Use the exact backend ids `CodeAnalysisToolkit` and `CodeExplorationToolkit`, over the display names `CodeAnalysis` and `CodeExploration` — user
- Keep the "Select all" label and its behaviour unchanged, over moving the label into the tooltip or removing the control — user
- Expose the hide decision to `Toolkit.tsx` as a boolean prop, and compute the id list in `ExternalToolsSection.tsx`, so `Toolkit.tsx` contains no toolkit names. Over a hardcoded id set in `Toolkit.tsx` — user (design sync)
- Leave the tooltip in the Available Tools section, over removing it for all toolkits — user

## Open risks

- Removing the hint also removes the screen-reader description of the "Select all" checkbox for these two toolkits (`TooltipButton.tsx:49-66`). This is an accessibility-visible change accepted with the scope decision above. It is not a regression for the label, which keeps its accessible name.
- Layout after removing the hint node (`Checkbox.tsx:75`) has not been verified in a browser. Acceptance criterion 4 covers it.
- The toolkit ids are taken from the user's confirmation, not from live backend data in this run. If the backend returns different ids, the tooltip stays and the change has no effect.
- The `is_external` condition is enforced by `ExternalToolsSection`, not by `Toolkit.tsx`. If another component later passes `hideSelectAllTooltip` for internal toolkits, the tooltip would be hidden there too. Covered by the regression test in plan Task 3.
- `__local_mock__.ts` is present in the working tree and its git tracking status was not checked in this run. It must not be committed.
- No existing test asserts the presence or absence of the "Select all tools" tooltip. New tests are needed for criteria 1, 5, 6 and 7.
