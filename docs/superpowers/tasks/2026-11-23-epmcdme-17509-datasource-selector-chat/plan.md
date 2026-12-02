# EPMCDME-17509 Datasource Selector in Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Let a user pick datasources in chat configuration and send them as `context_override` ids.

**Architecture:** A Skills-sibling section reuses `ContextSelector` (opt-in retention prop). State lives in `useChatConfiguration`, persisted per chat via `chatStorageUtils`, and flows into `createChatGeneration`. `ChatPrompt` publishes a three-value mention signal through chat context.

**Tech Stack:** React, TypeScript, Valtio, vitest + Testing Library.

**Spec:** `docs/superpowers/tasks/2026-11-23-epmcdme-17509-datasource-selector-chat/spec.md` (analysis: `technical-analysis.md` beside it).

Commit per task using the repository's existing convention (`EPMCDME-17509: ...`). Licence header on every new file; tests in `__tests__` beside code.

## Global Constraints
- Wire key is `context_override: string[]` (ids). Omit the key when selection is empty; never send `[]`.
- `ContextSelector` default behavior unchanged; `ContextSelector.announcement`, `AssistantForm`, `VirtualAssistantForm.integration` tests pass unchanged.
- `_handleGenerationStreamError`, `getDataSourceOptions`, workflow body and resume body are not modified.
- No feature flag or guard for backend 17508 (release precondition only).
- State type: `ContextOverrideItem[] | null` (`null` = Default); stored item `{id, name, context_type}`.
- Toolbar modal is staged: ticks and Clear All change a local draft; `Confirm (N)` writes `contextOverride` and closes, `Cancel`/close discards (D-5, supersedes D-2). The right panel stays live (D-3). Empty selection is stored as `null`.
- Account-wide list: both chat controls and the availability check omit `project` (D-6). Other `getDataSourceOptions` callers keep their project filter.

## Decision log
- **D-1 AC numbering (2026-11-27).** The ticket (EPMCDME-17509) has its own AC1-AC13, and the ticket's AC12 and AC13 were quoted in review. Our spec-added rules used the same numbers, so they are renamed:
  | Old label | New label | Rule |
  |---|---|---|
  | spec-added AC12 | SAC-1 | Recovery from a stale or rejected selection |
  | spec-added AC13 | SAC-2 | Edit and resend: selection only for the active assistant |
  | spec-added AC14 | SAC-3 | Toolbar control and the live-apply sync |
  Ticket numbers AC1-AC11 and the ticket's AC13 (quoted in the review thread: "changes in one dropdown show the same selection in the other") are unchanged. The ticket text could not be re-read in this session (Jira variables not set), so the ticket's R2 and AC13 wording is taken from the review thread, not checked against the ticket.
- **D-2 Live apply in the toolbar modal (user, 2026-11-27) — SUPERSEDED by D-5.** The modal applied every change at once with no Confirm or Cancel.
- **D-3 Live apply in the right panel (user, 2026-11-27; supersedes the earlier immediate-apply exception).** The right panel (`ChatConfigContextSelector.tsx`) already writes at once. It is no longer an exception: both controls apply immediately, and the rule is the same for both. No code change is needed for the panel.
- **D-4 Ticket AC12: hide both controls when the project has no datasources (review thread ad2008e; resolved, confirmed by the user 2026-11-27).** Sub-decisions, all confirmed by the user: (a) pending, failed and empty hide both controls; (b) a failed check hides the controls; (c) the controls wait for the active assistant to load; (d) a stored selection is cleared with one notice when the check returns zero datasources. The notice fires once even with both controls mounted, because only the toolbar button passes `resetSelectionWhenEmpty`; `ChatDatasourceSync.integration.test.tsx` covers this. `useChatContextOverrideTarget` runs an unfiltered availability check: `getDataSourceOptions({status: COMPLETED}, 0, 1)` (no `project` since D-6), with no search query, so the modal's search cannot hide the controls. `isAvailable` requires the check to return `available`. Pending, failed and empty all hide both controls. The check still waits for the active assistant to load. A stored selection is cleared with a notice only when the check finds zero datasources (the toolbar button passes `resetSelectionWhenEmpty`), so no hidden selection is sent. A failed check keeps the stored selection.
- **D-5 Staged selection in the toolbar modal (user, 2026-11-27; supersedes D-2).** `ChatDatasourcesSelector` keeps a local draft, initialised from the active selection each time it opens. Tick, untick and Clear All change the draft only. The footer matches `ChatSkillsSelector`: Clear All on the left, `Cancel` and `Confirm (N)` on the right. Confirm calls `onChange(draft)` and closes; Cancel, the close control and the backdrop discard the draft. The subtitle no longer says changes apply immediately. The right panel is unchanged and stays live (D-3).
- **D-6 Account-wide datasource list (user, 2026-11-27; supersedes the project-only decision and AC2 wording).** `useChatDatasourcesSelector` and `ChatConfigContextSelector` query `{status: COMPLETED, query?}` with no `project`, like `GET /v1/skills`, so both places show the same list. The availability check is `getDataSourceOptions({status: COMPLETED}, 0, 1)`. The project-change reload effect and the no-project guard (old AC2) are removed. `AssistantForm` `ContextSelector`, `useResourceOptions` and `useGuardrailAssignmentOptions` keep project filtering; `getDataSourceOptions` defaults are unchanged.

