# Technical Research

**Task**: smart-tools toolkit assistants
**Generated**: 2026-10-21
**Research path**: codegraph

---

## 1. Original Context

Review the Smart Tools (EPMCDME-9163) changes introduced in the codemie-dev/codemie backend repo (local clone at /Users/Andrada_Anca/work/codemie-dev/codemie; use git log/grep on it, e.g. commits and files mentioning smart tools / EPMCDME-9163: API schemas, request/response fields, endpoints, config, feature flags) and compare them with the current state of the UI in this repo (/Users/Andrada_Anca/work/codemie-dev/codemie-ui, branch EPMCDME-9163_smart-tool-upgrade-frontend, which already has several EPMCDME-9163 commits: smart-mode behavior, manual toolkit selection non-authoritative, frozen manual picks in every toolkit surface, tests, planning artifacts). Produce a gap analysis: what the backend added/changed, what the UI already covers, what is missing or mismatched (types, API calls, forms, toolkit surfaces, copy). After the report, the user may choose gaps to implement.

Method limit: this agent has no shell, so `git log` on the backend was NOT run. Backend facts below are read from current source via codegraph (backend index at the clone path), not from commit diffs. Which lines belong to EPMCDME-9163 specifically is unconfirmed.

---

## 2. Codebase Findings

### Existing Implementations

Backend (current source, `/Users/Andrada_Anca/work/codemie-dev/codemie`):
- `src/codemie/rest_api/models/assistant.py:643` `AssistantBase`: `smart_tool_selection_enabled: Optional[bool] = False` (line 671), next to `tools_tokens_size_limit: Optional[int]` (670). This is the only persisted/API field found for the feature.
- `src/codemie/agents/langgraph_agent.py:376` `_build_single_agent` passes `tool_selection_enabled=self.smart_tool_selection_enabled` and `tool_selection_limit=self.tool_selection_limit` to `create_smart_react_agent`.
- `src/codemie/agents/smart_react_agent.py:42`: smart path only when `tool_selection_enabled and len(tools) >= config.TOOL_SELECTION_THRESHOLD`; otherwise the standard ReAct agent (all tools). `_bounded_limit` falls back to `config.TOOL_SELECTION_LIMIT`.
- `src/codemie/core/not_given.py`: `NOT_GIVEN` sentinel; `resolve_tool_selection_limit`: `None` = uncapped (smart mode), `<=0` or NOT_GIVEN = default.
- `src/codemie/agents/smart_tool_selector.py:36` `SmartToolSelector`: semantic search via `ToolkitLookupService.get_tools_by_query`; `_apply_provider_ceiling` caps uncapped selection at `config.TOOL_SELECTION_MAX_BOUND_TOOLS`.
- `src/codemie/service/tools/toolkit_service.py:317` `_add_flag_tools`: flag tools are appended to a plain `ToolKit` copy, never to `ToolKitDetails` entries (author/skill toolkits that carry integration settings).
- Tests present: `tests/codemie/agents/test_smart_tool_selection.py` (names include smart_off_uses_legacy_manual_behavior, smart_on_uses_dynamic_runtime_unbounded_selection, uncapped_selection_respects_provider_ceiling, zero_limit_gets_bounded_default_count), `tests/codemie/core/test_not_given.py`.

