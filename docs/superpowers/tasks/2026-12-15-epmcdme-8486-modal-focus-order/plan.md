# EPMCDME-8486 Modal focus order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close is focused when seven modals open, and focus returns correctly when they close (including the auto-open Generate Assistant modal, which returns to "Back").

**Architecture:** `Popup` stays untouched and remains the single owner of open and close focus. Competing autofocus is removed at five source sites, and `NewAssistantPage` gets one post-close focus call for the auto-open case.

**Tech Stack:** React, TypeScript, PrimeReact Dialog 10.9.5, Vitest, Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-15-epmcdme-8486-modal-focus-order/spec.md`

Commit per task using the repository's existing convention. Stage by explicit path only (never `git add -A` or `git add .`). Each message starts with `EPMCDME-8486:` and ends with the lines `Generated with AI` and `Co-Authored-By: codemie-ai <codemie.ai@gmail.com>`. No push, MR, Jira or test-harness steps. Stage 7 owns the whole-suite gates, so run only the named test files here.

## Global Constraints

- Do NOT modify `src/components/Popup/Popup.tsx`, `PageLayout.tsx`, `useFocusTrap`, `useTopmostDialog`, `useFocusOnVisible` or its other users (`useMarketplaceModal`, `ChatConfiguration`, `WorkflowPlaceholderValuesPopup`), or `src/pages/skills/components/FormGenAIPopup.tsx`.
- The Close accessible name stays "Close" (A4). "System Instructions" (`hideClose`) gets no Close button (A2).
- New focus tests mount the REAL `Popup` (no `vi.mock` of Popup) and real modal content. For the Back case they also use the real `PageLayout`. Existing mocked tests (`NewIntegrationPopup.test.tsx:22`, `MCPServerModal.clone.test.tsx:29`) stay mocked. Touch them only if a removed autofocus breaks an assertion, and state that in the commit body.
- Focus assertions run after the 100ms window (advance timers or wait) so a reintroduced 100ms autofocus fails the test.
- `Popup.test.tsx` stays unchanged and green (AC10).
- Follow `.ai-run/guides/testing/testing-patterns.md`. Run gates one at a time.

## Review Focus

- Escape and submit closes (not only the Close button) of the auto-open modal must land on Back (Task 5).
- Reopen via "Generate with AI" must restore to that button, not Back (Task 5).
- Mount-time autofocus can win before `onShow`, so the DataSourceForm spinner-then-form mount order must still leave Close focused (Task 3).
- Stale-response protection in the GenAI popups (`requestIdRef`) must survive removal of the timeout (Task 1).
- Programmatic open (visible false to true with `activeElement` set) must restore to the opener (Task 6).

---

### Task 1: Remove textarea autofocus in the two GenAI popups

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/components/FormGenAIPopup.tsx:96-104` and `:141`
- Modify: `src/pages/assistants/components/AssistantForm/components/SystemPrompt/SystemPromptGenAIPopup.tsx:98-106`
- Test: `.../components/__tests__/FormGenAIPopup.test.tsx`, `.../SystemPrompt/__tests__/SystemPromptGenAIPopup.test.tsx`

**Interfaces:** Consumes the real `Popup`. Produces no new API.

- [ ] **Step 1: Write failing tests.** In each existing test file add a describe "focus" that renders the popup with the real `Popup`, `isVisible=true`, advances 100ms+ (the FormGenAI file already uses `vi.useFakeTimers({ shouldAdvanceTime: true })`), and asserts `document.activeElement` is the button with accessible name "Close" and is not the textarea. If the current files mock `Popup` or its parent modules in a way that hides this, scope the real Popup to the new describe via a separate render helper. Replace any existing assertion that the textarea is focused.
- [ ] **Step 2:** Run both files with `npx vitest run <path>`. Expected: the new tests FAIL (textarea focused).
- [ ] **Step 3:** Delete the `setTimeout(100ms) textareaRef.current?.focus()` effect in both files. Keep the `requestIdRef` increment in its own effect on `[isVisible]`, with a name that says what it does. Remove `textareaRef`, and in `FormGenAIPopup` drop the ref override at `:141` so react-hook-form's `field.ref` is not overridden.
- [ ] **Step 4:** Re-run both files. Expected: PASS, including the existing stale-response tests.
- [ ] **Step 5:** Commit the four paths.

Test-first: yes — Close must be focused after 100ms; fails if the textarea timeout is reintroduced.

