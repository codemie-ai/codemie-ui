# Technical Research

**Task**: modal focus accessibility assistants (EPMCDME-8486)
**Generated**: 2026-12-15
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-8486
Title: [2.4.3] Incorrect focus order when the "Generate Assistant with AI" modal dialog is opened or closed
Type: Bug. Status: In Progress. Repo: codemie-ui only.

Description:
Steps to reproduce:
1. Open the Assistants page (#/assistants).
2. Navigate using the Tab key to the "Create Assistant" button and activate it. The "Generate Assistant with AI" modal dialog opens.
3. Observe the keyboard focus placement.
4. Navigate using the Tab key to the "Close" button and activate it.
5. Observe the keyboard focus placement.

Actual result: The "What should your assistant do?" field receives focus when the dialog opens. Focus disappears when the dialog closes.

Expected result: The "Close popup" button should receive focus when the modal opens. The "Back" (left arrow) button should receive focus when the dialog closes.

Also reproduces for these modal dialogs (focus should return to the triggering button):
1. "Generate System Instructions with AI"
2. "Refine System Instructions with AI"
3. "System Instructions"
4. "Add new data source"
5. "Add new MCP server"
6. "Create User Integration"

Acceptance Criteria: not present in the ticket. Out of Scope: not present in the ticket.

(Extra research requirements from the user: identify "Back" vs "Create Assistant"; triggers of the six other modals; shared Popup focus handling and "Close popup" aria-label; read guides.)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: focus moves into a modal on open (to the Close button).**
- `src/components/Popup/Popup.tsx:138-158` `focusFirstElement`, wired as `onShow` (`:228`) with `focusOnShow={false}` (`:226`). Focuses `dialog.getCloseButton()` unless `hideClose`, else first focusable non-sentinel, else content. Early return at `:144` if focus is already inside the dialog ("never steal focus").
- `src/components/Popup/Popup.tsx:107` `useFocusTrap(dialogContainerRef, visible)` (`src/hooks/useFocusTrap.ts:29-76`, Tab wrap only; no initial focus). `src/components/Popup/useTopmostDialog.ts` registers dialogs in a mount-order stack.
- Per-modal autofocus that races with it (these defeat `:144`):
  - `FormGenAIPopup.tsx:96-104` `setTimeout(100ms) textareaRef.current?.focus()` on `[isVisible]`. Runs on mount too.
  - `SystemPromptGenAIPopup.tsx:98-106` same pattern, same 100ms.
  - `MCPServerModal/useMCPServerModal.ts:75` `useFocusOnVisible(firstInputRef, visible)` (`src/hooks/useFocusOnVisible.ts:40-61`, 100ms, skips if focus already inside the ref element only, not the dialog).
  - Other `useFocusOnVisible` users: `useMarketplaceModal.ts`, `ChatConfiguration.tsx`, `WorkflowPlaceholderValuesPopup.tsx`.
- Close button: rendered by PrimeReact Dialog 10.9.5; its aria-label is `props.ariaCloseIconLabel || PrimeReact.ariaLabel('close')` (`node_modules/primereact/dialog/dialog.cjs.js:834`), default locale `close: 'Close'` (`node_modules/primereact/api/api.cjs.js:449`). `Popup` passes no `ariaCloseIconLabel`; no `addLocale`/locale override found in `src`. The string "Close popup" appears in `src` only in `HtmlPreviewPopup.tsx:51` (a different, hand-made popup) and as a mock in `NewWorkflowPage.test.tsx:49,957`. So the ticket's "Close popup" name is not what `Popup` exposes in code (accessible name is "Close"); naming source unverified (likely an axe/reporter label).

**Purpose B: focus returns to the trigger on close.**
- `Popup.test.tsx:190` "returns focus to the trigger when the dialog closes" exists, so the mechanism works when the dialog opens via a click while visible flips false -> true.
- Mechanism is PrimeReact's: `dialog.cjs.js:787-791` stores `focusElementOnHide.current = document.activeElement` inside `useUpdateEffect([props.visible, maskVisibleState])`; `:679-687` `onExited` calls `DomHandler.focus(focusElementOnHide.current)`. `useUpdateEffect` skips the first render, so a Popup that mounts with `visible=true` stores nothing and focus is lost on close (focus goes to `<body>`). Popup itself has no restore code (guide claims "Popup handles internally", `modal-patterns.md:188`).
- Also `focusElementOnHide` is overwritten on every effect run with `visible` true (e.g. when `maskVisibleState` flips) so it can capture an element inside the dialog if focus moved already. Speculative detail, not verified at runtime.

**The "Back" vs "Create Assistant" question (answered from code).**
- They are two different elements on two different pages.
  - "Create Assistant" = header primary button on the list page: `src/pages/assistants/AssistantsListPage.tsx:131-142` (`aria-label="Create Assistant"`), `onClick={handleCreateAssistant}` (`:108-110`) = `router.push({ name: NEW_ASSISTANT })`. It does NOT open a modal; it navigates to the new-assistant route and unmounts.
  - The "Generate Assistant with AI" modal belongs to `src/pages/assistants/NewAssistantPage.tsx`. It is rendered `:224-228` with `isVisible={isGenWithAIPopupVisible}`, state initialised to `true` at `:73-78` (`features.aiGeneration && assistantsStore.loadShowNewAssistantAIPopup() && !isCloning && !isFromTemplate`). So it opens automatically on page mount (initial `visible=true`), not from a click on any button.
  - "Back" (left arrow) = `PageLayout` button `src/components/Layouts/Layout/PageLayout.tsx:100-109` (`Button variant="secondary" aria-label="Back"`, `<ArrowLeftIcon/>`), shown because `NewAssistantPage.tsx:184-188` passes `showBack` and `onBack={handleBack}` (`:93-95`, `goBackAssistants()`).
  - Consequence: at open time the previously focused element (Create Assistant) no longer exists in the DOM, and nothing on the new page was focused. The ticket's expected target on close (Back arrow) is the first focusable element of the new page, not the trigger. This differs from the other six modals, where the expected target is the triggering button. Ambiguity: the ticket says "Back" is expected; no code stores or restores it today.
  - The same `FormGenAIPopup` is also used in `NewSkillPage.tsx:182` and `workflows/editor/configPanels/AssistantTab.tsx:448` (where it is opened from a click, to be verified per page).
  - Related existing mechanism: "Generate with AI" button on the same page `NewAssistantPage.tsx:192-199` also opens the same modal (click-driven, `setIsGenWithAIPopupVisible(true)`), so this modal has two entry paths: automatic on mount, and that button.

**Triggers of the six other modals (header -> component -> trigger).**
1. "Generate System Instructions with AI" / 2. "Refine System Instructions with AI": one component, `SystemPromptGenAIPopup.tsx:112-113` (header chosen by `Boolean(existingPrompt)` `:108`). Mounted `SystemPrompt.tsx:197-202` (`isGenAIPopupVisible`). Trigger button `SystemPromptCurrentTab.tsx:111` `onClick={onShowGenAIPopup}` -> `handleShowGenAIPopup` `SystemPrompt.tsx:93`. Also mounted in workflow `VirtualAssistantForm.tsx:500`. Single trigger in assistant form; Refine vs Generate is the same button, label depends on prompt content (not verified which label the button shows).
3. "System Instructions": `SystemPromptExpandedModal.tsx:72-83` (`headerContent`, `hideClose`, `isFullWidth`; no standard Close icon; "Collapse" button `:94` calls `onExpand`). Opened via `SystemPrompt.tsx:192` `onExpand={() => setIsExpanded(true)}` (button `SystemPromptCurrentTab.tsx:131`) and `handleShowVersionHistory` `SystemPrompt.tsx:89-92` (button `SystemPromptCurrentTab.tsx:123`, edit mode only). Two triggers. `hideClose` means `focusFirstElement` takes the first focusable (`Popup.tsx:152-157`), not a Close button; the ticket's "Close popup" expectation cannot apply to it.
4. "Add new data source": `pages/dataSources/components/DataSourceForm/EditIndexPopup.tsx:63` (header `index ? 'Edit data source' : 'Add new data source'`). Found mounted in `ContextSelector.tsx:401` (visible `isEditIndexPopupVisible`), trigger `ContextSelector.tsx:337` `setIsEditIndexPopupVisible(true)`. Other mounts of EditIndexPopup not checked beyond the grep (only that one hit outside tests).
5. "Add new MCP server": no header with this exact text exists in `src` (case-insensitive grep). Closest: `MCPServerModal/index.tsx:69-73` header `'Add MCP Server'`; trigger `MCPManagementPage.tsx:195-197` button -> `handleAddMCPServer` `hooks/useMCPManagement.ts:176-179`; clone/edit also open it (`useMCPManagement.ts:185`). Modal has autofocus `useMCPServerModal.ts:75`. Ticket label unverified: it may refer to this modal or to another not found; flag to requester.
6. "Create User Integration": `pages/integrations/components/NewIntegrationPopup/NewIntegrationPopup.tsx:70`. Opened programmatically through `useNewIntegrationPopup` (`src/hooks/useNewIntegrationPopup.ts:44-77`: `showNewIntegrationPopup(project, type)`), with many callers/mounts: `NewAssistantPage.tsx:230`, `EditAssistantPage.tsx:221`, `AssistantDetailsPage.tsx:175,189` (via `onNewIntegration` `:54-56`), `AssistantForm.tsx:1041` (`onAddIntegration` from code-minion pickers `IntegrationsPicker.tsx:210`), `ChatPage.tsx:307`, `CreateSkillPopup.tsx:268`, `NewSkillPage.tsx:188`, `EditSkillForm.tsx:109`, `IntegrationSection.tsx:141` (data source form), `MCPTestIntegrationModal.tsx:141`, workflows (`ToolTab.tsx:283`, `AssistantTab.tsx:440`, `useAssistantForNode.tsx:134`, `ToolForm.tsx:462`). Trigger is wherever `onAddSettingClick`/`showNewIntegrationPopup` is invoked, often from inside another dropdown/popup or after an async callback, so the "activeElement" may not be the real trigger button.

### Decisions Already in the Code
- All modals go through `Popup` (`modal-patterns.md:5-8`); PrimeReact `Dialog` is used directly only inside `Popup.tsx:16`. Convention: new modal behaviour goes in Popup.
- `focusOnShow={false}` on purpose to avoid double focus trap with `useFocusTrap` (`Popup.tsx:134-137`). Alternative: PrimeReact `focusOnShow`. Reason recorded in the comment.
- "Don't steal focus already inside the dialog" (`Popup.tsx:142-144`) consciously lets child autofocus win. Reason: field may have autofocused or user may have started typing.
- Restore focus is delegated to PrimeReact's `focusElementOnHide`; no Popup-level code, no hook (`modal-patterns.md:188`, `accessibility-patterns.md:118-130` shows a manual pattern for custom modals).
- Autofocus of first input is a documented per-modal convention (`modal-patterns.md:186`, `accessibility-patterns.md:109-116`), which conflicts with Popup's Close-first behaviour.

### Task Statements Checked Against the Code
- "Close popup button should receive focus when opens": contradicted for FormGenAIPopup/SystemPromptGenAIPopup (their 100ms textarea focus wins; `FormGenAIPopup.tsx:96-104`); `Popup.tsx:146-149` already targets the close button. Accessible name is "Close" not "Close popup" (see above).
- "Focus disappears when the dialog closes": holds in code terms for the auto-open case (nothing stored by `useUpdateEffect`, `dialog.cjs.js:781-791`); the effect of the trigger path is covered by `Popup.test.tsx:190`.
- "Open the Create Assistant button and the modal opens": contradicted; the button navigates (`AssistantsListPage.tsx:108-110`), the modal opens on the next page (`NewAssistantPage.tsx:73-78`).
- "Back (left arrow) should receive focus on close": holds as describing `PageLayout.tsx:100-109`; no existing mechanism targets it.
- "Also reproduces for six modals (return to trigger)": "System Instructions" is `hideClose` (no Close button); "Add new MCP server" label not found; others unverified at runtime.
- "Focus should return to the triggering button": keeps PrimeReact's `focusElementOnHide` in place (consumers: all `Popup` users, see below).

### Consumers of Changed Contracts
- `Popup` (`src/components/Popup/Popup.tsx`) is shared by every modal; `src/components/ConfirmationModal` wraps it per guide (`modal-patterns.md:127`). A change to its open/close focus affects all of them. Number of `<Popup` usages not counted; a repo-wide count was not run.
- Focus tests that pin current behaviour: `Popup.test.tsx:162-256` (open focus, restore, stacked), `:258-402`, `:404-475` (trap).
- Per-modal autofocus effects listed under Purpose A would be affected by any rule that changes who wins focus on open.
- `NewWorkflowPage.test.tsx:49,957` mocks a "Close popup" button, which is independent of `Popup.tsx`.

### Architecture and Layers Affected
- Shared UI component layer: `src/components/Popup/`, `src/hooks/useFocusTrap.ts`, `src/hooks/useFocusOnVisible.ts`.
- Page/feature components: `pages/assistants/NewAssistantPage.tsx`, `FormGenAIPopup.tsx`, `SystemPrompt/*`, `ContextSelector.tsx`, `dataSources/.../EditIndexPopup.tsx`, `settings/administration/*MCP*`, `integrations/.../NewIntegrationPopup`.
- Layout layer: `components/Layouts/Layout/PageLayout.tsx` (Back button).

### Integration Points
- PrimeReact Dialog 10.9.5 (`focusElementOnHide`, `onShow`, `getCloseButton`, `ariaCloseIconLabel`).
- Router: `useVueRouter().push` (`AssistantsListPage.tsx:109`).
- `assistantsStore.loadShowNewAssistantAIPopup` (`store/assistants.ts:262,974`, persists "Do not show this popup").

### Patterns and Conventions
- Popup props-based configuration; Valtio store; React Hook Form; `useXxxModal` co-located hooks.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/patterns/modal-patterns.md`: use `Popup` only (`:5-8`); focus table `:182-189`; checklist `:231-239` (icon-only buttons need `aria-label`).
- `.ai-run/guides/patterns/accessibility-patterns.md`: modal checklist `:16` ("focus restored on close"), auto-focus `:109-116`, restore `:118-130`.
- `AGENTS.md`: write tests only when explicitly asked; run gates one at a time; no summary documents.

### Architectural Decisions
- Only inline comment at `Popup.tsx:134-137` ("WCAG 2.4.3 ... focusOnShow stays false on purpose").

### Derived Conventions
- Guides promise "Popup handles restore focus internally", true only for modals opened after mount.

---

## 4. Testing Landscape

### Existing Coverage
- `src/components/Popup/__tests__/Popup.test.tsx` focus management (`:162-256`), stacked, trap, busy.
- No test found for `FormGenAIPopup` focus behaviour in this research (not searched beyond Popup tests).

### Testing Framework and Patterns
- Vitest (`vite.config.ts` `test.projects` per AGENTS.md) with Testing Library; `fireEvent`/`userEvent`.

### Coverage Gaps
- Popup mounted with `visible=true` then closed (restore focus); per-modal autofocus vs Close-first; `NewAssistantPage` auto-open then close. None found in Popup tests.

---

## 5. Configuration and Environment

### Environment Variables
- None relevant.

### Configuration Files
- `store/assistants.ts:262` default `showNewAssistantAIPopup: true`; `features.aiGeneration` gate (`NewAssistantPage.tsx:63,74`).

### Feature Flags and Deployment Concerns
- No flags for focus behaviour. None found.

---

## 6. Risk Indicators

- Shared `Popup` change touches every modal in the app; `Popup.test.tsx` pins current behaviour.
- Auto-open on mount: PrimeReact stores no restore element (`dialog.cjs.js:787-791` is an update effect); the ticket's expected target (Back arrow) is not a trigger and is not recorded anywhere.
- Per-modal 100ms autofocus effects (`FormGenAIPopup.tsx:96`, `SystemPromptGenAIPopup.tsx:98`, `useMCPServerModal.ts:75`) vs Close-first requirement; guides recommend autofocus (`modal-patterns.md:186`).
- "System Instructions" modal is `hideClose`; expectation "Close popup receives focus" cannot apply as written.
- "Add new MCP server" does not match any header in code (`Add MCP Server`); "Close popup" does not match the PrimeReact label "Close". Ticket wording needs confirmation.
- `NewIntegrationPopup` is opened programmatically from ~15 mounts; activeElement at open may not be the visible trigger (dropdown/popup closed first).
- `FormGenAIPopup` reused on `NewSkillPage` and workflow `AssistantTab`; behaviour change applies there too.
- Speculative: a fix in `Popup` alone would not change the per-modal autofocus effects; a fix to the auto-open case would need a record of an element outside PrimeReact's mechanism.
- Acceptance Criteria absent from the ticket.

---

## 7. Summary for Complexity Assessment

The bug sits in the shared UI layer (`Popup` over PrimeReact Dialog 10.9.5) and in several feature modals. `Popup` already moves focus to the Close button on open and relies on PrimeReact's `focusElementOnHide` to restore focus. Two causes are visible in code: the AI-generation modals (and the MCP server modal) run their own 100ms autofocus that beats Popup's focus-first, and the Generate Assistant modal is opened by initial state on `NewAssistantPage` (reached by navigating from "Create Assistant"), so PrimeReact never records a restore element. "Create Assistant" (list page button) and "Back" (PageLayout arrow on the new page) are different elements on different pages.

The six other modals have a mix of triggers: one button each for AI System Instructions and data source, two for the expanded System Instructions (which is `hideClose`), and ~15 programmatic mounts for Create User Integration. Fixing only `Popup` covers all seven for the restore path when opened after mount, but not the per-modal autofocus. File surface is roughly 2 shared files plus 3-6 feature files. Tests exist for `Popup` focus; no coverage for auto-open or per-modal behaviour was found. Key risks: wide blast radius of `Popup`, ticket naming mismatches, and the auto-open case.

---

## 8. External References

None named by the task.
