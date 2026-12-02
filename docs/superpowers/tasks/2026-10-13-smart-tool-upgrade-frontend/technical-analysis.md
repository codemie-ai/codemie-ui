# Technical Research

**Task**: assistant form smart tools toggle details sidebar tools configuration
**Generated**: 2026-10-13
**Research path**: codegraph

---

## 1. Original Context

Jira ticket EPMCDME-9163 (frontend), implemented per the existing plan at /Users/Andrada_Anca/work/codemie-dev/codemie-ui/docs/superpowers/plans/2026-10-13-smart-tool-upgrade-frontend.md. Read that plan for full requirements.
Goal: Expose Smart Tools state clearly in assistant details, restore Smart Tools toggle control in assistant configuration, and ensure manual tool-picking UI is non-authoritative when Smart Tools is ON.
Global constraints: Assistant details right-side info bar must show Smart Tools ON/OFF state. When Smart Tools is ON, manual tool selection in UI is informational only. Smart Tools ON should not enforce legacy manual selection limits in UI. When OFF, existing manual-selection experience remains intact. Behavior changes must be covered by tests.
Field: smart_tool_selection_enabled (boolean) drives both display and behavior. Existing assistants with smart_tool_selection_enabled=true must hydrate in the correct UI state.
Key files named in the plan: src/pages/assistants/components/AssistantForm/AssistantForm.tsx, src/pages/assistants/components/AssistantForm/components/ (ToolsConfiguration), src/types/entity/assistant.ts, and the assistant details sidebar.

---

## 2. Codebase Findings

### Existing Implementations
- `src/types/entity/assistant.ts` — `Assistant.smart_tool_selection_enabled?: boolean` (line 134); the create/update DTO also carries `smart_tool_selection_enabled?: boolean` (around line 481). `AssistantToolkit` (225) and `Tool` (236) carry `auto_credentials_lookup?` but no smart-mode field.
- `src/store/utils/assistants.ts` — `transformAssistantToCreateDTO` passes `smart_tool_selection_enabled` through unchanged (line 96).
- `src/store/assistants.ts` — `normalizeAssistant` (210) spreads `raw`, so the flag survives `getAssistant` (467) and `getAssistantBySlug` (477).
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` — main form (`forwardRef`, line 219). Existing `Controller` blocks include `tool_call_policy` and `allow_override` (renderRequireConfirmation, 497-536). Codegraph did not locate a `smart_tool_selection_enabled` Controller in this file.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx` — `ToolsConfiguration` (75). Props (50-73) have no smart-mode prop. Has `singleToolSelection` (80); toolkit toggle becomes `toggleSingleTool` when it is set (203). Contains a settings-sync effect (166-193) that calls `onToolkitsChange` whenever `settings` changes, independent of user clicks.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx` — per-toolkit panel (`Toolkit`, 59). "Select all" checkbox (161-171) and per-tool checkboxes; auto-lookup toggles derived from form data (127-138).
- `src/pages/assistants/components/AssistantForm/components/Toolkits/PluginToolkit.tsx` — `updatePluginToolkit` (120) drops the toolkit when its tools list is empty.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/MCPToolkitForm/MCPToolsSelectionStep.tsx` — `MCPToolsSelectionStep` (51) with `singleToolSelection` prop (48). Status text (84-92); Save disabled when `!useAllTools && !selectedTools.length` (320-324).
- `src/hooks/useToolkitSelection.ts` — `useToolkitSelection` (41) exposes `toggleSingleTool` (71), `toggleMultiTool` (97), `toggleAllTools` (118), `updateToolkitAutoLookup` (184), `updateToolAutoLookup` (204). Used by `ToolsConfiguration` and `ExternalToolsSection` (5 callers).
- `src/pages/assistants/components/AssistantDetails/components/AssistantDetailsSidebarSections.tsx` — `AssistantDetailsSidebarSections` (70). Sections rendered so far: `OVERVIEW` (156), `ACCESS LINKS` (181), then further sections. Used by `AssistantDetails.tsx` and `AssistantDetailsEmbedded.tsx`.
- `src/components/details/DetailsProperty/DetailsProperty.tsx` — returns `null` when `!value && !children` (28), so a boolean `false` value would hide the row.
- `src/components/details/DetailsSidebar/components/DetailsSidebarSection.tsx` — section wrapper with `headline` (26).
- `src/components/form/Switch/Switch.tsx` — `Switch` (40): `role="switch"` input, `label`, `value`, `onChange`, `hint`, `error`, `disabled`. 35 callers.

### Architecture and Layers Affected
- **Form layer**: `AssistantForm.tsx` (react-hook-form, Yup) → `ToolsConfiguration` → `Toolkit` / `PluginToolkit` / `MCPToolkit` sub-forms.
- **Hook layer**: `useToolkitSelection` owns the toolkit mutations.
- **Store/DTO layer**: `store/assistants.ts` (hydration via `normalizeAssistant`) and `store/utils/assistants.ts` (save DTO).
- **Details view layer**: `AssistantDetailsSidebarSections` plus the shared `DetailsSidebar*` primitives.
- **Direct consumers of `ToolsConfiguration`**: `SkillForm.tsx`, `AssistantForm.tsx`, `VirtualAssistantForm.tsx`, `ScriptToolAccessEditor.tsx`, `ToolSelector` (5 callers).