UI (this repo):
- Spec: `docs/superpowers/specs/smart-tools-ui-behavior.md` (contract: `smart_tool_selection_enabled` single source of truth; unset = false; save always writes a boolean; ON = picks informational, never rewrites stored toolkits, credentials re-sync still runs, no legacy single/manual limit).
- `src/hooks/useToolkitSelection.ts`: `smartToolsEnabled` guards `toggleSingleTool`, `toggleMultiTool`, `toggleAllTools`, `updateToolkitAutoLookup`, `updateToolAutoLookup`; `updateToolkitSetting`/`updateToolSetting` blocked only when `options.recordAutoLookup` is set (so credential re-sync still passes).
- `Toolkits/Toolkit.tsx`: `smartToolsEnabled` disables Select all, tool checkboxes, AutoCredentialsSwitch, IntegrationSelectDropdown, IntegrationSelector.
- `Toolkits/ToolsConfiguration.tsx`, `ExternalToolsSection.tsx`, `MCPToolkit/MCPToolkitForm/MCPToolsSelectionStep.tsx` (prop `smartToolsEnabled`), `Toolkits/PluginToolkit.tsx` (prop `smartToolsEnabled`) all accept the flag. `AssistantForm.tsx` has `tools_tokens_size_limit` in form defaults.
- Tests: `Toolkits/__tests__/ToolkitSmartTools.test.tsx`, `AssistantForm/components/__tests__/ToolsConfiguration.smartMode.test.tsx`, `MCPToolkit/__tests__/MCPToolsSelectionStep.smartTools.test.tsx`, `src/hooks/__tests__/useToolkitSelection.test.ts`; per spec also `SmartToolsToggle.test.tsx`, `SkillForm.smartCopy.test.tsx`, `AssistantDetailsSidebarSections.test.tsx`.

### Architecture and Layers Affected
Backend: REST model (`AssistantBase`) -> agent build (`langgraph_agent`) -> `smart_react_agent` -> `SmartToolSelector` -> `ToolkitLookupService` (Elasticsearch tool index). UI: assistant form (react-hook-form + Yup) -> `ToolsConfiguration` -> `AvailableToolsSection` / `ExternalToolsSection` / `PluginToolkit` / `MCPToolsSelectionStep` -> `Toolkit` -> `useToolkitSelection`; assistant details sidebar; skill form; workflow editor consumers (`VirtualAssistantForm`, `ScriptToolAccessEditor`, `ToolSelector`).

### Integration Points
`ToolsConfiguration` callers: `AssistantForm.tsx`, `skills/components/SkillForm.tsx`, `workflows/editor/configPanels/components/VirtualAssistantForm.tsx`, `ScriptToolAccessEditor.tsx` (+1). Unconfirmed whether each of these passes `smartToolsEnabled`.