### Task 2: Remove the MCP server modal input autofocus

**Files:**
- Modify: `src/pages/settings/administration/components/MCPServerModal/useMCPServerModal.ts:75` and `:138`
- Modify: `src/pages/settings/administration/components/MCPServerModal/index.tsx:46,116`
- Test: new `src/pages/settings/administration/components/MCPServerModal/__tests__/MCPServerModal.focus.test.tsx`

- [ ] **Step 1:** Write the failing test. It mounts the real `MCPServerModal` with the real `Popup` (copy the store and mock setup from `MCPServerModal.clone.test.tsx`, but do not mock Popup), `visible=true`. After 100ms it asserts the active element is "Close" and not the Name input. Add a restore case: render a trigger button, focus it, flip `visible` false to true, then close via the Close button, and assert focus returns to the trigger (AC7).
- [ ] **Step 2:** Run it. Expected: the open case FAILS.
- [ ] **Step 3:** Remove the `useFocusOnVisible(firstInputRef, visible)` call and `firstInputRef` (return value and its use at `index.tsx:46,116`). Remove the import if it is unused.
- [ ] **Step 4:** Run the new test and `MCPServerModal.clone.test.tsx`. Expected: PASS.
- [ ] **Step 5:** Commit.

Test-first: yes — Close focused after 100ms; fails if `useFocusOnVisible` on the first input returns.

### Task 3: Remove the data source Name autofocus

**Files:**
- Modify: `src/pages/dataSources/components/DataSourceForm/DataSourceForm.tsx:451` (delete `autoFocus={isPopup}`; `isPopup` stays, used at `:377,383`)
- Test: new `src/pages/dataSources/components/DataSourceForm/__tests__/EditIndexPopup.focus.test.tsx`

- [ ] **Step 1:** Write the failing test. It renders the real `EditIndexPopup` (add mode, real `DataSourceForm`, real `Popup`), copying the store and API mock setup from `DataSourceForm.clone.integration.test.tsx`. It waits past the form's spinner and the 100ms window, then asserts "Close" is focused and the Name input is not. Add a restore case through a trigger button (AC6): open, click Close, assert focus is on the trigger.
- [ ] **Step 2:** Run it. Expected: the open case FAILS (Name input focused).
- [ ] **Step 3:** Delete the attribute. Remove nothing else.
- [ ] **Step 4:** Run the new test and `DataSourceForm.clone.integration.test.tsx`. Expected: PASS.
- [ ] **Step 5:** Commit.

Test-first: yes — Close focused in add mode; fails if `autoFocus={isPopup}` on the Name input returns.

### Task 4: Remove the Create User Integration Alias autofocus

**Files:**
- Modify: `src/pages/integrations/components/NewIntegrationPopup/NewIntegrationPopup.tsx:90` (remove `shouldAutofocusInput={true}`; the `SettingsForm` prop and default stay)
- Test: new `src/pages/integrations/components/NewIntegrationPopup/__tests__/NewIntegrationPopup.focus.test.tsx`

- [ ] **Step 1:** Write the failing test with the real `NewIntegrationPopup`, real `SettingsForm` and real `Popup` (reuse the store and API mocks from `NewIntegrationPopup.test.tsx`, minus the Popup mock). Assert "Close" is focused after 100ms and the Alias input is not. Add a programmatic-open restore case (AC8): a harness button calls `useNewIntegrationPopup().showNewIntegrationPopup` on click, then Close is pressed, and focus returns to that button.
- [ ] **Step 2:** Run it. Expected: the open case FAILS.
- [ ] **Step 3:** Remove the prop.
- [ ] **Step 4:** Run the new test and `NewIntegrationPopup.test.tsx`. Expected: PASS.
- [ ] **Step 5:** Commit.

Test-first: yes — Close focused; fails if `shouldAutofocusInput` is passed again.

### Task 5: Focus "Back" after the auto-open Generate Assistant modal closes

**Files:**
- Modify: `src/pages/assistants/NewAssistantPage.tsx` (state at `:73-78`, `onHide` at `:226`; "Generate with AI" button at `:192-199`)
- Test: new `src/pages/assistants/__tests__/NewAssistantPage.focus.test.tsx` (reuse the mocks and providers at the top of `NewAssistantPage.integration.test.tsx`; mock only what it mocks, never `Popup` or `PageLayout`)

**Interfaces:** Produces a page-local `handleGenWithAIHide`, passed as `FormGenAIPopup`'s `onHide`. A ref (or state) `openedFromInitialState` starts true when the initial state is true.