## Review Focus
- A modal change reaches the panel, badge and request on Confirm only; Cancel changes nothing. Panel changes reach the badge and modal at once (Task 3, 4, 5).
- Stored entry no longer in the loaded list: shown ticked, removable, "Clear" resets (Task 2, 5).
- Malformed or hand-edited stored value: dropped on load (Task 1, 4).
- Failed first send in a new chat: selection survives reload under the new chat id (Task 3).
- Typing a tag repeatedly: toast fires once per transition into `other` (Task 4, 6).
- Edit/resend tagging a different assistant: field omitted (Task 6).
- Mention-driven reset: `other` or `multiple` clears the committed selection; this is not a user edit, and it applies at once, independent of any open modal draft (Task 4, 6).

### Task 1: Storage key and key-descriptor list
**Files:** Modify `src/utils/chatStorageUtils.ts:20-137`; Test `src/utils/__tests__/chatStorageUtils.test.ts`.
**Interfaces:** Produces `chatContextOverrideKey(chatId)`, `saveChatContextOverride(chatId, userId, items: ContextOverrideItem[] | null)`, `loadChatContextOverride(chatId, userId): ContextOverrideItem[] | null` (validates shape, drops malformed), exported type `ContextOverrideItem = {id: string; name: string; context_type: string}`.
- Add one key-descriptor list (prefix + key builder per entry) that `removeChatStorage` and `sweepOrphanedChatKeys` iterate; register skills, tools, hide-tool-outputs and the new key. Do not refactor skill/tool save functions. Empty/null value removes the key.
Test-first: yes — new key removed by `removeChatStorage` and orphan sweep; save of `null`/`[]` removes key; load of malformed JSON returns `null`; existing skills/tools/hide cases still pass.
- [ ] Write failing tests, confirm fail, implement, run `npx vitest run src/utils/__tests__/chatStorageUtils.test.ts`, commit.

### Task 2: ContextSelector opt-in retention and shared merge helper
**Files:** Modify `src/pages/assistants/components/AssistantForm/components/ContextSelector.tsx:182-265,321-353`, `src/pages/chat/components/ChatConfiguration/ChatConfigSkillsSelector.tsx:52-57`; Create `src/utils/retainedSelection.ts`; Tests `ContextSelector.keepSelected.test.tsx` (beside existing announcement test), `src/utils/__tests__/retainedSelection.test.ts`.
**Interfaces:** Produces `mergeRetainedOptions<T>(options: T[], value: T[], keyOf: (t: T) => string): T[]` (appends value entries missing from options, no duplicates); new prop `keepSelectedOutsideOptions?: boolean` on `ContextSelector`.
- With the prop: displayed options = merged options (retained entries appear ticked and unticking works), `onChange` payload merges retained `value` entries not in options, paginated search debounced ~250 ms and stale responses ignored. Without the prop, paths unchanged. Use the helper in the skills selector's `hiddenOptions` with identical behavior.
Test-first: yes — with prop, `value` item absent from search results stays ticked, is untickable, and ticking another keeps it in `onChange`; with a stale slower response the latest query wins; without the prop an absent value is still dropped (existing behavior).
- [ ] Failing tests, implement, run those plus `ContextSelector.announcement`, `AssistantForm.test`, `VirtualAssistantForm.integration`, skills tests; commit.

### Task 3: Request field and new-chat persistence
**Files:** Modify `src/types/chatGeneration.ts:95-158`, `src/store/chatGeneration.ts:832-935` (map at ~894, tools save at ~859), `src/store/chats.ts:597-600`; Test `src/store/__tests__/chatGeneration.test.ts`.
**Interfaces:** Produces `ChatGenerationOptions.contextOverride?: ContextOverrideItem[] | null`, `ChatRequest.context_override?: string[]`.
- `createChatGeneration` sets `context_override: ids?.length ? ids : undefined` (ids from `contextOverride.map(i => i.id)`). On new-chat creation, save the selection under the new chat id next to `saveChatContextOverride`, and remove the `''` key, regardless of send outcome. `startNewChat` clears the `''` key.
Test-first: yes — body contains `context_override` ids when non-empty; key absent for `null`/`[]`; new chat writes selection under new id even when the send rejects; `startNewChat` clears `''`.
- [ ] Failing tests, implement, run `npx vitest run src/store/__tests__/chatGeneration.test.ts`, commit.

