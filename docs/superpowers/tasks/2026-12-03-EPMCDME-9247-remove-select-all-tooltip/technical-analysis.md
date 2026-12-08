# Technical Research

**Task**: assistant toolkits external tools select-all tooltip
**Generated**: 2026-12-03
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-9247
Task: Remove the duplicated tooltip for the 'Select all' checkbox in the External Tools section (specifically under CodeAnalysis and CodeExploration) on the Assistant create/edit pages.
Context & Code Location:
- The External Tools section is rendered in src/pages/assistants/components/AssistantForm/components/Toolkits/ExternalToolsSection.tsx (inside ToolsConfiguration.tsx, used by AssistantForm.tsx).
- Inspect ExternalToolsSection.tsx and its child components responsible for rendering CodeAnalysis and CodeExploration toolkit panels and their 'Select all' checkboxes.
Requirements:
1. Remove the redundant tooltip on the 'Select all' checkbox specifically in the CodeAnalysis / CodeExploration section (the tooltip currently repeats the 'Select all' checkbox label).
2. Keep the 'Select all' checkbox label itself visible, functional, and properly aligned.
3. Ensure there are no regressions or unintended tooltip removals in other toolkits or sections (such as AvailableToolsSection or other external toolkits).
4. Keep changes minimal, clean, and strictly scoped to this ticket. Do not modify .gitignore or leave any debug/mock code.

---

## 2. Codebase Findings

### Existing Implementations

- **"Select all" checkbox and its tooltip, for every toolkit panel** (one render path):
  - `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx:199-215`. Rendered when `!singleToolSelection`. `<Checkbox label="Select all" hint="Select all tools" id={toolkit.toolkit} disabled={smartToolsEnabled} ...>` at lines 201-212, then `<hr>`.
  - The tooltip is not a separate element. `Checkbox` renders `hint` as `<TooltipButton content={hint} />` (`src/components/form/Checkbox.tsx:112`). `TooltipButton` (`src/components/TooltipButton/TooltipButton.tsx:47-66`) renders an info button with `data-tooltip-content={content}` and an sr-only copy of the text.
  - The label is rendered separately by `Checkbox` (`src/components/form/Checkbox.tsx:97-107`) and does not depend on `hint`.
  - No branch on toolkit name or `is_external` exists in this block. It is the same for CodeAnalysis, CodeExploration and every other toolkit.
- **Panel layout that hosts the content**: `ExternalToolsSection.tsx:219-228` passes `renderContent` to `ToolkitsPanelLayout` (`ToolkitsPanelLayout.tsx:35-44`, `renderContent(filteredToolkits[selectedIndex])` at lines 101-102). `renderContent` (`ExternalToolsSection.tsx:154-157`) renders `<Toolkit toolkit={tk} {...toolkitProps} searchQuery={search} />`. The header uses `ToolkitHeader` (`ToolkitHeader.tsx:36`), which has no "Select all" control.
- **Same Toolkit path for AvailableToolsSection**: `AvailableToolsSection.tsx:102-111` renders `<Toolkit>` for every non-Plugin toolkit (or a custom renderer). `ToolsConfiguration.tsx:276-299` renders both `AvailableToolsSection` and `ExternalToolsSection`. So `Toolkit.tsx` is shared by both sections.
- **Other `Toolkit` components, not on this path**: `src/pages/assistants/components/AssistantDetails/components/UserMapping/components/Toolkit.tsx:36` has no "Select all" checkbox and no `hint`. The UserMapping `Toolkit` is a different component with the same name.
- **Test fixtures named CodeAnalysis / CodeExploration**: `src/pages/assistants/components/AssistantForm/components/Toolkits/__local_mock__.ts:17-30` defines `CodeAnalysis` and `CodeExploration` toolkits with `is_external: true`. Grep finds no file that imports `__local_mock__`. Codegraph does not index these names.

### Decisions Already in the Code

- The "Select all" tooltip text is set per call site via the generic `Checkbox.hint` prop (`Toolkit.tsx:203`). The alternative would be a per-toolkit flag. None found.
- The "Select all" block is gated only by `!singleToolSelection` (`Toolkit.tsx:199`) and disabled by `smartToolsEnabled` (`Toolkit.tsx:207`). This is the convention for the panel: behaviour varies by form flags, not by toolkit name.
- Toolkit-specific behaviour is keyed on `toolkit.is_external` in the same file: `showIntegration` at `Toolkit.tsx:244-245` (`!toolkit.is_external`). This is the existing pattern for external-only logic.
- Bulk "Select all" scope is decided by `defaultTools` (`Toolkit.tsx:117-125`, comment says only forms with default datasource tools restrict it). Found in `useToolkitSelection.ts:135-141`.

### Task Statements Checked Against the Code

