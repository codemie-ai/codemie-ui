# EPMCDME-8486 Modal focus order (WCAG 2.4.3)

Bug, codemie-ui only. Size M (complexity-assessment.json, `size_legend` M).

## Problem

Keyboard focus is wrong when seven modals open and close (technical-analysis.md sections 2 and 6):

- On open, the shared `Popup` already focuses the Close button (`src/components/Popup/Popup.tsx:138-158`, wired as `onShow` at `:228`), but it never steals focus that is already inside the dialog (`:144`). Five modals put focus inside first, so Close never gets it (evidence table below).
- On close, PrimeReact restores focus only to an element it recorded when `visible` flipped false to true (analysis, Purpose B). The Generate Assistant modal is visible from first render on `NewAssistantPage` (`NewAssistantPage.tsx:73-78`), so nothing is recorded and focus falls to `<body>`.

## Assumptions / confirmed decisions (all confirmed by user)

1. A1 (confirmed by user): For Generate Assistant with AI, focus goes to the "Back" arrow in `PageLayout` (`aria-label="Back"`, `PageLayout.tsx:100-109`) on `NewAssistantPage` when the modal closes. "Create Assistant" on the list page only navigates (`AssistantsListPage.tsx:108-110`) and is not a modal trigger. The modal auto-opens on `NewAssistantPage` mount and can be reopened with the "Generate with AI" button (`NewAssistantPage.tsx:192-199`). Close after the reopen button restores to that button through the existing PrimeReact mechanism.
2. A2 (confirmed by user): "System Instructions" (`hideClose`) gets no Close button. On open, focus goes to the first focusable element (existing `Popup` behaviour). On close, focus returns to whichever trigger opened it: `SystemPromptCurrentTab.tsx:123` or `:131`.
3. A3 (confirmed by user): "Add new MCP server" means the "Add MCP Server" button at `MCPManagementPage.tsx:195` and its modal (`MCPServerModal/index.tsx:72`).
4. A4 (confirmed by user): The Close button's accessible name is not renamed. It stays the PrimeReact default "Close". "Close popup" in the ticket only describes the button. Only focus placement changes.
5. A5 (confirmed by user): "Create User Integration" is opened programmatically through `useNewIntegrationPopup` (`useNewIntegrationPopup.ts:44-52`). On close, focus returns to whichever element was active when the modal opened.
6. A6 (confirmed by user): Generate and Refine System Instructions with AI are one component, `SystemPromptGenAIPopup`, with one trigger (`SystemPromptCurrentTab.tsx:111`). The "Add new data source" trigger is `ContextSelector.tsx:337`.
7. A7 (confirmed by user): Acceptance criteria come only from the ticket's expected results plus A1-A6. No other behaviour is in scope.

## Verification of the four modals without a planned source change (AR-1)

Read from code and tests; paths under `src/pages/` unless noted. `Popup.tsx` open rule: Close if not `hideClose` (`:146-150`), else first focusable (`:152-157`; selector `useFocusTrap.ts:18-19` excludes disabled), skipped when focus is already inside (`:144`). Restore on close is PrimeReact's (`Popup.test.tsx:190`), which needs `visible` to flip false to true after mount.