### Task 4: Hook state, mention signal, resolver
**Files:** Modify `src/pages/chat/hooks/useChatConfiguration.tsx:84-210` (state, setter, load effect, reset), `src/pages/chat/hooks/useChatContext.tsx`; Create `src/pages/chat/utils/resolveActiveAssistant.ts`; Tests `src/pages/chat/hooks/__tests__/useChatConfiguration.contextOverride.test.ts`, `src/pages/chat/utils/__tests__/resolveActiveAssistant.test.ts`.
**Interfaces:** Produces from hook: `contextOverride: ContextOverrideItem[] | null`, `setContextOverride(items | null)` (persists via Task 1, `''` id for a new chat), `mentionSignal: 'none' | 'other' | 'multiple'`, `setMentionSignal`. Produces `resolveActiveAssistantId({mentions, assistantIds, defaultAssistantId}): string` = `mentions[0] ?? assistantIds[0] ?? defaultAssistantId`, and `canSendContextOverride(resolvedId, assistantIds[0]): boolean`.
- Load effect follows skills timing (history length, `''` migration is superseded by Task 3 write under the new id). On transition into `other`: clear selection and `toaster.info` once. On `multiple`: clear selection. State set only on value change. Malformed stored value yields `null`.
Test-first: yes — transition `none→other` clears and toasts once, staying `other` does not re-toast; `multiple` clears; going back to `none` leaves selection empty; stored malformed value loads as `null`; `setContextOverride([])` persists nothing.
- [ ] Failing tests, implement, run both test files, commit.

### Task 5: Chat configuration section
**Files:** Create `src/pages/chat/components/ChatConfiguration/ChatConfigContextSelector.tsx`; Modify `ChatConfiguration.tsx:86-97`; Test `ChatConfiguration/__tests__/ChatConfigContextSelector.test.tsx`.
- Component reads `useChatContext`, resolves active assistant, gets `assistantsStore.getAssistant(id)` for `project` and `context` names (fallback `assistantData[].context`). Renders `ContextSelector` with `paginated withID hideHeader keepSelectedOutsideOptions completedOnly` and no `project`, label/InfoBox styled as skills section. Empty selection: "Default" badge listing assistant datasource names (not selected). Non-empty: "Clear" action calling `setContextOverride(null)`. Render nothing when `mentionSignal === 'multiple'`, a workflow chat, or when the availability check (AC12, D-4) is not `available`. Note: the panel's `onChange` writes on every change (D-3), the same as the modal. Stored entries missing from options render ticked with fallback label.
Test-first: yes — empty selection shows Default badge with names from `getAssistant().context`; falls back to `assistantData[].context` when not loaded; `multiple` hides the section; no `project` prop passed (D-6); Clear resets to Default; unlisted stored entry shows ticked and untickable.
- [ ] Failing tests, implement, run tests plus `ChatConfiguration.test.tsx`, commit.

### Task 6: Prompt signal and both send paths
**Files:** Modify `src/pages/chat/components/ChatPrompt/ChatPrompt.tsx:205-238,320`, `src/pages/chat/components/ChatMessage/ChatUserMessage.tsx:120-143` (confirm path); Tests beside existing `ChatPrompt*.test.tsx` and a ChatUserMessage test.
- `ChatPrompt` derives mentions from `prompt` via `getAssistantMentions` on edit, computes `none|other|multiple` against the active assistant id, calls `setMentionSignal` (primitive only). Both send paths compute `resolveActiveAssistantId` and pass `contextOverride` only when `canSendContextOverride` is true, else omit. Any further `createChatGeneration` caller found by grep gets the same treatment via these helpers.
Test-first: yes — typing a different tag sets `other`, two distinct tags `multiple`, removing tags `none`; send passes `contextOverride` for the active assistant; edit/resend tagging a different assistant omits it; resend uses the current selection.
- [ ] Failing tests, implement, run `npx vitest run src/pages/chat`, commit.

## Negative-constraint pass
- Never send empty list: Task 3 mapping, Tasks 1/4 persist nothing for empty.
- Default behavior of `ContextSelector` unchanged: Task 2 opt-in, existing tests rerun.
- No change to `_handleGenerationStreamError`/`getDataSourceOptions`/workflow/resume: none touched by any task.
- No feature flag/guard, no "no datasource" choice, no server persistence, no assistant datasource edits, no skills/tools storage refactor: no task adds them.

## Addendum
A toolbar "Datasources" button and modal (right of Skills) is planned in `plan-toolbar-addendum.md`. It reuses the state from Task 4 and adds no storage or request change.
