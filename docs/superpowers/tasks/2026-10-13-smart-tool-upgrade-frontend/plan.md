# Smart Tool Upgrade (Frontend) Implementation Plan

> Commit per task using the repository's existing convention. Steps use checkbox (`- [ ]`) syntax for tracking. Paths are relative to the repo root `codemie-ui`.

**Goal:** Expose Smart Tools state in assistant details, restore the Smart Tools toggle in assistant configuration, and make manual tool picking non-authoritative when Smart Tools is ON.

**Architecture:** Keep the AssistantForm + ToolsConfiguration composition. `smart_tool_selection_enabled` is the single source of truth for display and behavior. A guard in `useToolkitSelection` (default off) blocks mutations in ON mode; OFF mode is untouched.

**Tech Stack:** React 18, TypeScript, react-hook-form, Yup, Valtio, Tailwind, Vitest + RTL

**Spec:** None on disk. Requirements are Jira EPMCDME-9163 (frontend) as carried by `docs/superpowers/plans/2026-10-13-smart-tool-upgrade-frontend.md`.

## Acceptance criteria

- Assistant details sidebar shows `Smart Tools: ON` when `smart_tool_selection_enabled` is true, and `Smart Tools: OFF` when it is false or unset, on both the full page and the embedded panel.
- Assistant form shows an "Enable Smart Tools selection" switch that reflects the saved value when editing an existing assistant.
- With Smart Tools ON, manual tool toggles, select-all and auto-lookup controls are disabled and copy states that manual picks are ignored.
- With Smart Tools ON, the UI applies no legacy single-tool or manual selection limit.
- With Smart Tools OFF, toolkit selection behaves as before and the saved toolkit payload is unchanged.
- Skill form and help copy do not say manual selection governs Smart Tools.
- Each behavior above is covered by a passing unit test.

## Global Constraints

- Assistant details right-side info bar shows Smart Tools ON/OFF state.
- Smart Tools ON: manual tool selection is informational only (non-authoritative).
- Smart Tools ON: no legacy manual selection limits in UI flows.
- Smart Tools OFF: existing manual-selection experience remains intact.
- Behavior changes are covered by acceptance-oriented tests.

## Review Focus

- Edit hydration: an assistant saved with `smart_tool_selection_enabled=true` loads with the switch on. Pinned by Task 1.
- Legacy records: an assistant with the field unset loads as OFF and saves `false`, not `undefined`. Pinned by Task 1.
- ON-mode settings re-sync (credential refresh) must not add or remove selected tools. Pinned by Task 3.
- ON mode disables controls but still shows the currently selected state. Pinned by Task 3.
- Embedded details host renders the same Smart Tools row as the full page. Pinned by Task 2.

## Assumptions and decisions (apply across tasks)

- A: The switch restores the existing `Controller` block (AssistantForm.tsx 857-874). The schema default (line 159) and hydration `assistant?.smart_tool_selection_enabled ?? false` (line 307) already exist; no store change is needed.
- B: The sidebar row goes in the `TOOLS & CAPABILITIES` section (AssistantDetailsSidebarSections.tsx ~262), not CONFIGURATION. Value is the string `ON` or `OFF`, never a boolean, because `DetailsProperty` returns null for falsy values (DetailsProperty.tsx:28).
- C: The guard lives in `useToolkitSelection` as an option defaulting to off. That hook is the mutation chokepoint for ToolsConfiguration and ExternalToolsSection, so click paths are covered without per-component checks.
- D: The settings-sync effect (ToolsConfiguration.tsx ~166-193) keeps running in ON mode, because it only refreshes credentials on existing selections. It must not change membership. This is a deliberate exception to a click-only guard.
- E: `singleToolSelection` is set `true` only by the workflow `ToolSelector.tsx` (lines 217, 245). AssistantForm does not pass it, so the legacy single-tool limit never reaches assistant ON mode. No MCP Save-disabled exception is needed (MCPToolsSelectionStep.tsx 320-324 only applies in single mode).
- F: In ON mode, stored toolkits are left as they are, so switching OFF restores prior manual picks.
- G: SkillForm.tsx line 374 currently says "...the assistant will automatically choose the most appropriate tools from your selection." That contradicts ON semantics and is reworded. `HelpPage.tsx` contains no Smart Tools copy (grep found none); it is left unchanged unless the implementer finds tool-selection guidance there.
- H: The original plan lists only `Toolkit.tsx` under Task 3. The flag must also reach `PluginToolkit.tsx` and `MCPToolkit/MCPToolkit.tsx`, which have their own toggle handlers. Those files are added here. The implementer confirms the full list by grep for toggle handlers.
- I: The InfoBox copy in the commented block ("from those available below") is rewritten to match ON semantics. The claim that the backend selects from all integrations is unverified; the copy is kept to what the UI can guarantee.
- J: The broad assistants-area regression run in the original Task 5 is dropped. The calling flow's qa-gates stage owns whole-suite checks.

