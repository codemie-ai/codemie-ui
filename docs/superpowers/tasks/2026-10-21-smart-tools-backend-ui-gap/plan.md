# Smart Tools backend/UI gap closure Implementation Plan

**Goal:** Freeze manual picks in Plugin/MCP handlers in smart mode, make Smart Tools copy match backend behavior, and record per-surface decisions for workflow and user-mapping surfaces.

**Architecture:** Prop-drilled `smartToolsEnabled`; guards in handlers (not only `disabled`), as in `src/hooks/useToolkitSelection.ts`. No new API, types or dependencies. Commit per task using the repository's existing convention (ticket EPMCDME-9163). Test only changed behavior; run `npm ci` before trusting a gate.

**Verified lookups:** In `PluginToolkit.tsx` and `MCPToolsSelectionStep.tsx` smart mode only sets `disabled` on checkboxes; no handler checks the flag. MCP `handleToggleUseAll` calls `onToolsChange([])`. Credential re-sync (`updateToolSetting`, `updateToolkitSetting` from IntegrationSelector) changes settings only and must stay allowed per `docs/superpowers/specs/smart-tools-ui-behavior.md`.

## Task 1: Guard PluginToolkit pick handlers

**Files:** `src/pages/assistants/components/AssistantForm/components/Toolkits/PluginToolkit.tsx:123-167`; test `Toolkits/__tests__/PluginToolkit.smartTools.test.tsx` (new, mirror `MCPToolsSelectionStep.smartTools.test.tsx`).

Test-first: yes — with `smartToolsEnabled` and a selected toolkit, invoking the use-all, single and multi toggles never calls `onToolkitsChange`; with the flag off they do; `updateToolSetting` still fires on integration change in smart mode.

- [ ] Early-return on `smartToolsEnabled` in `handleToggleUseAll`, `handleToggleToolSingle`, `handleToggleTool`, and inside `updatePluginToolkit` (single writer for picks). Leave `updateToolSetting`/`updateToolkitSetting` calls untouched (credential re-sync).
- [ ] Test the handlers by forcing the click on the disabled checkbox (fireEvent on the input) so the guard, not `disabled`, is what is exercised.

## Task 2: Guard MCPToolsSelectionStep pick handlers

**Files:** `.../MCPToolkit/MCPToolkitForm/MCPToolsSelectionStep.tsx:97-119`; extend `MCPToolkit/__tests__/MCPToolsSelectionStep.smartTools.test.tsx`.

Test-first: yes — in smart mode, firing change on "Use all available tools" and on tool checkboxes (single and multi) never calls `onToolsChange` and does not flip `useAllTools` status text.

- [ ] Early-return on `smartToolsEnabled` at the top of `handleToggleUseAll`, `handleToggleToolSingle`, `handleToggleToolMulti` (before `setUseAllTools`, so local state stays frozen as well).

## Task 3: Reword Smart Tools copy to match backend

**Files:** `AssistantForm.tsx:866-875` (switch info text); `Toolkits/ToolsConfiguration.tsx:243-247` (info line); `src/constants/skills.ts:110-112`; spec table in `docs/superpowers/specs/smart-tools-ui-behavior.md` (contract line 9 and copy table); existing copy assertions in `ToolsConfiguration.smartMode.test.tsx`, `SmartToolsToggle.test.tsx`, `SkillForm.smartCopy.test.tsx`.

Test-first: yes — update the existing copy assertions to the new strings first and watch them fail.

- [ ] Re-read backend semantics in `/Users/Andrada_Anca/work/codemie-dev/codemie` with Grep (`smart_react_agent.py`, `smart_tool_selector.py`, `toolkit_service.py`, config for `TOOL_SELECTION_THRESHOLD`, `TOOL_SELECTION_MAX_BOUND_TOOLS`); implementer has a shell, so also run `git log --grep EPMCDME-9163` there to confirm universe (lookup tools + skills with author integration settings), flag-tool handling, supervisor cap and ceiling.
- [ ] Rewrite copy so it says: when enabled and the assistant has enough tools, it narrows to the tools it finds relevant per request (from available tools and skills), and picks made here do not control which are used; below the backend threshold all configured tools are used. Do not state exact numbers (server config), do not claim picks are "ignored" outright, do not claim the assistant sees every tool. Keep sidebar `Smart Tools: ON/OFF` unchanged. Mirror the final strings in the spec.

## Task 4: Record per-surface decisions for workflow and user-mapping

**Files:** `docs/superpowers/specs/smart-tools-ui-behavior.md` (add "Surfaces without smart-mode handling").

Test-first: no — documentation only.

- [ ] Workflow `ToolSelector.tsx` (`src/pages/workflows/editor/configPanels/components/`): not applicable. Workflow steps carry no `smart_tool_selection_enabled`; the picker is a single-selection, explicit tool binding for a step, and it is not backed by the assistant flag. Record that it renders `ToolsConfiguration` without the prop on purpose.
- [ ] Assistant details `UserMapping/components/Toolkit.tsx`: not applicable. It maps the end user's credentials to existing tools and never adds or removes tools, which the spec says smart mode still permits (credential re-sync). Record this.
- [ ] If Task 3 lookups show the backend applies smart mode to workflow assistants, return to the caller rather than adding the flag.

## Self-review

- Acceptance: gaps 1 (Tasks 1-2), 2 (Task 3), 3 (Task 4) covered.
- negative-constraints: "do not add dependencies" and "no new API contract or types" honored (no task touches `src/types` or `package.json`); "tests only for changed behavior" honored (Tasks 1-3 only); "without overclaiming" honored in Task 3 wording rules; credential re-sync must not be blocked honored in Task 1.