- [ ] **Step 1:** Write failing tests with real timers:
  - AC1: on mount, "Close" is focused, including after 150ms, and the textarea is not.
  - AC2: three cases, closing by the Close button, by Escape, and by submit (mock the generate API as the integration test does). Each waits for the dialog to be gone and asserts `getByRole('button', { name: 'Back' })` is focused.
  - AC3: after an auto-open close, focus "Generate with AI" and press it. Assert Close is focused, close it, and assert focus is on "Generate with AI" (not Back).
- [ ] **Step 2:** Run it. Expected: AC1 and AC2 FAIL.
- [ ] **Step 3:** Implement `handleGenWithAIHide`. It always sets `isGenWithAIPopupVisible` to false. If `openedFromInitialState` is set, it clears the flag and, after the dialog has finished closing (a short `setTimeout` or an `onExited`-ordered callback, so PrimeReact's restore runs first), focuses `document.querySelector('[aria-label="Back"]')`. Clear the flag when "Generate with AI" is clicked.
- [ ] **Step 4:** Run the new test and `NewAssistantPage.integration.test.tsx`. Expected: PASS. Confirm the Back-label assertion is what fails if the aria-label is changed.
- [ ] **Step 5:** Commit.

Test-first: yes — Back must be focused after Close, Escape and submit; fails without the post-close focus call.

### Task 6: Pin trigger restore for programmatic and hideClose paths

**Files:**
- Test: new `src/components/Popup/__tests__/Popup.focusRestore.test.tsx` (do not edit `Popup.test.tsx`)

- [ ] **Step 1:** Write tests with the real `Popup`:
  - A harness opens the popup programmatically (button handler sets visible, so `activeElement` is the button). Closing via Close and via Escape returns focus to the button (AC4, AC6, AC8 mechanism).
  - A `hideClose` popup renders no button named "Close". The first focusable receives focus on open, and Escape and the Collapse-style button return focus to the trigger that opened it. Cover two triggers (AC5, `SystemPromptCurrentTab.tsx:123` and `:131` mechanism).
  - The default Close button's accessible name is exactly "Close" (AC9).
- [ ] **Step 2:** Run it. Expected: PASS (`Popup` is unchanged). If any case fails, stop and report. Do not edit `Popup.tsx`.
- [ ] **Step 3:** Run `Popup.test.tsx` as the AC10 regression check. Expected: PASS.
- [ ] **Step 4:** Commit.

Test-first: no — characterization tests of unchanged `Popup` behaviour, so they pass on first run by design.

---

## Appendix: Manual keyboard verification (run by the user in a real browser on the dev UI; NOT an implementation task, not executed by the implementer or Stage 7)

Keyboard only. Per line: open with Tab then Enter and note where focus lands; close with the Close button, with Escape, and by submit where the modal has one, and note where focus returns. Record the result per line.

1. Generate Assistant with AI: reach it via Create Assistant (`AssistantsListPage.tsx:131`). Auto-open lands on Close. Close, Escape and Generate land on the Back arrow. Reopen with "Generate with AI" (`NewAssistantPage.tsx:192`): Close, then closing returns to that button.
2. Generate / Refine System Instructions with AI (`SystemPromptCurrentTab.tsx:111`): opens on Close; Close, Escape and Generate return to that trigger.
3. System Instructions (Expand `SystemPromptCurrentTab.tsx:131`; Version History `:123`, edit mode only): opens on the first focusable (Copy), with no Close button. Collapse and Escape return to the trigger used.
4. Add new data source (`ContextSelector.tsx:337`): opens on Close; Close, Escape and Create return to the trigger.
5. Add MCP Server (`MCPManagementPage.tsx:195`): opens on Close; Close, Escape and Create Server Configuration return to the Add button.
6. Create User Integration, from three different openers: (a) the assistant details page, `AssistantDetailsPage.tsx:54-56` via `:168`; (b) the data source form integration section, `IntegrationSection.tsx:113` with the popup at `:141`; (c) the MCP test modal, `MCPTestIntegrationModal.tsx:133` via `handleAddSettingClick` `:86`, popup at `:141`. Each opens on Close; Close, Escape and Save return to the opener. Note any opener that closes another control first (known risk, spec AC8).
7. Workflow `AssistantTab` "Generate with AI" (`AssistantTab.tsx:448`): opens on Close; Close and Escape return to the opener.