| Modal | Focus on open | Restore on close | Needs fix |
|---|---|---|---|
| System Instructions (`assistants/.../SystemPrompt/SystemPromptExpandedModal.tsx:72-180`) | No `autoFocus` or focus effect in it, `SystemPromptCurrentTab.tsx` (only `:88`, on variable click) or `components/form/*` (only imperative `Textarea` handle `:82,92`). Focus goes to the first focusable: the Copy button, or Collapse when Copy is disabled. Pinned by `Popup.test.tsx:179`. | Mounted always, `visible={isExpanded}`; triggers `:123`/`:131` are click-driven. Escape on `hideClose` goes through `Popup.tsx:122-132` to `onExpand`. | No |
| Add new data source (`dataSources/components/DataSourceForm/EditIndexPopup.tsx:56-73`) | `DataSourceForm.tsx:451` `autoFocus={isPopup}` on the Name input; `isPopup` is passed only by `EditIndexPopup.tsx:72`. React autofocus runs on mount, before `onShow`, so `Popup.tsx:144` skips Close. If the form shows its spinner first (`:376-378`), the input mounts even later and takes focus from Close. In edit mode the Name input is `disabled` (`:448`), so only the add case is affected. | Mounted always (`ContextSelector.tsx:401`, `visible={isEditIndexPopupVisible}`, trigger `:337` is a click). | Yes |
| Add MCP Server (`settings/administration/components/MCPServerModal/index.tsx:98-105`) | `useMCPServerModal.ts:75` `useFocusOnVisible` (100ms) on the Name input (`index.tsx:116`). Already covered by Approach item 2. | Mounted always, `visible={showModal}` (`MCPManagementPage.tsx:269-270`). | Yes (item 2) |
| Create User Integration (`integrations/components/NewIntegrationPopup/NewIntegrationPopup.tsx:67-93`) | `NewIntegrationPopup.tsx:90` passes `shouldAutofocusInput={true}` to `SettingsForm`, which sets `autoFocus` on the Alias input (`SettingsForm.tsx:1095`). It is the only caller that passes it. Mount-time autofocus beats `onShow`, so Close is skipped. `SettingsForm.tsx:856-862` focus calls only run after a failed Save. | Visibility is state in `useNewIntegrationPopup` (`:37,49`); opener is whatever was active at that time (A5, risk below). | Yes |

Existing tests do not cover this: `NewIntegrationPopup.test.tsx:22` and `MCPServerModal.clone.test.tsx:29` mock `Popup` as a passthrough, and no test of `DataSourceForm` asserts focus. A focus test for these three must mount the real `Popup` with the modal's real content.

## Approach

Keep the shared `Popup` as the single owner of open and close focus. It needs no behaviour change, because click-opened modals already restore focus (`Popup.test.tsx:190`). Remove every competing autofocus, and add one restore for the auto-open case.

1. `FormGenAIPopup` (assistants copy) and `SystemPromptGenAIPopup`: delete the 100ms `textareaRef.focus()` timeout, and move the `requestIdRef` increment into its own effect on `[isVisible]` so stale-response protection is unchanged. Remove `textareaRef` and, in `FormGenAIPopup`, its override of the form field ref (`FormGenAIPopup.tsx:141`, attached after `{...field}`) in the same edit.
2. `useMCPServerModal.ts`: remove the `useFocusOnVisible(firstInputRef, visible)` call and `firstInputRef` (returned at `:138`, used at `index.tsx:46,116`). `useFocusOnVisible` itself and its other users (`useMarketplaceModal`, `ChatConfiguration`, `WorkflowPlaceholderValuesPopup`) are unchanged.
3. `NewAssistantPage`: remember whether the current open came from the initial state. In the `onHide` handler passed to the popup (the one close path for Close, Escape and submit), when that flag is set, clear it and focus the "Back" button once the dialog has finished closing, not synchronously, so PrimeReact's own restore cannot run after it. The button is found in the page's DOM by `aria-label="Back"`, so `PageLayout` is not modified. Later opens through "Generate with AI" use PrimeReact restore as they do now.
4. `DataSourceForm.tsx:451`: remove `autoFocus={isPopup}`. `isPopup` stays, it is still used at `:377,383`.
5. `NewIntegrationPopup.tsx:90`: remove `shouldAutofocusInput={true}`. The optional `SettingsForm` prop and its default `false` stay unchanged.
6. System Instructions: no change (table above).

Ruled out: changing `Popup` to record the focused element on mount (it would record `<body>`, not "Back"); a single initial-focus rule inside `Popup` that overrides inner autofocus (about 20 lines, reverses "no Popup change", and reaches every modal and the guides); adding an `autoFocus` or `restoreFocusTo` prop to `Popup` (a second mechanism for one caller); renaming the Close button (A4).

## Effect on other users of the changed popups

- The assistants `FormGenAIPopup` is used by `NewAssistantPage.tsx:224` and the workflow `AssistantTab.tsx:448`. In both, the prompt textarea no longer autofocuses on open. Focus lands on Close, and the user presses Tab to reach the textarea. In `AssistantTab` close restores focus to the opener, which is click-driven (assumed from the code; verify in tests).
- `SystemPromptGenAIPopup` is also mounted in workflow `VirtualAssistantForm.tsx:500` and gets the same open-focus change.
- `MCPServerModal`: the first input no longer autofocuses on open, for add, edit and clone.
- `EditIndexPopup` add mode: the Name input no longer autofocuses. `NewIntegrationPopup`: the Alias input no longer autofocuses, at all of its mounts.

