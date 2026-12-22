# CodeMinion Conversation Starters (EPMCDME-19144 AC1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A CodeMinion's setup form shows the conversation starters field, the saved starters round-trip, and a new CodeMinion chat shows them; clicking one fills the editable draft and sends nothing.

**Architecture:** Add one starter-specific key to `getSectionVisibility` instead of reusing `assistantFields` (which also gates Slug and Extra configuration and must stay off for CodeMinion). The chat side (`ChatPage` -> `ChatPromptStarters` -> `ChatPrompt externalPrompt`) already shows starters and fills a draft; it only needs test coverage for a CodeMinion chat.

**Tech Stack:** React/TS, react-hook-form, Valtio, Vitest + Testing Library.

Commit per task using the repository's existing convention, prefix `EPMCDME-19144`. Do not push. No backend API change. Keep edits small: EPMCDME-18557 touches the same area (`useAssistantFeatures.ts`, `ChatPage.tsx`), so do not edit those files.

## Acceptance criteria

- Saved starters appear and a click fills a draft without sending: Task 1 (authoring), Task 2 (round-trip), Task 3 (chat).
- Negative constraints: Slug and Extra configuration stay hidden for CodeMinion (Task 1 asserts it); the broad `assistantFields` gate is not widened (Task 1); a click must not send (Task 3 asserts it); no backend change (none planned).

---

### Task 1: Starter-specific visibility rule

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx:407-422` (`getSectionVisibility`)
- Modify: `src/pages/assistants/components/AssistantForm/components/AssistantSetup/AssistantSetupSection.tsx:62` (the `Pick` of `SectionVisibility`) and `:238` (the starters block)
- Test: `src/pages/assistants/components/AssistantForm/components/AssistantSetup/__tests__/AssistantSetupSection.test.tsx:77-105`

Test-first: yes — rendering the section for `codeminion` must show `[data-onboarding="assistant-conversation-starters-field"]` while Slug and `assistant-extra-config-accordion` stay absent.

- [ ] **Step 1: Update the tests.** In `'codeminion shows only its fields'` (line 92) replace the `not.toBeInTheDocument()` check for the starters field with `toBeInTheDocument()`, and rename the test to `'codeminion shows only its fields and the conversation starters'`. Keep the Slug (line 91) and Extra configuration (line 93) absence assertions as they are. The `'an assistant keeps...'` test stays unchanged.
- [ ] **Step 2: Run it and confirm it fails.** `npx vitest run src/pages/assistants/components/AssistantForm/components/AssistantSetup/__tests__/AssistantSetupSection.test.tsx` fails on the starters assertion.
- [ ] **Step 3: Implement.** Add a key to the `getSectionVisibility` map, next to `assistantFields`:

```ts
  /** Conversation starters alone: a CodeMinion shows them though `assistantConfig` hides Slug and Extra configuration */
  conversationStarters: features.assistantConfig || features.codeminionConfig,
```

In `AssistantSetupSection.tsx` add `'conversationStarters'` to the `Pick` at line 62 and change only the condition at line 238 from `visibility.assistantFields` to `visibility.conversationStarters`. Leave the conditions at lines 204 (Slug) and 289 (Extra configuration) on `assistantFields`.
- [ ] **Step 4: Run the section test again and confirm it passes**, then run `npx vitest run src/pages/assistants/components/AssistantForm` to catch other consumers of the visibility map (for example `UserMapping.test.tsx`).

### Task 2: Create, edit and reopen round-trip

**Files:**
- Test: `src/pages/assistants/__tests__/EditAssistantPage.integration.test.tsx` (inside `describe('CodeMinion edit')`, line 489; reuse `openCodeminion` and `putBody`)
- Test: `src/pages/assistants/__tests__/NewAssistantPage.integration.test.tsx` (follow its existing CodeMinion create test if one exists, otherwise its regular create flow)

Test-first: no — the payload already carries `conversation_starters` (`AssistantForm.tsx:614`); these tests lock the CodeMinion behaviour that Task 1 unblocks.

- [ ] **Step 1: Add the tests.** Edit: open a CodeMinion whose fixture has `conversation_starters: ['Fix the build']`, assert the field shows that value (reopen), change it to `['Fix the build', 'Add tests']`, save, and assert `putBody().conversation_starters` equals the new list and the body has no `slug` change beyond what the form already sent. Create: fill a CodeMinion with one starter and assert the POST body contains `conversation_starters: [<value>]`. Blank rows are dropped by `filter(Boolean)`; assert that too.
- [ ] **Step 2: Run** `npx vitest run src/pages/assistants/__tests__/EditAssistantPage.integration.test.tsx src/pages/assistants/__tests__/NewAssistantPage.integration.test.tsx` and confirm they pass. If a test fails on payload content, fix `prepareFormData` locally (`AssistantForm.tsx:607-615`), nothing broader.

### Task 3: New CodeMinion chat shows starters and a click only fills the draft

**Files:**
- Test: `src/pages/chat/components/ChatPrompt/__tests__/ChatPromptStarters.test.tsx` (add after line 160)
- Test: `src/pages/chat/__tests__/ChatPage.test.tsx` (add next to the premium-tip test at line 304, reusing its mocks)

Test-first: no — this is existing behaviour (`ChatPage.tsx:236-240`, `ChatPromptStarters.tsx:153-166`); the tests prove it holds for a CodeMinion chat.

- [ ] **Step 1: Starters component test.** With `assistantData: [{ id: 'entity-1', name: 'Minion', iconUrl: null, conversationStarters: ['Fix the build'] }]` and the chat's assistant typed `codeminion`, assert the button renders and clicking it calls `onStarterClick('Fix the build')` once.
- [ ] **Step 2: Page test.** Render `ChatPage` with a CodeMinion chat with empty `history`; assert the starter button is present next to `CodeMinionNotice`; click it and assert the prompt textbox now holds the starter text, is still editable, and that the send action (`chatsStore.sendMessage` or whichever send mock `ChatPage.test.tsx` already defines) was not called.
- [ ] **Step 3: Run** `npx vitest run src/pages/chat/components/ChatPrompt/__tests__/ChatPromptStarters.test.tsx src/pages/chat/__tests__/ChatPage.test.tsx` and confirm they pass. If the page test shows the starters do not render for a CodeMinion chat (the analysis left `hasHistory` for a new CodeMinion chat unverified), fix it at the smallest point in `ChatPage.tsx` or `ChatPromptStarters.tsx` and note it in the commit.

Final check, one gate at a time and reported separately: `npm run lint`, then the type-check script from `.ai-run/guides/quality-gates.md`.