---

### Task 1: Restore Smart Tools toggle in AssistantForm

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx:857-874`
- Test: `src/pages/assistants/components/AssistantForm/components/__tests__/SmartToolsToggle.test.tsx` (new)

**Interfaces:**
- Consumes: `AssistantFormSchema.smart_tool_selection_enabled: boolean` (Yup default false, line 159)
- Produces: Switch labelled "Enable Smart Tools selection" bound via `Controller` to `smart_tool_selection_enabled`; its watched value is passed to ToolsConfiguration in Task 3 as `smartToolsEnabled`

**Test-first: yes — renders the "Enable Smart Tools selection" switch checked when the assistant has `smart_tool_selection_enabled: true`, unchecked when the field is undefined, and toggling it updates the form value.**

- [ ] **Step 1: Write the failing test**

Render `AssistantForm` with an assistant fixture carrying `smart_tool_selection_enabled: true`; assert `getByRole('switch', { name: /Enable Smart Tools selection/i })` is checked. Add a second case with the field undefined that expects unchecked.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/__tests__/SmartToolsToggle.test.tsx`
Expected: FAIL (switch not found; block is commented out)

- [ ] **Step 3: Restore the controller**

Uncomment the `Controller` block at AssistantForm.tsx 858-874 and remove the "temporarily hidden" comment. Replace the InfoBox copy per decision I.

- [ ] **Step 4: Run to verify it passes**

Same command. Expected: PASS

### Task 2: Show Smart Tools state in details sidebar

**Files:**
- Modify: `src/pages/assistants/components/AssistantDetails/components/AssistantDetailsSidebarSections.tsx` (inside `TOOLS & CAPABILITIES`, ~line 262)
- Test: `src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarSections.test.tsx` (existing)

**Interfaces:**
- Consumes: `assistant.smart_tool_selection_enabled?: boolean`
- Produces: a `DetailsProperty` row labelled `Smart Tools` with value `ON` or `OFF`

**Test-first: yes — the sidebar shows `Smart Tools: ON` for a true flag and `Smart Tools: OFF` for false and for undefined.**

- [ ] **Step 1: Write the failing tests**

Add three cases to the existing file: true renders ON; false renders OFF; undefined renders OFF. Use the section's rendered text.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarSections.test.tsx`
Expected: FAIL (no Smart Tools row)

- [ ] **Step 3: Add the row**

In the `TOOLS & CAPABILITIES` section, add `<DetailsProperty label="Smart Tools" value={assistant.smart_tool_selection_enabled ? 'ON' : 'OFF'} />`. Check that the `AssistantDetails` and `AssistantDetailsEmbedded` hosts do not override this section (decision: both render this component).

- [ ] **Step 4: Run to verify it passes**

Same command. Expected: PASS

### Task 3: Make manual toolkit selection non-authoritative when Smart Tools is ON

**Files:**
- Modify: `src/hooks/useToolkitSelection.ts` (option `smartToolsEnabled?: boolean`, default false; guards on `toggleSingleTool`, `toggleMultiTool`, `toggleAllTools`, `updateToolkitAutoLookup`, `updateToolAutoLookup`)
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx` (prop `smartToolsEnabled`, passed to the hook and to `toolkitRenderProps`; info text at top of the section)
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`, `PluginToolkit.tsx`, `MCPToolkit/MCPToolkit.tsx` (disable selection controls from the render-props flag; decision H)
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` (~876; pass `smartToolsEnabled={watch('smart_tool_selection_enabled')}`)
- Test: `src/pages/assistants/components/AssistantForm/components/__tests__/ToolsConfiguration.smartMode.test.tsx` (new)
- Test: `src/hooks/__tests__/useToolkitSelection.test.ts` (existing)

**Interfaces:**
- Consumes: `smartToolsEnabled` from Task 1's watched value
- Produces: `useToolkitSelection({ smartToolsEnabled })`; `ToolsConfiguration` prop `smartToolsEnabled?: boolean` (default false, so the other four callers are unchanged)

**Test-first: yes — with Smart Tools ON, toggle and select-all controls are disabled and state is unchanged after a click; with it OFF, the same clicks mutate selection as before.**

- [ ] **Step 1: Write the failing tests**

First, before any edit, add the OFF-mode characterization case (Task 5, scenario 4) and confirm it passes on the current code; it locks the baseline. Then add: ON mode disables toggles and select-all in `ToolsConfiguration.smartMode.test.tsx`; the hook test "does not mutate selected toolkits through UI actions in smart mode"; the hook test "toggles normally when `smartToolsEnabled` is false"; and "settings re-sync leaves tool membership unchanged in ON mode".

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/__tests__/ToolsConfiguration.smartMode.test.tsx src/hooks/__tests__/useToolkitSelection.test.ts`
Expected: FAIL on the ON-mode guard expectations (OFF baseline passes)