### Patterns and Conventions
Prop-drilled `smartToolsEnabled` boolean; guards live in the hook, plus `disabled` in the render. Guides: `.ai-run/guides/patterns/state-management.md`, `components/component-patterns.md`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` present (architecture, components, patterns, testing, quality-gates). Feature-specific: `docs/superpowers/specs/smart-tools-ui-behavior.md`. No EPMCDME-9163 plan/task file found by glob (`docs/superpowers/**/*9163*` empty).

### Architectural Decisions
Spec contract above (single source of truth; ON never rewrites toolkits).

### Derived Conventions
Guard in hook for state mutation, `disabled` on controls, copy per surface in the spec table.

---

## 4. Testing Landscape

### Existing Coverage
See Section 2. Vitest + React Testing Library, projects `unit` and `integration`.

### Testing Framework and Patterns
Per AGENTS.md: only write or run tests when the user asks; run `npm ci` before trusting a gate.

### Coverage Gaps
No tests found within 3 caller hops for `useToolStepConfig`, `ToolSelector`, `AdminToolsCard`; none seen specifically for `PluginToolkit` guards (only reached via `ToolsConfiguration.smartMode.test.tsx`).

---

## 5. Configuration and Environment

### Environment Variables
Backend `config.TOOL_SELECTION_THRESHOLD`, `config.TOOL_SELECTION_LIMIT`, `config.TOOL_SELECTION_MAX_BOUND_TOOLS` (server-side only; exact env names not confirmed). UI: none found for this feature.

### Configuration Files
Backend `customer_config.py` runtime component flags exist; no smart-tools-specific component or feature flag was found. UI: none found (`useFeatureFlag` is used for other features, not Smart Tools).

### Feature Flags and Deployment Concerns
No Smart Tools feature flag located on either side; UI shows the switch unconditionally (unverified in `AssistantForm.tsx`, source gap).

---

## 6. Risk Indicators

Gaps found (facts):
- Backend `tool_selection_limit` is not an assistant field in `AssistantBase`; no UI exposure needed, but `tools_tokens_size_limit` sits beside the flag in both repos and its interaction with smart mode is undocumented.
- Backend gating: smart mode is a no-op below `TOOL_SELECTION_THRESHOLD` tools (all tools bound). UI copy ("assistant chooses tools for each request"; manual picks "ignored") overstates this: below threshold the manual toolkits are the tools actually used. Copy/behavior mismatch to decide on.
- Backend `_add_flag_tools` skips `ToolKitDetails` entries; relevant to how UI displays flag tools next to author toolkits (unconfirmed in UI).
- `PluginToolkit.tsx` and `MCPToolsSelectionStep.tsx`: handlers `handleToggleToolSingle`, `handleToggleTool`, `handleToggleUseAll`, `handleToggleToolMulti` are shown without an in-handler `smartToolsEnabled` guard (the excerpts had elided ranges; the flag may only gate rendering/disabled). Verify; MCP step also keeps `useAllTools` local state and calls `onToolsChange([])` on toggle, which would rewrite stored picks if reachable.
- `PluginToolkit` calls `updateToolSetting(toolkit, tool, setting)` with no `recordAutoLookup`, so the hook guard does not block it in smart mode; `updatePluginToolkit` calls `onToolkitsChange` directly, bypassing the hook.
- `src/pages/workflows/editor/configPanels/components/ToolSelector.tsx` (single-select popup, clears toolkits when MCP chosen) and `AdminToolsCard.tsx`: no smart-mode awareness seen; workflow steps are likely out of scope, unconfirmed.
- AssistantDetails `UserMapping` panel (`UserMapping/components/Toolkit.tsx`) shows per-tool integration selectors with no smart-mode treatment; unconfirmed whether that is desired.

Speculative: a UI control for a smart-mode tool cap would need a new backend request field; none exists today, so it should not be assumed.
Speculative: backend tests named `test_smart_off_uses_legacy_manual_behavior` suggest a legacy single-limit path remains server-side while the UI drops it in ON mode; confirm against the backend commits.
Not verified (needs shell): backend `git log` for EPMCDME-9163, any changed API schema/endpoints beyond `AssistantBase`, `AssistantChatRequest` fields, skills/workflows schemas, and whether the UI `Assistant` type and save payload (`prepareFormData`) include `smart_tool_selection_enabled` as a boolean.

---

## 7. Summary for Complexity Assessment

The backend feature surface found is small: one boolean on `AssistantBase` (`smart_tool_selection_enabled`, default false), consumed in `langgraph_agent` -> `create_smart_react_agent` with an uncapped-limit semantic (`None`), a threshold gate, and a provider ceiling, all server-side config. The UI already implements the contract in `smart-tools-ui-behavior.md` across the form, the details sidebar, the skill form, the shared `Toolkit` component and `useToolkitSelection`, with matching tests.

Remaining gaps are in surface coverage rather than contracts: `PluginToolkit` and `MCPToolsSelectionStep` appear to rely on rendering-level disabling instead of the hook guard, the per-assistant user-mapping panel and workflow tool pickers have no smart-mode handling, and the UI copy does not mention the backend threshold behavior. Expected change surface for a fix is a handful of files under `Toolkits/` plus tests; no new API calls or types are indicated by what was found.

Key risk factor: the backend diff was not inspected (no git access in this run), so additional request/response fields could exist that this report does not list.

---

## 8. External References

The task named the backend clone `/Users/Andrada_Anca/work/codemie-dev/codemie`. It resolved as a codegraph-indexed project (queried read-only; source read through codegraph, not opened with Read). Facts needed: see Section 2 backend bullets (`assistant.py:671`, `smart_react_agent.py:42/220`, `not_given.py:32`, `smart_tool_selector.py:258`, `langgraph_agent.py:376`). Commit history and EPMCDME-9163 diffs: unresolved (no shell).