## Acceptance criteria

1. AC1: Opening Generate Assistant with AI on `NewAssistantPage` (auto-open on mount) puts focus on the Close button of the dialog, not on the "What should your assistant do?" textarea, including after 100ms.
2. AC2: Closing that auto-opened modal (Close button, Escape or submit via `onHide`) puts focus on the "Back" button (`aria-label="Back"`), after the dialog has closed.
3. AC3: Reopening via "Generate with AI" focuses Close, and closing returns focus to the "Generate with AI" button.
4. AC4: Generate System Instructions with AI and Refine System Instructions with AI focus Close on open, and focus returns to the trigger at `SystemPromptCurrentTab.tsx:111` on close.
5. AC5: "System Instructions" (`hideClose`) has no Close button added, focuses its first focusable element on open, and returns focus to the trigger that opened it (`:123` or `:131`) on close.
6. AC6: Add new data source focuses Close on open (no Name autofocus) and returns focus to the `ContextSelector.tsx:337` trigger on close.
7. AC7: Add MCP Server focuses Close on open (no input autofocus) and returns focus to the `MCPManagementPage.tsx:195` button on close.
8. AC8: Create User Integration focuses Close on open (no Alias autofocus) and, when closed, returns focus to the element that was active when it opened. This holds when the opener is the last user action before the open; openers that close another control first are not covered (see risks).
9. AC9: The Close button's accessible name remains "Close".
10. AC10: The existing `Popup.test.tsx` focus tests (`:162-256`) pass unchanged, and no `Popup.tsx` behaviour changes.
11. AC11: The plan carries the manual keyboard checklist below, one line per modal (seven), and the user runs it in a real browser on the dev UI before the MR.

## Manual keyboard verification (the plan carries this over)

Run by the user on the dev UI, keyboard only. Each line: open with Tab then Enter, note where focus lands; close with the Close button, with Escape, and by submit where the modal has one; note where focus returns. Record result per line.

1. Generate Assistant with AI: auto-open on New Assistant (reach it via Create Assistant). Open: Close. Close / Escape / Generate: Back arrow. Then reopen with "Generate with AI": Close; closing returns to that button.
2. Generate / Refine System Instructions with AI (`SystemPromptCurrentTab.tsx:111`). Open: Close. Close / Escape / Generate: trigger.
3. System Instructions (Expand `:131`, and Version History `:123` in edit mode). Open: first focusable (Copy). Collapse / Escape: the trigger used. No Close button.
4. Add new data source (ContextSelector "Create"). Open: Close. Close / Escape / Create: trigger.
5. Add MCP Server (MCP management page). Open: Close. Close / Escape / Create Server Configuration: the Add button.
6. Create User Integration (from at least two openers). Open: Close. Close / Escape / Save: the opener.
7. Any one remaining screen with a changed popup (workflow `AssistantTab` Generate with AI): Open: Close. Close / Escape: opener.

## Tests (unit, required)

- Update `FormGenAIPopup.test.tsx` and `SystemPromptGenAIPopup.test.tsx`: assert focus is on Close after the 100ms window. Remove or replace any assertion that the textarea is focused.
- New or updated `NewAssistantPage` test, with the real `Popup` and real `PageLayout`, real timers where the close timing matters: auto-open focuses Close (AC1), closing by Close, Escape and submit focuses Back (AC2), reopen restores to the "Generate with AI" button (AC3). Renaming the Back label must fail this test.
- Focus-on-open tests mounting the real `Popup` with the real content for: MCP modal (AC7), `EditIndexPopup` (AC6) and `NewIntegrationPopup` (AC8). Each asserts Close is focused after the 100ms window.
- Trigger restore for AC4-AC8 is asserted where the trigger lives, otherwise at `Popup` level with the programmatic-open path (visible false to true with `activeElement` set). `Popup.test.tsx:190` stays the pin for click-opened restore.
- `Popup.test.tsx:162-256` stay green because `Popup` is unchanged. Re-run them as the regression check.
- Per AGENTS.md, run gates one at a time. Do not run codemie-test-harness or sanity.

## Decisions