- "The External Tools section is rendered in ExternalToolsSection.tsx, inside ToolsConfiguration.tsx, used by AssistantForm.tsx." **Holds.** `ToolsConfiguration.tsx:290-299` renders `ExternalToolsSection` when `showExternalTools`. AssistantForm is listed as a caller of `ToolsConfiguration` (codegraph blast radius, `ToolsConfiguration.tsx:84`).
- "Specifically under CodeAnalysis and CodeExploration." **Unverified in the live code path.** No branch in the render path names either toolkit. The names appear only in `__local_mock__.ts`, which nothing imports. Backend or release data contains these names (`src/configs/releaseNotes.json:8626,8667`), but that is outside what codegraph indexes for the rendering path. The "Select all" tooltip is rendered for every toolkit that reaches `Toolkit.tsx` with `!singleToolSelection`.
- "The tooltip repeats the 'Select all' label." **Holds.** `label="Select all"` (`Toolkit.tsx:202`) and `hint="Select all tools"` (`Toolkit.tsx:203`) carry the same words.
- "Keep the label visible, functional, aligned." The label is rendered by `Checkbox` independently of `hint` (`Checkbox.tsx:97-110`). Removing `hint` does not change the label node. Alignment is driven by the `flex items-center gap-x-2` wrapper at `Checkbox.tsx:75`, which contains `hint` only as an optional trailing child.
- "No regressions in AvailableToolsSection or other external toolkits." **Keeps a mechanism in place.** `AvailableToolsSection` renders the same `Toolkit.tsx` and therefore the same "Select all" tooltip (`AvailableToolsSection.tsx:102-111`). Every external toolkit that reaches `Toolkit.tsx` gets the same tooltip, so a change in `Toolkit.tsx` without a toolkit gate affects all of them.
- "Do not leave debug or mock code." **Unverified.** `__local_mock__.ts` exists in the working tree. No `.gitignore` entry names it (grep of `.gitignore` found nothing). Whether it is tracked by git cannot be confirmed here, because this run has no shell. The working tree was clean at session start, which suggests it is tracked or ignored by a broader pattern.

### Consumers of Changed Contracts

- `Checkbox.hint` / `TooltipButton` for the "Select all" control: only `Toolkit.tsx:203` uses `hint="Select all tools"`. Other `hint=` props on `Checkbox` are outside this path.
- `Toolkit` (`Toolkits/Toolkit.tsx:78`): 9 callers in `ExternalToolsSection.tsx` and `AvailableToolsSection.tsx`. Tests: `Toolkits/__tests__/Toolkit.defaultTools.test.tsx`, `ToolkitAutoLookup.test.tsx`, `ToolkitSharePointIntegration.test.tsx`, `ToolkitSmartTools.test.tsx` and one more.
- `ToolsConfiguration.smartMode.test.tsx:114,122` finds the checkbox by `name: /Select all/i`. The accessible name comes from the label, so removing `hint` leaves that query intact. The `TooltipButton` in the test's accessible tree is named "More information".

### Architecture and Layers Affected

- UI presentational layer: `components/AssistantForm/components/Toolkits/` (`Toolkit.tsx`, `ExternalToolsSection.tsx`, `AvailableToolsSection.tsx`, `ToolkitsPanelLayout.tsx`).
- Shared form primitive: `src/components/form/Checkbox.tsx` and `src/components/TooltipButton/TooltipButton.tsx`. Not required by the change, but they define how `hint` is shown.

### Integration Points

- `ToolsConfiguration.tsx` → `ExternalToolsSection` and `AvailableToolsSection` → `Toolkit.tsx` → `Checkbox` → `TooltipButton`.
- `useToolkitSelection` supplies `toggleAllTools` and `bulkTools` to `Toolkit.tsx` (`Toolkit.tsx:209`).

### Patterns and Conventions

- Per-toolkit behaviour uses `toolkit.is_external` (`Toolkit.tsx:244-245`) or `toolkit.toolkit` comparisons. The Toolkit name is compared with `TOOLKITS.Plugin` in `ToolkitHeader.tsx:61`.
- Tooltips use the `TooltipButton` component through `Checkbox.hint` or `labelHint`.

---

## 3. Documentation Findings

No guides found for the toolkit panel under `.ai-run/guides/` that cover tooltips or select-all behaviour. Guides present include `components/component-patterns.md`, `patterns/form-patterns.md` and `development/constants-usage.md`. These were not read in this run, because the codegraph dimensions returned the answer. Conventions derived from code (see Section 2).

---

## 4. Testing Landscape

### Existing Coverage

- `src/pages/assistants/components/AssistantForm/components/__tests__/ToolsConfiguration.smartMode.test.tsx:114-122`: asserts the "Select all" checkbox renders and is disabled under smart tools.
- `src/pages/assistants/components/AssistantForm/components/__tests__/ToolsConfiguration.smartForwarding.test.tsx`: `ToolsConfiguration` wiring.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ExternalToolsSection.smartTools.test.tsx`: external section with smart tools.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.defaultTools.test.tsx`, `ToolkitAutoLookup.test.tsx`, `ToolkitSharePointIntegration.test.tsx`, `ToolkitSmartTools.test.tsx`: `Toolkit.tsx` behaviour.