### Integration Points
- `ToolsConfiguration` is shared by skill and workflow surfaces, not only assistants. Any new prop must default to current behaviour.
- `useToolkitSelection` is also used by `ExternalToolsSection`.
- Details sidebar is rendered by two hosts (full page and embedded side panel).
- Chat configuration (`ChatConfigAssistantForm.tsx`) reuses `AssistantForm` with `isChatConfig`.

### Patterns and Conventions
- Controlled inputs via `Controller` (form-patterns guide); `Switch` is the existing boolean control.
- Derived UI state (auto-lookup) is read from form data rather than local state; the code comments say this is so hydrated values appear correctly on mount.
- Single-tool mode is a separate code path (`singleToolSelection`) that replaces the selection rather than appending.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/patterns/form-patterns.md` — RHF + Yup, `Controller` for form components, pass explicit `value`/`onChange`/`error` to leaf components, form component over 300 lines should be split.
- `.ai-run/guides/testing/testing-patterns.md` — Vitest + RTL; `*.test.tsx` runs in the `unit` project, tests live in `__tests__/` beside source; unit setup mocks `useSnapshot` and `@/utils/api`.
- Other guides exist under `.ai-run/guides/` (components, styling, state management) but were not read; not judged relevant to this scope.

### Architectural Decisions
- The plan (Task 3) decides that OFF mode must not change stored toolkit payload semantics. No ADR for smart tools was found.

### Derived Conventions
- Test files follow `src/**/__tests__/*.test.tsx` and `src/hooks/__tests__/*.test.ts`.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarSections.test.tsx` — exists.
- `src/hooks/__tests__/useToolkitSelection.test.ts` — exists.
- `src/pages/workflows/details/__tests__/AssistantNodePanel.test.tsx` — covers the details main sections through the workflow panel.
- `src/store/__tests__/assistants.test.ts` — covers `normalizeAssistant`.

### Testing Framework and Patterns
- Vitest with React Testing Library (testing-patterns guide). Plan commands use `npx vitest run --project unit <file>`.
- Unit setup mocks `useSnapshot`, so store-backed components need explicit store setup in tests.

### Coverage Gaps
- No test file exists for the Smart Tools toggle in the form (`SmartToolsToggle.test.tsx`, planned new).
- No test file exists for smart-mode `ToolsConfiguration` (`ToolsConfiguration.smartMode.test.tsx`, planned new). Codegraph found no existing test linked to `ToolsConfiguration`.
- `AssistantForm` has no Smart Tools hydration test.

---

## 5. Configuration and Environment

### Environment Variables
- None found specific to smart tools.

### Configuration Files
- None found specific to smart tools.

### Feature Flags and Deployment Concerns
- `useMcpEnabled` gates the MCP section in `ToolsConfiguration` (`src/hooks/useFeatureFlags.ts:72`).
- `FEATURE_FLAGS.TOOL_PERMISSIONS` gates the tool-permissions block in `AssistantForm`.
- No smart-tools feature flag was found.

---

## 6. Risk Indicators

- **Toggle state unconfirmed**: no `smart_tool_selection_enabled` Controller found in `AssistantForm.tsx`; the plan says the control is hidden or commented out.
- **Shared component**: `ToolsConfiguration` has 5 callers (SkillForm, AssistantForm, VirtualAssistantForm, ScriptToolAccessEditor, ToolSelector). A smart-mode prop must default to current behaviour.
- **Settings-sync effect**: `ToolsConfiguration` lines 166-193 call `onToolkitsChange` on every settings change, independent of user clicks. A click-only guard misses this path.
- **Legacy limit**: `singleToolSelection` is a legacy selection limit. Which callers pass it was not verified.
- **Falsy values hidden**: `DetailsProperty` returns null for `false` (line 28). The OFF state needs an explicit string value.
- **Sidebar placement unverified**: sidebar source was read only to line 190; later section order was not inspected.
- **Hydration unverified**: the form's `defaultValues` were not inspected, so it is not confirmed that `smart_tool_selection_enabled` reaches the form on edit.
- **Plan-named docs**: `docs/superpowers/specs/smart-tools-ui-behavior.md` is absent; `HelpPage.tsx` and `SkillForm.tsx` copy was not inspected.
- **Speculative**: the MCP Save-disabled rule (`MCPToolsSelectionStep` 320-324) may need a smart-mode exception. This is design, not a confirmed requirement.
- No codegraph results for the environment/config dimension.

---

## 7. Summary for Complexity Assessment

The plan names 13 files (8 source, 4 test, 1 spec doc). The field already exists on `Assistant` and survives save and load through the store. Patterns are established, so novelty is low. The difficulty is behavioural: the ON-mode guard must cover click handlers, the settings-sync effect and single-selection mode without changing OFF payloads. Coverage is thin: no direct `ToolsConfiguration` test, no hydration test, planned smart-mode test files absent.

---

## 8. External References

- Plan file (resolved, read): `/Users/Andrada_Anca/work/codemie-dev/codemie-ui/docs/superpowers/plans/2026-10-13-smart-tool-upgrade-frontend.md`. Facts: T1 `Switch` "Enable Smart Tools selection" bound to `smart_tool_selection_enabled`. T2 sidebar row "Smart Tools: ON|OFF" (ON when true, else OFF). T3 prop `smartToolsEnabled` AssistantForm → ToolsConfiguration → Toolkit; ON disables selection with "manual picks are ignored" copy; OFF payload unchanged. T4 copy in `HelpPage.tsx` and `SkillForm.tsx`; spec doc absent. T5 four acceptance scenarios.
- Session spec: not on disk; scenario wording comes from the plan only.