- [ ] **Step 3: Implement the gate**

Add the option to the hook and early-return in each mutation when set. Thread the flag through `toolkitRenderProps` into the three toolkit components to set `disabled`. Show an info line at the top of `ToolsConfiguration`: manual picks are ignored while Smart Tools is enabled. Do not clear or rewrite stored toolkits in ON mode (decision F). Leave the settings-sync effect running (decision D).

- [ ] **Step 4: Run to verify they pass**

Same command. Expected: PASS

### Task 4: Align skill and help copy with smart-mode behavior

**Files:**
- Modify: `src/pages/skills/components/SkillForm.tsx:374` (reword the "from your selection" clause)
- Create: `docs/superpowers/specs/smart-tools-ui-behavior.md` (absent today)
- Test: `src/pages/skills/components/__tests__/SkillForm.smartCopy.test.tsx` (new; no SkillForm test file exists)

**Interfaces:**
- Consumes: the final ON/OFF contract from Tasks 1-3
- Produces: copy that does not claim manual selection governs smart mode

**Test-first: yes — the skill form's tool description does not state that the assistant chooses tools "from your selection".**

- [ ] **Step 1: Write the failing test**

Render the tool-step copy and assert it does not contain "from your selection". If SkillForm cannot be rendered in unit setup, extract the string to an exported constant and test that constant (assumption: a small scope addition, acceptable).

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run --project unit src/pages/skills/components/__tests__/SkillForm.smartCopy.test.tsx`
Expected: FAIL

- [ ] **Step 3: Update copy and create the spec doc**

Reword line 374 per decision G. Create the spec doc with the ON/OFF contract and the copy each surface shows. HelpPage is unchanged unless guidance is found (decision G).

- [ ] **Step 4: Run to verify it passes**

Same command. Expected: PASS

### Task 5: Acceptance coverage for Smart ON/OFF scenarios

**Files:**
- Test: `src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarSections.test.tsx`
- Test: `src/pages/assistants/components/AssistantForm/components/__tests__/SmartToolsToggle.test.tsx`
- Test: `src/pages/assistants/components/AssistantForm/components/__tests__/ToolsConfiguration.smartMode.test.tsx`
- Test: `src/hooks/__tests__/useToolkitSelection.test.ts`
- Modify: `docs/superpowers/specs/smart-tools-ui-behavior.md` (scenario table)

**Interfaces:**
- Consumes: behavior from Tasks 1-4
- Produces: test names that map one-to-one to the four scenarios

**Test-first: yes — scenario 4 (OFF mode preserves manual selection) is a characterization test written and passing before Task 3 edits, locking the baseline. Scenarios 1-3 are the failing tests from Tasks 2-3, renamed to scenario labels.**

- [ ] **Step 1: Name the tests by scenario**

`Scenario 1: shows Smart Tools ON in details sidebar`; `Scenario 2: applies no legacy selection limit in smart mode`; `Scenario 3: ignores manual tool toggles in smart mode`; `Scenario 4: preserves manual selection behavior when smart mode is OFF`.

- [ ] **Step 2: Run the acceptance set**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarSections.test.tsx src/pages/assistants/components/AssistantForm/components/__tests__/SmartToolsToggle.test.tsx src/pages/assistants/components/AssistantForm/components/__tests__/ToolsConfiguration.smartMode.test.tsx src/hooks/__tests__/useToolkitSelection.test.ts`
Expected: PASS

- [ ] **Step 3: Map scenarios in the spec doc**

Add a table: scenario, UI state expected, test name.

## Negative-constraint pass

Sources: the requirements' "should not" and "without" clauses; the "controls should not imply authority" review item; "OFF mode must not change" statements. No explicit Non-goals section exists.

- "Smart Tools ON should not enforce legacy manual selection limits" → Task 3 (guard skips limits); decision E keeps `singleToolSelection` out of AssistantForm. Not violated.
- "Controls should not imply authority" in ON mode → Task 3 (disabled controls, info copy) and Task 4 (copy). Not violated.
- "OFF mode must not change stored toolkit payload" → Task 3 (guard is a no-op when OFF, no writes in ON); decision F. Not violated.
- "No contradictory wording" → Task 4 (SkillForm reworded). Not violated.
- Negative constraints: none stated beyond the above.

## Self-review

- Spec coverage: global constraints map to Tasks 1-5; acceptance criteria map to test names in Task 5.
- Types: `smartToolsEnabled` is the one name across the hook option, ToolsConfiguration prop and AssistantForm pass-through.
- Gaps recorded as assumptions A-J.
