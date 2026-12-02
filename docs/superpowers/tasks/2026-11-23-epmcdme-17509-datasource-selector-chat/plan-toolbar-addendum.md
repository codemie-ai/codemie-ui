# EPMCDME-17509 Addendum: Datasources Button and Modal in the Prompt Toolbar

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Add a "Datasources" button right of "Skills" in the prompt toolbar. It opens a Skills-style modal that edits the same datasource selection as the right-panel "Datasource Context" field.

**Architecture:** No new state. `useChatContext()` already exposes `contextOverride`, `setContextOverride` and `mentionSignal` (`plan.md` Task 4). The panel and the toolbar are two views of that one value. The panel writes it at once (D-3); the toolbar modal stages a draft and writes it on Confirm (D-5, supersedes D-2), so once committed the badge, the panel and the next request agree. The assistant-reset rules (tag another assistant, tag two, multi-assistant chat) live in the hook and in the panel's hide condition. The toolbar reuses that condition through one shared hook, so the two cannot drift apart.

**Tech Stack:** React, TypeScript, Valtio, vitest + Testing Library.

**Spec:** `spec.md` beside this file (ticket AC1-AC11 and the ticket's AC13 stay valid; the spec-added rules are SAC-1 to SAC-3, see `plan.md` Decision log D-1). This addendum extends the UI surface only. It adds no request, storage or backend change.

**Depends on:** `plan.md` Tasks 1-6 are done and committed on this branch. Commit only after the manual UI check below passes. Commit message prefix: `EPMCDME-17509:` (confirmed by the user; the story is EPMCDME-5060).

## Findings from inspecting the existing code
- **Skills toolbar trigger:** `ChatPromptSkillsButton.tsx` is a plain `<button>` with an icon, a label and a count badge. It opens `ChatSkillsSelector` (a `Popup`). It is rendered at `ChatPrompt.tsx:395-397`, inside the `!isWorkflow && !isSharedPage` block, with `disabled={isPromptDisabled}`.
- **Skills modal:** `Popup` with a header, a search input, an error line, a list of checkbox rows, optional `Pagination`, and a footer with `Clear All`, `Cancel` and `Confirm (n)`. It works on a local copy of the selection that is applied only on Confirm. It keeps the initial selection at the top of the list and keeps selected rows that are missing from the current search result.
- **Skills data hook:** `useChatSkillsSelector` uses `useSkillsBase` for debounce and stale-response handling.
- **Datasource data:** `dataSourceStore.getDataSourceOptions(filters, page, perPage)` returns a bare array, with no total count. The datasource modal therefore cannot use `Pagination`. It uses a single scrollable list, as `ContextSelector` does today. Filters used by the modal and the panel: `{query, status: INDEX_STATUSES.COMPLETED}`, with no `project` (D-6). Each item maps to `{id, name: repo_name, context_type: getContextTypeLabel(index_type)}`, which is `ContextOverrideItem`.
- **Right panel:** `ChatConfigContextSelector.tsx` resolves the active assistant (loads `project` and the default names) and computes its own hide condition. Both pieces are inline today, and the toolbar needs both, so they are extracted in Task 1.
- **Mismatch with the ticket text:** The ticket says "Clear the selection to go back to the default". The panel does this with `setContextOverride(null)`. Clear All in the modal empties the draft; Confirm (0) then calls `setContextOverride(null)` (the empty list is converted to `null` in `ChatPromptDatasourcesButton`), never `[]`.

## Decisions
1. **Apply on Confirm vs. live: resolved as staged for the modal (user, 2026-11-27, `plan.md` D-5, supersedes D-2).** The modal has `Cancel` and `Confirm (N)` and applies on Confirm; Cancel and close discard. The right panel stays immediate (D-3).
2. **No pagination control.** The list endpoint gives no total (see Findings), so the modal has one scrollable list with server-side search. This is not the Skills modal's page-by-page view.
3. **No cap on selected items.** The spec sets none.
4. **Same visibility as the panel.** The button is hidden when all three datasource feature flags are off, in workflow chats, in multi-assistant chats, and while the prompt tags another assistant (`mentionSignal !== 'none'`). It is also absent on shared pages, as the Skills button is. This is the "strictly mirror" rule from the ticket.

## Global Constraints
- State stays `ContextOverrideItem[] | null` in `useChatContext`; `null` means Default. No second store and no local copy of the selection in the modal.
- Wire behavior is unchanged: the `context_override` key is omitted when empty (spec AC8, AC9).
- `ContextSelector`, the panel's visible behavior, `useChatConfiguration` and the send paths are not changed in behavior. The only edit to the panel is the extraction in Task 1.
- Reuse UI kit parts only: `Popup`, `Button`, `Checkbox`, `Spinner`, the search input markup from `ChatSkillsSelector`.
- Licence header on every new file; tests in `__tests__` beside the code.

## Review Focus
- Modal ticks and Clear All stay in a draft; Confirm (N) sends them to the panel, badge and request; Cancel and close change nothing (Task 3, 4, 5).
- Every panel change reaches the modal and badge at once (Task 5).
- A stored entry that is not in the search result shows ticked and can be unticked (Task 2).
- A stale slower search response does not overwrite a newer one (Task 2).
- Tagging another assistant or adding a second one hides the button and clears the selection, the same as the panel (Task 3).
- Clear All then Confirm (0) returns to Default (`null`, not `[]`) (Task 4).
- Button disabled while a response is in progress, and it keeps its label as an accessible name at narrow widths (Task 3).

### Task 1: Shared active-assistant and visibility hook
**Files:** Create `src/pages/chat/hooks/useChatContextOverrideTarget.ts`; Modify `src/pages/chat/components/ChatConfiguration/ChatConfigContextSelector.tsx:33-73`; Test `src/pages/chat/hooks/__tests__/useChatContextOverrideTarget.test.tsx`.
**Interfaces:** Produces `useChatContextOverrideTarget(): { isAvailable: boolean; activeAssistantId: string; assistant: Assistant | null; project?: string; defaultNames: string[] }`. `isAvailable` is false when all three feature flags are off, or the chat is a workflow, or the chat has more than one assistant, or `mentionSignal !== 'none'`, or the active assistant has not loaded, or the unfiltered availability check (AC12, `plan.md` D-4) is not `available`. The check is `getDataSourceOptions({status: COMPLETED}, 0, 1)`, with no `project` and no search query (D-6). `options.resetSelectionWhenEmpty` is passed only by the toolbar button, and clears a stored selection with a notice when the check finds no datasources. `assistant` is `null` until loaded.
- Move the active-assistant lookup, the assistant-load effect (with its cancel guard), the flag check, the hide condition and the `defaultNames` computation from the panel into this hook. The panel then calls the hook and keeps all of its rendering. No behavior change.
Test-first: yes. Cases: all flags off gives `isAvailable` false; a workflow chat false; two assistants false; `mentionSignal` of `other` or `multiple` false; the availability check pending, failed or empty gives false, and one row gives true (AC12); the check passes no project and no query; the stored selection is cleared with a notice only with `resetSelectionWhenEmpty` and an empty check, and kept on a failed check; `defaultNames` from the loaded assistant, falling back to `assistantData[].context`; switching the active assistant while a load is in flight ignores the old response.
- [ ] Write failing hook tests, confirm they fail, extract, run `npx vitest run src/pages/chat/hooks/__tests__/useChatContextOverrideTarget.test.tsx src/pages/chat/components/ChatConfiguration`, and confirm the existing panel tests pass unchanged.

### Task 2: Datasource search hook
**Files:** Create `src/pages/chat/hooks/useChatDatasourcesSelector.ts`; Test `src/pages/chat/hooks/__tests__/useChatDatasourcesSelector.test.ts`.
**Interfaces:** Consumes `ContextOverrideItem` (from `@/utils/chatStorageUtils`). Produces `useChatDatasourcesSelector(): { options: ContextOverrideItem[]; loading: boolean; searchQuery: string; setSearchQuery(q: string): void; initialLoad(): Promise<void>; reset(): void }`.
- Calls `dataSourceStore.getDataSourceOptions({query, status: INDEX_STATUSES.COMPLETED})` and maps items as in `ContextSelector.tsx:207-212`, with ids always included. `setSearchQuery` debounces by 250 ms (reuse `PAGINATED_SEARCH_DEBOUNCE_MS`; export it from `ContextSelector` or move it to a shared constant). A request counter drops stale responses. A failed request logs and leaves `options` empty, as `useChatSkillsSelector` does.
Test-first: yes. Cases: the first load passes only the completed status (no project); a query adds `query`; two quick queries cause one call (fake timers); a slow older response arriving after a newer one is ignored; failure gives `[]` and `loading` false; `reset` clears the query and the options.
- [ ] Write failing tests, confirm they fail, implement, run the test file.

### Task 3: Toolbar button and prompt wiring
**Files:** Create `src/pages/chat/components/ChatPrompt/ChatPromptDatasourcesButton.tsx`; Modify `src/pages/chat/components/ChatPrompt/ChatPrompt.tsx:395-397` (render right after the Skills button, inside the same `!isWorkflow && !isSharedPage` block); Test `src/pages/chat/components/ChatPrompt/__tests__/ChatPromptDatasourcesButton.test.tsx`, plus one case in the existing ChatPrompt test.
**Interfaces:** Consumes `useChatContextOverrideTarget` (Task 1), `useChatContext().contextOverride/setContextOverride`, and `ChatDatasourcesSelector` (Task 4, props `{visible, onClose, selected: ContextOverrideItem[], defaultNames: string[], onChange(items: ContextOverrideItem[]): void}`, where `onChange` is called once, on Confirm). Produces `ChatPromptDatasourcesButton({disabled?: boolean})`.
- Same markup and classes as `ChatPromptSkillsButton` (icon `@/assets/icons/datasource.svg?react`, label "Datasources" with `max-lg:sr-only`, count badge when `contextOverride?.length`). Returns `null` when `!isAvailable`. The tooltip says that the selection replaces the assistant's own datasources, and names the defaults when nothing is selected. `data-onboarding="chat-datasources-button"`. `onChange` calls `setContextOverride(items.length ? items : null)` on Confirm.
Test-first: yes. Cases: hidden when `isAvailable` is false; shows no badge with `null`, and badge "2" with two items; the badge changes when the context value changes from outside (simulates the panel); click opens the modal, and a disabled button does not; a confirmed change calls `setContextOverride(items)`; emptying the selection calls `setContextOverride(null)`, never `[]`; opening the modal alone does not call `setContextOverride`. In the ChatPrompt test: the button renders after the Skills button, and not in a workflow chat or on a shared page.
- [ ] Write failing tests, confirm they fail, implement, run the new tests and `npx vitest run src/pages/chat/components/ChatPrompt`.

### Task 4: Datasource selection modal
**Files:** Create `src/pages/chat/components/ChatDatasourcesSelector/ChatDatasourcesSelector.tsx`, `DatasourceSelectorList.tsx`, `index.ts`; Test `src/pages/chat/components/ChatDatasourcesSelector/__tests__/ChatDatasourcesSelector.test.tsx`.
**Interfaces:** Consumes `useChatDatasourcesSelector()` (Task 2). Produces the default export `ChatDatasourcesSelector` with the props listed in Task 3.
- Mirror `ChatSkillsSelector` in layout: `Popup` (`max-w-2xl`, `withBorder`, header "Select Datasource Context", the standard close control), helper text, search input (`Search datasources...`), list, and a footer with `Clear All` on the left and `Cancel` and `Confirm (N)` on the right (as in `ChatSkillsSelector`). On opening: copy `selected` into a local draft, take a frozen snapshot of it for ordering, call `reset()` then `initialLoad()`. Display order: snapshot items first, then results, then selected items that are in neither, using `mergeRetainedOptions`. Ticks, unticks and Clear All change the draft only; Confirm calls `onChange(draft)` once, then `reset()` and `onClose()`. Each row: a `Checkbox`, the name, and the type badge styled like `ContextSelector`'s option badge (`humanize(context_type)`). When the selection is empty, show a "Default: <names>" line, like the panel. The list container is `max-h-64 overflow-y-auto`, with a spinner while loading and an empty state ("No datasources available"). Cancel, the close control and Escape discard the draft, reset the search and close; they do not call `onChange`. The subtitle does not claim changes apply immediately. The modal never calls `setContextOverride` itself; the parent does, on Confirm (Task 3).
Test-first: yes. Cases: opening loads and shows options, with ticked rows for `selected`; a selected item missing from the search result stays in the list, ticked and untickable; the search input debounces into a new load; a tick changes the draft and the `Confirm (N)` counter but does not call `onChange`; Confirm calls `onChange(draft)` and closes; Cancel and close do not call `onChange`; Clear All empties the draft only and clears the search; a reopen starts from the active selection; the "Default: ..." line shows only when the selection is empty; reopening reloads the list; loading and empty states render.
- [ ] Write failing tests, confirm they fail, implement, run the test file.

### Task 5: Cross-view sync and assistant-switch integration test
**Files:** Test `src/pages/chat/__tests__/ChatDatasourceSync.integration.test.tsx` (use the nearest existing chat integration test for the provider setup).
- Render the prompt toolbar and the configuration panel against one real `useChatConfiguration` state (or the existing test provider), with `getDataSourceOptions` mocked.
Test-first: no code to drive, so this is an acceptance test over Tasks 1-4. Cases: pick two items in the toolbar modal: nothing changes in the panel or badge until Confirm (2), then the panel shows the two and the badge shows 2; Cancel or close with unconfirmed ticks leaves both unchanged; clear in the panel: the badge disappears and the panel shows Default; type another assistant's tag: the badge, the button and the panel section are hidden, and the selection is empty with one toast; remove the tag: the button returns with Default; Clear All then Confirm (0) restores Default in the panel, with the request body omitting `context_override`. AC12: when the user has no accessible datasources both controls are hidden.
- [ ] Write the test, run `npx vitest run src/pages/chat`, then run the quality gates one at a time (`quality-gates.md`): lint, type-check, then the touched test files.

## Implementation status (done, not committed; awaiting manual UI check)
All five tasks are implemented. Changed after the user's live-apply decision (2026-11-27, D-2): the modal had no draft, Confirm or Cancel. **Update 2026-11-27 (D-5, D-6):** the modal now stages a draft with `Cancel` and `Confirm (N)`, and the list and the availability check drop `project`. The hook, modal, panel, button and availability code and the five related test files were changed; the per-project switching tests were removed. Differences from the plan above:
- Task 4 (modal) was built before Task 3 (button), because the button imports it.
- The debounce is a local `SEARCH_DEBOUNCE_MS = 250` in `useChatDatasourcesSelector.ts` and was not shared with `ContextSelector`, to leave `ContextSelector` untouched.
- Clear All in the modal also clears the search text, as the Skills modal does.
- The five existing `ChatPrompt*.test.tsx` files now stub `../ChatPromptDatasourcesButton`, like they do for the Skills button. For this reason no `ChatPrompt` test checks that the button sits right after Skills; the plan's Task 3 listed one. The placement is covered only by the manual check.
- Task 5 checks that the button and the panel hide when `mentionSignal` is `other`. It does not check that the selection is cleared, because that happens in `useChatConfiguration` and is covered by its own tests (`plan.md` Task 4).
- Verification run: eslint and prettier on the touched files, `tsc --noEmit`, and `npx vitest run src/pages/chat src/pages/assistants/components/AssistantForm` (146 files, 1281 passed, 1 skipped). After D-5/D-6: `tsc`, `eslint`, and `src/pages/chat`, `AssistantForm`, `integrations`, `guardrails` suites (170 files, 1534 passed, 1 skipped). Not run: a full-repo `eslint .` and a browser check.

New files: `useChatContextOverrideTarget.ts`, `useChatDatasourcesSelector.ts`, `ChatDatasourcesSelector/` (modal, list, index), `ChatPromptDatasourcesButton.tsx`, and their tests plus `ChatDatasourceSync.integration.test.tsx`. Modified: `ChatConfigContextSelector.tsx` (moved onto the shared hook), `ChatPrompt.tsx` (one import, one element), five `ChatPrompt*` tests (stub).

## Self-review
- **Spec coverage:** placement and styling are Task 3; modal parity is Task 4; one shared source, written by the panel at once and by the modal on Confirm, is the Architecture note, Task 3, and Task 5; the clear-to-default rule is Tasks 3, 4 and 5; assistant switching is Task 1, which shares the panel's condition, and Task 5. Nothing is left without a task.
- **Type consistency:** `ContextOverrideItem` is the only item type; the `null` means Default rule is the same in every task; the modal props in Task 3 match Task 4.
- **Out of scope (unchanged):** `useChatConfiguration`, `chatStorageUtils`, the request mapping, and `ContextSelector`.

## Manual UI check (the user runs this before committing)
1. Open a chat with an assistant that has default datasources. The toolbar shows "Datasources" after "Skills" with no badge, and the panel shows "Default: ...".
2. Tick two datasources in the modal: the badge and panel do not change. Click Confirm (2): the badge shows 2 and the panel shows the same two. Reopen, tick a third, click Cancel (or X): the badge and panel still show 2. The list includes datasources from other projects.
3. Remove one in the panel. The badge shows 1. Click Clear in the panel. The badge disappears.
4. Open the modal and click Clear All: the panel and badge still show the selection. Click Confirm (0): both return to Default.
5. Type `@` and tag another assistant. The button and the panel section are hidden and the selection is reset, with one toast. Remove the tag. Both return with Default.
6. Send a message with a selection and check that the request has `context_override` with ids. Send with Default and check that the key is absent.
