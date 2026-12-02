# Smart Tools UI behavior

Scope: the frontend contract for `smart_tool_selection_enabled` on assistants (EPMCDME-9163).

## Contract

- Smart Tools only takes effect when the platform flag `features:smartToolSelection` (backend `TOOL_SELECTION_ENABLED`, default off) is on; the backend runs manual picks otherwise. With the flag off the form hides the switch and info text, tools are never frozen, and the details sidebar hides the `Smart Tools` row. The stored value is kept and still saved.
- With the flag on, `smart_tool_selection_enabled` is the single source of truth for display and behavior.
- Unset is treated as `false` (OFF). Saving an assistant always writes a boolean, never `undefined`.
- ON: the assistant narrows to the tools it finds relevant per request, from available tools and skills. Manual picks do not control which are used. There is no tool-count threshold: the old limit of 3 applies to OFF only. If no relevant tools are found (empty query, failed lookup, nothing above the similarity cutoff), the assistant's configured tools and skills are used. Source: backend `docs/superpowers/specs/smart-tools-runtime-behavior.md` (EPMCDME-9163).
- OFF: manual tool selection works as before.
- Switching ON then OFF restores the prior manual picks. ON mode never rewrites stored toolkits.
- ON mode still refreshes credentials on existing selections (settings re-sync). It never adds or removes tools.
- ON mode keeps the integration dropdowns editable, like the Plugin panel: a pick is saved on tools that are already selected, without recording an automatic-lookup decision. The Automatic Credentials Lookup switches stay disabled.
- ON mode applies no legacy single-tool or manual selection limit in the assistant form.

## Copy per surface

| Surface | ON | OFF |
| --- | --- | --- |
| Assistant details sidebar, `TOOLS & CAPABILITIES` | `Smart Tools: ON` | `Smart Tools: OFF` |
| Assistant form switch | "Enable Smart Tools selection" (checked) with info text: the assistant narrows to the tools it finds relevant per request, from available tools and skills; picks made here do not control which are used; if no relevant tools are found the configured tools are used | "Enable Smart Tools selection" (unchecked) with the same info text |
| Tools configuration, top of section | Info line: Smart Tools is on; the assistant narrows to relevant tools per request, and if none are found the configured tools are used; picks made here do not control which are used; tool selection stays visible but cannot be changed | No line |
| Tool checkboxes, Select all, Automatic Credentials Lookup switches | Visible, disabled | Enabled |
| Skill form, tools step | "When Smart Tools selection is enabled, the assistant narrows to the tools it finds relevant for each request." | Same copy, first sentence applies |
| Help page | No Smart Tools copy; unchanged | n/a |

## Scenario table

| Scenario | UI state expected | Test name |
| --- | --- | --- |
| 1. Details sidebar shows ON | `Smart Tools:ON` in the sidebar | `Scenario 1: shows Smart Tools ON in details sidebar` (AssistantDetailsSidebarSections.test.tsx) |
| 2. No legacy limit in smart mode | Select all rendered; no single-selection layout | `Scenario 2: applies no legacy selection limit in smart mode` (ToolsConfiguration.smartMode.test.tsx) |
| 3. Manual toggles ignored in smart mode | Toggles disabled; click leaves selection unchanged | `Scenario 3: ignores manual tool toggles in smart mode` (ToolsConfiguration.smartMode.test.tsx) |
| 4. OFF preserves manual selection | Clicks mutate selection as before | `Scenario 4: preserves manual selection behavior when smart mode is OFF` (ToolsConfiguration.smartMode.test.tsx, useToolkitSelection.test.ts) |

Other behavior covered by unit tests: edit hydration of the switch (SmartToolsToggle.test.tsx), smart-mode hook guards and re-sync (useToolkitSelection.test.ts), and skill tool copy (SkillForm.smartCopy.test.tsx).

## Surfaces without smart-mode handling

- Workflow `ToolSelector.tsx` (`src/pages/workflows/editor/configPanels/components/`): not applicable. Workflow steps carry no `smart_tool_selection_enabled`, and the backend flag lives on assistants only. The picker is a single-selection, explicit tool binding for a step, so it renders `ToolsConfiguration` without the `smartToolsEnabled` prop on purpose.
- Assistant details `UserMapping/components/Toolkit.tsx`: not applicable. It maps the end user's credentials to existing tools and never adds or removes tools, which smart mode still permits (credential re-sync).