- Remove the three per-modal autofocus effects over making `Popup` yield to them: the ticket requires Close-first, and `Popup` already implements it.
- Also remove the Name autofocus in `DataSourceForm` and the Alias autofocus passed by `NewIntegrationPopup` over leaving them: both stop `Popup` from focusing Close (table above).
- Remove autofocus at its two source lines over adding one initial-focus rule to `Popup`: the rule would change a shared component and every modal's behaviour.
- Leave System Instructions without a source change over adding focus code: the code and `Popup.test.tsx:179` already give the first focusable on open.
- Handle the auto-open close in `NewAssistantPage` over adding a restore-target prop to the shared `Popup`: a single caller needs it, and the smallest blast radius leaves `Popup` untouched. The prop would add a second restore mechanism.
- Run the Back focus from the `onHide` handler after the dialog has closed over a visibility effect: one explicit close path, and ordering against PrimeReact's restore is stated.
- Find the Back button by its `aria-label` from `NewAssistantPage` over adding a ref or prop to `PageLayout`: it avoids touching the layout used by every page. The AC2 test guards the label.
- Leave the Close button's accessible name as "Close" over renaming it to "Close popup" — user, A4.
- No Close button for System Instructions over adding one to match the ticket — user, A2.
- Treat the Back arrow as the close target for the auto-open modal over the trigger — user, A1.
- Keep the skills copy `src/pages/skills/components/FormGenAIPopup.tsx` out of scope over fixing it with the assistants copy — user.
- Keep the unused-by-callers `shouldAutofocusInput` prop in `SettingsForm` over removing it: it is a generic default-off option, and removing it widens the change.
- Do not edit `.ai-run/guides` in this change over correcting the "autofocus first input" guidance (`modal-patterns.md:186`): that is documentation scope the ticket does not cover.

## Non-goals

- No renaming of the Close button or any other aria-label.
- No Close button for the `hideClose` System Instructions modal.
- No change to `Popup.tsx` behaviour, `useFocusTrap`, `useTopmostDialog` or `PageLayout`.
- No change to `useFocusOnVisible` or its other users (marketplace, chat configuration, workflow placeholder values).
- No change to the skills `FormGenAIPopup` (`src/pages/skills/components/FormGenAIPopup.tsx`, used by `NewSkillPage.tsx:182`), or to any other modal's autofocus.
- No changes to the stacking, trap or Escape behaviour.
- No guide edits, no Jira, push or MR actions, and no test-harness or sanity runs.

## Follow-ups (for the MR reviewer notes)

- Skills `FormGenAIPopup` (`src/pages/skills/components/`, `NewSkillPage.tsx:182`) keeps its 100ms textarea autofocus (`:90-93`), so on New Skill Close is not focused on open and the page stays inconsistent with the assistants modal. Fix in a separate ticket.
- Guides `modal-patterns.md:186` and `accessibility-patterns.md:109-116` still advise autofocusing the first input and now contradict the code.

## Open risks

- Removing textarea autofocus from the AI-generation modals and the MCP modal (and the Name and Alias autofocus) is a UX regression for mouse users, since one more Tab is needed. It is required by the ticket and conflicts with the guides (`modal-patterns.md:186`, `accessibility-patterns.md:109-116`), so the guides are left stale.
- The Back button is found by `aria-label` from the DOM, with the string held in two files. If `PageLayout` renders it later than the dialog closes, or renames the label, the focus call silently does nothing. The AC2 test pins this.
- Create User Integration restore relies on `activeElement` at the open moment. About 15 mounts (analysis section 2, item 6) are not individually verified: callers that open it after closing a dropdown or another popup, or after an async step, will restore to `<body>` or an unexpected element, and any mount that renders it conditionally with `visible` true from the start behaves like the auto-open case. Only the hook, not the mounts, was read.
- "Add new MCP server" was resolved to "Add MCP Server" by assumption (A3). Edit and clone open the same modal, and restore there follows the same mechanism.
- Behaviour of the PrimeReact restore after `maskVisibleState` changes (it may record an element inside the dialog, or `<body>` on the auto-open mount) is unverified at runtime (analysis section 2, Purpose B); this is why the Back focus waits for the dialog to close.
- Only jsdom tests cover the focus behaviour, not the ticket's reported keyboard flow in a real browser. The test-harness is out of scope, so the manual checklist above is the real-browser check.