### Testing Framework and Patterns

- Vitest with Testing Library (`screen.findByRole('checkbox', { name })`). Verify exact framework version in `package.json` before writing tests (not read in this run).

### Coverage Gaps

- No test found that asserts the "Select all" hint tooltip exists or is absent. No test found for CodeAnalysis / CodeExploration rendering.
- Search covered: grep for `Select all tools`, `More information` and `Select all` in `src/`.

---

## 5. Configuration and Environment

- No environment variables or feature flags are involved in the "Select all" tooltip. `smartToolsEnabled` disables the checkbox but does not hide the hint.
- No config files found for the toolkit panel.

---

## 6. Risk Indicators

- **Shared render path.** `Toolkit.tsx:199-215` is used by both `ExternalToolsSection` and `AvailableToolsSection` (`AvailableToolsSection.tsx:102-111`). An unconditional edit affects the Available Tools panel too, which requirement 3 forbids. See Section 2, "Task Statements Checked Against the Code".
- **No toolkit-scoped gate exists in the render path.** The only existing per-toolkit switch is `toolkit.is_external` (`Toolkit.tsx:244-245`). Speculative: gating on `is_external` would also drop the tooltip for every external toolkit, not only CodeAnalysis and CodeExploration, which requirement 3 rules out. Gating on toolkit name would need a new comparison, and the names are absent from the live code path.
- **Target toolkits not confirmed in live code.** `CodeAnalysis` and `CodeExploration` appear only in `__local_mock__.ts`, which is not imported. Speculative: the real toolkit names may arrive from the backend (`availableToolkits`, `assistantsStore`). Their `toolkit` field value was not confirmed in this run.
- **Mock file in working tree.** `src/pages/assistants/components/AssistantForm/components/Toolkits/__local_mock__.ts` is named in the ticket context as "debug/mock code" to avoid. Its git status could not be checked here. Verify with `git ls-files` and `git check-ignore` before editing.
- **Accessibility.** `TooltipButton` is the only accessible description for the hint (sr-only text and `aria-describedby` on expansion, `TooltipButton.tsx:49-66`). Removing `hint` removes that description for the "Select all" checkbox. Speculative: this is the intended effect, but it is an accessibility-visible change.
- **Checkbox alignment.** Removing `hint` changes the trailing node in the wrapper at `Checkbox.tsx:75`. Layout is not verified in this run.

---

## 7. Summary for Complexity Assessment

The change touches one render path, `Toolkit.tsx` (the "Select all" block at lines 199-215), reached from `ExternalToolsSection` and `AvailableToolsSection` through `ToolkitsPanelLayout` and `ToolkitDetailModal`. The "Select all" tooltip is produced by the generic `Checkbox.hint` prop, so no new component or layer is involved. Test coverage for the tooltip itself is absent, but the checkbox is covered by `ToolsConfiguration.smartMode.test.tsx`, and `Toolkit.tsx` has four or more test files.

Technical novelty is low. The main risk is scope: the ticket names CodeAnalysis and CodeExploration, but the render path has no toolkit-specific branch and the two names appear only in an unimported mock. Any edit must either gate on the toolkit identity (which must be confirmed from live backend data) or change the shared block and accept the effect on AvailableToolsSection and all external toolkits. That conflicts with requirement 3 and is the key risk.

Key risk factors: shared `Toolkit.tsx`, unconfirmed toolkit identity for CodeAnalysis / CodeExploration, a mock file in the working tree whose tracking status is unverified, and a minor accessibility change from removing the hint's description.

---

## 8. External References

None named by the task outside this repository. The paths the task names (ExternalToolsSection.tsx, ToolsConfiguration.tsx, AssistantForm.tsx) are in-repo and are covered in Section 2.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- `src/configs/releaseNotes.json:8626` and `:8667`: release-note titles that mention `CodeAnalysisToolkit` and `CodeExplorationToolkit` as UI symptoms. Text only, not code.
- `src/pages/dataSources/components/__tests__/DataSourceDetails.test.tsx:160`: a data source `name` string `'CodeAnalysisServiceProvider - CodeAnalysisToolkit'`. It is a display fixture. It does not compare against a toolkit id.
- **ToolkitIcon mapping** (`src/pages/assistants/components/ToolkitIcon.tsx:38-58`): no entry for either id. Both fall through to `<CogSvg />` (line 60). This applies to the ids as well as the display names.
- **ToolkitHeader** (`.../Toolkits/ToolkitHeader.tsx:88`): renders `ToolkitIcon toolkitType={tk.toolkit}`. No id comparison.
- **UserMapping Toolkit** (`.../AssistantDetails/components/UserMapping/components/Toolkit.tsx:54`): same `ToolkitIcon` call. No id comparison.
- **Toolkit id comparisons in the codebase**: codegraph shows `ToolkitHeader` comparing `TOOLKITS.Plugin` (`ToolkitHeader.tsx:61`). No comparison to either id was found.
